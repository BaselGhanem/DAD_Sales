import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth,setPersistence,browserSessionPersistence,onAuthStateChanged,signOut} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {getFirestore,collection,doc,getDocFromServer,getDocsFromServer} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {ADMIN_APP_NAME,ADMIN_UID,toCenter,protectBackNavigation,adminLogout,showStartupError} from "./admin-session.js?v=6";
import {premiumConfirm} from "../premium-dialog.js?v=1";
import {prepareHierarchy,publishHierarchy} from "./hierarchy-maintenance.js?v=1";
const config={apiKey:"AIzaSyDScGjxy9GjmZhd7MmVRJTE3fy5CbfmXa0",authDomain:"dad-sales-50d3a.firebaseapp.com",projectId:"dad-sales-50d3a",storageBucket:"dad-sales-50d3a.firebasestorage.app",messagingSenderId:"759363682015",appId:"1:759363682015:web:10c08258b69dd1fa8f736a"};
const app=initializeApp(config,ADMIN_APP_NAME),auth=getAuth(app),db=getFirestore(app),$=id=>document.getElementById(id);
const fmt=n=>Number.isFinite(n)?n.toLocaleString("en-US"):"—";
const date=t=>t?.toDate?.().toLocaleString("en-GB",{timeZone:"Asia/Amman"})||"—";
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e};
const chip=(s,ok)=>el("span",s,"um-chip "+(ok?"active":"pending"));
function row(body,values){const tr=el("tr");for(const value of values){const td=el("td");td.append(value instanceof Node?value:el("span",value));tr.append(td)}body.append(tr)}
let busy=false,leaving=false,generation=0,plan=null;
function status(message,error=false){$("status").textContent=message;$("status").classList.toggle("error",error)}
function setBusy(v){busy=v;$("refresh").disabled=v;$("logout").disabled=v;$("hierarchy-year").disabled=v;$("hierarchy-analyze").disabled=v||!$("hierarchy-year").value;$("hierarchy-publish").disabled=v||!plan?.writes}
function clear(){for(const id of ["metrics","releases","estimates"])$(id).replaceChildren()}
async function load(){
 if(auth.currentUser?.uid!==ADMIN_UID||busy)return;
 const token=++generation;plan=null;setBusy(true);clear();$("hierarchy-year").replaceChildren();$("hierarchy-result").textContent="Read-only analysis first. Available while all employee profiles are inactive.";status("Reading annual release and account metadata…");
 try{
  const [masters,users,directory]=await Promise.all([getDocsFromServer(collection(db,"masterData")),getDocsFromServer(collection(db,"users")),getDocFromServer(doc(db,"loginDirectory","accounts"))]);
  const years=masters.docs.filter(s=>/^staging-\d{4}$/.test(s.id)).map(s=>({year:s.id.slice(8),master:s.data()})).sort((a,b)=>b.year.localeCompare(a.year));
  if(years.length>100)throw Error("Unexpected annual manifest count.");
  const distributions=await Promise.all(years.map(y=>getDocFromServer(doc(db,"system","distribution-"+y.year))));
  if(token!==generation||auth.currentUser?.uid!==ADMIN_UID)return;
  const entries=directory.data()?.accounts;
  const active=users.docs.filter(s=>s.data().active===true).length;
  let aligned=0,totalRows=0,validTotals=true;
  for(let i=0;i<years.length;i++){
   const {year,master:m}=years[i],d=distributions[i].data();
   const valid=m.schema===1&&m.year===year&&typeof m.revision==="string"&&m.days&&typeof m.days==="object"&&Number.isSafeInteger(m.rows);
   const ok=valid&&d?.schema===1&&d.year===year&&d.sourceRevision===m.revision&&d.accounts===users.size;
   if(ok){aligned++;if(active===0)$("hierarchy-year").add(new Option(year,year));}
   if(valid)totalRows+=m.rows;else validTotals=false;
   const payload=valid?Object.values(m.days).reduce((sum,x)=>sum+(Number.isFinite(x?.bytes)?x.bytes:NaN),0):NaN;
   row($("releases"),[year,fmt(valid?m.rows:NaN),fmt(valid?Object.keys(m.days).length:NaN),Number.isFinite(payload)?fmt(Math.ceil(payload/1024))+" KiB":"—",fmt(d?.accounts),date(d?.publishedAt||m.publishedAt),chip(!valid?"Review master":ok?"Aligned":d?"Review":"Pending",ok)]);
   row($("estimates"),[year,fmt(d?.masterChangedChunks),fmt(d?.changedChunks),fmt(d?.estimatedWrites),date(d?.publishedAt)]);
  }
  for(const [label,value] of [["Employee profiles",fmt(users.size)],["Active data access",fmt(active)],["Visible login names",Array.isArray(entries)?fmt(entries.length):"Unavailable"],["Aligned annual releases",aligned+" / "+years.length],["Master transactions",validTotals?fmt(totalRows):"Review"]]){
   const card=el("div",undefined,"um-kpi");card.append(el("span",label),el("strong",value));$("metrics").append(card);
  }
  if(!years.length)row($("releases"),["No annual manifests","—","—","—","—","—","Pending"]);
  $("snapshot").textContent="Last checked: "+new Date().toLocaleString("en-GB",{timeZone:"Asia/Amman"})+" · Amman";
  status("Metadata overview complete. No data written; current quota usage must be checked in Firebase Console.");
 }catch(e){clear();status("System status unavailable: "+(e.code||e.message),true)}finally{if(token===generation)setBusy(false)}
}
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
