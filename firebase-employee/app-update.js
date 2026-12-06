// This checks a static GitHub Pages asset, never Firebase or the sales dataset.
const releaseURL=new URL("./app-release.json",import.meta.url);
const localBuild=Number(document.querySelector('meta[name="dad-app-build"]')?.content||0);
const docsStamp=value=>{
 const m=/^(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d):(\d\d)$/.exec(value);
 return m?new Date(+m[3],+m[1]-1,+m[2],+m[4],+m[5],+m[6]).getTime():0;
};
const localStamp=docsStamp(document.lastModified);
const minCheckInterval=60_000;
let lastCheck=0,checking=false,available=null,nav=null,control=null,note=null;
const pageURL=new URL(location.href);
if(pageURL.searchParams.has("_dad_release")){
 pageURL.searchParams.delete("_dad_release");
 history.replaceState(history.state,"",pageURL.href);
}
function fetchStatic(url,method="GET"){
 const options={method,cache:"no-store",credentials:"omit",redirect:"error"};
 if(typeof AbortSignal.timeout==="function")options.signal=AbortSignal.timeout(8000);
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
async function check(){
 if(document.hidden||document.documentElement.dataset.entryMode==="install"||checking||Date.now()-lastCheck<minCheckInterval)return;
 if(navigator.onLine===false)return;
 checking=true;lastCheck=Date.now();
 try{
  const r=await fetchStatic(releaseURL);
  if(!r.ok)return;
  const info=await r.json();
  if(info.schema!==1||info.application!=="dad-sales"||!Number.isSafeInteger(info.build)||info.build<1)return;
  const serverStamp=Date.parse(r.headers.get("Last-Modified")||"");
  const byBuild=info.build>localBuild;
  const byTime=localStamp>0&&Number.isFinite(serverStamp)&&serverStamp>localStamp;
  if(byBuild||byTime){
   available={build:info.build,stamp:byTime?serverStamp:0};
   mountControl();
   if(note&&note.hidden){note.hidden=false;note.textContent="Update available";}
  }
 }catch{/* An offline or failed version check never interrupts the application. */}
 finally{checking=false;}
}
async function update(){
 if(!available||!control||control.disabled)return;
 control.disabled=true;nav.dataset.state="checking";note.hidden=false;note.textContent="Checking update…";
 try{
  const next=new URL(pageURL);
  next.searchParams.set("_dad_release",String(available.stamp||available.build)+"-"+Date.now());
  const r=await fetchStatic(next,available.stamp?"HEAD":"GET");
  if(!r.ok)throw Error();
  if(available.stamp){
   const stamp=Date.parse(r.headers.get("Last-Modified")||"");
   if(!Number.isFinite(stamp)||stamp<available.stamp)throw Error();
  }
  if(!available.stamp){
   const html=new DOMParser().parseFromString(await r.text(),"text/html");
   if(Number(html.querySelector('meta[name="dad-app-build"]')?.content||0)<available.build)throw Error();
  }
  location.replace(next.href);
 }catch{nav.dataset.state="error";note.textContent="Update not ready. Try again in a moment.";control.disabled=false;}
}
window.addEventListener("pageshow",check);
document.addEventListener("visibilitychange",check);
window.addEventListener("focus",check);
window.addEventListener("online",check);
void check();
