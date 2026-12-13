import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {readFile} from 'node:fs/promises';
const store=new Map(), reads=new Map(), commits=[];
let failFinalize=false;
const h=x=>createHash('sha256').update(x).digest('hex');
const bytes=x=>({toUint8Array:()=>new Uint8Array(x)});
const snap=(path)=>({id:path.split('/').at(-1),exists:()=>store.has(path),data:()=>store.get(path)});
const read=async path=>{reads.set(path,(reads.get(path)||0)+1);return snap(path)};
function firestoreSet(writes,path,value){
 const validate=(x,inArray=false)=>{
  if(Array.isArray(x)){
   if(inArray)throw Error("Nested arrays are not supported (found in document "+path+")");
   x.forEach(v=>validate(v,true));
  }else if(x&&typeof x==='object')Object.values(x).forEach(v=>validate(v));
 };
 validate(value);
 writes.push([path,value]);
}
globalThis.mockTerritoryFixture={
 doc:(_, ...segments)=>segments.join('/'), collection:(_, ...segments)=>segments.join('/'),
 getDocFromServer:read, getDocsFromServer:async root=>({docs:[...store.keys()].filter(p=>p.startsWith(root+'/')&&p.split('/').length===2).map(snap)}),
 writeBatch:()=>{const writes=[];return {set:(...x)=>firestoreSet(writes,...x),update:(...x)=>firestoreSet(writes,...x),commit:async()=>{commits.push(writes);for(const [p,v] of writes)store.set(p,v)}}},
 runTransaction:async (_,f)=>{if(failFinalize)throw Error("Disconnected before final commit");const writes=[];await f({get:read,set:(...x)=>firestoreSet(writes,...x),update:(p,v)=>firestoreSet(writes,p,{...store.get(p),...v})});commits.push(writes);for(const [p,v] of writes)store.set(p,v)},
 Bytes:{fromUint8Array:bytes},serverTimestamp:()=>0
};
const fixed=new URL('../firebase-admin/daily-update.js',import.meta.url);
const mock='data:text/javascript,'+encodeURIComponent('export const {doc,collection,getDocFromServer,getDocsFromServer,writeBatch,runTransaction,Bytes,serverTimestamp}=globalThis.mockTerritoryFixture;');
let source=(await readFile(fixed,'utf8')).replace(/"https:[^"]+"/,JSON.stringify(mock)).replace(/"(\.\/[^"]+?)"/g,(_,p)=>JSON.stringify(new URL(p,fixed).href));
const {analyzeWorkbookRelease,analyzeLatestTerritories,publishDaily}=await import('data:text/javascript,'+encodeURIComponent(source));
const cols=['rep','customer','customerName','area','team','group','item','date','month','value','units','bonus'];
const user=(id,name,team,role='rep')=>({uid:'dad-'+id,id,name,role,team,teams:[],active:false});
for(const u of [user('omar','Omar',''),user('dana','Dana','Mixif'),user('layla','Layla','Nova'),user('super','Supervisor','Mixif','supervisor'),user('national','National','','country-manager')])store.set('users/'+u.uid,u);
const row=(rep,team,date,net,units=1)=>[rep,'A1','Pharmacy','Gardens',team,'Group','SKU',date,date.slice(0,7),net,units,2];
const input=(year,rows,changed=true)=>{
 const date=rows[0][7],serialized=rows.map(x=>JSON.stringify(x)).sort(),raw=Buffer.from('['+serialized.join(',')+']'),part=gzipSync(raw),digest=h(raw),entry={hash:digest,rows:rows.length,bytes:part.length,chunks:1};
 const columns=rows[0].length===13?[...cols,"salesman"]:cols;
 return {parsed:{year,columns,map:new Map([[date,serialized]])},masterPlan:{year,columns,rows:rows.length,totalValue:rows.reduce((n,r)=>n+r[9],0),totalUnits:rows.reduce((n,r)=>n+r[10],0),base:store.get('masterData/staging-'+year)?.revision??null,days:{[date]:entry},changes:changed?[{date,kind:'New',entry,chunks:[part]}]:[],sourceBytes:100}};
};
const registerArchive=(year,rows)=>{
 const {masterPlan:m}=input(year,rows),id='masterData/staging-'+year,change=m.changes[0];
 store.set(id,{schema:1,columns:cols,year,revision:'archive-'+year,days:m.days,rows:m.rows,totalValue:m.totalValue,totalUnits:m.totalUnits,sourceBytes:100});
 store.set(id+'/chunks/'+change.date+'_'+change.entry.hash+'_0',{schema:1,date:change.date,hash:change.entry.hash,index:0,payload:bytes(change.chunks[0])});
};
const args={db:null,assertAdmin(){},status(){}};
const analyze=(...x)=>analyzeWorkbookRelease({...args,...input(...x)});
const publish=plan=>publishDaily({...args,plan});
const owned=(id,year)=>{
 const root='userData/dad-'+id+'/years/'+year,manifest=store.get(root);
 return Object.entries(manifest.days).flatMap(([date,e])=>Array.from({length:e.chunks},(_,i)=>store.get(root+'/chunks/'+date+'_'+e.hash+'_'+i).payload.toUint8Array()).reduce((all,b)=>Buffer.concat([all,b]),Buffer.alloc(0)).toString('base64')).flatMap(encoded=>JSON.parse(gunzipSync(Buffer.from(encoded,'base64')))).filter(r=>r[0]&1);
};
const history=[row('Retired MR','Mixif','2025-07-04',130),row('Retired MR','Mixif','2025-07-04',-30,-1),row('Layla','Nova','2025-07-04',40)];
const current=[row('Omar','Mixif','2026-12-06',90),row('Layla','Nova','2026-12-06',15)];
registerArchive('2025',history);
const originalMaster=store.get('masterData/staging-2025');
store.set('system/distribution-2025',{schema:1,year:'2025',revision:'published-2025',sourceRevision:originalMaster.revision,accounts:5});
await assert.rejects(()=>analyze('2026',[row('Unregistered MR','Mixif','2026-12-06',90)]),/No current territories/);
assert.equal(commits.length,0);
const release=await analyze('2026',current);
assert.equal(commits.length,0);
assert.deepEqual(release.territoryReview.archives,['2025']);
assert.equal(release.territoryReview.changes[1].transfers[0].netSales,100);
assert.equal(release.territoryReview.changes[1].transfers[0].from,'Retired MR');
assert.equal(release.territoryReview.changes[1].transfers[0].to,'Omar');
const invalid={...release,users:release.users.map(u=>({...u,hierarchy:{unsupported:[[1]]}}))};
await assert.rejects(()=>publish(invalid),/nested arrays.*No data was written/);
assert.equal(commits.length,0);
await publish(release);
assert.deepEqual(store.get('system/territory-workbook').entries,[
 {key:'["gardens","mixif"]',owner:'Omar'},
 {key:'["gardens","nova"]',owner:'Layla'},
]);
assert.equal(store.get('masterData/staging-2025'),originalMaster);
assert.deepEqual(owned('omar','2025').map(r=>r[1]),['Omar','Omar']);
assert.equal(owned('omar','2025').reduce((n,r)=>n+r[10],0),100);
assert.equal(owned('super','2025').reduce((n,r)=>n+r[10],0),100);
assert.equal(owned('national','2025').reduce((n,r)=>n+r[10],0),140);
assert.equal(owned('layla','2025').reduce((n,r)=>n+r[10],0),40);
assert.equal(owned('dana','2025').length,0);
assert.equal(commits.at(-1).some(([path])=>path==='system/distribution-2025'),true);
assert.equal(commits.at(-1).some(([path])=>path==='system/distribution-2026'),true);
reads.clear();
const unchanged=await analyze('2026',current,false);
assert.equal(unchanged.writes,0);
assert(![...reads.keys()].some(x=>x.startsWith('masterData/staging-2025/chunks/')));
const stale=await analyze('2025',history,false);assert.equal(stale.territoryReview.sourceYear,'2026');assert.equal(stale.writes,0);
const next=await analyze('2027',[row('Dana','Mixif','2027-01-01',7)]);
assert.deepEqual(next.territoryReview.archives,['2025','2026']);
const ownership=store.get('system/territory-workbook');
store.set('system/territory-workbook',{...ownership,revision:'changed-during-review'});
await assert.rejects(()=>publish(next),/Analyze again/);
store.set('system/territory-workbook',ownership);
await publish(next);
assert.equal(owned('dana','2025').reduce((n,r)=>n+r[10],0),100);
assert.equal(owned('dana','2026').reduce((n,r)=>n+r[10],0),90);
assert.equal(owned('omar','2025').length,0);
assert.equal(owned('layla','2025').length,0);
assert.equal(owned('national','2025').reduce((n,r)=>n+r[10],0),140);
assert.equal(next.territoryReview.changes.find(x=>x.year==='2025').unassigned[0].netSales,40);
assert.equal(store.get('masterData/staging-2025'),originalMaster);
assert.equal(store.get('system/territory-workbook').year,'2027');
assert(!commits.flat().some(([path])=>path.startsWith('users/')));
// Bootstrapping a 2025 upload with an already published 2026 uses 2026, not the retired workbook labels.
for(const name of [...store.keys()])if(!name.startsWith('users/'))store.delete(name);
registerArchive('2025',history);
registerArchive('2026',current);
store.set('system/distribution-2026',{schema:1,year:'2026',revision:'release-2026',sourceRevision:'archive-2026',accounts:5});
const firstArchive=await analyze('2025',history,false);
assert.equal(firstArchive.territoryReview.sourceYear,'2026');
assert.equal(firstArchive.territoryReview.changes[0].transfers[0].to,'Omar');
const latestSaved=await analyzeLatestTerritories(args);
assert.equal(latestSaved.fromTerritories,true);
assert.equal(latestSaved.year,'2026');
assert.deepEqual(latestSaved.daily.territoryReview.archives,[]);
assert.deepEqual(latestSaved.daily.territoryReview.deferred,['2025']);
assert(!latestSaved.daily.archives.length);
await publish(latestSaved.daily);
assert(!store.has('system/distribution-2025'));
assert(!commits.at(-1).some(([path])=>path.includes('/2025')));
reads.clear();
const incremental=await analyze('2026',current,false);
assert.equal(incremental.writes,0);
assert(![...reads.keys()].some(x=>x.startsWith('masterData/staging-2025/chunks/')));
// Real daily shape: cumulative rows include the old day and exactly one new day.
const added=input('2026',[row('Omar','Mixif','2026-12-07',18)]);
const priorDay=input('2026',current,false);
for(const [date,lines] of priorDay.parsed.map)added.parsed.map.set(date,lines);
Object.assign(added.masterPlan.days,priorDay.masterPlan.days);
for(const k of ['rows','totalValue','totalUnits'])added.masterPlan[k]+=priorDay.masterPlan[k];
reads.clear();
const oneDay=await analyzeWorkbookRelease({...args,...added});
assert.equal(oneDay.masterPlan.changes.length,1);
assert.equal(oneDay.masterChunks,1);
assert.deepEqual(oneDay.archives,[]);
assert.deepEqual(oneDay.territoryReview.deferred,['2025']);
assert(![...reads.keys()].some(x=>x.startsWith('masterData/staging-2025/chunks/')));
let checkpointHash=null;
const checkpoint={read:()=>checkpointHash,write:x=>{checkpointHash=x},clear:()=>{checkpointHash=null}};
failFinalize=true;
await assert.rejects(()=>publishDaily({...args,plan:oneDay,checkpoint}),/Disconnected before final commit/);
failFinalize=false;
assert.match(checkpointHash,/^[a-f0-9]{64}$/);
assert.equal(store.get('masterData/staging-2026').days['2026-12-07'],undefined);
const present=oneDay.parts[0];
const invalidChunk=oneDay.parts[1];
store.set(invalidChunk.ref,{...store.get(invalidChunk.ref),payload:bytes([0])});
const beforeOneDay=commits.length;
const resumed=await publishDaily({...args,plan:await analyzeWorkbookRelease({...args,...added}),checkpoint});
assert.deepEqual(resumed.years,['2026']);
assert.equal(resumed.verified,oneDay.parts.length);
assert.equal(resumed.reused,oneDay.parts.length-1);
assert.equal(checkpointHash,null);
const retryParts=commits.slice(beforeOneDay).flat().filter(([path])=>path.includes('/chunks/'));
assert.deepEqual(retryParts.map(([path])=>path),[invalidChunk.ref]);
assert(!retryParts.some(([path])=>path===present.ref));
assert(!commits.slice(beforeOneDay).flat().some(([path])=>path.includes('2025')));
await publish(await analyze('2025',history,false));
assert.equal(owned('omar','2025').reduce((n,r)=>n+r[10],0),100);
assert.equal((await analyzeLatestTerritories(args)).daily.writes,0);
console.log('PASS: workbook preview read-only, retired MR archive to current employee, independent teams, integrity, staged archive exclusion, explicit first archive publication, atomic 2027 rollover, stale override guard, no repeat archive reads or writes, no approval changes');
// A full upload can enrich the manager views without changing medical sales
// chunks or touching published 2025 when it has not received a Salesman column.
const commercial=user('commercial','Commercial','','commercial-manager');
store.set('users/'+commercial.uid,commercial);
const existingMedicalBefore=store.get('userData/dad-omar/years/2026');
const oldCountry=store.get('userData/dad-national/years/2026');
const seller2026=current.map((r,i)=>[...r,i===0?'ฝ่ายขาย 1':'']);
const commercialDay=input('2026',seller2026);
const sellerSecondDay=input('2026',[[...row('Omar','Mixif','2026-12-07',18),'مندوب مبيعات']]);
for(const [date,lines] of sellerSecondDay.parsed.map)commercialDay.parsed.map.set(date,lines);
Object.assign(commercialDay.masterPlan.days,sellerSecondDay.masterPlan.days);
commercialDay.masterPlan.changes.push(...sellerSecondDay.masterPlan.changes);
for(const k of ['rows','totalValue','totalUnits'])commercialDay.masterPlan[k]+=sellerSecondDay.masterPlan[k];
const sellerRelease=await analyzeWorkbookRelease({...args,...commercialDay});
assert.equal(sellerRelease.users.find(x=>x.u.uid==='dad-omar').changedChunks,0);
assert.equal(sellerRelease.archives.length,0);
assert.equal(store.get('userData/dad-commercial/years/2026'),undefined);
await publish(sellerRelease);
const national=store.get('userData/dad-national/years/2026'), manager=store.get('userData/dad-commercial/years/2026');
assert.equal(national.ownRows,oldCountry.ownRows);
assert.equal(national.salesmanAvailable,true);
assert.equal(manager.salesmanAvailable,true);
assert.equal(manager.accessScope.role,'commercial-manager');
assert.equal(manager.ownRows,2);
assert.equal(manager.comparisonRows,2);
assert.equal(owned('commercial','2026').reduce((n,r)=>n+r[10],0),108);
assert.ok(owned('commercial','2026').every(r=>!r[1]&&!r[5]&&r[13]));
assert.deepEqual(store.get('userData/dad-omar/years/2026').days,existingMedicalBefore.days);
assert.equal(store.get('userData/dad-omar/years/2026').salesmanAvailable,undefined);
assert.equal(store.get('userData/dad-commercial/years/2025'),undefined);
assert.equal((await analyzeLatestTerritories(args)).daily.writes,0);
console.log('PASS: Salesman rollout kept country totals, left medical chunks intact, restricted Commercial ownership and preserved untouched archived year');
