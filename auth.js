(() => {
  'use strict';
  const $ = CA.$, cfg = CA.cfg;
  const gate = $('caGate'), app = $('caApp'), form = $('caAuthForm');
  const email = $('caAuthEmail'), password = $('caAuthPassword'), confirm = $('caAuthConfirm'), nameI = $('caAuthName'), userI = $('caAuthUser');
  const submit = $('caAuthSubmit'), notice = $('caAuthNotice');
  let mode = 'boot', client = null, approved = false, approvedUserId = null, checkSeq = 0, eventSeq = 0, busy = false, currentSession = null;
  const IDLE = 9 * 3600000, UN = /^[a-z0-9._-]{3,30}$/;
  let startedAt = 0, lastAct = 0;

  // idle timeout: wall-clock, only real user actions renew it
  const expiry = (now = Date.now()) => !approved ? '' : (now < startedAt || now < lastAct) ? 'Session expired. Sign in again.' : (now - lastAct >= IDLE) ? 'Signed out due to inactivity. Please sign in again.' : '';
  const expireIfNeeded = () => { const r = expiry(); if (!r) return false; void logout(r); return true; };
  const noteActivity = e => { if (!e.isTrusted || !approved || document.hidden) return; if (expireIfNeeded()) return; lastAct = Date.now(); };

  let recovery = new URL(location.href).searchParams.get('recovery') === '1' || new URLSearchParams(location.hash.slice(1)).get('type') === 'recovery';
  const redirect = new URL(location.href); redirect.hash = ''; redirect.search = '';
  const resetRedirect = new URL(redirect.href); resetRedirect.searchParams.set('recovery', '1');
  const message = (t = '', k = '') => { notice.textContent = t; notice.dataset.kind = k; };
  const scrub = () => { password.value = ''; confirm.value = ''; };
  function setBusy(v) { busy = v; submit.disabled = v; for (const id of ['caAuthAlt', 'caForgot', 'caRecheck', 'caGateLogout', 'caLogout']) $(id).disabled = v; }
  function hideApp(clear = true) {
    const was = approved; approved = false; approvedUserId = null; startedAt = lastAct = 0; app.hidden = true; gate.hidden = false;
    if (was) { CA.user = null; CA.emit('logout'); }
    if (was || clear) $('caIdentity').textContent = '';
  }
  const VIEWS = {
    boot: ['Checking your account', 'Connecting to the account service...', ''],
    login: ['Sign in', '', 'Sign in'],
    signup: ['Create your account', 'Choose a username to sign in with. Verify your email to access CallAssist.', 'Create account'],
    checkemail: ['Please check your email', 'Open your inbox and click the confirmation link, then return here and sign in.', ''],
    checkreset: ['Please check your email', 'Open the password reset link in your inbox to choose a new password.', ''],
    forgot: ['Reset password', 'Enter your account email to request a reset link.', 'Send reset link'],
    recovery: ['Set a new password', 'Choose a new password for your CallAssist account.', 'Update password'],
    username: ['Choose your username', 'Use it to sign in from now on. 3-30 characters: letters, numbers, dots, dashes or underscores.', 'Save username'],
    pending: ['Account verification pending', 'Your email is verified, but your account is not approved yet. Ask your administrator, then check again.', ''],
    disabled: ['Account disabled', 'Contact your administrator if you believe this is a mistake.', ''],
    checkerror: ['Account verification unavailable', 'Refresh your account status or sign out and sign in again.', ''],
    config: ['Setup required', 'Set the Supabase and Apps Script values in config.js.', '']
  };
  function layout(next, text = '', kind = '') {
    mode = next; gate.hidden = false; app.hidden = true;
    const formMode = ['login', 'signup', 'forgot', 'recovery', 'username'].includes(next);
    form.hidden = !formMode;
    $('caAuthLinks').hidden = !['login', 'signup', 'forgot', 'recovery', 'checkemail', 'checkreset'].includes(next);
    $('caPendingActions').hidden = !['pending', 'disabled', 'checkerror', 'username'].includes(next);
    $('caRecheck').hidden = ['disabled', 'username'].includes(next);
    const rows = {caNameRow: [nameI, next === 'signup'], caUserRow: [userI, next === 'signup' || next === 'username'], caEmailRow: [email, !['recovery', 'username'].includes(next)], caPasswordRow: [password, !['forgot', 'username'].includes(next)], caConfirmRow: [confirm, next === 'signup' || next === 'recovery']};
    for (const [id, [input, show]] of Object.entries(rows)) { $(id).hidden = !show; input.required = show && input !== nameI; input.disabled = !show; }
    nameI.required = next === 'signup';
    $('caEmailLbl').textContent = next === 'login' ? 'Email or username' : 'Email address';
    email.type = next === 'login' ? 'text' : 'email';
    password.autocomplete = (next === 'signup' || next === 'recovery') ? 'new-password' : 'current-password';
    $('caForgot').hidden = next !== 'login';
    $('caAuthAlt').hidden = next === 'recovery'; $('caAuthAlt').textContent = next === 'login' ? 'Create an account' : 'Back to sign in';
    const v = VIEWS[next] || VIEWS.login; $('caAuthTitle').textContent = v[0]; $('caAuthSubtitle').textContent = v[1]; submit.textContent = v[2];
    message(text, kind);
  }
  const configValid = () => /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(String(cfg.SUPABASE_URL || '')) && /^sb_publishable_[A-Za-z0-9_-]+$/.test(String(cfg.SUPABASE_PUBLISHABLE_KEY || '')) && !String(cfg.SUPABASE_PUBLISHABLE_KEY).includes('REPLACE_') && /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(String(cfg.API_URL || '')) && !String(cfg.API_URL).includes('REPLACE_');
  function clearRecoveryURL() { if (new URL(location.href).searchParams.has('recovery') || location.hash) { try { history.replaceState(null, '', redirect.pathname); } catch (_) {} } }

  async function checkSession(session) {
    if (expireIfNeeded()) return;
    const id = ++checkSeq; currentSession = session;
    if (!session || !session.access_token) { hideApp(); recovery = false; clearRecoveryURL(); layout('login'); return; }
    if (recovery) { hideApp(false); layout('recovery'); return; }
    try {
      const {data: u, error: ue} = await client.auth.getUser(session.access_token); if (id !== checkSeq) return;
      if (ue || !u || !u.user || !u.user.email_confirmed_at) { hideApp(); layout('checkerror', 'Sign in again with a verified email.', 'error'); return; }
      const {data: p, error: pe} = await client.from('profiles').select('id,display_name,role,status,username').eq('id', u.user.id).maybeSingle(); if (id !== checkSeq) return;
      if (pe || !p) { hideApp(); layout('checkerror', 'Could not read your profile. Run the Supabase SQL step from the guide.', 'error'); return; }
      if (p.status !== 'approved' || !['agent', 'admin'].includes(p.role)) { hideApp(); layout(p.status === 'disabled' ? 'disabled' : 'pending'); return; }
      if (!p.username) {                       // existing users must create a username once
        const want = String((u.user.user_metadata || {}).username || '').toLowerCase();
        if (UN.test(want)) { const {error} = await client.rpc('set_username', {p_username: want}); if (!error) p.username = want; }
        if (id !== checkSeq) return;
        if (!p.username) { hideApp(false); layout('username'); return; }
      }
      if (expireIfNeeded()) return;
      if (approvedUserId && approvedUserId !== u.user.id) hideApp();
      const first = !approved;
      if (first) { startedAt = Date.now(); lastAct = startedAt; }
      approved = true; approvedUserId = u.user.id; mode = 'app'; gate.hidden = true; app.hidden = false;
      CA.user = {id: u.user.id, email: u.user.email, display_name: p.display_name || 'Agent', username: p.username, role: p.role};
      $('caIdentity').textContent = CA.user.display_name + ' (' + p.username + ') · ' + (p.role === 'admin' ? 'Admin' : 'Agent');
      clearRecoveryURL(); scrub();
      if (first) CA.emit('login', CA.user);
    } catch (_) { if (id === checkSeq) { hideApp(); layout('checkerror', 'Unable to verify your account. Please try again.', 'error'); } }
  }
  async function refresh() {
    if (!client || busy || recovery || expireIfNeeded()) return;
    const seq = checkSeq;
    try { const {data, error} = await client.auth.getSession(); if (seq !== checkSeq || busy) return; if (error) throw error; await checkSession(data.session); }
    catch (_) { if (seq === checkSeq && !busy) { hideApp(); layout('checkerror', 'Could not verify account session.', 'error'); } }
  }
  async function logout(reason = 'Signed out.') {
    if (typeof reason !== 'string') reason = 'Signed out.';
    if (!client || busy) return;
    setBusy(true); ++checkSeq; ++eventSeq; hideApp(); currentSession = null; recovery = false; layout('login', reason, 'success');
    let dl;
    try {
      const {error} = await Promise.race([client.auth.signOut({scope: 'local'}), new Promise((_, rej) => { dl = setTimeout(() => rej(new Error('timeout')), 8000); })]);
      if (error) throw error;
      scrub(); email.value = ''; nameI.value = ''; userI.value = ''; clearRecoveryURL(); layout('login', reason, 'success');
    } catch (_) { try { sessionStorage.removeItem('callassist-auth-v3'); } catch (__) {} location.replace(redirect.href); }
    finally { clearTimeout(dl); setBusy(false); }
  }
  window.CallAssistAuth = Object.freeze({
    isApproved: () => approved && !expireIfNeeded(),
    async getAccessToken() {
      if (!approved || !client || expireIfNeeded()) throw new Error('Sign in to continue.');
      const {data, error} = await client.auth.getSession();
      if (error || !data.session || !data.session.access_token || (data.session.user && data.session.user.id !== approvedUserId) || !approved || expireIfNeeded()) throw new Error('Session unavailable. Sign in again.');
      return data.session.access_token;
    }
  });

  $('caAuthAlt').onclick = () => { scrub(); layout(mode === 'login' ? 'signup' : 'login'); };
  $('caForgot').onclick = () => { scrub(); layout('forgot'); };
  $('caRecheck').onclick = () => refresh();
  $('caGateLogout').onclick = () => logout();
  $('caLogout').onclick = () => logout();
  form.addEventListener('submit', async ev => {
    ev.preventDefault(); if (!client || busy) return;
    const op = mode, em = email.value.trim(), pw = password.value;
    if ((op === 'signup' || op === 'recovery') && pw !== confirm.value) { message('Passwords do not match.', 'error'); return; }
    if (op === 'signup' && !nameI.value.trim()) { message('Enter your full name.', 'error'); return; }
    const un = userI.value.trim().toLowerCase();
    if ((op === 'signup' || op === 'username') && !UN.test(un)) { message('Username must be 3-30 characters: letters, numbers, dots, dashes or underscores.', 'error'); return; }
    setBusy(true); message('');
    try {
      if (op === 'login') {
        let session;
        if (em.includes('@')) {
          const {data, error} = await client.auth.signInWithPassword({email: em, password: pw});
          if (error) throw new Error('Unable to sign in. Check your email or username, password and email verification.');
          session = data.session;
        } else {
          const r = await fetch(cfg.SUPABASE_URL + '/functions/v1/username-login', {method: 'POST', headers: {'Content-Type': 'application/json', apikey: cfg.SUPABASE_PUBLISHABLE_KEY}, body: JSON.stringify({username: em.toLowerCase(), password: pw}), credentials: 'omit'});
          const j = await r.json().catch(() => ({}));
          if (!r.ok || !j.access_token) throw new Error('Unable to sign in. Check your email or username, password and email verification.');
          const {data, error} = await client.auth.setSession({access_token: j.access_token, refresh_token: j.refresh_token});
          if (error) throw new Error('Unable to sign in. Try again.');
          session = data.session;
        }
        await checkSession(session);
      } else if (op === 'signup') {
        const {data: ok, error: ae} = await client.rpc('username_available', {p_username: un});
        if (ae || !ok) throw new Error('That username is not available. Try another.');
        const {data, error} = await client.auth.signUp({email: em, password: pw, options: {emailRedirectTo: redirect.href, data: {display_name: nameI.value.trim(), username: un}}});
        if (error) throw new Error('Registration could not be completed. Check the email and password or contact your administrator.');
        scrub();
        if (data.session) await checkSession(data.session);
        else layout('checkemail', 'If the address is eligible, check ' + em + ' for the verification email, including your spam folder.', 'success');
      } else if (op === 'forgot') {
        const {error} = await client.auth.resetPasswordForEmail(em, {redirectTo: resetRedirect.href});
        if (error) throw new Error('The reset request could not be completed. Try again later.');
        layout('checkreset', 'If the account exists, check ' + em + ' for the reset email, including your spam folder.', 'success');
      } else if (op === 'recovery') {
        if (!currentSession) throw new Error('Open a valid password reset link first.');
        const {error} = await client.auth.updateUser({password: pw});
        if (error) throw new Error('Unable to update the password. Request a new reset link if needed.');
        recovery = false; clearRecoveryURL(); scrub(); ++checkSeq; ++eventSeq; hideApp(); currentSession = null;
        const {error: so} = await client.auth.signOut({scope: 'local'});
        if (so) { location.replace(redirect.href); return; }
        layout('login', 'Password updated. Sign in using your new password.', 'success');
      } else if (op === 'username') {
        const {error} = await client.rpc('set_username', {p_username: un});
        if (error) throw new Error('That username is not available. Try another.');
        const {data} = await client.auth.getSession(); busy = false; await checkSession(data.session);
      }
    } catch (err) { message(err.message || 'The account request failed.', 'error'); }
    finally { scrub(); setBusy(false); }
  });

  if (!configValid()) { layout('config', 'Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and API_URL in config.js. No secret keys belong in GitHub.', 'error'); return; }
  if (!window.supabase || typeof window.supabase.createClient !== 'function') { layout('config', 'The Supabase library did not load. Ask IT about CDN access.', 'error'); return; }
  try {
    // The session lives in sessionStorage: it survives a refresh of this tab and disappears when the tab/browser is closed.
    client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY, {auth: {persistSession: true, storage: window.sessionStorage, storageKey: 'callassist-auth-v3', autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit'}});
    client.auth.onAuthStateChange((event, session) => {
      const eid = ++eventSeq;
      if (event === 'PASSWORD_RECOVERY') recovery = true;
      if (event === 'SIGNED_OUT') { ++checkSeq; currentSession = null; hideApp(); if (!busy) { recovery = false; layout('login'); } return; }
      if (['INITIAL_SESSION', 'SIGNED_IN', 'TOKEN_REFRESHED', 'PASSWORD_RECOVERY'].includes(event)) setTimeout(() => { if (eid === eventSeq && (!busy || event === 'PASSWORD_RECOVERY')) checkSession(session); }, 0);
    });
    setTimeout(() => { if (mode === 'boot' && !busy) refresh(); }, 1500);
    for (const t of ['pointerdown', 'pointermove', 'keydown', 'input', 'wheel', 'touchstart']) document.addEventListener(t, noteActivity, {capture: true, passive: true});
    setInterval(() => { if (approved) expireIfNeeded(); }, 15000);
    setInterval(() => { if (approved && !busy && !expireIfNeeded()) refresh(); }, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && approved && !busy && !expireIfNeeded()) refresh(); });
    window.addEventListener('pageshow', e => { if (e.persisted) location.replace(redirect.href); else if (approved) expireIfNeeded(); });
  } catch (_) { layout('config', 'Unable to initialize the account service. Check config.js and browser permissions.', 'error'); }
})();
