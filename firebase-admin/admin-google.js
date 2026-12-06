// Google is a second sign-in method for the existing admin UID, never a role grant.
export function adminGoogle({auth,adminUid,makeProvider,signInWithPopup,linkWithPopup,signOut}){
 const linked=user=>user?.uid===adminUid&&user.providerData.some(p=>p.providerId==="google.com");
 return {
  linked,
  async signIn(){
   const {user}=await signInWithPopup(auth,makeProvider());
   if(user.uid!==adminUid){
    if(auth.currentUser?.uid===user.uid)await signOut(auth);
    throw new Error("This Google account is not linked to the administrator.");
   }
   if(!linked(user))throw new Error("The administrator’s Google sign-in could not be verified.");
   return user;
  },
  async link(){
   const user=auth.currentUser;
   if(user?.uid!==adminUid)throw new Error("Sign in to the existing administrator account first.");
   if(linked(user))return user;
   const result=await linkWithPopup(user,makeProvider());
   if(result.user?.uid!==adminUid||!linked(result.user))throw new Error("Administrator account link could not be verified.");
   return result.user;
  }
 };
}
export const googleAdminError=e=>({
 "auth/operation-not-allowed":"Google sign-in is not enabled in Firebase Authentication yet. Password recovery is still available.",
 "auth/unauthorized-domain":"This site is not enabled under Firebase Authentication → Authorized domains.",
 "auth/popup-blocked":"Allow the Google sign-in window in this browser, then try again.",
 "auth/popup-closed-by-user":"Google sign-in was cancelled.",
 "auth/credential-already-in-use":"That Google account is already linked to a different Firebase user. No administrator link was made.",
 "auth/account-exists-with-different-credential":"Sign in with the administrator password once, then select Link Google account.",
 "auth/requires-recent-login":"Sign out and sign in with the administrator password again before linking Google."
})[e?.code]||(e?.code?"Google authorization could not be completed. Try again or use password recovery.":e?.message||"Google authorization failed.");
