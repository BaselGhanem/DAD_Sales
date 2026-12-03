"""Offline integration tests: no Google calls and no real employee credentials."""
import base64
import copy
import datetime as dt
import io
import json
from pathlib import Path
import subprocess
import time
import unittest
from unittest.mock import patch
import dad_first_login as app
from onboarding_common import ROOT, AUTH, DIRECTORY, LOCK, encode, decode, fields, prepare


class FakeApi:
    def __init__(self):
        self.docs = {}; self.auth = {}; self.counter = 0; self.password_writes = []
        self.rules_deployed = False; self.fail_password = False
        self.put("masterData/staging-2026", {"schema": 1, "year": "2026", "revision": "release"})
        self.put("system/distribution-2026", {"schema": 1, "year": "2026", "sourceRevision": "release", "accounts": 56})
        self.put(LOCK, {"status": "idle"})
        entries = []
        for i in range(56):
            identifier = f"mr{i:03}"
            p = dict(uid=f"dad-{identifier}", id=identifier, name=f"Employee {i}", role="rep", team="A", teams=[],
                     scopeVersion=1, credentialsRotated=True, credentialsValidAfter=int(time.time())-60, active=i % 2 == 0,
                     salesYears=["2026"] if i % 2 == 0 else [])
            if i >= 54:
                p["name"] = f"Vacant {i}"
            self.put(f"users/{p['uid']}", p)
            self.auth[p["uid"]] = dict(uid=p["uid"], email=f"{identifier}@dad-sales.invalid", disabled=not p["active"], validSince=1)
            if p["active"]:
                entries.append({k: p[k] for k in ("id", "name", "role")})
            scope = {k: p[k] for k in ("uid", "id", "name", "role", "team", "teams")}; scope["version"] = 1
            self.put(f"userData/{p['uid']}/years/2026", dict(schema=1, year="2026", revision="manifest", sourceRevision="release",
                     accessScope=scope, scope=json.dumps([p[k] for k in ("uid", "id", "name", "role", "team", "teams", "scopeVersion")],separators=(",",":")),
                     ownRows=1, days={"2026-01-01": {"chunks": 1, "bytes": 80}}))
        self.put(DIRECTORY, {"accounts": entries})

    def put(self, path, values):
        self.counter += 1
        self.docs[path] = {"name": f"{ROOT}/{path}", "updateTime": str(self.counter), "fields": {k: encode(v) for k,v in values.items()}}

    def get(self, path, missing=False):
        if path not in self.docs and not missing:
            raise RuntimeError(f"Missing {path}")
        return copy.deepcopy(self.docs.get(path))

    def listing(self, path):
        return [copy.deepcopy(d) for p,d in self.docs.items() if p.startswith(path+"/") and "/" not in p[len(path)+1:]]

    def lookup(self, uid):
        return copy.deepcopy(self.auth[uid])

    def commit(self, writes):
        for w in writes:
            name=w.get("verify") or w["update"]["name"]; path=name[len(ROOT)+1:]; old=self.docs.get(path)
            expected=w["currentDocument"]
            if "updateTime" in expected:
                assert old and old["updateTime"]==expected["updateTime"], f"Concurrent change: {path}"
            else:
                assert not old, f"Already exists: {path}"
        for w in writes:
            if "verify" in w: continue
            path=w["update"]["name"][len(ROOT)+1:]
            data=fields(self.docs.get(path)) or {}
            data.update({k:decode(v) for k,v in w["update"]["fields"].items()})
            for t in w.get("updateTransforms",[]):
                data[t["fieldPath"]]=dt.datetime.now(dt.timezone.utc).isoformat()
            self.put(path,data)

    def call(self, url, body):
        if url==f"{AUTH}:update":
            uid=body["localId"]
            if "password" in body:
                p=fields(self.get(f"users/{uid}"))
                assert p["passwordChangeRequired"] is True, "Password reset before server gate"
                assert self.rules_deployed, "Password reset before rule deployment"
                if self.fail_password: raise RuntimeError("Injected Auth failure")
                self.password_writes.append((uid, body["password"]))
            if "disableUser" in body:self.auth[uid]["disabled"]=body["disableUser"]
            if "validSince" in body:self.auth[uid]["validSince"]=int(body["validSince"])
            return {"localId":uid}
        raise AssertionError(url)

    def change(self, uid, disabled, cutoff=None):
        self.auth[uid]["disabled"]=disabled
        return self.lookup(uid)


class OnboardingTests(unittest.TestCase):
    def setUp(self):
        self.api=FakeApi()
        rules=Path(__file__).parents[1]/"firebase-admin/firestore.scope.draft.rules"
        self.new_rules=rules.read_text()
        self.old_rules=self.new_rules.replace("        && p.get('passwordChangeRequired', false) == false\n", "")
        fragment=Path(__file__).with_name("onboarding.rules.fragment").read_text()
        self.old_rules=self.old_rules.replace(fragment,"")
        self.release={"rulesetName":f"projects/{app.PROJECT}/rulesets/old"}

    def rule_api(self, api, path, body=None, method=None):
        if method=="PATCH":
            self.release=body["release"];api.rules_deployed=True;return self.release
        if path==app.RELEASE:return self.release
        if body:return {"name":f"projects/{app.PROJECT}/rulesets/new"}
        return {"source":{"files":[{"name":"firestore.rules","content":self.old_rules}]}}

    def enroll(self):
        with patch.object(app,"rules_api",side_effect=self.rule_api), patch.object(app,"backup"), \
             patch.object(app.time,"sleep"), patch.object(app.time,"monotonic",side_effect=[0,100]), \
             patch("sys.stdout",new_callable=io.StringIO):
            app.enroll(self.api)

    def test_rule_augmentation_preserves_existing_scopes_and_blocks_second_install(self):
        merged=app.augment_rules(self.old_rules)
        self.assertIn("p.get('passwordChangeRequired', false) == false",merged)
        self.assertIn("m.accessScope.name == p.name",merged)
        self.assertIn("allow list, write: if isAdmin();",merged)
        with self.assertRaises(RuntimeError):app.augment_rules(merged)

    def test_enrollment_preserves_vacant_and_sales_and_prevents_repeat_reset(self):
        before=copy.deepcopy(self.api.docs)
        protected={uid:copy.deepcopy(a) for uid,a in self.api.auth.items() if uid in ("dad-mr054","dad-mr055")}
        self.enroll()
        self.assertEqual(len(self.api.password_writes),54)
        self.assertTrue(all(password=="202600" for _,password in self.api.password_writes))
        for path,d in before.items():
            if path.startswith("userData/") or path.endswith(("dad-mr054","dad-mr055")):
                self.assertEqual(self.api.docs[path],d)
        for uid,a in protected.items():self.assertEqual(self.api.lookup(uid),a)
        self.assertEqual(fields(self.api.get(LOCK))["status"],"idle")
        self.assertEqual(len(fields(self.api.get(DIRECTORY))["accounts"]),55)
        with self.assertRaisesRegex(RuntimeError,"already exists"):prepare(self.api)

    def test_partial_reset_stays_blocked_and_marks_review(self):
        self.api.fail_password=True
        with patch("sys.stderr",new_callable=io.StringIO):
            with self.assertRaises(RuntimeError):self.enroll()
        self.assertEqual(fields(self.api.get(LOCK))["status"],"needs_review")
        for d in self.api.listing("users"):
            p=fields(d)
            if not app.vacant(p):
                self.assertIs(p["active"],False)
                self.assertIs(p["passwordChangeRequired"],True)

    def test_valid_empty_distribution_is_enrolled_without_fabricating_sales(self):
        path="userData/dad-mr032/years/2026"
        manifest=fields(self.api.get(path));manifest.update(ownRows=0,comparisonRows=0,days={})
        self.api.put(path,manifest)
        original=self.api.get(path)
        self.enroll()
        self.assertEqual(self.api.get(path),original)
        self.assertIn(("dad-mr032","202600"),self.api.password_writes)
        self.assertTrue(fields(self.api.get("users/dad-mr032"))["passwordChangeRequired"])

    def test_empty_manifest_with_nonzero_rows_is_still_rejected(self):
        path="userData/dad-mr032/years/2026"
        manifest=fields(self.api.get(path));manifest.update(ownRows=1,comparisonRows=0,days={})
        self.api.put(path,manifest)
        with self.assertRaisesRegex(RuntimeError,"Distribution not ready: mr032"):
            prepare(self.api)

    def request(self, password="A-personal-test-password", encrypted_uid=None):
        rsa,padding,serialization,hashes=app.load_crypto()
        key=rsa.generate_private_key(public_exponent=65537,key_size=3072)
        uid="dad-mr000";p=fields(self.api.get(f"users/{uid}"))
        p.update(passwordChangeRequired=True,enrollmentId="test-batch",active=True)
        self.api.put(f"users/{uid}",p);self.api.rules_deployed=True
        payload={"uid":encrypted_uid or uid,"enrollmentId":"test-batch","keyId":"test-key","password":password}
        # Use real browser-compatible Web Crypto encryption, consumed by Python.
        public=base64.b64encode(key.public_key().public_bytes(serialization.Encoding.DER,serialization.PublicFormat.SubjectPublicKeyInfo)).decode()
        js="""const {webcrypto}=require('node:crypto');(async()=>{const a=JSON.parse(process.argv[1]);const k=await webcrypto.subtle.importKey('spki',Buffer.from(a.public,'base64'),{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);const c=await webcrypto.subtle.encrypt({name:'RSA-OAEP'},k,Buffer.from(JSON.stringify(a.payload)));process.stdout.write(Buffer.from(c).toString('base64'));})()"""
        ciphertext=subprocess.check_output(["node","-e",js,json.dumps({"public":public,"payload":payload})],text=True)
        self.api.put(f"{app.QUEUE}/{uid}",dict(uid=uid,enrollmentId="test-batch",keyId="test-key",ciphertext=ciphertext,status="pending",createdAt=dt.datetime.now(dt.timezone.utc).isoformat()))
        return uid,key,padding,hashes

    def test_personal_password_unlocks_only_its_owner_and_invalidates_bootstrap_session(self):
        uid,key,padding,hashes=self.request()
        before=copy.deepcopy(self.api.docs)
        with patch.object(app.time,"sleep"),patch("sys.stdout",new_callable=io.StringIO):
            app.process(self.api,self.api.get(f"{app.QUEUE}/{uid}"),"test-key",key,padding,hashes)
        p=fields(self.api.get(f"users/{uid}"))
        self.assertFalse(p["passwordChangeRequired"])
        self.assertGreater(p["credentialsValidAfter"],fields(before[f"users/{uid}"])["credentialsValidAfter"])
        self.assertFalse(self.api.lookup(uid)["disabled"])
        self.assertEqual(fields(self.api.get(f"{app.QUEUE}/{uid}"))["status"],"completed")
        self.assertIsNone(fields(self.api.get(f"{app.QUEUE}/{uid}"))["ciphertext"])
        for path,d in before.items():
            if path.startswith("users/") and path!=f"users/{uid}":self.assertEqual(self.api.docs[path],d)

    def test_temporary_password_and_identity_substitution_are_rejected(self):
        for password,other in [("202600",None),("Personal-new-password","dad-mr001")]:
            self.api=FakeApi();uid,key,padding,hashes=self.request(password,other)
            app.process(self.api,self.api.get(f"{app.QUEUE}/{uid}"),"test-key",key,padding,hashes)
            self.assertTrue(fields(self.api.get(f"users/{uid}"))["passwordChangeRequired"])
            self.assertEqual(fields(self.api.get(f"{app.QUEUE}/{uid}"))["status"],"rejected")
            self.assertFalse(self.api.password_writes)


if __name__=="__main__":unittest.main()
