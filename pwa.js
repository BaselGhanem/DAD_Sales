(() => {
const script = document.currentScript;
const workerURL = new URL("sw.js", script.src);
let prompt,installed=false;
const gated=document.documentElement.dataset.entryMode===`install`;
const standalone = () => matchMedia(`(display-mode: standalone)`).matches || navigator.standalone;
const button = gated?document.getElementById(`mobile-install-button`):document.createElement(`button`);
if(!gated){button.type=`button`;button.className=`install-button`;button.textContent=`Install app`;button.hidden=standalone();}
else button.disabled=false;
const dialog = document.createElement(`dialog`); dialog.className = `install-dialog`; dialog.dir = `ltr`;
const title = document.createElement(`h2`); title.textContent = `Install DAD Sales`;
const text = document.createElement(`p`);
const close = document.createElement(`button`); close.textContent = `Done`; close.onclick = () => dialog.close();
title.id=`pwa-install-title`;dialog.setAttribute(`aria-labelledby`,title.id);
dialog.append(title,text,close);
if(!gated)(document.getElementById(`install-slot`)||document.body).append(button);
document.body.append(dialog);
window.addEventListener(`beforeinstallprompt`, event => {event.preventDefault(); prompt = event; if(!standalone()) button.hidden = false;});
button.onclick = async () => {
 if(prompt){
  const current=prompt;prompt=null;button.disabled=true;
  try{
   await current.prompt();
   const result=await current.userChoice;
   if(result.outcome===`accepted`){installed=true;if(!gated)button.hidden=true;}
   return;
  }catch{}finally{button.disabled=false;}
 }
 const n=navigator,ios=/iPad|iPhone|iPod/i.test(n.userAgent)||(n.platform===`MacIntel`&&n.maxTouchPoints>1);
 text.textContent=installed
  ?`Open DAD Sales from its icon on your home screen.`
  :ios
   ?`1. Open this link in Safari.\n2. Tap Share → Add to Home Screen.\n3. Turn on Open as Web App if shown, then tap Add.\n4. Open DAD Sales from your home screen to sign in.`
   :`Open this page in Chrome, tap ⋮, then choose Install app or Add to Home screen. After installing, open DAD Sales from your home screen to sign in.`;
 if(!dialog.open)dialog.showModal();
};
window.addEventListener(`appinstalled`,()=>{installed=true;if(!gated)button.hidden=true;prompt=null});
if(`serviceWorker` in navigator){
 const register=()=>navigator.serviceWorker.register(workerURL,{updateViaCache:`none`}).catch(()=>{});
 if(document.readyState===`complete`)register();else window.addEventListener(`load`,register,{once:true});
}
})();
