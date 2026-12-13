import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth,setPersistence,browserSessionPersistence,onAuthStateChanged,signOut} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {getFirestore,collection,doc,getDocsFromServer,getDocFromServer,query,orderBy,limit,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {ADMIN_APP_NAME,ADMIN_UID,toCenter,protectBackNavigation,adminLogout,showStartupError} from "./admin-session.js?v=6";
import {premiumConfirm} from "../premium-dialog.js?v=1";
import {saveProfileEdit} from "./profile-edit.js?v=20261213-commercial-role";
import {suspendSalesAccess,restoreSalesAccess} from "./access-control.js?v=20261213-commercial-role";
import {bridgeStatus,queuePasswordReset,waitPasswordReset} from "./password-reset.js?v=2";
const config={apiKey:"AIzaSyDScGjxy9GjmZhd7MmVRJTE3fy5CbfmXa0",authDomain:"dad-sales-50d3a.firebaseapp.com",projectId:"dad-sales-50d3a",storageBucket:"dad-sales-50d3a.firebasestorage.app",messagingSenderId:"759363682015",appId:"1:759363682015:web:10c08258b69dd1fa8f736a"};
const app=initializeApp(config,ADMIN_APP_NAME),auth=getAuth(app),db=getFirestore(app);
const $=id=>document.getElementById(id);
const roles=new Map([["rep","Medical Representative"],["supervisor","Supervisor"],["chronic","Business Unit Chronic"],["anti-infective","Business Unit Anti Infective"],["country-manager","Country Manager"],["commercial-manager","Commercial Manager"]]);
const operations=new Map([["create","Create account"],["profile","Correct name / change role or team (request)"],["profile-edit-direct","Edit inactive employee profile now"],["replace","Replace employee"],["password","Reset password (legacy request)"],["password-direct","Set new password"],["suspend-access","Suspend sales access now"],["deactivate","Disable Authentication (request)"],["restore-access","Restore suspended sales access now"],["reactivate","Enable Authentication (request)"],["delete","Delete account"]]);
const requestCollection=collection(db,"system","user-management","requests");
let directory=[],profiles=[],requests=[],selected=null,busy=false,writing=false,leaving=false,loadToken=0;
function assertAdmin(){if(auth.currentUser?.uid!==ADMIN_UID)throw Error("Administrator session required.")}
function status(message,error=false){$("status").textContent=message;$("status").classList.toggle("error",error)}
function setBusy(value){busy=value;for(const id of ["refresh","hide-inactive","new-user","logout","submit-request","cancel-dialog","close-dialog"])$(id).disabled=value;document.querySelectorAll(".um-row-btn").forEach(b=>b.disabled=value)}
function node(tag,value,cls){const e=document.createElement(tag);if(value!==undefined)e.textContent=String(value);if(cls)e.className=cls;return e}
function roleLabel(v){return roles.get(v)||String(v||"Unknown")}
function teams(p){return [...new Set([p.team,...(Array.isArray(p.teams)?p.teams:[])].filter(v=>typeof v==="string"&&v.trim()))]}
function access(p){return p.active===true?"active":p.active===false?"inactive":"unknown"}
function empty(body,cols,msg){const tr=node("tr"),td=node("td",msg,"um-empty");td.colSpan=cols;tr.append(td);body.append(tr)}
function chip(v){return node("span",v.charAt(0).toUpperCase()+v.slice(1),"um-chip "+v)}
function cells(tr,values){for(const v of values){const td=node("td");td.append(v instanceof Node?v:node("span",v??"—"));tr.append(td)}}
function button(label,action){const b=node("button",label,"um-row-btn");b.type="button";b.disabled=busy;b.addEventListener("click",action);return b}
function selectOptions(el,options,first){const old=el.value;el.replaceChildren();if(first!==undefined)el.add(new Option(first,""));for(const [value,label] of options)el.add(new Option(label,value));if([...el.options].some(o=>o.value===old))el.value=old}
function renderMetrics(){const entries=[["Employee profiles",profiles.length],["Active data access",profiles.filter(p=>p.active===true).length],["Inactive data access",profiles.filter(p=>p.active===false).length],["Pending requests (loaded)",requests.filter(r=>r.status==="pending").length]];$("metrics").replaceChildren(...entries.map(([label,v])=>{const card=node("div",undefined,"um-kpi");card.append(node("span",label),node("strong",v.toLocaleString("en-US")));return card}))}
function renderEmployees(){const q=$("search").value.trim().toLocaleLowerCase(),role=$("role").value,team=$("team").value,a=$("access").value;
const shown=profiles.filter(p=>(!role||p.role===role)&&(!team||teams(p).includes(team))&&(!a||access(p)===a)&&(!q||[p.name,p.id,p.uid,roleLabel(p.role),...teams(p)].join(" ").toLocaleLowerCase().includes(q)));
$("count").textContent=shown.length.toLocaleString("en-US")+" of "+profiles.length.toLocaleString("en-US")+" employee profiles";const body=$("employees");body.replaceChildren();
if(!shown.length){empty(body,7,"No matching profiles.");return}
for(const p of shown){const tr=node("tr"),identity=node("div",undefined,"um-identity");identity.append(node("span",String(p.name||"?").trim().slice(0,1),"um-avatar"),node("strong",p.name||"Unnamed account"));cells(tr,[identity,p.id||p.uid,roleLabel(p.role),teams(p).join(" · ")||"—",chip(access(p)),chip(directory.some(a=>a.id===p.id)?(p.active===true?"visible":"review"):"hidden"),button("Manage",()=>openEditor(p))]);body.append(tr)}}
function renderRequests(){const body=$("requests");body.replaceChildren();if(!requests.length){empty(body,6,"No lifecycle requests yet.");return}for(const r of requests){const tr=node("tr");const date=r.createdAt?.toDate?.();const target=[r.targetName,r.targetId].filter(Boolean).join(" · ")||"—";const detail=[r.proposed?.name,r.proposed?.role?roleLabel(r.proposed.role):"",r.proposed?.team,...(r.proposed?.teams||[]),r.reason].filter(Boolean).join(" · ");cells(tr,[date?date.toLocaleString("en-GB"):"—",target,operations.get(r.operation)||r.operation,detail||"—",chip(String(r.status||"unknown")),r.status==="pending"?button("Cancel request",()=>cancelRequest(r)):"—"]);body.append(tr)}}
async function load(){assertAdmin();const token=++loadToken;setBusy(true);status("Loading employee profiles and lifecycle requests…");try{const [p,r,d]=await Promise.all([getDocsFromServer(collection(db,"users")),getDocsFromServer(query(requestCollection,orderBy("createdAt","desc"),limit(100))),getDocFromServer(doc(db,"loginDirectory","accounts"))]);if(token!==loadToken||auth.currentUser?.uid!==ADMIN_UID)return;
directory=d.data()?.accounts;if(!Array.isArray(directory))throw Error("Login directory unavailable.");profiles=p.docs.map(d=>({...d.data(),uid:d.id})).sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""),"ar"));requests=r.docs.map(d=>({...d.data(),requestId:d.id}));const teamNames=[...new Set(profiles.flatMap(teams))].sort((a,b)=>a.localeCompare(b));selectOptions($("role"),roles,"All roles");selectOptions($("team"),teamNames.map(t=>[t,t]),"All teams");selectOptions($("edit-role"),roles);$("team-options").replaceChildren(...teamNames.map(t=>new Option(t,t)));renderMetrics();renderEmployees();renderRequests();status("Administrator authenticated · "+profiles.length+" profiles · "+directory.length+" login names. Inactive visible accounts require review.");}catch(e){status("Could not load registry: "+(e.code||e.message),true)}finally{if(token===loadToken)setBusy(false)}}
function updateEditor(){const op=$("operation").value;const fields=op==="create"||op==="profile"||op==="replace"||op==="profile-edit-direct";const reset=op==="password-direct";$("password-fields").hidden=!reset;$("new-password").required=$("confirm-password").required=reset;if(!reset){$("new-password").value=$("confirm-password").value="";$("show-password").checked=false;$("new-password").type=$("confirm-password").type="password";}else{const token=selected?.uid;$("bridge-status").textContent="Checking trusted password bridge…";bridgeStatus({db,auth}).then(()=>{if($("operation").value==="password-direct"&&selected?.uid===token)$("bridge-status").textContent="Password bridge online · ready to reset."}).catch(()=>{if($("operation").value==="password-direct"&&selected?.uid===token)$("bridge-status").textContent="Password bridge offline. Start dad_password_bridge.py in Cloud Shell."});}$("profile-fields").hidden=!fields;$("new-fields").hidden=op!=="create"&&op!=="replace";$("new-id").required=op==="create"||op==="replace";$("name").required=fields;$("edit-role").required=fields;const nameOnly=op==="profile-edit-direct"&&selected?.role==="rep";$("edit-role").disabled=nameOnly;$("edit-team").readOnly=nameOnly;$("edit-teams").readOnly=nameOnly;const notes={"profile-edit-direct":"Save changes to an inactive account. For representatives, edit the name only, exactly as in the corrected current and historical sales workbooks. After a representative rename, set a new password before restoring access. Republish annual distribution before restoring access.","restore-access":"Restores previously approved sales access and login name after verifying current distribution. Does not enable a disabled Authentication identity. Fresh sign-in required.","suspend-access":"Immediately blocks new sales reads and hides the employee name. Keeps profile, approved years, password and sales. Authentication itself is not disabled by this operation.",create:"Creates a request only. A trusted administrator must provision Firebase Authentication and the inactive profile before distributing data.",profile:"Name or scope corrections require validation against historical sales and rebuilding affected distributions before activation.",replace:"Replacement requires a new account ID, review of historical sales attribution, revocation of the outgoing account and fresh distribution.",password:"Legacy password reset request.", "password-direct":"Set a new password without the old password. The trusted password bridge must be online. Account status and sales scope are preserved; old sessions are invalidated. Current passwords cannot be retrieved.",deactivate:"Queues full Authentication disabling for trusted execution. Use Suspend sales access now for immediate dashboard revocation without Cloud Shell.",reactivate:"Production activation remains locked during staging. Only publish the login name after verifying authentication, fresh permissions, credential rotation and valid distributions.",delete:"Deletion is a request only. Preserve required audit history and revoke access before removing authentication and data."};$("impact").textContent=notes[op]||"";$("submit-request").textContent=op==="suspend-access"?"Suspend access":op==="password-direct"?"Set password":op==="restore-access"?"Restore access":op==="profile-edit-direct"?"Save profile":"Queue request";$("submit-request").classList.toggle("um-danger",op==="suspend-access")}
function openEditor(p){if(busy)return;assertAdmin();selected=p;$("dialog-title").textContent=p?"Manage employee":"New account request";$("current-profile").replaceChildren();if(p){const box=node("div",undefined,"um-profile");box.append(node("strong",p.name||p.id),node("div",(p.id||p.uid)+" · "+roleLabel(p.role)),node("div",teams(p).join(" · ")||"No team assignment"),node("div","Data access: "+access(p)));$("current-profile").append(box)}
selectOptions($("operation"),p?[...operations].filter(([k])=>k!=="create"&&k!=="password"&&(k!=="profile-edit-direct"||p.active===false)&&(k!=="suspend-access"||p.active===true)&&(k!=="restore-access"||(p.active===false&&p.accessSuspendedBy===ADMIN_UID&&p.accessSuspendedAt&&p.salesYears?.length))):[["create",operations.get("create")]]);$("operation").value=p?(p.active===true?"suspend-access":(p.accessSuspendedBy===ADMIN_UID&&p.accessSuspendedAt&&p.salesYears?.length?"restore-access":"profile")):"create";$("new-id").value="";$("name").value=p?.name||"";$("edit-role").value=p?.role||"rep";$("edit-team").value=p?.team||"";$("edit-teams").value=Array.isArray(p?.teams)?p.teams.join("\n"):"";$("reason").value="";$("new-password").value=$("confirm-password").value="";$("show-password").checked=false;$("new-password").type=$("confirm-password").type="password";$("dialog-error").hidden=true;updateEditor();$("editor").showModal()}
function errorDialog(e){$("dialog-error").textContent=e.message||String(e);$("dialog-error").hidden=false}
function proposedProfile(){const name=$("name").value.trim(),role=$("edit-role").value,team=$("edit-team").value.trim(),assigned=[...new Set($("edit-teams").value.split(/\r?\n/).map(t=>t.trim()).filter(Boolean))];if(!name||!roles.has(role))throw Error("A name and supported role are required.");if(role==="supervisor"&&!team)throw Error("A supervisor requires a primary team.");if(["chronic","anti-infective"].includes(role)&&!assigned.length)throw Error("A business unit requires at least one assigned team.");return {name,role,team,teams:assigned}}
function newId(){const v=$("new-id").value.trim().toLowerCase();if(!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(v))throw Error("Use a unique ID of 2–64 letters, digits, underscores or hyphens.");if(profiles.some(p=>p.id===v||p.uid==="dad-"+v))throw Error("This account ID already exists.");return v}
$("request-form").addEventListener("submit",async e=>{e.preventDefault();if(busy)return;setBusy(true);let op=$("operation").value;try{assertAdmin();if(!operations.has(op)||(!selected&&op!=="create")||(selected&&op==="create"))throw Error("Invalid operation.");const reason=$("reason").value.trim();if(!reason)throw Error("Enter a reason for the request.");
if(op==="password-direct"){
 if(!selected)throw Error("Select an employee.");
 let password=$("new-password").value;const again=$("confirm-password").value;
 if(password!==again)throw Error("Passwords do not match.");if(!/^[\x21-\x7e]{6,64}$/.test(password))throw Error("Use 6–64 characters without spaces.");
 if(!await premiumConfirm(`Set a new password for ${selected.name} (${selected.id})? Existing sales sessions will be invalidated. Account status and permissions will remain unchanged.`,{title:"Reset password",accept:"Set password"}))return;
 writing=true;setBusy(true);$("new-password").value=$("confirm-password").value="";$("show-password").checked=false;$("new-password").type=$("confirm-password").type="password";
 let id;
 try{id=await queuePasswordReset({db,auth,expected:selected,password,reason});}finally{password="";}
 $("dialog-error").hidden=true;$("bridge-status").textContent="Encrypted request sent. Waiting for trusted execution…";
 let result;try{result=await waitPasswordReset({db,auth,id,onStatus:s=>{$("bridge-status").textContent="Reset status: "+s.replaceAll("_"," ");}});}catch{result={status:"pending_verification"};}
 $("editor").close();await load();
 if(result.status==="completed")status("Password changed successfully. Employee status and sales permissions preserved. Audit: "+id);
 else if(result.status==="needs_review")status("Password reset requires review. Do not retry. Request: "+id,true);
 else status("Reset not yet verified. Refresh the request queue; do not resubmit while pending. Request: "+id,true);
 return;
}
if(op==="profile-edit-direct"){
 if(!selected||selected.active!==false)throw Error("Select an inactive employee profile.");
 const proposal=proposedProfile();
 if(!await premiumConfirm(`Save changes to ${selected.name}? This account will remain inactive until the corrected sales workbook is published and access restored. Authentication and historical transactions will not change automatically. After a representative rename, a new password is required before restoring access.`,{title:`Save employee profile`,accept:`Save profile`}))return;
 writing=true;const result=await saveProfileEdit({db,auth,expected:selected,proposal,reason});$("editor").close();await load();status(`Profile saved. Republish sales distribution before restoring access. Audit: ${result.requestId}`);return;
}
if(op==="restore-access"){
 if(!selected||selected.active!==false)throw Error("Select a previously suspended employee.");
 if(!await premiumConfirm(`Restore previously approved sales access for ${selected.name} (${selected.id})? The login name will become visible. Authentication state will not be changed. Fresh sign-in required.`,{title:"Restore sales access",accept:"Restore access"}))return;
 writing=true;setBusy(true);const result=await restoreSalesAccess({db,auth,expected:selected,reason});$("editor").close();await load();status("Sales access restored. Fresh sign-in required. Authentication status unchanged. Audit: "+result.requestId);return;
}
if(op==="suspend-access"){
 if(!selected||selected.active!==true)throw Error("Select an active employee.");
 if(!await premiumConfirm(`Suspend sales access for ${selected.name} (${selected.id}) now? The employee will be removed from the login directory. Authentication credentials and historical sales will not be deleted.`,{title:"Suspend sales access",tone:"danger",accept:"Suspend access"}))return;
 writing=true;setBusy(true);
 const result=await suspendSalesAccess({db,auth,expected:selected,reason});
 $("editor").close();await load();
 status("Sales access suspended and login name hidden. Audit recorded: "+result.requestId+". Authentication status unchanged.");
 return;
}
const proposal=["create","profile","replace"].includes(op)?proposedProfile():null;const id=["create","replace"].includes(op)?newId():selected.id;const uid=["create","replace"].includes(op)?"dad-"+id:selected.uid;const before=selected?{uid:selected.uid,id:selected.id||"",name:selected.name||"",role:selected.role||"",team:selected.team||"",teams:Array.isArray(selected.teams)?selected.teams:[],active:selected.active===true?true:selected.active===false?false:null}:null;
writing=true;setBusy(true);const ref=doc(requestCollection);await runTransaction(db,async tx=>{assertAdmin();if(before){const current=await tx.get(doc(db,"users",before.uid));if(!current.exists())throw Error("The selected profile no longer exists.");const p=current.data();if(p.name!==before.name||p.role!==before.role||(p.team||"")!==before.team||JSON.stringify(p.teams||[])!==JSON.stringify(before.teams)||p.active!==before.active)throw Error("The selected profile changed. Refresh and try again.");}if(["create","replace"].includes(op)){const candidate=await tx.get(doc(db,"users",uid));if(candidate.exists())throw Error("This account ID already exists in Firebase.");}
tx.set(ref,{schema:1,operation:op,status:"pending",targetUid:uid,targetId:id||"",targetName:proposal?.name||before?.name||"",previous:before,proposed:proposal,reason,requestedBy:auth.currentUser.uid,createdAt:serverTimestamp()});});
$("editor").close();await load();status("Lifecycle request queued. No employee account or access permission was changed.");}catch(e){errorDialog(e)}finally{writing=false;setBusy(false)}});
async function cancelRequest(r){if(busy)return;setBusy(true);try{assertAdmin();if(!await premiumConfirm(`Cancel this pending lifecycle request?`,{title:"Cancel request",accept:"Cancel request",cancel:"Keep request"}))return;writing=true;await runTransaction(db,async tx=>{const ref=doc(requestCollection,r.requestId),snap=await tx.get(ref);if(!snap.exists()||snap.data().status!=="pending")throw Error("Request is no longer pending.");tx.update(ref,{status:"cancelled",cancelledAt:serverTimestamp(),cancelledBy:auth.currentUser.uid,...(snap.data().operation==="password-direct"?{ciphertext:null}:{})})});await load();status("Request cancelled. Employee accounts are unchanged.")}catch(e){status(e.message,true)}finally{writing=false;setBusy(false)}}
async function hideInactiveNames(){
 if(busy)return;
 setBusy(true);
 try{
  assertAdmin();if(!await premiumConfirm(`Remove inactive employee names from the Firebase sign-in directory? Profiles, sales data and Authentication accounts will not be modified.`,{title:"Hide inactive names",accept:"Hide names"}))return;writing=true;
  const ref=doc(db,"loginDirectory","accounts");
  const removed=await runTransaction(db,async tx=>{
   assertAdmin();
   const snap=await tx.get(ref),entries=snap.data()?.accounts;
   if(!Array.isArray(entries)||entries.length>200)throw Error("Unexpected login directory. Review before continuing.");
   const ids=new Set();
   for(const entry of entries){
    if(!entry||typeof entry.id!=="string"||!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(entry.id)||ids.has(entry.id.toLowerCase()))throw Error("Invalid or duplicate directory ID.");
    ids.add(entry.id.toLowerCase());
   }
   const found=await Promise.all(entries.map(a=>tx.get(doc(db,"users","dad-"+a.id.toLowerCase()))));
   const kept=entries.filter((a,i)=>{
    const p=found[i].data();
    if(!found[i].exists()||p.id!==a.id||p.name!==a.name||p.role!==a.role||typeof p.active!=="boolean")throw Error("Directory/profile mismatch: "+a.id);
    return p.active===true;
   });
   if(kept.length!==entries.length)tx.update(ref,{accounts:kept});
   return entries.length-kept.length;
  });
  await load();status("Removed "+removed+" inactive login names. No accounts or sales data changed.");
 }catch(e){status("Directory update stopped: "+e.message,true)}finally{writing=false;setBusy(false)}
}
$("hide-inactive").addEventListener("click",hideInactiveNames);
$("show-password").addEventListener("change",()=>{$("new-password").type=$("confirm-password").type=$("show-password").checked?"text":"password"});$("editor").addEventListener("close",()=>{$("new-password").value=$("confirm-password").value="";$("show-password").checked=false;$("new-password").type=$("confirm-password").type="password";});
$("operation").addEventListener("change",updateEditor);$("new-user").addEventListener("click",()=>openEditor(null));for(const id of ["cancel-dialog","close-dialog"])$(id).addEventListener("click",()=>{if(!busy)$("editor").close()});$("editor").addEventListener("cancel",e=>{if(busy)e.preventDefault()});
for(const id of ["search","role","team","access"])$(id).addEventListener(id==="search"?"input":"change",renderEmployees);$("clear-filters").addEventListener("click",()=>{for(const id of ["search","role","team","access"])$(id).value="";renderEmployees()});$("refresh").addEventListener("click",load);
$("logout").addEventListener("click",async()=>{if(busy)return;leaving=true;setBusy(true);try{await adminLogout(auth)}catch(e){leaving=false;status(e.message,true);setBusy(false)}});
document.querySelector(".admin-back").addEventListener("click",e=>{if(busy)e.preventDefault()});window.addEventListener("beforeunload",e=>{if(writing&&!leaving){e.preventDefault();e.returnValue=""}});protectBackNavigation();
try{await setPersistence(auth,browserSessionPersistence);onAuthStateChanged(auth,async user=>{if(user?.uid!==ADMIN_UID){++loadToken;$("workspace").hidden=true;profiles=[];requests=[];directory=[];$("employees").replaceChildren();$("requests").replaceChildren();if($("editor").open)$("editor").close();if(user)try{await signOut(auth)}catch(e){showStartupError(e);return}toCenter(leaving?null:"users.html");return}$("workspace").hidden=false;await load()},showStartupError)}catch(e){showStartupError(e)}
