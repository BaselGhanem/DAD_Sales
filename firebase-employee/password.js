import {premiumAlert} from "../premium-dialog.js?v=1";
export function mountPasswordChange({user,changeOwnPassword,logout}) {
 if(user.role!==`rep`)return;
 const signout=document.getElementById(`logout`),header=signout?.parentElement;
 if(!header||document.getElementById(`change-own-password`))return;
 const actions=document.createElement(`div`);actions.className=`employee-account-actions`;
 const button=document.createElement(`button`);button.type=`button`;button.id=`change-own-password`;button.textContent=`Change password`;
 header.insertBefore(actions,signout);actions.append(button,signout);
 const dialog=document.createElement(`dialog`);dialog.className=`employee-password-dialog`;dialog.setAttribute(`aria-labelledby`,`employee-password-title`);
 dialog.innerHTML=`<form class="employee-password-form"><div class="ep-kicker">ACCOUNT / SECURITY</div><h2 id="employee-password-title">Change password</h2><p>Choose a new password for your signed-in account. You do not need to enter your old password here.</p><label>New password<input name="next" type="password" autocomplete="new-password" minlength="6" maxlength="64" required></label><label>Confirm new password<input name="confirm" type="password" autocomplete="new-password" minlength="6" maxlength="64" required></label><label class="ep-show"><input type="checkbox" name="show"> Show passwords</label><p role="status" aria-live="polite" class="ep-status"></p><div class="ep-actions"><button type="button" class="ep-cancel">Cancel</button><button type="submit" class="ep-save">Save password</button></div></form>`;
 document.body.append(dialog);
 const form=dialog.querySelector(`form`),next=form.elements.next,again=form.elements.confirm,show=form.elements.show,save=form.querySelector(`.ep-save`),cancel=form.querySelector(`.ep-cancel`),status=form.querySelector(`.ep-status`);let busy=false;
 const clear=()=>{form.reset();next.type=again.type=`password`;status.textContent=``;};
 button.onclick=()=>{if(busy)return;clear();dialog.showModal();next.focus();};
 cancel.onclick=()=>{if(!busy)dialog.close();};
 show.onchange=()=>{next.type=again.type=show.checked?`text`:`password`;};
 dialog.addEventListener(`cancel`,e=>{if(busy)e.preventDefault();});
 dialog.addEventListener(`close`,()=>{clear();});
 form.addEventListener(`submit`,async e=>{
  e.preventDefault();if(busy)return;
  if(next.value!==again.value){status.textContent=`Passwords do not match.`;return;}
  if(!/^[\x21-\x7e]{6,64}$/.test(next.value)){status.textContent=`Use 6–64 characters without spaces.`;return;}
  busy=true;save.disabled=cancel.disabled=next.disabled=again.disabled=show.disabled=true;save.textContent=`Saving…`;status.textContent=``;
  let changed=false;
  try{await changeOwnPassword(next.value);changed=true;clear();dialog.close();await premiumAlert(`Password changed. Please sign in with your new password.`,{title:`Password updated`,tone:`success`,accept:`Sign in again`});await logout();}
  catch(err){next.value=again.value=``;if(changed){await premiumAlert(`Password changed. Sign out and sign in again with your new password.`,{title:`Password updated`,tone:`success`});return;}if(err?.code===`auth/requires-recent-login`){status.textContent=`For security, Firebase requires a recent sign-in. Sign out and sign in again, then change your password.`;}else if(err?.code===`auth/weak-password`||err?.code===`auth/password-does-not-meet-requirements`){status.textContent=`The password does not meet Firebase's password policy.`;}else{status.textContent=`Could not change password. Check your connection and session, then try again.`;}}
  finally{busy=false;save.disabled=cancel.disabled=next.disabled=again.disabled=show.disabled=false;save.textContent=`Save password`;}
 });
}
