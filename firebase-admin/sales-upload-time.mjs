export function sourceUploadStamp(sourceChanged, previousSourceUpload, serverTimestamp) {
 return sourceChanged ? serverTimestamp() : previousSourceUpload ?? null;
}
// Display-only placeholder for the current dataset during the transition.
const provisionalExpiry=Date.parse("2026-12-14T00:00:00+03:00");
export function salesUploadLabel(timestamp,year,now=Date.now()) {
 const missing=String(year)==="2026"&&now<provisionalExpiry
  ?"Update at 10/12/2026 09:00 AM (temporary)"
  :"Update time unavailable";
 try {
  const millis=typeof timestamp?.toMillis==="function"?timestamp.toMillis():null;
  if(!Number.isFinite(millis)||millis<=0)return missing;
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{
   timeZone:"Asia/Amman",day:"2-digit",month:"2-digit",year:"numeric",
   hour:"2-digit",minute:"2-digit",hourCycle:"h12"
  }).formatToParts(millis).map(({type,value})=>[type,value]));
  return `Update at ${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute} ${parts.dayPeriod.toUpperCase()}`;
 }catch{return missing;}
}
