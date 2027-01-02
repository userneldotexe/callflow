(() => {
  'use strict';
  const {$, h} = CA;

  // ===== Spiels (edit wording here) =====
  const groups = CA.groups = [
    ['Opening', ["Thank you for calling VIIZ Service Desk. My name is [Agent]. May I have your first and last name, please?"]],
    ['Empathy and acknowledgment', ["I'm sorry to hear that. Let me see how I can help.", "I understand. Let me look into that for you.", "I understand how urgent this is. Let me get someone to assist us.", "I see. Let me check what we can do about that."]],
    ['After the caller provides information', ["Alright, thank you.", "I appreciate that.", "Okay, I've got that.", "Thank you for confirming.", "Thank you for clarifying."]],
    ['Requesting caller information', ["May I ask which company you're calling from?", "What's the best callback number for you?", "In case we get disconnected, what's the best number to reach you?", "May I also have your email address?", "When did you first notice the issue?", "Do you happen to have a ticket number for this?", "Which site or location is affected?"]],
    ['Probing and clarification', ["Have you tried anything so far to resolve it?", "Just to make sure I understood correctly, you're saying that [Issue], right?", "Is this affecting your ability to receive or handle emergency calls?", "I'm sorry, could you repeat that for me?", "Could you spell that out for me, please?"]],
    ['Reassurance and transitions', ["Let me check on that real quick.", "I'll look into this further.", "Let me gather a few more details first.", "Let me get someone from our team to assist us."]],
    ['Creating and updating tickets', ["Let me create a ticket for this so we have it documented.", "I'll go ahead and create a ticket for your concern.", "May I have about three minutes to get this documented?", "I've created ticket TAC-[Number] for your reference.", "Let me pull up your ticket and check for any updates.", "I'll add that information to your existing ticket."]],
    ['Placing the caller on hold', ["May I place you on a brief hold while I check on this?", "Would it be alright if I placed you on hold for about three minutes?", "You're welcome to stay on the line while I check."]],
    ['Returning from hold', ["Thank you for waiting.", "Thank you for your patience."]],
    ['Troubleshooting', ["Let's try a few things and see if that helps.", "Could you try this for me?"]],
    ['911 / Emergency Center concerns', ["I'm sorry to hear that. Let me get someone from our Emergency Center to assist us.", "I understand the urgency. I'll reach out to our Emergency Center right away.", "I'll also create a ticket so we have your concern documented.", "I'm sending a message to our Emergency Center now.", "I've reached out to the team. May I have about five minutes while we wait for a response?", "I'll keep you updated while we wait for their response.", "Let me get someone from our Emergency Center to assist us. In the meantime, I'll create a ticket to document your concern.", "I'm now sending a message to the Emergency Call Center regarding your concern.", "I've sent a message to the team. Let's allow approximately five minutes for someone to respond."]],
    ['No response and manager escalation', ["We haven't heard back from the team yet. Let me reach out to their manager directly.", "Let me see if I can get their manager on the line to assist us.", "May I place you on a brief hold while I contact the manager?", "I'm still trying to get someone on the line for you. Thank you for your patience.", "It appears that we haven't received a response yet. Let me contact their manager for further assistance. May I place you on hold, or would you prefer to stay on the line while I coordinate with the manager?", "May I place you on a brief hold while I contact the manager to assist us further? Please allow at least five minutes."]],
    ['Warm transfer', ["Hi, Joseph. This is [Agent] from the Service Desk. I have [Name] from [Company] on the line regarding [Issue]. Their callback number is [Phone], their email is [Email], and the ticket number is [Ticket]. Would you be able to assist them?", "Hi, [Name]. Thank you for waiting. I have our manager, Joseph Nelson, on the line to assist you further.", "I've already provided him with the details of your concern, so I'll go ahead and connect you.", "Joseph, I have [Name] on the line with us now.", "I'll leave you both to continue. Thank you.", "Hi, Jnelson. I have a caller on the line who requires assistance. The caller's name is [Name], representing [Company]. Their callback number is [Phone], and their email address is [Email]. The concern is regarding [Issue]. The associated ticket number is [Ticket], if applicable.", "Hi, [Name]. We have our Manager, Joseph Nelson, on the line to assist you further. I will now connect the call."]],
    ['Unresolved issues and setting expectations', ["This will need further investigation from our technical team.", "We don't have a confirmed timeframe just yet.", "We're still waiting for an update from the team.", "I'll make sure your concern is documented and escalated.", "We'll keep your ticket open until the issue is resolved.", "I'll add your request for a follow-up to the ticket."]],
    ['Handling frustrated callers', ["I understand where you're coming from.", "I'm sorry this has taken longer than expected.", "I understand your frustration, especially since this has happened before.", "I understand you'd like to get this resolved as soon as possible.", "Let me see what else I can do to help."]],
    ['Resolution and ticket closure', ["Just to confirm, everything is working fine on your end now?", "Are you still experiencing any issues?", "Glad to hear it's working now.", "Would it be alright if I closed the ticket?", "I'll go ahead and close the ticket with your confirmation.", "Once again, your reference number is TAC-[Number]."]],
    ['Closing', ["Is there anything else I can assist you with today?", "Is there anything else I can help you with?", "Anything else I can do for you today?", "Thank you for calling VIIZ Service Desk. Have a great day!", "Thank you for your time. Have a wonderful day!", "Thank you for calling. Take care!"]]
  ];
  // spiels the analysis suggests for each missing item
  CA.ask = {name: groups[0][1][0], company: groups[3][1][0], phone: groups[3][1][1], email: groups[3][1][3], site: groups[3][1][6], when: groups[3][1][4], impact: groups[4][1][2], tried: groups[4][1][0]};

  const all = g => groups[g][1].map((_, i) => [g, i]);
  // ===== Call-flow guidance =====
  const stages = {
    opening: {title: 'Opening & recording', note: 'Activate call recording in the phone system. Obtain the full name, then ask how you can help in your own words. All information collected must be accurate and complete for proper ticket creation, tracking and future reference.', p: all(0), a: [['Caller has explained concern', 'identify']]},
    identify: {title: 'Identify the concern', note: 'Select the call type based on what the caller reports. If emergency call handling is impaired or there is immediate danger, follow your critical-incident process without delay.', p: all(1), a: [['911 / Emergency Center concern', 'gather911', '911 / Emergency Center'], ['Technical issue', 'gatherTech', 'Technical support'], ['Existing TAC follow-up', 'gatherFollow', 'Ticket follow-up'], ['General inquiry', 'gatherOther', 'General inquiry'], ['Active 911 disruption / urgent escalation', 'urgent', 'Critical 911 disruption']]},
    urgent: {title: 'Urgent 911 escalation', note: 'Contact the designated emergency escalation channel immediately per authorized procedures. Do not make ticket creation, a hold timer, or routine questioning a prerequisite. If this is a caller reporting an actual emergency, follow your authorized emergency-call handling protocol.', p: [[10, 1], [10, 3], [10, 2]], a: [['Emergency Center contacted', 'emergencyResponse'], ['Manager / designated escalation needed', 'manager'], ['Gather remaining details when safe', 'gather911']]},
    gather911: {title: 'Gather caller & emergency details', note: 'Record date/time observed, contact details, site and impact. Ask whether emergency calls can be handled; escalate immediately if active disruption is identified.', p: [...all(3), [4, 2], [4, 1], ...all(2)], a: [['Active 911 disruption identified', 'urgent', 'Critical 911 disruption'], ['No existing ticket', 'newTicket'], ['Existing ticket', 'existingTicket']]},
    gatherTech: {title: 'Gather caller & technical details', note: 'Record required contact details, incident date/time, affected site, issue, impact and previous troubleshooting. Ask for error details or affected users in your own words as needed.', p: [...all(3), ...all(4), ...all(2)], a: [['Active 911 disruption identified', 'urgent', 'Critical 911 disruption'], ['No existing ticket', 'newTicket'], ['Existing ticket', 'existingTicket']]},
    gatherFollow: {title: 'Gather details for ticket follow-up', note: 'Verify caller details and ticket reference. Record incident date/time and new details as applicable.', p: [[3, 5], ...all(3).filter(x => x[1] !== 5), ...all(2)], a: [['Existing ticket found', 'existingTicket'], ['No existing ticket found', 'newTicket']]},
    gatherOther: {title: 'Gather details for general inquiry', note: 'Document required caller information and the inquiry. Determine whether a ticket is applicable.', p: [...all(3), ...all(2)], a: [['Ticket needed', 'newTicket'], ['Existing ticket', 'existingTicket'], ['No ticket needed / inquiry answered', 'closing']]},
    newTicket: {title: 'Create a ticket', note: 'Create the TAC ticket in the authorized ticketing system. Obtain hold permission if needed. Enter the assigned reference in the caller panel.', p: [[6, 0], [6, 1], [6, 2], ...all(7)], a: [['Ticket created', 'ticketReady'], ['Urgent escalation now', 'urgent', 'Critical 911 disruption']]},
    existingTicket: {title: 'Review existing ticket', note: 'Check the actual ticket status and document the new information in your authorized system.', p: [[6, 4], [6, 5]], a: [['Ticket reviewed / updated', 'ticketReady'], ['Active 911 disruption identified', 'urgent', 'Critical 911 disruption']]},
    ticketReady: {title: 'Provide ticket reference', note: 'Use the returning-from-hold phrase only if you placed the caller on hold. Provide the actual reference. Select the appropriate next action.', p: [[8, 0], [8, 1], [6, 3], [15, 5]], a: [['Emergency Center assistance', 'emergency'], ['Technical troubleshooting', 'troubleshoot'], ['Ticket still pending / follow-up', 'pending'], ['Issue already resolved', 'resolved'], ['General inquiry answered', 'closing']]},
    troubleshoot: {title: 'Technical troubleshooting', note: 'Use only authorized troubleshooting procedures. Document the steps and test the result before selecting an outcome.', p: [...all(9), [4, 0], [15, 0], [15, 1]], a: [['Working now', 'resolved'], ['Still not working / escalate', 'pending'], ['Emergency Center needed', 'emergency'], ['Active 911 disruption', 'urgent', 'Critical 911 disruption']]},
    emergency: {title: 'Contact Emergency Center', note: 'Send the message through your authorized channel. For active service disruption, follow the critical escalation path without routine delay.', p: [[10, 6], [10, 7], [10, 0], [10, 1], [10, 2], [10, 3]], a: [['Message actually sent', 'emergencyResponse'], ['Critical disruption / immediate escalation', 'urgent', 'Critical 911 disruption']]},
    emergencyResponse: {title: 'Await Emergency Center response', note: 'For routine coordination only, allow approximately five minutes as instructed and keep the caller updated. For critical cases, escalate per policy immediately.', p: [[10, 8], [10, 4], [10, 5], ...all(8)], a: [['Manager available for warm transfer', 'transferBrief'], ['Team provides a resolution', 'resolved'], ['Team investigating / no transfer needed', 'pending'], ['No response / manager escalation', 'manager']]},
    manager: {title: 'Escalate to the manager', note: 'Contact the manager or authorized escalation contact. Ask permission before placing the caller on hold.', p: [[11, 4], [11, 5], [11, 0], [11, 1], [11, 2], [11, 3]], a: [['Manager ready to assist', 'transferBrief'], ['Manager unavailable / follow escalation policy', 'pending'], ['Continue coordination / check again', 'manager']]},
    transferBrief: {title: 'Warm transfer · brief the manager', note: 'Speak to Joseph privately first. Include incident date/time and other relevant impact or troubleshooting information from the caller panel. If another manager answers, adapt the name verbally.', p: [[12, 5], [12, 0]], a: [['Manager briefed and ready', 'transferCaller'], ['Manager not ready', 'manager']]},
    transferCaller: {title: 'Warm transfer · return to caller', note: 'Introduce the manager to the caller and explain the next action before connecting both parties.', p: [[12, 6], [12, 1], [12, 2]], a: [['Conference / transfer initiated', 'transferConfirm']]},
    transferConfirm: {title: 'Warm transfer · confirm connection', note: 'Confirm both parties can hear each other and the manager accepts the handoff. Do not disconnect before that confirmation.', p: [[12, 3]], a: [['Both parties connected and handoff accepted', 'transferDone'], ['Connection failed', 'manager']]},
    transferDone: {title: 'Complete the warm transfer', note: 'Document the handoff and disposition in the ticket. Do not mark the concern resolved solely because it was transferred.', p: [[12, 4]], a: [['Handoff documented / end call', 'done']]},
    pending: {title: 'Unresolved / escalated concern', note: 'Use only statements that match actual ticket status and actions. Record the assigned team, next steps and confirmed ETA if one exists. For critical 911 disruption, continue the required escalation and do not end prematurely.', p: [...all(13), [15, 5]], a: [['Caller informed / safe to close call', 'closing'], ['Further manager coordination required', 'manager']]},
    resolved: {title: 'Verify resolution', note: 'Confirm the reported issue is actually resolved and verify whether the caller agrees to ticket closure, if applicable.', p: [[15, 0], [15, 1], [15, 2], [15, 3]], a: [['Resolved and closure authorized', 'closeTicket'], ['Resolved but keep ticket open', 'closing'], ['Still experiencing issue', 'troubleshoot'], ['No ticket applicable', 'closing']]},
    closeTicket: {title: 'Close the ticket', note: 'Close the ticket in the actual system only after authorization; confirm the reference.', p: [[15, 4], [15, 5]], a: [['Ticket closed / documented', 'closing']]},
    closing: {title: 'Offer assistance & close', note: 'Ask about additional concerns before the farewell. If the caller reports another issue, return to identification.', p: all(16), a: [['Additional concern', 'identify'], ['No further assistance / end call', 'done']]},
    done: {title: 'Call completed', note: 'Finish documentation in the authorized system, including call date/time, disposition and any unresolved follow-up.', p: [], a: []}
  };

  // ===== Knowledge base page =====
  let tab = 'search', step = 'opening', hist = [], category = 0, q = '', kq = '';
  CA.concern = '';
  const body = $('kbBody');
  const phrase = (g, i) => { const raw = groups[g][1][i]; return h('div', {class: 'phrase'}, h('p', {text: CA.personalize(raw)}), h('button', {class: 'btn sm', type: 'button', text: 'Copy', onclick: () => CA.copy(CA.personalize(raw))})); };
  function guidance() {
    const s = stages[step], root = h('div');
    root.append(h('div', {class: 'toolbar'}, h('h3', {class: 'stage-title', text: s.title}), hist.length ? h('button', {class: 'btn sm', type: 'button', text: '← Back', onclick: () => { const p = hist.pop(); step = p.step; CA.concern = p.type; render(); }}) : ''));
    root.append(h('p', {class: 'stage-note', text: s.note}));
    if (CA.concern === 'Critical 911 disruption' || step === 'urgent') root.append(h('div', {class: 'notice', text: 'Follow authorized immediate escalation. Do not delay emergency assistance for documentation or routine holds.'}));
    s.p.forEach(([g, i]) => root.append(phrase(g, i)));
    if (s.a.length) root.append(h('div', {class: 'actions'}, s.a.map(([label, next, t]) => h('button', {class: 'action' + (next === 'urgent' ? ' danger' : ''), type: 'button', text: label + ' →', onclick: () => { hist.push({step, type: CA.concern}); step = next; if (t) CA.concern = t; render(); CA.emit('data'); }}))));
    else root.append(h('div', {class: 'actions'}, h('button', {class: 'btn', type: 'button', text: 'Restart guidance', onclick: () => { step = 'opening'; hist = []; CA.concern = ''; render(); }})));
    return root;
  }
  function spiels() {
    const root = h('div'), input = h('input', {type: 'search', placeholder: 'Search phrases or categories…', 'aria-label': 'Search spiels'}), cats = h('div', {class: 'cats'}), out = h('div');
    input.value = q;
    function show() {
      cats.replaceChildren(); out.replaceChildren();
      const s = q.trim().toLowerCase();
      groups.forEach(([name], g) => cats.append(h('button', {class: 'btn sm', type: 'button', 'aria-pressed': String(g === category && !s), text: name, onclick: () => { category = g; q = ''; input.value = ''; show(); }})));
      let n = 0;
      groups.forEach(([name, ps], g) => {
        if (!s && g !== category) return;
        const m = ps.map((p, i) => ({p, i})).filter(({p}) => !s || name.toLowerCase().includes(s) || p.toLowerCase().includes(s) || CA.personalize(p).toLowerCase().includes(s));
        if (!m.length) return; n += m.length;
        out.append(h('h3', {text: name})); m.forEach(({i}) => out.append(phrase(g, i)));
      });
      if (!n) out.append(h('p', {class: 'small', text: 'No matching phrases.'}));
    }
    input.addEventListener('input', () => { q = input.value; show(); });
    root.append(input, cats, out); show(); return root;
  }
  function search() {
    const root = h('div'), input = h('input', {type: 'search', placeholder: 'Search procedures and guidance…', 'aria-label': 'Search guidance'}), out = h('div');
    input.value = kq;
    function show() {
      out.replaceChildren();
      const words = kq.toLowerCase().split(/\s+/).filter(Boolean);
      for (const st of Object.values(stages)) {
        const ph = st.p.map(([g, i]) => groups[g] && groups[g][1][i]).filter(Boolean);
        if (!words.every(w => [st.title, st.note, ...ph].join(' ').toLowerCase().includes(w))) continue;
        const d = h('details', {class: 'kb-entry'}, h('summary', {text: st.title}), h('p', {text: st.note}));
        ph.forEach(raw => d.append(h('p', {text: CA.personalize(raw)})));
        if (ph.length) d.append(h('button', {class: 'btn sm', type: 'button', text: 'Copy guidance', onclick: () => CA.copy([st.title, st.note, ...ph.map(CA.personalize)].join('\n\n'))}));
        out.append(d);
      }
      if (!out.childElementCount) out.append(h('p', {class: 'small', text: 'No matching guidance.'}));
    }
    input.addEventListener('input', () => { kq = input.value; show(); });
    root.append(input, out); show(); return root;
  }
  function render() {
    for (const [id, k] of [['kbTabGuide', 'guide'], ['kbTabSpiels', 'spiels'], ['kbTabSearch', 'search']]) $(id).setAttribute('aria-pressed', String(tab === k));
    body.replaceChildren(tab === 'guide' ? guidance() : tab === 'spiels' ? spiels() : search());
  }
  $('kbTabGuide').onclick = () => { tab = 'guide'; render(); };
  $('kbTabSpiels').onclick = () => { tab = 'spiels'; render(); };
  $('kbTabSearch').onclick = () => { tab = 'search'; render(); };
  CA.on('view', v => { if (v === 'knowledge') render(); });
  CA.on('login', () => { step = 'opening'; hist = []; CA.concern = ''; });
  CA.resetGuidance = () => { step = 'opening'; hist = []; CA.concern = ''; if (CA.view === 'knowledge') render(); };
})();
