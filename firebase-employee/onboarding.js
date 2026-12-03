import {currentEmployee,route,logout,submitFirstPassword} from "./source.js?v=7-apps-script";
const form=document.getElementById(`password-form`),status=document.getElementById(`status`),save=document.getElementById(`save`);
let busy=false,user;
document.getElementById(`logout`).onclick=()=>{if(!busy)void logout();};
form.elements.show.onchange=()=>{form.elements.next.type=form.elements.confirm.type=form.elements.show.checked?`text`:`password`;};
form.addEventListener(`submit`,async event=>{
 event.preventDefault();if(busy||!user)return;
 let password=form.elements.next.value;
 if(password!==form.elements.confirm.value){status.textContent=`Passwords do not match.`;return;}
 if(password===`202600`||!/^[\x21-\x7e]{6,64}$/.test(password)){status.textContent=`Use 6–64 characters without spaces, different from the temporary password.`;return;}
 busy=true;for(const input of form.elements)input.disabled=true;save.textContent=`Saving…`;status.textContent=`Securely submitting your personal password…`;
 try{const pending=submitFirstPassword(password,user);password=``;form.elements.next.value=form.elements.confirm.value=``;await pending;status.textContent=`Password saved. Please sign in with your new password.`;save.textContent=`Password saved`;await logout();}
 catch(error){password=``;status.textContent=error.message||`The password change could not be verified. Contact your administrator.`;}
 finally{busy=false;for(const input of form.elements)input.disabled=false;save.textContent=`Save password and sign in`;}
});
try{user=await currentEmployee();if(!user)location.replace(`index.html`);else if(user.passwordChangeRequired!==true)location.replace(route(user));else{document.getElementById(`name`).textContent=user.name;form.hidden=false;form.elements.next.focus();}}
catch{status.textContent=`Your session is unavailable. Sign out and sign in again.`;}
