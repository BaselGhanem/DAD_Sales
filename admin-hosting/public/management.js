import {OAUTH_CLIENT_ID} from "./oauth-config.js";
import {passwordChangeTimes,passwordChangeDate,adminPasswordChangeList} from "./password-tracking.js?v=admin-password-list-1";
import {mountPasswordShare} from "./password-share.js?v=3-copy-close";
import {createApi,scopes,identityOf} from "./management-api.js?v=20261213-commercial-role";
import {loadRegistry,perform,cancelPendingRequest,hideInactiveNames,accountOperationGate} from "./management-lifecycle.js?v=20261213-commercial-role";
const $=id=>document.getElementById(id),origin="https://dad-sales-50d3a.web.app";
const passwordShare=mountPasswordShare($,{onCopied:()=>status("تم نسخ رسالة الموظف.","pass")});
let editorFinished=false;
const labels={rep:"Medical Representative",supervisor:"Supervisor",chronic:"Business Unit Chronic","anti-infective":"Business Unit Anti Infective","country-manager":"Country Manager","commercial-manager":"Commercial Manager"};
const operations={
 create:["Create employee","Creates an inactive profile and a disabled Authentication account. Publish matching sales before activating."],
 edit:["Edit employee","Updates an inactive profile. Representative name changes require a corrected sales workbook and a new password before activation."],
 replace:["Replace employee","Keeps the employee slot and historical transactions. Sets a new password and disables the account until the corrected sales distribution is published."],
 password:["Set new password",""],
 activate:["Activate account","Enables Authentication and approved sales access after verifying the published distribution."],
 suspend:["Suspend account","Immediately removes sales access and disables Authentication. Keeps the profile and historical sales."],
 delete:["Delete account","Permanently deletes the disabled Authentication identity and employee profile. Historical sales remain; the account ID cannot be reused."]
};
let authorization=null,expires=0,busy=false,writing=false,profiles=[],selected=null,lock=null,directory=[],requests=[],directoryIssue="",passwordDates=new Map();
const api=createApi(()=>authorization&&Date.now()<expires?authorization:null);
const status=(message,tone="")=>{$("status").textContent=message;$("status").dataset.state=tone;};
const error=message=>{$("editor-status").textContent=message;};
const workspace=()=>{
 try{return window.parent!==window&&window.parent.location.origin===origin?window.parent.dadWorkspace:null;}catch{return null;}
};
const connected=()=>!!authorization&&Date.now()<expires;
const gate=()=>accountOperationGate(lock,requests,profiles,directory);
 const locked=()=>gate().blocked;
 const bulkLocked=()=>locked()||lock?.status==="needs_review";
 const targetBlocked=uid=>!!uid&&requests.some(r=>r.targetUid===uid&&!["completed","cancelled"].includes(r.status));
const assigned=p=>[...new Set([p.team,...(p.teams||[])].filter(Boolean))];
const node=(tag,value,cls)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=String(value);if(cls)e.className=cls;return e;};
const chip=value=>node("span",String(value).replaceAll("_"," ").replace(/^./,m=>m.toUpperCase()),"um-chip "+value);
const action=(label,handler)=>{const b=node("button",label,"um-row-btn");b.type="button";b.addEventListener("click",handler);return b;};
const cells=(tr,values)=>{for(const value of values){const td=node("td");td.append(value instanceof Node?value:node("span",value??"—"));tr.append(td);}};
const empty=(body,n,message)=>{const tr=node("tr"),td=node("td",message,"um-empty");td.colSpan=n;tr.append(td);body.append(tr);};
function sessionDisplay(){
 const online=connected(),remaining=online?Math.max(0,Math.ceil((expires-Date.now())/1000)):0,soon=online&&remaining<=300;
 $("session-dot").dataset.state=online?(soon?"expiring":"online"):"offline";
 $("session-label").textContent=online?"Authorized":"Disconnected";
 $("session-detail").textContent=online?(soon?"Session expires soon. Renew before another operation.":"Google access token stays in this tab only."):"Authorize Google to open the employee registry.";
 $("session-clock").hidden=!online;
 $("session-time").textContent=[Math.floor(remaining/3600),Math.floor(remaining%3600/60),remaining%60].map(n=>String(n).padStart(2,"0")).join(":");
 $("connect").textContent=online?"Renew authorization":"Authorize Google";
 $("connect").hidden=online&&!soon;
}
function controls(){
 const online=connected(),blocked=locked()||!!directoryIssue;
 sessionDisplay();
 $("connect").disabled=busy;$("disconnect").hidden=!online;$("disconnect").disabled=busy;
 $("registry").hidden=!online;$("refresh").disabled=busy;$("admin-password-list").disabled=busy||!online;
 $("create").disabled=busy||!online||blocked;$("hide-inactive").disabled=busy||!online||bulkLocked();
 $("apply").disabled=busy||editorFinished;$("operation").disabled=busy||editorFinished;$("cancel").disabled=busy;$("editor-close").disabled=busy;
 for(const b of $("rows").querySelectorAll("button"))b.disabled=busy||!online||blocked||targetBlocked(b.dataset.employeeUid);
 for(const b of $("requests").querySelectorAll("button"))b.disabled=busy||!online||bulkLocked();
}
const employeeFilters={
 "role-filter":{all:"All roles",values:p=>[p.role],label:v=>labels[v]},
 "team-filter":{all:"All teams",values:assigned,label:v=>v},
 "access-filter":{all:"All statuses",values:p=>[p.active?"active":"inactive"],label:v=>({active:"Active",inactive:"Inactive"})[v]},
 "password-filter":{all:"All passwords",values:p=>[passwordDates.has(p.uid)?"changed":"not-recorded"],label:v=>({changed:"Changed","not-recorded":"No change recorded"})[v]}
};
const employeeFilterIds=Object.keys(employeeFilters);
function linkedEmployees(){
 const query=$("search").value.trim().toLocaleLowerCase();
 const selected=Object.fromEntries(employeeFilterIds.map(id=>[id,$(id).value]));
 const entries=profiles.filter(p=>!query||[p.name,p.id,labels[p.role],...assigned(p)].join(" ").toLocaleLowerCase().includes(query)).map(p=>({p,values:Object.fromEntries(employeeFilterIds.map(id=>[id,employeeFilters[id].values(p)]))}));
 const matches=(entry,except)=>employeeFilterIds.every(id=>id===except||!selected[id]||entry.values[id].includes(selected[id]));
 for(const id of employeeFilterIds){
  const select=$(id),spec=employeeFilters[id],current=selected[id];
  const available=new Set(entries.filter(entry=>matches(entry,id)).flatMap(entry=>entry.values[id]));
  // Retain the current selection when search or new data leaves it with no matches.
  const keys=[...new Set([...available,...(current?[current]:[])])].sort((a,b)=>spec.label(a).localeCompare(spec.label(b)));
  const items=keys.map(key=>[key,spec.label(key)+(available.has(key)?"":" (no matches)")]);
  const options=[[ "",spec.all],...items];
  if(select.options.length!==options.length||options.some(([value,label],i)=>select.options[i].value!==value||select.options[i].text!==label)){
   select.replaceChildren(...options.map(([value,label])=>new Option(label,value)));select.value=current;
  }
 }
 return entries.filter(entry=>matches(entry)).map(entry=>entry.p);
}
function renderMetrics(){
 const pending=requests.filter(r=>!["completed","cancelled"].includes(r.status)).length;
 $("metrics").replaceChildren(...[["Employee profiles",profiles.length],["Enabled accounts",profiles.filter(p=>p.active).length],[`Password set by admin pending`,profiles.filter(p=>p.active&&p.passwordChangeRequired===true).length],["Inactive data access",profiles.filter(p=>!p.active).length],["Outstanding requests",pending]].map(([label,value])=>{const card=node("div",undefined,"um-kpi");card.append(node("span",label),node("strong",value.toLocaleString("en-US")));return card;}));
}
function render(){
 const rows=$("rows"),shown=linkedEmployees();rows.replaceChildren();
 $("count").textContent=shown.length+" of "+profiles.length+" employee profiles";
 for(const p of shown){
  const tr=node("tr"),identity=node("div",undefined,"um-identity");
  identity.append(node("span",String(p.name||"?").slice(0,1),"um-avatar"),node("strong",p.name));
  const visible=directory.some(e=>e.id===p.id);
  const date=passwordDates.get(p.uid),passwordCell=date?node("time",passwordChangeDate(date),"um-password-date"):node("span","—");
  if(date)passwordCell.dateTime=new Date(date).toISOString();
  const manage=action(targetBlocked(p.uid)?"Review required":"Manage",()=>open(p));manage.dataset.employeeUid=p.uid;
  cells(tr,[identity,p.id,labels[p.role],assigned(p).join(" · ")||"—",chip(p.active?"active":"inactive"),chip(visible?(p.active?"visible":"review"):"hidden"),passwordCell,manage]);rows.append(tr);
 }
 if(!shown.length)empty(rows,8,"No matching employees.");
 controls();
}
function showAdminPasswordChanges(){
 if(busy||!connected())return;
 const list=adminPasswordChangeList(profiles,requests),body=$("admin-password-rows");
 body.replaceChildren();
 $("admin-password-count").textContent=list.length+" "+(list.length===1?"account":"accounts")+" with a recorded admin change";
 for(const item of list){
  const tr=node("tr"),name=node("bdi",item.name),date=node("time",passwordChangeDate(item.time),"um-password-date");
  date.dateTime=new Date(item.time).toISOString();
  cells(tr,[name,item.id,labels[item.role]||item.role,chip(item.active?"active":"inactive"),date]);body.append(tr);
 }
 if(!list.length)empty(body,5,"No admin password changes recorded for existing accounts.");
 $("admin-password-dialog").showModal();
 $("admin-password-close").focus();
}
function renderRequests(){
 const body=$("requests"),filter=$("request-filter").value;
 body.replaceChildren();
 const dateKey=r=>{const t=Date.parse(r.createdAt||r.completedAt||"");return Number.isFinite(t)?t:0;};
 const order=r=>["completed","cancelled"].includes(r.status)?1:0;
 const filtered=requests.filter(r=>!filter||r.status===filter).sort((a,b)=>order(a)-order(b)||dateKey(b)-dateKey(a));
 const shown=filtered.slice(0,100);
 $("request-count").textContent=shown.length+" of "+filtered.length+" matching records · Most recent, outstanding first";
 const names={"password-direct":"Set new password","password":"Reset password","profile-edit-direct":"Edit employee","profile":"Edit employee","reactivate":"Activate account","deactivate":"Suspend account","restore-access":"Restore sales access","suspend-access":"Suspend sales access","create":"Create employee","replace":"Replace employee","delete":"Delete account"};
 for(const r of shown){
  const tr=node("tr"),date=dateKey(r)?new Date(dateKey(r)).toLocaleString("en-GB"):"—",target=[r.targetName,r.targetId].filter(Boolean).join(" · ")||"—",detail=[r.proposed?.name,r.proposed?.role?labels[r.proposed.role]:"",r.reason,r.result,r.failurePhase?"Step: "+r.failurePhase:"",r.failureHttpStatus?"HTTP "+r.failureHttpStatus:""].filter(Boolean).join(" · ");
  cells(tr,[date,target,names[r.operation]||r.operation||"—",detail||"—",chip(r.status||"unknown"),r.status==="pending"?action("Cancel request",()=>cancelRequest(r)):"—"]);body.append(tr);
 }
 if(!shown.length)empty(body,6,"No matching requests.");
 controls();
}
async function refresh(){
 const result=await loadRegistry(api);profiles=result.profiles;lock=result.lock;directory=result.directory;requests=result.requests;directoryIssue=result.directoryIssue;passwordDates=passwordChangeTimes(profiles,requests);
 renderMetrics();render();renderRequests();
 if(locked()){status("Review required: an unfinished account operation is locked. Request: "+lock.requestId+". Do not retry until reviewed.","error");return false;}
 if(directoryIssue){status("Directory requires review: "+directoryIssue+" Account changes are blocked until resolved.","error");return false;}
 const reviews=gate().reviews;
 if(reviews.length){status("Review required for "+reviews.map(r=>r.targetId).join(", ")+". Other employee accounts remain available.","error");return true;}
 status("Connected · "+profiles.length+" employee profiles · "+directory.length+" visible login names.","pass");return true;
}
async function cancelRequest(r){
 if(busy||!connected()||bulkLocked())return;
 busy=true;controls();
 try{
  if(!await confirmAction("Cancel request","Cancel this pending request for "+(r.targetName||r.targetId||"the selected employee")+"? Account and sales data will not change."))return;
  writing=true;await cancelPendingRequest(api,r.requestId);if(await refresh())status("Request cancelled. Account and sales data are unchanged.","pass");
 }catch(e){status(e.message,"error");}finally{writing=false;busy=false;controls();}
}
async function hideNames(){
 if(busy||!connected()||bulkLocked())return;
 busy=true;controls();
 try{
  if(!await confirmAction("Hide inactive names","Remove inactive profiles from the public login directory? Passwords, profiles and sales remain unchanged."))return;
  writing=true;const n=await hideInactiveNames(api);const ready=await refresh();if(ready)status("Removed "+n+" inactive login names. No account or sales data changed.","pass");
 }catch(e){status(e.message,"error");}finally{writing=false;busy=false;controls();}
}
function clearSecrets(){$("new-password").value=$("confirm-password").value="";$("show-password").checked=false;$("new-password").type=$("confirm-password").type="password";}
function disconnect(message="Disconnected. Authorize Google to manage accounts."){passwordShare.hide();authorization=null;expires=0;profiles=[];selected=null;lock=null;directory=[];requests=[];directoryIssue="";passwordDates=new Map();clearSecrets();if($("admin-password-dialog").open)$("admin-password-dialog").close();$("admin-password-count").textContent="";$("admin-password-rows").replaceChildren();if($("confirmation").open)$("confirmation").close();if($("editor").open)$("editor").close();for(const id of ["rows","requests","metrics","current-profile"])$(id).replaceChildren();controls();status(message);}
function updateEditor(){
 const op=$("operation").value,profile=["create","edit","replace"].includes(op),password=["create","replace","password"].includes(op);
 $("impact").textContent=operations[op][1];$("impact").hidden=op==="password";$("profile-fields").hidden=!profile;$("password-fields").hidden=!password;
 $("employee-id").required=op==="create";$("employee-id").readOnly=op!=="create";
 $("employee-name").required=profile;
 const supervisorReplace=op==="replace"&&selected?.role==="supervisor";
 const keepRole=op==="replace"||op==="edit"&&selected?.role==="rep";
 $("teams").closest("label").hidden=supervisorReplace;
 if(supervisorReplace)$("impact").textContent="Keeps the supervisor’s current team and sales history. Sets the new password and activates the account once the existing sales distribution is verified.";
 $("role").disabled=!profile||keepRole;$("team").readOnly=!!(profile&&selected?.role==="rep"||supervisorReplace);$("teams").readOnly=!!(profile&&selected?.role==="rep");
 $("new-password").required=$("confirm-password").required=password;if(!password)clearSecrets();
 error("");
}
function open(p){
 if(busy||!connected()||locked()||directoryIssue||targetBlocked(p?.uid))return;selected=p;const el=$("operation");el.replaceChildren();
 const choices=p?p.active?(p.role==="supervisor"?["password","replace","suspend"]:["password","suspend"]):["edit","replace","password","activate","suspend","delete"]:["create"];
 for(const key of choices)el.add(new Option(operations[key][0],key));
 $("edit-title").textContent=p?"Manage employee":"New employee";$("current-profile").replaceChildren();if(p){const card=node("div",undefined,"um-profile");card.append(node("strong",p.name),node("div",p.id+" · "+labels[p.role]),node("div",assigned(p).join(" · ")||"No team assignment"),node("div","Data access: "+(p.active?"Active":"Inactive")));$("current-profile").append(card);}
 $("employee-id").value=p?.id||"";$("employee-name").value=p?.name||"";$("role").value=p?.role||"rep";$("team").value=p?.team||"";$("teams").value=p?.teams?.join("\n")||"";editorFinished=false;passwordShare.hide();clearSecrets();updateEditor();$("editor").showModal();$("editor").querySelector(".employee-editor-body").scrollTop=0;controls();
}
function confirmAction(title,message){
 const dialog=$("confirmation");$("confirm-title").textContent=title;$("confirm-message").textContent=message;
 return new Promise(resolve=>{
  let result=false;
  $("confirm-no").onclick=()=>dialog.close();
  $("confirm-yes").onclick=()=>{result=true;dialog.close();};
  dialog.addEventListener("close",()=>resolve(result),{once:true});dialog.showModal();$("confirm-no").focus();
 });
}
$("connect").addEventListener("click",()=>{
 if(busy)return;
 if(workspace()){workspace().requireAuthorization();return;}
 if(location.origin!==origin||window.top!==window.self){status("Administration is available only on the isolated Firebase Hosting origin.","error");return;}
 const clientId=OAUTH_CLIENT_ID;
 if(!window.google?.accounts?.oauth2){status("Google authorization library unavailable. Refresh the page.","error");return;}
 busy=true;controls();status("Waiting for Google authorization…");
 try{
  const client=google.accounts.oauth2.initTokenClient({client_id:clientId,scope:scopes.join(" "),include_granted_scopes:false,callback:async response=>{
   try{
    if(response.error||!response.access_token||!google.accounts.oauth2.hasGrantedAllScopes(response,...scopes))throw Error("The requested Google permissions were not granted.");
    authorization=response.access_token;delete response.access_token;
    const lifetime=Number(response.expires_in);if(!Number.isFinite(lifetime)||lifetime<=0)throw Error("Invalid Google token lifetime.");expires=Date.now()+lifetime*1000-30000;
    if(expires<=Date.now()+60000)throw Error("Authorization lifetime is too short. Reauthorize.");
    await refresh();
   }catch(e){disconnect();status(e.message||"Authorization failed.","error");}
   finally{busy=false;controls();}
  },error_callback:()=>{busy=false;disconnect();status("Google authorization was cancelled or unavailable.","error");}});
  client.requestAccessToken({prompt:""});
 }catch(e){busy=false;disconnect();status("Could not open the Google authorization window.","error");}
});
$("admin-password-list").addEventListener("click",showAdminPasswordChanges);
$("admin-password-close").addEventListener("click",()=>$("admin-password-dialog").close());
$("admin-password-dialog").addEventListener("close",()=>{$("admin-password-count").textContent="";$("admin-password-rows").replaceChildren()});
$("disconnect").addEventListener("click",()=>{if(!busy){if(workspace())workspace().signOut();else disconnect();}});
$("refresh").addEventListener("click",async()=>{if(busy)return;busy=true;controls();try{await refresh();}catch(e){status(e.message,"error");}finally{busy=false;controls();}});
$("create").onclick=()=>open(null);$("search").addEventListener("input",render);for(const id of employeeFilterIds)$(id).addEventListener("change",render);$("clear-filters").onclick=()=>{for(const id of ["search",...employeeFilterIds])$(id).value="";render();};$("request-filter").addEventListener("change",renderRequests);$("hide-inactive").onclick=hideNames;
$("operation").addEventListener("change",updateEditor);
$("show-password").addEventListener("change",()=>{$("new-password").type=$("confirm-password").type=$("show-password").checked?"text":"password";});
$("cancel").onclick=$("editor-close").onclick=()=>{if(!busy)$("editor").close();};
$("editor").addEventListener("close",()=>{editorFinished=false;passwordShare.hide();clearSecrets();controls();});$("editor").addEventListener("cancel",e=>{if(busy)e.preventDefault();});
$("edit-form").addEventListener("submit",async e=>{
 e.preventDefault();if(busy||editorFinished)return;
 passwordShare.hide();
 const op=$("operation").value,id=(op==="create"?$("employee-id").value.trim().toLowerCase():selected?.id)||"";
 const recipient=op==="password"&&selected?.active===true?selected.name:op==="replace"?$("employee-name").value.trim():"";
 let password=$("new-password").value;
 const input={name:$("employee-name").value.trim(),role:$("role").value,team:$("team").value.trim(),teams:op==="replace"&&selected?.role==="supervisor"?[]:$("teams").value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)};
 error("");
 try{identityOf(id);if(["create","replace","password"].includes(op)&&(!/^[!-~]{6,64}$/.test(password)||password!==$("confirm-password").value))throw Error("Enter matching new passwords of 6–64 characters without spaces.");if(Date.now()+90000>=expires)throw Error("Renew Google authorization before starting this operation.");}catch(err){password=null;error(err.message);return;}
 busy=true;controls();
 try{
  const accepted=await confirmAction(operations[op][0],(op==="create"?input.name:selected.name)+" · "+id+($("impact").hidden?"":"\n\n"+$("impact").textContent));
  if(!accepted)return;
  writing=true;clearSecrets();$("editor-status").textContent="Operation in progress. Do not close this page.";
  const result=await perform(api,{operation:op,id,input,password,expected:selected},message=>{$("editor-status").textContent=message;status(message);});
  writing=false;
  const canShare=!!(result.active&&recipient&&password);
  try{
   if(canShare){editorFinished=true;error("Password saved. The login message is ready.");passwordShare.show(recipient,password);}
   else $("editor").close();
  }catch{/* Password change already verified. */}finally{password=null;}
  try{await refresh();}catch(err){status("Operation completed; refresh the registry to verify display. "+result.requestId,"error");return;}
  status(result.result+"\nAudit: "+result.requestId,"pass");
 }catch(err){clearSecrets();password=null;error(err.message);status(err.message,"error");
  if(String(err.message).includes("REVIEW REQUIRED")){
   $("editor").close();
   try{await refresh();status(err.message,"error");}
   catch{lock={status:"unverified"};status(err.message+" Refresh to verify account state.","error");}
  }
 }finally{password=null;writing=false;busy=false;controls();}
});
window.addEventListener("beforeunload",e=>{if(writing){e.preventDefault();e.returnValue="";}});
window.addEventListener("pagehide",()=>{passwordShare.hide();authorization=null;expires=0;clearSecrets();$("registry").hidden=true;});
window.addEventListener("pageshow",e=>{if(e.persisted&&!busy)disconnect();});
setInterval(()=>{if(authorization&&Date.now()>=expires&&!busy)disconnect("Authorization expired. Authorize Google again.");else sessionDisplay();},1000);
if(location.origin!==origin){$("connect").disabled=true;status("Open this page on the isolated Firebase Hosting domain.","error");}else controls();

const bridged=workspace();
if(bridged){
 $("workspace-back").onclick=e=>{e.preventDefault();if(!writing)bridged.go("sales");};
 const grant=bridged.getManagementSession(window);
 if(grant){
  authorization=grant.access;expires=grant.until;busy=true;controls();
  refresh().catch(e=>{disconnect("The connected Google account could not open the employee registry.");status(e.message,"error");})
   .finally(()=>{busy=false;controls()});
 }
}


