(() => {
  'use strict';
  const {$, h} = CA;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const LANG = 'en-US', OPTS = {langs: [LANG], processLocally: true};
  const AGENT_TRANSCRIPT = true;   // set to false if caller captions misbehave on your PC
  const isMac = /Mac/i.test(navigator.platform || '');

  let ready = false, supportMsg = 'Checking…', packState = 'unknown';
  let stream = null, micStream = null, mode = 'off';            // off | preview | call
  let callerRec = null, agentRec = null;
  let capLines = [], interim = '', tLog = [];
  let recorder = null, chunks = [], bytes = 0, mixCtx = null, finalizing = false;
  let callStart = 0, perf0 = 0, durT = 0, meterCtx = null, meterT = 0;

  const connected = () => !!(stream && stream.getAudioTracks().some(t => t.readyState === 'live'));

  // ---------- UI state ----------
  function refresh() {
    const c = connected(), call = mode === 'call';
    $('btnStart').disabled = !ready || call || finalizing || !CA.user;
    $('btnStop').disabled = !call;
    $('btnAudio').disabled = (!ready && !c) || call || finalizing;
    $('newCaller').disabled = call || finalizing;
    const pill = $('btnAudio');
    pill.className = 'pill' + (call ? ' rec' : c ? ' ok' : '');
    $('audioText').textContent = call ? 'Recording' : finalizing ? 'Saving…' : c ? 'Audio: Connected' : ready ? 'Connect audio' : supportMsg;
    const st = $('capState');
    st.className = 'status' + (call ? ' rec' : c ? ' live' : '');
    st.textContent = call ? 'Recording call' : c ? 'Live transcript' : 'Not connected';
    $('btnPack').hidden = packState !== 'downloadable' || typeof (SR && SR.install) !== 'function';
  }
  function renderCaps() {
    const box = $('caps');
    if (!capLines.length && !interim) { box.replaceChildren(h('span', {class: 'muted', text: connected() ? 'Listening…' : 'Connect audio to see live captions.'})); return; }
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.replaceChildren(...capLines.slice(-200).map(l => l.sys ? h('div', {class: 'cl sys', text: l.text}) : h('div', {class: 'cl'}, h('span', {class: 'ts', text: CA.etClock(l.at)}), l.text)), interim ? h('div', {class: 'cl int', text: interim}) : '');
    if (near) box.scrollTop = box.scrollHeight;
  }
  let capSize = 16;
  try { const v = Number(localStorage.getItem('cfCapSize')); if (v >= 12 && v <= 40) capSize = v; } catch (_) {}
  const applySize = d => { capSize = Math.max(12, Math.min(40, capSize + d)); $('caps').style.setProperty('--cap', capSize + 'px'); try { localStorage.setItem('cfCapSize', String(capSize)); } catch (_) {} };
  applySize(0); $('capMinus').onclick = () => applySize(-2); $('capPlus').onclick = () => applySize(2);

  // ---------- browser support ----------
  async function checkSupport() {
    ready = false; supportMsg = 'Checking…'; refresh();
    try {
      if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) throw new Error('Audio capture needs a secure (https) page.');
      if (!SR || !('processLocally' in SR.prototype) || typeof SR.available !== 'function') throw new Error('Use a recent Chrome or Edge.');
      packState = await SR.available(OPTS);
      if (packState === 'available') { ready = true; supportMsg = 'Connect audio'; }
      else throw new Error(packState === 'downloadable' ? 'English speech pack not installed' : packState === 'downloading' ? 'Speech pack downloading…' : 'English captions unavailable');
    } catch (e) { supportMsg = e.message || 'Captions unavailable'; }
    refresh();
  }
  $('btnPack').onclick = async () => { $('btnPack').disabled = true; try { await SR.install(OPTS); } catch (_) {} $('btnPack').disabled = false; checkSupport(); };

  // ---------- speech recognizer (caller on system audio, agent on mic) ----------
  const clean = t => String(t || '').replace(/<\/?s>/gi, ' ').replace(/\s+/g, ' ').trim();
  function runRecognizer(track, o) {
    let dead = false, r = null, restarts = [];
    const start = () => {
      if (dead || track.readyState !== 'live') return;
      const x = new SR(); try { x.processLocally = true; } catch (_) {}
      if (x.processLocally !== true) { dead = true; if (o.onFail) o.onFail('local processing unavailable'); return; }
      x.lang = LANG; x.continuous = true; x.interimResults = !!o.interim; x.maxAlternatives = 1; r = x;
      let processed = 0;
      x.onresult = e => {
        if (dead || r !== x) return;
        let inter = '';
        for (let i = 0; i < e.results.length; i++) {
          const res = e.results[i], t = clean(res[0] && res[0].transcript);
          if (res.isFinal) { if (i >= processed) { processed = i + 1; if (t) o.onFinal(t); } } else inter += ' ' + t;
        }
        if (o.interim) o.onInterim(inter.trim());
      };
      x.onerror = ev => { if (dead || r !== x) return; if (['not-allowed', 'service-not-allowed', 'language-not-supported', 'audio-capture'].includes(ev.error)) { dead = true; if (o.onFail) o.onFail(ev.error); } };
      x.onend = () => {
        if (dead || r !== x) return; r = null;
        const n = Date.now(); restarts = restarts.filter(t => n - t < 60000); restarts.push(n);
        if (restarts.length > 8) { dead = true; if (o.onFail) o.onFail('keeps restarting'); return; }
        setTimeout(start, 150);
      };
      try { x.start(track); } catch (_) { dead = true; if (o.onFail) o.onFail('could not start'); }
    };
    start();
    return {stop() { dead = true; const x = r; r = null; if (x) { x.onresult = x.onerror = x.onend = null; try { x.abort(); } catch (_) {} } }};
  }
  const stopCaller = () => { if (callerRec) { callerRec.stop(); callerRec = null; } };
  const stopAgent = () => { if (agentRec) { agentRec.stop(); agentRec = null; } };
  function startCaller() {
    stopCaller();
    const t = stream && stream.getAudioTracks()[0]; if (!t) return;
    callerRec = runRecognizer(t, {
      interim: true,
      onFinal: text => {
        const line = CA.sentence(text), at = CA.nowMs();
        capLines.push({at, text: line}); interim = ''; renderCaps();
        if (mode === 'call') { tLog.push({at, who: 'Caller', text: line}); CA.autofill(line); CA.suggest(line); CA.analysisSoon(); }
      },
      onInterim: txt => {
        interim = txt ? CA.numberize(txt) : ''; renderCaps();
        if (mode === 'call' && interim) { CA.autofillInterim(interim); if (!CA.hasSuggestion()) CA.suggest(interim); }
      },
      onFail: why => { CA.toast('Captions stopped: ' + why); }
    });
  }
  function startAgent() {
    const mt = micStream && micStream.getAudioTracks()[0];
    if (!AGENT_TRANSCRIPT || !mt || !SR) return;
    agentRec = runRecognizer(mt, {interim: false, onFinal: t => tLog.push({at: CA.nowMs(), who: 'Agent', text: CA.sentence(t)}), onInterim() {}});
  }

  // ---------- level meter ----------
  function startMeter(track) {
    stopMeter();
    try {
      const AC = window.AudioContext || window.webkitAudioContext; meterCtx = new AC();
      const an = meterCtx.createAnalyser(); an.fftSize = 1024;
      meterCtx.createMediaStreamSource(new MediaStream([track])).connect(an);
      const buf = new Float32Array(an.fftSize);
      meterT = setInterval(() => { an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; const db = 20 * Math.log10(Math.max(Math.sqrt(s / buf.length), 1e-8)); $('audioLvl').style.width = Math.max(0, Math.min(100, (db + 60) * 100 / 60)) + '%'; }, 150);
    } catch (_) {}
  }
  function stopMeter() { clearInterval(meterT); meterT = 0; if (meterCtx) { meterCtx.close().catch(() => {}); meterCtx = null; } $('audioLvl').style.width = '0'; }

  // ---------- connect / disconnect ----------
  async function connect() {
    if (!CA.user) return false;
    if (connected()) return true;
    if (!ready) { await checkSupport(); if (!ready) return false; }
    $('audioText').textContent = 'Choose what to share…';
    try {
      const src = isMac ? {surface: 'browser', c: {}} : {surface: 'monitor', c: {systemAudio: 'include', windowAudio: 'system'}};
      const sel = await navigator.mediaDevices.getDisplayMedia(Object.assign({video: {displaySurface: src.surface, frameRate: {max: 1}, width: {max: 320}, height: {max: 180}}, audio: true, selfBrowserSurface: 'exclude'}, src.c));
      const a = sel.getAudioTracks()[0];
      if (!a) { sel.getTracks().forEach(t => t.stop()); CA.toast('No audio was shared. Tick "Share system audio" and try again.'); refresh(); return false; }
      stream = sel;
      sel.getTracks().forEach(t => t.addEventListener('ended', () => { if (stream === sel) disconnect('Audio sharing ended.'); }, {once: true}));
      try { micStream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true}}); }
      catch (_) { micStream = null; CA.toast('Microphone unavailable: calls will record caller audio only.'); }
      mode = 'preview'; startMeter(a); startCaller(); renderCaps(); refresh();
      return true;
    } catch (err) { CA.toast(err.name === 'NotAllowedError' ? 'Sharing canceled or denied.' : 'Unable to connect audio.'); refresh(); return false; }
  }
  function disconnect(msg) {
    if (mode === 'call') stopCall();
    stopCaller(); stopAgent(); stopMeter();
    const s = stream; stream = null; if (s) s.getTracks().forEach(t => t.stop());
    if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
    mode = 'off'; interim = ''; renderCaps(); refresh(); if (msg) CA.toast(msg);
  }
  $('btnAudio').onclick = () => (connected() ? disconnect('Audio disconnected.') : connect());

  // ---------- call (record + transcript + auto-fill) ----------
  function closeMix() { if (mixCtx) { mixCtx.close().catch(() => {}); mixCtx = null; } }
  function beginRecording(track) {
    if (typeof MediaRecorder !== 'function') throw new Error('no recorder');
    const mic = micStream && micStream.getAudioTracks()[0]; let rs = new MediaStream([track]);
    if (mic) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext; mixCtx = new AC(); mixCtx.resume().catch(() => {});
        const dest = mixCtx.createMediaStreamDestination();
        mixCtx.createMediaStreamSource(new MediaStream([track])).connect(dest);
        mixCtx.createMediaStreamSource(new MediaStream([mic])).connect(dest);
        rs = dest.stream;
      } catch (_) { closeMix(); rs = new MediaStream([track]); }
    }
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t));
    chunks = []; bytes = 0; recorder = new MediaRecorder(rs, type ? {mimeType: type} : {});
    recorder.ondataavailable = e => { if (e.data.size) { chunks.push(e.data); bytes += e.data.size; if (bytes > 45 * 1024 * 1024 && mode === 'call') { CA.toast('Recording size limit reached. Ending the call.'); stopCall(); } } };
    recorder.start(1000);
  }
  function turns() {
    const out = [];
    for (const x of tLog.slice().sort((a, b) => a.at - b.at)) {
      const t = out[out.length - 1];
      if (t && t.who === x.who && x.at - t.last < 8000) { t.text += ' ' + x.text; t.last = x.at; } else out.push({who: x.who, at: x.at, last: x.at, text: x.text});
    }
    return out;
  }
  // Saved transcript is grouped by speaker turn (not sentence by sentence).
  function buildTranscript(startedAt) {
    const d = CA.data, t = turns();
    const head = ['CallAssist transcript', 'Agent: ' + (CA.user.display_name || ''), 'Agent username: ' + (CA.user.username || ''), 'Caller: ' + (d.name || 'Not captured'), 'Company: ' + (d.company || 'Not captured'), 'Ticket: ' + (CA.ticket() || 'N/A'), 'Started: ' + CA.etFull(startedAt) + ' ' + CA.zone()];
    const body = t.map(x => '[' + CA.etClock(x.at) + '] ' + x.who + ': ' + x.text);
    if (!tLog.some(x => x.who === 'Agent')) body.push('[' + CA.etClock(CA.nowMs()) + '] Note: No agent speech was transcribed.');
    return head.join('\n') + '\n\n' + body.join('\n\n') + '\n';
  }
  function tickDur() {
    const s = mode === 'call' ? Math.floor((performance.now() - perf0) / 1000) : null; if (s === null) return;
    const hr = Math.floor(s / 3600);
    $('caDur').textContent = (hr ? String(hr).padStart(2, '0') + ':' : '') + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }
  async function startCall() {
    if (!CA.user || mode === 'call' || finalizing) return;
    if (!connected() && !(await connect())) return;
    const track = stream && stream.getAudioTracks()[0];
    if (!ready || !track || track.readyState !== 'live') { CA.toast('Audio is not connected.'); return; }
    capLines = []; interim = ''; tLog = []; renderCaps();     // captions section is cleared and restarts for the call
    CA.resetCallState(); CA.markCallStart();
    callStart = CA.nowMs(); perf0 = performance.now(); mode = 'call';
    try { beginRecording(track); } catch (_) { mode = 'preview'; CA.toast('This browser cannot record audio.'); refresh(); return; }
    startCaller(); startAgent();
    clearInterval(durT); durT = setInterval(tickDur, 250); tickDur(); refresh(); CA.log('call_started');
  }
  function stopCall() {
    if (mode !== 'call') return;
    stopAgent();
    const meta = {startedAt: callStart, endedAt: CA.nowMs(), durationSec: Math.round((performance.now() - perf0) / 1000), company: CA.data.company || '', caller: CA.data.name || '', ticket: CA.ticket(), transcript: buildTranscript(callStart)};
    mode = 'preview'; clearInterval(durT); durT = 0;
    capLines.push({sys: true, text: 'Call ended · live captions only'}); renderCaps();
    const r = recorder; recorder = null; finalizing = true; refresh();
    const done = () => { closeMix(); finalizing = false; const type = (r && r.mimeType) || 'audio/webm'; const blob = new Blob(chunks, {type}); const n = bytes; chunks = []; refresh(); if (n > 0 && CA.user) CA.saveRecording(Object.assign({blob, type}, meta)); else CA.toast('No audio was recorded.'); };
    if (r && r.state !== 'inactive') { r.onstop = done; try { r.stop(); } catch (_) { done(); } } else done();
    if (connected()) startCaller();
  }
  $('btnStart').onclick = startCall; $('btnStop').onclick = stopCall;
  window.addEventListener('keydown', e => {
    if (!CA.user || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'F1') { e.preventDefault(); startCall(); } else if (e.key === 'F2') { e.preventDefault(); stopCall(); }
  }, true);
  window.addEventListener('beforeunload', e => { if (mode === 'call') { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pagehide', () => { try { stopCaller(); stopAgent(); if (stream) stream.getTracks().forEach(t => t.stop()); if (micStream) micStream.getTracks().forEach(t => t.stop()); } catch (_) {} });

  // typed words -> suggestion
  $('capType').addEventListener('keydown', e => { if (e.key === 'Enter') { const v = e.target.value.trim(); if (v) { CA.suggest(v, true); e.target.value = ''; } } });

  CA.callLines = () => (mode === 'call' ? capLines.filter(l => !l.sys).map(l => l.text) : []);
  CA.callActive = () => mode === 'call';
  CA.on('login', () => { checkSupport(); });
  CA.on('logout', () => {          // sign-out discards any call in progress
    if (mode === 'call') { const r = recorder; recorder = null; if (r) { r.onstop = null; try { r.stop(); } catch (_) {} } mode = 'preview'; clearInterval(durT); chunks = []; closeMix(); }
    finalizing = false; disconnect(); capLines = []; tLog = []; $('caDur').textContent = '00:00'; renderCaps();
  });
  CA.on('data', () => {});
  $('newCaller').addEventListener('click', () => { $('caDur').textContent = '00:00'; }, true);
  refresh(); renderCaps();
})();
