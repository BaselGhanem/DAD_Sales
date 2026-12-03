"""Run only inside the isolated demo Firestore emulator, never production."""
import base64
import json
import os
import time
import urllib.request
import urllib.error
from onboarding_common import encode

host=os.environ.get("FIRESTORE_EMULATOR_HOST")
if not host:
    raise SystemExit("FIRESTORE_EMULATOR_HOST is required; production execution is forbidden.")
project="demo-dad-onboarding"
root=f"projects/{project}/databases/(default)/documents"
url=f"http://{host}/v1/{root}"
uid="dad-mr000"; other="dad-mr001";now=int(time.time())


def token(who,auth_time):
    def b64(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip("=")
    return b64({"alg":"none","typ":"JWT"})+"."+b64({"sub":who,"user_id":who,"aud":project,
        "iss":f"https://securetoken.google.com/{project}","iat":now,"exp":now+3600,"auth_time":auth_time,
        "firebase":{"sign_in_provider":"password","identities":{}}})+"."


def call(path,auth="owner",body=None,method=None):
    req=urllib.request.Request(url+path,data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization":f"Bearer {auth}","Content-Type":"application/json"},method=method or ("GET" if body is None else "POST"))
    try:
        with urllib.request.urlopen(req,timeout=30) as r:return r.status,json.load(r)
    except urllib.error.HTTPError as e:return e.code,json.load(e)


def seed(path,data):
    status,r=call("/"+path,body={"fields":{k:encode(v) for k,v in data.items()}},method="PATCH")
    assert status==200,r


def check(label,path,auth,expected,body=None):
    status,r=call(path,auth,body)
    assert status==expected,f"{label}: expected {expected}, got {status}: {r}"
    print("PASS:",label)


p=dict(uid=uid,id="mr000",name="Test employee",role="rep",team="A",teams=[],scopeVersion=1,
       active=True,credentialsRotated=True,credentialsValidAfter=now-20,salesYears=["2026"],
       passwordChangeRequired=True,enrollmentId="batch")
scope={k:p[k] for k in ("uid","id","name","role","team","teams")};scope["version"]=1
m=dict(schema=1,year="2026",accessScope=scope,days={"2026-01-01":{"hash":"hash","chunks":1}})
seed(f"users/{uid}",p)
seed(f"userData/{uid}/years/2026",m)
seed(f"userData/{uid}/years/2026/chunks/day-0",dict(schema=1,date="2026-01-01",hash="hash",index=0))
seed("system/password-onboarding",dict(status="online",keyId="key",expiresAt=now+120,publicKey="test"))
old=token(uid,now-10); stranger=token(other,now)
check("own pending profile readable",f"/users/{uid}",old,200)
check("pending manifest blocked",f"/userData/{uid}/years/2026",old,403)
check("pending sales chunk blocked",f"/userData/{uid}/years/2026/chunks/day-0",old,403)
check("pending owner can read bridge","/system/password-onboarding",old,200)
check("other employee cannot read bridge","/system/password-onboarding",stranger,403)
changes={"update":{"name":f"{root}/users/{uid}","fields":{"passwordChangeRequired":{"booleanValue":False}}},"updateMask":{"fieldPaths":["passwordChangeRequired"]}}
check("employee cannot clear access gate",":commit",old,403,{"writes":[changes]})


def request_for(who,extra=None):
    values=dict(uid=who,enrollmentId="batch",keyId="key",ciphertext="A"*512,status="pending")
    if extra:values.update(extra)
    return {"writes":[{"update":{"name":f"{root}/system/password-onboarding/requests/{who}","fields":{k:encode(v) for k,v in values.items()}},
              "updateTransforms":[{"fieldPath":"createdAt","setToServerValue":"REQUEST_TIME"}]}]}


check("cannot submit for another employee",":commit",old,403,request_for(other))
check("cannot inject approved flag in request",":commit",old,403,request_for(uid,{"passwordChangeRequired":False}))
check("cannot forge completed request",":commit",old,403,request_for(uid,{"status":"completed"}))
check("owner can submit own encrypted request",":commit",old,200,request_for(uid))
check("pending request cannot be overwritten",":commit",old,403,request_for(uid))
p.update(passwordChangeRequired=False,credentialsValidAfter=now-5)
seed(f"users/{uid}",p)
check("old bootstrap session stays blocked",f"/userData/{uid}/years/2026",old,403)
fresh=token(uid,now)
check("fresh personal session can read manifest",f"/userData/{uid}/years/2026",fresh,200)
check("fresh personal session can read own chunk",f"/userData/{uid}/years/2026/chunks/day-0",fresh,200)
check("another employee still cannot read sales",f"/userData/{uid}/years/2026",stranger,403)
check("completed employee cannot enqueue another first password",":commit",fresh,403,request_for(uid))
p.pop("passwordChangeRequired");seed(f"users/{uid}",p)
check("profiles without new flag keep existing access",f"/userData/{uid}/years/2026",fresh,200)
print("ALL FIRST-LOGIN RULES TESTS PASSED - EMULATOR ONLY")
