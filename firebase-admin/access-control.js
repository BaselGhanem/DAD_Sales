import {collection,doc,runTransaction,serverTimestamp,getDocsFromServer,query,where} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {ADMIN_UID} from "./admin-session.js?v=3";
import {scopeKey,matchesAccessScope,allowedYears} from "./scope.js?v=1";

const roles=new Set(["rep","supervisor","chronic","anti-infective","country-manager","commercial-manager"]);
export function suspensionPlan(p,expected,entries){
 if(!p||p.uid!==expected.uid||p.id!==expected.id||p.uid!=="dad-"+p.id||p.uid===ADMIN_UID||!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(p.id)||!roles.has(p.role)||typeof p.name!=="string"||!p.name.trim()||typeof p.team!=="string"||!Array.isArray(p.teams)||p.teams.some(t=>typeof t!=="string"))throw Error("Invalid employee identity or scope.");
 if(p.name!==expected.name||p.role!==expected.role||p.team!==expected.team||JSON.stringify(p.teams)!==JSON.stringify(expected.teams)||p.scopeVersion!==expected.scopeVersion||p.active!==true||expected.active!==true)throw Error("Employee status or scope changed. Refresh before proceeding.");
 if(!Array.isArray(entries)||entries.length>200)throw Error("Login directory unavailable or invalid.");
 const ids=new Set();
 for(const e of entries){
  if(!e||Object.keys(e).length!==3||!/^[a-z0-9][a-z0-9_-]{1,63}$/i.test(e.id||"")||typeof e.name!=="string"||!e.name.trim()||!roles.has(e.role)||ids.has(e.id.toLowerCase()))throw Error("Invalid or duplicate login directory entry.");
  ids.add(e.id.toLowerCase());
 }
 const kept=entries.filter(e=>e.id.toLowerCase()!==p.id.toLowerCase());
 return {kept,removed:entries.length-kept.length,previous:{uid:p.uid,id:p.id,name:p.name,role:p.role,team:p.team,teams:p.teams,active:true}};
}
export async function suspendSalesAccess({db,auth,expected,reason}){
 const admin=()=>{if(auth.currentUser?.uid!==ADMIN_UID)throw Error("Administrator session required.");};
 admin();
 reason=String(reason||"").trim();
 if(!reason||reason.length>500)throw Error("Enter a reason of 1–500 characters.");
 if(!expected||typeof expected.uid!=="string"||typeof expected.id!=="string"||expected.uid!=="dad-"+expected.id||!(/^[a-z0-9][a-z0-9_-]{1,63}$/.test(expected.id)))throw Error("Invalid employee identity.");
 const employee=doc(db,"users",expected.uid),directory=doc(db,"loginDirectory","accounts");
 const request=doc(collection(db,"system","user-management","requests"));
 const audit=doc(db,"auditLogs","lifecycle-"+request.id);
 const result="Sales data access suspended and login name hidden. Authentication status was not changed or verified. Previously downloaded copies are not erased.";
 return runTransaction(db,async tx=>{
  admin();
  const [ps,ds]=await Promise.all([tx.get(employee),tx.get(directory)]);
  if(!ps.exists()||!ds.exists())throw Error("Employee or login directory not found.");
  const plan=suspensionPlan(ps.data(),expected,ds.data().accounts);
  tx.update(employee,{active:false,accessSuspendedAt:serverTimestamp(),accessSuspendedBy:ADMIN_UID});
  if(plan.removed)tx.update(directory,{accounts:plan.kept});
  tx.set(request,{schema:1,operation:"suspend-access",status:"completed",targetUid:expected.uid,targetId:expected.id,targetName:plan.previous.name,previous:plan.previous,proposed:null,reason,requestedBy:ADMIN_UID,createdAt:serverTimestamp(),completedAt:serverTimestamp(),runner:"admin-web",result});
  tx.set(audit,{schema:1,operation:"suspend-access",targetUid:expected.uid,requestId:request.id,actorUid:ADMIN_UID,reason,result,status:"completed",runner:"admin-web",recordedAt:serverTimestamp()});
  return {requestId:request.id,removed:plan.removed};
 });
}

// Restore Firestore access only for accounts previously suspended from this web UI.
// Authentication itself is never enabled by this operation.
export function restorationPlan(p,expected,entries){
 if(!p||p.uid!==expected.uid||p.id!==expected.id||p.uid!==`dad-${p.id}`||p.uid===ADMIN_UID||!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(p.id)||!roles.has(p.role)||scopeKey(p)!==scopeKey(expected))throw Error(`Employee identity or scope changed.`);
 if(p.active!==false||expected.active!==false||p.accessSuspendedBy!==ADMIN_UID||!p.accessSuspendedAt?.toMillis||p.accessSuspendedAt.toMillis()!==expected.accessSuspendedAt?.toMillis?.()||p.credentialsRotated!==true||!Number.isSafeInteger(p.credentialsValidAfter)||p.credentialsValidAfter!==expected.credentialsValidAfter)throw Error(`Only a previously suspended account with verified credential metadata can be restored here.`);
 const rename=p.representativeRenameAt;
 if(p.role==="rep"&&rename&&(!Number.isSafeInteger(rename.seconds)||!Number.isSafeInteger(p.renameCredentialBaseline)||p.credentialsValidAfter<=Math.max(rename.seconds,p.renameCredentialBaseline)))throw Error("Set a new password after the representative name change before restoring access.");
 const years=allowedYears(p);
 if(!years.length||JSON.stringify(years)!==JSON.stringify(allowedYears(expected)))throw Error(`No matching previously approved sales years.`);
 if(!Array.isArray(entries)||entries.length>=200)throw Error(`Invalid login directory.`);
 const ids=new Set();
 for(const e of entries){if(!e||Object.keys(e).length!==3||!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(e.id||``)||typeof e.name!==`string`||!e.name.trim()||!roles.has(e.role)||ids.has(e.id))throw Error(`Invalid directory entry.`);ids.add(e.id);}
 if(ids.has(p.id))throw Error(`Account already appears in the login directory. Review before restoring.`);
 return {years,entries:[...entries,{id:p.id,name:p.name,role:p.role}]};
}
export async function restoreSalesAccess({db,auth,expected,reason}){
 const admin=()=>{if(auth.currentUser?.uid!==ADMIN_UID)throw Error(`Administrator session required.`);};admin();
 reason=String(reason||``).trim();if(!reason||reason.length>500)throw Error(`Enter a reason of 1–500 characters.`);
 if(!expected||expected.uid!==`dad-${expected.id}`||!(/^[a-z0-9][a-z0-9_-]{1,63}$/.test(expected.id||``)))throw Error(`Invalid employee identity.`);
 const queue=collection(db,`system`,`user-management`,`requests`);
 const pending=await getDocsFromServer(query(queue,where(`targetUid`,`==`,expected.uid)));
 if(pending.docs.some(x=>![`completed`,`cancelled`].includes(x.data().status)))throw Error(`Unresolved account request. Review the queue before restoring access.`);
 const employee=doc(db,`users`,expected.uid),directory=doc(db,`loginDirectory`,`accounts`),request=doc(queue),audit=doc(db,`auditLogs`,`lifecycle-${request.id}`);
 return runTransaction(db,async tx=>{
  admin();const [ps,ds]=await Promise.all([tx.get(employee),tx.get(directory)]);
  const p=ps.data();if(!ps.exists()||!ds.exists())throw Error(`Account or directory missing.`);
  const plan=restorationPlan(p,expected,ds.data().accounts);
  const checks=await Promise.all(plan.years.map(async y=>{const [m,s,d]=await Promise.all([tx.get(doc(db,`userData`,p.uid,`years`,y)),tx.get(doc(db,`masterData`,`staging-${y}`)),tx.get(doc(db,`system`,`distribution-${y}`))]);return {y,m:m.data(),s:s.data(),d:d.data()};}));
  for(const {y,m,s,d} of checks)if(!m||!s||!d||m.schema!==1||m.year!==y||!matchesAccessScope(m,p)||!m.revision||!s.revision||m.sourceRevision!==s.revision||d.sourceRevision!==s.revision||!m.days||!Object.keys(m.days).length)throw Error(`Sales release or permissions are not current for ${y}. Republish distribution first.`);
  if(p.role==="commercial-manager"&&checks.some(({m})=>m.salesmanAvailable!==true||!Array.isArray(m.columns)||m.columns.at(-1)!=="salesman"||!Number.isSafeInteger(m.ownRows)||m.ownRows<1))throw Error("Publish Commercial Manager sales with the Salesman workbook column for every approved year before restoring access.");
  if(p.role==="rep"&&p.profileEditedAt&&checks.some(({m})=>!Number.isSafeInteger(m.ownRows)||m.ownRows<1))throw Error("Corrected representative name has no matching sales in an approved year. Upload the corrected workbook and republish distribution first.");
  const cutoff=Math.max(Math.floor(Date.now()/1000)+2,p.credentialsValidAfter,p.accessSuspendedAt.seconds+1);
  if(!Number.isSafeInteger(cutoff))throw Error(`Invalid session cutoff.`);
  const result=`Previously suspended sales access restored. Authentication state not changed or verified. Fresh sign-in required.`;
  tx.update(employee,{active:true,credentialsValidAfter:cutoff,accessRestoredAt:serverTimestamp(),accessRestoredBy:ADMIN_UID});
  tx.update(directory,{accounts:plan.entries});
  tx.set(request,{schema:1,operation:`restore-access`,status:`completed`,targetUid:p.uid,targetId:p.id,targetName:p.name,previous:{uid:p.uid,id:p.id,name:p.name,role:p.role,team:p.team,teams:p.teams,active:false},proposed:null,reason,requestedBy:ADMIN_UID,createdAt:serverTimestamp(),completedAt:serverTimestamp(),runner:`admin-web`,result});
  tx.set(audit,{schema:1,operation:`restore-access`,targetUid:p.uid,requestId:request.id,actorUid:ADMIN_UID,reason,result,status:`completed`,runner:`admin-web`,recordedAt:serverTimestamp()});
  return {requestId:request.id};
 });
}
