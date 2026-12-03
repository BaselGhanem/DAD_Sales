#!/usr/bin/env python3
"""One-time 2026 enrollment and trusted first-password worker.

Run --enroll --serve once; later run --serve only. Vacant is never changed.
Passwords travel RSA-OAEP encrypted from the employee to this trusted worker.
"""
import argparse
import base64
import datetime as dt
import json
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from onboarding_common import Api, AUTH, PROJECT, YEAR, DIRECTORY, LOCK, ROOT, FS
from onboarding_common import need, fields, write, verify, prepare, backup, vacant

BRIDGE = "system/password-onboarding"
QUEUE = f"{BRIDGE}/requests"
RULES = "https://firebaserules.googleapis.com/v1/"
RELEASE = f"projects/{PROJECT}/releases/cloud.firestore"
TEMPORARY = "202600"


def rules_api(api, path, body=None, method=None):
    need(path.startswith(f"projects/{PROJECT}/"), "Unexpected rules project.")
    request = urllib.request.Request(RULES + path, data=None if body is None else json.dumps(body).encode(),
              headers={"Authorization": f"Bearer {api.token}", "Content-Type": "application/json"},
              method=method or ("GET" if body is None else "POST"))
    try:
        with urllib.request.urlopen(request, timeout=45) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        # Rules compiler messages contain source diagnostics, never credentials.
        detail = json.loads(e.read()).get("error", {}).get("message", "Request failed")
        raise RuntimeError(f"Rules API HTTP {e.code}: {detail}") from None


def augment_rules(source):
    need("passwordChangeRequired" not in source and "password-onboarding" not in source,
         "Onboarding rules already exist; use --serve, not --enroll.")
    need("function eligible(" in source, "Unexpected deployed rule structure; no replacement attempted.")
    expression = r"(&&\s*p\.credentialsRotated\s*==\s*true)"
    need(len(re.findall(expression, source)) == 1, "Expected exactly one employee credential eligibility gate.")
    source = re.sub(expression, r"\1\n        && p.get('passwordChangeRequired', false) == false", source)
    closing = re.search(r"\n\s*}\s*}\s*$", source)
    need(closing is not None, "Unexpected rule closing structure.")
    fragment = Path(__file__).with_name("onboarding.rules.fragment").read_text()
    return source[:closing.start()] + "\n" + fragment + source[closing.start():]


def enroll(api):
    print("Preparing the authorized enrollment operation; no earlier security tests are replayed.", flush=True)
    plan = prepare(api)  # Snapshot/concurrency/scope guards needed for this mutation.
    batch = uuid.uuid4().hex
    release = rules_api(api, RELEASE)
    ruleset = rules_api(api, release["rulesetName"])
    files = ruleset.get("source", {}).get("files", [])
    need(len(files) == 1 and isinstance(files[0].get("content"), str), "Unexpected deployed rules bundle.")
    updated = augment_rules(files[0]["content"])
    plan["originalRuleRelease"] = release
    plan["originalRuleSource"] = ruleset["source"]
    backup(plan, batch)
    audit_path = f"auditLogs/first-login-enrollment-{batch}"
    guards = [plan["directory"], plan["master"], plan["release"]] + plan["docs"] + plan["manifests"]
    api.commit([verify(d) for d in guards] + [
        write(LOCK, {"schema": 1, "status": "executing", "requestId": batch, "runner": "first-login-enrollment-v1"}, plan["lock"], ("startedAt",)),
        write(audit_path, {"schema": 1, "operation": "first-login-enrollment", "status": "executing", "year": YEAR,
              "targetUids": [p["uid"] for p in plan["targets"]], "preservedVacantUids": [p["uid"] for p in plan["protected"]]}, times=("startedAt",))])
    try:
        # Keep every unrelated live rule. Creating a ruleset compiles it before deployment.
        compiled = rules_api(api, f"projects/{PROJECT}/rulesets", {"source": {"files": [{"name": files[0]["name"], "content": updated}]}})
        need(rules_api(api, RELEASE)["rulesetName"] == release["rulesetName"], "Rules changed concurrently; stopped.")
        rules_api(api, RELEASE, {"release": {"name": RELEASE, "rulesetName": compiled["name"]}, "updateMask": "rulesetName"}, "PATCH")
        need(rules_api(api, RELEASE)["rulesetName"] == compiled["name"], "Rules publication could not be verified.")
        rules_deployed_at = time.monotonic()
        print("[DONE] Server-side first-password gate deployed; existing sales scopes retained.", flush=True)
        # Block sales first, BEFORE resetting any password or enabling any identity.
        by_uid = {fields(d)["uid"]: d for d in plan["docs"]}
        writes = [verify(d) for d in [plan["master"], plan["release"]] + plan["manifests"]]
        writes += [verify(d) for d in plan["docs"] if vacant(fields(d))]
        writes += [write(f"users/{p['uid']}", {"active": False, "passwordChangeRequired": True, "enrollmentId": batch,
                     "enrollmentStatus": "preparing"}, by_uid[p["uid"]], ("enrolledAt",)) for p in plan["targets"]]
        api.commit(writes)
        cutoffs = {}
        for p in plan["targets"]:
            uid = p["uid"]
            need(api.lookup(uid) == plan["identities"][uid], f"Authentication changed: {p['id']}")
            cutoff = max(int(time.time()) + 2, p["credentialsValidAfter"] + 1, plan["identities"][uid]["validSince"] + 1)
            result = api.call(f"{AUTH}:update", {"localId": uid, "password": TEMPORARY, "disableUser": False, "validSince": str(cutoff)})
            need(result.get("localId") == uid, "Unexpected enrollment identity response.")
            actual = api.lookup(uid)
            need(actual["disabled"] is False, f"Account enabling failed: {p['id']}")
            cutoffs[uid] = max(cutoff, actual["validSince"])
            print(f"[ENROLLED] {p['id']} - first password change required", flush=True)
        delay = max(cutoffs.values()) - time.time() + .1
        need(delay < 60, "Unexpected future authentication timestamp.")
        if delay > 0:
            time.sleep(delay)
        while time.monotonic() - rules_deployed_at < 90:
            print("Waiting for the newly deployed server gate to propagate; sales access remains blocked…", flush=True)
            time.sleep(min(10, 90 - (time.monotonic() - rules_deployed_at)))
        current = {fields(d)["uid"]: d for d in api.listing("users")}
        need(set(current) == set(by_uid), "Registry changed during enrollment.")
        for p in plan["targets"]:
            expected = {**p, "active": False, "passwordChangeRequired": True, "enrollmentId": batch, "enrollmentStatus": "preparing"}
            actual = fields(current[p["uid"]]); actual.pop("enrolledAt", None)
            expected.pop("enrolledAt", None)
            need(actual == expected, f"Employee changed during enrollment: {p['id']}")
        for p in plan["protected"]:
            need(current[p["uid"]] == by_uid[p["uid"]] and api.lookup(p["uid"]) == plan["protected_auth"][p["uid"]], "Vacant changed externally.")
        lock, audit = api.get(LOCK), api.get(audit_path)
        need(fields(lock).get("requestId") == batch and fields(lock).get("status") == "executing", "Enrollment lock changed.")
        entries = [entry for entry in fields(plan["directory"])["accounts"] if entry["id"] not in {p["id"] for p in plan["targets"]}]
        entries += [{k: p[k] for k in ("id", "name", "role")} for p in plan["targets"]]
        writes = [verify(d) for d in [plan["master"], plan["release"]] + plan["manifests"]]
        writes += [verify(current[p["uid"]]) for p in plan["protected"]]
        writes += [write(f"users/{p['uid']}", {"active": True, "salesYears": [YEAR], "credentialsValidAfter": cutoffs[p["uid"]],
                    "credentialsRotated": True, "enrollmentStatus": "ready"}, current[p["uid"]]) for p in plan["targets"]]
        writes += [write(DIRECTORY, {"accounts": entries}, plan["directory"]),
                   write(audit_path, {"status": "completed", "enrolledCount": len(plan["targets"]), "rulesetName": compiled["name"]}, audit, ("completedAt",)),
                   write(LOCK, {"status": "idle"}, lock, ("completedAt",))]
        api.commit(writes)
        for p in plan["targets"]:
            state = fields(api.get(f"users/{p['uid']}"))
            need(state.get("enrollmentId") == batch and state.get("passwordChangeRequired") is True
                 and state.get("active") is True and state.get("salesYears") == [YEAR], "Enrollment verification failed.")
        need(fields(api.get(DIRECTORY))["accounts"] == entries, "Directory publication not verified.")
        print(f"[DONE] {len(plan['targets'])} named accounts enrolled; {len(plan['protected'])} Vacant unchanged. Sales stay blocked until personal passwords are set.", flush=True)
    except BaseException:
        # Never silently re-run resets or restore an access gate after partial Auth work.
        try:
            lock, audit = api.get(LOCK), api.get(audit_path)
            if fields(audit).get("status") != "completed" and fields(lock).get("requestId") == batch:
                api.commit([write(LOCK, {"status": "needs_review"}, lock), write(audit_path, {"status": "needs_review"}, audit)])
        finally:
            print(f"REVIEW REQUIRED: {audit_path}. Do not repeat --enroll; inspect the backed-up snapshot and operation state.", file=sys.stderr)
        raise


def load_crypto():
    try:
        from cryptography.hazmat.primitives.asymmetric import rsa, padding
        from cryptography.hazmat.primitives import serialization, hashes
        return rsa, padding, serialization, hashes
    except ImportError:
        raise RuntimeError("Install the worker dependency first: python3 -m pip install --user cryptography") from None


def pending(api):
    result = api.call(f"{FS}/{BRIDGE}:runQuery", {"structuredQuery": {"from": [{"collectionId": "requests"}],
        "where": {"fieldFilter": {"field": {"fieldPath": "status"}, "op": "EQUAL", "value": {"stringValue": "pending"}}}, "limit": 10}})
    return [r["document"] for r in result if "document" in r]


def process(api, request, key_id, private_key, padding, hashes):
    r = fields(request)
    uid = r.get("uid", "")
    need(re.fullmatch(r"dad-[a-z0-9][a-z0-9_-]{1,63}", uid) and request["name"] == f"{ROOT}/{QUEUE}/{uid}", "Invalid queued identity.")
    path = f"{QUEUE}/{uid}"
    profile_doc = api.get(f"users/{uid}", True)
    p = fields(profile_doc)
    if not p or vacant(p) or not p.get("active") or p.get("passwordChangeRequired") is not True or p.get("enrollmentId") != r.get("enrollmentId"):
        api.commit([write(path, {"status": "rejected", "ciphertext": None}, request)])
        return
    created = dt.datetime.fromisoformat(r["createdAt"].replace("Z", "+00:00")).timestamp()
    if r.get("keyId") != key_id or not 0 <= time.time() - created < 180:
        api.commit([write(path, {"status": "expired", "ciphertext": None}, request)])
        return
    password = None
    payload = None
    try:
        raw = base64.b64decode(r["ciphertext"], validate=True)
        need(len(raw) == 384, "Invalid ciphertext length.")
        payload = json.loads(private_key.decrypt(raw, padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None)))
        password = payload.pop("password", None)
        need(payload == {"uid": uid, "enrollmentId": p["enrollmentId"], "keyId": key_id}, "Encrypted identity mismatch.")
        need(isinstance(password, str) and re.fullmatch(r"[\x21-\x7e]{6,64}", password) and password != TEMPORARY, "Invalid personal password.")
    except Exception:
        password = None
        api.commit([write(path, {"status": "rejected", "ciphertext": None}, request)])
        return
    lock = api.get(LOCK, True)
    if lock and fields(lock).get("status") != "idle":
        return  # Another administrative operation owns the lock; retry the pending request later.
    account = api.lookup(uid)
    if account["disabled"] or account["email"].lower() != f"{p['id']}@dad-sales.invalid":
        api.commit([write(path, {"status": "rejected", "ciphertext": None}, request)])
        return
    operation = uuid.uuid4().hex
    audit_path = f"auditLogs/first-password-{operation}"
    api.commit([verify(profile_doc), write(LOCK, {"schema": 1, "status": "executing", "requestId": operation,
               "targetUid": uid, "runner": "first-password-worker-v1"}, lock, ("startedAt",)),
               write(path, {"status": "processing"}, request),
               write(audit_path, {"schema": 1, "operation": "first-password", "status": "executing", "targetUid": uid}, times=("startedAt",))])
    try:
        cutoff = max(int(time.time()) + 2, p["credentialsValidAfter"] + 1, account["validSince"] + 1)
        need(cutoff - time.time() < 60, "Unexpected future session cutoff.")
        result = api.call(f"{AUTH}:update", {"localId": uid, "password": password, "disableUser": True, "validSince": str(cutoff)})
        password = None
        need(result.get("localId") == uid, "Unexpected password update response.")
        actual = api.lookup(uid)
        need(actual["disabled"], "Password update lock not verified.")
        cutoff = max(cutoff, actual["validSince"])
        delay = cutoff - time.time() + .1
        need(delay < 60, "Unexpected future Auth cutoff.")
        if delay > 0:
            time.sleep(delay)
        api.change(uid, False)
        current = api.get(f"users/{uid}")
        need(current == profile_doc, "Employee changed while password was being set.")
        lock, req, audit = api.get(LOCK), api.get(path), api.get(audit_path)
        need(fields(lock).get("requestId") == operation and fields(lock).get("status") == "executing"
             and fields(req).get("status") == "processing", "Password operation lock changed.")
        api.commit([write(f"users/{uid}", {"passwordChangeRequired": False, "credentialsRotated": True,
                    "credentialsValidAfter": cutoff, "enrollmentStatus": "completed"}, current, ("firstPasswordChangedAt",)),
                    write(path, {"status": "completed", "ciphertext": None}, req, ("completedAt",)),
                    write(audit_path, {"status": "completed"}, audit, ("completedAt",)),
                    write(LOCK, {"status": "idle"}, lock, ("completedAt",))])
        final = fields(api.get(f"users/{uid}"))
        need(final.get("passwordChangeRequired") is False and final.get("credentialsValidAfter") == cutoff
             and api.lookup(uid)["disabled"] is False, "Personal password completion not verified.")
        print(f"[COMPLETED] Personal password set: {p['id']}", flush=True)
    except BaseException:
        try:
            lock, req, audit = api.get(LOCK), api.get(path), api.get(audit_path)
            if fields(audit).get("status") != "completed" and fields(lock).get("requestId") == operation:
                api.commit([write(LOCK, {"status": "needs_review"}, lock), write(path, {"status": "needs_review", "ciphertext": None}, req),
                            write(audit_path, {"status": "needs_review"}, audit)])
        finally:
            print(f"REVIEW REQUIRED: {audit_path}; worker stopped to preserve the operation state.", file=sys.stderr)
        raise
    finally:
        password = None
        payload = None


def serve(api):
    rsa, padding, serialization, hashes = load_crypto()
    old = api.get(BRIDGE, True)
    need(not old or fields(old).get("status") != "online" or fields(old).get("expiresAt", 0) <= time.time(),
         "Another first-password worker is online. Stop it or wait for its heartbeat to expire.")
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=3072)
    public = base64.b64encode(private_key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)).decode()
    key_id = uuid.uuid4().hex
    last_heartbeat, last_auth = 0, time.monotonic()
    print("FIRST-PASSWORD WORKER ONLINE. Keep this Cloud Shell session running during employee onboarding. Ctrl+C stops it.", flush=True)
    try:
        while True:
            if time.monotonic() - last_auth > 1800:
                api.token = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
                last_auth = time.monotonic()
            if time.monotonic() - last_heartbeat > 50:
                old = api.get(BRIDGE, True)
                need(not old or fields(old).get("keyId") == key_id or fields(old).get("expiresAt", 0) <= time.time(), "Worker lease belongs to another session.")
                api.commit([write(BRIDGE, {"schema": 1, "status": "online", "algorithm": "RSA-OAEP-3072-SHA256", "keyId": key_id,
                             "publicKey": public, "expiresAt": int(time.time()) + 120}, old)])
                last_heartbeat = time.monotonic()
            for request in pending(api):
                process(api, request, key_id, private_key, padding, hashes)
            time.sleep(20)
    finally:
        try:
            old = api.get(BRIDGE, True)
            if old and fields(old).get("keyId") == key_id:
                api.commit([write(BRIDGE, {"status": "offline", "expiresAt": 0}, old)])
        except Exception:
            pass  # A missed heartbeat expires automatically; never bypass the first-login gate.


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--enroll", action="store_true", help="One-time backup, rule augmentation, and temporary-password enrollment.")
    parser.add_argument("--serve", action="store_true", help="Run the trusted encrypted first-password worker.")
    args = parser.parse_args()
    need(args.enroll or args.serve, "Use --enroll --serve once; use --serve on later starts.")
    load_crypto()  # Verify dependency BEFORE any production mutation.
    api = Api()
    if args.enroll:
        enroll(api)
    if args.serve:
        serve(api)


if __name__ == "__main__":
    try:
        main()
    except (Exception, KeyboardInterrupt) as error:
        print(f"STOP: {error}", file=sys.stderr, flush=True)
        sys.exit(1)
