import assert from 'node:assert/strict';
import {ownersFromWorkbook,projectWorkbookOwners,reassignSales,yearsToRedistribute} from '../firebase-admin/territory-workbook.mjs';
const p=(name,team)=>({role:'rep',name,team,teams:[]});
const profiles=[p('Ahmad','Mixif'),p('Omar','Mixif'),p('Layla','Nova'),p('Dana','Mixif')];
const r=(rep,area,team,date,value,units=1)=>[rep,'C1','Pharmacy',area,team,'Group','Item',date,date.slice(0,7),value,units,2];
const incoming=[r('Omar','Gardens','Mixif','2026-12-07',90),r('Ahmad','Gardens','Mixif','2026-12-07',-10,-1),r('Layla','Gardens','Nova','2026-12-07',44)];
const plan=ownersFromWorkbook(incoming,profiles);
const raw=[r('Ahmad','Gardens','Mixif','2025-07-02',40),r('Ahmad','Gardens','Mixif','2025-07-02',-10,-1),r('Layla','Gardens','Nova','2025-07-02',11),r('Ahmad','Missing','Mixif','2025-07-02',6)];
const days=[{date:'2025-07-02',rows:raw}];
const legacy=ownersFromWorkbook(incoming,profiles.map(u=>({...u,team:'',teams:[]})));
assert.deepEqual(legacy.entries,plan.entries);
assert.equal(legacy.unresolved.length,0);
const changes=reassignSales(days,plan.entries);
assert.deepEqual(days[0].rows.map(x=>x[0]),['Omar','Omar','Layla','Ahmad']);
assert.deepEqual(days[0].rows.map(x=>x.slice(1)),raw.map(x=>x.slice(1)));
assert.deepEqual(raw.map(x=>x[0]),['Ahmad','Ahmad','Layla','Ahmad']);
assert.deepEqual(changes,[{area:'Gardens',team:'Mixif',from:'Ahmad',to:'Omar',rows:2,netSales:30}]);
const partial2027=ownersFromWorkbook([r('Dana','GARDENS','Mixif','2027-01-01',10)],profiles,plan.entries);
assert.equal(partial2027.carried,1);
assert.deepEqual(partial2027.entries.map(x=>x[1]),['Dana','Layla']);
const conflict=ownersFromWorkbook([...incoming,r('Dana','Gardens','Mixif','2026-07-01',80)],profiles,plan.entries);
assert.deepEqual(conflict.entries,plan.entries);
assert.equal(conflict.unresolved[0].retained,true);
assert.equal(ownersFromWorkbook([...incoming,r('Dana','Gardens','Mixif','2026-07-01',80)],profiles).unresolved[0].retained,false);
assert.equal(ownersFromWorkbook([r('Unknown','Gardens','Mixif','2026-12-07',10)],profiles).entries.length,0);
assert.equal(ownersFromWorkbook([r('Omar','Gardens','Nova','2026-12-07',10)],profiles).entries.length,0);
assert.equal(ownersFromWorkbook(incoming,[...profiles,p('Omar','Mixif')]).unresolved.length,1);
const releases=[{year:'2025',assignedAt:'A',masterRevision:'X',sourceRevision:'X'},{year:'2026',assignedAt:'B',masterRevision:'Y',sourceRevision:'Y'}];
assert.deepEqual(yearsToRedistribute({incomingYear:'2027',sourceYear:'2027',releases,territoryRevision:'A'}),['2026']);
assert.deepEqual(yearsToRedistribute({incomingYear:'2025',sourceYear:'2026',releases,territoryRevision:'C'}),[]);
console.log('PASS territory ownership, separate teams, returns, untouched totals, 2027 rollover, ambiguity and history selection');

// The historical report projection is invariant to the original MR field.
const arbitrary=raw.map((row,i)=>['Any former rep '+i,...row.slice(1)]);
for(const input of [raw,arbitrary]){
 const archiveDays=[{date:'2025-07-02',rows:input}];
 const report=projectWorkbookOwners(archiveDays,plan.entries,{archive:true});
 assert.deepEqual(archiveDays[0].rows,raw.map((row,i)=>[['Omar','Omar','Layla',''][i],...row.slice(1)]));
 assert.deepEqual(report.unassigned,[{area:'Missing',team:'Mixif',rows:1,netSales:6}]);
}
const ambiguous=ownersFromWorkbook([...incoming,r('Dana','Gardens','Mixif','2026-07-01',80)],profiles);
const ambiguousDays=[{date:'2025-07-02',rows:raw}];
assert.equal(projectWorkbookOwners(ambiguousDays,ambiguous.entries,{archive:true}).unassigned[0].netSales,30);
assert.deepEqual(ambiguousDays[0].rows.map(row=>row[0]),['','','Layla','']);
console.log('PASS: archived amounts preserved and ownership independent of old MR, including missing and ambiguous territories');
