// Administrator-side projection: never import or transmit full master rows to employee clients.
import {buildForecast,specialForecastBucket} from "./model.mjs";
import {forecastArea,southArea,southOwnership,southProfileIndex,southSellerProfile} from "./south.mjs";
const text=v=>String(v??"").normalize("NFKC").trim().replace(/\s+/gu," ");
const norm=v=>text(v).toLowerCase();
const key=(...v)=>JSON.stringify(v);
const get=(map,id,init)=>{if(!map.has(id))map.set(id,init());return map.get(id);};
function uniqueBy(items,field){
 const out=new Map();
 for(const x of items)get(out,norm(x[field]),()=>[]).push(x);
 return out;
}
const only=arr=>arr?.length===1?arr[0]:null;
const byAreaTeam=(area,team)=>key(norm(forecastArea(area)),norm(team));
const byProduct=(area,team,item)=>key(norm(forecastArea(area)),norm(team),norm(item));
const validDate=/^20\d{2}-(?:0[1-9]|1[012])-(?:0[1-9]|[12]\d|3[01])$/u;
export function rawForecastSale(r){
 if(!Array.isArray(r)||r.length<12||!validDate.test(r[7])||!Number.isFinite(r[10]))throw Error("Invalid raw sales record.");
 const [rep,customer,customerName,area,team,,item,date,,,units]=r;
 return {rep,customer,customerName,area:forecastArea(area),team,item,date,units};
}
export function projectForecastSheet({viewer,profiles,territoryEntries,rawRows,coverageYear,month,publication,itemAssignments=[],sharedTerritories=[]}){
 if(!["rep","supervisor"].includes(viewer?.role))throw Error("Forecast role not supported.");
 const active=profiles.filter(p=>p.active===true);
 const profile=active.find(p=>p.uid===viewer.uid&&p.role===viewer.role);
 if(!profile)throw Error("No active Forecast profile.");
 if(!/^20\d{2}$/u.test(coverageYear)||coverageYear>month.slice(0,4))throw Error("Invalid forecast coverage year.");
 const reps=uniqueBy(active.filter(p=>p.role==="rep"),"name");
 const supervisors=uniqueBy(active.filter(p=>p.role==="supervisor"),"team");
 const territory=new Map(territoryEntries.map(([entry,owner])=>{
  const [area,team]=JSON.parse(entry);
  return [byAreaTeam(area,team),owner];
 }));
 const master=rawRows.map(rawForecastSale).filter(r=>r.date.slice(0,7)<month&&[r.customer,r.customerName,r.area,r.team,r.item].every(text));
 const southProfiles=southProfileIndex(active);
 const south=southOwnership({profiles:active,rows:master,coverageYear,profileIndex:southProfiles});
 const overrideKeys=new Set(itemAssignments.map(({area,team,item})=>byProduct(area,team,item)));
 const approvedItems=[...south.itemAssignments.filter(({area,team,item})=>!overrideKeys.has(byProduct(area,team,item))),...itemAssignments];
 const explicitly=new Map();
 const shared=new Set(sharedTerritories.map(({area,team})=>byAreaTeam(area,team)));
 for(const {area,team,item,repUid} of approvedItems){
  const k=byProduct(area,team,item),p=active.find(x=>x.uid===repUid&&x.role==="rep");
  if(!p||![area,team,item].every(text)||explicitly.has(k))throw Error("Invalid or duplicate item assignment.");
  explicitly.set(k,p);
 }
 const roster=new Map(),catalog=new Map(),special=new Map();
 // Customer identities may come from another rep and/or team. Latest dated
 // area wins; same-day conflicting areas cannot be inferred from row order.
 for(const r of master){
  const code=text(r.customer), area=norm(r.area);
  const known=roster.get(code);
  if(!known||r.date>known.date)roster.set(code,{...r,areas:new Set([area])});
  else if(r.date===known.date){known.areas.add(area);if(text(r.customerName)<text(known.customerName))known.customerName=r.customerName;}
  if(r.date.slice(0,4)!==coverageYear||r.units<=0)continue;
  const bucket=specialForecastBucket(r.rep),product=byProduct(r.area,r.team,r.item);
  if(bucket){
   const supervisor=only(supervisors.get(norm(r.team)));
   if(supervisor?.uid===profile.uid&&profile.role==="supervisor")special.set(key(text(r.customer),product,bucket),{...r,bucket});
   continue; // Specials must not turn into rep catalog entries or area assignments.
  }
  get(catalog,norm(r.team),()=>new Map()).set(norm(r.item),{team:r.team,item:r.item});
 }
 const pharmacies=new Map();
 for(const row of roster.values())if(row.areas.size===1)get(pharmacies,norm(row.area),()=>[]).push(row);
 const assignments=[];
 const add=(r,repUid,ownerLabel,supervisorUid)=>assignments.push({assignmentId:key(text(r.customer),norm(r.area),norm(r.team),norm(r.item),specialForecastBucket(ownerLabel)),customer:r.customer,customerName:r.customerName,area:r.area,team:r.team,item:r.item,repUid,ownerLabel,supervisorUid});
 if(profile.role==="rep"){
  const positions=new Set([...territory.keys(), ...[...explicitly.keys()].map(k=>key(...JSON.parse(k).slice(0,2)))]);
  for(const at of positions){
   const [area,team]=JSON.parse(at);
   const single=southArea(area)?null:only(reps.get(norm(territory.get(at))));
   if((shared.has(at)||single?.uid!==profile.uid)&&![...explicitly].some(([k,p])=>p.uid===profile.uid&&key(...JSON.parse(k).slice(0,2))===at))continue;
   const products=new Map(catalog.get(team));
   for(const [k,p] of explicitly){
    const [a,t,item]=JSON.parse(k);
    if(a===area&&t===team&&p.uid===profile.uid&&!products.has(item)){
     const original=approvedItems.find(x=>byProduct(x.area,x.team,x.item)===k);
     products.set(item,{team:original.team,item:original.item});
    }
   }
   for(const [item,display] of products){
    const id=key(area,team,item),override=explicitly.get(id);
    // Never guess within a contested item/territory. Approved exceptions may override.
    if(override?override.uid!==profile.uid:shared.has(at)||single?.uid!==profile.uid)continue;
    for(const row of pharmacies.get(area)||[])add({...row,...display},profile.uid,profile.name,null);
   }
  }
 }else{
  for(const r of special.values())if(roster.get(text(r.customer))?.areas.size===1&&norm(roster.get(text(r.customer)).area)===norm(r.area))add(r,null,r.bucket,profile.uid);
 }
 const forecastTeams=[...new Set(assignments.map(a=>a.team))];
 const actuals=master.flatMap(r=>{
  if(profile.role==="rep"){
   const seller=southArea(r.area)?southSellerProfile(r.rep,southProfiles):only(reps.get(norm(r.rep)));
   return seller?.uid===profile.uid?[{...r,repUid:profile.uid}]:[];
  }
  if(!specialForecastBucket(r.rep)||only(supervisors.get(norm(r.team)))?.uid!==profile.uid)return [];
  return [{...r,supervisorUid:profile.uid}];
 });
 return buildForecast({viewer:{...profile,forecastTeams},month,assignments,sales:actuals,publication});
}
