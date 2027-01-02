(() => {
  'use strict';
  const {$, h} = CA;
  const san = s => String(s || '').replace(/[^A-Za-z0-9]+/g, '').slice(0, 30);
  const mmss = s => { s = Number(s) || 0; const hr = Math.floor(s / 3600); return (hr ? hr + ':' : '') + String(Math.floor(s / 60) % 60).padStart(hr ? 2 : 1, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const mb = b => b ? (b / 1048576).toFixed(1) + ' MB' : '—';
  const baseName = p => String(p || '').split('/').pop();
  const signed = async (path, dl) => {
    const r = await CA.storage('object/sign/recordings/' + path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({expiresIn: 300})});
    if (!r.ok) throw new Error('sign');
    return CA.cfg.SUPABASE_URL + '/storage/v1' + (await r.json()).signedURL + (dl ? '&download=' + encodeURIComponent(dl) : '');
  };

  // ---------- save after a call: audio + transcript + database row ----------
  // File name format:  Username(agent)_Company(caller)-YYYYMMDD-HHMMSS   (Eastern time, call start)
  CA.saveRecording = async job => {
    const uid = CA.user.id, agent = san(CA.user.username || CA.user.display_name) || 'agent', comp = san(job.company) || 'NoCompany';
    let base = agent + '_' + comp + '-' + CA.etStamp(job.startedAt);
    const ext = String(job.type).includes('mp4') ? 'm4a' : 'webm';
    try {
      CA.toast('Saving recording…');
      const put = (name, body, type) => CA.storage('object/recordings/' + uid + '/' + name, {method: 'POST', body, headers: {'Content-Type': type, 'x-upsert': 'false'}, referrerPolicy: 'no-referrer'});
      const atype = String(job.type).split(';')[0] || 'audio/webm';
      let a = await put(base + '.' + ext, job.blob, atype);
      if (!a.ok && (a.status === 400 || a.status === 409)) { base += '-' + Math.random().toString(36).slice(2, 5); a = await put(base + '.' + ext, job.blob, atype); }
      if (!a.ok) throw new Error('audio');
      const t = await put(base + '.txt', new Blob([job.transcript || ''], {type: 'text/plain;charset=utf-8'}), 'text/plain;charset=utf-8');
      await CA.rest('recordings', {method: 'POST', prefer: 'return=minimal', body: {
        owner_id: uid, agent_username: CA.user.username, agent_name: CA.user.display_name, company: job.company || null, caller_name: job.caller || null, ticket: job.ticket || null,
        audio_path: uid + '/' + base + '.' + ext, transcript_path: t.ok ? uid + '/' + base + '.txt' : null,
        started_at: new Date(job.startedAt).toISOString(), duration_sec: job.durationSec, size_bytes: job.blob.size}});
      CA.toast('Recording saved to Recordings'); CA.log('recording_saved', base + '.' + ext);
      if (CA.view === 'recordings') list();
    } catch (_) {
      // never lose a call: download both files to this computer
      for (const [blob, name] of [[job.blob, base + '.' + ext], [new Blob([job.transcript || ''], {type: 'text/plain'}), base + '.txt']]) {
        const u = URL.createObjectURL(blob), a = h('a', {href: u, download: name}); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
      }
      CA.toast('Cloud save failed. The recording and transcript were downloaded to this computer.');
    }
  };

  // ---------- Recordings page ----------
  const root = $('view-recordings');
  let items = [], sel = null, loading = false;
  root.append(h('div', {class: 'rec'},
    h('div', {class: 'card'}, h('div', {class: 'card-h'}, h('div', {}, h('h2', {id: 'recHead', text: 'Saved recordings'}), h('div', {class: 'small', id: 'recCount'})), h('button', {class: 'btn sm primary', type: 'button', text: 'Refresh', onclick: () => list()})), h('div', {id: 'recList'})),
    h('div', {id: 'recViewer'}, h('div', {class: 'card'}, h('div', {class: 'card-b muted', text: 'Select a recording to play it and read its transcript.'})))));

  async function list() {
    if (!CA.user || loading) return;
    loading = true; $('recHead').textContent = CA.adminMode ? 'All recordings (admin)' : 'Saved recordings';
    $('recList').replaceChildren(h('div', {class: 'card-b muted', text: 'Loading…'}));
    try {
      const q = CA.adminMode ? 'recordings?select=*&order=started_at.desc&limit=500' : 'recordings?select=*&owner_id=eq.' + CA.user.id + '&user_deleted_at=is.null&order=started_at.desc&limit=500';
      items = (await CA.rest(q)) || [];
      $('recCount').textContent = items.length + ' recording(s)';
      draw();
    } catch (_) { $('recCount').textContent = ''; $('recList').replaceChildren(h('div', {class: 'card-b small error', text: 'Could not load recordings. Run the Supabase SQL step, then sign in again.'})); }
    loading = false;
  }
  function draw() {
    const box = $('recList');
    if (!items.length) { box.replaceChildren(h('div', {class: 'card-b muted', text: 'No saved recordings yet.'})); return; }
    box.replaceChildren(...items.map(r => h('div', {class: 'ritem' + (sel && sel.id === r.id ? ' sel' : '')},
      h('b', {text: CA.etShort(Date.parse(r.started_at))}),
      h('div', {class: 'sub', text: (r.caller_name || 'Unknown caller') + (r.company ? ' · ' + r.company : '') + ' · Ticket: ' + (r.ticket || 'N/A')}),
      h('div', {class: 'sub'}, mmss(r.duration_sec) + ' · ' + mb(r.size_bytes), CA.adminMode ? h('span', {}, ' · ', h('span', {class: 'chip a', text: r.agent_username || r.agent_name || 'agent'}), r.user_deleted_at ? h('span', {class: 'chip w', text: 'Deleted by user'}) : '') : ''),
      h('div', {class: 'row'}, h('button', {class: 'btn sm', type: 'button', text: 'Open', onclick: () => open(r)}), h('button', {class: 'btn sm', type: 'button', text: 'Download', onclick: () => dl(r)}), h('button', {class: 'btn sm danger', type: 'button', text: CA.adminMode ? 'Delete permanently' : 'Delete', onclick: () => del(r)})))));
  }
  const parse = text => { const out = []; for (const b of String(text).split(/\n\n+/)) { const m = b.match(/^\[(\d\d:\d\d:\d\d)\] (Agent|Caller|Note): ([\s\S]*)$/); if (m) out.push({t: m[1], who: m[2], text: m[3].trim()}); } return out; };
  async function dl(r) { try { const a = h('a', {href: await signed(r.audio_path, baseName(r.audio_path))}); document.body.append(a); a.click(); a.remove(); CA.log('audio_downloaded', r.audio_path); } catch (_) { CA.toast('Download failed.'); } }
  async function open(r) {
    sel = r; draw();
    const name = baseName(r.audio_path), audio = h('audio', {controls: true, preload: 'metadata'});
    const speed = h('select', {style: 'width:auto', 'aria-label': 'Playback speed', onchange: e => { audio.playbackRate = Number(e.target.value); }}, [0.75, 1, 1.25, 1.5, 2].map(v => h('option', {value: v, text: v + 'x', selected: v === 1})));
    const tr = h('div', {class: 'turns'}, h('div', {class: 'card-b muted', text: 'Loading transcript…'}));
    let transcriptText = '';
    $('recViewer').replaceChildren(
      h('div', {class: 'card'}, h('div', {class: 'card-b'}, h('h2', {text: name}),
        h('div', {class: 'chips', style: 'margin-top:8px'}, h('span', {class: 'chip a', text: 'Agent: ' + (r.agent_name || r.agent_username || '—')}), h('span', {class: 'chip c', text: 'Caller: ' + (r.caller_name || '—')}), r.company ? h('span', {class: 'chip', text: r.company}) : '', h('span', {class: 'chip', text: 'Ticket: ' + (r.ticket || 'N/A')}), h('span', {class: 'chip', text: 'Started: ' + CA.etFull(Date.parse(r.started_at)) + ' ' + CA.zone()}), h('span', {class: 'chip', text: mmss(r.duration_sec) + ' · ' + mb(r.size_bytes)})),
        h('div', {class: 'player'}, audio, speed, h('button', {class: 'btn sm', type: 'button', text: 'Download audio', onclick: () => dl(r)})))),
      h('div', {class: 'card'}, h('div', {class: 'card-h'}, h('h2', {text: 'Transcript (Agent + Caller)'}), h('div', {class: 'row'},
        h('button', {class: 'btn sm', type: 'button', text: 'Copy', onclick: () => transcriptText && CA.copy(transcriptText)}),
        h('button', {class: 'btn sm', type: 'button', text: 'Download transcript', onclick: () => { if (!transcriptText) return; const u = URL.createObjectURL(new Blob([transcriptText], {type: 'text/plain;charset=utf-8'})), a = h('a', {href: u, download: name.replace(/\.[^.]+$/, '') + '.txt'}); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000); CA.log('transcript_downloaded', r.audio_path); }}))), tr));
    try {
      audio.src = await signed(r.audio_path); CA.log('recording_opened', r.audio_path);
      if (!r.transcript_path) { tr.replaceChildren(h('div', {class: 'card-b muted', text: 'No transcript was saved for this recording.'})); return; }
      const res = await CA.storage('object/authenticated/recordings/' + r.transcript_path);
      transcriptText = res.ok ? await res.text() : '';
      const turns = parse(transcriptText);
      tr.replaceChildren(...(turns.length ? turns.map(x => h('div', {class: 'turn ' + x.who}, h('span', {class: 't', text: x.t}), h('div', {}, h('b', {text: x.who}), h('span', {text: x.text})))) : [h('div', {class: 'card-b muted', text: transcriptText ? transcriptText : 'No transcript available.'})]));
    } catch (_) { tr.replaceChildren(h('div', {class: 'card-b small error', text: 'Unable to load this recording.'})); }
  }
  async function del(r) {
    const admin = CA.adminMode && CA.user.role === 'admin';
    if (!confirm(admin ? 'Permanently delete this recording and its transcript for everyone? This cannot be undone.' : 'Remove this recording from your list? An administrator will still be able to access it.')) return;
    try {
      if (admin) {
        const x = await CA.storage('object/recordings', {method: 'DELETE', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({prefixes: [r.audio_path, r.transcript_path].filter(Boolean)})});
        if (!x.ok) throw new Error('storage');
        await CA.rest('recordings?id=eq.' + r.id, {method: 'DELETE'}); CA.log('recording_deleted_by_admin', r.audio_path);
      } else { await CA.rest('rpc/hide_recording', {method: 'POST', body: {p_id: r.id}}); CA.log('recording_deleted_by_user', r.audio_path); }
      if (sel && sel.id === r.id) { sel = null; $('recViewer').replaceChildren(h('div', {class: 'card'}, h('div', {class: 'card-b muted', text: 'Select a recording to play it and read its transcript.'}))); }
      list();
    } catch (_) { CA.toast('Delete failed. Run the Supabase SQL step and sign in again.'); }
  }

  // ---------- Activity log (admin mode) ----------
  const act = $('view-activity');
  async function loadActivity() {
    act.replaceChildren(h('div', {class: 'card'}, h('div', {class: 'card-h'}, h('h2', {text: 'Activity log (admin)'}), h('button', {class: 'btn sm primary', type: 'button', text: 'Refresh', onclick: loadActivity})), h('div', {class: 'card-b', id: 'actBody'}, h('span', {class: 'muted', text: 'Loading…'}))));
    try {
      const list2 = (await CA.rest('activity_log?select=at,actor_name,action,target,detail&order=at.desc&limit=300')) || [];
      $('actBody').replaceChildren(list2.length ? h('div', {class: 'twrap'}, h('table', {}, h('thead', {}, h('tr', {}, ['Time (' + CA.zone() + ')', 'User', 'Action', 'Target', 'Detail'].map(t => h('th', {text: t})))),
        h('tbody', {}, list2.map(e => h('tr', {}, h('td', {text: CA.etShort(Date.parse(e.at))}), h('td', {text: e.actor_name || '—'}), h('td', {text: String(e.action).replace(/_/g, ' ')}), h('td', {text: baseName(e.target) || '—'}), h('td', {text: e.detail || ''})))))) : h('span', {class: 'muted', text: 'No activity recorded yet.'}));
    } catch (_) { $('actBody').replaceChildren(h('span', {class: 'small error', text: 'Could not load the activity log. Run the Supabase SQL step and sign in again.'})); }
  }

  CA.on('view', v => { if (v === 'recordings') list(); else if (v === 'activity') loadActivity(); });
  CA.on('admin', () => { if (CA.view === 'recordings') list(); });
  CA.on('logout', () => { items = []; sel = null; $('recList').replaceChildren(); $('recViewer').replaceChildren(); act.replaceChildren(); });
})();
