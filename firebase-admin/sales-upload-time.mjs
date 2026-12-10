export function sourceUploadStamp(sourceChanged, previousSourceUpload, serverTimestamp) {
 return sourceChanged ? serverTimestamp() : previousSourceUpload ?? null;
}
export function salesUploadLabel(timestamp) {
 try {
  const millis=typeof timestamp?.toMillis==="function"?timestamp.toMillis():null;
  if(!Number.isFinite(millis)||millis<=0)return "Update time unavailable";
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{
   timeZone:"Asia/Amman",day:"2-digit",month:"2-digit",year:"numeric",
   hour:"2-digit",minute:"2-digit",hourCycle:"h12"
  }).formatToParts(millis).map(({type,value})=>[type,value]));
  return `Update at ${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute} ${parts.dayPeriod.toUpperCase()}`;
 }catch{return "Update time unavailable";}
}
