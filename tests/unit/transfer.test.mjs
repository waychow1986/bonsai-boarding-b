import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transferCheck } from '../../src/domain/transfer.mjs';

const order = (over = {}) => ({ checkIn: '2026-12-01', pickupDate: '2026-12-10', checkedOutOn: null, renewedTo: null, transferredOn: null, ...over });
const notices = (...dates) => dates.map((date) => ({ date }));
const met = (r) => Object.fromEntries(r.conditions.map((c) => [c.key, c.met]));

test('AC10 1 月 16 日（第 30 个代管养护日）不满足，1 月 17 日满足', () => {
  const n = notices('2026-12-10', '2026-12-15');
  const before = transferCheck(order(), n, '2027-01-16');
  assert.equal(before.allMet, false);
  assert.deepEqual(met(before), { status: true, custodyDays: false, noticeCount: true, noticeSpan: true });
  const on = transferCheck(order(), n, '2027-01-17');
  assert.equal(on.allMet, true);
  assert.deepEqual(on.shortfalls, []);
});

test('AC11 天数不够：第 24 个，还差 7 天，最早 2027年1月17日', () => {
  const r = transferCheck(order(), notices('2026-12-10', '2026-12-15'), '2027-01-10');
  assert.equal(r.allMet, false);
  assert.equal(r.shortfalls.length, 1);
  const msg = r.shortfalls[0].message;
  assert.match(msg, /代管养护日还没满 30 个/);
  assert.match(msg, /第 24 个/);
  assert.match(msg, /还差 7 天/);
  assert.match(msg, /最早 2027年1月17日 可以转/);
  const days = r.conditions.find((c) => c.key === 'custodyDays');
  assert.deepEqual(days.facts, { custodyFrom: '2026-12-18', custodyDay: 24, earliestDate: '2027-01-17', daysShort: 7 });
});

test('AC12 通知不够：12 月 9 日不计，12 月 12 日与 12 月 16 日相隔 4 天还差 1 天', () => {
  const r = transferCheck(order(), notices('2026-12-09', '2026-12-12', '2026-12-16'), '2027-01-17');
  assert.equal(r.allMet, false);
  assert.deepEqual(r.shortfalls.map((s) => s.key), ['noticeSpan']);
  assert.match(r.shortfalls[0].message, /12月12日与12月16日相隔 4 天，还差 1 天/);
  const count = r.conditions.find((c) => c.key === 'noticeCount');
  assert.deepEqual(count.facts.ignoredDates, ['2026-12-09']);
  assert.match(count.detail, /12月9日的通知早于约定取回日，不计/);
});

test('AC12 只有 1 次有效通知：还差 1 次通知', () => {
  const r = transferCheck(order(), notices('2026-12-09', '2026-12-12'), '2027-01-17');
  const msgs = r.shortfalls.map((s) => s.message);
  assert.match(msgs[0], /有效通知 1 次，还差 1 次通知/);
  assert.match(msgs[0], /12月9日的通知早于约定取回日，不计/);
  assert.equal(msgs[1], '有效通知不足 2 次，无法计算相隔天数');
});

test('AC-109 续寄单只看自己的通知：有效通知 0 次，还差 2 次', () => {
  const renewal = order({ checkIn: '2026-12-20', pickupDate: '2026-12-25' });
  const r = transferCheck(renewal, [], '2027-02-01');
  assert.deepEqual(met(r), { status: true, custodyDays: true, noticeCount: false, noticeSpan: false });
  assert.match(r.shortfalls[0].message, /有效通知 0 次，还差 2 次/);
});

test('还没进入代管：说明代管起始日与最早可转日期', () => {
  const r = transferCheck(order(), notices('2026-12-10', '2026-12-15'), '2026-12-15');
  assert.deepEqual(r.shortfalls.map((s) => s.message), [
    '当前状态是“待取”，只有“代管”的单子才能转待处置',
    '还没进入代管：2026年12月18日 起代管，最早 2027年1月17日 可以转',
  ]);
});
