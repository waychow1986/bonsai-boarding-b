// 盆栽寄养 · 第 005 次交付（月度对账、几张单一起结账）的界面原型公用脚本。
// 数据全部写死在本文件里，不连后端；账号、数据时点、原型里“确认”过的一起结账都放在网址参数里。
'use strict';

/* ---------- 日期 ---------- */
const DAY = 864e5;
function dn(s) { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; }
const FMT_FULL = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
const FMT_MD = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', month: 'long', day: 'numeric' });
const FMT_YM = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'long' });
function fd(s) { return s ? FMT_FULL.format(new Date(dn(s) * DAY)) : ''; }
function fmd(s) { return s ? FMT_MD.format(new Date(dn(s) * DAY)) : ''; }
function fym(ym) { return FMT_YM.format(new Date(dn(ym + '-01') * DAY)); }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ---------- 网址参数：账号、数据时点、原型里确认过的一起结账 ---------- */
const Q = new URLSearchParams(location.search);
const TODAY = '2027-01-08';
const ACCOUNTS = {
  fin: { key: 'fin', name: '王静', role: 'finance', roleLabel: '财务' },
  sup: { key: 'sup', name: '周敏', role: 'supervisor', roleLabel: '主管', nursery: 'QS' },
  sup2: { key: 'sup2', name: '陈刚', role: 'supervisor', roleLabel: '主管', nursery: 'HQ' },
  sup0: { key: 'sup0', name: '赵磊', role: 'supervisor', roleLabel: '主管', nursery: null },
  front: { key: 'front', name: '林晓', role: 'frontdesk', roleLabel: '前台' },
};
const AS = ACCOUNTS[Q.get('as')] ? Q.get('as') : 'fin';
const ME = ACCOUNTS[AS];
// at=0105：按 1月5日（JY26QS0420 补登出园之前）的数据看；缺省按今天
const AT = Q.get('at') === '0105' ? '2027-01-05' : TODAY;
// tj=出园日:单号,单号：原型里已经确认过的一起结账
const TJ_RAW = Q.get('tj') || '';
const TJ = /^\d{4}-\d{2}-\d{2}:[A-Z0-9,]+$/.test(TJ_RAW) ? { date: TJ_RAW.split(':')[0], ids: TJ_RAW.split(':')[1].split(',') } : null;

function url(page, extra) {
  const p = new URLSearchParams();
  p.set('as', AS);
  if (AT !== TODAY) p.set('at', '0105');
  if (TJ) p.set('tj', TJ_RAW);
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

/* ---------- 原型里出现、意图没有的规则（待定） ---------- */
const RULES = {
  R1: '对账单入口与默认显示：顶部导航“对账单”只对财务和主管显示；打开时默认显示上个月；财务默认第一个苗圃（按苗圃代码排序），可切换到任何苗圃；主管的苗圃固定为所属苗圃，不能切换',
  R2: '月份可选范围：从系统里最早有结算的月份到本月；本月也能看，页面注明“本月还没结束，之后出园的单子会继续加进来”；以后的月份不能选',
  R3: '拆分各项怎么算：普通养护费 = 各盆原价 × 养护日数（含加价的日子）；大盆多出 = 大盆每个养护日多出的 0.5 倍原价；代管和待处置加价 = 加价的日子在（含大盆倍率的）日单价上再加的那一倍；保底补足 = 补足天数 × 原价 × 大盆倍率（不翻倍）；取整 = 应收 − 前四项之和',
  R4: '拆分金额的显示：各项按实际值显示、不取整（去掉末尾的 0，如 12.375）；应收固定一位小数；取整带正负号（如 +0.025、−0.04）',
  R5: '断号的位置与样式：断号按单号插在对账单行之间，整行灰底、标“断号”，作废的再标红色“作废”；每组单号前缀一个小标题，写号段、张数和断号个数；页面上方汇总断号个数（其中作废几个），没有断号时写“单号连续，没有断号”',
  R6: '断号说明的写法：作废写作废日期与办理主管（原因在详情页看）；还没结算写当前状态；其他月份结算写月份和出园日；续寄后并入写“续寄后并入 {链尾单号} 结算”；转苗圃写“转苗圃，已换成新号 {新单号}（{新苗圃}）”；号已用掉但没有单子写“号已用掉，没有对应的寄养单”。有单子的断号可点开详情',
  R7: '一起结账的标识：系统给每次一起结账一个编号，“HJ”+ 出园日年份两位 + 苗圃代码 + 三位流水（如 HJ26QS003），对账单、导出文件、各单详情页都用这个编号；说明栏写同一次结账的其他单号与这次的合计',
  R8: '补登标记：登记出园的办理日不在出园日所在月份时（补登），对账单这一行标“补登 · {办理日}办理”，导出文件的说明列同样写',
  R9: '旧单号（正式单号启用前）的单子在对账单最后单独一组，按单号文字顺序排列，不参与断号判断，照常计入合计',
  R10: '合计行：表底给出每一列的合计（普通养护费、大盆多出、加价、保底补足、取整、应收、暂停天数），各列金额合计相加等于应收合计',
  R11: '没有结算单子的月份：显示“{苗圃} 苗圃 {月份}没有出园日在这个月的结算寄养单”，应收合计 ¥0.0；照常可以导出，文件里只有表头和合计 0.0',
  R12: '导出文件：点“导出 Excel”直接下载，不弹确认、不显示进度；文件名“对账单-{苗圃}-{yyyy}年{m}月.xlsx”；一个工作表“对账单”，前 3 行写苗圃、月份、生成时间，接着是与屏幕相同的列，断号、旧单号小标题各占一行，最后一行合计；金额写成数字格（可以直接求和），应收显示一位小数',
  R13: '无权查看时的页面：前台导航里没有“对账单”，直接打开对账单或导出地址显示“只有财务和主管能查看对账单”；主管打开其他苗圃显示“你只能查看所属苗圃 {代码} 的对账单”并给出返回所属苗圃的链接；没有设置所属苗圃的主管显示“你的账号还没有设置所属苗圃，暂时看不到对账单，请联系管理员在账号配置里设置”',
  R14: '财务在寄养单列表与详情：没有“新建寄养单”入口，没有寄养单清单的“导出 Excel”，详情页不显示任何办理按钮（不是灰掉），页头注明“财务账号只能查看”',
  R15: '一起结账的入口与流程：能登记出园的单子在详情页“登记出园”旁多一个“一起结账”；进入后自动列出同一客户电话、同一苗圃、还没结束的其他单子（能一起结的可勾选，不能的灰掉并写原因），也可以输入单号添加；至少选 2 张，不设上限；填一个出园日（默认今天）后逐张检查，先预览再确认',
  R17: '连续的断号如果都在同一个其他月份结算（3 个及以上），合成一行“{起号}～{止号} 共 n 个号在 {月份}结算”，可以展开逐个看；作废、还没结算等其他断号始终单独成行。导出文件里不合并，逐个号一行',
  R16: '一起结账的预览与结果：预览逐张列出整单合计（可展开结算明细）和这次的合计，注明“各单各自结算、各自取整，合计为各单整单合计之和；确认后不能撤销”；确认后显示一起结账编号、张数与合计，提示按合计线下收取',
};
function tbd(id) {
  return `<span class="tbd" title="待定 ${id}：${esc(RULES[id])}">待定 ${id}</span>`;
}

/* ---------- 状态 ---------- */
const STATUS_LABEL = { boarding: '在养', awaiting_pickup: '待取', custody: '代管', pending_disposal: '待处置', closed: '已结束', voided: '已作废' };
function badge(st) { return `<span class="st st-${st}">${STATUS_LABEL[st]}</span>`; }

/* ---------- 页面外壳 ---------- */
function canStatement(acc) { return acc.role === 'finance' || acc.role === 'supervisor'; }
function shell(active) {
  const accLinks = Object.values(ACCOUNTS).map((a) => a.key === AS
    ? `<b>${a.name}（${a.roleLabel}${a.role === 'supervisor' ? ' · ' + (a.nursery || '未设苗圃') : ''}）</b>`
    : `<a href="${here({ as: a.key })}">${a.name}（${a.roleLabel}${a.role === 'supervisor' ? ' · ' + (a.nursery || '未设苗圃') : ''}）</a>`).join(' · ');
  const bar = `<div class="demo-bar" role="note" aria-label="原型演示设置"><b>原型演示</b>
      <span>账号：${accLinks}</span>
      <span class="sep">|</span><span>数据时点：${AT === TODAY ? '<b>1月8日（今天）</b>' : '<b>1月5日（补登之前）</b>'} · <a href="${here({ at: AT === TODAY ? '0105' : null })}">切换为${AT === TODAY ? '1月5日' : '1月8日'}</a></span>
      <span class="sep">|</span><a href="${url('index.html')}">原型导览</a>
      ${TJ ? `<span class="sep">|</span><a href="${here({ tj: null })}">撤回原型里确认过的一起结账</a>` : ''}</div>`;
  const nav = [`<a href="${url('list.html')}"${active === 'list' ? ' aria-current="page"' : ''}>寄养单</a>`];
  if (ME.role !== 'finance') nav.push(`<a href="#" onclick="return false"${active === 'new' ? ' aria-current="page"' : ''} title="本次没有改动，原型从略">新建寄养单</a>`);
  if (canStatement(ME)) nav.push(`<a class="changed-nav" href="${url('statement.html')}"${active === 'statement' ? ' aria-current="page"' : ''}>对账单</a>`);
  const roleTxt = ME.roleLabel + (ME.role === 'supervisor' && ME.nursery ? ` · ${ME.nursery}` : '');
  const top = `<header class="topbar"><div class="brand">🌱 盆栽寄养</div>
      <nav class="nav" aria-label="主导航">${nav.join('')}</nav>
      <div class="spacer"></div><div class="muted small">今天：${fd(TODAY)}</div>
      <div class="user"><span aria-label="当前账号">${ME.name} <span class="role ${ME.role}">${roleTxt}</span></span><a class="linkish" href="index.html">退出</a></div></header>`;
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

/* ---------- 金额（内部以 0.001 元为单位的整数计算，避免小数误差） ---------- */
const BIG_CM = 40; // 本原型里的结算都在 2027-03-01 之前，按原口径：40 厘米及以上为大盆
function fm(m) { // 实际值，去掉末尾 0
  const neg = m < 0; const a = Math.abs(m);
  let s = (Math.floor(a / 1000)) + '.' + String(a % 1000).padStart(3, '0');
  s = s.replace(/0+$/, '').replace(/\.$/, '');
  return (neg ? '−' : '') + s;
}
function fsign(m) { return m === 0 ? '0' : (m > 0 ? '+' : '') + fm(m); }
function ft(m) { const neg = m < 0; const a = Math.abs(m); return (neg ? '−' : '') + Math.floor(a / 1000) + '.' + Math.round((a % 1000) / 100); }
function yuan(m) { return '¥' + ft(m); }
// 按一张单（续寄链按整条链）的盆栽与天数算出应收与拆分
function calc(st) {
  let base = 0, big = 0, sur = 0, fill = 0;
  const days = st.n + st.s;
  const fillDays = days < 3 ? 3 - days : 0;
  const pots = st.pots.map(([d, p]) => {
    const P = Math.round(p * 1000); const isBig = d >= BIG_CM; const P2 = isBig ? P * 1.5 : P;
    const r = { d, p, isBig, base: P * days, big: isBig ? (P / 2) * days : 0, sur: P2 * st.s, fill: P2 * fillDays };
    r.sum = r.base + r.big + r.sur + r.fill;
    base += r.base; big += r.big; sur += r.sur; fill += r.fill;
    return r;
  });
  const exact = base + big + sur + fill;
  const total = Math.floor((exact + 50) / 100) * 100; // 四舍五入到角
  return { base, big, sur, fill, round: total - exact, exact, total, paused: st.paused || 0, fillDays, pots, n: st.n, s: st.s };
}

/* ---------- 演示数据 ---------- */
const ORDERS = new Map();
const MOVED = new Map(); // 转苗圃换下的原单号 → 现在的单号
function add(o) { ORDERS.set(o.id, o); return o; }
function addDays(s, k) { return new Date((dn(s) + k) * DAY).toISOString().slice(0, 10); }
// 已结算的单子：out 出园日，done 办理日，by 办理人；n 原价养护日，s 加价养护日，paused 暂停扣掉的天数
function S(id, nursery, pots, n, s, out, extra) {
  const e = extra || {};
  const st = { pots, n, s, paused: e.paused || 0, out, done: e.done || out, by: e.by || '林晓', chain: e.chain || null, viaVoid: e.viaVoid || null, hj: e.hj || null };
  const checkIn = e.checkIn || addDays(out, -(n + s + (e.paused || 0)));
  const pickup = e.pickup || (s > 0 ? addDays(out, -s - 7) : addDays(checkIn, Math.max(0, n - 1)));
  return add({ id, nursery, name: e.name || null, phone: e.phone || null, checkIn, pickup, status: 'closed', legacy: !!e.legacy, settle: st, before: e.before || null });
}
const ZHANG = ['张丽华', '13812345678'];
const LI = ['李卫东', '13955550123'];

// QS 苗圃 2026年12月（主演示）
S('JY26QS0401', 'QS', [[25, 2.012], [30, 2.5], [18, 1.5]], 20, 0, '2026-12-02', { name: '孙梅', phone: '13700001234' });
S('JY26QS0402', 'QS', [[42, 3], [28, 2]], 15, 0, '2026-12-03', { name: '吴强', phone: '13611112222' });
add({ id: 'JY26QS0403', nursery: 'QS', name: '郑云', phone: '13522223333', checkIn: '2026-11-20', pickup: '2026-12-05', status: 'voided', voided: { on: '2026-11-28', by: '周敏', reason: '客户改为送到 HQ 苗圃，重新登记' } });
S('JY26QS0404', 'QS', [[33, 2.35], [20, 1.8]], 17, 0, '2026-12-05', { paused: 5, name: '冯涛', phone: '13833334444' });
S('JY26QS0405', 'QS', [[45, 3.2]], 12, 4, '2026-12-10', { hj: 'HJ26QS001', name: ZHANG[0], phone: ZHANG[1] });
S('JY26QS0406', 'QS', [[22, 1.75], [24, 1.75]], 9, 0, '2026-12-10', { hj: 'HJ26QS001', name: ZHANG[0], phone: ZHANG[1] });
add({ id: 'JY26QS0407', nursery: 'QS', name: '韩雪', phone: '13744445555', checkIn: '2026-11-22', pickup: '2026-12-12', status: 'custody' });
S('JY26QS0408', 'QS', [[36, 2.15]], 2, 0, '2026-12-10', { hj: 'HJ26QS001', name: ZHANG[0], phone: ZHANG[1] });
add({ id: 'JY26QS0409', nursery: 'QS', name: '高峰', phone: '13655556666', checkIn: '2026-11-21', pickup: '2026-12-01', status: 'closed', renewedTo: 'JY26QS0416', renewedOn: '2026-12-05' });
S('JY26QS0410', 'QS', [[30, 4.2], [41, 2.6]], 1, 0, '2026-12-12', { name: '林可', phone: '13566667777' });
S('JY26QS0411', 'QS', [[27, 2]], 9, 0, '2026-11-27', { name: '马骏', phone: '13877778888' });
add({ id: 'JY26HQ0057', nursery: 'HQ', name: '杨帆', phone: '13788889999', checkIn: '2026-11-26', pickup: '2027-01-15', status: 'boarding', movedFrom: 'JY26QS0413', movedOn: '2026-12-01' });
MOVED.set('JY26QS0413', 'JY26HQ0057');
S('JY26QS0412', 'QS', [[44, 2.8], [26, 2.2]], 18, 9, '2026-12-20', { name: '何静', phone: '13699990000' });
S('JY26QS0414', 'QS', [[27, 2.45]], 24, 2, '2026-12-15', { viaVoid: 'JY26QS0419', done: '2026-12-22', by: '周敏', name: '罗斌', phone: '13510101010' });
ORDERS.get('JY26QS0414').renewedTo = 'JY26QS0419';
S('JY26QS0415', 'QS', [[31, 1.95], [19, 1.95], [23, 2.05]], 11, 0, '2026-12-21', { name: '唐敏', phone: '13820202020' });
S('JY26QS0416', 'QS', [[40, 2.5], [24, 1.6]], 24, 0, '2026-12-18', { paused: 3, chain: ['JY26QS0409', 'JY26QS0416'], checkIn: '2026-12-05', pickup: '2026-12-12', name: '高峰', phone: '13655556666' });
ORDERS.get('JY26QS0416').renewedFrom = 'JY26QS0409';
S('JY26QS0418', 'QS', [[29, 3.15]], 7, 0, '2026-12-28', { hj: 'HJ26QS002', name: LI[0], phone: LI[1] });
add({ id: 'JY26QS0419', nursery: 'QS', name: '罗斌', phone: '13510101010', checkIn: '2026-12-15', pickup: '2027-01-10', status: 'voided', renewedFrom: 'JY26QS0414', voided: { on: '2026-12-22', by: '周敏', reason: '续寄登记错了，客户当天已取回' } });
S('JY26QS0420', 'QS', [[38, 2.6], [39, 2.6]], 28, 5, '2026-12-30', { done: '2027-01-06', before: 'custody', name: '曹琳', phone: '13930303030' });
S('JY26QS0421', 'QS', [[21, 1.33]], 16, 0, '2026-12-28', { hj: 'HJ26QS002', name: LI[0], phone: LI[1] });
S('JY26QS0422', 'QS', [[26, 2.2]], 30, 0, '2027-01-04', { name: '许诺', phone: '13640404040' });
S('JY26QS0423', 'QS', [[46, 3.6], [34, 2.4]], 8, 0, '2026-12-31', { paused: 7, name: '邓辉', phone: '13750505050' });
S('QS-1187', 'QS', [[28, 2]], 45, 0, '2026-12-08', { legacy: true });

// QS 苗圃 2027年1月（两组单号前缀）
S('JY26QS0424', 'QS', [[33, 1.9], [37, 1.9]], 6, 0, '2027-01-06', { name: '袁野', phone: '13860606060' });
S('JY26QS0425', 'QS', [[42, 2.75]], 10, 2, '2027-01-07', { paused: 4, name: '蒋欣', phone: '13570707070' });
S('JY26QS0427', 'QS', [[20, 1.65]], 0, 0, '2027-01-07', { name: '沈洁', phone: '13680808080' });
S('JY27QS0001', 'QS', [[30, 2.2], [25, 2.2]], 4, 0, '2027-01-05', { name: '韦东', phone: '13790909090' });
S('JY27QS0002', 'QS', [[35, 3]], 5, 0, '2027-01-06', { name: '秦岚', phone: '13811223344' });
S('JY27QS0003', 'QS', [[48, 2.9]], 2, 0, '2027-01-07', { name: '尤佳', phone: '13922334455' });

// 张丽华在 QS 还没结束的单子（一起结账演示）；custodyFrom 为代管起始日
add({ id: 'JY26QS0426', nursery: 'QS', name: ZHANG[0], phone: ZHANG[1], checkIn: '2026-12-16', pickup: '2026-12-27', custodyFrom: '2027-01-04', status: 'custody', pots: [[45, 3.2]] });
add({ id: 'JY27QS0004', nursery: 'QS', name: ZHANG[0], phone: ZHANG[1], checkIn: '2027-01-05', pickup: '2027-01-20', custodyFrom: '2027-01-28', status: 'boarding', pots: [[24, 1.85], [22, 1.85]] });
add({ id: 'JY27QS0005', nursery: 'QS', name: ZHANG[0], phone: ZHANG[1], checkIn: '2027-01-03', pickup: '2027-01-08', custodyFrom: '2027-01-16', status: 'awaiting_pickup', pots: [[32, 2.65]] });
add({ id: 'JY27QS0006', nursery: 'QS', name: ZHANG[0], phone: ZHANG[1], checkIn: '2027-01-02', pickup: '2027-01-25', custodyFrom: '2027-02-02', status: 'boarding', pots: [[26, 2.1]], pause: ['2027-01-03', '2027-01-10'] });
add({ id: 'JY26HQ0060', nursery: 'HQ', name: ZHANG[0], phone: ZHANG[1], checkIn: '2026-12-20', pickup: '2027-01-06', custodyFrom: '2027-01-14', status: 'awaiting_pickup', pots: [[30, 2]] });
add({ id: 'JY27QS0007', nursery: 'QS', name: '王芳', phone: '13600001111', checkIn: '2027-01-04', pickup: '2027-01-08', custodyFrom: '2027-01-16', status: 'awaiting_pickup', pots: [[25, 2]] });
add({ id: 'JY26QS0130', nursery: 'QS', name: null, phone: null, checkIn: '2026-12-26', pickup: '2027-01-07', custodyFrom: '2027-01-15', status: 'awaiting_pickup', pots: [[28, 2.3]] });
const TJ_ID = 'HJ27QS001';

// HQ 苗圃 2026年12月：单号连续，没有断号
S('JY26HQ0051', 'HQ', [[30, 2]], 10, 0, '2026-12-03', { name: '钱进', phone: '13512345670' });
S('JY26HQ0052', 'HQ', [[41, 2.5]], 12, 0, '2026-12-07', { name: '孔明', phone: '13612345671' });
S('JY26HQ0053', 'HQ', [[22, 1.5], [22, 1.5]], 7, 0, '2026-12-11', { name: '曹阳', phone: '13712345672' });
S('JY26HQ0054', 'HQ', [[28, 2.25]], 9, 0, '2026-12-16', { name: '严冰', phone: '13812345673' });
S('JY26HQ0055', 'HQ', [[33, 3]], 14, 3, '2026-12-22', { name: '华章', phone: '13912345674' });
S('JY26HQ0056', 'HQ', [[26, 1.8]], 2, 0, '2026-12-29', { name: '金鑫', phone: '13512345675' });

// QS 苗圃 2026年11月：单子很多（JY26QS0270～0400 按固定规则生成）
(function genNov() {
  let seed = 20261101;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const prices = [1.5, 1.8, 2, 2.2, 2.35, 2.5, 2.8, 3, 3.2, 1.65];
  for (let k = 270; k <= 400; k++) {
    const id = 'JY26QS' + String(k).padStart(4, '0');
    const r = rnd();
    const pots = []; const np = 1 + Math.floor(rnd() * 3);
    for (let j = 0; j < np; j++) pots.push([18 + Math.floor(rnd() * 30), prices[Math.floor(rnd() * prices.length)]]);
    if (k % 23 === 0) { add({ id, nursery: 'QS', checkIn: '2026-10-28', pickup: '2026-11-10', status: 'voided', voided: { on: '2026-11-' + String(3 + (k % 20)).padStart(2, '0'), by: '周敏', reason: '客户取消' } }); continue; }
    if (k % 31 === 0) { add({ id, nursery: 'QS', checkIn: '2026-10-20', pickup: '2026-11-03', status: 'pending_disposal' }); continue; }
    if (k % 37 === 0) { S(id, 'QS', pots, 12, 0, '2026-10-' + String(20 + (k % 10)).padStart(2, '0')); continue; }
    if (k === 369) { S(id, 'QS', [[44, 2.5], [30, 2]], 30, 12, '2026-12-08', { paused: 6, name: '周海', phone: '13713571357' }); continue; } // 寄养很久、12月才结算的老号
    const day = 1 + Math.floor(rnd() * 30);
    const n = r < 0.06 ? 1 : 3 + Math.floor(rnd() * 30);
    const s = r > 0.85 ? 1 + Math.floor(rnd() * 10) : 0;
    const paused = r > 0.4 && r < 0.5 ? 2 + Math.floor(rnd() * 8) : 0;
    S(id, 'QS', pots, n, s, '2026-11-' + String(day).padStart(2, '0'), { paused });
  }
})();

// 一起结账（原型里“确认”过之后）：把张丽华三张单按 1月8日出园加进来
function togetherCalc(o, out) {
  const days = dn(out) - dn(o.checkIn);
  const s = Math.max(0, dn(out) - dn(o.custodyFrom) + 1);
  return calc({ pots: o.pots, n: days - s, s, paused: 0 });
}
if (TJ) {
  for (const id of TJ.ids) {
    const o = ORDERS.get(id); if (!o || !o.pots || o.settle) continue;
    const c = togetherCalc(o, TJ.date);
    o.status = 'closed';
    o.settle = { pots: o.pots, n: c.n, s: c.s, paused: 0, out: TJ.date, done: TODAY, by: ME.role === 'supervisor' ? ME.name : '林晓', hj: TJ_ID };
  }
}

/* ---------- 读取：按数据时点 AT 看 ---------- */
function settledAt(o) { return o && o.settle && o.settle.done <= AT ? o.settle : null; }
function statusAt(o) { if (o.settle && !settledAt(o)) return o.before || 'custody'; return o.status; }
function hjMembers(hj) { return [...ORDERS.values()].filter((o) => settledAt(o) && o.settle.hj === hj).sort((a, b) => (a.id < b.id ? -1 : 1)); }
function nurseries() { return [...new Set([...ORDERS.values()].map((o) => o.nursery))].sort(); }
function ymOf(s) { return s.slice(0, 7); }
function prevYm(ym) { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; }
const FIRST_YM = '2026-01';
function monthOptions() { const out = []; let ym = ymOf(TODAY); while (ym >= FIRST_YM) { out.push(ym); ym = prevYm(ym); } return out; }

/* ---------- 对账单 ---------- */
const FORMAL = /^JY\d{2}[A-Z0-9]+\d{4}$/;
function chainTail(o) { let t = o; while (t.renewedTo && ORDERS.get(t.renewedTo)) t = ORDERS.get(t.renewedTo); return t; }
function gapInfo(id) {
  const o = ORDERS.get(id);
  if (!o) {
    if (MOVED.has(id)) { const n = ORDERS.get(MOVED.get(id)); return { kind: 'moved', text: `转苗圃，已换成新号 <a href="${url('detail.html', { id: n.id })}" class="mono">${n.id}</a>（${n.nursery}）` }; }
    return { kind: 'none', text: '号已用掉，没有对应的寄养单' };
  }
  const link = (x) => `<a href="${url('detail.html', { id: x })}" class="mono">${x}</a>`;
  if (o.voided) return { kind: 'void', text: `${fd(o.voided.on)} ${o.voided.by}作废` + (o.renewedFrom ? `；这是 ${link(o.renewedFrom)} 的续寄单，原单按续寄日结算` : '') };
  const st = settledAt(o);
  if (st) return { kind: 'other', text: `在 ${fym(ymOf(st.out))}结算（出园日 ${fd(st.out)}）` };
  if (o.renewedTo) {
    const t = chainTail(o); const ts = settledAt(t);
    if (ts) return { kind: 'merged', text: `续寄后并入 ${link(t.id)} 结算` + (ymOf(ts.out) !== CUR_YM ? `（${fym(ymOf(ts.out))}）` : '') };
    return { kind: 'open', text: `已续寄到 ${link(t.id)}，整条续寄链还没结算` };
  }
  return { kind: 'open', text: `还没结算 · 当前状态：${STATUS_LABEL[statusAt(o)]}` };
}
let CUR_YM = '';
function buildStatement(nursery, ym) {
  CUR_YM = ym;
  const rows = [...ORDERS.values()].filter((o) => o.nursery === nursery && settledAt(o) && ymOf(o.settle.out) === ym)
    .map((o) => ({ o, c: calc(o.settle) }));
  const formal = rows.filter((r) => !r.o.legacy && FORMAL.test(r.o.id));
  const legacy = rows.filter((r) => !formal.includes(r)).sort((a, b) => (a.o.id < b.o.id ? -1 : 1));
  const byPrefix = new Map();
  for (const r of formal) { const p = r.o.id.slice(0, -4); if (!byPrefix.has(p)) byPrefix.set(p, []); byPrefix.get(p).push(r); }
  const groups = [...byPrefix.keys()].sort().map((prefix) => {
    const list = byPrefix.get(prefix); const map = new Map(list.map((r) => [Number(r.o.id.slice(-4)), r]));
    const nums = [...map.keys()]; const min = Math.min(...nums); const max = Math.max(...nums);
    const items = [];
    for (let k = min; k <= max; k++) {
      if (map.has(k)) items.push({ type: 'row', ...map.get(k) });
      else { const id = prefix + String(k).padStart(4, '0'); items.push({ type: 'gap', id, info: gapInfo(id) }); }
    }
    const gaps = items.filter((x) => x.type === 'gap');
    return { prefix, min, max, items, count: list.length, gaps: gaps.length, voids: gaps.filter((g) => g.info.kind === 'void').length };
  });
  const tot = { base: 0, big: 0, sur: 0, fill: 0, round: 0, total: 0, paused: 0 };
  for (const r of rows) for (const k of Object.keys(tot)) tot[k] += r.c[k];
  const hjs = [...new Set(rows.map((r) => r.o.settle.hj).filter(Boolean))].sort();
  return {
    nursery, ym, rows, groups, legacy, tot, hjs,
    gapCount: groups.reduce((a, g) => a + g.gaps, 0), voidCount: groups.reduce((a, g) => a + g.voids, 0),
    hjOrders: rows.filter((r) => r.o.settle.hj).length,
  };
}
// 一行的“说明”
function rowNote(o) {
  const st = o.settle; const out = [];
  const link = (x) => `<a href="${url('detail.html', { id: x })}" class="mono">${x}</a>`;
  if (st.chain) out.push(`续寄链 ${st.chain.map(link).join(' → ')}，整条链合并结算一次`);
  if (st.viaVoid) out.push(`续寄单 ${link(st.viaVoid)} 已作废，按续寄日 ${fmd(st.out)}出园结算`);
  if (st.hj) {
    const m = hjMembers(st.hj); const others = m.filter((x) => x.id !== o.id);
    const sum = m.reduce((a, x) => a + calc(x.settle).total, 0);
    out.push(`与 ${others.map((x) => link(x.id)).join('、')} 一起结账，${m.length} 张合计 ${yuan(sum)}`);
  }
  if (ymOf(st.done) !== ymOf(st.out)) out.push(`<span class="tag late">补登 · ${fmd(st.done)}办理</span>${tbd('R8')}`);
  return out.join('<br>');
}
// 文字版（导出用）
function rowNoteText(o) { const d = document.createElement('div'); d.innerHTML = rowNote(o).replace(/<br>/g, '；'); d.querySelectorAll('.tbd').forEach((x) => x.remove()); return d.textContent; }
function gapText(info) { const d = document.createElement('div'); d.innerHTML = info.text; return d.textContent; }
function fileName(nursery, ym) { const [y, m] = ym.split('-'); return `对账单-${nursery}-${y}年${Number(m)}月.xlsx`; }
// 当前账号能看哪个苗圃：返回 { ok, reason }
function statementAccess(nursery) {
  if (ME.role === 'frontdesk') return { ok: false, kind: 'role' };
  if (ME.role === 'finance') return { ok: true };
  if (!ME.nursery) return { ok: false, kind: 'nonursery' };
  if (nursery && nursery !== ME.nursery) return { ok: false, kind: 'other' };
  return { ok: true };
}
function deniedHtml(kind, what) {
  const t = kind === 'role' ? `只有财务和主管能${what}对账单`
    : kind === 'nonursery' ? '你的账号还没有设置所属苗圃，暂时看不到对账单'
      : `你只能${what}所属苗圃 ${ME.nursery} 的对账单`;
  const d = kind === 'role' ? '前台账号没有对账单。' : kind === 'nonursery' ? '请联系管理员在账号配置里为你设置所属苗圃。' : '其他苗圃的单子和金额不显示。';
  const back = kind === 'other' ? `<a class="btn primary" href="${url('statement.html', { nursery: ME.nursery })}">查看 ${ME.nursery} 的对账单</a>` : `<a class="btn" href="${url('list.html')}">← 返回寄养单列表</a>`;
  return `<div class="card denied"><div class="icon" aria-hidden="true">🔒</div><h1>${t}</h1><p class="muted">${d}</p><p>${back}</p><p class="small muted">${tbd('R13')}</p></div>`;
}
