import {collection,doc,getDocsFromServer,query,where,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {ADMIN_UID} from "./admin-session.js?v=6";
import {scopeKey,allowedYears} from "./scope.js?v=1";
import {buildHierarchyIndex} from "./hierarchy.js?v=1";
const editableRoles=new Set(["rep","supervisor","chronic","anti-infective","country-manager","commercial-manager"]);
export function planProfileEdit(p,expected,proposal,profiles,entries){
 if(!p||p.uid!==expected.uid||p.uid!=="dad-"+p.id||p.uid===ADMIN_UID||scopeKey(p)!==scopeKey(expected)||p.active!==false||expected.active!==false||p.credentialsValidAfter!==expected.credentialsValidAfter)throw Error("Select an unchanged inactive employee profile. Suspend access first.");
 if(!editableRoles.has(p.role)||!editableRoles.has(proposal.role))throw Error("Unsupported employee role.");
 if((p.role==="rep"||proposal.role==="rep")&&(p.role!==proposal.role||p.team!==proposal.team||JSON.stringify(p.teams)!==JSON.stringify(proposal.teams)))throw Error("Representative editing here changes the name only. Role or team changes require separate scope review.");
 if(typeof proposal.name!=="string"||!proposal.name.trim()||proposal.name.length>160||typeof proposal.team!=="string"||!Array.isArray(proposal.teams)||proposal.teams.some(t=>typeof t!=="string"||!t.trim())||new Set(proposal.teams).size!==proposal.teams.length)throw Error("Invalid profile fields.");
 if(proposal.role==="supervisor"&&(!proposal.team||proposal.teams.length))throw Error("A supervisor requires one primary team and no assigned teams.");
 if(["chronic","anti-infective"].includes(proposal.role)&&(!proposal.teams.length||proposal.team))throw Error("A business unit requires assigned teams and no primary team.");
 if(["country-manager","commercial-manager"].includes(proposal.role)&&(proposal.team||proposal.teams.length))throw Error("Country and Commercial Managers must not have explicit team assignments.");
 const known=new Set(profiles.flatMap(x=>[x.team,...(x.teams||[])]).filter(Boolean));
 if([proposal.team,...proposal.teams].filter(Boolean).some(t=>!known.has(t)))throw Error("Select existing sales teams only.");
 if(!Array.isArray(entries)||entries.some(x=>x.id===p.id))throw Error("Employee must be hidden from the login directory.");
 const next={...p,name:proposal.name.trim(),role:proposal.role,team:proposal.team,teams:[...proposal.teams],scopeVersion:p.scopeVersion+1};
 const normalizeName=name=>name.normalize("NFC").trim().replace(/\s+/g," ");
 if(next.role==="rep"&&profiles.some(x=>x.uid!==p.uid&&x.role==="rep"&&normalizeName(x.name)===normalizeName(next.name)))throw Error("Another representative already uses this name. Review sales attribution first.");
 if(!Number.isSafeInteger(next.scopeVersion))throw Error("Invalid scope version.");
 if(JSON.stringify([p.name,p.role,p.team,p.teams])===JSON.stringify([next.name,next.role,next.team,next.teams]))throw Error("No changes to save.");
 const all=profiles.map(x=>x.uid===p.uid?next:x);
 for(const role of ["chronic","anti-infective","country-manager","commercial-manager"])if(all.filter(x=>x.role===role).length>1)throw Error("Only one account is allowed for role: "+role);
 const supervisors=all.filter(x=>x.role==="supervisor").map(x=>x.team);
 if(new Set(supervisors).size!==supervisors.length)throw Error("A team already has a supervisor account.");
 buildHierarchyIndex(all);
 return {next,years:allowedYears(p)};
}
export async function saveProfileEdit({db,auth,expected,proposal,reason}){
 const check=()=>{if(auth.currentUser?.uid!==ADMIN_UID)throw Error("Administrator session required.")};check();
 reason=String(reason||"").trim();if(!reason||reason.length>500)throw Error("Enter a change reason.");
 const queue=collection(db,"system","user-management","requests");
 const [registry,requests]=await Promise.all([getDocsFromServer(collection(db,"users")),getDocsFromServer(query(queue,where("targetUid","==",expected.uid)))]);
 if(requests.docs.some(s=>!["completed","cancelled"].includes(s.data().status)))throw Error("Resolve pending lifecycle requests first.");
 const request=doc(queue),audit=doc(db,"auditLogs","lifecycle-"+request.id),dirRef=doc(db,"loginDirectory","accounts");
 return runTransaction(db,async tx=>{
  check();const [dir,...snapshots]=await Promise.all([tx.get(dirRef),...registry.docs.map(s=>tx.get(s.ref))]);
  if(!dir.exists()||snapshots.some(s=>!s.exists()))throw Error("Employee registry changed. Refresh first.");
  const profiles=snapshots.map(s=>s.data()),p=profiles.find(x=>x.uid===expected.uid);
  const {next,years}=planProfileEdit(p,expected,proposal,profiles,dir.data().accounts);
  const result=next.role==="rep"?"Representative name updated while inactive. Upload corrected annual workbooks and rebuild sales distribution before restoring access. Authentication unchanged. Set a new password after renaming before restoring.":"Profile updated while inactive. Republish affected annual sales distribution before restoring access. Authentication unchanged.";
  const previous={uid:p.uid,id:p.id,name:p.name,role:p.role,team:p.team,teams:p.teams,active:false,scopeVersion:p.scopeVersion};
  const proposed={name:next.name,role:next.role,team:next.team,teams:next.teams,scopeVersion:next.scopeVersion};
  tx.update(doc(db,"users",p.uid),{...proposed,...(p.role==="rep"?{representativeRenameAt:serverTimestamp(),renameCredentialBaseline:p.credentialsValidAfter}:{}),profileEditedAt:serverTimestamp(),profileEditedBy:ADMIN_UID});
  tx.set(request,{schema:1,operation:"profile-edit-direct",status:"completed",targetUid:p.uid,targetId:p.id,targetName:next.name,previous,proposed,reason,requestedBy:ADMIN_UID,createdAt:serverTimestamp(),completedAt:serverTimestamp(),runner:"admin-web",result});
  tx.set(audit,{schema:1,operation:"profile-edit-direct",status:"completed",targetUid:p.uid,requestId:request.id,actorUid:ADMIN_UID,reason,previous,proposed,recordedAt:serverTimestamp(),runner:"admin-web",result});
  return {requestId:request.id,years};
 });
}
