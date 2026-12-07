import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {buildScopeOptions,publishedYears,mountScopePicker} from "../firebase-admin/scope-picker.mjs";

const p=(id,name,role,team,teams=[])=>({id,uid:"dad-"+id,name,role,team,teams,active:true});
const profiles=[
 p("sup-a","Supervisor","supervisor","Alpha"),
 p("rep-a","Representative A","rep","Alpha"),
 p("rep-b","Representative B","rep","Beta"),
 p("rep-1","Duplicate","rep","Beta"),
 p("rep-2","Duplicate","rep","Alpha"),
 p("sup-territory","Lead","supervisor","__territory_something",['territory:v1:team:"Other Team"','territory:v1:rep:["rep-a","Representative A"]'])
];
test("uses stable IDs, detects ambiguous representatives, and excludes scope markers",()=>{
 const result=buildScopeOptions(profiles);
 assert.deepEqual(result.teams,["Alpha","Beta","Other Team"]);
 assert.equal(result.supervisors.find(x=>x.name==="Supervisor").id,"sup-a");
 assert.deepEqual(result.reps.filter(x=>x.disabled).map(x=>x.id),["rep-1","rep-2"]);
});
test("only revision-aligned published sales years are selectable",()=>{
 const m=[
  {id:"staging-2026",data:{schema:1,year:"2026",revision:"a"}},
  {id:"staging-2025",data:{schema:1,year:"2025",revision:"b"}},
  {id:"staging-2027",data:{schema:1,year:"2027",revision:"c"}}
 ];
 const d=new Map([
  ["2026",{schema:1,year:"2026",revision:"rel",sourceRevision:"a"}],
  ["2025",{schema:1,year:"2025",revision:"rel-2",sourceRevision:"different"}]
 ]);
 assert.deepEqual(publishedYears(m,d),["2026"]);
});
class Element {
 constructor(){this.children=[];this.events={};this.dataset={};this.value="";this.open=false;this.classList={toggle(){}};}
 replaceChildren(...items){this.children=items;this.value=items[0]?.value??"";}
 append(...items){this.children.push(...items);}
 get options(){return this.children;}
 querySelectorAll(){return this.children.flatMap(x=>x.children.slice(0,1));}
 addEventListener(k,f){this.events[k]=f;}
}
test("choices load only on demand; one rep or two teams can be picked without text entry",async()=>{
 globalThis.document={createElement:()=>new Element()};
 globalThis.Option=class{constructor(text,value){this.text=text;this.value=value}};
 const ids=["territory-options","territory-supervisor","territory-mode","territory-year","territory-reps","territory-list-label","scope-count","scope-directory-status","scope-clear","scope-retry"];
 const elements=Object.fromEntries(ids.map(id=>[id,new Element()]));
 let directoryReads=0,yearReads=0,workbookReads=0;
 const controls=mountScopePicker({root:{querySelector:id=>elements[id.slice(1)]},readDirectory:async()=>{directoryReads++;return buildScopeOptions(profiles);},
   readYears:async()=>{yearReads++;return ["2026"];},readWorkbookTeams:async()=>{workbookReads++;return ["Exact Team A","Exact Team B"];},onChange(){}});
 controls.reset();
 assert.deepEqual([directoryReads,yearReads],[0,0]);
 const panel=elements["territory-options"],sup=elements["territory-supervisor"],mode=elements["territory-mode"],list=elements["territory-reps"];
 panel.open=true;panel.events.toggle();await new Promise(r=>setImmediate(r));
 assert.deepEqual([directoryReads,yearReads],[1,1]);assert.equal(controls.state().year,"2026");
 sup.value="sup-a";sup.events.change();
 const rep=list.querySelectorAll().find(x=>x.value==="rep-a");
 rep.checked=true;rep.onchange();
 assert.equal(controls.state().ready,true);
 assert.deepEqual(controls.state().entries,["rep-a"]);
 mode.value="teams";mode.events.change();
 assert.equal(controls.state().ready,false);
 await controls.workbookChanged({name:"test.xlsx"});
 assert.equal(workbookReads,1);
 for(const entry of list.querySelectorAll()){entry.checked=true;entry.onchange();}
 assert.equal(controls.state().ready,true);
 assert.deepEqual(controls.state().entries,["Exact Team A","Exact Team B"]);
 controls.setBusy(true);assert.ok(list.querySelectorAll().every(x=>x.disabled));
 panel.events.toggle();await new Promise(r=>setImmediate(r));
 assert.deepEqual([directoryReads,yearReads],[1,1]);
});
test("new scope inputs are selections and existing workflow safeguards remain wired",()=>{
 const html=readFileSync(new URL("../firebase-admin/index.html",import.meta.url),"utf8");
 for(const id of ["territory-supervisor","territory-year","territory-mode"])assert.match(html,new RegExp('<select id="'+id+'"'));
 assert.doesNotMatch(html,/<textarea[^>]+territory-reps|<input[^>]+territory-supervisor|<input[^>]+territory-year/);
 assert.match(html,/analyzePublishedSupervisor\(\{db,year,territoryChange,assertAdmin,status\}\)/);
 assert.match(html,/premiumConfirm/);
 assert.match(html,/adminLogout/);
});
