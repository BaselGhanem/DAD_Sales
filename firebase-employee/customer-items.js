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
const fields=[["person","Representative"],["group","Product group"],["item","Item"],["team","Team"],["customer","Customer"]];
const dimension=(r,k,mode)=>clean(r[k==="person"?mode:k]);
function matches(r,k,mode,selected){return !selected||!selected.size||selected.has(dimension(r,k,mode));}
function relatedOptions(rows,mode,filters,fieldsUsed){
 const out=Object.fromEntries(fieldsUsed.map(k=>[k,new Set()]));
 const enabled=fieldsUsed.filter(k=>filters[k]?.size);
 for(const row of rows){
  let mismatch=null,count=0;
  for(const k of enabled)if(!filters[k].has(dimension(row,k,mode))){if(++count>1)break;mismatch=k;}
  if(count===0)for(const k of fieldsUsed)out[k].add(dimension(row,k,mode));
  else if(count===1)out[mismatch].add(dimension(row,mismatch,mode));
 }
 return out;
}
function build(rows,{role,year,personnel,term="",group="",person="",month="",filters={}}) {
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
  if(group&&group!==g||person&&person!==who||month&&month!==mon||fields.some(([k])=>!(k==="team"&&role==="commercial-manager")&&!matches(r,k,mode,filters[k])))continue;
  let hay;if(tokens.length){hay=fold([g,item,who||"Unassigned",name,customer,role==="country-manager"?r.team:""].join(" "));if(!tokens.every(t=>hay.includes(t)))continue;}
  movements++;if(customer)customers.add(customer);if(item)items.add(JSON.stringify([g,item]));if(who)reps.add(who);
  add(top,r,m);let parent=top;
  [[g,g||"Unassigned group"],[item,item||"Unassigned item"],[who,who||"Unassigned"],[customer||name,name]].forEach(([k,label],depth)=>{
   if(!parent.children.has(k))parent.children.set(k,{...node(JSON.stringify([parent.key,k]),label,depth),sourceKey:k});
   parent=parent.children.get(k);if(depth===3&&customer)parent.customerId=customer;add(parent,r,m);
  });
 }
 return {top,movements,customers:customers.size,items:items.size,reps:reps.size,mode};
}
function flat(top){
 const rows=[];
 const walk=(parent,path,keys)=>{for(const n of [...parent.children.values()].sort((a,b)=>collator.compare(a.label,b.label)||collator.compare(a.key,b.key))){
  const next=[...path,n.label];
  if(n.depth===3)rows.push({labels:next,sums:n.sums,keys:[...keys,n.sourceKey],customerId:n.customerId||""});
  else walk(n,next,[...keys,n.sourceKey]);
 }};
 walk(top,[],[]);return rows;
}
function summarizeVisible(report,visible){
 const top=node("all","Grand total",-1),customers=new Set(),items=new Set();
 for(const row of visible){
  if(row.customerId)customers.add(row.customerId);
  if(row.keys[1])items.add(JSON.stringify(row.keys.slice(0,2)));
  row.sums.forEach((arr,m)=>arr.forEach((v,i)=>{if(v!==null)top.sums[m][i]=(top.sums[m][i]??0)+v;}));
 }
 return {...report,top,customers:customers.size,items:items.size};
}
const excelOrder=[0,1,2],excelLabels=["Units","Bonus","Value"];
function excelRows(report,visible,year){
 const blanks=n=>Array(n).fill(null);
 const numbers=a=>a.map(v=>v==null?null:Math.abs(v)<1e-8?0:v);
 const fields=[labels[0],labels[1],report.mode==="salesman"?"Sales Rep":"Medical Rep",labels[3]];
 return [
  ["CUSTOMERS BY ITEM",...blanks(42)],
  [year+"  |  "+fields[2]+"  |  "+visible.length.toLocaleString("en")+" rows  |  Units / Bonus / Value",...blanks(42)],
  ["NET SALES VALUE SUBTOTAL",...blanks(3),...excelOrder.flatMap(()=>numbers(report.top.sums[2]))],
  ["TOTAL BY MEASURE",...blanks(3),...excelOrder.flatMap(i=>numbers(report.top.sums[i]))],
  [...blanks(4),...excelOrder.flatMap(i=>[excelLabels[i].toUpperCase(),...blanks(12)])],
  [...fields,...excelOrder.flatMap(()=>[...months,"Total"])],
  ...visible.map(row=>[...row.labels,...excelOrder.flatMap(i=>numbers(row.sums[i]))])
 ];
}
const compactInt=new Intl.NumberFormat("en",{maximumFractionDigits:0});
const compactUnits=new Intl.NumberFormat("en",{maximumFractionDigits:2});
const compactValue=new Intl.NumberFormat("en",{minimumFractionDigits:2,maximumFractionDigits:3});
function excelWidth(s){return [...String(s??"")].reduce((n,c)=>n+(/[MW@%]/.test(c)?1.16:/[il.,:؛،|]/.test(c)?.55:/[\u0600-\u06ff]/.test(c)?1.04:1),0);}
function fittedColumns(data,filterData=false){
 const size=filterData?2:43,min=filterData?[12,16]:[14,12,12,15,...Array(39).fill(7)];
 const max=filterData?[24,78]:[27,38,28,44,...Array(39).fill(18)];
 const widths=min.slice();
 for(let r=filterData?1:2;r<data.length;r++){
  for(let c=0;c<size;c++){
   if(!filterData&&(r===4||r<5&&c<4))continue;
   const v=data[r][c],f=typeof v==="number"?(!filterData&&r<4?compactInt:!filterData&&c>=30?compactValue:compactUnits).format(v):v;
   const width=Math.ceil(excelWidth(f)+2.5+(r===(filterData?1:5)?2:0));
   widths[c]=Math.max(widths[c],Math.min(max[c],width));
  }
 }
 return widths.map(wch=>({wch}));
}
function makeExcel(x,report,visible,year,filters){
 const matrix=excelRows(report,visible,year),criteria=[["REPORT FILTERS",""],["Filter","Selection"],...filters];
 const ws=x.utils.aoa_to_sheet(matrix),fs=x.utils.aoa_to_sheet(criteria);
 ws["!cols"]=fittedColumns(matrix);
 ws["!rows"]=[{hpt:31},{hpt:20},{hpt:20},{hpt:19},{hpt:21},{hpt:21}];
 for(let r=6;r<matrix.length;r++){
  let lines=1;
  for(let c=0;c<4;c++)lines=Math.max(lines,Math.ceil(excelWidth(matrix[r][c])/(ws["!cols"][c].wch-2)));
  if(lines>1)ws["!rows"][r]={hpt:Math.min(90,lines*14.5+3)};
 }
 ws["!merges"]=[[0,0,42],[1,0,42],[2,0,3],[3,0,3],[4,0,3],[4,4,16],[4,17,29],[4,30,42]].map(([r,a,b])=>({s:{r,c:a},e:{r,c:b}}));
 // Above the Excel filter row, keep the subtotals responsive to any additional Excel filtering.
 const last=visible.length+6;
 for(let c=4;c<43;c++){
  const actual=x.utils.encode_col(c),value=x.utils.encode_col(30+(c-4)%13);
  for(const [row,col] of [[3,value],[4,actual]]){const addr=actual+row;const v=ws[addr]?.v??0;ws[addr]={t:"n",v,f:"SUBTOTAL(109,"+col+"7:"+col+last+")"};}
 }
 ws["!autofilter"]={ref:"A6:AQ"+last};
 fs["!cols"]=fittedColumns(criteria,true);fs["!rows"]=[{hpt:30},{hpt:21}];fs["!merges"]=[{s:{r:0,c:0},e:{r:0,c:1}}];
 const book=x.utils.book_new();x.utils.book_append_sheet(book,ws,"Customers by Item");x.utils.book_append_sheet(book,fs,"Filters");
 const bytes=x.write(book,{bookType:"xlsx",type:"array"});
 const textEncoder=new TextEncoder(),textDecoder=new TextDecoder();
 const zip=x.CFB.read(bytes instanceof ArrayBuffer?new Uint8Array(bytes):bytes,{type:"array"});
 function get(name){const entry=x.CFB.find(zip,"/"+name);if(!entry)throw Error("Cannot format workbook: "+name);return entry;}
 function patch(name,fn){const e=get(name),body=textEncoder.encode(fn(textDecoder.decode(e.content)));e.content=body;e.size=body.length;}
 const colors=["FFFFFF","123543","E6F3F1","CFECE6","EAF4F6","17535F","514572","00766D","DDF1F3","EFEAF9","D5EFE9","F3F8F9","DBEFEC","E9F1F4"];
 const fills=colors.map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/><bgColor indexed="64"/></patternFill></fill>').join("");
 const font=(c,size=10,bold=false)=>'<font>'+(bold?"<b/>":"")+'<sz val="'+size+'"/><color rgb="FF'+c+'"/><name val="Calibri"/></font>';
 const fonts=[font("172E3A"),font("FFFFFF",19,true),font("234B54",11,true),font("FFFFFF",11,true),font("123C43",10,true),font("123C43",10),font("004D47",10,true)].join("");
 const spec=[
  [0,0,0,"left"],[1,3,0,"left"],[2,4,0,"left"],[4,5,0,"left"],[6,5,166,"right"],[4,6,0,"left"],[4,6,166,"right"],[4,6,166,"right"],
  [3,3,0,"left"],[3,7,0,"center"],[3,8,0,"center"],[3,9,0,"center"],[4,10,0,"center"],[4,11,0,"center"],[6,12,0,"center"],
  [0,2,0,"left"],[0,13,0,"left"],[5,2,164,"right"],[5,13,164,"right"],[5,2,165,"right"],[5,13,165,"right"],[6,14,164,"right"],[6,14,165,"right"]
 ];
 const formats=spec.map(([fontId,fillId,numFmtId,align],index)=>'<xf numFmtId="'+numFmtId+'" fontId="'+fontId+'" fillId="'+fillId+'" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="'+align+'" vertical="center"'+([15,16].includes(index)?' wrapText="1"':'')+'/></xf>').join("");
 const styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.##;[Red]-#,##0.##"/><numFmt numFmtId="165" formatCode="#,##0.00#;[Red]-#,##0.00#"/><numFmt numFmtId="166" formatCode="###,###"/></numFmts><fonts count="7">'+fonts+'</fonts><fills count="'+(colors.length+2)+'"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+fills+'</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+spec.length+'">'+formats+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/></styleSheet>';
 const measures=c=>c<17?0:c<30?1:2;
 function cellStyle(c,r,summary){
  if(summary)return r===1?1:r===2?8:r%2===0?16:15;
  if(r===1)return 1;if(r===2)return 2;
  if(r===3)return c<4?3:4;
  if(r===4)return c<4?5:measures(c)===2?7:6;
  if(r===5)return c<4?8:9+measures(c);
  if(r===6)return c<4?8:12+measures(c);
  const alt=r%2===0?1:0;
  return c<4?15+alt:[16,29,42].includes(c)?(measures(c)===2?22:21):measures(c)===2?19+alt:17+alt;
 }
 function sheetXml(xml,summary){
  const view='<sheetViews><sheetView workbookViewId="0" showGridLines="0">'+(summary?"":'<pane xSplit="4" ySplit="6" topLeftCell="E7" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="E7" sqref="E7"/>')+'</sheetView></sheetViews>';
  const prefix=/<sheetViews\b[^>]*>[\s\S]*?<\/sheetViews>/;
  xml=prefix.test(xml)?xml.replace(prefix,view):xml.replace(/<(?:sheetFormatPr|cols|sheetData)\b/,m=>view+m);
  return xml.replace(/<c\b([^>]*)>/g,(match,a)=>{
   const ref=a.match(/\br="([A-Z]+)(\d+)"/);if(!ref)return match;
   const col=x.utils.decode_col(ref[1]),row=Number(ref[2]);const end=a.endsWith("/")?"/":"";
   return "<c"+a.replace(/\s+s="\d+"/g,"").replace(/\/$/,"")+' s="'+cellStyle(col,row,summary)+'"'+end+">";
  });
 }
 patch("xl/styles.xml",()=>styles);
 patch("xl/worksheets/sheet1.xml",s=>sheetXml(s,false));
 patch("xl/worksheets/sheet2.xml",s=>sheetXml(s,true));
 return x.CFB.write(zip,{fileType:"zip",type:"array",compression:true});
}
function saveExcel(bytes,name){
 const url=URL.createObjectURL(new Blob([bytes instanceof ArrayBuffer?new Uint8Array(bytes):Uint8Array.from(bytes)],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
 const a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);
 try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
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
 const mode=country?select("Representative type",[["salesman","Sales Rep"],["rep","Medical Rep"]]):null;
 if(mode){mode.value=salesmanAvailable?"salesman":"rep";if(!salesmanAvailable){mode.options[0].disabled=true;mode.options[0].textContent="Sales Rep (unavailable for this year)";}}
 const base=country?rows:rows.filter(r=>clean(r.salesman));
 const chosen=Object.fromEntries(fields.map(([k])=>[k,new Set()]));
 const key=()=>mode?.value==="rep"?"rep":"salesman";
 const options=(k,mode)=>{
  const names=new Map();
  for(const row of base){
   const v=dimension(row,k,mode);
   if(names.has(v))continue;
   names.set(v,k==="customer"?[clean(row.customerName)||v||"Unassigned",v].filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i).join(" · "):v||"Unassigned");
  }
  return [...names].map(([v,label])=>({v,label,folded:fold(label)})).sort((a,b)=>collator.compare(a.label,b.label));
 };
 const optionSets=new Map();
 const getOptions=k=>{const id=k==="person"?k+":"+key():k;if(!optionSets.has(id))optionSets.set(id,options(k,key()));return optionSets.get(id);};

 function searchToggle(label,input){
  const b=btn("","ci-search-icon");b.setAttribute("aria-label","Search "+label.toLowerCase());b.title="Search "+label.toLowerCase();b.setAttribute("aria-expanded","false");
  b.onclick=()=>{const show=input.hidden;input.hidden=!show;b.setAttribute("aria-expanded",String(show));if(show)input.focus();else b.focus();};
  input.hidden=true;return b;
 }
 const wrap=el("div","ci-field ci-search"),search=el("input");search.type="search";search.placeholder="Item, customer, rep or code";search.setAttribute("aria-label","Search report");
 const globalSearch=searchToggle("report",search);wrap.append(globalSearch,search);toolbar.append(wrap);section.append(toolbar);
 const cards=el("div","ci-cards");section.append(cards);
 const panel=el("div","ci-panel"),tools=el("div","ci-tools");
 const frame=el("div","ci-frame");frame.tabIndex=0;frame.setAttribute("aria-label","Customer sales table, scroll horizontally for all months");frame.setAttribute("role","region");
 const table=el("table","ci-table"),caption=el("caption","ci-sr","Customers by Item");frame.append(table);
 const foot=el("div","ci-footer"),status=el("span");status.setAttribute("aria-live","polite");
 foot.append(status);
 const subtitle=el("div","ci-table-title");subtitle.append(el("strong","","Monthly sales detail"),el("span","","The top row shows sales value by month in every mode."));
 const modeLabel=el("span","ci-mode"),exportMessage=el("span","ci-export-status");exportMessage.setAttribute("role","status");const excel=btn("Export to Excel","ci-excel",exportExcel),tableActions=el("div","ci-actions");tableActions.append(modeLabel,excel,exportMessage);tools.append(subtitle,tableActions);
 panel.append(tools,frame,foot);section.append(panel);
 const fabWrap=el("div","ci-fab-wrap"),popover=el("div","ci-fab-menu"),fab=btn("","ci-fab");popover.hidden=true;popover.id="ci-metric-picker";fab.setAttribute("aria-expanded","false");fab.setAttribute("aria-controls",popover.id);
 const fs=el("fieldset","ci-radios");fs.append(el("legend","","Select one measure"));
 const metricLabels=["Units","Bonus","Value"];
 const metricOrder=[0,2,1];
 let active=2,report=null,visible=[],allRows=[],shown=null,sort=null,timer;
 const setMenu=(open,restore=false)=>{popover.hidden=!open;fab.setAttribute("aria-expanded",String(open));if(open)fs.querySelector("input:checked")?.focus();else if(restore)fab.focus();};
 for(const i of metricOrder){const l=el("label","ci-choice"),radio=el("input");radio.type="radio";radio.name="ci-metric";radio.value=String(i);radio.checked=i===active;radio.required=true;
 radio.onchange=()=>{if(!radio.checked)return;active=i;redraw();setMenu(false,true);};
 l.append(radio,el("span","",metricLabels[i]));fs.append(l);}
 popover.append(fs);
 const filterFab=btn("Filters","ci-fab ci-filter-fab",()=>{setMenu(false);openFilters();});filterFab.setAttribute("aria-haspopup","dialog");
 const fly=el("div","ci-fab-buttons"),applied=el("div","ci-applied");applied.hidden=true;
 applied.setAttribute("role","group");applied.setAttribute("aria-label","Applied filters");
 fly.append(filterFab,fab);fabWrap.append(applied,popover,fly);section.append(fabWrap);
 const sheet=el("dialog","ci-filter-sheet");sheet.setAttribute("aria-labelledby","ci-filter-title");
 const sheetHeader=el("div","ci-filter-head"),titles=el("div"),title=el("h3","","Filter report");title.id="ci-filter-title";
 titles.append(el("div","ci-filter-kicker","CUSTOMERS BY ITEM"),title,el("p","","Pick several options per filter. Other lists update with each selection."));
 const close=btn("Close","ci-filter-close",()=>sheet.close());sheetHeader.append(titles,close);
 const facets=el("div","ci-facets"),sheetFoot=el("div","ci-filter-foot"),count=el("span"),reset=btn("Clear all","",()=>{for(const k of Object.keys(draft))draft[k].clear();repaintFilters();}),apply=btn("Apply filters","ci-apply",()=>{for(const [k] of fields)chosen[k]=new Set(draft[k]);sheet.close();refresh();});
 sheetFoot.append(count,reset,apply);sheet.append(sheetHeader,facets,sheetFoot);section.append(sheet);
 let draft={};
 const filterCount=obj=>Object.values(obj).reduce((n,s)=>n+s.size,0);
 let oneFacet=null,focusColumn=null;
 function openFilters(only=null){oneFacet=only;focusColumn=only;reset.hidden=!!only;title.textContent=only?"Filter "+fields.find(([id])=>id===only)[1]:"Filter report";draft=Object.fromEntries(fields.map(([k])=>[k,new Set(chosen[k])]));renderFilters();sheet.showModal();}
 sheet.addEventListener("close",()=>(focusColumn?table.querySelector('[data-ci-filter="'+focusColumn+'"]'):filterFab)?.focus({preventScroll:true}));
 let facetPaints=[],related={};
 const facetGroups=[["Sales coverage",["person","team"]],["Products",["group","item"]],["Customers",["customer"]]];
 function repaintFilters(focusKey=null,focusValue=null){
  related=relatedOptions(base,key(),draft,country?["person","team","group","item","customer"]:["person","group","item","customer"]);
  facetPaints.forEach(p=>p(focusKey,focusValue));
  count.textContent=filterCount(draft)+" selected";
 }
 function renderFilters(){
  facets.replaceChildren();facetPaints=[];
  for(const [group,keys] of facetGroups){if(oneFacet&&!keys.includes(oneFacet))continue;
   const groupSection=el("section","ci-facet-group"),groupTitle=el("h4","ci-facet-group-title",group),grid=el("div","ci-facet-grid");
   groupSection.append(groupTitle,grid);facets.append(groupSection);
   for(const k of keys){if(oneFacet&&k!==oneFacet)continue;
    const label=fields.find(e=>e[0]===k)[1],card=el("section","ci-facet"),bar=el("div","ci-facet-bar"),head=el("h5","",label);bar.append(head);card.append(bar);grid.append(card);
    if(k==="team"&&!country){card.append(el("p","ci-scope-note","Team is only available to Country Manager."));continue;}
    const q=el("input");q.type="search";q.placeholder="Find "+label.toLowerCase();q.setAttribute("aria-label",q.placeholder);bar.append(searchToggle(label,q));
    const choices=el("div","ci-facet-options"),footnote=el("small","ci-facet-count");
    const local=el("div","ci-facet-actions"),all=btn("Select matches","",()=>{for(const x of filtered().filter(o=>related[k].has(o.v)))draft[k].add(x.v);repaintFilters();}),clear=btn("Clear","",()=>{draft[k].clear();repaintFilters();});local.append(all,clear);
    card.append(q,local,choices,footnote);
    const entries=getOptions(k);
    function filtered(){const s=fold(q.value);return entries.filter(x=>(related[k].has(x.v)||draft[k].has(x.v))&&(!s||x.folded.includes(s)));}
    function paint(focusKey,focusValue){
     const matches=filtered(),scroll=choices.scrollTop;
     const pinned=matches.filter(o=>draft[k].has(o.v)),first=[...pinned,...matches.filter(o=>!draft[k].has(o.v))].slice(0,160);
     choices.replaceChildren();all.disabled=!matches.some(o=>related[k].has(o.v));clear.disabled=!draft[k].size;let focus=null;
     for(const item of first){
      const l=el("label","ci-choice"),b=el("input"),name=el("bdi","",item.label);name.dir="auto";b.type="checkbox";b.checked=draft[k].has(item.v);
      if(!related[k].has(item.v))l.append(el("small","ci-conflict","No matches with other filters"));
      b.onchange=()=>{if(b.checked)draft[k].add(item.v);else draft[k].delete(item.v);repaintFilters(k,item.v);};l.prepend(b,name);choices.append(l);
      if(k===focusKey&&item.v===focusValue)focus=b;
     }
     if(!matches.length)choices.append(el("p","ci-scope-note","No matching options."));
     choices.scrollTop=scroll;
     if(k===focusKey)(focus||q.parentElement.querySelector(".ci-search-icon"))?.focus({preventScroll:true});
     const n=draft[k].size;head.textContent=n?label+" ("+n+")":label;
     footnote.textContent=matches.length>first.length?"Showing "+first.length+" of "+matches.length+". Use search to narrow the list.":matches.length+" options";
    }
    q.oninput=()=>paint();facetPaints.push(paint);
   }
  }
  repaintFilters();
 }
 fab.onclick=()=>setMenu(popover.hidden);
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!popover.hidden){e.preventDefault();setMenu(false,true);}});
 document.addEventListener("click",e=>{if(!popover.hidden&&!fabWrap.contains(e.target))setMenu(false);});
 const fmt=[new Intl.NumberFormat("en",{maximumFractionDigits:2}),new Intl.NumberFormat("en",{maximumFractionDigits:2}),new Intl.NumberFormat("en",{minimumFractionDigits:2,maximumFractionDigits:3})];
 function refresh(){if(section.hidden)return;clearTimeout(timer);timer=null;const f={...chosen};if(!country)delete f.team;
 report=build(base,{role,year,personnel:key(),term:search.value,filters:f});allRows=flat(report.top);redraw();}
 const ranges=metricLabels.map(()=>[null,null]),rowHeight=34;
 let windowState=null,pendingFrame=0;
 const hasRange=()=>ranges[active].some(v=>v!==null);
 const rangeDialog=el("dialog","ci-filter-sheet ci-range"),rangeTitle=el("h3"),rangeHeader=el("div","ci-filter-head"),rangeForm=el("form","ci-range-form");
 rangeTitle.id="ci-range-title";rangeDialog.setAttribute("aria-labelledby",rangeTitle.id);
 const rangeInputs=["Minimum","Maximum"].map(name=>{const label=el("label","",name),x=el("input");x.type="number";x.step="any";label.append(x);rangeForm.append(label);return x;});
 const rangeActions=el("div","ci-filter-foot"),rangeStatus=el("span"),rangeApply=btn("Apply filter","ci-apply");
 rangeApply.type="submit";rangeStatus.setAttribute("role","status");rangeActions.append(rangeStatus,btn("Clear","",()=>{ranges[active]=[null,null];rangeDialog.close();redraw();}),rangeApply);
 rangeHeader.append(rangeTitle,btn("Close","ci-filter-close",()=>rangeDialog.close()));rangeForm.append(rangeActions);rangeDialog.append(rangeHeader,rangeForm);section.append(rangeDialog);
 rangeDialog.onclose=()=>table.querySelector('[data-ci-filter="total"]')?.focus({preventScroll:true});
 rangeForm.onsubmit=e=>{e.preventDefault();const [min,max]=rangeInputs.map(x=>x.value===""?null:x.valueAsNumber);if((min!==null&&!Number.isFinite(min))||(max!==null&&!Number.isFinite(max))||(min!==null&&max!==null&&min>max)){rangeStatus.textContent="Enter a valid range.";return;}ranges[active]=[min,max];rangeDialog.close();redraw();};
 function openRange(){rangeTitle.textContent="Filter Total · "+metricLabels[active];rangeStatus.textContent="";rangeInputs.forEach((x,i)=>{x.value=ranges[active][i]??"";});rangeDialog.showModal();}
 frame.addEventListener("scroll",()=>{if(!pendingFrame)pendingFrame=requestAnimationFrame(()=>{pendingFrame=0;paintWindow();});},{passive:true});
 if(root.ResizeObserver)new ResizeObserver(()=>paintWindow()).observe(frame);
 function redraw(){
  const [min,max]=ranges[active];
  visible=hasRange()?allRows.filter(r=>{const n=r.sums[active][12];return n!==null&&(min===null||n>=min)&&(max===null||n<=max);}):[...allRows];
  if(sort)visible.sort((a,b)=>{const {i,dir}=sort;if(i<4)return dir*collator.compare(a.labels[i],b.labels[i]);const x=a.sums[active][12],y=b.sums[active][12];return x===null?Number(y!==null):y===null?-1:dir*(x-y);});
  shown=hasRange()?summarizeVisible(report,visible):report;
  frame.scrollTop=0;draw();
 }
 function exportExcel(){
  if(timer)refresh();if(!report||!visible.length)return;
  try{
   const x=root.XLSX;if(!x?.utils||!x?.CFB||!x.write)throw Error("Excel tools are unavailable. Refresh and try again.");
   const filterRows=[["Year",year],["Representative type",report.mode==="salesman"?"Sales Rep":"Medical Rep"],["Included measures","Units, Bonus and Value"],["Search",search.value||"All"],["Exported rows",visible.length]];
   for(const [k,label] of fields){
    if(k==="team"&&!country){filterRows.push([label,"Not available for this role"]);continue;}
    const found=getOptions(k).filter(o=>chosen[k].has(o.v));
    if(found.length)for(const o of found)filterRows.push([label,o.label]);
    else filterRows.push([label,"All"]);
   }
   if(hasRange())filterRows.push(["Total · "+metricLabels[active],ranges[active].map(n=>n??"Any").join(" to ")]);
   saveExcel(makeExcel(x,shown,visible,year,filterRows),"Customers-by-Item-"+year+".xlsx");exportMessage.textContent="Excel exported";
  }catch(error){exportMessage.textContent=error?.message||"Export failed.";}
 }

 const cols=Array.from({length:13},(_,i)=>i),val=(x,i)=>x==null?"—":fmt[i].format(Math.abs(x)<1e-8?0:x);
 function renderApplied(){
  const total=filterCount(chosen)+Number(hasRange()),list=[],groups=[];
  if(hasRange()){const chip=btn("Total: "+ranges[active].map(n=>n??"Any").join(" to ")+" ×","ci-applied-chip",()=>{ranges[active]=[null,null];redraw();filterFab.focus({preventScroll:true});});list.push(chip);groups.push(chip);}
  applied.hidden=!total;
  if(!total){applied.replaceChildren();return;}
  for(const [k,label] of fields){
   if(!chosen[k].size||list.length>=36)continue;
   const category=el("div","ci-chip-category");category.setAttribute("role","group");category.setAttribute("aria-label",label);
   for(const item of getOptions(k)){
    if(!chosen[k].has(item.v))continue;
    if(list.length>=36)break;
    const text=label+": "+item.label;
    const chip=btn("","ci-applied-chip",()=>{
     const i=list.indexOf(chip),top=applied.scrollTop;
     chosen[k].delete(item.v);refresh();applied.scrollTop=top;
     const next=[...applied.querySelectorAll("button")];(next[Math.min(i,next.length-1)]||filterFab).focus({preventScroll:true});
    });
    const word=el("bdi","",text),x=el("span","ci-chip-x","×");word.dir="auto";x.setAttribute("aria-hidden","true");
    chip.title=text;chip.setAttribute("aria-label","Remove "+text);
    chip.append(word,x);list.push(chip);category.append(chip);
   }
   if(category.children.length)groups.push(category);
  }
  if(total>list.length)groups.push(btn("+"+(total-list.length)+" more","ci-applied-chip ci-chip-more",()=>{setMenu(false);openFilters();}));
  applied.replaceChildren(...groups);
 }
 function draw(){
  if(!report)return;
  const selected=metricLabels[active];modeLabel.textContent=selected;excel.disabled=!visible.length;exportMessage.textContent="";filterFab.textContent=filterCount(chosen)?"Filters · "+filterCount(chosen):"Filters";renderApplied();
  const symbol=el("span","ci-fab-icon","≡");symbol.setAttribute("aria-hidden","true");
  fab.replaceChildren(symbol,el("span","","Measure: "+selected),el("span","ci-fab-chevron","▴"));
  const cardMetrics=[["Sales value",val(shown.top.sums[2][12],2)],["Customers",fmt[0].format(shown.customers)],["Items",fmt[0].format(shown.items)]];
  if(active!==2)cardMetrics.unshift([selected,val(shown.top.sums[active][12],active)]);
  cards.replaceChildren(...cardMetrics.map(([label,value])=>{const x=el("div","ci-card");x.append(el("span","",label),el("strong","",value));return x;}));
  const columns=el("colgroup"),thead=el("thead"),subtotals=el("tr","ci-subtotals"),head=el("tr","ci-months");
  const names=[labels[0],labels[1],report.mode==="salesman"?"Sales Rep":"Medical Rep",labels[3]],widths=getWidths(names);
  table.style.width=widths.reduce((a,b)=>a+b,0)+"px";
  for(const width of widths){const col=el("col");col.style.setProperty("width",width+"px","important");columns.append(col);}
  const captionSub=el("th","ci-subtotal-label","Sales value subtotal");captionSub.scope="row";captionSub.colSpan=4;subtotals.append(captionSub);
  names.forEach((label,i)=>head.append(header(label,i,["group","item","person","customer"][i])));
  for(const i of cols){const name=months[i]||"Total",cell=measureCell(i,2,shown.top.sums[2]);cell.title=name+" sales value subtotal";subtotals.append(cell);
   if(i===12){head.append(header(name,16,"total"));continue;}
   const th=el("th","ci-num",name);th.scope="col";th.setAttribute("aria-label",name+" "+selected);head.append(th);}
  thead.append(subtotals,head);
  const body=el("tbody");
  if(visible.length){
   const total=el("tr","ci-grand"),heading=el("th","","Total "+selected);heading.scope="row";heading.colSpan=4;total.append(heading);
   for(const i of cols)total.append(measureCell(i,active,shown.top.sums[active]));
   const before=gap(),after=gap();body.append(total,before,after);windowState={body,before,after,start:-1,end:-1,rendered:[]};
  }else{windowState=null;const empty=el("tr"),td=el("td","ci-empty","No matching sales. Clear the search or change the filters.");td.colSpan=17;empty.append(td);body.append(empty);}
  caption.textContent="Customers by Item: "+selected;
  table.replaceChildren(caption,columns,thead,body);table.setAttribute("aria-rowcount",String(visible.length+3));
  status.textContent=fmt[0].format(visible.length)+" rows";paintWindow();
 }
 function measureCell(i,metric,data){const n=data[i];return el("td","ci-num "+(i===12?"ci-total ":"")+(n<0?"ci-negative":""),val(n,metric));}
 function header(label,i,k){
  const th=el("th",k==="total"?"ci-num ci-total":"ci-dimension");th.scope="col";
  th.setAttribute("aria-sort",sort?.i===i?(sort.dir===1?"ascending":"descending"):"none");
  const bar=el("div","ci-col-tools"),pair=el("span","ci-sort-pair");
  for(const dir of [1,-1]){
   const button=btn(dir===1?"▴":"▾","ci-col-btn",()=>{sort={i,dir};redraw();table.querySelector('[data-ci-sort="'+i+':'+dir+'"]')?.focus({preventScroll:true});});
   button.title="Sort "+label+(dir===1?" ascending":" descending");button.setAttribute("aria-label",button.title);button.setAttribute("aria-pressed",String(sort?.i===i&&sort.dir===dir));button.dataset.ciSort=i+":"+dir;pair.append(button);
  }
  const filter=btn("","ci-col-btn ci-col-funnel",()=>{setMenu(false);if(k==="total")openRange();else openFilters(k);});
  filter.dataset.ciFilter=k;filter.title="Filter "+label;filter.setAttribute("aria-label",filter.title);filter.setAttribute("aria-haspopup","dialog");filter.setAttribute("aria-pressed",String(k==="total"?hasRange():!!chosen[k].size));
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg"),path=document.createElementNS(svg.namespaceURI,"path");
  svg.setAttribute("viewBox","0 0 16 16");svg.setAttribute("aria-hidden","true");path.setAttribute("d","M2 3h12L9.3 8.3v3.3l-2.6 1.5V8.3z");svg.append(path);filter.append(svg);
  bar.append(el("span","",label),pair,filter);th.append(bar);return th;
 }
 const ctx=document.createElement("canvas").getContext("2d");
 function getWidths(names){
  const family=getComputedStyle(section).fontFamily;
  const width=(s,w=400)=>{if(!ctx)return [...s].length*10;ctx.font=w+" 12px "+family;return ctx.measureText(s).width;};
  const nMax=Array(13).fill(0),nMin=Array(13).fill(0),sample=names.map(()=>new Set());
  const extremes=arr=>arr.forEach((x,i)=>{if(x>nMax[i])nMax[i]=x;if(x<nMin[i])nMin[i]=x;});
  extremes(shown.top.sums[active]);for(const r of visible){r.labels.forEach((x,i)=>sample[i].add(x));extremes(r.sums[active]);}
  return [...names.map((n,i)=>{let w=Math.max([104,174,105,176][i],width(n,800)+88);for(const x of sample[i])w=Math.max(w,width(x)+31);return Math.ceil(w);}),
  ...cols.map(i=>Math.ceil(Math.max(i===12?width("Total",800)+88:42,width(val(nMax[i],active),800)+23,width(val(nMin[i],active),800)+23,width(val(shown.top.sums[2][i],2),800)+23)))];
 }
 function gap(){const tr=el("tr","ci-row-gap"),td=el("td");td.colSpan=17;tr.setAttribute("aria-hidden","true");tr.append(td);return tr;}
 function paintWindow(){
  if(!windowState)return;
  const {body,before,after}=windowState;
  const start=Math.max(0,Math.min(visible.length-1,Math.floor(frame.scrollTop/rowHeight)-18));
  const end=Math.min(visible.length,start+Math.max(45,Math.ceil(frame.clientHeight/rowHeight)+39));
  if(start===windowState.start&&end===windowState.end)return;
  windowState.rendered.forEach(n=>n.remove());Object.assign(windowState,{start,end,rendered:[]});
  const frag=document.createDocumentFragment();
  for(let i=start;i<end;i++){
   const row=visible[i],tr=el("tr","ci-viewport-row"+(i%2?" ci-alt":""));tr.setAttribute("aria-rowindex",String(i+4));
   row.labels.forEach(label=>{const cell=el("td","ci-dimension"),name=el("bdi","",label);name.dir="auto";cell.append(name);tr.append(cell);});
   for(const j of cols)tr.append(measureCell(j,active,row.sums[active]));frag.append(tr);windowState.rendered.push(tr);
  }
  before.firstChild.style.height=start*rowHeight+"px";after.firstChild.style.height=(visible.length-end)*rowHeight+"px";body.insertBefore(frag,after);
 }

 yearInput.onchange=()=>changeYear(yearInput.value);
 if(mode)mode.onchange=()=>{chosen.person.clear();refresh();};
 search.oninput=()=>{globalSearch.classList.toggle("ci-search-active",!!search.value.trim());clearTimeout(timer);timer=setTimeout(refresh,170);};
 section.addEventListener("customer-items-open",()=>{if(!report)refresh();});
 return section;
}
const api={build,flat,summarizeVisible,excelRows,makeExcel,relatedOptions,mount};if(typeof module!=="undefined")module.exports=api;else root.DadCustomerItems=api;
})(globalThis);
