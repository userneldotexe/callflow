(() => {
  'use strict';
  const {$, h} = CA;
  const KEYS = ['full_name', 'job_title', 'department', 'region', 'group_name', 'function_name', 'location', 'extension', 'direct_dial', 'mobile_phone', 'toll_free', 'email'];
  const LABELS = {full_name: 'Full name *', job_title: 'Position', department: 'Department', region: 'Region', group_name: 'Group', function_name: 'Function', location: 'Location', extension: 'Extension', direct_dial: 'Direct dial', mobile_phone: 'Mobile', toll_free: 'Toll-free', email: 'Email'};
  const PHONES = ['extension', 'direct_dial', 'mobile_phone', 'toll_free'];
  const SIZE = 10;
  let rows = [], canEdit = false, loaded = false, loading = false, page = 1, view = 'list', fSearch = '', fDept = '', fRegion = '', err = '';

  const norm = v => String(v || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const digits = v => String(v || '').replace(/\D/g, '');
  function index(r) { r._t = KEYS.map(k => norm(r[k])); r._p = PHONES.map(k => digits(r[k])); return r; }
  function match(r, term) {
    const q = norm(term); if (!q) return true;
    if (q.split(/\s+/).every(w => r._t.some(t => t.includes(w)))) return true;
    return /^[+\d\s().-]+$/.test(q) && digits(q) && r._p.some(p => p.includes(digits(q)));
  }
  const initials = n => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
  const copyBtn = (text, label) => h('button', {type: 'button', title: 'Copy ' + (label || ''), 'aria-label': 'Copy ' + (label || text), html: null, onclick: () => CA.copy(text)});
  function cp(v, label) {
    if (!v) return h('span', {class: 'muted', text: '—'});
    const b = copyBtn(v, label); b.innerHTML = CA.icons.copy;
    return h('span', {class: 'cp'}, h('span', {text: v}), b);
  }
  const details = r => KEYS.filter(k => r[k]).map(k => LABELS[k].replace(' *', '') + ': ' + r[k]).join('\n');

  // ---------- load ----------
  async function load(force) {
    if (loading || !CA.user) return;
    if (loaded && !force) return;
    loading = true; err = ''; draw();
    try {
      rows = (await CA.rest('directory_contacts?select=*&order=full_name.asc&limit=5000') || []).map(index);
      canEdit = CA.user.role === 'admin';
      if (!canEdit) { try { const a = await CA.rest('directory_access?select=access_level&user_id=eq.' + CA.user.id); canEdit = !!(a && a[0] && a[0].access_level === 'editor'); } catch (_) {} }
      loaded = true;
    } catch (e) { rows = []; loaded = false; err = e.status === 401 || e.status === 403 ? 'Directory access is not assigned to your account.' : 'Directory unavailable. Check the Supabase setup, then refresh.'; }
    loading = false; draw(); quick();
  }

  // ---------- page ----------
  const root = $('view-directory');
  function filtered() { return rows.filter(r => match(r, fSearch) && (!fDept || r.department === fDept) && (!fRegion || r.region === fRegion)); }
  const opts = k => [...new Set(rows.map(r => r[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  function draw() {
    if (CA.view !== 'directory' && root.childElementCount) return;
    const list = filtered(), pages = Math.max(1, Math.ceil(list.length / SIZE)); if (page > pages) page = pages;
    const slice = list.slice((page - 1) * SIZE, page * SIZE);
    const s = h('input', {type: 'search', placeholder: 'Name, phone number, extension, email…', 'aria-label': 'Search directory'}); s.value = fSearch;
    s.addEventListener('input', () => { fSearch = s.value; page = 1; const pos = s.selectionStart; drawBody(); });
    const sel = (k, all, cur, set) => { const e = h('select', {}, h('option', {value: '', text: all}), opts(k).map(v => h('option', {value: v, text: v}))); e.value = cur; e.onchange = () => { set(e.value); page = 1; draw(); }; return e; };
    root.replaceChildren(h('div', {class: 'card'},
      h('div', {class: 'card-h'},
        h('div', {class: 'row'}, h('h2', {text: 'Directory Assistance'}), h('span', {class: 'badge', text: rows.length + ' contacts'}),
          h('div', {class: 'tabs', role: 'group', 'aria-label': 'View'}, h('button', {type: 'button', 'aria-pressed': String(view === 'list'), text: 'List', onclick: () => { view = 'list'; draw(); }}), h('button', {type: 'button', 'aria-pressed': String(view === 'grid'), text: 'Cards', onclick: () => { view = 'grid'; draw(); }}))),
        h('div', {class: 'row'}, canEdit ? h('button', {class: 'btn primary', type: 'button', text: '+ Add contact', onclick: () => edit(null)}) : '', h('button', {class: 'btn', type: 'button', text: 'Refresh directory', onclick: () => load(true)}))),
      h('div', {class: 'card-b'},
        h('div', {class: 'dir-tools'}, h('label', {}, 'Search', s), h('label', {}, 'Department', sel('department', 'All departments', fDept, v => { fDept = v; })), h('label', {}, 'Region', sel('region', 'All regions', fRegion, v => { fRegion = v; })),
          h('button', {class: 'btn ghost', type: 'button', text: 'Clear filters', onclick: () => { fSearch = ''; fDept = ''; fRegion = ''; page = 1; draw(); }})),
        h('div', {id: 'dirBody'}), h('div', {id: 'dirPager', class: 'pager'}))));
    drawBody(slice, list, pages);
  }
  function drawBody(slice, list, pages) {
    if (!slice) { list = filtered(); pages = Math.max(1, Math.ceil(list.length / SIZE)); if (page > pages) page = pages; slice = list.slice((page - 1) * SIZE, page * SIZE); }
    const body = $('dirBody'), pager = $('dirPager'); if (!body) return;
    if (loading) { body.replaceChildren(h('p', {class: 'muted', text: 'Loading contacts…'})); pager.replaceChildren(); return; }
    if (err) { body.replaceChildren(h('p', {class: 'small error', text: err})); pager.replaceChildren(); return; }
    if (!slice.length) { body.replaceChildren(h('p', {class: 'muted', text: rows.length ? 'No matching contacts.' : 'No contacts yet.' + (canEdit ? ' Use "Add contact".' : '')})); pager.replaceChildren(); return; }
    const actions = r => h('div', {class: 'row'}, h('button', {class: 'btn sm', type: 'button', text: 'Copy', onclick: () => CA.copy(details(r))}), canEdit ? h('button', {class: 'btn sm', type: 'button', text: 'Edit', onclick: () => edit(r)}) : '', canEdit ? h('button', {class: 'btn sm danger', type: 'button', text: 'Delete', onclick: () => remove(r)}) : '');
    if (view === 'grid') {
      body.replaceChildren(h('div', {class: 'cards'}, slice.map(r => h('div', {class: 'dcard'}, h('div', {class: 'nm'}, h('span', {class: 'av', text: initials(r.full_name)}), h('div', {}, h('b', {text: r.full_name}), h('small', {text: r.job_title || ''}))),
        h('div', {class: 'small', text: [r.department, r.group_name, r.function_name].filter(Boolean).join(' · ')}), h('div', {class: 'small', text: [r.region, r.location].filter(Boolean).join(' · ')}),
        PHONES.map(k => r[k] ? h('div', {class: 'row'}, h('span', {class: 'small', text: LABELS[k] + ':'}), cp(r[k], LABELS[k])) : ''), r.email ? cp(r.email, 'email') : '', actions(r)))));
    } else {
      body.replaceChildren(h('div', {class: 'twrap'}, h('table', {}, h('thead', {}, h('tr', {}, ['Name / Position', 'Department', 'Region', 'Ext', 'Direct', 'Mobile', 'Toll-free', 'Email', 'Action'].map(t => h('th', {text: t})))),
        h('tbody', {}, slice.map(r => h('tr', {}, h('td', {}, h('div', {class: 'nm'}, h('span', {class: 'av', text: initials(r.full_name)}), h('div', {}, h('b', {text: r.full_name}), h('small', {text: r.job_title || ''})))),
          h('td', {}, h('b', {text: r.department || '—'}), h('small', {class: 'muted', text: [r.group_name, r.function_name].filter(Boolean).join(' · ') ? '\n' + [r.group_name, r.function_name].filter(Boolean).join(' · ') : ''})),
          h('td', {}, r.region || '—', r.location ? h('small', {class: 'muted', text: ' · ' + r.location}) : ''),
          h('td', {}, cp(r.extension, 'extension')), h('td', {}, cp(r.direct_dial, 'direct dial')), h('td', {}, cp(r.mobile_phone, 'mobile')), h('td', {}, cp(r.toll_free, 'toll-free')), h('td', {}, cp(r.email, 'email')), h('td', {}, actions(r))))))));
    }
    const nums = []; for (let i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i); else if (nums[nums.length - 1] !== '…') nums.push('…');
    pager.replaceChildren(h('span', {text: 'Showing ' + ((page - 1) * SIZE + 1) + '-' + Math.min(page * SIZE, list.length) + ' of ' + list.length + ' contacts'}),
      h('div', {class: 'pg'}, h('button', {class: 'btn sm', type: 'button', text: 'Previous', disabled: page === 1, onclick: () => { page--; drawBody(); }}),
        nums.map(n => n === '…' ? h('span', {text: '…', style: 'padding:5px'}) : h('button', {class: 'btn sm', type: 'button', text: String(n), 'aria-current': String(n === page), onclick: () => { page = n; drawBody(); }})),
        h('button', {class: 'btn sm', type: 'button', text: 'Next', disabled: page === pages, onclick: () => { page++; drawBody(); }})));
  }

  // ---------- add / edit / delete ----------
  function edit(r) {
    const inputs = {}, st = h('p', {class: 'small error'});
    const grid = h('div', {class: 'grid2'}, KEYS.map(k => { inputs[k] = h('input', {maxlength: '500'}); inputs[k].value = r ? (r[k] || '') : ''; return h('label', {}, LABELS[k], inputs[k]); }));
    const close = () => modal.remove();
    const save = h('button', {class: 'btn primary', type: 'button', text: 'Save'});
    const modal = h('div', {class: 'modal', role: 'dialog', 'aria-modal': 'true'}, h('div', {class: 'modal-card'}, h('h3', {text: r ? 'Edit contact' : 'Add contact'}), grid, st,
      h('div', {class: 'row', style: 'margin-top:14px;justify-content:flex-end'}, h('button', {class: 'btn', type: 'button', text: 'Cancel', onclick: close}), save)));
    save.onclick = async () => {
      const body = {}; for (const k of KEYS) body[k] = inputs[k].value.trim() || null;
      if (!body.full_name) { st.textContent = 'Full name is required.'; return; }
      save.disabled = true; st.textContent = '';
      try {
        const res = r ? await CA.rest('directory_contacts?id=eq.' + r.id, {method: 'PATCH', prefer: 'return=representation', body: Object.assign(body, {updated_at: new Date().toISOString()})})
                      : await CA.rest('directory_contacts', {method: 'POST', prefer: 'return=representation', body});
        const row = index(res[0]);
        if (r) rows[rows.indexOf(r)] = row; else rows.push(row);
        rows.sort((a, b) => a.full_name.localeCompare(b.full_name));
        CA.log(r ? 'directory_updated' : 'directory_added', body.full_name); close(); draw(); quick();
      } catch (e) { save.disabled = false; st.textContent = e.status === 403 || e.status === 401 ? 'You do not have edit access to the directory.' : 'Save failed. Try again.'; }
    };
    document.body.append(modal); inputs.full_name.focus();
  }
  async function remove(r) {
    if (!confirm('Delete ' + r.full_name + ' from the directory?')) return;
    try { await CA.rest('directory_contacts?id=eq.' + r.id, {method: 'DELETE'}); rows.splice(rows.indexOf(r), 1); CA.log('directory_deleted', r.full_name); draw(); quick(); }
    catch (_) { CA.toast('Delete failed. You may not have edit access.'); }
  }

  // ---------- quick search (top bar) ----------
  const qs = $('caQuickSearch'), qr = $('caQuickResults');
  function quick() {
    const term = qs.value.trim();
    if (!term) { qr.hidden = true; return; }
    qr.hidden = false;
    if (!loaded) { qr.replaceChildren(h('div', {class: 'hit muted', text: loading ? 'Loading contacts…' : (err || 'Directory not loaded.')})); return; }
    const m = rows.filter(r => match(r, term)).slice(0, 8);
    if (!m.length) { qr.replaceChildren(h('div', {class: 'hit muted', text: 'No matching contacts.'})); return; }
    qr.replaceChildren(...m.map(r => h('div', {class: 'hit'}, h('b', {text: r.full_name}), h('span', {class: 'small', text: [r.job_title, r.department, r.region].filter(Boolean).join(' · ')}),
      h('div', {class: 'line'}, PHONES.concat('email').map(k => r[k] ? h('span', {}, LABELS[k] ? LABELS[k] + ': ' : '', cp(r[k], k)) : '')),
      h('div', {}, h('button', {class: 'btn sm', type: 'button', text: 'Copy details', onclick: () => CA.copy(details(r))})))));
  }
  qs.addEventListener('input', quick); qs.addEventListener('focus', quick);
  document.addEventListener('pointerdown', e => { if (!qr.hidden && !e.target.closest('.gsearch')) qr.hidden = true; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !qr.hidden) { qs.value = ''; qr.hidden = true; } });

  CA.on('view', v => { if (v === 'directory') { load(false); draw(); } });
  CA.on('login', () => { loaded = false; rows = []; page = 1; fSearch = fDept = fRegion = ''; load(true); });
  CA.on('logout', () => { rows = []; loaded = false; canEdit = false; err = ''; qs.value = ''; qr.hidden = true; root.replaceChildren(); document.querySelectorAll('.modal').forEach(m => m.remove()); });
})();
