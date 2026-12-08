// Use only verified credential changes, never session cutoffs or profile edits.
const passwordOperations=new Set(["password","password-direct","replace"]);
const timestamp=value=>typeof value==="string"?Date.parse(value):NaN;
const ammanDate=new Intl.DateTimeFormat("en-GB",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"Asia/Amman"});
export function passwordChangeTimes(profiles,requests,{adminOnly=false}={}){
 const idByUid=new Map(profiles.map(p=>[p.uid,p.id]));
 const latest=new Map();
 const record=(uid,value)=>{
  const time=timestamp(value);
  if(Number.isFinite(time)&&time>0&&time>(latest.get(uid)||0))latest.set(uid,time);
 };
 const fields=["lastPasswordChangedAt","adminPasswordSetAt"];
 // First-login setup is performed by the employee, not the administrator.
 if(!adminOnly)fields.push("firstPasswordChangedAt");
 for(const p of profiles)for(const field of fields)record(p.uid,p[field]);
 for(const r of requests){
  if(r.status==="completed"&&passwordOperations.has(r.operation)&&idByUid.has(r.targetUid)&&idByUid.get(r.targetUid)===r.targetId)record(r.targetUid,r.completedAt);
 }
 return latest;
}
export function adminPasswordChangeList(profiles,requests){
 const changed=passwordChangeTimes(profiles,requests,{adminOnly:true});
 return profiles.filter(p=>changed.has(p.uid)).map(p=>({
  name:p.name,id:p.id,role:p.role,active:p.active,time:changed.get(p.uid)
 })).sort((a,b)=>b.time-a.time||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
}
export const passwordChangeMatches=(time,filter)=>!filter||(filter==="changed"?Boolean(time):filter==="not-recorded"&&!time);
export const passwordChangeDate=time=>ammanDate.format(time);
