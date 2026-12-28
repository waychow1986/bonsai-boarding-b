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
