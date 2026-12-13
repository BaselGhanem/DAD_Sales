(() => {
const $=id=>document.getElementById(id),S=Sales,fmt=n=>new Intl.NumberFormat(`en-US`,{maximumFractionDigits:0}).format(n),esc=s=>String(s??``).replace(/[&<>"']/g,c=>({[`&`]:`&amp;`,[`<`]:`&lt;`,[`>`]:`&gt;`,[`"`]:`&quot;`,[`'`]:`&#39;`})[c]);
const compare=(scope,row)=>scope.matchesComparison?scope.matchesComparison(row):scope.matchesArea(row);
function calculate(company,ownRows,customer,from,to,context){
 const portfolio=new Set(),selectedItems=new Set(),clientOwn=[];
 for(const row of ownRows){
  if(!context.matchesPortfolio(row))continue;
  portfolio.add(row.item);
  if(!context.matchesItem(row))continue;
  selectedItems.add(row.item);
  if(row.customer===customer&&row.date<=to)clientOwn.push(row);
 }
 const inPeriod=row=>row.date>=from&&row.date<=to&&(!context.months.size||context.months.has(row.month));
 const own=clientOwn.filter(inPeriod);
 const exclusions=context.otherExclusion||portfolio;
 const companySales=company.filter(row=>row.customer===customer&&compare(context,row)&&inPeriod(row));
 const other=companySales.filter(row=>!exclusions.has(row.item));
 const otherValue=S.sum(other);
 const firstSelectedMonth=[...context.months].filter(month=>month>=from.slice(0,7)&&month<=to.slice(0,7)).sort()[0];
 const historyEnd=firstSelectedMonth&&firstSelectedMonth>from.slice(0,7)?`${firstSelectedMonth}-01`:from;
 const previous=clientOwn.filter(row=>row.date<historyEnd);
 const previousUnits=new Map(S.aggregate(previous,`item`,`units`));
 const currentUnits=new Map(S.aggregate(own,`item`,`units`));
 const values=new Map(S.aggregate(own,`item`));
 const products=[...selectedItems].sort((a,b)=>a.localeCompare(b)).map(item=>({
  item,units:currentUnits.get(item)||0,value:values.get(item)||0,
  status:(currentUnits.get(item)||0)>0?`active`:(previousUnits.get(item)||0)>0?`stopped`:`missing`
 }));
 const last=own.reduce((latest,row)=>row.units>0&&row.value>0&&row.date>latest?row.date:latest,``);
 return {own,other,companySales,otherValue,net:S.sum(own),units:S.sum(own,`units`),last,products};
}
window.CustomerProfileMath={calculate};
window.CustomerProfiles={init({rows,ownRows,latest,years,getContext,missingOnly=false,chronicComparison=false,bonusView=null,tableMetrics=false,scopeLabel=null}){
 let customer,context,inheritedContext,chart,page=1,otherPage=1,model,opener,profilePeriod=`custom`;
 const dialog=$(`customerProfile`),from=$(`profileFrom`),to=$(`profileTo`);
 const date=d=>d?d.split(`-`).reverse().join(`/`):`—`;
 const bonusCard=bonusView?.card($(`profileUnits`),`profileBonus`);
 const bonusDetailPanel=bonusView?document.createElement(`section`):null;
 if(bonusDetailPanel){
  bonusDetailPanel.className=`panel bonus-panel`;
  bonusDetailPanel.hidden=true;
  bonusDetailPanel.innerHTML=`<h2></h2><p class="bonus-empty" hidden>No purchased items match this period.</p><div class="bonus-table"></div>`;
  dialog.querySelector(`.profile-products`).before(bonusDetailPanel);
 }
 const bonusColumns=[`Bonus Units`,`Bonus %`];
 if(bonusView){
  const header=$(`profileRows`).closest(`table`).tHead.rows[0];
  for(const label of bonusColumns){
   const th=document.createElement(`th`);
   th.scope=`col`;
   th.textContent=label;
   if(tableMetrics)header.insertBefore(th,header.lastElementChild);else header.append(th);
  }
 }
 const otherDetails=$(`profileOtherDetails`);
 if(chronicComparison){
  $(`profileOther`).previousElementSibling.textContent=`Net purchases of other Chronic items`;
  if(otherDetails){
   otherDetails.querySelector(`summary`).textContent=`Other Chronic items · Sales details`;
   $(`profileOtherEmpty`).textContent=`No transactions found for other Chronic items.`;
  }
 }
 const sortTransactions=rows=>[...rows].sort((a,b)=>b.date.localeCompare(a.date));
 function renderTransactions(rows,currentPage,{body,pageLabel,prev,next,count,showBonus=false,showBonusRate=false}){
  const pages=Math.max(1,Math.ceil(rows.length/25));
  currentPage=Math.max(1,Math.min(currentPage,pages));
  $(body).innerHTML=rows.slice((currentPage-1)*25,currentPage*25).map(row=>{
   const bonus=row.bonus??null;
   const bonusCells=showBonus
    ?`<td data-label="${bonusColumns[0]}">${bonusView.quantity(bonus)}</td><td data-label="${bonusColumns[1]}">${bonusView.percent({bonus,units:row.units})}</td>`
    :showBonusRate?`<td data-label="Bonus %">${bonusView.percent({bonus,units:row.units})}</td>`:``;
   const netCell=`<td data-label="${tableMetrics?`Net Sales`:`Net sales`}">${fmt(row.value)}</td>`;
   return `<tr><td data-label="Date">${date(row.date)}</td><td data-label="Item">${esc(row.item)}</td>${tableMetrics?``:netCell}<td data-label="Units">${fmt(row.units)}</td>${bonusCells}${tableMetrics?netCell:``}</tr>`;
  }).join(``);
  $(pageLabel).textContent=`${currentPage} / ${pages}`;
  $(prev).disabled=currentPage<=1;
  $(next).disabled=currentPage>=pages;
  $(count).textContent=`${fmt(rows.length)} transactions`;
  return currentPage;
 }
 function renderTable(){
  page=renderTransactions(sortTransactions(model.own),page,{body:`profileRows`,pageLabel:`profilePage`,prev:`profilePrev`,next:`profileNext`,count:`profileMovementsCount`,showBonus:!!bonusView});
 }
 function renderOtherTable(){
  otherPage=renderTransactions(sortTransactions(model.other),otherPage,{body:`profileOtherRows`,pageLabel:`profileOtherPage`,prev:`profileOtherPrev`,next:`profileOtherNext`,count:`profileOtherCount`,showBonusRate:tableMetrics});
 }
 function renderOtherDetails(){
  if(!otherDetails)return;
  const units=new Map(S.aggregate(model.other,`item`,`units`));
  const rates=tableMetrics?new Map(S.bonusSummary(model.other,`item`).map(total=>[total.name,bonusView.percent(total)])):null;
  $(`profileOtherItems`).innerHTML=S.aggregate(model.other,`item`).map(([item,value])=>{
   const netCell=`<td data-label="${tableMetrics?`Net Sales`:`Net sales`}">${fmt(value)}</td>`;
   return `<tr><td data-label="Item">${esc(item)}</td>${tableMetrics?``:netCell}<td data-label="Units">${fmt(units.get(item)??0)}</td>${rates?`<td data-label="Bonus %">${rates.get(item)}</td>`:``}${tableMetrics?netCell:``}</tr>`;
  }).join(``);
  $(`profileOtherEmpty`).hidden=model.other.length>0;
  $(`profileOtherTables`).hidden=!model.other.length;
  renderOtherTable();
 }
 const unrestricted={months:new Set(),matchesPortfolio:()=>true,matchesItem:()=>true,matchesArea:()=>true};
 function missingProducts(customer,from,to,scope){
  const items=new Set(ownRows.filter(row=>scope.matchesPortfolio(row)&&scope.matchesItem(row)).map(row=>row.item));
  const firstMonth=[...scope.months].filter(month=>month>=from.slice(0,7)&&month<=to.slice(0,7)).sort()[0];
  const historyEnd=firstMonth&&firstMonth>from.slice(0,7)?`${firstMonth}-01`:from;
  const relevant=rows.filter(row=>row.customer===customer&&items.has(row.item)&&compare(scope,row));
  const current=new Map(S.aggregate(relevant.filter(row=>row.date>=from&&row.date<=to&&(!scope.months.size||scope.months.has(row.month))),`item`,`units`));
  const history=new Map(S.aggregate(relevant.filter(row=>row.date<historyEnd),`item`,`units`));
  return [...items].filter(item=>(current.get(item)||0)<=0&&(history.get(item)||0)<=0).sort((a,b)=>a.localeCompare(b)).map(item=>({item}));
 }
 function render(){
  SalesYears.updatePeriod(dialog.querySelector(`.toolbar`),from.value,to.value);
  $(`profileMonth`).textContent=SalesYears.monthLabel(year,latest,years);
  $(`profileYear`).textContent=year===latest.slice(0,4)?`Year to date`:`Full year`;
  for(const [id,period] of [[`profileMonth`,`month`],[`profileYear`,`year`]]){$(id).classList.toggle(`active`,profilePeriod===period);$(id).setAttribute(`aria-pressed`,`${profilePeriod===period}`)}if(!from.value||!to.value||from.value>to.value){$(`profileStatus`).textContent=`Select a valid date range.`;return}$(`profileStatus`).textContent=``;page=otherPage=1;model=calculate(rows,ownRows,customer,from.value,to.value,context);KpiCounter.set(`profileNet`,model.net);if(model.products.length===1||new Set(model.own.map(r=>r.item)).size===1)KpiCounter.set(`profileUnits`,model.units);else KpiCounter.text(`profileUnits`,`Please select one SKU`);$(`profileLast`).textContent=date(model.last);KpiCounter.set(`profileOther`,model.otherValue);renderOtherDetails();
 if(bonusDetailPanel){
  const scope=inheritedContext.bonusDetail;
  bonusDetailPanel.hidden=!scope;
  if(scope){
   const followUp=scope.mode===`priorities`;
   const items=followUp?new Set(scope.items):scope.items;
   const transactions=rows.filter(row=>row.customer===customer&&row.date>=from.value&&row.date<=to.value&&
    compare(inheritedContext,row)&&(!inheritedContext.months.size||inheritedContext.months.has(row.month))&&
    (followUp?items.has(row.item):!items.has(row.item)));
   bonusView.renderCustomerDetails(bonusDetailPanel,scope,transactions,tableMetrics);
  }
 }
 const bonusRows=bonusView&&model.own.filter(row=>
  inheritedContext.matchesPortfolio(row)&&inheritedContext.matchesItem(row)&&
  inheritedContext.matchesArea(row)&&(!inheritedContext.months.size||inheritedContext.months.has(row.month))
 );
 const bonusByItem=bonusView?new Map(S.bonusSummary(bonusRows,`item`).map(total=>[total.name,total])):null;
 if(bonusView)bonusView.updateCard(bonusCard,S.bonusSummary(bonusRows)[0]);
 for(const [status,id] of [[`active`,`profileActive`],[`stopped`,`profileStopped`],[`missing`,`profileMissing`]]){const list=status===`missing`?missingProducts(customer,from.value,to.value,inheritedContext):model.products.filter(p=>p.status===status),host=$(id);host.replaceChildren();if(!list.length){host.textContent=`No items found.`;continue}for(const product of list){const entry=document.createElement(`div`);entry.className=`profile-product`;const title=document.createElement(`strong`);title.textContent=product.item;entry.append(title);if(status===`active`){const text=document.createElement(`span`);text.textContent=`Net sales ${fmt(product.value)} · Units ${fmt(product.units)}`;entry.append(text);
 if(bonusView){
  const bonus=document.createElement(`span`);
  const total=bonusByItem.get(product.item);
  bonus.textContent=total
   ?`Bonus ${bonusView.quantity(total.bonus)} units · ${bonusView.percent(total)} · ${fmt(total.units)} net units`
   :`Bonus —`;
  entry.append(bonus);
 }}host.append(entry)}}
  renderTrend();
  renderTable();
 }
 function renderTrend(){
  const start=from.value,end=to.value,daily=start.slice(0,7)===end.slice(0,7);
  const keys=[];
  const cursor=new Date(`${daily?start:`${start.slice(0,7)}-01`}T00:00:00Z`);
  for(;S.iso(cursor)<=end;daily?cursor.setUTCDate(cursor.getUTCDate()+1):cursor.setUTCMonth(cursor.getUTCMonth()+1)){
   const iso=S.iso(cursor);
   if(!context.months.size||context.months.has(iso.slice(0,7)))keys.push(iso.slice(0,daily?10:7));
  }
  const metric=daily?`date`:`month`;
  const ownByPeriod=new Map(S.aggregate(model.own,metric));
  const companyByPeriod=new Map(S.aggregate(model.companySales,metric));
  const canvas=$(`profileTrend`);
  canvas.closest(`.panel`).querySelector(`h2`).textContent=daily?`Daily sales · ${start.slice(5,7)}-${start.slice(0,4)}`:`Monthly sales`;
  if(chart)chart.destroy();
  const mobile=matchMedia(`(max-width:680px)`).matches;
  chart=new Chart(canvas,{
   type:`line`,
   data:{
    labels:keys.map(value=>daily?value.slice(8,10):`${value.slice(5,7)}-${value.slice(0,4)}`),
    datasets:[
     {label:`Your items`,data:keys.map(key=>ownByPeriod.get(key)??0),borderColor:`#099999`,backgroundColor:`#09999915`,order:1,fill:true,tension:.3,pointRadius:3},
     {label:scopeLabel||(chronicComparison?`Chronic total`:`Company total`),data:keys.map(key=>companyByPeriod.get(key)??0),borderColor:`#6557a6`,backgroundColor:`#6557a610`,order:2,fill:true,tension:.3,pointRadius:3,valueLabelColor:`#6557a6`,avoidLabelOverlapWith:0}
    ]
   },
   options:{
    responsive:true,maintainAspectRatio:false,interaction:{mode:`index`,intersect:false},
    layout:{padding:{top:36,left:14,right:22}},
    animation:matchMedia(`(prefers-reduced-motion: reduce)`).matches?false:{duration:600},
    plugins:{
     legend:{display:true,labels:{usePointStyle:true,boxWidth:10,font:{size:mobile?12:14}}},
     tooltip:{enabled:true,external:null,titleFont:{size:14,weight:`700`},bodyFont:{size:14},padding:12}
    },
    scales:{
     y:{beginAtZero:true,ticks:{font:{size:mobile?12:14},padding:8}},
     x:{offset:keys.length===1,grid:{display:false},ticks:{autoSkip:false,minRotation:!daily&&keys.length>12?65:0,maxRotation:daily?0:90,font:{size:mobile?12:14},padding:8}}
    }
   }
  });
 }
 let year=latest.slice(0,4);
 const yearPicker=SalesYears.picker(dialog.querySelector(`.toolbar`),years,year,value=>{
  year=value;
  selectPeriod(`year`);
 });
 function clearMonthFilter(){
  context={...context,months:new Set()};
  inheritedContext={...inheritedContext,months:new Set()};
 }
 function selectPeriod(mode){
  profilePeriod=mode;
  const {start,end,month}=SalesYears.bounds(years,year);
  clearMonthFilter();
  from.value=mode===`month`?month:start;
  to.value=end;
  render();
 }
 document.addEventListener(`click`,event=>{
  const target=event.target.closest(`[data-profile-customer]`);
  if(!target)return;
  const id=target.dataset.profileCustomer,inherited=getContext(target);
  if(!inherited)return;
  const matches=rows.filter(row=>row.customer===id&&compare(inherited,row));
  const client=matches.find(row=>row.date>=inherited.from&&row.date<=inherited.to)||matches[0];
  if(!client)return;
  inheritedContext=inherited;
  context=missingOnly&&!inherited.matchesComparison?unrestricted:inherited;
  opener=target;
  customer=id;
  $(`profileName`).textContent=client.customerName;
  from.value=inherited.from||`${latest.slice(0,4)}-01-01`;
  to.value=inherited.to||latest;
  const candidate=from.value.slice(0,4);
  year=years.has(candidate)?candidate:latest.slice(0,4);
  yearPicker.value=year;
  $(`profileArea`).textContent=[...new Set(rows.filter(row=>row.customer===id&&context.matchesArea(row)&&row.date>=from.value&&row.date<=to.value).map(row=>row.area))].join(`, `);
  const {start,end,month}=SalesYears.bounds(years,year);
  profilePeriod=to.value!==end?`custom`:from.value===month?`month`:from.value===start?`year`:`custom`;
  dialog.showModal();
  document.body.classList.add(`profile-open`);
  render();
  $(`profileClose`).focus();
 });
 $(`profileClose`).onclick=()=>dialog.close();
 dialog.addEventListener(`close`,()=>{document.body.classList.remove(`profile-open`);if(chart){chart.destroy();chart=null}opener?.focus()});
 dialog.addEventListener(`click`,event=>{if(event.target===dialog)dialog.close()});
 from.onchange=to.onchange=()=>{
  profilePeriod=`custom`;
  const chosen=from.value.slice(0,4);
  if(years.has(chosen)&&year!==chosen){year=chosen;yearPicker.value=chosen;clearMonthFilter()}
  render();
 };
 $(`profileYear`).onclick=()=>selectPeriod(`year`);
 $(`profileMonth`).onclick=()=>selectPeriod(`month`);
 $(`profilePrev`).onclick=()=>{page--;renderTable()};$(`profileNext`).onclick=()=>{page++;renderTable()};
 if(otherDetails){
  $(`profileOtherPrev`).onclick=()=>{otherPage--;renderOtherTable()};
  $(`profileOtherNext`).onclick=()=>{otherPage++;renderOtherTable()};
 }
}};
})();
