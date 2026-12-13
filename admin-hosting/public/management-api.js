// Isolated administrative API adapter. Tokens come exclusively from Google's consent popup.
const project="dad-sales-50d3a";
const root="projects/"+project+"/databases/(default)/documents";
const firestore="https://firestore.googleapis.com/v1/"+root;
const identity="https://identitytoolkit.googleapis.com/v1/projects/"+project;
export const scopes=["https://www.googleapis.com/auth/identitytoolkit","https://www.googleapis.com/auth/datastore"];
const invariant=(condition,message)=>{if(!condition)throw Error(message);};
export const roles=new Set(["rep","supervisor","chronic","anti-infective","country-manager","commercial-manager"]);
export function identityOf(id){invariant(/^[a-z0-9][a-z0-9_-]{1,63}$/.test(id),"Invalid employee ID.");return {id,uid:"dad-"+id,email:id+"@dad-sales.invalid"};}
const ordered=v=>Array.isArray(v)?v.map(ordered):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
export const equal=(a,b)=>JSON.stringify(ordered(a))===JSON.stringify(ordered(b));
export function encode(v){
 if(v===null)return {nullValue:null};if(typeof v==="boolean")return {booleanValue:v};if(typeof v==="string")return {stringValue:v};
 if(Number.isSafeInteger(v))return {integerValue:String(v)};
 if(Array.isArray(v))return {arrayValue:{values:v.map(encode)}};
 if(v&&typeof v==="object")return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x)]))}};
 throw Error("Unsupported value.");
}
export function decode(v){
 if("stringValue" in v)return v.stringValue;if("booleanValue" in v)return v.booleanValue;if("integerValue" in v)return Number(v.integerValue);if("doubleValue" in v)return v.doubleValue;if("nullValue" in v)return null;
 if("timestampValue" in v)return v.timestampValue;if("arrayValue" in v)return (v.arrayValue.values||[]).map(decode);
 if("mapValue" in v)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,decode(x)]));
 throw Error("Unsupported registry field.");
}
export const data=d=>d?Object.fromEntries(Object.entries(d.fields||{}).map(([k,v])=>[k,decode(v)])):null;
export const write=(path,values,old=null,times=[])=>{
 const w={update:{name:root+"/"+path,fields:Object.fromEntries(Object.entries(values).map(([k,v])=>[k,encode(v)]))},currentDocument:old?{updateTime:old.updateTime}:{exists:false}};
 if(old)w.updateMask={fieldPaths:Object.keys(values)};
 if(times.length)w.updateTransforms=times.map(fieldPath=>({fieldPath,setToServerValue:"REQUEST_TIME"}));
 return w;
};
export const verify=d=>({verify:d.name,currentDocument:{updateTime:d.updateTime}});
export const erase=d=>({delete:d.name,currentDocument:{updateTime:d.updateTime}});
export function createApi(getAuthorization){
 async function call(url,{body,missing=false,label="Request"}={}){
  const u=new URL(url);invariant(["https://firestore.googleapis.com","https://identitytoolkit.googleapis.com"].includes(u.origin),"Unexpected API destination.");
  const auth=getAuthorization();invariant(auth,"Google authorization expired. Authorize again.");
  const response=await fetch(u.href,{method:body===undefined?"GET":"POST",headers:{Authorization:"Bearer "+auth,...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(25000)});
  if(missing&&response.status===404)return null;
  if(!response.ok){const e=new Error(label+" failed (HTTP "+response.status+").");e.httpStatus=response.status;e.apiLabel=label;throw e;}
  return response.json();
 }
 async function get(path,missing=false){return call(firestore+"/"+path,{missing,label:"Registry read"});}
 async function list(path){
  const documents=[];let next="",pages=0;
  do{invariant(++pages<=30,"Registry pagination limit reached.");const url=new URL(firestore+"/"+path);url.searchParams.set("pageSize","100");if(next)url.searchParams.set("pageToken",next);
   const response=await call(url.href,{label:"Registry listing"});documents.push(...(response.documents||[]));next=response.nextPageToken||"";
  }while(next);return documents;
 }
 async function commit(writes){return call(firestore+":commit",{body:{writes},label:"Registry transaction"});}
 async function pendingFirstPasswords(){
  const response=await call(`${firestore}/system/password-onboarding:runQuery`,{body:{structuredQuery:{from:[{collectionId:`requests`}],where:{fieldFilter:{field:{fieldPath:`status`},op:`EQUAL`,value:{stringValue:`pending`}}},limit:10}},label:`First-password queue`});
  return response.filter(item=>item.document).map(item=>item.document);
 }
 async function lookup(id){
  const ident=identityOf(id),response=await call(identity+"/accounts:lookup",{body:{localId:[ident.uid]},label:"Authentication lookup"});
  const users=response.users||[];if(!users.length)return null;
  invariant(users.length===1&&users[0].localId===ident.uid&&users[0].email===ident.email,"Authentication identity mismatch.");
  return {uid:ident.uid,disabled:users[0].disabled===true,validSince:Number(users[0].validSince||0),passwordUpdatedAt:Number(users[0].passwordUpdatedAt||0)};
 }
 async function provision(id,name,initialPassword){
  const ident=identityOf(id);
  const result=await call(identity+"/accounts",{body:{localId:ident.uid,email:ident.email,displayName:name,password:initialPassword,disabled:true},label:"Create Authentication identity"});
  invariant(result.localId===ident.uid,"Created identity mismatch.");
  const actual=await lookup(id);invariant(actual&&actual.disabled,"Disabled identity not verified.");return actual;
 }
 async function change(id,changes){
  const ident=identityOf(id);
  const allowed=["displayName","password","disableUser","validSince"];
  invariant(Object.keys(changes).every(k=>allowed.includes(k)),"Unsupported identity change.");
  const response=await call(identity+"/accounts:update",{body:{localId:ident.uid,...changes},label:"Authentication update"});
  invariant(response.localId===ident.uid,"Updated identity mismatch.");
  const actual=await lookup(id);invariant(actual,"Authentication identity missing after update.");
  if("disableUser" in changes)invariant(actual.disabled===changes.disableUser,"Authentication state verification failed.");
  return actual;
 }
 async function remove(id){
  const ident=identityOf(id),a=await lookup(id);invariant(a?.disabled,"Disable the identity before deletion.");
  const result=await call(identity+"/accounts:batchDelete",{body:{localIds:[ident.uid],force:false},label:"Delete disabled Authentication identity"});
  invariant(!(result.errors||[]).length,"Authentication deletion rejected.");
  invariant(await lookup(id)===null,"Deleted identity is still present.");
 }
 async function verifyAdminAccess(uid){
  invariant(/^[0-9A-Za-z_-]{20,80}$/.test(uid),"Invalid administrator identity.");
  const results=await Promise.all([get("system/account-operations-lock",true),call(identity+"/accounts:lookup",{body:{localId:[uid]},label:"Google account management access"})]);
  invariant(results[1]?.users?.length===1&&results[1].users[0].localId===uid,"The authorized administrator could not be verified.");
 }
 return {get,list,commit,lookup,provision,change,remove,pendingFirstPasswords,verifyAdminAccess};
}

