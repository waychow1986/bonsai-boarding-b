import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentStatus, custodyDayNumber, custodyFrom, dayStatus, earliestTransferDate } from '../../src/domain/status.mjs';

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
