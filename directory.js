(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const workspace = $('caWorkspace'), panel = $('caDirectory'), live = $('caCallWorkspace');
  const search = $('caDirSearch'), department = $('caDirDepartment'), region = $('caDirRegion');
  const rows = $('caDirRows'), status = $('caDirStatus'), refresh = $('caDirRefresh');
  const keys = ['full_name','job_title','department','region','group_name','function_name',
    'location','extension','direct_dial','mobile_phone','toll_free','email'];
  const labels = {full_name:'Name',job_title:'Position',department:'Department',region:'Region',
    group_name:'Group',function_name:'Function',location:'Location',extension:'Extension',
    direct_dial:'Direct',mobile_phone:'Mobile',toll_free:'Toll-free',email:'Email'};
  const phoneKeys = ['extension','direct_dial','mobile_phone','toll_free'];
  let contacts = [], serial = 0, controller = null, opened = false, busy = false, loaded = false;

  function authorized() {
    return !workspace.hidden && !!window.CallAssistAuth?.isApproved();
  }
  function message(text, error = false) {
    status.textContent = text;
    status.dataset.error = String(error);
  }
  function element(tag, text = '', className = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  async function copy(text, button) {
    if (!authorized()) return;
    try {
      await navigator.clipboard.writeText(text);
      const old = button.textContent;
      button.textContent = 'Copied';
      setTimeout(() => { button.textContent = old; }, 1300);
    } catch (_) { message('Copy unavailable. Select and copy the text manually.', true); }
  }
  function copyButton(text, title) {
    const button = element('button',title,'btn');
    button.type = 'button';
    button.addEventListener('click', () => copy(text,button));
    return button;
  }
  const norm = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const digits = value => String(value || '').replace(/\D/g,'');
  function matches(contact, term) {
    const q = norm(term);
    if (!q) return true;
    if (q.split(/\s+/).every(word => keys.some(key => norm(contact[key]).includes(word)))) return true;
    return /^[+\d\s().-]+$/.test(q) && digits(q).length > 0 &&
      phoneKeys.some(key => digits(contact[key]).includes(digits(q)));
  }
  function filterOptions(select, field, label) {
    const old = select.value;
    select.replaceChildren(new Option(label,''));
    [...new Set(contacts.map(c => c[field]).filter(Boolean))].sort((a,b)=>a.localeCompare(b)).forEach(v=>select.add(new Option(v,v)));
    if ([...select.options].some(o => o.value === old)) select.value = old;
  }
  function meta(cell, values) {
    const text = values.filter(Boolean).join(' · ');
    if (text) cell.append(element('span',text,'ca-dir-meta'));
  }
  function contactLine(cell, key, value) {
    if (!value) return;
    const line = element('div','','ca-dir-line');
    if(key!=='email') line.append(element('span',labels[key]+':','ca-dir-meta'));
    line.append(element('span',value,'ca-dir-value'),copyButton(value,'Copy'));
    cell.append(line);
  }
  function render() {
    rows.replaceChildren();
    if (!authorized() || busy || !loaded) return;
    const filtered = contacts.filter(c => matches(c,search.value) &&
      (!department.value || c.department === department.value) &&
      (!region.value || c.region === region.value));
    const fragment = document.createDocumentFragment();
    filtered.forEach(c => {
      const tr = element('tr');
      const name = element('td'), team = element('td'), location = element('td');
      const phone = element('td'), email = element('td'), action = element('td');
      name.append(element('strong',c.full_name)); meta(name,[c.job_title]);
      team.append(element('span',c.department||'—')); meta(team,[c.group_name,c.function_name]);
      location.append(element('span',c.region||'—')); meta(location,[c.location]);
      phoneKeys.forEach(key => contactLine(phone,key,c[key]));
      if(!phone.childNodes.length) phone.textContent='—';
      contactLine(email,'email',c.email);
      if(!email.childNodes.length) email.textContent='—';
      action.append(copyButton(keys.filter(key=>c[key]).map(key=>labels[key]+': '+c[key]).join('\n'),'Copy details'));
      tr.append(name,team,location,phone,email,action);
      fragment.append(tr);
    });
    if (!filtered.length) {
      const tr=element('tr'), td=element('td','No matching contacts.','ca-dir-empty');
      td.colSpan=6;tr.append(td);fragment.append(tr);
    }
    rows.append(fragment);
    message(filtered.length+' of '+contacts.length+' contacts');
  }
  function cancel() {
    serial++;
    controller?.abort();controller=null;busy=false;loaded=false;
    contacts=[];rows.replaceChildren();refresh.disabled=false;
  }
  function clearAccount() {
    cancel();search.value='';
    filterOptions(department,'department','All departments');
    filterOptions(region,'region','All regions');
    message('');
    showLive();
  }
  function updateNavStatus() {
    $('caDirectoryStatus').textContent = opened ?
      [$('cfLiveBadge').textContent,$('cfLiveRecordingState').textContent].filter(Boolean).join(' · ') : '';
  }
  function showLive() {
    opened=false;panel.hidden=true;live.hidden=false;
    $('caNavLive').setAttribute('aria-pressed','true');
    $('caNavDirectory').setAttribute('aria-pressed','false');
    updateNavStatus();
    cancel();message('');
  }
  async function loadDirectory() {
    if(!authorized() || !opened) return;
    cancel();
    const request = ++serial;
    controller = new AbortController();
    const signal=controller.signal;
    busy=true;refresh.disabled=true;message('Loading contacts…');
    const current=()=>request===serial && opened && authorized();
    try {
      const token=await window.CallAssistAuth.getAccessToken();
      if(!current()) return;
      const url = window.CALLASSIST_CONFIG?.API_URL;
      if(!url) throw new Error('Directory connection is not configured.');
      const reply = await fetch(url,{
        method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},
        body:JSON.stringify({task:'directory_list',access_token:token}),
        credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal
      });
      if(!current()) return;
      if(!reply.ok)throw new Error('Directory unavailable. Try refreshing.');
      const data=await reply.json();
      if(!current())return;
      if(!data.ok)throw new Error(typeof data.error==='string'?data.error:'Directory unavailable.');
      if(!Array.isArray(data.contacts)||data.contacts.length>5000)throw new Error('Invalid directory response.');
      contacts=data.contacts.map(row => Object.fromEntries(keys.map(k=>[k,typeof row?.[k]==='string'?row[k]:'']))).filter(c=>c.full_name);
      contacts.sort((a,b)=>a.full_name.localeCompare(b.full_name));
      loaded=true;busy=false;
      filterOptions(department,'department','All departments');
      filterOptions(region,'region','All regions');
      render();
    }catch(error){
      if(current()){
        contacts=[];rows.replaceChildren();loaded=false;busy=false;
        filterOptions(department,'department','All departments');
        filterOptions(region,'region','All regions');
        message(error.name==='SyntaxError'?'Directory API unavailable. Check your Apps Script deployment.':error.message||'Unable to load directory.',true);
      }
    }finally{
      if(request===serial){busy=false;refresh.disabled=false;controller=null;}
    }
  }
  $('caNavLive').addEventListener('click',showLive);
  $('caNavDirectory').addEventListener('click',()=>{
    if(!authorized())return;
    opened=true;live.hidden=true;panel.hidden=false;
    $('caNavLive').setAttribute('aria-pressed','false');
    $('caNavDirectory').setAttribute('aria-pressed','true');
    updateNavStatus();
    loadDirectory();
  });
  refresh.addEventListener('click',loadDirectory);
  search.addEventListener('input',render);
  department.addEventListener('change',render);
  region.addEventListener('change',render);
  new MutationObserver(records=>{
    // Clear even if a sign-out and sign-in occurred in the same microtask.
    if(workspace.hidden || records.some(r=>r.oldValue===null && workspace.hidden)) clearAccount();
    else if(records.some(r=>r.oldValue!==null)) clearAccount();
  }).observe(workspace,{attributes:true,attributeFilter:['hidden'],attributeOldValue:true});
  for (const id of ['cfLiveBadge','cfLiveRecordingState']) {
    new MutationObserver(updateNavStatus).observe($(id),{childList:true,subtree:true,characterData:true});
  }
  window.addEventListener('pagehide',clearAccount);
})();
