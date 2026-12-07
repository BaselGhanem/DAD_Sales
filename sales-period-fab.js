
(() => {
 const sales=document.getElementById("salesView"), insights=document.getElementById("opportunities"), fab=document.getElementById("salesPeriodFab");
 if(!sales||!insights||!fab)return;
 const dashboard=document.getElementById("dashboard");
 const controls={
  sales:{month:sales.querySelector('[data-period="month"]'),year:sales.querySelector('[data-period="year"]')},
  insights:{month:document.getElementById("oppMonth"),year:document.getElementById("oppYear")}
 };
 if(Object.values(controls).some(group=>!group.month||!group.year))return;
 const view=()=>!sales.hidden?"sales":!insights.hidden?"insights":null;
 const buttons=[...fab.querySelectorAll("button[data-preset]")];
 let lastView=null, preferred=null;
 function selected(group){return ["month","year"].find(key=>group[key].classList.contains("active"))??null;}
 function sync(){
  const current=view(), changed=current!==lastView;
  lastView=current;
  fab.hidden=dashboard.hidden||!current;
  if(fab.hidden)return;
  const group=controls[current];
  const isReady=(current==="sales"?sales:insights).querySelector(".sales-year-picker");
  if(!isReady){fab.hidden=true;return;}
  if(changed&&preferred&&selected(group)!==preferred)group[preferred].click();
  const key=selected(group);
  for(const button of buttons){
   const period=button.dataset.preset,active=period===key;
   button.setAttribute("aria-pressed",String(active));
   const caption=group[period].textContent.trim();
   if(caption)button.title=caption;
  }
 }
 for(const button of buttons)button.onclick=()=>{
  const current=view(),period=button.dataset.preset;
  if(!current)return;
  preferred=period;
  if(selected(controls[current])!==period)controls[current][period].click();
  sync();
 };
 const observer=new MutationObserver(sync);
 for(const node of [dashboard,sales,insights])observer.observe(node,{attributes:true,attributeFilter:["hidden"]});
 for(const group of Object.values(controls))for(const node of Object.values(group))observer.observe(node,{attributes:true,attributeFilter:["class"],childList:true});
 sync();
})();
