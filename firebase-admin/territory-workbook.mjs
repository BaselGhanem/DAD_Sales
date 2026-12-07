// Territory is an area within a sales team, not an area name alone.
// Never infer ownership from row order, a return, or highest sales.
const label = value => String(value ?? "").normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
const territory = (area,team) => JSON.stringify([label(area),label(team)]);
const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;
export function ownersFromWorkbook(rows,profiles,baseline=[]){
 const names=new Map(), seen=new Map();
 for(const p of profiles)if(p.role==="rep"&&p.name?.trim()){
  const id=label(p.name);
  if(!names.has(id))names.set(id,[]);
  names.get(id).push(p);
 }
 for(const r of rows){
  if(!r[0]?.trim()||!r[3]?.trim()||!r[4]?.trim()||!(r[9]>0))continue;
  const key=territory(r[3],r[4]);
  let node=seen.get(key);
  if(!node)seen.set(key,node={area:r[3],team:r[4],labels:new Set()});
  node.labels.add(label(r[0]));
 }
 // Most rep accounts have no team in their profile. They are scoped to
 // an unambiguous workbook MR label, and the workbook supplies the team.
 // A nonempty, explicit profile assignment still has to agree.
 const valid=(p,team)=>{
  if(!p)return false;
  const declared=[p.team,...(p.teams||[])].map(label).filter(Boolean);
  return !declared.length||declared.includes(label(team));
 };
 const old=new Map();
 for(const [key,name] of baseline){
  const [,team]=JSON.parse(key),matches=names.get(label(name));
  if(matches?.length===1&&valid(matches[0],team))old.set(key,matches[0].name);
 }
 const assignments=new Map(old), unresolved=[];
 for(const [key,n] of seen){
  const ids=[...n.labels].sort(compare);
  const matches=ids.length===1?names.get(ids[0]):null;
  if(matches?.length===1&&valid(matches[0],n.team)){
   assignments.set(key,matches[0].name);
  }else{
   unresolved.push({area:n.area,team:n.team,reason:ids.length>1?"Multiple representatives in workbook":matches?.length!==1?"No unique representative account for workbook name":"Workbook team conflicts with explicit account team",retained:assignments.has(key)});
  }
 }
 const carried=[...assignments.keys()].filter(k=>!seen.has(k)).length;
 return {entries:[...assignments].sort(([a],[b])=>compare(a,b)),unresolved:unresolved.sort((a,b)=>compare(a.team,b.team)||compare(a.area,b.area)),carried};
}
export function projectWorkbookOwners(daily,entries,{archive=false}={}){
 const assignments=new Map(entries), transfers=new Map(), unassigned=new Map();
 for(const day of daily)day.rows=day.rows.map(r=>{
  const territoryKey=territory(r[3],r[4]);
  const owner=assignments.get(territoryKey);
  if(!owner&&!archive)return r;
  if(!owner){
   if(!unassigned.has(territoryKey))unassigned.set(territoryKey,{area:r[3],team:r[4],rows:0,netSales:0});
   const gap=unassigned.get(territoryKey);
   gap.rows++;gap.netSales+=r[9];
  }
  const next=owner??"";
  if(next===r[0])return r;
  if(owner){
   const key=JSON.stringify([r[3],r[4],r[0],next]);
   if(!transfers.has(key))transfers.set(key,{area:r[3],team:r[4],from:r[0],to:next,rows:0,netSales:0});
   const record=transfers.get(key);
   record.rows++;record.netSales+=r[9];
  }
  const row=r.slice();row[0]=next;return row;
 });
 return {
  transfers:[...transfers.values()].sort((a,b)=>compare(a.team,b.team)||compare(a.area,b.area)||compare(a.from,b.from)),
  unassigned:[...unassigned.values()].sort((a,b)=>compare(a.team,b.team)||compare(a.area,b.area))
 };
}
export function reassignSales(daily,entries){
 return projectWorkbookOwners(daily,entries).transfers;
}
export function yearsToRedistribute({incomingYear,sourceYear,releases,territoryRevision}){
 // A historical workbook never takes ownership away from a newer source.
 if(incomingYear<sourceYear)return [];
 return releases.filter(({year,assignedAt,masterRevision,sourceRevision})=>year<incomingYear&&
  (assignedAt!==territoryRevision||sourceRevision!==masterRevision)).map(x=>x.year).sort();
}
