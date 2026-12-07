import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {projectSalesDay} from "../firebase-admin/opportunity-projection.mjs";
const sandbox={window:{},Sales:{}};
runInNewContext(readFileSync(new URL("../opportunities.js",import.meta.url),"utf8"),sandbox);
const {compute,priorities,facetOptions,filterCustomers}=sandbox.window.OpportunityMath;
const columns=["rep","customer","customerName","area","team","group","item","date","month","value","units","bonus"];
const row=(rep,n,team,item,value,area="Gardens",units=1,date="2026-12-05")=>[rep,String(n),"Pharmacy "+n,area,team,"G-"+item,item,date,date.slice(0,7),value,units,9];
const mix=Array.from({length:4},(_,i)=>row("Omar",i+1,"Mixif","Target",50));
const other=Array.from({length:6},(_,i)=>row("Other Rep",i+5,"Other Team","Other",i===5?662:700));
const outside=row("Other Rep",11,"Other Team","Other",900,"Outside");
const source=[...mix,...other,outside];
const columnsOf=r=>Object.fromEntries(columns.map((name,i)=>[name,r[i+1]]));
const range=["2026-01-01","2026-12-05"];
const comparison=p=>p.projected.filter(r=>r[0]&2).map(columnsOf);
const pick=(data,...args)=>Array.from(compute(data,["Target"],["Target"],new Set(["Gardens"]),...range,...args));
const projection=(rows,opts={})=>projectSalesDay(rows,{owns:r=>r[0]==="Omar",areas:new Set(["Gardens"]),...opts});
test("the old territory projection yields zero; scoped benchmark reproduces rep's six opportunities",()=>{
 const old=projection(mix);
 const rep=projection(source,{hideBonus:true}),supervisor=projection(source,{anonymousComparison:true});
 assert.equal(pick(comparison(old)).length,0);
 assert.deepEqual(pick(comparison(supervisor)).map(r=>r.customer),pick(comparison(rep)).map(r=>r.customer));
 assert.equal(pick(comparison(supervisor)).length,6);
 assert.equal(pick(comparison(supervisor)).reduce((s,r)=>s+r.otherValue,0),4162);
 assert.equal(supervisor.ownCount,4);
 assert.equal(supervisor.compareCount,10);
 for(const r of supervisor.projected.filter(r=>!(r[0]&1))){
  assert.equal(r[1],"");assert.equal(r[12],null);assert.equal(r[4],"Gardens");
  assert.equal(r[5],"__comparison_other__");
 }
});
test("same scoped areas for regular supervisors, business units and country manager",()=>{
 const roles=[projection(source),projection(source,{companyWide:true}),projection(source,{anonymousComparison:true})];
 for(const r of roles)assert.equal(pick(comparison(r)).length,6);
 assert.equal(pick(comparison(roles[1])).some(r=>r.customer==="11"),false);
});
test("returns, date window, positive purchase bonus handling and follow-up",()=>{
 const rows=source.concat([row("Omar",1,"Mixif","Target",-50,"Gardens",-1),
  row("Other Rep",1,"Other Team","Other",100),row("Other Rep",5,"Other Team","Other",-700,"Gardens",-1)]);
 const p=projection(rows,{anonymousComparison:true}), xs=pick(comparison(p),true);
 assert.equal(xs.length,6);
 assert.ok(xs.some(r=>r.customer==="1"));
 assert.ok(!xs.some(r=>r.customer==="5"));
 assert.ok(xs.every(r=>r.bonusTotal.bonus===null));
 assert.equal(compute(comparison(p),["Target"],["Target"],new Set(["Gardens"]),"2026-11-01","2026-11-30").length,0);
 assert.equal(priorities(comparison(p),["Target"],["Target"],new Set(["Gardens"]),...range).length,6);
});
test("categorical filters cascade in both directions plus search, bounds and missing count",()=>{
 const rows=[
  {...columnsOf([1,...mix[0]]),businessUnit:"BU-A",supervisor:"S1"},
  {...columnsOf([1,...row("Ali",8,"Cardio 1","Y",12,"Other")]),businessUnit:"BU-B",supervisor:"S2"}
 ];
 const facets={businessUnit:new Set(["BU-A"]),supervisor:new Set(["S1"]),team:new Set(["Mixif"]),rep:new Set(["Omar"]),area:new Set(["Gardens"]),group:new Set(["G-Target"]),item:new Set(["Target"])};
 for(const key of Object.keys(facets))assert.deepEqual(Array.from(facetOptions(rows,facets,key)),[...facets[key]]);
 assert.equal(facetOptions(rows,{...facets,area:new Set(["Other"])},"item").length,0);
 const found=pick(comparison(projection(source)));
 assert.equal(filterCustomers(found,{query:"  PHARMACY 5 ",low:700,high:700}).length,1);
 assert.equal(filterCustomers(found,{query:"5",low:701}).length,0);
 const follow=priorities(comparison(projection(source)),["Target"],["Target"],new Set(["Gardens"]),...range);
 assert.equal(filterCustomers(follow,{priorityMode:true,minMissing:2}).length,0);
});
