// 007 交接凭条：领域函数与下载文件的单元测试（编码计划 8.1）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedActions, isAllowed } from '../../src/domain/rules.mjs';
import {
  RECEIPT_ROLES, receiptBlock, receiptEntry, receiptFileName, receiptView,
} from '../../src/domain/receipt.mjs';
import { receiptFileHtml } from '../../src/server/receipt-api.mjs';

const OPEN = ['boarding', 'awaiting_pickup', 'custody', 'pending_disposal'];
const ALL = [...OPEN, 'closed', 'voided'];

const CLOSED_OUT = '这张寄养单已结束（已出园），不能生成交接凭条';
const CLOSED_RENEW = '这张寄养单已结束（已续寄），不能生成交接凭条';
const VOIDED = '这张寄养单已作废，不能生成交接凭条';
const ROLE = '只有前台和主管能生成交接凭条';

const order = (over = {}) => ({
  id: 'JY26QS0012', nursery: 'QS', checkIn: '2026-12-20', pickupDate: '2027-01-15', checkedOutOn: null, renewedTo: null,
  customerName: '陈雨桐', customerPhone: '13812345678', openedByFormerId: null, ...over,
});

test('BR-1 可以生成凭条的状态为在养、待取、代管、待处置', () => {
  for (const s of OPEN) assert.equal(isAllowed('receipt', s), true, s);
  assert.equal(isAllowed('receipt', 'closed'), false);
  assert.equal(isAllowed('receipt', 'voided'), false);
});

test('D4 actions 不含任何凭条字段（新增凭条不改变 actions）', () => {
  for (const role of ['frontdesk', 'supervisor', 'finance']) {
    const a = allowedActions(order(), '2026-12-31', role);
    assert.ok(!Object.keys(a).some((k) => /receipt/i.test(k)), role);
  }
});

test('FR-026 receiptBlock：前台、主管在四种可生成状态下可以生成', () => {
  assert.deepEqual(RECEIPT_ROLES, ['frontdesk', 'supervisor']);
  for (const role of RECEIPT_ROLES) for (const s of OPEN) assert.equal(receiptBlock(role, s, order()), null, `${role} ${s}`);
});

test('FR-026 receiptBlock：财务在任何状态下都是角色原因（财务先于状态）', () => {
  for (const s of ALL) assert.deepEqual(receiptBlock('finance', s, order({ checkedOutOn: '2026-12-10' })), { kind: 'role', message: ROLE });
});

test('FR-026 receiptBlock：已出园、已续寄、续寄单作废后的原单、已作废', () => {
  assert.deepEqual(receiptBlock('frontdesk', 'closed', order({ checkedOutOn: '2026-12-10' })), { kind: 'closed', message: CLOSED_OUT });
  assert.deepEqual(receiptBlock('supervisor', 'closed', order({ renewedTo: 'JY26QS0015' })), { kind: 'closed', message: CLOSED_RENEW });
  // D5：续寄单作废后原单按续寄日出园结算，有出园日 → 已出园
  assert.deepEqual(
    receiptBlock('frontdesk', 'closed', order({ renewedTo: 'JY26QS0015', checkedOutOn: '2026-12-15' })),
    { kind: 'closed', message: CLOSED_OUT },
  );
  assert.deepEqual(receiptBlock('frontdesk', 'voided', order()), { kind: 'voided', message: VOIDED });
});

test('FR-003 receiptEntry：六种状态的可否与原因逐字，只看状态', () => {
  for (const s of OPEN) assert.deepEqual(receiptEntry(s), { canGenerate: true, disabledReason: null });
  assert.deepEqual(receiptEntry('closed'), { canGenerate: false, disabledReason: '已结束的寄养单不能生成交接凭条' });
  assert.deepEqual(receiptEntry('voided'), { canGenerate: false, disabledReason: '已作废的寄养单不能生成交接凭条' });
  assert.equal(receiptEntry.length, 1);
});

test('FR-022 文件名为 {单号}_hx.html', () => {
  assert.equal(receiptFileName('JY26QS0001'), 'JY26QS0001_hx.html');
});

const pots = [{ position: 2, diameterCm: '58.5' }, { position: 1, diameterCm: '42' }, { position: 3, diameterCm: '30' }];

test('FR-015、FR-017 receiptView：电话脱敏、盆栽按序号、开凭条日期与办理人', () => {
  const v = receiptView(order(), pots, { name: '林晓' }, '2026-12-31');
  assert.deepEqual(v, {
    id: 'JY26QS0012',
    pickupDate: '2027-01-15',
    checkIn: '2026-12-20',
    nursery: 'QS',
    customer: { name: '陈雨桐', phone: '138****5678' },
    potCount: 3,
    pots: [{ position: 1, diameterCm: '42' }, { position: 2, diameterCm: '58.5' }, { position: 3, diameterCm: '30' }],
    issuedOn: '2026-12-31',
    issuedBy: { name: '林晓' },
  });
  assert.ok(!JSON.stringify(v).includes('13812345678'));
});

test('FR-018 receiptView：没有客户信息时 customer 为 null', () => {
  const v = receiptView(order({ customerName: null, customerPhone: null }), pots, { name: '林晓' }, '2026-12-31');
  assert.equal(v.customer, null);
});

const many = Array.from({ length: 18 }, (_, i) => ({ position: i + 1, diameterCm: String(60 - i) }));

test('FR-010～FR-016、FR-019 receiptFileHtml：两部分、虚线、加框约定取回日、开凭条日期与办理人、中文日期', () => {
  const html = receiptFileHtml(receiptView(order(), pots, { name: '林晓' }, '2026-12-02'));
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.equal(html.split('寄养交接单</p>').length - 1, 2);
  assert.ok(html.includes('留存联 · 苗圃留存'));
  assert.ok(html.includes('>客户联<'));
  assert.ok(html.includes('✂ 沿虚线撕开 · 上联苗圃留存，下联交客户'));
  assert.ok(html.includes('<div class="due"><span class="k">约定取回日</span><span class="v">2027年1月15日</span></div>'));
  assert.ok(html.includes('<dt>开凭条日期</dt><dd>2026年12月2日</dd>'));
  assert.ok(html.includes('<dt>办理人</dt><dd>林晓</dd>'));
  assert.ok(html.includes('<dt>进园日</dt><dd>2026年12月20日</dd>'));
  assert.ok(html.includes('<title>寄养交接单 JY26QS0012</title>'));
  assert.ok(html.includes('aria-label="交接凭条"') && html.includes('aria-label="留存联"') && html.includes('aria-label="客户联"'));
  assert.ok(html.includes('role="separator"'));
  assert.ok(html.includes('138****5678') && !html.includes('13812345678'));
  // 留存联在客户联之前；留存联不含客户信息
  const keep = html.slice(html.indexOf('aria-label="留存联"'), html.indexOf('role="separator"'));
  assert.ok(!keep.includes('陈雨桐') && !keep.includes('138****5678') && !keep.includes('约定取回日'));
  assert.ok(html.indexOf('aria-label="留存联"') < html.indexOf('aria-label="客户联"'));
});

test('FR-016 AC-110 receiptFileHtml：18 盆全部列出，上下两部分相同', () => {
  const html = receiptFileHtml(receiptView(order(), many, { name: '林晓' }, '2026-12-31'));
  for (let i = 1; i <= 18; i += 1) assert.equal(html.split(`<span>${i}号 ${61 - i}</span>`).length - 1, 2, `${i}号`);
  assert.equal(html.split('<dd>18 盆</dd>').length - 1, 2);
});

test('FR-018 receiptFileHtml：没有客户信息时两项印“未登记”', () => {
  const html = receiptFileHtml(receiptView(order({ customerName: null, customerPhone: null }), pots, { name: '林晓' }, '2026-12-31'));
  assert.ok(html.includes('<dt>客户姓名</dt><dd><span class="none">未登记</span></dd>'));
  assert.ok(html.includes('<dt>客户电话</dt><dd><span class="none">未登记</span></dd>'));
});

test('S-4 receiptFileHtml：文字转义，没有脚本与外部引用', () => {
  const html = receiptFileHtml(receiptView(order({ customerName: '<script>alert(1)</script>&"\'' }), pots, { name: '<b>x</b>' }, '2026-12-31'));
  assert.ok(!html.includes('<script'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;&amp;&quot;&#39;'));
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'));
  assert.ok(!/\s(src|href)=/i.test(html));
  assert.ok(html.includes("default-src 'none'"));
});

test('FR-021 receiptFileHtml：内嵌样式按 76 毫米纸宽、3 毫米页边距', () => {
  const html = receiptFileHtml(receiptView(order(), pots, { name: '林晓' }, '2026-12-31'));
  assert.ok(html.includes('@page { size: 76mm 297mm; margin: 3mm; }'));
  assert.ok(html.includes('width: 76mm'));
  assert.ok(html.includes('width: 70mm'));
});
