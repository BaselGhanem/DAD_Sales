import {attachSheetViewport} from "./sheet-viewport.js?v=20261206";

const supported=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||
 matchMedia("(max-width: 900px) and (any-pointer: coarse)").matches||navigator.userAgentData?.mobile===true;

if(supported&&typeof HTMLDialogElement!=="undefined"&&typeof HTMLDialogElement.prototype.showModal==="function")mount();

function mount(){
 const fold=value=>String(value).normalize("NFKC").toLowerCase()
  .replace(/[\u0640\u064b-\u065f\u0670]/g,"").replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/\s+/g," ").trim();
 const dialog=document.createElement("dialog");
 dialog.className="dashboard-menu-sheet";dialog.setAttribute("aria-labelledby","dashboard-menu-title");
 dialog.innerHTML=`<div class="account-picker-head">
  <span class="account-picker-handle" aria-hidden="true"></span>
  <div class="account-picker-titlebar"><h2 id="dashboard-menu-title"></h2><button type="button" class="dashboard-menu-close" aria-label="Close" autofocus>×</button></div>
  <label class="account-picker-searchbox"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input class="dashboard-menu-search" type="search" placeholder="Search options" aria-label="Search options" autocomplete="off" dir="auto"></label>
  <p class="dashboard-menu-status" role="status" aria-live="polite"></p>
 </div><div class="dashboard-menu-content"></div><button class="dashboard-menu-done" type="button" hidden>Done</button>`;
 document.body.append(dialog);
 const q=s=>dialog.querySelector(s),title=q("h2"),search=q("input"),searchBox=q(".account-picker-searchbox"),list=q(".dashboard-menu-content"),close=q(".dashboard-menu-close"),done=q(".dashboard-menu-done"),status=q(".dashboard-menu-status");
 const viewport=attachSheetViewport(dialog);
 let current=null,frame=0,applyDates=null;
 function show(menu){
  if(dialog.open)return;
  current=menu;search.value="";title.textContent=menu.title;
  searchBox.hidden=menu.kind==="dates";status.hidden=searchBox.hidden;
  done.hidden=menu.kind==="select";done.textContent=menu.kind==="dates"?"Apply dates":"Done";
  if(menu.kind==="dates")buildDates(menu.inputs);else render();
  dialog.showModal();viewport.fit();close.focus({preventScroll:true});
 }
 function render(){
  if(!current||current.kind==="dates")return;
  const options=current.options(),term=fold(search.value),scroll=list.scrollTop;
  const rows=options.filter(x=>!term||fold(x.label).includes(term));
  const selected=options.filter(x=>x.checked).length;
  status.textContent=current.kind==="filter"?`${rows.length} options · ${selected} selected`:`${rows.length} options`;
  list.replaceChildren(...rows.map(entry=>{
   const b=document.createElement("button"),name=document.createElement("bdi"),mark=document.createElement("span");
   b.type="button";b.className="account-picker-row";b.disabled=entry.disabled===true;
   b.setAttribute("aria-pressed",String(entry.checked));
   name.className="account-picker-name";name.dir="auto";name.textContent=entry.label;
   mark.className="account-picker-mark";mark.setAttribute("aria-hidden","true");mark.textContent="✓";
   b.append(name,mark);
   b.onclick=()=>{
    entry.choose();
    if(current?.kind==="select")dialog.close();else {
     const i=rows.indexOf(entry);render();list.querySelectorAll("button")[i]?.focus({preventScroll:true});
    }
   };
   return b;
  }));
  if(!rows.length){const p=document.createElement("p");p.className="account-picker-empty";p.textContent="No matching options.";list.append(p);}
  list.scrollTop=scroll;
 }
 function buildDates(inputs){
  list.replaceChildren();const form=document.createElement("div");form.className="dashboard-menu-dates";
  const fields=inputs.map((input,i)=>{
   const label=document.createElement("label"),field=document.createElement("input");
   label.textContent=i===0?"From":"To";field.type="date";field.value=input.value;
   if(input.min)field.min=input.min;if(input.max)field.max=input.max;
   label.append(field);form.append(label);return field;
  });
  const error=document.createElement("p");error.className="dashboard-menu-error";error.setAttribute("role","alert");form.append(error);list.append(form);
  applyDates=()=>{
   if(fields.some(f=>!f.value||!f.checkValidity())||fields[0].value>fields[1].value){error.textContent="Choose a valid date range.";return;}
   const changed=fields.some((field,i)=>inputs[i].value!==field.value);
   if(changed){for(let i=0;i<inputs.length;i++)inputs[i].value=fields[i].value;inputs[0].dispatchEvent(new Event("change",{bubbles:true}));}
   dialog.close();
  };
 }
 close.onclick=()=>dialog.close();
 done.onclick=()=>current?.kind==="dates"?applyDates?.():dialog.close();
 dialog.addEventListener("click",e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)dialog.close();}});
 dialog.addEventListener("close",()=>{viewport.reset();current?.focus()?.focus?.({preventScroll:true});current=null;applyDates=null;});
 search.oninput=render;
 search.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();list.querySelector("button:not(:disabled)")?.click();}});
 document.addEventListener("click",e=>{
  const summary=e.target.closest("details.filter > summary");
  const period=e.target.closest(".period-dates-toggle");
  if(summary){
   const detail=summary.parentElement;
   if(!detail.closest("#dashboard"))return;
   e.preventDefault();e.stopPropagation();
   const resolve=()=>detail.id?document.getElementById(detail.id):document.querySelector(`#filters details[data-key="${CSS.escape(detail.dataset.key||"")}"]`);
   show({kind:"filter",title:summary.textContent.replace(/\s*\(\d+\)\s*$/,"").trim(),focus:()=>resolve()?.querySelector("summary")||summary,options(){
    const panel=resolve();
    return [...(panel?.querySelectorAll('input[type="checkbox"]')||[])].filter(input=>!input.closest("label")?.hidden).map(input=>({
     label:input.closest("label")?.textContent.trim()||input.value,checked:input.checked,disabled:input.disabled,
     choose(){input.click();}
    }));
   }});
  }else if(period?.closest("#dashboard,#customerProfile")){
   const inputs=[...period.parentElement.querySelectorAll('.dates input[type="date"]')];
   if(inputs.length!==2)return;
   e.preventDefault();e.stopPropagation();
   show({kind:"dates",title:"Date range",focus:()=>period,inputs});
  }
 },true);
 const enhanced=new WeakMap();
 function syncSelects(){
  for(const el of document.querySelectorAll("#dashboard select,#customerProfile select")){
   if(el.id==="oppItem")continue;
   let button=enhanced.get(el);
   if(!button){
    button=document.createElement("button");button.type="button";button.className="dashboard-menu-trigger";button.setAttribute("aria-haspopup","dialog");
    el.classList.add("dashboard-menu-original");el.after(button);enhanced.set(el,button);
    button.onclick=()=>show({kind:"select",title:selectLabel(el),focus:()=>button,options:()=>[...el.options].filter(x=>!x.hidden).map(option=>({
     label:option.textContent,checked:option.selected,disabled:option.disabled||!!option.closest("optgroup")?.disabled,
     choose(){if(el.value===option.value)return;el.value=option.value;el.dispatchEvent(new Event("change",{bubbles:true}));updateButton(el,button);}
    }))});
    el.addEventListener("change",()=>updateButton(el,button));
   }
   updateButton(el,button);
  }
 }
 function selectLabel(el){
  const label=el.getAttribute("aria-label")||[...(el.closest("label")?.childNodes||[])].filter(x=>x.nodeType===3).map(x=>x.textContent.trim()).filter(Boolean).join(" ");
  return label||(el.id==="oppGroup"?"Product group":"Choose an option");
 }
 function updateButton(el,b){
  const name=el.selectedOptions[0]?.textContent||selectLabel(el),shown=name+" ˅",label=selectLabel(el)+": "+name;
  if(b.textContent!==shown)b.textContent=shown;
  if(b.getAttribute("aria-label")!==label)b.setAttribute("aria-label",label);
  if(b.hidden!==el.hidden)b.hidden=el.hidden;
  if(b.disabled!==(el.disabled||!el.options.length))b.disabled=el.disabled||!el.options.length;
 }
 const hosts=document.querySelectorAll("#dashboard,#customerProfile");
 if(hosts.length){
  syncSelects();
  const observer=new MutationObserver(records=>{
   if(frame||records.every(r=>r.target.closest?.(".dashboard-menu-trigger")))return;
   frame=requestAnimationFrame(()=>{frame=0;syncSelects();});
  });
  for(const host of hosts)observer.observe(host,{subtree:true,childList:true,attributes:true,attributeFilter:["disabled","hidden","selected"]});
 }
}
