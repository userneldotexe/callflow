(() => {
  'use strict';
  const CA = window.CA;

  // =====================================================================
  // 1. SPOKEN NUMBERS  ->  DIGITS   ("nine one one" -> 911, "5 5 5 1 2 3 4" -> 5551234)
  // =====================================================================
  const DW = {zero: 0, oh: 0, o: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9};
  const TN = {ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90};
  const HOM = {to: 2, too: 2, for: 4, fore: 4, won: 1, ate: 8};          // mis-heard digits, only trusted between two digits
  const bw = x => x.toLowerCase().replace(/[.,!?;:]+$/, '');
  const punct = x => (x.match(/[.,!?;:]+$/) || [''])[0];
  function typ(x) {
    const b = bw(x);
    if (/^\d+$/.test(b) || b in DW) return 'D';
    if (b in TN || b === 'hundred' || b === 'thousand') return 'N';
    if (b === 'double' || b === 'triple') return 'M';
    if (b in HOM) return 'H';
    return '';
  }
  function convert(run) {
    const toks = [];
    for (let i = 0; i < run.length; i++) {
      const b = bw(run[i]);
      if (b === 'double' || b === 'triple') {
        const n = bw(run[i + 1] || ''), d = /^\d$/.test(n) ? n : (n in DW ? String(DW[n]) : null);
        if (d === null) return null;
        toks.push(d.repeat(b === 'double' ? 2 : 3)); i++; continue;
      }
      if (b in HOM && !(b in DW) && !(b in TN)) { toks.push(String(HOM[b])); continue; }
      if (/^\d+$/.test(b)) { toks.push(b); continue; }
      if (b in DW) { toks.push(String(DW[b])); continue; }
      toks.push(b);
    }
    if (toks.every(x => /^\d+$/.test(x))) {
      if (run.length < 2) return null;
      const f = bw(run[0]), joined = toks.join('');
      if ((f === 'oh' || f === 'o') && joined.length < 7) return null;
      if (run.every(r => ['oh', 'o'].includes(bw(r)))) return null;
      return joined.length <= 15 ? joined : null;
    }
    if (toks.includes('hundred') || toks.includes('thousand')) {
      let total = 0, cur = 0;
      for (const x of toks) {
        if (/^\d$/.test(x)) cur += Number(x);
        else if (x in TN) cur += TN[x];
        else if (x === 'hundred') cur = (cur || 1) * 100;
        else if (x === 'thousand') { total += (cur || 1) * 1000; cur = 0; }
        else return null;
      }
      return String(total + cur);
    }
    if (toks.length === 1 && toks[0] in TN) return String(TN[toks[0]]);
    if (toks.length === 2 && TN[toks[0]] >= 20 && TN[toks[0]] % 10 === 0 && /^[1-9]$/.test(toks[1])) return String(TN[toks[0]] + Number(toks[1]));
    return null;
  }
  CA.numberize = text => {
    let s = String(text);
    for (let k = 0; k < 4; k++) s = s.replace(/\b([A-Za-z]+)-([A-Za-z]+)\b/g, (m, a, b) => (typ(a) && typ(b)) ? a + ' ' + b : m);
    const w = s.trim().split(/\s+/).filter(Boolean), t = w.map(typ), out = [];
    // mis-heard digits ("to", "for", "won", "ate") only count inside a chain of digits, never at its ends
    for (let i = 0; i < w.length;) {
      if (t[i] !== 'D' && t[i] !== 'H') { i++; continue; }
      let j = i; while (j < w.length && (t[j] === 'D' || t[j] === 'H')) { j++; if (punct(w[j - 1])) break; }
      let a = i, b = j - 1;
      while (a <= b && t[a] === 'H') t[a++] = '';
      while (b >= a && t[b] === 'H') t[b--] = '';
      i = j;
    }
    for (let i = 0; i < w.length;) {
      if (!t[i]) { out.push(w[i++]); continue; }
      let j = i;
      while (j < w.length && t[j]) { j++; if (punct(w[j - 1])) break; }
      const conv = convert(w.slice(i, j));
      if (conv === null) out.push(...w.slice(i, j)); else out.push(conv + punct(w[j - 1]));
      i = j;
    }
    return out.join(' ');
  };
  CA.sentence = text => {
    let s = CA.numberize(text).replace(/\s+/g, ' ').trim();
    if (!s) return '';
    s = s[0].toUpperCase() + s.slice(1);
    s = s.replace(/(?<!\b[a-z] )\bi\b(?! [a-z]\b)/g, 'I');
    if (!/[.?!]$/.test(s)) s += /^(?:who|what|when|where|why|how|is|are|do|does|did|can|could|would|will|may|have|has)\b/i.test(s) ? '?' : '.';
    return s;
  };

  // =====================================================================
  // 2. SHARED PATTERNS
  // =====================================================================
  const EMG = /\b(?:9\s*-?\s*1\s*-?\s*1|nine one one|nine eleven|emergency calls?|emergency center|psap|dispatch|public safety)\b/;
  const IMPACT = /\b(?:outage|down|not working|not receiving|not able|unable|cannot|can't|failed|failure|disrupt(?:ed|ion)?|urgent|all calls|no calls|won't|lost)\b/;
  const NOIMPACT = /\b(?:not affected|no impact|unaffected|still (?:receiving|working|able)|working fine|can still)\b/;
  const CATS = [
    ['Login / access problem', /\b(?:password|log[ -]?in|sign[ -]?in|locked out|account|access|credentials)\b/],
    ['Network / connectivity problem', /\b(?:network|internet|connection|offline|wifi|wi-fi|vpn|latency|dropp\w+|disconnect\w*|dial tone|packet)\b/],
    ['Carrier / trunk / call-routing problem', /\b(?:trunk|sip|carrier|circuit|call routing|rerout\w*|failover|lumen|verizon|att)\b/],
    ['ANI/ALI / location-data problem', /\b(?:ani|ali|location data|phase (?:one|two|1|2)|geolocation|mapping|rapidsos|rebid)\b/],
    ['Phone / audio problem', /\b(?:audio|no sound|can't hear|cannot hear|one[- ]way|echo|headset|softphone|phone|call quality|static|choppy)\b/],
    ['Software / system error', /\b(?:error|software|application|crash\w*|freez\w*|frozen|slow|update|install\w*|server|cad|system)\b/],
    ['Hardware problem', /\b(?:hardware|monitor|keyboard|mouse|computer|workstation|power|battery|cable|router|printer|radio)\b/],
    ['Ticket follow-up', /\b(?:ticket|case number|reference number|follow[ -]?up|status update|tac[- ]?\d+)\b/]
  ];
  const MULTI = /\b(?:everyone|everybody|all (?:of )?(?:our|the) (?:users|agents|staff|positions)|whole (?:center|office|site)|multiple (?:users|agents|positions|sites)|several (?:users|agents|positions)|other users)\b/;
  const SINGLE = /\b(?:just me|only me|only one (?:user|person|position)|my (?:computer|workstation|headset|login|account))\b/;
  const TIME_RE = /\b(?:since (?:this morning|yesterday|last night|last week|today|this afternoon|\d{1,2}(?::\d\d)? ?(?:am|pm)?|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|for (?:the last |about |almost )?\d+ (?:minutes?|hours?|days?)|started (?:at|around) \d{1,2}(?::\d\d)? ?(?:am|pm)?|this morning|yesterday|last night)/;
  const TRIED_RE = /\b(?:tried|restart\w*|reboot\w*|reset|unplug\w*|power cycl\w*)\b/;
  const SITE_RE = /\b(?:site|location|center|office|psap|county|city|station)\b/;
  const FRUSTRATED = /\b(?:frustrat\w*|upset|ridiculous|unacceptable|angry|still waiting|long time|no response)\b/;
  const WANTS = [['a manager', /\b(?:manager|supervisor)\b/], ['a callback', /\b(?:call me back|callback|call back|call us back)\b/], ['a timeframe / ETA', /\b(?:how long|when (?:will|can)|eta|timeframe)\b/], ['an update', /\b(?:any update|status update|update me|keep me posted)\b/]];

  // =====================================================================
  // 3. KNOWLEDGE BASE  (suggested responses)  - edit here
  //   kw: easy mode, any word matches.   all: advanced, every regex must match.
  //   {n} = ", FirstName"   {c} = captured name   pri: higher wins
  // =====================================================================
  const NAME_RE = /\bmy name is ([a-z]+)(?: (?!and\b|from\b|calling\b|with\b|i\b|at\b|i'm\b)([a-z]+))?/;
  const KB = CA.KB = [
    {id: 'emg-impact', title: '911 / emergency impact', pri: 100, urgent: true, all: [EMG, IMPACT], say: "I'm sorry to hear that{n}. I understand how urgent this is, so let me get someone from our Emergency Center to assist us. Is this affecting your ability to receive or handle emergency calls right now?", tip: 'If emergency calls are affected, go to Urgent escalation immediately. Ticket and documentation come after.'},
    {id: 'emg', title: '911 / emergency mention', pri: 90, urgent: true, all: [EMG], say: 'I understand{n}. Just so I have this right, is this affecting your ability to receive or handle emergency calls?', tip: 'Confirm the impact. If emergency calls are affected, escalate to the Emergency Center right away.'},
    {id: 'manager', title: 'Manager request', pri: 80, all: [/\b(?:manager|supervisor|someone else|higher up)\b/], say: 'Of course{n}. Let me see if I can get our manager on the line to assist us. May I place you on a brief hold while I contact them?', tip: 'Ask hold permission first, then follow Manager / transfer in Guidance.'},
    {id: 'frustrated', title: 'Frustrated caller', pri: 75, all: [FRUSTRATED], say: "I understand where you're coming from{n}, and I'm sorry this has taken longer than expected. Let me see what else I can do to help.", tip: 'Acknowledge first. Check the real ticket status before promising anything.'},
    {id: 'ticket-num', title: 'Ticket number given', pri: 73, all: [/\btac[- ]?\d+|\bticket (?:number )?(?:is )?\d+/], say: 'Thank you for confirming. Let me pull up your ticket and check for any updates.', tip: 'Open the ticket and read the real status before answering.'},
    {id: 'ticket', title: 'Ticket follow-up', pri: 72, all: [/\b(?:ticket|case number|reference number|follow[ -]?up|status update)\b/], say: 'I see. Let me pull up your ticket and check for any updates. Do you happen to have the ticket number handy?', tip: 'Verify the caller, then retrieve the ticket.'},
    {id: 'not-fixed', title: 'Still not working', pri: 69, all: [/\b(?:not fixed|not resolved|still not working|still happening|same issue|still having|doesn't work|didn't work|not back)\b/], say: "I'm sorry it's still happening{n}. Just so I have the full picture, what have you tried so far?", tip: 'Record what was already attempted. Escalate if troubleshooting is exhausted.'},
    {id: 'resolved', title: 'Caller says it works', pri: 68, all: [/\b(?:working now|fixed now|resolved now|back up|it works now|all good now|working again|works now)\b/], say: "Glad to hear it's working now{n}. Just to confirm, everything is working fine on your end?", tip: 'Confirm the actual result, then ask permission before closing the ticket.'},
    {id: 'eta', title: 'Asking for timeframe', pri: 66, all: [/\b(?:how long|when (?:will|can)|eta|timeframe|time frame|any update)\b/], say: "I understand you'd like to get this resolved as soon as possible. We don't have a confirmed timeframe just yet, but I'll keep you updated and make sure your ticket stays open until it's resolved.", tip: 'Only give a time if the ticket confirms one.'},
    {id: 'phone', title: 'Callback number given', pri: 65, all: [/\d(?:[\s().-]?\d){6,}/], say: "Okay, I've got that. May I also have your email address?", tip: 'Read the number back to confirm.'},
    {id: 'email', title: 'Email given', pri: 64, all: [/@|\bat\b.{1,30}\bdot (?:com|org|net|gov|edu|us)\b|\bdot (?:com|org|net|gov|edu|us)\b/], say: 'Thank you for confirming. When did you first notice the issue?', tip: 'Spell the email back to confirm.'},
    {id: 'name', title: 'Name given', pri: 62, all: [NAME_RE], cap: NAME_RE, say: "Thank you, {c}. May I ask which company you're calling from?", tip: 'Confirm the name in Full name.'},
    {id: 'company', title: 'Company given', pri: 61, all: [/\b(?:calling from|i'm from|we're from)\b/], say: "Thank you. And what's the best callback number for you?", tip: 'Confirm the company.'},
    {id: 'multi', title: 'Multiple users affected', pri: 55, all: [MULTI], say: "I understand{n}. That sounds like it's affecting more than one person. Let me gather a few more details first. When did you first notice the issue?", tip: 'Wider impact. Ask about emergency-call impact and consider escalation.'},
    {id: 'login', title: 'Login / access issue', pri: 50, all: [/\b(?:password|log[ -]?in|sign[ -]?in|locked out|account|access)\b/], say: "I'm sorry to hear that{n}. Let me look into that for you. Is this happening to just you, or are other users affected too?", tip: 'Get scope, exact error message and start time.'},
    {id: 'network', title: 'Network / connectivity', pri: 48, all: [/\b(?:network|internet|connection|offline|wifi|wi-fi|vpn|latency|dropping|dropped|disconnect\w*|dial tone)\b/], say: 'I see{n}. Let me look into that for you. Which site or location is affected?', tip: 'Capture the site, start time and emergency-call impact.'},
    {id: 'audio', title: 'Phone / audio issue', pri: 46, all: [/\b(?:audio|no sound|can't hear|cannot hear|one[- ]way|echo|headset|softphone|phone|call quality|static|choppy)\b/], say: "I'm sorry to hear that{n}. Let me see how I can help. Is it happening on every call, or only on some of them?", tip: 'Narrow it down: all calls or some, one position or many.'},
    {id: 'software', title: 'Software / system error', pri: 44, all: [/\b(?:error|software|application|app|crash\w*|freez\w*|frozen|slow|update|install\w*|system|server|cad)\b/], say: 'I see. Let me check what we can do about that. Could you tell me exactly what the error says, or what you see on the screen?', tip: 'Record the exact message and which positions are affected.'},
    {id: 'thanks', title: 'Caller thanks you', pri: 35, all: [/\b(?:thank you|thanks|that's all|nothing else|no other)\b/], say: "You're welcome{n}. Is there anything else I can assist you with today?", tip: 'Confirm the ticket number and disposition before ending.'},
    {id: 'bye', title: 'Caller saying goodbye', pri: 30, all: [/\b(?:bye|goodbye|have a good|take care)\b/], say: 'Thank you for calling VIIZ Service Desk. Have a great day!', tip: 'Finish documentation.'},
    {id: 'hello', title: 'Greeting', pri: 25, all: [/\b(?:hello|hi|good morning|good afternoon|good evening)\b/], when: t => t.length < 40, say: 'Thank you for calling VIIZ Service Desk. My name is [Agent]. May I have your first and last name, please?', tip: 'Get the caller details.'},
    {id: 'problem', title: 'General problem', pri: 20, all: [/\b(?:problem|issue|help|trouble|concern)\b/], say: "I'm sorry to hear that. Let me see how I can help. Can you tell me a little more about what's happening?", tip: 'Probe, then pick the call type in Guidance.'}
  ];
  const KB_DEFAULT = {id: 'default', title: 'No exact match', pri: 0, say: "I see. Let me look into that for you. Could you tell me a little more about what's happening?", tip: 'Ask a probing question.'};
  const firstName = () => { const n = String((CA.data || {}).name || '').trim().split(/\s+/)[0]; return n ? n[0].toUpperCase() + n.slice(1) : ''; };
  CA.chooseResponse = (utterance, skip) => {
    const t = String(utterance || '').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
    if (!t) return null;
    let best = null;
    for (const e of KB) {
      if (skip && skip.has(e.id)) continue;
      if (e.when && !e.when(t)) continue;
      const hit = e.kw ? e.kw.some(k => new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(t)) : e.all.every(r => r.test(t));
      if (hit && (!best || e.pri > best.pri)) best = e;
    }
    best = best || KB_DEFAULT;
    let c = '';
    if (best.cap) { const m = t.match(best.cap); if (m) c = m.slice(1).filter(Boolean).join(' ').replace(/\b[a-z]/g, x => x.toUpperCase()); }
    const nm = firstName();
    const reply = CA.personalize(best.say.replace(/\{n\}/g, nm ? ', ' + nm : '').replace(/\{c\}/g, c || 'there'));
    return {reply, next: best.tip, urgent: !!best.urgent, title: best.title, id: best.id, pri: best.pri};
  };

  // =====================================================================
  // 4. AUTO-FILL EXTRACTOR  (name / company / phone / email / ticket)
  //    Keeps context across caller pauses, understands spelling and split names.
  // =====================================================================
  const STOP = new Set(['calling', 'from', 'with', 'having', 'trying', 'just', 'not', 'going', 'still', 'here', 'looking', 'experiencing', 'unable', 'reporting', 'a', 'the', 'an', 'so', 'also', 'really', 'very', 'currently', 'afraid', 'sorry', 'sure', 'okay', 'fine', 'good', 'now', 'at', 'in', 'on', 'morning', 'afternoon', 'evening', 'urgent', 'glad', 'happy', 'i', 'im', "i'm", 'we', 'my', 'our', 'it', 'this', 'that', 'hello', 'hi', 'hey', 'yes', 'no']);
  const CSTOP = new Set(['and', 'but', 'we', 'i', 'our', 'because', 'regarding', 'about', 'for', 'calling', 'have', 'has', 'had', 'is', 'are', 'was', 'were', 'been', 'my', 'so', 'that', 'which', 'who', 'experiencing', 'having', 'reporting', 'cannot', "can't", 'unable', "i'm", 'there', 'it', 'they', 'to', 'since', 'please', 'thank', 'thanks', 'at', 'in', 'on', 'from', 'with', 'here', 'speaking']);
  const NOT_NAME = new Set(['help', 'please', 'thanks', 'thank', 'yeah', 'yep', 'ok', 'um', 'uh', 'well', 'emergency', '911', 'down', 'issue', 'problem', 'outage', 'error', 'phone', 'phones', 'system', 'internet', 'working', 'call', 'calls', 'ticket', 'number', 'email', 'address', 'center', 'county', 'dispatch', 'report', 'follow', 'up', 'update', 'status', 'manager', 'supervisor', 'again', 'nothing', 'everything', 'all', 'who', 'what', 'when', 'where', 'why', 'how', 'can', 'could', 'would', 'will', 'is', 'are', 'was', 'were', 'have', 'has', 'do', 'does', 'did', 'me', 'you', 'your', 'his', 'her', 'their', 'they', 'he', 'she', 'bye', 'goodbye']);
  const title = s => s.replace(/\b[a-z]/g, c => c.toUpperCase());
  const TLDS = '(?:com|org|net|gov|edu|us|ph|io|co|info|biz|me|uk|ca|au|mil|int|tv|app|dev|ai|xyz|online|site|tech)';

  function findName(t, early) {
    const pats = [
      /\bmy (?:full |first )?name(?: is|'s)? ([a-z]+)(?: ([a-z]+))?(?: ([a-z]+))?/,
      /\bthis is ([a-z]+)(?: ([a-z]+))? (?:from|with|calling|at|speaking|of|here)\b/,
      /\bthis is ([a-z]+)(?: ([a-z]+))?$/,
      /\b(?:i am|i'm|im) ([a-z]+)(?: ([a-z]+))? (?:from|with|calling|at|of|here)\b/,
      /\b(?:you(?:'re| are) (?:speaking|talking) (?:with|to)|speaking with|call me|it's|it is) ([a-z]+)(?: ([a-z]+))?(?: (?:from|with|calling|here)\b|$)/,
      /\b([a-z]+)(?: ([a-z]+))? (?:speaking|here)$/
    ];
    for (const re of pats) {
      const m = t.match(re); if (!m) continue;
      const w = m.slice(1).filter(Boolean);
      if (w[0].length < 2 || STOP.has(w[0]) || NOT_NAME.has(w[0])) continue;
      const out = [w[0]];
      for (const x of w.slice(1)) { if (x.length < 2 || CSTOP.has(x) || STOP.has(x) || NOT_NAME.has(x)) break; out.push(x); }
      return title(out.join(' '));
    }
    if (early) {
      const w = t.split(' ');
      if (w.length <= 3 && w.every(x => /^[a-z]{2,}$/.test(x) && !NOT_NAME.has(x) && !STOP.has(x)) && !EMG.test(t) && !IMPACT.test(t) && !CATS.some(c => c[1].test(t))) return title(w.join(' '));
    }
    return '';
  }
  function findCompany(t) {
    const pre = "(?:calling from|calling with|calling on behalf of|(?:i'm|i am|we're|we are|im) (?:from|with|at|calling from)|i work (?:for|at|with)|representing|on behalf of|my company is|company(?: name)? is|organization is|agency is|(?:my name is|this is|i'm|i am|im) [a-z]+(?: [a-z]+)? (?:from|with|at|of)|speaking (?:from|with|at)|here (?:from|at|with))";
    const m = t.match(new RegExp('\\b' + pre + " (?:the )?([a-z0-9&'.-]+(?: [a-z0-9&'.-]+){0,5})"));
    if (!m) return '';
    const out = [];
    for (const w of m[1].split(' ')) { if (CSTOP.has(w)) break; out.push(w.replace(/[.]+$/, '')); if (out.length === 5) break; }
    return out.length ? title(out.join(' ')) : '';
  }
  function fmtPhone(d, plus) {
    if (plus) return '+' + d;
    if (d.length === 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
    if (d.length === 11 && d[0] === '1') return '1-' + d.slice(1, 4) + '-' + d.slice(4, 7) + '-' + d.slice(7);
    if (d.length === 11 && d[0] === '0') return d.slice(0, 4) + '-' + d.slice(4, 7) + '-' + d.slice(7);
    if (d.length === 7) return d.slice(0, 3) + '-' + d.slice(3);
    return d;
  }
  function findEmail(t0) {
    let m = t0.match(/([a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})/);
    if (m) return m[1];
    let t = ' ' + t0 + ' ';
    t = t.replace(/ (?:dot|period|point) /g, ' dot ').replace(/ underscore /g, '_').replace(/ (?:dash|hyphen) /g, '-').replace(/ at the rate(?: of)? /g, ' at ').replace(/ @ /g, ' at ');
    t = t.replace(/\b(?:[a-z0-9] ){2,}[a-z0-9]\b/g, s => s.replace(/ /g, '')).trim();
    const cueM = t.match(/\be-?mail(?: address)?(?: is| would be)? (.*)$/), src = cueM ? cueM[1] : t;
    const domRe = new RegExp('^((?:[a-z0-9-]+ dot )+' + TLDS + '|[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.' + TLDS + ')\\b');
    const parts = src.split(' at ');
    for (let i = 0; i < parts.length - 1; i++) {
      const dm = parts.slice(i + 1).join(' at ').trim().match(domRe); if (!dm) continue;
      const words = parts.slice(0, i + 1).join(' at ').trim().split(' ');
      let loc = [];
      if (cueM) loc = words.slice(-4);
      else { let j = words.length - 1; loc.unshift(words[j]); j--; while (j >= 1 && words[j] === 'dot') { loc.unshift('dot', words[j - 1]); j -= 2; } }
      const clean = x => x.replace(/ dot /g, '.').replace(/\s+/g, '');
      if (!/dot|\./.test(dm[1])) continue;
      const local = clean(loc.join(' '));
      if (local.length < 2) continue;
      return local + '@' + clean(dm[1]);
    }
    return '';
  }
  const findTicket = t => { const m = t.match(/\btac[- ]?(\d{3,})\b/) || t.match(/\bticket (?:number )?(?:is |number is )?(\d{4,})\b/); return m ? 'TAC-' + m[1] : ''; };
  const norm = s => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[,!?]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  const nameWords = t => {
    const p = t.split(/\s+/).filter(Boolean);
    if (p.length > 3 || !p.length || p.some(w => !/^[a-z][a-z'-]+$/.test(w) || STOP.has(w) || NOT_NAME.has(w) || CSTOP.has(w))) return '';
    if (EMG.test(t) || IMPACT.test(t) || CATS.some(c => c[1].test(t))) return '';
    return title(p.join(' '));
  };
  const spelledName = t => { const l = t.replace(/\b(?:spelled|spell|that's|that is)\b/g, '').trim().split(/[\s-]+/); return l.length >= 2 && l.length <= 25 && l.every(w => /^[a-z]$/.test(w)) ? title(l.join('')) : ''; };

  CA.createExtractor = getData => {
    let numBuf = {d: '', t: 0}, nameFlow = {value: '', at: 0}, hist = [], count = 0;
    function phone(s) {
      let digits = '', plus = false;
      const m = s.match(/(\+|plus )?\d(?:[\s().,-]{0,2}\d){6,}/i);
      if (m && !/\b\d{1,3}(?:\.\d{1,3}){3}\b/.test(s) && !/(?:tac|ticket|case|reference)[\s#-]*(?:number )?(?:is )?$/i.test(s.slice(0, m.index))) { digits = m[0].replace(/\D/g, ''); plus = !!m[1]; }
      else if (/^[\d\s().,-]+[.?!]?$/.test(s.trim()) && /\d/.test(s)) {
        const d = s.replace(/\D/g, ''); if (d === '911') return '';
        numBuf = (Date.now() - numBuf.t < 20000) ? {d: numBuf.d + d, t: Date.now()} : {d, t: Date.now()};
        digits = numBuf.d.length >= 7 ? numBuf.d : '';
      }
      return digits.length >= 7 && digits.length <= 15 ? fmtPhone(digits, plus) : '';
    }
    return {
      reset() { numBuf = {d: '', t: 0}; nameFlow = {value: '', at: 0}; hist = []; count = 0; },
      feed(sent) {
        count++;
        const d = getData(), t = norm(sent), now = Date.now(), out = {};
        if (!t) return out;
        const digitsOnly = /^[\d\s().,-]+[.?!]?$/.test(sent.trim());
        if (!digitsOnly && !/\b(?:phone|callback|number|reach)\b/.test(t)) numBuf = {d: '', t: 0};
        hist = hist.filter(x => now - x.at < 30000).slice(-5);
        const context = hist.map(x => x.t).concat(t).join(' ');
        const firstLast = t.match(/\bfirst name(?: is)? (.+?)\s+(?:and )?(?:my )?last name(?: is)? (.+)$/);
        const last = t.match(/\b(?:my )?(?:last name|surname)(?: is|'s)? (.+)$/);
        const explicit = /\b(?:my (?:full |first )?name|this is|i am|i'm|speaking with|call me)\b/.test(t);
        let n = '';
        if (firstLast) { const f = nameWords(firstLast[1]), l = nameWords(firstLast[2]) || spelledName(firstLast[2]); if (f && l) n = f + ' ' + l; }
        else if (last) { const suffix = nameWords(last[1]) || spelledName(last[1]), first = (nameFlow.value || d.name || '').split(' ')[0]; if (first && suffix) n = first + ' ' + suffix; }
        else if (explicit) { const sp = t.match(/\b(?:my (?:full |first )?name(?: is|'s)?|this is|i am|i'm)\s+((?:[a-z][\s-]){1,}[a-z])$/); n = sp ? spelledName(sp[1]) : findName(t, false); }
        else if (nameFlow.value && nameFlow.value.split(' ').length === 1 && now - nameFlow.at < 25000) {
          const cont = spelledName(t) || nameWords(t);
          if (cont && cont.toLowerCase() !== nameFlow.value.toLowerCase() && !/\b(?:inc|llc|corp|company|department|city|logistics|county|agency|police|fire|services)\b/i.test(cont)) n = nameFlow.value + ' ' + cont;
        } else if (count <= 3 && !d.name) n = spelledName(t) || findName(t, true);
        if (n) { out.name = n; nameFlow = {value: n, at: now}; }
        const co = findCompany(t); if (co) { out.company = co; nameFlow = {value: '', at: 0}; }
        const ph = phone(sent); if (ph) out.phone = ph;
        const em = findEmail(t) || ((/\bat\b|@|\bdot\b|\be-?mail\b/.test(context)) ? findEmail(context) : '');
        if (em) out.email = em;
        const tk = findTicket(t); if (tk) out.ticket = tk;
        hist = em ? [] : hist.concat({t, at: now});
        return out;
      },
      interim(live) {
        const t = norm(live), out = {}; if (!t) return out;
        const em = t.match(/\b[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b/); if (em) out.email = em[0];
        const tk = findTicket(t); if (tk && /\btac[- ]?\d{4,}\b/.test(t)) out.ticket = tk;
        return out;
      }
    };
  };

  // =====================================================================
  // 5. PROBLEM ANALYSIS (local, nothing is sent anywhere)
  //    lines: caller sentences + description lines.   ask: map of spiels.
  // =====================================================================
  const SKIP = new Set(['phone', 'email', 'name', 'company', 'thanks', 'bye', 'hello', 'ticket-num', 'eta']);
  const short = (s, n) => s.length > n ? s.slice(0, n) + '…' : s;
  CA.analyze = (lines, d, ask) => {
    const t = lines.join('. ').toLowerCase().replace(/[’‘]/g, "'");
    if (t.length < 12) return {text: '', draft: ''};
    const emg = EMG.test(t), impact = IMPACT.test(t), multi = MULTI.test(t), frustrated = FRUSTRATED.test(t);
    const counts = CATS.map(c => [c[0], c[1], (t.match(new RegExp(c[1].source, 'g')) || []).length]).filter(c => c[2] > 0).sort((a, b) => b[2] - a[2]);
    const top = counts[0], conf = n => n >= 3 ? 'high' : n === 2 ? 'medium' : 'low';
    const wants = WANTS.filter(w => w[1].test(t)).map(w => w[0]);
    let sev = 'NORMAL', why = 'no urgent indicators heard';
    if (emg && impact) { sev = 'CRITICAL'; why = 'possible 911 / emergency-call disruption'; }
    else if (emg) { sev = 'HIGH'; why = 'emergency calls mentioned, impact not confirmed'; }
    else if (multi || frustrated || wants[0] === 'a manager') { sev = 'HIGH'; why = multi ? 'more than one user affected' : frustrated ? 'caller is frustrated' : 'caller asked for a manager'; }
    const probs = [];
    if (emg && impact) probs.push('911 / emergency-call service may be disrupted'); else if (emg) probs.push('Emergency-call related (impact not confirmed)');
    counts.slice(0, 2).forEach(c => probs.push(c[0] + ' (' + conf(c[2]) + ' confidence)'));
    const evRe = top ? top[1] : (emg ? EMG : null);
    const evidence = evRe ? lines.filter(l => evRe.test(l.toLowerCase())).slice(0, 2).map(l => short(l, 110)) : [];
    const scope = [];
    if (emg && impact) scope.push('Emergency-call handling may be affected. Verify now.'); else if (emg) scope.push('Emergency calls mentioned; impact not confirmed.');
    if (multi) scope.push('More than one user or position appears affected.'); else if (SINGLE.test(t)) scope.push('Appears limited to one user.');
    if (d.site) scope.push('Site: ' + d.site + '.');
    const when = t.match(TIME_RE), tried = lines.filter(l => TRIED_RE.test(l.toLowerCase())).slice(0, 2).map(l => short(l, 80));
    const miss = [];
    if (!d.name) miss.push(['caller name', 'name']); if (!d.company) miss.push(['company', 'company']); if (!d.phone) miss.push(['callback number', 'phone']);
    if (!d.email) miss.push(['email', 'email']);
    if (!d.site && !SITE_RE.test(t)) miss.push(['affected site', 'site']);
    if (!d.observed && !when) miss.push(['when it started', 'when']);
    if (!(emg && (impact || NOIMPACT.test(t)))) miss.push(['emergency-call impact', 'impact']);
    if (!TRIED_RE.test(t)) miss.push(['what was already tried', 'tried']);
    const steps = [];
    if (emg && impact) steps.push('Verify emergency-call impact and follow the critical escalation procedure now.');
    if (miss[0] && ask && ask[miss[0][1]]) steps.push('Ask: ' + CA.personalize(ask[miss[0][1]]));
    const kb = CA.chooseResponse(t, SKIP); if (kb && kb.id !== 'default' && !steps.includes(kb.next)) steps.push(kb.next);
    if (wants.length) steps.push('Caller asked for ' + wants.join(', ') + '. Answer only with confirmed information.');
    const subject = (sev === 'CRITICAL' ? '[911 impact] ' : '') + (top ? top[0] : (emg ? 'Emergency-call concern' : 'Caller concern')) + (d.company ? ' - ' + d.company : d.site ? ' - ' + d.site : '');
    const who = [d.name, d.company ? 'from ' + d.company : ''].filter(Boolean).join(' ') || 'Caller';
    let draft = who + ' reported ' + (top ? top[0].toLowerCase() : (emg ? 'an emergency-call concern' : 'a concern')) + (evidence[0] ? ': "' + evidence[0].replace(/[.]+$/, '') + '"' : '') + '.';
    if (when) draft += ' Reported timing: ' + when[0] + '.';
    if (scope.length) draft += ' ' + scope.join(' ');
    if (tried[0]) draft += ' Already tried: "' + tried[0].replace(/[.]+$/, '') + '".';
    if (d.phone) draft += ' Callback: ' + d.phone + '.';
    const text = [
      'Severity: ' + sev + ' (' + why + ')',
      'Likely problem: ' + (probs.join('; ') || 'Not clear yet. Keep asking questions.'),
      evidence.length ? 'Evidence: ' + evidence.map(e => '"' + e + '"').join(' | ') : '',
      'Scope / impact: ' + (scope.join(' ') || 'Not stated yet.'),
      when ? 'Timeline: ' + when[0] : '',
      tried.length ? 'Already tried: ' + tried.map(e => '"' + e + '"').join(' | ') : '',
      wants.length ? 'Caller asked for: ' + wants.join(', ') : '',
      'Still missing: ' + (miss.slice(0, 6).map(m => m[0]).join(', ') || 'nothing critical'),
      'Next steps:\n' + (steps.slice(0, 4).map((s, i) => (i + 1) + ') ' + s).join('\n') || '1) Keep gathering details.'),
      'Suggested subject: ' + subject,
      'Draft description: ' + draft
    ].filter(Boolean).join('\n');
    return {text, draft};
  };
})();
