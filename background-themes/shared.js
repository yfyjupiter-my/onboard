// Background theme playground: shared model + screens. Playground only, not shipped.
// Each theme page sets window.BG = {fixed: html, scroll: page => html} before loading this file.
// Data mirrors views.checklist() / material_view(); all text goes through esc().
(function(){
const I = {
  check:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  out:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>',
  pdf:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>',
  video:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M10 9.5v5l4.5-2.5z"/></svg>',
  image:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>',
  link:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  lock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  half:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>',
  arrow:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>'
};
const TYPE = {pdf:'PDF', video:'Video', image:'Image', link:'Link'};
const BASE = [
  {number:1, name:'Internal information', items:[
    {type:'pdf', title:'Employee handbook'}, {type:'video', title:'Welcome from the CEO'},
    {type:'link', title:'Org chart'}, {type:'image', title:'Office floor plan'},
    {type:'pdf', title:'Leave and benefits policy', quiz:true, locked:true}]},
  {number:2, name:'Security awareness', items:[
    {type:'video', title:'Phishing basics', quiz:true}, {type:'pdf', title:'IT acceptable use'},
    {type:'pdf', title:'Passwords and MFA', quiz:true}, {type:'link', title:'Data protection sign-off', quiz:true, locked:true}]}
];
const PRESET = {fresh:['-----', '----'], mid:['cccv-', 'c---'], done:['ccccc', 'cccc']};
const STATUS = {completed:'Completed', viewed:'In progress', none:'Not started'};
const LOCK_MSG = 'Locked · complete the rest of this chapter first';
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const opts = new URLSearchParams(location.hash.slice(1));
const st = {page: opts.get('page') || 'checklist', vp: opts.get('vp') || 'desktop',
            preset: opts.get('progress') || 'mid', bg: opts.get('bg') === '1'};

function model(){
  return BASE.map((ch, ci) => {
    const codes = PRESET[st.preset][ci];
    const rows = ch.items.map((m, i) => ({...m, status: {c:'completed', v:'viewed'}[codes[i]] || 'none'}));
    const blocked = rows.some(r => !r.locked && r.status !== 'completed');   // BUS-029 lock rule
    rows.forEach(r => { r.isLocked = !!r.locked && r.status !== 'completed' && blocked; });
    return {number:ch.number, name:ch.name, rows, done:rows.filter(r => r.status === 'completed').length, total:rows.length};
  });
}
const mark = r => r.isLocked ? `<span class="mk locked" aria-hidden="true">${I.lock}</span>`
  : `<span class="mk ${r.status}" aria-hidden="true">${r.status === 'completed' ? I.check : r.status === 'viewed' ? I.half : ''}</span>`;

function bar(done, total){
  const all = done === total;
  return `<header class="topbar">
    <span class="me"><span class="avatar" aria-hidden="true">AT</span>
      <span class="ident"><span class="who">Alex Tan</span><span class="mail">alex.tan@example.com</span></span></span>
    <span class="spacer"></span>
    <span class="rail" aria-hidden="true"><i></i></span>
    <span class="chip">${all ? I.check.replace('<svg', '<svg class="ok"') + `<span>All done<span class="sr-only"> · ${done} of ${total} complete</span></span>`
      : `<svg class="mini" viewBox="0 0 22 22" aria-hidden="true"><circle class="trk" cx="11" cy="11" r="9"/><circle class="arc" cx="11" cy="11" r="9" pathLength="100"/></svg>
         <span class="count">${done} of ${total} complete</span><span class="short" aria-hidden="true">${done}/${total}</span>`}</span>
    <button class="btn sm out" type="button" aria-label="Log out">${I.out}<span class="lbl">Log out</span></button>
  </header>`;
}
function tile(r){
  const state = r.isLocked ? 'locked' : r.status;
  const inner = `<span class="ic">${r.isLocked ? I.lock : I[r.type]}</span>
    <span class="txt"><span class="kicker">${TYPE[r.type]}${r.quiz ? ' · Quiz' : ''}</span><span class="headline">${esc(r.title)}</span></span>
    <span class="st ${state}">${mark(r)}<span>${r.isLocked ? LOCK_MSG : STATUS[r.status]}</span>${r.isLocked ? '' : I.arrow.replace('<svg', '<svg class="go"')}</span>`;
  return r.isLocked ? `<div class="tile locked" aria-disabled="true">${inner}</div>`
    : `<a href="#" class="tile type-${r.type} ${r.status}" data-open>${inner}</a>`;
}
function checklist(chapters){
  const key = [['completed', 'Completed'], ['viewed', 'In progress'], ['none', 'Not started'], ['locked', 'Locked']]
    .map(([s, l]) => `<li>${mark({status:s, isLocked:s === 'locked'})}${l}</li>`).join('');
  return `<main class="page">
    <header class="card banner"><i class="s1"></i><i class="s2"></i>
      <div><span class="kicker">New joiner onboarding</span>
        <h1 class="title">Your onboarding <em>checklist</em></h1>
        <p class="lede">Work through each item. Some end with a short quiz.</p></div>
      <ul class="legend" aria-label="Status key">${key}</ul></header>
    ${chapters.map(c => `<section class="sec" aria-labelledby="ch${c.number}">
      <div class="sec-h"><div class="txt"><h2 id="ch${c.number}" class="title"><span class="kicker">Chapter ${c.number}</span>${esc(c.name)}</h2></div>
        <span class="rule" aria-hidden="true"></span>
        <span class="tag ${c.done === c.total ? 'done' : 'neutral'}">${c.done} / ${c.total} done</span></div>
      <div class="rows">${c.rows.map(tile).join('')}</div></section>`).join('')}</main>`;
}
function material(){
  const sheet = `<div class="sheet"><b></b>${'<i></i>'.repeat(14)}</div>`;
  return `<main class="page">
    <div class="card mt-banner"><i class="mt-s1" aria-hidden="true"></i><i class="mt-s2" aria-hidden="true"></i>
      <div class="mt-btop"><a class="btn ghost sm" href="#" data-home>${I.back}Checklist</a>
        <span class="mt-crumb">Chapter 1 · Internal information</span></div>
      <div class="mt-main"><span class="ic" aria-hidden="true">${I.pdf}</span>
        <div><span class="kicker">PDF document</span><h1 class="title">Employee handbook</h1></div>
        <span class="tag todo">In progress</span></div></div>
    <section class="card mt-view" aria-label="Employee handbook"><div class="mt-pdf" tabindex="0" role="region" aria-label="Employee handbook (PDF)">${sheet.repeat(3)}</div></section>
    <div class="mt-dock" role="region" aria-label="Finish this item">
      <p class="mt-st"><span class="mk is-new" aria-hidden="true"></span>Scroll to the end of the document to enable</p>
      <button class="btn primary" type="button" disabled>Mark complete</button></div></main>`;
}
function login(){
  const step = (b, s) => `<li><span class="tick" aria-hidden="true"></span><div><b>${b}</b><span>${s}</span></div></li>`;
  return `<main class="login"><div class="card login-shell">
    <section class="login-side" aria-labelledby="login-title"><i class="ls1" aria-hidden="true"></i><i class="ls2" aria-hidden="true"></i>
      <div class="brand"><span class="mark" aria-hidden="true">${I.check}</span>Onboard</div>
      <div><span class="kicker">New joiner portal</span><h1 class="title" id="login-title">Welcome <em>Onboard</em></h1></div>
      <p class="login-lede">Your first weeks, one checklist. Read, watch, and pass short quizzes at your own pace.</p>
      <ul class="login-steps" aria-label="What to expect">${step('Read the handbook', 'PDFs and links')}${step('Watch the welcome videos', 'Short and to the point')}${step('Pass the quizzes', 'Retake anytime until you pass')}</ul></section>
    <form class="login-form" onsubmit="return false"><h2>Log in</h2><p class="login-hint">Use the account HR/IT sent you.</p>
      <div class="login-field"><label for="u">Username</label><input id="u" autocomplete="off"></div>
      <div class="login-field"><label for="pw">Password</label><input id="pw" type="password" autocomplete="off"></div>
      <button class="btn primary" type="submit">Log in${I.arrow}</button>
      <p class="login-help">Trouble logging in? Ask HR/IT to reset your password.</p></form></div></main>`;
}

const frame = document.getElementById('frame');
function render(){
  const chapters = model();
  const done = chapters.reduce((a, c) => a + c.done, 0), total = chapters.reduce((a, c) => a + c.total, 0);
  frame.style.setProperty('--p', (done / total).toFixed(3));   // themes may read progress too (B's trail)
  frame.dataset.page = st.page;
  frame.classList.toggle('mobile', st.vp === 'mobile');
  frame.classList.toggle('bg-only', st.bg);
  const body = st.page === 'login' ? login() : bar(done, total) + (st.page === 'material' ? material() : checklist(chapters));
  frame.innerHTML = `<div class="bg-fixed" aria-hidden="true">${window.BG.fixed || ''}</div>
    <div class="scroller"><div class="root"><div class="bg-scroll" aria-hidden="true">${window.BG.scroll ? window.BG.scroll(st.page) : ''}</div>${body}</div></div>`;
  document.querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', String(st[b.dataset.k]) === b.dataset.v));
  history.replaceState(null, '', '#' + new URLSearchParams({page:st.page, vp:st.vp, progress:st.preset, bg:st.bg ? 1 : 0}));
  document.querySelectorAll('.pg nav a').forEach(a => a.hash = location.hash);   // keep state when switching theme
}
document.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
  const k = b.dataset.k; st[k] = k === 'bg' ? b.dataset.v === 'true' : b.dataset.v; render();
});
frame.addEventListener('click', e => {
  if (e.target.closest('[data-open]')) { e.preventDefault(); st.page = 'material'; render(); }
  else if (e.target.closest('[data-home]')) { e.preventDefault(); st.page = 'checklist'; render(); }
  else if (e.target.closest('a[href="#"]')) e.preventDefault();
});
render();
})();
