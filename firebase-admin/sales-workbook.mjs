import {MASTER_COLUMNS,MASTER_WITH_SALESMAN,findSalesmanHeader,cleanSalesman} from "./sales-attribution.mjs?v=1";
const required=["MR","Cust No","Cust Name","Area Name","Transaction Date","Team","Item Name","Product Group","Value","Units"];
function dateOf(v,XLSX){
 let date="";
 if(typeof v==="number"){const d=XLSX.SSF.parse_date_code(v);if(d)date=`${d.y}-${String(d.m).padStart(2,"0")}-${String(d.d).padStart(2,"0")}`}
 else{const t=String(v??"").trim();if(/^\d{4}-\d{2}-\d{2}/.test(t))date=t.slice(0,10);else{const m=t.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);if(m)date=`${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`}}
 const ms=Date.parse(date);if(!date||!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date)throw Error(`Invalid transaction date.`);return date;
}
export function parseSalesWorkbook(buffer,XLSX){
 const wb=XLSX.read(buffer,{type:"array",dense:true});if(!wb.Sheets.Data)throw Error(`Missing Data sheet.`);
 const source=XLSX.utils.sheet_to_json(wb.Sheets.Data,{defval:""});if(!source.length)throw Error(`Data sheet is empty.`);
 for(const col of required)if(!(col in source[0]))throw Error(`Missing column: ${col}`);
 const salesman=findSalesmanHeader(source[0]),columns=salesman===null?MASTER_COLUMNS:MASTER_WITH_SALESMAN;
 const map=new Map(),years=new Set(),teams=new Set();let totalValue=0,totalUnits=0,salesmanRows=0;
 for(const [index,r] of source.entries()){
  try{
   const d=dateOf(r["Transaction Date"],XLSX),value=Number(r.Value),units=Number(r.Units),bonus=Number(r.Bonus);
   if(String(r.Value).trim()===""||String(r.Units).trim()===""||!Number.isFinite(value)||!Number.isFinite(units))throw Error(`Invalid Value or Units.`);
   const customer=String(r["Cust No"]).trim();if(!customer)throw Error(`Missing customer code.`);
   const row=[String(r.MR).trim(),customer,String(r["Cust Name"]).trim(),String(r["Area Name"]).trim().replace(/^(?:الأردن|الاردن)\s*[-–—]\s*/,""),String(r.Team).trim(),String(r["Product Group"]).trim(),String(r["Item Name"]).trim(),d,d.slice(0,7),value,units,Number.isFinite(bonus)?bonus:null];
   if(salesman!==null){const label=cleanSalesman(r[salesman]);row.push(label);if(label)salesmanRows++;}
   years.add(d.slice(0,4));if(row[4])teams.add(row[4]);if(!map.has(d))map.set(d,[]);map.get(d).push(JSON.stringify(row));totalValue+=value;totalUnits+=units;
  }catch(e){throw Error(`Data record ${index+1}: ${e.message}`)}
 }
 if(years.size!==1)throw Error(`The workbook must contain exactly one sales year.`);
 return {map,columns,salesmanRows,year:[...years][0],rows:source.length,totalValue,totalUnits,teams:[...teams]};
}
