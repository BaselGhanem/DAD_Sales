import {data,write,verify,erase,identityOf,roles,equal} from "./management-api.js?v=20261213-commercial-role";
const lockPath="system/account-operations-lock",dirPath="loginDirectory/accounts",queue="system/user-management/requests";
const need=(condition,message)=>{if(!condition)throw Error(message);};
const profilePath=id=>"users/"+identityOf(id).uid;
const archivedPath=id=>"system/retired-"+id;
const normalize=s=>String(s||"").normalize("NFC").trim().replace(/\s+/g," ");
const seconds=t=>Math.floor(Date.parse(t)/1000);
const approved=p=>{need(Array.isArray(p.salesYears)&&p.salesYears.every(y=>/^\d{4}$/.test(y)),"Invalid approved years.");return [...new Set(p.salesYears)].sort();};
const publicEntry=p=>({id:p.id,name:p.name,role:p.role});
const scope=p=>({version:p.scopeVersion,uid:p.uid,id:p.id,name:p.name,role:p.role,team:p.team,teams:p.teams});
const scopeKey=p=>JSON.stringify([p.uid,p.id,p.name,p.role,p.team,p.teams,p.scopeVersion]);
function validProfile(p){
 need(p&&p.uid===identityOf(p.id).uid&&roles.has(p.role)&&typeof p.name==="string"&&p.name.trim()&&typeof p.team==="string"&&Array.isArray(p.teams)&&p.teams.every(t=>typeof t==="string")&&typeof p.active==="boolean"&&Number.isSafeInteger(p.scopeVersion)&&p.scopeVersion>0&&Number.isSafeInteger(p.credentialsValidAfter),"Invalid employee registry entry.");
 approved(p);return p;
}
export function profileProposal(input,all,id,existing=null){
 const name=String(input.name||"").trim(),role=input.role,team=String(input.team||"").trim(),teams=[...new Set((input.teams||[]).map(t=>String(t).trim()).filter(Boolean))];
 need(name&&name.length<=160&&roles.has(role)&&team.length<=160&&teams.length<=40&&teams.every(t=>t.length<=160),"Enter a valid name, role and team assignment.");
 need(role==="rep"||role==="supervisor"&&team&&!teams.length||["chronic","anti-infective"].includes(role)&&!team&&teams.length||["country-manager","commercial-manager"].includes(role)&&!team&&!teams.length,"Invalid role/team assignment.");
 if(existing&&existing.role==="rep")need(role==="rep","Representative role changes require a separately scoped new account.");
 if(existing&&role==="rep")need(existing.role==="rep"&&team===existing.team&&equal(teams,existing.teams),"Representative edits preserve their assigned scope; update the workbook for name changes.");
 for(const p of all.filter(p=>p.id!==id)){
  need(!(role==="rep"&&p.role==="rep"&&normalize(p.name)===normalize(name)),"A representative already uses that name.");
  need(!(role==="supervisor"&&p.role==="supervisor"&&p.team===team),"This team already has a supervisor.");
  need(!(["chronic","anti-infective","country-manager","commercial-manager"].includes(role)&&p.role===role),"Only one account is allowed for this leadership role.");
  if(["chronic","anti-infective"].includes(role)&&["chronic","anti-infective"].includes(p.role))need(!teams.some(t=>p.teams.includes(t)),"Team already belongs to another business unit.");
 }
 return {name,role,team,teams};
}
function directoryPlan(doc,profiles){
 const entries=data(doc)?.accounts;need(Array.isArray(entries)&&entries.length<=200,"Invalid login directory.");
 const ids=new Set();
 for(const e of entries){const p=profiles.find(p=>p.id===e.id);need(Object.keys(e).length===3&&p&&p.active&&equal(e,publicEntry(p))&&!ids.has(e.id),"Login directory mismatch. Review before writing.");ids.add(e.id);}
 need(profiles.filter(p=>p.active).every(p=>ids.has(p.id)),"An active employee is missing from the login directory.");
 return entries;
}
// Keep the legacy global review status visible to distribution and onboarding.
 // Only individual account mutations may use a known, correctly quarantined review.
 const reviewRecords=docs=>docs.map(d=>({...data(d),requestId:d.name.split("/").at(-1)}));
 export function accountOperationGate(lock,requests,profiles,directory){
  const reviewing=requests.filter(r=>r.status==="needs_review");
  if(requests.some(r=>r.status==="executing"))return {blocked:true,reviews:[]};
  if(!lock||lock.status==="idle")return {blocked:reviewing.length>0,reviews:[]};
  if(lock.status!=="needs_review"||!Array.isArray(directory))return {blocked:true,reviews:[]};
  const linked=reviewing.find(r=>r.requestId===lock.requestId&&r.targetUid===lock.targetUid);
  if(!linked||reviewing.some(r=>r.runner!=="isolated-oauth-web"||
    !profiles.some(p=>p.uid===r.targetUid&&p.id===r.targetId&&p.active===false)||
    directory.some(d=>d.id===r.targetId)))return {blocked:true,reviews:[]};
  return {blocked:false,reviews:reviewing};
 }

export async function loadRegistry(api){
 const [docs,dir,lock,requests]=await Promise.all([api.list("users"),api.get(dirPath),api.get(lockPath,true),api.list(queue)]);
 const profiles=docs.map(d=>validProfile(data(d))).sort((a,b)=>a.name.localeCompare(b.name,"ar"));
 const entries=data(dir)?.accounts;
 let directoryIssue="";
 try{directoryPlan(dir,profiles);}catch(e){directoryIssue=e.message;}
 return {profiles,lock:data(lock),directory:Array.isArray(entries)?entries:[],directoryIssue,requests:reviewRecords(requests)};

}
// Supervisor sales and comparison rows are selected by primary team, not name.
// Older supervisor profiles sometimes duplicate that same team in teams[].
const supervisorTeamsOk=p=>p.role==="supervisor"&&!!p.team&&Array.isArray(p.teams)&&
 (p.teams.length===0||(p.teams.length===1&&p.teams[0]===p.team));
const sameSupervisorTeam=(a,b)=>supervisorTeamsOk(a)&&supervisorTeamsOk(b)&&a.team===b.team;
const sameManifestScope=(manifest,p)=>equal(manifest.accessScope,scope(p))&&manifest.scope===scopeKey(p);
function rebindSupervisor(manifest,next){
 const a=manifest.accessScope;
 if(!a||a.uid!==next.uid||a.id!==next.id||typeof a.name!=="string"||!a.name.trim()||
   !Number.isSafeInteger(a.version)||a.version<1||a.version+1!==next.scopeVersion||
   !sameSupervisorTeam(a,next))return null;
 const previous={...a,scopeVersion:a.version};
 if(!sameManifestScope(manifest,previous))return null;
 const hierarchy=manifest.hierarchy;
 if(hierarchy!=null&&(hierarchy.schema!==1||hierarchy.scope!==manifest.scope||!Array.isArray(hierarchy.entries)||
   hierarchy.entries.some(e=>!e||e.team!==next.team||typeof e.businessUnit!=="string")||
   hierarchy.entries.length>1))return null;
 return {scope:scopeKey(next),accessScope:scope(next),
  hierarchy:{schema:1,scope:scopeKey(next),entries:[{team:next.team,supervisor:next.name,businessUnit:hierarchy?.entries[0]?.businessUnit||""}]}};
}
async function checkDatasets(api,p,years,profileCount,allowSupervisorReuse=false){
 need(years.length,"No approved sales year.");
 const writes=[],rebound=[];
 for(const y of years){
  const path="userData/"+p.uid+"/years/"+y;
  const [m,s,d]=await Promise.all([api.get(path,true),api.get("masterData/staging-"+y,true),api.get("system/distribution-"+y,true)]);
  const manifest=data(m),master=data(s),release=data(d);
  const message="Publish a matching sales distribution for "+p.name+" in "+y+" before activating.";
  need(manifest&&master&&release&&manifest.schema===1&&manifest.year===y&&manifest.revision&&master.schema===1&&master.year===y&&master.revision&&release.schema===1&&release.year===y&&release.accounts===profileCount&&manifest.sourceRevision===master.revision&&release.sourceRevision===master.revision&&Object.keys(manifest.days||{}).length&&Number.isSafeInteger(manifest.ownRows)&&manifest.ownRows>0,message);
  if(p.role==="commercial-manager")need(manifest.salesmanAvailable===true&&Array.isArray(manifest.columns)&&manifest.columns.at(-1)==="salesman","Publish Commercial Manager sales with the Salesman workbook column for "+y+" before activating.");
  if(sameManifestScope(manifest,p))writes.push(verify(m));
  else{
   const metadata=allowSupervisorReuse?rebindSupervisor(manifest,p):null;
   need(metadata,message);
   const revision=crypto.randomUUID();
   writes.push(write(path,{...metadata,revision},m,["scopeReboundAt"]));
   rebound.push({path,revision});
  }
  writes.push(verify(s),verify(d));
 }
 return {writes,rebound};
}
function sessionCutoff(p,doc,account){
 const renameCutoff=p.representativeRenameAt?Math.max(seconds(p.representativeRenameAt)+1,(p.renameCredentialBaseline||0)+1):0;
 const server=seconds(doc.updateTime);
 const t=Math.max(p.credentialsValidAfter+1,server+2,account?.validSince||0,renameCutoff);
 need(Number.isSafeInteger(t)&&Number.isSafeInteger(server)&&t>0&&t<=server+30,"Account credential time is ahead of the registry server. Review before changing access.");return t;
}
async function until(t,serverTimestamp){
 const delay=t*1000-Date.parse(serverTimestamp)+150;
 need(Number.isFinite(delay)&&delay>=0&&delay<=60000,"Authentication time could not be verified against the registry server.");
 await new Promise(resolve=>setTimeout(resolve,delay));
}
const previous=p=>p?{...scope(p),active:p.active,salesYears:approved(p)}:null;
const operationNotes=Object.freeze({create:"Account created by administrator",edit:"Profile updated by administrator",replace:"Employee replaced by administrator",delete:"Account deleted by administrator",password:"Password set by administrator",activate:"Access activated by administrator",suspend:"Access suspended by administrator"});
export const samePasswordState=(before,after)=>!!before&&!!after&&
 before.uid===after.uid&&before.passwordUpdatedAt>0&&before.passwordUpdatedAt===after.passwordUpdatedAt&&
 before.validSince===after.validSince&&before.disabled===after.disabled;
 export async function perform(api,{operation,id,input,password,expected},progress=()=>{}){
 need(Object.hasOwn(operationNotes,operation),"Invalid operation.");
 const reason=operationNotes[operation];
 const identity=identityOf(id),uid=identity.uid,path=profilePath(id);
 const [docs,dir,lock,requests,account,retired]=await Promise.all([api.list("users"),api.get(dirPath),api.get(lockPath,true),api.list(queue),api.lookup(id),api.get(archivedPath(id),true)]);
 const profiles=docs.map(d=>validProfile(data(d))),entries=directoryPlan(dir,profiles),originalDoc=docs.find(d=>data(d).uid===uid),p=data(originalDoc);
 const lockState=data(lock),gate=accountOperationGate(lockState,reviewRecords(requests),profiles,entries);
  need(!gate.blocked,"Another account operation is running or its review state cannot be verified.");
  const priorHold=gate.reviews.length?{status:"needs_review",requestId:lockState.requestId,targetUid:lockState.targetUid}:null;
  const reviewGuards=gate.reviews.flatMap(r=>[
   verify(requests.find(d=>d.name.endsWith("/"+r.requestId))),
   verify(docs.find(d=>data(d).uid===r.targetUid))
  ]);
 need(!requests.some(r=>{const x=data(r);return x.targetUid===uid&&!["completed","cancelled"].includes(x.status);}),"This employee has an unresolved account request.");
 const creating=operation==="create",deleting=operation==="delete",editing=operation==="edit",replacing=operation==="replace",reset=operation==="password",activating=operation==="activate",suspending=operation==="suspend";
 need(creating||deleting||editing||replacing||reset||activating||suspending,"Invalid operation.");
 if(creating)need(!p&&!account&&!retired,"This account ID already exists or was retired.");
 else{
  need(p&&account&&expected&&equal(previous(p),previous(expected))&&p.credentialsValidAfter===expected.credentialsValidAfter,"Employee changed. Refresh before proceeding.");
  need(!retired,"This account ID was retired.");
 }
 if([editing,replacing&&p.role!=="supervisor",deleting,activating].some(Boolean))need(p.active===false,"Suspend account access before this operation.");
 if(suspending)need(p.active||!account.disabled,"Account is already suspended.");
 if(p?.active)need(!account.disabled&&p.credentialsRotated===true,"Active account metadata conflicts with Authentication.");
 if(creating||reset||replacing) {
  need(typeof password==="string"&&/^[!-~]{6,64}$/.test(password),"Use 6–64 characters without spaces.");
  need(password!=="202600","Set a unique password, not the retired shared starter password.");
 }
 const proposed=creating||editing||replacing?profileProposal(input,profiles,id,p):null;
 if(editing||replacing)need(!equal(proposed,{name:p.name,role:p.role,team:p.team,teams:p.teams}),"No profile changes to save.");
 if(replacing)need(p.role===proposed.role,"Replacement keeps the role of the existing account.");
 if(activating){
  need(p.credentialsRotated===true&&p.passwordChangeRequired!==true,"Set a new password before activation.");
  if(p.representativeRenameAt)need(p.credentialsValidAfter>Math.max(seconds(p.representativeRenameAt),p.renameCredentialBaseline||0),"Set a new password after the representative name change.");
 }
 const years=activating?[...new Set([...approved(p),String(new Date().getFullYear())])].sort():p?approved(p):[];
 const autoActivate=replacing&&sameSupervisorTeam(p,proposed);
 if(replacing&&p.active)need(autoActivate,"An active supervisor may only be replaced within the same primary team. Suspend first to reassign teams.");
 const desiredActive=activating||reset&&p.active||autoActivate;
 const allowSupervisorReuse=activating&&p.role==="supervisor"||autoActivate;
 if(desiredActive)await checkDatasets(api,autoActivate?{...p,...proposed,scopeVersion:p.scopeVersion+1}:p,years,profiles.length,allowSupervisorReuse);
 const requestId=crypto.randomUUID(),requestPath=queue+"/"+requestId,auditPath="auditLogs/lifecycle-"+requestId;
 const lockedDirectory=entries.filter(e=>e.id!==id);
 const initial=creating?{uid,id,...proposed,active:false,scopeVersion:1,credentialsRotated:false,credentialsValidAfter:0,salesYears:[]}:null;
 const kind={create:"create",edit:"profile-edit-direct",replace:"replace",delete:"delete",password:"password-direct",activate:"reactivate",suspend:"deactivate"}[operation];
 const journal={schema:1,operation:kind,status:"executing",targetUid:uid,targetId:id,targetName:proposed?.name||p.name,previous:previous(p),proposed,reason,requestedBy:"google-oauth-admin",runner:"isolated-oauth-web"};
 let attempted=false,phase="lock",locked=null;
 try{
  progress("Locking account access and recording the request…");
  attempted=true;
  await api.commit([...reviewGuards,write(lockPath,{schema:1,status:"executing",requestId,targetUid:uid},lock,["startedAt"]),write(requestPath,journal,null,["createdAt","startedAt"]),write(path,creating?initial:{active:false,...(reset||replacing?{credentialsRotated:false}:{})},originalDoc),write(dirPath,{accounts:lockedDirectory},dir)]);
  phase="verify-lock";
  locked=await api.get(path);const current=data(locked);
  need(current.uid===uid&&current.active===false,"Account lock not verified.");
  phase="calculate-credential-cutoff";
  let cutoff=sessionCutoff(current,locked,account),authState=account,values={},times=[];
  if(creating){
   progress("Creating the disabled Authentication identity…");
   authState=await api.provision(id,proposed.name,password);password=null;
   cutoff=Math.max(cutoff,authState.validSince);
   values={credentialsRotated:true,credentialsValidAfter:cutoff};
  }else if(reset||replacing){
   progress("Updating password and invalidating older sessions…");
   phase="authentication-update";
   authState=await api.change(id,{password,disableUser:true,validSince:String(cutoff),...(replacing?{displayName:proposed.name}:{})});password=null;
   phase="verify-authentication";
   cutoff=Math.max(cutoff,authState.validSince);
   await until(cutoff,locked.updateTime);
   need(authState.disabled,"Password change lock not verified.");
   if(reset&&!account.disabled||autoActivate)authState=await api.change(id,{disableUser:false});
   values={credentialsRotated:true,credentialsValidAfter:cutoff,passwordChangeRequired:false};
   times.push("lastPasswordChangedAt");
   if(p.passwordChangeRequired===true){values.enrollmentStatus="completed";times.push("adminPasswordSetAt");}
   if(replacing){values={...values,...proposed,scopeVersion:p.scopeVersion+1};times.push("profileEditedAt");if(autoActivate)times.push("accessRestoredAt");}
  }else if(editing){
   values={...proposed,scopeVersion:p.scopeVersion+1};
   times=["profileEditedAt"];
   if(p.role==="rep"){values.renameCredentialBaseline=p.credentialsValidAfter;times.push("representativeRenameAt");}
  }else if(suspending||deleting){
   phase="authentication-disable";
   progress("Disabling the Authentication identity…");
   authState=await api.change(id,{disableUser:true,validSince:String(cutoff)});
   values={credentialsValidAfter:Math.max(cutoff,authState.validSince)};times=["accessSuspendedAt"];
   if(deleting){progress("Removing the disabled account; preserving historical sales…");await api.remove(id);}
  }else if(activating){
   phase="authentication-activate";
   progress("Verifying and enabling the approved account…");
   authState=await api.change(id,{disableUser:true,validSince:String(cutoff)});
   cutoff=Math.max(cutoff,authState.validSince);
   await until(cutoff,locked.updateTime);
   authState=await api.change(id,{disableUser:false});
   values={credentialsValidAfter:cutoff,salesYears:years};times=["accessRestoredAt"];
  }
  if(!deleting)need(authState&&authState.uid===uid,"Authentication state not verified.");
  if(creating||replacing&&!autoActivate||suspending)need(authState.disabled,"The account must remain disabled.");
  if(reset)need(authState.disabled===account.disabled,"Original Authentication state was not preserved.");
  if(desiredActive)need(!authState.disabled,"Authentication is disabled.");
  phase="finalize-registry";
  const [fresh,latestDir,latestLock,req]=await Promise.all([api.get(path),api.get(dirPath),api.get(lockPath),api.get(requestPath)]);
  need(fresh.updateTime===locked.updateTime&&data(latestLock).requestId===requestId&&data(latestLock).status==="executing"&&data(req).status==="executing","Account changed during operation.");
  const currentEntries=data(latestDir).accounts;
  need(Array.isArray(currentEntries)&&!currentEntries.some(e=>e.id===id),"Login directory changed unexpectedly.");
  const finalProfile={...current,...values,active:!!desiredActive};
  const distribution=desiredActive?await checkDatasets(api,finalProfile,years,profiles.length,allowSupervisorReuse):{writes:[],rebound:[]};
  const finalEntries=desiredActive?[...currentEntries,publicEntry(finalProfile)]:currentEntries;
  const result=deleting?"Authentication identity and employee profile removed. Historical sales retained. Redistribute before activating new accounts.":creating?"Disabled identity and inactive employee profile created. Publish distribution before activation.":replacing?(autoActivate?"Supervisor replaced and activated with the same team’s verified sales history.":"Employee slot reassigned; new password set. Upload corrected sales workbooks and publish distribution before activation."):editing?"Inactive profile updated. Publish distribution before activation.":reset?"Password updated; original access and Authentication state restored.":activating?"Account activated with verified sales distribution.":"Authentication and sales access suspended.";
  const writes=[...distribution.writes,write(lockPath,priorHold||{status:"idle",requestId,targetUid:uid},latestLock,["completedAt"]),write(requestPath,{status:"completed",result},req,["completedAt"]),write(auditPath,{schema:1,operation:kind,status:"completed",targetUid:uid,targetId:id,requestId,reason,actorUid:"google-oauth-admin",runner:"isolated-oauth-web",result},null,["recordedAt"]),write(dirPath,{accounts:finalEntries},latestDir)];
  if(deleting)writes.push(erase(fresh),write(archivedPath(id),{schema:1,id,uid,name:p.name,role:p.role,requestId},null,["retiredAt"]));
  else writes.push(write(path,{...values,active:!!desiredActive},fresh,times));
  progress("Committing and verifying account metadata…");await api.commit(writes);
  const [end,endDir,endRequest]=await Promise.all([api.get(path,true),api.get(dirPath),api.get(requestPath)]);
  need(data(endRequest)?.status==="completed"&&equal(data(endDir).accounts,finalEntries)&&(deleting?!end:equal(publicEntry(data(end)),publicEntry(finalProfile))&&data(end).active===!!desiredActive&&(!(reset||replacing)||data(end).passwordChangeRequired===false&&data(end).credentialsValidAfter===cutoff&&Number.isFinite(Date.parse(data(end).lastPasswordChangedAt)))),"Completion verification failed.");
  for(const m of distribution.rebound){
   const persisted=data(await api.get(m.path));
   need(persisted?.revision===m.revision&&sameManifestScope(persisted,finalProfile),"Supervisor sales scope could not be verified.");
  }
  return {requestId,result,active:!!desiredActive};
 }catch(e){
  if(attempted){
   let restored=false;
   const http=Number.isInteger(e.httpStatus)?e.httpStatus:0;
   // Only an explicit rejection, never a timeout or uncertain write, can auto-recover.
   const rejected=phase==="calculate-credential-cutoff"||(phase==="authentication-update"&&e.apiLabel==="Authentication update"&&[400,401,403,404,422].includes(http));
   if(reset&&locked&&rejected&&typeof p.credentialsRotated==="boolean"){
    try{
     const [actual,l,r,fresh,d]=await Promise.all([api.lookup(id),api.get(lockPath),api.get(requestPath),api.get(path),api.get(dirPath)]);
     if(samePasswordState(account,actual)&&fresh.updateTime===locked.updateTime&&
       data(fresh).uid===uid&&data(fresh).active===false&&data(fresh).credentialsRotated===false&&
       data(l).requestId===requestId&&data(l).targetUid===uid&&data(l).status==="executing"&&
       data(r).status==="executing"&&data(r).targetUid===uid&&data(r).operation==="password-direct"&&
       equal(data(d).accounts,lockedDirectory)){
      await api.commit([
       write(path,{active:p.active,credentialsRotated:p.credentialsRotated},fresh),
       write(dirPath,{accounts:entries},d),
       write(requestPath,{status:"cancelled",result:"Password unchanged. Original employee access restored.",failurePhase:phase,failureHttpStatus:http},r,["recoveredAt"]),
       write(lockPath,priorHold||{status:"idle"},l,["completedAt"])
      ]);
      restored=true;
     }
    }catch{/* Keep manual review if recovery is not confirmed. */}
   }
   if(restored)throw Error("Password not changed. Original access restored and account management unlocked. Step: "+phase+(http?" (HTTP "+http+").":"."));
   try{
    const [l,r]=await Promise.all([api.get(lockPath,true),api.get(requestPath,true)]);
    if(l&&r&&data(l).requestId===requestId&&data(l).status==="executing"&&data(r).status==="executing")
     await api.commit([write(lockPath,{status:"needs_review"},l,["reviewRequiredAt"]),
      write(requestPath,{status:"needs_review",result:"Operation did not fully verify. Inspect Authentication, profile and directory before retrying.",failurePhase:phase,failureHttpStatus:http},r,["reviewRequiredAt"])]);
   }catch{}
   throw Error("REVIEW REQUIRED — do not retry automatically. Request "+requestId+". "+(e.message||"Account operation interrupted."));
  }
  throw e;
 }finally{password=null;}
}

// Existing registry utilities, protected by the same isolated account-operation lock.
function idleGuard(lock){
 need(!lock||data(lock)?.status==="idle","An account operation is unfinished. Review its audit record first.");
 return lock?verify(lock):write(lockPath,{schema:1,status:"idle"},null);
}
export async function cancelPendingRequest(api,id){
 need(/^[a-zA-Z0-9_-]{1,128}$/.test(id),"Invalid request ID.");
 const path=queue+"/"+id,[r,lock]=await Promise.all([api.get(path),api.get(lockPath,true)]),item=data(r);
 need(item?.status==="pending","Only a pending request can be cancelled.");
 const auditPath="auditLogs/cancel-"+crypto.randomUUID();
 await api.commit([idleGuard(lock),write(path,{status:"cancelled",cancelledBy:"google-oauth-admin",...(item.operation==="password-direct"?{ciphertext:null}:{})},r,["cancelledAt"]),write(auditPath,{schema:1,operation:"cancel-request",status:"completed",targetUid:item.targetUid||"",requestId:id,actorUid:"google-oauth-admin",runner:"isolated-oauth-web"},null,["recordedAt"])]);
 need(data(await api.get(path)).status==="cancelled","Cancellation was not verified. Refresh the request queue.");
}
export async function hideInactiveNames(api){
 const [docs,dir,lock]=await Promise.all([api.list("users"),api.get(dirPath),api.get(lockPath,true)]);
 const profiles=docs.map(d=>validProfile(data(d))),entries=data(dir)?.accounts;
 need(!lock||data(lock)?.status==="idle","An account operation is unfinished. Review its audit record first.");
 need(Array.isArray(entries)&&entries.length<=200,"Invalid login directory.");
 const seen=new Set();
 for(const e of entries){const p=profiles.find(p=>p.id===e.id);need(p&&Object.keys(e).length===3&&equal(e,publicEntry(p))&&!seen.has(e.id),"Directory identity mismatch. Review before changing.");seen.add(e.id);}
 need(profiles.filter(p=>p.active).every(p=>seen.has(p.id)),"An active employee is missing from the directory. Review before changing.");
 const kept=entries.filter(e=>profiles.find(p=>p.id===e.id).active===true),removed=entries.length-kept.length;
 if(!removed)return 0;
 const auditPath="auditLogs/hide-inactive-"+crypto.randomUUID();
 await api.commit([idleGuard(lock),...docs.map(verify),write(dirPath,{accounts:kept},dir),write(auditPath,{schema:1,operation:"hide-inactive-names",status:"completed",removed,actorUid:"google-oauth-admin",runner:"isolated-oauth-web"},null,["recordedAt"])]);
 need(equal(data(await api.get(dirPath)).accounts,kept),"Directory update was not verified. Refresh before retrying.");return removed;
}


