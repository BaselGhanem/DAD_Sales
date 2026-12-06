const PORTAL="https://baselghanem.github.io/DAD_Sales/";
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

export function mountPasswordShare($,{clipboard=()=>navigator.clipboard,onCopied=()=>{},expiry=DRAFT_TTL}={}){
 const editor=$("editor"),button=$("password-share-copy"),note=$("password-share-status");
 let draft="",timer,sequence=0;
 function clear(){
  draft="";clearTimeout(timer);sequence++;button.disabled=true;
  note.textContent="بيتفعّل بعد حفظ كلمة سر جديدة لحساب نشط.";
 }
 const hide=clear;
 button.onclick=async()=>{
  if(!draft||!editor.open)return;
  const ticket=sequence;button.disabled=true;note.textContent="";
  try{
   const copy=clipboard();
   if(typeof copy?.writeText!=="function")throw Error("Clipboard unavailable");
   await copy.writeText(draft);
  }catch{
   if(ticket===sequence&&editor.open){note.textContent="ما قدرنا ننسخ الرسالة. اسمح بالنسخ من إعدادات المتصفح وجرب مرة ثانية.";button.disabled=false;}
   return;
  }
  if(ticket!==sequence||!editor.open)return;
  clear();
  editor.close();
  onCopied();
 };
 return {show(name,password){
  clear();
  draft=passwordMessage(name,password);
  if(!draft)return;
  if(!editor.open){clear();return;}
  note.textContent="الرسالة جاهزة للنسخ.";button.disabled=false;button.focus({preventScroll:true});
  timer=setTimeout(()=>{clear();if(editor.open)note.textContent="انتهت مدة نسخ الرسالة.";},expiry);
 },hide};
}
