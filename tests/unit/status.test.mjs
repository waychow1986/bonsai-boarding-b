import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentStatus, custodyDayNumber, custodyFrom as custodyFromR, dayStatus as dayStatusR, earliestTransferDate as earliestR } from '../../src/domain/status.mjs';
import { RULES } from '../../src/domain/rulebook.mjs';

// 003：这些函数改为必须传口径；本文件验证原口径（今天早于 2027-03-01）
const O = RULES.original;
const custodyFrom = (o) => custodyFromR(o, O);
const earliestTransferDate = (o) => earliestR(o, O);
const dayStatus = (o, day) => dayStatusR(o, day, custodyFromR(o, O));

const order = (over = {}) => ({ checkIn: '2026-12-01', pickupDate: '2026-12-10', checkedOutOn: null, renewedTo: null, transferredOn: null, ...over });

test('AC6 状态随日期变化：约定取回日 12 月 10 日', () => {
  assert.equal(currentStatus(order(), '2026-12-09'), 'boarding');
  assert.equal(currentStatus(order(), '2026-12-10'), 'awaiting_pickup');
  assert.equal(currentStatus(order(), '2026-12-17'), 'awaiting_pickup');
  assert.equal(currentStatus(order(), '2026-12-18'), 'custody');
});

test('AC6 登记出园后、续寄后为已结束', () => {
  assert.equal(currentStatus(order({ checkedOutOn: '2026-12-20' }), '2026-12-20'), 'closed');
  assert.equal(currentStatus(order({ renewedTo: 'X', transferredOn: '2027-01-17' }), '2027-01-20'), 'closed');
});

test('转入后为待处置', () => {
  assert.equal(currentStatus(order({ transferredOn: '2027-01-17' }), '2027-01-17'), 'pending_disposal');
});

test('AC-112 进园日晚于今天的提前登记单为在养', () => {
  assert.equal(currentStatus(order({ checkIn: '2026-12-29', pickupDate: '2026-12-29' }), '2026-12-28'), 'boarding');
});

test('关键日期与代管养护日序号', () => {
  assert.equal(custodyFrom(order()), '2026-12-18');
  assert.equal(earliestTransferDate(order()), '2027-01-17');
  assert.equal(custodyDayNumber(order(), '2026-12-17'), null);
  assert.equal(custodyDayNumber(order(), '2026-12-18'), 1);
  assert.equal(custodyDayNumber(order(), '2027-01-16'), 30);
  assert.equal(custodyDayNumber(order(), '2027-01-17'), 31);
});

test('计价用的每日状态', () => {
  const o = order({ transferredOn: '2027-01-17' });
  assert.equal(dayStatus(o, '2026-12-09'), 'boarding');
  assert.equal(dayStatus(o, '2026-12-10'), 'awaiting_pickup');
  assert.equal(dayStatus(o, '2026-12-18'), 'custody');
  assert.equal(dayStatus(o, '2027-01-16'), 'custody');
  assert.equal(dayStatus(o, '2027-01-17'), 'pending_disposal');
});

/* ---------- 002：参展暂停与作废 ---------- */
import { plainCustodyFrom as plainCustodyFromR, plainEarliestTransferDate as plainEarliestR } from '../../src/domain/status.mjs';

const plainCustodyFrom = (o) => plainCustodyFromR(o, O);
const plainEarliestTransferDate = (o) => plainEarliestR(o, O);

const paused = (pauses, over = {}) => order({ checkIn: '2026-02-01', pickupDate: '2026-03-01', pauses, ...over });
const pz = (id, start, end, cancelled = null) => ({ id, start, end, cancelled });

test('AC6 原例：约定取回日 3 月 1 日、暂停 3 月 3 日至 6 日，代管起始日为 3 月 13 日', () => {
  const o = paused([pz(1, '2026-03-03', '2026-03-06')]);
  assert.equal(custodyFrom(o), '2026-03-13');
  assert.equal(plainCustodyFrom(o), '2026-03-09');
});

test('AC6 3 月 1 日起为待取，暂停期间仍为待取，3 月 13 日起为代管', () => {
  const o = paused([pz(1, '2026-03-03', '2026-03-06')]);
  assert.equal(currentStatus(o, '2026-02-28'), 'boarding');
  assert.equal(currentStatus(o, '2026-03-01'), 'awaiting_pickup');
  assert.equal(currentStatus(o, '2026-03-04'), 'awaiting_pickup');
  assert.equal(currentStatus(o, '2026-03-12'), 'awaiting_pickup');
  assert.equal(currentStatus(o, '2026-03-13'), 'custody');
  assert.equal(dayStatus(o, '2026-03-12'), 'awaiting_pickup');
  assert.equal(dayStatus(o, '2026-03-13'), 'custody');
});

test('AC6 最早可转日按 31 个非暂停的代管养护日推算', () => {
  const o = paused([pz(1, '2026-03-03', '2026-03-06')]);
  // 3 月 13 日起第 31 天为 4 月 12 日
  assert.equal(earliestTransferDate(o), '2026-04-12');
  assert.equal(plainEarliestTransferDate(o), '2026-04-08');
  // 代管期间再暂停 5 天（4 月 1 日至 5 日），再推后 5 天
  const o2 = paused([pz(1, '2026-03-03', '2026-03-06'), pz(2, '2026-04-01', '2026-04-05')]);
  assert.equal(earliestTransferDate(o2), '2026-04-17');
  assert.equal(custodyDayNumber(o2, '2026-04-17'), 31);
  assert.equal(custodyDayNumber(o2, '2026-04-16'), 30);
});

test('AC6 代管期间暂停时代管养护日不增，代管起始日落在暂停期间时为 0', () => {
  const o = paused([pz(1, '2026-03-15', '2026-03-20')]);
  assert.equal(custodyFrom(o), '2026-03-09');
  assert.equal(custodyDayNumber(o, '2026-03-14'), 6);
  assert.equal(custodyDayNumber(o, '2026-03-18'), 6);
  assert.equal(custodyDayNumber(o, '2026-03-21'), 7);
  // 暂停 3 月 2 日至 3 月 9 日之后：取回日后 3 月 10～16 日满 7 天，代管起始日为 3 月 17 日
  const o2 = paused([pz(1, '2026-03-02', '2026-03-09'), pz(2, '2026-03-17', '2026-03-20')]);
  assert.equal(custodyFrom(o2), '2026-03-17');
  assert.equal(currentStatus(o2, '2026-03-17'), 'custody');
  assert.equal(custodyDayNumber(o2, '2026-03-18'), 0);
});

test('FR-012 撤销后恢复为 3 月 9 日', () => {
  const o = paused([pz(1, '2026-03-03', '2026-03-06', { date: '2026-03-02' })]);
  assert.equal(custodyFrom(o), '2026-03-09');
  assert.equal(earliestTransferDate(o), '2026-04-08');
});

test('D-4 作废优先于其他状态', () => {
  assert.equal(currentStatus(order({ voidedOn: '2026-12-05' }), '2026-12-05'), 'voided');
  assert.equal(currentStatus(order({ voidedOn: '2026-12-20', transferredOn: '2026-12-19' }), '2027-01-01'), 'voided');
});

test('R-1 没有暂停时与现状相同', () => {
  for (const o of [order(), order({ pauses: [] }), order({ pauses: [pz(1, '2026-12-12', '2026-12-14', { date: '2026-12-01' })] })]) {
    assert.equal(custodyFrom(o), '2026-12-18');
    assert.equal(earliestTransferDate(o), '2027-01-17');
    assert.equal(custodyDayNumber(o, '2027-01-17'), 31);
  }
});
