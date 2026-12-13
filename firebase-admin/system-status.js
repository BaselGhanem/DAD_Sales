import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth,setPersistence,browserSessionPersistence,onAuthStateChanged,signOut} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {getFirestore,collection,doc,getDocFromServer,getDocsFromServer} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {ADMIN_APP_NAME,ADMIN_UID,toCenter,protectBackNavigation,adminLogout,showStartupError} from "./admin-session.js?v=6";
import {premiumConfirm} from "../premium-dialog.js?v=1";
import {prepareHierarchy,publishHierarchy} from "./hierarchy-maintenance.js?v=1";
import {allowedYears,matchesAccessScope} from "./scope.js?v=1";
const config={apiKey:"AIzaSyDScGjxy9GjmZhd7MmVRJTE3fy5CbfmXa0",authDomain:"dad-sales-50d3a.firebaseapp.com",projectId:"dad-sales-50d3a",storageBucket:"dad-sales-50d3a.firebasestorage.app",messagingSenderId:"759363682015",appId:"1:759363682015:web:10c08258b69dd1fa8f736a"};
const app=initializeApp(config,ADMIN_APP_NAME),auth=getAuth(app),db=getFirestore(app),$=id=>document.getElementById(id);
const fmt=n=>Number.isFinite(n)?n.toLocaleString("en-US"):"—";
const date=t=>t?.toDate?.().toLocaleString("en-GB",{timeZone:"Asia/Amman"})||"—";
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e};
const chip=(s,ok)=>el("span",s,"um-chip "+(ok?"active":"pending"));
function row(body,values){const tr=el("tr");for(const value of values){const td=el("td");td.append(value instanceof Node?value:el("span",value));tr.append(td)}body.append(tr)}
let busy=false,leaving=false,generation=0,plan=null,capacity=null;
function status(message,error=false){$("status").textContent=message;$("status").classList.toggle("error",error)}
function setBusy(v){busy=v;$("capacity-scan").disabled=v||!$("capacity-year").value;$("capacity-year").disabled=v;$("capacity-calc").disabled=v||!capacity;$("refresh").disabled=v;$("logout").disabled=v;$("hierarchy-year").disabled=v;$("hierarchy-analyze").disabled=v||!$("hierarchy-year").value;$("hierarchy-publish").disabled=v||!plan?.writes}
function clear(){capacity=null;for(const id of ["metrics","releases","estimates","capacity-metrics","capacity-rows","capacity-year"])$(id).replaceChildren();$("capacity-note").textContent="Scan a published year to estimate full-year loads without downloading sales chunks.";}
async function load(){
 if(auth.currentUser?.uid!==ADMIN_UID||busy)return;
 const token=++generation;plan=null;setBusy(true);clear();$("hierarchy-year").replaceChildren();$("hierarchy-result").textContent="Read-only analysis first. Available while all employee profiles are inactive.";status("Reading annual release and account metadata…");
 try{
  const [masters,users,directory,passwordService]=await Promise.all([getDocsFromServer(collection(db,"masterData")),getDocsFromServer(collection(db,"users")),getDocFromServer(doc(db,"loginDirectory","accounts")),getDocFromServer(doc(db,`system`,`password-onboarding`))]);
  const years=masters.docs.filter(s=>/^staging-\d{4}$/.test(s.id)).map(s=>({year:s.id.slice(8),master:s.data()})).sort((a,b)=>b.year.localeCompare(a.year));
  if(years.length>100)throw Error("Unexpected annual manifest count.");
  const distributions=await Promise.all(years.map(y=>getDocFromServer(doc(db,"system","distribution-"+y.year))));
  if(token!==generation||auth.currentUser?.uid!==ADMIN_UID)return;
  const service=passwordService.data();
  const independent=service?.mode===`apps-script`&&service.status===`online`;
  $("capacity-worker-hours").value=independent?`0`:`24`;
  const entries=directory.data()?.accounts;
  const active=users.docs.filter(s=>s.data().active===true).length;
  const passwordPending=users.docs.filter(s=>s.data().active===true&&s.data().passwordChangeRequired===true).length;
  let aligned=0,totalRows=0,validTotals=true;
  for(let i=0;i<years.length;i++){
   const {year,master:m}=years[i],d=distributions[i].data();
   const valid=m.schema===1&&m.year===year&&typeof m.revision==="string"&&m.days&&typeof m.days==="object"&&Number.isSafeInteger(m.rows);
   const ok=valid&&d?.schema===1&&d.year===year&&d.sourceRevision===m.revision&&d.accounts===users.size;
   if(ok){aligned++;$("capacity-year").add(new Option(year,year));if(active===0)$("hierarchy-year").add(new Option(year,year));}
   if(valid)totalRows+=m.rows;else validTotals=false;
   const payload=valid?Object.values(m.days).reduce((sum,x)=>sum+(Number.isFinite(x?.bytes)?x.bytes:NaN),0):NaN;
   row($("releases"),[year,fmt(valid?m.rows:NaN),fmt(valid?Object.keys(m.days).length:NaN),Number.isFinite(payload)?fmt(Math.ceil(payload/1024))+" KiB":"—",fmt(d?.accounts),date(d?.publishedAt||m.publishedAt),chip(!valid?"Review master":ok?"Aligned":d?"Review":"Pending",ok)]);
   row($("estimates"),[year,fmt(d?.masterChangedChunks),fmt(d?.changedChunks),fmt(d?.estimatedWrites),date(d?.publishedAt)]);
  }
  for(const [label,value] of [[`First-password service`,independent?`Independent endpoint`:(service?.status===`online`&&service.expiresAt>Date.now()/1000?`Temporary worker`:`Offline`)],["Employee profiles",fmt(users.size)],["Enabled accounts",fmt(active)],["Personal password pending",fmt(passwordPending)],["Sales access ready",fmt(active-passwordPending)],["Visible login names",Array.isArray(entries)?fmt(entries.length):"Unavailable"],["Aligned annual releases",aligned+" / "+years.length],["Master transactions",validTotals?fmt(totalRows):"Review"]]){
   const card=el("div",undefined,"um-kpi");card.append(el("span",label),el("strong",value));$("metrics").append(card);
  }
  if(!years.length)row($("releases"),["No annual manifests","—","—","—","—","—","Pending"]);
  $("snapshot").textContent="Last checked: "+new Date().toLocaleString("en-GB",{timeZone:"Asia/Amman"})+" · Amman";
  status("Metadata overview complete. No data written; current quota usage must be checked in Firebase Console.");
 }catch(e){clear();status("System status unavailable: "+(e.code||e.message),true)}finally{if(token===generation)setBusy(false)}
}

const isVacant=p=>/^vacant\b/i.test(String(p.name||"").trim());
const roleLabels={rep:"Medical Representative",supervisor:"Supervisor",chronic:"Business Unit Chronic","anti-infective":"Business Unit Anti Infective","country-manager":"Country Manager","commercial-manager":"Commercial Manager"};
function capacityInput(id,min,max){const e=$(id),n=Number(e.value);if(!e.value.trim()||!Number.isInteger(n)||n<min||n>max)throw Error("Enter an integer between "+min+" and "+max+" for "+id.replace("capacity-","")+".");return n;}
function estimateCapacity(records,loads,hours,other){
 const total=records.reduce((s,x)=>({reads:s.reads+x.reads,checks:s.checks+x.checks,bytes:s.bytes+x.bytes,ready:s.ready+Number(x.ready)}),{reads:0,checks:0,bytes:0,ready:0});
 const workerHours=capacityInput(`capacity-worker-hours`,0,24),workerReads=Math.ceil(workerHours*3600/20)+Math.ceil(workerHours*3600/60),workerWrites=Math.ceil(workerHours*3600/60);
 const otherWrites=capacityInput(`capacity-other-writes`,0,20000);
 const cold=total.reads*loads,poll=total.checks*Math.ceil(hours*6),projected=cold+poll+workerReads+other;
 return {...total,cold,poll,workerReads,workerWrites,projectedWrites:workerWrites+otherWrites,other,projected,headroom:50000-projected};
}
function renderCapacity(){
 if(!capacity)return;
 try{
  const loads=capacityInput("capacity-loads",1,10),hours=capacityInput("capacity-hours",0,24),other=capacityInput("capacity-other",0,50000);
  const e=estimateCapacity(capacity.records,loads,hours,other);
  const roles=[...new Set(capacity.records.map(x=>x.role))];
  $("capacity-metrics").replaceChildren();$("capacity-rows").replaceChildren();
  const cards=[["Active accounts modeled",fmt(capacity.records.length),`Inactive profiles preserved: ${fmt(capacity.inactive)}`],["Ready manifests",fmt(e.ready)+" / "+fmt(capacity.records.length),"Scope and release metadata only"],["Full load reads",fmt(e.cold),loads+" full load(s) per account"],["Dashboard check reads",fmt(e.poll),hours+" visible hours"],[`Worker daily reads`,fmt(e.workerReads),`Query checks and heartbeat reads`],[`Planned daily writes`,fmt(e.projectedWrites),`Worker heartbeat + entered write allowance`],["Projected daily reads",fmt(e.projected),e.ready!==capacity.records.length?"Incomplete: missing or invalid manifests":(e.projected/50000*100).toFixed(1)+"% of 50,000"],["Daily read headroom",e.headroom<0?"−"+fmt(-e.headroom):fmt(e.headroom),e.ready!==capacity.records.length?"Incomplete estimate":e.headroom<0?"Over daily allowance":"Before extra traffic"]];
  for(const [label,value,note] of cards){const card=el("article");card.append(el("span",label),el("strong",value),el("small",note));$("capacity-metrics").append(card);}
  for(const role of roles){const group=capacity.records.filter(x=>x.role===role),a=estimateCapacity(group,1,0,0);row($("capacity-rows"),[roleLabels[role]||role,fmt(group.length),fmt(a.ready)+" / "+fmt(group.length),fmt(a.reads),(a.bytes/1048576).toFixed(2)]);}
  $("capacity-note").textContent=capacity.year+" · "+fmt(capacity.records.length)+" active accounts · "+fmt(capacity.inactive)+" inactive profiles preserved · "+fmt(capacity.records.length-e.ready)+" incomplete manifests. "+(e.ready!==capacity.records.length?"Do not rely on this incomplete forecast.":e.projected>50000?"Projected load exceeds Spark daily reads.":e.projected>40000?"Limited headroom; stagger onboarding and avoid repeated full downloads.":"Within the modeled allowance; actual usage must still be monitored.")+` Worker estimates apply to the current Cloud Shell polling service; first-password submissions, retries and request-status polling are additional. This is a planning scenario, not measured billing. No employee account or sales document changed.`;
 }catch(e){$("capacity-note").textContent=e.message;}
}
async function scanCapacity(){
 if(busy||auth.currentUser?.uid!==ADMIN_UID)return;
 const year=$("capacity-year").value;if(!/^\d{4}$/.test(year))return;
 capacity=null;setBusy(true);$("capacity-metrics").replaceChildren();$("capacity-rows").replaceChildren();$("capacity-note").textContent="Reading account and release metadata…";
 try{
  const [users,master,release]=await Promise.all([getDocsFromServer(collection(db,"users")),getDocFromServer(doc(db,"masterData","staging-"+year)),getDocFromServer(doc(db,"system","distribution-"+year))]);
  const m=master.data(),r=release.data();if(!m||!r||m.schema!==1||m.year!==year||r.schema!==1||r.year!==year||r.sourceRevision!==m.revision||r.accounts!==users.size)throw Error("The selected release is missing or out of sync.");
  const profiles=users.docs.map(s=>s.data()),named=profiles.filter(p=>p.active===true),records=[];
  for(let i=0;i<named.length;i+=8){
   if(auth.currentUser?.uid!==ADMIN_UID)throw Error("Administrator session changed.");
   const group=await Promise.all(named.slice(i,i+8).map(async p=>{
    const result={role:p.role,ready:false,reads:0,checks:0,bytes:0};
    try{
     const snapshot=await getDocFromServer(doc(db,"userData",p.uid,"years",year)),d=snapshot.data();
     if(!d||d.schema!==1||d.year!==year||d.sourceRevision!==m.revision||!matchesAccessScope(d,p)||!d.days||!Number.isSafeInteger(d.ownRows)||d.ownRows<0)return result;
     const days=Object.values(d.days);
     if((!days.length&&(d.ownRows!==0||(d.comparisonRows??0)!==0))||days.some(x=>!Number.isSafeInteger(x.chunks)||x.chunks<1||!Number.isSafeInteger(x.bytes)||x.bytes<1))return result;
     const y=new Set([...allowedYears(p),year]).size,chunks=days.reduce((n,x)=>n+x.chunks,0),bytes=days.reduce((n,x)=>n+x.bytes,0);
     return {...result,ready:true,reads:chunks*3+25+8*y,checks:2+2*y,bytes};
    }catch{return result;}
   }));
   records.push(...group);
   $("capacity-note").textContent="Scanned "+records.length+" / "+named.length+" active accounts…";
  }
  if(auth.currentUser?.uid!==ADMIN_UID)return;
  capacity={year,records,inactive:profiles.length-named.length};renderCapacity();status("Read-only capacity scan complete. No sales or account changes.");
 }catch(e){$("capacity-note").textContent=e.message;status("Capacity scan stopped: "+e.message,true);}finally{setBusy(false);}
}
$("capacity-scan").addEventListener("click",scanCapacity);
$("capacity-calc").addEventListener("click",renderCapacity);
$("capacity-year").addEventListener("change",()=>{capacity=null;$("capacity-metrics").replaceChildren();$("capacity-rows").replaceChildren();$("capacity-note").textContent="Scan the selected year.";setBusy(false);});

$("hierarchy-year").addEventListener("change",()=>{plan=null;$("hierarchy-result").textContent="Analyze this year before publishing.";setBusy(false)});
$("hierarchy-analyze").addEventListener("click",async()=>{
 if(busy||!$("hierarchy-year").value)return;
 plan=null;setBusy(true);
 try{
  plan=await prepareHierarchy({db,auth,year:$("hierarchy-year").value});
  $("hierarchy-result").textContent=plan.changed+" employee manifests need updated labels · "+plan.writes+" estimated writes · zero sales chunks.";
  status("Hierarchy analysis complete. No changes written.");
 }catch(e){plan=null;status("Hierarchy analysis stopped: "+e.message,true)}finally{setBusy(false)}
});
$("hierarchy-publish").addEventListener("click",async()=>{
 if(busy||!plan?.writes)return;
 const p=plan;if(!await premiumConfirm(`Publish protected hierarchy labels for ${p.year}? No sales chunks or account permissions will change.`,{title:"Publish hierarchy",accept:"Publish"}))return;
 if(busy||plan!==p)return;setBusy(true);
 try{
  const n=await publishHierarchy({db,auth,plan:p});
  plan=null;setBusy(false);await load();
  $("hierarchy-result").textContent="Published "+p.changed+" employee manifests · "+n+" writes · zero sales chunks.";
  status("Hierarchy labels published. No employee account activated.");
 }catch(e){plan=null;status("Hierarchy update stopped: "+e.message,true)}finally{setBusy(false)}
});
$("refresh").addEventListener("click",load);
$("logout").addEventListener("click",async()=>{if(busy)return;leaving=true;setBusy(true);try{await adminLogout(auth)}catch(e){leaving=false;status(e.message,true);setBusy(false)}});
protectBackNavigation();
try{await setPersistence(auth,browserSessionPersistence);onAuthStateChanged(auth,async u=>{if(u?.uid!==ADMIN_UID){++generation;clear();$("workspace").hidden=true;if(u)try{await signOut(auth)}catch(e){showStartupError(e);return}toCenter(leaving?null:"system-status.html");return}$("workspace").hidden=false;setBusy(false);await load()},showStartupError)}catch(e){showStartupError(e)}
