import {collection,doc,getDocsFromServer,getDocFromServer,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {scopeKey,matchesAccessScope} from "./scope.js?v=1";
import {buildHierarchyIndex,hierarchyFor,sameHierarchy} from "./hierarchy.js?v=1";
import {ADMIN_UID} from "./admin-session.js?v=5";
const master=(db,y)=>doc(db,"masterData","staging-"+y);
const release=(db,y)=>doc(db,"system","distribution-"+y);
const manifest=(db,uid,y)=>doc(db,"userData",uid,"years",y);
function rev(s){return s.exists()?s.data().revision:null}
function profile(s){const p=s.data();if(!s.exists()||p.uid!==s.id||p.uid!=="dad-"+p.id||p.active!==false)throw Error("Metadata maintenance requires inactive, valid employee profiles. Review "+s.id);scopeKey(p);return p}
export async function prepareHierarchy({db,auth,year}){
 if(auth.currentUser?.uid!==ADMIN_UID||!/^\d{4}$/.test(year))throw Error("Invalid administrator session or year.");
 const [ms,ds,ps]=await Promise.all([getDocFromServer(master(db,year)),getDocFromServer(release(db,year)),getDocsFromServer(collection(db,"users"))]);
 const m=ms.data(),d=ds.data();
 if(!ms.exists()||!ds.exists()||m.schema!==1||d.schema!==1||m.year!==year||d.year!==year||m.revision!==d.sourceRevision||d.accounts!==ps.size||ps.size<1||ps.size>200)throw Error("Annual distribution is not aligned. Use User Distribution first.");
 const profiles=ps.docs.map(profile),index=buildHierarchyIndex(profiles),users=[];
 for(let i=0;i<profiles.length;i+=8){
  const group=profiles.slice(i,i+8);
  const snaps=await Promise.all(group.map(p=>getDocFromServer(manifest(db,p.uid,year))));
  for(let j=0;j<group.length;j++){
   const p=group[j],s=snaps[j],x=s.data();
   if(!s.exists()||x.schema!==1||x.year!==year||x.sourceRevision!==m.revision||!matchesAccessScope(x,p)||x.testOnly===true)throw Error("Missing or mismatched dataset: "+p.id);
   const hierarchy=hierarchyFor(p,index);
   users.push({uid:p.uid,key:scopeKey(p),revision:x.revision,hierarchy,changed:!sameHierarchy(x.hierarchy,hierarchy)});
  }
 }
 const changed=users.filter(x=>x.changed).length;
 return {year,masterRevision:m.revision,releaseRevision:d.revision,users,changed,writes:changed?changed+1:0};
}
export async function publishHierarchy({db,auth,plan}){
 if(auth.currentUser?.uid!==ADMIN_UID)throw Error("Administrator session required.");
 if(!plan.writes)return 0;
 const p=plan,y=p.year;
 const registry=await getDocsFromServer(collection(db,"users"));
 const keys=new Map(registry.docs.map(s=>{const p=profile(s);return [p.uid,scopeKey(p)]}));
 if(keys.size!==p.users.length||p.users.some(x=>keys.get(x.uid)!==x.key))throw Error("Registry changed. Analyze again.");
 const revision=crypto.randomUUID();
 return runTransaction(db,async tx=>{
  if(auth.currentUser?.uid!==ADMIN_UID)throw Error("Administrator session required.");
  const [ms,ds]=await Promise.all([tx.get(master(db,y)),tx.get(release(db,y))]);
  if(rev(ms)!==p.masterRevision||rev(ds)!==p.releaseRevision||ds.data().accounts!==p.users.length)throw Error("Release changed. Analyze again.");
  const pairs=await Promise.all(p.users.map(async x=>[await tx.get(doc(db,"users",x.uid)),await tx.get(manifest(db,x.uid,y))]));
  for(let i=0;i<p.users.length;i++){
   const x=p.users[i],[ps,us]=pairs[i],u=profile(ps);
   if(scopeKey(u)!==x.key||rev(us)!==x.revision||!matchesAccessScope(us.data(),u)||us.data().sourceRevision!==p.masterRevision)throw Error("Profile or dataset changed. Analyze again.");
  }
  for(const x of p.users)if(x.changed)tx.update(manifest(db,x.uid,y),{hierarchy:x.hierarchy,revision,hierarchyPublishedAt:serverTimestamp()});
  tx.update(release(db,y),{revision,hierarchyPublishedAt:serverTimestamp()});
  return p.writes;
 });
}
