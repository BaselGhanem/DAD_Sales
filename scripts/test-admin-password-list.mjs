import assert from 'node:assert/strict';
import {adminPasswordChangeList,passwordChangeTimes,passwordChangeDate} from '../admin-hosting/public/password-tracking.js';
const p=(id,extra)=>({id,uid:'dad-'+id,name:id.toUpperCase(),role:'rep',active:true,...extra});
const r=(id,extra)=>({status:'completed',operation:'password-direct',targetId:id,targetUid:'dad-'+id,completedAt:'2026-12-08T06:00:00Z',...extra});
const profiles=[
 p('a',{lastPasswordChangedAt:'2026-12-05T22:00:00Z',firstPasswordChangedAt:'2026-12-07T11:00:00Z'}),
 p('b',{firstPasswordChangedAt:'2026-12-08T04:00:00Z',credentialsValidAfter:123456}),
 p('c',{active:false,adminPasswordSetAt:'2026-12-06T10:00:00Z'}),
 p('d',{}),
 p('e',{})
];
const req=[r('d',{}),r('d',{operation:'replace',completedAt:'2026-12-07T12:00:00Z'}),r('b',{status:'failed'}),r('b',{status:'pending'}),r('b',{status:'cancelled'}),r('b',{operation:'profile-edit-direct'}),r('b',{targetId:'not-b'}),r('e',{completedAt:'invalid'}),r('deleted',{})];
const out=adminPasswordChangeList(profiles,req);
assert.deepEqual(out.map(x=>x.id),['d','c','a']);
assert.deepEqual(out.map(x=>x.active),[true,false,true]);
assert.equal(passwordChangeDate(out[2].time),'06/12/2026');
assert.equal(passwordChangeTimes(profiles,req).get('dad-a'),Date.parse('2026-12-07T11:00:00Z'));
assert(out.every(x=>Object.keys(x).join(',')==='name,id,role,active,time'));
console.log('PASS admin-only password change listing, date ordering, verified success and inactive accounts.');
