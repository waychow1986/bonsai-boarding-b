// 盆栽寄养 · 第 003 次交付（计费和代管按公司新口径调整）的界面原型公用脚本。
// 数据全部写死在本文件里，不连后端；页面之间的状态（演示的“今天”、账号、模拟办理的操作）都放在网址参数里。
// 金额、状态、日期由下面的演示计算按意图里的口径算出，保证各页面上的数字一致。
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
  if (a === b) return fmd(a);
  return `${fmd(a)}–${fmd(b)}`;
}
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ---------- 网址参数：今天、账号、模拟办理 ---------- */
const Q = new URLSearchParams(location.search);
const TODAY_OPTIONS = [
  ['2027-02-26', '2027年2月26日（新口径生效前）'],
  ['2027-02-28', '2027年2月28日（生效前最后一天）'],
  ['2027-03-01', '2027年3月1日（新口径生效当天）'],
  ['2027-03-02', '2027年3月2日'],
  ['2027-03-10', '2027年3月10日（默认）'],
];
const TODAY = TODAY_OPTIONS.some((o) => o[0] === Q.get('today')) ? Q.get('today') : '2027-03-10';
const AS = Q.get('as') === 'sup' ? 'sup' : 'front';
const ME = AS === 'sup' ? { name: '周敏', role: 'supervisor', roleLabel: '主管' } : { name: '林晓', role: 'frontdesk', roleLabel: '前台' };
// sim：原型里“确认”过的操作，形如 co:单号:日期（登记出园）、void:单号（作废）；多个用 , 分隔
const SIM = (Q.get('sim') || '').split(',').filter(Boolean);
function url(page, extra) {
  const p = new URLSearchParams();
  p.set('as', AS);
  p.set('today', TODAY);
  if (SIM.length) p.set('sim', SIM.join(','));
  for (const [k, v] of Object.entries(extra || {})) {
    if (v === null || v === undefined || v === '') p.delete(k); else p.set(k, v);
  }
  return `${page}?${p.toString()}`;
}

// 当前页面换几个参数
function here(extra) {
  const p = new URLSearchParams(location.search);
  if (!p.get('as')) p.set('as', AS);
  if (!p.get('today')) p.set('today', TODAY);
  for (const [k, v] of Object.entries(extra)) { if (v === null) p.delete(k); else p.set(k, v); }
  return `${location.pathname.split('/').pop() || 'index.html'}?${p.toString()}`;
}

/* ---------- 原型里出现、意图没有的规则（待定） ---------- */
const RULES = {
  R1: '苗圃的“今天”早于 2027 年 3 月 1 日时，新建页与详情页在会受新口径影响的地方加一行提前提示：盆径 35～39.9 厘米的盆提示“3 月 1 日（含）以后出园按大盆计”；还没出园的单子提示“3 月 1 日（含）以后出园时，代管从某日起”。状态与金额仍按现行口径，提示不改变计算',
  R2: '已出园结算的单子，详情页盆栽一节的大盆标记与每日金额按这张单结算时用的口径显示（与结算明细一致），并注明口径；还没出园、已续寄未结算、已作废的单子按“今天”适用的口径显示',
  R3: '结算明细在口径标注下面写一句判断依据：普通出园写“按出园日 X 判断”；续寄链写“按链尾出园日 X 判断，整条链同一口径”；续寄单作废写“按续寄日 X 判断”；本次上线前保存的结算另注“本次调整上线前已结算，金额不变”',
  R4: '登记出园对话框中，所选出园日与“今天”适用的口径不同时（补登 3 月 1 日以前的出园日），预览上方提示“所选出园日早于 2027 年 3 月 1 日，整单按原口径计算”',
};
function tbd(id) {
  return `<span class="tbd" title="待定 ${id}：${esc(RULES[id])}">待定 ${id}</span>`;
}

/* ---------- 口径 ---------- */
const SWITCH = '2027-03-01';
const REG = {
  old: { key: 'old', label: '原口径（2027年3月1日前）', large: 40, grace: 7, nth: 8 },
  new: { key: 'new', label: '新口径（2027年3月1日起）', large: 35, grace: 5, nth: 6 },
};
function regimeFor(date) { return date >= SWITCH ? REG.new : REG.old; }
function verTag(reg) { return `<span class="ver ${reg.key}" aria-label="计费口径">${reg.label}</span>`; }
function isLarge(d, reg) { return Number(d) >= reg.large; }

/* ---------- 金额（按千分之一元的整数算，避免浮点） ---------- */
function milli(price) { return Math.round(Number(price) * 1000); }
function money(m) { // 去掉末尾 0
  const s = (m / 1000).toFixed(3);
  return s.replace(/\.?0+$/, '');
}
function money1(m) { return (Math.floor((m + 50) / 100) / 10).toFixed(1); } // 四舍五入到角
function price2(p) { return Number(p).toFixed(2); }

/* ---------- 写死的演示数据 ---------- */
// 事件都带“办理日”on：办理日晚于演示的“今天”时当作还没发生，切换“今天”可以看到前后变化。
const P = (d, p) => ({ d: String(d), p });
const ORDERS_RAW = [
  { id: 'JY26QS0102', nursery: 'QS', orderedOn: '2026-11-28', checkIn: '2026-12-01', pickup: '2027-01-20', createdOn: '2026-11-28', pots: [P(33, 3.5)],
    notices: [{ date: '2027-01-22', by: '林晓' }, { date: '2027-02-05', by: '王芳' }, { date: '2027-02-20', by: '林晓' }] },
  { id: 'JY26HQ0090', nursery: 'HQ', orderedOn: '2026-12-03', checkIn: '2026-12-05', pickup: '2026-12-30', createdOn: '2026-12-03', pots: [P(40, 5)],
    notices: [{ date: '2027-01-02', by: '林晓' }, { date: '2027-01-12', by: '林晓' }], transfer: { date: '2027-02-15', on: '2027-02-15', by: '周敏' } },
  { id: 'JY27QS0002', nursery: 'QS', orderedOn: '2027-01-04', checkIn: '2027-01-05', pickup: '2027-01-25', createdOn: '2027-01-04', pots: [P(35, 3)],
    renewal: { to: 'JY27QS0014', date: '2027-02-05', on: '2027-02-05', by: '林晓' } },
  { id: 'JY27QS0005', nursery: 'QS', orderedOn: '2027-01-08', checkIn: '2027-01-10', pickup: '2027-02-08', createdOn: '2027-01-08', pots: [P(37, 4), P(42, 4)],
    checkOut: { date: '2027-02-18', on: '2027-02-18', by: '林晓', reason: 'checkout' }, legacySnapshot: true },
  { id: 'JY27HQ0003', nursery: 'HQ', orderedOn: '2027-01-09', checkIn: '2027-01-10', pickup: '2027-02-10', createdOn: '2027-01-09', pots: [P(36, 5)],
    renewal: { to: 'JY27HQ0013', date: '2027-02-20', on: '2027-02-20', by: '林晓' },
    checkOut: { date: '2027-02-20', on: '2027-03-05', by: '周敏', reason: 'renewal_voided' } },
  { id: 'JY27BH0004', nursery: 'BH', orderedOn: '2027-01-18', checkIn: '2027-01-20', pickup: '2027-02-08', createdOn: '2027-01-18', pots: [P(39, 4.5), P(20, 2)],
    renewal: { to: 'JY27BH0009', date: '2027-02-16', on: '2027-02-16', by: '林晓' } },
  { id: 'JY27HQ0008', nursery: 'HQ', orderedOn: '2027-01-30', checkIn: '2027-02-01', pickup: '2027-02-25', createdOn: '2027-01-30', pots: [P(45, 6), P(32, 3)],
    pauses: [{ start: '2027-02-27', end: '2027-03-05', on: '2027-02-20', by: '林晓' }], notices: [{ date: '2027-02-26', by: '林晓' }] },
  { id: 'JY27QS0019', nursery: 'QS', orderedOn: '2027-01-31', checkIn: '2027-02-01', pickup: '2027-02-20', createdOn: '2027-01-31', pots: [P(38, 4), P(25, 2)],
    checkOut: { date: '2027-03-05', on: '2027-03-05', by: '林晓', reason: 'checkout' } },
  { id: 'JY27QS0014', nursery: 'QS', orderedOn: '2027-02-05', checkIn: '2027-02-05', pickup: '2027-02-26', createdOn: '2027-02-05', pots: [P(35, 3)], renewedFrom: 'JY27QS0002',
    checkOut: { date: '2027-03-04', on: '2027-03-04', by: '林晓', reason: 'checkout' } },
  { id: 'JY27HQ0011', nursery: 'HQ', orderedOn: '2027-02-04', checkIn: '2027-02-05', pickup: '2027-02-18', createdOn: '2027-02-04', pots: [P(36, 4)],
    checkOut: { date: '2027-02-27', on: '2027-03-02', by: '林晓', reason: 'checkout' } },
  { id: 'JY27QS0024', nursery: 'QS', orderedOn: '2027-02-07', checkIn: '2027-02-08', pickup: '2027-02-24', createdOn: '2027-02-07', pots: [P(35, 4)],
    renewal: { to: 'JY27QS0036', date: '2027-03-03', on: '2027-03-03', by: '林晓' } },
  { id: 'JY27QS0027', nursery: 'QS', orderedOn: '2027-02-09', checkIn: '2027-02-10', pickup: '2027-02-22', createdOn: '2027-02-09', pots: [P(36, 5)],
    notices: [{ date: '2027-02-23', by: '王芳' }] },
  { id: 'JY27BH0009', nursery: 'BH', orderedOn: '2027-02-16', checkIn: '2027-02-16', pickup: '2027-03-25', createdOn: '2027-02-16', pots: [P(39, 4.5), P(20, 2)], renewedFrom: 'JY27BH0004' },
  { id: 'JY27QS0031', nursery: 'QS', orderedOn: '2027-02-18', checkIn: '2027-02-20', pickup: '2027-03-01', createdOn: '2027-02-18', pots: [P(38, 4), P(30, 3)],
    notices: [{ date: '2027-03-03', by: '林晓' }] },
  { id: 'JY27HQ0013', nursery: 'HQ', orderedOn: '2027-02-20', checkIn: '2027-02-20', pickup: '2027-03-15', createdOn: '2027-02-20', pots: [P(36, 5)], renewedFrom: 'JY27HQ0003',
    void: { on: '2027-03-05', by: '周敏', reason: '客户当天改主意不续寄了，续寄登记有误' } },
  { id: 'JY27HQ0015', nursery: 'HQ', orderedOn: '2027-02-25', checkIn: '2027-02-26', pickup: '2027-03-08', createdOn: '2027-02-25', pots: [P(40, 5)] },
  { id: 'JY27QS0036', nursery: 'QS', orderedOn: '2027-03-03', checkIn: '2027-03-03', pickup: '2027-03-20', createdOn: '2027-03-03', pots: [P(35, 4)], renewedFrom: 'JY27QS0024' },
  { id: 'JY27QS0035', nursery: 'QS', orderedOn: '2027-03-08', checkIn: '2027-03-08', pickup: '2027-03-25', createdOn: '2027-03-08', pots: [P(34.9, 3), P(35, 3)] },
];
// 列表翻页用的普通在养单（数据很多的情况）
for (let i = 0; i < 12; i++) {
  const day = String(10 + i).padStart(2, '0');
  ORDERS_RAW.push({ id: `JY27BH00${String(10 + i).padStart(2, '0')}`, nursery: 'BH', orderedOn: `2027-02-${day}`, checkIn: `2027-02-${day}`,
    pickup: `2027-04-${day}`, createdOn: `2027-02-${day}`, pots: [P(28, 3)] });
}

/* ---------- 模拟办理（原型里点“确认”后的结果） ---------- */
const ORDERS = new Map(ORDERS_RAW.map((o) => [o.id, JSON.parse(JSON.stringify(o))]));
for (const s of SIM) {
  const [kind, id, date] = s.split(':');
  const o = ORDERS.get(id);
  if (!o) continue;
  if (kind === 'co') o.checkOut = { date, on: TODAY, by: ME.name, reason: 'checkout' };
  if (kind === 'void') {
    o.void = { on: TODAY, by: ME.name, reason: '（原型演示）登记有误' };
    const orig = o.renewedFrom && ORDERS.get(o.renewedFrom);
    if (orig) orig.checkOut = { date: orig.renewal.date, on: TODAY, by: ME.name, reason: 'renewal_voided' };
  }
}
const on = (ev) => !!ev && (ev.on || ev.date) <= TODAY;
function visible(o) { return o.createdOn <= TODAY; }
function byId(id) { return ORDERS.get(id); }

/* ---------- 状态与关键日期 ---------- */
const STATUS_LABEL = { boarding: '在养', awaiting_pickup: '待取', custody: '代管', pending_disposal: '待处置', closed: '已结束', voided: '已作废' };
function pausesOf(o) { return (o.pauses || []).filter((p) => p.on <= TODAY); }
function pauseAt(o, n) { return pausesOf(o).find((p) => n >= dn(p.start) && n <= dn(p.end)) || null; }
function custodyFromN(o, reg, ignorePause) {
  let n = dn(o.pickup), c = 0;
  for (;;) { n++; if (ignorePause || !pauseAt(o, n)) { c++; if (c === reg.grace + 1) return n; } }
}
function earliestTransferN(o, reg, ignorePause) {
  let n = custodyFromN(o, reg, ignorePause) - 1, c = 0;
  for (;;) { n++; if (ignorePause || !pauseAt(o, n)) { c++; if (c === 31) return n; } }
}
function custodyDay(o, reg) {
  const t = dn(TODAY); let c = 0;
  for (let n = custodyFromN(o, reg); n <= t; n++) if (!pauseAt(o, n)) c++;
  return c;
}
// 还没出园的单子按“今天出园”适用的口径判断状态（AC3）
function statusReg() { return regimeFor(TODAY); }
function statusOf(o) {
  if (on(o.void)) return 'voided';
  if (on(o.checkOut) || on(o.renewal)) return 'closed';
  if (on(o.transfer)) return 'pending_disposal';
  const t = dn(TODAY);
  if (t >= custodyFromN(o, statusReg())) return 'custody';
  if (t >= dn(o.pickup)) return 'awaiting_pickup';
  return 'boarding';
}
function validNotices(o) { return (o.notices || []).filter((x) => x.date <= TODAY && x.date >= o.pickup); }
function transferCheck(o) {
  const reg = statusReg();
  const st = statusOf(o);
  const etN = earliestTransferN(o, reg), etPlain = earliestTransferN(o, reg, true);
  const ns = validNotices(o).map((x) => x.date).sort();
  const gap = ns.length >= 2 ? dn(ns[ns.length - 1]) - dn(ns[0]) : 0;
  const early = (o.notices || []).filter((x) => x.date <= TODAY && x.date < o.pickup);
  const conds = [
    { met: st === 'custody', text: '当前状态为代管', why: st === 'custody' ? `${fmd(ds(custodyFromN(o, reg)))}起代管` : `现在是“${STATUS_LABEL[st]}”，${fmd(ds(custodyFromN(o, reg)))}起代管` },
    { met: dn(TODAY) >= etN, text: '代管满 30 个养护日（第 31 个起可转）',
      why: (dn(TODAY) >= etN ? `${fd(ds(etN))}起可转` : `还差 ${st === 'custody' ? 31 - custodyDay(o, reg) : 31} 个养护日，最早 ${fd(ds(etN))} 可转`) +
        (etN !== etPlain ? `（参展暂停的日子不计，比不暂停时的 ${fmd(ds(etPlain))} 推后 ${etN - etPlain} 天）` : '') },
    { met: ns.length >= 2, text: '约定取回日当天及之后的通知至少 2 次', why: `已通知 ${ns.length} 次${ns.length < 2 ? `，还差 ${2 - ns.length} 次` : ''}${early.length ? `；${early.map((x) => fmd(x.date)).join('、')} 早于约定取回日，不计` : ''}` },
    { met: ns.length >= 2 && gap >= 5, text: '最早与最晚两次通知相隔不少于 5 天', why: ns.length >= 2 ? `相隔 ${gap} 天${gap < 5 ? `，还差 ${5 - gap} 天` : ''}` : '通知不足 2 次' },
  ];
  return { conds, allMet: conds.every((c) => c.met), etN, etPlain };
}
// 列表“说明”栏与详情页头部的状态说明（与现有系统写法相同，日期按适用口径算）
function statusNote(o) {
  const st = statusOf(o), t = dn(TODAY), reg = statusReg();
  if (st === 'voided') return `${fmd(o.void.on)}由${o.void.by}作废`;
  if (st === 'boarding') return t < dn(o.checkIn) ? `${fmd(o.checkIn)}进园` : `离约定取回日还有 ${dn(o.pickup) - t} 天`;
  const cf = custodyFromN(o, reg), shifted = cf !== custodyFromN(o, reg, true);
  if (st === 'awaiting_pickup') return `待取第 ${t - dn(o.pickup) + 1} 天，${fmd(ds(cf))}起代管${shifted ? '（因参展暂停顺延）' : ''}`;
  if (st === 'custody') {
    const d = custodyDay(o, reg);
    if (d === 0) return '代管（参展暂停中，暂不计代管养护日）';
    const pauseInCustody = pausesOf(o).some((p) => dn(p.end) >= cf && dn(p.start) <= t);
    if (shifted || pauseInCustody) return `代管第 ${d} 个养护日${d >= 31 ? '，天数已够转待处置' : ''}（暂停日不计）`;
    return d >= 31 ? `代管第 ${d} 天，天数已够转待处置` : `代管第 ${d} 天`;
  }
  if (st === 'pending_disposal') return `${fmd(o.transfer.date)}由${o.transfer.by}转入`;
  if (on(o.renewal) && on(o.checkOut)) return `续寄单 ${o.renewal.to} 已作废，按续寄日 ${fmd(o.renewal.date)} 出园结算`;
  if (on(o.renewal)) return `${fmd(o.renewal.date)}续寄到 ${o.renewal.to}`;
  return `${fmd(o.checkOut.date)}出园`;
}
function activePause(o) {
  const st = statusOf(o);
  if (st === 'closed' || st === 'voided') return null;
  return pauseAt(o, dn(TODAY));
}

/* ---------- 结算 ---------- */
function chainUpTo(o) { const arr = [o]; let c = o; while (c.renewedFrom) { c = byId(c.renewedFrom); arr.unshift(c); } return arr; }
function fullChain(o) { const arr = chainUpTo(o); let c = o; while (c.renewal && on(c.renewal) && byId(c.renewal.to)) { c = byId(c.renewal.to); arr.push(c); } return arr; }
// o：结算落在哪张单；date：出园日（续寄单作废时为原单的续寄日）；reason：checkout / renewal_voided
function settle(o, date, reason) {
  const reg = regimeFor(date);
  const chain = chainUpTo(o);
  const pots = o.pots.map((p, i) => ({ position: i + 1, d: p.d, p: p.p, large: isLarge(p.d, reg), base: milli(p.p) * (isLarge(p.d, reg) ? 1.5 : 1), baseDays: 0, surDays: 0, amount: 0 }));
  let totalCare = 0, pausedDays = 0;
  const segments = chain.map((c, i) => {
    const last = i === chain.length - 1;
    const end = last ? date : c.renewal.date;
    const cf = custodyFromN(c, reg);
    const rows = [];
    let care = 0, segPaused = 0;
    for (let n = dn(c.checkIn) + 1; n <= dn(end); n++) {
      const pz = pauseAt(c, n);
      const status = c.transfer && n >= dn(c.transfer.date) ? 'pending_disposal' : n >= cf ? 'custody' : n >= dn(c.pickup) ? 'awaiting_pickup' : 'boarding';
      const sur = !pz && (status === 'custody' || status === 'pending_disposal');
      const key = status + '|' + (pz ? pz.start : '');
      const prev = rows[rows.length - 1];
      if (prev && prev.key === key && dn(prev.to) === n - 1) { prev.to = ds(n); prev.days++; } else rows.push({ key, from: ds(n), to: ds(n), status, days: 1, sur, pause: pz });
      if (pz) segPaused++; else care++;
    }
    for (const r of rows) {
      r.potAmounts = pots.map((p) => (r.pause ? 0 : p.base * r.days * (r.sur ? 2 : 1)));
      if (!r.pause) pots.forEach((p, k) => { p.amount += r.potAmounts[k]; if (r.sur) p.surDays += r.days; else p.baseDays += r.days; });
    }
    totalCare += care; pausedDays += segPaused;
    return { order: c, checkIn: c.checkIn, end, endReason: last ? reason : 'renewal', care, rows, pauses: pausesOf(c) };
  });
  const topUp = totalCare < 3 ? 3 - totalCare : 0;
  const minAmounts = pots.map((p) => p.base * topUp);
  pots.forEach((p, k) => { p.amount += minAmounts[k]; p.baseDays += topUp; });
  const unrounded = pots.reduce((s, p) => s + p.amount, 0);
  return { reg, date, reason, merged: chain.length > 1, pots, segments, totalCare, pausedDays, topUp, minAmounts, total: money1(unrounded), unrounded: money(unrounded), legacy: !!o.legacySnapshot };
}
function savedSettlement(o) { return on(o.checkOut) ? settle(o, o.checkOut.date, o.checkOut.reason) : null; }

function badge(st, label) { return `<span class="st st-${st}">${label || STATUS_LABEL[st]}</span>`; }

// 结算明细；basisText 为判断口径的依据（R3）
function settlementHTML(s, title) {
  const cols = 4 + s.pots.length;
  const potHead = s.pots.map((p) => `<th class="num" scope="col">盆 ${p.position}<span class="sub small muted">${p.d} 厘米 · ${price2(p.p)} 元/日</span></th>`).join('');
  const rows = [];
  s.segments.forEach((seg, i) => {
    if (s.merged) {
      const kind = i === 0 ? '原单' : '续寄单';
      const end = seg.endReason === 'renewal' ? `${fmd(seg.end)}续寄（养护日截止到续寄日，含当天）` : seg.endReason === 'renewal_voided' ? `${fmd(seg.end)}按续寄日出园` : `${fmd(seg.end)}出园`;
      const ps = seg.pauses.length ? `；本单参展暂停 ${seg.pauses.map((p) => frange(p.start, p.end)).join('、')}` : '';
      rows.push(`<tr class="seg-head"><td colspan="${cols}">${kind} ${seg.order.id}：${fmd(seg.checkIn)}进园，${end}，${seg.care} 个养护日${ps}</td></tr>`);
    }
    if (!seg.rows.length) rows.push(`<tr><td colspan="${cols}" class="muted">本段没有养护日（进园当天就出园，进园当天不计）</td></tr>`);
    for (const r of seg.rows) {
      if (r.pause) {
        const whole = r.from === r.pause.start && r.to === r.pause.end;
        rows.push(`<tr class="pause"><td class="nowrap">${frange(r.from, r.to)}</td><td>${badge(r.status)}</td><td class="num">0<div class="small">暂停 ${r.days} 天</div></td>
          <td><span class="tag pause">参展暂停期间</span><div class="small">暂停 ${frange(r.pause.start, r.pause.end)}${whole ? '' : '（部分）'}，不收养护费，不加价</div></td>${r.potAmounts.map(() => '<td class="num">0</td>').join('')}</tr>`);
        continue;
      }
      rows.push(`<tr class="${r.sur ? 'sur' : ''}"><td class="nowrap">${frange(r.from, r.to)}</td><td>${badge(r.status)}</td><td class="num">${r.days}</td>
        <td>${r.sur ? '<span class="tag surcharge">加价 ×2</span>' : '原价'}</td>${r.potAmounts.map((a) => `<td class="num">${money(a)}</td>`).join('')}</tr>`);
    }
  });
  if (s.topUp) rows.push(`<tr><td>保底补足</td><td class="small muted">全${s.merged ? '链' : '单'}${s.pausedDays ? '扣掉暂停日后' : ''}只有 ${s.totalCare} 个养护日，按 3 个计</td><td class="num">${s.topUp}</td><td>原价（不翻倍）</td>${s.minAmounts.map((a) => `<td class="num">${money(a)}</td>`).join('')}</tr>`);
  rows.push(`<tr class="total-row"><td colspan="2">逐盆金额（不取整）</td><td class="num">${s.totalCare + s.topUp}</td><td></td>${s.pots.map((p) => `<td class="num">${money(p.amount)}</td>`).join('')}</tr>`);
  const potRows = s.pots.map((p) => `<tr><td>盆 ${p.position}</td><td class="num">${p.d} 厘米</td><td class="num">${price2(p.p)}</td><td>${p.large ? '大盆 ×1.5' : '—'}</td>
    <td class="num">${p.baseDays}</td><td class="num">${p.surDays}</td><td class="num"><b>${money(p.amount)}</b></td></tr>`).join('');
  const basis = s.reason === 'renewal_voided' ? `按续寄日 ${fd(s.date)} 判断` : s.merged ? `按链尾出园日 ${fd(s.date)} 判断，整条续寄链同一口径` : `按出园日 ${fd(s.date)} 判断`;
  return `<div>
    <div class="settle-head"><div>${title || ''}
      <div class="ver-line"><span class="small muted">计费口径</span>${verTag(s.reg)}<span class="small muted">${basis}${s.legacy ? '；本次调整上线前已结算，金额不变' : ''}</span>${tbd('R3')}</div>
      <div class="muted small">养护日：进园当天不计，出园当天计；整单不足 3 个养护日按 3 个计；<span class="changed">盆径 ${s.reg.large} 厘米及以上按 1.5 倍；约定取回日后第 ${s.reg.nth} 个养护日起代管</span>；代管、待处置的养护日翻倍；节假日照常计${s.pausedDays ? '；参展暂停期间（开始当天到回园当天）不计养护日，不收养护费也不加价' : ''}</div></div>
      <div class="settle-total"><div class="muted small">整单合计（四舍五入到角）</div><div class="big-total" aria-label="整单合计">${s.total} 元</div>
        <div class="muted small" aria-label="逐盆相加">逐盆相加 ${s.unrounded} 元</div>${s.pausedDays ? `<div class="small paused-total">已扣参展暂停 ${s.pausedDays} 天</div>` : ''}</div></div>
    <h3>每盆小计</h3>
    <div class="table-wrap"><table aria-label="每盆小计"><thead><tr><th>盆</th><th class="num">盆径</th><th class="num">日单价（元）</th><th>倍率</th><th class="num">原价养护日</th><th class="num">加价养护日</th><th class="num">金额（元）</th></tr></thead><tbody>${potRows}</tbody></table></div>
    <h3>按日期的明细${s.merged ? `（续寄链合并结算，共 ${s.segments.length} 段，只收这一次）` : ''}</h3>
    <div class="table-wrap"><table aria-label="按日期的明细"><thead><tr><th>日期</th><th>当时状态</th><th class="num">养护日</th><th>计价</th>${potHead}</tr></thead><tbody>${rows.join('')}</tbody></table></div>
  </div>`;
}

/* ---------- 出园日规则（与现有系统相同） ---------- */
function checkoutProblem(o, date) {
  if (!date) return '请选择出园日';
  if (date < o.checkIn) return '出园日不能早于进园日';
  if (date > TODAY) return '出园日不能晚于今天';
  if (on(o.transfer) && date < o.transfer.date) return '出园日不能早于转待处置日';
  const pz = pauseAt(o, dn(date));
  if (pz) return `出园日落在参展暂停期间（${frange(pz.start, pz.end)}），请先撤销这次暂停或修改回园日期`;
  const later = pausesOf(o).find((p) => p.start > date);
  if (later) return `${fd(later.start)}起还有一次已登记的参展暂停，出园日不能早于它的开始日期；盆栽不再回园的，请先撤销这次暂停`;
  return null;
}

/* ---------- 页面外框 ---------- */
function shell(active) {
  const opts = TODAY_OPTIONS.map(([v, t]) => `<option value="${v}"${v === TODAY ? ' selected' : ''}>${t}</option>`).join('');
  const bar = `<div class="demo-bar" role="note" aria-label="原型演示设置"><b>原型演示</b>
      <label>演示的“今天”：<select id="demo-today">${opts}</select></label><span class="sep">|</span>
      <span>账号：${AS === 'sup' ? '<b>周敏（主管）</b>' : '<b>林晓（前台）</b>'} · <a href="${here({ as: AS === 'sup' ? 'front' : 'sup' })}">切换为${AS === 'sup' ? '前台' : '主管'}</a></span>
      <span class="sep">|</span><a href="${url('index.html')}">原型导览</a>
      ${SIM.length ? `<span class="sep">|</span><a href="${here({ sim: null })}">撤回原型里的模拟办理</a>` : ''}
      <span class="sep">|</span><span>紫色虚线框“待定 R…”为意图里没有、等你决定的规则，鼠标停留可看内容</span></div>
    <header class="topbar"><div class="brand">🌱 盆栽寄养</div>
      <nav class="nav" aria-label="主导航"><a href="${url('list.html')}"${active === 'list' ? ' aria-current="page"' : ''}>寄养单</a><a href="${url('new.html')}"${active === 'new' ? ' aria-current="page"' : ''}>新建寄养单</a></nav>
      <div class="spacer"></div><div class="muted small">今天：${fd(TODAY)}</div>
      <div class="user"><span aria-label="当前账号">${ME.name} <span class="role ${ME.role}">${ME.roleLabel}</span></span><a class="linkish" href="index.html">退出</a></div></header>`;
  document.body.insertAdjacentHTML('afterbegin', bar);
  document.getElementById('demo-today').addEventListener('change', (e) => {
    const p = new URLSearchParams(location.search); p.set('today', e.target.value); p.delete('sim');
    location.search = p.toString();
  });
}

/* ---------- 对话框 ---------- */
function openDialog(label, html, wide) {
  closeDialog();
  document.body.insertAdjacentHTML('beforeend', `<div class="mask" id="mask"><div class="dialog${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${label}">${html}</div></div>`);
  const m = document.getElementById('mask');
  m.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDialog(); });
  m.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeDialog));
  const f = m.querySelector('input, textarea, button:not([disabled])'); if (f) f.focus();
  return m.querySelector('.dialog');
}
function closeDialog() { const m = document.getElementById('mask'); if (m) m.remove(); }
