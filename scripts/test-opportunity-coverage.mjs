import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const sandbox={window:{},Sales:{}};
runInNewContext(readFileSync(new URL("../opportunities.js",import.meta.url),"utf8"),sandbox);
const {coverageSummary,compute}=sandbox.window.OpportunityMath;
const row=(customer,item,value,units=1,area="Gardens",date="2026-12-05")=>({customer:String(customer),customerName:"Pharmacy "+customer,item,value,units,area,date});
const base=Array.from({length:10},(_,i)=>row(i+1,i<4?"Target":"Other",15));
const summarize=(rows,filters={},items=["Target"])=>coverageSummary(rows,items,new Set(["Gardens"]),"2026-01-01","2026-12-05",filters);
test("Gardens returns 10 pharmacies, 6 opportunities and 40 percent coverage",()=>{
 const tally=summarize(base);
 assert.equal(tally.total,10);
 assert.equal(tally.covered/tally.total,.4);
 assert.equal(compute(base,["Target"],[],new Set(["Gardens"]),"2026-01-01","2026-12-05").length,6);
});
test("deduplicates and excludes negative totals while retaining net zero",()=>{
 const rows=[...base,row(1,"Target",10),row(2,"Target",-40,-1),row(11,"Other",0),row(12,"Other",20,1,"Outside"),row(13,"Other",17,1,"Gardens","2025-12-05")];
 const t=summarize(rows);
 assert.equal(t.total,10);assert.equal(t.covered,3);
 assert.equal(t.eligible.has("2"),false);assert.equal(t.eligible.has("11"),true);
 assert.equal(t.eligible.has("12"),false);assert.equal(t.eligible.has("13"),false);
});
test("customer query, value filters, returns, missing items and empty scope",()=>{
 const rows=[...base,row(1,"Other",-5,-1),row(2,"Other",2)];
 assert.equal(summarize(rows).total,10);
 assert.equal(summarize(rows,{query:"  PHARMACY 1  "}).covered,1);
 assert.equal(summarize(rows,{low:1,high:5}).total,1);
 assert.equal(summarize(rows,{priorityMode:true,minMissing:1}).covered,0);
 assert.equal(summarize(rows,{},[]).total,0);
});
