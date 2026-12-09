#!/usr/bin/env python3
"""Compile and append only announcement rules to the currently deployed rules."""
import json, subprocess, re, sys, urllib.request, urllib.error
from pathlib import Path
PROJECT='dad-sales-50d3a'
RELEASE=f'projects/{PROJECT}/releases/cloud.firestore'
TOKEN=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
def call(path, body=None, method=None):
    req=urllib.request.Request('https://firebaserules.googleapis.com/v1/'+path, data=None if body is None else json.dumps(body).encode(),headers={'Authorization':'Bearer '+TOKEN,'Content-Type':'application/json','x-goog-user-project':PROJECT},method=method or ('GET' if body is None else 'POST'))
    with urllib.request.urlopen(req,timeout=45) as r: return json.load(r)
def main():
    release=call(RELEASE); old=release['rulesetName']; files=call(old)['source']['files']
    if len(files)!=1: raise RuntimeError('Unexpected deployed rules bundle; stopped.')
    source=files[0]['content']; fragment=Path(__file__).with_name('announcements.rules.fragment').read_text().strip()
    if fragment in source: print('Announcement rules already deployed.'); return
    if 'announcementEmployee' in source or 'match /announcements/' in source: raise RuntimeError('Existing announcement rules differ; stopped.')
    if not all(x in source for x in ('function isOwner(uid)', 'function isAdmin()', 'function profile(uid)', "p.credentialsValidAfter", 'match /users/{uid}')): raise RuntimeError('Unexpected live rules; stopped.')
    end=re.search(r'\n\s*}\s*}\s*$',source)
    if not end: raise RuntimeError('Unexpected rule closing structure; stopped.')
    updated=source[:end.start()]+'\n    '+fragment+'\n'+source[end.start():]
    compiled=call(f'projects/{PROJECT}/rulesets',{'source':{'files':[{'name':files[0]['name'],'content':updated}]}})
    if call(RELEASE)['rulesetName']!=old: raise RuntimeError('Rules changed concurrently; stopped.')
    call(RELEASE,{'release':{'name':RELEASE,'rulesetName':compiled['name']},'updateMask':'rulesetName'},'PATCH')
    if call(RELEASE)['rulesetName']!=compiled['name']: raise RuntimeError('New rules not verified; check Firebase console.')
    print('Announcement rules deployed and verified; no sales data or unrelated rules changed.')
if __name__=='__main__':
    try: main()
    except Exception as e: sys.exit(str(e))
