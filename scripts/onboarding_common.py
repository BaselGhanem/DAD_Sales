"""Restricted administrative REST helpers for first-login enrollment."""
import datetime as dt

import json

import os

from pathlib import Path

import re

import subprocess

import sys

import time

import urllib.error

import urllib.request

PROJECT = "dad-sales-50d3a"

YEAR = "2026"

ROOT = f"projects/{PROJECT}/databases/(default)/documents"

FS = f"https://firestore.googleapis.com/v1/{ROOT}"

AUTH = f"https://identitytoolkit.googleapis.com/v1/projects/{PROJECT}/accounts"

DIRECTORY = "loginDirectory/accounts"

LOCK = "system/account-operations-lock"

ROLES = {"rep", "supervisor", "chronic", "anti-infective", "country-manager", "commercial-manager"}

def need(condition, message):
    if not condition:
        raise RuntimeError(message)

def decode(value):
    for k in ("stringValue", "booleanValue", "timestampValue", "doubleValue"):
        if k in value:
            return value[k]
    if "integerValue" in value:
        return int(value["integerValue"])
    if "nullValue" in value:
        return None
    if "arrayValue" in value:
        return [decode(x) for x in value["arrayValue"].get("values", [])]
    if "mapValue" in value:
        return {k: decode(v) for k, v in value["mapValue"].get("fields", {}).items()}
    raise RuntimeError("Unsupported document value; no changes made by decoder.")

def fields(doc):
    return {k: decode(v) for k, v in doc.get("fields", {}).items()} if doc else None

def encode(value):
    if value is None:
        return {"nullValue": None}
    if type(value) is bool:
        return {"booleanValue": value}
    if type(value) is int:
        return {"integerValue": str(value)}
    if isinstance(value, str):
        return {"stringValue": value}
    if isinstance(value, list):
        return {"arrayValue": {"values": [encode(x) for x in value]}}
    if isinstance(value, dict):
        return {"mapValue": {"fields": {k: encode(v) for k, v in value.items()}}}
    raise RuntimeError("Unsupported outgoing value.")

def write(path, values, old=None, times=()):
    result = {"update": {"name": f"{ROOT}/{path}", "fields": {k: encode(v) for k, v in values.items()}},
              "currentDocument": {"updateTime": old["updateTime"]} if old else {"exists": False}}
    if old:
        result["updateMask"] = {"fieldPaths": list(values)}
    if times:
        result["updateTransforms"] = [{"fieldPath": k, "setToServerValue": "REQUEST_TIME"} for k in times]
    return result

def verify(doc):
    return {"verify": doc["name"], "currentDocument": {"updateTime": doc["updateTime"]}}

class Api:
    def __init__(self):
        project = subprocess.check_output(["gcloud", "config", "get-value", "project"], text=True).strip()
        need(project == PROJECT, f"Select project {PROJECT} first. Current project: {project}")
        self.token = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()

    def call(self, url, body=None, missing=False):
        need(url.startswith(FS) or url.startswith(AUTH), "Unexpected API destination.")
        request = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(),
                    headers={"Authorization": f"Bearer {self.token}", "Content-Type": "application/json",
                             "x-goog-user-project": PROJECT},
                    method="GET" if body is None else "POST")
        try:
            with urllib.request.urlopen(request, timeout=45) as response:
                return json.load(response)
        except urllib.error.HTTPError as exc:
            if missing and exc.code == 404:
                return None
            # Do not print response payloads, tokens, or Authentication internals.
            raise RuntimeError(f"Google API HTTP {exc.code}; request stopped.") from None

    def get(self, path, missing=False):
        return self.call(f"{FS}/{path}", missing=missing)

    def listing(self, path):
        from urllib.parse import urlencode
        result, token = [], ""
        for _ in range(30):
            query = {"pageSize": 100}
            if token:
                query["pageToken"] = token
            page = self.call(f"{FS}/{path}?{urlencode(query)}")
            result.extend(page.get("documents", []))
            token = page.get("nextPageToken")
            if not token:
                return result
        raise RuntimeError("Pagination limit reached.")

    def commit(self, writes):
        need(len(writes) <= 450, "Operation exceeds safe transaction size.")
        return self.call(f"{FS}:commit", {"writes": writes})

    def lookup(self, uid):
        users = self.call(f"{AUTH}:lookup", {"localId": [uid]}).get("users", [])
        need(len(users) == 1 and users[0].get("localId") == uid, f"Authentication identity missing: {uid}")
        u = users[0]
        return {"uid": uid, "email": u.get("email", ""), "disabled": u.get("disabled", False),
                "validSince": int(u.get("validSince") or 0)}

    def change(self, uid, disabled, cutoff=None):
        body = {"localId": uid, "disableUser": disabled}
        if cutoff is not None:
            body["validSince"] = str(cutoff)
        result = self.call(f"{AUTH}:update", body)
        need(result.get("localId") == uid, f"Unexpected Auth update response: {uid}")
        actual = self.lookup(uid)
        need(actual["disabled"] is disabled, f"Auth state not verified: {uid}")
        return actual

def entry(p):
    return {k: p[k] for k in ("id", "name", "role")}

def vacant(p):
    return str(p.get("name", "")).strip().casefold().startswith("vacant")


def prepare(api):
    docs = api.listing("users")
    profiles = [fields(d) for d in docs]
    need(len(profiles) == 56, "Employee registry changed from 56; review before bulk activation.")
    need(len({p.get("uid") for p in profiles}) == len(profiles), "Duplicate employee identity.")
    for d, p in zip(docs, profiles):
        need(isinstance(p.get("id"), str) and re.fullmatch(r"[a-z0-9][a-z0-9_-]{1,63}", p["id"])
             and p.get("uid") == f"dad-{p['id']}" and d["name"] == f"{ROOT}/users/{p['uid']}"
             and p.get("role") in ROLES and isinstance(p.get("name"), str) and p["name"].strip()
             and type(p.get("active")) is bool, "Invalid employee identity or state.")
    directory, lock = api.get(DIRECTORY), api.get(LOCK, True)
    need(not lock or fields(lock).get("status") == "idle", "Account-operation lock is not idle; resolve its existing operation first.")
    need(not any(fields(r).get("status") not in ("completed", "cancelled")
                 for r in api.listing("system/user-management/requests")), "Unresolved lifecycle requests exist.")
    entries = fields(directory).get("accounts")
    need(isinstance(entries, list) and sorted(entries, key=lambda x: x["id"]) ==
         sorted([entry(p) for p in profiles if p["active"]], key=lambda x: x["id"]), "Login directory does not match active profiles.")
    targets = [p for p in profiles if not vacant(p)]
    need(not any(p.get("enrollmentId") for p in targets), "First-login enrollment already exists; do not reset existing personal passwords. Use --serve only.")
    protected = [p for p in profiles if vacant(p)]
    master, release = api.get(f"masterData/staging-{YEAR}"), api.get(f"system/distribution-{YEAR}")
    m, r = fields(master), fields(release)
    need(m.get("schema") == r.get("schema") == 1 and m.get("year") == r.get("year") == YEAR
         and m.get("revision") and m["revision"] == r.get("sourceRevision") and r.get("accounts") == len(profiles),
         "Current 2026 distribution is not aligned; activation stopped.")
    manifests, identities = [], {}
    for p in targets:
        need(p.get("credentialsRotated") is True and type(p.get("credentialsValidAfter")) is int
             and p["credentialsValidAfter"] > 0, f"Credential readiness missing: {p['id']}")
        need(isinstance(p.get("salesYears"), list) and all(y == YEAR for y in p["salesYears"]),
             f"Unexpected year approval: {p['id']}")
        need(type(p.get("scopeVersion")) is int and p["scopeVersion"] >= 1
             and isinstance(p.get("team"), str) and isinstance(p.get("teams"), list), f"Invalid scope: {p['id']}")
        if p.get("representativeRenameAt"):
            renamed = dt.datetime.fromisoformat(p["representativeRenameAt"].replace("Z", "+00:00")).timestamp()
            need(p["credentialsValidAfter"] > max(renamed, p.get("renameCredentialBaseline", 0)),
                 f"Password must be updated after rename: {p['id']}")
        snapshot = api.get(f"userData/{p['uid']}/years/{YEAR}")
        x = fields(snapshot)
        scope = {k: p[k] for k in ("uid", "id", "name", "role", "team", "teams")}
        scope["version"] = p["scopeVersion"]
        expected_key = json.dumps([p[k] for k in ("uid", "id", "name", "role", "team", "teams", "scopeVersion")],
                                  ensure_ascii=False, separators=(",", ":"))
        need(x.get("schema") == 1 and x.get("year") == YEAR and x.get("revision")
             and x.get("sourceRevision") == m["revision"] and x.get("accessScope") == scope
             and x.get("scope") == expected_key and x.get("testOnly") is not True
             and isinstance(x.get("days"), dict)
             and type(x.get("ownRows")) is int and x["ownRows"] >= 0
             and (bool(x["days"]) or x["ownRows"] == 0 and x.get("comparisonRows", 0) == 0),
             f"Distribution not ready: {p['id']}")
        manifests.append(snapshot)
        a = api.lookup(p["uid"])
        need(a["email"].lower() == f"{p['id']}@dad-sales.invalid" and a["disabled"] is (not p["active"]),
             f"Inactive profile/Auth mismatch: {p['id']}")
        identities[p["uid"]] = a
    # Capture Vacant state for exact comparison; never include it in update requests.
    protected_auth = {p["uid"]: api.lookup(p["uid"]) for p in protected}
    return dict(docs=docs, profiles=profiles, targets=targets, protected=protected, directory=directory,
                lock=lock, master=master, release=release, manifests=manifests,
                identities=identities, protected_auth=protected_auth)

def backup(plan, batch):
    path = Path.home() / f"dad_before_bulk_{batch}.json"
    payload = json.dumps({"project": PROJECT, "year": YEAR, "batch": batch, "snapshot": plan}, ensure_ascii=False, indent=2)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(payload)
        f.flush()
        os.fsync(f.fileno())
    need(json.loads(path.read_text(encoding="utf-8"))["snapshot"] == plan, "Backup verification failed.")
    print(f"[SAVED] Restricted-permission activation snapshot: {path}", flush=True)
    return path
