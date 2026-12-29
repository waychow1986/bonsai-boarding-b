// 作废（002 编码计划 8.2：AC11～AC13、AC-101、AC-105、AC-106）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderBody, useServer } from './helpers.mjs';

const { as, logs } = useServer();

const create = async (over = {}, today = '2026-12-01') => {
  const r = await as('front', today, 'POST', '/api/orders', orderBody(over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const voidIt = (id, today, reason, who = 'sup') => as(who, today, 'POST', `/api/orders/${id}/void`, { reason });
const detail = (id, today, who = 'front') => as(who, today, 'GET', `/api/orders/${id}`);

test('002 AC11 主管作废：状态已作废，记下日期（当天）、原因（去掉首尾空白）与操作人；之后没有可办的操作', async () => {
  const id = await create({ nursery: 'VA' });
  const r = await voidIt(id, '2026-12-05', '  客户取消寄养，单子下错了  ');
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.status, r.body.statusLabel], ['voided', '已作废']);
  assert.deepEqual(r.body.void, { date: '2026-12-05', reason: '客户取消寄养，单子下错了', by: { name: '测试主管' } });
  assert.deepEqual(Object.entries(r.body.actions).filter(([k]) => k.startsWith('can')).map(([, v]) => v), Array(7).fill(false));
  assert.deepEqual(r.body.noteFacts.voidedBy, { name: '测试主管' });
  assert.equal(r.body.settlement, null);
});

test('002 AC12 前台作废与作废预览被拒（403，先于其他判断），单子不变；前台的作废不可用', async () => {
  const id = await create();
  const d = await detail(id, '2026-12-05');
  assert.deepEqual([d.body.actions.canVoid, d.body.actions.voidDisabledReason], [false, '只有主管能作废']);
  const r = await voidIt(id, '2026-12-05', '下错了', 'front');
  assert.deepEqual([r.status, r.body.error.code, r.body.error.message], [403, 'FORBIDDEN_ROLE', '只有主管能作废']);
  assert.equal((await voidIt(id, '2026-12-05', '', 'front')).status, 403);
  assert.equal((await as('front', '2026-12-05', 'GET', `/api/orders/${id}/void-preview`)).status, 403);
  const after = await detail(id, '2026-12-05');
  assert.deepEqual([after.body.status, after.body.void], ['boarding', null]);
  assert.equal((await detail(id, '2026-12-05', 'sup')).body.actions.canVoid, true);
});

test('002 AC11 原因为空、只有空白、不是文字、超过 200 字时 400；已结束、已作废的 409', async () => {
  const id = await create();
  for (const [reason, msg] of [['', '请填写作废原因'], ['   ', '请填写作废原因'], [5, '作废原因 必须是文字'], ['字'.repeat(201), '作废原因最多 200 字，现在 201 字']]) {
    const r = await voidIt(id, '2026-12-05', reason);
    assert.deepEqual([r.status, r.body.error.problems], [400, [{ field: 'reason', message: msg }]], String(reason));
  }
  assert.equal((await voidIt(id, '2026-12-05', '字'.repeat(200))).status, 200);
  const again = await voidIt(id, '2026-12-05', '再作废一次');
  assert.deepEqual([again.status, again.body.error.status, again.body.error.message], [409, 'voided', '该单已作废，不能作废']);
  const closed = await create();
  await as('front', '2026-12-05', 'POST', `/api/orders/${closed}/checkout`, { date: '2026-12-05' });
  const c = await voidIt(closed, '2026-12-06', '下错了');
  assert.deepEqual([c.status, c.body.error.message], [409, '该单已结束，不能作废']);
  // 待处置的单子可以作废
  const pend = await create();
  await as('front', '2026-12-10', 'POST', `/api/orders/${pend}/notices`, { date: '2026-12-10' });
  await as('front', '2026-12-15', 'POST', `/api/orders/${pend}/notices`, { date: '2026-12-15' });
  await as('sup', '2027-01-17', 'POST', `/api/orders/${pend}/transfer`, {});
  assert.equal((await voidIt(pend, '2027-01-18', '客户放弃')).status, 200);
});

test('002 AC13 作废后其他操作都 409“该单已作废，不能…”，单子不变', async () => {
  await create({ nursery: 'VX' });
  const id = await create();
  const p = await as('front', '2026-12-02', 'POST', `/api/orders/${id}/pauses`, { start: '2026-12-20', end: '2026-12-22' });
  const pid = p.body.pauses[0].id;
  await voidIt(id, '2026-12-03', '下错了');
  const today = '2026-12-12';
  const cases = [
    ['front', 'POST', 'notices', { date: today }, '该单已作废，不能记录通知'],
    ['front', 'POST', 'pauses', { start: '2026-12-25', end: '2026-12-26' }, '该单已作废，不能登记参展暂停'],
    ['front', 'POST', `pauses/${pid}/end`, { end: '2026-12-23' }, '该单已作废，不能修改参展暂停'],
    ['front', 'POST', `pauses/${pid}/cancel`, {}, '该单已作废，不能撤销参展暂停'],
    ['front', 'POST', 'checkout', { date: today }, '该单已作废，不能登记出园'],
    ['front', 'GET', `checkout-preview?date=${today}`, undefined, '该单已作废，不能登记出园'],
    ['front', 'POST', 'renewals', { renewDate: today, pickupDate: '2027-01-01' }, '该单已作废，不能续寄'],
    ['front', 'POST', 'moves', { nursery: 'VX' }, '该单已作废，不能转苗圃'],
    ['front', 'GET', 'move-preview?nursery=VX', undefined, '该单已作废，不能转苗圃'],
    ['sup', 'POST', 'transfer', {}, '该单已作废，不能转待处置'],
  ];
  for (const [who, method, path, body, message] of cases) {
    const r = await as(who, today, method, `/api/orders/${id}/${path}`, body);
    assert.deepEqual([r.status, r.body.error.status, r.body.error.message], [409, 'voided', message], path);
  }
  const d = await detail(id, today);
  assert.deepEqual([d.body.status, d.body.notices.length, d.body.pauses[0].end, d.body.pauses[0].editable, d.body.nursery], ['voided', 0, '2026-12-22', false, 'QS']);
});

test('002 AC11 AC-105 列表：“已作废”标签筛出它，其他状态不计入，“全部”含；按单号查找能找到', async () => {
  const nursery = 'VL';
  const a = await create({ nursery });
  const b = await create({ nursery });
  await voidIt(a, '2026-12-05', '下错了');
  const all = await as('front', '2026-12-05', 'GET', `/api/orders?nursery=${nursery}`);
  assert.deepEqual(all.body.statusCounts, { all: 2, boarding: 1, awaiting_pickup: 0, custody: 0, pending_disposal: 0, closed: 0, voided: 1 });
  assert.deepEqual(all.body.items.map((o) => [o.id, o.status]), [[b, 'boarding'], [a, 'voided']]);
  const voided = await as('front', '2026-12-05', 'GET', `/api/orders?nursery=${nursery}&status=voided`);
  assert.deepEqual(voided.body.items.map((o) => [o.id, o.statusLabel, o.noteFacts.voidedOn]), [[a, '已作废', '2026-12-05']]);
  const boarding = await as('front', '2026-12-05', 'GET', `/api/orders?nursery=${nursery}&status=boarding`);
  assert.deepEqual(boarding.body.items.map((o) => o.id), [b]);
  assert.deepEqual((await as('front', '2026-12-05', 'GET', `/api/orders?q=${a}`)).body.items.map((o) => o.status), ['voided']);
  const bad = await as('front', '2026-12-05', 'GET', '/api/orders?status=VOIDED');
  assert.deepEqual([bad.status, bad.body.error.param], [400, 'status']);
  assert.equal(bad.text.includes('VOIDED'), false);
});

test('002 AC-101 作废续寄单：预览与保存一致，原单按续寄日出园结算（含暂停），办理人为作废的主管', async () => {
  const a = await create({ nursery: 'VR' });
  await as('front', '2026-12-02', 'POST', `/api/orders/${a}/pauses`, { start: '2026-12-03', end: '2026-12-05' });
  const r = await as('front', '2026-12-20', 'POST', `/api/orders/${a}/renewals`, { renewDate: '2026-12-20', pickupDate: '2027-01-10' });
  const b = r.body.id;
  const preview = await as('sup', '2026-12-22', 'GET', `/api/orders/${b}/void-preview`);
  assert.equal(preview.status, 200);
  assert.deepEqual(preview.body.original, { id: a, renewedOn: '2026-12-20' });
  // 手算：12 月 2～20 日 19 天，暂停 3 天，原价 13 天 52 + 代管 3 天 24 = 76
  const s = preview.body.settlement;
  assert.deepEqual([s.totalCareDays, s.pausedDays, s.total, s.checkOutDate], [16, 3, '76.0', '2026-12-20']);
  assert.equal((await detail(a, '2026-12-22')).body.checkOut, null);

  const v = await voidIt(b, '2026-12-22', '续寄单下错了');
  assert.deepEqual([v.status, v.body.status, v.body.settlement], [200, 'voided', null]);
  const orig = await detail(a, '2026-12-22');
  assert.deepEqual(orig.body.checkOut, { date: '2026-12-20', by: { name: '测试主管' }, reason: 'renewal_voided' });
  assert.deepEqual(orig.body.settlement, s);
  assert.deepEqual([orig.body.status, orig.body.voidedRenewal, orig.body.renewal.to], ['closed', { id: b }, b]);
  // 原单已结束：不能再出园
  assert.equal((await as('front', '2026-12-22', 'POST', `/api/orders/${a}/checkout`, { date: '2026-12-22' })).status, 409);
  // 不是续寄单的预览
  const plain = await create();
  assert.deepEqual((await as('sup', '2026-12-05', 'GET', `/api/orders/${plain}/void-preview`)).body, { original: null, settlement: null });
});

test('002 AC-101 三张单的续寄链作废链尾：前面两段合并结算，按全链判断 3 天保底', async () => {
  const a = await create({ nursery: 'VS', pickupDate: '2026-12-01' });
  const b = (await as('front', '2026-12-02', 'POST', `/api/orders/${a}/renewals`, { renewDate: '2026-12-02', pickupDate: '2026-12-02' })).body.id;
  const c = (await as('front', '2026-12-03', 'POST', `/api/orders/${b}/renewals`, { renewDate: '2026-12-03', pickupDate: '2026-12-10' })).body.id;
  assert.equal((await voidIt(c, '2026-12-04', '下错了')).status, 200);
  const mid = await detail(b, '2026-12-04');
  const s = mid.body.settlement;
  assert.deepEqual([s.merged, s.segments.map((g) => g.orderId), s.totalCareDays, s.minimum.topUpDays, s.total], [true, [a, b], 2, 1, '12.0']);
  assert.equal((await detail(a, '2026-12-04')).body.settledAt, b);
});

test('002 AC-106 作废原因不出现在服务日志中', async () => {
  const id = await create();
  const reason = `原因含客户情况-${Math.random().toString(36).slice(2)}`;
  assert.equal((await voidIt(id, '2026-12-05', reason)).status, 200);
  await voidIt(id, '2026-12-05', reason);
  assert.ok(logs.some((l) => l.includes('/api/orders/:id/void')));
  assert.equal(logs.join('\n').includes(reason), false);
});
