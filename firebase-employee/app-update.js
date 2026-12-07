// This checks a static GitHub Pages asset, never Firebase or the sales dataset.
const releaseURL=new URL("./app-release.json",import.meta.url);
const localBuild=Number(document.querySelector('meta[name="dad-app-build"]')?.content||0);
const minCheckInterval=60_000;
let lastCheck=0,checking=false,available=null,nav=null,control=null,note=null;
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
function mountControl(){
 if(control)return;
 const target=document.querySelector(".entry-actions")||document.querySelector("#dashboard > header");
 if(!target)return;
 nav=document.createElement("div");nav.className="dad-release-control";
 control=document.createElement("button");control.type="button";control.className="dad-release-button";
 control.setAttribute("aria-label","Update available. Reload DAD Sales");
 control.title="Update available";
 control.innerHTML=`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10a8 8 0 1 0-2 7m2-12v5h-5"/></svg><span>Update</span><i aria-hidden="true"></i>`;
 note=document.createElement("span");note.className="dad-release-note";note.setAttribute("role","status");note.hidden=true;
 nav.append(control,note);
 const logout=target.querySelector(":scope > #logout");
 if(logout){
  const actions=document.createElement("div");actions.className="dad-release-actions";
  logout.before(actions);actions.append(nav,logout);
 }else target.append(nav);
 control.onclick=update;
}
function clearUpdate(){
 available=null;
 if(nav)nav.hidden=true;
 if(note)note.hidden=true;
}
async function readyPage(build){
 const next=new URL(pageURL);
 next.searchParams.set("_dad_release",build+"-"+Date.now());
 const response=await fetchStatic(next);
 if(!response.ok)return null;
 const html=new DOMParser().parseFromString(await response.text(),"text/html");
 const nextBuild=Number(html.querySelector('meta[name="dad-app-build"]')?.content||0);
 return Number.isSafeInteger(nextBuild)&&nextBuild>=build?next:null;
}
async function check(){
 if(document.hidden||document.documentElement.dataset.entryMode==="install"||checking||Date.now()-lastCheck<minCheckInterval)return;
 if(navigator.onLine===false)return;
 checking=true;lastCheck=Date.now();
 try{
  const r=await fetchStatic(releaseURL);
  if(!r.ok)return;
  const info=await r.json();
  if(info.schema!==1||info.application!=="dad-sales"||!Number.isSafeInteger(info.build)||info.build<1)return;
  if(info.build<=localBuild||!Number.isSafeInteger(localBuild)||localBuild<1){clearUpdate();return;}
  const next=await readyPage(info.build);
  if(!next){clearUpdate();return;}
  available=info.build;
  mountControl();
  if(nav)nav.hidden=false;
  if(note)note.hidden=true;
 }catch{/* A failed static check must never interrupt the application. */}
 finally{checking=false;}
}
async function update(){
 if(!available||!control||control.disabled)return;
 control.disabled=true;
 nav.dataset.state="checking";note.hidden=false;note.textContent="Checking update…";
 try{
  const next=await readyPage(available);
  if(next){location.replace(next.href);return;}
 }catch{/* It can become unavailable if the network drops after the initial check. */}
 clearUpdate();
 control.disabled=false;
 delete nav.dataset.state;
}
window.addEventListener("pageshow",check);
document.addEventListener("visibilitychange",check);
window.addEventListener("focus",check);
window.addEventListener("online",check);
void check();
