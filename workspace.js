(() => {
  'use strict';
  const {$, h} = CA, G = CA.groups;
  const data = CA.data = {};
  const agent = () => ((CA.user && CA.user.display_name) || 'Agent').trim().split(/\s+/)[0] || 'Agent';
  CA.ticket = () => { const v = (data.ticket || '').trim(); return v ? (/^TAC[- ]?/i.test(v) ? v : 'TAC-' + v) : ''; };
  CA.personalize = p => {
    const m = {'[Agent]': agent(), '[Name]': data.name, '[Company]': data.company, '[Phone]': data.phone, '[Email]': data.email, '[Issue]': data.issue, '[Ticket]': CA.ticket(), 'TAC-[Number]': CA.ticket()};
    return p.replace(/TAC-\[Number\]|\[(Agent|Name|Company|Phone|Email|Issue|Ticket)\]/g, k => m[k] || k);
  };

  // ---------- form ----------
  const AUTO = ['name', 'company', 'phone', 'email', 'ticket'];
  const FIELDS = [
    ['name', 'Full name', 'text', G[0][1][0]], ['company', 'Company', 'text', G[3][1][0]],
    ['phone', 'Callback number', 'tel', G[3][1][2]], ['email', 'Email address', 'email', G[3][1][3]],
    ['received', 'Call received (' + CA.zone() + ')', 'datetime-local', 'Filled automatically when you press Start.'], ['observed', 'Incident date & time / time zone', 'text', G[3][1][4]],
    ['site', 'Site / location', 'text', G[3][1][6]], ['ticket', 'TAC ticket number', 'text', G[3][1][5]]
  ];
  const LABEL = {name: 'Full name', company: 'Company', phone: 'Callback number', email: 'Email address', ticket: 'TAC ticket number'};
  function buildFields() {
    const root = $('fields'); root.replaceChildren();
    for (const [k, label, type, hint] of FIELDS) {
      const input = h('input', {id: 'field-' + k, type, autocomplete: 'off'});
      if (type === 'datetime-local') input.step = '1';
      input.value = data[k] || '';
      input.addEventListener('input', () => { input.dataset.touched = input.value ? '1' : ''; input.dataset.auto = ''; input.classList.remove('autofilled'); data[k] = input.value; update(); CA.analysisSoon(); });
      input.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); const all = [...root.querySelectorAll('input')]; (all[all.indexOf(input) + 1] || $('field-issue')).focus(); } });
      let control = input;
      if (AUTO.includes(k)) {
        const lb = h('button', {type: 'button', id: 'lock-' + k, class: 'lockbtn', 'aria-pressed': 'false', 'aria-label': 'Lock ' + label + ' (stop auto-fill)', title: 'Lock: stop auto-fill for this field once it is correct'});
        lb.innerHTML = CA.icons.lockOpen;
        lb.onclick = () => { const on = lb.getAttribute('aria-pressed') !== 'true'; lb.setAttribute('aria-pressed', String(on)); lb.innerHTML = on ? CA.icons.lockClosed : CA.icons.lockOpen; lb.title = on ? 'Locked: auto-fill is off for this field. Click to unlock' : 'Lock: stop auto-fill for this field once it is correct'; };
        control = h('div', {class: 'inputwrap'}, input, lb);
      }
      const tip = h('span', {class: 'hinttext', id: 'hint-' + k, text: CA.personalize(hint)});
      root.append(h('div', {class: 'field'}, h('div', {class: 'fieldname'}, h('label', {for: 'field-' + k, text: label}), h('button', {type: 'button', class: 'hint', text: '?', 'aria-label': 'Suggested spiel for ' + label, 'aria-describedby': 'hint-' + k}), tip), control));
    }
  }
  function prettyReceived(v) {
    if (!v) return 'Not recorded';
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (!m) return v + ' (' + CA.zone() + ')';
    const hr = Number(m[4]);
    return m[2] + '/' + m[3] + '/' + m[1] + ', ' + (hr % 12 || 12) + ':' + m[5] + ':' + (m[6] || '00') + ' ' + (hr >= 12 ? 'PM' : 'AM') + ' ' + CA.zone();
  }
  const clean = v => String(v || '').trim();
  function summary() {
    const lines = ['Ticket: ' + (CA.ticket() || 'Not provided'), 'Call received: ' + prettyReceived(data.received), 'Caller: ' + (clean(data.name) || 'Not provided'), 'Company: ' + (clean(data.company) || 'Not provided'), 'Callback: ' + (clean(data.phone) || 'Not provided'), 'Email: ' + (clean(data.email) || 'Not provided'), 'Incident date/time: ' + (clean(data.observed) || 'Not provided'), 'Site / location: ' + (clean(data.site) || 'Not provided')];
    if (CA.concern) lines.push('Concern type: ' + CA.concern);
    return lines.join('\n') + '\n\nDescription:\n' + (clean(data.issue) || 'Not documented');
  }
  function update() { $('summary').textContent = summary(); }
  CA.update = update;
  $('field-issue').addEventListener('input', e => { data.issue = e.target.value; update(); CA.analysisSoon(); });
  $('copySummary').onclick = () => CA.copy(summary());
  $('noteCopy').onclick = () => { const v = $('caNotepad').value; if (v.trim()) CA.copy(v); };

  // ---------- auto-fill ----------
  const extractor = CA.createExtractor(() => data);
  function setField(k, v) {
    const f = $('field-' + k); if (!f || !v) return;
    if (!$('autofillOn').checked) return;
    const lk = $('lock-' + k); if (lk && lk.getAttribute('aria-pressed') === 'true') return;
    if (f.dataset.touched === '1') return;
    if (f.value && f.dataset.auto !== '1') return;
    if (f.value === v) return;
    if (k === 'phone' && f.dataset.auto === '1' && v.replace(/\D/g, '').length < f.value.replace(/\D/g, '').length) return;
    f.value = v; f.dataset.auto = '1'; f.classList.add('autofilled'); data[k] = v; update(); CA.analysisSoon(); CA.toast('Auto-filled ' + LABEL[k] + ': ' + v);
  }
  CA.autofill = sent => { const o = extractor.feed(sent); for (const k of Object.keys(o)) setField(k, o[k]); };
  CA.autofillInterim = live => { const o = extractor.interim(live); for (const k of Object.keys(o)) setField(k, o[k]); };

  // ---------- suggested response (stable) ----------
  let cur = null, curAt = 0, used = false;
  CA.suggest = (text, force) => {
    const r = CA.chooseResponse(text);
    if (!r) { cur = null; used = false; }
    else if (cur && !force) {
      if ($('holdSug').checked) return;
      if (r.id !== cur.id && r.pri < cur.pri && !used && Date.now() - curAt < 20000) return;
    }
    if (r && (!cur || r.id !== cur.id)) { cur = r; curAt = Date.now(); used = false; } else if (r) cur = r;
    const el = $('sugText');
    el.textContent = r ? r.reply : "Waiting for caller's words…";
    el.classList.toggle('urgent', !!(r && r.urgent));
    $('sugTip').textContent = r ? 'Guide · ' + r.title + ': ' + r.next : '';
    $('sugCopy').disabled = !r;
  };
  CA.hasSuggestion = () => !!cur;
  $('sugCopy').onclick = () => { if (cur) { CA.copy(cur.reply); used = true; } };

  // ---------- problem analysis ----------
  let anT = 0, draft = '';
  CA.analysisSoon = () => { clearTimeout(anT); anT = setTimeout(runAnalysis, 100); };
  function runAnalysis() {
    const lines = ((CA.callLines && CA.callLines()) || []).concat((data.issue || '').split('\n').map(s => s.trim()).filter(Boolean));
    const r = CA.analyze(lines, data, CA.ask);
    draft = r.draft;
    $('analysis').textContent = r.text || 'Updates automatically during a call.';
  }
  $('anCopy').onclick = () => { const v = $('analysis').textContent; if (v.trim()) CA.copy(v); };
  $('anUse').onclick = () => { if (!draft) return; const e = $('field-issue'); e.value = e.value.trim() ? e.value.trim() + '\n' + draft : draft; data.issue = e.value; update(); };

  // ---------- rewrite (Apps Script / Gemini) ----------
  let rwV = 0;
  $('rewrite').onclick = async () => {
    const e = $('field-issue'), b = $('rewrite'), st = $('rewriteStatus'), raw = e.value.trim();
    const say = (m, c = '') => { st.textContent = m; st.className = 'small ' + c; };
    if (!raw) { say('Enter a description first.', 'error'); e.focus(); return; }
    if (raw.length > 5000) { say('Limit: 5,000 characters.', 'error'); return; }
    if (!window.CallAssistAuth || !window.CallAssistAuth.isApproved()) { say('Sign in to continue.', 'error'); return; }
    const url = CA.cfg.API_URL; if (!url || url.includes('REPLACE_')) { say('Configure API_URL in config.js.', 'error'); return; }
    const id = ++rwV; b.disabled = true; b.textContent = 'Rewriting…'; say('');
    try {
      const token = await CA.token(); if (id !== rwV) return;
      const res = await (await fetch(url, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, credentials: 'omit', referrerPolicy: 'no-referrer', body: JSON.stringify({notes: raw, task: 'rewrite', access_token: token})})).json();
      if (id !== rwV) return;
      if (!res.ok) { say(res.error || 'Rewrite failed.', 'error'); return; }
      if (e.value.trim() !== raw) { say('Description changed. Select Rewrite again.', 'error'); return; }
      e.value = String(res.text); data.issue = e.value; update(); say('Rewritten. Review before copying.', 'ok'); CA.analysisSoon();
    } catch (_) { if (id === rwV) say('Cannot reach the rewrite service. Check your session and config.', 'error'); }
    finally { if (id === rwV) { b.disabled = false; b.textContent = 'REWRITE'; } }
  };

  // ---------- reset / new caller / call hooks ----------
  function resetForm(capture) {
    rwV++;
    for (const k of Object.keys(data)) delete data[k];
    if (capture) data.received = CA.etInput(CA.nowMs());
    $('field-issue').value = ''; $('rewriteStatus').textContent = '';
    extractor.reset(); CA.suggest(''); CA.concern = ''; if (CA.resetGuidance) CA.resetGuidance();
    buildFields(); update(); CA.analysisSoon();
  }
  CA.resetForm = resetForm;
  $('reset').onclick = () => { resetForm(false); CA.toast('Form cleared'); $('field-name').focus(); };
  $('newCaller').onclick = () => { resetForm(true); $('caNotepad').value = ''; CA.toast('New caller started'); $('field-name').focus(); };
  CA.markCallStart = () => { data.received = CA.etInput(CA.nowMs()); const f = $('field-received'); if (f) { f.value = data.received; f.dataset.touched = ''; } update(); };
  CA.resetCallState = () => { extractor.reset(); CA.suggest(''); CA.analysisSoon(); };
  CA.on('login', () => { resetForm(false); $('caNotepad').value = ''; });
  CA.on('logout', () => { resetForm(false); $('caNotepad').value = ''; });
  buildFields(); update();
})();
