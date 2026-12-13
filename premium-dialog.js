const {premiumConfirm,premiumAlert}=(function sharedDialog(){
  let active=null,styled=false;
  const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=String(txt);return e;};
  function ensureStyle(){
    if(styled)return;styled=true;
    const href=new URL(`./premium-dialog.css?v=1`,import.meta.url).href;
    if(Array.from(document.querySelectorAll(`link[rel="stylesheet"]`)).some(link=>link.href===href))return;
    const l=el(`link`);l.rel=`stylesheet`;l.href=href;document.head.append(l);
  }
  function show(message,{title=`DAD Sales`,tone=`info`,accept=`OK`,cancel=`Cancel`,confirm=false}={}){
    if(active)return Promise.resolve(false);
    ensureStyle();
    const trigger=document.activeElement,d=el(`dialog`,`dad-notice-dialog`);d.dataset.tone=tone;d.setAttribute(`aria-labelledby`,`dad-notice-title`);d.setAttribute(`aria-describedby`,`dad-notice-text`);
    const shell=el(`div`,`dn-shell`),icon=el(`div`,`dn-icon`),k=el(`p`,`dn-kicker`,`DAD SALES / NOTICE`),h=el(`h2`,`dn-title`,title),p=el(`p`,`dn-text`,message),actions=el(`div`,`dn-actions`);
    icon.setAttribute(`aria-hidden`,`true`);
    const svg=document.createElementNS(`http://www.w3.org/2000/svg`,`svg`);for(const [key,val] of Object.entries({width:24,height:24,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,"stroke-width":1.8,"stroke-linecap":`round`,"stroke-linejoin":`round`}))svg.setAttribute(key,val);
    const path=document.createElementNS(svg.namespaceURI,`path`);
    path.setAttribute(`d`,tone===`success`?`M5 12l4 4L19 6`:tone===`warning`||tone===`danger`?`M12 8v5m0 4h.01M10.3 4.2 2.8 17.5A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.7-2.5L13.7 4.2a2 2 0 0 0-3.4 0Z`:`M12 11v5m0-8h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z`);
    svg.append(path);icon.append(svg);h.id=`dad-notice-title`;p.id=`dad-notice-text`;
    const no=el(`button`,`dn-secondary`,cancel),yes=el(`button`,`dn-primary`,accept);no.type=yes.type=`button`;no.hidden=!confirm;actions.append(no,yes);shell.append(icon,k,h,p,actions);d.append(shell);document.body.append(d);
    return new Promise(resolve=>{
      let result=false,done=false;
      const finish=()=>{if(done)return;done=true;active=null;window.removeEventListener(`pagehide`,onHide);d.remove();if(trigger?.isConnected&&typeof trigger.focus===`function`)try{trigger.focus({preventScroll:true});}catch{}resolve(result);};
      const close=v=>{result=v;if(d.open)d.close();else finish();};
      const onHide=()=>{close(false);finish();};
      active=d;
      no.addEventListener(`click`,()=>close(false));
      yes.addEventListener(`click`,()=>close(true));
      d.addEventListener(`cancel`,e=>{e.preventDefault();close(false);});
      d.addEventListener(`close`,finish,{once:true});
      window.addEventListener(`pagehide`,onHide,{once:true});
      try{d.showModal();(confirm?no:yes).focus({preventScroll:true});}catch{finish();}
    });
  }
  return {premiumConfirm:(message,options={})=>show(message,{title:`Confirm action`,tone:`warning`,accept:`Confirm`,...options,confirm:true}),premiumAlert:(message,options={})=>show(message,{...options,confirm:false})};
})();
export {premiumConfirm,premiumAlert};
