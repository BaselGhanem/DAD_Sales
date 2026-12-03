import {createApi,scopes,identityOf} from "./management-api.js";
import {loadRegistry,perform} from "./management-lifecycle.js";
const $=id=>document.getElementById(id),origin="https://dad-sales-50d3a.web.app";
const labels={rep:"Medical Representative",supervisor:"Supervisor",chronic:"Business Unit Chronic","anti-infective":"Business Unit Anti Infective","country-manager":"Country Manager"};
const operations={
 create:["Create employee","Creates an inactive profile and a disabled Authentication account. Publish matching sales before activating."],
 edit:["Edit employee","Updates an inactive profile. Representative name changes require a corrected sales workbook and a new password before activation."],
 replace:["Replace employee","Keeps the employee slot and historical transactions. Sets a new password and disables the account until the corrected sales distribution is published."],
 password:["Set new password","Changes the password without asking for the old password. Existing access and Authentication state are restored; old sales sessions are invalidated."],
 activate:["Activate account","Enables Authentication and approved sales access after verifying the published distribution."],
 suspend:["Suspend account","Immediately removes sales access and disables Authentication. Keeps the profile and historical sales."],
 delete:["Delete account","Permanently deletes the disabled Authentication identity and employee profile. Historical sales remain; the account ID cannot be reused."]
};
let authorization=null,expires=0,busy=false,writing=false,profiles=[],selected=null,lock=null;
const api=createApi(()=>authorization&&Date.now()<expires?authorization:null);
const status=(message,tone="")=>{$("status").textContent=message;$("status").dataset.state=tone;};
const error=message=>{$("editor-status").textContent=message;};
function controls(){
 const connected=!!authorization&&Date.now()<expires;
 $("connect").disabled=busy;$("disconnect").hidden=!connected;$("disconnect").disabled=busy;$("refresh").disabled=busy;$("create").disabled=busy||!connected||!!(lock&&lock.status!=="idle");
 $("registry").hidden=!connected;$("apply").disabled=busy;$("cancel").disabled=writing;
 for(const b of $("rows").querySelectorAll("button"))b.disabled=busy||!connected||!!(lock&&lock.status!=="idle");
}
function render(){
 const query=$("search").value.trim().toLocaleLowerCase(),rows=$("rows");rows.replaceChildren();
 for(const p of profiles.filter(p=>[p.name,p.id,labels[p.role]].join(" ").toLocaleLowerCase().includes(query))){
  const tr=document.createElement("tr");
  for(const v of [p.name,p.id,labels[p.role],p.active?"Active":"Inactive"]){const td=document.createElement("td");td.textContent=v;tr.append(td);}
  const td=document.createElement("td"),b=document.createElement("button");b.type="button";b.textContent="Manage";b.addEventListener("click",()=>open(p));td.append(b);tr.append(td);rows.append(tr);
 }
 if(!rows.children.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=5;td.textContent="No matching employees.";tr.append(td);rows.append(tr);}
 controls();
}
async function refresh(){
 const result=await loadRegistry(api);profiles=result.profiles;lock=result.lock;render();
 if(lock&&lock.status!=="idle"){status("Review required: an unfinished account operation is locked. Request: "+lock.requestId+". Do not retry until reviewed.","error");return false;}
 status("Connected · "+profiles.length+" employee profiles. Google authorization is held in memory only.","pass");return true;
}
function clearSecrets(){$("new-password").value=$("confirm-password").value="";$("show-password").checked=false;$("new-password").type=$("confirm-password").type="password";}
function disconnect(){authorization=null;expires=0;profiles=[];selected=null;lock=null;clearSecrets();if($("editor").open)$("editor").close();$("rows").replaceChildren();controls();status("Disconnected. Authorize Google to manage accounts.");}
function updateEditor(){
 const op=$("operation").value,profile=["create","edit","replace"].includes(op),password=["create","replace","password"].includes(op);
 $("impact").textContent=operations[op][1];$("profile-fields").hidden=!profile;$("password-fields").hidden=!password;
 $("employee-id").required=op==="create";$("employee-id").readOnly=op!=="create";
 $("employee-name").required=profile;
 const keepRole=op==="replace"||op==="edit"&&selected?.role==="rep";
 $("role").disabled=!profile||keepRole;$("team").readOnly=!!(profile&&selected?.role==="rep");$("teams").readOnly=!!(profile&&selected?.role==="rep");
 $("new-password").required=$("confirm-password").required=password;if(!password)clearSecrets();
 error("");
}
function open(p){
 if(busy||!authorization||lock&&lock.status!=="idle")return;selected=p;const el=$("operation");el.replaceChildren();
 const choices=p?p.active?["password","suspend"]:["edit","replace","password","activate","suspend","delete"]:["create"];
 for(const key of choices)el.add(new Option(operations[key][0],key));
 $("edit-title").textContent=p?p.name+" · "+p.id:"New employee";
 $("employee-id").value=p?.id||"";$("employee-name").value=p?.name||"";$("role").value=p?.role||"rep";$("team").value=p?.team||"";$("teams").value=p?.teams?.join("\n")||"";$("reason").value="";clearSecrets();updateEditor();$("editor").showModal();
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
 if(location.origin!==origin||window.top!==window.self){status("Administration is available only on the isolated Firebase Hosting origin.","error");return;}
 const clientId=$("client").value.trim();
 if(!/^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)){status("Enter the public OAuth web client ID.","error");return;}
 if(!window.google?.accounts?.oauth2){status("Google authorization library unavailable. Refresh the page.","error");return;}
 busy=true;authorization=null;controls();status("Waiting for Google authorization…");
 try{
  const client=google.accounts.oauth2.initTokenClient({client_id:clientId,scope:scopes.join(" "),include_granted_scopes:false,callback:async response=>{
   try{
    if(response.error||!response.access_token||!google.accounts.oauth2.hasGrantedAllScopes(response,...scopes))throw Error("The requested Google permissions were not granted.");
    authorization=response.access_token;delete response.access_token;
    expires=Date.now()+Math.min(900000,Number(response.expires_in||0)*1000-30000);
    if(expires<=Date.now()+60000)throw Error("Authorization lifetime is too short. Reauthorize.");
    // Only the public OAuth client ID is retained; no access token is persisted.
    try{localStorage.setItem("dad-admin-public-client-id",clientId);}catch{}
    await refresh();
   }catch(e){disconnect();status(e.message||"Authorization failed.","error");}
   finally{busy=false;controls();}
  },error_callback:()=>{busy=false;disconnect();status("Google authorization was cancelled or unavailable.","error");}});
  client.requestAccessToken({prompt:"select_account"});
 }catch(e){busy=false;disconnect();status("Could not open the Google authorization window.","error");}
});
$("disconnect").addEventListener("click",()=>{if(!busy)disconnect();});
$("refresh").addEventListener("click",async()=>{if(busy)return;busy=true;controls();try{await refresh();}catch(e){status(e.message,"error");}finally{busy=false;controls();}});
$("create").onclick=()=>open(null);$("search").addEventListener("input",render);
$("operation").addEventListener("change",updateEditor);
$("show-password").addEventListener("change",()=>{$("new-password").type=$("confirm-password").type=$("show-password").checked?"text":"password";});
$("cancel").onclick=()=>{if(!busy)$("editor").close();};
$("editor").addEventListener("close",clearSecrets);$("editor").addEventListener("cancel",e=>{if(busy)e.preventDefault();});
$("edit-form").addEventListener("submit",async e=>{
 e.preventDefault();if(busy)return;
 const op=$("operation").value,id=(op==="create"?$("employee-id").value.trim().toLowerCase():selected?.id)||"",reason=$("reason").value.trim();
 let password=$("new-password").value;
 const input={name:$("employee-name").value.trim(),role:$("role").value,team:$("team").value.trim(),teams:$("teams").value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)};
 error("");
 try{identityOf(id);if(!reason)throw Error("Enter a reason.");if(["create","replace","password"].includes(op)&&(!/^[!-~]{6,64}$/.test(password)||password!==$("confirm-password").value))throw Error("Enter matching new passwords of 6–64 characters without spaces.");if(Date.now()+90000>=expires)throw Error("Reconnect Google before starting this operation.");}catch(err){password=null;error(err.message);return;}
 busy=true;controls();
 try{
  const accepted=await confirmAction(operations[op][0],(op==="create"?input.name:selected.name)+" · "+id+"\n\n"+operations[op][1]);
  if(!accepted)return;
  writing=true;clearSecrets();$("editor-status").textContent="Operation in progress. Do not close this page.";
  const result=await perform(api,{operation:op,id,input,password,reason,expected:selected},message=>{$("editor-status").textContent=message;status(message);});password=null;
  $("editor").close();writing=false;
  try{await refresh();}catch(err){status("Operation completed; refresh the registry to verify display. "+result.requestId,"error");return;}
  status(result.result+"\nAudit: "+result.requestId,"pass");
 }catch(err){clearSecrets();password=null;error(err.message);status(err.message,"error");
  if(String(err.message).includes("REVIEW REQUIRED")){lock={status:"needs_review"};$("editor").close();}
 }finally{password=null;writing=false;busy=false;controls();}
});
window.addEventListener("beforeunload",e=>{if(writing){e.preventDefault();e.returnValue="";}});
window.addEventListener("pagehide",()=>{authorization=null;expires=0;clearSecrets();});
setInterval(()=>{if(authorization&&Date.now()>=expires&&!busy)disconnect();},5000);
try{$("client").value=localStorage.getItem("dad-admin-public-client-id")||"";}catch{}
if(location.origin!==origin){$("connect").disabled=true;status("Open this page on the isolated Firebase Hosting domain.","error");}else controls();
