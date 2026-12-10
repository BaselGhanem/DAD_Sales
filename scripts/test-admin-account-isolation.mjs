import assert from 'node:assert/strict';
import {perform,accountOperationGate} from '../admin-hosting/public/management-lifecycle.js';
import {data,encode} from '../admin-hosting/public/management-api.js';
const lockPath='system/account-operations-lock',dirPath='loginDirectory/accounts',queue='system/user-management/requests';
const q={uid:'dad-review',id:'review',name:'Under review',role:'rep',team:'',teams:[],active:false,scopeVersion:1,credentialsValidAfter:100,credentialsRotated:true,salesYears:[]};
const p={...q,uid:'dad-other',id:'other',name:'Other employee',active:true};
const hold={status:'needs_review',requestId:'prior',targetUid:q.uid};
const journal={status:'needs_review',targetUid:q.uid,targetId:q.id,runner:'isolated-oauth-web'};
const entry=p=>({id:p.id,name:p.name,role:p.role});
assert.equal(accountOperationGate(hold,[{...journal,requestId:'prior'}],[q,p],[entry(p)]).blocked,false);
assert.equal(accountOperationGate(hold,[],[q,p],[entry(p)]).blocked,true);
assert.equal(accountOperationGate(hold,[{...journal,requestId:'prior'}],[q,p],[entry(p),entry(q)]).blocked,true);
for(const scenario of ['unrelated-suspend','unrelated-failure','same-target','stale-review']){
 const docs=new Map(),root='projects/dad-sales-50d3a/databases/(default)/documents/';
 let seq=0,authCalls=0;
 const put=(path,fields)=>docs.set(path,{name:root+path,updateTime:new Date(1796880000000+seq++).toISOString(),fields:Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,encode(v)]))});
 put(lockPath,hold);put(dirPath,{accounts:[entry(p)]});
 put('users/'+q.uid,q);put('users/'+p.uid,p);
 if(scenario!=='stale-review')put(queue+'/prior',journal);
 const api={get:async k=>docs.get(k),list:async k=>[...docs.entries()].filter(([path])=>path.startsWith(k+'/')).map(([,v])=>v),lookup:async id=>({uid:'dad-'+id,disabled:false,validSince:100,passwordUpdatedAt:100001}),
  change:async (id,changes)=>{authCalls++;assert.equal(id,p.id);if(scenario==='unrelated-failure')throw Error('simulated interruption');return {uid:p.uid,disabled:true,validSince:Number(changes.validSince)}},
  commit:async writes=>{
   for(const w of writes){const k=(w.verify??w.update.name).slice(root.length),d=docs.get(k),pre=w.currentDocument;if(pre?.updateTime)assert.equal(d?.updateTime,pre.updateTime);if(pre?.exists===false)assert.equal(d,undefined);}
   for(const w of writes){if(w.verify)continue;const k=w.update.name.slice(root.length);put(k,{...(w.updateMask?data(docs.get(k)):{}),...data(w.update)});}
  }};
 const target=scenario==='same-target'?q:p;
 const realNow=Date.now;
 // A lagging browser clock must not stop a verified lifecycle action.
 Date.now=()=>1796880000000-3600000;
 try{
  const work=perform(api,{operation:'suspend',id:target.id,input:{},expected:target});
  if(scenario==='unrelated-suspend')assert.equal((await work).active,false);
  else await assert.rejects(work,scenario==='same-target'?/unresolved/:scenario==='stale-review'?/review state cannot/:/REVIEW REQUIRED/);
 }finally{Date.now=realNow;}
 assert.equal(authCalls,scenario.startsWith('unrelated')?1:0);
 assert.equal(data(docs.get(lockPath)).status,'needs_review');
 assert.equal(data(docs.get('users/'+q.uid)).active,false);
 if(scenario==='unrelated-failure')assert.equal(data(docs.get(lockPath)).targetUid,p.uid);
 else assert.equal(data(docs.get(lockPath)).requestId,'prior');
 if(scenario!=='stale-review')assert.equal(data(docs.get(queue+'/prior')).status,'needs_review');
 console.log('PASS',scenario);
}
