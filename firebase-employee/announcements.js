import {collection,doc,getDocsFromServer,query,runTransaction,serverTimestamp,where} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {createAnnouncementCard} from "../announcement-card.js?v=1";

export function deliverable(message,latest){
 if(!message||message.confirmedAt!==null||typeof message.title!=="string"||!message.title.trim()||typeof message.body!=="string"||!message.body.trim())return false;
 if(message.delivery==="immediate")return true;
 return message.delivery==="next-update"&&typeof latest==="string"&&latest.length>0&&message.baselineRevision!==latest;
}
export function createEmployeeAnnouncements({db,uid,active}){
 let closed=false,suspended=false,current=null,currentDialog=null,scheduled=Promise.resolve();
 function canDisplay(){return !closed&&active()}
 const inbox=collection(db,"users",uid,"announcements");
 function transition(id,step){
  const ref=doc(inbox,id);
  return runTransaction(db,async tx=>{
   if(!canDisplay())throw Error("Employee session changed.");
   const snap=await tx.get(ref);
   if(!canDisplay())throw Error("Employee session changed.");
   const current=snap.data();
   if(!current||current.confirmedAt!==null)return "done";
   if(step==="seen"){
    if(current.seenAt===null)tx.update(ref,{seenAt:serverTimestamp()});
   }else{
    if(current.seenAt===null)throw Error("Announcement view was not recorded.");
    tx.update(ref,{confirmedAt:serverTimestamp()});
   }
   return "saved";
  });
 }
 function show(id,message){
  return new Promise(resolve=>{
   if(!canDisplay()){resolve();return;}
   const dialog=document.createElement("dialog");
   const view=createAnnouncementCard(message);
   const previous=document.activeElement;
   const normalButtonText=view.button.lastChild;
   const originalText=normalButtonText.textContent;
   dialog.className=suspended?"dad-ann-modal dad-ann-covered":"dad-ann-modal";
   view.title.id="dad-ann-title";dialog.setAttribute("aria-labelledby",view.title.id);
   view.body.id="dad-ann-copy";dialog.setAttribute("aria-describedby",view.body.id);
   dialog.addEventListener("cancel",e=>e.preventDefault());
   // The backdrop does not close a modal. Do not make it a clickable control.
   dialog.append(view.card);
   current=()=>{
    current=null;currentDialog=null;
    document.removeEventListener("visibilitychange",startSeen);
    if(dialog.open)dialog.close();
    dialog.remove();
    if(canDisplay()&&previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true});
    resolve();
   };
   let seenPromise;
   function startSeen(){
    if(document.hidden||dialog.classList.contains("dad-ann-covered")||!canDisplay()||!dialog.open||seenPromise)return;
    if(message.seenAt!==null){seenPromise=Promise.resolve(true);return;}
    seenPromise=transition(id,"seen").then(result=>{
     if(result==="done"&&dialog.open)current?.();
     return result!=="done";
    }).catch(()=>{seenPromise=null;return false});
   }
   view.button.onclick=async()=>{
    const finish=current;
    if(!finish||!canDisplay()||!dialog.open||view.button.disabled)return;
    view.button.disabled=true;
    view.status.hidden=true;
    normalButtonText.textContent=view.labels.saving;
    try{
     startSeen();
     if(!seenPromise||!await seenPromise){
      if(!dialog.open||!canDisplay())return;
      throw Error("Acknowledgement unavailable.");
     }
     if(!canDisplay()||!dialog.open)return;
     await transition(id,"confirmed");
     if(dialog.open)finish();
    }catch{
     if(!dialog.open||!canDisplay())return;
     view.status.textContent=view.labels.retry;view.status.hidden=false;
     view.button.disabled=false;normalButtonText.textContent=originalText;
     view.button.focus({preventScroll:true});
    }
   };
   document.addEventListener("visibilitychange",startSeen);
   dialog.addEventListener("announcementresume",startSeen);
   currentDialog=dialog;
   document.body.append(dialog);
   try{dialog.showModal();view.button.focus({preventScroll:true})}
   catch{current?.();return}
   // Mark seen only once a visible document has painted the open modal.
   requestAnimationFrame(()=>requestAnimationFrame(startSeen));
  });
 }
 return {
  check(latest){
   scheduled=scheduled.then(async()=>{
    if(!canDisplay())return;
    const result=await getDocsFromServer(query(inbox,where("confirmedAt","==",null)));
    const list=result.docs.filter(s=>deliverable(s.data(),latest)).sort((a,b)=>(a.data().createdAt?.toMillis?.()||0)-(b.data().createdAt?.toMillis?.()||0)||a.id.localeCompare(b.id));
    for(const snap of list){
     if(!canDisplay())return;
     await show(snap.id,snap.data());
    }
   }).catch(error=>{
    // Announcements are optional for deployment compatibility and must not disrupt sales or authentication.
    if(canDisplay()&&error?.code!=="permission-denied")console.warn("Announcement inbox unavailable",error?.code||"unknown");
   });
   return scheduled;
  },
  suspend(){suspended=true;currentDialog?.classList.add("dad-ann-covered")},
  resume(){suspended=false;currentDialog?.classList.remove("dad-ann-covered");requestAnimationFrame(()=>currentDialog?.dispatchEvent(new Event("announcementresume")))},
  close(){closed=true;current?.()}
 };
}
