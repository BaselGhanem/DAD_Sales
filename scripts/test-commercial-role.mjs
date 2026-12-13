import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {encode} from '../admin-hosting/public/management-api.js';
import {profileProposal,perform} from '../admin-hosting/public/management-lifecycle.js';
import {accessScope,scopeKey,matchesAccessScope} from '../firebase-admin/scope.js';

const role='commercial-manager';
const company={role,name:'Example Commercial',team:'',teams:[]};
const country={role:'country-manager',name:'Example Country',team:'',teams:[],id:'country'};
assert.deepEqual(profileProposal(company,[country],'commercial'),company);
assert.throws(()=>profileProposal({...company,team:'North'},[],'commercial'),/role\/team/);
assert.throws(()=>profileProposal({...company,teams:['North']},[],'commercial'),/role\/team/);
assert.throws(()=>profileProposal(company,[{...company,id:'commercial2'}],'commercial'),/Only one account/);
assert.deepEqual(profileProposal(country,[{...company,id:'commercial'}],'country'),{role:country.role,name:country.name,team:country.team,teams:country.teams});

const uid='dad-commercial',year=String(new Date().getFullYear());
const p={uid,id:'commercial',active:false,scopeVersion:1,credentialsValidAfter:100,credentialsRotated:true,salesYears:[],...company};
const scope=accessScope(p);
const exact={schema:1,year,accessScope:scope,scope:scopeKey(p),revision:'distribution',sourceRevision:'master',ownRows:2,days:{'2026-01-01':{}}};
assert.equal(matchesAccessScope(exact,p),true);
assert.equal(matchesAccessScope(exact,{...p,role:'country-manager'}),false);
assert.equal(matchesAccessScope(exact,{...p,uid:'dad-other'}),false);
const path='userData/'+uid+'/years/'+year;
function snapshot(name,obj){
 return {name:'projects/dad-sales-50d3a/databases/(default)/documents/'+name,updateTime:'2026-01-01T00:00:00.000Z',fields:Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,encode(v)]))};
}
let commits=0;
const cases=[
 [exact,/Salesman workbook column/],
 [{...exact,salesmanAvailable:true,columns:['scopeFlag','item']},/Salesman workbook column/],
 [{...exact,salesmanAvailable:true,columns:['scopeFlag','salesman'],ownRows:0},/Publish a matching/],
 [{...exact,salesmanAvailable:true,columns:['scopeFlag','salesman'],accessScope:{...scope,role:'country-manager'}},/Publish a matching/],
 [{...exact,salesmanAvailable:true,columns:['scopeFlag','salesman']},/TEST: allowed mutation/]
];
for(const [manifest,reason] of cases){
 const sources=new Map([
  ['users/'+uid,p],['loginDirectory/accounts',{accounts:[]}],
  [path,manifest],['masterData/staging-'+year,{schema:1,year,revision:'master'}],
  ['system/distribution-'+year,{schema:1,year,sourceRevision:'master',accounts:1}]
 ]);
 const api={
  get:async key=>sources.has(key)?snapshot(key,sources.get(key)):null,
  list:async key=>key==='users'?[snapshot('users/'+uid,p)]:[],
  lookup:async ()=>({uid,disabled:true,validSince:100,passwordUpdatedAt:100001}),
  commit:async ()=>{commits++;throw Error('TEST: allowed mutation');}
 };
 await assert.rejects(perform(api,{operation:'activate',id:p.id,expected:p}),reason);
}
assert.equal(commits,1,'Malformed Commercial distributions must be blocked before Firestore writes');
const source=readFileSync('firebase-employee/source.js','utf8');
const countryHtml=readFileSync('firebase-employee/country-manager.html','utf8');
const commercialHtml=readFileSync('firebase-employee/commercial-manager.html','utf8');
const ids=html=>[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.deepEqual(ids(commercialHtml),ids(countryHtml),'Dashboard controls match Country Manager');
assert.match(commercialHtml,/data-page-role="commercial-manager"/);
assert.match(commercialHtml,/<title>Commercial Manager \| DAD Sales<\/title>/);
assert.match(source,/"commercial-manager":"commercial-manager.html"/);
assert.match(source,/if\(p.role!==pageRole\).*?location.replace\(route\(p\)\)/);
assert.match(readFileSync('firebase-employee/index.html','utf8'),/data-role="commercial-manager"/);
console.log('PASS Commercial role, own scope, inactive profile validation, activation guard and dashboard route');
