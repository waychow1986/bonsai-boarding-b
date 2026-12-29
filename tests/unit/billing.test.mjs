import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle } from '../../src/domain/billing.mjs';

const pots = (...list) => list.map(([diameterCm, dailyPrice], i) => ({ position: i + 1, diameterCm: String(diameterCm), dailyPrice: String(dailyPrice) }));
const order = (id, checkIn, pickupDate, potList, over = {}) => ({ id, checkIn, pickupDate, transferredOn: null, renewedOn: null, pots: potList, ...over });
const amounts = (s) => s.pots.map((p) => p.amount);
const rows = (seg) => seg.rows.map((r) => [r.from, r.to, r.status, r.days, r.surcharged, ...r.potAmounts]);

test('AC1 养护日：进园当天不计，出园当天计', () => {
  const s = settle([order('A', '2026-12-01', '2026-12-10', pots([30, '4.50']))], '2026-12-04');
  assert.equal(s.totalCareDays, 3);
  assert.equal(s.pots[0].baseDays, 3);
  assert.deepEqual(amounts(s), ['13.5']);
  assert.equal(s.total, '13.5');
  assert.equal(s.merged, false);
});

test('AC2 大盆倍率：40 厘米按 1.5 倍，39 厘米按原价', () => {
  const s = settle([order('A', '2026-12-01', '2026-12-15', pots([40, 4.5], [39, 4.5]))], '2026-12-11');
  assert.deepEqual(amounts(s), ['67.5', '45']);
  assert.deepEqual(s.pots.map((p) => p.multiplier), ['1.5', '1']);
  assert.equal(s.total, '112.5');
});

test('AC3 保底：1 个养护日按 3 个计，补足部分不翻倍', () => {
  const s = settle([order('A', '2026-12-01', '2026-12-05', pots([30, 4.5], [40, 3]))], '2026-12-02');
  assert.deepEqual(amounts(s), ['13.5', '13.5']);
  assert.equal(s.total, '27.0');
  assert.deepEqual(s.minimum, { applied: true, topUpDays: 2, potAmounts: ['9', '9'] });
  assert.deepEqual(s.pots.map((p) => p.baseDays), [3, 3]);
});

test('AC3 保底：进园当天出园（0 个养护日）同样按 3 个计', () => {
  const s = settle([order('A', '2026-12-01', '2026-12-05', pots([30, 4.5], [40, 3]))], '2026-12-01');
  assert.equal(s.totalCareDays, 0);
  assert.equal(s.minimum.topUpDays, 3);
  assert.equal(s.total, '27.0');
  assert.deepEqual(s.segments[0].rows, []);
});

test('AC3 保底：代管期间出园的短单补足部分仍按原价', () => {
  // 约定取回日与进园日同一天，第 8 天起代管；只住 1 天不触及代管
  const s = settle([order('A', '2026-12-01', '2026-12-01', pots([30, 4]))], '2026-12-02');
  assert.deepEqual(amounts(s), ['12']);
});

test('AC4 取整：逐盆金额不取整，整单合计四舍五入到角', () => {
  const s = settle([order('A', '2026-12-01', '2026-12-08', pots([30, 4.15]))], '2026-12-04');
  assert.deepEqual(amounts(s), ['12.45']);
  assert.equal(s.unroundedTotal, '12.45');
  assert.equal(s.total, '12.5');
  const t = settle([order('B', '2026-12-01', '2026-12-08', pots([30, '3.085']))], '2026-12-05');
  assert.equal(t.unroundedTotal, '12.34');
  assert.equal(t.total, '12.3');
});

test('AC5 代管加价与明细', () => {
  const s = settle([order('A', '2026-12-01', '2026-12-10', pots([30, 4], [40, 4]))], '2026-12-20');
  assert.deepEqual(rows(s.segments[0]), [
    ['2026-12-02', '2026-12-09', 'boarding', 8, false, '32', '48'],
    ['2026-12-10', '2026-12-17', 'awaiting_pickup', 8, false, '32', '48'],
    ['2026-12-18', '2026-12-20', 'custody', 3, true, '24', '36'],
  ]);
  assert.deepEqual(amounts(s), ['88', '132']);
  assert.deepEqual(s.pots.map((p) => [p.baseDays, p.surchargedDays]), [[16, 3], [16, 3]]);
  const single = settle([order('A', '2026-12-01', '2026-12-10', pots([30, 4]))], '2026-12-20');
  assert.equal(single.total, '88.0');
});

test('AC8 待处置期间计价：代管与待处置的养护日都加价', () => {
  const s = settle([order('A', '2026-12-01', '2026-12-10', pots([30, 4]), { transferredOn: '2027-01-17' })], '2027-01-20');
  assert.deepEqual(rows(s.segments[0]), [
    ['2026-12-02', '2026-12-09', 'boarding', 8, false, '32'],
    ['2026-12-10', '2026-12-17', 'awaiting_pickup', 8, false, '32'],
    ['2026-12-18', '2027-01-16', 'custody', 30, true, '240'],
    ['2027-01-17', '2027-01-20', 'pending_disposal', 4, true, '32'],
  ]);
  // 手算：16×4 + 34×8 = 64 + 272 = 336
  assert.equal(s.total, '336.0');
});

test('AC14 续寄合并结算：分两段，只收一次 152.0', () => {
  const chain = [
    order('JY1', '2026-12-01', '2026-12-10', pots([30, 4]), { renewedOn: '2026-12-20' }),
    order('JY2', '2026-12-20', '2027-01-10', pots([30, 4])),
  ];
  const s = settle(chain, '2027-01-05');
  assert.equal(s.merged, true);
  assert.deepEqual(s.segments.map((g) => [g.orderId, g.checkIn, g.endDate, g.endReason, g.careDays]), [
    ['JY1', '2026-12-01', '2026-12-20', 'renewal', 19],
    ['JY2', '2026-12-20', '2027-01-05', 'checkout', 16],
  ]);
  assert.deepEqual(rows(s.segments[0]).map((r) => [r[0], r[1], r[4], r[5]]), [
    ['2026-12-02', '2026-12-09', false, '32'],
    ['2026-12-10', '2026-12-17', false, '32'],
    ['2026-12-18', '2026-12-20', true, '24'],
  ]);
  assert.deepEqual(rows(s.segments[1]), [['2026-12-21', '2027-01-05', 'boarding', 16, false, '64']]);
  assert.equal(s.totalCareDays, 35);
  assert.equal(s.total, '152.0');
});

test('AC-108 再次续寄：三段合并结算 152.0', () => {
  const chain = [
    order('JY1', '2026-12-01', '2026-12-10', pots([30, 4]), { renewedOn: '2026-12-20' }),
    order('JY2', '2026-12-20', '2026-12-25', pots([30, 4]), { renewedOn: '2026-12-27' }),
    order('JY3', '2026-12-27', '2027-01-10', pots([30, 4])),
  ];
  const s = settle(chain, '2027-01-05');
  assert.deepEqual(rows(s.segments[1]), [
    ['2026-12-21', '2026-12-24', 'boarding', 4, false, '16'],
    ['2026-12-25', '2026-12-27', 'awaiting_pickup', 3, false, '12'],
  ]);
  assert.deepEqual(rows(s.segments[2]), [['2026-12-28', '2027-01-05', 'boarding', 9, false, '36']]);
  assert.equal(s.total, '152.0');
});

test('AC-114 金额格式：41 厘米、4.15 元、3 个养护日为 18.675', () => {
  const s = settle([order('A', '2026-12-01', '2026-12-08', pots([41, 4.15]))], '2026-12-04');
  assert.deepEqual(amounts(s), ['18.675']);
  assert.equal(s.total, '18.7');
});

test('AC-118 待取单续寄：原单 12 月 10 日至 12 日按原价', () => {
  const chain = [
    order('JY1', '2026-12-01', '2026-12-10', pots([30, 4]), { renewedOn: '2026-12-12' }),
    order('JY2', '2026-12-12', '2026-12-30', pots([30, 4])),
  ];
  const s = settle(chain, '2026-12-14');
  assert.deepEqual(rows(s.segments[0]), [
    ['2026-12-02', '2026-12-09', 'boarding', 8, false, '32'],
    ['2026-12-10', '2026-12-12', 'awaiting_pickup', 3, false, '12'],
  ]);
});

test('保底按全链总养护日判断', () => {
  const chain = [
    order('JY1', '2026-12-01', '2026-12-01', pots([30, 4]), { renewedOn: '2026-12-01' }),
    order('JY2', '2026-12-01', '2026-12-05', pots([30, 4])),
  ];
  const s = settle(chain, '2026-12-02');
  assert.equal(s.totalCareDays, 1);
  assert.equal(s.minimum.topUpDays, 2);
  assert.equal(s.total, '12.0');
});

/* ---------- 002：参展暂停 ---------- */
const pz = (id, start, end, cancelled = null) => ({ id, start, end, cancelled });
const prow = (seg) => seg.rows.map((r) => [r.from, r.to, r.status, r.days, r.paused, r.surcharged, ...r.potAmounts]);

test('AC4 暂停行金额为 0、起止日期正确，整单合计与手算一致', () => {
  const a = order('A', '2027-02-01', '2027-03-01', pots([30, 4]), { pauses: [pz(1, '2027-02-10', '2027-02-13')] });
  const s = settle([a], '2027-02-20');
  assert.deepEqual(prow(s.segments[0]), [
    ['2027-02-02', '2027-02-09', 'boarding', 8, false, false, '32'],
    ['2027-02-10', '2027-02-13', 'boarding', 4, true, false, '0'],
    ['2027-02-14', '2027-02-20', 'boarding', 7, false, false, '28'],
  ]);
  assert.deepEqual(s.segments[0].rows[1].pause, { start: '2027-02-10', end: '2027-02-13' });
  assert.equal(s.segments[0].rows[0].pause, null);
  // 手算：19 天中暂停 4 天，15 个养护日 × 4 元
  assert.equal(s.totalCareDays, 15);
  assert.equal(s.pausedDays, 4);
  assert.equal(s.segments[0].careDays, 15);
  assert.equal(s.segments[0].pausedDays, 4);
  assert.deepEqual(s.segments[0].pauses, [{ start: '2027-02-10', end: '2027-02-13' }]);
  assert.equal(s.pots[0].baseDays, 15);
  assert.equal(s.total, '60.0');
});

test('AC4 已撤销的暂停照常计费', () => {
  const a = order('A', '2027-02-01', '2027-03-01', pots([30, 4]), { pauses: [pz(1, '2027-02-10', '2027-02-13', { date: '2027-02-09' })] });
  const s = settle([a], '2027-02-20');
  assert.equal(s.totalCareDays, 19);
  assert.equal(s.pausedDays, 0);
  assert.equal(s.total, '76.0');
});

test('AC5 原例：5 个养护日中 3 个暂停，按 3 个计，补足 1 个按原价和大盆倍率', () => {
  const a = order('A', '2027-02-01', '2027-03-01', pots([30, 4], [40, 4]), { pauses: [pz(1, '2027-02-03', '2027-02-05')] });
  const s = settle([a], '2027-02-06');
  assert.equal(s.totalCareDays, 2);
  assert.equal(s.pausedDays, 3);
  assert.deepEqual(s.minimum, { applied: true, topUpDays: 1, potAmounts: ['4', '6'] });
  // 盆 1：2 × 4 + 1 × 4 = 12；盆 2：2 × 6 + 1 × 6 = 18
  assert.deepEqual(amounts(s), ['12', '18']);
  assert.deepEqual(s.pots.map((p) => [p.baseDays, p.surchargedDays]), [[3, 0], [3, 0]]);
  assert.equal(s.total, '30.0');
});

test('AC7 暂停与代管、待处置重叠的日子不收费不加价，其余照加价', () => {
  const a = order('A', '2026-02-01', '2026-03-01', pots([30, 4]), {
    transferredOn: '2026-03-20', pauses: [pz(1, '2026-03-10', '2026-03-13'), pz(2, '2026-03-25', '2026-03-26')],
  });
  const s = settle([a], '2026-03-30');
  assert.deepEqual(prow(s.segments[0]), [
    ['2026-02-02', '2026-02-28', 'boarding', 27, false, false, '108'],
    ['2026-03-01', '2026-03-08', 'awaiting_pickup', 8, false, false, '32'],
    ['2026-03-09', '2026-03-09', 'custody', 1, false, true, '8'],
    ['2026-03-10', '2026-03-13', 'custody', 4, true, false, '0'],
    ['2026-03-14', '2026-03-19', 'custody', 6, false, true, '48'],
    ['2026-03-20', '2026-03-24', 'pending_disposal', 5, false, true, '40'],
    ['2026-03-25', '2026-03-26', 'pending_disposal', 2, true, false, '0'],
    ['2026-03-27', '2026-03-30', 'pending_disposal', 4, false, true, '32'],
  ]);
  // 手算：原价 35 天 × 4 = 140，加价 16 天 × 8 = 128
  assert.deepEqual(s.pots.map((p) => [p.baseDays, p.surchargedDays]), [[35, 16]]);
  assert.equal(s.total, '268.0');
});

test('FR-025 暂停跨越在养与待取时按状态分行，每行注明同一次暂停', () => {
  // 约定取回日 3 月 1 日，暂停 2 月 27 日至 3 月 3 日
  const a = order('A', '2026-02-01', '2026-03-01', pots([30, 4]), { pauses: [pz(1, '2026-02-27', '2026-03-03')] });
  const s = settle([a], '2026-03-05');
  const paused = s.segments[0].rows.filter((r) => r.paused);
  assert.deepEqual(paused.map((r) => [r.from, r.to, r.status, r.days, r.pause.start, r.pause.end]), [
    ['2026-02-27', '2026-02-28', 'boarding', 2, '2026-02-27', '2026-03-03'],
    ['2026-03-01', '2026-03-03', 'awaiting_pickup', 3, '2026-02-27', '2026-03-03'],
  ]);
  assert.equal(s.totalCareDays, 27);
});

test('AC8 续寄链两段各有暂停，段内列出暂停，合计与手算一致', () => {
  const a = order('A', '2026-02-01', '2026-02-10', pots([30, 4]), { renewedOn: '2026-02-20', pauses: [pz(1, '2026-02-05', '2026-02-07')] });
  const b = order('B', '2026-02-20', '2026-03-10', pots([30, 4]), { pauses: [pz(2, '2026-02-25', '2026-02-26')] });
  const s = settle([a, b], '2026-03-01');
  assert.equal(s.merged, true);
  assert.deepEqual([s.segments[0].careDays, s.segments[0].pausedDays], [16, 3]);
  assert.deepEqual(s.segments[0].pauses, [{ start: '2026-02-05', end: '2026-02-07' }]);
  assert.deepEqual([s.segments[1].careDays, s.segments[1].pausedDays], [7, 2]);
  assert.deepEqual(s.segments[1].pauses, [{ start: '2026-02-25', end: '2026-02-26' }]);
  assert.equal(s.pausedDays, 5);
  assert.equal(s.totalCareDays, 23);
  // 手算：A 原价 13 天 52 + 代管 3 天 24 = 76；B 原价 7 天 28；共 104
  assert.equal(s.total, '104.0');
});

test('AC8 保底按全链扣掉暂停后的养护日判断', () => {
  const a = order('A', '2027-02-01', '2027-02-02', pots([30, 4]), { renewedOn: '2027-02-04', pauses: [pz(1, '2027-02-02', '2027-02-03')] });
  const b = order('B', '2027-02-04', '2027-02-10', pots([30, 4]));
  const s = settle([a, b], '2027-02-05');
  assert.equal(s.totalCareDays, 2);
  assert.equal(s.minimum.topUpDays, 1);
  assert.equal(s.total, '12.0');
});

test('R-2 没有暂停时只多出值为 0 或空的新字段', () => {
  const s = settle([order('A', '2026-12-01', '2026-12-10', pots([30, 4], [40, 4]))], '2026-12-20');
  assert.equal(s.pausedDays, 0);
  for (const seg of s.segments) {
    assert.deepEqual([seg.pauses, seg.pausedDays], [[], 0]);
    for (const r of seg.rows) assert.deepEqual([r.paused, r.pause], [false, null]);
  }
  assert.equal(s.totalCareDays, 19);
});
