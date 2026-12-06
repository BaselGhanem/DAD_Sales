import {attachSheetViewport} from "./sheet-viewport.js?v=20261206";
const fold=value=>String(value).normalize("NFKC").toLocaleLowerCase()
 .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670]/g,"")
 .replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه")
 .replace(/\s+/g," ").trim();
export function createAccountPicker(select){
 const trigger=document.getElementById("account-picker-trigger");
 const dialog=document.getElementById("account-picker");
 const useSheet=typeof dialog?.showModal==="function"&&(
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||
  matchMedia("(max-width: 900px) and (any-pointer: coarse)").matches||navigator.userAgentData?.mobile===true);
 if(!useSheet)return {enabled:false,update(){},focus:()=>select.focus()};
 const value=trigger.querySelector("[data-selected-name]"),search=document.getElementById("account-picker-search"),
  list=document.getElementById("account-picker-list"),close=document.getElementById("account-picker-close"),
  status=document.getElementById("account-picker-status");
 let focusPassword=false;
 const viewport=attachSheetViewport(dialog);
 function sync(){
  value.textContent=select.value?select.selectedOptions[0].textContent:"Select your name";
  trigger.classList.toggle("has-selection",Boolean(select.value));
 }
 function render(){
  const prefix=fold(search.value),visible=[...select.options].filter(o=>o.value&&(!prefix||fold(o.textContent+" "+o.value).includes(prefix)));
  status.textContent=visible.length===1?"1 account":visible.length+" accounts";
  list.replaceChildren(...visible.map(option=>{
   const button=document.createElement("button");
   button.type="button";button.className="account-picker-row";
   button.setAttribute("aria-pressed",String(select.value===option.value));
   const icon=document.createElement("span"),label=document.createElement("bdi"),mark=document.createElement("span");
   icon.className="account-picker-avatar";icon.setAttribute("aria-hidden","true");
   icon.textContent=Array.from(option.textContent.trim())[0]||"·";
   label.className="account-picker-name";label.dir="auto";label.textContent=option.textContent;
   mark.className="account-picker-mark";mark.setAttribute("aria-hidden","true");mark.textContent="✓";
   button.append(icon,label,mark);
   button.onclick=()=>{
    select.value=option.value;
    select.dispatchEvent(new Event("change",{bubbles:true}));
    sync();focusPassword=true;dialog.close();
   };
   return button;
  }));
  if(!visible.length){const empty=document.createElement("p");empty.className="account-picker-empty";empty.textContent="No matching accounts.";list.append(empty);}
 }
 trigger.onclick=()=>{
  if(trigger.disabled||dialog.open)return;
  focusPassword=false;search.value="";render();dialog.showModal();viewport.fit();
  (list.querySelector('[aria-pressed="true"]')||close).focus({preventScroll:true});
 };
 search.addEventListener("input",render);
 search.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();list.querySelector("button")?.click();}});
 close.onclick=()=>dialog.close();
 dialog.addEventListener("click",event=>{if(event.target===dialog)dialog.close();});
 dialog.addEventListener("close",()=>{
  viewport.reset();
  const password=document.getElementById("password");
  if(focusPassword&&password&&!password.disabled)password.focus();
  else trigger.focus();
 });
 return {enabled:true,update({single,available}){
  trigger.hidden=single;trigger.disabled=!available;sync();
 },focus:()=>trigger.focus()};
}
