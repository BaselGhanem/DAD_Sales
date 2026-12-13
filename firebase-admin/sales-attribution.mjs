// Append a new dimension without changing legacy indexes or amounts.
// Seller labels stay inside leadership datasets and private master chunks.
export const COMMERCIAL_ROLE="commercial-manager";
export const COUNTRY_ROLE="country-manager";
export const MASTER_COLUMNS=Object.freeze(["rep","customer","customerName","area","team","group","item","date","month","value","units","bonus"]);
export const SALESMAN_COLUMN="salesman";
export const MASTER_WITH_SALESMAN=Object.freeze([...MASTER_COLUMNS,SALESMAN_COLUMN]);
export const SCOPED_COLUMNS=Object.freeze(["scopeFlag",...MASTER_COLUMNS]);
export const SCOPED_WITH_SALESMAN=Object.freeze(["scopeFlag",...MASTER_WITH_SALESMAN]);
export const sameColumns=(a,b)=>Array.isArray(a)&&a.length===b.length&&b.every((key,i)=>a[i]===key);
export const hasSalesmanColumn=(columns)=>sameColumns(columns,MASTER_WITH_SALESMAN)||sameColumns(columns,SCOPED_WITH_SALESMAN);
export const validMasterColumns=columns=>sameColumns(columns,MASTER_COLUMNS)||sameColumns(columns,MASTER_WITH_SALESMAN);
export const validScopedColumns=columns=>sameColumns(columns,SCOPED_COLUMNS)||sameColumns(columns,SCOPED_WITH_SALESMAN);
export const leadershipSellerAccess=role=>role===COUNTRY_ROLE||role===COMMERCIAL_ROLE;
export function findSalesmanHeader(headers){
 const matches=Object.keys(headers).filter(key=>key.normalize("NFKC").trim().toLowerCase()==="salesman");
 if(matches.length>1)throw Error("More than one Salesman column. Keep one header.");
 return matches[0]??null;
}
export function cleanSalesman(value){
 const name=String(value??"").normalize("NFKC").trim().replace(/\s+/gu," ");
 if(name.length>160||/[\u0000-\u001f\u007f]/u.test(name))throw Error("Invalid Salesman label.");
 return name;
}
export const sellerAssigned=row=>typeof row[12]==="string"&&row[12].trim()!=="";
export function assertWorkbookColumns(next,previous){
 if(!validMasterColumns(next)||previous&&!validMasterColumns(previous))throw Error("Unsupported master columns.");
 if(previous&&hasSalesmanColumn(previous)&&!hasSalesmanColumn(next))
  throw Error("Salesman is missing. Use the full workbook with its Salesman column; no data was published.");
}
export const scopedColumnsFor=(role,master)=>leadershipSellerAccess(role)&&hasSalesmanColumn(master)?SCOPED_WITH_SALESMAN:SCOPED_COLUMNS;
export function validScopedForRole(columns,role){
 if(!validScopedColumns(columns))return false;
 if(role===COMMERCIAL_ROLE)return hasSalesmanColumn(columns);
 return !hasSalesmanColumn(columns)||role===COUNTRY_ROLE;
}
export function validateMasterRow(r,columns,date){
 return Array.isArray(r)&&r.length===columns.length&&r[7]===date&&(!hasSalesmanColumn(columns)||typeof r[12]==="string"&&r[12].length<=160);
}
export function validateScopedRow(r,columns,date,role){
 if(!Array.isArray(r)||r.length!==columns.length||r[8]!==date||![1,2,3].includes(r[0]))return false;
 if(hasSalesmanColumn(columns)&&(typeof r[13]!=="string"||r[13].length>160))return false;
 return role!==COMMERCIAL_ROLE||r[0]===3&&r[1]===""&&r[5]===""&&r[13].trim()!=="";
}
// Restrict both the primary dataset and its opportunity/coverage inputs to
// commercial transactions. Strip the medical rep name even from those rows.
export function commercialSource(rows){return rows.filter(sellerAssigned);}
