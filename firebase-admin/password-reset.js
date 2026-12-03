import {collection,doc,getDocFromServer,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {ADMIN_UID} from "./admin-session.js?v=3";
const OP=`password-direct`,BRIDGE=`password-reset-bridge`,ALGORITHM=`RSA-OAEP-3072-SHA256`,FIELDS=[`uid`,`id`,`name`,`role`,`team`,`teams`,`active`,`scopeVersion`,`credentialsValidAfter`];
const assertAdmin=auth=>{if(auth.currentUser?.uid!==ADMIN_UID)throw Error(`Administrator session required.`);};
const snapshot=p=>Object.fromEntries(FIELDS.map(k=>[k,p[k]]));
const same=(p,q)=>FIELDS.every(k=>JSON.stringify(p[k])===JSON.stringify(q[k]));
export function validateBridge(b,now=Math.floor(Date.now()/1000)){
 if(!b||b.schema!==1||b.status!==`online`||b.algorithm!==ALGORITHM||!/^[a-f0-9]{32}$/.test(b.keyId||``)||typeof b.publicKey!==`string`||!Number.isSafeInteger(b.expiresAt)||b.expiresAt<=now+10||b.expiresAt>now+180)throw Error(`Password bridge is offline or expiring. Start the trusted bridge in Cloud Shell and try again.`);
 return b;
}
export async function bridgeStatus({db,auth}){assertAdmin(auth);const s=await getDocFromServer(doc(db,`system`,BRIDGE));return validateBridge(s.data());}
export async function queuePasswordReset({db,auth,expected,password,reason}){
 assertAdmin(auth);
 if(!expected||expected.uid!==`dad-${expected.id}`||expected.uid===ADMIN_UID||!(/^[a-z0-9][a-z0-9_-]{1,63}$/.test(expected.id||``))||expected.credentialsRotated!==true||!Number.isSafeInteger(expected.scopeVersion)||!Number.isSafeInteger(expected.credentialsValidAfter))throw Error(`Invalid or locked employee profile.`);
 if(typeof password!==`string`||!/^[\x21-\x7e]{6,64}$/.test(password))throw Error(`Use 6–64 characters without spaces.`);
 reason=String(reason||``).trim();if(!reason||reason.length>500)throw Error(`Enter a reason without passwords.`);
 const bridge=await bridgeStatus({db,auth}),ref=doc(collection(db,`system`,`user-management`,`requests`));
 const publicBytes=Uint8Array.from(atob(bridge.publicKey),c=>c.charCodeAt(0));
 const key=await crypto.subtle.importKey(`spki`,publicBytes,{name:`RSA-OAEP`,hash:`SHA-256`},false,[`encrypt`]);
 if(key.algorithm.modulusLength!==3072)throw Error(`Invalid bridge encryption key.`);
 const raw=new TextEncoder().encode(JSON.stringify({keyId:bridge.keyId,requestId:ref.id,uid:expected.uid,password}));
 password=``;
 let ciphertext;
 try{if(raw.length>318)throw Error(`Encrypted request is too large. Use a shorter password.`);const encrypted=await crypto.subtle.encrypt({name:`RSA-OAEP`},key,raw);ciphertext=btoa(String.fromCharCode(...new Uint8Array(encrypted)));}finally{raw.fill(0)}
 if(ciphertext.length!==512)throw Error(`Invalid encrypted request.`);
 const previous=snapshot(expected),bridgeRef=doc(db,`system`,BRIDGE),profileRef=doc(db,`users`,expected.uid);
 try{await runTransaction(db,async tx=>{
  assertAdmin(auth);
  const [b,p]=await Promise.all([tx.get(bridgeRef),tx.get(profileRef)]),fresh=validateBridge(b.data());
  if(fresh.keyId!==bridge.keyId||fresh.publicKey!==bridge.publicKey)throw Error(`Bridge session changed. Try again.`);
  if(!p.exists()||!same(p.data(),previous)||p.data().credentialsRotated!==true)throw Error(`Employee changed since selection. Refresh and try again.`);
  tx.set(ref,{schema:1,operation:OP,status:`pending`,targetUid:expected.uid,targetId:expected.id,targetName:expected.name,previous,proposed:null,reason,requestedBy:ADMIN_UID,createdAt:serverTimestamp(),bridgeId:bridge.keyId,expiresAt:Math.floor(Date.now()/1000)+120,ciphertext});
 });}catch(e){throw Error(`Reset request could not be confirmed. Check the lifecycle queue before resubmitting. Request ID: ${ref.id}. ${e?.code||e?.message||`Unknown error`}`);}
 return ref.id;
}
export async function waitPasswordReset({db,auth,id,timeoutMs=60000,onStatus=()=>{}}){
 const ref=doc(db,`system`,`user-management`,`requests`,id),deadline=Date.now()+timeoutMs;
 while(Date.now()<deadline){
  assertAdmin(auth);const snap=await getDocFromServer(ref),r=snap.data();
  if(!r||r.operation!==OP||r.requestedBy!==ADMIN_UID)throw Error(`Password reset request unavailable. Review the queue.`);
  onStatus(r.status);
  if([`completed`,`cancelled`,`needs_review`].includes(r.status))return r;
  await new Promise(resolve=>setTimeout(resolve,2500));
 }
 return {status:`pending_verification`};
}
