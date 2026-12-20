(function (root) {
"use strict";
const months=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const metrics=[["units","Units"],["bonus","Bonus"],["value","Net Sales"]];
const labels=["Product group","Item","Representative","Customer"];
const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:"base"});
const clean=x=>String(x??"").trim();
const fold=x=>clean(x).normalize("NFKC").toLowerCase().replace(/[أإآٱ]/g,"ا").replace(/[\u0640\u064b-\u065f]/g,"");
function node(key,label,depth){return {key,label,depth,children:new Map(),sums:metrics.map(()=>Array(13).fill(null))};}
function add(n,r,m){metrics.forEach(([key],i)=>{let v=r[key];if(typeof v!=="number"||!Number.isFinite(v))return;for(const at of [m,12])n.sums[i][at]=(n.sums[i][at]??0)+v;});}
function build(rows,{role,year,personnel,term="",group="",person="",month=""}) {
 if(!["country-manager","commercial-manager"].includes(role)) throw new Error("Unauthorized report role");
 const mode=role==="commercial-manager"||personnel==="salesman"?"salesman":"rep";
 const top=node("all","Grand total",-1),customers=new Set(),items=new Set(),reps=new Set();
 const tokens=fold(term).split(/\s+/).filter(Boolean);
 let movements=0;
 for(const r of rows){
  if(typeof r.date!=="string"||r.date.slice(0,4)!==year)continue;
  const mon=r.date.slice(5,7),m=Number(mon)-1;if(!Number.isInteger(m)||m<0||m>11)continue;
  const who=clean(r[mode]),g=clean(r.group),item=clean(r.item),customer=clean(r.customer),name=clean(r.customerName)||customer||"Unassigned customer";
  if(role==="commercial-manager"&&!who)continue;
  if(group&&group!==g||person&&person!==who||month&&month!==mon)continue;
  let hay;if(tokens.length){hay=fold([g,item,who||"Unassigned",name,customer].join(" "));if(!tokens.every(t=>hay.includes(t)))continue;}
  movements++;if(customer)customers.add(customer);if(item)items.add(JSON.stringify([g,item]));if(who)reps.add(who);
  add(top,r,m);let parent=top;
  [[g,g||"Unassigned group"],[item,item||"Unassigned item"],[who,who||"Unassigned"],[customer||name,name]].forEach(([k,label],depth)=>{
   if(!parent.children.has(k))parent.children.set(k,node(JSON.stringify([parent.key,k]),label,depth));
   parent=parent.children.get(k);add(parent,r,m);
  });
 }
 return {top,movements,customers:customers.size,items:items.size,reps:reps.size,mode};
}
function list(top,expanded,isOpen){const result=[];function visit(n){for(const child of [...n.children.values()].sort((a,b)=>collator.compare(a.label,b.label)||collator.compare(a.key,b.key))){result.push(child);if(expanded.has(child.key)||isOpen(child))visit(child);}}visit(top);return result;}
function mount({user,rows,year,latest,uploadLabel,salesmanAvailable,availableYears,changeYear}) {
 const role=user?.role;if(!["country-manager","commercial-manager"].includes(role))return;
 const dashboard=document.getElementById("dashboard"),sales=document.getElementById("salesView");if(!dashboard||!sales)return;
 const el=(tag,cls,txt)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(txt!=null)x.textContent=txt;return x;};
 const btn=(t,cls,fn)=>{const x=el("button",cls,t);x.type="button";if(fn)x.onclick=fn;return x;};
 for(const nav of dashboard.querySelectorAll(":scope > nav.presets, :scope > nav.mobile-nav")){
  const b=btn("Customers by Item","ci-tab");b.dataset.tab="customer-items";b.setAttribute("aria-controls","customerItems");b.setAttribute("aria-pressed","false");nav.append(b);
 }
 const section=el("section","ci-report");section.id="customerItems";section.hidden=true;section.setAttribute("aria-labelledby","ci-title");sales.after(section);
 const hero=el("div","ci-hero"),heading=el("div"),h=el("h2","","Customers by Item");h.id="ci-title";heading.append(el("p","ci-kicker","DAD SALES  /  REPORTS"),h,el("p","ci-path","Product group → Item → Representative → Customer"));hero.append(heading,el("div","ci-stamp",uploadLabel||("Sales through "+latest)));section.append(hero);
 const toolbar=el("div","ci-filters"),select=(label,entries)=>{const wrap=el("label","ci-field"),s=el("select");wrap.append(el("span","",label),s);toolbar.append(wrap);for(const [v,t] of entries)s.add(new Option(t,v));return s;};
 const yearInput=select("Year",availableYears.map(y=>[y,y]));yearInput.value=year;
 const country=role==="country-manager";
 const mode=country?select("Representative type",[["rep","Medical Rep"],["salesman","Sales Rep"]]):null;
 if(mode&&!salesmanAvailable){mode.options[1].disabled=true;mode.options[1].textContent="Sales Rep (unavailable)";}
 const base=country?rows:rows.filter(r=>clean(r.salesman));
 const options=(data,key)=>[...new Set(data.map(r=>clean(r[key])).filter(Boolean))].sort(collator.compare).map(v=>[v,v]);
 const group=select("Product group",[["","All product groups"],...options(base,"group")]);
 const people=select(country?"Representative":"Sales Rep",[["","All representatives"]]);
 const month=select("Month",[["","All months"],...months.map((m,i)=>[String(i+1).padStart(2,"0"),m])]);
 const wrap=el("label","ci-field ci-search"),search=el("input");search.type="search";search.placeholder="Item, customer, rep or code";wrap.append(el("span","","Search"),search);toolbar.append(wrap);section.append(toolbar);
 const cards=el("div","ci-cards");section.append(cards);
 const panel=el("div","ci-panel"),tools=el("div","ci-tools"),measures=el("div","ci-measures"),actions=el("div","ci-actions");
 const hint=el("p","ci-month-note","Values above the month names are Net Sales subtotals.");hint.hidden=true;
 const frame=el("div","ci-frame");frame.tabIndex=0;frame.setAttribute("aria-label","Monthly customer sales matrix");frame.setAttribute("role","region");
 const table=el("table","ci-table"),caption=el("caption","ci-sr","Customers by Item: monthly and annual sales measures");table.append(caption);frame.append(table);
 const foot=el("div","ci-footer"),status=el("span");status.setAttribute("aria-live","polite");
 const prev=btn("Previous","",()=>{page--;draw();}),next=btn("Next","",()=>{page++;draw();});
 const pages=el("div","ci-actions");pages.append(prev,next);foot.append(status,pages);panel.append(tools,hint,frame,foot);section.append(panel);
 const active=new Set(metrics.map((_,i)=>i)),expanded=new Set(),closed=new Set(),monthlyMetrics=new Set();let depth=0,report=null,page=0,timer;
 const fmt=[new Intl.NumberFormat("en",{maximumFractionDigits:2}),new Intl.NumberFormat("en",{maximumFractionDigits:2}),new Intl.NumberFormat("en",{minimumFractionDigits:2,maximumFractionDigits:3})];
 const chipButtons=metrics.map(([key,label],i)=>{const b=btn(label,"ci-chip",()=>{if(active.has(i)){if(active.size===1)return;active.delete(i);}else active.add(i);draw();});b.title="Show or hide "+label;measures.append(b);return b;});
 const monthly=btn("Show months","ci-strong",()=>{const all=[...active].every(i=>monthlyMetrics.has(i));for(const i of active){if(all)monthlyMetrics.delete(i);else monthlyMetrics.add(i);}draw();});
 const expand=btn("Expand all","",()=>{depth=3;expanded.clear();closed.clear();page=0;draw();});
 const collapse=btn("Collapse all","",()=>{depth=0;expanded.clear();closed.clear();page=0;draw();});
 actions.append(monthly,expand,collapse);tools.append(measures,actions);
 const key=()=>mode?.value==="rep"?"rep":"salesman";
 function refreshPeople(){people.replaceChildren(new Option("All representatives",""),...options(base,key()).map(([k,v])=>new Option(v,k)));}
 function refresh(){if(section.hidden)return;clearTimeout(timer);report=build(base,{role,year,personnel:key(),term:search.value,group:group.value,person:people.value,month:month.value});page=0;closed.clear();expanded.clear();depth=search.value.trim()?3:0;draw();}
 function open(n){return !closed.has(n.key)&&(expanded.has(n.key)||n.depth<depth);}
 const monthCols=()=>month.value?[Number(month.value)-1]:months.map((_,i)=>i);
 const val=(x,i)=>x==null?"—":fmt[i].format(Math.abs(x)<1e-8?0:x);
 function draw(focusKey=null){
  if(!report)return;
  const on=[...active].sort(),cols=i=>monthlyMetrics.has(i)?[...monthCols(),12]:[12];
  const showMonths=on.some(i=>monthlyMetrics.has(i)),allMonths=on.every(i=>monthlyMetrics.has(i));
  hint.hidden=!showMonths;
  monthly.textContent=allMonths?"Hide months":"Show months";monthly.setAttribute("aria-pressed",String(allMonths));
  chipButtons.forEach((b,i)=>{b.setAttribute("aria-pressed",String(active.has(i)));b.setAttribute("aria-disabled",String(active.size===1&&active.has(i)));});
  cards.replaceChildren(...[...on.map(i=>[metrics[i][1],val(report.top.sums[i][12],i)]),["Customers",fmt[0].format(report.customers)],["Items",fmt[0].format(report.items)]].map(([label,value])=>{const x=el("div","ci-card");x.append(el("span","",label),el("strong","",value));return x;}));
  const thead=el("thead"),heading=el("tr"),subtotals=el("tr","ci-subtotals"),sub=el("tr"),dimension=el("th","ci-stick","Product / representative / customer");dimension.scope="col";dimension.rowSpan=showMonths?3:1;heading.append(dimension);
  for(const i of on){
   const th=el("th","ci-metric");th.scope=cols(i).length>1?"colgroup":"col";th.colSpan=cols(i).length;if(showMonths&&!monthlyMetrics.has(i))th.rowSpan=3;
   const b=btn(metrics[i][1]+(monthlyMetrics.has(i)?" ▾":" ▸"),"ci-metric-toggle",()=>{if(monthlyMetrics.has(i))monthlyMetrics.delete(i);else monthlyMetrics.add(i);draw();table.querySelectorAll(".ci-metric-toggle")[on.indexOf(i)]?.focus({preventScroll:true});});b.setAttribute("aria-label","Monthly "+metrics[i][1]);b.setAttribute("aria-expanded",String(monthlyMetrics.has(i)));b.title="Expand or collapse months for "+metrics[i][1];th.append(b);heading.append(th);
   if(monthlyMetrics.has(i))for(const m of cols(i)){
    const monthName=months[m]||"Total",value=report.top.sums[2][m];
    const subtotal=el("td",m===12?"ci-total":"",val(value,2));subtotal.title=monthName+" Net Sales subtotal (applies across visible metrics)";subtotal.setAttribute("aria-label",subtotal.title+": "+val(value,2));subtotals.append(subtotal);
    const t=el("th",m===12?"ci-total":"",monthName);t.scope="col";sub.append(t);
   }
  }
  thead.append(heading);if(showMonths)thead.append(subtotals,sub);
  const body=el("tbody"),rows=list(report.top,new Set(),open),max=Math.max(1,Math.ceil(rows.length/70));page=Math.max(0,Math.min(page,max-1));let focus;
  function renderRow(n,grand=false){
   const tr=el("tr",grand?"ci-grand":"ci-level-"+n.depth),head=el("th","ci-stick");head.scope="row";
   const item=el("div","ci-label");item.style.setProperty("--ci-depth",grand?0:n.depth);
   if(!grand&&n.children.size){
    const b=btn(n.label,"ci-tree",()=>{const was=open(n);if(was){expanded.delete(n.key);closed.add(n.key);}else{closed.delete(n.key);expanded.add(n.key);}draw(n.key);});
    const icon=el("span","ci-pointer",open(n)?"▾":"▸");icon.setAttribute("aria-hidden","true");b.prepend(icon);b.setAttribute("aria-expanded",String(open(n)));b.dir="auto";item.append(b);if(n.key===focusKey)focus=b;
   } else {const label=el("span","ci-leaf",n.label);label.dir="auto";item.append(label);}
   if(!grand)item.append(el("small","ci-depth",labels[n.depth]));
   head.append(item);tr.append(head);
   for(const i of on)for(const m of cols(i)){const amount=n.sums[i][m];tr.append(el("td",(m===12?"ci-total ":"")+(amount<0?"ci-negative":""),val(amount,i)));}
   return tr;
  }
  if(rows.length){body.append(renderRow(report.top,true),...rows.slice(page*70,page*70+70).map(n=>renderRow(n)));}
  else{const empty=el("tr"),td=el("td","ci-empty","No matching sales. Try clearing the search or changing the filters.");td.colSpan=1+on.reduce((count,i)=>count+cols(i).length,0);empty.append(td);body.append(empty);}
  table.replaceChildren(caption,thead,body);if(focus)focus.focus({preventScroll:true});
  status.textContent=rows.length?("Rows "+fmt[0].format(page*70+1)+"–"+fmt[0].format(Math.min(rows.length,(page+1)*70))+" of "+fmt[0].format(rows.length)):"0 rows";prev.disabled=page===0;next.disabled=page+1>=max;expand.disabled=!rows.length;collapse.disabled=!rows.length;
 }
 refreshPeople();yearInput.onchange=()=>changeYear(yearInput.value);
 if(mode)mode.onchange=()=>{refreshPeople();refresh();};for(const x of [group,people,month])x.onchange=refresh;
 search.oninput=()=>{clearTimeout(timer);timer=setTimeout(refresh,170);};
 section.addEventListener("customer-items-open",()=>{if(!report)refresh();});
 return section;
}
const api={build,list,mount};if(typeof module!=="undefined")module.exports=api;else root.DadCustomerItems=api;
})(globalThis);
