(async()=>{
const pharma=await import(`./pharma-loader.js?v=24`).catch(()=>null);
pharma?.startLoader(document.getElementById(`loading`));
const $=id=>document.getElementById(id),S=Sales,fmt=n=>new Intl.NumberFormat(`en-US`,{maximumFractionDigits:0}).format(n),dateLabel=d=>new Date(`${d}T00:00:00Z`).toLocaleDateString(`en-GB`,{timeZone:`UTC`});
const pageRole=document.body.dataset.pageRole||`rep`;const supervisor=pageRole===`supervisor`,businessUnit=[`chronic`,`anti-infective`].includes(pageRole),countryManager=pageRole===`country-manager`,commercialManager=pageRole===`commercial-manager`,peopleManager=countryManager||commercialManager,leadership=supervisor||businessUnit||peopleManager;
const dimensions={...(countryManager?{businessUnit:`Business unit`,supervisor:`Supervisor`,team:`Team`,rep:`Medical representative`}:{}),...(leadership&&!commercialManager?{rep:`Medical representative`}:{}),...(peopleManager?{salesman:`Salesman`}:{}),...(businessUnit?{supervisor:`Supervisor`}:{}),month:`Month`,...(commercialManager?{}:{team:`Team`}),area:`Area`,customer:`Customer`,group:`Product group`,item:`Item`};
let personnelKey=commercialManager?`salesman`:`rep`,salesmanAvailable=false;
const salesmanLabel=value=>value||`Unassigned`;
const filterTitle=(key,value,row)=>key===`salesman`?salesmanLabel(value):key===`customer`?(row?.customerName||value):String(value??``);
const filters=Object.fromEntries(Object.keys(dimensions).map(k=>[k,new Set()]));
const reducedLoaderMotion=matchMedia(`(prefers-reduced-motion: reduce)`).matches;
let rows=[],latest,selectedYear,period=`month`,page=1,charts={},targetRows=[],session,user,comparisonMode;
const years=new Map();
let archivesForRefresh=[],bonusView, afterLoad;
const unavailableYears=[];
const esc=s=>String(s??``).replace(/[&<>"']/g,c=>({[`&`]:`&amp;`,[`<`]:`&lt;`,[`>`]:`&gt;`,[`"`]:`&quot;`,[`'`]:`&#39;`})[c]);
function setPeriod(value){
 period=value;
 document.querySelectorAll(`[data-period]`).forEach(button=>{
  button.classList.toggle(`active`,button.dataset.period===value);
  const active=selectedYear===latest.slice(0,4);
  button.textContent=button.dataset.period===`month`?SalesYears.monthLabel(selectedYear,latest,years):(active?`Year to date`:`Full year`);
 });
 const {start,end,month}=SalesYears.bounds(years,selectedYear);
 $(`from`).value=value===`month`?month:start;
 $(`to`).value=end;
 render();
}
function mountPersonnelMode(){
 if(!peopleManager)return;
 const chart=$(`repPerformance`);
 if(commercialManager){
  chart.closest(`.panel`).querySelector(`h2`).textContent=`Salesman sales comparison`;
  for(const id of [`businessUnitPerformance`,`teamPerformance`]) $(id)?.closest(`.panel`)?.remove();
  return;
 }
 const label=document.createElement(`label`);
 label.className=`sales-comparison-picker`;
 label.append(document.createTextNode(`View performance by `));
 const select=document.createElement(`select`);
 select.id=`personnelMode`;
 select.setAttribute(`aria-label`,`View performance by`);
 select.add(new Option(`Medical representatives`,`rep`));
 const salesman=new Option(`Salesmen`,`salesman`);
 salesman.disabled=!salesmanAvailable;
 select.add(salesman);
 select.value=personnelKey;
 select.onchange=()=>{
  if(select.value===personnelKey||(select.value===`salesman`&&!salesmanAvailable))return;
  filters[personnelKey].clear();
  personnelKey=select.value;
  const active=document.querySelector(`#filters [data-key="salesman"], #filters [data-key="rep"]`);
  if(active)active.open=false;
  render();
 };
 label.append(select);
 $(`filters`).before(label);
 if(!salesmanAvailable){
  const note=document.createElement(`p`);
  note.className=`scope`;
  note.textContent=`Salesman data is not available for this sales year yet.`;
  label.after(note);
 }
}
function scoped(){return S.subset(rows,$(`from`).value,$(`to`).value,filters)}
function renderFilters(){const searches=new Map([...document.querySelectorAll(`#filters details`)].map(detail=>[detail.dataset.key,detail.querySelector(`input[type="search"]`)?.value||``]));const open=new Set([...document.querySelectorAll(`details[open]`)].map(e=>e.dataset.key));const host=$(`filters`);host.replaceChildren();const base=S.subset(rows,$(`from`).value,$(`to`).value);for(const [key,label] of Object.entries(dimensions)){
if(peopleManager&&[`rep`,`salesman`].includes(key)&&key!==personnelKey)continue;
if(key===`team`&&new Set(base.map(r=>r.team)).size<2&&!filters.team.size)continue;
// Keep active selections visible even when another filter has no matching rows.
const choices=new Map(base.filter(r=>S.match(r,filters,key)).map(r=>[r[key],filterTitle(key,r[key],r)]));
for(const value of filters[key])if(!choices.has(value))choices.set(value,filterTitle(key,value,key===`customer`?rows.find(r=>r.customer===value):undefined));
const options=[...choices.entries()].sort((a,b)=>a[1].localeCompare(b[1],`en`));
const detail=document.createElement(`details`);detail.className=`filter`;detail.dataset.key=key;detail.open=open.has(key);const summary=document.createElement(`summary`);summary.textContent=`${label}${filters[key].size?` (${filters[key].size})`:``}`;detail.append(summary);const box=document.createElement(`div`);box.className=`filter-box`;const search=document.createElement(`input`);search.type=`search`;search.value=searches.get(key)||``;search.placeholder=`Search ${label}`;search.setAttribute(`aria-label`,`Search ${label}`);box.append(search);const list=document.createElement(`div`);list.className=`options`;
for(const [value,title] of options){const labelEl=document.createElement(`label`),input=document.createElement(`input`);input.type=`checkbox`;input.checked=filters[key].has(value);input.addEventListener(`change`,()=>{if(input.checked)filters[key].add(value);else filters[key].delete(value);render()});labelEl.append(input,document.createTextNode(title));labelEl.dataset.search=title.toLocaleLowerCase();labelEl.hidden=!labelEl.dataset.search.includes(search.value.toLocaleLowerCase());list.append(labelEl)}
if(!options.length)list.textContent=`No options available.`;search.addEventListener(`input`,()=>{for(const labelEl of list.children)labelEl.hidden=!labelEl.dataset.search.includes(search.value.toLocaleLowerCase())});box.append(list);detail.append(box);host.append(detail)}
const chips=$(`chips`);chips.replaceChildren();for(const [key,values] of Object.entries(filters))for(const value of values){const b=document.createElement(`button`);const title=filterTitle(key,value,key===`customer`?rows.find(r=>r.customer===value):undefined);b.textContent=`${dimensions[key]}: ${title} ×`;b.onclick=()=>{values.delete(value);render()};chips.append(b)}}
function draw(id,type,labels,values,filterKey,rawLabels=labels,options={}){if(charts[id])charts[id].destroy();const horizontal=type===`bar`,mobile=matchMedia(`(max-width:680px)`).matches;const rank=horizontal?SalesPresentation.rankedBars(id,labels,mobile):null;if(rank)$(id).parentElement.style.height=`${rank.height}px`;charts[id]=new Chart($(id),{type,data:{labels,datasets:[{label:options.label??`Net sales`,formatValue:options.formatValue,formatDataLabel:options.formatDataLabel,data:values,borderColor:`#099999`,backgroundColor:horizontal?values.map((v,i)=>v<0?`#c97980`:[`#087f83`,`#099999`,`#28a8a5`,`#4ab8b0`][Math.min(i,3)]):context=>{const chart=context.chart,area=chart.chartArea;if(!area)return `#09999918`;const gradient=chart.ctx.createLinearGradient(0,area.top,0,area.bottom);gradient.addColorStop(0,`rgba(9,153,153,0.24)`);gradient.addColorStop(1,`rgba(9,153,153,0.015)`);return gradient},borderWidth:horizontal?0:2.5,borderRadius:horizontal?7:0,maxBarThickness:22,barPercentage:.65,categoryPercentage:.8,fill:!horizontal,cubicInterpolationMode:`monotone`,tension:.35,pointRadius:values.length>40?0:2,pointHoverRadius:5}]},options:{responsive:true,maintainAspectRatio:false,layout:{padding:{top:horizontal?16:65,right:horizontal?(options.formatDataLabel?120:90):18,left:horizontal?8:4,bottom:8}},indexAxis:horizontal?`y`:`x`,animation:matchMedia(`(prefers-reduced-motion: reduce)`).matches?false:{duration:650,easing:`easeOutQuart`},...(options.interaction?{interaction:options.interaction}:{}),plugins:{legend:{display:false},tooltip:options.tooltip??{rtl:false,titleFont:{size:mobile?14:16,weight:`700`},bodyFont:{size:mobile?13:15},padding:12,callbacks:{title:items=>rawLabels[items[0].dataIndex],label:ctx=>`Net sales: ${fmt(ctx.raw)}`}}},scales:{x:{beginAtZero:true,border:{display:false},grid:{display:!horizontal,color:`#edf2f3`},ticks:{color:`#70828e`,font:{family:`Almarai, Cairo, Arial`,size:mobile?12:14},padding:8,...(horizontal?{maxTicksLimit:7}:{autoSkip:false,minRotation:labels.length>12&&labels.some(label=>String(label).length>2)?65:0,maxRotation:labels.every(label=>String(label).length===2)?0:90,callback:function(value,index){const label=this.getLabelForValue(value);return mobile&&labels.length>18&&String(label).length===2?(index%2?[``,label]:[label,``]):label}})}},y:{beginAtZero:true,border:{display:false},grid:{display:!horizontal,color:`#edf2f3`},ticks:{color:`#526c7b`,font:{family:`Almarai, Cairo, Arial`,size:mobile?12:14},padding:8,autoSkip:!horizontal,callback:horizontal?function(v){return rank.ticks[v]??this.getLabelForValue(v)}:undefined}}},onClick:(event,elements)=>{if(filterKey&&elements.length){const val=charts[id].$keys[elements[0].index];queueMicrotask(()=>{filters[filterKey]=new Set([val]);render()})}}}});charts[id].$keys=rawLabels}
function renderTrend(data){
 const start=$(`from`).value,end=$(`to`).value;
 const daily=(Date.parse(end)-Date.parse(start))/86400000<=45;
 const singleMonth=start.slice(0,7)===end.slice(0,7);
 const key=daily?`date`:`month`;
 const dates=[];
 for(let date=new Date(`${start}T00:00:00Z`);S.iso(date)<=end;){
  dates.push(S.iso(date).slice(0,daily?10:7));
  if(daily)date.setUTCDate(date.getUTCDate()+1);
  else{date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+1);}
 }
 const labels=dates.map(value=>daily
  ?(singleMonth?value.slice(8,10):`${value.slice(8,10)}-${value.slice(5,7)}`)
  :`${value.slice(5,7)}-${value.slice(0,4)}`);
 const titles=dates.map(value=>daily?dateLabel(value):`${value.slice(5,7)}-${value.slice(0,4)}`);
 $(`trendMode`).textContent=daily?(singleMonth?`${start.slice(5,7)}-${start.slice(0,4)}`:`Daily`):`Monthly`;
 const totals=new Map(S.aggregate(data,key));
 draw(`trend`,`line`,labels,dates.map(date=>totals.get(date)??0),undefined,titles);
 PremiumTooltip.bind(charts.trend,{rows:data,key,keys:dates,titles,period:`${dateLabel(start)} — ${dateLabel(end)}`});
}

function renderCharts(data){if(countryManager){const byUnit=S.aggregate(data,`businessUnit`);draw(`businessUnitPerformance`,`bar`,byUnit.map(r=>r[0]),byUnit.map(r=>r[1]),`businessUnit`);}if(businessUnit||countryManager){const byTeam=S.aggregate(data,`team`);$(`teamPerformance`).parentElement.style.height=`${Math.max(260,byTeam.length*42+45)}px`;draw(`teamPerformance`,`bar`,byTeam.map(r=>r[0]),byTeam.map(r=>r[1]),`team`);}if(leadership){const people=S.aggregate(data,personnelKey),keys=people.map(r=>r[0]),labels=keys.map(k=>filterTitle(personnelKey,k));
$(`repPerformance`).closest(`.panel`).querySelector(`h2`).textContent=personnelKey===`salesman`?`Salesman sales comparison`:`Representative sales comparison`;
$(`repPerformance`).parentElement.style.height=`${Math.max(260,people.length*38+45)}px`;draw(`repPerformance`,`bar`,labels,people.map(r=>r[1]),personnelKey);charts.repPerformance.$keys=keys;}renderTrend(data);

const total=S.sum(data);
const share=new Intl.NumberFormat(`en-US`,{style:`percent`,maximumFractionDigits:1});
const formatDataLabel=total>0?value=>`${fmt(value)} (${share.format(value/total)})`:undefined;
const group=$(`productLevel`).querySelector(`[aria-pressed="true"]`).dataset.level;for(const [id,key] of [[`products`,group],[`areas`,`area`],[`clients`,`customer`]]){const aggregated=S.aggregate(data,key).slice(0,10);const keys=aggregated.map(x=>x[0]),labels=keys.map(k=>key===`customer`?rows.find(r=>r.customer===k)?.customerName||k:k);draw(id,`bar`,labels,aggregated.map(x=>x[1]),key,labels,{formatDataLabel:id===`clients`?undefined:formatDataLabel});charts[id].$keys=keys}
const tooltipPeriod=`${dateLabel($(`from`).value)} — ${dateLabel($(`to`).value)}`;
for(const [id,key] of [[`products`,group],[`areas`,`area`],[`clients`,`customer`],...(leadership?[[`repPerformance`,personnelKey]]:[]),...(businessUnit||countryManager?[[`teamPerformance`,`team`]]:[]),...(countryManager?[[`businessUnitPerformance`,`businessUnit`]]:[])])PremiumTooltip.bind(charts[id],{rows:data,key,keys:charts[id].$keys,titles:charts[id].data.labels,period:tooltipPeriod});
}
function renderTargets(){const host=$(`targets`);host.hidden=true;if(personnelKey===`salesman`||!targetRows.length)return;const from=$(`from`).value,to=$(`to`).value;const selectedMonths=new Set();for(let d=new Date(`${from.slice(0,7)}-01T00:00:00Z`);S.iso(d)<=to;d.setUTCMonth(d.getUTCMonth()+1)){const month=S.iso(d).slice(0,7);if(!filters.month.size||filters.month.has(month))selectedMonths.add(month)}
const {area,customer,month,...targetFilters}=filters;
const targetKey=(rep,item)=>JSON.stringify([rep,item]);
const portfolio=new Set(rows.filter(row=>S.match(row,targetFilters)).map(row=>targetKey(row.rep,row.item)));
const selected=targetRows.filter(target=>selectedMonths.has(target.month)&&portfolio.has(targetKey(target.rep,target.item)));
if(!selected.length)return;
const keys=new Set(selected.map(target=>JSON.stringify([target.rep,target.month,target.item])));
const actual=rows.filter(row=>S.match(row,targetFilters)&&keys.has(JSON.stringify([row.rep,row.month,row.item])));
const cards=$(`targetCards`);cards.innerHTML=``;for(const [title,key] of [[`Value`,`value`],[`Units`,`units`]]){if(key===`units`&&new Set(selected.map(t=>t.item)).size!==1){const card=document.createElement(`article`);card.innerHTML=`<span>Target Units</span><p class="sku-selection-note">Please select one SKU</p>`;cards.append(card);continue}const target=S.sum(selected,key),value=S.sum(actual,key),remaining=Math.max(0,target-value),over=Math.max(0,value-target),percent=target>0?value/target*100:null;const card=document.createElement(`article`);card.innerHTML=`<span>Target ${title}</span><strong>${fmt(target)}</strong><p>Actual: ${fmt(value)}</p><p>${over>0?`Above target: ${fmt(over)}`:`Remaining: ${fmt(remaining)}`}</p><p>Achievement: ${percent===null?`—`:`${fmt(percent)}%`}</p><meter min="0" max="100" value="${Math.max(0,Math.min(100,percent||0))}" aria-label="Achievement ${title}"></meter>`;cards.append(card)}host.hidden=false}
function renderTable(data){const total=Math.max(1,Math.ceil(data.length/25));page=Math.min(page,total);$(`rowCount`).textContent=`${fmt(data.length)} transactions`;$(`empty`).hidden=data.length>0;$(`rows`).innerHTML=data.slice((page-1)*25,page*25).map(r=>{const values=[dateLabel(r.date),r.area,r.customerName,r.item,fmt(r.value),fmt(r.units),...(supervisor?[r.bonus==null?`—`:fmt(r.bonus)]:businessUnit?[BonusView.percent({bonus:r.bonus??null,units:r.units})]:[]),r.group];const labels=[`Date`,`Area`,`Customer`,`Item`,`Net sales`,`Units`,...(supervisor?[`Bonus`]:businessUnit?[`Bonus %`]:[]),`Product group`];if(businessUnit){values.push(values.splice(4,1)[0]);labels.splice(4,1);labels.push(`Net Sales`)}return `<tr>${values.map((v,i)=>`<td data-label="${labels[i]}" class="${((labels[i]===`Net Sales`||labels[i]===`Net sales`)&&r.value<0)||(labels[i]===`Units`&&r.units<0)||(labels[i]===`Bonus`&&r.bonus<0)?`negative`:``}">${i===2?`<button type="button" class="customer-link" data-profile-customer="${esc(r.customer)}">${esc(v)}</button>${leadership?`<small style="display:block;color:#70828e">${esc(filterTitle(personnelKey,r[personnelKey]))}</small>`:``}`:esc(v)}</td>`).join(``)}</tr>`}).join(``);$(`pageLabel`).textContent=`${page} / ${total}`;$(`prev`).disabled=page===1;$(`next`).disabled=page>=total}
let current=[];
function render(reset=true){SalesYears.updatePeriod($(`salesView`).querySelector(`.toolbar`),$(`from`).value,$(`to`).value);if(!$(`from`).value||!$(`to`).value||$(`from`).value>$(`to`).value){$(`periodLabel`).textContent=`Select a valid range: start date must precede end date.`;$(`from`).setCustomValidity(`Start date must precede end date.`);$(`from`).reportValidity();return}$(`from`).setCustomValidity(``);if(reset)page=1;current=scoped().sort((a,b)=>b.date.localeCompare(a.date));const m=S.metrics(current);KpiCounter.set(`net`,m.net);if(filters.item.size===1||new Set(current.map(r=>r.item)).size===1)KpiCounter.set(`units`,m.units);else KpiCounter.text(`units`,`Please select one SKU`);KpiCounter.set(`customers`,m.customers);KpiCounter.set(`items`,m.items);$(`periodLabel`).textContent=`${dateLabel($(`from`).value)} — ${dateLabel($(`to`).value)}`;
const start=$(`from`).value,end=$(`to`).value;
const day=86400000,span=Date.parse(end)-Date.parse(start)+day;
const annual=comparisonMode?.value===`annual`;
const monthOffset=annual||period===`year`?-12:-1;
const custom=!annual&&period===`custom`;
const previousFrom=custom?S.iso(Date.parse(start)-span):S.shiftMonth(start,monthOffset);
const previousTo=custom?S.iso(Date.parse(start)-day):S.shiftMonth(end,monthOffset);
const {month:months,...comparisonFilters}=filters;
const previous=S.sum(S.subset(rows,previousFrom,previousTo,comparisonFilters).filter(row=>{
 if(!months.size)return true;
 const currentMonth=custom?S.iso(Date.parse(row.date)+span).slice(0,7):S.shiftMonth(`${row.month}-01`,-monthOffset).slice(0,7);
 return months.has(currentMonth);
})),coverage=[...years.entries()].sort(([a],[b])=>a.localeCompare(b)).reduce((next,[year,{earliest,end}])=>{
 if(next>previousTo||end<next||next.slice(0,4)!==year||earliest>next)return next;
 return S.iso(Date.parse(end)+day);
},previousFrom)>previousTo;$(`comparison`).className=``;if(!coverage){$(`comparison`).textContent=`Comparison unavailable for these dates.`}else if(previous<=0){$(`comparison`).textContent=`Change vs. ${annual?`same period last year`:`previous period`}: ${fmt(m.net-previous)}`}else{const change=(m.net-previous)/previous*100;$(`comparison`).textContent=`${change>=0?`+`:``}${fmt(change)}% vs. ${annual?`same period last year`:`previous period`}`;$(`comparison`).className=change>=0?`positive`:`negative`}$(`comparisonRange`).textContent=`${dateLabel(previousFrom)} — ${dateLabel(previousTo)}`;renderFilters();renderCharts(current);renderTargets();renderTable(current);bonusView?.render(current,{singleItem:filters.item.size===1})}
try{
if(typeof Chart===`undefined`)throw Error(`Unable to load page components. Check your connection and try again.`);
const {loadEmployee,route,logout,monitorEmployee,startEmployeeAnnouncements}=await import(`./source.js?v=20261213-commercial-role`);
const preview=await loadEmployee(pageRole,p=>{if(p.phase===`account`){pharma?.setLoaderStatus(`Verifying access permissions`,`init`);if(!pharma)$(`loadText`).textContent=`Preparing your sales dashboard`;}else{const progress=Number.isFinite(p.done)&&Number.isFinite(p.total)&&p.total>0?100*p.done/p.total:null;pharma?.setLoaderStatus(`Synchronizing sales intelligence`,`sync`,progress);if(!pharma)$(`loadText`).textContent=`Synchronizing sales intelligence`;}});
pharma?.setLoaderStatus(`Preparing your workspace`,`prepare`);
user=preview.user;const accounts=preview.accounts,active=preview.active,latestRevision=preview.available[0]?.revision;
const {salesUploadLabel}=await import(`../firebase-admin/sales-upload-time.mjs?v=3`);
const uploadLabel=salesUploadLabel(active.sourceUploadedAt,active.year);
afterLoad=()=>startEmployeeAnnouncements(user,latestRevision);
salesmanAvailable=active.salesmanAvailable===true;
if(active.rows.length===0&&active.opportunityRows.length===0){
 const dashboard=$(`dashboard`);dashboard.replaceChildren();
 const header=document.createElement(`header`),title=document.createElement(`div`),label=document.createElement(`small`),name=document.createElement(`h1`),signout=document.createElement(`button`);
 label.textContent=`DAD SALES`;name.textContent=user.name;const stamp=document.createElement(`small`);stamp.textContent=uploadLabel;title.append(label,name,stamp);signout.id=`logout`;signout.type=`button`;signout.textContent=`Sign out`;signout.onclick=()=>void logout();header.append(title,signout);
 const panel=document.createElement(`section`);panel.className=`panel`;panel.style.marginTop=`24px`;
 const heading=document.createElement(`h2`),note=document.createElement(`p`);heading.textContent=`Your account is ready`;note.textContent=`No sales data is assigned to your account for ${active.year} yet. Your dashboard will become available when sales are published.`;if(commercialManager&&!salesmanAvailable)note.textContent=`Salesman data is not available for ${active.year} yet. The dashboard will become available after a file with the Salesman column is published.`;panel.append(heading,note);
 if(preview.available.length>1){const select=document.createElement(`select`);select.setAttribute(`aria-label`,`Sales year`);for(const item of preview.available)select.add(new Option(item.year,item.year));select.value=active.year;select.onchange=()=>{pharma?.markNavigation(`filter`);location.assign(route(user,select.value))};panel.append(select);}
 dashboard.append(header,panel);dashboard.hidden=false;monitorEmployee(user,active.year,active.revision,latestRevision);
 return;
}
latest=active.latest;selectedYear=active.year;const datasets=[active];years.set(selectedYear,{earliest:active.earliest,end:latest});
const {hierarchyLabels}=await import(`../firebase-admin/hierarchy.js?v=1`);
const labels=hierarchyLabels(active.hierarchy,user);
const labelRow=row=>({...row,...(peopleManager&&salesmanAvailable?{salesman:typeof row.salesman===`string`?row.salesman.trim():``}:{}),businessUnit:commercialManager?``:labels.businessUnit.get(row.team)||`Team: ${row.team}`,supervisor:commercialManager?``:labels.supervisor.get(row.team)||row.team});
rows=datasets.flatMap(dataset=>dataset.rows.map(labelRow));

const yearPicker=SalesYears.picker($(`salesView`).querySelector(`.toolbar`),years,selectedYear,year=>{if(year!==selectedYear){pharma?.markNavigation(`filter`);location.assign(route(user,year))}});
for(const entry of preview.available)if(entry.year!==selectedYear)yearPicker.add(new Option(entry.year,entry.year));
const availableYears=[...yearPicker.options].sort((a,b)=>b.value.localeCompare(a.value));yearPicker.replaceChildren(...availableYears);yearPicker.value=selectedYear;
const comparisonLabel=document.createElement(`label`);
comparisonLabel.className=`sales-comparison-picker`;
comparisonMode=document.createElement(`select`);
comparisonMode.setAttribute(`aria-label`, `Compare net sales with`);
comparisonMode.add(new Option(`Previous period`,`previous`));
comparisonMode.add(new Option(`Same period last year`,`annual`));
comparisonMode.onchange=()=>render();
comparisonLabel.append(comparisonMode);
$(`comparisonRange`).after(comparisonLabel);

$(`repName`).textContent=businessUnit||peopleManager?user.name:supervisor?`${user.name} · ${user.team.startsWith("__territory_")?(user.teams.some(t=>t.startsWith("territory:v1:team:"))?`Multi-team Supervisor`:`Territory Supervisor`):user.team}`:`Welcome ${user.name}`;$(`updated`).textContent=`${uploadLabel}${unavailableYears.length?` · Archive unavailable: ${unavailableYears.join(`, `)}`:``}`;

mountPersonnelMode();
Chart.defaults.font.family=`Almarai, Cairo, Arial, sans-serif`;Chart.defaults.color=`#526c7b`;Chart.defaults.font.size=14;
document.querySelectorAll(`[data-period]`).forEach(b=>b.onclick=()=>setPeriod(b.dataset.period));for(const id of [`from`,`to`])$(id).onchange=()=>{period=`custom`;const year=$(`from`).value.slice(0,4);if(years.has(year)){selectedYear=year;yearPicker.value=year}document.querySelectorAll(`[data-period]`).forEach(b=>b.classList.toggle(`active`,b.dataset.period===period));render()};$(`clear`).onclick=()=>{for(const key of Object.keys(filters))filters[key].clear();render()};const productLevels=$(`productLevel`).querySelectorAll(`button`);
for(const button of productLevels)button.onclick=()=>{
 if(button.getAttribute(`aria-pressed`)===`true`)return;
 for(const option of productLevels)option.setAttribute(`aria-pressed`,String(option===button));
 renderCharts(current);
};
$(`prev`).onclick=()=>{page--;renderTable(current)};$(`next`).onclick=()=>{page++;renderTable(current)};document.addEventListener(`click`,e=>{for(const detail of document.querySelectorAll(`details[open]`))if(!detail.contains(e.target))detail.open=false});document.addEventListener(`keydown`,e=>{if(e.key===`Escape`)for(const detail of document.querySelectorAll(`details[open]`))detail.open=false});$(`logout`).onclick=()=>void logout();
const chronicTeams=new Set([`cardio 1`,`cardio 2`,`cardio 3`,`cardio 4`]);
const isChronicRow=row=>chronicTeams.has(row.team.toLowerCase().replace(/\s+/g,` `));
const chronicComparison=pageRole===`chronic`||(pageRole===`rep`&&(active.rows.length?active.rows:rows).some(isChronicRow));
const opportunityRows=datasets.flatMap(dataset=>dataset.opportunityRows.map(labelRow));
const comparisonRows=chronicComparison?opportunityRows.filter(isChronicRow):opportunityRows;
const customerViewRows=chronicComparison?rows.filter(isChronicRow):rows;
if(leadership)bonusView=BonusView.init({includeValue:businessUnit});
window.DadOldLayout?.mount({rows,years,year:selectedYear,showSalesman:commercialManager,
 availableYears:availableYears.map(option=>option.value),
 changeYear:year=>{pharma?.markNavigation(`filter`);const url=new URL(route(user,year),location.href);url.searchParams.set(`_dad_view`,`old-layout`);location.assign(url);}
});
if(peopleManager)window.DadCustomerItems?.mount({user,rows,year:selectedYear,latest,uploadLabel,salesmanAvailable,
 availableYears:availableYears.map(option=>option.value),
 changeYear:year=>{pharma?.markNavigation(`filter`);const url=new URL(route(user,year),location.href);url.searchParams.set(`_dad_view`,`customer-items`);location.assign(url);}
});
const opportunityProfileContext=window.SalesOpportunities.init({rows:comparisonRows,ownRows:customerViewRows,latest,years,chronicComparison,comparisonReady:!supervisor||!user.team.startsWith("__territory_")?null:new Set(datasets.filter(x=>x.opportunityComparison===1).map(x=>x.year)),showBonus:businessUnit,personKey:commercialManager?`salesman`:`rep`});
window.CustomerProfiles.init({
 rows:comparisonRows, ownRows:customerViewRows, latest, years, chronicComparison, bonusView:leadership?BonusView:null, tableMetrics:businessUnit, missingOnly:businessUnit||peopleManager,scopeLabel:commercialManager?`Commercial total`:undefined,
 getContext(target) {
  if(target.closest(`#opportunities`))return opportunityProfileContext(target.dataset.profileCustomer);
  const selected=Object.fromEntries(Object.entries(filters).map(([key,values])=>[key,new Set(values)]));
  const {month,item,group,...portfolioFilters}=selected;
  return {
   from:$(`from`).value,to:$(`to`).value,months:month,
   matchesPortfolio:row=>S.match(row,portfolioFilters),
   matchesItem:row=>(!item.size||item.has(row.item))&&(!group.size||group.has(row.group)),
   matchesArea:row=>!selected.area.size||selected.area.has(row.area)
  };
 }
});$(`dashboard`).hidden=false;setPeriod(`month`);monitorEmployee(user,active.year,active.revision,latestRevision);
}catch(error){$(`dashboard`).hidden=true;$(`error`).hidden=false;$(`errorText`).textContent=error.message||`Please try again.`}
finally{
 await new Promise(resolve=>requestAnimationFrame(resolve));
 if(pharma){await pharma.finishLoader({ready:!$(`dashboard`).hidden});}else{
  $(`loading`).classList.add(`out`);
  await new Promise(resolve=>setTimeout(resolve,reducedLoaderMotion?0:350));
  $(`loading`).hidden=true;
 }
 if (!$(`dashboard`).hidden) afterLoad?.();
}
})();
