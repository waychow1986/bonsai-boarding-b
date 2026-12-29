// 盆栽寄养 · 第 004 次交付（寄养单客户信息、按电话查、分页排序、导出）的界面原型公用脚本。
// 数据全部写死在本文件里，不连后端；页面之间的状态（账号、数据量、原型里保存过的内容）都放在网址参数里。
'use strict';

/* ---------- 日期 ---------- */
const DAY = 864e5;
function dn(s) { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; }
function ds(n) { return new Date(n * DAY).toISOString().slice(0, 10); }
const FMT_FULL = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
const FMT_MD = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', month: 'long', day: 'numeric' });
function fd(s) { return s ? FMT_FULL.format(new Date(dn(s) * DAY)) : ''; }
// 列表里的日期：今年的写“1月8日”，不是今年的写全
function fmd(s) { return s.slice(0, 4) === TODAY.slice(0, 4) ? FMT_MD.format(new Date(dn(s) * DAY)) : fd(s); }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ---------- 网址参数：账号、数据量、原型里保存过的内容 ---------- */
const Q = new URLSearchParams(location.search);
const TODAY = '2027-01-08';
const AS = Q.get('as') === 'sup' ? 'sup' : 'front';
const ME = AS === 'sup' ? { name: '周敏', role: 'supervisor', roleLabel: '主管' } : { name: '林晓', role: 'frontdesk', roleLabel: '前台' };
const BIG = Q.get('big') === '1';
// sim：原型里“保存”过的内容 { ci: {单号: {n, p, log}}, created: [寄养单] }
let SIM = { ci: {}, created: [] };
try { const s = JSON.parse(Q.get('sim') || 'null'); if (s && typeof s === 'object') SIM = { ci: s.ci || {}, created: s.created || [] }; } catch (e) { /* 忽略 */ }
function simParam() { return (Object.keys(SIM.ci).length || SIM.created.length) ? JSON.stringify(SIM) : null; }

// 生成站内链接：带上账号、数据量与模拟保存的内容
function url(page, extra) {
  const p = new URLSearchParams();
  p.set('as', AS);
  if (BIG) p.set('big', '1');
  const sp = simParam(); if (sp) p.set('sim', sp);
  for (const [k, v] of Object.entries(extra || {})) {
    if (v === null || v === undefined || v === '') p.delete(k); else p.set(k, v);
  }
  return `${page}?${p.toString()}`;
}
// 当前页面换几个参数
function here(extra) {
  const p = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(extra)) { if (v === null || v === undefined || v === '') p.delete(k); else p.set(k, v); }
  return `${location.pathname.split('/').pop() || 'index.html'}?${p.toString()}`;
}

/* ---------- 原型里出现、意图没有的规则（待定） ---------- */
const RULES = {
  R1: '导出方式：主管点“导出 Excel”后不弹确认，按点击那一刻的列表条件在后台生成；列表上方显示进度条（“正在导出 N 张……”），期间列表照常可以查询、翻页、点击，“导出 Excel”按钮暂不可用；生成完成后提示“导出完成”并给出“下载”。导出进行中要离开列表页时先提示“导出还没完成，离开后需要重新导出”',
  R2: '当前条件下没有寄养单（共 0 张）时，“导出 Excel”按钮不可用，旁边注明“没有可导出的寄养单”',
  R3: '页面上客户电话按“3-4-4”分段显示（如 138 1234 5678），完整号码不隐藏；导出文件里按脱敏格式连写（138****1234）',
  R4: '客户电话的查询框、新建页与补填/修改时的电话输入框，都先去掉中间的空格和短横线再判断（如粘贴“138-1234-5678”“138 1234 5678”可以直接用）',
  R5: '切换排序（进园日从新到旧 / 从旧到新）后回到第 1 页，与改变每页条数、查询条件时一致',
  R6: '从列表打开详情页再点“返回列表”，回到原来的查询条件、页码、每页条数和排序',
  R7: '详情页“客户信息”下按时间从新到旧列出全部记录：新建时填写的记“新建时登记”，续寄单记“续寄时沿用原单”，没有客户信息的单子第一次填写记“补填”，之后的记“修改”，每条写办理人姓名和日期，不显示修改前的内容',
  R8: '补填/修改客户信息时，姓名和电话都与原来相同就不保存，提示“客户信息没有改动”，也不记录修改',
  R9: '没有客户信息的单子：列表的客户姓名、客户电话两列显示“未登记”（灰色），详情页“客户信息”一节显示“这张单还没有客户信息，按电话查不到”和“补填客户信息”按钮',
};
function tbd(id) {
  return `<span class="tbd" title="待定 ${id}：${esc(RULES[id])}">待定 ${id}</span>`;
}

/* ---------- 状态 ---------- */
const STATUS_LABEL = { boarding: '在养', awaiting_pickup: '待取', custody: '代管', pending_disposal: '待处置', closed: '已结束', voided: '已作废' };
function badge(st) { return `<span class="st st-${st}">${STATUS_LABEL[st]}</span>`; }

/* ---------- 演示数据 ---------- */
// 每行：单号、苗圃、进园日、约定取回日、盆数、状态、说明、客户姓名、客户电话、其他；按登记先后排列（seq 由先到后）
const BASE_ROWS = [
  ['JY26QS0087', 'QS', '2026-09-20', '2026-10-20', 2, 'closed', '2026年10月21日出园', '', ''],
  ['JY26BH0012', 'BH', '2026-09-28', '2026-10-15', 1, 'pending_disposal', '2026年12月1日由周敏转入', '', ''],
  ['JY26HQ0019', 'HQ', '2026-10-05', '2026-11-05', 3, 'voided', '2026年10月9日由周敏作废', '', ''],
  ['JY26QS0095', 'QS', '2026-10-12', '2026-11-20', 2, 'custody', '代管第 42 天（天数已够转待处置）', '', ''],
  ['JY26QS0101', 'QS', '2026-10-25', '2027-01-05', 1, 'awaiting_pickup', '待取第 4 天，1月13日起代管', '', ''],
  ['JY26HQ0044', 'HQ', '2026-10-30', '2027-01-30', 4, 'boarding', '离约定取回日还有 22 天', '陈静', '13600001111', { oldId: 'JY26QS0109', moved: { on: '2026-12-02', from: 'QS', to: 'HQ', by: '林晓' }, log: [['补填', '林晓', '2026-11-20']] }],
  ['JY26QS0118', 'QS', '2026-11-02', '2026-12-30', 2, 'closed', '已续寄到 JY27QS0002（2027年1月2日）', '张丽华', '13812345678', { renewedTo: 'JY27QS0002', log: [['补填', '林晓', '2026-12-30']] }],
  ['JY26BH0025', 'BH', '2026-11-08', '2026-12-20', 1, 'custody', '代管第 12 天', '王建国', '13987655678', { log: [['补填', '林晓', '2027-01-06']] }],
  ['JY26QS0121', 'QS', '2026-11-15', '2026-12-25', 3, 'custody', '代管第 7 天', '李明', '15900005678', { log: [['补填', '周敏', '2027-01-05'], ['修改', '林晓', '2027-01-07']] }],
  ['JY26QS0124', 'QS', '2026-11-20', '2027-01-20', 2, 'boarding', '离约定取回日还有 12 天', '赵敏', '18611112222', { log: [['补填', '林晓', '2027-01-04']] }],
  ['JY26HQ0038', 'HQ', '2026-11-22', '2027-01-08', 1, 'awaiting_pickup', '待取第 1 天，1月16日起代管', '', ''],
  ['JY26BH0027', 'BH', '2026-11-25', '2027-02-10', 5, 'boarding', '离约定取回日还有 33 天', '赵敏', '18611112222', { log: [['补填', '周敏', '2027-01-04']] }],
  ['JY26QS0127', 'QS', '2026-12-01', '2027-01-03', 2, 'awaiting_pickup', '待取第 6 天，1月11日起代管', '周芳', '13766668888', { log: [['补填', '林晓', '2027-01-03']] }],
  ['JY26HQ0041', 'HQ', '2026-12-10', '2027-01-06', 2, 'awaiting_pickup', '待取第 3 天，1月14日起代管', '张丽华', '13812345678', { log: [['补填', '林晓', '2027-01-06']] }],
  ['JY26QS0130', 'QS', '2026-12-12', '2027-03-12', 6, 'boarding', '离约定取回日还有 63 天', '上海绿野园艺工作室（采购部 王女士，周二周四来取）', '13901019999', { log: [['补填', '周敏', '2027-01-02']] }],
  ['JY26BH0030', 'BH', '2026-12-15', '2027-01-15', 1, 'boarding', '离约定取回日还有 7 天', '', ''],
  ['JY26QS0133', 'QS', '2026-12-18', '2027-01-18', 2, 'boarding', '离约定取回日还有 10 天', '郑浩', '13322224321', { log: [['补填', '林晓', '2027-01-05']] }],
  ['JY26HQ0046', 'HQ', '2026-12-20', '2027-01-10', 1, 'boarding', '离约定取回日还有 2 天', '冯磊', '15012340000', { log: [['补填', '林晓', '2027-01-05']] }],
  ['JY26QS0136', 'QS', '2026-12-22', '2027-01-22', 3, 'voided', '2026年12月23日由周敏作废', '何静', '13655557777', { log: [['补填', '周敏', '2027-01-04']] }],
  ['JY26BH0033', 'BH', '2026-12-26', '2027-01-26', 2, 'boarding', '离约定取回日还有 18 天', '林宇', '17712345566', { log: [['补填', '林晓', '2027-01-04']] }],
  ['JY26QS0140', 'QS', '2026-12-28', '2027-01-28', 1, 'boarding', '离约定取回日还有 20 天', '唐小雨', '13900001357', { log: [['补填', '林晓', '2027-01-04']] }],
  ['JY26HQ0049', 'HQ', '2026-12-30', '2027-02-28', 4, 'boarding', '离约定取回日还有 51 天', '许超', '18912348765', { log: [['补填', '林晓', '2027-01-04']] }],
  ['JY27QS0002', 'QS', '2027-01-02', '2027-02-02', 2, 'boarding', '离约定取回日还有 25 天', '张丽华', '13812345678', { renewedFrom: 'JY26QS0118', log: [['续寄', '林晓', '2027-01-02']] }],
  ['JY27BH0001', 'BH', '2027-01-03', '2027-02-03', 1, 'boarding', '离约定取回日还有 26 天', '梁慧', '13145678901', { log: [['登记', '林晓', '2027-01-03']] }],
  ['JY27QS0004', 'QS', '2027-01-15', '2027-02-15', 2, 'boarding', '1月15日进园', '曹阳', '13098761234', { log: [['登记', '周敏', '2027-01-04']] }],
  ['JY27HQ0002', 'HQ', '2027-01-04', '2027-01-24', 3, 'boarding', '离约定取回日还有 16 天', '彭丽', '15811119999', { log: [['登记', '林晓', '2027-01-04']] }],
  ['JY26QS0141', 'QS', '2026-10-28', '2026-12-28', 1, 'closed', '2027年1月5日出园', '韩梅', '13566667777', { log: [['登记', '林晓', '2027-01-05']] }],
  ['JY27QS0005', 'QS', '2027-01-05', '2027-02-05', 2, 'boarding', '离约定取回日还有 28 天', '蒋涛', '13711112345', { log: [['登记', '林晓', '2027-01-05']] }],
  ['JY27BH0002', 'BH', '2027-01-06', '2027-01-20', 1, 'boarding', '离约定取回日还有 12 天', '沈佳', '15255556666', { log: [['登记', '林晓', '2027-01-06']] }],
  ['JY27QS0006', 'QS', '2027-01-07', '2027-02-07', 3, 'boarding', '离约定取回日还有 30 天', '韦东', '13612340987', { log: [['登记', '周敏', '2027-01-07']] }],
  ['JY27HQ0003', 'HQ', '2027-01-07', '2027-01-27', 2, 'boarding', '离约定取回日还有 19 天', '罗兰', '18233334444', { log: [['登记', '林晓', '2027-01-07']] }],
  ['JY27QS0007', 'QS', '2027-01-08', '2027-02-08', 1, 'boarding', '今天进园，离约定取回日还有 31 天', '钱晓峰', '13456789012', { log: [['登记', '林晓', '2027-01-08']] }],
];
function mk(r, seq) {
  const x = r[9] || {};
  return {
    id: r[0], seq, nursery: r[1], checkIn: r[2], pickup: r[3], pots: r[4], status: r[5], note: r[6],
    name: r[7], phone: r[8], oldId: x.oldId || '', moved: x.moved || null, renewedFrom: x.renewedFrom || '', renewedTo: x.renewedTo || '',
    log: (x.log || []).map(([kind, by, on]) => ({ kind, by, on })),
  };
}

// 数据量“很多”：在演示数据之前补上 4968 张历史单，共 5000 张（固定种子，每次打开都一样）
function genBig(n) {
  let s = 20270108;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const fam = '王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾萧田董袁潘蒋蔡余杜叶程苏魏吕丁沈'.split('');
  const giv = ['伟', '芳', '娜', '敏', '静', '丽', '强', '磊', '洋', '艳', '勇', '军', '杰', '娟', '涛', '明', '超', '秀兰', '霞', '平', '刚', '桂英', '建华', '晓燕', '志强', '海燕', '玉兰', '文', '慧', '佳怡'];
  const pre = ['130', '131', '132', '133', '135', '136', '137', '138', '139', '150', '151', '152', '155', '158', '159', '177', '180', '181', '186', '188', '189'];
  const out = [];
  for (let i = 0; i < n; i++) {
    const checkIn = ds(dn('2025-01-02') + Math.floor((i / n) * 640 + rnd() * 25));
    const pickup = ds(dn(checkIn) + 10 + Math.floor(rnd() * 50));
    const nursery = pick(['QS', 'QS', 'HQ', 'BH']);
    const hasCust = rnd() > 0.12;
    const voided = rnd() < 0.03;
    const closed = pickup < '2026-12-01';
    const status = voided ? 'voided' : closed ? 'closed' : pickup > TODAY ? 'boarding' : (dn(TODAY) - dn(pickup) < 8 ? 'awaiting_pickup' : 'custody');
    const note = status === 'closed' ? `${fd(ds(dn(pickup) + Math.floor(rnd() * 5)))}出园` : status === 'voided' ? `${fd(ds(dn(checkIn) + 1))}由周敏作废` : status === 'boarding' ? `离约定取回日还有 ${dn(pickup) - dn(TODAY)} 天` : status === 'awaiting_pickup' ? `待取第 ${dn(TODAY) - dn(pickup) + 1} 天` : `代管第 ${dn(TODAY) - dn(pickup) - 7} 天`;
    out.push({
      id: '', seq: 0, nursery, checkIn, pickup, pots: 1 + Math.floor(rnd() * 5), status, note,
      name: hasCust ? pick(fam) + pick(giv) : '', phone: hasCust ? pick(pre) + String(Math.floor(rnd() * 1e8)).padStart(8, '0') : '',
      oldId: '', moved: null, renewedFrom: '', renewedTo: '', log: hasCust ? [{ kind: '补填', by: pick(['林晓', '周敏', '陈雪']), on: ds(dn('2027-01-02') + Math.floor(rnd() * 6)) }] : [],
    });
  }
  // 大量数据里的单号按年份重新编，避免与演示数据重号
  const cnt = {};
  for (const o of out) {
    const pfx = `JY${o.checkIn.slice(2, 4)}${o.nursery}`;
    cnt[pfx] = (cnt[pfx] || 0) + 1;
    o.id = `${pfx}${String(cnt[pfx] + 2000).padStart(4, '0')}`;
  }
  return out;
}

const ORDERS = (function () {
  const list = [];
  if (BIG) for (const o of genBig(5000 - BASE_ROWS.length)) list.push(o);
  for (const r of BASE_ROWS) list.push(mk(r, 0));
  for (const c of SIM.created) list.push({ ...c, log: (c.log || []).slice() });
  list.forEach((o, i) => { o.seq = i + 1; });
  for (const o of list) {
    const e = SIM.ci[o.id];
    if (e) { o.name = e.n; o.phone = e.p; o.log = o.log.concat(e.log || []); }
  }
  return list;
})();
const BY_ID = new Map();
for (const o of ORDERS) { BY_ID.set(o.id, o); if (o.oldId) BY_ID.set(o.oldId, o); }

/* ---------- 客户信息：校验、显示、脱敏 ---------- */
// 待定 R4：去掉首尾空白，以及中间的空格和短横线
function normPhone(s) { return String(s || '').trim().replace(/[\s-]/g, ''); }
function checkName(v) {
  const t = String(v || '').trim();
  if (!t) return '请填写客户姓名';
  if ([...t].length > 50) return `客户姓名最多 50 个字，现在是 ${[...t].length} 个字`;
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
// 待定 R3：页面上按 3-4-4 分段显示完整号码
function showPhone(p) { return p ? `<span class="phone-txt">${p.slice(0, 3)} ${p.slice(3, 7)} ${p.slice(7)}</span>` : ''; }
// 导出文件里的脱敏（组织约定）
function maskPhone(p) { return p ? `${p.slice(0, 3)}****${p.slice(7)}` : ''; }
function none(text) { return `<span class="none">${text || '未登记'}</span>`; }

/* ---------- 列表查询（列表页与导出共用同一套条件） ---------- */
const PAGE_SIZES = [20, 50, 100];
function readQuery(p) {
  const status = ['all', ...Object.keys(STATUS_LABEL)].includes(p.get('status')) ? p.get('status') : 'all';
  const size = PAGE_SIZES.includes(Number(p.get('size'))) ? Number(p.get('size')) : 20;
  return {
    status, nursery: p.get('nursery') || '', q: p.get('q') || '', phone: p.get('phone') || '',
    size, sort: p.get('sort') === 'asc' ? 'asc' : 'desc', page: Math.max(1, Number(p.get('page')) || 1),
  };
}
// 电话条件：只接受 11 位或 4 位数字（意图假设），其他提示原因、不查询
function phoneCond(raw) {
  const t = normPhone(raw);
  if (!t) return { ok: true, mode: '' };
  if (/^\d{11}$/.test(t)) return { ok: true, mode: 'full', v: t };
  if (/^\d{4}$/.test(t)) return { ok: true, mode: 'tail', v: t };
  return { ok: false, msg: '客户电话：请输入完整的 11 位手机号，或手机号后四位' };
}
function runQuery(qy) {
  const pc = phoneCond(qy.phone);
  if (!pc.ok) return { error: pc.msg };
  const base = ORDERS.filter((o) => (!qy.nursery || o.nursery === qy.nursery)
    && (!qy.q || o.id.includes(qy.q) || (o.oldId && o.oldId.includes(qy.q)))
    && (!pc.mode || (o.phone && (pc.mode === 'full' ? o.phone === pc.v : o.phone.slice(7) === pc.v))));
  const counts = { all: base.length };
  for (const k of Object.keys(STATUS_LABEL)) counts[k] = base.filter((o) => o.status === k).length;
  const rows = (qy.status === 'all' ? base : base.filter((o) => o.status === qy.status)).slice();
  // 进园日排序；进园日相同的按登记先后倒序（意图假设）
  rows.sort((a, b) => (a.checkIn === b.checkIn ? b.seq - a.seq : (a.checkIn < b.checkIn ? -1 : 1) * (qy.sort === 'asc' ? 1 : -1)));
  return { rows, counts, pc };
}
function condChips(qy) {
  const pc = phoneCond(qy.phone);
  const c = [];
  if (pc.mode === 'full') c.push(`客户电话 ${pc.v}`);
  if (pc.mode === 'tail') c.push(`电话后四位 ${pc.v}`);
  c.push(qy.status === 'all' ? '全部状态' : STATUS_LABEL[qy.status]);
  c.push(qy.nursery ? `苗圃 ${qy.nursery}` : '全部苗圃');
  if (qy.q) c.push(`单号含 ${qy.q}`);
  c.push(qy.sort === 'asc' ? '进园日从旧到新' : '进园日从新到旧');
  return c;
}
function nurseries() { return [...new Set(ORDERS.map((o) => o.nursery))].sort(); }

/* ---------- 页面外壳 ---------- */
function shell(active) {
  const bar = `<div class="demo-bar" role="note" aria-label="原型演示设置"><b>原型演示</b>
      <span>账号：${AS === 'sup' ? '<b>周敏（主管）</b>' : '<b>林晓（前台）</b>'} · <a href="${here({ as: AS === 'sup' ? 'front' : 'sup' })}">切换为${AS === 'sup' ? '前台' : '主管'}</a></span>
      <span class="sep">|</span><span>数据量：${BIG ? '<b>5000 张</b>' : `<b>演示数据（${ORDERS.length} 张）</b>`} · <a href="${here({ big: BIG ? null : '1', page: null })}">切换为${BIG ? '演示数据' : '5000 张'}</a></span>
      <span class="sep">|</span><a href="${url('index.html')}">原型导览</a>
      ${simParam() ? `<span class="sep">|</span><a href="${here({ sim: null })}">撤回原型里保存过的内容</a>` : ''}
      <span class="sep">|</span><span>紫色虚线框“待定 R…”为意图里没有、等你决定的规则</span></div>
    <header class="topbar"><div class="brand">🌱 盆栽寄养</div>
      <nav class="nav" aria-label="主导航"><a href="${url('list.html')}"${active === 'list' ? ' aria-current="page"' : ''}>寄养单</a><a href="${url('new.html')}"${active === 'new' ? ' aria-current="page"' : ''}>新建寄养单</a></nav>
      <div class="spacer"></div><div class="muted small">今天：${fd(TODAY)}</div>
      <div class="user"><span aria-label="当前账号">${ME.name} <span class="role ${ME.role}">${ME.roleLabel}</span></span><a class="linkish" href="index.html">退出</a></div></header>`;
  document.body.insertAdjacentHTML('afterbegin', bar);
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
