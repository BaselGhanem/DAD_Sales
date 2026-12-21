import {test} from "node:test";
import assert from "node:assert/strict";
import {buildForecast,canUseAssignment,prepareSubmission,parseForecastQuantity,specialForecastBucket} from "../forecast/model.mjs";
const rep={role:"rep",uid:"dad-r1"}, supervisor={role:"supervisor",uid:"dad-s1",forecastTeams:["Team A"]};
const base={customer:"0001",customerName:"صيدلية أولى",item:"Item 10",team:"Team A",area:"Amman",repUid:rep.uid,ownerLabel:"First Rep"};
const zero={...base,assignmentId:"a2",customer:"0002",customerName:"صيدلية ثانية"};
const sales = [
 {...base,date:"2027-01-03",units:10,bonus:5},
 {...base,date:"2027-01-11",units:-3},
 {...base,date:"2027-02-05",units:12},
 {...base,date:"2027-03-06",units:99},
 {...base,date:"2026-08-03",units:20},
 {...base,date:"2025-07-07",units:15},
 {...base,date:"2027-01-12",units:999,scopeFlag:2},
 {...base,date:"2027-01-12",units:999,team:"Team B"}
];
const publication={2027:{published:true,completeMonths:["2027-01","2027-02"]},2026:{published:true,completeYear:true}};
const make=opts=>buildForecast({viewer:rep,month:"2027-03",assignments:[{...base,assignmentId:"a1"},zero],sales,publication,...opts});
test("uses net quantities, skips bonus, comparisons and out-of-period data, preserves zero coverage",()=>{
 const {columns,rows}=make();
 assert.deepEqual(columns.map(c=>c.id),["2027-01","2027-02","2026"]);
 assert.deepEqual(rows.find(r=>r.id==="a1").historical,{"2027-01":7,"2027-02":12,2026:20});
 assert.deepEqual(rows.find(r=>r.id==="a2").historical,{"2027-01":0,"2027-02":0,2026:0});
});
test("unpublished period is unavailable rather than zero and 2025 appears only after upload",()=>{
 const {columns,rows}=make({publication:{2025:{published:true},2026:{published:true}}});
 assert.deepEqual(columns.map(c=>[c.id,c.available]),[["2027-01",false],["2027-02",false],["2026",true],["2025",true]]);
 assert.equal(rows.find(r=>r.id==="a1").historical[2025],15);
 assert.equal(rows.find(r=>r.id==="a1").historical["2027-01"],null);
});
test("special buckets need the exact supervisor and team and cannot be opened by reps",()=>{
 for(const label of ["Non   Promoted","Vacant عمار","Vacant-عبد العزيز","Others","Vacant S.A"]){
  assert(specialForecastBucket(label));
  const a={...base,assignmentId:"special",repUid:null,ownerLabel:label,supervisorUid:supervisor.uid};
  assert(canUseAssignment(supervisor,a));assert(!canUseAssignment(rep,a));
  assert(!canUseAssignment(supervisor,{...a,team:"Team B"}));assert(!canUseAssignment({...supervisor,uid:"dad-s2"},a));
 }
 assert(!canUseAssignment(supervisor,base));assert(!canUseAssignment(rep,{...base,repUid:"dad-r2"}));
});
test("submission distinguishes zero from blank and rejects other users or invalid units",()=>{
 const result=make();
 assert.throws(()=>prepareSubmission(result,{a1:2}),/Fill every row/);
 assert.throws(()=>prepareSubmission(result,{a1:2,a2:0,other:3}),/outside/);
 assert.throws(()=>parseForecastQuantity("-2"),/whole/);
 assert.throws(()=>parseForecastQuantity("1.5"),/whole/);
 assert.deepEqual(prepareSubmission(result,{a1:2,a2:"0"}).lines.map(r=>r.units).sort(),[0,2]);
});
test("duplicates fail closed rather than counting the same sold quantities twice",()=>{
 assert.throws(()=>make({assignments:[zero,{...zero,assignmentId:"another"}]}),/Duplicate/);
});
