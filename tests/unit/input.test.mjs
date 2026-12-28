import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCheckout, parseLogin, parseNewOrder, parseNotice, parseRenewal } from '../../src/server/input.mjs';

const body = (over = {}) => ({
  id: 'JY26QS0001', nursery: 'QS', orderedOn: '2026-12-01', checkIn: '2026-12-01', pickupDate: '2026-12-10',
  pots: [{ diameterCm: 30, dailyPrice: 4.5 }], ...over,
});
const msgs = (r) => r.problems.map((p) => `${p.field}:${p.message}`);

test('合法输入规范化为普通十进制文字', () => {
  const r = parseNewOrder(body({ pots: [{ diameterCm: 30, dailyPrice: 4.15 }, { diameterCm: '40', dailyPrice: '4.15' }, { diameterCm: 30, dailyPrice: 1e-7 }] }));
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.value.pots, [
    { position: 1, diameterCm: '30', dailyPrice: '4.15' },
    { position: 2, diameterCm: '40', dailyPrice: '4.15' },
    { position: 3, diameterCm: '30', dailyPrice: '0.0000001' },
  ]);
});

test('AC15 现有规则的消息原文', () => {
  assert.deepEqual(msgs(parseNewOrder(body({ pickupDate: '2026-11-30' }))), ['pickupDate:约定取回日不能早于进园日']);
  assert.deepEqual(msgs(parseNewOrder(body({ pots: [] }))), ['pots:至少要有一盆']);
  assert.deepEqual(msgs(parseNewOrder(body({ id: '' }))), ['id:缺少 id']);
});

test('AC-119 盆径、日单价的非法类型都按现有消息拒收', () => {
  for (const bad of ['Infinity', true, [5], '1e3', '-1', -1, 0, '0.00', null, {}]) {
    const r = parseNewOrder(body({ pots: [{ diameterCm: 30, dailyPrice: bad }] }));
    assert.deepEqual(msgs(r), ['pots[0]:每盆要有大于 0 的盆径和日单价'], `日单价 ${JSON.stringify(bad)}`);
    const s = parseNewOrder(body({ pots: [{ diameterCm: bad, dailyPrice: 4 }] }));
    assert.deepEqual(msgs(s), ['pots[0]:每盆要有大于 0 的盆径和日单价'], `盆径 ${JSON.stringify(bad)}`);
  }
});

test('AC-119 某一盆为 null 或数组', () => {
  assert.deepEqual(msgs(parseNewOrder(body({ pots: [null] }))), ['pots[0]:每盆要有大于 0 的盆径和日单价']);
  assert.deepEqual(msgs(parseNewOrder(body({ pots: [{ diameterCm: 30, dailyPrice: 4 }, [30, 4]] }))), ['pots[1]:每盆要有大于 0 的盆径和日单价']);
});

test('AC-119 单号、苗圃必须是文字', () => {
  assert.deepEqual(msgs(parseNewOrder(body({ id: 123 }))), ['id:id 必须是文字']);
  assert.deepEqual(msgs(parseNewOrder(body({ nursery: ['QS'] }))), ['nursery:nursery 必须是文字']);
});

test('AC-119 日期为数组、数字或日历上不存在', () => {
  assert.deepEqual(msgs(parseNewOrder(body({ checkIn: ['2026-12-01'] }))), ['checkIn:checkIn 不是 YYYY-MM-DD 格式']);
  assert.deepEqual(msgs(parseNewOrder(body({ orderedOn: 20261201 }))), ['orderedOn:orderedOn 不是 YYYY-MM-DD 格式']);
  assert.deepEqual(msgs(parseNewOrder(body({ pickupDate: '2026-02-30' }))), ['pickupDate:pickupDate 不是 YYYY-MM-DD 格式']);
  assert.deepEqual(msgs(parseNewOrder(body({ pickupDate: '2026/12/10' }))), ['pickupDate:pickupDate 不是 YYYY-MM-DD 格式']);
});

test('多个问题一并列出', () => {
  const r = parseNewOrder(body({ id: 5, nursery: '', checkIn: '2026-12-20', pots: [{ diameterCm: 0, dailyPrice: 4 }] }));
  assert.deepEqual(msgs(r), [
    'id:id 必须是文字', 'nursery:缺少 nursery', 'pickupDate:约定取回日不能早于进园日', 'pots[0]:每盆要有大于 0 的盆径和日单价',
  ]);
});

test('通知日期、出园日', () => {
  assert.deepEqual(msgs(parseNotice({})), ['date:缺少 通知日期']);
  assert.deepEqual(msgs(parseNotice({ date: ['2026-12-01'] })), ['date:通知日期 不是 YYYY-MM-DD 格式']);
  assert.deepEqual(msgs(parseCheckout({ date: 20261201 })), ['date:出园日 不是 YYYY-MM-DD 格式']);
  assert.deepEqual(parseCheckout({ date: '2026-12-04' }).value, { date: '2026-12-04' });
});

test('续寄输入', () => {
  assert.deepEqual(msgs(parseRenewal({ newId: 7, renewDate: [1], pickupDate: '' })), [
    'newId:续寄单号 必须是文字', 'renewDate:续寄日 不是 YYYY-MM-DD 格式', 'pickupDate:缺少 新的约定取回日',
  ]);
  const ok = parseRenewal({ newId: 'JY2', renewDate: '2026-12-20', pickupDate: '2027-01-10' });
  assert.deepEqual(ok, { problems: [], value: { newId: 'JY2', renewDate: '2026-12-20', pickupDate: '2027-01-10' } });
});

test('登录输入', () => {
  assert.deepEqual(msgs(parseLogin({ login: '', password: 5 })), ['login:请填写账号', 'password:请填写密码']);
});
