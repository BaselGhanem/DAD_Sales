// Shared, state-driven presentation only. No Firebase imports or additional data reads.
const logoURL="https://www.dadgroup.com/wp-content/uploads/2023/11/uplift-dad-website-05.png";
const reduced=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let active=null,audio=null,serial=0;
const playing=new Set();
function stopTones(){for(const o of playing){try{o.stop()}catch{}}playing.clear()}
function storageGet(key){try{return sessionStorage.getItem(key)}catch{return null}}
function storageSet(key,value){try{sessionStorage.setItem(key,value)}catch{}}
function preference(){try{return localStorage.getItem("dad-pharma-sound")==="on"}catch{return false}}
function setPreference(value){try{localStorage.setItem("dad-pharma-sound",value?"on":"off")}catch{}}
function tone(notes){if(!preference()||!audio||audio.state!=="running"||document.hidden)return;const at=audio.currentTime;for(const [i,f] of notes.entries()){const oscillator=audio.createOscillator(),gain=audio.createGain(),t=at+i*.12;oscillator.type="sine";oscillator.frequency.value=f;gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(.025,t+.08);gain.gain.exponentialRampToValueAtTime(.0001,t+.48);oscillator.connect(gain);gain.connect(audio.destination);playing.add(oscillator);oscillator.start(t);oscillator.stop(t+.5);oscillator.onended=()=>{playing.delete(oscillator);oscillator.disconnect();gain.disconnect()}}}
async function unlock(){try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;audio ||= new Audio();await audio.resume()}catch{}}
function art(){
 const bars=[30,50,75,100].map((h,i)=>{const x=217+i*22,y=163-h*.62;return `<g class="dad-pharma-bar"><path d="M${x} ${y} l8 -5 h15 l-8 5 Z" fill="#b7f5ed"/><path d="M${x+15} ${y} l8 -5 v${h*.62} l-8 5 Z" fill="#076c76"/><rect x="${x}" y="${y}" width="15" height="${h*.62}" rx="1.8" fill="url(#dad-bars)" stroke="#d6fffa" stroke-width=".7"/></g>`}).join(``);
 return `<svg class="dad-pharma-art" viewBox="0 0 420 250" aria-hidden="true"><defs><linearGradient id="dad-white" x1="0" y1="0" x2=".15" y2="1"><stop stop-color="#fff"/><stop offset=".38" stop-color="#eefafa"/><stop offset=".72" stop-color="#b2ced2"/><stop offset="1" stop-color="#729ba5"/></linearGradient><linearGradient id="dad-glass" x1="0" y1="0" x2=".18" y2="1"><stop stop-color="#c4f4ef" stop-opacity=".9"/><stop offset=".4" stop-color="#61c4c5" stop-opacity=".35"/><stop offset=".8" stop-color="#099999" stop-opacity=".48"/><stop offset="1" stop-color="#076c76" stop-opacity=".75"/></linearGradient><linearGradient id="dad-bars" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#74ded4"/><stop offset=".45" stop-color="#099999"/><stop offset="1" stop-color="#087d87"/></linearGradient><radialGradient id="dad-shadow"><stop stop-color="#176c74" stop-opacity=".24"/><stop offset="1" stop-color="#176c74" stop-opacity="0"/></radialGradient><radialGradient id="dad-node" cx=".28" cy=".22"><stop stop-color="#e0fffa"/><stop offset=".45" stop-color="#64d0c6"/><stop offset="1" stop-color="#087780"/></radialGradient><clipPath id="dad-glass-clip"><path d="M210 67 H292 A58 58 0 0 1 292 183 H210 Z"/></clipPath></defs><ellipse cx="215" cy="204" rx="155" ry="15" fill="url(#dad-shadow)"/><ellipse class="dad-pharma-wave" cx="210" cy="125" rx="178" ry="74" transform="rotate(-18 210 125)" fill="none" stroke="#099999" stroke-width="2"/><g transform="rotate(-18 210 125)"><ellipse cx="210" cy="125" rx="194" ry="80" stroke="#099999" stroke-opacity=".12" fill="none"/><ellipse class="dad-pharma-orbit-a" cx="210" cy="125" rx="194" ry="80" stroke="#099999" stroke-width="2.2" stroke-dasharray="76 484" stroke-linecap="round" fill="none" opacity=".65"/><ellipse class="dad-pharma-orbit-b" cx="210" cy="125" rx="174" ry="67" stroke="#81d8ce" stroke-width="2" stroke-dasharray="45 515" stroke-linecap="round" fill="none" opacity=".72"/><g class="dad-pharma-float"><path d="M210 67 H292 A58 58 0 0 1 292 183 H210 Z" fill="url(#dad-glass)" stroke="#7fb9bc" stroke-width="2"/><g clip-path="url(#dad-glass-clip)"><path d="M212 166 H335" stroke="#e0fffa" stroke-opacity=".8"/>${bars}<path d="M211 78 H292 Q328 79 338 105" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".65"/><path d="M212 175 H288 Q330 175 340 151" fill="none" stroke="#d3fffa" stroke-width="2.5" opacity=".65"/></g><path d="M210 68 V182 H128 A57 57 0 0 1 128 68 Z" fill="url(#dad-white)" stroke="#a4c3c7" stroke-width="1.5"/><path d="M89 95 Q101 79 129 78 H196" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none" opacity=".85"/><path d="M210 70 V180" stroke="#f6ffff" stroke-width="3"/><path d="M145 110 h13 v10 h10 v13 h-10 v10 h-13 v-10 h-10 v-13 h10 Z" fill="#099999" opacity=".85"/><path d="M215 70 H292 A55 55 0 0 1 292 180 H215" stroke="#fff" stroke-opacity=".7" stroke-width="1.4" fill="none"/></g></g><g class="dad-pharma-molecule" stroke="#61b9b8" stroke-width="1.5"><path d="M39 49L55 36 73 49 69 65 50 69 39 49M55 36V23" fill="none"/><g fill="url(#dad-node)"><circle cx="39" cy="49" r="4"/><circle cx="55" cy="36" r="5"/><circle cx="73" cy="49" r="4"/><circle cx="69" cy="65" r="3.5"/><circle cx="50" cy="69" r="4"/><circle cx="55" cy="23" r="3.5"/></g></g><g class="dad-pharma-molecule" stroke="#61b9b8" stroke-width="1.5"><path d="M354 196L371 184 388 198 379 215 358 214 354 196" fill="none"/><g fill="url(#dad-node)"><circle cx="354" cy="196" r="4"/><circle cx="371" cy="184" r="5"/><circle cx="388" cy="198" r="4"/><circle cx="379" cy="215" r="3.5"/><circle cx="358" cy="214" r="4"/></g></g></svg>`;
}
function render(el){
 el.classList.add("dad-pharma");el.setAttribute("role","status");el.setAttribute("aria-label","DAD Sales loading");
 el.innerHTML=`<div class="dad-pharma-content"><div class="dad-pharma-brand"><img alt="Dar Al-Dawaa" width="230" src="${logoURL}"></div><h1 class="dad-pharma-title">DAD <span>Sales</span></h1><p class="dad-pharma-tag">Intelligence that drives performance</p>${art()}<div class="dad-pharma-progress" role="progressbar" aria-label="Loading progress"><i></i></div><p id="loadText" class="dad-pharma-status" aria-live="polite">Preparing your workspace</p><button type="button" class="dad-pharma-retry" hidden>Retry</button></div><div class="dad-pharma-footer"><div>Designed &amp; Developed by <strong>Basel Ghanem</strong></div><span class="dad-pharma-build"></span><button type="button" class="dad-pharma-sound"></button></div>`;
 const build=document.querySelector('meta[name="dad-app-build"]')?.content;
 el.querySelector(".dad-pharma-build").textContent=build?"Build "+build:"";
 const sound=el.querySelector(".dad-pharma-sound");const refresh=()=>{sound.textContent=preference()?"Sound on":"Sound off";sound.setAttribute("aria-pressed",String(preference()))};refresh();
 sound.onclick=async()=>{setPreference(!preference());refresh();if(preference()){await unlock();tone([196,294,392])}else stopTones()};
 el.querySelector(".dad-pharma-retry").onclick=()=>location.reload();
}
function clearTimers(state){if(state)for(const timer of state.timers)clearTimeout(timer)}
export function markNavigation(mode){storageSet("dad-pharma-navigation",JSON.stringify({mode,at:Date.now()}))}
function navigationMode(){const raw=storageGet("dad-pharma-navigation");storageSet("dad-pharma-navigation","");try{const x=JSON.parse(raw);if(Date.now()-x.at<15000&&["login","update","filter"].includes(x.mode))return x.mode}catch{}return "launch"}
export function startLoader(el,mode="auto"){
 if(!el)return null;clearTimers(active);stopTones();const id=++serial;if(!el.classList.contains("dad-pharma"))render(el);
 if(mode==="auto")mode=navigationMode();
 el.classList.remove("out");el.hidden=false;el.dataset.mode=mode;el.dataset.slow=String((navigator.hardwareConcurrency||8)<=4);el.dataset.paused=String(document.hidden);el.querySelector(".dad-pharma-retry").hidden=true;
 const state={el,id,start:performance.now(),mode,timers:[]};active=state;setLoaderStatus(mode==="login"?"Verifying access permissions":mode==="update"?"Preparing the latest release":mode==="filter"?"Loading your sales data":"Establishing secure connection","init");
 state.timers.push(setTimeout(()=>{if(active===state){el.dataset.slow="true";el.querySelector(".dad-pharma-status").textContent="Taking a little longer than expected"}},12000));
 state.timers.push(setTimeout(()=>{if(active===state){el.querySelector(".dad-pharma-retry").hidden=false}},30000));
 tone([130.81,196,261.63]);return state;
}
export function setLoaderStatus(message,phase="init",progress=null){
 const el=active?.el;if(!el)return;el.dataset.phase=phase;el.querySelector(".dad-pharma-status").textContent=message;
 const track=el.querySelector(".dad-pharma-progress");track.setAttribute("aria-label",phase==="sync"?"Sales synchronization progress":"Loading progress");const p=Number.isFinite(progress)?Math.min(phase==="ready"?100:99,Math.max(0,progress)):null;
 el.dataset.indeterminate=String(p===null);el.style.setProperty("--progress",p===null?"0%":p+"%");el.style.setProperty("--bar-level",phase==="ready"?"1":phase==="sync"?String(p===null ? .65:Math.max(.15,p/100)):phase==="prepare"?".85":".15");
 if(p===null)track.removeAttribute("aria-valuenow");else track.setAttribute("aria-valuenow",String(Math.round(p)));
}
export async function finishLoader({ready=true,keepVisible=false}={}){
 const state=active;if(!state)return;clearTimers(state);const el=state.el;
 if(ready){setLoaderStatus("Your workspace is ready","ready",100);stopTones();tone([392,523.25,659.25]);if(!reduced())await pause(Math.max(state.mode==="launch"?3000-(performance.now()-state.start):0,450))}
 if(active!==state)return;
 if(keepVisible)return;
 el.classList.add("out");if(!reduced())await pause(450);
 if(active!==state)return;el.hidden=true;active=null;stopTones();
}
document.addEventListener("visibilitychange",()=>{if(active)active.el.dataset.paused=String(document.hidden)});
document.addEventListener("pointerdown",()=>{if(preference())void unlock()},{once:true,capture:true});

window.addEventListener("pagehide",()=>{clearTimers(active);stopTones();if(audio){void audio.close().catch(()=>{});audio=null}});
