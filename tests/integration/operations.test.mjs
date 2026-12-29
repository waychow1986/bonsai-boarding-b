import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, orderBody, uid, useServer } from './helpers.mjs';

const { env, as, request, login } = useServer();

const create = async (id, over = {}) => {
  const r = await as('front', '2026-12-01', 'POST', '/api/orders', orderBody(id, over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const notice = (id, date, today = date, who = 'front') => as(who, today, 'POST', `/api/orders/${id}/notices`, { date });
const detail = (id, today, who = 'front') => as(who, today, 'GET', `/api/orders/${id}`);

test('AC1 登记出园：3 个养护日、13.5 元，合计 13.5', async () => {
  const id = uid('AC1');
  await create(id, { pots: [{ diameterCm: 30, dailyPrice: 4.5 }] });
  const r = await as('front', '2026-12-04', 'POST', `/api/orders/${id}/checkout`, { date: '2026-12-04' });
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'closed');
  assert.deepEqual(r.body.checkOut, { date: '2026-12-04', by: { name: '测试前台' } });
  assert.equal(r.body.settlement.pots[0].amount, '13.5');
  assert.equal(r.body.settlement.pots[0].baseDays, 3);
  assert.equal(r.body.settlement.total, '13.5');
  // 已出园的单子一直显示出园时存下的结算
  assert.deepEqual((await detail(id, '2027-03-01')).body.settlement, r.body.settlement);
});

test('AC6 状态随日期变化，列表与详情一致', async () => {
  const id = uid('AC6');
  await create(id);
  for (const [day, status] of [['2026-12-09', 'boarding'], ['2026-12-10', 'awaiting_pickup'], ['2026-12-17', 'awaiting_pickup'], ['2026-12-18', 'custody']]) {
    assert.equal((await detail(id, day)).body.status, status, day);
    const list = await as('front', day, 'GET', `/api/orders?q=${id}`);
    assert.equal(list.body.items[0].status, status, day);
  }
  await as('front', '2026-12-20', 'POST', `/api/orders/${id}/checkout`, { date: '2026-12-20' });
  assert.equal((await detail(id, '2026-12-21')).body.statusLabel, '已结束');
});

test('AC7 状态筛选：每种状态恰好列出该状态的全部单子；SQL 与领域函数判断一致', async () => {
  const p = uid('AC7');
  const today = '2027-01-17';
  await create(`${p}-BOARD`, { pickupDate: '2027-01-30' });
  await create(`${p}-AWAIT`, { pickupDate: '2027-01-15' });
  await create(`${p}-CUST`);
  await create(`${p}-PEND`);
  await notice(`${p}-PEND`, '2026-12-10');
  await notice(`${p}-PEND`, '2026-12-15');
  assert.equal((await as('sup', today, 'POST', `/api/orders/${p}-PEND/transfer`, {})).status, 200);
  await create(`${p}-OUT`);
  await as('front', '2026-12-05', 'POST', `/api/orders/${p}-OUT/checkout`, { date: '2026-12-05' });
  await create(`${p}-ORIG`);
  assert.equal((await as('front', '2026-12-20', 'POST', `/api/orders/${p}-ORIG/renewals`, { newId: `${p}-RENEW`, renewDate: '2026-12-20', pickupDate: '2027-02-01' })).status, 201);

  const expected = {
    boarding: [`${p}-RENEW`, `${p}-BOARD`], awaiting_pickup: [`${p}-AWAIT`], custody: [`${p}-CUST`],
    pending_disposal: [`${p}-PEND`], closed: [`${p}-ORIG`, `${p}-OUT`],
  };
  const all = await as('front', today, 'GET', `/api/orders?q=${p}`);
  assert.equal(all.body.total, 7);
  for (const [status, ids] of Object.entries(expected)) {
    const r = await as('front', today, 'GET', `/api/orders?q=${p}&status=${status}`);
    assert.deepEqual(r.body.items.map((o) => o.id).sort(), [...ids].sort(), status);
    assert.equal(r.body.statusCounts[status], ids.length);
    for (const item of r.body.items) {
      assert.equal(item.status, status);
      assert.equal((await detail(item.id, today)).body.status, status);
    }
  }
  const pend = all.body.items.find((o) => o.id === `${p}-PEND`);
  assert.deepEqual(pend.noteFacts.transferredBy, { name: '测试主管' });
  const renew = all.body.items.find((o) => o.id === `${p}-RENEW`);
  assert.equal(renew.renewedFrom, `${p}-ORIG`);
});

test('AC9、AC-102 通知记录：按日期列出，同一天可记两条，显示记录人；没有删改接口', async () => {
  const id = uid('AC9');
  await create(id);
  assert.equal((await notice(id, '2026-12-15', '2026-12-16')).status, 201);
  assert.equal((await notice(id, '2026-12-10', '2026-12-16', 'sup')).status, 201);
  const r = await notice(id, '2026-12-15', '2026-12-16');
  assert.deepEqual(r.body.notices.map((n) => [n.date, n.recordedBy.name, n.countsForTransfer]), [
    ['2026-12-10', '测试主管', true], ['2026-12-15', '测试前台', true], ['2026-12-15', '测试前台', true],
  ]);
  const cookie = await login('sup');
  const noticeId = r.body.notices[0].id;
  assert.ok([404, 405].includes((await request('DELETE', `/api/orders/${id}/notices/${noticeId}`, { cookie })).status));
  assert.ok([404, 405].includes((await request('PUT', `/api/orders/${id}/notices`, { cookie, body: {} })).status));
  assert.equal((await detail(id, '2026-12-16')).body.notices.length, 3);
});

test('AC-101 通知日期范围；已结束的单子不能再记', async () => {
  const id = uid('A101');
  await create(id);
  const early = await notice(id, '2026-11-30', '2026-12-05');
  assert.equal(early.status, 400);
  assert.deepEqual(early.body.error.problems, [{ field: 'date', message: '通知日期不能早于进园日' }]);
  const future = await notice(id, '2026-12-06', '2026-12-05');
  assert.deepEqual(future.body.error.problems, [{ field: 'date', message: '通知日期不能晚于今天' }]);
  assert.equal((await notice(id, '2026-12-01', '2026-12-05')).status, 201);
  await as('front', '2026-12-05', 'POST', `/api/orders/${id}/checkout`, { date: '2026-12-05' });
  const closed = await notice(id, '2026-12-05', '2026-12-05');
  assert.equal(closed.status, 409);
  assert.equal(closed.body.error.status, 'closed');
  assert.equal(closed.body.error.message, '该单已结束，不能记录通知');
  // 类型不对
  const bad = await as('front', '2026-12-05', 'POST', `/api/orders/${uid()}/notices`, { date: ['2026-12-01'] });
  assert.equal(bad.status, 404);
});

test('AC10 1 月 16 日转待处置被拒仍为代管；1 月 17 日转入；AC-111 记录转入人与日期', async () => {
  const id = uid('AC10');
  await create(id);
  await notice(id, '2026-12-10');
  await notice(id, '2026-12-15');
  const refused = await as('sup', '2027-01-16', 'POST', `/api/orders/${id}/transfer`, {});
  assert.equal(refused.status, 422);
  assert.equal(refused.body.error.code, 'TRANSFER_CONDITIONS_NOT_MET');
  assert.equal(refused.body.error.status, 'custody');
  assert.equal((await detail(id, '2027-01-16')).body.status, 'custody');
  const ok = await as('sup', '2027-01-17', 'POST', `/api/orders/${id}/transfer`, {});
  assert.equal(ok.status, 200);
  assert.equal(ok.body.status, 'pending_disposal');
  assert.deepEqual(ok.body.transfer, { date: '2027-01-17', by: { name: '测试主管' } });
  // 再转一次：已经是待处置
  const again = await as('sup', '2027-01-18', 'POST', `/api/orders/${id}/transfer`, {});
  assert.equal(again.status, 422);
  assert.equal(again.body.error.status, 'pending_disposal');
});

test('AC11 天数不够：第 24 个代管养护日被拒，给出最早日期', async () => {
  const id = uid('AC11');
  await create(id);
  await notice(id, '2026-12-10');
  await notice(id, '2026-12-15');
  const r = await as('sup', '2027-01-10', 'POST', `/api/orders/${id}/transfer`, {});
  assert.equal(r.status, 422);
  assert.equal(r.body.error.shortfalls.length, 1);
  assert.match(r.body.error.shortfalls[0].message, /第 24 个，还差 7 天，最早 2027年1月17日 可以转/);
  assert.equal((await detail(id, '2027-01-10')).body.status, 'custody');
});

test('AC12 通知不够：相隔 4 天还差 1 天，12 月 9 日不计', async () => {
  const id = uid('AC12');
  await create(id);
  for (const d of ['2026-12-09', '2026-12-12', '2026-12-16']) assert.equal((await notice(id, d)).status, 201);
  const r = await as('sup', '2027-01-17', 'POST', `/api/orders/${id}/transfer`, {});
  assert.equal(r.status, 422);
  assert.deepEqual(r.body.error.shortfalls.map((s) => s.key), ['noticeSpan']);
  assert.match(r.body.error.shortfalls[0].message, /12月12日与12月16日相隔 4 天，还差 1 天/);
  const d = await detail(id, '2027-01-17');
  assert.deepEqual(d.body.notices.map((n) => n.countsForTransfer), [false, true, true]);
  assert.match(d.body.transferCheck.conditions.find((c) => c.key === 'noticeCount').detail, /12月9日的通知早于约定取回日，不计/);
});

test('AC13 前台直接提交转待处置得 403，状态不变；详情给出不可用原因', async () => {
  const id = uid('AC13');
  await create(id);
  await notice(id, '2026-12-10');
  await notice(id, '2026-12-15');
  const r = await as('front', '2027-01-17', 'POST', `/api/orders/${id}/transfer`, {});
  assert.equal(r.status, 403);
  assert.deepEqual(r.body.error, { code: 'FORBIDDEN_ROLE', message: '只有主管能转待处置' });
  const d = await detail(id, '2027-01-17');
  assert.equal(d.body.status, 'custody');
  assert.equal(d.body.actions.canTransfer, false);
  assert.equal(d.body.actions.transferDisabledReason, '只有主管能转待处置');
  assert.equal((await detail(id, '2027-01-17', 'sup')).body.actions.canTransfer, true);
});

test('AC14 续寄合并结算：原单已结束并显示续寄单号，续寄单同盆栽，出园时 152.0', async () => {
  const id = uid('AC14');
  const newId = `${id}-R`;
  await create(id);
  const r = await as('front', '2026-12-20', 'POST', `/api/orders/${id}/renewals`, { newId, renewDate: '2026-12-20', pickupDate: '2027-01-10' });
  assert.equal(r.status, 201);
  assert.equal(r.body.id, newId);
  assert.equal(r.body.renewedFrom, id);
  assert.deepEqual([r.body.nursery, r.body.orderedOn, r.body.checkIn, r.body.pickupDate], ['QS', '2026-12-20', '2026-12-20', '2027-01-10']);
  assert.deepEqual(r.body.pots.map((p) => [p.diameterCm, p.dailyPrice]), [['30', '4']]);
  const orig = await detail(id, '2026-12-21');
  assert.equal(orig.body.status, 'closed');
  assert.deepEqual(orig.body.renewal, { to: newId, date: '2026-12-20', by: { name: '测试前台' } });
  assert.equal((await detail(newId, '2026-12-21')).body.status, 'boarding');

  const out = await as('front', '2027-01-05', 'POST', `/api/orders/${newId}/checkout`, { date: '2027-01-05' });
  assert.equal(out.status, 200);
  const s = out.body.settlement;
  assert.equal(s.merged, true);
  assert.equal(s.total, '152.0');
  assert.deepEqual(s.segments.map((g) => [g.orderId, g.endReason, g.careDays]), [[id, 'renewal', 19], [newId, 'checkout', 16]]);
  assert.deepEqual(out.body.chain.map((c) => [c.id, c.endReason, c.current]), [[id, 'renewal', false], [newId, 'checkout', true]]);
  assert.equal((await detail(id, '2027-01-06')).body.settledAt, newId);
  // 原单不能再出园、续寄、记通知
  assert.equal((await as('front', '2027-01-06', 'POST', `/api/orders/${id}/checkout`, { date: '2027-01-06' })).status, 409);
});

test('AC-107 续寄日期规则', async () => {
  const id = uid('A107');
  await create(id);
  const today = '2026-12-28';
  const renew = (body) => as('front', today, 'POST', `/api/orders/${id}/renewals`, { newId: `${id}-R`, ...body });
  const first = (r) => r.body.error.problems.map((p) => p.message);
  assert.deepEqual(first(await renew({ renewDate: '2026-12-09', pickupDate: '2027-01-10' })), ['续寄日不能早于原单约定取回日']);
  assert.deepEqual(first(await renew({ renewDate: '2026-12-29', pickupDate: '2027-01-10' })), ['续寄日不能晚于今天']);
  assert.deepEqual(first(await renew({ renewDate: '2026-12-20', pickupDate: '2026-12-19' })), ['新的约定取回日不能早于续寄日']);
  const dupId = uid('A107D');
  await create(dupId);
  const dup = await as('front', today, 'POST', `/api/orders/${id}/renewals`, { newId: dupId, renewDate: '2026-12-20', pickupDate: '2026-12-20' });
  assert.deepEqual(dup.body.error.problems, [{ field: 'newId', message: `寄养单 ${dupId} 已存在` }]);
  const types = await as('front', today, 'POST', `/api/orders/${id}/renewals`, { newId: 5, renewDate: [1], pickupDate: 20270101 });
  assert.equal(types.status, 400);
  assert.deepEqual(first(types), ['续寄单号 必须是文字', '续寄日 不是 YYYY-MM-DD 格式', '新的约定取回日 不是 YYYY-MM-DD 格式']);
  assert.equal((await renew({ renewDate: '2026-12-20', pickupDate: '2026-12-20' })).status, 201);

  const boarding = uid('A107B');
  await create(boarding, { pickupDate: '2027-02-01' });
  const r = await as('front', today, 'POST', `/api/orders/${boarding}/renewals`, { newId: `${boarding}-R`, renewDate: today, pickupDate: '2027-03-01' });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.status, 'boarding');
  assert.equal((await detail(boarding, today)).body.actions.canRenew, false);

  const pend = uid('A107P');
  await create(pend);
  await notice(pend, '2026-12-10');
  await notice(pend, '2026-12-15');
  await as('sup', '2027-01-17', 'POST', `/api/orders/${pend}/transfer`, {});
  const early = await as('front', '2027-01-20', 'POST', `/api/orders/${pend}/renewals`, { newId: `${pend}-R`, renewDate: '2027-01-16', pickupDate: '2027-02-01' });
  assert.deepEqual(first(early), ['续寄日不能早于转待处置日']);
});

test('AC-108 两次续寄后出园：三段合并 152.0', async () => {
  const id = uid('A108');
  await create(id);
  assert.equal((await as('front', '2026-12-20', 'POST', `/api/orders/${id}/renewals`, { newId: `${id}-R1`, renewDate: '2026-12-20', pickupDate: '2026-12-25' })).status, 201);
  assert.equal((await as('front', '2026-12-27', 'POST', `/api/orders/${id}-R1/renewals`, { newId: `${id}-R2`, renewDate: '2026-12-27', pickupDate: '2027-01-10' })).status, 201);
  const out = await as('front', '2027-01-05', 'POST', `/api/orders/${id}-R2/checkout`, { date: '2027-01-05' });
  assert.equal(out.body.settlement.total, '152.0');
  assert.equal(out.body.settlement.segments.length, 3);
  assert.equal(out.body.chain.length, 3);
  const middle = await detail(`${id}-R1`, '2027-01-06');
  assert.deepEqual(middle.body.chain.map((c) => c.current), [false, true, false]);
  assert.equal(middle.body.settledAt, `${id}-R2`);
});

test('AC-109 续寄单转待处置只看自己的通知', async () => {
  const id = uid('A109');
  await create(id);
  await notice(id, '2026-12-10', '2026-12-16');
  await notice(id, '2026-12-15', '2026-12-16');
  await as('front', '2026-12-20', 'POST', `/api/orders/${id}/renewals`, { newId: `${id}-R`, renewDate: '2026-12-20', pickupDate: '2026-12-25' });
  const r = await as('sup', '2027-02-01', 'POST', `/api/orders/${id}-R/transfer`, {});
  assert.equal(r.status, 422);
  assert.match(r.body.error.shortfalls[0].message, /有效通知 0 次，还差 2 次/);
});

test('AC-110 主管能做前台的全部操作', async () => {
  const id = uid('A110');
  assert.equal((await as('sup', '2026-12-01', 'POST', '/api/orders', orderBody(id))).status, 201);
  assert.equal((await notice(id, '2026-12-12', '2026-12-12', 'sup')).status, 201);
  assert.equal((await as('sup', '2026-12-12', 'POST', `/api/orders/${id}/renewals`, { newId: `${id}-R`, renewDate: '2026-12-12', pickupDate: '2026-12-30' })).status, 201);
  assert.equal((await as('sup', '2026-12-14', 'POST', `/api/orders/${id}-R/checkout`, { date: '2026-12-14' })).status, 200);
});

test('AC-115 出园日范围；出园后没有出园、续寄操作；AC8 待处置期间计价', async () => {
  const id = uid('A115');
  await create(id);
  const early = await as('front', '2026-12-05', 'POST', `/api/orders/${id}/checkout`, { date: '2026-11-30' });
  assert.deepEqual(early.body.error.problems, [{ field: 'date', message: '出园日不能早于进园日' }]);
  const future = await as('front', '2026-12-05', 'POST', `/api/orders/${id}/checkout`, { date: '2026-12-06' });
  assert.deepEqual(future.body.error.problems, [{ field: 'date', message: '出园日不能晚于今天' }]);

  const pend = uid('AC8');
  await create(pend);
  await notice(pend, '2026-12-10');
  await notice(pend, '2026-12-15');
  await as('sup', '2027-01-17', 'POST', `/api/orders/${pend}/transfer`, {});
  const out = await as('front', '2027-01-20', 'POST', `/api/orders/${pend}/checkout`, { date: '2027-01-20' });
  assert.equal(out.status, 200);
  const rows = out.body.settlement.segments[0].rows.map((r) => [r.status, r.days, r.surcharged, r.potAmounts[0]]);
  assert.deepEqual(rows, [['boarding', 8, false, '32'], ['awaiting_pickup', 8, false, '32'], ['custody', 30, true, '240'], ['pending_disposal', 4, true, '32']]);
  assert.equal(out.body.settlement.total, '336.0');
  assert.deepEqual(out.body.actions, { canCheckOut: false, canNotice: false, canRenew: false, canTransfer: false, transferDisabledReason: '只有主管能转待处置' });
  const again = await as('front', '2027-01-21', 'POST', `/api/orders/${pend}/checkout`, { date: '2027-01-21' });
  assert.equal(again.status, 409);
  assert.equal(again.body.error.message, '该单已结束，不能登记出园');
});

test('DC-0002 已转待处置的单子出园日不早于转待处置日（出园与预览都拒收）', async () => {
  const id = uid('DC2');
  await create(id);
  await notice(id, '2026-12-10');
  await notice(id, '2026-12-15');
  await as('sup', '2027-01-17', 'POST', `/api/orders/${id}/transfer`, {});
  const out = await as('front', '2027-01-20', 'POST', `/api/orders/${id}/checkout`, { date: '2027-01-10' });
  assert.equal(out.status, 400);
  assert.deepEqual(out.body.error.problems, [{ field: 'date', message: '出园日不能早于转待处置日' }]);
  const pv = await as('front', '2027-01-20', 'GET', `/api/orders/${id}/checkout-preview?date=2027-01-10`);
  assert.equal(pv.status, 400);
  assert.deepEqual([pv.body.error.param, pv.body.error.reason], ['date', '出园日不能早于转待处置日']);
  const d = await detail(id, '2027-01-20');
  assert.equal(d.body.status, 'pending_disposal');
  assert.equal(d.body.checkOut, null);
  assert.equal((await as('front', '2027-01-20', 'POST', `/api/orders/${id}/checkout`, { date: '2027-01-17' })).status, 200);
});

test('AC-116 预览不改数据，与登记出园结果一致', async () => {
  const id = uid('A116');
  await create(id, { pots: [{ diameterCm: 40, dailyPrice: 4.5 }, { diameterCm: 39, dailyPrice: 4.5 }], pickupDate: '2026-12-15' });
  const pv = await as('front', '2026-12-11', 'GET', `/api/orders/${id}/checkout-preview?date=2026-12-11`);
  assert.equal(pv.status, 200);
  assert.deepEqual(pv.body.pots.map((p) => p.amount), ['67.5', '45']);
  assert.equal(pv.body.total, '112.5');
  assert.equal((await detail(id, '2026-12-11')).body.status, 'boarding');
  const missing = await as('front', '2026-12-11', 'GET', `/api/orders/${id}/checkout-preview`);
  assert.deepEqual([missing.status, missing.body.error.param], [400, 'date']);
  const out = await as('front', '2026-12-11', 'POST', `/api/orders/${id}/checkout`, { date: '2026-12-11' });
  assert.deepEqual(out.body.settlement, pv.body);
});

test('AC-117 并发：两人同时出园，只有一个成功；之后续寄得 409', async () => {
  const id = uid('A117');
  await create(id);
  const now = at('2026-12-20');
  const [c1, c2] = [await login('front', now), await login('sup', now)];
  const results = await Promise.all([c1, c2].map((cookie) => request('POST', `/api/orders/${id}/checkout`, { cookie, now, body: { date: '2026-12-20' } })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const lost = results.find((r) => r.status === 409);
  assert.equal(lost.body.error.status, 'closed');
  const renew = await request('POST', `/api/orders/${id}/renewals`, { cookie: c2, now, body: { newId: `${id}-R`, renewDate: '2026-12-20', pickupDate: '2027-01-01' } });
  assert.equal(renew.status, 409);
  const { rows } = await env.pool.query('SELECT checked_out_on, renewed_to FROM orders WHERE id = $1', [id]);
  assert.deepEqual(rows, [{ checked_out_on: '2026-12-20', renewed_to: null }]);
});

test('续寄单号并发：两张单同时续寄到同一单号，一个成功一个 400', async () => {
  const a = uid('RRA');
  const b = uid('RRB');
  await create(a);
  await create(b);
  const now = at('2026-12-20');
  const cookie = await login('front', now);
  const newId = uid('RRN');
  const results = await Promise.all([a, b].map((id) => request('POST', `/api/orders/${id}/renewals`, { cookie, now, body: { newId, renewDate: '2026-12-20', pickupDate: '2027-01-01' } })));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);
  assert.deepEqual(results.find((r) => r.status === 400).body.error.problems, [{ field: 'newId', message: `寄养单 ${newId} 已存在` }]);
});
