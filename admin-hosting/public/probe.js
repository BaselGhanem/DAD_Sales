(function probe(){
  "use strict";
  const ORIGIN=`https://dad-sales-50d3a.web.app`,PROJECT=`dad-sales-50d3a`,SCOPE=`https://www.googleapis.com/auth/identitytoolkit`,UID=`dad-mr001`;
  const $=id=>document.getElementById(id),btn=$(`connect`),status=$(`status`);
  function say(message,state=``){status.textContent=message;status.dataset.state=state;}
  if(location.origin!==ORIGIN||window.top!==window.self){say(`Authorization disabled outside the isolated Firebase Hosting origin.`,`error`);return;}
  let busy=false;
  async function lookup(token){
    const response=await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`,{method:`POST`,headers:{Authorization:`Bearer ${token}`,"Content-Type":`application/json`},body:JSON.stringify({localId:[UID]}),cache:`no-store`,credentials:`omit`,redirect:`error`,signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error(`Lookup rejected (HTTP ${response.status}). Check Google account IAM permissions, consent and API access.`);
    const data=await response.json(),u=data.users?.[0];
    if(data.users?.length!==1||u.localId!==UID||u.email!==`mr001@dad-sales.invalid`)throw Error(`Account identity did not match. Stop and review the project.`);
    return {disabled:u.disabled===true};
  }
  $(`test-form`).addEventListener(`submit`,e=>{
    e.preventDefault();if(busy)return;
    const id=$(`client`).value.trim();
    if(!/^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(id)){say(`Enter the public OAuth web client ID, not a secret or access token.`,`error`);return;}
    if(!window.google?.accounts?.oauth2){say(`Google authorization library unavailable. Refresh and retry.`,`error`);return;}
    busy=true;btn.disabled=true;say(`Waiting for Google authorization…`);
    const done=()=>{busy=false;btn.disabled=false;};
    try{
      const client=google.accounts.oauth2.initTokenClient({client_id:id,scope:SCOPE,include_granted_scopes:false,callback:async response=>{
        let token=response?.access_token;
        try{
          if(response?.error||!token||!google.accounts.oauth2.hasGrantedAllScopes(response,SCOPE))throw Error(`Google authorization was denied or incomplete.`);
          say(`Checking Firebase Authentication (read only)…`);
          const account=await lookup(token);
          say(`[PASS] OAuth authorization\n[PASS] Firebase Authentication lookup\n[PASS] Project and account identity matched\nAuth account disabled: ${account.disabled?`yes`:`no`}\nNo account state or sales data changed.`,`pass`);
        }catch(err){say(err.message||`Verification failed.`,`error`);}
        finally{token=null;if(response)delete response.access_token;done();}
      },error_callback:()=>{say(`Google popup closed or unavailable. Try again.`,`error`);done();}});
      client.requestAccessToken({prompt:`select_account`});
    }catch{say(`Could not open Google authorization. Check the OAuth client configuration.`,`error`);done();}
  });
  btn.disabled=false;say(`Ready. Enter the web client ID created for this isolated origin.`);
})();
