// 一起结账的条件与编号（005 编码计划 10.1：AC7、A-4）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jointNumber, jointPrefix, jointProblem } from '../../src/domain/joint.mjs';

const order = (over = {}) => ({
  id: 'JY26QS0001', nursery: 'QS', checkIn: '2026-12-01', pickupDate: '2026-12-10', customerName: '甲', customerPhone: '13800001111',
  pauses: [], transferredOn: null, checkedOutOn: null, renewedTo: null, voidedOn: null, ...over,
});
const FROM = order();
const TODAY = '2026-12-12';

test('005 AC7 能一起结：同电话、同苗圃、按出园日能登记出园', () => {
  assert.equal(jointProblem(order({ id: 'JY26QS0002' }), FROM, TODAY, TODAY), null);
  assert.equal(jointProblem(FROM, FROM, TODAY, TODAY), null);
});

test('005 AC7 FR-043 不能一起结的原因原文与先后', () => {
  const o = (over) => order({ id: 'JY26QS0002', ...over });
  assert.equal(jointProblem(o({ customerName: null, customerPhone: null, nursery: 'HQ' }), FROM, TODAY, TODAY),
    '这张单没有客户信息，不能一起结账；补填客户信息后可以');
  assert.equal(jointProblem(o({ customerPhone: '13900002222', nursery: 'HQ', voidedOn: '2026-12-02' }), FROM, TODAY, TODAY),
    '客户电话与 JY26QS0001（138 0000 1111）不同，不能一起结账');
  assert.equal(jointProblem(o({ nursery: 'HQ', voidedOn: '2026-12-02' }), FROM, TODAY, TODAY), '在 HQ 苗圃，与这次结账的 QS 苗圃不同，不能一起结账');
  assert.equal(jointProblem(o({ voidedOn: '2026-12-02' }), FROM, TODAY, TODAY), '已作废，不能登记出园');
  assert.equal(jointProblem(o({ checkedOutOn: '2026-12-05' }), FROM, TODAY, TODAY), '已结束，不能再登记出园');
  assert.equal(jointProblem(o({ renewedTo: 'JY26QS0009' }), FROM, TODAY, TODAY), '已结束，不能再登记出园');
  assert.equal(jointProblem(o(), FROM, '2026-12-13', TODAY), '出园日不能晚于今天');
  assert.equal(jointProblem(o({ checkIn: '2026-12-05' }), FROM, '2026-12-04', TODAY), '出园日不能早于进园日');
  const paused = o({ pauses: [{ id: '1', start: '2026-12-03', end: '2026-12-06', cancelled: null }] });
  assert.match(jointProblem(paused, FROM, '2026-12-04', TODAY), /^出园日落在参展暂停期间/);
});

test('005 AC7 进入时那张单自己只查客户信息、作废、结束与出园日', () => {
  assert.equal(jointProblem(order({ customerName: null, customerPhone: null }), order({ customerName: null, customerPhone: null }), TODAY, TODAY),
    '这张单没有客户信息，不能一起结账；补填客户信息后可以');
  assert.equal(jointProblem(order({ checkedOutOn: '2026-12-05' }), FROM, TODAY, TODAY), '已结束，不能再登记出园');
  assert.equal(jointProblem(FROM, FROM, '2026-12-13', TODAY), '出园日不能晚于今天');
});

test('005 AC-106 A-4 编号：HJ + 出园日年份两位 + 苗圃代码 + 三位流水，超过 999 按实际位数', () => {
  assert.equal(jointPrefix('QS', '2026-12-31'), 'HJ26QS');
  assert.equal(jointNumber('HJ26QS', 1), 'HJ26QS001');
  assert.equal(jointNumber('HJ26QS', 1000), 'HJ26QS1000');
});
