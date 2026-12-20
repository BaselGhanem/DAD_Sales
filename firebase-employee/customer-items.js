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
function flat(top){
 const rows=[];
 const walk=(parent,path)=>{for(const n of [...parent.children.values()].sort((a,b)=>collator.compare(a.label,b.label)||collator.compare(a.key,b.key))){
  const next=[...path,n.label];
  if(n.depth===3)rows.push({labels:next,sums:n.sums});
  else walk(n,next);
 }};
 walk(top,[]);return rows;
}
function mount({user,rows,year,latest,uploadLabel,salesmanAvailable,availableYears,changeYear}) {
 const role=user?.role;if(!["country-manager","commercial-manager"].includes(role))return;
 const dashboard=document.getElementById("dashboard"),sales=document.getElementById("salesView");if(!dashboard||!sales)return;
 const el=(tag,cls,txt)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(txt!=null)x.textContent=txt;return x;};
 const btn=(t,cls,fn)=>{const x=el("button",cls,t);x.type="button";if(fn)x.onclick=fn;return x;};
 for(const nav of dashboard.querySelectorAll(":scope > nav.presets, :scope > nav.mobile-nav")){
  const b=btn("Customers by Item","ci-tab");b.dataset.tab="customer-items";b.setAttribute("aria-controls","customerItems");b.setAttribute("aria-pressed","false");nav.append(b);
 }
 const section=el("section","ci-report");section.id="customerItems";section.hidden=true;section.setAttribute("aria-labelledby","ci-title");sales.after(section);
 const hero=el("div","ci-hero"),heading=el("div"),h=el("h2","","Customers by Item");h.id="ci-title";heading.append(el("p","ci-kicker","DAD SALES  /  REPORTS"),h,el("p","ci-path","Product group · Item · Representative · Customer"));hero.append(heading,el("div","ci-stamp",uploadLabel||("Sales through "+latest)));section.append(hero);
 const toolbar=el("div","ci-filters"),select=(label,entries)=>{const wrap=el("label","ci-field"),s=el("select");wrap.append(el("span","",label),s);toolbar.append(wrap);for(const [v,t] of entries)s.add(new Option(t,v));return s;};
 const yearInput=select("Year",availableYears.map(y=>[y,y]));yearInput.value=year;
 const country=role==="country-manager";
 const mode=country?select("Representative type",[["rep","Medical Rep"],["salesman","Sales Rep"]]):null;
 if(mode&&!salesmanAvailable){mode.options[1].disabled=true;mode.options[1].textContent="Sales Rep (unavailable)";}
 const base=country?rows:rows.filter(r=>clean(r.salesman));
 const options=(data,key)=>[...new Set(data.map(r=>clean(r[key])).filter(Boolean))].sort(collator.compare).map(v=>[v,v]);
 const group=select("Product group",[["","All product groups"],...options(base,"group")]);
 const people=select(country?"Representative":"Sales Rep",[["","All representatives"]]);
 const wrap=el("label","ci-field ci-search"),search=el("input");search.type="search";search.placeholder="Item, customer, rep or code";wrap.append(el("span","","Search"),search);toolbar.append(wrap);section.append(toolbar);
 const cards=el("div","ci-cards");section.append(cards);
 const panel=el("div","ci-panel"),tools=el("div","ci-tools");
 const frame=el("div","ci-frame");frame.tabIndex=0;frame.setAttribute("aria-label","Customer sales table, scroll horizontally for all months");frame.setAttribute("role","region");
 const table=el("table","ci-table"),caption=el("caption","ci-sr","Customers by Item");frame.append(table);
 const foot=el("div","ci-footer"),status=el("span");status.setAttribute("aria-live","polite");
 const prev=btn("Previous","",()=>{page--;frame.scrollTop=0;draw();}),next=btn("Next","",()=>{page++;frame.scrollTop=0;draw();});
 const pages=el("div","ci-actions");pages.append(prev,next);foot.append(status,pages);
 const subtitle=el("div","ci-table-title");subtitle.append(el("strong","","Monthly sales detail"),el("span","","The top row shows sales value by month in every mode."));
 const modeLabel=el("span","ci-mode");tools.append(subtitle,modeLabel);
 panel.append(tools,frame,foot);section.append(panel);
 const fabWrap=el("div","ci-fab-wrap"),popover=el("div","ci-fab-menu"),fab=btn("","ci-fab");popover.hidden=true;popover.id="ci-metric-picker";fab.setAttribute("aria-expanded","false");fab.setAttribute("aria-controls",popover.id);
 const fs=el("fieldset","ci-radios");fs.append(el("legend","","Select one measure"));
 const metricLabels=["Units","Bonus","Value"];
 const metricOrder=[0,2,1];
 let active=2,report=null,visible=[],page=0,timer;
 const setMenu=(open,restore=false)=>{popover.hidden=!open;fab.setAttribute("aria-expanded",String(open));if(open)fs.querySelector("input:checked")?.focus();else if(restore)fab.focus();};
 for(const i of metricOrder){const l=el("label","ci-choice"),radio=el("input");radio.type="radio";radio.name="ci-metric";radio.value=String(i);radio.checked=i===active;radio.required=true;
 radio.onchange=()=>{if(!radio.checked)return;active=i;draw();setMenu(false,true);};
 l.append(radio,el("span","",metricLabels[i]));fs.append(l);}
 popover.append(fs);fabWrap.append(popover,fab);section.append(fabWrap);
 fab.onclick=()=>setMenu(popover.hidden);
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!popover.hidden){e.preventDefault();setMenu(false,true);}});
 document.addEventListener("click",e=>{if(!popover.hidden&&!fabWrap.contains(e.target))setMenu(false);});
 const fmt=[new Intl.NumberFormat("en",{maximumFractionDigits:2}),new Intl.NumberFormat("en",{maximumFractionDigits:2}),new Intl.NumberFormat("en",{minimumFractionDigits:2,maximumFractionDigits:3})];
 const key=()=>mode?.value==="rep"?"rep":"salesman";
 function refreshPeople(){people.replaceChildren(new Option("All representatives",""),...options(base,key()).map(([k,v])=>new Option(v,k)));}
 function refresh(){if(section.hidden)return;clearTimeout(timer);report=build(base,{role,year,personnel:key(),term:search.value,group:group.value,person:people.value});visible=flat(report.top);page=0;frame.scrollTop=0;draw();}
 const cols=Array.from({length:13},(_,i)=>i),val=(x,i)=>x==null?"—":fmt[i].format(Math.abs(x)<1e-8?0:x);
 function draw(){
  if(!report)return;
  const selected=metricLabels[active];modeLabel.textContent=selected;
  const symbol=el("span","ci-fab-icon","≡");symbol.setAttribute("aria-hidden","true");
  fab.replaceChildren(symbol,el("span","","Measure: "+selected),el("span","ci-fab-chevron","▴"));
  const cardMetrics=[["Sales value",val(report.top.sums[2][12],2)],["Customers",fmt[0].format(report.customers)],["Items",fmt[0].format(report.items)]];
  if(active!==2)cardMetrics.unshift([selected,val(report.top.sums[active][12],active)]);
  cards.replaceChildren(...cardMetrics.map(([label,value])=>{const x=el("div","ci-card");x.append(el("span","",label),el("strong","",value));return x;}));
  const columns=el("colgroup"),thead=el("thead"),subtotals=el("tr","ci-subtotals"),head=el("tr","ci-months");
  for(const cls of ["ci-col-group","ci-col-item","ci-col-rep","ci-col-customer",...cols.map(i=>i===12?"ci-col-total":"ci-col-month")])columns.append(el("col",cls));
  const subtotalLabel=el("th","ci-subtotal-label","Sales value subtotal");subtotalLabel.scope="row";subtotalLabel.colSpan=4;subtotals.append(subtotalLabel);
  for(const label of [labels[0],labels[1],report.mode==="salesman"?"Sales Rep":"Medical Rep",labels[3]]){
   const th=el("th","ci-dimension",label);th.scope="col";head.append(th);
  }
  function measureCell(i,metric,data,cls=""){const n=data[i];return el("td",(i===12?"ci-total ":"")+(n<0?"ci-negative ":"")+cls,val(n,metric));}
  for(const i of cols){const name=months[i]||"Total",cell=measureCell(i,2,report.top.sums[2],"ci-num");cell.title=name+" sales value subtotal";subtotals.append(cell);
   const th=el("th","ci-num"+(i===12?" ci-total":""),name);th.scope="col";th.setAttribute("aria-label",name+" "+selected);head.append(th);}
  thead.append(subtotals,head);
  const body=el("tbody"),pageSize=55,max=Math.max(1,Math.ceil(visible.length/pageSize));page=Math.max(0,Math.min(page,max-1));
  if(visible.length){
   const total=el("tr","ci-grand"),heading=el("th","","Total "+selected);heading.scope="row";heading.colSpan=4;total.append(heading);
   for(const i of cols)total.append(measureCell(i,active,report.top.sums[active],"ci-num"));body.append(total);
   for(const row of visible.slice(page*pageSize,page*pageSize+pageSize)){
    const tr=el("tr");
    row.labels.forEach((label,i)=>{const cell=el("td","ci-dimension"),name=el("bdi","",label);name.dir="auto";cell.title=label;cell.append(name);tr.append(cell);});
    for(const i of cols)tr.append(measureCell(i,active,row.sums[active],"ci-num"));body.append(tr);
   }
  }else{const empty=el("tr"),td=el("td","ci-empty","No matching sales. Clear the search or change the filters.");td.colSpan=17;empty.append(td);body.append(empty);}
  caption.textContent="Customers by Item: "+selected;
  table.replaceChildren(caption,columns,thead,body);
  status.textContent=visible.length?("Rows "+fmt[0].format(page*pageSize+1)+"–"+fmt[0].format(Math.min(visible.length,(page+1)*pageSize))+" of "+fmt[0].format(visible.length)):"0 rows";
  prev.disabled=page===0;next.disabled=page+1>=max;
 }
 refreshPeople();yearInput.onchange=()=>changeYear(yearInput.value);
 if(mode)mode.onchange=()=>{refreshPeople();refresh();};for(const x of [group,people])x.onchange=refresh;
 search.oninput=()=>{clearTimeout(timer);timer=setTimeout(refresh,170);};
 section.addEventListener("customer-items-open",()=>{if(!report)refresh();});
 return section;
}
const api={build,flat,mount};if(typeof module!=="undefined")module.exports=api;else root.DadCustomerItems=api;
})(globalThis);
