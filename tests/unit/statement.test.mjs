// 月度对账单的领域规则（005 编码计划 10.1）：拆分、分组排序、断号、说明、汇总与合计
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle } from '../../src/domain/billing.mjs';
import * as D from '../../src/domain/decimal.mjs';
import {
  breakdown, breakdownValues, buildStatement, classifyGap, gapCandidates, gapText, groupTitle, legacyTitle, rowNoteLines,
} from '../../src/domain/statement.mjs';
import { SCENARIOS } from './fixtures/settle-scenarios.mjs';

const pots = (...list) => list.map(([diameterCm, dailyPrice], i) => ({ position: i + 1, diameterCm: String(diameterCm), dailyPrice: String(dailyPrice) }));
const order = (id, checkIn, pickupDate, potList, over = {}) => ({ id, checkIn, pickupDate, transferredOn: null, renewedOn: null, pots: potList, ...over });
const one = (potList, checkIn, pickupDate, out, over) => settle([order('A', checkIn, pickupDate, potList, over)], out);

const fiveSum = (b) => D.format(D.sum(['care', 'large', 'surcharge', 'minimum', 'rounding'].map((k) => D.parseSigned(b[k]))));

test('005 AC4 sub：结果可以为负', () => {
  assert.equal(D.format(D.sub(D.parseDecimal('12.3'), D.parseDecimal('12.34'))), '-0.04');
  assert.equal(D.format(D.sub(D.parseDecimal('1'), D.parseDecimal('1'))), '0');
  assert.equal(D.format(D.parseSigned('-0.05')), '-0.05');
});

test('005 AC4 普通盆：只有普通养护费', () => {
  const b = breakdown(one(pots([30, '4.50']), '2026-12-01', '2026-12-10', '2026-12-04'));
  assert.deepEqual(b, { care: '13.5', large: '0', surcharge: '0', minimum: '0', rounding: '0', total: '13.5', pausedDays: 0 });
});

test('005 AC4 大盆：多出原价的 0.5 倍', () => {
  const b = breakdown(one(pots([40, 4.5], [39, 4.5]), '2026-12-01', '2026-12-15', '2026-12-11'));
  assert.deepEqual(b, { care: '90', large: '22.5', surcharge: '0', minimum: '0', rounding: '0', total: '112.5', pausedDays: 0 });
});

test('005 AC4 保底补足：补足天数 × 原价 × 大盆倍率，不翻倍', () => {
  // 1 个养护日，补 2 天
  const b = breakdown(one(pots([30, 4.5], [40, 3]), '2026-12-01', '2026-12-05', '2026-12-02'));
  assert.deepEqual(b, { care: '7.5', large: '1.5', surcharge: '0', minimum: '18', rounding: '0', total: '27.0', pausedDays: 0 });
  // 当天出园：0 个养护日，补 3 天
  const z = breakdown(one(pots([30, 4]), '2026-12-01', '2026-12-05', '2026-12-01'));
  assert.deepEqual([z.care, z.minimum, z.total], ['0', '12', '12.0']);
  // 2 个养护日，补 1 天
  const t = breakdown(one(pots([30, 4]), '2026-12-01', '2026-12-05', '2026-12-03'));
  assert.deepEqual([t.care, t.minimum, t.total], ['8', '4', '12.0']);
});

test('005 AC4 取整：为负、为正、为 0', () => {
  const neg = breakdown(one(pots([30, '3.085']), '2026-12-01', '2026-12-08', '2026-12-05'));
  assert.deepEqual([neg.care, neg.rounding, neg.total], ['12.34', '-0.04', '12.3']);
  const pos = breakdown(one(pots([30, '3.0125']), '2026-12-01', '2026-12-08', '2026-12-05'));
  assert.deepEqual([pos.care, pos.rounding, pos.total], ['12.05', '0.05', '12.1']);
});

test('005 AC4 代管加价：加价的日子在含大盆倍率的日单价上再加一倍', () => {
  const s = one(pots([30, 4], [40, 4]), '2026-12-01', '2026-12-10', '2026-12-20');
  const b = breakdownValues(s);
  const S = s.pots[0].surchargedDays;
  assert.ok(S > 0);
  const days = s.totalCareDays;
  assert.equal(D.format(b.care), D.format(D.mulInt(D.fromInt(8), days)));
  assert.equal(D.format(b.large), D.format(D.mulInt(D.fromInt(2), days)));
  assert.equal(D.format(b.surcharge), D.format(D.mulInt(D.parseDecimal('10'), S)));
  assert.equal(fiveSum(breakdown(s)), D.format(D.parseDecimal(s.total)));
});

test('005 AC4 参展暂停扣掉的天数取快照；没有这个字段的旧快照按 0', () => {
  const s = settle([order('A', '2027-02-01', '2027-03-01', pots([30, 4]), { pauses: [{ id: 1, start: '2027-02-10', end: '2027-02-13', cancelled: null }] })], '2027-02-20');
  assert.equal(breakdown(s).pausedDays, 4);
  const { pausedDays: _, ...old } = s;
  assert.equal(breakdown(old).pausedDays, 0);
});

test('005 AC4 全部原口径场景：五项和 = 应收，前四项和 = 未取整合计', () => {
  for (const sc of SCENARIOS) {
    const s = settle(sc.chain, sc.checkOut);
    const v = breakdownValues(s);
    assert.equal(fiveSum(breakdown(s)), D.format(D.parseDecimal(s.total)), sc.name);
    assert.equal(D.format(D.sum([v.care, v.large, v.surcharge, v.minimum])), s.unroundedTotal, sc.name);
  }
  // 新口径（2027-03-01 起）同样成立
  const n = settle([order('A', '2027-03-01', '2027-03-05', pots([36, '3.3']))], '2027-03-20');
  assert.equal(fiveSum(breakdown(n)), D.format(D.parseDecimal(n.total)));
});

/* ---------- 分组、排序、断号 ---------- */

const SNAP = one(pots([30, 4]), '2026-12-01', '2026-12-10', '2026-12-04'); // 12.0
const row = (id, over = {}) => ({ id, formalId: true, checkOutDate: '2026-12-04', settlement: SNAP, recordedOn: '2026-12-04', jointId: null, ...over });

test('005 AC5 两个年份的前缀各成一组，组按前缀排序，组内按流水；旧单号最后按码点序', () => {
  const st = buildStatement({
    month: '2026-12',
    rows: [row('JY26QS0010'), row('JY27QS0001'), row('JY26QS0009'), row('b-1', { formalId: false }), row('A-2', { formalId: false })],
  });
  assert.deepEqual(st.groups.map((g) => g.kind), ['formal', 'formal', 'legacy']);
  assert.deepEqual(st.groups[0].items.map((x) => x.id), ['JY26QS0009', 'JY26QS0010']);
  assert.deepEqual(st.groups[1].items.map((x) => x.id), ['JY27QS0001']);
  assert.deepEqual(st.groups[2].items.map((x) => x.id), ['A-2', 'b-1']);
  assert.equal(groupTitle(st.groups[0]), 'JY26QS 组 · JY26QS0009～JY26QS0010 · 结算 2 张 · 单号连续，没有断号');
  assert.equal(legacyTitle(st.groups[2]), '旧单号 · 正式单号启用前的单子，不参与断号判断 · 2 张');
  assert.deepEqual([st.summary.count, st.summary.legacyCount, st.summary.gapCount], [5, 2, 0]);
});

test('005 AC6 最小与最大之间缺的号逐个列出，插在对应位置；没有缺号时没有断号行', () => {
  const rows = [row('JY26QS0001'), row('JY26QS0004'), row('JY26QS0006')];
  assert.deepEqual(gapCandidates(rows), ['JY26QS0002', 'JY26QS0003', 'JY26QS0005']);
  const st = buildStatement({ month: '2026-12', rows });
  assert.deepEqual(st.groups[0].items.map((x) => `${x.type}:${x.id}`), [
    'row:JY26QS0001', 'gap:JY26QS0002', 'gap:JY26QS0003', 'row:JY26QS0004', 'gap:JY26QS0005', 'row:JY26QS0006',
  ]);
  assert.deepEqual(st.groups[0].items.filter((x) => x.type === 'gap').map((x) => x.kind), ['unused', 'unused', 'unused']);
  assert.equal(groupTitle(st.groups[0]), 'JY26QS 组 · JY26QS0001～JY26QS0006 · 结算 3 张 · 断号 3 个（作废 0 个）');
  assert.deepEqual(gapCandidates([row('JY26QS0001'), row('JY26QS0002')]), []);
  // 旧单号不参与断号判断
  assert.deepEqual(gapCandidates([row('JY26QS0001', { formalId: false }), row('JY26QS0005', { formalId: false })]), []);
});

test('005 AC6 断号说明的七种情况与原文', () => {
  const o = (over) => ({
    id: 'X', voidedOn: null, voidedByName: null, renewedFrom: null, checkedOutOn: null, renewedTo: null, status: 'boarding', statusLabel: '在养', after: [], ...over,
  });
  const cases = [
    [{ order: o({ id: 'G1', voidedOn: '2026-12-03', voidedByName: '王主管' }) }, 'voided', 'G1', '12月3日 王主管作废'],
    [{ order: o({ id: 'G2', voidedOn: '2026-12-03', voidedByName: '王主管', renewedFrom: 'JY26QS0001' }) }, 'voided', 'G2',
      '12月3日 王主管作废；这是 JY26QS0001 的续寄单，原单按续寄日结算'],
    [{ order: o({ id: 'G3', checkedOutOn: '2026-11-28' }) }, 'other_month', 'G3', '在 2026年11月结算（出园日 11月28日）'],
    [{ order: o({ id: 'G4', renewedTo: 'T1', after: [{ id: 'T1', checkedOutOn: '2026-12-20' }] }) }, 'merged', 'G4', '续寄后并入 T1 结算'],
    [{ order: o({ id: 'G5', renewedTo: 'T1', after: [{ id: 'T1', checkedOutOn: null }, { id: 'T2', checkedOutOn: '2027-01-05' }] }) }, 'merged', 'G5',
      '续寄后并入 T2 结算（2027年1月）'],
    [{ order: o({ id: 'G6', renewedTo: 'T1', status: 'closed', statusLabel: '已结束', after: [{ id: 'T1', checkedOutOn: null }, { id: 'T2', checkedOutOn: null }] }) },
      'unsettled', 'G6', '已续寄到 T2，整条续寄链还没结算'],
    [{ order: o({ id: 'G7', status: 'custody', statusLabel: '代管' }) }, 'unsettled', 'G7', '还没结算 · 当前状态：代管'],
    [{ order: null, moved: { newId: 'JY26HQ0003', nursery: 'HQ' } }, 'moved', 'JY26HQ0003', '转苗圃，已换成新号 JY26HQ0003（HQ）'],
    [undefined, 'unused', null, '号已用掉，没有对应的寄养单'],
  ];
  for (const [fact, kind, orderId, text] of cases) {
    const g = classifyGap('JY26QS0002', fact, '2026-12');
    assert.deepEqual([g.kind, g.orderId, gapText(g)], [kind, orderId, text]);
  }
});

test('005 AC6 作废的断号计入作废个数；汇总断号与作废', () => {
  const rows = [row('JY26QS0001'), row('JY26QS0004')];
  const gapFacts = new Map([
    ['JY26QS0002', { order: { id: 'JY26QS0002', voidedOn: '2026-12-02', voidedByName: '王主管' } }],
  ]);
  const st = buildStatement({ month: '2026-12', rows, gapFacts });
  assert.deepEqual([st.summary.gapCount, st.summary.voidGapCount], [2, 1]);
  assert.equal(groupTitle(st.groups[0]), 'JY26QS 组 · JY26QS0001～JY26QS0004 · 结算 2 张 · 断号 2 个（作废 1 个）');
});

test('005 AC1 AC2 AC8 说明：续寄链、续寄单作废、一起结账、补登', () => {
  const chain = settle([
    order('JY26QS0001', '2026-12-01', '2026-12-05', pots([30, 4]), { renewedOn: '2026-12-08' }),
    order('JY26QS0002', '2026-12-08', '2026-12-15', pots([30, 4])),
  ], '2026-12-12');
  const voided = settle([order('JY26QS0003', '2026-12-01', '2026-12-05', pots([30, 4]), { renewedOn: '2026-12-07' })], '2026-12-07', { basis: 'renewal_voided' });
  const legacyVoided = { ...voided };
  delete legacyVoided.rules;
  const rows = [
    row('JY26QS0002', { settlement: chain, checkOutDate: '2026-12-12', recordedOn: '2026-12-12' }),
    row('JY26QS0003', { settlement: voided, checkOutDate: '2026-12-07', recordedOn: null, renewedTo: 'JY26QS0004', renewedToVoidedOn: '2027-01-03' }),
    row('JY26QS0005', { jointId: 'HJ26QS001' }),
    row('JY26QS0006', { jointId: 'HJ26QS001', recordedOn: null }),
    row('JY26QS0007', { checkOutDate: '2026-12-30', recordedOn: '2027-01-02' }),
    row('A-OLD', { formalId: false, settlement: legacyVoided, checkOutDate: '2026-12-07', recordedOn: null, renewedTo: 'B-OLD', renewedToVoidedOn: '2026-12-09' }),
  ];
  const jointMembers = new Map([['HJ26QS001', [{ id: 'JY26QS0006', total: '12.0' }, { id: 'JY26QS0005', total: '12.0' }, { id: 'JY26QS0099', total: '7.5' }]]]);
  const st = buildStatement({ month: '2026-12', rows, jointMembers });
  const byId = new Map(st.groups.flatMap((g) => g.items).filter((x) => x.type === 'row').map((r) => [r.id, r]));
  assert.deepEqual(byId.get('JY26QS0002').chain, ['JY26QS0001', 'JY26QS0002']);
  assert.deepEqual(rowNoteLines(byId.get('JY26QS0002')), ['续寄链 JY26QS0001 → JY26QS0002，整条链合并结算一次']);
  assert.deepEqual(byId.get('JY26QS0003').renewalVoided, { id: 'JY26QS0004', date: '2026-12-07' });
  // 续寄单作废的原单：办理日为作废日，跨月标补登
  assert.deepEqual(rowNoteLines(byId.get('JY26QS0003')), ['续寄单 JY26QS0004 已作废，按续寄日 12月7日出园结算', '补登 · 1月3日办理']);
  assert.deepEqual(byId.get('JY26QS0005').joint, { id: 'HJ26QS001', others: ['JY26QS0006', 'JY26QS0099'], count: 3, total: '31.5' });
  assert.deepEqual(rowNoteLines(byId.get('JY26QS0005')), ['与 JY26QS0006、JY26QS0099 一起结账，3 张合计 ¥31.5']);
  assert.deepEqual(rowNoteLines(byId.get('JY26QS0007')), ['补登 · 1月2日办理']);
  // 办理日为空（上线前的结算）不标补登；同月办理不标
  assert.equal(byId.get('JY26QS0006').backfill, null);
  assert.equal(byId.get('JY26QS0005').backfill, null);
  // 没有 rules 的旧快照：按“本单有续寄”判断续寄单作废
  assert.deepEqual(byId.get('A-OLD').renewalVoided, { id: 'B-OLD', date: '2026-12-07' });
  assert.equal(byId.get('A-OLD').backfill, null);
  assert.deepEqual([st.summary.jointCount, st.summary.jointOrderCount], [1, 2]);
  // 单独结账的行没有编号
  assert.equal(byId.get('JY26QS0007').jointId, null);
});

test('005 AC3 FR-025 七列合计；金额列合计之和 = 应收合计', () => {
  const a = one(pots([30, '3.085']), '2026-12-01', '2026-12-08', '2026-12-05'); // 12.3，取整 -0.04
  const b = one(pots([30, 4.5], [40, 3]), '2026-12-01', '2026-12-05', '2026-12-02'); // 27.0
  const c = one(pots([30, '3.0125']), '2026-12-01', '2026-12-08', '2026-12-05'); // 12.1，取整 +0.05
  const st = buildStatement({ month: '2026-12', rows: [row('JY26QS0001', { settlement: a }), row('JY26QS0002', { settlement: b }), row('JY26QS0003', { settlement: c })] });
  assert.deepEqual(st.totals, { care: '31.89', large: '1.5', surcharge: '0', minimum: '18', rounding: '0.01', total: '51.4', pausedDays: 0 });
  assert.equal(st.summary.total, '51.4');
  assert.equal(fiveSum(st.totals), '51.4');
});

test('005 AC13 没有应收行时全为 0，应收 0.0', () => {
  const st = buildStatement({ month: '2026-12', rows: [] });
  assert.deepEqual(st.groups, []);
  assert.deepEqual(st.totals, { care: '0', large: '0', surcharge: '0', minimum: '0', rounding: '0', total: '0.0', pausedDays: 0 });
  assert.deepEqual(st.summary, { count: 0, legacyCount: 0, gapCount: 0, voidGapCount: 0, jointCount: 0, jointOrderCount: 0, total: '0.0' });
});
