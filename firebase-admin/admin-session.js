import {premiumAlert} from "../premium-dialog.js?v=1";
import {signOut} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {clearLocalSales} from "./sales-sync.js?v=20261213-salesman";
export const ADMIN_APP_NAME=`dad-sales-admin`;
export const ADMIN_UID=`BVvTHG5HYHVvhPIOt2lZsAwtgA32`;
const allowed=new Set([`distribution.html`,`sync-lab.html`,`users.html`,`security.html`,`system-status.html`,`announcements.html`,`forecast.html`]);
export function safeReturn(){const r=new URLSearchParams(location.search).get(`next`);return allowed.has(r)?r:null}
export function toCenter(returnTo){const url=new URL(`./`,location.href);if(allowed.has(returnTo))url.searchParams.set(`next`,returnTo);location.replace(url.href)}
export function protectBackNavigation(){window.addEventListener(`pageshow`,e=>{if(e.persisted)location.reload()})}
export async function adminLogout(auth){let cleanupError=null;try{await clearLocalSales()}catch(e){cleanupError=e}await signOut(auth);try{if(window.parent!==window&&window.parent.location.origin===location.origin)window.parent.dadWorkspace?.signOut()}catch{}if(cleanupError)await premiumAlert(`Local test cache could not be cleared. Clear site storage before sharing this device.`,{title:"Local cache warning",tone:"warning"});}
export function showStartupError(e){const s=document.getElementById(`status`);if(s){s.textContent=`Administration session unavailable: ${e?.message||e}`;s.classList.add(`error`)}else console.error(e)}