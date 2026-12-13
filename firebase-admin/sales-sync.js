import {doc,getDocFromServer,collection,getDocsFromServer} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {scopeKey,checkScope,allowedYears,employeeReady} from "./scope.js?v=1";
import {hasSalesmanColumn,validScopedForRole,validateScopedRow} from "./sales-attribution.mjs?v=1";
const DB_NAME=`dad-sales-sync-v1`,STORE=`days`;
const dbs=new Map();
const openCache=()=>new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore(STORE,{keyPath:`key`});s.createIndex(`namespace`,`namespace`,{unique:false})};r.onsuccess=()=>{const d=r.result;d.onversionchange=()=>d.close();resolve(d)};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error(`Local cache is blocked by another tab.`))});
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
const complete=t=>new Promise((resolve,reject)=>{t.oncomplete=()=>resolve();t.onabort=()=>reject(t.error||Error(`Local transaction aborted.`));t.onerror=()=>reject(t.error)});
async function localRows(namespace){const d=await openCache();try{const t=d.transaction(STORE,`readonly`);return await req(t.objectStore(STORE).index(`namespace`).getAll(namespace))}finally{d.close()}}
async function replaceLocal(namespace,entries){const d=await openCache();try{const t=d.transaction(STORE,`readwrite`),end=complete(t),s=t.objectStore(STORE),r=s.index(`namespace`).openCursor(IDBKeyRange.only(namespace));r.onsuccess=()=>{const c=r.result;if(c){c.delete();c.continue()}else for(const e of entries)s.put(e)};await end}finally{d.close()}}
export async function clearLocalSales(){const d=await openCache();try{const t=d.transaction(STORE,`readwrite`),end=complete(t);t.objectStore(STORE).clear();await end}finally{d.close()}}
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest(`SHA-256`,bytes)),b=>b.toString(16).padStart(2,`0`)).join(``);
const join=parts=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;for(const p of parts){out.set(p,i);i+=p.length}return out};
async function decode(packed,date,meta,columns,role){const raw=new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream(`gzip`))).arrayBuffer());if(await sha(raw)!==meta.hash)throw Error(`Integrity mismatch: ${date}`);const rows=JSON.parse(new TextDecoder(`utf-8`,{fatal:true}).decode(raw));if(!Array.isArray(rows)||rows.length!==meta.rows||rows.some(r=>!validateScopedRow(r,columns,date,role)))throw Error(`Invalid daily data: ${date}`);return rows}
const contextBytes=(namespace,scope,date,hash)=>new TextEncoder().encode(JSON.stringify([namespace,scope,date,hash]));
async function seal(packed,key,context){
 if(!key)return {packed};
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:context},key,packed);
 return {packed:new Uint8Array(cipher),iv};
}
async function unseal(entry,key,context){
 if(!entry.iv)return new Uint8Array(entry.packed);
 if(!key)throw Error("Encrypted local copy is not available in this session.");
 return new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:entry.iv,additionalData:context},key,entry.packed));
}
const validYear=y=>/^\d{4}$/.test(y);
const mf=(db,uid,year)=>doc(db,`userData`,uid,`years`,year);
function checkManifest(m,year,role){if(!m||m.schema!==1||m.year!==year||!m.revision||!m.days||!validScopedForRole(m.columns,role))throw Error(`Invalid dataset manifest for ${year}.`);for(const [date,v] of Object.entries(m.days)){if(!date.startsWith(`${year}-`)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^[0-9a-f]{64}$/.test(v.hash)||!Number.isInteger(v.chunks)||v.chunks<1||v.chunks>100||!Number.isInteger(v.rows)||v.rows<1||!Number.isInteger(v.bytes)||v.bytes<1)throw Error(`Invalid day metadata: ${date}`)}return m}
async function identity({db,auth,uid,adminUid,adminPreview}){const user=auth.currentUser;if(!user)throw Error(`Sign in is required.`);const viewer=user.uid;const isAdmin=adminPreview===true&&viewer===adminUid;if(!isAdmin&&viewer!==uid)throw Error(`Account mismatch.`);const snap=await getDocFromServer(doc(db,`users`,uid));const p=snap.data();if(!snap.exists()||p.uid!==uid||(!isAdmin&&!employeeReady(p)))throw Error(`Account is inactive or unavailable.`);return {viewer,profile:p,isAdmin}}
const scopeOf=p=>scopeKey(p);
// Employee access requires structured permission metadata; legacy manifests remain available only to administrator previews.
export async function listSalesYears(options){const id=await identity(options);const snapshots=id.isAdmin?(await getDocsFromServer(collection(options.db,`userData`,options.uid,`years`))).docs:await Promise.all(allowedYears(id.profile).map(year=>getDocFromServer(mf(options.db,options.uid,year))));return snapshots.map(d=>{const m=checkManifest(d.data(),d.id,id.profile.role);if(!checkScope(m,id.profile,id.isAdmin))throw Error(`Permissions changed for ${d.id}. Dataset must be republished.`);return m}).sort((a,b)=>b.year.localeCompare(a.year)).map(m=>({year:m.year,revision:m.revision,earliest:m.earliest,latest:m.latest,ownRows:m.ownRows,comparisonRows:m.comparisonRows}))}
export async function syncSalesYear(options){const {db,auth,uid,year,adminPreview=false,trustedCache=false,cacheKey=null,onProgress=()=>{}}=options;if(!validYear(year))throw Error(`Invalid sales year.`);const id=await identity(options),namespace=JSON.stringify([id.viewer,uid,year]),scope=scopeOf(id.profile),stats={profileRequests:1,manifestRequests:0,chunkRequests:0,reusedDays:0,downloadedDays:0,removedDays:0,payloadBytes:0,cacheAvailable:trustedCache,cacheSaved:false};
const assertIdentity=()=>{if(auth.currentUser?.uid!==id.viewer)throw Error(`Session changed during synchronization.`)};
if(!id.isAdmin&&!allowedYears(id.profile).includes(year))throw Error(`Year not authorized.`);
const first=await getDocFromServer(mf(db,uid,year));stats.manifestRequests++;const m=checkManifest(first.data(),year,id.profile.role);if(!checkScope(m,id.profile,id.isAdmin))throw Error(`Permissions changed. Dataset must be republished before use.`);
let old=[];if(trustedCache){try{old=await localRows(namespace)}catch{stats.cacheAvailable=false}}const sameScope=old.every(e=>e.scope===scope);if(!sameScope){await replaceLocal(namespace,[]);old=[]}
const cached=new Map(old.map(e=>[e.date,e]));stats.removedDays=old.filter(e=>!(e.date in m.days)).length;
const dates=Object.keys(m.days).sort(),entries=new Array(dates.length),daily=new Array(dates.length);let next=0,done=0,rewriteCache=false;
await Promise.all(Array.from({length:Math.min(6,dates.length)},async()=>{while(next<dates.length){
 const j=next++,date=dates[j],meta=m.days[date],c=cached.get(date),context=contextBytes(namespace,scope,date,meta.hash);
 assertIdentity();let packed,rows;
 if(c&&c.hash===meta.hash){
  try{packed=await unseal(c,cacheKey,context);rows=await decode(packed,date,meta,m.columns,id.profile.role);stats.reusedDays++;}
  catch{packed=null;rows=null;}
 }
 if(!rows){
  const parts=[];
  for(let i=0;i<meta.chunks;i++){
   assertIdentity();
   const s=await getDocFromServer(doc(db,`userData`,uid,`years`,year,`chunks`,`${date}_${meta.hash}_${i}`));stats.chunkRequests++;
   const v=s.data();
   if(!s.exists()||v.schema!==1||v.date!==date||v.index!==i||v.hash!==meta.hash||!v.payload)throw Error(`Published chunk unavailable: ${date}`);
   const bytes=v.payload.toUint8Array();stats.payloadBytes+=bytes.length;parts.push(bytes);
  }
  packed=join(parts);if(packed.length!==meta.bytes)throw Error(`Unexpected compressed size: ${date}`);rows=await decode(packed,date,meta,m.columns,id.profile.role);stats.downloadedDays++;
  if(trustedCache&&stats.cacheAvailable){
   try{entries[j]={key:JSON.stringify([namespace,date]),namespace,scope,date,hash:meta.hash,...await seal(packed,cacheKey,context)};rewriteCache=true;}catch{stats.cacheAvailable=false;}
  }
 }else if(trustedCache&&stats.cacheAvailable&&cacheKey&&!c.iv){
  try{entries[j]={...c,...await seal(packed,cacheKey,context)};rewriteCache=true;}catch{stats.cacheAvailable=false;}
 }else entries[j]=c;
 daily[j]=rows;onProgress({done:++done,total:dates.length,...stats});
}}));
assertIdentity();const lastProfile=await identity(options);stats.profileRequests++;const last=await getDocFromServer(mf(db,uid,year));stats.manifestRequests++;if(scopeOf(lastProfile.profile)!==scope||(!lastProfile.isAdmin&&!allowedYears(lastProfile.profile).includes(year))||!checkScope(last.data()||{},lastProfile.profile,lastProfile.isAdmin)||last.data()?.revision!==m.revision)throw Error(`Permissions or data changed during synchronization. Retry.`);assertIdentity();
const rows=[],opportunityRows=[];for(const group of daily)for(const r of group){const item=Object.fromEntries(m.columns.slice(1).map((key,i)=>[key,r[i+1]]));if(id.profile.role===`rep`)delete item.bonus;if(r[0]&1)rows.push(item);if(r[0]&2)opportunityRows.push(item)}
if(rows.length!==m.ownRows||opportunityRows.length!==m.comparisonRows)throw Error(`Dataset row count does not match manifest.`);
if(trustedCache&&stats.cacheAvailable){try{if(rewriteCache||stats.removedDays){assertIdentity();await replaceLocal(namespace,entries);}stats.cacheSaved=true}catch{stats.cacheAvailable=false}}
return {rows,opportunityRows,salesmanAvailable:hasSalesmanColumn(m.columns),opportunityComparison:m.opportunityComparison??0,hierarchy:m.hierarchy??null,earliest:m.earliest,latest:m.latest,sourceUploadedAt:m.sourceUploadedAt??null,year,revision:m.revision,stats}}