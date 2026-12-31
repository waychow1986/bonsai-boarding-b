// 原型页面公用：网址参数（账号）、原型切换条、系统顶部栏。
'use strict';
const Q = new URLSearchParams(location.search);
const AS = ACCOUNTS[Q.get('as')] ? Q.get('as') : 'front';
const ME = ACCOUNTS[AS];

function url(page, extra) {
  const ps = new URLSearchParams();
  ps.set('as', AS);
  for (const [k, v] of Object.entries(extra || {})) { if (v !== null && v !== undefined && v !== '') ps.set(k, v); }
  return `${page}?${ps.toString()}`;
}
function here(extra) {
  const ps = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(extra)) { if (v === null || v === undefined || v === '') ps.delete(k); else ps.set(k, v); }
  return `${location.pathname.split('/').pop() || 'index.html'}?${ps.toString()}`;
}

// 深色条：原型专用，切换账号、回导览；真实系统没有
function demoBar() {
  const acc = Object.values(ACCOUNTS).map((a) => `<a href="${esc(here({ as: a.key }))}"${a.key === AS ? ' aria-current="true"' : ''}>${a.name}·${a.roleLabel}</a>`).join(' ');
  return `<div class="demo-bar no-print"><b>原型</b><span class="sep">|</span><a href="index.html">← 原型导览</a><span class="sep">|</span>今天：<b>${fd(TODAY)}</b><span class="sep">|</span>账号：${acc}</div>`;
}
function topBar() {
  const roleCls = ME.role === 'supervisor' ? 'role supervisor' : 'role';
  const stmt = ME.role === 'frontdesk' ? '' : '<a href="#">对账单</a>';
  return `<header class="topbar no-print"><span class="brand">盆栽寄养</span><nav class="nav"><a href="${esc(url('index.html'))}" aria-current="page">寄养单</a>${stmt}</nav><span class="spacer"></span><span class="user">${ME.name}<span class="${roleCls}">${ME.roleLabel}</span><button class="linkish" type="button">退出</button></span></header>`;
}
function mount(html) {
  document.body.insertAdjacentHTML('afterbegin', demoBar() + topBar());
  document.getElementById('app').innerHTML = html;
}
