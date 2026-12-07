import {collection,doc,getDocsFromServer,getDocFromServer,writeBatch,runTransaction,Bytes,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {accessScope,scopeKey,matchesAccessScope,employeeReady,allowedYears} from "./scope.js?v=1";

import {buildHierarchyIndex,hierarchyFor,sameHierarchy} from "./hierarchy.js?v=territory-1";
import {accountByLabel,makeTerritoryTeams,makeMultiTeamScope,territorySales,territoryTeamPrefix} from "./territory-scope.js?v=2";
import {comparisonVersion,isChronicTeam,projectSalesDay} from "./opportunity-projection.mjs?v=1";
const COLS=["rep","customer","customerName","area","team","group","item","date","month","value","units","bonus"];
const ROLES=new Set(["rep","supervisor","chronic","anti-infective","country-manager"]);
const encoder=new TextEncoder(),CHUNK=300000;
const master=(db,y)=>doc(db,"masterData","staging-"+y);
const release=(db,y)=>doc(db,"system","distribution-"+y);
const profile=(db,uid)=>doc(db,"users",uid);
const manifest=(db,uid,y)=>doc(db,"userData",uid,"years",y);
const masterPart=(db,y,d,h,i)=>doc(db,"masterData","staging-"+y,"chunks",d+"_"+h+"_"+i);
const userPart=(db,uid,y,d,h,i)=>doc(db,"userData",uid,"years",y,"chunks",d+"_"+h+"_"+i);
const oppVersion=m=>m?.opportunityComparison??0;
const rev=s=>s.exists()?s.data().revision:null;
const fail=m=>{throw Error(m)};
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
const gzip=async b=>new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
const fmt=n=>n.toLocaleString("en-US");
const chronic=r=>isChronicTeam(r[4]);
const own=(u,r)=>u.role==="country-manager"||(["chronic","anti-infective"].includes(u.role)?u.teams.includes(r[4]):u.role==="supervisor"?!!u.team&&r[4]===u.team:r[0]===u.name);
function validate(s){
 if(!s.exists())fail("Profile removed.");
 const p=s.data();
 if(s.id!==p.uid||p.uid!=="dad-"+p.id||!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(p.id)||!p.name?.trim()||!ROLES.has(p.role)||typeof p.active!=="boolean")fail("Invalid employee profile: "+s.id);
 accessScope(p);
 if(p.role==="supervisor"&&!p.team||["chronic","anti-infective"].includes(p.role)&&!p.teams.length)fail("Missing team scope: "+p.id);
 if(p.active&&(!employeeReady(p)||!Number.isSafeInteger(p.credentialsValidAfter)||p.credentialsValidAfter<0||!allowedYears(p).length))fail("Active account is not ready: "+p.id);
 return p;
}
function guard(p){return JSON.stringify([scopeKey(p),p.active,p.credentialsRotated??null,p.credentialsValidAfter??null,p.salesYears??null])}
async function parallel(items,n,fn){
 const out=new Array(items.length);let i=0;
 await Promise.all(Array.from({length:Math.min(items.length,n)},async()=>{while(i<items.length){const j=i++;out[j]=await fn(items[j],j)}}));return out;
}
function sameDays(a,b){
 const keys=Object.keys(a||{});
 return keys.length===Object.keys(b).length&&keys.every(k=>a[k]?.hash===b[k]?.hash&&a[k]?.rows===b[k]?.rows&&a[k]?.chunks===b[k]?.chunks&&a[k]?.bytes===b[k]?.bytes);
}
function validEntry(e){return e&&/^[a-f0-9]{64}$/.test(e.hash)&&Number.isSafeInteger(e.chunks)&&e.chunks>0&&e.chunks<=100&&Number.isSafeInteger(e.rows)&&e.rows>0&&Number.isSafeInteger(e.bytes)&&e.bytes>0;}
export async function analyzePublishedSupervisor({db,year:y,territoryChange,assertAdmin,status}){
 assertAdmin();
 if(!/^20\d{2}$/.test(y)||!territoryChange)fail("Enter a supervisor assignment and a valid published year.");
 const [ms,rs]=await Promise.all([getDocFromServer(master(db,y)),getDocFromServer(release(db,y))]);
 const m=ms.data(),r=rs.data();
 if(!m||!r||m.schema!==1||r.schema!==1||m.year!==y||r.year!==y||!m.revision||!r.revision||m.revision!==r.sourceRevision||JSON.stringify(m.columns)!==JSON.stringify(COLS))fail("This year does not have a matching published sales release. Staging data cannot be used.");
 if(!m.days||typeof m.days!=="object"||!Number.isSafeInteger(m.rows)||m.rows<1||!Number.isFinite(m.totalValue)||!Number.isFinite(m.totalUnits))fail("Invalid published dataset.");
 const dates=Object.keys(m.days).sort(), decoder=new TextDecoder("utf-8",{fatal:true});
 if(!dates.length||dates.length>366||dates.some(date=>!date.startsWith(y+"-")||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!validEntry(m.days[date])))fail("Invalid published dates.");
 let done=0;
 status("Reading the published year from Firebase. No workbook upload needed.");
 const result=await parallel(dates,6,async date=>{
  const meta=m.days[date],parts=[];
  for(let i=0;i<meta.chunks;i++){
   assertAdmin();
   const doc=await getDocFromServer(masterPart(db,y,date,meta.hash,i)),value=doc.data();
   if(!doc.exists()||value.schema!==1||value.date!==date||value.hash!==meta.hash||value.index!==i||!value.payload)fail("Published chunk verification failed: "+date);
   parts.push(value.payload.toUint8Array());
  }
  if(parts.reduce((n,x)=>n+x.byteLength,0)!==meta.bytes)fail("Published chunk size mismatch: "+date);
  const raw=new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  if(await hash(raw)!==meta.hash)fail("Published data checksum mismatch: "+date);
  const rows=JSON.parse(decoder.decode(raw));
  if(!Array.isArray(rows)||rows.length!==meta.rows||rows.some(x=>!Array.isArray(x)||x.length!==COLS.length||x[7]!==date))fail("Published row count or date mismatch: "+date);
  done++;if(done%20===0||done===dates.length)status("Verified published days: "+done+"/"+dates.length);
  return [date,rows.map(row=>JSON.stringify(row))];
 });
 const masterPlan={year:y,rows:m.rows,totalValue:m.totalValue,totalUnits:m.totalUnits,base:m.revision,days:m.days,changes:[],unchanged:dates.length,bytes:0,writes:0,sourceBytes:m.sourceBytes??0,publishedRelease:r.revision};
 const daily=await analyzeDaily({db,parsed:{year:y,map:new Map(result)},masterPlan,territoryChange,assertAdmin,status});
 return {...masterPlan,daily,fromPublished:true};
}
export async function analyzeDaily({db,parsed,masterPlan:p,assertAdmin,status,territoryChange=null}){
 assertAdmin();
 const y=p.year;
 if(!/^\d{4}$/.test(y)||parsed.year!==y||!p.rows)fail("Invalid workbook year or empty data.");
 const [ms,ps,rs]=await Promise.all([getDocFromServer(master(db,y)),getDocsFromServer(collection(db,"users")),getDocFromServer(release(db,y))]);
 if(rev(ms)!==p.base)fail("Master changed during analysis. Analyze again.");
 if(p.publishedRelease&&(rev(rs)!==p.publishedRelease||rs.data().sourceRevision!==p.base))fail("The published release changed. Analyze again.");
 if(ms.exists()&&(ms.data().schema!==1||ms.data().year!==y||JSON.stringify(ms.data().columns)!==JSON.stringify(COLS)))fail("Unknown master format.");
 if(rs.exists()&&(rs.data().schema!==1||rs.data().year!==y))fail("Unknown distribution format.");
 const profiles=ps.docs.map(validate).sort((a,b)=>a.id.localeCompare(b.id));
 if(!profiles.length||profiles.length>200)fail("Unexpected employee count; review before publishing.");
 const daily=[...parsed.map.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,rows])=>({date,rows:rows.slice().sort().map(v=>JSON.parse(v))}));
 const all=daily.flatMap(d=>d.rows);
 if(all.length!==p.rows||!daily.length)fail("Workbook row count mismatch.");
 let migration=null,refreshUid=null;
 if(territoryChange){
  const before=accountByLabel(profiles,"supervisor",territoryChange.supervisorId);
  const approved=allowedYears(before);
  if(!territoryChange.refreshOnly&&approved.some(year=>year!==y))fail("This supervisor has another approved year. Use a coordinated multi-year scope change.");
  if(!territoryChange.refreshOnly&&before.active&&!approved.includes(y))fail("Use the workbook for a year already approved for this supervisor.");
  if(territoryChange.refreshOnly){
   if(!territorySales(before,profiles))fail("Choose an existing territory or multi-team supervisor.");
   if(before.active&&!approved.includes(y))fail("Select a published year already approved for this supervisor.");
   refreshUid=before.uid;
  }
  const teamMode=territoryChange.mode==="teams";
  if(territoryChange.mode&&!["reps","teams"].includes(territoryChange.mode))fail("Invalid supervisor scope type.");
  const teams=territoryChange.refreshOnly?before.teams:teamMode?makeMultiTeamScope(territoryChange.teamNames,new Set(all.map(r=>r[4]))):makeTerritoryTeams(profiles,territoryChange.repIds,territoryChange.areas);
  if(JSON.stringify(teams)!==JSON.stringify(before.teams)){
   const team=before.team.startsWith(territoryTeamPrefix)?before.team:territoryTeamPrefix+crypto.randomUUID();
   const after={...before,team,teams,scopeVersion:before.scopeVersion+1};
   accessScope(after);migration={before,after,mode:teamMode?"teams":"reps"};
  }
 }

 if(p.publishedRelease&&!migration&&!refreshUid)return {writes:0,alreadyAssigned:true};
 const hierarchyIndex=buildHierarchyIndex(profiles.map(u=>migration?.before.uid===u.uid?migration.after:u));
 const sourceRevision=p.changes.length?crypto.randomUUID():p.base;
 if(!sourceRevision)fail("Master revision missing.");
 const previous=await parallel(profiles,8,u=>getDocFromServer(manifest(db,u.uid,y)));
 const users=[],parts=[];
 for(const c of p.changes)for(const [i,part] of c.chunks.entries())parts.push({ref:masterPart(db,y,c.date,c.entry.hash,i),date:c.date,hash:c.entry.hash,index:i,part});
 let ownRows=0,comparisonRows=0,userChunks=0,activeUnapproved=0,removedDays=0;
 for(let k=0;k<profiles.length;k++){
  assertAdmin();
  const before=profiles[k],u=migration?.before.uid===before.uid?migration.after:before,oldSnap=previous[k],old=oldSnap.exists()?oldSnap.data():null;
  if(refreshUid&&refreshUid!==u.uid){users.push({u,key:guard(before),oldRevision:rev(oldSnap),changed:false});continue;}
  if(old&&(old.schema!==1||old.year!==y||JSON.stringify(old.columns)!==JSON.stringify(["scopeFlag",...COLS])||old.testOnly===true))fail("Unexpected user manifest: "+u.id);
  if(u.active&&allowedYears(u).includes(y)&&(!old||!matchesAccessScope(old,before)))fail("Active account scope changed or missing: "+u.id+". Resolve before publishing.");
  if(u.active&&!allowedYears(u).includes(y))activeUnapproved++;
  const scoped=territorySales(u,profiles);
  const owns=scoped||((r)=>own(u,r));
  const owned=all.filter(owns),areas=new Set(owned.map(r=>r[3])),restrict=u.role==="chronic"||(u.role==="rep"&&owned.some(chronic));
  const days={};let ownCount=0,compareCount=0,changedChunks=0;
  for(const d of daily){
   const {projected,ownCount:ownDay,compareCount:comparisonDay}=projectSalesDay(d.rows,{owns,areas,companyWide:u.role==="country-manager",chronicOnly:restrict,anonymousComparison:!!scoped,hideBonus:u.role==="rep"});
   ownCount+=ownDay;compareCount+=comparisonDay;
   if(!projected.length)continue;
   const raw=encoder.encode(JSON.stringify(projected)),h=await hash(raw),prior=old?.days?.[d.date];
   if(prior?.hash===h&&validEntry(prior)&&prior.rows===projected.length){days[d.date]=prior;continue}
   const packed=await gzip(raw),chunks=[];
   for(let i=0;i<packed.length;i+=CHUNK)chunks.push(packed.slice(i,i+CHUNK));
   days[d.date]={hash:h,rows:projected.length,bytes:packed.length,chunks:chunks.length};
   for(const [i,part] of chunks.entries())parts.push({ref:userPart(db,u.uid,y,d.date,h,i),date:d.date,hash:h,index:i,part});
   changedChunks+=chunks.length;
  }
  const removed=Object.keys(old?.days||{}).filter(d=>!Object.hasOwn(days,d)).length;
  removedDays+=removed;userChunks+=changedChunks;ownRows+=ownCount;comparisonRows+=compareCount;
  const hierarchy=hierarchyFor(u,hierarchyIndex);
  const opportunityComparison=scoped?comparisonVersion:0;
  const changed=!old||(oppVersion(old)!==opportunityComparison)||!sameHierarchy(old.hierarchy,hierarchy)||old.sourceRevision!==sourceRevision||!matchesAccessScope(old,u)||!sameDays(old.days,days)||old.ownRows!==ownCount||old.comparisonRows!==compareCount||old.earliest!==daily[0].date||old.latest!==daily.at(-1).date;
  if(migration?.after.uid===u.uid&&!ownCount)fail("No workbook rows match the territory supervisor assignment. Nothing was published.");
  users.push({u,hierarchy,opportunityComparison,key:guard(before),oldRevision:rev(oldSnap),changed,days,ownCount,compareCount,changedChunks,removed});
  status("Preparing permission-scoped datasets: "+(k+1)+"/"+profiles.length);
 }
 const changedUsers=users.filter(x=>x.changed).length;
 const needsRelease=!!p.changes.length||changedUsers>0||!rs.exists()||rs.data().sourceRevision!==sourceRevision||rs.data().accounts!==profiles.length;
 const writes=parts.length+Number(p.changes.length>0)+changedUsers+Number(needsRelease)+2*Number(!!migration);
 const reads=parts.length+profiles.length*4+6;
 const byteEstimate=encoder.encode(JSON.stringify({days:p.days,users:users.filter(x=>x.changed).map(x=>({days:x.days,scope:accessScope(x.u)}))})).length;
 if(byteEstimate>4500000)fail("Manifest transaction too large. Use quota-aware maintenance.");
 return {year:y,refreshUid,masterPlan:p,sourceRevision,migration,oldRelease:rev(rs),users,parts,writes,reads,changedUsers,userChunks,masterChunks:parts.length-userChunks,needsRelease,ownRows,comparisonRows,removedDays,activeUnapproved,active:profiles.filter(x=>x.active).length,bytes:parts.reduce((a,c)=>a+c.part.length,0)};
}
export async function publishDaily({db,plan:p,assertAdmin,status}){
 assertAdmin();
 if(!p.writes)return {writes:0,verified:0};
 if(p.writes>15000)fail("Combined write estimate exceeds 15,000. Do not publish without a quota-aware plan.");
 const y=p.year,m=p.masterPlan,lock=doc(db,"system","account-operations-lock");
 const verify=async()=>{
  const [ms,rs,ps]=await Promise.all([getDocFromServer(master(db,y)),getDocFromServer(release(db,y)),getDocsFromServer(collection(db,"users"))]);
  if(rev(ms)!==m.base||rev(rs)!==p.oldRelease)fail("Master or distribution changed. Analyze again.");
  const keys=new Map(ps.docs.map(s=>[s.id,guard(validate(s))]));
  if(keys.size!==p.users.length||p.users.some(x=>keys.get(x.u.uid)!==x.key))fail("Employee profiles changed. Analyze again.");
 };
 await verify();
 let batch=writeBatch(db),count=0,weight=0,done=0;
 const flush=async()=>{if(!count)return;assertAdmin();await batch.commit();done+=count;status("Uploaded "+fmt(done)+"/"+fmt(p.parts.length)+" changed chunks.");batch=writeBatch(db);count=0;weight=0;};
 for(const c of p.parts){
  if(count>=200||weight+c.part.length>1800000)await flush();
  batch.set(c.ref,{schema:1,date:c.date,hash:c.hash,index:c.index,payload:Bytes.fromUint8Array(c.part)});
  count++;weight+=c.part.length;
 }
 await flush();
 done=0;
 await parallel(p.parts,10,async c=>{
  assertAdmin();
  const s=await getDocFromServer(c.ref),v=s.data();
  if(!s.exists()||v.schema!==1||v.date!==c.date||v.hash!==c.hash||v.index!==c.index||!v.payload||await hash(v.payload.toUint8Array())!==await hash(c.part))fail("Changed chunk verification failed.");
  done++;if(done%50===0||done===p.parts.length)status("Verified "+fmt(done)+"/"+fmt(p.parts.length)+" changed chunks.");
 });
 await verify();
 status("Committing master and employee manifests together…");
 const revision=crypto.randomUUID();
 await runTransaction(db,async tx=>{
  assertAdmin();
  const [ms,rs,accountLock]=await Promise.all([tx.get(master(db,y)),tx.get(release(db,y)),p.migration?tx.get(lock):null]);
  if(accountLock?.exists()&&accountLock.data().status!=="idle")fail("An account operation is still in progress.");
  if(rev(ms)!==m.base||rev(rs)!==p.oldRelease)fail("Master or release changed. Analyze again.");
  const snapshots=await Promise.all(p.users.map(async x=>[await tx.get(profile(db,x.u.uid)),await tx.get(manifest(db,x.u.uid,y))]));
  for(let i=0;i<p.users.length;i++){
   const x=p.users[i],[ps,old]=snapshots[i];
   if(guard(validate(ps))!==x.key||rev(old)!==x.oldRevision)fail("Profile or user manifest changed: "+x.u.id+". Analyze again.");
  }
  if(p.migration){
   const {before,after}=p.migration;
   tx.update(profile(db,after.uid),{team:after.team,teams:after.teams,scopeVersion:after.scopeVersion,territoryScopeUpdatedAt:serverTimestamp()});
   tx.set(doc(db,"auditLogs","territory-"+revision),{schema:1,operation:"custom-supervisor-scope",scopeMode:p.migration.mode,targetUid:after.uid,year:y,previousVersion:before.scopeVersion,scopeVersion:after.scopeVersion,recordedAt:serverTimestamp()});
  }
  if(m.changes.length)tx.set(master(db,y),{schema:1,columns:COLS,revision:p.sourceRevision,year:y,days:m.days,rows:m.rows,totalValue:m.totalValue,totalUnits:m.totalUnits,sourceBytes:m.sourceBytes,publishedAt:serverTimestamp()});
  const dates=Object.keys(m.days).sort();
  for(const x of p.users)if(x.changed)tx.set(manifest(db,x.u.uid,y),{schema:1,columns:["scopeFlag",...COLS],year:y,revision,sourceRevision:p.sourceRevision,scope:scopeKey(x.u),accessScope:accessScope(x.u),hierarchy:x.hierarchy,days:x.days,earliest:dates[0],latest:dates.at(-1),ownRows:x.ownCount,comparisonRows:x.compareCount,...(x.opportunityComparison?{opportunityComparison:x.opportunityComparison}:{}),publishedAt:serverTimestamp()});
  if(p.needsRelease)tx.set(release(db,y),{schema:1,year:y,revision,sourceRevision:p.sourceRevision,accounts:p.users.length,changedChunks:p.userChunks,masterChangedChunks:p.masterChunks,estimatedWrites:p.writes,publishedAt:serverTimestamp()});
 });
 return {writes:p.writes,verified:done};
}
