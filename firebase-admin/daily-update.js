import {collection,doc,getDocsFromServer,getDocFromServer,writeBatch,runTransaction,Bytes,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {accessScope,scopeKey,matchesAccessScope,employeeReady,allowedYears} from "./scope.js?v=1";

import {buildHierarchyIndex,hierarchyFor,sameHierarchy} from "./hierarchy.js?v=territory-1";
import {accountByLabel,makeTerritoryTeams,makeMultiTeamScope,territorySales,territoryTeamPrefix} from "./territory-scope.js?v=2";
import {comparisonVersion,isChronicTeam,projectSalesDay} from "./opportunity-projection.mjs?v=2";
import {ownersFromWorkbook,projectWorkbookOwners,yearsToRedistribute} from "./territory-workbook.mjs?v=3";
import {sourceUploadStamp} from "./sales-upload-time.mjs?v=1";
const OWNERSHIP_POLICY="latest-up-only-v1";
import {COMMERCIAL_ROLE,validMasterColumns,validScopedForRole,sameColumns,hasSalesmanColumn,validateMasterRow,scopedColumnsFor,sellerAssigned} from "./sales-attribution.mjs?v=1";
const ROLES=new Set(["rep","supervisor","chronic","anti-infective","country-manager",COMMERCIAL_ROLE]);
const encoder=new TextEncoder(),CHUNK=300000;
const master=(db,y)=>doc(db,"masterData","staging-"+y);
const release=(db,y)=>doc(db,"system","distribution-"+y);
const territoryPointer=db=>doc(db,"system","territory-workbook");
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
const own=(u,r)=>u.role===COMMERCIAL_ROLE?sellerAssigned(r):u.role==="country-manager"||(["chronic","anti-infective"].includes(u.role)?u.teams.includes(r[4]):u.role==="supervisor"?!!u.team&&r[4]===u.team:r[0]===u.name);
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
async function readSavedSales({db,year:y,assertAdmin,status,allowStaged=false}){
 assertAdmin();
 if(!/^20\d{2}$/.test(y))fail("Enter a valid sales year.");
 const [ms,rs]=await Promise.all([getDocFromServer(master(db,y)),getDocFromServer(release(db,y))]);
 const m=ms.data(),r=rs.data();
 if(!m||m.schema!==1||m.year!==y||!m.revision||!validMasterColumns(m.columns)
    ||(!r&&!allowStaged)||(r&&(r.schema!==1||r.year!==y||!r.revision||m.revision!==r.sourceRevision)))
  fail(y+" has no matching published master. Review the separately staged changes before redistributing.");

 if(!m.days||typeof m.days!=="object"||!Number.isSafeInteger(m.rows)||m.rows<1||!Number.isFinite(m.totalValue)||!Number.isFinite(m.totalUnits))fail("Invalid published dataset.");
 const dates=Object.keys(m.days).sort(), decoder=new TextDecoder("utf-8",{fatal:true});
 if(!dates.length||dates.length>366||dates.some(date=>!date.startsWith(y+"-")||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!validEntry(m.days[date])))fail("Invalid published dates.");
 let done=0;
 status("Reading "+y+" from the private sales archive. No workbook upload needed.");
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
  if(!Array.isArray(rows)||rows.length!==meta.rows||rows.some(x=>!validateMasterRow(x,m.columns,date)))fail("Published row count or date mismatch: "+date);
  done++;if(done%20===0||done===dates.length)status("Verified published days: "+done+"/"+dates.length);
  return [date,rows.map(row=>JSON.stringify(row)),meta.chunks];
 });
 const masterPlan={year:y,columns:m.columns,rows:m.rows,totalValue:m.totalValue,totalUnits:m.totalUnits,base:m.revision,days:m.days,changes:[],unchanged:dates.length,bytes:0,writes:0,sourceBytes:m.sourceBytes??0,savedRelease:rev(rs)};
 return {masterPlan,parsed:{year:y,columns:m.columns,map:new Map(result.map(([date,rows])=>[date,rows]))},reads:2+result.reduce((n,[,,chunks])=>n+chunks,0)};
}
// Admin-only, read-only preparation. Keep raw seller labels before the separate reporting redistribution.
export async function analyzePublishedForecast({db,month,viewerUid,itemAssignments=[],sharedTerritories=[],assertAdmin,status=()=>{}}){
 assertAdmin();
 if(!/^20\d{2}-(0[1-9]|1[012])$/.test(month))fail("Choose a valid forecast month.");
 const year=+month.slice(0,4),years=[year,year-1,year-2].map(String);
 const [current,ps,rs]=await Promise.all([getTerritoryPointer(db),getDocsFromServer(collection(db,"users")),parallel(years,3,y=>getDocFromServer(release(db,y)))]);
 if(!current||+current.year>year)fail("No verified current territory map is available for this month.");
 const profiles=ps.docs.map(validate),viewer=profiles.find(x=>x.uid===viewerUid&&x.active===true);
 if(!viewer)fail("Choose an active employee.");
 const available=years.filter((_,i)=>rs[i].exists());
 if(!available.includes(current.year))fail("The territory source year is not in the planning window.");
 const rawRows=[],publication={};
 for(const y of available){
  const saved=await readSavedSales({db,year:y,assertAdmin,status});
  if(saved.masterPlan.savedRelease!==rev(rs[years.indexOf(y)]))fail("Published sales changed. Try again.");
  const dates=[...saved.parsed.map.keys()].sort(),first=dates[0],last=dates.at(-1);
  publication[y]={published:true,from:first,through:last,completeYear:first===y+"-01-01"&&last===y+"-12-31"};
  for(const rows of saved.parsed.map.values())for(const encoded of rows)rawRows.push(JSON.parse(encoded));
 }
 assertAdmin();
 // An ownership or role change while loading invalidates the prepared view.
 const [latest,latestProfile,...latestReleases]=await Promise.all([getTerritoryPointer(db),getDocFromServer(profile(db,viewerUid)),...years.map(y=>getDocFromServer(release(db,y)))]);
 if(latest?.revision!==current.revision||guard(validate(latestProfile))!==guard(viewer)||latestReleases.some((snap,i)=>rev(snap)!==rev(rs[i])))fail("Forecast data or access changed. Try again.");
 const {projectForecastSheet}=await import("../forecast/coverage.mjs?v=1");
 return projectForecastSheet({viewer,profiles,territoryEntries:current.entries,rawRows,coverageYear:current.year,month,publication,itemAssignments,sharedTerritories});
}

// Keep ordered [territory, owner] pairs in memory for hashing/lookup only.
function territoryDocument(ownership){
 const {entries,...fields}=ownership;
 const data={...fields,entries:entries.map(([key,owner])=>({key,owner}))};
 if(encoder.encode(JSON.stringify(data)).length>700000)fail("Territory map exceeds storage size limits. No data was written.");
 return data;
}
async function getTerritoryPointer(db){
 const snap=await getDocFromServer(territoryPointer(db)),d=snap.data();
 if(!snap.exists())return null;
 if(d.schema!==1||!/^20\d{2}$/.test(d.year)||!/^[a-f0-9]{64}$/.test(d.assignmentRevision)||typeof d.revision!=="string"||
    !Array.isArray(d.entries)||d.entries.length>5000||d.entries.some(x=>!x||Array.isArray(x)||typeof x.key!=="string"||typeof x.owner!=="string"))
  fail("Invalid current territory workbook. No update was prepared.");
 return {...d,entries:d.entries.map(({key,owner})=>[key,owner])};
}
export async function analyzePublishedSupervisor({db,year,territoryChange,assertAdmin,status}){
 if(!territoryChange)fail("Choose a supervisor assignment.");
 const [saved,current]=await Promise.all([readSavedSales({db,year,assertAdmin,status}),getTerritoryPointer(db)]);
 if(current&&year<current.year&&current.policy!==OWNERSHIP_POLICY)fail("Analyze and publish the latest Up before changing an archived supervisor scope.");
 const masterPlan={...saved.masterPlan,publishedRelease:saved.masterPlan.savedRelease};
 const daily=await analyzeDaily({db,parsed:saved.parsed,masterPlan,territoryChange,assertAdmin,status,ownership:current});
 daily.territoryGuard={base:current?.revision??null};
 return {...masterPlan,daily,fromPublished:true};
}
export async function analyzeLatestTerritories({db,assertAdmin,status}){
 assertAdmin();
 const masters=await getDocsFromServer(collection(db,"masterData"));
 const years=masters.docs.filter(s=>/^staging-20\d{2}$/.test(s.id)).map(s=>s.id.slice(8)).sort().reverse();
 for(const year of years){
  assertAdmin();
  const r=await getDocFromServer(release(db,year));
  if(!r.exists())continue;
  const saved=await readSavedSales({db,year,assertAdmin,status});
  const daily=await analyzeWorkbookRelease({db,parsed:saved.parsed,masterPlan:saved.masterPlan,assertAdmin,status});
  daily.reads+=saved.reads;
  return {...saved.masterPlan,daily,fromTerritories:true};
 }
 fail("There is no published ownership workbook yet. Upload the current Up.xlsx first.");
}
export async function analyzeWorkbookRelease({db,parsed,masterPlan,assertAdmin,status,territoryChange=null}){
 assertAdmin();
 const [prior,masters,profileDocs]=await Promise.all([getTerritoryPointer(db),getDocsFromServer(collection(db,"masterData")),getDocsFromServer(collection(db,"users"))]);
 const profiles=profileDocs.docs.map(validate);
 const catalog=masters.docs.filter(s=>/^staging-20\d{2}$/.test(s.id)).map(s=>({year:s.id.slice(8),masterRevision:s.data().revision})).sort((a,b)=>b.year.localeCompare(a.year));
 const catalogReleases=await parallel(catalog,6,async d=>({...d,release:(await getDocFromServer(release(db,d.year))).data()}));
 let sourceYear=prior?.year||parsed.year, seed=null, ownership=prior, unresolved=[],carried=0,archiveReads=0;
 if(!prior){
  const newer=catalogReleases.find(d=>d.year>parsed.year&&d.release?.schema===1);
  if(newer){if(newer.release.sourceRevision!==newer.masterRevision)fail("Publish or resolve the newer staged workbook before distributing this archive.");sourceYear=newer.year;}
 }
 if(!prior||parsed.year>=prior.year||prior.policy!==OWNERSHIP_POLICY){
  const source=sourceYear>parsed.year?(seed=await readSavedSales({db,year:sourceYear,assertAdmin,status})).parsed:parsed;
  archiveReads+=seed?.reads??0;
  sourceYear=source.year;
  const {entries,unresolved:issues,carried:carriedCount}=ownersFromWorkbook([...source.map.values()].flatMap(lines=>lines.map(line=>JSON.parse(line))),profiles);
  unresolved=issues;carried=carriedCount;
  const raw=encoder.encode(JSON.stringify([OWNERSHIP_POLICY,entries]));
  if(raw.length>700000||entries.length>5000)fail("Territory map exceeds size limits.");
  const assignmentRevision=await hash(raw);
  ownership={schema:1,year:sourceYear,entries,assignmentRevision,policy:OWNERSHIP_POLICY,revision:prior?.year===sourceYear&&prior?.assignmentRevision===assignmentRevision?prior.revision:crypto.randomUUID()};
 }
 if(!ownership.entries.length){
  fail("No current territories could be matched to representative accounts in "+sourceYear+". Nothing can be published from this preview. Check the latest Up.xlsx.");
 }
 const pointerUpdate=ownership?.revision!==prior?.revision?ownership:null;
 // Daily releases can maintain an already published archive, never publish a staged archive for the first time.
 const isPublishedArchive=d=>d.release?.schema===1&&d.release.year===d.year&&!!d.release.revision&&d.release.sourceRevision===d.masterRevision;
 const deferred=catalogReleases.filter(d=>d.year<parsed.year&&!isPublishedArchive(d)).map(d=>d.year).sort();
 const historical=yearsToRedistribute({incomingYear:parsed.year,sourceYear:ownership.year,territoryRevision:ownership.assignmentRevision,releases:catalogReleases.filter(isPublishedArchive).map(d=>({year:d.year,masterRevision:d.masterRevision,assignedAt:d.release.territoryRevision,sourceRevision:d.release.sourceRevision}))});
 const daily=await analyzeDaily({db,parsed,masterPlan,assertAdmin,status,territoryChange,ownership});
 // This analysis of earlier years never changes their source/master file.
 const archives=[];
 for(const year of historical){
  const saved=await readSavedSales({db,year,assertAdmin,status});archiveReads+=saved.reads;
  const old=await analyzeDaily({db,parsed:saved.parsed,masterPlan:saved.masterPlan,assertAdmin,status,ownership});
  if(old.writes)archives.push(old);
 }
 if(daily.migration&&archives.length)fail("Publish territory history separately from a manual supervisor scope change. Clear the supervisor selection and analyze the workbook again.");
 const source=seed?{year:seed.masterPlan.year,master:seed.masterPlan.base,release:seed.masterPlan.savedRelease}:null;
 const years=[daily,...archives],wideWrites=years.reduce((n,x)=>n+x.writes,0)+Number(!!pointerUpdate);
 return {...daily,yearWrites:daily.writes,writes:wideWrites,reads:years.reduce((n,x)=>n+x.reads,0)+archiveReads+catalogReleases.length*2+profiles.length+2,
  archives,territoryGuard:{base:prior?.revision??null,update:pointerUpdate,source},
  territoryReview:{sourceYear,carried,unresolved,deferred,archives:archives.map(x=>x.year),changes:years.map(x=>({year:x.year,transfers:x.transfers,unassigned:x.unassigned})),mapSize:ownership.entries.length},
  userChunks:years.reduce((n,x)=>n+x.userChunks,0),masterChunks:years.reduce((n,x)=>n+x.masterChunks,0),bytes:years.reduce((n,x)=>n+x.bytes,0),
  changedUsers:years.reduce((n,x)=>n+x.changedUsers,0),removedDays:years.reduce((n,x)=>n+x.removedDays,0)};
}
export async function analyzeDaily({db,parsed,masterPlan:p,assertAdmin,status,territoryChange=null,ownership=null}){
 assertAdmin();
 const y=p.year;
 if(!/^\d{4}$/.test(y)||parsed.year!==y||!p.rows||!validMasterColumns(p.columns)||!sameColumns(parsed.columns,p.columns))fail("Invalid workbook year, columns or empty data.");
 const [ms,ps,rs]=await Promise.all([getDocFromServer(master(db,y)),getDocsFromServer(collection(db,"users")),getDocFromServer(release(db,y))]);
 if(rev(ms)!==p.base)fail("Master changed during analysis. Analyze again.");
 if(Object.hasOwn(p,"savedRelease")&&rev(rs)!==p.savedRelease)fail("Saved release changed. Analyze again.");
 if(p.publishedRelease&&(rev(rs)!==p.publishedRelease||rs.data().sourceRevision!==p.base))fail("The published release changed. Analyze again.");
 if(ms.exists()&&(ms.data().schema!==1||ms.data().year!==y||!validMasterColumns(ms.data().columns)))fail("Unknown master format.");
 if(rs.exists()&&(rs.data().schema!==1||rs.data().year!==y))fail("Unknown distribution format.");
 const profiles=ps.docs.map(validate).sort((a,b)=>a.id.localeCompare(b.id));
 if(!profiles.length||profiles.length>200)fail("Unexpected employee count; review before publishing.");
 const daily=[...parsed.map.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,rows])=>({date,rows:rows.slice().sort().map(v=>JSON.parse(v))}));
 const {transfers,unassigned}=ownership?projectWorkbookOwners(daily,ownership.entries,{archive:y<ownership.year}):{transfers:[],unassigned:[]};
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
  if(old&&(old.schema!==1||old.year!==y||!validScopedForRole(old.columns,before.role)||old.testOnly===true))fail("Unexpected user manifest: "+u.id);
  if(u.active&&allowedYears(u).includes(y)&&(!old||!matchesAccessScope(old,before)))fail("Active account scope changed or missing: "+u.id+". Resolve before publishing.");
  if(u.active&&!allowedYears(u).includes(y))activeUnapproved++;
  const columns=scopedColumnsFor(u.role,p.columns);
  if(u.role===COMMERCIAL_ROLE&&!hasSalesmanColumn(columns)){
   if(u.active&&allowedYears(u).includes(y))fail("Salesman data is missing for an approved Commercial Manager year: "+y);
   users.push({u,key:guard(before),oldRevision:rev(oldSnap),changed:false});continue;
  }
  const scoped=territorySales(u,profiles);
  const owns=scoped||((r)=>own(u,r));
  const owned=all.filter(owns),areas=new Set(owned.map(r=>r[3])),restrict=u.role==="chronic"||(u.role==="rep"&&owned.some(chronic));
  const days={};let ownCount=0,compareCount=0,changedChunks=0;
  for(const d of daily){
   const {projected,ownCount:ownDay,compareCount:comparisonDay}=projectSalesDay(d.rows,{owns,areas,companyWide:u.role==="country-manager",chronicOnly:restrict,anonymousComparison:!!scoped,hideBonus:u.role==="rep",role:u.role,includeSalesman:hasSalesmanColumn(columns)});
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
  if(u.role===COMMERCIAL_ROLE&&u.active&&allowedYears(u).includes(y)&&!ownCount)fail("No Salesman assignments for an approved Commercial Manager year: "+y);
  const removed=Object.keys(old?.days||{}).filter(d=>!Object.hasOwn(days,d)).length;
  removedDays+=removed;userChunks+=changedChunks;ownRows+=ownCount;comparisonRows+=compareCount;
  const hierarchy=hierarchyFor(u,hierarchyIndex);
  const opportunityComparison=scoped?comparisonVersion:0;
  const changed=!old||!sameColumns(old.columns,columns)||(oppVersion(old)!==opportunityComparison)||!sameHierarchy(old.hierarchy,hierarchy)||old.sourceRevision!==sourceRevision||!matchesAccessScope(old,u)||!sameDays(old.days,days)||old.ownRows!==ownCount||old.comparisonRows!==compareCount||old.earliest!==daily[0].date||old.latest!==daily.at(-1).date;
  if(migration?.after.uid===u.uid&&!ownCount)fail("No workbook rows match the territory supervisor assignment. Nothing was published.");
  users.push({u,columns,hierarchy,opportunityComparison,key:guard(before),oldRevision:rev(oldSnap),changed,days,ownCount,compareCount,changedChunks,removed});
  status("Preparing permission-scoped datasets: "+(k+1)+"/"+profiles.length);
 }
 const changedUsers=users.filter(x=>x.changed).length;
 const territoryRevision=ownership?.assignmentRevision??rs.data()?.territoryRevision??null;
 const territoryYear=ownership?.year??rs.data()?.territorySourceYear??null;
 const needsRelease=!!p.changes.length||changedUsers>0||!rs.exists()||rs.data().sourceRevision!==sourceRevision||rs.data().accounts!==profiles.length||(rs.data().territoryRevision??null)!==territoryRevision;
 const writes=parts.length+Number(p.changes.length>0)+changedUsers+Number(needsRelease)+2*Number(!!migration);
 const reads=parts.length+profiles.length*4+6;
 const byteEstimate=encoder.encode(JSON.stringify({days:p.days,users:users.filter(x=>x.changed).map(x=>({days:x.days,scope:accessScope(x.u)}))})).length;
 if(byteEstimate>4500000)fail("Manifest transaction too large. Use quota-aware maintenance.");
 return {year:y,refreshUid,masterPlan:p,sourceRevision,previousSourceUpload:ms.data()?.publishedAt??null,migration,territoryRevision,territoryYear,transfers,unassigned,byteEstimate,oldRelease:rev(rs),users,parts,writes,reads,changedUsers,userChunks,masterChunks:parts.length-userChunks,needsRelease,ownRows,comparisonRows,removedDays,activeUnapproved,active:profiles.filter(x=>x.active).length,bytes:parts.reduce((a,c)=>a+c.part.length,0)};
}
export async function publishDaily({db,plan:p,assertAdmin,status,checkpoint=null}){
 assertAdmin();
 if(!p.writes)return {writes:0,verified:0};
 if(p.territoryReview&&!p.territoryReview.mapSize)fail("No current territories matched. Publication blocked.");
 if(p.writes>15000)fail("Combined write estimate exceeds 15,000. Do not publish without a quota-aware plan.");
 const plans=[p,...(p.archives||[])],ownership=p.territoryGuard;
 const lock=doc(db,"system","account-operations-lock"),parts=plans.flatMap(x=>x.parts);
 const revision=crypto.randomUUID(),queued=[];
 const territoryData=ownership?.update?territoryDocument(ownership.update):null;
 const queue=(method,ref,value)=>{
  // Catch unsupported nested arrays in any final document before staging chunks.
  function check(node,inArray=false){
   if(Array.isArray(node)){
    if(inArray)fail("Invalid release document: nested arrays. No data was written.");
    node.forEach(x=>check(x,true));
   }else if(node&&Object.getPrototypeOf(node)===Object.prototype){
    Object.values(node).forEach(x=>check(x));
   }
  }
  check(value);
  queued.push([method,ref,value]);
 };
  if(p.migration){
   const {before,after}=p.migration;
   queue("update",profile(db,after.uid),{team:after.team,teams:after.teams,scopeVersion:after.scopeVersion,territoryScopeUpdatedAt:serverTimestamp()});
   queue("set",doc(db,"auditLogs","territory-"+revision),{schema:1,operation:"custom-supervisor-scope",scopeMode:p.migration.mode,targetUid:after.uid,year:p.year,previousVersion:before.scopeVersion,scopeVersion:after.scopeVersion,recordedAt:serverTimestamp()});
  }
  if(territoryData)queue("set",territoryPointer(db),{...territoryData,publishedAt:serverTimestamp()});
  for(const x of plans){
   const {year:y,masterPlan:m}=x;
   const sourceUploadedAt=sourceUploadStamp(!!m.changes.length,x.previousSourceUpload,serverTimestamp);
   if(m.changes.length)queue("set",master(db,y),{schema:1,columns:m.columns,revision:x.sourceRevision,year:y,days:m.days,rows:m.rows,totalValue:m.totalValue,totalUnits:m.totalUnits,sourceBytes:m.sourceBytes,publishedAt:sourceUploadedAt});
   const dates=Object.keys(m.days).sort();
   for(const u of x.users)if(u.changed)queue("set",manifest(db,u.u.uid,y),{schema:1,columns:u.columns,...(hasSalesmanColumn(u.columns)?{salesmanAvailable:true}:{}),year:y,revision,sourceRevision:x.sourceRevision,scope:scopeKey(u.u),accessScope:accessScope(u.u),hierarchy:u.hierarchy,days:u.days,earliest:dates[0],latest:dates.at(-1),ownRows:u.ownCount,comparisonRows:u.compareCount,sourceUploadedAt,...(u.opportunityComparison?{opportunityComparison:u.opportunityComparison}:{}),publishedAt:serverTimestamp()});
   if(x.needsRelease)queue("set",release(db,y),{schema:1,year:y,revision,sourceRevision:x.sourceRevision,accounts:x.users.length,
    ...(x.territoryRevision?{territoryRevision:x.territoryRevision,territorySourceYear:x.territoryYear}:{}),
    changedChunks:x.parts.length-x.masterPlan.changes.reduce((n,c)=>n+c.chunks.length,0),
    masterChangedChunks:x.masterPlan.changes.reduce((n,c)=>n+c.chunks.length,0),estimatedWrites:x.yearWrites??x.writes,publishedAt:serverTimestamp()});
  }
 const finalBytes=plans.reduce((n,x)=>n+x.byteEstimate,0)+(territoryData?encoder.encode(JSON.stringify(territoryData)).length:0);
 if(queued.length>450||finalBytes>4500000)fail("Atomic release is too large for safe publication. No data was written.");
 // Use the real Firestore serializer as a second preflight. Never commit this batch.
 const preflight=writeBatch(db);
 for(const [method,ref,value] of queued)preflight[method](ref,value);
 const verifyOwnership=s=>{if(ownership&&rev(s)!==ownership.base)fail("Territory workbook changed. Analyze again.");};
 const verifySource=(ms,rs)=>{if(ownership?.source&&(rev(ms)!==ownership.source.master||rev(rs)!==ownership.source.release))fail("Latest published ownership source changed. Analyze again.");};
 const verify=async()=>{
  const states=await Promise.all(plans.map(x=>Promise.all([getDocFromServer(master(db,x.year)),getDocFromServer(release(db,x.year))])));
  const [ps,ownerSnap,sourceSnaps]=await Promise.all([getDocsFromServer(collection(db,"users")),ownership?getDocFromServer(territoryPointer(db)):null,ownership?.source?Promise.all([getDocFromServer(master(db,ownership.source.year)),getDocFromServer(release(db,ownership.source.year))]):[]]);
  verifyOwnership(ownerSnap);verifySource(...sourceSnaps);
  const keys=new Map(ps.docs.map(s=>[s.id,guard(validate(s))]));
  for(let i=0;i<plans.length;i++){
   const x=plans[i],[ms,rs]=states[i];
   if(rev(ms)!==x.masterPlan.base||rev(rs)!==x.oldRelease)fail("Master or distribution changed for "+x.year+". Analyze again.");
   if(keys.size!==x.users.length||x.users.some(u=>keys.get(u.u.uid)!==u.key))fail("Employee profiles changed. Analyze again.");
  }
 };
 await verify();
 const matches=(snap,c)=>{
  const v=snap.data();
  if(!snap.exists()||v.schema!==1||v.date!==c.date||v.hash!==c.hash||v.index!==c.index||!v.payload)return false;
  const saved=v.payload.toUint8Array();
  return saved.length===c.part.length&&saved.every((byte,i)=>byte===c.part[i]);
 };
 // Keep only a hash in browser storage. A checkpoint is a hint, not proof of a write.
 const fingerprint=checkpoint&&parts.length?await hash(encoder.encode(JSON.stringify(parts.map(c=>c.ref.path??c.ref).sort()))):null;
 let pending=parts;
 if(fingerprint&&checkpoint.read()===fingerprint){
  status("Checking previously uploaded chunks before resuming…");
  const stored=await parallel(parts,10,async c=>{assertAdmin();return matches(await getDocFromServer(c.ref),c)});
  pending=parts.filter((_,i)=>!stored[i]);
 }
 if(fingerprint)checkpoint.write(fingerprint);
 const reused=parts.length-pending.length;
 let batch=writeBatch(db),count=0,weight=0,uploaded=0,done=reused;
 const flush=async()=>{if(!count)return;assertAdmin();await batch.commit();uploaded+=count;status("Uploaded "+fmt(uploaded)+"/"+fmt(pending.length)+" pending chunks.");batch=writeBatch(db);count=0;weight=0;};
 for(const c of pending){
  if(count>=200||weight+c.part.length>1800000)await flush();
  batch.set(c.ref,{schema:1,date:c.date,hash:c.hash,index:c.index,payload:Bytes.fromUint8Array(c.part)});
  count++;weight+=c.part.length;
 }
 await flush();
 await parallel(pending,10,async c=>{
  assertAdmin();
  if(!matches(await getDocFromServer(c.ref),c))fail("Changed chunk verification failed.");
  done++;if(done%50===0||done===parts.length)status("Verified "+fmt(done)+"/"+fmt(parts.length)+" changed chunks.");
 });
 await verify();
 status("Committing all affected years together…");
 await runTransaction(db,async tx=>{
  assertAdmin();
  const [states,accountLock,ownerSnap,sourceSnaps,profileSnaps,employeeSnaps]=await Promise.all([
   Promise.all(plans.map(x=>Promise.all([tx.get(master(db,x.year)),tx.get(release(db,x.year))]))),
   p.migration?tx.get(lock):null,
   ownership?tx.get(territoryPointer(db)):null,
   ownership?.source?Promise.all([tx.get(master(db,ownership.source.year)),tx.get(release(db,ownership.source.year))]):[],
   Promise.all(p.users.map(x=>tx.get(profile(db,x.u.uid)))),
   Promise.all(plans.map(x=>Promise.all(x.users.map(u=>tx.get(manifest(db,u.u.uid,x.year))))))
  ]);
  if(accountLock?.exists()&&accountLock.data().status!=="idle")fail("An account operation is still in progress.");
  verifyOwnership(ownerSnap);verifySource(...sourceSnaps);
  const keys=new Map(profileSnaps.map(s=>[s.id,guard(validate(s))]));
  for(let i=0;i<plans.length;i++){
   const x=plans[i],[ms,rs]=states[i];
   if(rev(ms)!==x.masterPlan.base||rev(rs)!==x.oldRelease)fail("Master or release changed for "+x.year+". Analyze again.");
   if(x.users.some((u,j)=>keys.get(u.u.uid)!==u.key||rev(employeeSnaps[i][j])!==u.oldRevision))fail("A profile or employee manifest changed. Analyze again.");
  }
  for(const [method,ref,value] of queued)tx[method](ref,value);
 });
 if(fingerprint&&checkpoint.read()===fingerprint)checkpoint.clear();
 return {writes:queued.length+uploaded,reused,verified:done,years:plans.map(x=>x.year)};
}
