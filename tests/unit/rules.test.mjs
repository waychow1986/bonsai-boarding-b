import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  allowedActions, checkoutProblems, noticeProblems, renewalProblems, stateConflict, voidReasonProblems,
} from '../../src/domain/rules.mjs';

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
    canPause: true, pauseDisabledReason: null, canVoid: true, voidDisabledReason: null, canMove: true, moveDisabledReason: null,
  });
  const closed = allowedActions(order({ checkedOutOn: '2026-12-20' }), '2027-01-17', 'supervisor');
  assert.deepEqual([closed.canCheckOut, closed.canNotice, closed.canRenew, closed.canTransfer], [false, false, false, false]);
});

/* ---------- 002：参展暂停、作废、转苗圃 ---------- */
const pz = (id, start, end, cancelled = null) => ({ id, start, end, cancelled });

test('AC13 已作废时各操作的消息', () => {
  const names = { notice: '记录通知', checkout: '登记出园', renew: '续寄', transfer: '转待处置', pause: '登记参展暂停', pauseEdit: '修改参展暂停', pauseCancel: '撤销参展暂停', void: '作废', move: '转苗圃' };
  for (const [action, name] of Object.entries(names)) assert.equal(stateConflict(action, 'voided'), `该单已作废，不能${name}`);
});

test('AC2 待处置、已结束的单子不能登记暂停；待处置已有的暂停仍可改', () => {
  assert.equal(stateConflict('pause', 'pending_disposal'), '该单当前状态是“待处置”，不能登记参展暂停（只受理在养、待取、代管的单子）');
  assert.equal(stateConflict('pause', 'closed'), '该单已结束，不能登记参展暂停');
  for (const s of ['boarding', 'awaiting_pickup', 'custody']) assert.equal(stateConflict('pause', s), null);
  assert.equal(stateConflict('pauseEdit', 'pending_disposal'), null);
  assert.equal(stateConflict('pauseCancel', 'closed'), '该单已结束，不能撤销参展暂停');
});

test('AC11 作废与 AC-104 转苗圃允许的状态', () => {
  for (const s of ['boarding', 'awaiting_pickup', 'custody', 'pending_disposal']) {
    assert.equal(stateConflict('void', s), null);
    assert.equal(stateConflict('move', s), null);
  }
  assert.equal(stateConflict('void', 'closed'), '该单已结束，不能作废');
  assert.equal(stateConflict('move', 'closed'), '该单已结束，不能转苗圃');
});

test('AC11 作废原因：空白、超过 200 字', () => {
  assert.deepEqual(msgs(voidReasonProblems('   ')), ['请填写作废原因']);
  assert.deepEqual(msgs(voidReasonProblems('字'.repeat(201))), ['作废原因最多 200 字，现在 201 字']);
  assert.deepEqual(voidReasonProblems(` ${'字'.repeat(200)} `), []);
  // 按 Unicode 码点计
  assert.deepEqual(voidReasonProblems('🌱'.repeat(200)), []);
});

test('AC4 出园日、AC-103 续寄日与暂停冲突', () => {
  const o = order({ pauses: [pz(1, '2026-12-12', '2026-12-15')] });
  assert.deepEqual(msgs(checkoutProblems('2026-12-13', o, '2026-12-28')), ['出园日落在参展暂停期间（2026年12月12日至12月15日），请先撤销这次暂停或修改回园日期']);
  assert.deepEqual(msgs(checkoutProblems('2026-12-11', o, '2026-12-28')), ['2026年12月12日起还有一次已登记的参展暂停，出园日不能早于它的开始日期；盆栽不再回园的，请先撤销这次暂停']);
  assert.deepEqual(checkoutProblems('2026-12-16', o, '2026-12-28'), []);
  const r = renewalProblems({ renewDate: '2026-12-14', pickupDate: '2026-12-13' }, o, '2026-12-28');
  assert.deepEqual(r.map((p) => p.field), ['renewDate', 'pickupDate']);
  assert.equal(r[0].message, '续寄日落在参展暂停期间（2026年12月12日至12月15日），请先撤销这次暂停或修改回园日期');
});

test('AC12 可办操作：前台不能作废；已作废时都不能办', () => {
  const front = allowedActions(order(), '2026-12-05', 'frontdesk');
  assert.deepEqual([front.canVoid, front.voidDisabledReason, front.canMove, front.canPause], [false, '只有主管能作废', true, true]);
  const closed = allowedActions(order({ checkedOutOn: '2026-12-20' }), '2027-01-17', 'frontdesk');
  assert.deepEqual({ ...closed, canCheckOut: undefined, canNotice: undefined, canRenew: undefined, canTransfer: undefined, transferDisabledReason: undefined }, {
    canCheckOut: undefined, canNotice: undefined, canRenew: undefined, canTransfer: undefined, transferDisabledReason: undefined,
    canPause: false, pauseDisabledReason: '该单已结束，不能登记参展暂停', canVoid: false, voidDisabledReason: '只有主管能作废', canMove: false, moveDisabledReason: '该单已结束，不能转苗圃',
  });
  const voided = allowedActions(order({ voidedOn: '2026-12-05' }), '2026-12-06', 'supervisor');
  assert.deepEqual(Object.entries(voided).filter(([k]) => k.startsWith('can')).map(([, v]) => v), [false, false, false, false, false, false, false]);
  assert.equal(voided.voidDisabledReason, '该单已作废，不能作废');
  const pending = allowedActions(order({ transferredOn: '2027-01-17' }), '2027-01-18', 'supervisor');
  assert.deepEqual([pending.canPause, pending.pauseDisabledReason, pending.canVoid, pending.canMove], [false, '该单当前状态是“待处置”，不能登记参展暂停（只受理在养、待取、代管的单子）', true, true]);
});
