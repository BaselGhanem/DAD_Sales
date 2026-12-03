import {premiumAlert} from "../premium-dialog.js?v=1";
import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth,setPersistence,browserSessionPersistence,onAuthStateChanged,signInWithEmailAndPassword,signOut,getIdTokenResult,updatePassword} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {getFirestore,doc,getDocFromServer} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {listSalesYears,syncSalesYear,clearLocalSales} from "../firebase-admin/sales-sync.js?v=3";
import {employeeReady,allowedYears,scopeKey} from "../firebase-admin/scope.js?v=1";
const config={apiKey:"AIzaSyDScGjxy9GjmZhd7MmVRJTE3fy5CbfmXa0",authDomain:"dad-sales-50d3a.firebaseapp.com",projectId:"dad-sales-50d3a",storageBucket:"dad-sales-50d3a.firebasestorage.app",messagingSenderId:"759363682015",appId:"1:759363682015:web:10c08258b69dd1fa8f736a"};
const app=initializeApp(config,"dad-sales-employee-staging"),auth=getAuth(app),db=getFirestore(app);
export const routes=Object.freeze({rep:"representative.html",supervisor:"supervisor.html",chronic:"business-unit-chronic.html","anti-infective":"business-unit-anti-infective.html","country-manager":"country-manager.html"});
export const roleNames=Object.freeze({rep:"Medical Representative",supervisor:"Supervisor",chronic:"Business Unit Chronic","anti-infective":"Business Unit Anti Infective","country-manager":"Country Manager"});
const CACHE_KEY="dad-sales-employee-trusted-session-v1",idPattern=/^[a-z0-9][a-z0-9_-]{0,63}$/i;
const boot=(async()=>{await setPersistence(auth,browserSessionPersistence);await auth.authStateReady()})();
const validRole=r=>Object.hasOwn(routes,r);
const cacheEnabled=uid=>{try{return sessionStorage.getItem(CACHE_KEY)===uid}catch{return false}};
function setCache(uid,enabled){try{if(enabled)sessionStorage.setItem(CACHE_KEY,uid);else sessionStorage.removeItem(CACHE_KEY)}catch{}}
export async function getDirectory(){await boot;const snap=await getDocFromServer(doc(db,"loginDirectory","accounts"));const entries=snap.data()?.accounts;if(!Array.isArray(entries))throw Error("Account directory unavailable.");const seen=new Set();return entries.map(a=>{if(!a||!idPattern.test(a.id)||typeof a.name!=="string"||!a.name.trim()||!validRole(a.role)||seen.has(a.id.toLowerCase()))throw Error("Account directory requires administrator review.");seen.add(a.id.toLowerCase());return {id:a.id,name:a.name,role:a.role}}).sort((a,b)=>a.name.localeCompare(b.name,"ar")||a.id.localeCompare(b.id))}
async function profile(forceRefresh=false){await boot;const u=auth.currentUser;if(!u)throw Error("Sign in is required.");const snap=await getDocFromServer(doc(db,"users",u.uid)),p=snap.data(),token=await getIdTokenResult(u,forceRefresh);if(auth.currentUser?.uid!==u.uid||!snap.exists()||p.uid!==u.uid||!idPattern.test(p.id)||p.uid!=="dad-"+p.id.toLowerCase()||!validRole(p.role)||!employeeReady(p)||!Number.isSafeInteger(p.credentialsValidAfter)||Number(token.claims.auth_time)<p.credentialsValidAfter||!Number.isFinite(Number(token.claims.auth_time))||!allowedYears(p).length)throw Error("Account not ready. Contact your administrator.");scopeKey(p);return p}
const options=p=>({db,auth,uid:p.uid,adminPreview:false});
export async function currentEmployee(){await boot;if(!auth.currentUser)return null;return profile()}
export async function login(entry,password,trust){await boot;const list=await getDirectory(),selected=list.find(a=>a.id===entry.id&&a.role===entry.role);if(!selected||!password)throw Error("Select an account and enter your password.");try{if(auth.currentUser)await signOut(auth);setCache("",false);await clearLocalSales().catch(()=>{throw Error("Previous local sales cache could not be cleared. Clear this site’s storage or use a private browser window.")});const c=await signInWithEmailAndPassword(auth,selected.id.toLowerCase()+"@dad-sales.invalid",password);const p=await profile();if(c.user.uid!==p.uid||p.id.toLowerCase()!==selected.id.toLowerCase()||p.role!==selected.role)throw Error("Account assignment changed. Contact your administrator.");const years=await listSalesYears(options(p));if(!years.length)throw Error("Sales data is not available yet.");setCache(p.uid,trust===true);return p}catch(e){setCache("",false);await signOut(auth).catch(()=>{});throw e}}
export function route(p,year){if(!validRole(p.role))throw Error("Unsupported role.");const u=new URL(routes[p.role],location.href);if(year)u.searchParams.set("year",year);return u.href}
function conceal(){const d=document.getElementById("dashboard");if(d)d.hidden=true;for(const dialog of document.querySelectorAll("dialog[open]"))dialog.close()}
let leaving=false;
export async function logout(){
 if(leaving)return;leaving=true;conceal();setCache("",false);
 const results=await Promise.allSettled([signOut(auth),clearLocalSales()]);
 if(results[0].status==="rejected"||auth.currentUser){leaving=false;await premiumAlert(`Sign out could not be verified. Close the tab and clear site data before using this device again.`,{title:`Sign out unavailable`,tone:`danger`});return}
 if(results[1].status==="rejected")await premiumAlert(`Local sales cache could not be cleared. Clear site data before sharing this device.`,{title:`Local cache warning`,tone:`warning`});
 location.replace("index.html");
}
export async function loadEmployee(pageRole,progress){const p=await profile();if(p.role!==pageRole){location.replace(route(p));throw Error("Redirecting to your assigned dashboard.")}const permitted=await listSalesYears(options(p)),requested=new URLSearchParams(location.search).get("year");const year=requested||permitted[0]?.year;if(!year||!permitted.some(x=>x.year===year))throw Error("This sales year is not authorized.");progress({phase:"account",name:p.name});const active=await syncSalesYear({...options(p),year,trustedCache:cacheEnabled(p.uid),onProgress:x=>progress({phase:"sync",...x})});const after=await profile();if(scopeKey(after)!==scopeKey(p)||!allowedYears(after).includes(year)||auth.currentUser?.uid!==p.uid)throw Error("Your permissions changed. Sign in again.");const available=await listSalesYears(options(after));if(!available.some(x=>x.year===year&&x.revision===active.revision))throw Error("Sales data changed during loading. Refresh and try again.");
const accounts={users:[after]};
return {user:after,accounts,active,available}}
export function monitorEmployee(initial,year,revision){let checking=false,last=Date.now(),timer;const d=document.getElementById("dashboard");async function check(force=false){if(leaving||checking||document.hidden||(!force&&Date.now()-last<600000))return;checking=true;last=Date.now();conceal();try{const p=await profile(true);if(scopeKey(p)!==scopeKey(initial)||p.credentialsValidAfter!==initial.credentialsValidAfter||!allowedYears(p).includes(year))throw Error("Permissions changed.");const years=await listSalesYears(options(p));if(!years.some(y=>y.year===year&&y.revision===revision)){location.reload();return}if(!leaving&&!document.hidden&&d)d.hidden=false}catch(e){await logout()}finally{checking=false}}onAuthStateChanged(auth,u=>{if(u?.uid!==initial.uid)void logout()});timer=setInterval(()=>void check(),600000);document.addEventListener("visibilitychange",()=>{if(document.hidden)conceal();else void check(true)});window.addEventListener("focus",()=>void check());window.addEventListener("pageshow",e=>{if(e.persisted){conceal();location.reload()}});window.addEventListener("pagehide",()=>{conceal();clearInterval(timer)},{once:true})}

// Self-service: no old password is collected or retained. Firebase enforces recent authentication.
export async function changeOwnPassword(next){
 const p=await profile(true),user=auth.currentUser;
 if(p.role!==`rep`||!user||user.uid!==p.uid)throw Error(`Password change is available to your signed-in representative account only.`);
 if(typeof next!==`string`||next.length<6||next.length>64||/[^\x21-\x7e]/.test(next))throw Error(`Use 6–64 characters without spaces.`);
 if(leaving||auth.currentUser?.uid!==p.uid)throw Error(`Your session changed. Sign in again.`);
 await updatePassword(user,next);
}
