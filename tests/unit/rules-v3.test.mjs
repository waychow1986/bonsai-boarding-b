// 006：第 3 版口径（2027-09-01 起）在状态、日期、结算与转待处置上的规则（编码计划 8.1）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../../src/domain/dates.mjs';
import { settle } from '../../src/domain/billing.mjs';
import { RULES } from '../../src/domain/rulebook.mjs';
import {
  currentStatus, custodyDayNumber, custodyFrom, earliestTransferDate, plainCustodyFrom, plainEarliestTransferDate,
} from '../../src/domain/status.mjs';
import { transferCheck } from '../../src/domain/transfer.mjs';

const pots = (...list) => list.map(([diameterCm, dailyPrice], i) => ({ position: i + 1, diameterCm: String(diameterCm), dailyPrice: String(dailyPrice) }));
const order = (id, checkIn, pickupDate, potList = [], over = {}) => ({
  id, checkIn, pickupDate, checkedOutOn: null, renewedTo: null, transferredOn: null, renewedOn: null, pots: potList, ...over,
});
const rows = (seg) => seg.rows.map((r) => [r.from, r.to, r.status, r.days, r.surcharged, ...r.potAmounts]);
const pz = (id, start, end, cancelled = null) => ({ id, start, end, cancelled });

test('006 AC-3 第 3 版：没有暂停时代管起始日 = 约定取回日 + 4 天，最早可转待处置日 = + 34 天', () => {
  const o = order('A', '2027-09-01', '2027-09-10');
  assert.equal(custodyFrom(o, RULES.v3), '2027-09-14');
  assert.equal(plainCustodyFrom(o, RULES.v3), '2027-09-14');
  assert.equal(earliestTransferDate(o, RULES.v3), '2027-10-14');
  assert.equal(plainEarliestTransferDate(o, RULES.v3), '2027-10-14');
});

test('006 AC-3 第 3 版：约定取回日后有 2 天参展暂停时，代管起始日与最早可转待处置日各推后 2 天', () => {
  const o = order('A', '2027-09-01', '2027-09-10', [], { pauses: [pz(1, '2027-09-12', '2027-09-13')] });
  assert.equal(custodyFrom(o, RULES.v3), '2027-09-16');
  assert.equal(earliestTransferDate(o, RULES.v3), '2027-10-16');
  // 已撤销的暂停不计
  const c = order('A', '2027-09-01', '2027-09-10', [], { pauses: [pz(1, '2027-09-12', '2027-09-13', { on: '2027-09-11' })] });
  assert.equal(custodyFrom(c, RULES.v3), '2027-09-14');
});

test('006 AC-1 今天 2027-09-01：约定取回日 08-28 的单为代管（09-01 起），08-29 的单为待取（09-01 是其后第 3 个养护日）', () => {
  const a = order('A', '2027-08-01', '2027-08-28');
  assert.equal(currentStatus(a, '2027-09-01'), 'custody');
  assert.equal(custodyDayNumber(a, '2027-09-01'), 1);
  const b = order('B', '2027-08-01', '2027-08-29');
  assert.equal(currentStatus(b, '2027-09-01'), 'awaiting_pickup');
  assert.equal(custodyDayNumber(b, '2027-09-01'), null);
  assert.equal(currentStatus(b, '2027-09-02'), 'custody');
  // 同一单 08-31 时按第 2 版：08-28 + 6 = 09-03 起代管，所以 08-31 为待取
  assert.equal(currentStatus(a, '2027-08-31'), 'awaiting_pickup');
  // 约定取回日当天为待取，之前为在养
  const c = order('C', '2027-08-20', '2027-09-05');
  assert.equal(currentStatus(c, '2027-09-04'), 'boarding');
  assert.equal(currentStatus(c, '2027-09-05'), 'awaiting_pickup');
  assert.equal(currentStatus(c, '2027-09-08'), 'awaiting_pickup');
  assert.equal(currentStatus(c, '2027-09-09'), 'custody');
});

test('006 AC-3 代管第几个养护日按第 3 版起算，暂停日不计；9 月 1 日以前的非暂停代管日也计入', () => {
  const o = order('A', '2027-08-01', '2027-08-20', [], { pauses: [pz(1, '2027-08-30', '2027-09-02')] });
  // 第 3 版：08-21、22、23 为第 1～3 个养护日，08-24 起代管
  assert.equal(custodyFrom(o, RULES.v3), '2027-08-24');
  // 08-24～08-29 共 6 天，08-30～09-02 暂停不计，09-03 为第 7 个
  assert.equal(custodyDayNumber(o, '2027-09-02'), 6);
  assert.equal(custodyDayNumber(o, '2027-09-03'), 7);
});

const RANK = { boarding: 0, awaiting_pickup: 1, custody: 2, pending_disposal: 3 };

function* combos(fromPickup, toPickup) {
  for (let p = fromPickup; p <= toPickup; p = addDays(p, 1)) {
    const checkIn = addDays(p, -10);
    const pauseSets = [[]];
    for (let offset = 0; offset <= 3; offset += 1) {
      for (let len = 2; len <= 5; len += 1) pauseSets.push([pz(1, addDays(p, offset + 1), addDays(p, offset + len))]);
    }
    for (const pauses of pauseSets) {
      yield order('A', checkIn, p, [], { pauses });
      yield order('A', checkIn, p, [], { pauses, transferredOn: addDays(p, 3) });
    }
  }
}

function assertNoRegression(prevDay, nextDay, from, to) {
  let checked = 0;
  for (const o of combos(from, to)) {
    const before = currentStatus(o, prevDay);
    const after = currentStatus(o, nextDay);
    assert.ok(RANK[after] >= RANK[before], `${o.pickupDate} ${JSON.stringify(o.pauses)} ${o.transferredOn}: ${before} → ${after}`);
    if (before === 'pending_disposal') assert.equal(after, 'pending_disposal');
    checked += 1;
  }
  return checked;
}

test('006 AC-8 / FR-007 不退回：约定取回日 2027-07-01～09-30、有无暂停、有无转待处置的各种组合，09-01 的状态都不早于 08-31', () => {
  const n = assertNoRegression('2027-08-31', '2027-09-01', '2027-07-01', '2027-09-30');
  assert.ok(n > 3000);
});

test('006 AC-8 / FR-007 不退回：同样的组合 03-01 的状态都不早于 02-28', () => {
  const n = assertNoRegression('2027-02-28', '2027-03-01', '2027-01-01', '2027-03-31');
  assert.ok(n > 2500);
});

test('006 AC-8 口径越新代管起始日越早（同一份暂停数据）：第 3 版 ≤ 第 2 版 ≤ 原口径', () => {
  for (const o of combos('2027-08-01', '2027-08-31')) {
    const v3 = custodyFrom(o, RULES.v3);
    const v2 = custodyFrom(o, RULES.new);
    const v1 = custodyFrom(o, RULES.original);
    assert.ok(v3 <= v2 && v2 <= v1, `${o.pickupDate} ${v3} ${v2} ${v1}`);
  }
});

test('006 AC-4 约定取回日 09-10、09-20 出园、没有暂停：09-10～13 待取 4 天不加价，09-14～20 代管 7 天加价', () => {
  const o = order('A', '2027-09-01', '2027-09-10', pots([30, 4], [35, 4]));
  const s = settle([o], '2027-09-20');
  assert.deepEqual(s.rules, { version: 'v3', basis: { kind: 'checkout', date: '2027-09-20' } });
  assert.deepEqual(rows(s.segments[0]), [
    ['2027-09-02', '2027-09-09', 'boarding', 8, false, '32', '48'],
    ['2027-09-10', '2027-09-13', 'awaiting_pickup', 4, false, '16', '24'],
    ['2027-09-14', '2027-09-20', 'custody', 7, true, '56', '84'],
  ]);
  // 35 厘米按 1.5 倍，代管日再翻倍：4 × 1.5 × 2 × 7 = 84
  assert.deepEqual(s.pots.map((p) => [p.multiplier, p.baseDays, p.surchargedDays, p.amount]), [['1', 12, 7, '104'], ['1.5', 12, 7, '156']]);
  assert.equal(s.total, '260.0');
});

test('006 AC-5 出园日 09-05 整单按第 3 版，9 月 1 日以前的养护日也按第 3 版；同一单 08-31 出园按第 2 版', () => {
  const o = order('A', '2027-08-10', '2027-08-20', pots([30, 4]));
  const s = settle([o], '2027-09-05');
  assert.equal(s.rules.version, 'v3');
  assert.deepEqual(s.segments[0].rows.filter((r) => r.surcharged).map((r) => [r.from, r.to]), [['2027-08-24', '2027-09-05']]);
  const t = settle([o], '2027-08-31');
  assert.equal(t.rules.version, 'new');
  assert.deepEqual(t.segments[0].rows.filter((r) => r.surcharged).map((r) => [r.from, r.to]), [['2027-08-26', '2027-08-31']]);
});

test('006 AC-5 续寄链按链尾出园日：链尾 09-03 出园整条链按第 3 版，原单段代管从原单约定取回日 + 4 起；链尾 08-31 出园按第 2 版', () => {
  const a = order('JY1', '2027-08-01', '2027-08-10', pots([30, 4]), { renewedOn: '2027-08-25' });
  const b = order('JY2', '2027-08-25', '2027-09-20', pots([30, 4]));
  const s = settle([a, b], '2027-09-03');
  assert.deepEqual(s.rules, { version: 'v3', basis: { kind: 'chain', date: '2027-09-03' } });
  assert.equal(s.segments[0].rows.find((r) => r.surcharged).from, '2027-08-14');
  const t = settle([a, b], '2027-08-31');
  assert.deepEqual(t.rules, { version: 'new', basis: { kind: 'chain', date: '2027-08-31' } });
  assert.equal(t.segments[0].rows.find((r) => r.surcharged).from, '2027-08-16');
});

test('006 AC-5 续寄单作废给原单的结算按续寄日判断：续寄日 08-30 为第 2 版，09-02 为第 3 版', () => {
  const a = order('JY1', '2027-08-01', '2027-08-20', pots([30, 4]), { renewedOn: '2027-08-30' });
  const v = settle([a], '2027-08-30', { basis: 'renewal_voided' });
  assert.deepEqual(v.rules, { version: 'new', basis: { kind: 'renewal_voided', date: '2027-08-30' } });
  const b = order('JY1', '2027-08-01', '2027-08-20', pots([30, 4]), { renewedOn: '2027-09-02' });
  const w = settle([b], '2027-09-02', { basis: 'renewal_voided' });
  assert.deepEqual(w.rules, { version: 'v3', basis: { kind: 'renewal_voided', date: '2027-09-02' } });
  assert.equal(w.segments[0].rows.find((r) => r.surcharged).from, '2027-08-24');
});

test('006 AC-3 转待处置条件按第 3 版：今天 09-01 的最早可转日为 + 34，第 31 个代管养护日当天满足', () => {
  const o = order('A', '2027-07-20', '2027-08-01');
  const n = [{ date: '2027-08-01' }, { date: '2027-08-10' }];
  const c = transferCheck(o, n, '2027-09-01');
  const days = c.conditions.find((x) => x.key === 'custodyDays');
  assert.equal(days.facts.custodyFrom, '2027-08-05');
  assert.equal(days.facts.earliestDate, '2027-09-04');
  assert.equal(days.facts.custodyDay, 28);
  assert.match(days.detail, /今天是第 28 个，还差 3 天，最早 2027年9月4日 可以转/);
  assert.equal(c.allMet, false);
  assert.equal(transferCheck(o, n, '2027-09-03').allMet, false);
  assert.equal(transferCheck(o, n, '2027-09-04').allMet, true);
});
