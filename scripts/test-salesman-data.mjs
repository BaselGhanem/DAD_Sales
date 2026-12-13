import assert from "node:assert/strict";
import test from "node:test";
import {createRequire} from "node:module";
import {parseSalesWorkbook} from "../firebase-admin/sales-workbook.mjs";
import {projectSalesDay} from "../firebase-admin/opportunity-projection.mjs";
import {MASTER_COLUMNS,MASTER_WITH_SALESMAN,SCOPED_COLUMNS,SCOPED_WITH_SALESMAN,assertWorkbookColumns,scopedColumnsFor,sellerAssigned,validScopedForRole,validateMasterRow,validateScopedRow} from "../firebase-admin/sales-attribution.mjs";
const XLSX=createRequire(import.meta.url)("../vendor/xlsx.full.min.js");
const base=["MR","Cust No","Cust Name","Area Name","Transaction Date","Team","Item Name","Product Group","Value","Units","Bonus"];
const d="2026-12-12";
const entries=[
 ["MED ONE","A","Pharmacy A","Area A",d,"Team Secret","A","Group",130.5,3,1,"  مندوب   الف "],
 ["MED ONE","A","Pharmacy A","Area A",d,"Team Secret","A","Group",-30.5,-1,0,"مندوب الف"],
 ["MED TWO","B","Pharmacy B","Area A",d,"Team Other","A","Group",55,1,0,"Rep Two"],
 ["MED TWO","C","Pharmacy C","Area A",d,"Team Other","A","Group",20,1,0," "]
];
function fixture(hasColumn=true,rows=entries){
 const wb=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([hasColumn?[...base," Salesman "]:base,...rows.map(r=>hasColumn?r:r.slice(0,11))]),"Data");
 return parseSalesWorkbook(XLSX.write(wb,{type:"array",bookType:"xlsx"}),XLSX);
}
const materialize=p=>p.map.get(d).map(JSON.parse);
test("Up.xlsx retains a normalized Salesman as an independent dimension",()=>{
 const parsed=fixture();
 assert.deepEqual(parsed.columns,MASTER_WITH_SALESMAN);
 assert.equal(parsed.totalValue,175);
 assert.equal(parsed.totalUnits,4);
 assert.equal(parsed.salesmanRows,3);
 const rows=materialize(parsed);
 assert.equal(rows[0][12],"مندوب الف");
 assert.equal(rows[3][12],"");
 assert.ok(rows.every(r=>validateMasterRow(r,parsed.columns,d)));
 assert.equal(rows[1][9],-30.5);
});
test("legacy year stays readable; later uploads cannot silently delete published Salesman",()=>{
 const old=fixture(false);
 assert.deepEqual(old.columns,MASTER_COLUMNS);
 assert.doesNotThrow(()=>assertWorkbookColumns(MASTER_WITH_SALESMAN,old.columns));
 assert.throws(()=>assertWorkbookColumns(old.columns,MASTER_WITH_SALESMAN),/Salesman is missing/);
 assert.equal(scopedColumnsFor("country-manager",old.columns),SCOPED_COLUMNS);
 assert.equal(validScopedForRole(SCOPED_COLUMNS,"commercial-manager"),false);
 assert.equal(validScopedForRole(SCOPED_COLUMNS,"country-manager"),true);
});
test("leadership modes count each source row once and preserve returns; other roles never receive seller labels",()=>{
 const rows=materialize(fixture());
 const country=projectSalesDay(rows,{owns:()=>true,areas:new Set(),companyWide:true,role:"country-manager",includeSalesman:true});
 assert.equal(country.ownCount,4);
 assert.equal(country.projected.reduce((n,r)=>n+r[10],0),175);
 assert.equal(country.projected[0][1],"MED ONE");
 assert.equal(country.projected[0][13],"مندوب الف");
 const commercial=projectSalesDay(rows,{owns:sellerAssigned,areas:new Set(["Area A"]),role:"commercial-manager",includeSalesman:true});
 assert.equal(commercial.ownCount,3);
 assert.equal(commercial.compareCount,3);
 assert.equal(commercial.projected.reduce((n,r)=>n+r[10],0),155);
 assert.ok(commercial.projected.every(r=>validateScopedRow(r,SCOPED_WITH_SALESMAN,d,"commercial-manager")));
 assert.ok(commercial.projected.every(r=>r[1]===""&&r[5]===""));
 const leak=country.projected[0];
 assert.equal(validateScopedRow(leak,SCOPED_WITH_SALESMAN,d,"commercial-manager"),false);
 const rep=projectSalesDay(rows,{owns:r=>r[0]==="MED ONE",areas:new Set(["Area A"]),role:"rep",hideBonus:true});
 assert.ok(rep.projected.every(r=>r.length===SCOPED_COLUMNS.length&&r[12]===null));
 assert.equal(validScopedForRole(SCOPED_WITH_SALESMAN,"supervisor"),false);
 const legacy=projectSalesDay(materialize(fixture(false)),{owns:r=>r[0]==="MED ONE",areas:new Set(["Area A"]),role:"rep",hideBonus:true});
 assert.deepEqual(rep,legacy,"same other-role chunks can be reused");
});
