/* Old Layout: a read-only projection of the dashboard's already-authorized rows. */
(function (root) {
  "use strict";
  const columns = [
    {key:"date",label:"Transaction Date",type:"date"},
    {key:"customer",label:"Cust Name",type:"text"},
    {key:"item",label:"Item Name",type:"text"},
    {key:"value",label:"Value",type:"number"},
    {key:"units",label:"Units",type:"number"}
  ];
  const salesmanColumn={key:"salesman",label:"Salesman",type:"text"};
  const byKey = Object.fromEntries([...columns,salesmanColumn].map(column => [column.key,column]));
  const compare = new Intl.Collator(["en","ar"], {numeric:true,sensitivity:"base"}).compare;
  const decimal = new Intl.NumberFormat("en-GB", {minimumFractionDigits:2,maximumFractionDigits:3});
  const quantity = new Intl.NumberFormat("en-GB", {maximumFractionDigits:6});
  const dateLabel = value => value ? value.split("-").reverse().join("/") : "—";
  const label = (row,key) => key==="customer" ? row.customerName || row.customer : row[key];
  const searchKey = text => String(text??"").normalize("NFKC").toLowerCase()
    .replace(/[\u064b-\u065f\u0670\u0640]/g,"").replace(/[أإآ]/g,"ا").trim();
  const valueLabel = (row,key) => {
    const value = label(row,key);
    if (value==null || value==="") return "—";
    if (key==="date") return dateLabel(value);
    if (key==="value") return decimal.format(value);
    if (key==="units") return quantity.format(value);
    return String(value);
  };
  const isRange = key => ["number","date"].includes(byKey[key].type);
  const active = filter => filter instanceof Set ? filter.size>0 : !!filter && (filter.min!==null || filter.max!==null);
  function select(rows, from, to, filters={}, except="") {
    if (!from || !to || from>to) return [];
    const entries = Object.entries(filters).filter(([key,filter]) => key!==except && active(filter));
    return rows.filter(row => row.date>=from && row.date<=to && entries.every(([key,filter]) => {
      const value = row[key];
      if (filter instanceof Set) return filter.has(value);
      return value != null && (filter.min===null || value>=filter.min) && (filter.max===null || value<=filter.max);
    }));
  }
  function sorted(rows,{key="date",direction="desc"}={}) {
    const order = direction==="asc" ? 1 : -1;
    return [...rows].sort((a,b) => {
      const x=label(a,key), y=label(b,key);
      return order*(typeof x==="number"&&typeof y==="number"?x-y:compare(String(x??""),String(y??"")));
    });
  }
  function mount({rows,years,year,availableYears=[year],changeYear,showSalesman=false}) {
    const reportColumns=showSalesman?[...columns.slice(0,2),salesmanColumn,...columns.slice(2)]:columns;
    const dashboard=document.getElementById("dashboard"), sales=document.getElementById("salesView");
    if (!dashboard || !sales) return null;
    const $ = (tag,classes,content) => {
      const node=document.createElement(tag);
      if (classes) node.className=classes;
      if (content!=null) node.textContent=content;
      return node;
    };
    const button=(content,classes,onClick,title)=> {
      const node=$("button",classes,content); node.type="button";
      if(title){node.title=title;node.setAttribute("aria-label",title);}
      if(onClick)node.onclick=onClick;
      return node;
    };
    const tab = () => {
      const node=button("Old Layout","",null);
      node.dataset.tab="old-layout";node.setAttribute("aria-pressed","false");
      node.setAttribute("aria-controls","oldLayout");
      return node;
    };
    dashboard.querySelector(":scope > nav.presets")?.append(tab());
    const mobileNav=dashboard.querySelector(":scope > .mobile-nav");
    if(mobileNav){
      const salesTab=button("Sales","ol-mobile-sales",null,"Sales dashboard");
      salesTab.dataset.tab="sales";salesTab.setAttribute("aria-controls","salesView");
      salesTab.setAttribute("aria-pressed","false");
      mobileNav.prepend(salesTab);
      mobileNav.append(tab());
    }
    const section=$("section","old-layout");section.id="oldLayout";section.hidden=true;section.setAttribute("aria-label","Old Layout");
    sales.after(section);
    const gate=$("div","ol-rotate");
    const rotateAction=button("Rotate","ol-primary ol-rotate-action",rotateScreen);
    const rotateStatus=$("p","ol-rotate-status");rotateStatus.setAttribute("role","status");rotateStatus.hidden=true;
    gate.append($("span","ol-rotate-icon","⟳"),$("h2","","Rotate your device"),
      $("p","","Tap Rotate to open Old Layout in landscape."),rotateAction,rotateStatus);
    const report=$("div","ol-report");
    section.append(gate,report);
    const hero=$("div","ol-hero");
    const identity=$("div","ol-identity"), h=$("h2","","Old Layout");h.id="oldLayoutTitle";
    identity.append($("div","ol-eyebrow","DAD SALES  /  CLASSIC REPORT"),h,$("p","","Every transaction, in the layout you know."));
    const ranges=$("div","ol-ranges");
    const periodButtons=$("div");periodButtons.hidden=true;
    const applyPeriod=(mode)=>{
      const bounds=root.SalesYears.bounds(years,year);
      from.value=mode==="month"?bounds.month:bounds.start;to.value=bounds.end;
      setPreset(mode);render(true);
    };
    function setPreset(mode){
      mtd.classList.toggle("active",mode==="month");
      ytd.classList.toggle("active",mode==="year");
    }
    const historical=availableYears.some(value=>value>year);
    const mtd=button(historical?root.SalesYears.monthLabel(year,"",years):"MTD","",()=>applyPeriod("month"));
    const ytd=button(historical?"Full year":"YTD","",()=>applyPeriod("year"));
    mtd.dataset.oldPreset="month";ytd.dataset.oldPreset="year";
    periodButtons.append(mtd,ytd);
    const field=(caption,input)=>{const node=$("label");node.append($("span","",caption),input);return node;};
    const from=$("input"),to=$("input");from.type=to.type="date";
    from.onchange=to.onchange=()=>{setPreset(null);render(true);};
    const yearSelect=$("select");
    for(const value of new Set(availableYears)) yearSelect.add(new Option(value,value));
    yearSelect.value=year;yearSelect.onchange=()=>{if(yearSelect.value!==year)changeYear(yearSelect.value);};
    const rangeFields=$("div","ol-range-fields");
    rangeFields.append(field("Year",yearSelect),field("From",from),field("To",to));
    const unlockRotate=button("Unlock rotation","ol-pill ol-unlock-rotate",leaveRotation);
    unlockRotate.hidden=true;
    ranges.append(periodButtons,rangeFields);hero.append(identity,ranges,unlockRotate);report.append(hero);
    const stats=$("div","ol-stats");stats.setAttribute("aria-label","Key performance indicators");
    const metrics = [
      ["Net sales","JOD · sales less returns"],
      ["Active customers","Positive net sales"],
      ["Items sold","Positive net units"],
      ["Net units","One SKU only"]
    ].map(([name,hint])=>{
      const card=$("article","ol-kpi"), number=$("strong","","—");
      card.append($("span","",name),number,$("small","",hint));stats.append(card);return number;
    });
    const mobileStats=$("div","ol-mobile-strip");
    const mobileNet=$("strong","","—"), mobileCount=$("strong","","0");
    const quickMetric=(text,value)=>{
      const node=$("div","ol-quick-stat");node.append($("span","",text),value);return node;
    };
    const detailsToggle=button("Details","ol-pill ol-details-toggle",()=>{
      const hidden=!mobileDetails.hidden;
      mobileDetails.hidden=hidden;detailsToggle.setAttribute("aria-expanded",String(!hidden));
    });
    detailsToggle.setAttribute("aria-label","Details");detailsToggle.setAttribute("aria-expanded","false");detailsToggle.setAttribute("aria-controls","oldLayoutMobileDetails");
    const mobileDetails=$("div","ol-mobile-details");mobileDetails.id="oldLayoutMobileDetails";mobileDetails.hidden=true;
    const extraMetrics=["Active customers","Items sold","Net units"].map(text=>{
      const value=$("strong","","—");mobileDetails.append(quickMetric(text,value));return value;
    });
    const fabSlot=$("div","ol-fab-slot");
    mobileStats.append(quickMetric("Net sales · JOD",mobileNet),quickMetric("Transactions",mobileCount),detailsToggle,fabSlot);
    report.append(stats,mobileStats,mobileDetails);
    const frame=$("div","ol-frame"), bar=$("div","ol-bar"), info=$("div","ol-info"), tools=$("div","ol-tools");
    const tally=$("span","ol-tally");tally.setAttribute("role","status");
    info.append($("strong","","Sales transactions"),tally);
    bar.append(info,tools);
    let filters={}, order=reportColumns.map(c=>c.key), sort={key:"date",direction:"desc"}, result=[], ready=false;
    // A single continuous list. Use a render window on large account reports to avoid a huge DOM.
    const rowHeight=38, renderAllLimit=1000, overscan=12;
    let virtual=false, paintedStart=-1, paintedEnd=-1, paintFrame=0;
    const resetFilters=()=>{filters={};render(true);};
    const clear=button("Clear filters","ol-pill",resetFilters);
    const resetLayout=button("Reset layout","ol-pill",()=>{
      order=reportColumns.map(c=>c.key);sort={key:"date",direction:"desc"};render(true);scroll.scrollLeft=0;
    });
    const jump = (icon,name,x,y) => button(icon,"ol-arrow",()=>scrollByAmount(x,y),name);
    const arrows=$("div","ol-arrows");
    const horizontal=[jump("←","Scroll columns left",-1,0),jump("→","Scroll columns right",1,0)];
    const vertical=[jump("↑","Scroll rows up",0,-1),jump("↓","Scroll rows down",0,1)];
    arrows.append(...horizontal,...vertical);arrows.hidden=true;
    tools.append(resetLayout,clear,arrows);frame.append(bar);
    const chips=$("div","ol-chips");chips.setAttribute("aria-label","Active column filters");frame.append(chips);
    const scroll=$("div","ol-scroll");scroll.tabIndex=0;scroll.setAttribute("role","region");scroll.setAttribute("aria-label","Scrollable sales transactions");
    const table=$("table","ol-table");table.setAttribute("aria-label","Old Layout sales transactions");
    const head=$("thead"),headers=$("tr"),body=$("tbody");head.append(headers);table.append(head,body);scroll.append(table);frame.append(scroll);
    report.append(frame);

    // Use device orientation rather than viewport aspect ratio when the soft keyboard opens.
    const orientation=matchMedia("(orientation: portrait)");
    function orient(){
      const type=root.screen?.orientation?.type;
      const handheld=Object.hasOwn(document.documentElement.dataset,"dadHandheld") ||
        (navigator.maxTouchPoints>0 && matchMedia("(pointer: coarse)").matches && Math.min(screen.width,screen.height)<=1024);
      const portrait=type ? type.startsWith("portrait") :
        (typeof root.orientation==="number" ? root.orientation%180===0 : orientation.matches);
      section.toggleAttribute("data-ol-handheld",handheld);
      scroll.tabIndex=handheld?-1:0;
      gate.hidden=!(handheld&&portrait);
      report.hidden=!gate.hidden;
      if(!gate.hidden && menu.open) menu.close();
      if(gate.hidden && !section.hidden && !ready){ready=true;render(true);}
    }
    let ownsFullscreen=false, ownsLock=false, rotating=false;
    const stillHere=()=>!dashboard.hidden&&!section.hidden;
    function rotationFeedback(text){rotateStatus.textContent=text;rotateStatus.hidden=!text;}
    async function leaveRotation(){
      if(ownsLock){
        ownsLock=false;
        try{root.screen?.orientation?.unlock?.();}catch{/* Allow manual rotation if unsupported. */}
      }
      unlockRotate.hidden=true;
      if(ownsFullscreen){
        ownsFullscreen=false;
        if(document.fullscreenElement===document.documentElement){
          try{await document.exitFullscreen();}catch{/* It may already be exiting. */}
        }
      }
      orient();
    }
    async function rotateScreen(){
      if(rotating||!stillHere())return;
      const system=root.screen?.orientation;
      const node=document.documentElement;
      const canFullscreen=()=>!document.fullscreenElement&&typeof node.requestFullscreen==="function"&&document.fullscreenEnabled!==false;
      const installed=navigator.standalone===true||matchMedia("(display-mode: standalone)").matches||
        matchMedia("(display-mode: fullscreen)").matches;
      const goFullscreen=async()=>{await node.requestFullscreen();ownsFullscreen=document.fullscreenElement===node;};
      const manual="This device can’t rotate from inside the app. Turn off rotation lock, then turn your phone sideways.";
      if(typeof system?.lock!=="function"){rotationFeedback(manual);return;}
      rotating=true;rotateAction.disabled=true;rotationFeedback("Switching to landscape…");
      try{
        // Mobile browser tabs commonly require fullscreen before accepting orientation lock.
        if(!installed&&canFullscreen())await goFullscreen();
        if(!stillHere()){await leaveRotation();return;}
        try{await system.lock("landscape");}
        catch(error){
          if(!stillHere()||!canFullscreen())throw error;
          await goFullscreen();
          if(!stillHere()){await leaveRotation();return;}
          await system.lock("landscape");
        }
        ownsLock=true;
        if(!stillHere()){await leaveRotation();return;}
        unlockRotate.hidden=false;
        orient();
        if(report.hidden)rotationFeedback("The layout opens when the device switches to landscape. If it stays upright, turn your phone sideways.");
        else {rotationFeedback("");section.scrollIntoView({block:"start"});}
      }catch{
        await leaveRotation();
        if(stillHere()&&report.hidden)rotationFeedback(manual);
      }finally{rotating=false;rotateAction.disabled=false;}
    }
    document.addEventListener("fullscreenchange",()=>{
      if(ownsFullscreen&&!document.fullscreenElement)void leaveRotation();
    });
    const visibility=new MutationObserver(()=>{
      if(!stillHere()){
        if(ownsFullscreen||ownsLock)void leaveRotation();
        rotationFeedback("");
      }
    });
    for(const target of [dashboard,section])visibility.observe(target,{attributes:true,attributeFilter:["hidden"]});
    const menu=$("dialog","ol-menu");menu.setAttribute("aria-labelledby","olMenuTitle");section.append(menu);
    menu.addEventListener("click",event=>{if(event.target===menu)menu.close();});
    function scrollByAmount(x,y){
      scroll.scrollBy({left:x*Math.max(120,scroll.clientWidth*.68),top:y*Math.max(100,scroll.clientHeight*.70),
        behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
    }
    function syncScrollControls(){
      if(section.hidden||report.hidden)return;
      if(section.hasAttribute("data-ol-handheld")){arrows.hidden=true;return;}
      const hasHorizontal=scroll.scrollWidth-scroll.clientWidth>2;
      const hasVertical=scroll.scrollHeight-scroll.clientHeight>2;
      for(const control of horizontal) control.hidden=!hasHorizontal;
      for(const control of vertical) control.hidden=!hasVertical;
      arrows.hidden=!hasHorizontal&&!hasVertical;
    }
    function queuePaint(){
      if(!virtual||paintFrame||!ready||section.hidden||report.hidden)return;
      paintFrame=root.requestAnimationFrame(()=>{paintFrame=0;paintRows();});
    }
    scroll.addEventListener("scroll",queuePaint,{passive:true});
    root.addEventListener("scroll",()=>{
      if(section.hasAttribute("data-ol-handheld"))queuePaint();
    },{passive:true});
    function paintRows(force=false){
      if(section.hidden||report.hidden)return;
      const handheld=section.hasAttribute("data-ol-handheld");
      const scrolled=handheld?Math.max(0,-body.getBoundingClientRect().top):scroll.scrollTop;
      const visibleHeight=handheld?root.innerHeight:scroll.clientHeight;
      const start=virtual?Math.max(0,Math.min(result.length-1,Math.floor(scrolled/rowHeight))-overscan):0;
      const end=virtual?Math.min(result.length,start+Math.ceil(visibleHeight/rowHeight)+2*overscan):result.length;
      if(!force&&start===paintedStart&&end===paintedEnd)return;
      paintedStart=start;paintedEnd=end;
      const fragment=document.createDocumentFragment();
      const spacer=height=>{
        const row=$("tr","ol-spacer"),cell=$("td");
        row.setAttribute("aria-hidden","true");cell.colSpan=reportColumns.length;
        cell.style.setProperty("--ol-spacer-height",height+"px");row.append(cell);fragment.append(row);
      };
      if(start)spacer(start*rowHeight);
      for(let i=start;i<end;i++){
        const row=result[i], line=$("tr",i%2?"ol-striped":"");
        if(virtual)line.setAttribute("aria-rowindex",String(i+2));
        for(const key of order){
          const value=valueLabel(row,key), cell=$("td",byKey[key].type==="number"?"ol-number":"");
          if(key==="date")cell.classList.add("ol-date");
          if(byKey[key].type==="number"&&row[key]<0)cell.classList.add("ol-negative");
          const text=$("bdi","",value);text.dir="auto";cell.title=value;cell.append(text);line.append(cell);
        }
        fragment.append(line);
      }
      if(end<result.length)spacer((result.length-end)*rowHeight);
      if(!result.length){
        const row=$("tr"), cell=$("td","ol-empty",from.value&&to.value&&from.value<=to.value?
          "No transactions match these filters.":"Choose a valid date range.");
        cell.colSpan=reportColumns.length;row.append(cell);fragment.append(row);
      }
      body.replaceChildren(fragment);
      syncScrollControls();
    }
    function paintHead(){
      headers.replaceChildren();
      for(const key of order){
        const th=$("th");th.scope="col";th.dataset.col=key;
        if(sort.key===key)th.setAttribute("aria-sort",sort.direction==="asc"?"ascending":"descending");
        const control=button("","ol-column",()=>openColumn(key),"Filter and sort "+byKey[key].label);
        control.setAttribute("aria-haspopup","dialog");control.dataset.column=key;
        if(active(filters[key]))control.classList.add("ol-filtered");
        const icon=$("span","ol-filter-icon",active(filters[key])?"●":"▾");icon.setAttribute("aria-hidden","true");
        control.append($("span","",byKey[key].label));
        if(sort.key===key){const mark=$("span","ol-sort-mark",sort.direction==="asc"?"↑":"↓");mark.setAttribute("aria-hidden","true");control.append(mark);}
        control.append(icon);th.append(control);headers.append(th);
      }
    }
    function render(reset){
      if(section.hidden || report.hidden) {ready=false;return;}
      ready=true;
      const matched=select(rows,from.value,to.value,filters);
      result=sorted(matched,sort);
      virtual=result.length>renderAllLimit;
      table.classList.toggle("ol-virtual",virtual);
      if(virtual)table.setAttribute("aria-rowcount",String(result.length+1));
      else table.removeAttribute("aria-rowcount");
      if(reset){
        if(section.hasAttribute("data-ol-handheld")){
          if(table.getBoundingClientRect().top<0) table.scrollIntoView({block:"start"});
        }else scroll.scrollTop=0;
      }
      const total=root.Sales.metrics(matched), oneSku=matched.length>0&&matched.every(row=>row.item===matched[0].item);
      metrics[0].textContent=decimal.format(total.net);
      metrics[1].textContent=quantity.format(total.customers);
      metrics[2].textContent=quantity.format(total.items);
      metrics[3].textContent=oneSku?quantity.format(total.units):"—";
      mobileNet.textContent=metrics[0].textContent;
      mobileCount.textContent=quantity.format(result.length);
      extraMetrics.forEach((node,index)=>{node.textContent=metrics[index+1].textContent;});
      extraMetrics[2].title=oneSku?"":"Net units are shown when one SKU is selected.";
      tally.textContent=mobileCount.textContent+(result.length===1?" line":" lines");
      chips.replaceChildren();
      for(const [key,value] of Object.entries(filters)) if(active(value)){
        const detail = value instanceof Set ? quantity.format(value.size)+" selected" :
          [value.min!==null?"≥ "+(key==="date"?dateLabel(value.min):quantity.format(value.min)):"",
           value.max!==null?"≤ "+(key==="date"?dateLabel(value.max):quantity.format(value.max)):""].filter(Boolean).join(" · ");
        chips.append(button(byKey[key].label+": "+detail+" ×","ol-chip",()=>{delete filters[key];render(true);},"Clear "+byKey[key].label+" filter"));
      }
      chips.hidden=!chips.childElementCount;clear.disabled=!chips.childElementCount;
      paintHead();paintRows(true);
    }
    function openColumn(key){
      const {label:title}=byKey[key];
      menu.replaceChildren();
      const top=$("div","ol-menu-top"), heading=$("h3","",title);heading.id="olMenuTitle";
      top.append(heading,button("×","ol-arrow",()=>menu.close(),"Close column options"));
      const sorts=$("div","ol-menu-actions"), moves=$("div","ol-menu-actions");
      const orderChange=direction=>{sort={key,direction};menu.close();render(true);headers.querySelector('[data-column="'+key+'"]')?.focus({preventScroll:true});};
      for(const [direction,caption] of [["asc","↑ Ascending"],["desc","↓ Descending"]]){
        const control=button(caption,"ol-pill",()=>orderChange(direction));control.setAttribute("aria-pressed",String(sort.key===key&&sort.direction===direction));sorts.append(control);
      }
      for(const [offset,caption] of [[-1,"← Move column left"],[1,"Move column right →"]]){
        const index=order.indexOf(key), dest=index+offset;
        const control=button(caption,"ol-pill",()=>{
          [order[index],order[dest]]=[order[dest],order[index]];menu.close();render(false);
          const focus=headers.querySelector('[data-column="'+key+'"]');focus?.focus();
        });
        control.disabled=dest<0||dest>=order.length;moves.append(control);
      }
      menu.append(top,sorts,moves,$("div","ol-menu-label","Filter values"));
      let read;
      const stored=filters[key];
      if(isRange(key)){
        const min=$("input"),max=$("input");min.type=max.type=key==="date"?"date":"number";
        min.step=max.step="any";min.value=stored?.min??"";max.value=stored?.max??"";
        const grid=$("div","ol-range-fields");grid.append(field(key==="date"?"From":"Minimum",min),field(key==="date"?"To":"Maximum",max));menu.append(grid);
        read=()=>{
          const pick=input=>input.value===""?null:(key==="date"?input.value:input.valueAsNumber);
          if(!min.reportValidity()||!max.reportValidity())return;
          const filter={min:pick(min),max:pick(max)};
          if(filter.min!==null&&filter.max!==null&&filter.min>filter.max){
            max.setCustomValidity("The maximum must be at least the minimum.");max.reportValidity();max.setCustomValidity("");return;
          }
          return filter;
        };
      }else{
        const selected=new Set(stored??[]);
        const choices=new Map();
        const optionLabel=row=>String(label(row,key)||"—");
        for(const row of select(rows,from.value,to.value,filters,key))choices.set(row[key],optionLabel(row));
        if(selected.size)for(const row of rows)if(selected.has(row[key])&&!choices.has(row[key]))choices.set(row[key],optionLabel(row));
        const options=[...choices].sort((a,b)=>compare(a[1],b[1]));
        const search=$("input");search.type="search";search.placeholder="Search "+title;search.setAttribute("aria-label","Search "+title);
        const list=$("div","ol-options"), summary=$("div","ol-options-summary");
        function paint(){
          const term=searchKey(search.value), matches=options.filter(([value,text])=>searchKey(text).includes(term)||(key==="customer"&&searchKey(value).includes(term)));
          list.replaceChildren();summary.textContent=quantity.format(selected.size)+" selected";
          for(const [value,text] of matches.slice(0,180)){
            const line=$("label","ol-option"),input=$("input"),content=$("bdi","",text);input.type="checkbox";input.checked=selected.has(value);
            input.onchange=()=>{if(input.checked)selected.add(value);else selected.delete(value);summary.textContent=quantity.format(selected.size)+" selected";};
            content.dir="auto";line.append(input,content);list.append(line);
          }
          if(!matches.length)list.append($("p","","No matching values."));
          if(matches.length>180)list.append($("p","","Showing the first 180 results. Search to narrow the list."));
        }
        search.oninput=paint;paint();menu.append(search,summary,list);
        read=()=>selected;
      }
      const actions=$("div","ol-menu-foot");
      function apply(clear){
        const value=clear?null:read();
        if(!clear&&value===undefined)return;
        if(active(value))filters[key]=value;else delete filters[key];
        menu.close();render(true);
        headers.querySelector('[data-column="'+key+'"]')?.focus({preventScroll:true});
      }
      actions.append(button("Clear column filter","ol-pill",()=>apply(true)),button("Apply filter","ol-primary",()=>apply(false)));
      menu.append(actions);menu.showModal();
    }
    orientation.addEventListener?.("change",orient);
    root.screen?.orientation?.addEventListener?.("change",orient);
    const resize=()=>{orient();queuePaint();syncScrollControls();};
    root.addEventListener("resize",resize);
    if(root.ResizeObserver) new ResizeObserver(()=>{queuePaint();syncScrollControls();}).observe(scroll);
    section.addEventListener("old-layout-open",()=>{
      if(!from.value){
        const bounds=root.SalesYears.bounds(years,year);
        from.value=bounds.start;to.value=bounds.end;setPreset("year");
      }
      orient();if(!report.hidden&&!ready)render(true);else{queuePaint();syncScrollControls();}
    });
    return section;
  }
  root.DadOldLayout={columns,select,sorted,valueLabel,mount};
  if(typeof module!=="undefined")module.exports=root.DadOldLayout;
})(typeof window!=="undefined" ? window : globalThis);
