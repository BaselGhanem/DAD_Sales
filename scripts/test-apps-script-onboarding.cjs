const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const source=fs.readFileSync(`${__dirname}/../apps-script/first-login/Code.gs`,`utf8`);
const ROOT=`projects/dad-sales-50d3a/databases/(default)/documents`,uid=`dad-mr032`,PATH=`system/password-onboarding/requests/${uid}`,LOCK=`system/account-operations-lock`,BRIDGE=`system/password-onboarding`;
const clone=v=>JSON.parse(JSON.stringify(v));
function setup(){
 const docs=new Map(),calls=[],logs=[];let version=0,failPassword=false,mutate=false,lostCommit=false;
 const account={localId:uid,email:`mr032@dad-sales.invalid`,disabled:false,validSince:`1`};
 const claims={aud:`dad-sales-50d3a`,iss:`https://securetoken.google.com/dad-sales-50d3a`,sub:uid,auth_time:Math.floor(Date.now()/1000)-10,exp:Math.floor(Date.now()/1000)+3600};
 let token=`header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.verified-by-mock-google`;
 const res=(code,value)=>({getResponseCode:()=>code,getContentText:()=>JSON.stringify(value)});
 const ctx={Date,JSON,Object,Array,Number,String,Error,Math,console:{log:m=>logs.push(m)},
  Utilities:{getUuid:()=>crypto.randomUUID(),sleep:()=>{},base64DecodeWebSafe:s=>[...Buffer.from(s,'base64url')],newBlob:b=>({getDataAsString:()=>Buffer.from(b).toString('utf8')})},
  ScriptApp:{getOAuthToken:()=>`admin-token-test`,getService:()=>({getUrl:()=>`https://script.google.com/macros/s/test-script/exec`})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
  ContentService:{MimeType:{JSON:`application/json`},createTextOutput:text=>({text,setMimeType(){return this;}})}
 };
 vm.createContext(ctx);vm.runInContext(source,ctx);
 const put=(path,value)=>docs.set(path,{name:`${ROOT}/${path}`,updateTime:String(++version),fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,ctx.dadEncode(v)]))});
 const get=path=>clone(docs.get(path)||null),data=path=>clone(ctx.dadData(docs.get(path)));
 put(`users/${uid}`,{uid,id:`mr032`,name:`عمر الليمون`,role:`rep`,team:`A`,teams:[],scopeVersion:1,active:true,salesYears:[`2026`],credentialsRotated:true,credentialsValidAfter:Math.floor(Date.now()/1000)-60,passwordChangeRequired:true,enrollmentId:`enrollment`});
 put(BRIDGE,{mode:`apps-script`,status:`online`,project:`dad-sales-50d3a`,url:`https://script.google.com/macros/s/test-script/exec`});put(LOCK,{status:`idle`});
 put(`loginDirectory/accounts`,{accounts:[{id:`mr032`,name:`عمر الليمون`,role:`rep`}]});
 ctx.UrlFetchApp={fetch:(url,options)=>{
  const body=options.payload?JSON.parse(options.payload):undefined;calls.push({url,body});
  if(url.startsWith(`https://script.google.com/`))return res(200,{service:`dad-first-password`,version:1,project:`dad-sales-50d3a`});
  if(url.includes(`accounts:lookup?key=`))return body.idToken===token?res(200,{users:[{localId:uid}]}):res(400,{error:{message:`INVALID_ID_TOKEN`}});
  assert.equal(options.headers.Authorization,`Bearer admin-token-test`);assert.equal(options.headers['x-goog-user-project'],`dad-sales-50d3a`);
  if(url.endsWith(`/accounts:lookup`))return res(200,{users:[clone(account)]});
  if(url.endsWith(`/accounts:update`)){
   if(body.password&&failPassword)return res(503,{});
   if(body.password){assert.equal(data(`users/${uid}`).passwordChangeRequired,true);account.password=body.password;}
   if(`disableUser` in body)account.disabled=body.disableUser;if(body.validSince)account.validSince=body.validSince;
   if(body.password&&mutate)put(`users/${uid}`,{...data(`users/${uid}`),team:`external change`});
   return res(200,{localId:uid});
  }
  if(url.endsWith(`:commit`)){
   for(const w of body.writes){const path=(w.verify||w.update.name).slice(ROOT.length+1),old=docs.get(path);if(w.currentDocument.updateTime)assert.equal(old?.updateTime,w.currentDocument.updateTime,`Concurrent change: ${path}`);else assert.equal(old,undefined);}
   for(const w of body.writes){if(w.verify)continue;const path=w.update.name.slice(ROOT.length+1),next={...(data(path)||{}),...clone(ctx.dadData(w.update))};for(const t of w.updateTransforms||[])next[t.fieldPath]=new Date().toISOString();put(path,next);}
   if(lostCommit&&body.writes.some(w=>w.update?.fields.passwordChangeRequired?.booleanValue===false)){lostCommit=false;throw Error(`lost response`);}
   return res(200,{});
  }
  const marker=`/documents/`,path=url.slice(url.indexOf(marker)+marker.length);return docs.has(path)?res(200,get(path)):res(404,{});
 }};
 const input=()=>({schema:1,requestId:crypto.randomUUID(),enrollmentId:`enrollment`,idToken:token,password:`Personal-Password-123`});
 return {ctx,put,get,data,account,calls,logs,input,fail:()=>{failPassword=true;},mutate:()=>{mutate=true;},lost:()=>{lostCommit=true;},forgeClaims:c=>{Object.assign(claims,c);token=`header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.verified-by-mock-google`;}};
}
let passed=0;function test(name,fn){fn();passed++;console.log(`PASS: ${name}`);}
test(`authenticated employee completes setup with no running admin session`,()=>{
 const a=setup(),before=a.data(`users/${uid}`),input=a.input(),r=a.ctx.dadHandle(input);assert.equal(r.code,`COMPLETED`);const after=a.data(`users/${uid}`);
 assert.equal(after.passwordChangeRequired,false);assert(after.credentialsValidAfter>before.credentialsValidAfter);assert.equal(a.account.disabled,false);assert.equal(a.account.password,`Personal-Password-123`);
 for(const field of [`uid`,`id`,`name`,`role`,`team`,`teams`,`scopeVersion`,`active`,`salesYears`])assert.deepEqual(after[field],before[field]);
 assert.equal(a.data(PATH).status,`completed`);assert.equal(a.data(LOCK).status,`idle`);assert.equal(a.logs.length,0);
 assert(!JSON.stringify([...a.ctx.Object.entries(a.get(PATH).fields)]).includes(`Personal-Password-123`));assert(!JSON.stringify(a.get(PATH)).includes(`verified-by-mock-google`));
});
test(`forged Firebase token is rejected before privileged access`,()=>{const a=setup(),i=a.input();i.idToken=`forged`;assert.throws(()=>a.ctx.dadHandle(i),/SESSION_NOT_VALID/);assert.equal(a.calls.length,1);assert.equal(a.account.password,undefined);});
test(`a token for a different project is rejected even if lookup returned a user`,()=>{const a=setup();a.forgeClaims({aud:`other-project`});assert.throws(()=>a.ctx.dadHandle(a.input()),/SESSION_NOT_VALID/);assert.equal(a.account.password,undefined);});
test(`temporary password cannot be used as the personal password`,()=>{const a=setup(),i=a.input();i.password=`202600`;assert.throws(()=>a.ctx.dadHandle(i),/INVALID_PERSONAL_PASSWORD/);assert.equal(a.calls.length,0);});
test(`suspended account stays suspended`,()=>{const a=setup();a.put(`users/${uid}`,{...a.data(`users/${uid}`),active:false});assert.throws(()=>a.ctx.dadHandle(a.input()),/ACCOUNT_NOT_PENDING/);assert.equal(a.account.password,undefined);});
test(`Vacant is never modified`,()=>{const a=setup();a.put(`users/${uid}`,{...a.data(`users/${uid}`),name:`Vacant S.A`});const before=a.get(`users/${uid}`);assert.throws(()=>a.ctx.dadHandle(a.input()),/ACCOUNT_NOT_PENDING/);assert.deepEqual(a.get(`users/${uid}`),before);});
test(`old sessions cannot clear the access gate`,()=>{const a=setup();a.put(`users/${uid}`,{...a.data(`users/${uid}`),credentialsValidAfter:Math.floor(Date.now()/1000)});assert.throws(()=>a.ctx.dadHandle(a.input()),/SESSION_TOO_OLD/);assert.equal(a.account.password,undefined);});
test(`a password-update error leaves the account blocked for review`,()=>{const a=setup();a.fail();assert.equal(a.ctx.dadHandle(a.input()).code,`NEEDS_REVIEW`);assert.equal(a.data(`users/${uid}`).passwordChangeRequired,true);assert.equal(a.data(LOCK).status,`needs_review`);});
test(`concurrent profile changes fail closed`,()=>{const a=setup();a.mutate();assert.equal(a.ctx.dadHandle(a.input()).code,`NEEDS_REVIEW`);assert.equal(a.data(`users/${uid}`).passwordChangeRequired,true);});
test(`successful final publication survives a lost HTTP response`,()=>{const a=setup();a.lost();assert.equal(a.ctx.dadHandle(a.input()).code,`COMPLETED`);assert.equal(a.data(`users/${uid}`).passwordChangeRequired,false);});
test(`activation refuses to overwrite the live previous worker`,()=>{const a=setup();a.put(BRIDGE,{mode:`old-worker`,status:`online`,expiresAt:Math.floor(Date.now()/1000)+120});assert.throws(()=>a.ctx.activateService(),/STOP_PREVIOUS_PASSWORD_WORKER_FIRST/);});
test(`activation publishes only verified endpoint configuration`,()=>{const a=setup();a.put(BRIDGE,{status:`offline`,expiresAt:0});const before=a.get(`users/${uid}`);a.ctx.activateService();assert.equal(a.data(BRIDGE).mode,`apps-script`);assert.deepEqual(a.get(`users/${uid}`),before);});
test(`health endpoint is public and performs no privileged API calls`,()=>{const a=setup();assert.equal(JSON.parse(a.ctx.doGet().text).service,`dad-first-password`);assert.equal(a.calls.length,0);});
console.log(`${passed} Apps Script integration tests passed. No real Google API calls.`);
