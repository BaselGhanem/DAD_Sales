import assert from 'node:assert/strict';
import {perform} from '../admin-hosting/public/management-lifecycle.js';
import {data,encode} from '../admin-hosting/public/management-api.js';
const y='2026',uid='dad-example',id='example', lockPath='system/account-operations-lock',dirPath='loginDirectory/accounts',profilePath='users/'+uid,queue='system/user-management/requests';
const p={uid,id,name:'Synthetic',role:'rep',team:'',teams:[],active:true,scopeVersion:1,credentialsRotated:true,credentialsValidAfter:100,passwordChangeRequired:true,salesYears:[y]};
const publicEntry={id,name:p.name,role:p.role};
const before={uid,disabled:false,validSince:100,passwordUpdatedAt:90001};
for(const scenario of ['explicit-rejection','timeout','changed-password','missing-marker','changed-directory']){
 const m=new Map(),root='projects/dad-sales-50d3a/databases/(default)/documents/';
 const field=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,encode(v)]));
 let seq=0;
 const put=(path,fields)=>m.set(path,{name:root+path,fields:field(fields),updateTime:new Date(1700000000000+seq++).toISOString()});
 put(profilePath,p);put(dirPath,{accounts:[publicEntry]});put(lockPath,{status:'idle'});
 put('userData/'+uid+'/years/'+y,{schema:1,year:y,revision:'u1',sourceRevision:'r1',days:{today:true},ownRows:1,accessScope:{version:1,uid,id,name:p.name,role:p.role,team:'',teams:[]},scope:JSON.stringify([uid,id,p.name,p.role,'',[],1])});
 put('masterData/staging-'+y,{schema:1,year:y,revision:'r1'});put('system/distribution-'+y,{schema:1,year:y,accounts:1,sourceRevision:'r1'});
 let calls=0,auth={...before};
 if(scenario==='missing-marker')auth.passwordUpdatedAt=0;
 const api={get:async k=>m.get(k),list:async k=>[...m.entries()].filter(([path])=>path.startsWith(k+'/')).map(([,v])=>v),lookup:async()=>({...auth}),
  change:async()=>{calls++;if(scenario==='timeout')throw new Error('Abort');if(scenario==='changed-password')auth.passwordUpdatedAt++;
   if(scenario==='changed-directory')put(dirPath,{accounts:[{id:'other',name:'Other',role:'rep'}]});
   throw Object.assign(new Error('Authentication update failed'),{httpStatus:403,apiLabel:'Authentication update'});},
  commit:async writes=>{for(const w of writes){const k=(w.verify??w.update.name).slice(root.length),prev=m.get(k),pre=w.currentDocument;
   if(pre?.updateTime)assert.equal(prev?.updateTime,pre.updateTime);if(pre?.exists===false)assert.equal(prev,undefined);}
   for(const w of writes){if(w.verify)continue;const k=w.update.name.slice(root.length);put(k,{...(w.updateMask?data(m.get(k)):{}),...data(w.update)});}}
 };
 const ok=scenario==='explicit-rejection';
 await assert.rejects(perform(api,{operation:'password',id,input:{},password:'test-only-password',expected:p}),ok?/Original access restored/:/REVIEW REQUIRED/);
 assert.equal(calls,1);assert.equal(data(m.get(lockPath)).status,ok?'idle':'needs_review');assert.equal(data(m.get(profilePath)).active,ok);
 const req=data([...m.entries()].find(([key])=>key.startsWith(queue+'/'))[1]);assert.equal(req.status,ok?'cancelled':'needs_review');assert.equal(req.failurePhase,'authentication-update');
 if(ok)assert.deepEqual(data(m.get(dirPath)).accounts,[publicEntry]);
 console.log('PASS',scenario);
}
