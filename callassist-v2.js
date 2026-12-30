(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cfg = window.CALLASSIST_CONFIG || {};

  // ---------- Styles ----------
  const css = document.createElement('style');
  css.textContent = `
#caCallWorkspace .ca-audio .cf-live-header{gap:6px}
#caCallWorkspace .ca-audio #cfLiveConnect,#caCallWorkspace .ca-audio #cfLiveStart,#caCallWorkspace .ca-audio #cfLiveStop{width:auto;min-width:0;white-space:nowrap;grid-column:auto;min-height:28px;padding:5px 10px}
#caCallWorkspace .ca-audio .cf-live-replyhead{gap:6px;flex-wrap:wrap}
#caCallWorkspace .ca-audio #cfLiveDisconnect,#caCallWorkspace .ca-audio #cfLiveInstall{width:auto;grid-column:auto;min-height:26px;padding:4px 9px;font-size:11px}
#caCallWorkspace .ca-audio #cfLiveRecordingState{margin-left:auto}
.ca-live-row{display:grid;grid-template-columns:minmax(170px,.75fr) minmax(0,1.5fr);gap:8px;align-items:stretch}
.ca-live-left,.ca-live-right{display:flex;flex-direction:column;gap:8px;min-width:0}
.ca-live-row>*>.panel,.ca-doc-row>.panel{background:var(--desk-surface);border:1px solid var(--line);border-radius:8px;padding:10px 12px;box-shadow:0 1px 3px #20344707;margin:0;min-width:0}
.ca-live-right>.panel{flex:1;display:flex;flex-direction:column}
#caCallWorkspace .ca-live-right .ca-captions #cfLiveCaption{flex:1;height:auto;min-height:300px;max-height:none}
.ca-sidenote{flex:1;display:flex;flex-direction:column}
.ca-sidenote textarea{flex:1;min-height:200px}
.ca-doc-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;align-items:stretch}
#caCallWorkspace .ca-doc-row .ca-description,#caCallWorkspace .ca-doc-row .ca-summary-card{min-height:0}
@media(max-width:1250px){.ca-live-row,.ca-doc-row{grid-template-columns:1fr}}
/* Knowledge base as a left sidebar that pushes the workspace */
#caCallWorkspace>.ca-tools .ca-reference-tabs{grid-template-columns:repeat(3,minmax(0,1fr))}
#caCallWorkspace.kb-open.ca-desk.shell{grid-template-columns:minmax(290px,340px) minmax(0,10fr) minmax(0,14fr)}
#caCallWorkspace.kb-open>.ca-tools{position:sticky;top:8px;left:auto;right:auto;width:auto;grid-column:1;grid-row:1;max-height:calc(100dvh - 16px);align-self:start;box-shadow:none;z-index:1}
#caCallWorkspace.kb-open>.ca-operator{grid-column:2;grid-row:1}
#caCallWorkspace.kb-open>.ca-center{grid-column:3;grid-row:1}
@media(max-width:900px){
 #caCallWorkspace.kb-open.ca-desk.shell{grid-template-columns:minmax(0,1fr)}
 #caCallWorkspace.kb-open>.ca-tools{position:static;grid-column:1;grid-row:1;max-height:60vh}
 #caCallWorkspace.kb-open>.ca-center{grid-column:1;grid-row:2}
 #caCallWorkspace.kb-open>.ca-operator{grid-column:1;grid-row:3}
}
/* Recordings page */
#caRecordings,#caActivity{padding:12px}#caRecordings[hidden],#caActivity[hidden]{display:none!important}
#caRecordings:not(.admin) .ca-adm{display:none}
.ca-badge{font-size:11px;padding:2px 7px;border-radius:10px;background:#fff4e5;color:#8b5a14;border:1px solid #edd7ae;white-space:nowrap}
#caRecTranscript{white-space:pre-wrap;background:var(--desk-soft);border:1px solid var(--line);border-radius:6px;padding:12px;font:13px/1.55 Segoe UI,Arial,sans-serif;max-height:50vh;overflow:auto;color:var(--desk-ink)}
.ca-rec-viewer{margin-top:16px;display:grid;gap:10px}
.ca-rec-tr-head{display:flex;align-items:center;justify-content:space-between}
.ca-rec-actions{display:flex;gap:6px;flex-wrap:wrap}
`;
  document.head.append(css);

  // ---------- Layout ----------
  function buildLayout() {
    const op = $('caOperator'), center = document.querySelector('#caCallWorkspace>.ca-center'), desk = $('caCallWorkspace');
    // Anything "removed" is parked here so existing code keeps working without errors.
    const stash = document.createElement('div'); stash.id = 'caStash'; stash.hidden = true; document.body.append(stash);

    // 1-3: Connect / Start / Stop move into the Call controls title bar.
    const audio = op.querySelector('.ca-audio');
    const head = audio.querySelector('.cf-live-header'), dur = head.querySelector('.ca-control-duration');
    for (const id of ['cfLiveConnect', 'cfLiveStart', 'cfLiveStop']) head.insertBefore($(id), dur);
    // 8: Disconnect + language-pack button join the Recording line; the old control row goes away.
    const recRow = audio.querySelector('.cf-live-replyhead');
    recRow.append($('cfLiveDisconnect'), $('cfLiveInstall'));
    const controls = audio.querySelector('.cf-live-controls');
    stash.append($('cfLiveSource')); controls.remove();

    // 4/5/6: Side notepad + Suggested response (left), Live captions (right).
    const secs = [...op.children].filter(s => s.classList.contains('ca-captions'));
    const capSec = secs.find(s => !s.classList.contains('ca-suggestion')), sugSec = secs.find(s => s.classList.contains('ca-suggestion'));
    const noteSec = document.createElement('section'); noteSec.className = 'panel ca-note ca-sidenote'; noteSec.setAttribute('aria-label', 'Notepad');
    const oldNotes = $('caToolNotes'); noteSec.append(...[...oldNotes.children]);
    const rowEl = document.createElement('div'); rowEl.className = 'ca-live-row';
    const left = document.createElement('div'), right = document.createElement('div'); left.className = 'ca-live-left'; right.className = 'ca-live-right';
    left.append(noteSec, sugSec); right.append(capSec); rowEl.append(left, right);
    audio.after(rowEl);

    // 7: remove call-stage card (with hold timer) and the completion checklist.
    const stage = op.querySelector('.ca-stage-card'); if (stage) stash.append(stage);

    // 9/10: Description and Team-ready summary side by side.
    const desc = center.querySelector('.ca-description'), sum = center.querySelector('.ca-summary-card');
    const docRow = document.createElement('div'); docRow.className = 'ca-doc-row';
    desc.before(docRow); docRow.append(desc, sum);
    const chk = sum.querySelector('.completion'); if (chk) { stash.append(chk); const dv = sum.querySelector('.divider'); if (dv) dv.remove(); }

    // 5 (KB) + 11: Knowledge base becomes a left sidebar; Notes tab is gone (notepad lives on the side now).
    const tools = $('caTools');
    const sync = () => desk.classList.toggle('kb-open', !tools.hidden);
    new MutationObserver(sync).observe(tools, {attributes: true, attributeFilter: ['hidden']}); sync();
    const nt = $('caTabNotes'); if (nt) nt.style.display = 'none';
  }

  // ---------- Recordings, admin mode, activity log ----------
  const base = () => cfg.SUPABASE_URL + '/storage/v1';
  const rest = () => cfg.SUPABASE_URL + '/rest/v1';
  const uidFrom = token => { try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || ''; } catch (_) { return ''; } };
  const hdrs = async extra => Object.assign({apikey: cfg.SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + await window.CallAssistAuth.getAccessToken()}, extra || {});
  const abbr = () => (typeof easternAbbr === 'function' ? easternAbbr() : 'EST');
  const mk = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
  const idText = () => ($('caIdentity') || {}).textContent || '';
  const isAdmin = () => /·\s*Admin\s*$/.test(idText());   // display only; real permission is enforced by Supabase
  const actor = () => idText().split('·')[0].trim() || 'Agent';
  const fmtEastern = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', dateStyle: 'short', timeStyle: 'medium'});
  let page, act, navRec, navAct, navAdmin, adminMode = false, viewing = '';

  async function log(action, target, detail) {
    try {
      await fetch(rest() + '/activity_log', {method: 'POST', headers: await hdrs({'Content-Type': 'application/json', Prefer: 'return=minimal'}),
        body: JSON.stringify({actor_name: actor(), action: action, target: target || null, detail: detail || null}), credentials: 'omit'});
    } catch (_) {}
  }
  window.caLog = log;

  function showPage(which) {   // 'rec' | 'act' | 'none'
    page.hidden = which !== 'rec'; act.hidden = which !== 'act';
    navRec.setAttribute('aria-pressed', String(which === 'rec')); navAct.setAttribute('aria-pressed', String(which === 'act'));
    if (which !== 'none') {
      $('caCallWorkspace').hidden = true; $('caDirectory').hidden = true;
      $('caNavLive').setAttribute('aria-pressed', 'false'); $('caNavDirectory').setAttribute('aria-pressed', 'false');
    }
  }
  function syncAdmin() {
    const adm = isAdmin(); if (!adm) adminMode = false;
    navAdmin.hidden = !adm; navAct.hidden = !(adm && adminMode);
    navAdmin.textContent = 'Admin mode: ' + (adminMode ? 'On' : 'Off'); navAdmin.setAttribute('aria-pressed', String(adminMode));
    page.classList.toggle('admin', adminMode);
    $('caRecHeading').textContent = adminMode ? 'All recordings (admin)' : 'Saved recordings';
  }

  function buildRecordings() {
    navRec = mk('button', 'Recordings', 'btn'); navRec.type = 'button'; navRec.id = 'caNavRecordings'; navRec.setAttribute('aria-pressed', 'false');
    navAct = mk('button', 'Activity log', 'btn'); navAct.type = 'button'; navAct.id = 'caNavActivity'; navAct.hidden = true; navAct.setAttribute('aria-pressed', 'false');
    navAdmin = mk('button', 'Admin mode: Off', 'btn'); navAdmin.type = 'button'; navAdmin.id = 'caAdminToggle'; navAdmin.hidden = true; navAdmin.setAttribute('aria-pressed', 'false');
    document.querySelector('.ca-nav-links').append(navRec, navAct, navAdmin);

    page = document.createElement('section'); page.id = 'caRecordings'; page.hidden = true; page.setAttribute('aria-label', 'Saved recordings');
    page.innerHTML = '<div class="panel ca-dir-panel"><div class="ca-dir-head"><h2 id="caRecHeading">Saved recordings</h2><button id="caRecRefresh" class="btn primary" type="button">Refresh</button></div>' +
      '<div id="caRecStatus" class="small" role="status" style="margin:10px 0"></div>' +
      '<div class="ca-dir-tablewrap"><table class="ca-dir-table"><thead><tr><th id="caRecDateHead">Date / time</th><th class="ca-adm">User</th><th>Size</th><th class="ca-adm">Status</th><th>Actions</th></tr></thead><tbody id="caRecRows"></tbody></table></div>' +
      '<div id="caRecViewer" class="ca-rec-viewer" hidden><h3 id="caRecTitle"></h3><audio id="caRecAudio" controls style="width:100%"></audio>' +
      '<div class="ca-rec-tr-head"><strong>Transcript (Agent + Caller)</strong><span class="ca-rec-actions"><button id="caRecCopy" class="btn" type="button">Copy</button><button id="caRecDownloadTx" class="btn" type="button">Download transcript</button></span></div><pre id="caRecTranscript"></pre></div></div>';
    $('caDirectory').after(page);

    act = document.createElement('section'); act.id = 'caActivity'; act.hidden = true; act.setAttribute('aria-label', 'Activity log');
    act.innerHTML = '<div class="panel ca-dir-panel"><div class="ca-dir-head"><h2>Activity log (admin)</h2><button id="caActRefresh" class="btn primary" type="button">Refresh</button></div>' +
      '<div id="caActStatus" class="small" role="status" style="margin:10px 0"></div>' +
      '<div class="ca-dir-tablewrap"><table class="ca-dir-table"><thead><tr><th id="caActTimeHead">Time</th><th>User</th><th>Action</th><th>Recording</th><th>Detail</th></tr></thead><tbody id="caActRows"></tbody></table></div></div>';
    page.after(act);

    navRec.onclick = () => { if (!window.CallAssistAuth?.isApproved()) return; showPage('rec'); listRecordings(); };
    navAct.onclick = () => { if (!window.CallAssistAuth?.isApproved() || !isAdmin()) return; showPage('act'); loadActivity(); };
    navAdmin.onclick = () => {
      if (!isAdmin()) return; adminMode = !adminMode; syncAdmin();
      if (!adminMode && !act.hidden) showPage('rec');
      if (!page.hidden) listRecordings();
    };
    for (const id of ['caNavLive', 'caNavDirectory']) $(id).addEventListener('click', () => showPage('none'));
    $('caRecRefresh').onclick = listRecordings; $('caActRefresh').onclick = loadActivity;
    $('caRecCopy').onclick = () => { if (typeof copy === 'function') copy($('caRecTranscript').textContent); };
    $('caRecDownloadTx').onclick = () => {
      const u = URL.createObjectURL(new Blob([$('caRecTranscript').textContent], {type: 'text/plain;charset=utf-8'})), a = document.createElement('a');
      a.href = u; a.download = $('caRecTitle').textContent.replace(/\.[^.]+$/, '') + '.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
      log('transcript_downloaded', viewing);
    };
    new MutationObserver(syncAdmin).observe($('caIdentity'), {childList: true, characterData: true, subtree: true});
    new MutationObserver(() => {   // sign-out: clear everything
      if (!$('caWorkspace').hidden) return;
      adminMode = false; page.hidden = true; act.hidden = true; viewing = '';
      $('caRecRows').replaceChildren(); $('caActRows').replaceChildren(); $('caRecViewer').hidden = true;
      const a = $('caRecAudio'); a.pause(); a.removeAttribute('src'); a.load(); $('caRecTranscript').textContent = ''; syncAdmin();
    }).observe($('caWorkspace'), {attributes: true, attributeFilter: ['hidden']});
    syncAdmin();
  }

  async function signed(path, download) {
    const r = await fetch(base() + '/object/sign/recordings/' + path, {method: 'POST', headers: await hdrs({'Content-Type': 'application/json'}), body: JSON.stringify({expiresIn: 300}), credentials: 'omit'});
    if (!r.ok) throw new Error('sign');
    return base() + (await r.json()).signedURL + (download ? '&download=' + encodeURIComponent(download) : '');
  }
  async function openRec(path) {
    viewing = path; $('caRecViewer').hidden = false; $('caRecTitle').textContent = path.split('/').pop(); $('caRecTranscript').textContent = 'Loading transcript…';
    try {
      $('caRecAudio').src = await signed(path);
      const r = await fetch(base() + '/object/authenticated/recordings/' + path.replace(/\.[^.]+$/, '.txt'), {headers: await hdrs(), credentials: 'omit'});
      $('caRecTranscript').textContent = r.ok ? await r.text() : 'No transcript was saved for this recording.';
      log('recording_opened', path);
    } catch (_) { $('caRecTranscript').textContent = 'Unable to load this recording.'; }
  }
  async function fetchRows() {
    const token = await window.CallAssistAuth.getAccessToken(), uid = uidFrom(token);
    if (!uid) throw new Error('uid');
    if (adminMode && isAdmin()) {
      const r = await fetch(rest() + '/rpc/admin_list_recordings', {method: 'POST', headers: await hdrs({'Content-Type': 'application/json'}), body: '{}', credentials: 'omit'});
      if (!r.ok) throw new Error('rpc');
      return (await r.json()).map(o => ({path: o.path, size: Number(o.size) || 0, owner: o.owner_name || o.owner_id || '—', hidden: !!o.user_hidden}));
    }
    const [lr, hr] = await Promise.all([
      fetch(base() + '/object/list/recordings', {method: 'POST', headers: await hdrs({'Content-Type': 'application/json'}), credentials: 'omit', body: JSON.stringify({prefix: uid, limit: 200, offset: 0, sortBy: {column: 'name', order: 'desc'}})}),
      fetch(rest() + '/recording_hides?select=path', {headers: await hdrs(), credentials: 'omit'})
    ]);
    if (!lr.ok) throw new Error('list');
    const hidden = new Set(hr.ok ? (await hr.json()).map(x => x.path) : []);
    return (await lr.json()).filter(o => /\.(webm|m4a)$/.test(o.name)).map(o => ({path: uid + '/' + o.name, size: (o.metadata && o.metadata.size) || 0, owner: '', hidden: false})).filter(x => !hidden.has(x.path));
  }
  async function deleteRec(o) {
    const admin = adminMode && isAdmin();
    if (!confirm(admin ? 'Permanently delete this recording and its transcript for everyone? This cannot be undone.' : 'Remove this recording from your list? An administrator will still be able to access it.')) return;
    const st = $('caRecStatus');
    try {
      if (admin) {
        const r = await fetch(base() + '/object/recordings', {method: 'DELETE', headers: await hdrs({'Content-Type': 'application/json'}), body: JSON.stringify({prefixes: [o.path, o.path.replace(/\.[^.]+$/, '.txt')]}), credentials: 'omit'});
        if (!r.ok) throw new Error('del');
        await fetch(rest() + '/recording_hides?path=eq.' + encodeURIComponent(o.path), {method: 'DELETE', headers: await hdrs(), credentials: 'omit'});
        log('recording_deleted_by_admin', o.path);
      } else {
        const r = await fetch(rest() + '/recording_hides', {method: 'POST', headers: await hdrs({'Content-Type': 'application/json', Prefer: 'return=minimal'}), body: JSON.stringify({path: o.path}), credentials: 'omit'});
        if (!r.ok && r.status !== 409) throw new Error('hide');
        log('recording_deleted_by_user', o.path);
      }
      if (viewing === o.path) { viewing = ''; $('caRecViewer').hidden = true; const a = $('caRecAudio'); a.pause(); a.removeAttribute('src'); a.load(); }
      listRecordings();
    } catch (_) { st.textContent = 'Delete failed. Run the admin SQL step and sign in again.'; }
  }
  async function listRecordings() {
    const rows = $('caRecRows'), st = $('caRecStatus');
    $('caRecDateHead').textContent = 'Date / time (' + abbr() + ')';
    rows.replaceChildren(); st.textContent = 'Loading…';
    try {
      const items = await fetchRows(), admin = adminMode && isAdmin();
      st.textContent = items.length ? items.length + ' recording(s)' : 'No saved recordings yet.';
      for (const o of items) {
        const name = o.path.split('/').pop(), m = name.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\./), tr = mk('tr');
        const when = m ? m[2] + '/' + m[3] + '/' + m[1] + '  ' + m[4] + ':' + m[5] + ':' + m[6] : name;
        const stCell = mk('td', undefined, 'ca-adm'); if (o.hidden) stCell.append(mk('span', 'Deleted by user', 'ca-badge')); else stCell.textContent = 'Active';
        const act2 = mk('td'), box = mk('div', undefined, 'ca-rec-actions');
        const b1 = mk('button', 'Open', 'btn'); b1.type = 'button'; b1.onclick = () => openRec(o.path);
        const b2 = mk('button', 'Download audio', 'btn'); b2.type = 'button';
        b2.onclick = async () => { try { const a = document.createElement('a'); a.href = await signed(o.path, name); a.click(); log('audio_downloaded', o.path); } catch (_) { st.textContent = 'Download failed.'; } };
        const b3 = mk('button', admin ? 'Delete permanently' : 'Delete', 'btn'); b3.type = 'button'; b3.onclick = () => deleteRec(o);
        box.append(b1, b2, b3); act2.append(box);
        tr.append(mk('td', when), mk('td', o.owner, 'ca-adm'), mk('td', o.size ? (o.size / 1048576).toFixed(1) + ' MB' : '—'), stCell, act2); rows.append(tr);
      }
    } catch (_) { st.textContent = 'Could not load recordings. Check the Supabase setup steps.'; }
  }
  async function loadActivity() {
    const rows = $('caActRows'), st = $('caActStatus');
    $('caActTimeHead').textContent = 'Time (' + abbr() + ')'; rows.replaceChildren(); st.textContent = 'Loading…';
    try {
      const r = await fetch(rest() + '/activity_log?select=at,actor_name,action,target,detail&order=at.desc&limit=300', {headers: await hdrs(), credentials: 'omit'});
      if (!r.ok) throw new Error('log');
      const list = await r.json();
      st.textContent = list.length ? list.length + ' most recent event(s)' : 'No activity recorded yet.';
      for (const e of list) {
        const tr = mk('tr'); tr.append(mk('td', fmtEastern.format(new Date(e.at))), mk('td', e.actor_name || '—'), mk('td', String(e.action).replace(/_/g, ' ')), mk('td', (e.target || '').split('/').pop() || '—'), mk('td', e.detail || ''));
        rows.append(tr);
      }
    } catch (_) { st.textContent = 'Could not load the activity log. Run the admin SQL step and sign in again.'; }
  }

  // ---------- Auto-save (Supabase Storage; private bucket "recordings") ----------
  window.caSaveRecording = async job => {
    const state = $('cfLiveRecordingState'), say = m => { if (state) state.textContent = m; };
    try {
      say('Saving to cloud…');
      const token = await window.CallAssistAuth.getAccessToken(), uid = uidFrom(token);
      if (!uid) throw new Error('uid');
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'}).formatToParts(new Date(job.endedAt)).filter(x => x.type !== 'literal').map(x => [x.type, x.value]));
      const name = uid + '/' + p.year + p.month + p.day + '-' + p.hour + p.minute + p.second;
      const ext = String(job.type).includes('mp4') ? 'm4a' : 'webm';
      const put = (path, body, type) => fetch(base() + '/object/recordings/' + path, {method: 'POST', headers: {apikey: cfg.SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + token, 'Content-Type': type, 'x-upsert': 'false'}, body: body, credentials: 'omit', referrerPolicy: 'no-referrer'});
      const a = await put(name + '.' + ext, job.blob, String(job.type).split(';')[0] || 'audio/webm');
      if (!a.ok) throw new Error('audio');
      const t = await put(name + '.txt', new Blob([job.transcript || ''], {type: 'text/plain;charset=utf-8'}), 'text/plain;charset=utf-8');
      say(t.ok ? 'Saved to Recordings' : 'Audio saved; transcript upload failed');
      log('recording_saved', name + '.' + ext);
      if (page && !page.hidden) listRecordings();
    } catch (_) { say('Cloud save failed. Use Download audio now.'); }
  };

  buildLayout();
  buildRecordings();
  // Log each new call start (the page already calls caMarkCallStart when Start is pressed).
  if (typeof window.caMarkCallStart === 'function') { const orig = window.caMarkCallStart; window.caMarkCallStart = () => { orig(); log('call_started'); }; }
})();
