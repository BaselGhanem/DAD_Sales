import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {SCOPED_COLUMNS,SCOPED_WITH_SALESMAN} from '../firebase-admin/sales-attribution.mjs';
import {scopeKey,accessScope} from '../firebase-admin/scope.js?v=1';

const date='2026-12-12',year='2026',stored=new Map(),seen=[];
const snapshot=k=>({id:k.split('/').at(-1),exists:()=>stored.has(k),data:()=>stored.get(k)});
globalThis.sellerMock={
 doc:(_, ...keys)=>keys.join('/'),
 collection:(_, ...keys)=>keys.join('/'),
 getDocFromServer:async k=>{seen.push(k);return snapshot(k);},
 getDocsFromServer:async()=>{throw Error('unexpected collection read');}
};
const target=new URL('../firebase-admin/sales-sync.js',import.meta.url);
const mock='data:text/javascript,'+encodeURIComponent('export const {doc,collection,getDocFromServer,getDocsFromServer}=globalThis.sellerMock;');
const source=(await readFile(target,'utf8')).replace(/"https:[^"]+"/,JSON.stringify(mock)).replace(/"(\.\/[^"]+?)"/g,(_,p)=>JSON.stringify(new URL(p,target).href));
const {listSalesYears,syncSalesYear}=await import('data:text/javascript,'+encodeURIComponent(source));
const profile=(id,role)=>({uid:'dad-'+id,id,name:'Test '+id,role,team:'',teams:[],scopeVersion:1,active:true,credentialsRotated:true,salesYears:[year]});
const tuple=[3,'','C1','Client','Area','','Group','Item',date,'2026-12',85,1,0,'Seller'];
function put(p,columns,rows,extra={}){
 const uid=p.uid,base='userData/'+uid+'/years/'+year,raw=Buffer.from(JSON.stringify(rows)),bytes=gzipSync(raw),hash=createHash('sha256').update(raw).digest('hex');
 stored.set('users/'+uid,p);
 stored.set(base,{schema:1,year,columns,accessScope:accessScope(p),scope:scopeKey(p),earliest:date,latest:date,revision:'r1',days:{[date]:{hash,bytes:bytes.length,chunks:1,rows:rows.length}},ownRows:rows.length,comparisonRows:rows.length,...extra});
 stored.set(base+'/chunks/'+date+'_'+hash+'_0',{schema:1,date,hash,index:0,payload:{toUint8Array:()=>new Uint8Array(bytes)}});
 return {db:null,auth:{currentUser:{uid}},uid,year};
}
test('Commercial sync reads only its own chunks and exposes seller to both views',async()=>{
 const p=profile('commercial','commercial-manager');
 const opts=put(p,SCOPED_WITH_SALESMAN,[tuple],{salesmanAvailable:true});
 assert.equal((await listSalesYears(opts)).length,1);
 seen.length=0;
 const scope=await syncSalesYear(opts);
 assert.equal(scope.salesmanAvailable,true);
 assert.equal(scope.rows[0].salesman,'Seller');
 assert.equal(scope.opportunityRows[0].salesman,'Seller');
 assert.equal(scope.rows[0].rep,'');
 assert.ok(seen.every(key=>key.startsWith('users/'+p.uid)||key.startsWith('userData/'+p.uid)));
 await assert.rejects(()=>syncSalesYear({...opts,auth:{currentUser:{uid:'dad-another'}}}),/Account mismatch/);
});
test('rejects mismatched scope and accidental medical fields in commercial chunks',async()=>{
 const opts=put(profile('bad','commercial-manager'),SCOPED_WITH_SALESMAN,[tuple],{accessScope:accessScope(profile('country','country-manager'))});
 await assert.rejects(()=>syncSalesYear(opts),/Permissions changed/);
 const malformed=[...tuple];malformed[1]='Medical Name';
 const bad=put(profile('bad','commercial-manager'),SCOPED_WITH_SALESMAN,[malformed]);
 await assert.rejects(()=>syncSalesYear(bad),/Invalid daily data/);
});
test('legacy data stays readable by authorized managers; salesmen are not accepted for non-leadership schema',async()=>{
 const legacy=await syncSalesYear(put(profile('country','country-manager'),SCOPED_COLUMNS,[tuple.slice(0,-1)]));
 assert.equal(legacy.salesmanAvailable,false);
 assert.equal(legacy.rows[0].salesman,undefined);
 await assert.rejects(()=>syncSalesYear(put(profile('rep','rep'),SCOPED_WITH_SALESMAN,[tuple])),/Invalid dataset manifest/);
});
