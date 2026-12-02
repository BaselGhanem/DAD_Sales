(() => {
 const mount=()=>{
  const status=document.getElementById(`status`);
  if(!status)return;
  const overlay=document.createElement(`div`);
  overlay.className=`dad-overlay`;overlay.hidden=true;overlay.setAttribute(`role`,`status`);overlay.setAttribute(`aria-live`,`polite`);
  overlay.innerHTML=`<div class="dad-loader-card"><div class="dad-orbit" aria-hidden="true"><span><i></i><i></i><i></i></span></div><div class="dad-loader-kicker">DAD SALES · DATA INTELLIGENCE</div><h2>Processing securely</h2><div class="dad-loader-status"></div><div class="dad-track"><div></div></div><div class="dad-loader-percent"></div><div class="dad-loader-note">Keep this tab open until the operation completes.</div></div>`;
  document.body.append(overlay);
  const title=overlay.querySelector(`h2`),detail=overlay.querySelector(`.dad-loader-status`),track=overlay.querySelector(`.dad-track`),bar=track.firstElementChild,percent=overlay.querySelector(`.dad-loader-percent`);
  let timer=0,previous=``;
  const sync=()=>{
   const message=status.textContent.trim(),p=document.getElementById(`progress`);
   const active=!status.classList.contains(`error`) && /^(Reading|Analyzing|Uploaded|Verified|Prepared account|Connecting to Firebase)/i.test(message) && !/^(Administrator|Analysis complete|Already synchronized)/i.test(message);
   if(!active){clearTimeout(timer);timer=0;overlay.hidden=true;previous=message;return}
   if(/Connecting to Firebase/i.test(message)){return}
   title.textContent=/^(Uploaded|Verified)/i.test(message)?`Publishing & verifying`:`Analyzing your data`;
   detail.textContent=message;
   let match=message.match(/([\d,]+)\s*(?:of|\/)\s*([\d,]+)/i);
   let ratio=null;
   if(match){const a=Number(match[1].replace(/,/g,``)),b=Number(match[2].replace(/,/g,``));if(b>0)ratio=Math.max(0,Math.min(1,a/b));}
   else if(p&&!p.hidden&&p.max>0)ratio=Math.max(0,Math.min(1,p.value/p.max));
   track.classList.toggle(`determinate`,ratio!==null);bar.style.width=ratio===null?`30%`:`${ratio*100}%`;percent.textContent=ratio===null?`Working…`:`${Math.floor(ratio*100)}% · Current stage`;
   overlay.hidden=false;previous=message;
   clearTimeout(timer);timer=setTimeout(()=>{if(status.textContent.trim()===previous){overlay.hidden=true;detail.textContent=``; }},90000);
  };
  new MutationObserver(sync).observe(status,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:[`class`]});
  const p=document.getElementById(`progress`);if(p)new MutationObserver(sync).observe(p,{attributes:true,attributeFilter:[`value`,`max`,`hidden`]});
  sync();
 };
 if(document.readyState===`loading`)document.addEventListener(`DOMContentLoaded`,mount,{once:true});else mount();
})();