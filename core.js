(() => {
  'use strict';
  const CA = window.CA = {cfg: window.CALLASSIST_CONFIG || {}, user: null, adminMode: false, ev: {}, view: 'workspace'};
  const $ = CA.$ = id => document.getElementById(id);

  // ---------- tiny DOM builder ----------
  CA.h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, '');
      else if (v !== false && v != null) e.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  };
  CA.on = (n, f) => (CA.ev[n] = CA.ev[n] || []).push(f);
  CA.emit = (n, ...a) => (CA.ev[n] || []).forEach(f => { try { f(...a); } catch (e) { console.error(n, e); } });

  // ---------- toast + copy ----------
  let tt;
  CA.toast = s => { const t = $('toast'); t.textContent = s; t.style.display = 'block'; clearTimeout(tt); tt = setTimeout(() => { t.style.display = 'none'; }, 2200); };
  CA.copy = async s => {
    try { await navigator.clipboard.writeText(s); CA.toast('Copied'); }
    catch (_) {
      const t = CA.h('textarea'); t.value = s; document.body.append(t); t.select();
      try { CA.toast(document.execCommand('copy') ? 'Copied' : 'Copy unavailable'); } catch (_) { CA.toast('Copy unavailable'); }
      t.remove();
    }
  };

  // ---------- real Eastern time (does not trust the PC clock) ----------
  let off = 0;
  CA.nowMs = () => Date.now() + off;
  async function syncClock() {
    try {
      const t0 = Date.now();
      const r = await fetch(location.pathname + '?t=' + t0, {method: 'HEAD', cache: 'no-store'});
      const t1 = Date.now(), d = Date.parse(r.headers.get('date') || '');
      if (!isNaN(d)) off = d + 1000 * Number(r.headers.get('age') || 0) + 500 - (t0 + t1) / 2;
    } catch (_) {}
  }
  syncClock(); setInterval(syncClock, 600000);
  const ET = {timeZone: 'America/New_York'};
  CA.etParts = ms => Object.fromEntries(new Intl.DateTimeFormat('en-US', {...ET, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'}).formatToParts(new Date(ms)).filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  CA.etStamp = ms => { const p = CA.etParts(ms); return p.year + p.month + p.day + '-' + p.hour + p.minute + p.second; };
  CA.etClock = ms => { const p = CA.etParts(ms); return p.hour + ':' + p.minute + ':' + p.second; };
  CA.etInput = ms => { const p = CA.etParts(ms); return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':' + p.second; };
  CA.etFull = ms => new Intl.DateTimeFormat('en-US', {...ET, dateStyle: 'medium', timeStyle: 'medium'}).format(new Date(ms));
  CA.etShort = ms => new Intl.DateTimeFormat('en-US', {...ET, dateStyle: 'short', timeStyle: 'medium'}).format(new Date(ms));
  CA.zone = () => new Intl.DateTimeFormat('en-US', {...ET, timeZoneName: 'short'}).formatToParts(new Date(CA.nowMs())).find(p => p.type === 'timeZoneName').value;
  function tick() {
    const n = CA.nowMs();
    $('liveClock').textContent = new Intl.DateTimeFormat('en-US', {...ET, hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short'}).format(new Date(n));
    $('liveDate').textContent = new Intl.DateTimeFormat('en-US', {...ET, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'}).format(new Date(n)) + ' · Eastern Time';
  }
  tick(); setInterval(tick, 1000);

  // ---------- Supabase REST / Storage helpers ----------
  CA.token = () => window.CallAssistAuth.getAccessToken();
  CA.hdr = async x => Object.assign({apikey: CA.cfg.SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + await CA.token()}, x || {});
  CA.rest = async (path, o = {}) => {
    const r = await fetch(CA.cfg.SUPABASE_URL + '/rest/v1/' + path, {
      method: o.method || 'GET', credentials: 'omit',
      headers: await CA.hdr(Object.assign({'Content-Type': 'application/json'}, o.prefer ? {Prefer: o.prefer} : {})),
      body: o.body === undefined ? undefined : JSON.stringify(o.body)
    });
    if (!r.ok) { const e = new Error('rest ' + r.status); e.status = r.status; throw e; }
    const t = await r.text(); return t ? JSON.parse(t) : null;
  };
  CA.storage = async (path, o = {}) => fetch(CA.cfg.SUPABASE_URL + '/storage/v1/' + path, Object.assign({credentials: 'omit'}, o, {headers: await CA.hdr(o.headers)}));
  CA.log = async (action, target, detail) => {
    try { await CA.rest('activity_log', {method: 'POST', prefer: 'return=minimal', body: {actor_name: CA.user ? (CA.user.username || CA.user.display_name) : null, action, target: target || null, detail: detail || null}}); } catch (_) {}
  };

  // ---------- router + admin mode ----------
  const VIEWS = ['workspace', 'knowledge', 'directory', 'recordings', 'activity'];
  CA.show = v => {
    if (!VIEWS.includes(v)) return;
    if (v === 'activity' && !CA.adminMode) v = 'workspace';
    CA.view = v;
    for (const x of VIEWS) { const el = $('view-' + x); if (el) el.hidden = x !== v; }
    document.querySelectorAll('.nav').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
    CA.emit('view', v);
  };
  document.querySelectorAll('.nav').forEach(b => b.addEventListener('click', () => CA.show(b.dataset.view)));
  CA.setAdminMode = on => {
    CA.adminMode = !!on && !!CA.user && CA.user.role === 'admin';
    $('adminSwitch').checked = CA.adminMode;
    $('adminLabel').textContent = 'Admin mode: ' + (CA.adminMode ? 'On' : 'Off');
    $('nav-activity').hidden = !CA.adminMode;
    if (!CA.adminMode && CA.view === 'activity') CA.show('workspace');
    CA.emit('admin', CA.adminMode);
  };
  $('adminSwitch').addEventListener('change', e => CA.setAdminMode(e.target.checked));
  CA.on('login', u => { $('adminSwitchWrap').hidden = u.role !== 'admin'; CA.setAdminMode(false); CA.show('workspace'); });
  CA.on('logout', () => { $('adminSwitchWrap').hidden = true; CA.adminMode = false; $('nav-activity').hidden = true; });

  // ---------- theme ----------
  const SUN = '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const MOON = '<svg class="ic" viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  const applyTheme = t => { document.documentElement.dataset.theme = t; $('themeBtn').innerHTML = t === 'dark' ? SUN : MOON; try { localStorage.setItem('cfTheme', t); } catch (_) {} };
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  $('themeBtn').addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));

  // shared tiny SVG icons
  CA.icons = {
    copy: '<svg class="ic" viewBox="0 0 24 24" style="width:14px;height:14px"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
    lockOpen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>',
    lockClosed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'
  };
})();
