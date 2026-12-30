// 003：两版口径在状态、日期、结算与转待处置上的差别（编码计划 8.1）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isLargePot, settle } from '../../src/domain/billing.mjs';
import { RULES } from '../../src/domain/rulebook.mjs';
import {
  currentStatus, custodyDayNumber, custodyFrom, dayStatus, earliestTransferDate, plainCustodyFrom, plainEarliestTransferDate,
} from '../../src/domain/status.mjs';
import { transferCheck } from '../../src/domain/transfer.mjs';
import { SCENARIOS } from './fixtures/settle-scenarios.mjs';
import { SCENARIOS_V2 } from './fixtures/settle-scenarios-v2.mjs';

const pots = (...list) => list.map(([diameterCm, dailyPrice], i) => ({ position: i + 1, diameterCm: String(diameterCm), dailyPrice: String(dailyPrice) }));
const order = (id, checkIn, pickupDate, potList, over = {}) => ({
  id, checkIn, pickupDate, checkedOutOn: null, renewedTo: null, transferredOn: null, renewedOn: null, pots: potList, ...over,
});
const rows = (seg) => seg.rows.map((r) => [r.from, r.to, r.status, r.days, r.surcharged, ...r.potAmounts]);
const pz = (id, start, end, cancelled = null) => ({ id, start, end, cancelled });

test('003 AC1 大盆界线：新口径 35、35.0、39.9、40 为大盆，34.9 不是；原口径 39.9 不是、40 是', () => {
  for (const d of ['35', '35.0', '39.9', '40']) assert.equal(isLargePot(d, RULES.new), true, d);
  assert.equal(isLargePot('34.9', RULES.new), false);
  assert.equal(isLargePot('39.9', RULES.original), false);
  assert.equal(isLargePot('40', RULES.original), true);
  assert.throws(() => isLargePot('40'), /缺少口径/);
});

test('003 AC1 出园日 2027-03-01 起 35 厘米按 1.5 倍、34.9 按原价；2027-02-28 出园时 35 厘米按原价', () => {
  const o = order('A', '2027-02-20', '2027-03-10', pots([35, 4], ['34.9', 4]));
  const after = settle([o], '2027-03-01');
  assert.deepEqual(after.pots.map((p) => p.multiplier), ['1.5', '1']);
  assert.deepEqual(after.pots.map((p) => p.amount), ['54', '36']); // 9 个养护日
  const before = settle([o], '2027-02-28');
  assert.deepEqual(before.pots.map((p) => p.multiplier), ['1', '1']);
});

test('003 AC2 新口径：约定取回日 6 月 10 日、6 月 20 日出园，16～20 日 5 天代管加价', () => {
  const o = order('A', '2027-06-01', '2027-06-10', pots([30, 4]));
  const s = settle([o], '2027-06-20');
  assert.deepEqual(rows(s.segments[0]), [
    ['2027-06-02', '2027-06-09', 'boarding', 8, false, '32'],
    ['2027-06-10', '2027-06-15', 'awaiting_pickup', 6, false, '24'],
    ['2027-06-16', '2027-06-20', 'custody', 5, true, '40'],
  ]);
  assert.equal(s.total, '96.0');
  // 同样日期按原口径：第 8 个养护日（6 月 18 日）起才加价
  assert.equal(custodyFrom(o, RULES.original), '2027-06-18');
  assert.equal(custodyFrom(o, RULES.new), '2027-06-16');
});

test('003 AC2 有暂停时暂停日不计入代管前的 5 个养护日，代管起始日推后', () => {
  const o = order('A', '2027-06-01', '2027-06-10', pots([30, 4]), { pauses: [pz(1, '2027-06-12', '2027-06-13')] });
  assert.equal(custodyFrom(o, RULES.new), '2027-06-18');
  assert.equal(plainCustodyFrom(o, RULES.new), '2027-06-16');
  const s = settle([o], '2027-06-20');
  assert.deepEqual(s.segments[0].rows.filter((r) => r.surcharged).map((r) => [r.from, r.to, r.days]), [['2027-06-18', '2027-06-20', 3]]);
});

test('003 AC2 细化 / AC-103 续寄链按链尾出园日的口径，各段都按新口径的代管时点与大盆界线', () => {
  const a = order('JY1', '2027-02-01', '2027-02-10', pots([37, 4]), { renewedOn: '2027-02-20' });
  const b = order('JY2', '2027-02-20', '2027-03-20', pots([37, 4]));
  const s = settle([a, b], '2027-03-05');
  assert.deepEqual(s.rules, { version: 'new', basis: { kind: 'chain', date: '2027-03-05' } });
  assert.deepEqual(s.pots.map((p) => p.multiplier), ['1.5']);
  // 原单段：约定取回 2 月 10 日 + 6 天 = 2 月 16 日起代管
  assert.deepEqual(rows(s.segments[0]).map((r) => [r[0], r[1], r[2], r[4]]), [
    ['2027-02-02', '2027-02-09', 'boarding', false],
    ['2027-02-10', '2027-02-15', 'awaiting_pickup', false],
    ['2027-02-16', '2027-02-20', 'custody', true],
  ]);
  const old = settle([a, b], '2027-02-28');
  assert.deepEqual(old.rules, { version: 'original', basis: { kind: 'chain', date: '2027-02-28' } });
  assert.deepEqual(old.pots.map((p) => p.multiplier), ['1']);
  assert.equal(old.segments[0].rows.find((r) => r.surcharged).from, '2027-02-18');
});

test('003 AC7 新口径的单子 3 月 1 日以前的养护日也按新口径：约定取回 2 月 20 日、3 月 5 日出园，2 月 26 日起加价，37 厘米整单按大盆', () => {
  const o = order('A', '2027-02-10', '2027-02-20', pots([37, 4]));
  const s = settle([o], '2027-03-05');
  assert.deepEqual(rows(s.segments[0]), [
    ['2027-02-11', '2027-02-19', 'boarding', 9, false, '54'],
    ['2027-02-20', '2027-02-25', 'awaiting_pickup', 6, false, '36'],
    ['2027-02-26', '2027-03-05', 'custody', 8, true, '96'],
  ]);
  assert.equal(s.pots[0].multiplier, '1.5');
  // 同一单 2 月 28 日出园：原口径，2 月 28 日起加价，37 厘米不按大盆
  const t = settle([o], '2027-02-28');
  assert.equal(t.rules.version, 'original');
  assert.equal(t.pots[0].multiplier, '1');
  assert.deepEqual(rows(t.segments[0]).at(-1), ['2027-02-28', '2027-02-28', 'custody', 1, true, '8']);
});

test('003 AC7 今天早于 2027-03-01 时状态与现行一致', () => {
  const o = order('A', '2027-02-01', '2027-02-10', pots([37, 4]));
  assert.equal(currentStatus(o, '2027-02-17'), 'awaiting_pickup');
  assert.equal(currentStatus(o, '2027-02-18'), 'custody');
  assert.equal(custodyDayNumber(o, '2027-02-28'), 11);
});

test('003 AC9 口径按出园日判断，结果带口径与判断依据', () => {
  const o = order('A', '2027-02-10', '2027-02-20', pots([37, 4]));
  assert.deepEqual(settle([o], '2027-02-27').rules, { version: 'original', basis: { kind: 'checkout', date: '2027-02-27' } });
  assert.deepEqual(settle([o], '2027-03-01').rules, { version: 'new', basis: { kind: 'checkout', date: '2027-03-01' } });
  // 续寄日 2 月 20 日的续寄单作废，原单按续寄日结算
  const a = order('JY1', '2027-02-01', '2027-02-10', pots([37, 4]), { renewedOn: '2027-02-20' });
  const v = settle([a], '2027-02-20', { basis: 'renewal_voided' });
  assert.deepEqual(v.rules, { version: 'original', basis: { kind: 'renewal_voided', date: '2027-02-20' } });
  assert.equal(v.pots[0].multiplier, '1');
});

test('003 AC3 / AC-106 约定取回 2 月 22 日：2 月 28 日为待取，3 月 1 日为代管第 2 个养护日', () => {
  const o = order('A', '2027-02-01', '2027-02-22', []);
  assert.equal(currentStatus(o, '2027-02-28'), 'awaiting_pickup');
  assert.equal(custodyDayNumber(o, '2027-02-28'), null);
  assert.equal(currentStatus(o, '2027-03-01'), 'custody');
  assert.equal(custodyDayNumber(o, '2027-03-01'), 2);
});

test('003 AC3 约定取回 3 月 10 日：3 月 15 日待取、16 日代管，最早可转待处置 4 月 15 日（+36）', () => {
  const o = order('A', '2027-03-01', '2027-03-10', []);
  assert.equal(currentStatus(o, '2027-03-15'), 'awaiting_pickup');
  assert.equal(currentStatus(o, '2027-03-16'), 'custody');
  assert.equal(custodyDayNumber(o, '2027-03-16'), 1);
  assert.equal(earliestTransferDate(o, RULES.new), '2027-04-15');
  assert.equal(plainEarliestTransferDate(o, RULES.new), '2027-04-15');
  assert.equal(plainEarliestTransferDate(o, RULES.original), '2027-04-17');
  // 有暂停（3 月 12 日至 13 日）时按非暂停日推后
  const p = order('A', '2027-03-01', '2027-03-10', [], { pauses: [pz(1, '2027-03-12', '2027-03-13')] });
  assert.equal(custodyFrom(p, RULES.new), '2027-03-18');
  assert.equal(currentStatus(p, '2027-03-17'), 'awaiting_pickup');
  assert.equal(currentStatus(p, '2027-03-18'), 'custody');
  assert.equal(earliestTransferDate(p, RULES.new), '2027-04-17');
});

test('003 AC-107 今天在 3 月 1 日及以后：约定取回日 +35 天不满足、+36 天满足；早于 3 月 1 日为 +38', () => {
  const o = order('A', '2027-02-20', '2027-03-01', []);
  const n = [{ date: '2027-03-01' }, { date: '2027-03-10' }];
  const before = transferCheck(o, n, '2027-04-05');
  assert.equal(before.allMet, false);
  assert.deepEqual(before.shortfalls.map((s) => s.key), ['custodyDays']);
  assert.match(before.shortfalls[0].message, /还差 1 天，最早 2027年4月6日 可以转/);
  assert.equal(transferCheck(o, n, '2027-04-06').allMet, true);
  const old = order('B', '2026-12-01', '2026-12-10', []);
  const m = [{ date: '2026-12-10' }, { date: '2026-12-15' }];
  assert.equal(transferCheck(old, m, '2027-01-16').allMet, false);
  assert.equal(transferCheck(old, m, '2027-01-17').allMet, true);
});

test('003 AC-105 3 月 1 日前转入待处置的单子之后仍为待处置；3 月后出园按新口径起代管、转入日起按待处置加价', () => {
  const o = order('A', '2027-01-01', '2027-01-10', pots([30, 4]), { transferredOn: '2027-02-25' });
  assert.equal(currentStatus(o, '2027-03-05'), 'pending_disposal');
  const s = settle([o], '2027-03-05');
  assert.deepEqual(rows(s.segments[0]).map((r) => [r[0], r[1], r[2], r[4]]), [
    ['2027-01-02', '2027-01-09', 'boarding', false],
    ['2027-01-10', '2027-01-15', 'awaiting_pickup', false],
    ['2027-01-16', '2027-02-24', 'custody', true],
    ['2027-02-25', '2027-03-05', 'pending_disposal', true],
  ]);
});

test('003 必须传口径：漏传时抛错', () => {
  const o = order('A', '2027-02-01', '2027-02-10', []);
  assert.throws(() => custodyFrom(o), /缺少口径/);
  assert.throws(() => earliestTransferDate(o), /缺少口径/);
  assert.throws(() => plainCustodyFrom(o), /缺少口径/);
  assert.throws(() => dayStatus(o, '2027-02-11'), /缺少代管起始日/);
});

test('003 IM-1 / IM-2 原口径下结算结果除新增的 rules 外与改动前逐字段相同', () => {
  const expected = JSON.parse(readFileSync(new URL('./fixtures/settle-original.json', import.meta.url), 'utf8'));
  for (const sc of SCENARIOS) {
    const { rules, ...rest } = settle(sc.chain, sc.checkOut);
    assert.equal(rules.version, 'original', sc.name);
    assert.deepEqual(JSON.parse(JSON.stringify(rest)), expected[sc.name], sc.name);
  }
});

// 006 编码计划 8.1：第 2 版窗口（出园日 2027-03-01～08-31）的结算与 006 改动前逐字段相同
test('006 AC-5 / AF-1 出园日在 2027-03-01～08-31 的结算仍按第 2 版，与本次改动前逐字段相同', () => {
  const expected = JSON.parse(readFileSync(new URL('./fixtures/settle-v2.json', import.meta.url), 'utf8'));
  assert.equal(Object.keys(expected).length, SCENARIOS_V2.length);
  for (const sc of SCENARIOS_V2) {
    const s = settle(sc.chain, sc.checkOut);
    assert.equal(s.rules.version, 'new', sc.name);
    assert.deepEqual(JSON.parse(JSON.stringify(s)), expected[sc.name], sc.name);
  }
});
