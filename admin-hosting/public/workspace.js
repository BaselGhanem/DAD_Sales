import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth,setPersistence,browserSessionPersistence,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {createApi,scopes} from "./management-api.js";
const ORIGIN="https://dad-sales-50d3a.web.app", UID="BVvTHG5HYHVvhPIOt2lZsAwtgA32";
const config={apiKey:"AIzaSyDScGjxy9GjmZhd7MmVRJTE3fy5CbfmXa0",authDomain:"dad-sales-50d3a.firebaseapp.com",projectId:"dad-sales-50d3a",appId:"1:759363682015:web:10c08258b69dd1fa8f736a"};
const $=id=>document.getElementById(id);
const frames={sales:$("sales-frame"),management:$("management-frame"),preview:$("preview-frame")};
const paths={sales:"./center/",management:"./management.html",preview:"./firebase-preview/"};
const normalize=t=>t==="management"||t==="preview"?t:"sales";
let view=normalize(new URL(location.href).searchParams.get("view")),grant=null,busy=false,timer=0,auth=null;
const allowed=()=>grant!==null&&grant.until>Date.now()&&auth?.currentUser?.uid===UID;
function closeFrames(){
 for(const f of Object.values(frames)){f.hidden=true;f.removeAttribute("src");}
 $("workspace-frame").hidden=true;$("workspace-nav").hidden=true;$("login-workspace").hidden=false;
}
function go(tab){
 tab=normalize(tab);view=tab;if(!allowed())return;
 for(const [key,f] of Object.entries(frames)){
  const visible=key===tab;
  if(visible&&!f.hasAttribute("src"))f.src=paths[key];
  f.hidden=!visible;$(key+"-tab").setAttribute("aria-current",String(visible));
 }
 $("workspace-frame").hidden=false;$("workspace-nav").hidden=false;$("login-workspace").hidden=true;
 const url=new URL(location.href);url.searchParams.set("view",tab);history.replaceState(null,"",url);
}
function clear(){grant=null;clearInterval(timer);closeFrames();}
async function logout(message="Signed out. Authorize Google to start a new admin session."){
 clear();
 try{if(auth?.currentUser)await signOut(auth);}catch{}
 $("status").textContent=message;
}
const protocol=Object.freeze({
 go,
 getManagementSession(caller){
  // The IAM credential is memory-only and can only be requested from this
  // workspace's same-origin, allowlisted User Management frame.
  if(!allowed()||caller!==frames.management.contentWindow)return null;
  try{if(caller.location.origin!==ORIGIN||caller.location.pathname!=="/management.html")return null;}catch{return null;}
  return {access:grant.access,until:grant.until};
 },
 signOut:()=>logout(),
 requireAuthorization:()=>logout("Authorization has expired. Select Authorize Google again.")
});
if(location.origin!==ORIGIN||window!==window.top){
 $("status").textContent="The workspace must be opened directly on the isolated admin website.";
}else{
 Object.defineProperty(window,"dadWorkspace",{value:protocol});
 try{
  auth=getAuth(initializeApp(config,"dad-sales-admin"));
  await setPersistence(auth,browserSessionPersistence);
  onAuthStateChanged(auth,user=>{if(!user||user.uid!==UID){clear();}});
  $("authorize").disabled=false;
 }catch{$("status").textContent="The secure admin session could not be prepared.";}
 $("sales-tab").onclick=()=>go("sales");$("management-tab").onclick=()=>go("management");$("preview-tab").onclick=()=>go("preview");
 $("authorize").onclick=async()=>{
  if(busy||!auth)return;
  busy=true;$("authorize").disabled=true;$("status").textContent="Waiting for Google authorization…";
  try{
   const provider=new GoogleAuthProvider();for(const scope of scopes)provider.addScope(scope);
   provider.setCustomParameters({prompt:"select_account"});
   const result=await signInWithPopup(auth,provider);
   const credential=GoogleAuthProvider.credentialFromResult(result),token=credential?.accessToken;
   if(result.user.uid!==UID||!result.user.providerData.some(p=>p.providerId==="google.com")||!token)
    throw Error("Use the Google account linked to the DAD Sales administrator.");
   $("status").textContent="Verifying the administrator and management permissions…";
   await createApi(()=>token).verifyAdminAccess(UID);
   if(auth.currentUser?.uid!==UID)throw Error("The administrator session changed. Authorize again.");
   // Firebase only returns the Google access token, not its expiry. Keep a
   // conservative window, and never persist it or pass it in a URL.
   grant={access:token,until:Date.now()+40*60*1000};go(view);
   timer=setInterval(()=>{
    if(!allowed()){void logout("Authorization expired. Authorize Google again.");return;}
    $("session").textContent=Math.ceil((grant.until-Date.now())/60000)+" min";
   },1000);
  }catch(e){
   const message=e?.code==="auth/popup-blocked"?"Allow the Google popup for this site and try again.":e?.code==="auth/popup-closed-by-user"?"Google authorization was cancelled.":e?.code?"Google authorization could not be completed ("+e.code+").":e?.message||"Authorization could not be verified.";
   await logout(message);
  }finally{busy=false;$("authorize").disabled=false;}
 };
 addEventListener("pagehide",()=>{grant=null;clearInterval(timer);});
 addEventListener("pageshow",e=>{if(e.persisted)void logout();});
}
