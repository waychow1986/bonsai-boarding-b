// 盆栽寄养 · 页面公用脚本：接口调用、日期显示、顶部栏、对话框、元素构造。
// 页面只调用 /api 接口；“今天”一律取 /api/me 返回的 today（服务端按苗圃所在地判断）。
'use strict';

/* ---------- 元素构造（数据一律用 textContent 写入） ---------- */
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === undefined || c === null || c === false) continue;
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return el;
}
function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

/* ---------- 日期（组织决策：Intl.DateTimeFormat，zh-CN） ---------- */
const DAY_MS = 864e5;
function dn(s) { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY_MS; }
function ds(n) { return new Date(n * DAY_MS).toISOString().slice(0, 10); }
const FMT_FULL = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
const FMT_MD = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', month: 'long', day: 'numeric' });
function fd(s) { return s ? FMT_FULL.format(new Date(dn(s) * DAY_MS)) : ''; }
function fmd(s) { return s ? FMT_MD.format(new Date(dn(s) * DAY_MS)) : ''; }
// 日期范围：2026年12月2日至12月9日；跨年时两头都写年份
function frange(a, b) {
  if (a === b) return fd(a);
  return a.slice(0, 4) === b.slice(0, 4) ? `${fd(a)}至${fmd(b)}` : `${fd(a)}至${fd(b)}`;
}

/* ---------- 金额显示 ---------- */
// 日单价至少显示两位小数（4.50），多于两位按实际值
function price2(s) {
  const [i, f = ''] = String(s).split('.');
  return f.length >= 2 ? `${i}.${f}` : `${i}.${f.padEnd(2, '0')}`;
}

/* ---------- 接口 ---------- */
function loginUrl(reason) {
  const next = location.pathname + location.search;
  return `/login?next=${encodeURIComponent(next)}${reason === 'expired' ? '&reason=expired' : ''}`;
}
async function api(method, path, body) {
  const opts = { method, headers: { Accept: 'application/json' }, credentials: 'same-origin' };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, opts);
  } catch {
    return { ok: false, status: 0, error: { code: 'NETWORK', message: '连不上服务器，请检查网络后重试' } };
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (res.status === 401 && path !== '/api/session') {
    location.assign(loginUrl(data && data.error && data.error.reason));
    return new Promise(() => {}); // 跳转中，不再往下处理
  }
  if (!res.ok) return { ok: false, status: res.status, error: (data && data.error) || { code: 'HTTP', message: '系统出错，请稍后再试' } };
  return { ok: true, status: res.status, data };
}

/* ---------- 状态 ---------- */
const STATUS_TABS = [
  ['all', '全部'], ['boarding', '在养'], ['awaiting_pickup', '待取'], ['custody', '代管'], ['pending_disposal', '待处置'], ['closed', '已结束'],
];
function badge(status, label, attrs) {
  return h('span', { class: `st st-${status}`, ...attrs }, label);
}
// 列表“说明”栏与详情页头部的状态说明（FR-099，按原型写法）
function statusNote(status, f, today) {
  const t = dn(today);
  if (status === 'boarding') {
    if (t < dn(f.checkIn)) return `${fmd(f.checkIn)}进园`;
    return `离约定取回日还有 ${dn(f.pickupDate) - t} 天`;
  }
  if (status === 'awaiting_pickup') return `待取第 ${t - dn(f.pickupDate) + 1} 天，${fmd(f.custodyFrom)}起代管`;
  if (status === 'custody') return f.custodyDay >= 31 ? `代管第 ${f.custodyDay} 天，天数已够转待处置` : `代管第 ${f.custodyDay} 天`;
  if (status === 'pending_disposal') return `${fmd(f.transferredOn)}由${f.transferredBy ? f.transferredBy.name : ''}转入`;
  if (f.renewedTo) return `${fmd(f.renewedOn)}续寄到 ${f.renewedTo}`;
  return `${fmd(f.checkedOutOn)}出园`;
}

/* ---------- 一次性提示（跨页面） ---------- */
function setFlash(msg, extra) { sessionStorage.setItem('pb_flash', JSON.stringify({ msg, ...extra })); }
function takeFlash() {
  const raw = sessionStorage.getItem('pb_flash');
  sessionStorage.removeItem('pb_flash');
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

/* ---------- 顶部栏 ---------- */
let ME = null;
async function loadMe() {
  const r = await api('GET', '/api/me');
  if (!r.ok) throw new Error(r.error.message);
  ME = r.data;
  return ME;
}
function shell(active) {
  const link = (href, text, key) => h('a', { href, 'aria-current': active === key ? 'page' : null }, text);
  const bar = h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, '🌱 盆栽寄养'),
    h('nav', { class: 'nav', 'aria-label': '主导航' }, link('/orders', '寄养单', 'list'), link('/orders/new', '新建寄养单', 'new')),
    h('div', { class: 'spacer' }),
    h('div', { class: 'muted small' }, `今天：${fd(ME.today)}`),
    h('div', { class: 'user' },
      h('span', { 'aria-label': '当前账号' }, `${ME.account.name} `, h('span', { class: `role ${ME.account.role}` }, ME.account.roleLabel)),
      h('button', { type: 'button', class: 'linkish', onclick: logout }, '退出')));
  document.body.insertBefore(bar, document.body.firstChild);
}
async function logout() {
  await fetch('/api/session', { method: 'DELETE', credentials: 'same-origin' }).catch(() => {});
  location.assign('/login');
}

/* ---------- 对话框 ---------- */
let lastFocus = null;
function openDialog(label, children, wide) {
  closeDialog();
  lastFocus = document.activeElement;
  const dialog = h('div', { class: `dialog${wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': label }, children);
  const mask = h('div', { class: 'mask', id: 'mask' }, dialog);
  mask.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDialog(); });
  document.body.appendChild(mask);
  const first = dialog.querySelector('input, button:not([disabled])');
  if (first) first.focus();
  return dialog;
}
function closeDialog() {
  const m = document.getElementById('mask');
  if (m) {
    m.remove();
    if (lastFocus && lastFocus.isConnected) lastFocus.focus();
  }
}

function showFatal(container, message) {
  clear(container).appendChild(h('div', { class: 'card empty', role: 'alert' }, message));
}
