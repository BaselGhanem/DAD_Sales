import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth,setPersistence,browserSessionPersistence,onAuthStateChanged,signOut} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {getFirestore,collection,doc,getDocFromServer,getDocsFromServer,query,orderBy,limit,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {ADMIN_APP_NAME,ADMIN_UID,toCenter,protectBackNavigation} from "./admin-session.js?v=7";
import {employeeReady,allowedYears,matchesAccessScope} from "./scope.js?v=1";
import {premiumConfirm} from "../premium-dialog.js?v=1";

import {createAnnouncementCard} from "../announcement-card.js?v=1";
const config={apiKey:"AIzaSyDScGjxy9GjmZhd7MmVRJTE3fy5CbfmXa0",authDomain:"dad-sales-50d3a.firebaseapp.com",projectId:"dad-sales-50d3a",storageBucket:"dad-sales-50d3a.firebasestorage.app",messagingSenderId:"759363682015",appId:"1:759363682015:web:10c08258b69dd1fa8f736a"};
const app=initializeApp(config,ADMIN_APP_NAME),auth=getAuth(app),db=getFirestore(app);
const $=id=>document.getElementById(id);
const roles={rep:"Medical Representative",supervisor:"Supervisor",chronic:"Business Unit Chronic","anti-infective":"Business Unit Anti Infective","country-manager":"Country Manager","commercial-manager":"Commercial Manager"};
const tones={sales:"Sales update",notice:"Notice",important:"Important"};
const deliveryLabels={"next-update":"After next sales update",immediate:"At next dashboard check"};
const formatTime=new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Amman"});
const date=t=>t?.toDate?formatTime.format(t.toDate()):"—";
const text=(id,value)=>{$(id).textContent=value};
const choices=(element,empty,values)=>{element.replaceChildren(new Option(empty,""),...values.map(v=>Array.isArray(v)?new Option(v[1],v[0]):new Option(v,v)))};
const unique=values=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b));
const teams=p=>unique([p.team,...(Array.isArray(p.teams)?p.teams:[])].filter(v=>typeof v==="string"&&v.trim()));
const isReady=(p,uid)=>{try{return p.uid===uid&&/^dad-[a-z0-9_-]+$/.test(uid)&&typeof p.name==="string"&&p.name.trim()&&Object.hasOwn(roles,p.role)&&employeeReady(p)&&p.passwordChangeRequired!==true&&Number.isSafeInteger(p.credentialsValidAfter)&&allowedYears(p).length>0}catch{return false}};
const announcements=()=>collection(db,"announcements");
const inbox=(uid,id)=>doc(db,"users",uid,"announcements",id);
const ready=()=>auth.currentUser?.uid===ADMIN_UID;
const requireAdmin=()=>{if(!ready())throw Error("Administrator session expired.")};
const status=(message,error=false)=>{$("status").dataset.error=String(error);text("status",message)};
const failure=e=>e.code==="permission-denied"?"Access denied. Verify the administrator session and that the announcements rules are deployed.":(e.message||"Please try again.");
let profiles=[],orders=new Map(),reportRows=[],reportName="",busy=false,loading=false,reportSeq=0,pending=null;
function audience(){return profiles.filter(p=>(!$("role").value||p.role===$("role").value)&&(!$("team").value||p.teams.includes($("team").value)))}
function draft(){return {title:$("title").value.trim(),body:$("body").value.trim(),tone:$("tone").value,delivery:$("delivery").value}}
function drawPreview(){
 const a=draft(),title=a.title||"Sales update complete",body=a.body||"The missing sales transactions are now available on your dashboard.";
 const {card}=createAnnouncementCard({title,body,tone:a.tone});
 $("preview").replaceChildren(card);
}
function controls(){
 const count=audience().length;
 text("audience",count+" eligible account"+(count===1?"":"s")+" selected. The recipient list is locked when published.");
 const a=draft();
 $("publish").disabled=!ready()||busy||loading||!count||!a.title||!a.body;
 $("reload").disabled=busy||loading;
 for(const el of $("compose").querySelectorAll("input,textarea,select"))el.disabled=busy||loading;
}
for(const [id,mobile] of [["desktop",false],["mobile",true]])$(id).onclick=()=>{for(const other of ["desktop","mobile"])$(other).setAttribute("aria-pressed",String(other===id));$("preview").dataset.mobile=String(mobile)};
$("compose").addEventListener("input",()=>{drawPreview();controls()});
async function load(){
 if(loading||busy||!ready())return;
 loading=true;controls();status("Loading available accounts and announcements…");
 try{
  const [users,history]=await Promise.all([getDocsFromServer(collection(db,"users")),getDocsFromServer(query(announcements(),orderBy("createdAt","desc"),limit(50)))]);
  requireAdmin();
  const before={role:$("role").value,team:$("team").value};
  const all=users.docs.map(s=>({uid:s.id,p:s.data()}));
  const supervisors=all.filter(({p})=>p.role==="supervisor"&&p.active===true&&typeof p.name==="string").map(({p})=>({team:p.team,name:p.name}));
  profiles=all.filter(({uid,p})=>isReady(p,uid)).map(({uid,p})=>{
   const assigned=teams(p);
   return {uid,p,name:p.name,role:p.role,teams:assigned,supervisors:unique(supervisors.filter(s=>assigned.includes(s.team)).map(s=>s.name))};
  });
  choices($("role"),"All roles",Object.entries(roles));choices($("team"),"All teams",unique(profiles.flatMap(p=>p.teams)));
  for(const key of Object.keys(before))if(Array.from($(key).options).some(o=>o.value===before[key]))$(key).value=before[key];
  const selected=$("history").value;
  orders=new Map(history.docs.map(s=>[s.id,s.data()]));
  choices($("history"),"Select an announcement",Array.from(orders,([id,a])=>[id,a.title+" · "+date(a.createdAt)]));
  if(orders.has(selected))$("history").value=selected;
  status("Ready · "+profiles.length+" eligible employee accounts. Showing the latest 50 announcements.");
 }catch(e){status("Could not load announcements: "+failure(e),true)}
 finally{loading=false;controls()}
}

$("compose").addEventListener("submit",async e=>{
 e.preventDefault();
 if($("publish").disabled||!ready())return;
 const a=draft(),recipients=audience();
 if(!a.title||!a.body||a.title.length>100||a.body.length>1500||!Object.hasOwn(tones,a.tone)||!Object.hasOwn(deliveryLabels,a.delivery)||!recipients.length)return;
 if(recipients.length>450){status("Too many accounts for one announcement. Narrow the audience and try again.",true);return}
 busy=true;controls();
 try{
  if(!await premiumConfirm("Publish to "+recipients.length+" account"+(recipients.length===1?"":"s")+"? Delivery: "+deliveryLabels[a.delivery]+". This cannot be edited once published.",{title:a.title,accept:"Publish"}))return;
  requireAdmin();
  const signature=JSON.stringify([a,recipients.map(p=>p.uid).sort()]);
  if(pending?.signature!==signature)pending={signature,ref:doc(announcements())};
  const ref=pending.ref;
  status("Publishing to "+recipients.length+" accounts…");
  await runTransaction(db,async tx=>{
   requireAdmin();
   const existing=await tx.get(ref);
   if(existing.exists())return;
   const snapshot=a.delivery==="next-update"?await Promise.all(recipients.map(async ({uid,p})=>{
    const year=allowedYears(p)[0],m=(await tx.get(doc(db,"userData",uid,"years",year))).data();
    if(!m||m.year!==year||typeof m.revision!=="string"||!m.revision||!matchesAccessScope(m,p))throw Error("No valid published baseline for "+p.name+". Recheck employee access or choose next dashboard check.");
    return m.revision;
   })):recipients.map(()=>null);
   const createdAt=serverTimestamp();
   const recipientDirectory=Object.fromEntries(recipients.map(({uid,name,role,teams,supervisors})=>[uid,{name,role,teams,supervisors}]));
   tx.set(ref,{...a,createdAt,recipients:recipients.map(p=>p.uid),recipientDirectory});
   recipients.forEach(({uid},i)=>tx.set(inbox(uid,ref.id),{...a,createdAt,baselineRevision:snapshot[i],seenAt:null,confirmedAt:null}));
  });
  requireAdmin();
  pending=null;
  const snap=await getDocFromServer(ref).catch(()=>null);
  if(snap?.exists()){orders.set(ref.id,snap.data());$("history").add(new Option(a.title+" · "+date(snap.data().createdAt),ref.id),$("history").options[1]??null);$("history").value=ref.id}
  $("title").value="";$("body").value="";drawPreview();
  const success="Announcement published to "+recipients.length+" accounts. "+(a.delivery==="next-update"?"It is queued for their next sales update.":"It appears on the next dashboard check.");
  if(snap?.exists())await loadReport(success);else status(success+" Refresh history to open its report.");
 }catch(e){status("Could not verify publication: "+failure(e)+" Retry unchanged to reuse the same announcement ID.",true)}
 finally{busy=false;controls()}
});

function renderReport(){
 const rows=reportRows.filter(({profile:p})=>(!$("report-role").value||p.role===$("report-role").value)&&(!$("report-team").value||p.teams.includes($("report-team").value))&&(!$("report-supervisor").value||p.supervisors.includes($("report-supervisor").value)));
 const confirmed=rows.filter(r=>r.confirmed).length,seen=rows.filter(r=>r.seen&&!r.confirmed).length,missing=rows.filter(r=>!r.exists).length;
 text("report-summary",reportName+" · "+confirmed+" / "+rows.length+" confirmed"+(rows.length?" ("+Math.round(100*confirmed/rows.length)+"%)":"")+" · "+seen+" shown, not confirmed · "+(rows.length-confirmed-seen-missing)+" not shown"+(missing?" · "+missing+" record missing":""));
 const frag=document.createDocumentFragment();
 for(const {profile:p,seen,confirmed,exists} of rows){
  const tr=document.createElement("tr");
  for(const value of [p.name,[roles[p.role]||p.role,p.teams.join(", ")].filter(Boolean).join(" · "),confirmed?"Confirmed":seen?"Shown":exists?"Not shown":"Record missing",date(seen),date(confirmed)]){
   const td=document.createElement("td");td.textContent=value;td.dir="auto";tr.append(td);
  }
  frag.append(tr);
 }
 $("report-rows").replaceChildren(frag);
}
async function loadReport(success=""){
 const id=$("history").value,a=orders.get(id),seq=++reportSeq;
 $("report").hidden=true;if(!a||!ready())return;
 status("Checking acknowledgment status…");
 try{
  if(!Array.isArray(a.recipients)||a.recipients.length>450||!a.recipientDirectory)throw Error("Invalid audience snapshot.");
  const rows=[];
  for(let i=0;i<a.recipients.length;i+=16){
   if(seq!==reportSeq||!ready())return;
   rows.push(...await Promise.all(a.recipients.slice(i,i+16).map(async uid=>{
    const p=a.recipientDirectory[uid];
    if(!p||!Array.isArray(p.teams)||!Array.isArray(p.supervisors))throw Error("Invalid recipient snapshot.");
    const s=await getDocFromServer(inbox(uid,id)),r=s.data();
    return {profile:p,exists:s.exists(),seen:r?.seenAt,confirmed:r?.confirmedAt};
   })));
  }
  if(seq!==reportSeq||!ready())return;
  reportRows=rows.sort((a,b)=>a.profile.name.localeCompare(b.profile.name,"ar"));reportName=a.title;
  choices($("report-role"),"All roles",Object.entries(roles));choices($("report-team"),"All teams",unique(rows.flatMap(r=>r.profile.teams)));choices($("report-supervisor"),"All supervisors",unique(rows.flatMap(r=>r.profile.supervisors)));
  renderReport();$("report").hidden=false;status(success||"Acknowledgments checked at "+formatTime.format(new Date())+" Amman.");
 }catch(e){if(seq===reportSeq)status("Could not load acknowledgments: "+failure(e),true)}
}
$("history").onchange=()=>void loadReport();
for(const id of ["report-role","report-team","report-supervisor"])$(id).onchange=renderReport;
$("reload").onclick=async()=>{await load();if($("history").value)await loadReport()};
protectBackNavigation();drawPreview();
try{await setPersistence(auth,browserSessionPersistence);onAuthStateChanged(auth,async u=>{
 if(u?.uid!==ADMIN_UID){
  ++reportSeq;$("workspace").hidden=true;profiles=[];orders.clear();reportRows=[];
  if(u)try{await signOut(auth)}catch(e){status(failure(e),true);return}
  toCenter("announcements.html");return;
 }
 $("workspace").hidden=false;await load();
},e=>status(failure(e),true))}catch(e){status(failure(e),true)}
