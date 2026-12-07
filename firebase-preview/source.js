import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth,setPersistence,browserSessionPersistence,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {getFirestore,collection,getDocsFromServer} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {ADMIN_APP_NAME,ADMIN_UID,protectBackNavigation,adminLogout,toCenter} from "../firebase-admin/admin-session.js?v=5";
import {listSalesYears,syncSalesYear} from "../firebase-admin/sales-sync.js?v=20261207-opportunity-scope";
const config={apiKey:"AIzaSyDScGjxy9GjmZhd7MmVRJTE3fy5CbfmXa0",authDomain:"dad-sales-50d3a.firebaseapp.com",projectId:"dad-sales-50d3a",storageBucket:"dad-sales-50d3a.firebasestorage.app",messagingSenderId:"759363682015",appId:"1:759363682015:web:10c08258b69dd1fa8f736a"};
const app=initializeApp(config,ADMIN_APP_NAME),auth=getAuth(app),db=getFirestore(app);
const routes=Object.freeze({rep:"representative.html",supervisor:"supervisor.html",chronic:"business-unit-chronic.html","anti-infective":"business-unit-anti-infective.html","country-manager":"country-manager.html"});
const roleNames=Object.freeze({rep:"Medical Representative",supervisor:"Supervisor",chronic:"Business Unit Chronic","anti-infective":"Business Unit Anti Infective","country-manager":"Country Manager"});
export {routes,roleNames};
function lock(){document.querySelectorAll("#dashboard,#workspace").forEach(n=>n.hidden=true);document.querySelectorAll("dialog[open]").forEach(n=>n.close());}
function returnToLogin(){lock();location.replace(new URL("../firebase-admin/",location.href).href)}
let session;
export async function requireAdmin(){if(session)return session;session=(async()=>{protectBackNavigation();await setPersistence(auth,browserSessionPersistence);await auth.authStateReady();if(auth.currentUser?.uid!==ADMIN_UID){returnToLogin();throw Error("Administrator session required.");}onAuthStateChanged(auth,u=>{if(u?.uid!==ADMIN_UID)returnToLogin()});return auth.currentUser})();return session}
function verify(){if(auth.currentUser?.uid!==ADMIN_UID)throw Error("Administrator session expired.")}
export async function getProfiles(){await requireAdmin();verify();const s=await getDocsFromServer(collection(db,"users"));verify();return s.docs.map(d=>({...d.data(),docId:d.id})).filter(p=>p.uid===p.docId&&Object.hasOwn(routes,p.role)&&typeof p.name==="string"&&Array.isArray(p.teams)).sort((a,b)=>a.name.localeCompare(b.name,"ar"))}
export async function getYears(uid){await requireAdmin();verify();return listSalesYears({db,auth,uid,adminUid:ADMIN_UID,adminPreview:true})}
export async function loadPreview(pageRole,progress){await requireAdmin();const q=new URLSearchParams(location.search),uid=q.get("uid"),year=q.get("year");if(!uid||!/^dad-[a-z0-9_-]+$/.test(uid)||!year||!/^\d{4}$/.test(year))throw Error("Choose an account and sales year from the preview launcher.");const profiles=await getProfiles(),user=profiles.find(p=>p.uid===uid&&p.role===pageRole);if(!user)throw Error("Account or role does not match the selected dashboard.");const available=await getYears(uid);if(!available.some(y=>y.year===year))throw Error("No approved staged distribution for this year.");progress({phase:"account",name:user.name});const active=await syncSalesYear({db,auth,uid,year,adminUid:ADMIN_UID,adminPreview:true,trustedCache:false,onProgress:p=>progress({phase:"sync",...p})});verify();if(active.year!==year||!active.latest||!active.earliest)throw Error("Invalid staged sales dataset.");return {user,accounts:{users:profiles},active,available}}
export async function logout(){lock();await adminLogout(auth)}
