import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth,setPersistence,browserSessionPersistence,onAuthStateChanged,signOut} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {getFirestore,collection,doc,getDocsFromServer,getDocFromServer} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {matchesAccessScope,legacyScopeKey} from "./scope.js?v=1";
import {ADMIN_APP_NAME,ADMIN_UID,toCenter,protectBackNavigation,adminLogout,showStartupError} from "./admin-session.js?v=6";
const config={apiKey:"AIzaSyDScGjxy9GjmZhd7MmVRJTE3fy5CbfmXa0",authDomain:"dad-sales-50d3a.firebaseapp.com",projectId:"dad-sales-50d3a",storageBucket:"dad-sales-50d3a.firebasestorage.app",messagingSenderId:"759363682015",appId:"1:759363682015:web:10c08258b69dd1fa8f736a"};
const app=initializeApp(config,ADMIN_APP_NAME),auth=getAuth(app),db=getFirestore(app),$=id=>document.getElementById(id);
let profiles=[],busy=false,leaving=false,overviewReady=false,generation=0;
const roles=new Set(["rep","supervisor","chronic","anti-infective","country-manager","commercial-manager"]);

function assertAdmin(){if(auth.currentUser?.uid!==ADMIN_UID)throw Error("Administrator session required.")}
function status(s,error=false){$("status").textContent=s;$("status").classList.toggle("error",error)}
function setBusy(v){busy=v;$("refresh").disabled=v;$("logout").disabled=v;$("year").disabled=v;$("scan").disabled=v||!overviewReady}
function el(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text);if(cls)x.className=cls;return x}
function cellRow(body,values){const tr=el("tr");for(const v of values){const td=el("td");td.append(v instanceof Node?v:el("span",v));tr.append(td)}body.append(tr)}
function chip(label,cls=""){return el("span",label,"um-chip "+cls)}
function check(label,detail,result,cls){cellRow($("checks"),[label,detail,chip(result,cls)])}
function metrics(values){$("metrics").replaceChildren(...values.map(([label,value])=>{const d=el("div",undefined,"um-kpi");d.append(el("span",label),el("strong",value));return d}))}
function valid(p){return typeof p.id==="string"&&p.uid===p.docId&&p.uid==="dad-"+p.id&&typeof p.name==="string"&&p.name.trim().length>0&&roles.has(p.role)&&typeof p.team==="string"&&Array.isArray(p.teams)&&p.teams.every(t=>typeof t==="string")&&typeof p.active==="boolean"}
const read=(...parts)=>getDocFromServer(doc(db,...parts));
function invalidateScan(){ $("results").replaceChildren();$("scan-summary").textContent="Not scanned."}
async function load(){assertAdmin();const token=++generation;overviewReady=false;setBusy(true);invalidateScan();$("checks").replaceChildren();$("metrics").replaceChildren();status("Reading profile and distribution metadata…");try{
const [p,d,a25,a26,m25,m26]=await Promise.all([getDocsFromServer(collection(db,"users")),read("loginDirectory","accounts"),read("system","distribution-2025"),read("system","distribution-2026"),read("masterData","staging-2025"),read("masterData","staging-2026")]);
if(token!==generation||auth.currentUser?.uid!==ADMIN_UID)return;
profiles=p.docs.map(x=>({...x.data(),docId:x.id})).sort((a,b)=>String(a.name||a.docId).localeCompare(String(b.name||b.docId),"ar"));const invalid=profiles.filter(x=>!valid(x));const active=profiles.filter(x=>x.active===true).length,inactive=profiles.filter(x=>x.active===false).length,unknown=profiles.length-active-inactive;
const directory=d.exists()?d.data().accounts:null;const publicRows=Array.isArray(directory)?directory:[];const allowedFields=new Set(["id","name","role"]);const malformed=publicRows.filter(x=>!x||typeof x!=="object"||Object.keys(x).some(k=>!allowedFields.has(k))||typeof x.id!=="string"||typeof x.name!=="string"||!roles.has(x.role));const byId=new Map(profiles.map(x=>[x.id,x]));const inconsistent=publicRows.filter(x=>!x||!byId.has(x.id)||byId.get(x.id).name!==x.name||byId.get(x.id).role!==x.role).length;const expectedNames=profiles.filter(p=>p.active===true&&p.credentialsRotated===true&&Array.isArray(p.salesYears)&&p.salesYears.length>0);const expectedIds=new Set(expectedNames.map(p=>p.id));const unexpected=publicRows.filter(x=>!expectedIds.has(x?.id)).length;const missing=expectedNames.filter(p=>!publicRows.some(x=>x?.id===p.id)).length;const dirOK=d.exists()&&Array.isArray(directory)&&!malformed.length&&!inconsistent&&!unexpected&&!missing&&new Set(publicRows.map(x=>x?.id)).size===publicRows.length;
metrics([["Employee profiles",profiles.length],["Active data access",active],["Inactive data access",inactive],["Invalid / unknown profiles",invalid.length]]);
check("Administrator session","Authenticated UID matches the designated administrator.","Verified","active");
check("Profile consistency",invalid.length+" invalid profiles; "+unknown+" unknown access flags.",invalid.length?"Review":"Consistent",invalid.length?"pending":"active");
check("Staging isolation",active+" active profile flags; "+inactive+" inactive. This is not an Auth account status.",active||unknown?"Review":"Inactive",active||unknown?"pending":"active");
check("Login directory",Array.isArray(directory)?publicRows.length+" entries; "+malformed.length+" invalid entries; "+inconsistent+" mismatches; "+unexpected+" unexpected visible names; "+missing+" missing eligible names. Authentication status requires trusted verification.":"Directory unavailable or invalid.",dirOK?"Consistent":"Review",dirOK?"active":"pending");
for(const [year,dist,master] of [["2025",a25,m25],["2026",a26,m26]]){const a=dist.exists()?dist.data():null,m=master.exists()?master.data():null;const aligned=!!a&&!!m&&typeof m.revision==="string"&&a.sourceRevision===m.revision&&a.accounts===profiles.length;check(year+" distribution metadata",!m?"Master manifest missing.":!a?"No distribution release found.":String(a.accounts??"Unknown")+" accounts in release; "+(a.sourceRevision===m.revision?"source revision matches":"source revision differs")+".",aligned?"Aligned":!a?"Pending":"Review",aligned?"active":"pending")}
check("Authentication status","Not readable from this browser as an administrator-wide account list.","External check","pending");
check("Scope-bound authorization","Versioned user manifests and profile approval fields are supported. This page does not independently verify the deployed rules.","Metadata check","pending");
const rotated=profiles.filter(p=>p.credentialsRotated===true&&Number.isSafeInteger(p.credentialsValidAfter)&&p.credentialsValidAfter>0).length;check("Credential rotation",rotated+" / "+profiles.length+" profiles marked rotated. Old public PINs must not be reused. Auth password state requires trusted verification.",rotated===profiles.length?"Metadata ready":"Release blocker",rotated===profiles.length?"active":"pending");
check("Public GitHub data","Existing production source files and historical repository exposure must be remediated before cutover.","Release blocker","pending");
check("Deployed Firestore rules","Rules cannot be inspected from this browser session. Use trusted deployment evidence and adversarial tests before release.","External check","pending");
overviewReady=true;status("Read-only overview complete. No account or sales documents changed.");
}catch(e){status("Overview failed: "+(e.code||e.message),true)}finally{if(token===generation)setBusy(false)}}
async function scan(){if(busy||!overviewReady)return;assertAdmin();const token=++generation,year=$("year").value;if(!/^\d{4}$/.test(year))return;setBusy(true);$("results").replaceChildren();$("scan-summary").textContent="Scanning manifests…";try{
const [master,dist]=await Promise.all([read("masterData","staging-"+year),read("system","distribution-"+year)]);const m=master.exists()?master.data():null,d=dist.exists()?dist.data():null;let matching=0,legacy=0,missing=0,mismatch=0,failed=0;
for(let start=0;start<profiles.length;start+=8){const batch=profiles.slice(start,start+8);const results=await Promise.allSettled(batch.map(p=>read("userData",p.docId,"years",year)));if(token!==generation||auth.currentUser?.uid!==ADMIN_UID)return;
results.forEach((r,i)=>{const p=batch[i];let label,detail,cls="pending";if(r.status!=="fulfilled"){failed++;label="Read failed";detail="Could not verify";}else if(!r.value.exists()){missing++;label="Missing";detail="Not distributed";}else{const a=r.value.data();const ok=valid(p)&&a.schema===1&&String(a.year)===year&&(matchesAccessScope(a,p)||(!a.accessScope&&a.scope===legacyScopeKey(p)))&&!!m&&typeof m.revision==="string"&&a.sourceRevision===m.revision;label="Present";if(ok){if(matchesAccessScope(a,p)){matching++;detail="Versioned scope matches";cls="active"}else{legacy++;detail="Legacy scope matches; upgrade required"}}else{mismatch++;detail="Scope, schema or source mismatch"}}cellRow($("results"),[p.name||p.docId,p.role||"Unknown",p.active===true?"Active":p.active===false?"Inactive":"Unknown",label,chip(detail,cls)])});
$("scan-summary").textContent="Scanned "+Math.min(start+batch.length,profiles.length)+" / "+profiles.length;
}
$("scan-summary").textContent=year+" · "+matching+" versioned · "+legacy+" legacy · "+missing+" missing · "+mismatch+" mismatched · "+failed+" read failures · Distribution release "+(d?"present":"missing")+". Metadata only; no chunks or access tests.";
status("Yearly scope audit complete. No changes made.");
}catch(e){status("Scope audit failed: "+(e.code||e.message),true);$("scan-summary").textContent="Audit incomplete."}finally{if(token===generation)setBusy(false)}}
$("refresh").addEventListener("click",load);$("scan").addEventListener("click",scan);$("year").addEventListener("change",invalidateScan);
$("logout").addEventListener("click",async()=>{if(busy)return;leaving=true;setBusy(true);try{await adminLogout(auth)}catch(e){leaving=false;status(e.message,true);setBusy(false)}});
protectBackNavigation();
try{await setPersistence(auth,browserSessionPersistence);onAuthStateChanged(auth,async u=>{if(u?.uid!==ADMIN_UID){++generation;$("workspace").hidden=true;profiles=[];$("results").replaceChildren();$("checks").replaceChildren();$("metrics").replaceChildren();if(u)try{await signOut(auth)}catch(e){showStartupError(e);return}toCenter(leaving?null:"security.html");return}$("workspace").hidden=false;await load()},showStartupError)}catch(e){showStartupError(e)}
