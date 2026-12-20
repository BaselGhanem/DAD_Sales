(() => {
const $=id=>document.getElementById(id),S=Sales,n=n=>new Intl.NumberFormat(`en-US`,{maximumFractionDigits:0}).format(n),escape=s=>String(s??``).replace(/[&<>"']/g,c=>({[`&`]:`&amp;`,[`<`]:`&lt;`,[`>`]:`&gt;`,[`"`]:`&quot;`,[`'`]:`&#39;`})[c]);
function territoryScope(ownRows,teams,reps){const scoped=ownRows.filter(r=>(!teams.size||teams.has(r.team))&&(!reps.size||reps.has(r.rep)));return {ownRows:scoped,items:[...new Set(scoped.map(r=>r.item))],areas:new Set(scoped.map(r=>r.area))};}
// Bonus covers exactly the same transactions as the purchase value on each row.
function addBonus(total,row){
 total.units+=row.units;
 total.bonus=total.bonus===null||!Number.isFinite(row.bonus)?null:total.bonus+row.bonus;
}
function compute(rows,owned,selected,areas,from,to,withBonus=false){
 const wanted=new Set(selected.length?selected:owned),customers=new Map();
 for(const r of rows){if(r.date<from||r.date>to||(areas.size&&!areas.has(r.area)))continue;let c=customers.get(r.customer);if(!c){c={customer:r.customer,name:r.customerName,areas:new Set(),last:``,otherValue:0,otherItems:new Map(),target:new Map()};if(withBonus)c.bonusTotal={units:0,bonus:0};customers.set(r.customer,c)}c.areas.add(r.area);
 if(wanted.has(r.item))c.target.set(r.item,(c.target.get(r.item)||0)+r.units);
 // Other products are the complement of the selected item scope.
 if(!wanted.has(r.item)){c.otherValue+=r.value;if(withBonus)addBonus(c.bonusTotal,r);c.otherItems.set(r.item,(c.otherItems.get(r.item)||0)+r.units);if(r.units>0&&r.date>c.last)c.last=r.date}
 }
 return [...customers.values()].filter(c=>c.otherValue>0&&[...c.otherItems.values()].some(units=>units>0)&&[...c.target.values()].every(units=>units<=0)).sort((a,b)=>b.otherValue-a.otherValue);
}

function priorities(rows,owned,selected,areas,from,to,withBonus=false){
 const wanted=selected.length?selected:owned,clients=new Map();
 for(const r of rows){if(r.date<from||r.date>to||(areas.size&&!areas.has(r.area)))continue;
 let c=clients.get(r.customer);if(!c){c={customer:r.customer,name:r.customerName,areas:new Set(),last:``,companyNet:0,units:new Map()};if(withBonus)c.bonusTotal={units:0,bonus:0};clients.set(r.customer,c)}
 c.areas.add(r.area);c.companyNet+=r.value;if(withBonus)addBonus(c.bonusTotal,r);c.units.set(r.item,(c.units.get(r.item)||0)+r.units);if(r.units>0&&r.value>0&&r.date>c.last)c.last=r.date;
 }
 return [...clients.values()].map(c=>({...c,missing:wanted.filter(item=>(c.units.get(item)||0)<=0)})).filter(c=>c.companyNet>0&&c.missing.length>0).sort((a,b)=>b.companyNet-a.companyNet||b.missing.length-a.missing.length||a.name.localeCompare(b.name,`en`));
}
const normalizeSearch=value=>String(value??``).trim().toLocaleLowerCase().normalize(`NFC`);
const chronicTeam=team=>team===`__comparison_chronic__`||/^cardio [1-4]$/.test(String(team??``).trim().toLowerCase().replace(/\s+/g,` `));
function matchesFacets(row,facets,except){
 return Object.entries(facets).every(([key,values])=>key===except||!values.size||values.has(row[key]));
}
function facetOptions(rows,facets,key){
 return [...new Set(rows.filter(row=>matchesFacets(row,facets,key)).map(row=>row[key]).filter(Boolean))];
}
function filterCustomers(customers,{query=``,low=0,high=Infinity,minMissing=1,priorityMode=false}={}){
 const search=normalizeSearch(query);
 return customers.filter(c=>{
  const value=priorityMode?c.companyNet:c.otherValue;
  return (!search||normalizeSearch(c.name).includes(search)||normalizeSearch(c.customer).includes(search))&&value>=low&&value<=high&&(!priorityMode||c.missing.length>=minMissing);
 });
}
function coverageSummary(rows,selected,areas,from,to,filters={}){
 const wanted=new Set(selected),customers=new Map();
 if(!wanted.size)return {total:0,covered:0,eligible:new Set()};
 for(const row of rows){
  if(row.date<from||row.date>to||(areas.size&&!areas.has(row.area))||!row.customer)continue;
  let c=customers.get(row.customer);
  if(!c){c={customer:row.customer,name:row.customerName,companyNet:0,otherValue:0,items:new Map()};customers.set(row.customer,c)}
  c.companyNet+=row.value;
  if(wanted.has(row.item))c.items.set(row.item,(c.items.get(row.item)||0)+row.units);
  else c.otherValue+=row.value;
 }
 const eligible=new Set(); let covered=0;
 const search=normalizeSearch(filters.query),{low=-Infinity,high=Infinity,priorityMode=false,minMissing=1}=filters;
 for(const c of customers.values()){
  const value=priorityMode?c.companyNet:c.otherValue;
  if(c.companyNet < -1e-8 || value<low || value>high || (search&&!normalizeSearch(c.name).includes(search)&&!normalizeSearch(c.customer).includes(search)))continue;
  let bought=0;
  for(const units of c.items.values())if(units>0)bought++;
  if(priorityMode&&wanted.size-bought<minMissing)continue;
  eligible.add(c.customer);if(bought>0)covered++;
 }
 return {total:eligible.size,covered,eligible};
}
window.OpportunityMath={compute,priorities,territoryScope,matchesFacets,facetOptions,filterCustomers,coverageSummary};
window.SalesOpportunities={init({rows,ownRows,latest,years,chronicComparison=false,showBonus=false,comparisonReady=null,personKey=`rep`}){
 let profileContext;
 const oppCard=$(`oppCount`).parentElement, kpis=oppCard.parentElement;
 kpis.classList.add(`opportunity-kpis`);
 const totalCard=document.createElement(`article`),totalLabel=document.createElement(`span`),totalNumber=document.createElement(`strong`);
 totalLabel.textContent=`Total pharmacies`;
 totalNumber.id=`oppTotalPharmacies`;totalNumber.textContent=`—`;
 totalCard.title=`Unique pharmacies matching the filters, excluding negative net purchases.`;
 totalCard.append(totalLabel,totalNumber);kpis.insertBefore(totalCard,oppCard);
 const coverage=document.createElement(`small`);
 coverage.className=`opp-coverage`;coverage.id=`oppCoverage`;coverage.textContent=`Coverage —`;
 oppCard.append(coverage);
 const percent=new Intl.NumberFormat(`en-US`,{style:`percent`,maximumFractionDigits:1});
 let year=latest.slice(0,4);
 let restrictedComparison=chronicComparison;
 const isCommercial=personKey===`salesman`;
 if(isCommercial){
  for(const id of [`oppUnitPicker`,`oppSupervisorPicker`,`oppTeamPicker`]){
   const picker=$(id);if(picker)picker.closest(`.opp-field`).style.display=`none`;
  }
  $(`oppRepPicker`).closest(`.opp-field`).querySelector(`.opp-label`).textContent=`Salesman`;
  const search=$(`oppRepSearch`);
  search.placeholder=`Search salesman`;search.setAttribute(`aria-label`,`Search salesman`);
 }
 const purchaseScope=()=>restrictedComparison?`Chronic`:isCommercial?`commercial`:`company`;
 const lastPurchaseLabel=()=>`Last ${purchaseScope()} purchase`;
 const netPurchasesLabel=()=>`Net ${purchaseScope()} purchases`;
 const owned=[...new Set(ownRows.map(r=>r.item))].sort((a,b)=>a.localeCompare(b)),allAreas=[...new Set(ownRows.map(r=>r.area))].sort((a,b)=>a.localeCompare(b,`en`));let availableAreas=new Set(allAreas),selectedUnits=new Set(),selectedSupervisors=new Set(),selectedTeams=new Set(),selectedReps=new Set(),allowedItems=new Set(owned),priorityMode=false,areas=new Set(),selectedItems=new Set(),periodMode=`year`,page=1,current=[];const from=$(`oppFrom`),to=$(`oppTo`),item=$(`oppItem`);
 const group=$(`oppGroup`),query=$(`oppCustomerSearch`),minValue=$(`oppMinValue`),maxValue=$(`oppMaxValue`),minMissing=$(`oppMinMissing`);
 for(const value of [...new Set(ownRows.map(r=>r.group))].sort((a,b)=>a.localeCompare(b)))group.add(new Option(value,value));
 for(const value of owned)item.add(new Option(value,value));
 const itemOptions=$(`oppItemOptions`);
 for(const value of [``,...owned]){const label=document.createElement(`label`),box=document.createElement(`input`);box.type=`checkbox`;box.value=value;box.checked=!value;box.onchange=()=>{if(!value)selectedItems.clear();else if(box.checked)selectedItems.add(value);else selectedItems.delete(value);render()};const title=value||`All my items`;label.dataset.search=title.toLocaleLowerCase();label.append(box,document.createTextNode(title));itemOptions.append(label)}
 $(`oppItemSearch`).oninput=e=>{for(const label of itemOptions.children)label.hidden=!label.dataset.search.includes(normalizeSearch(e.target.value))||(!!label.querySelector(`input`).value&&!allowedItems.has(label.querySelector(`input`).value)&&!selectedItems.has(label.querySelector(`input`).value))};

 from.value=`${latest.slice(0,4)}-01-01`;to.value=latest;

 function picker(prefix,values,selected,allLabel){
  const host=$(`${prefix}Options`),search=$(`${prefix}Search`);host.replaceChildren();
  $(`${prefix}Title`).textContent=selected.size===1?[...selected][0]:selected.size?`${selected.size} selected`:allLabel;
  for(const value of [...new Set([...values,...selected])].sort((a,b)=>a.localeCompare(b))){const label=document.createElement(`label`),box=document.createElement(`input`);box.type=`checkbox`;box.value=value;box.checked=selected.has(value);label.dataset.search=normalizeSearch(value);label.hidden=!label.dataset.search.includes(normalizeSearch(search.value));box.onchange=()=>{box.checked?selected.add(value):selected.delete(value);render();for(const input of host.querySelectorAll(`input`))if(input.value===value)input.focus({preventScroll:true})};label.append(box,document.createTextNode(value));host.append(label)}
  if(!host.children.length)host.textContent=`No options available.`;
  search.oninput=()=>{for(const label of host.children)label.hidden=!label.dataset.search.includes(normalizeSearch(search.value))};
 }
 const options=$(`oppAreas`);for(const value of allAreas){const label=document.createElement(`label`),box=document.createElement(`input`);box.type=`checkbox`;box.onchange=()=>{box.checked?areas.add(value):areas.delete(value);render()};label.append(box,document.createTextNode(value));label.dataset.search=value;options.append(label)}
 function paintAreas(){for(const label of options.children){const name=label.dataset.search;label.hidden=(!availableAreas.has(name)&&!areas.has(name))||!normalizeSearch(name).includes(normalizeSearch($(`oppAreaSearch`).value));label.querySelector(`input`).checked=areas.has(name)}}
 $(`oppAreaSearch`).oninput=paintAreas;
 function table(){const pages=Math.max(1,Math.ceil(current.length/25));page=Math.min(page,pages);$(`oppRows`).innerHTML=current.slice((page-1)*25,page*25).map(c=>{const values=priorityMode?[c.name,[...c.areas].join(`, `),c.last?c.last.split(`-`).reverse().join(`/`):`—`,n(c.companyNet),c.missing.join(`, `)]:[c.name,[...c.areas].join(`, `),c.last?c.last.split(`-`).reverse().join(`/`):`—`,n(c.otherValue),n([...c.otherItems.values()].filter(v=>v>0).length)];const labels=priorityMode?[`Customer`,`Area`,lastPurchaseLabel(),netPurchasesLabel(),`Your items to follow up`]:[`Customer`,`Area`,`Last purchase of other items`,`Net purchases of other items`,`Other items purchased`];if(showBonus){const net=values.splice(3,1)[0];labels.splice(3,1);values.push(BonusView.percent(c.bonusTotal),net);labels.push(`Bonus %`,`Net Sales`)}return `<tr>${values.map((v,i)=>`<td data-label="${labels[i]}">${i===0?`<button type="button" class="customer-link" data-profile-customer="${escape(c.customer)}">${escape(v)}</button>`:escape(v)}</td>`).join(``)}</tr>`}).join(``);$(`oppPage`).textContent=`${page} / ${pages}`;$(`oppPrev`).disabled=page<=1;$(`oppNext`).disabled=page>=pages}
 const portfolio=()=>ownRows.filter(row=>row.month.slice(0,4)>=from.value.slice(0,4)&&row.month.slice(0,4)<=to.value.slice(0,4));
 function render(){page=1;
  const invalidDates=!from.value||!to.value||from.value>to.value;
  SalesYears.updatePeriod($(`opportunities`).querySelector(`.toolbar`),from.value,to.value);
  $(`oppMonth`).textContent=SalesYears.monthLabel(year,latest,years);
  $(`oppYear`).textContent=year===latest.slice(0,4)?`Year to date`:`Full year`;
  for(const [id,mode] of [[`oppMonth`,`month`],[`oppYear`,`year`]]){$(id).classList.toggle(`active`,periodMode===mode);$(id).setAttribute(`aria-pressed`,`${periodMode===mode}`)}
 const base=invalidDates?[]:portfolio(),selectedGroup=group.value;
 const facets={businessUnit:selectedUnits,supervisor:selectedSupervisors,team:selectedTeams,[personKey]:selectedReps,area:areas,group:new Set(selectedGroup?[selectedGroup]:[]),item:selectedItems};
 if($(`oppUnitPicker`)){
  picker(`oppUnit`,facetOptions(base,facets,`businessUnit`),selectedUnits,`All business units`);
  picker(`oppSupervisor`,facetOptions(base,facets,`supervisor`),selectedSupervisors,`All supervisors`);
 }
 picker(`oppTeam`,facetOptions(base,facets,`team`),selectedTeams,`All teams`);
 picker(`oppRep`,facetOptions(base,facets,personKey),selectedReps,isCommercial?`All salesmen`:`All representatives`);
 availableAreas=new Set(facetOptions(base,facets,`area`));paintAreas();
 group.replaceChildren(new Option(`All groups`,``));for(const value of [...new Set([...facetOptions(base,facets,`group`),...(selectedGroup?[selectedGroup]:[])])].sort())group.add(new Option(value,value));group.value=selectedGroup;
 // Options cascade; the comparison still uses the selected portfolio across the
 // chosen years. Area and date limit customer purchases, not historical product ownership.
 const ownership={businessUnit:selectedUnits,supervisor:selectedSupervisors,team:selectedTeams,[personKey]:selectedReps};
 const territory=territoryScope(base.filter(row=>matchesFacets(row,ownership)),new Set(),new Set()),scopedOwn=territory.ownRows;
 const scopeItems=[...new Set(scopedOwn.filter(r=>!selectedGroup||r.group===selectedGroup).map(r=>r.item))];
 allowedItems=new Set(facetOptions(base,facets,`item`));
 restrictedComparison=chronicComparison||(!isCommercial&&selectedReps.size===1&&base.some(r=>selectedReps.has(r.rep)&&chronicTeam(r.team)));
 const chronicOnly=restrictedComparison;
 const comparisonMatch=r=>territory.areas.has(r.area)&&(!chronicOnly||chronicTeam(r.team));
 const companyScope=rows.filter(comparisonMatch);
 const effectiveItems=selectedItems.size?scopeItems.filter(value=>selectedItems.has(value)):scopeItems;
 const profileItems=new Set(effectiveItems),profileAreas=new Set(areas);
 const profilePortfolio=new Set(scopedOwn.map(row=>JSON.stringify([row[personKey],row.team,row.area,row.item])));
 profileContext={
  from:from.value,to:to.value,months:new Set(),
  matchesPortfolio:row=>profilePortfolio.has(JSON.stringify([row[personKey],row.team,row.area,row.item]))&&(!profileAreas.size||profileAreas.has(row.area)),
  matchesItem:row=>profileItems.has(row.item)&&(!selectedGroup||row.group===selectedGroup),
  matchesArea:row=>territory.areas.has(row.area)&&(!profileAreas.size||profileAreas.has(row.area)),
  matchesComparison:row=>comparisonMatch(row)&&(!profileAreas.size||profileAreas.has(row.area)),
  otherExclusion:priorityMode?undefined:profileItems
 };
 const allowed=allowedItems;
 for(const label of itemOptions.children){const radio=label.querySelector(`input`);label.hidden=!!radio.value&&!allowed.has(radio.value)&&!selectedItems.has(radio.value)||!label.dataset.search.includes(normalizeSearch($(`oppItemSearch`).value))}
 const low=minValue.value===``?-Infinity:Number(minValue.value),high=maxValue.value===``?Infinity:Number(maxValue.value);
 const benchmarkMissing=comparisonReady!==null&&[...years.keys()].some(y=>y>=from.value.slice(0,4)&&y<=to.value.slice(0,4)&&!comparisonReady.has(y));
 const problem=invalidDates?`Select a valid date range.`:benchmarkMissing?`Comparison data for this supervisor needs to be refreshed. Contact your administrator.`:low>high?`Minimum purchases cannot exceed maximum purchases.`:``;
 const compatible=base.some(row=>matchesFacets(row,facets));
 const tallyFilters={query:query.value,low,high,minMissing:Math.max(1,Number(minMissing.value)||1),priorityMode};
 const hasScope=!problem&&compatible&&effectiveItems.length>0;
 const tally=hasScope?coverageSummary(companyScope,effectiveItems,areas,from.value,to.value,tallyFilters):{total:0,covered:0,eligible:new Set()};
 const matching=hasScope?(priorityMode?priorities:compute)(companyScope,territory.items,effectiveItems,areas,from.value,to.value,showBonus):[];
 current=matching.filter(c=>tally.eligible.has(c.customer));
 if(problem)KpiCounter.text(`oppTotalPharmacies`,`—`);else KpiCounter.set(`oppTotalPharmacies`,tally.total);
 const rate=tally.total?tally.covered/tally.total:null;
 const formatted=rate===null?`—`:rate<0.5&&percent.format(rate)===percent.format(0.5)?`< ${percent.format(0.5)}`:percent.format(rate);
 coverage.textContent=`Coverage ${formatted}`;
 coverage.classList.toggle(`opp-coverage-low`,rate!==null&&rate<0.5);
 coverage.title=tally.total?`${n(tally.covered)} of ${n(tally.total)} pharmacies bought at least one selected item, net of returns.`:`No eligible pharmacies for these filters.`;
 $(`oppMissingField`).hidden=!priorityMode;$(`oppValueFilterHint`).textContent=priorityMode?`Purchase value: net ${purchaseScope()} purchases`:`Purchase value: net purchases of other items`;
if(problem){KpiCounter.text(`oppCount`,`—`);KpiCounter.text(`oppValue`,`—`)}else{KpiCounter.set(`oppCount`,current.length);KpiCounter.set(`oppValue`,current.reduce((s,c)=>s+(priorityMode?c.companyNet:c.otherValue),0));}$(`oppAreaTitle`).textContent=areas.size?`${areas.size} areas selected`:`All areas`;$(`oppItemTitle`).textContent=selectedItems.size===1?[...selectedItems][0]:selectedItems.size?`${selectedItems.size} items selected`:`All my items`;for(const box of itemOptions.querySelectorAll(`input`))box.checked=box.value?selectedItems.has(box.value):!selectedItems.size;const chips=$(`oppChips`);chips.replaceChildren();for(const [values,label] of [[selectedUnits,`Business unit`],[selectedSupervisors,`Supervisor`],[selectedTeams,`Team`],[selectedReps,isCommercial?`Salesman`:`Representative`]])for(const value of values){const button=document.createElement(`button`);button.type=`button`;button.textContent=`${label}: ${value} ×`;button.onclick=()=>{values.delete(value);render()};chips.append(button)}for(const [control,label] of [[group,`Product group`],[query,`Customer`],[minValue,`Minimum purchases`],[maxValue,`Maximum purchases`],...(priorityMode?[[minMissing,`Minimum item count`]]:[])])if(control.value){const b=document.createElement(`button`);b.type=`button`;b.textContent=`${label}: ${control.value} ×`;b.onclick=()=>{control.value=``;render()};chips.append(b)}for(const area of areas){const b=document.createElement(`button`);b.type=`button`;b.textContent=`${area} ×`;b.onclick=()=>{areas.delete(area);for(const label of options.children)label.querySelector(`input`).checked=areas.has(label.dataset.search);render()};chips.append(b)}for(const value of selectedItems){const b=document.createElement(`button`);b.type=`button`;b.textContent=`${value} ×`;b.onclick=()=>{selectedItems.delete(value);render()};chips.append(b)}$(`oppStatus`).textContent=problem||(current.length?`${current.length} customers match this period and filters`:`No opportunities match this period and filters.`);const section=$(`opportunities`);$(`oppCount`).previousElementSibling.textContent=priorityMode?`Customers to follow up`:`Opportunity customers`;$(`oppValue`).previousElementSibling.textContent=priorityMode?netPurchasesLabel():`Net purchases of other items`;const headings=priorityMode?[`Customer`,`Area`,lastPurchaseLabel(),netPurchasesLabel(),`Your items to follow up`]:[`Customer`,`Area`,`Last purchase of other items`,`Net purchases of other items`,`Other items purchased`];const netScope=showBonus?headings.splice(3,1)[0]:null;if(showBonus)headings.push(`Bonus %`,`Net Sales`);section.querySelectorAll(`thead th`).forEach((th,i)=>{th.textContent=headings[i];if(showBonus&&i===headings.length-1)th.title=netScope});table()}
 const yearPicker=SalesYears.picker($(`opportunities`).querySelector(`.toolbar`),years,year,value=>{
  year=value;
  setPeriod(`year`);
 });
 function setPeriod(mode){
  periodMode=mode;
  const {start,end,month}=SalesYears.bounds(years,year);
  from.value=mode===`month`?month:start;
  to.value=end;
  render();
 }
 for(const element of [group,minValue,maxValue,minMissing])element.onchange=render;
 for(const element of [from,to])element.onchange=()=>{
  periodMode=`custom`;
  const chosen=from.value.slice(0,4);
  if(years.has(chosen)){year=chosen;yearPicker.value=chosen}
  render();
 };
 query.oninput=render;
 $(`oppMonth`).onclick=()=>setPeriod(`month`);
 $(`oppYear`).onclick=()=>setPeriod(`year`);
 $(`oppClear`).onclick=()=>{selectedUnits.clear();selectedSupervisors.clear();for(const id of [`oppUnitSearch`,`oppSupervisorSearch`])if($(id))$(id).value=``;selectedTeams.clear();selectedReps.clear();$(`oppTeamSearch`).value=``;$(`oppRepSearch`).value=``;areas.clear();selectedItems.clear();item.value=``;group.value=``;query.value=``;minValue.value=``;maxValue.value=``;minMissing.value=``;$(`oppAreaSearch`).value=``;$(`oppItemSearch`).value=``;for(const label of [...options.children,...itemOptions.children])label.hidden=false;for(const box of options.querySelectorAll(`input`))box.checked=false;render()};$(`oppPrev`).onclick=()=>{page--;table()};$(`oppNext`).onclick=()=>{page++;table()};
 const SALES_VS_TARGET_ENABLED = false; // Restore to true when the feature is re-enabled.
 const comparison = $(`comparison-page`);
 const oldLayout = $(`oldLayout`);
 const customerItems = $(`customerItems`);
 const tabs = [...document.querySelectorAll(`#dashboard [data-tab]`)];
 const mobileButtons = [...document.querySelectorAll(`.mobile-nav button`)];
 const setSelected = (button, selected) => {
  button.classList.toggle(`active`, selected);
  button.setAttribute(`aria-pressed`, `${selected}`);
 };
 function showView(name, section = `overview`) {
  if (!SALES_VS_TARGET_ENABLED && name === `sales-target`) name = `sales`;
  const isSales = name === `sales`;
  const isComparison = name === `sales-target` && comparison;
  const isOldLayout = name === `old-layout` && !!oldLayout;
  const isCustomerItems = name === `customer-items` && !!customerItems;
  priorityMode = name === `priorities`;
  $(`salesView`).hidden = !isSales;
  $(`opportunities`).hidden = isSales || !!isComparison || isOldLayout || isCustomerItems;
  if (customerItems) customerItems.hidden = !isCustomerItems;
  if (oldLayout) oldLayout.hidden = !isOldLayout;
  $(`opportunities`).dataset.insightView=priorityMode?`follow-up`:`opportunities`;
  if (comparison) comparison.hidden = !isComparison;
  for (const button of tabs) setSelected(button, button.dataset.tab === name);
  for (const button of mobileButtons) {
   const selected = isSales ? button.dataset.section === section || (button.dataset.tab === `sales` && section === `overview`) : button.dataset.tab === name;
   setSelected(button, selected);
  }
  if (isOldLayout) oldLayout.dispatchEvent(new Event(`old-layout-open`));
  else if (isCustomerItems) customerItems.dispatchEvent(new Event(`customer-items-open`));
  else if (isComparison) comparison.dispatchEvent(new Event(`target-view-open`));
  else if (!isSales) render();
 }
 for (const button of tabs) {
  button.addEventListener(`click`, () => {
   showView(button.dataset.tab);
   if (button.dataset.tab === `old-layout` && oldLayout?.hasAttribute(`data-ol-handheld`)) oldLayout.scrollIntoView({block: `start`});
   else if (button.closest(`.mobile-nav`)) $(`dashboard`).scrollIntoView({block: `start`});
  });
 }
 for (const button of mobileButtons.filter(button => button.dataset.section)) {
  button.addEventListener(`click`, () => {
   const section = button.dataset.section;
   showView(`sales`, section);
   const behavior = matchMedia(`(prefers-reduced-motion: reduce)`).matches ? `auto` : `smooth`;
   $(section)?.scrollIntoView({behavior, block: `start`});
  });
 }
 // An in-app year switch can use a one-shot link; ordinary tabs never become a saved start page.
 const oneShot = new URL(location.href);
 const keepOldLayout = oneShot.searchParams.get(`_dad_view`) === `old-layout`;
 const keepCustomerItems = oneShot.searchParams.get(`_dad_view`) === `customer-items`;
 if (keepOldLayout || keepCustomerItems || [`#old-layout`,`#sales-vs-target`].includes(oneShot.hash)) {
  oneShot.searchParams.delete(`_dad_view`);
  if ([`#old-layout`,`#sales-vs-target`].includes(oneShot.hash)) oneShot.hash=``;
  history.replaceState(history.state,``,oneShot.href);
 }
 showView(keepOldLayout && oldLayout ? `old-layout` : keepCustomerItems && customerItems ? `customer-items` : `sales`);
 window.addEventListener(`pageshow`,event=>{if(event.persisted)showView(`sales`);});
 return customer=>{
  const result=current.find(entry=>entry.customer===customer);
  if(!profileContext||!result)return null;
  return {...profileContext,bonusDetail:priorityMode
   ?{mode:`priorities`,items:result.missing}
   :{mode:`opportunities`,items:profileContext.otherExclusion}};
 };
}};
})();
