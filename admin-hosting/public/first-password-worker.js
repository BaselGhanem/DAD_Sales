import {data,write,verify,equal,identityOf} from "./management-api.js";

const BRIDGE=`system/password-onboarding`,QUEUE=`${BRIDGE}/requests`,LOCK=`system/account-operations-lock`;
const need=(condition,message)=>{if(!condition)throw Error(message);};
const now=()=>Math.floor(Date.now()/1000);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const isVacant=p=>String(p?.name||``).trim().toLowerCase().startsWith(`vacant`);
const toBase64=bytes=>btoa(String.fromCharCode(...bytes));
const fromBase64=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));

export async function createWorkerKey(){
 const pair=await crypto.subtle.generateKey({name:`RSA-OAEP`,modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:`SHA-256`},false,[`encrypt`,`decrypt`]);
 return {keyId:crypto.randomUUID().replaceAll(`-`,``),privateKey:pair.privateKey,publicKey:toBase64(new Uint8Array(await crypto.subtle.exportKey(`spki`,pair.publicKey)))};
}

export async function approveFirstPassword(api,request,key,{wait=sleep}={}){
 const r=data(request),uid=r?.uid;
 need(typeof uid===`string`&&/^dad-[a-z0-9][a-z0-9_-]{1,63}$/.test(uid)&&request.name.endsWith(`/${QUEUE}/${uid}`),`Invalid first-password request identity.`);
 const path=`${QUEUE}/${uid}`,profileDoc=await api.get(`users/${uid}`,true),p=data(profileDoc);
 const reject=async status=>{await api.commit([write(path,{status,ciphertext:null},request)]);return {status,uid};};
 if(!p||p.uid!==uid||isVacant(p)||p.active!==true||p.credentialsRotated!==true||p.passwordChangeRequired!==true||p.enrollmentId!==r.enrollmentId)return reject(`rejected`);
 identityOf(p.id);need(uid===`dad-${p.id}`,`Profile identity mismatch.`);
 const created=Date.parse(r.createdAt)/1000;
 if(r.keyId!==key.keyId||!Number.isFinite(created)||now()-created< -5||now()-created>=180)return reject(`expired`);
 let password=null,raw=null;
 try{
  need(typeof r.ciphertext===`string`&&r.ciphertext.length===512,`Invalid request ciphertext.`);
  raw=new Uint8Array(await crypto.subtle.decrypt({name:`RSA-OAEP`},key.privateKey,fromBase64(r.ciphertext)));
  const payload=JSON.parse(new TextDecoder(`utf-8`,{fatal:true}).decode(raw));password=payload.password;delete payload.password;
  need(equal(payload,{uid,enrollmentId:p.enrollmentId,keyId:key.keyId}),`Encrypted request identity mismatch.`);
  need(typeof password===`string`&&/^[\x21-\x7e]{6,64}$/.test(password)&&password!==`202600`,`Choose a personal password different from the temporary password.`);
 }catch{password=null;return reject(`rejected`);}finally{raw?.fill(0);}
 let started=false,operation=null,auditPath=null;
 try{
  const [lock,bridge,account]=await Promise.all([api.get(LOCK,true),api.get(BRIDGE),api.lookup(p.id)]);
  if(lock&&data(lock).status!==`idle`)return {status:`deferred`,uid};
  need(data(bridge).keyId===key.keyId&&data(bridge).status===`online`&&data(bridge).expiresAt>now(),`Password service lease changed or expired.`);
  if(!account||account.uid!==uid||account.disabled)return reject(`rejected`);
  const cutoff=Math.max(now()+2,p.credentialsValidAfter+1,account.validSince||0);
  need(Number.isSafeInteger(cutoff)&&cutoff>0&&cutoff<=now()+30,`Unexpected session timestamp. Check the administrator clock.`);
  operation=crypto.randomUUID();auditPath=`auditLogs/first-password-${operation}`;
  // All state guards and the global administrative lock are committed atomically.
  started=true;
  await api.commit([verify(profileDoc),verify(bridge),write(LOCK,{schema:1,status:`executing`,requestId:operation,targetUid:uid,runner:`oauth-first-password-v1`},lock,[`startedAt`]),
   write(path,{status:`processing`},request),write(auditPath,{schema:1,operation:`first-password`,status:`executing`,targetUid:uid,runner:`oauth-first-password-v1`},null,[`startedAt`])]);
  const changed=await api.change(p.id,{password,disableUser:true,validSince:String(cutoff)});password=null;
  const finalCutoff=Math.max(cutoff,changed.validSince||0);
  need(changed.disabled&&Number.isSafeInteger(finalCutoff)&&finalCutoff<=now()+30,`Password update could not be verified.`);
  await wait(Math.max(0,finalCutoff*1000-Date.now()+100));
  // Keep the sales gate closed until Authentication and the final registry commit agree.
  await api.change(p.id,{disableUser:false});
  const [current,latestLock,req,audit]=await Promise.all([api.get(`users/${uid}`),api.get(LOCK),api.get(path),api.get(auditPath)]);
  need(current.updateTime===profileDoc.updateTime&&data(latestLock).requestId===operation&&data(latestLock).status===`executing`&&data(req).status===`processing`,`Employee or operation changed during password setup.`);
  await api.commit([write(`users/${uid}`,{passwordChangeRequired:false,credentialsRotated:true,credentialsValidAfter:finalCutoff,enrollmentStatus:`completed`},current,[`firstPasswordChangedAt`]),
   write(path,{status:`completed`,ciphertext:null},req,[`completedAt`]),write(auditPath,{status:`completed`},audit,[`completedAt`]),write(LOCK,{status:`idle`},latestLock,[`completedAt`])]);
  const [end,identity]=await Promise.all([api.get(`users/${uid}`),api.lookup(p.id)]);
  need(data(end).passwordChangeRequired===false&&data(end).credentialsValidAfter===finalCutoff&&identity&&!identity.disabled,`Password completion could not be verified. Review its audit record.`);
  return {status:`completed`,uid,name:p.name,credentialsValidAfter:finalCutoff};
 }catch(error){
  if(started){
   try{
    const [lock,req,audit]=await Promise.all([api.get(LOCK,true),api.get(path,true),api.get(auditPath,true)]);
    if(audit&&data(audit).status===`completed`)return {status:`completed`,uid,name:p.name};
    if(lock&&req&&audit&&data(lock).requestId===operation&&data(lock).status===`executing`)await api.commit([write(LOCK,{status:`needs_review`},lock),write(path,{status:`needs_review`,ciphertext:null},req),write(auditPath,{status:`needs_review`},audit)]);
   }catch{}
   throw Error(`REVIEW REQUIRED: ${auditPath}. Check the account operation before retrying.`);
  }
  throw error;
 }finally{password=null;}
}

export class FirstPasswordWorker{
 constructor(api,{authorized=()=>false,paused=()=>false,onState=()=>{},onBusy=()=>{},onComplete=()=>{}}={}){
  this.api=api;this.authorized=authorized;this.paused=paused;this.onState=onState;this.onBusy=onBusy;this.onComplete=onComplete;
  this.running=false;this.processing=false;this.starting=false;this.key=null;this.timer=null;this.lastHeartbeat=0;this.completed=0;this.lastCompletion=``;
 }
 async start(){
  if(this.running||this.starting)return;
  need(this.authorized(),`Authorize Google with at least two minutes remaining before starting password setup.`);
  this.starting=true;this.onBusy(true);
  try{
   const [existing,lock]=await Promise.all([this.api.get(BRIDGE,true),this.api.get(LOCK,true)]);
   need(!lock||data(lock).status===`idle`,`Resolve the unfinished account operation before starting password setup.`);
   const b=data(existing);
   need(b?.mode!==`apps-script`,`Independent password setup is active. No administration tab or Cloud Shell worker is required.`);
   need(!b||b.status!==`online`||b.expiresAt<=now(),`Another password setup service is online. Stop the Cloud Shell worker first, or wait for its heartbeat to expire.`);
   this.key=await createWorkerKey();
   await this.api.commit([write(BRIDGE,{schema:1,status:`online`,algorithm:`RSA-OAEP-3072-SHA256`,keyId:this.key.keyId,publicKey:this.key.publicKey,expiresAt:now()+120,runner:`oauth-admin-tab`},existing)]);
   this.running=true;this.completed=0;this.lastCompletion=``;this.lastHeartbeat=Date.now();
   this.onState(`online`,`Password setup is online in this authorized tab. Keep it open during first-time employee setup.`);
  }catch(error){this.key=null;this.onState(`error`,error.message);throw error;}
  finally{this.starting=false;this.onBusy(false);}
  void this.tick();
 }
 async tick(){
  if(!this.running||this.processing)return;
  clearTimeout(this.timer);
  if(!this.authorized()){await this.stop();this.onState(`offline`,`Google authorization is expiring. Renew authorization and start setup again.`);return;}
  if(this.paused()){this.timer=setTimeout(()=>void this.tick(),3000);return;}
  this.processing=true;this.onBusy(true);
  try{
   // On a background-tab timer delay, renew our own lease or stop if another worker acquired it.
   await this.heartbeat();
   const pending=await this.api.pendingFirstPasswords();
   for(const request of pending){
    if(!this.running||!this.authorized())break;
    await this.heartbeat();
    const result=await approveFirstPassword(this.api,request,this.key);
    if(result.status===`deferred`){this.onState(`waiting`,`Another administrator operation is running. Password requests will resume automatically.`);break;}
    if(result.status===`completed`){this.completed++;this.lastCompletion=result.name;this.onComplete(result);}
   }
   if(this.running)this.onState(`online`,`${this.completed} password setup(s) completed in this session.${this.lastCompletion?` Last completed: ${this.lastCompletion}.`:``} Keep this tab open and Google authorization active.`);
  }catch(error){await this.release();this.running=false;this.key=null;this.onState(`error`,error.message);}
  finally{this.processing=false;this.onBusy(false);}
  if(this.running)this.timer=setTimeout(()=>void this.tick(),20000);
 }
 async heartbeat(){
if(Date.now()-this.lastHeartbeat>=50000){
    const current=await this.api.get(BRIDGE);
    need(data(current).keyId===this.key?.keyId,`Another password service acquired the lease. This tab stopped.`);
    await this.api.commit([write(BRIDGE,{status:`online`,expiresAt:now()+120,runner:`oauth-admin-tab`},current)]);this.lastHeartbeat=Date.now();
   }
 }
 async release(){
  try{const current=await this.api.get(BRIDGE,true);if(current&&data(current).keyId===this.key?.keyId)await this.api.commit([write(BRIDGE,{status:`offline`,expiresAt:0},current)]);}catch{}
 }
 async stop(){
  need(!this.processing&&!this.starting,`Wait for the current password operation to finish.`);
  clearTimeout(this.timer);this.running=false;await this.release();this.key=null;this.onState(`offline`,`Password setup is stopped. Employees who already set a personal password can keep signing in normally.`);
 }
 wake(){if(this.running&&!this.processing&&!this.paused()){clearTimeout(this.timer);void this.tick();}}
 abandon(){clearTimeout(this.timer);this.running=false;this.key=null;}
}
