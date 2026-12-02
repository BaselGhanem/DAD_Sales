import {collection,doc,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {ADMIN_UID} from "./admin-session.js?v=3";

const roles=new Set(["rep","supervisor","chronic","anti-infective","country-manager"]);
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
