// 盆栽寄养 · 第 007 次交付（寄养单交接凭条）的界面原型公用脚本。
// 数据全部写死在本文件里，不连后端；账号放在网址参数 as 里（front 前台 / sup 主管 / fin 财务）。
// 原型里的“今天”固定为 2026年12月31日。凭条的内容由 receiptHtml() 生成，下载的样例文件也用它生成（见 dl/ 目录）。
'use strict';

/* ---------- 日期（组织决策：Intl.DateTimeFormat，zh-CN） ---------- */
const TODAY = '2026-12-31';
const FMT_FULL = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
function fd(s) { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return FMT_FULL.format(new Date(Date.UTC(y, m - 1, d))); }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ---------- 账号 ---------- */
const ACCOUNTS = {
  front: { key: 'front', name: '林晓', role: 'frontdesk', roleLabel: '前台' },
  sup: { key: 'sup', name: '周敏', role: 'supervisor', roleLabel: '主管' },
  fin: { key: 'fin', name: '王静', role: 'finance', roleLabel: '财务' },
};

/* ---------- 原型里出现、意图没有的规则（待定） ---------- */
const RULES = {
  R1: '生成入口：详情页页头按钮“生成交接凭条”，与“登记出园”等办理按钮放在一起；已结束、已作废的单子按钮灰掉，旁边写“已结束的寄养单不能生成交接凭条”或“已作废的寄养单不能生成交接凭条”（不是整个隐藏）；财务不显示这个按钮',
  R2: '凭条的打开方式：在当前标签页打开单独的凭条页（地址 /orders/{单号}/receipt），页上有“← 返回 {单号}”“打印”“下载”，右侧是按 76 毫米纸宽显示的凭条；打印、下载都在这一页上做',
  R3: '上下两部分的分隔：留存联与客户联之间印一条虚线，线上写“✂ 沿虚线撕开 · 上联苗圃留存，下联交客户”；两部分连续打印在同一张纸上',
  R4: '两部分的抬头：上半部分写“寄养交接单”加“留存联 · 苗圃留存”；下半部分写“寄养交接单”加“客户联”',
  R5: '盆径的印法：按盆的顺序逐盆列出“1号 42”，单位“厘米”写在“盆径”后面一次，每行 4 盆；盆多时全部列出，不省略、不合并；上下两部分印法相同',
  R6: '客户联的排列：寄养单号与约定取回日放在最上方并加大（约定取回日加框）；下面依次是苗圃、客户姓名、客户电话、进园日、盆数、盆径；最下方一行印开凭条日期与办理人',
  R7: '客户联上不印其他说明文字（如“取回盆栽时请出示本联”），只印第 4 项列出的内容',
  R8: '不能生成时直接打开凭条地址或下载地址看到的页面：已结束写“这张寄养单已结束（已出园 / 已续寄），不能生成交接凭条”，已作废写“这张寄养单已作废，不能生成交接凭条”，财务写“只有前台和主管能生成交接凭条”；都带“← 返回 {单号}”，不出现凭条内容，也不下载文件',
};
function tbd(id) { return `<span class="tbd" title="待定 ${id}：${esc(RULES[id])}">待定 ${id}</span>`; }

/* ---------- 寄养单（写死） ---------- */
// status：boarding 在养 / awaiting_pickup 待取 / custody 代管 / pending_disposal 待处置 / closed 已结束 / voided 已作废
const STATUS_LABEL = { boarding: '在养', awaiting_pickup: '待取', custody: '代管', pending_disposal: '待处置', closed: '已结束', voided: '已作废' };
const p = (...cm) => cm.map((c) => ({ cm: c }));
const ORDERS = [
  { id: 'JY26QS0012', formalId: true, nursery: 'QS', orderDate: '2026-12-20', inDate: '2026-12-20', due: '2027-01-15', status: 'boarding', statusNote: '在养，约定取回日 2027年1月15日',
    customer: { name: '陈雨桐', phone: '13812345678' }, pots: p(42, 30, 28) },
  { id: 'JY26QS0008', formalId: true, nursery: 'QS', orderDate: '2026-12-01', inDate: '2026-12-02', due: '2026-12-30', status: 'awaiting_pickup', statusNote: '待取第 2 天，2027年1月7日起为代管',
    customer: { name: '刘建国', phone: '13998765432' }, pots: p(36) },
  { id: 'JY26HQ0005', formalId: true, nursery: 'HQ', orderDate: '2026-11-15', inDate: '2026-11-16', due: '2026-12-18', status: 'custody', statusNote: '代管第 6 个养护日（2026年12月26日起）',
    customer: { name: '赵敏', phone: '15000001111' }, pots: p(25, 25) },
  { id: 'JY26QS0003', formalId: true, nursery: 'QS', orderDate: '2026-09-01', inDate: '2026-09-02', due: '2026-10-08', status: 'pending_disposal', statusNote: '2026年12月20日转待处置',
    customer: { name: '孙浩然', phone: '18611112222' }, pots: p(55, 48, 30, 22) },
  { id: 'JY26QS0014', formalId: true, nursery: 'QS', orderDate: '2026-12-05', inDate: '2026-12-06', due: '2026-12-31', status: 'awaiting_pickup', statusNote: '待取第 1 天，2027年1月8日起为代管',
    customer: { name: '上官明月·青松园艺工作室（代收人：欧阳慧琳）', phone: '17712349876' },
    pots: p(60, 58.5, 52, 48, 45, 42, 40, 38, 36, 35, 33, 32.5, 30, 28, 26, 24, 22, 20) },
  { id: 'JY26HQ0011', formalId: true, nursery: 'HQ', orderDate: '2026-12-10', inDate: '2026-12-10', due: '2027-01-20', status: 'boarding', statusNote: '在养，约定取回日 2027年1月20日',
    oldId: 'JY26QS0010', fromNursery: 'QS', customer: { name: '吴佳怡', phone: '13600002468' }, pots: p(32, 18) },
  { id: 'QS-1107', formalId: false, nursery: 'QS', orderDate: '2026-11-07', inDate: '2026-11-07', due: '2027-02-10', status: 'boarding', statusNote: '在养，约定取回日 2027年2月10日',
    customer: null, pots: p(40) },
  { id: 'JY26QS0015', formalId: true, nursery: 'QS', orderDate: '2026-12-15', inDate: '2026-12-15', due: '2027-01-31', status: 'boarding', statusNote: '在养，约定取回日 2027年1月31日',
    renewedFrom: 'JY26QS0006', customer: { name: '郑小雨', phone: '13511113333' }, pots: p(30, 30) },
  { id: 'JY26QS0006', formalId: true, nursery: 'QS', orderDate: '2026-11-01', inDate: '2026-11-01', due: '2026-12-15', status: 'closed', closedHow: '已续寄', statusNote: '2026年12月15日续寄到 JY26QS0015',
    renewedTo: 'JY26QS0015', customer: { name: '郑小雨', phone: '13511113333' }, pots: p(30, 30) },
  { id: 'JY26QS0001', formalId: true, nursery: 'QS', orderDate: '2026-10-10', inDate: '2026-10-10', due: '2026-12-05', status: 'closed', closedHow: '已出园', outDate: '2026-12-10', statusNote: '2026年12月10日出园',
    customer: { name: '王丽', phone: '13700009999' }, pots: p(44, 26) },
  { id: 'JY26HQ0009', formalId: true, nursery: 'HQ', orderDate: '2026-12-08', inDate: '2026-12-08', due: '2027-01-08', status: 'voided', statusNote: '2026年12月9日作废',
    voided: { date: '2026-12-09', by: '周敏', reason: '客户当天改为不寄养，盆栽已带回。' }, customer: { name: '何静', phone: '13355557777' }, pots: p(38) },
];
function findOrder(id) {
  const o = ORDERS.find((x) => x.id === id);
  if (o) return { order: o, byOldId: false };
  const m = ORDERS.find((x) => x.oldId === id);
  return m ? { order: m, byOldId: true } : { order: null, byOldId: false };
}
const CAN_RECEIPT = ['boarding', 'awaiting_pickup', 'custody', 'pending_disposal'];
// 不能生成凭条的原因；null 表示可以生成
function receiptBlock(o, me) {
  if (me.role === 'finance') return '只有前台和主管能生成交接凭条';
  if (o.status === 'closed') return `这张寄养单已结束（${o.closedHow}），不能生成交接凭条`;
  if (o.status === 'voided') return '这张寄养单已作废，不能生成交接凭条';
  return null;
}

/* ---------- 显示 ---------- */
function phone344(s) { return `${s.slice(0, 3)} ${s.slice(3, 7)} ${s.slice(7)}`; }
// 凭条与下载文件上的客户电话：只留前 3 位和后 4 位（组织约定、意图范围第 6 项）
function maskPhone(s) { return `${s.slice(0, 3)}****${s.slice(-4)}`; }
function badge(st) { return `<span class="st st-${st}">${STATUS_LABEL[st]}</span>`; }

/* ---------- 凭条 ---------- */
// withTbd：屏幕上的原型画面带“待定”标记；下载的样例文件不带
function receiptHtml(o, me, withTbd) {
  const T = (id) => (withTbd ? tbd(id) : '');
  const pots = `<div class="pots">${o.pots.map((x, i) => `<span>${i + 1}号 ${x.cm}</span>`).join('')}</div>`;
  const cust = o.customer;
  const none = '<span class="none">未登记</span>';
  return `<div class="rcpt" aria-label="交接凭条">
  <section class="part keep" aria-label="留存联">
    <p class="t">寄养交接单</p>
    <p class="sub">留存联 · 苗圃留存${T('R4')}</p>
    <p class="no">${esc(o.id)}</p>
    <dl>
      <dt>盆数</dt><dd>${o.pots.length} 盆</dd>
      <dt>盆径<br>（厘米）</dt><dd>${pots}${T('R5')}</dd>
    </dl>
  </section>
  <div class="cut" role="separator"><span>✂ 沿虚线撕开 · 上联苗圃留存，下联交客户</span></div>${withTbd ? `<div style="text-align:center">${T('R3')}</div>` : ''}
  <section class="part give" aria-label="客户联">
    <p class="t">寄养交接单</p>
    <p class="sub">客户联${T('R4')}</p>
    <p class="no">${esc(o.id)}</p>
    <div class="due"><span class="k">约定取回日</span><span class="v">${fd(o.due)}</span></div>${T('R6')}
    <dl>
      <dt>苗圃</dt><dd>${esc(o.nursery)}</dd>
      <dt>客户姓名</dt><dd>${cust ? esc(cust.name) : none}</dd>
      <dt>客户电话</dt><dd>${cust ? maskPhone(cust.phone) : none}</dd>
      <dt>进园日</dt><dd>${fd(o.inDate)}</dd>
      <dt>盆数</dt><dd>${o.pots.length} 盆</dd>
      <dt>盆径<br>（厘米）</dt><dd>${pots}</dd>
    </dl>
    <dl class="foot">
      <dt>开凭条日期</dt><dd>${fd(TODAY)}</dd>
      <dt>办理人</dt><dd>${esc(me.name)}</dd>
    </dl>${T('R7')}
  </section>
</div>`;
}

if (typeof module !== 'undefined') module.exports = { ORDERS, ACCOUNTS, CAN_RECEIPT, receiptHtml, fd, TODAY };
