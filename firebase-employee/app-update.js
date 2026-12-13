// Reads a static, public release file only. No sales data or Firebase requests.
const releaseURL=new URL("./app-release.json",import.meta.url);
const localBuild=Number(document.querySelector('meta[name="dad-app-build"]')?.content||0);
const minCheckInterval=60_000;
let lastCheck=0,checking=false,available=null,gate=null,control=null,note=null,previousFocus=null;
const pageURL=new URL(location.href);
if(pageURL.searchParams.has("_dad_release")){
 pageURL.searchParams.delete("_dad_release");
 history.replaceState(history.state,"",pageURL.href);
}
function fetchStatic(url){
 const options={cache:"no-store",credentials:"omit",redirect:"error"};
 if(typeof globalThis.AbortSignal?.timeout==="function")options.signal=AbortSignal.timeout(8000);
 return fetch(url,options);
}
function add(tag,cls,text){
 const node=document.createElement(tag);
 if(cls)node.className=cls;
 if(text)node.textContent=text;
 return node;
}
function ensureGate(){
 if(gate)return;
 gate=add("dialog","dad-required-update");
 gate.setAttribute("aria-labelledby","dad-required-title");
 gate.setAttribute("aria-describedby","dad-required-description");
 gate.setAttribute("aria-modal","true");
 const brand=add("p","dad-required-brand","DAD SALES");
 const title=add("h2","","Update required");title.id="dad-required-title";
 const text=add("p","","A new version is ready. Tap Update to continue.");text.id="dad-required-description";
 control=add("button","","Update");control.type="button";
 note=add("p","dad-required-note");note.setAttribute("role","status");note.hidden=true;
 gate.append(brand,title,text,control,note);
 gate.addEventListener("cancel",event=>event.preventDefault());
 control.onclick=update;
 document.body.appendChild(gate);
}
function clearUpdate(){
 available=null;
 if(!gate?.open)return;
 gate.close();
 control.disabled=false;
 note.hidden=true;
 if(previousFocus?.isConnected)previousFocus.focus();
 previousFocus=null;
}
async function readyPage(build){
 const next=new URL(pageURL);
 next.hash="";
 next.searchParams.delete("_dad_view");
 next.searchParams.set("_dad_release",build+"-"+Date.now());
 const response=await fetchStatic(next);
 if(!response.ok)return null;
 const html=new DOMParser().parseFromString(await response.text(),"text/html");
 const nextBuild=Number(html.querySelector('meta[name="dad-app-build"]')?.content||0);
 return Number.isSafeInteger(nextBuild)&&nextBuild>=build?next:null;
}
async function check(){
 if(document.hidden||document.documentElement.dataset.entryMode==="install"||checking||control?.disabled||Date.now()-lastCheck<minCheckInterval)return;
 if(navigator.onLine===false)return;
 checking=true;lastCheck=Date.now();
 try{
  const r=await fetchStatic(releaseURL);
  if(!r.ok)return;
  const info=await r.json();
  if(info.schema!==1||info.application!=="dad-sales"||!Number.isSafeInteger(info.build)||info.build<1)return;
  if(info.build<=localBuild||!Number.isSafeInteger(localBuild)||localBuild<1){clearUpdate();return;}
  if(!await readyPage(info.build))return;
  ensureGate();
  if(!gate.open){
   previousFocus=document.activeElement;
   gate.showModal();
   control.focus();
  }
  available=info.build;
  gate.querySelector("#dad-required-description").textContent=`A new version is ready. Build ${localBuild} → ${available}. Tap Update to continue.`;
 }catch{/* Do not block when the new version could not be verified. */}
 finally{checking=false;}
}
async function update(){
 if(!available||!control||control.disabled)return;
 control.disabled=true;note.hidden=false;note.textContent="Loading the update…";
 try{
  const next=await readyPage(available);
  if(next){try{sessionStorage.setItem("dad-pharma-navigation",JSON.stringify({mode:"update",at:Date.now()}));}catch{}location.replace(next.href);return;}
 }catch{/* Keep the confirmed update visible so the user can retry. */}
 control.disabled=false;note.textContent="Could not load the update. Check your connection and tap Update again.";
 control.focus();
}
window.addEventListener("pageshow",check);
document.addEventListener("visibilitychange",check);
window.addEventListener("focus",check);
window.addEventListener("online",()=>{lastCheck=0;void check();});
setInterval(check,minCheckInterval);
void check();
