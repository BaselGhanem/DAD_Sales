import {scopeKey} from "./scope.js?v=1";
import {isTerritorySupervisor} from "./territory-scope.js?v=1";
const leadership=new Set(["supervisor","chronic","anti-infective","country-manager"]);
const business=new Set(["chronic","anti-infective"]);
export function buildHierarchyIndex(profiles){
 const teams=new Set(),supervisors=new Map(),units=new Map();
 const add=(map,team,name,kind)=>{
  if(typeof team!=="string"||!team.trim()||typeof name!=="string"||!name.trim())throw Error("Invalid "+kind+" assignment.");
  const existing=map.get(team);
  if(existing&&existing!==name)throw Error("Conflicting "+kind+" assignment: "+team+". Review employee profiles.");
  map.set(team,name);teams.add(team);
 };
 for(const p of profiles){
  if(isTerritorySupervisor(p))continue;
  if(typeof p.team==="string"&&p.team.trim())teams.add(p.team);
  if(Array.isArray(p.teams))for(const t of p.teams)if(typeof t==="string"&&t.trim())teams.add(t);
  if(p.role==="supervisor")add(supervisors,p.team,p.name,"supervisor");
  if(business.has(p.role))for(const t of p.teams)add(units,t,p.name,"business unit");
 }
 return {teams,supervisors,units};
}
export function hierarchyFor(p,index){
 if(!leadership.has(p.role)||isTerritorySupervisor(p))return null;
 const allowed=p.role==="country-manager"?index.teams:p.role==="supervisor"?new Set([p.team]):new Set(p.teams);
 return {schema:1,scope:scopeKey(p),entries:[...allowed].filter(Boolean).sort().map(team=>({team,supervisor:index.supervisors.get(team)||"",businessUnit:index.units.get(team)||""}))};
}
export function sameHierarchy(a,b){
 if(!a&&!b)return true;
 if(!a||!b||a.schema!==b.schema||a.scope!==b.scope||!Array.isArray(a.entries)||a.entries.length!==b.entries.length)return false;
 return a.entries.every((x,i)=>x.team===b.entries[i].team&&x.supervisor===b.entries[i].supervisor&&x.businessUnit===b.entries[i].businessUnit);
}
export function hierarchyLabels(value,p){
 const supervisor=new Map(),businessUnit=new Map();
 if(!leadership.has(p.role)||!value||value.schema!==1||value.scope!==scopeKey(p)||!Array.isArray(value.entries))return {supervisor,businessUnit};
 const allowed=p.role==="country-manager"?null:new Set(p.role==="supervisor"?[p.team]:p.teams);
 for(const e of value.entries){
  if(!e||typeof e.team!=="string"||!e.team.trim()||(allowed&&!allowed.has(e.team)))continue;
  if(typeof e.supervisor==="string"&&e.supervisor.trim())supervisor.set(e.team,e.supervisor+" — "+e.team);
  if(typeof e.businessUnit==="string"&&e.businessUnit.trim())businessUnit.set(e.team,e.businessUnit);
 }
 return {supervisor,businessUnit};
}
