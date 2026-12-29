import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activePauses, editableReason, pauseDateProblem, pauseDays, pauseOn, pauseProblems, pauseState, yearIndex,
} from '../../src/domain/pauses.mjs';

const order = (pauses = [], over = {}) => ({
  checkIn: '2027-02-01', pickupDate: '2027-03-01', checkedOutOn: null, renewedTo: null, transferredOn: null, pauses, ...over,
});
const p = (id, start, end, cancelled = null) => ({ id, start, end, cancelled });
const msgs = (list) => list.map((x) => `${x.field}:${x.message}`);

test('AC2 恰好 14 天受理，15 天不受理且消息含“共 15 天”', () => {
  assert.deepEqual(pauseProblems(order(), { start: '2027-03-03', end: '2027-03-16' }), []);
  assert.deepEqual(msgs(pauseProblems(order(), { start: '2027-03-03', end: '2027-03-17' })), [
    'end:从开始日到回园日共 15 天（首尾两天都算），单次暂停最多 14 天',
  ]);
  assert.equal(pauseDays(p(1, '2027-03-03', '2027-03-16')), 14);
});

test('AC2 同年第 2 次受理，第 3 次不受理，消息列出前两次', () => {
  const two = order([p(1, '2027-03-03', '2027-03-06'), p(2, '2027-04-01', '2027-04-03')]);
  assert.deepEqual(pauseProblems(order([p(1, '2027-03-03', '2027-03-06')]), { start: '2027-04-01', end: '2027-04-03' }), []);
  assert.deepEqual(msgs(pauseProblems(two, { start: '2027-05-01', end: '2027-05-02' })), [
    'start:这张单 2027 年已暂停 2 次（2027年3月3日至3月6日；2027年4月1日至4月3日），同一自然年最多 2 次，按开始日期所在年份计',
  ]);
});

test('AC2 已撤销的暂停不计次数，也不算重叠', () => {
  const o = order([p(1, '2027-03-03', '2027-03-06', { date: '2027-03-01' }), p(2, '2027-04-01', '2027-04-03')]);
  assert.deepEqual(pauseProblems(o, { start: '2027-03-04', end: '2027-03-05' }), []);
  assert.deepEqual(activePauses(o).map((x) => x.id), [2]);
  assert.equal(yearIndex(o, o.pauses[0]), null);
  assert.equal(yearIndex(o, o.pauses[1]), 1);
});

test('AC2 跨年的暂停按开始日年份计次数', () => {
  const o = order([p(1, '2027-12-25', '2028-01-05'), p(2, '2027-03-03', '2027-03-06')], { checkIn: '2027-01-01' });
  // 2028 年还没有暂停
  assert.deepEqual(pauseProblems(o, { start: '2028-02-01', end: '2028-02-03' }), []);
  assert.equal(msgs(pauseProblems(o, { start: '2027-06-01', end: '2027-06-03' }))[0].startsWith('start:这张单 2027 年已暂停 2 次（2027年3月3日至3月6日；2027年12月25日至2028年1月5日）'), true);
  assert.equal(yearIndex(o, o.pauses[0]), 2);
  assert.equal(yearIndex(o, o.pauses[1]), 1);
});

test('AC2 开始日期早于进园日', () => {
  assert.deepEqual(msgs(pauseProblems(order(), { start: '2027-01-31', end: '2027-02-03' })), ['start:开始日期不能早于进园日（2027年2月1日）']);
  assert.deepEqual(pauseProblems(order(), { start: '2027-02-01', end: '2027-02-03' }), []);
});

test('AC2 回园日期不晚于开始日期', () => {
  assert.deepEqual(msgs(pauseProblems(order(), { start: '2027-03-03', end: '2027-03-03' })), ['end:回园日期必须晚于开始日期']);
  assert.deepEqual(msgs(pauseProblems(order(), { start: '2027-03-03', end: '2027-03-02' })), ['end:回园日期必须晚于开始日期']);
});

test('AC2 与已登记的暂停重叠', () => {
  const o = order([p(1, '2027-03-03', '2027-03-06')]);
  assert.deepEqual(msgs(pauseProblems(o, { start: '2027-03-06', end: '2027-03-08' })), ['end:与已登记的暂停（2027年3月3日至3月6日）日期重叠']);
  assert.deepEqual(msgs(pauseProblems(o, { start: '2027-03-01', end: '2027-03-03' })), ['end:与已登记的暂停（2027年3月3日至3月6日）日期重叠']);
});

test('R7 首尾紧挨不算重叠', () => {
  const o = order([p(1, '2027-03-03', '2027-03-06')]);
  assert.deepEqual(pauseProblems(o, { start: '2027-03-07', end: '2027-03-09' }), []);
});

test('FR-007 多个问题一次列全', () => {
  const o = order([p(1, '2027-03-03', '2027-03-06'), p(2, '2027-04-01', '2027-04-03')]);
  assert.deepEqual(msgs(pauseProblems(o, { start: '2027-01-20', end: '2027-03-05' })).map((m) => m.split(':')[0]), ['start', 'end', 'start', 'end']);
});

test('AC3 修改时排除本条', () => {
  const o = order([p(1, '2027-03-03', '2027-03-06'), p(2, '2027-04-01', '2027-04-03')]);
  assert.deepEqual(pauseProblems(o, { start: '2027-03-03', end: '2027-03-10' }, 1), []);
  assert.deepEqual(msgs(pauseProblems(o, { start: '2027-03-03', end: '2027-04-01' }, 1)), [
    'end:从开始日到回园日共 30 天（首尾两天都算），单次暂停最多 14 天',
    'end:与已登记的暂停（2027年4月1日至4月3日）日期重叠',
  ]);
});

test('FR-015 出园日、续寄日落在暂停期间或早于暂停开始日', () => {
  const o = order([p(1, '2027-03-03', '2027-03-06'), p(2, '2027-04-01', '2027-04-03', { date: '2027-03-20' })]);
  assert.equal(pauseDateProblem(o, '2027-03-03', '出园日'), '出园日落在参展暂停期间（2027年3月3日至3月6日），请先撤销这次暂停或修改回园日期');
  assert.equal(pauseDateProblem(o, '2027-03-06', '续寄日'), '续寄日落在参展暂停期间（2027年3月3日至3月6日），请先撤销这次暂停或修改回园日期');
  assert.equal(pauseDateProblem(o, '2027-03-02', '出园日'), '2027年3月3日起还有一次已登记的参展暂停，出园日不能早于它的开始日期；盆栽不再回园的，请先撤销这次暂停');
  assert.equal(pauseDateProblem(o, '2027-03-07', '出园日'), null);
  // 已撤销的不算
  assert.equal(pauseDateProblem(o, '2027-04-02', '出园日'), null);
});

test('暂停的情况与覆盖某天的暂停', () => {
  const x = p(1, '2027-03-03', '2027-03-06');
  assert.equal(pauseState(x, '2027-03-02'), 'upcoming');
  assert.equal(pauseState(x, '2027-03-03'), 'active');
  assert.equal(pauseState(x, '2027-03-06'), 'active');
  assert.equal(pauseState(x, '2027-03-07'), 'returned');
  assert.equal(pauseState(p(2, '2027-03-03', '2027-03-06', { date: '2027-03-01' }), '2027-03-04'), 'cancelled');
  const o = order([x]);
  assert.equal(pauseOn(o, '2027-03-02'), null);
  assert.equal(pauseOn(o, '2027-03-04').id, 1);
});

test('AC3 回园日当天能改，第二天起不能；已撤销、已结束、已作废的不能改', () => {
  const x = p(1, '2027-03-03', '2027-03-06');
  const o = order([x]);
  assert.equal(editableReason(o, x, '2027-03-06', 'awaiting_pickup'), null);
  assert.equal(editableReason(o, x, '2027-03-06', 'pending_disposal'), null);
  assert.deepEqual(editableReason(o, x, '2027-03-07', 'awaiting_pickup'), {
    code: 'PAUSE_LOCKED', reason: 'returned', message: '回园日期（2027年3月6日）已过，这次暂停不能再修改或撤销',
  });
  const c = p(2, '2027-04-01', '2027-04-03', { date: '2027-03-20' });
  assert.deepEqual(editableReason(order([c]), c, '2027-03-21', 'awaiting_pickup'), {
    code: 'PAUSE_LOCKED', reason: 'cancelled', message: '这次暂停已撤销，不能再修改或撤销',
  });
  assert.deepEqual(editableReason(o, x, '2027-03-05', 'closed'), { code: 'ORDER_STATE_CONFLICT', message: '该单已结束，不能修改参展暂停' });
  assert.deepEqual(editableReason(o, x, '2027-03-05', 'voided'), { code: 'ORDER_STATE_CONFLICT', message: '该单已作废，不能修改参展暂停' });
});
