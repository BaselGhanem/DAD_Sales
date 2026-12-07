(() => {
const script = document.currentScript;
const workerURL = new URL("sw.js", script.src);
let prompt,installed=false;
const gated=document.documentElement.dataset.entryMode===`install`;
const n=navigator,ios=/iPad|iPhone|iPod/i.test(n.userAgent)||(n.platform===`MacIntel`&&n.maxTouchPoints>1);
const installStatus=document.getElementById(`mobile-install-status`);
const continueButton=document.getElementById(`mobile-install-continue`);
const showStatus=(message,allowLogin=false)=>{
 if(installStatus){installStatus.textContent=message;installStatus.hidden=!message;}
 if(continueButton)continueButton.hidden=!allowLogin;
};
const standalone = () => navigator.standalone === true ||
 matchMedia(`(display-mode: standalone)`).matches ||
 matchMedia(`(display-mode: minimal-ui)`).matches ||
 matchMedia(`(display-mode: fullscreen)`).matches;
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
if(!gated||ios)document.body.append(dialog);
window.addEventListener(`beforeinstallprompt`, event => {event.preventDefault(); prompt = event;showStatus(``); if(!standalone()) button.hidden = false;});
button.onclick = async () => {
 showStatus(``);
 if(prompt){
  const current=prompt;prompt=null;button.disabled=true;
  try{
   await current.prompt();
   const result=await current.userChoice;
   if(result.outcome===`accepted`){installed=true;if(!gated)button.hidden=true;}
   return;
  }catch{}finally{button.disabled=false;}
 }
 if(gated&&!ios){
  if(installed){showStatus(`DAD Sales is installed.`);return;}
  if(typeof n.install===`function`){
   button.disabled=true;
   try{await n.install();installed=true;showStatus(`DAD Sales is installed.`);return;}
   catch(error){if(error?.name===`AbortError`)return;}
   finally{button.disabled=false;}
  }
  showStatus(`Chrome didn’t offer installation in this tab.`,true);
  return;
 }
 text.textContent=installed
  ?`Open DAD Sales from its icon on your home screen.`
  :ios
   ?`1. Open this link in Safari.\n2. Tap Share → Add to Home Screen.\n3. Turn on Open as Web App if shown, then tap Add.\n4. Open DAD Sales from your home screen to sign in.`
   :`Your browser has not made installation available here.`;
 if(!dialog.open)dialog.showModal();
};
window.addEventListener(`appinstalled`,()=>{installed=true;if(!gated)button.hidden=true;else showStatus(`DAD Sales is installed.`);prompt=null});
if(`serviceWorker` in navigator){
 const register=()=>navigator.serviceWorker.register(workerURL,{updateViaCache:`none`}).catch(()=>{});
 register();
}
})();
