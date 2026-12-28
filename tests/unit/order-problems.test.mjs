import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, createOrder, findOrder, orderProblems } from '../../src/orders.mjs';

const input = (over = {}) => ({
  id: 'JY26QS0001', nursery: 'QS', orderedOn: '2026-04-01', checkIn: '2026-04-02', pickupDate: '2026-04-20',
  pots: [{ diameterCm: 32, dailyPrice: 4.5 }], ...over,
});

test('合法输入没有问题', () => {
  assert.deepEqual(orderProblems(input()), []);
});

test('列出全部问题，顺序与原来的判断顺序一致', () => {
  const problems = orderProblems({ id: '', nursery: 'QS', orderedOn: '2026/04/01', checkIn: '2026-04-05', pickupDate: '2026-04-01', pots: [] });
  assert.deepEqual(problems, [
    { field: 'id', message: '缺少 id' },
    { field: 'orderedOn', message: 'orderedOn 不是 YYYY-MM-DD 格式' },
    { field: 'pickupDate', message: '约定取回日不能早于进园日' },
    { field: 'pots', message: '至少要有一盆' },
  ]);
});

test('缺少的字段不再报格式问题', () => {
  const problems = orderProblems(input({ checkIn: undefined }));
  assert.deepEqual(problems, [{ field: 'checkIn', message: '缺少 checkIn' }]);
});

test('每一盆的问题按序号列出', () => {
  const problems = orderProblems(input({ pots: [{ diameterCm: 30, dailyPrice: 4 }, { diameterCm: 0, dailyPrice: 4 }, { diameterCm: 30, dailyPrice: -1 }] }));
  assert.deepEqual(problems, [
    { field: 'pots[1]', message: '每盆要有大于 0 的盆径和日单价' },
    { field: 'pots[2]', message: '每盆要有大于 0 的盆径和日单价' },
  ]);
});

test('createOrder 对日历上不存在的日期照旧接受（对外行为不变）', () => {
  const store = createStore();
  createOrder(store, input({ orderedOn: '2026-02-30' }));
  assert.equal(findOrder(store, 'JY26QS0001').orderedOn, '2026-02-30');
});

test('createOrder 抛出的仍是第一条问题', () => {
  const store = createStore();
  assert.throws(() => createOrder(store, input({ nursery: '', pickupDate: '2026-04-01' })), { message: '缺少 nursery' });
  assert.throws(() => createOrder(store, input({ pickupDate: '2026-04-01' })), { message: '约定取回日不能早于进园日' });
});

test('缺少 id 且某一盆为 null 时先报缺少 id，不抛 TypeError', () => {
  const store = createStore();
  assert.throws(() => createOrder(store, input({ id: undefined, pots: [null] })), { message: '缺少 id' });
  const problems = orderProblems(input({ id: undefined, pots: [null] }));
  assert.deepEqual(problems[0], { field: 'id', message: '缺少 id' });
});

test('其他字段齐全、某一盆为 null 时报现有消息且不保存', () => {
  const store = createStore();
  assert.throws(() => createOrder(store, input({ pots: [null] })), { message: '每盆要有大于 0 的盆径和日单价' });
  assert.equal(findOrder(store, 'JY26QS0001'), null);
});
