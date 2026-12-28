// 盆栽寄养 · 界面原型的公用脚本。数据全部写死在本文件里，不连后端。
// 预览环境不能用本地存储，页面之间的状态（登录角色、演示日期、在原型里做过的操作）都放在网址参数里。
'use strict';

/* ---------- 日期 ---------- */
const DAY = 864e5;
function dn(s) { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; }
function ds(n) { return new Date(n * DAY).toISOString().slice(0, 10); }
const FMT_FULL = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
const FMT_MD = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', month: 'long', day: 'numeric' });
function fd(s) { return s ? FMT_FULL.format(new Date(dn(s) * DAY)) : ''; }
function fmd(s) { return FMT_MD.format(new Date(dn(s) * DAY)); }
function frange(a, b) {
  if (a === b) return fd(a);
  return FMT_FULL.formatRange(new Date(dn(a) * DAY), new Date(dn(b) * DAY));
}

/* ---------- 账号 ---------- */
const ACCOUNTS = {
  linxiao: { name: '林晓', role: 'front', password: '123456' },
  zhoumin: { name: '周敏', role: 'sup', password: '123456' },
};
const ROLE_NAME = { front: '前台', sup: '主管' };
const STATUSES = ['在养', '待取', '代管', '待处置', '已结束'];

/* ---------- 原型里出现、意图没有的规则（待定） ---------- */
const RULES = {
  R1: '通知记录只能追加，不能删除或修改',
  R2: '通知日期默认当天，可补登；不早于进园日、不晚于今天；已结束的单子不能再记',
  R3: '通知记录同时显示记录人',
  R4: '列表默认显示全部状态（含已结束），新登记的在前，每页 20 条',
  R5: '所有账号能看、能办所有苗圃的单子，列表可按苗圃筛选',
  R6: '续寄日默认当天，可改；不早于原单约定取回日、不晚于今天；待处置的单子不早于转待处置日',
  R7: '新的约定取回日不早于续寄日（可同一天）',
  R8: '续寄单号由系统生成：链头单号加“-X序号”；苗圃同原单，下单日期为续寄日',
  R9: '主管也能做前台的全部操作（新建、记通知、续寄、出园）',
  R10: '转待处置只需确认，不填原因；单上记操作人和日期',
  R11: '进园日晚于今天的单子（提前登记）也显示“在养”，新建时不限制进园日',
  R12: '登录密码输错不锁定账号；连续 8 小时无操作需重新登录',
  R13: '逐盆金额按实际值显示，去掉末尾的 0，最多 3 位小数',
  R14: '同一张单同一天可以记多条通知',
};
function tbd(id) { return `<span class="tbd" title="待定 ${id}：${RULES[id]}">待定 ${id}</span>`; }

/* ---------- 写死的演示数据 ---------- */
const DEFAULT_TODAY = '2027-01-17';
const DEMO_DATES = ['2026-12-09', '2026-12-10', '2026-12-17', '2026-12-18', '2026-12-21', '2027-01-10', '2027-01-16', '2027-01-17'];

// 寄养单（登记时的字段，与现有登记规则相同）
function O(id, nursery, orderedOn, checkIn, pickupDate, pots) {
  return { id, nursery, orderedOn, checkIn, pickupDate, pots: pots.map(([d, p]) => ({ diameterCm: d, dailyPrice: p })) };
}
const BASE_ORDERS = [
  O('JY26BH0114', 'BH', '2026-09-25', '2026-09-26', '2026-10-15', [[55, 9]]),
  O('JY26QS0107', 'QS', '2026-10-19', '2026-10-20', '2026-11-01', [[30, 4], [44, 5.5]]),
  O('JY26BH0111', 'BH', '2026-11-01', '2026-11-02', '2026-11-20', [[38, 4.2], [41, 4.2]]),
  O('JY26BH0106', 'BH', '2026-11-20', '2026-11-21', '2026-12-05', [[50, 8]]),
  O('JY26QS0105', 'QS', '2026-11-28', '2026-11-29', '2026-12-10', [[36, 4.5]]),
  O('JY26QS0103', 'QS', '2026-11-30', '2026-12-01', '2026-12-10', [[30, 4]]),
  O('JY26QS0108', 'QS', '2026-11-30', '2026-12-01', '2026-12-10', [[30, 4], [40, 4]]),
  O('JY26QS0109', 'QS', '2026-11-30', '2026-12-01', '2026-12-05', [[30, 4.5], [40, 3]]),
  O('JY26QS0110', 'QS', '2026-11-30', '2026-12-01', '2026-12-10', [[30, 4]]),
  O('JY26QS0112', 'QS', '2026-11-30', '2026-12-01', '2026-12-15', [[40, 4.5], [39, 4.5]]),
  O('JY26QS0113', 'QS', '2026-11-30', '2026-12-01', '2026-12-08', [[30, 4.15]]),
  O('JY26QS0115', 'QS', '2026-11-30', '2026-12-01', '2026-12-10', [[30, 4.5]]),
  O('JY26BH0104', 'BH', '2026-12-04', '2026-12-05', '2026-12-28', [[42, 5], [25, 3]]),
  O('JY26QS0102', 'QS', '2026-12-19', '2026-12-20', '2027-01-14', [[28, 3.5]]),
  O('JY26QS0101', 'QS', '2027-01-07', '2027-01-08', '2027-02-05', [[32, 4.5], [45, 6]]),
];
// 让列表“数据很多”的普通单子
const BASE_EVENTS_EXTRA = [];
[
  ['JY26QS0116', 'QS', '2026-11-10', '2026-11-30', [[26, 3]], '2026-11-30'],
  ['JY26BH0117', 'BH', '2026-11-15', '2026-12-01', [[33, 4]], '2026-12-03'],
  ['JY26QS0118', 'QS', '2026-11-18', '2026-12-18', [[41, 5], [41, 5]], '2026-12-19'],
  ['JY26BH0119', 'BH', '2026-11-22', '2026-12-12', [[29, 3.8]], '2026-12-14'],
  ['JY26QS0120', 'QS', '2026-12-01', '2026-12-31', [[35, 4.2]], '2027-01-02'],
  ['JY26QS0121', 'QS', '2026-12-03', '2027-01-03', [[24, 3]], null],
  ['JY26BH0122', 'BH', '2026-12-06', '2027-01-06', [[46, 6.5]], null],
  ['JY26QS0123', 'QS', '2026-12-08', '2027-01-12', [[31, 4]], null],
  ['JY26BH0124', 'BH', '2026-12-10', '2027-01-15', [[27, 3.5], [27, 3.5], [27, 3.5]], null],
  ['JY26QS0125', 'QS', '2026-12-12', '2027-01-16', [[38, 4.5]], null],
  ['JY26QS0126', 'QS', '2026-12-15', '2027-01-20', [[30, 4]], null],
  ['JY26BH0127', 'BH', '2026-12-18', '2027-01-25', [[40, 5]], null],
  ['JY26QS0128', 'QS', '2026-12-22', '2027-01-30', [[22, 2.8]], null],
  ['JY26BH0129', 'BH', '2026-12-28', '2027-02-10', [[35, 4.2]], null],
  ['JY26QS0130', 'QS', '2027-01-02', '2027-02-02', [[48, 7]], null],
  ['JY26QS0131', 'QS', '2027-01-05', '2027-01-26', [[33, 4]], null],
  ['JY26BH0132', 'BH', '2027-01-09', '2027-02-20', [[36, 4.5]], null],
  ['JY26QS0133', 'QS', '2027-01-12', '2027-03-01', [[30, 4], [30, 4]], null],
  ['JY26QS0134', 'QS', '2027-01-15', '2027-02-14', [[52, 8.5]], null],
].forEach(([id, n, ci, pk, pots, out]) => {
  BASE_ORDERS.push(O(id, n, ds(dn(ci) - 1), ci, pk, pots));
  if (out) BASE_EVENTS_EXTRA.push({ t: 'out', id, d: out, by: '陈佳' });
});

// 已经发生过的操作：通知（note）、转待处置（xfer）、出园（out）、续寄（renew）
const BASE_EVENTS = [
  { t: 'note', id: 'JY26BH0114', d: '2026-10-15', by: '陈佳' },
  { t: 'note', id: 'JY26BH0114', d: '2026-10-22', by: '林晓' },
  { t: 'note', id: 'JY26BH0114', d: '2026-11-02', by: '陈佳' },
  { t: 'xfer', id: 'JY26BH0114', d: '2026-11-30', by: '周敏' },
  { t: 'note', id: 'JY26QS0107', d: '2026-11-01', by: '林晓' },
  { t: 'note', id: 'JY26QS0107', d: '2026-11-08', by: '林晓' },
  { t: 'note', id: 'JY26QS0107', d: '2026-11-20', by: '陈佳' },
  { t: 'xfer', id: 'JY26QS0107', d: '2026-12-12', by: '周敏' },
  { t: 'note', id: 'JY26BH0111', d: '2026-11-20', by: '陈佳' },
  { t: 'note', id: 'JY26BH0111', d: '2026-11-25', by: '陈佳' },
  { t: 'renew', id: 'JY26BH0111', d: '2026-12-15', pickup: '2027-02-15', newId: 'JY26BH0111-X1', by: '林晓' },
  { t: 'note', id: 'JY26BH0106', d: '2026-12-06', by: '林晓' },
  { t: 'note', id: 'JY26QS0105', d: '2026-12-09', by: '林晓' },
  { t: 'note', id: 'JY26QS0105', d: '2026-12-12', by: '陈佳' },
  { t: 'note', id: 'JY26QS0105', d: '2026-12-16', by: '林晓' },
  { t: 'note', id: 'JY26QS0103', d: '2026-12-10', by: '林晓' },
  { t: 'note', id: 'JY26QS0103', d: '2026-12-15', by: '陈佳' },
  { t: 'out', id: 'JY26QS0108', d: '2026-12-20', by: '林晓' },
  { t: 'out', id: 'JY26QS0109', d: '2026-12-02', by: '陈佳' },
  { t: 'note', id: 'JY26QS0110', d: '2026-12-11', by: '林晓' },
  { t: 'renew', id: 'JY26QS0110', d: '2026-12-20', pickup: '2027-01-10', newId: 'JY26QS0110-X1', by: '林晓' },
  { t: 'out', id: 'JY26QS0110-X1', d: '2027-01-05', by: '陈佳' },
  { t: 'out', id: 'JY26QS0112', d: '2026-12-11', by: '林晓' },
  { t: 'out', id: 'JY26QS0113', d: '2026-12-04', by: '林晓' },
  { t: 'out', id: 'JY26QS0115', d: '2026-12-04', by: '陈佳' },
  { t: 'note', id: 'JY26BH0104', d: '2026-12-28', by: '林晓' },
  { t: 'note', id: 'JY26QS0102', d: '2027-01-14', by: '陈佳' },
  { t: 'note', id: 'JY26QS0121', d: '2027-01-03', by: '林晓' },
  { t: 'note', id: 'JY26QS0121', d: '2027-01-08', by: '林晓' },
  { t: 'note', id: 'JY26BH0122', d: '2027-01-07', by: '陈佳' },
].concat(BASE_EVENTS_EXTRA);

/* ---------- 网址参数中的会话状态 ---------- */
const Q = new URLSearchParams(location.search);
const ROLE = Q.get('as');               // front / sup；没有就是未登录
const TODAY = Q.get('today') || DEFAULT_TODAY;
let EXTRA = [];                         // 在原型里做过的操作
try { EXTRA = JSON.parse(Q.get('x') || '[]'); } catch (e) { EXTRA = []; }
const ME = ROLE === 'sup' ? ACCOUNTS.zhoumin : ROLE === 'front' ? ACCOUNTS.linxiao : null;

function href(page, params = {}, extra = EXTRA) {
  const p = new URLSearchParams();
  if (ROLE) p.set('as', ROLE);
  if (TODAY !== DEFAULT_TODAY) p.set('today', TODAY);
  if (extra.length) p.set('x', JSON.stringify(extra));
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, v);
  const s = p.toString();
  return page + (s ? '?' + s : '');
}
function act(ev, page, params) { location.href = href(page, params, EXTRA.concat([ev])); }

/* ---------- 按“今天”还原所有寄养单 ---------- */
function buildState(today = TODAY) {
  const T = dn(today);
  const map = new Map();
  const clone = (o) => ({ ...o, pots: o.pots.map((p) => ({ ...p })), notices: [], transfer: null, checkOut: null, renewedTo: null, renewOn: null, renewOf: o.renewOf || null });
  for (const o of BASE_ORDERS) if (dn(o.orderedOn) <= T) map.set(o.id, clone(o));
  for (const ev of BASE_EVENTS.concat(EXTRA)) {
    if (dn(ev.d) > T) continue;            // 演示日期之后才发生的事，当作还没发生
    if (ev.t === 'new') { map.set(ev.o.id, clone({ ...ev.o, createdBy: ev.by, fresh: true })); continue; }
    const o = map.get(ev.id);
    if (!o) continue;
    if (ev.t === 'note') o.notices.push({ d: ev.d, by: ev.by, at: ev.at });
    if (ev.t === 'xfer') o.transfer = { d: ev.d, by: ev.by };
    if (ev.t === 'out') o.checkOut = { d: ev.d, by: ev.by };
    if (ev.t === 'renew') {
      o.renewedTo = ev.newId; o.renewOn = ev.d; o.renewBy = ev.by;
      map.set(ev.newId, clone({ id: ev.newId, nursery: o.nursery, orderedOn: ev.d, checkIn: ev.d, pickupDate: ev.pickup, pots: o.pots, renewOf: o.id }));
    }
  }
  return map;
}

/* ---------- 状态 ---------- */
function statusOf(o, today = TODAY) {
  if (o.checkOut || o.renewedTo) return '已结束';
  if (o.transfer) return '待处置';
  const t = dn(today), p = dn(o.pickupDate);
  if (t >= p + 8) return '代管';
  if (t >= p) return '待取';
  return '在养';
}
// 某一个养护日的状态（计价用）
function dayStatus(o, day) {
  if (o.transfer && day >= dn(o.transfer.d)) return '待处置';
  const p = dn(o.pickupDate);
  if (day >= p + 8) return '代管';
  if (day >= p) return '待取';
  return '在养';
}
function badge(s) { return `<span class="st st-${s}">${s}</span>`; }
function custodyStart(o) { return dn(o.pickupDate) + 8; }
// 列表“说明”一栏
function statusNote(o, today = TODAY) {
  const s = statusOf(o, today), t = dn(today), p = dn(o.pickupDate);
  if (s === '在养') return t < dn(o.checkIn) ? `${fmd(o.checkIn)}进园` : `离约定取回日还有 ${p - t} 天`;
  if (s === '待取') return `待取第 ${t - p + 1} 天，${fmd(ds(p + 8))}起代管`;
  if (s === '代管') {
    const n = t - custodyStart(o) + 1;
    return n >= 31 ? `代管第 ${n} 天，天数已够转待处置` : `代管第 ${n} 天`;
  }
  if (s === '待处置') return `${fmd(o.transfer.d)}由${o.transfer.by}转入`;
  if (o.renewedTo) return `${fmd(o.renewOn)}续寄到 ${o.renewedTo}`;
  return `${fmd(o.checkOut.d)}出园`;
}

/* ---------- 续寄链 ---------- */
function chainOf(map, o) {
  const list = [o];
  while (list[0].renewOf) list.unshift(map.get(list[0].renewOf));
  let last = o;
  while (last.renewedTo && map.get(last.renewedTo)) { last = map.get(last.renewedTo); list.push(last); }
  return list;
}
function nextRenewId(map, o) {
  const chain = chainOf(map, o);
  return chain[0].id + '-X' + chain.length;
}

/* ---------- 结算（金额用 0.001 元为单位的整数计算，避免小数误差） ---------- */
// 返回：{ segments:[{order, runs:[{from,to,days,status,sur}]}], totalDays, fillDays, pots:[{...,mult,unit,days,amount}], sum, total }
function settle(map, finalOrder, outDate) {
  const chain = chainOf(map, finalOrder).slice(0, chainOf(map, finalOrder).indexOf(finalOrder) + 1);
  const segments = [];
  let totalDays = 0;
  for (const o of chain) {
    const start = dn(o.checkIn) + 1;
    const end = o === finalOrder ? dn(outDate) : dn(o.renewOn);
    const runs = [];
    for (let d = start; d <= end; d++) {
      const st = dayStatus(o, d), sur = st === '代管' || st === '待处置';
      const last = runs[runs.length - 1];
      if (last && last.status === st) { last.to = ds(d); last.days++; }
      else runs.push({ from: ds(d), to: ds(d), days: 1, status: st, sur });
    }
    const days = Math.max(0, end - start + 1);
    totalDays += days;
    segments.push({ order: o, from: o.checkIn, to: o === finalOrder ? outDate : o.renewOn, days, runs });
  }
  const fillDays = Math.max(0, 3 - totalDays);
  const pots = finalOrder.pots.map((p, i) => {
    const mult = p.diameterCm >= 40 ? 15 : 10;           // 大盆 1.5 倍
    const unit = Math.round(p.dailyPrice * 100) * mult;   // 每个养护日，单位 0.001 元
    let amount = 0, plain = 0, surDays = 0;
    for (const seg of segments) for (const r of seg.runs) {
      amount += unit * r.days * (r.sur ? 2 : 1);
      if (r.sur) surDays += r.days; else plain += r.days;
    }
    amount += unit * fillDays;                            // 保底补足：不翻倍
    return { no: i + 1, ...p, mult, unit, days: totalDays, plain, surDays, amount };
  });
  const sum = pots.reduce((a, p) => a + p.amount, 0);
  const total = Math.round(sum / 100);                    // 只在整单合计时四舍五入到角，单位 0.1 元
  return { chain, segments, totalDays, fillDays, pots, sum, total };
}
function runAmount(pot, run) { return pot.unit * run.days * (run.sur ? 2 : 1); }
function money(milli) { return (milli / 1000).toFixed(3).replace(/\.?0+$/, ''); }  // 逐盆金额：不取整（R13）
function jiao(t) { return (t / 10).toFixed(1); }                                  // 整单合计：到角
function unitText(p) { return money(p.unit); }

/* ---------- 转待处置的条件 ---------- */
function transferCheck(o, today = TODAY) {
  const t = dn(today), s = statusOf(o, today), cs = custodyStart(o);
  const items = [];
  items.push({ ok: s === '代管', text: '当前状态为代管', why: s === '代管' ? '' : `当前状态是“${s}”，只有代管的单子才能转` });
  const n = t - cs + 1, earliest = ds(cs + 30);
  items.push({
    ok: n >= 31, text: '代管满 30 个养护日（从第 31 个代管养护日起可转）',
    why: n >= 31 ? `今天是第 ${n} 个代管养护日` :
      n >= 1 ? `代管养护日还没满 30 个：今天是第 ${n} 个，还差 ${31 - n} 天；最早可以转的日期是 ${fd(earliest)}` :
        `还没进入代管（${fd(ds(cs))}起代管）；最早可以转的日期是 ${fd(earliest)}`,
  });
  const valid = o.notices.filter((x) => x.d >= o.pickupDate).map((x) => x.d).sort();
  const early = o.notices.filter((x) => x.d < o.pickupDate).map((x) => fmd(x.d));
  const earlyText = early.length ? `；${early.join('、')}的通知早于约定取回日，不计` : '';
  items.push({
    ok: valid.length >= 2, text: '取回通知至少 2 次（只计约定取回日当天及之后的）',
    why: valid.length >= 2 ? `有效通知 ${valid.length} 次${earlyText}` : `有效通知 ${valid.length} 次，还差 ${2 - valid.length} 次通知${earlyText}`,
  });
  if (valid.length >= 2) {
    const a = valid[0], b = valid[valid.length - 1], gap = dn(b) - dn(a);
    items.push({
      ok: gap >= 5, text: '最早与最晚两次通知相隔不少于 5 天',
      why: gap >= 5 ? `${fmd(a)}与${fmd(b)}相隔 ${gap} 天` : `${fmd(a)}与${fmd(b)}相隔 ${gap} 天，还差 ${5 - gap} 天`,
    });
  } else {
    items.push({ ok: false, text: '最早与最晚两次通知相隔不少于 5 天', why: '有效通知不足 2 次，无法计算相隔天数' });
  }
  return { ok: items.every((i) => i.ok), items, earliest };
}

/* ---------- 页面框架 ---------- */
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function requireLogin() {
  if (!ME) {
    const page = location.pathname.split('/').pop() || 'list.html';
    location.replace('index.html?need=1&next=' + encodeURIComponent(page + location.search));
    return false;
  }
  return true;
}
function shell(active) {
  const opts = DEMO_DATES.map((d) => `<option value="${d}"${d === TODAY ? ' selected' : ''}>${fd(d)}</option>`).join('');
  const html = `
  <div class="topbar">
    <div class="brand">🌱 盆栽寄养</div>
    <nav class="nav">
      <a href="${href('list.html')}" class="${active === 'list' ? 'active' : ''}">寄养单</a>
      <a href="${href('new.html')}" class="${active === 'new' ? 'active' : ''}">新建寄养单</a>
    </nav>
    <div class="spacer"></div>
    <div class="muted small">今天：${fd(TODAY)}</div>
    <div class="user">${esc(ME.name)} <span class="role ${ROLE}" id="current-role">${ROLE_NAME[ME.role]}</span>
      <a href="index.html" class="small">退出</a></div>
  </div>
  <div class="demo-bar">
    <b>原型演示</b>
    <span>把“今天”换成：<select id="demo-today">${opts}</select></span>
    <span>（状态随日期自动变化；正式系统按苗圃所在地的当天日期，没有这一栏）</span>
    <span>切换账号：<a href="${href('list.html', {}).replace(/as=\w+/, 'as=front')}">林晓 · 前台</a> /
      <a href="${href('list.html', {}).replace(/as=\w+/, 'as=sup')}">周敏 · 主管</a></span>
    <a href="guide.html">原型导览</a>
  </div>`;
  document.body.insertAdjacentHTML('afterbegin', html);
  document.getElementById('demo-today').addEventListener('change', (e) => {
    const p = new URLSearchParams(location.search);
    p.set('today', e.target.value);
    location.href = location.pathname.split('/').pop() + '?' + p.toString();
  });
}

/* ---------- 对话框（预览环境不能用浏览器自带的弹窗） ---------- */
function openDialog(html, wide) {
  let m = document.getElementById('mask');
  if (!m) { m = document.createElement('div'); m.id = 'mask'; m.className = 'mask'; document.body.appendChild(m); }
  m.innerHTML = `<div class="dialog${wide ? ' wide' : ''}" role="dialog">${html}</div>`;
  m.classList.add('open');
  m.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeDialog));
  return m.firstElementChild;
}
function closeDialog() { const m = document.getElementById('mask'); if (m) m.classList.remove('open'); }
