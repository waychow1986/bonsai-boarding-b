import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedActions, checkoutProblems, noticeProblems, renewalProblems, stateConflict } from '../../src/domain/rules.mjs';

const order = (over = {}) => ({ checkIn: '2026-12-01', pickupDate: '2026-12-10', checkedOutOn: null, renewedTo: null, transferredOn: null, ...over });
const msgs = (list) => list.map((p) => p.message);

test('AC-101 通知日期：不早于进园日、不晚于今天', () => {
  assert.deepEqual(msgs(noticeProblems('2026-11-30', order(), '2026-12-28')), ['通知日期不能早于进园日']);
  assert.deepEqual(msgs(noticeProblems('2026-12-29', order(), '2026-12-28')), ['通知日期不能晚于今天']);
  assert.deepEqual(noticeProblems('2026-12-01', order(), '2026-12-28'), []);
  assert.deepEqual(noticeProblems('2026-12-28', order(), '2026-12-28'), []);
});

test('AC-101 已结束的单子不能记通知', () => {
  assert.equal(stateConflict('notice', 'closed'), '该单已结束，不能记录通知');
  assert.equal(stateConflict('notice', 'pending_disposal'), null);
});

test('AC-115 出园日：不早于进园日、不晚于今天；已结束不能再出园', () => {
  assert.deepEqual(msgs(checkoutProblems('2026-11-30', order(), '2026-12-28')), ['出园日不能早于进园日']);
  assert.deepEqual(msgs(checkoutProblems('2026-12-29', order(), '2026-12-28')), ['出园日不能晚于今天']);
  assert.deepEqual(checkoutProblems('2026-12-01', order(), '2026-12-28'), []);
  assert.equal(stateConflict('checkout', 'closed'), '该单已结束，不能登记出园');
});

test('DC-0002 已转待处置的单子出园日不早于转待处置日', () => {
  const o = order({ transferredOn: '2027-01-17' });
  assert.deepEqual(msgs(checkoutProblems('2027-01-16', o, '2027-01-20')), ['出园日不能早于转待处置日']);
  assert.deepEqual(checkoutProblems('2027-01-17', o, '2027-01-20'), []);
});

test('AC-107 续寄日期规则', () => {
  const today = '2026-12-28';
  assert.deepEqual(msgs(renewalProblems({ renewDate: '2026-12-09', pickupDate: '2026-12-20' }, order(), today)), ['续寄日不能早于原单约定取回日']);
  assert.deepEqual(msgs(renewalProblems({ renewDate: '2026-12-29', pickupDate: '2027-01-20' }, order(), today)), ['续寄日不能晚于今天']);
  assert.deepEqual(msgs(renewalProblems({ renewDate: '2026-12-20', pickupDate: '2026-12-19' }, order(), today)), ['新的约定取回日不能早于续寄日']);
  assert.deepEqual(renewalProblems({ renewDate: '2026-12-20', pickupDate: '2026-12-20' }, order(), today), []);
  const pending = order({ transferredOn: '2027-01-17' });
  assert.deepEqual(msgs(renewalProblems({ renewDate: '2027-01-16', pickupDate: '2027-02-01' }, pending, '2027-01-20')), ['续寄日不能早于转待处置日']);
  assert.deepEqual(renewalProblems({ renewDate: undefined, pickupDate: '2027-02-01' }, order(), today), []);
});

test('AC-107 在养、已结束的单子不能续寄', () => {
  assert.equal(stateConflict('renew', 'boarding'), '该单当前状态是“在养”，不能续寄');
  assert.equal(stateConflict('renew', 'closed'), '该单已结束，不能续寄');
  assert.equal(stateConflict('renew', 'custody'), null);
});

test('AC13 可办理操作：前台不能转待处置，主管在代管时可以', () => {
  const front = allowedActions(order(), '2027-01-17', 'frontdesk');
  assert.equal(front.canTransfer, false);
  assert.equal(front.transferDisabledReason, '只有主管能转待处置');
  const sup = allowedActions(order(), '2027-01-17', 'supervisor');
  assert.equal(sup.canTransfer, true);
  assert.equal(sup.transferDisabledReason, null);
  assert.deepEqual(allowedActions(order(), '2026-12-05', 'supervisor'), {
    canCheckOut: true, canNotice: true, canRenew: false, canTransfer: false, transferDisabledReason: '只有“代管”的单子才能转待处置',
  });
  const closed = allowedActions(order({ checkedOutOn: '2026-12-20' }), '2027-01-17', 'supervisor');
  assert.deepEqual([closed.canCheckOut, closed.canNotice, closed.canRenew, closed.canTransfer], [false, false, false, false]);
});
