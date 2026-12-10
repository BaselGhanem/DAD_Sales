
(() => {
 const sales=document.getElementById("salesView"), insights=document.getElementById("opportunities"), fab=document.getElementById("salesPeriodFab");
 if(!sales||!insights||!fab)return;
 const dashboard=document.getElementById("dashboard");
 const controls={
  sales:{month:sales.querySelector('[data-period="month"]'),year:sales.querySelector('[data-period="year"]')},
  insights:{month:document.getElementById("oppMonth"),year:document.getElementById("oppYear")}
 };
 if(Object.values(controls).some(group=>!group.month||!group.year))return;
 let oldLayout,oldReport;
 const originalFabPosition=document.createComment("sales period position");
 fab.before(originalFabPosition);
 const view=()=>!sales.hidden?"sales":!insights.hidden?"insights":
  oldLayout&&!oldLayout.hidden&&!oldReport.hidden?"old":null;
 const buttons=[...fab.querySelectorAll("button[data-preset]")];
 const panel=document.getElementById("salesFilterFab");
 const hosts={sales:document.getElementById("chips"),insights:document.getElementById("oppChips")};
 if(panel&&hosts.sales&&hosts.insights)dashboard.classList.add("has-floating-filter-summary");
 let signature="",expanded=false;
 const chips=host=>[...host.querySelectorAll("button")];
 const labelOf=button=>button.textContent.trim().replace(/\s*[×✕]\s*$/u,"");
 function scatter(chip){
  if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const rect=chip.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  const burst=document.createElement("span");
  burst.className="sales-filter-burst";
  burst.setAttribute("aria-hidden","true");
  Object.assign(burst.style,{left:rect.left+"px",top:rect.top+"px",width:rect.width+"px",height:rect.height+"px"});
  for(let i=0;i<6;i++){
   const spark=document.createElement("i");
   const angle=i*Math.PI/3, distance=i%2?18:26;
   spark.style.setProperty("--spark-x",Math.round(Math.cos(angle)*distance)+"px");
   spark.style.setProperty("--spark-y",Math.round(Math.sin(angle)*distance)+"px");
   burst.append(spark);
  }
  document.body.append(burst);
  burst.addEventListener("animationend",event=>{if(event.target===burst)burst.remove();});
  setTimeout(()=>burst.remove(),400);
 }
 function paintFilters(current,ready,{restore=false,index=0}={}){
  if(!panel)return;
  const host=ready&&current?hosts[current]:null;
  const entries=host?chips(host):[];
  if(entries.length<=3)expanded=false;
  const labels=entries.map(labelOf);
  const next=JSON.stringify([current,expanded,labels]);
  if(signature===next&&!restore)return;
  signature=next;
  panel.hidden=!entries.length;
  if(!entries.length){
   panel.replaceChildren();
   if(restore)(fab.querySelector('[aria-pressed="true"]')||buttons[0])?.focus({preventScroll:true});
   return;
  }
  const list=document.createElement("ul");
  list.className="sales-filter-fab-list";
  const visible=expanded?labels:labels.slice(0,3);
  for(const [i,label] of visible.entries()){
   const chip=document.createElement("li"),text=document.createElement("span"),remove=document.createElement("button");
   chip.className="sales-filter-fab-chip";chip.title=label;
   text.textContent=label;
   remove.type="button";remove.className="sales-filter-fab-remove";remove.textContent="×";
   remove.setAttribute("aria-label","Remove filter: "+label);
   chip.append(text,remove);list.append(chip);
   remove.onclick=()=>{
    if(view()!==current)return;
    const source=chips(host)[i];
    if(!source||labelOf(source)!==label)return;
    const wasFocused=document.activeElement===remove;
    scatter(chip);
    source.click();
    paintFilters(current,true,{restore:wasFocused,index:i});
   };
  }
  panel.replaceChildren(list);
  if(labels.length>3){
   const toggle=document.createElement("button");
   toggle.type="button";toggle.className="sales-filter-fab-more";toggle.setAttribute("aria-expanded",String(expanded));
   toggle.textContent=expanded?"Show less":"+"+(labels.length-3)+" more";
   toggle.onclick=()=>{
    const focus=document.activeElement===toggle;
    expanded=!expanded;paintFilters(current,true);
    if(focus)panel.querySelector(".sales-filter-fab-more")?.focus({preventScroll:true});
   };
   panel.append(toggle);
  }
  if(restore){
   const nextButton=list.querySelectorAll("button");
   nextButton[Math.min(index,nextButton.length-1)]?.focus({preventScroll:true});
  }
 }

 let lastView=null, preferred=null;
 function selected(group){return ["month","year"].find(key=>group[key].classList.contains("active"))??null;}
 function sync(){
  bindOldLayout();
  const current=view(), changed=current!==lastView;
  lastView=current;
  const slot=current==="old"&&oldLayout.hasAttribute("data-ol-handheld")?oldReport.querySelector(".ol-fab-slot"):null;
  if(slot&&fab.parentNode!==slot)slot.append(fab);
  else if(!slot&&fab.previousSibling!==originalFabPosition)originalFabPosition.after(fab);
  if(changed)expanded=false;
  fab.hidden=dashboard.hidden||!current;
  if(fab.hidden){paintFilters(current,false);return;}
  const group=controls[current];
  const isReady=current==="old"?!!controls.old:(current==="sales"?sales:insights).querySelector(".sales-year-picker");
  if(!isReady){fab.hidden=true;paintFilters(current,false);return;}
  if(current!=="old"&&changed&&preferred&&selected(group)!==preferred)group[preferred].click();
  const key=selected(group);
  for(const button of buttons){
   const period=button.dataset.preset,active=period===key;
   button.setAttribute("aria-pressed",String(active));
   const caption=group[period].textContent.trim();
   if(caption)button.title=caption;
  }
  paintFilters(current,true);
 }
 for(const button of buttons)button.onclick=()=>{
  const current=view(),period=button.dataset.preset;
  if(!current)return;
  if(current!=="old")preferred=period;
  if(selected(controls[current])!==period)controls[current][period].click();
  sync();
 };
 const observer=new MutationObserver(sync);
 function bindOldLayout(){
  if(oldLayout)return;
  const layout=document.getElementById("oldLayout"),report=layout?.querySelector(".ol-report");
  const month=report?.querySelector('[data-old-preset="month"]'),year=report?.querySelector('[data-old-preset="year"]');
  if(!month||!year)return;
  oldLayout=layout;oldReport=report;controls.old={month,year};
  for(const node of [layout,report])observer.observe(node,{attributes:true,attributeFilter:["hidden","data-ol-handheld"]});
  for(const node of [month,year])observer.observe(node,{attributes:true,attributeFilter:["class"],childList:true});
 }
 for(const host of Object.values(hosts))if(host)observer.observe(host,{childList:true});
 for(const node of [dashboard,sales,insights])observer.observe(node,{attributes:true,attributeFilter:["hidden"]});
 for(const group of Object.values(controls))for(const node of Object.values(group))observer.observe(node,{attributes:true,attributeFilter:["class"],childList:true});
 sync();
})();
