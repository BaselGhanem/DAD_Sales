import assert from "node:assert/strict";
import {FirstPasswordWorker,createWorkerKey,approveFirstPassword} from '../admin-hosting/public/first-password-worker.js';
import {data,encode} from '../admin-hosting/public/management-api.js';

const root=`projects/dad-sales-50d3a/databases/(default)/documents`,BRIDGE=`system/password-onboarding`,QUEUE=`${BRIDGE}/requests`,LOCK=`system/account-operations-lock`;
class Api{
 constructor(){this.docs=new Map();this.accounts=new Map();this.version=0;this.passwordWrites=[];this.failPassword=false;this.loseFinalResponse=false;this.mutateDuringPassword=false;}
 put(path,value){this.docs.set(path,{name:`${root}/${path}`,updateTime:String(++this.version),fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encode(v)]))});}
 async get(path,missing=false){if(!this.docs.has(path)&&!missing)throw Error(`Missing ${path}`);return structuredClone(this.docs.get(path)||null);}
 async lookup(id){return structuredClone(this.accounts.get(id)||null);}
 async commit(writes){
  for(const w of writes){const path=(w.verify||w.update.name).slice(root.length+1),old=this.docs.get(path),pre=w.currentDocument;
   if(pre.updateTime)assert.equal(old?.updateTime,pre.updateTime,`Concurrent change: ${path}`);else assert.equal(old,undefined,`Already exists: ${path}`);
  }
  for(const w of writes){if(w.verify)continue;const path=w.update.name.slice(root.length+1),old=data(this.docs.get(path))||{};
   const next={...old,...data(w.update)};for(const t of w.updateTransforms||[])next[t.fieldPath]=new Date().toISOString();this.put(path,next);
  }
  if(this.loseFinalResponse&&writes.some(w=>w.update?.fields.passwordChangeRequired?.booleanValue===false)){this.loseFinalResponse=false;throw Error(`Injected lost commit response`);}
 }
 async change(id,changes){
  const a=this.accounts.get(id);assert(a);
  if(changes.password){assert.equal(data(this.docs.get(`users/${a.uid}`)).passwordChangeRequired,true,`Access must stay blocked during Auth update`);if(this.failPassword)throw Error(`Injected password failure`);this.passwordWrites.push({id,password:changes.password});}
  if(`disableUser` in changes)a.disabled=changes.disableUser;if(changes.validSince)a.validSince=Number(changes.validSince);
  if(this.mutateDuringPassword&&changes.password){this.mutateDuringPassword=false;const p=data(this.docs.get(`users/${a.uid}`));this.put(`users/${a.uid}`,{...p,team:`changed externally`});}
  return structuredClone(a);
 }
 async pendingFirstPasswords(){return [];}
}

async function fixture({password=`Personal-Password-123`,payloadUid,profile={},keyId}={}){
 const api=new Api(),key=await createWorkerKey(),uid=`dad-mr032`,p={uid,id:`mr032`,name:`عمر الليمون`,role:`rep`,team:`A`,teams:[],active:true,scopeVersion:1,salesYears:[`2026`],credentialsRotated:true,credentialsValidAfter:Math.floor(Date.now()/1000)-60,passwordChangeRequired:true,enrollmentId:`batch`,...profile};
 api.put(LOCK,{status:`idle`});api.put(BRIDGE,{status:`online`,keyId:key.keyId,expiresAt:Math.floor(Date.now()/1000)+120});api.put(`users/${uid}`,p);api.accounts.set(p.id,{uid,disabled:false,validSince:1});
 const publicKey=await crypto.subtle.importKey(`spki`,Uint8Array.from(atob(key.publicKey),c=>c.charCodeAt(0)),{name:`RSA-OAEP`,hash:`SHA-256`},false,[`encrypt`]);
 const bytes=new TextEncoder().encode(JSON.stringify({uid:payloadUid||uid,enrollmentId:`batch`,keyId:keyId||key.keyId,password}));
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:`RSA-OAEP`},publicKey,bytes));
 api.put(`${QUEUE}/${uid}`,{uid,enrollmentId:`batch`,keyId:keyId||key.keyId,ciphertext:btoa(String.fromCharCode(...cipher)),status:`pending`,createdAt:new Date(Date.now()-1000).toISOString()});
 return {api,key,uid,p,request:await api.get(`${QUEUE}/${uid}`)};
}
let passed=0;
async function test(name,run){await run();passed++;console.log(`PASS: ${name}`);}
const instant={wait:async()=>{}};

await test(`zero-sales employee can set a personal password without altering scope`,async()=>{
 const {api,key,request,uid,p}=await fixture();const r=await approveFirstPassword(api,request,key,instant);assert.equal(r.status,`completed`);
 const final=data(await api.get(`users/${uid}`));for(const k of [`uid`,`id`,`name`,`role`,`team`,`teams`,`active`,`scopeVersion`,`salesYears`])assert.deepEqual(final[k],p[k]);
 assert.equal(final.passwordChangeRequired,false);assert(final.credentialsValidAfter>p.credentialsValidAfter);assert.equal((await api.lookup(p.id)).disabled,false);assert.equal(data(await api.get(`${QUEUE}/${uid}`)).ciphertext,null);assert.equal(data(await api.get(LOCK)).status,`idle`);
});
await test(`temporary shared password is rejected without changing Authentication`,async()=>{const {api,key,request,uid}=await fixture({password:`202600`});assert.equal((await approveFirstPassword(api,request,key,instant)).status,`rejected`);assert.equal(api.passwordWrites.length,0);assert.equal(data(await api.get(`users/${uid}`)).passwordChangeRequired,true);});
await test(`ciphertext cannot claim another employee`,async()=>{const {api,key,request}=await fixture({payloadUid:`dad-mr001`});assert.equal((await approveFirstPassword(api,request,key,instant)).status,`rejected`);assert.equal(api.passwordWrites.length,0);});
await test(`Vacant account stays unchanged`,async()=>{const {api,key,request,uid}=await fixture({profile:{name:`Vacant S.A`}});const before=await api.get(`users/${uid}`);assert.equal((await approveFirstPassword(api,request,key,instant)).status,`rejected`);assert.deepEqual(await api.get(`users/${uid}`),before);assert.equal(api.passwordWrites.length,0);});
await test(`suspended employee cannot complete first-password setup`,async()=>{const {api,key,request}=await fixture({profile:{active:false}});assert.equal((await approveFirstPassword(api,request,key,instant)).status,`rejected`);assert.equal(api.passwordWrites.length,0);});
await test(`an old worker key expires instead of being trusted`,async()=>{const {api,key,request}=await fixture({keyId:`older-key`});assert.equal((await approveFirstPassword(api,request,key,instant)).status,`expired`);assert.equal(api.passwordWrites.length,0);});
await test(`existing administrative lock defers requests without touching passwords`,async()=>{const {api,key,request}=await fixture();api.put(LOCK,{status:`executing`,requestId:`someone-else`});assert.equal((await approveFirstPassword(api,request,key,instant)).status,`deferred`);assert.equal(api.passwordWrites.length,0);});
await test(`Auth failure leaves sales blocked and marks the operation for review`,async()=>{const {api,key,request,uid}=await fixture();api.failPassword=true;await assert.rejects(()=>approveFirstPassword(api,request,key,instant),/REVIEW REQUIRED/);assert.equal(data(await api.get(`users/${uid}`)).passwordChangeRequired,true);assert.equal(data(await api.get(LOCK)).status,`needs_review`);assert.equal(data(await api.get(`${QUEUE}/${uid}`)).status,`needs_review`);});
await test(`concurrent profile changes cannot clear the sales gate`,async()=>{const {api,key,request,uid}=await fixture();api.mutateDuringPassword=true;await assert.rejects(()=>approveFirstPassword(api,request,key,instant),/REVIEW REQUIRED/);assert.equal(data(await api.get(`users/${uid}`)).passwordChangeRequired,true);assert.equal(data(await api.get(LOCK)).status,`needs_review`);});
await test(`lost final response recognizes successful atomic completion`,async()=>{const {api,key,request,uid}=await fixture();api.loseFinalResponse=true;assert.equal((await approveFirstPassword(api,request,key,instant)).status,`completed`);assert.equal(data(await api.get(`users/${uid}`)).passwordChangeRequired,false);assert.equal(data(await api.get(LOCK)).status,`idle`);});
await test(`cannot start over a live Cloud Shell worker`,async()=>{const {api}=await fixture();const worker=new FirstPasswordWorker(api,{authorized:()=>true});await assert.rejects(()=>worker.start(),/Another password setup service/);assert.equal(worker.running,false);});
await test(`admin-tab start and stop use the compatible RSA bridge protocol`,async()=>{const {api}=await fixture();api.put(BRIDGE,{status:`offline`,expiresAt:0});const worker=new FirstPasswordWorker(api,{authorized:()=>true});worker.tick=async()=>{};await worker.start();const online=data(await api.get(BRIDGE));assert.equal(online.runner,`oauth-admin-tab`);assert.equal(online.algorithm,`RSA-OAEP-3072-SHA256`);assert.equal(online.status,`online`);assert(online.publicKey.length>300);await worker.stop();assert.equal(data(await api.get(BRIDGE)).status,`offline`);});
console.log(`${passed} browser onboarding integration tests passed. No external API calls.`);
