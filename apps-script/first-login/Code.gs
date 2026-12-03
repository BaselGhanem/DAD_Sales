/** DAD Sales first-password service. No triggers, polling, keys or passwords in storage. */
const DAD_PROJECT=`dad-sales-50d3a`;
const DAD_API_KEY=`AIzaSyDScGjxy9GjmZhd7MmVRJTE3fy5CbfmXa0`;
const DAD_ROOT=`projects/${DAD_PROJECT}/databases/(default)/documents`;
const DAD_FS=`https://firestore.googleapis.com/v1/${DAD_ROOT}`;
const DAD_AUTH=`https://identitytoolkit.googleapis.com/v1/projects/${DAD_PROJECT}/accounts`;
const DAD_BRIDGE=`system/password-onboarding`,DAD_LOCK=`system/account-operations-lock`;
const dadNeed=(value,code)=>{if(!value)throw Error(code);};
const dadNow=()=>Math.floor(Date.now()/1000);

function dadDecode(v){
 if(`stringValue` in v)return v.stringValue;if(`booleanValue` in v)return v.booleanValue;
 if(`integerValue` in v)return Number(v.integerValue);if(`doubleValue` in v)return v.doubleValue;
 if(`timestampValue` in v)return v.timestampValue;if(`nullValue` in v)return null;
 if(`arrayValue` in v)return (v.arrayValue.values||[]).map(dadDecode);
 if(`mapValue` in v)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,dadDecode(x)]));
 throw Error(`UNSUPPORTED_DOCUMENT`);
}
function dadData(d){return d?Object.fromEntries(Object.entries(d.fields||{}).map(([k,v])=>[k,dadDecode(v)])):null;}
function dadEncode(v){
 if(v===null)return {nullValue:null};if(typeof v===`boolean`)return {booleanValue:v};if(typeof v===`string`)return {stringValue:v};
 if(Number.isSafeInteger(v))return {integerValue:String(v)};if(Array.isArray(v))return {arrayValue:{values:v.map(dadEncode)}};
 if(v&&typeof v===`object`)return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,dadEncode(x)]))}};
 throw Error(`UNSUPPORTED_VALUE`);
}
function dadWrite(path,values,old=null,times=[]){
 const w={update:{name:`${DAD_ROOT}/${path}`,fields:Object.fromEntries(Object.entries(values).map(([k,v])=>[k,dadEncode(v)]))},currentDocument:old?{updateTime:old.updateTime}:{exists:false}};
 if(old)w.updateMask={fieldPaths:Object.keys(values)};
 if(times.length)w.updateTransforms=times.map(fieldPath=>({fieldPath,setToServerValue:`REQUEST_TIME`}));return w;
}
const dadVerify=d=>({verify:d.name,currentDocument:{updateTime:d.updateTime}});

function dadFetch(url,body,privileged=true,missing=false){
 dadNeed(url.startsWith(`${DAD_FS}/`)||url===`${DAD_FS}:commit`||url===`${DAD_AUTH}:lookup`||url===`${DAD_AUTH}:update`||url===`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${DAD_API_KEY}`,`UNEXPECTED_API_DESTINATION`);
 const headers=privileged?{Authorization:`Bearer ${ScriptApp.getOAuthToken()}`,[`x-goog-user-project`]:DAD_PROJECT}:{};
 const options={method:body===undefined?`get`:`post`,headers,contentType:`application/json`,muteHttpExceptions:true,followRedirects:false};
 if(body!==undefined)options.payload=JSON.stringify(body);
 const response=UrlFetchApp.fetch(url,options),code=response.getResponseCode();
 if(missing&&code===404)return null;
 dadNeed(code>=200&&code<300,privileged?`ADMIN_API_${code}`:`SESSION_NOT_VALID`);
 return JSON.parse(response.getContentText());
}
const dadGet=(path,missing=false)=>dadFetch(`${DAD_FS}/${path}`,undefined,true,missing);
const dadCommit=writes=>dadFetch(`${DAD_FS}:commit`,{writes});
function dadLookup(uid){
 const users=dadFetch(`${DAD_AUTH}:lookup`,{localId:[uid]}).users||[];
 dadNeed(users.length===1&&users[0].localId===uid,`IDENTITY_NOT_FOUND`);
 return users[0];
}
function dadChange(uid,values){
 const r=dadFetch(`${DAD_AUTH}:update`,{localId:uid,...values});dadNeed(r.localId===uid,`IDENTITY_UPDATE_NOT_VERIFIED`);
 const a=dadLookup(uid);if(`disableUser` in values)dadNeed((a.disabled===true)===values.disableUser,`IDENTITY_STATE_NOT_VERIFIED`);return a;
}
function dadSession(idToken){
 dadNeed(typeof idToken===`string`&&idToken.length<9000,`SESSION_REQUIRED`);
 // Firebase validates the signature, expiry and project, BEFORE any JWT claims are trusted.
 const users=dadFetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${DAD_API_KEY}`,{idToken},false).users||[];
 dadNeed(users.length===1,`SESSION_NOT_VALID`);
 let claims;try{claims=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(idToken.split(`.`)[1])).getDataAsString(`UTF-8`));}catch{throw Error(`SESSION_NOT_VALID`);}
 dadNeed(claims.aud===DAD_PROJECT&&claims.iss===`https://securetoken.google.com/${DAD_PROJECT}`&&claims.sub===users[0].localId&&Number.isSafeInteger(claims.auth_time)&&Number.isSafeInteger(claims.exp)&&claims.exp>dadNow(),`SESSION_NOT_VALID`);
 dadNeed(/^dad-[a-z0-9][a-z0-9_-]{1,63}$/.test(claims.sub),`EMPLOYEE_SESSION_REQUIRED`);
 dadNeed(dadNow()-claims.auth_time>=-30&&dadNow()-claims.auth_time<=900,`RECENT_SIGN_IN_REQUIRED`);
 return {uid:claims.sub,authTime:claims.auth_time};
}

function dadHandle(input){
 dadNeed(input&&input.schema===1&&typeof input.requestId===`string`&&/^[a-f0-9-]{32,36}$/.test(input.requestId)&&typeof input.enrollmentId===`string`, `INVALID_REQUEST`);
 let password=input.password;delete input.password;
 dadNeed(typeof password===`string`&&/^[\x21-\x7e]{6,64}$/.test(password)&&password!==`202600`,`INVALID_PERSONAL_PASSWORD`);
 const session=dadSession(input.idToken);delete input.idToken;
 const uid=session.uid,path=`system/password-onboarding/requests/${uid}`;
 const profileDoc=dadGet(`users/${uid}`),p=dadData(profileDoc),configDoc=dadGet(DAD_BRIDGE),config=dadData(configDoc);
 dadNeed(config.mode===`apps-script`&&config.status===`online`&&config.project===DAD_PROJECT,`SERVICE_NOT_ACTIVE`);
 dadNeed(p&&p.uid===uid&&uid===`dad-${p.id}`&&p.active===true&&p.credentialsRotated===true&&p.passwordChangeRequired===true&&p.enrollmentId===input.enrollmentId&&!String(p.name||``).trim().toLowerCase().startsWith(`vacant`),`ACCOUNT_NOT_PENDING`);
 dadNeed(Number.isSafeInteger(p.credentialsValidAfter)&&session.authTime>=p.credentialsValidAfter,`SESSION_TOO_OLD`);
 const scriptLock=LockService.getScriptLock();
 if(!scriptLock.tryLock(1000))return {accepted:false,code:`BUSY`};
 let started=false,operation=null,auditPath=null;
 try{
  const [lock,existing,account]=[dadGet(DAD_LOCK,true),dadGet(path,true),dadLookup(uid)];
  dadNeed(!lock||dadData(lock).status===`idle`,`ADMIN_OPERATION_BUSY`);
  dadNeed(account.disabled!==true&&String(account.email||``).toLowerCase()===`${p.id}@dad-sales.invalid`,`IDENTITY_NOT_READY`);
  if(existing){const old=dadData(existing);dadNeed(![`processing`,`apps_script_processing`,`needs_review`].includes(old.status),`PREVIOUS_REQUEST_UNRESOLVED`);}
  const cutoff=Math.max(dadNow()+2,p.credentialsValidAfter+1,Number(account.validSince||0));
  dadNeed(Number.isSafeInteger(cutoff)&&cutoff<=dadNow()+30,`INVALID_SESSION_CUTOFF`);
  operation=Utilities.getUuid();auditPath=`auditLogs/first-password-${operation}`;
  // No password, Firebase ID token or administrator access token is ever written to Firestore.
  started=true;
  dadCommit([dadVerify(profileDoc),dadVerify(configDoc),dadWrite(DAD_LOCK,{schema:1,status:`executing`,requestId:operation,targetUid:uid,runner:`apps-script-first-password-v1`},lock,[`startedAt`]),
   dadWrite(path,{schema:1,uid,enrollmentId:p.enrollmentId,requestId:input.requestId,status:`apps_script_processing`,ciphertext:null,runner:`apps-script-first-password-v1`},existing,[`createdAt`]),
   dadWrite(auditPath,{schema:1,operation:`first-password`,status:`executing`,targetUid:uid,requestId:input.requestId,runner:`apps-script-first-password-v1`},null,[`startedAt`])]);
  const changed=dadChange(uid,{password,disableUser:true,validSince:String(cutoff)});password=null;
  const finalCutoff=Math.max(cutoff,Number(changed.validSince||0));
  dadNeed(Number.isSafeInteger(finalCutoff)&&finalCutoff<=dadNow()+30,`INVALID_SESSION_CUTOFF`);
  Utilities.sleep(Math.max(0,finalCutoff*1000-Date.now()+100));
  dadChange(uid,{disableUser:false});
  const [current,latestLock,request,audit]=[dadGet(`users/${uid}`),dadGet(DAD_LOCK),dadGet(path),dadGet(auditPath)];
  dadNeed(current.updateTime===profileDoc.updateTime&&dadData(latestLock).requestId===operation&&dadData(latestLock).status===`executing`&&dadData(request).requestId===input.requestId&&dadData(request).status===`apps_script_processing`,`CONCURRENT_ACCOUNT_CHANGE`);
  dadCommit([dadWrite(`users/${uid}`,{passwordChangeRequired:false,credentialsRotated:true,credentialsValidAfter:finalCutoff,enrollmentStatus:`completed`},current,[`firstPasswordChangedAt`]),
   dadWrite(path,{status:`completed`,ciphertext:null},request,[`completedAt`]),dadWrite(auditPath,{status:`completed`},audit,[`completedAt`]),dadWrite(DAD_LOCK,{status:`idle`},latestLock,[`completedAt`])]);
  const final=dadData(dadGet(`users/${uid}`));dadNeed(final.passwordChangeRequired===false&&final.credentialsValidAfter===finalCutoff&&dadLookup(uid).disabled!==true,`COMPLETION_NOT_VERIFIED`);
  return {accepted:true,code:`COMPLETED`};
 }catch(error){
  if(started){
   try{
    const [lock,request,audit]=[dadGet(DAD_LOCK,true),dadGet(path,true),dadGet(auditPath,true)];
    if(audit&&dadData(audit).status===`completed`)return {accepted:true,code:`COMPLETED`};
    if(lock&&request&&audit&&dadData(lock).requestId===operation&&dadData(lock).status===`executing`)dadCommit([dadWrite(DAD_LOCK,{status:`needs_review`},lock),dadWrite(path,{status:`needs_review`,ciphertext:null},request),dadWrite(auditPath,{status:`needs_review`},audit)]);
   }catch{}
   return {accepted:false,code:`NEEDS_REVIEW`};
  }
  return {accepted:false,code:`NOT_ACCEPTED`};
 }finally{password=null;scriptLock.releaseLock();}
}

function doPost(e){
 try{
  dadNeed(e?.postData?.contents&&e.postData.contents.length<=12000,`INVALID_REQUEST`);
  const input=JSON.parse(e.postData.contents),result=dadHandle(input);
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
 }catch{
  // Never log incoming request bodies, passwords, ID tokens or raw API responses.
  return ContentService.createTextOutput(JSON.stringify({accepted:false,code:`NOT_ACCEPTED`})).setMimeType(ContentService.MimeType.JSON);
 }
}
function doGet(){return ContentService.createTextOutput(JSON.stringify({service:`dad-first-password`,version:1,project:DAD_PROJECT})).setMimeType(ContentService.MimeType.JSON);}

/** Run once to authorize and confirm access. Read-only; no employee passwords are requested. */
function checkConnection(){
 const directory=dadData(dadGet(`loginDirectory/accounts`));
 const sample=dadData(dadGet(`users/dad-mr032`));
 const account=dadLookup(sample.uid);
 dadNeed(account.localId===sample.uid&&account.email===`${sample.id}@dad-sales.invalid`,`PROJECT_IDENTITY_MISMATCH`);
 console.log(JSON.stringify({project:DAD_PROJECT,directoryNames:directory.accounts.length,authenticationRead:`passed`,firestoreRead:`passed`,changes:`none`}));
}

/** Run only after deploying as: Execute as me; Who has access: Anyone. */
function activateService(){
 const url=ScriptApp.getService().getUrl();
 dadNeed(typeof url===`string`&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url),`DEPLOY_WEB_APP_FIRST`);
 const response=UrlFetchApp.fetch(`${url}?health=1`,{muteHttpExceptions:true,followRedirects:true});
 let health;try{health=JSON.parse(response.getContentText());}catch{throw Error(`PUBLIC_HEALTH_CHECK_FAILED`);}
 dadNeed(response.getResponseCode()===200&&health.service===`dad-first-password`&&health.project===DAD_PROJECT,`PUBLIC_HEALTH_CHECK_FAILED`);
 const [existing,lock]=[dadGet(DAD_BRIDGE,true),dadGet(DAD_LOCK,true)],b=dadData(existing);
 dadNeed(!lock||dadData(lock).status===`idle`,`UNFINISHED_ACCOUNT_OPERATION`);
 dadNeed(!b||b.mode===`apps-script`||b.status!==`online`||Number(b.expiresAt||0)<=dadNow(),`STOP_PREVIOUS_PASSWORD_WORKER_FIRST`);
 dadCommit([...(lock?[dadVerify(lock)]:[]),dadWrite(DAD_BRIDGE,{schema:1,status:`online`,mode:`apps-script`,algorithm:`HTTPS-JSON`,url,project:DAD_PROJECT,version:1,expiresAt:2147483647,runner:`apps-script-first-password-v1`},existing,[`activatedAt`])]);
 dadNeed(dadData(dadGet(DAD_BRIDGE)).url===url,`SERVICE_CONFIG_NOT_VERIFIED`);
 console.log(`ACTIVE: ${url}`);
}
