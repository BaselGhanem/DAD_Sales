// Presentation model for server-scoped assignments and published sales rows.
// This module never authenticates or broadens the caller's scope.
const text = value => String(value ?? "").normalize("NFKC").trim().replace(/\s+/gu, " ");
const norm = value => text(value).toLowerCase().replace(/[–—]/gu, "-").replace(/\s*-\s*/gu, "-");
const monthPattern = /^(20\d{2})-(0[1-9]|1[012])$/u;
const datePattern = /^(20\d{2})-(0[1-9]|1[012])-([012]\d|3[01])$/u;
const bucketLabels = new Map(["Non Promoted", "Vacant عمار", "Vacant-عبد العزيز", "Others", "Vacant S.A"].map(label => [norm(label), label]));
const key = (...parts) => JSON.stringify(parts);
const owns = (values, key) => Object.hasOwn(values, key);
export const specialForecastBucket = label => bucketLabels.get(norm(label)) ?? null;

export function positionKey(row) {
 const customer = text(row.customer), team = norm(row.team), item = norm(row.item);
 if (!customer || !team || !item) throw new Error("Missing customer, team or item in forecast source.");
 return key(customer, team, item);
}

export function canUseAssignment(viewer, assignment) {
 if (!viewer || !assignment || !text(viewer.uid) || !text(assignment.team)) return false;
 const bucket = specialForecastBucket(assignment.ownerLabel);
 if (viewer.role === "rep") return !bucket && assignment.repUid === viewer.uid;
 if (viewer.role !== "supervisor" || !bucket || assignment.repUid || assignment.supervisorUid !== viewer.uid) return false;
 return Array.isArray(viewer.forecastTeams) && viewer.forecastTeams.some(team => norm(team) === norm(assignment.team));
}

export function forecastColumns(month, publication = {}) {
 if (!monthPattern.test(month)) throw new Error("Choose the forecast month as YYYY-MM.");
 const [year, monthId] = month.split("-").map(Number);
 const result = [];
 const today = new Date();
 const available = String(year) <= String(today.getUTCFullYear()+1);
 if (!available) throw new Error("Forecast month outside the planning range.");
 const current = publication[year];
 for (let i = 1; i < monthId; i++) {
  const id = year + "-" + String(i).padStart(2, "0");
  const explicit = current?.completeMonths;
  const next = year + "-" + String(i+1).padStart(2, "0") + "-01";
  const full = current?.published === true && (Array.isArray(explicit) ? explicit.includes(id) : current?.through >= next && current?.from <= id + "-01");
  result.push({id, kind: "month", available: full});
 }
 for (const historicYear of [year - 1, year - 2]) {
  const info = publication[historicYear];
  if (historicYear === year - 1 || info?.published === true)
   result.push({id: String(historicYear),kind:"year",available:info?.published === true,partial:info?.published === true && info?.completeYear !== true});
 }
 return result;
}

// Bucket and area are part of the historical join, even if code, team and item coincide.
const historyKey=(row,label)=>key(positionKey(row),norm(row.area),specialForecastBucket(label));

export function buildForecast({viewer, month, assignments, sales, publication, values = {}}) {
 if(!Array.isArray(assignments)||!Array.isArray(sales)) throw new Error("Forecast sources unavailable.");
 const columns = forecastColumns(month, publication);
 const active = new Set(columns.filter(c=>c.available).map(c=>c.id));
 const rows = new Map(), byPosition = new Map();
 for (const a of assignments) {
  if (!canUseAssignment(viewer, a)) continue;
  const bucket = specialForecastBucket(a.ownerLabel);
  if (!text(a.assignmentId) || !text(a.customerName)) throw new Error("Invalid forecast assignment.");
  const position = historyKey(a,a.ownerLabel);
  // Exactly one owner within a customer/item/team position. Reject ambiguity rather than duplicate units.
  if (byPosition.has(position) || rows.has(a.assignmentId)) throw new Error("Duplicate forecast assignment. Verify the coverage source.");
  const historical = Object.fromEntries(columns.map(c=>[c.id,c.available?0:null]));
  const id = a.assignmentId;
  rows.set(id,{id,customer:text(a.customer),customerName:text(a.customerName),item:text(a.item),area:text(a.area),team:text(a.team),bucket,historical,forecast:owns(values,id)?parseForecastQuantity(values[id]):null});
  byPosition.set(position,id);
 }
 for (const sale of sales) {
  // Never use anonymized/company-wide comparison rows in a forecast.
  if (sale?.scopeFlag !== undefined && ![1,3].includes(sale.scopeFlag)) continue;
  if (!datePattern.test(sale?.date) || typeof sale.units !== "number" || !Number.isFinite(sale.units)) throw new Error("Invalid published sales data.");
  if (!text(sale.customer) || !text(sale.team) || !text(sale.item)) continue;
  // Raw seller checks also prevent redistribution or comparison rows contributing to the wrong sheet.
  if(viewer.role==="rep"&&sale.repUid!==viewer.uid) continue;
  if(viewer.role==="supervisor"&&(!specialForecastBucket(sale.rep)||sale.supervisorUid!==viewer.uid)) continue;
  const id = byPosition.get(historyKey(sale,sale.rep));
  if (!id) continue;
  const row = rows.get(id);
  for(const period of [sale.date.slice(0,7),sale.date.slice(0,4)]) if(active.has(period)) row.historical[period] += sale.units;
 }
 return {month,columns,rows:[...rows.values()].sort((a,b)=>a.team.localeCompare(b.team)||a.customerName.localeCompare(b.customerName,"ar")||a.item.localeCompare(b.item))};
}

export function parseForecastQuantity(value) {
 if (value === "" || value === null || value === undefined) return null;
 const normalized = typeof value==="string" && /^\d+$/u.test(value) ? Number(value) : value;
 if (!Number.isSafeInteger(normalized) || normalized < 0) throw new Error("Enter a whole quantity of zero or more.");
 return normalized;
}

export function prepareSubmission(sheet, edited) {
 if (!monthPattern.test(sheet?.month) || !sheet.rows?.length) throw new Error("No assigned forecast sheet to submit.");
 const rows=new Map(sheet.rows.map(row=>[row.id,row]));
 for(const id of Object.keys(edited)) if (!rows.has(id)) throw new Error("Forecast includes rows outside this sheet.");
 return {month:sheet.month,lines:[...rows].map(([id,row])=>{
  const units=parseForecastQuantity(owns(edited,id)?edited[id]:row.forecast);
  if (units===null) throw new Error("Fill every row. Enter 0 where you expect no sales.");
  return {assignmentId:id,units};
 })};
}
