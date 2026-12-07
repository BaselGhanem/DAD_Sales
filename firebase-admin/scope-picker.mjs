const label = x => typeof x==="string"?x.trim():"";
const collator = new Intl.Collator("en",{sensitivity:"base",numeric:true});
const safeId = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const territoryTeam = "territory:v1:team:";

function teamsOf(profiles){
 const result=new Set();
 const add=v=>{
  const t=label(v);
  if(t.startsWith(territoryTeam)){
   try{const value=JSON.parse(t.slice(territoryTeam.length));if(label(value))result.add(label(value));}catch{}
  }else if(t&&!t.startsWith("__territory_")&&!t.startsWith("territory:v1:"))result.add(t);
 };
 for(const p of profiles){add(p.team);if(Array.isArray(p.teams))p.teams.forEach(add);}
 return [...result].sort(collator.compare);
}
export function buildScopeOptions(profiles){
 const valid=profiles.filter(p=>p&&safeId.test(p.id??"")&&p.uid==="dad-"+p.id&&label(p.name));
 const byRole=role=>{
  const roster=valid.filter(p=>p.role===role),counts=new Map();
  for(const p of roster)counts.set(label(p.name),(counts.get(label(p.name))??0)+1);
  return roster.map(p=>{
   const name=label(p.name),dup=counts.get(name)>1,team=label(p.team),details=[];
   if(team&&!team.startsWith("__territory_"))details.push(team);
   if(dup)details.push(p.id);
   if(p.active===false)details.push("Inactive");
   if(dup&&role==="rep")details.push("Duplicate name needs review");
   return {id:p.id,name,detail:details.join(" · "),disabled:dup&&role==="rep"};
  }).sort((a,b)=>collator.compare(a.name,b.name)||collator.compare(a.id,b.id));
 };
 return {supervisors:byRole("supervisor"),reps:byRole("rep"),teams:teamsOf(valid)};
}
export function publishedYears(masters,distributions){
 return masters.filter(({id,data:m})=>{
  const y=id.match(/^staging-(20\d{2})$/)?.[1],d=y?distributions.get(y):null;
  return y&&m?.schema===1&&d?.schema===1&&m.year===y&&d.year===y&&typeof m.revision==="string"&&!!m.revision&&typeof d.revision==="string"&&!!d.revision&&d.sourceRevision===m.revision;
 }).map(({id})=>id.slice(8)).sort((a,b)=>b.localeCompare(a));
}

export function mountScopePicker({root,readDirectory,readYears,readWorkbookTeams,onChange}){
 const find=id=>root.querySelector("#"+id);
 const panel=find("territory-options"),supervisor=find("territory-supervisor"),mode=find("territory-mode"),year=find("territory-year");
 const list=find("territory-reps"),legend=find("territory-list-label"),count=find("scope-count"),notice=find("scope-directory-status");
 const resetBtn=find("scope-clear"),retry=find("scope-retry");
 let directory=null, years=null, loading=null, generation=0, bookTeams=null, busy=false, selection=new Set(), workbook=null, bookLoading=false, bookError="";
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
 function renderOptions(select,items,placeholder){
  const previous=select.value;select.replaceChildren(new Option(placeholder,""));
  for(const {value,text} of items)select.append(new Option(text,value));
  if([...select.options].some(o=>o.value===previous))select.value=previous;
 }
 function render(){
  renderOptions(supervisor,(directory?.supervisors??[]).map(p=>({value:p.id,text:p.name+(p.detail?" · "+p.detail:"")})),"Choose a supervisor");
  const yearWas=year.value;
  renderOptions(year,(years??[]).map(v=>({value:v,text:v})),years?.length?"Choose a year":"No published year available");
  const current=String(new Date().getFullYear());
  if(!yearWas&&!year.value){if(years?.includes(current))year.value=current;else if(years?.length===1)year.value=years[0];}
  const isTeams=mode.value==="teams",isBook=isTeams&&workbook!==null;
  legend.textContent=isTeams?(isBook?"Choose teams · from workbook":"Choose teams · from account directory"):"Choose representatives";
  const available=isTeams?(isBook?(bookTeams??[]):(directory?.teams??[])).map(k=>({id:k,name:k})):directory?.reps??[];
  const valid=new Set(available.filter(v=>!v.disabled).map(v=>v.id));
  if(!bookLoading)selection=new Set([...selection].filter(v=>valid.has(v)));
  list.replaceChildren();
  if(!available.length){
   list.append(el("p",bookLoading?"Checking team names in your workbook…"
    :bookError&&isBook?bookError:loading?"Loading choices…"
    :isTeams?"No team names are available for this source.":"No representative choices are available.","scope-empty"));
  }
  for(const p of available){
   const item=el("label",undefined,"scope-option"),control=el("input"),content=el("span",undefined,"scope-option-content");
   control.type="checkbox";control.value=p.id;control.checked=selection.has(p.id);
   control.disabled=busy||!!p.disabled;control.dataset.ineligible=p.disabled?"1":"0";
   content.append(el("strong",p.name));
   if(p.detail)content.append(el("small",p.detail));
   item.append(control,content);item.classList.toggle("is-selected",control.checked);list.append(item);
   control.onchange=()=>{
    if(control.checked&&selection.size>=20){control.checked=false;notice.textContent="Choose up to 20 entries.";return;}
    if(control.checked)selection.add(p.id);else selection.delete(p.id);
    item.classList.toggle("is-selected",control.checked);update();onChange();
   };
  }
  update();
 }
 function state(){
  const ids=[...selection],id=supervisor.value,isTeams=mode.value==="teams";
  const any=!!id||ids.length>0;
  return {sup:id,entries:ids,year:year.value,mode:mode.value,ready:!!id&&!(isTeams&&bookLoading)&&ids.length>=(isTeams?2:1),any};
 }
 function update(){
  const s=state();
  count.textContent=s.any ? s.entries.length+" selected · "+(s.ready?"Included":"Incomplete") : "Optional · No scope change";
  count.dataset.state=s.ready?"ready":s.any?"partial":"idle";
  resetBtn.disabled=busy||!s.any;
 }
 async function load(){
  if(directory&&years!==null||loading)return;
  const token=generation; notice.textContent="Loading administrator choices…";retry.hidden=true;
  const thisLoad=Promise.allSettled([directory?Promise.resolve(directory):readDirectory(),years!==null?Promise.resolve(years):readYears()]);
  loading=thisLoad;render();
  const [people,releases]=await thisLoad;
  if(token!==generation)return;
  loading=null;
  if(people.status==="fulfilled")directory=people.value;
  if(releases.status==="fulfilled")years=releases.value;
  const failed=[people,releases].some(r=>r.status==="rejected");
  notice.textContent=failed?"Some options could not load. Retry to fetch the missing list.":"Choices loaded. Scope changes are included only after analysis and confirmation.";
  retry.hidden=!failed;
  render();onChange();
 }
 async function workbookChanged(file){
  if(workbook===file&&bookLoading)return;
  workbook=file??null;bookTeams=null;bookError="";bookLoading=false;
  if(mode.value!=="teams"||(!panel.open&&!selection.size))return;
  if(!workbook){render();onChange();return;}
  const token=generation, selectedFile=workbook;
  bookLoading=true;render();onChange();
  try{
   const data=await readWorkbookTeams(selectedFile);
   if(token!==generation||workbook!==selectedFile)return;
   bookTeams=[...new Set(data.map(label).filter(Boolean))].sort(collator.compare);
  }catch(e){
   if(token!==generation||workbook!==selectedFile)return;
   bookError=e?.message||"Could not read team names from this workbook.";
  }finally{
   if(token===generation&&workbook===selectedFile){bookLoading=false;render();onChange();}
  }
 }
 function reset({forget=false}={}){
  generation++;loading=null;selection.clear();workbook=null;bookTeams=null;bookLoading=false;bookError="";
  if(forget){directory=null;years=null;}
  supervisor.value="";mode.value="reps";year.value="";notice.textContent="Open to load choices.";retry.hidden=true;
  render();
 }
 function setBusy(value){
  busy=value;supervisor.disabled=value;mode.disabled=value;year.disabled=value;retry.disabled=value;
  for(const input of list.querySelectorAll("input"))input.disabled=value||input.dataset.ineligible==="1";
  update();
 }
 panel.addEventListener("toggle",()=>{if(panel.open){load();if(workbook&&mode.value==="teams"&&!bookTeams&&!bookLoading)workbookChanged(workbook);}});
 retry.addEventListener("click",load);
 resetBtn.addEventListener("click",()=>{selection.clear();supervisor.value="";render();onChange();});
 supervisor.addEventListener("change",()=>{update();onChange();});
 year.addEventListener("change",onChange);
 mode.addEventListener("change",()=>{selection.clear();render();onChange();if(mode.value==="teams"&&workbook)workbookChanged(workbook);});
 return {state,setBusy,reset,workbookChanged};
}
