import {test} from "node:test";
import assert from "node:assert/strict";
import {projectForecastSheet} from "../forecast/coverage.mjs";
const a={uid:"dad-a",name:"A",role:"rep",active:true};
const b={uid:"dad-b",name:"B",role:"rep",active:true};
const s={uid:"dad-s",name:"S",role:"supervisor",active:true,team:"Team A"};
const other={uid:"dad-other",name:"Other",role:"supervisor",active:true,team:"Team B"};
const profiles=[a,b,s,other];
const row=(rep,code,{area="North",team="Team A",item="One",date="2026-12-01",units=10}={})=>[rep,code,`Pharmacy ${code}`,area,team,"group",item,date,12,17,units,3];
const sales=[row("A","001"),row("B","002"),row("B","003",{team:"Team B"}),row("B","outside",{area:"East"}),row("Others","001"),row("Vacant عمار","001",{units:3}),row("Others","008",{team:"Team B"})];
const get=(opts={})=>projectForecastSheet({viewer:a,profiles,month:"2027-03",coverageYear:"2026",territoryEntries:[[JSON.stringify(["north","team a"]),"A"]],rawRows:sales,publication:{2026:{published:true}},...opts});
test("another rep's sale identifies the pharmacy but never becomes A's sale",()=>{
 const sheet=get(), byId=new Map(sheet.rows.map(r=>[r.customer,r]));
 assert.equal(byId.get("001").historical[2026],10);
 for(const code of ["002","003","008"]){assert.equal(byId.get(code).historical[2026],0);assert.equal(byId.get(code).historical["2027-01"],null);}
 assert.equal(byId.has("outside"),false);
});
test("special buckets stay separate at the same pharmacy, team and item",()=>{
 const sheet=get({viewer:s});
 assert.deepEqual(sheet.rows.map(r=>[r.bucket,r.historical[2026]]), [["Others",10],["Vacant عمار",3]]);
 assert.deepEqual(get({viewer:other}).rows.map(r=>r.customer),["008"]);
});
test("shared territories require exact item assignment, not a blanket area fallback",()=>{
 const scope={sharedTerritories:[{area:"North",team:"Team A"}]};
 assert.equal(get(scope).rows.length,0);
 assert(get({...scope,itemAssignments:[{area:"North",team:"Team A",item:"One",repUid:a.uid}]}).rows.length>0);
 assert.equal(get({...scope,itemAssignments:[{area:"North",team:"Team A",item:"One",repUid:b.uid}]}).rows.length,0);
});
test("latest pharmacy area is used; conflicting latest dates are not guessed",()=>{
 const newer=row("B","002",{area:"East",date:"2026-12-14"});
 const conflicting=row("B","003",{area:"East",team:"Team B"});
 const sheet=get({rawRows:[...sales,newer,conflicting]});
 assert(!sheet.rows.some(r=>["002","003"].includes(r.customer)));
});
