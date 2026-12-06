// Use only verified credential changes, never session cutoffs or profile edits.
const passwordOperations=new Set(["password","password-direct","replace"]);
const timestamp=value=>typeof value==="string"?Date.parse(value):NaN;
const ammanDate=new Intl.DateTimeFormat("en-GB",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"Asia/Amman"});
export function passwordChangeTimes(profiles,requests){
 const idByUid=new Map(profiles.map(p=>[p.uid,p.id]));
 const latest=new Map();
 const record=(uid,value)=>{
  const time=timestamp(value);
  if(Number.isFinite(time)&&time>0&&time>(latest.get(uid)||0))latest.set(uid,time);
 };
 for(const p of profiles)for(const field of ["lastPasswordChangedAt","adminPasswordSetAt","firstPasswordChangedAt"])record(p.uid,p[field]);
 for(const r of requests){
  if(r.status==="completed"&&passwordOperations.has(r.operation)&&idByUid.has(r.targetUid)&&idByUid.get(r.targetUid)===r.targetId)record(r.targetUid,r.completedAt);
 }
 return latest;
}
export const passwordChangeMatches=(time,filter)=>!filter||(filter==="changed"?Boolean(time):filter==="not-recorded"&&!time);
export const passwordChangeDate=time=>ammanDate.format(time);
