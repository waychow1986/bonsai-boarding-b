// 盆栽寄养 · 第 002 次交付（参展暂停、正式单号、作废、转苗圃）的界面原型公用脚本。
// 数据全部写死在本文件里，不连后端；预览环境不能用本地存储，页面之间的状态都放在网址参数里。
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
  const [y1, m1] = a.split('-'), [y2, m2, d2] = b.split('-');
  if (y1 === y2 && m1 === m2) return `${fd(a)}–${Number(d2)}日`;
  if (y1 === y2) return `${fd(a)}–${Number(m2)}月${Number(d2)}日`;
  return `${fd(a)}–${fd(b)}`;
}
function yearOf(s) { return s.slice(0, 4); }

/* ---------- 账号 ---------- */
const ACCOUNTS = {
  linxiao: { name: '林晓', role: 'front', password: '123456' },
  zhoumin: { name: '周敏', role: 'sup', password: '123456' },
};
const ROLE_NAME = { front: '前台', sup: '主管' };
const STATUSES = ['在养', '待取', '代管', '待处置', '已结束', '已作废'];
const OPEN = ['在养', '待取', '代管', '待处置'];
const PAUSABLE = ['在养', '待取', '代管'];

/* ---------- 原型里出现、意图没有的规则（待定） ---------- */
const RULES = {
  R1: '参展暂停的开始日期、回园日期与“今天”没有先后限制：可以提前登记以后的暂停，也可以补登已经发生的暂停',
  R2: '回园日当天仍可修改回园日期或撤销，回园日的第二天起不能再改；单子已出园、已续寄或已作废后，暂停一律不能再改',
  R3: '撤销的暂停不计入“同一年最多 2 次”，也不扣养护日；记录保留在详情页，标“已撤销”及撤销人、日期',
  R4: '登记过的暂停，前台和主管都能修改回园日期或撤销，不限于原登记人；改过的记录显示原回园日期和修改人',
  R5: '登记出园、续寄时，出园日（续寄日）不能落在未撤销的暂停期间，也不能早于某次未撤销暂停的开始日；须先撤销该次暂停或修改回园日期',
  R6: '暂停期间照常可以记录通知、转待处置、转苗圃；暂停期间的通知照常计入转待处置的通知次数',
  R7: '两次暂停首尾紧挨着（后一次的开始日是前一次回园日的第二天）不算重叠，可以登记，计 2 次',
  R8: '作废原因自由填写，必填，最多 200 字；作废日期为办理当天，不能补填',
  R9: '已定（第 2 轮）：续寄单作废时，原单在续寄日按出园结算，不能漏收',
  R10: '同一张单可以多次转苗圃，正式单号的单子每转一次换一个新号（转回原苗圃也给新号，不恢复旧号），单上按先后记下全部原单号',
  R11: '转苗圃只选转入苗圃并确认，不填原因；转入苗圃从系统里已有的苗圃代码中选',
  R12: '续寄单作废时，原单的结算在作废时自动生成并保存：原单出园日记为续寄日，出园办理人记为作废的主管；续寄链前面各段（含各单的参展暂停）一并合并结算、按全链判断 3 天保底；作废对话框先预览这份结算；原单详情页显示结算明细，按整单合计线下收取',
};
const DECIDED = { R9: '产品负责人第 2 轮回答' };
function tbd(id) {
  if (DECIDED[id]) return `<span class="tbd" style="color:#2f7d4f;border-color:#2f7d4f" title="${id}：${RULES[id]}">已定 ${id}</span>`;
  return `<span class="tbd" title="待定 ${id}：${RULES[id]}">待定 ${id}</span>`;
}
// 续寄单作废后，原单按续寄日出园结算（R9 已定）
function voidedRenewal(map, o) { const n = o.renewedTo && map.get(o.renewedTo); return n && n.voided ? n : null; }

/* ---------- 写死的演示数据 ---------- */
// 本次功能的上线日（演示用）：这天之前登记的是旧单，单号是前台手填的一串数字；之后的自动给正式单号。
const LAUNCH = '2026-12-01';
const DEFAULT_TODAY = '2027-03-10';
const DEMO_DATES = ['2027-02-25', '2027-03-02', '2027-03-06', '2027-03-10', '2027-03-14', '2027-03-15', '2027-03-17', '2027-12-30'];
const NURSERY_CODES = ['QS', 'HQ', 'BH'];

// 寄养单：key 为登记时的单号，各种操作都按 key 找单子（转苗圃后单号会变，key 不变）
function O(id, nursery, orderedOn, checkIn, pickupDate, pots, by) {
  return { key: id, id, nursery, orderedOn, checkIn, pickupDate, by: by || '陈佳',
    pots: pots.map(([d, p]) => ({ diameterCm: d, dailyPrice: p })) };
}
const BASE_ORDERS = [
  // 旧单（上线前，单号手填）
  O('2026091503', 'QS', '2026-09-14', '2026-09-15', '2026-10-20', [[30, 4]]),
  O('2026101502', 'HQ', '2026-10-14', '2026-10-15', '2027-03-31', [[36, 4.5], [28, 3.5]]),
  O('2026102207', 'HQ', '2026-10-21', '2026-10-22', '2027-04-10', [[44, 6]]),
  O('2026110809', 'QS', '2026-11-07', '2026-11-08', '2026-12-10', [[30, 4], [40, 5]]),
  O('2026112003', 'QS', '2026-11-19', '2026-11-20', '2027-01-05', [[32, 4], [46, 6]]),
  O('2026112209', 'BH', '2026-11-21', '2026-11-22', '2027-02-10', [[30, 4], [44, 5]]),
  O('2026112518', 'HQ', '2026-11-24', '2026-11-25', '2027-01-31', [[38, 5], [42, 5]]),
  // 正式单号（上线后自动给号）
  O('JY26HQ0001', 'HQ', '2026-12-02', '2026-12-03', '2026-12-20', [[30, 4]]),
  O('JY26QS0001', 'QS', '2026-12-05', '2026-12-06', '2027-04-15', [[26, 3]]),
  O('JY26HQ0002', 'HQ', '2026-12-10', '2026-12-11', '2027-04-30', [[48, 7]]),
  O('JY27HQ0001', 'HQ', '2027-01-05', '2027-01-06', '2027-03-25', [[34, 4.5]]),
  O('JY27HQ0002', 'HQ', '2027-01-09', '2027-01-10', '2027-05-10', [[30, 4], [30, 4]]),
  O('JY27HQ0003', 'HQ', '2027-01-19', '2027-01-20', '2027-03-01', [[30, 4], [45, 6]]),
  O('JY27QS0002', 'QS', '2027-02-19', '2027-02-20', '2027-02-25', [[30, 4], [42, 5]]),
  O('JY27HQ0004', 'HQ', '2027-02-28', '2027-03-01', '2027-04-01', [[35, 4.2]]),
  O('JY27HQ0005', 'HQ', '2027-03-01', '2027-03-01', '2027-04-01', [[35, 4.2]]),
  O('JY27HQ0006', 'HQ', '2027-03-03', '2027-03-03', '2027-04-20', [[40, 5], [25, 3]]),
];
// 让列表“数据很多”的旧单，多数已出园
const FILLER_EVENTS = [];
[
  ['2026080101', 'QS', '2026-08-01', '2026-08-20', '2026-08-21'], ['2026080502', 'BH', '2026-08-05', '2026-08-30', '2026-08-30'],
  ['2026081203', 'HQ', '2026-08-12', '2026-09-01', '2026-09-03'], ['2026081806', 'QS', '2026-08-18', '2026-09-10', '2026-09-10'],
  ['2026082201', 'BH', '2026-08-22', '2026-09-12', '2026-09-15'], ['2026082709', 'HQ', '2026-08-27', '2026-09-20', '2026-09-20'],
  ['2026090204', 'QS', '2026-09-02', '2026-09-25', '2026-09-26'], ['2026090811', 'HQ', '2026-09-08', '2026-10-02', '2026-10-02'],
  ['2026091207', 'BH', '2026-09-12', '2026-10-08', '2026-10-09'], ['2026092003', 'QS', '2026-09-20', '2026-10-15', '2026-10-16'],
  ['2026092605', 'HQ', '2026-09-26', '2026-10-25', '2026-10-25'], ['2026100308', 'BH', '2026-10-03', '2026-11-01', '2026-11-02'],
  ['2026100910', 'QS', '2026-10-09', '2026-11-08', '2026-11-08'], ['2026101604', 'HQ', '2026-10-16', '2026-11-15', '2026-11-18'],
  ['2026102512', 'QS', '2026-10-25', '2026-11-25', '2026-11-25'], ['2026110302', 'BH', '2026-11-03', '2026-12-01', '2026-12-02'],
  ['2026111106', 'HQ', '2026-11-11', '2026-12-08', '2026-12-08'], ['2026111815', 'QS', '2026-11-18', '2026-12-15', '2026-12-16'],
].forEach(([id, n, ci, pk, out], i) => {
  BASE_ORDERS.push(O(id, n, ds(dn(ci) - 1), ci, pk, [[24 + (i % 5) * 5, 3 + (i % 4) * 0.5]]));
  FILLER_EVENTS.push({ t: 'out', key: id, d: out, by: i % 2 ? '林晓' : '陈佳' });
});

// 已经发生过的操作。d 为办理日期：演示的“今天”早于它时，当作还没发生。
// note 通知；out 出园；renew 续寄；xfer 转待处置；pause 登记暂停；pedit 改回园日期；pcancel 撤销暂停；void 作废；move 转苗圃
const BASE_EVENTS = [
  { t: 'out', key: '2026091503', d: '2026-10-21', by: '陈佳' },
  { t: 'move', key: '2026102207', d: '2027-02-10', to: 'QS', by: '林晓' },
  { t: 'note', key: '2026110809', d: '2026-12-10', by: '林晓' },
  { t: 'note', key: '2026110809', d: '2026-12-16', by: '陈佳' },
  { t: 'xfer', key: '2026110809', d: '2027-01-20', by: '周敏' },
  { t: 'pause', key: '2026112003', pid: 1, d: '2026-12-18', start: '2026-12-20', end: '2026-12-26', by: '陈佳' },
  { t: 'note', key: '2026112003', d: '2027-01-05', by: '林晓' },
  { t: 'renew', key: '2026112003', d: '2027-01-08', pickup: '2027-03-20', newId: 'JY27QS0001', by: '林晓' },
  { t: 'pause', key: 'JY27QS0001', pid: 1, d: '2027-01-28', start: '2027-02-01', end: '2027-02-05', by: '林晓' },
  { t: 'note', key: '2026112518', d: '2027-01-31', by: '陈佳' },
  { t: 'note', key: '2026112518', d: '2027-02-05', by: '林晓' },
  { t: 'pause', key: '2026112518', pid: 1, d: '2027-02-12', start: '2027-02-14', end: '2027-02-20', by: '林晓' },
  { t: 'note', key: '2026112518', d: '2027-02-25', by: '陈佳' },
  { t: 'out', key: 'JY26HQ0001', d: '2026-12-22', by: '陈佳' },
  { t: 'pause', key: 'JY27HQ0002', pid: 1, d: '2027-01-30', start: '2027-02-01', end: '2027-02-14', by: '陈佳' },
  { t: 'pause', key: 'JY27HQ0002', pid: 2, d: '2027-02-20', start: '2027-02-25', end: '2027-03-01', by: '林晓' },
  { t: 'pedit', key: 'JY27HQ0002', pid: 2, d: '2027-02-27', end: '2027-02-28', by: '陈佳' },
  { t: 'pause', key: 'JY27HQ0003', pid: 1, d: '2027-02-27', start: '2027-03-03', end: '2027-03-06', by: '林晓' },
  { t: 'note', key: 'JY27HQ0003', d: '2027-03-01', by: '陈佳' },
  { t: 'pause', key: 'JY27QS0002', pid: 1, d: '2027-02-21', start: '2027-02-22', end: '2027-02-24', by: '陈佳' },
  { t: 'out', key: 'JY27QS0002', d: '2027-02-25', by: '陈佳' },
  { t: 'pause', key: 'JY27HQ0004', pid: 1, d: '2027-03-05', start: '2027-03-05', end: '2027-03-06', by: '林晓' },
  { t: 'pcancel', key: 'JY27HQ0004', pid: 1, d: '2027-03-05', by: '林晓' },
  { t: 'pause', key: 'JY27HQ0004', pid: 2, d: '2027-03-07', start: '2027-03-08', end: '2027-03-14', by: '林晓' },
  { t: 'void', key: 'JY27HQ0005', d: '2027-03-02', reason: '客户重复下单，同一盆已登记为 JY27HQ0004', by: '周敏' },
  { t: 'move', key: 'JY27HQ0006', d: '2027-03-05', to: 'QS', by: '林晓' },
  { t: 'pause', key: '2026112209', pid: 1, d: '2027-01-08', start: '2027-01-10', end: '2027-01-14', by: '陈佳' },
  { t: 'note', key: '2026112209', d: '2027-02-10', by: '陈佳' },
  { t: 'renew', key: '2026112209', d: '2027-02-15', pickup: '2027-04-30', newId: 'JY27BH0001', by: '林晓' },
  { t: 'void', key: 'JY27BH0001', d: '2027-02-16', reason: '续寄办错了，客户续寄当天已把盆栽取走', by: '周敏' },
].concat(FILLER_EVENTS);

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
// 做一个操作：记进网址，重新打开页面。params 可以是函数，按操作后的数据算出要带的参数（例如新给的单号）。
function act(ev, page, params) {
  const extra = EXTRA.concat([ev]);
  const p = typeof params === 'function' ? params(buildState(TODAY, extra)) : params;
  location.href = href(page, p, extra);
}

/* ---------- 正式单号 ---------- */
const FORMAL_RE = /^JY(\d{2})([A-Z]{2})(\d{4})$/;
function isFormal(id) { return FORMAL_RE.test(id); }
// 下一个正式单号：苗圃 + 下单年份分别流水；作废、转走的号都算“已用”，不回收；与旧单手填单号撞号时跳过
function nextFormalId(map, nursery, orderedOn) {
  const prefix = 'JY' + orderedOn.slice(2, 4) + nursery;
  const used = new Set();
  for (const o of map.values()) { used.add(o.id); o.formerIds.forEach((x) => used.add(x)); }
  let max = 0;
  for (const id of used) if (id.startsWith(prefix) && FORMAL_RE.test(id)) max = Math.max(max, Number(id.slice(-4)));
  let n = max + 1;
  while (used.has(prefix + String(n).padStart(4, '0'))) n++;
  return prefix + String(n).padStart(4, '0');
}
function idPrefix(nursery, orderedOn) { return 'JY' + (orderedOn ? orderedOn.slice(2, 4) : '··') + (nursery || '··'); }

/* ---------- 按“今天”还原所有寄养单 ---------- */
function newOrder(o) {
  return { ...o, pots: o.pots.map((p) => ({ ...p })), notices: [], pauses: [], transfer: null, checkOut: null,
    renewedTo: null, renewOn: null, renewBy: null, renewOf: o.renewOf || null, voided: null, moves: [], formerIds: [] };
}
function buildState(today = TODAY, extra = EXTRA) {
  const T = dn(today);
  const map = new Map();
  const creations = BASE_ORDERS.map((o) => ({ t: 'base', d: o.orderedOn, o }));
  const events = creations.concat(BASE_EVENTS).map((e, i) => ({ e, i })).sort((a, b) => a.e.d.localeCompare(b.e.d) || a.i - b.i).map((x) => x.e)
    .concat(extra);
  for (const ev of events) {
    if (dn(ev.d) > T) continue;              // 演示日期之后才发生的事，当作还没发生
    if (ev.t === 'base') { map.set(ev.o.key, newOrder(ev.o)); continue; }
    if (ev.t === 'new') {
      const id = nextFormalId(map, ev.o.nursery, ev.o.orderedOn);
      map.set(ev.key, newOrder({ ...ev.o, key: ev.key, id, by: ev.by, fresh: true }));
      continue;
    }
    const o = map.get(ev.key);
    if (!o) continue;
    if (ev.t === 'note') o.notices.push({ d: ev.d, by: ev.by });
    if (ev.t === 'xfer') o.transfer = { d: ev.d, by: ev.by };
    if (ev.t === 'out') o.checkOut = { d: ev.d, by: ev.by };
    if (ev.t === 'renew') {
      const id = ev.newId || nextFormalId(map, o.nursery, ev.d);
      const key = ev.newKey || id;
      o.renewedTo = key; o.renewOn = ev.d; o.renewBy = ev.by;
      map.set(key, newOrder({ key, id, nursery: o.nursery, orderedOn: ev.d, checkIn: ev.d, pickupDate: ev.pickup, pots: o.pots, renewOf: o.key, by: ev.by }));
    }
    if (ev.t === 'pause') o.pauses.push({ pid: ev.pid, start: ev.start, end: ev.end, by: ev.by, at: ev.d, edits: [], cancelled: null });
    if (ev.t === 'pedit') { const p = o.pauses.find((x) => x.pid === ev.pid); if (p) { p.edits.push({ from: p.end, to: ev.end, by: ev.by, at: ev.d }); p.end = ev.end; } }
    if (ev.t === 'pcancel') { const p = o.pauses.find((x) => x.pid === ev.pid); if (p) p.cancelled = { by: ev.by, at: ev.d }; }
    if (ev.t === 'void') o.voided = { d: ev.d, reason: ev.reason, by: ev.by };
    if (ev.t === 'move') {
      const from = o.nursery, oldId = o.id;
      // 正式单号换新号：年份仍取下单日期；旧单只改苗圃，单号不变
      const newId = isFormal(o.id) ? nextFormalId(map, ev.to, o.orderedOn) : o.id;
      o.nursery = ev.to;
      if (newId !== oldId) { o.formerIds.push(oldId); o.id = newId; }
      o.moves.push({ d: ev.d, from, to: ev.to, oldId, newId, by: ev.by });
    }
  }
  return map;
}
function byKey(map, key) { return map.get(key); }
// 按单号找：当前单号，或者转苗圃前的原单号
function findById(map, id) {
  for (const o of map.values()) if (o.id === id) return { o, via: null };
  for (const o of map.values()) if (o.formerIds.includes(id)) return { o, via: id };
  return null;
}

/* ---------- 参展暂停 ---------- */
function activePauses(o) { return o.pauses.filter((p) => !p.cancelled); }
function isPaused(o, day) { return activePauses(o).some((p) => day >= dn(p.start) && day <= dn(p.end)); }
function pauseOn(o, day) { return activePauses(o).find((p) => day >= dn(p.start) && day <= dn(p.end)); }
function pauseDays(p) { return dn(p.end) - dn(p.start) + 1; }
function pauseState(p, today = TODAY) {
  if (p.cancelled) return { cls: '', text: '已撤销' };
  const t = dn(today);
  if (t < dn(p.start)) return { cls: 'future', text: '未开始' };
  if (t <= dn(p.end)) return { cls: 'on', text: '暂停中' };
  return { cls: '', text: '已回园' };
}
// 回园日当天仍可修改、撤销（R2）
function pauseEditable(o, p, today = TODAY) { return !p.cancelled && OPEN.includes(statusOf(o, today)) && dn(today) <= dn(p.end); }

/* ---------- 状态与关键日期（暂停日不计入代管前 7 个养护日与转待处置前 30 个代管养护日） ---------- */
function custodyStartN(o) {
  let c = 0;
  for (let d = dn(o.pickupDate) + 1; ; d++) { if (!isPaused(o, d)) c++; if (c === 7) return d + 1; }
}
function custodyStartPlainN(o) { return dn(o.pickupDate) + 8; }
function custodyDayN(o, t) { let c = 0; for (let d = custodyStartN(o); d <= t; d++) if (!isPaused(o, d)) c++; return c; }
function earliestTransferN(o) {
  let c = 0;
  for (let d = custodyStartN(o); ; d++) { if (!isPaused(o, d)) c++; if (c === 31) return d; }
}
function statusOf(o, today = TODAY) {
  if (o.voided) return '已作废';
  if (o.checkOut || o.renewedTo) return '已结束';
  if (o.transfer) return '待处置';
  const t = dn(today), p = dn(o.pickupDate);
  if (t >= custodyStartN(o)) return '代管';
  if (t >= p) return '待取';
  return '在养';
}
function dayStatus(o, day) {
  if (o.transfer && day >= dn(o.transfer.d)) return '待处置';
  if (day >= custodyStartN(o)) return '代管';
  if (day >= dn(o.pickupDate)) return '待取';
  return '在养';
}
function badge(s) { return `<span class="st st-${s}">${s}</span>`; }
function pauseTag(o, today = TODAY) {
  const p = pauseOn(o, dn(today));
  return p && OPEN.includes(statusOf(o, today)) ? `<span class="tag pause">参展暂停中 · ${fmd(p.end)}回园</span>` : '';
}
// 列表“说明”一栏
function statusNote(o, map, today = TODAY) {
  const s = statusOf(o, today), t = dn(today), p = dn(o.pickupDate);
  const shifted = custodyStartN(o) !== custodyStartPlainN(o);
  if (s === '已作废') return `${fmd(o.voided.d)}由${o.voided.by}作废`;
  if (s === '在养') return t < dn(o.checkIn) ? `${fmd(o.checkIn)}进园` : `离约定取回日还有 ${p - t} 天`;
  if (s === '待取') return `待取第 ${t - p + 1} 天，${fmd(ds(custodyStartN(o)))}起代管${shifted ? '（因参展暂停顺延）' : ''}`;
  if (s === '代管') {
    const n = custodyDayN(o, t);
    return (n >= 31 ? `代管第 ${n} 个养护日，天数已够转待处置` : `代管第 ${n} 个养护日`) + (shifted || activePauses(o).some((x) => dn(x.end) >= custodyStartN(o)) ? '（暂停日不计）' : '');
  }
  if (s === '待处置') return `${fmd(o.transfer.d)}由${o.transfer.by}转入`;
  if (o.renewedTo) return voidedRenewal(map, o) ? `续寄单 ${map.get(o.renewedTo).id} 已作废，按续寄日 ${fmd(o.renewOn)} 出园结算` : `${fmd(o.renewOn)}续寄到 ${map.get(o.renewedTo).id}`;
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

/* ---------- 结算（金额用 0.001 元为单位的整数计算，避免小数误差） ---------- */
// 每段按“当时状态 + 是否暂停”连续的日期合并成行；暂停日不计养护日、不收费也不加价
function settle(map, finalOrder, outDate) {
  const full = chainOf(map, finalOrder);
  const chain = full.slice(0, full.indexOf(finalOrder) + 1);
  const segments = [];
  let totalDays = 0, pausedDays = 0;
  for (const o of chain) {
    const start = dn(o.checkIn) + 1;
    const end = o === finalOrder ? dn(outDate) : dn(o.renewOn);
    const runs = [];
    let days = 0;
    for (let d = start; d <= end; d++) {
      const st = dayStatus(o, d), pz = pauseOn(o, d);
      const sur = !pz && (st === '代管' || st === '待处置');
      const last = runs[runs.length - 1];
      if (last && last.status === st && last.pause === (pz || null)) { last.to = ds(d); last.days++; }
      else runs.push({ from: ds(d), to: ds(d), days: 1, status: st, sur, pause: pz || null });
      if (pz) pausedDays++; else days++;
    }
    totalDays += days;
    segments.push({ order: o, from: o.checkIn, to: o === finalOrder ? outDate : o.renewOn, days, runs,
      pauses: activePauses(o).filter((p) => dn(p.end) >= start && dn(p.start) <= end) });
  }
  const fillDays = Math.max(0, 3 - totalDays);
  const pots = finalOrder.pots.map((p, i) => {
    const mult = p.diameterCm >= 40 ? 15 : 10;           // 大盆 1.5 倍
    const unit = Math.round(p.dailyPrice * 100) * mult;   // 每个养护日，单位 0.001 元
    let amount = 0, plain = 0, surDays = 0;
    for (const seg of segments) for (const r of seg.runs) {
      if (r.pause) continue;
      amount += unit * r.days * (r.sur ? 2 : 1);
      if (r.sur) surDays += r.days; else plain += r.days;
    }
    amount += unit * fillDays;                            // 保底补足：不翻倍
    return { no: i + 1, ...p, mult, unit, plain, surDays, amount };
  });
  const sum = pots.reduce((a, p) => a + p.amount, 0);
  const total = Math.round(sum / 100);                    // 只在整单合计时四舍五入到角，单位 0.1 元
  return { chain, segments, totalDays, pausedDays, fillDays, pots, sum, total };
}
function runAmount(pot, run) { return run.pause ? 0 : pot.unit * run.days * (run.sur ? 2 : 1); }
function money(milli) { return (milli / 1000).toFixed(3).replace(/\.?0+$/, ''); }
function jiao(t) { return (t / 10).toFixed(1); }

/* ---------- 转待处置的条件（代管养护日不含暂停日） ---------- */
function transferCheck(o, today = TODAY) {
  const t = dn(today), s = statusOf(o, today), cs = custodyStartN(o);
  const items = [];
  items.push({ ok: s === '代管', text: '当前状态为代管', why: s === '代管' ? '' : `当前状态是“${s}”，只有代管的单子才能转` });
  const n = t >= cs ? custodyDayN(o, t) : 0, earliest = ds(earliestTransferN(o));
  const plainEarliest = ds(custodyStartPlainN(o) + 30);
  const shiftNote = earliest !== plainEarliest ? `（参展暂停的日子不计，比不暂停时的 ${fmd(plainEarliest)} 推后 ${dn(earliest) - dn(plainEarliest)} 天）` : '';
  items.push({
    ok: n >= 31, text: '代管满 30 个养护日（从第 31 个代管养护日起可转，暂停日不计）',
    why: n >= 31 ? `今天是第 ${n} 个代管养护日` :
      n >= 1 ? `代管养护日还没满 30 个：今天是第 ${n} 个，还差 ${31 - n} 个；最早可以转的日期是 ${fd(earliest)}${shiftNote}` :
        `还没进入代管（${fd(ds(cs))}起代管）；最早可以转的日期是 ${fd(earliest)}${shiftNote}`,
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
    items.push({ ok: gap >= 5, text: '最早与最晚两次通知相隔不少于 5 天',
      why: gap >= 5 ? `${fmd(a)}与${fmd(b)}相隔 ${gap} 天` : `${fmd(a)}与${fmd(b)}相隔 ${gap} 天，还差 ${5 - gap} 天` });
  } else {
    items.push({ ok: false, text: '最早与最晚两次通知相隔不少于 5 天', why: '有效通知不足 2 次，无法计算相隔天数' });
  }
  return { ok: items.every((i) => i.ok), items, earliest, plainEarliest };
}

/* ---------- 参展暂停的受理规矩：返回全部不受理的原因 ---------- */
function blockedText(o, what) {
  const s = statusOf(o);
  if (s === '已作废') return `该单已作废，不能${what}`;
  if (s === '已结束') return `该单已结束，不能${what}`;
  return `该单当前状态是“${s}”，不能${what}`;
}
function pauseProblems(o, start, end, editingPid) {
  const s = statusOf(o);
  if (editingPid == null && !PAUSABLE.includes(s)) return [{ f: 'all', m: blockedText(o, '登记参展暂停') + (s === '待处置' ? '（只受理在养、待取、代管的单子）' : '') }];
  if (editingPid != null && !OPEN.includes(s)) return [{ f: 'all', m: blockedText(o, '修改参展暂停') }];
  const out = [];
  if (!start) out.push({ f: 'start', m: '请填写开始日期' });
  if (!end) out.push({ f: 'end', m: '请填写回园日期' });
  if (!start || !end) return out;
  if (start < o.checkIn) out.push({ f: 'start', m: `开始日期不能早于进园日（${fd(o.checkIn)}）` });
  if (end <= start) out.push({ f: 'end', m: '回园日期必须晚于开始日期' });
  else if (dn(end) - dn(start) + 1 > 14) out.push({ f: 'end', m: `从开始日到回园日共 ${dn(end) - dn(start) + 1} 天（首尾两天都算），单次暂停最多 14 天` });
  const others = activePauses(o).filter((p) => p.pid !== editingPid);
  const sameYear = others.filter((p) => yearOf(p.start) === yearOf(start));
  if (sameYear.length >= 2) out.push({ f: 'start', m: `这张单 ${yearOf(start)} 年已暂停 2 次（${sameYear.map((p) => frange(p.start, p.end)).join('；')}），同一自然年最多 2 次，按开始日期所在年份计` });
  if (end > start) {
    const ov = others.find((p) => !(end < p.start || start > p.end));
    if (ov) out.push({ f: 'end', m: `与已登记的暂停（${frange(ov.start, ov.end)}）日期重叠` });
  }
  return out;
}
// 出园日、续寄日与暂停（R5）
function pauseDateProblem(o, date, what) {
  for (const p of activePauses(o)) {
    if (date >= p.start && date <= p.end) return `${what}落在参展暂停期间（${frange(p.start, p.end)}），请先撤销这次暂停或修改回园日期`;
    if (date < p.start) return `${fd(p.start)}起还有一次已登记的参展暂停，${what}不能早于它的开始日期；盆栽不再回园的，请先撤销这次暂停`;
  }
  return '';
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
function switchHref(role) { const p = new URLSearchParams(location.search); p.set('as', role); return location.pathname.split('/').pop() + '?' + p.toString(); }
function shell(active) {
  const opts = DEMO_DATES.map((d) => `<option value="${d}"${d === TODAY ? ' selected' : ''}>${fd(d)}</option>`).join('');
  const html = `
  <div class="topbar">
    <div class="brand">🌱 盆栽寄养</div>
    <nav class="nav" aria-label="主导航">
      <a href="${href('list.html')}" class="${active === 'list' ? 'active' : ''}">寄养单</a>
      <a href="${href('new.html')}" class="${active === 'new' ? 'active' : ''}">新建寄养单</a>
    </nav>
    <div class="spacer"></div>
    <div class="muted small">今天：${fd(TODAY)}</div>
    <div class="user" aria-label="当前账号">${esc(ME.name)} <span class="role ${ROLE}">${ROLE_NAME[ME.role]}</span>
      <a href="index.html" class="small">退出</a></div>
  </div>
  <div class="demo-bar">
    <b>原型演示</b>
    <span>把“今天”换成：<select id="demo-today">${opts}</select></span>
    <span>（状态随日期变化；正式系统按苗圃所在地的当天日期，没有这一栏）</span>
    <span>切换账号：<a href="${switchHref('front')}">林晓 · 前台</a> / <a href="${switchHref('sup')}">周敏 · 主管</a></span>
    <a href="${href('guide.html')}">原型导览</a>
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
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDialog(); });
