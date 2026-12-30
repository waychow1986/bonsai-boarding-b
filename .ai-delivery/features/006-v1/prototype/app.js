// 盆栽寄养 · 第 006 次交付（2027年9月1日起的第 3 版口径）的界面原型公用脚本。
// 数据全部写死在本文件里，不连后端；账号、“今天”、原型里确认过的出园 / 一起结账 / 作废都放在网址参数里。
// 状态、关键日期与结算金额由本文件按三版口径现场算出，换“今天”即可看到 8 月 31 日与 9 月 1 日前后的变化。
'use strict';

/* ---------- 日期 ---------- */
const DAY = 864e5;
function dn(s) { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; }
function ds(n) { return new Date(n * DAY).toISOString().slice(0, 10); }
function addD(s, k) { return ds(dn(s) + k); }
const FMT_FULL = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
const FMT_MD = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', month: 'long', day: 'numeric' });
function fd(s) { return s ? FMT_FULL.format(new Date(dn(s) * DAY)) : ''; }
function fmd(s) { return s ? FMT_MD.format(new Date(dn(s) * DAY)) : ''; }
function frange(a, b) { return a === b ? fmd(a) : `${fmd(a)}～${fmd(b)}`; }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ---------- 网址参数：账号、今天、原型里确认过的操作 ---------- */
const Q = new URLSearchParams(location.search);
const TODAYS = { '0831': '2027-08-31', '0901': '2027-09-01', '0920': '2027-09-20' };
const TK = TODAYS[Q.get('t')] ? Q.get('t') : '0901';
const TODAY = TODAYS[TK];
const ACCOUNTS = {
  front: { key: 'front', name: '林晓', role: 'frontdesk', roleLabel: '前台' },
  sup: { key: 'sup', name: '周敏', role: 'supervisor', roleLabel: '主管' },
  fin: { key: 'fin', name: '王静', role: 'finance', roleLabel: '财务' },
};
const AS = ACCOUNTS[Q.get('as')] ? Q.get('as') : 'front';
const ME = ACCOUNTS[AS];
// co=单号:出园日;单号:出园日 —— 原型里登记过的出园；tj=出园日:单号,单号 —— 原型里确认过的一起结账；vd=单号 —— 原型里作废的续寄单
const CO_RAW = Q.get('co') || '';
const TJ_RAW = Q.get('tj') || '';
const VD_RAW = Q.get('vd') || '';

function url(page, extra) {
  const p = new URLSearchParams();
  p.set('as', AS); p.set('t', TK);
  if (CO_RAW) p.set('co', CO_RAW);
  if (TJ_RAW) p.set('tj', TJ_RAW);
  if (VD_RAW) p.set('vd', VD_RAW);
  for (const [k, v] of Object.entries(extra || {})) {
    if (v === null || v === undefined || v === '') p.delete(k); else p.set(k, v);
  }
  return `${page}?${p.toString()}`;
}
function here(extra) {
  const p = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(extra)) { if (v === null || v === undefined || v === '') p.delete(k); else p.set(k, v); }
  return `${location.pathname.split('/').pop() || 'index.html'}?${p.toString()}`;
}

/* ---------- 三版计费口径 ---------- */
// custodyNth：约定取回日之后第几个非暂停养护日起代管；其余条款三版相同（除大盆界线：原口径 40，第 2、3 版 35）
const RULEBOOK = {
  original: { version: 'original', label: '原口径（2027年3月1日前）', short: '原口径', largeCm: 40, custodyNth: 8, from: null },
  v2: { version: 'v2', label: '第 2 版口径（2027年3月1日起）', short: '第 2 版口径', largeCm: 35, custodyNth: 6, from: '2027-03-01' },
  v3: { version: 'v3', label: '第 3 版口径（2027年9月1日起）', short: '第 3 版口径', largeCm: 35, custodyNth: 4, from: '2027-09-01' },
};
function ruleFor(date) { return date >= '2027-09-01' ? RULEBOOK.v3 : date >= '2027-03-01' ? RULEBOOK.v2 : RULEBOOK.original; }
const TODAY_RULE = ruleFor(TODAY);
function verTag(rule) { return `<span class="ver ${rule.version}" aria-label="计费口径">${rule.label}</span>${tbd('R1')}`; }
// 页面上写到口径分界的说明（登记出园对话框、结算一节）
const SWITCH_TEXT = '出园日在 2027年9月1日（含）以后按第 3 版口径，2027年3月1日（含）～8月31日按第 2 版口径，更早的按原口径';

/* ---------- 原型里出现、意图没有的规则（待定） ---------- */
const RULES = {
  R1: '三版口径在页面上的名称：原口径（2027年3月1日前）、第 2 版口径（2027年3月1日起）、第 3 版口径（2027年9月1日起）。现有的“新口径（2027年3月1日起）”改名为“第 2 版口径（2027年3月1日起）”，已保存的第 2 版结算也按新名称显示，金额与版本不变',
  R2: '9 月 1 日提前提示的写法与位置：放在详情页基本信息的关键日期下方，写“2027年9月1日（含）以后出园时按第 3 版口径：代管从 {日期} 起，最早 {日期} 可转待处置；现在的状态与金额仍按第 2 版口径。”；有参展暂停推后时在日期后注明“（因参展暂停推后 n 天）”；按第 3 版算出的代管起始日早于 9 月 1 日时，另写“9月1日起这张单即显示为代管（到 9 月 1 日为代管第 n 个养护日）”',
  R3: '写到口径分界的三处文字：登记出园对话框出园日下方写“计费口径按所填的出园日判断：出园日在 2027年9月1日（含）以后按第 3 版口径，2027年3月1日（含）～8月31日按第 2 版口径，更早的按原口径。”；所选出园日的口径与今天不同时，预览上方提醒“所选出园日早于 2027年9月1日，整单按第 2 版口径计算”（早于 3 月 1 日时写“早于 2027年3月1日，整单按原口径计算”），照常可以确认；结算一节还没出园时写“登记出园时按出园日适用的口径结算：”加同一句分界说明；一起结账页同样写',
  R4: '9 月 1 日当天起，列表与详情不另外提示“口径已调整”：状态、张数、说明直接按第 3 版显示，一批单子会在这天从待取变成代管、代管天数一次多出 2 天（与 3 月 1 日那次做法相同）',
  R5: '新建页“约定取回日”的说明跟着今天适用的口径：9 月 1 日起写“之后第 4 个养护日起为“代管””；今天早于 9 月 1 日时写第 6 个，不另加 9 月 1 日以后改为第 4 个的提前提示',
  R6: '一起结账预览：顶部写一次“计费口径：{口径名称} · 按出园日 {日期} 判断，这次各单相同”；每张单展开的结算明细顶部照常写这张单的口径与判断依据（续寄链写按链尾出园日）',
};
function tbd(id) {
  return `<span class="tbd" title="待定 ${id}：${esc(RULES[id])}">待定 ${id}</span>`;
}

/* ---------- 状态 ---------- */
const STATUS_LABEL = { boarding: '在养', awaiting_pickup: '待取', custody: '代管', pending_disposal: '待处置', closed: '已结束', voided: '已作废' };
function badge(st) { return `<span class="st st-${st}">${STATUS_LABEL[st]}</span>`; }

/* ---------- 写死的寄养单 ---------- */
// pots：[盆径厘米, 日单价元]；pauses：[开始, 回园]；notices：通知日期（晚于今天的不算已记录）
const BASE = [
  { id: 'JY27QS0301', nursery: 'QS', name: '李芳', phone: '13900001111', orderedOn: '2027-08-08', checkIn: '2027-08-10', pickup: '2027-08-27', pots: [[28, 3]], notices: ['2027-08-28'] },
  { id: 'JY27QS0302', nursery: 'QS', name: '陈雨', phone: '13900002222', orderedOn: '2027-08-12', checkIn: '2027-08-12', pickup: '2027-08-29', pots: [[36, 2.5], [20, 2]] },
  { id: 'JY27QS0303', nursery: 'QS', name: '赵晨', phone: '13900003333', orderedOn: '2027-08-14', checkIn: '2027-08-15', pickup: '2027-08-30', pots: [[30, 3]], pauses: [['2027-09-01', '2027-09-05', '林晓', '2027-08-26']] },
  { id: 'JY27QS0304', nursery: 'QS', name: '周宁', phone: '13900004444', orderedOn: '2027-07-30', checkIn: '2027-08-01', pickup: '2027-08-20', pots: [[40, 4]], notices: ['2027-08-21', '2027-08-28'] },
  { id: 'JY27QS0305', nursery: 'QS', name: '吴静', phone: '13900005555', orderedOn: '2027-06-28', checkIn: '2027-07-01', pickup: '2027-07-28', pots: [[25, 2]], notices: ['2027-07-30', '2027-08-10'] },
  { id: 'JY27QS0306', nursery: 'QS', name: '郑浩', phone: '13900006666', orderedOn: '2027-06-18', checkIn: '2027-06-20', pickup: '2027-07-10', pots: [[32, 2]], notices: ['2027-07-12', '2027-07-20'], transferredOn: '2027-08-25', transferredBy: '周敏' },
  { id: 'JY27QS0307', nursery: 'QS', name: '孙悦', phone: '13900007777', orderedOn: '2027-08-24', checkIn: '2027-08-25', pickup: '2027-09-10', pots: [[30, 3], [38, 2]] },
  { id: 'JY27QS0308', nursery: 'QS', name: '钱程', phone: '13900008888', orderedOn: '2027-08-19', checkIn: '2027-08-20', pickup: '2027-09-25', pots: [[22, 2]] },
  { id: 'JY27QS0290', nursery: 'QS', name: '冯磊', phone: '13900009999', orderedOn: '2027-06-30', checkIn: '2027-07-01', pickup: '2027-07-20', pots: [[45, 3]], renewedTo: 'JY27QS0309', renewedOn: '2027-07-28', renewedBy: '林晓' },
  { id: 'JY27QS0309', nursery: 'QS', name: '冯磊', phone: '13900009999', orderedOn: '2027-07-28', checkIn: '2027-07-28', pickup: '2027-08-28', pots: [[45, 3]], renewedFrom: 'JY27QS0290' },
  { id: 'JY27QS0310', nursery: 'QS', name: '何琳', phone: '13900001010', orderedOn: '2027-07-31', checkIn: '2027-08-01', pickup: '2027-08-15', pots: [[33, 2]], renewedTo: 'JY27QS0311', renewedOn: '2027-08-24', renewedBy: '林晓' },
  { id: 'JY27QS0311', nursery: 'QS', name: '何琳', phone: '13900001010', orderedOn: '2027-08-24', checkIn: '2027-08-24', pickup: '2027-09-15', pots: [[33, 2]], renewedFrom: 'JY27QS0310' },
  { id: 'JY27QS0313', nursery: 'QS', name: '陈雨', phone: '13900002222', orderedOn: '2027-08-17', checkIn: '2027-08-18', pickup: '2027-08-31', pots: [[26, 2]] },
  { id: 'JY27QS0280', nursery: 'QS', name: '韩梅', phone: '13900001212', orderedOn: '2027-07-31', checkIn: '2027-08-01', pickup: '2027-08-10', pots: [[36, 2]], out: '2027-08-20', outBy: '林晓' },
  { id: 'JY27QS0120', nursery: 'QS', name: '曹阳', phone: '13900001313', orderedOn: '2027-01-30', checkIn: '2027-02-01', pickup: '2027-02-15', pots: [[38, 2]], out: '2027-02-26', outBy: '林晓' },
  { id: 'JY26QS0399', nursery: 'QS', name: '袁婷', phone: '13900001414', orderedOn: '2026-11-19', checkIn: '2026-11-20', pickup: '2026-11-30', pots: [[42, 2]], out: '2026-12-10', outBy: '林晓', preRelease: true },
  { id: 'JY27QS0314', nursery: 'QS', name: '潘越', phone: '13900001515', orderedOn: '2027-08-08', checkIn: '2027-08-09', pickup: '2027-08-30', pots: [[24, 2]], voided: { on: '2027-08-10', by: '周敏', reason: '客户取消寄养，盆栽当天未送来' } },
  { id: 'JY27HQ0101', nursery: 'HQ', name: '杜鹃', phone: '13900001616', orderedOn: '2027-08-04', checkIn: '2027-08-05', pickup: '2027-08-26', pots: [[30, 2]] },
  { id: 'JY27HQ0102', nursery: 'HQ', name: '蒋涛', phone: '13900001717', orderedOn: '2027-08-15', checkIn: '2027-08-16', pickup: '2027-09-12', pots: [[35, 3]] },
  { id: 'JY27HQ0103', nursery: 'HQ', name: '沈洁', phone: '13900001818', orderedOn: '2027-06-10', checkIn: '2027-06-12', pickup: '2027-07-01', pots: [[28, 2]], notices: ['2027-07-02', '2027-07-15'], transferredOn: '2027-08-30', transferredBy: '周敏' },
  { id: 'JY27HQ0104', nursery: 'HQ', name: '韦华', phone: '13900001919', orderedOn: '2027-08-01', checkIn: '2027-08-02', pickup: '2027-08-20', pots: [[30, 2]], out: '2027-08-29', outBy: '林晓' },
];
// 其余在养的单子（让列表有翻页）
const FILL_NAMES = ['唐敏', '许强', '邓丽', '彭飞', '吕静', '苏杭', '罗兰', '高翔', '梁爽', '宋佳', '谢婷', '叶青', '程远', '魏然'];
FILL_NAMES.forEach((nm, i) => {
  const n = 320 + i;
  BASE.push({ id: `JY27QS0${n}`, nursery: i % 4 === 3 ? 'HQ' : 'QS', name: nm, phone: `1380000${String(2000 + i * 37).padStart(4, '0')}`,
    orderedOn: addD('2027-08-01', i), checkIn: addD('2027-08-02', i), pickup: addD('2027-10-05', i * 2), pots: [[20 + i, 2]], filler: true });
});

/* ---------- 原型里确认过的操作 ---------- */
const ORDERS = new Map(BASE.map((o) => [o.id, { pauses: [], notices: [], ...o }]));
for (const part of CO_RAW.split(';')) {
  const m = /^([A-Z0-9]+):(\d{4}-\d{2}-\d{2})$/.exec(part); const o = m && ORDERS.get(m[1]);
  if (o && !o.out) { o.out = m[2]; o.outBy = ME.name; o.outOn = TODAY; o.fresh = true; }
}
const TJ = /^\d{4}-\d{2}-\d{2}:[A-Z0-9,]+$/.test(TJ_RAW) ? { date: TJ_RAW.split(':')[0], ids: TJ_RAW.split(':')[1].split(',') } : null;
if (TJ) {
  TJ.no = `HJ${TJ.date.slice(2, 4)}QS001`;
  for (const id of TJ.ids) { const o = ORDERS.get(id); if (o && !o.out) { o.out = TJ.date; o.outBy = ME.name; o.outOn = TODAY; o.hj = TJ; o.fresh = true; } }
}
if (VD_RAW && ORDERS.get(VD_RAW) && ORDERS.get(VD_RAW).renewedFrom) {
  const r = ORDERS.get(VD_RAW); const org = ORDERS.get(r.renewedFrom);
  r.voided = { on: TODAY, by: '周敏', reason: '客户改主意，不续寄了，按续寄日取回' };
  org.out = org.renewedOn; org.outBy = '周敏'; org.outReason = 'renewal_voided'; org.fresh = true;
}
function order(id) { return ORDERS.get(id) || null; }
function noticesOf(o) { return o.notices.filter((d) => d <= TODAY); }

/* ---------- 状态与关键日期（按指定口径；页面上一律用今天适用的口径） ---------- */
function pauseOn(o, d) { return o.pauses.find((p) => p[0] <= d && d <= p[1]) || null; }
function custodyFrom(o, rule) {
  let d = o.pickup; let c = 0;
  while (c < rule.custodyNth - 1) { d = addD(d, 1); if (!pauseOn(o, d)) c += 1; }
  return addD(d, 1);
}
function earliestTransfer(o, rule) {
  let d = custodyFrom(o, rule); let c = 0;
  for (;;) { if (!pauseOn(o, d)) { c += 1; if (c === 31) return d; } d = addD(d, 1); }
}
function custodyDayOn(o, rule, day) {
  let c = 0; for (let d = custodyFrom(o, rule); d <= day; d = addD(d, 1)) if (!pauseOn(o, d)) c += 1;
  return c;
}
function keyDates(o, rule) {
  const cf = custodyFrom(o, rule); const et = earliestTransfer(o, rule);
  const cfPlain = addD(o.pickup, rule.custodyNth); const etPlain = addD(cfPlain, 30);
  return { cf, et, cfPlain, etPlain, cfShift: dn(cf) - dn(cfPlain), etShift: dn(et) - dn(etPlain) };
}
function statusOf(o) {
  if (o.voided && o.voided.on <= TODAY) return 'voided';
  if ((o.out && o.out <= TODAY) || o.renewedTo) return 'closed';
  if (o.transferredOn) return 'pending_disposal';
  if (TODAY >= custodyFrom(o, TODAY_RULE)) return 'custody';
  if (TODAY >= o.pickup) return 'awaiting_pickup';
  return 'boarding';
}
const ACTIVE = ['boarding', 'awaiting_pickup', 'custody'];

function transferCheck(o) {
  const st = statusOf(o); const k = keyDates(o, TODAY_RULE);
  const cday = st === 'custody' ? custodyDayOn(o, TODAY_RULE, TODAY) : 0;
  const valid = noticesOf(o).filter((d) => d >= o.pickup).sort();
  const gap = valid.length >= 2 ? dn(valid[valid.length - 1]) - dn(valid[0]) : 0;
  const shiftTxt = k.etShift ? `（参展暂停的日子不计，比不暂停时的 ${fmd(k.etPlain)} 推后 ${k.etShift} 天）` : '';
  const c = [
    { met: st === 'custody', text: '当前状态为代管', detail: st === 'custody' ? '现在是代管' : `现在是${STATUS_LABEL[st]}，${fmd(k.cf)}起代管` },
    { met: cday >= 31, text: '已到第 31 个代管养护日', detail: cday >= 31 ? `今天是第 ${cday} 个代管养护日${shiftTxt}` : `还差 ${31 - cday} 天，最早 ${fmd(k.et)} 可转${shiftTxt}` },
    { met: valid.length >= 2, text: '约定取回日起至少通知 2 次', detail: valid.length >= 2 ? `已通知 ${valid.length} 次` : `已通知 ${valid.length} 次，还差 ${2 - valid.length} 次` },
    { met: gap >= 5, text: '最早与最晚两次通知相隔不少于 5 天', detail: valid.length >= 2 ? (gap >= 5 ? `相隔 ${gap} 天` : `相隔 ${gap} 天，还差 ${5 - gap} 天`) : '通知不足 2 次' },
  ];
  return { conditions: c, allMet: c.every((x) => x.met), cday };
}

// 列表“说明”栏与详情页头部的状态说明
function statusNote(o) {
  const st = statusOf(o);
  if (st === 'voided') return `${fmd(o.voided.on)}由${o.voided.by}作废`;
  if (st === 'boarding') return `离约定取回日还有 ${dn(o.pickup) - dn(TODAY)} 天`;
  const k = keyDates(o, TODAY_RULE);
  if (st === 'awaiting_pickup') return `待取第 ${dn(TODAY) - dn(o.pickup) + 1} 天，${fmd(k.cf)}起代管${k.cfShift ? '（因参展暂停顺延）' : ''}`;
  if (st === 'custody') {
    const n = custodyDayOn(o, TODAY_RULE, TODAY);
    if (n === 0) return '代管（参展暂停中，暂不计代管养护日）';
    const paused = k.cfShift || o.pauses.some((p) => p[1] >= k.cf && p[0] <= TODAY);
    if (paused) return `代管第 ${n} 个养护日${n >= 31 ? '，天数已够转待处置' : ''}（暂停日不计）`;
    return n >= 31 ? `代管第 ${n} 天，天数已够转待处置` : `代管第 ${n} 天`;
  }
  if (st === 'pending_disposal') return `${fmd(o.transferredOn)}由${o.transferredBy}转入`;
  if (o.outReason === 'renewal_voided') return `续寄单 ${o.renewedTo} 已作废，按续寄日 ${fmd(o.renewedOn)} 出园结算`;
  if (o.renewedTo) return `${fmd(o.renewedOn)}续寄到 ${o.renewedTo}`;
  return `${fmd(o.out)}出园${o.hj ? ` · 一起结账 ${o.hj.no}` : ''}`;
}
function pauseTag(o) {
  if (!ACTIVE.includes(statusOf(o)) && statusOf(o) !== 'pending_disposal') return '';
  const p = pauseOn(o, TODAY);
  return p ? `<span class="tag pause">参展暂停中 · ${fmd(p[1])}回园</span>` : '';
}

/* ---------- 结算（内部以 0.001 元为单位的整数计算） ---------- */
function milli(x) { return Math.round(x * 1000); }
function fm(m) { let s = (m / 1000).toFixed(3); s = s.replace(/0+$/, '').replace(/\.$/, ''); return s; }
function chainOf(o) { const c = [o]; while (c[0].renewedFrom) c.unshift(order(c[0].renewedFrom)); return c; }
// o：结算落在哪张单（链尾或续寄单作废时的原单）；out：出园日；basis：checkout / chain / renewal_voided
function settle(o, out, kind) {
  const chain = chainOf(o);
  const rule = o.preRelease ? RULEBOOK.original : ruleFor(out);
  const pots = o.pots.map(([cm, price], i) => ({ position: i + 1, cm, price, mult: cm >= rule.largeCm ? 1.5 : 1, base: 0, sur: 0 }));
  const segments = chain.map((s, i) => {
    const end = i === chain.length - 1 ? out : s.renewedOn;
    const cf = custodyFrom(s, rule); const rows = [];
    for (let d = addD(s.checkIn, 1); d <= end; d = addD(d, 1)) {
      const p = pauseOn(s, d);
      const status = s.transferredOn && d >= s.transferredOn ? 'pending_disposal' : d >= cf ? 'custody' : d >= s.pickup ? 'awaiting_pickup' : 'boarding';
      const sur = status === 'custody' || status === 'pending_disposal';
      const last = rows[rows.length - 1];
      if (last && last.status === status && last.pause === p) { last.to = d; last.days += 1; } else rows.push({ from: d, to: d, days: 1, status, sur, pause: p });
    }
    return { order: s, end, endReason: i === chain.length - 1 ? 'checkout' : 'renewal', rows, careDays: rows.filter((r) => !r.pause).reduce((a, r) => a + r.days, 0) };
  });
  let total = 0; let paused = 0;
  for (const seg of segments) for (const r of seg.rows) {
    if (r.pause) { paused += r.days; r.amounts = pots.map(() => 0); continue; }
    r.amounts = pots.map((p) => milli(p.price * p.mult * (r.sur ? 2 : 1)) * r.days);
    pots.forEach((p) => { if (r.sur) p.sur += r.days; else p.base += r.days; });
  }
  const careDays = segments.reduce((a, s) => a + s.careDays, 0);
  const topUp = careDays < 3 ? 3 - careDays : 0;
  pots.forEach((p, i) => {
    p.amount = segments.reduce((a, s) => a + s.rows.reduce((b, r) => b + r.amounts[i], 0), 0) + topUp * milli(p.price * p.mult);
    p.topUp = topUp * milli(p.price * p.mult); total += p.amount;
  });
  const rounded = Math.floor((total + 50) / 100) * 100;
  const merged = chain.length > 1;
  const basisKind = kind === 'renewal_voided' ? 'renewal_voided' : merged ? 'chain' : 'checkout';
  return { rule, out, basisKind, preRelease: !!o.preRelease, pots, segments, careDays, topUp, paused, merged, unrounded: total, total: (rounded / 1000).toFixed(1) };
}
function basisText(st) {
  let t;
  if (st.basisKind === 'chain') t = `按链尾出园日 ${fd(st.out)} 判断，整条续寄链同一口径`;
  else if (st.basisKind === 'renewal_voided') t = `按续寄日 ${fd(st.out)} 判断`;
  else t = `按出园日 ${fd(st.out)} 判断`;
  return st.preRelease ? `${t}；本次调整上线前已结算，金额不变` : t;
}
function savedSettlement(o) { return o.out && o.out <= TODAY ? settle(o, o.out, o.outReason) : null; }

/* ---------- 结算明细（与现有页面相同的版式；顶部写口径与判断依据） ---------- */
function renderSettlement(st, title) {
  const cols = 4 + st.pots.length;
  const potHead = st.pots.map((p) => `<th class="num">盆 ${p.position}<span class="sub small muted" style="display:block">${p.cm} 厘米 · ${p.price.toFixed(2)} 元/日</span></th>`).join('');
  const rows = [];
  st.segments.forEach((seg, i) => {
    if (st.merged) {
      const kind = i === 0 ? '原单' : '续寄单';
      const end = seg.endReason === 'checkout' ? `${fd(seg.end)}${st.basisKind === 'renewal_voided' ? '按续寄日出园' : '出园'}` : `${fd(seg.end)}续寄（养护日截止到续寄日，含当天）`;
      rows.push(`<tr class="seg-head"><td colspan="${cols}">${kind} ${seg.order.id}：${fd(seg.order.checkIn)}进园，${end}，${seg.careDays} 个养护日</td></tr>`);
    }
    for (const r of seg.rows) {
      if (r.pause) {
        rows.push(`<tr class="pause"><td class="nowrap">${frange(r.from, r.to)}</td><td>${badge(r.status)}</td><td class="num">0<div class="small">暂停 ${r.days} 天</div></td><td><span class="tag pause">参展暂停期间</span><div class="small">暂停 ${frange(r.pause[0], r.pause[1])}，不收养护费，不加价</div></td>${r.amounts.map(() => '<td class="num">0</td>').join('')}</tr>`);
        continue;
      }
      rows.push(`<tr${r.sur ? ' class="sur"' : ''}><td class="nowrap">${frange(r.from, r.to)}</td><td>${badge(r.status)}</td><td class="num">${r.days}</td><td>${r.sur ? '<span class="tag surcharge">加价 ×2</span>' : '原价'}</td>${r.amounts.map((a) => `<td class="num">${fm(a)}</td>`).join('')}</tr>`);
    }
  });
  if (st.topUp) rows.push(`<tr><td>保底补足</td><td class="small muted">全${st.merged ? '链' : '单'}只有 ${st.careDays} 个养护日，按 3 个计</td><td class="num">${st.topUp}</td><td>原价（不翻倍）</td>${st.pots.map((p) => `<td class="num">${fm(p.topUp)}</td>`).join('')}</tr>`);
  rows.push(`<tr class="total-row"><td colspan="2">逐盆金额（不取整）</td><td class="num">${st.careDays + st.topUp}</td><td></td>${st.pots.map((p) => `<td class="num">${fm(p.amount)}</td>`).join('')}</tr>`);
  const potRows = st.pots.map((p) => `<tr><td>盆 ${p.position}</td><td class="num">${p.cm} 厘米</td><td class="num">${p.price.toFixed(2)}</td><td>${p.mult === 1.5 ? '大盆 ×1.5' : '—'}</td><td class="num">${p.base + st.topUp}</td><td class="num">${p.sur}</td><td class="num"><b>${fm(p.amount)}</b></td></tr>`).join('');
  return `<div class="ver-line changed"><span class="small muted">计费口径</span>${verTag(st.rule)}<span class="small muted" aria-label="口径判断依据">${basisText(st)}</span></div>
    <div class="settle-head"><div>${title ? `<b>${title}</b>` : ''}<div class="muted small">养护日：进园当天不计，出园当天计；整单不足 3 个养护日按 3 个计；盆径 ${st.rule.largeCm} 厘米及以上按 1.5 倍；<span class="changed">约定取回日后第 ${st.rule.custodyNth} 个养护日起代管</span>；代管、待处置的养护日翻倍；节假日照常计${st.paused ? '；参展暂停期间（开始当天到回园当天）不计养护日，不收养护费也不加价' : ''}</div></div>
      <div class="settle-total"><div class="muted small">整单合计（四舍五入到角）</div><div class="big-total">${st.total} 元</div><div class="muted small">逐盆相加 ${fm(st.unrounded)} 元</div>${st.paused ? `<div class="small paused-total">已扣参展暂停 ${st.paused} 天</div>` : ''}</div></div>
    <h3>每盆小计</h3><div class="table-wrap"><table><thead><tr><th>盆</th><th class="num">盆径</th><th class="num">日单价（元）</th><th>倍率</th><th class="num">原价养护日</th><th class="num">加价养护日</th><th class="num">金额（元）</th></tr></thead><tbody>${potRows}</tbody></table></div>
    <h3>按日期的明细${st.merged ? `（续寄链合并结算，共 ${st.segments.length} 段，只收这一次）` : ''}</h3>
    <div class="table-wrap"><table><thead><tr><th>日期</th><th>当时状态</th><th class="num">养护日</th><th>计价</th>${potHead}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

/* ---------- 页面外壳 ---------- */
function shell(active) {
  const accLinks = Object.values(ACCOUNTS).map((a) => (a.key === AS ? `<b>${a.name}（${a.roleLabel}）</b>` : `<a href="${here({ as: a.key })}">${a.name}（${a.roleLabel}）</a>`)).join(' · ');
  const tLinks = Object.entries(TODAYS).map(([k, v]) => (k === TK ? `<b>${fmd(v)}</b>` : `<a href="${here({ t: k })}">${fmd(v)}</a>`)).join(' · ');
  const undo = CO_RAW || TJ_RAW || VD_RAW;
  const bar = `<div class="demo-bar" role="note" aria-label="原型演示设置"><b>原型演示</b>
      <span>账号：${accLinks}</span><span class="sep">|</span><span>今天：${tLinks}</span>
      <span class="sep">|</span><a href="${url('index.html')}">原型导览</a>
      ${undo ? `<span class="sep">|</span><a href="${here({ co: null, tj: null, vd: null })}">撤回原型里办理过的出园 / 一起结账 / 作废</a>` : ''}</div>`;
  const nav = [`<a href="${url('list.html')}"${active === 'list' ? ' aria-current="page"' : ''}>寄养单</a>`];
  if (ME.role !== 'finance') nav.push(`<a href="${url('new.html')}"${active === 'new' ? ' aria-current="page"' : ''}>新建寄养单</a>`);
  if (ME.role !== 'frontdesk') nav.push('<a href="#" onclick="return false" title="本次没有改动，原型从略">对账单</a>');
  const top = `<header class="topbar"><div class="brand">🌱 盆栽寄养</div>
      <nav class="nav" aria-label="主导航">${nav.join('')}</nav>
      <div class="spacer"></div><div class="muted small">今天：${fd(TODAY)}</div>
      <div class="user"><span aria-label="当前账号">${ME.name} <span class="role ${ME.role}">${ME.roleLabel}</span></span><a class="linkish" href="index.html">退出</a></div></header>`;
  document.body.insertAdjacentHTML('afterbegin', bar + top);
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
function phone344(p) { return p ? `${p.slice(0, 3)} ${p.slice(3, 7)} ${p.slice(7)}` : ''; }
