(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cfg = window.CALLASSIST_CONFIG || {};
  const gate = $('caGate'), workspace = $('caWorkspace'), form = $('caAuthForm');
  const email = $('caAuthEmail'), password = $('caAuthPassword'), confirm = $('caAuthConfirm'), name = $('caAuthName');
  const submit = $('caAuthSubmit'), notice = $('caAuthNotice');
  let mode='boot', client=null, approved=false, approvedUserId=null, checkSeq=0, eventSeq=0, busy=false, currentSession=null;
  const HOUR=60*60*1000;
  const IDLE_TIMEOUT_MS=9*HOUR;
  const MAX_SESSION_MS=0; // 0 = no fixed limit; activity renews the idle timer.
  let sessionStartedAt=0,lastActivityAt=0;
  function expiryReason(now=Date.now()){
    if(!approved)return '';
    if(now<sessionStartedAt || now<lastActivityAt)return 'Session expired. Sign in again.';
    if(MAX_SESSION_MS>0&&now-sessionStartedAt>=MAX_SESSION_MS)return 'Your session has ended. Sign in again.';
    if(now-lastActivityAt>=IDLE_TIMEOUT_MS)return 'Signed out due to inactivity. Please sign in again.';
    return '';
  }
  function expireIfNeeded(){
    const reason=expiryReason();
    if(!reason)return false;
    void logout(reason);
    return true;
  }
  function noteActivity(event){
    if(!event.isTrusted||!approved||document.hidden)return;
    if(expireIfNeeded())return;
    lastActivityAt=Date.now();
  }
  function clearLegacyAuth(){
    // Discard previously persisted tokens when upgrading to memory-only auth.
    for(const storageName of ['sessionStorage','localStorage']){
      try{
        const store=window[storageName];
        store.removeItem('callassist-auth-v1');
        store.removeItem('callassist-auth-v1-code-verifier');
      }catch(_){}
    }
  }
  let recovery = new URL(window.location.href).searchParams.get('recovery') === '1' ||
    new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery';
  const redirect = new URL(window.location.href); redirect.hash=''; redirect.search='';
  const resetRedirect = new URL(redirect.href); resetRedirect.searchParams.set('recovery','1');
  function message(text='',kind='') {notice.textContent=text; notice.dataset.kind=kind;}
  function setBusy(value) {
    busy=value; submit.disabled=value; $('caAuthAlt').disabled=value; $('caForgot').disabled=value;
    $('caRecheck').disabled=value; $('caGateLogout').disabled=value; $('caLogout').disabled=value;
  }
  function scrubInputs() {password.value='';confirm.value='';}
  function hideWorkspace(clear=true) {
    const wasApproved=approved;
    approved=false;approvedUserId=null;sessionStartedAt=0;lastActivityAt=0;workspace.hidden=true;gate.hidden=false;
    if(wasApproved || clear) {
      try { if(typeof window.cfStopForAccount==='function')window.cfStopForAccount(); } catch (_) {}
      try { $('reset').click(); } catch (_) {}
      $('caIdentity').textContent='';
    }
  }
  function layout(next, text='', kind='') {
    mode=next; gate.hidden=false; workspace.hidden=true;
    const formMode=['login','signup','forgot','recovery'].includes(next);
    form.hidden=!formMode; $('caAuthLinks').hidden=!(formMode||next==='checkemail'||next==='checkreset');
    $('caPendingActions').hidden=!['pending','disabled','checkerror'].includes(next);
    $('caRecheck').hidden=next==='disabled';
    const showName=next==='signup', showEmail=next!=='recovery', showPw=next!=='forgot', showConfirm=next==='signup'||next==='recovery';
    $('caNameRow').hidden=!showName; name.required=showName; name.disabled=!showName;
    $('caEmailRow').hidden=!showEmail; email.required=showEmail; email.disabled=!showEmail;
    $('caPasswordRow').hidden=!showPw; password.required=showPw; password.disabled=!showPw;
    $('caConfirmRow').hidden=!showConfirm; confirm.required=showConfirm; confirm.disabled=!showConfirm;
    password.autocomplete=showConfirm?'new-password':'current-password';
    $('caForgot').hidden=next!=='login';
    $('caAuthAlt').hidden=next==='recovery';
    $('caAuthAlt').textContent=next==='login'?'Create an account':'Back to sign in';
    const views={
      boot:['Checking your account','Connecting to the account service...', ''],
      login:['Sign in','','Sign in'],
      signup:['Create your account','Verify your email to access CallAssist.','Create account'],
      checkemail:['Please check your email','Open your inbox and click the confirmation link to verify your account. You can then return to CallAssist and sign in.',''],
      checkreset:['Please check your email','Open the password reset link in your inbox to choose a new password.',''],
      forgot:['Reset password','Enter your account email to request a reset link.','Send reset link'],
      recovery:['Set a new password','Choose a new password for your CallAssist account.','Update password'],
      pending:['Account verification pending','Your email is verified, but your profile has not synced. Check your account again.',''],
      disabled:['Account disabled','Contact your administrator if you believe this is a mistake.',''],
      checkerror:['Account verification unavailable','Refresh your account status or sign out and sign in again.',''],
      config:['Setup required','Configure your Supabase project and secured Apps Script endpoint.','']
    };
    const v=views[next]||views.login;
    $('caAuthTitle').textContent=v[0];$('caAuthSubtitle').textContent=v[1];submit.textContent=v[2];
    message(text,kind);
  }
  function configValid() {
    return /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(String(cfg.SUPABASE_URL||'')) &&
      /^sb_publishable_[A-Za-z0-9_-]+$/.test(String(cfg.SUPABASE_PUBLISHABLE_KEY||'')) &&
      !String(cfg.SUPABASE_PUBLISHABLE_KEY).includes('REPLACE_') &&
      /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(String(cfg.API_URL||'')) &&
      !String(cfg.API_URL).includes('REPLACE_');
  }
  function clearRecoveryURL() {
    if(new URL(window.location.href).searchParams.has('recovery') || window.location.hash) {
      try { window.history.replaceState(null,'',redirect.pathname); } catch (_) {}
    }
  }
  async function checkSession(session) {
    if(expireIfNeeded())return;
    const id=++checkSeq; currentSession=session;
    if(!session || !session.access_token) {
      hideWorkspace(); recovery=false; clearRecoveryURL(); layout('login'); return;
    }
    if(recovery) {
      hideWorkspace(false); layout('recovery'); return;
    }
    try {
      const {data:u,error:ue}=await client.auth.getUser(session.access_token);
      if(id!==checkSeq)return;
      if(ue || !u?.user?.email_confirmed_at) {
        hideWorkspace();layout('checkerror','Sign in again with a verified email.','error');return;
      }
      const {data:profile,error:pe}=await client.from('profiles')
        .select('id,display_name,role,status').eq('id',u.user.id).maybeSingle();
      if(id!==checkSeq)return;
      if(pe || !profile) {
        hideWorkspace();layout('checkerror','Could not read your account profile. Confirm migration 001 was applied.','error');return;
      }
      if(profile.status!=='approved' || !['agent','admin'].includes(profile.role)) {
        hideWorkspace();layout(profile.status==='disabled'?'disabled':'pending');return;
      }
      if(expireIfNeeded())return;
      if(approvedUserId && approvedUserId!==u.user.id)hideWorkspace();
      // Token refresh, focus changes, and profile checks never renew the idle timer.
      if(!approved){sessionStartedAt=Date.now();lastActivityAt=sessionStartedAt;}
      approved=true;approvedUserId=u.user.id;mode='workspace';gate.hidden=true;workspace.hidden=false;
      $('caIdentity').textContent=(profile.display_name||'Agent')+' · '+(profile.role==='admin'?'Admin':'Agent');
      $('caIdentity').title=profile.display_name||'Agent';
      if(typeof window.cfSetAgent==='function')window.cfSetAgent(profile.display_name||'Agent');
      clearRecoveryURL();scrubInputs();
    }catch(_) {
      if(id!==checkSeq)return; hideWorkspace();layout('checkerror','Unable to verify your account. Please try again.','error');
    }
  }
  async function refresh() {
    if(!client || busy || recovery || expireIfNeeded())return;
    const seq=checkSeq;
    try {
      const {data,error}=await client.auth.getSession();
      if(seq!==checkSeq||busy)return;
      if(error)throw error;
      await checkSession(data.session);
    }catch(_){if(seq===checkSeq&&!busy){hideWorkspace();layout('checkerror','Could not verify account session.','error');}}
  }
  async function logout(reason='Signed out.') {
    if(typeof reason!=='string')reason='Signed out.';
    if(!client || busy)return;
    setBusy(true); ++checkSeq; ++eventSeq; hideWorkspace();currentSession=null;recovery=false;
    layout('login',reason,'success');
    let deadline;
    try {
      const {error}=await Promise.race([client.auth.signOut({scope:'local'}),new Promise((_,reject)=>{deadline=setTimeout(()=>reject(new Error('Sign-out timeout')),8000);})]);
      if(error)throw error;
      scrubInputs();email.value='';name.value='';clearRecoveryURL();layout('login',reason,'success');
    }catch(_) {
      // Fail closed if the remote sign-out request was interrupted.
      // Reloading destroys this page's in-memory auth client as well.
      clearLegacyAuth();
      window.location.replace(redirect.href);
    }finally{clearTimeout(deadline);setBusy(false);}
  }
  window.CallAssistAuth=Object.freeze({
    isApproved:()=>approved&&!expireIfNeeded(),
    async getAccessToken(){
      if(!approved || !client || expireIfNeeded())throw new Error('Sign in to continue.');
      const {data,error}=await client.auth.getSession();
      if(error || !data.session?.access_token || data.session.user?.id!==approvedUserId || !approved || expireIfNeeded())throw new Error('Session unavailable. Sign in again.');
      return data.session.access_token;
    }
  });
  $('caAuthAlt').onclick=()=>{scrubInputs();layout(mode==='login'?'signup':'login');};
  $('caForgot').onclick=()=>{scrubInputs();layout('forgot');};
  $('caRecheck').onclick=()=>refresh();
  $('caGateLogout').onclick=logout;
  $('caLogout').onclick=logout;
  form.addEventListener('submit', async ev=>{
    ev.preventDefault();if(!client || busy)return;
    const operation=mode; const em=email.value.trim(); const pw=password.value;
    if((operation==='signup'||operation==='recovery')&&pw!==confirm.value){message('Passwords do not match.','error');return;}
    if(operation==='signup'&&!name.value.trim()){message('Enter your full name.','error');return;}
    setBusy(true);message('');
    try{
      if(operation==='login'){
        const {data,error}=await client.auth.signInWithPassword({email:em,password:pw});
        if(error)throw new Error('Unable to sign in. Check your email, password and email verification.');
        await checkSession(data.session);
      }else if(operation==='signup'){
        const {data,error}=await client.auth.signUp({email:em,password:pw,options:{emailRedirectTo:redirect.href,data:{display_name:name.value.trim()}}});
        if(error)throw new Error('Registration could not be completed. Check the email and password or contact your administrator.');
        scrubInputs();
        if(data.session)await checkSession(data.session);
        else layout('checkemail','If the address is eligible, check '+em+' for the verification email, including your spam folder.','success');
      }else if(operation==='forgot'){
        const {error}=await client.auth.resetPasswordForEmail(em,{redirectTo:resetRedirect.href});
        if(error)throw new Error('The reset request could not be completed. Try again later.');
        layout('checkreset','If the account exists, check '+em+' for the reset email, including your spam folder.','success');
      }else if(operation==='recovery'){
        if(!currentSession)throw new Error('Open a valid password reset link first.');
        const {error}=await client.auth.updateUser({password:pw});
        if(error)throw new Error('Unable to update the password. Request a new reset link if needed.');
        recovery=false;clearRecoveryURL();scrubInputs();
        // Keep the workspace locked until the user signs in with the new password.
        ++checkSeq; ++eventSeq; hideWorkspace();currentSession=null;
        const {error:signoutError}=await client.auth.signOut({scope:'local'});
        if(signoutError){clearLegacyAuth();window.location.replace(redirect.href);return;}
        layout('login','Password updated. Sign in using your new password.','success');
      }
    }catch(err){message(err.message||'The account request failed.','error');}
    finally{scrubInputs();setBusy(false);}
  });
  if(!configValid()){layout('config','Set the three public configuration values in config.js. No secret keys belong in GitHub.','error');return;}
  if(!window.supabase || typeof window.supabase.createClient!=='function'){
    layout('config','The Supabase browser library did not load. Ask IT about an approved same-origin copy or CDN access.','error');return;
  }
  try{
    // Memory-only: an actual browser restart or page reload cannot restore
    // the old tokens, even when the browser restores its tabs.
    clearLegacyAuth();
    client=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY,{
      auth:{persistSession:false,storageKey:'callassist-auth-v2',autoRefreshToken:true,detectSessionInUrl:true,flowType:'implicit'}
    });
    client.auth.onAuthStateChange((event,session)=>{
      const eventId=++eventSeq;
      if(event==='PASSWORD_RECOVERY')recovery=true;
      if(event==='SIGNED_OUT'){++checkSeq;currentSession=null;hideWorkspace();if(!busy){recovery=false;layout('login');}return;}
      // Do not await SDK calls inside its auth-event lock.
      if(event==='INITIAL_SESSION' || event==='SIGNED_IN' || event==='TOKEN_REFRESHED' || event==='PASSWORD_RECOVERY'){
        setTimeout(()=>{if(eventId===eventSeq&&(!busy || event==='PASSWORD_RECOVERY'))checkSession(session);},0);
      }
    });
    // A separate check gives a legible failure if initialization does not produce a session event.
    setTimeout(()=>{if(mode==='boot'&&!busy)refresh();},1500);
    // Use wall-clock timestamps so sleep and suspended browser timers are
    // accounted for when the page resumes. Genuine in-app interaction only.
    for(const type of ['pointerdown','pointermove','keydown','input','wheel','touchstart']){
      document.addEventListener(type,noteActivity,{capture:true,passive:true});
    }
    setInterval(()=>{if(approved)expireIfNeeded();},15000);
    setInterval(()=>{if(approved&&!busy&&!expireIfNeeded())refresh();},60000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden&&approved&&!busy&&!expireIfNeeded())refresh();});
    window.addEventListener('focus',()=>{if(approved)expireIfNeeded();});
    window.addEventListener('pagehide',()=>{
      // Browser shutdown / tab closure / reload. A network sign-out request
      // is best effort; local credentials are never persisted.
      if(client&&(approved||currentSession)&&!busy)void logout('Session ended. Sign in again.');
    });
    window.addEventListener('pageshow',event=>{
      // A restored back-forward cache may retain old JS memory.
      if(event.persisted){clearLegacyAuth();window.location.replace(redirect.href);}
      else if(approved)expireIfNeeded();
    });
  }catch(_){layout('config','Unable to initialize the account service. Check project configuration and browser permissions.','error');}
})();
