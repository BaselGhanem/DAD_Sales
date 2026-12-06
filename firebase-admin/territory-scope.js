// Scope markers live in the supervisor's existing server-checked teams array.
const prefix="territory:v1:";
const idPattern=/^[a-z0-9][a-z0-9_-]{0,63}$/;
const unique=items=>[...new Set(items)];
const areaName=value=>String(value??"").trim().replace(/^(?:الأردن|الاردن)\s*[-–—]\s*/,"").trim();
export const territoryTeamPrefix="__territory_";
export const isTerritorySupervisor=p=>p?.role==="supervisor"&&(p.team?.startsWith(territoryTeamPrefix)||p.teams?.some(t=>t.startsWith(prefix)));
export function accountByLabel(profiles,role,label){
 const value=label.trim(),byId=profiles.filter(p=>p.role===role&&p.id===value);
 const matches=byId.length?byId:profiles.filter(p=>p.role===role&&p.name.trim()===value);
 if(matches.length!==1)throw Error("Use the exact name or account ID of one "+role+": "+value);
 return matches[0];
}
export function makeTerritoryTeams(profiles,ids,areaValues=[]){
 const clean=unique(ids.map(s=>s.trim())).filter(Boolean),areas=unique(areaValues.map(areaName)).filter(Boolean);
 if(!clean.length||clean.length>20||areas.length>20||areas.some(a=>a.length>120))throw Error("Enter valid, distinct representative account IDs and area names.");
 const reps=clean.map(id=>{
  const p=accountByLabel(profiles,"rep",id);
  if(!idPattern.test(p.id)||p.uid!=="dad-"+p.id)throw Error("Representative identity mismatch.");
  return [p.id,p.name];
 });
 if(unique(reps.map(([,name])=>name)).length!==reps.length||reps.some(([,name])=>profiles.filter(p=>p.role==="rep"&&p.name===name).length!==1))throw Error("Representative names must be unambiguous.");
 return [...reps.sort((a,b)=>a[0].localeCompare(b[0])).map(rep=>prefix+"rep:"+JSON.stringify(rep)),...areas.sort().map(a=>prefix+"area:"+JSON.stringify(a))];
}
export function makeMultiTeamScope(values,available){
 const teams=unique(values.map(v=>v.trim())).filter(Boolean);
 if(teams.length<2||teams.length>20||teams.some(team=>!available.has(team)))throw Error("Enter at least two distinct team names exactly as they appear in the workbook.");
 return teams.sort().map(team=>prefix+"team:"+JSON.stringify(team));
}
export function territorySales(p,profiles){
 if(!isTerritorySupervisor(p))return null;
 const names=new Set(),areas=new Set(),teams=new Set(),reps=new Map(profiles.filter(x=>x.role==="rep").map(x=>[x.id,x]));
 const nameCounts=new Map();
 for(const rep of reps.values())nameCounts.set(rep.name,(nameCounts.get(rep.name)||0)+1);
 for(const entry of p.teams){
  if(entry.startsWith(prefix+"rep:")){
   const record=JSON.parse(entry.slice((prefix+"rep:").length));
   if(!Array.isArray(record)||record.length!==2||!idPattern.test(record[0])||typeof record[1]!=="string"||!record[1].trim())throw Error("Invalid territory representative assignment.");
   const [id,expectedName]=record,rep=reps.get(id);
   // A replacement must be explicitly assigned. Never silently inherit access.
   if(rep?.uid==="dad-"+id&&rep.name===expectedName&&nameCounts.get(expectedName)===1)names.add(expectedName);
  }else if(entry.startsWith(prefix+"team:")){
   const team=JSON.parse(entry.slice((prefix+"team:").length));
   if(typeof team!=="string"||!team.trim())throw Error("Invalid multi-team supervisor scope.");
   teams.add(team);
  }else if(entry.startsWith(prefix+"area:")){
   const area=JSON.parse(entry.slice((prefix+"area:").length));
   if(typeof area!=="string"||!area.trim())throw Error("Invalid territory area assignment.");
   areas.add(area);
  }else throw Error("Invalid territory supervisor scope.");
 }
 if(teams.size){
  if(teams.size!==p.teams.length||teams.size<2)throw Error("Invalid mixed or incomplete supervisor scope.");
  return row=>teams.has(row[4]);
 }
 return row=>names.has(row[0])&&(!areas.size||areas.has(areaName(row[3])));
}
