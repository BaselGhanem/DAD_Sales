import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth,setPersistence,browserSessionPersistence,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {getFirestore,collection,getDocsFromServer} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {ADMIN_APP_NAME,ADMIN_UID,toCenter,protectBackNavigation} from "./admin-session.js?v=forecast";
import {analyzePublishedForecast} from "./daily-update.js?v=forecast";
const app=initializeApp({apiKey:"AIzaSyDScGjxy9GjmZhd7MmVRJTE3fy5CbfmXa0",authDomain:"dad-sales-50d3a.firebaseapp.com",projectId:"dad-sales-50d3a",appId:"1:759363682015:web:10c08258b69dd1fa8f736a"},ADMIN_APP_NAME);
const auth=getAuth(app),db=getFirestore(app),$=id=>document.getElementById(id);
const grouped=new Intl.NumberFormat("en-US"),labels=new Intl.DateTimeFormat("en",{month:"short",year:"numeric",timeZone:"UTC"}),time=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",timeZone:"Asia/Amman"});
const show=(msg,error=false)=>{$("status").textContent=msg;$("status").toggleAttribute("data-error",error);};
const requireAdmin=()=>{if(auth.currentUser?.uid!==ADMIN_UID)throw Error("Administrator access required.");};
let sheet=null, page=0, running=false, serial=0;
const drafts=new Map(),pageSize=100;
const make=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};
function label(c){const title=c.kind==="month"?labels.format(new Date(`${c.id}-01T00:00:00Z`)):`Total ${c.id}`;return c.available?(c.partial?`${title} · uploaded data`:title):`${title} · unavailable`;}
function paint(){
 if(!sheet)return;
 const q=$("search").value.trim().toLowerCase();
 const rows=sheet.rows.filter(r=>[r.customer,r.customerName,r.item,r.area,r.team,r.bucket].some(x=>String(x??"").toLowerCase().includes(q)));
 const max=Math.max(0,Math.ceil(rows.length/pageSize)-1);page=Math.max(0,Math.min(page,max));const start=page*pageSize;
 const head=make("tr","");for(const v of ["Code","Pharmacy","Area","Team","Product","Assignment",...sheet.columns.map(label),`Forecast ${sheet.month}`])head.append(make("th",v));$("head").replaceChildren(head);
 const body=document.createDocumentFragment();
 for(const r of rows.slice(start,start+pageSize)){
  const tr=make("tr","");
  for(const v of [r.customer,r.customerName,r.area,r.team,r.item,r.bucket||"—"])tr.append(make("td",v));
  for(const c of sheet.columns){const td=make("td",r.historical[c.id]===null?"—":grouped.format(r.historical[c.id]));td.dataset.quantity="";tr.append(td);}
  const td=make("td",""),input=document.createElement("input");input.type="number";input.min="0";input.step="1";input.inputMode="numeric";input.setAttribute("aria-label",`Forecast for ${r.customerName}, ${r.item}`);input.dataset.forecast="";input.value=drafts.get(r.id)??"";input.addEventListener("input",()=>drafts.set(r.id,input.value));td.append(input);tr.append(td);body.append(tr);
 }
 $("rows").replaceChildren(body);$("prev").disabled=page===0;$("next").disabled=page===max;$("range").textContent=rows.length?`${grouped.format(start+1)}–${grouped.format(Math.min(rows.length,start+pageSize))} of ${grouped.format(rows.length)}`:"No matching rows";
}
protectBackNavigation();
const parts=time.formatToParts(new Date());$("month").value=`${parts.find(x=>x.type==="year").value}-${parts.find(x=>x.type==="month").value}`;
await setPersistence(auth,browserSessionPersistence);
onAuthStateChanged(auth,async u=>{
 const request=++serial;sheet=null;drafts.clear();$("settings").hidden=$("result").hidden=true;
 if(!u){toCenter("forecast.html");return;}
 try{requireAdmin();const docs=await getDocsFromServer(collection(db,"users"));requireAdmin();if(request!==serial)return;
  const options=docs.docs.map(d=>d.data()).filter(p=>p.active===true&&["rep","supervisor"].includes(p.role)).sort((a,b)=>a.name.localeCompare(b.name));
  $("employee").replaceChildren(...options.map(p=>new Option(`${p.name} · ${p.role}`,p.uid)));
  $("settings").hidden=false;show(options.length?"Choose the month and employee.":"No active forecast roles were found.");
 }catch(e){show(e.message,true);}
});
$("settings").addEventListener("submit",async e=>{
 e.preventDefault();if(running)return;running=true;const request=++serial;$("result").hidden=true;sheet=null;drafts.clear();const button=e.currentTarget.querySelector("button");button.disabled=true;
 try{
  const result=await analyzePublishedForecast({db,month:$("month").value,viewerUid:$("employee").value,assertAdmin:requireAdmin,status:v=>{if(request===serial)show(v);}});
  requireAdmin();if(request!==serial)return;sheet=result;
  $("heading").textContent=`Forecast · ${result.month}`;$("summary").textContent=`${grouped.format(result.rows.length)} customer–product positions`;
  page=0;$("search").value="";$("result").hidden=false;paint();show(result.rows.length?"Sales reviewed. No changes were written.":"No assigned positions were found for this scope.");
 }catch(err){if(request===serial)show(err.message,true);}finally{running=false;button.disabled=false;}
});
$("search").addEventListener("input",()=>{page=0;paint();});$("prev").addEventListener("click",()=>{page--;paint();});$("next").addEventListener("click",()=>{page++;paint();});
