const PORTAL="https://baselghanem.github.io/DAD_Sales/";
const WHATSAPP="https://web.whatsapp.com/";
const DRAFT_TTL=120_000;

export function passwordMessage(name,password){
 const employee=String(name||"").replace(/[\r\n\u2028\u2029]+/g," ").trim();
 if(!employee||typeof password!=="string"||!password)return "";
 return [
  `السلام عليكم ${employee}، كيفك؟`,
  "تم تفعيل برنامج DAD Sales لمتابعة المبيعات.",
  `رمز الدخول: ${password}`,
  `رابط الدخول\n${PORTAL}`,
  "اعتبارا من وقت وصول هاي الرسالة، رح يتوقف إرسال تقرير الإكسل اليومي، وبتقدر تتابع مبيعاتك من خلال البرنامج."
 ].join("\n\n");
}

export function mountPasswordShare($,{clipboard=()=>navigator.clipboard,open=url=>window.open(url,"_blank","noopener,noreferrer"),expiry=DRAFT_TTL}={}){
 const dialog=$("password-share"),button=$("password-share-copy"),note=$("password-share-status"),link=$("password-share-open");
 let draft="",timer,sequence=0;
 function clear(){
  draft="";clearTimeout(timer);sequence++;button.disabled=true;
  $("password-share-recipient").textContent="";note.textContent="";link.hidden=true;
 }
 function hide(){clear();if(dialog.open)dialog.close();}
 dialog.addEventListener("close",()=>{if(!dialog.open)clear();});
 $("password-share-close").onclick=hide;
 button.onclick=async()=>{
  if(!draft||!dialog.open)return;
  const ticket=sequence;button.disabled=true;note.textContent="";
  try{
   const copy=clipboard();
   if(typeof copy?.writeText!=="function")throw Error("Clipboard unavailable");
   await copy.writeText(draft);
  }catch{
   if(ticket===sequence&&dialog.open){note.textContent="ما قدرنا ننسخ الرسالة. اسمح بالنسخ من إعدادات المتصفح وجرب مرة ثانية.";button.disabled=false;}
   return;
  }
  if(ticket!==sequence||!dialog.open)return;
  draft="";clearTimeout(timer);
  note.textContent="تم النسخ. اختر محادثة الموظف في واتساب والصق الرسالة.";
  link.hidden=false;
  try{open(WHATSAPP);}catch{/* Use the explicit link if the browser blocks opening. */}
 };
 return {show(name,password){
  clear();
  draft=passwordMessage(name,password);
  if(!draft)return;
  $("password-share-recipient").textContent=name;
  dialog.showModal();button.disabled=false;button.focus();
  timer=setTimeout(()=>{clear();if(dialog.open)note.textContent="انتهت مدة نسخ الرسالة.";},expiry);
 },hide};
}
