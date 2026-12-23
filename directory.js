(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const workspace = $('caWorkspace'), panel = $('caDirectory'), live = $('caCallWorkspace');
  const search = $('caDirSearch'), department = $('caDirDepartment'), region = $('caDirRegion');
  const rows = $('caDirRows'), status = $('caDirStatus'), refresh = $('caDirRefresh');
  const quickSearch=$('caQuickSearch'),quickResults=$('caQuickResults'),quickStatus=$('caQuickStatus'),quickRefresh=$('caQuickRefresh');
  const quickForm=$('caQuickLookup'),quickPanel=$('caToolLookup'),quickBox=$('caNavLookupBox');
  const keys = ['full_name','job_title','department','region','group_name','function_name',
    'location','extension','direct_dial','mobile_phone','toll_free','email'];
  const labels = {full_name:'Name',job_title:'Position',department:'Department',region:'Region',
    group_name:'Group',function_name:'Function',location:'Location',extension:'Extension',
    direct_dial:'Direct',mobile_phone:'Mobile',toll_free:'Toll-free',email:'Email'};
  const phoneKeys = ['extension','direct_dial','mobile_phone','toll_free'];
  // Reuse only recently authorized data in this tab. Nothing is persisted.
  const CACHE_MS = 120000;
  let contacts = [], serial = 0, controller = null, opened = false, busy = false, loaded = false;
  let fetchedAt = 0, lastError = '', expirationTimer = null;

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
    if (!authorized() || !loaded || (!opened && !quickVisible())) return;
    try {
      await navigator.clipboard.writeText(text);
      const old = button.textContent;
      button.textContent = 'Copied';
      setTimeout(() => { button.textContent = old; }, 1300);
    } catch (_) { if(opened)message('Copy unavailable. Select and copy the text manually.',true);else quickMessage('Copy unavailable. Select text manually.',true); }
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
    if (q.split(/\s+/).every(word => contact._terms.some(term => term.includes(word)))) return true;
    return /^[+\d\s().-]+$/.test(q) && digits(q).length > 0 &&
      contact._phones.some(phone => phone.includes(digits(q)));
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
    if (!authorized() || !opened || !loaded) return;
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
  function quickVisible(){
    return !!quickSearch && !!quickResults && authorized() && !quickPanel?.hidden;
  }
  function quickMessage(text,error=false){
    if(!quickStatus)return;
    quickStatus.textContent=text;quickStatus.dataset.error=String(error);
  }
  function quickLine(card,key,value){
    if(!value)return;
    const line=element('div','','ca-quick-line'),content=element('div','','ca-quick-value');
    content.append(element('span',labels[key],'ca-quick-label'),element('span',value,'ca-dir-value'));
    line.append(content,copyButton(value,'Copy'));card.append(line);
  }
  function renderQuick(){
    if(!quickResults)return;
    quickResults.replaceChildren();
    if(!quickVisible())return;
    const term=quickSearch.value.trim();
    if(!loaded){
      quickMessage(busy?'Loading contacts…':lastError||'',!!lastError&&!busy);return;
    }
    if(!term){quickMessage(contacts.length+' contacts');return;}
    const filtered=contacts.filter(c=>matches(c,term));
    quickMessage(filtered.length+' match'+(filtered.length===1?'':'es'));
    if(!filtered.length){quickResults.append(element('div','No matching contacts.','ca-dir-empty'));return;}
    const fragment=document.createDocumentFragment();
    for(const c of filtered){
      const card=element('article','','ca-quick-card');
      card.append(element('h3',c.full_name));
      for(const value of [c.job_title,[c.department,c.group_name,c.function_name].filter(Boolean).join(' · '),[c.region,c.location].filter(Boolean).join(' · ')]){
        if(value)card.append(element('p',value,'ca-quick-meta'));
      }
      for(const key of [...phoneKeys,'email'])quickLine(card,key,c[key]);
      card.append(copyButton(keys.filter(key=>c[key]).map(key=>labels[key]+': '+c[key]).join('\n'),'Copy details'));
      fragment.append(card);
    }
    quickResults.append(fragment);
  }
  function requestQuick(force=false){
    if(!quickVisible())return;
    if(force || (!fresh() && (quickSearch.value.trim() || !loaded)))loadDirectory(force);
    else renderQuick();
  }
  function openQuick(){
    if(!authorized())return;
    quickPanel.hidden=false;
    quickForm.querySelector('button').setAttribute('aria-expanded','true');
    requestQuick();
  }
  function closeQuick(restore=false){
    quickPanel.hidden=true;
    quickForm.querySelector('button').setAttribute('aria-expanded','false');
    quickResults.replaceChildren();
    quickMessage('');
    if(restore&&authorized())quickSearch.focus();
  }
  function clearCache(resetFilters=false) {
    clearTimeout(expirationTimer);expirationTimer=null;
    contacts=[];loaded=false;fetchedAt=0;rows.replaceChildren();quickResults?.replaceChildren();
    if(resetFilters){
      filterOptions(department,'department','All departments');
      filterOptions(region,'region','All regions');
    }
  }
  function cancel() {
    serial++;
    controller?.abort();controller=null;busy=false;refresh.disabled=false;if(quickRefresh)quickRefresh.disabled=false;
  }
  function fresh() {
    return loaded && Date.now()-fetchedAt<CACHE_MS;
  }
  function scheduleExpiration() {
    clearTimeout(expirationTimer);
    expirationTimer=setTimeout(()=>{
      // A visible directory remains usable; its next opening/refresh revalidates.
      if(!opened && !(quickVisible() && quickSearch.value.trim()))clearCache(true);
    }, CACHE_MS);
  }
  function clearAccount() {
    cancel();clearCache(true);lastError='';
    search.value='';department.value='';region.value='';if(quickSearch)quickSearch.value='';quickMessage('');
    message('');
    closeQuick();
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
    // Keep recent authorized records in memory, not in hidden DOM.
    rows.replaceChildren();message('');
    if(loaded && !fresh())clearCache(true);
    renderQuick();
  }
  async function loadDirectory(force=false) {
    if(!authorized())return;
    // Join the ongoing prefetch rather than starting a second request.
    if(busy){
      if(opened)message('Loading contacts…');
      if(quickVisible())renderQuick();
      return;
    }
    if(!force && fresh()){
      if(opened)render();
      renderQuick();
      return;
    }
    clearCache();lastError='';
    const request = ++serial;
    controller = new AbortController();
    const signal=controller.signal;
    const timeout=setTimeout(()=>{if(request===serial)controller?.abort();},40000);
    busy=true;refresh.disabled=true;if(quickRefresh)quickRefresh.disabled=true;
    if(opened)message('Loading contacts…');
    renderQuick();
    const current=()=>request===serial && authorized();
    try {
      const token=await window.CallAssistAuth.getAccessToken();
      if(!current())return;
      const url=window.CALLASSIST_CONFIG?.API_URL;
      if(!url)throw new Error('Directory connection is not configured.');
      const reply=await fetch(url,{
        method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},
        body:JSON.stringify({task:'directory_list',access_token:token}),
        credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal
      });
      if(!current())return;
      if(!reply.ok)throw new Error('Directory unavailable. Try refreshing.');
      const data=await reply.json();
      if(!current())return;
      if(!data.ok)throw new Error(typeof data.error==='string'?data.error:'Directory unavailable.');
      if(!Array.isArray(data.contacts)||data.contacts.length>5000)throw new Error('Invalid directory response.');
      contacts=data.contacts.map(row=>{
        const record=Object.fromEntries(keys.map(k=>[k,typeof row?.[k]==='string'?row[k]:'']));
        record._terms=keys.map(k=>norm(record[k]));
        record._phones=phoneKeys.map(k=>digits(record[k]));
        return record;
      }).filter(c=>c.full_name).sort((a,b)=>a.full_name.localeCompare(b.full_name));
      loaded=true;fetchedAt=Date.now();lastError='';
      filterOptions(department,'department','All departments');
      filterOptions(region,'region','All regions');
      scheduleExpiration();
      if(opened)render();
      renderQuick();
    }catch(error){
      if(current()){
        clearCache();
        lastError=error.name==='AbortError'?'Directory request timed out. Click Refresh directory.':
          error.name==='SyntaxError'?'Directory API unavailable. Check your Apps Script deployment.':
          error.message||'Unable to load directory.';
        filterOptions(department,'department','All departments');
        filterOptions(region,'region','All regions');
        if(opened)message(lastError,true);
        if(quickVisible())quickMessage(lastError,true);
      }
    }finally{
      clearTimeout(timeout);
      if(request===serial){busy=false;refresh.disabled=false;if(quickRefresh)quickRefresh.disabled=false;controller=null;}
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
  refresh.addEventListener('click',()=>loadDirectory(true));
  quickForm.addEventListener('submit',event=>{event.preventDefault();openQuick();});
  quickSearch.addEventListener('input',()=>{if(quickSearch.value.trim())openQuick();else closeQuick();});
  quickSearch.addEventListener('focus',()=>{if(quickSearch.value.trim())openQuick();});
  quickRefresh.addEventListener('click',()=>requestQuick(true));
  $('caQuickClose').addEventListener('click',()=>{quickSearch.value='';closeQuick(true);});
  document.addEventListener('pointerdown',event=>{if(quickVisible()&&!quickBox.contains(event.target))closeQuick();});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&quickVisible()){event.preventDefault();event.stopImmediatePropagation();quickSearch.value='';closeQuick(true);}
  },true);
  for(const id of ['caNavLive','caNavDirectory','caNavKnowledge'])$(id).addEventListener('click',()=>closeQuick());

  search.addEventListener('input',render);
  department.addEventListener('change',render);
  region.addEventListener('change',render);
  new MutationObserver(()=>{
    // Every visibility transition invalidates old account data, including a
    // sign-out/sign-in that occurs before the mutation callback runs.
    clearAccount();
    if(authorized())loadDirectory();
  }).observe(workspace,{attributes:true,attributeFilter:['hidden'],attributeOldValue:true});
  for(const id of ['cfLiveBadge','cfLiveRecordingState']){
    new MutationObserver(updateNavStatus).observe($(id),{childList:true,subtree:true,characterData:true});
  }
  window.addEventListener('pagehide',clearAccount);
  window.addEventListener('pageshow',event=>{if(event.persisted&&authorized())loadDirectory();});
  // Covers a fast sign-in that finished before directory.js loaded.
  if(authorized())loadDirectory();
})();
