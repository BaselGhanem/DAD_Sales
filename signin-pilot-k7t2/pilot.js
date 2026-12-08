"use strict";
const button=document.getElementById("sign-in");
const status=document.getElementById("status");
const tenant="8b60244b-1bdd-498a-8867-9c72a4d971a0";
const client="f7669058-8b60-44b3-816d-7815faabc1d3";
const redirect="https://baselghanem.github.io/DAD_Sales/signin-pilot-k7t2/";
function failure(error){
 const message=String(error?.errorMessage||error?.message||"");
 const diagnostic=message.match(/AADSTS\d{5,9}/)?.[0]||"";
 const approval=/AADSTS(?:65001|65004|90094|900941)\b|need admin approval/i.test(message);
 status.textContent=(approval?"Microsoft did not grant consent. Review the organization’s access policy.":"Microsoft sign-in did not complete.")+(diagnostic?" ("+diagnostic+")":/^[a-z0-9_]{3,60}$/.test(error?.errorCode||"")?" ("+error.errorCode+")":"");
 button.disabled=false;
}
(async()=>{
 if(!window.msal){status.textContent="The sign-in library could not load.";return;}
 const app=new window.msal.PublicClientApplication({
  auth:{clientId:client,authority:"https://login.microsoftonline.com/"+tenant,redirectUri:redirect,navigateToLoginRequestUrl:false,OIDCOptions:{defaultScopes:["openid","profile"]}},
  cache:{cacheLocation:"sessionStorage"}
 });
 await app.initialize();
 button.addEventListener("click",()=>{button.disabled=true;status.textContent="Opening Microsoft…";app.loginRedirect({scopes:["openid","profile"]}).catch(failure);});
 const result=await app.handleRedirectPromise();
 if(result){
  const claims=result.idTokenClaims;
  await app.clearCache();
  if(!claims||claims.tid!==tenant||claims.aud!==client||!result.account?.username)throw Error("Unexpected work account or audience.");
  status.textContent="Microsoft sign-in verified for "+result.account.username+". No sales data accessed.";
  return;
 }
 button.disabled=false;status.textContent="Ready. Use your work account.";
})().catch(failure);
