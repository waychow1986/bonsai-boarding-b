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
const FMT_YM = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'long' });
function fd(s) { return s ? FMT_FULL.format(new Date(dn(s) * DAY_MS)) : ''; }
// 005：月份“2026年12月”（ym 为 YYYY-MM）
function fym(ym) { return ym ? FMT_YM.format(new Date(dn(`${ym}-01`) * DAY_MS)) : ''; }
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

// 005 FR-015：取整带正负号，负号用“−”，为 0 时显示 0
function fsign(s) {
  const t = String(s);
  if (/^-?0(\.0+)?$/.test(t)) return '0';
  return t.startsWith('-') ? `\u2212${t.slice(1)}` : `+${t}`;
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
  ['voided', '已作废'],
];
function badge(status, label, attrs) {
  return h('span', { class: `st st-${status}`, ...attrs }, label);
}
// 列表“说明”栏与详情页头部的状态说明（FR-099，按原型写法；002 FR-028、LF-003）。
// 没有暂停、未作废、未转苗圃的单子文字与上线前相同（002 R-7）
function statusNote(status, f, today) {
  const t = dn(today);
  if (status === 'voided') return `${fmd(f.voidedOn)}由${f.voidedBy ? f.voidedBy.name : ''}作废`;
  if (status === 'boarding') {
    if (t < dn(f.checkIn)) return `${fmd(f.checkIn)}进园`;
    return `离约定取回日还有 ${dn(f.pickupDate) - t} 天`;
  }
  if (status === 'awaiting_pickup') return `待取第 ${t - dn(f.pickupDate) + 1} 天，${fmd(f.custodyFrom)}起代管${f.custodyShifted ? '（因参展暂停顺延）' : ''}`;
  if (status === 'custody') {
    if (f.custodyDay === 0) return '代管（参展暂停中，暂不计代管养护日）';
    if (f.custodyShifted || f.custodyPauseNote) {
      return `代管第 ${f.custodyDay} 个养护日${f.custodyDay >= 31 ? '，天数已够转待处置' : ''}（暂停日不计）`;
    }
    return f.custodyDay >= 31 ? `代管第 ${f.custodyDay} 天，天数已够转待处置` : `代管第 ${f.custodyDay} 天`;
  }
  if (status === 'pending_disposal') return `${fmd(f.transferredOn)}由${f.transferredBy ? f.transferredBy.name : ''}转入`;
  if (f.renewedTo && f.checkedOutOn) return `续寄单 ${f.renewedTo} 已作废，按续寄日 ${fmd(f.renewedOn)} 出园结算`;
  if (f.renewedTo) return `${fmd(f.renewedOn)}续寄到 ${f.renewedTo}`;
  return `${fmd(f.checkedOutOn)}出园`;
}

/* ---------- 计费口径（003 LF-001）：口径与判断都由接口给出，页面不自己推算 ---------- */
// rules：接口的 RuleView（version、label、shortLabel、largePotCm、custodyNthDay）；version 为 original / new（第 2 版）/ v3（第 3 版）
function ruleTag(rules) {
  return h('span', { class: `ver ${rules.version}`, 'aria-label': '计费口径' }, rules.label);
}
// 结算口径的判断依据（FR-021）；preRelease 时另注上线前已结算
function ruleBasisText(rules) {
  const b = rules.basis || {};
  let text;
  if (b.kind === 'chain') text = `按链尾出园日 ${fd(b.date)} 判断，整条续寄链同一口径`;
  else if (b.kind === 'renewal_voided') text = `按续寄日 ${fd(b.date)} 判断`;
  else text = `按出园日 ${fd(b.date)} 判断`;
  return rules.preRelease ? `${text}；本次调整上线前已结算，金额不变` : text;
}
// 三版口径的分界说明（006 FR-019、FR-021、R3）：登记出园对话框、结算一节、一起结账页共用，各处在前面拼自己的引导语
const RULE_SWITCH_TEXT = '出园日在 2027年9月1日（含）以后按第 3 版口径，2027年3月1日（含）～8月31日按第 2 版口径，更早的按原口径。';
// 所选出园日的口径与今天不同时的提醒（006 FR-020、R3）。出园日不会晚于今天，所以只有“早于”的写法
function ruleDiffNotice(rules) {
  if (rules.version === 'original') return '所选出园日早于 2027年3月1日，整单按原口径计算';
  if (rules.version === 'new') return '所选出园日早于 2027年9月1日，整单按第 2 版口径计算';
  return '';
}

// 参展暂停中的标记（LF-005）：未结束、未作废、今天在暂停期间
function pauseTag(activePause) {
  return activePause ? h('span', { class: 'tag pause' }, `参展暂停中 · ${fmd(activePause.end)}回园`) : null;
}

// 正式单号的前缀：JY + 年份两位 + 苗圃代码（未填时用 ··）
function idPrefix(nursery, date) {
  const yy = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date.slice(2, 4) : '··';
  return `JY${yy}${nursery || '··'}`;
}
function idPreview(nursery, date) {
  return [idPrefix(nursery, date), h('span', { class: 'ph' }, '····')];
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
const isFinance = () => Boolean(ME && ME.account.role === 'finance');
// 005 FR-002：设了所属苗圃的主管显示“主管 · {代码}”
function roleText(account) {
  return account.role === 'supervisor' && account.nursery ? `${account.roleLabel} · ${account.nursery}` : account.roleLabel;
}
function shell(active) {
  const link = (href, text, key) => h('a', { href, 'aria-current': active === key ? 'page' : null }, text);
  const role = ME.account.role;
  const bar = h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, '🌱 盆栽寄养'),
    // 005 FR-003、LF-001：财务没有“新建寄养单”；“对账单”只对财务和主管显示
    h('nav', { class: 'nav', 'aria-label': '主导航' }, link('/orders', '寄养单', 'list'),
      role !== 'finance' ? link('/orders/new', '新建寄养单', 'new') : null,
      role === 'finance' || role === 'supervisor' ? link('/statements', '对账单', 'statement') : null),
    h('div', { class: 'spacer' }),
    h('div', { class: 'muted small' }, `今天：${fd(ME.today)}`),
    h('div', { class: 'user' },
      h('span', { 'aria-label': '当前账号' }, `${ME.account.name} `, h('span', { class: `role ${ME.account.role}` }, roleText(ME.account))),
      h('button', { type: 'button', class: 'linkish', 'data-leave': 'logout', onclick: logout }, '退出')));
  document.body.insertBefore(bar, document.body.firstChild);
}
async function logout() {
  sessionStorage.removeItem(LIST_URL_KEY); // 004 FR-021：下次打开列表恢复默认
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

/* ---------- 004 客户信息：电话规范化、校验、显示（与 src/domain/customer.mjs 同样的规则与消息，只为即时提示，保存以服务端为准） ---------- */
function normPhone(v) { return String(v == null ? '' : v).trim().replace(/[\s-]/g, ''); }
function checkName(v) {
  const t = String(v == null ? '' : v).trim();
  if (!t) return '请填写客户姓名';
  const n = [...t].length;
  if (n > 50) return `客户姓名最多 50 个字，现在是 ${n} 个字`;
  return '';
}
function checkPhone(v) {
  const t = normPhone(v);
  if (!t) return '请填写客户电话';
  if (!/^\d+$/.test(t)) return '客户电话只能填数字';
  if (t.length !== 11) return `客户电话应为 11 位手机号，现在是 ${t.length} 位`;
  if (t[0] !== '1') return '客户电话应为 1 开头的 11 位手机号';
  return '';
}
// 电话查询框：{ mode: 'full' | 'last4', digits } / { empty: true } / { invalid: true }
function phoneMode(v) {
  const t = normPhone(v);
  if (!t) return { empty: true };
  if (/^\d{11}$/.test(t)) return { mode: 'full', digits: t };
  if (/^\d{4}$/.test(t)) return { mode: 'last4', digits: t };
  return { invalid: true };
}
// 页面上按 3-4-4 分段显示完整号码（人的答案 R3）
function showPhone(p) { return p ? `${p.slice(0, 3)} ${p.slice(3, 7)} ${p.slice(7)}` : ''; }
const RECORD_LABELS = {
  created: '新建时登记客户信息', renewal: '续寄时沿用原单客户信息', filled: '补填客户信息', edited: '修改客户信息',
};

/* ---------- 004 “返回列表”带回原来的列表（FR-020、FR-021） ---------- */
const LIST_URL_KEY = 'pb_list_url';
function rememberListUrl() { sessionStorage.setItem(LIST_URL_KEY, location.pathname + location.search); }
function listUrl() {
  const u = sessionStorage.getItem(LIST_URL_KEY);
  return u && /^\/orders(\?|$)/.test(u) ? u : '/orders';
}
