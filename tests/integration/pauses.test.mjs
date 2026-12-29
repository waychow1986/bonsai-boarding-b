// 参展暂停的接口与计费（002 编码计划 8.2：AC1～AC8、AC-102、AC-103）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderBody, useServer } from './helpers.mjs';

const { env, as } = useServer();

// 进园 2 月 1 日、约定取回日 3 月 1 日、一盆 30 厘米 4 元
const FEB = { orderedOn: '2026-02-01', checkIn: '2026-02-01', pickupDate: '2026-03-01' };
const create = async (over = {}, who = 'front', today = '2026-02-01') => {
  const r = await as(who, today, 'POST', '/api/orders', orderBody({ ...FEB, ...over }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const pause = (id, today, body, who = 'front') => as(who, today, 'POST', `/api/orders/${id}/pauses`, body);
const editEnd = (id, pid, today, end, who = 'front') => as(who, today, 'POST', `/api/orders/${id}/pauses/${pid}/end`, { end });
const cancel = (id, pid, today, who = 'front') => as(who, today, 'POST', `/api/orders/${id}/pauses/${pid}/cancel`, {});
const detail = (id, today, who = 'front') => as(who, today, 'GET', `/api/orders/${id}`);
const messages = (r) => r.body.error.problems.map((p) => p.message);
const stored = async (id) => (await env.pool.query('SELECT custody_from FROM orders WHERE id = $1', [id])).rows[0].custody_from;

test('002 AC1 登记暂停：详情显示起止日期、登记人与登记日期；AC6 代管起始日推后并写回', async () => {
  const id = await create();
  const r = await pause(id, '2026-02-20', { start: '2026-03-03', end: '2026-03-06' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const [p] = r.body.pauses;
  assert.deepEqual(
    [p.start, p.end, p.days, p.state, p.yearIndex, p.createdOn, p.createdBy, p.cancelled, p.edits, p.editable],
    ['2026-03-03', '2026-03-06', 4, 'upcoming', 1, '2026-02-20', { name: '测试前台' }, null, [], true],
  );
  assert.deepEqual([r.body.dates.custodyFrom, r.body.dates.custodyFromPlain], ['2026-03-13', '2026-03-09']);
  assert.deepEqual([r.body.dates.earliestTransferDate, r.body.dates.earliestTransferDatePlain], ['2026-04-12', '2026-04-08']);
  assert.equal(await stored(id), '2026-03-13');
  // AC1（细化）：可以补登已经发生的暂停（日期早于今天）
  const late = await create();
  assert.equal((await pause(late, '2026-03-20', { start: '2026-02-05', end: '2026-02-07' })).status, 201);
});

test('002 AC6 暂停期间状态照常；列表按推后的代管起始日筛选、计数与说明', async () => {
  const id = await create({ nursery: 'AC6P' });
  await pause(id, '2026-02-20', { start: '2026-03-03', end: '2026-03-06' });
  const on = async (today) => (await as('front', today, 'GET', `/api/orders?q=${id}`)).body;
  assert.equal((await on('2026-03-04')).items[0].status, 'awaiting_pickup');
  const d = await on('2026-03-04');
  assert.deepEqual(d.items[0].activePause, { start: '2026-03-03', end: '2026-03-06' });
  assert.deepEqual([d.items[0].noteFacts.custodyFrom, d.items[0].noteFacts.custodyFromPlain, d.items[0].noteFacts.custodyShifted], ['2026-03-13', '2026-03-09', true]);
  const mar12 = await as('front', '2026-03-12', 'GET', `/api/orders?q=${id}&status=custody`);
  assert.deepEqual([mar12.body.total, mar12.body.statusCounts.awaiting_pickup], [0, 1]);
  const mar13 = await as('front', '2026-03-13', 'GET', `/api/orders?q=${id}&status=custody`);
  assert.deepEqual(mar13.body.items.map((o) => [o.id, o.noteFacts.custodyDay]), [[id, 1]]);
  assert.equal((await detail(id, '2026-03-13')).body.status, 'custody');
});

test('002 AC2 每种不受理的情形：400 或 409 并说明原因，恰好 14 天与同年第 2 次能保存', async () => {
  const id = await create();
  const today = '2026-02-10';
  assert.deepEqual(messages(await pause(id, today, { start: '2026-03-03', end: '2026-03-17' })), ['从开始日到回园日共 15 天（首尾两天都算），单次暂停最多 14 天']);
  assert.deepEqual(messages(await pause(id, today, { start: '2026-01-31', end: '2026-02-03' })), ['开始日期不能早于进园日（2026年2月1日）']);
  assert.deepEqual(messages(await pause(id, today, { start: '2026-03-03', end: '2026-03-03' })), ['回园日期必须晚于开始日期']);
  assert.deepEqual(messages(await pause(id, today, {})), ['缺少 开始日期', '缺少 回园日期']);
  assert.deepEqual(messages(await pause(id, today, { start: '2026-02-30', end: [1] })), ['开始日期 不是 YYYY-MM-DD 格式', '回园日期 不是 YYYY-MM-DD 格式']);
  assert.equal((await pause(id, today, { start: '2026-03-03', end: '2026-03-16' })).status, 201);
  assert.deepEqual(messages(await pause(id, today, { start: '2026-03-16', end: '2026-03-18' })), ['与已登记的暂停（2026年3月3日至3月16日）日期重叠']);
  // R7：紧挨着不算重叠，计第 2 次
  const second = await pause(id, today, { start: '2026-03-17', end: '2026-03-18' });
  assert.equal(second.status, 201);
  assert.deepEqual(second.body.pauses.map((p) => p.yearIndex), [1, 2]);
  const third = await pause(id, today, { start: '2026-05-01', end: '2026-05-02' });
  assert.equal(third.status, 400);
  assert.deepEqual(messages(third), ['这张单 2026 年已暂停 2 次（2026年3月3日至3月16日；2026年3月17日至3月18日），同一自然年最多 2 次，按开始日期所在年份计']);
  assert.equal((await detail(id, today)).body.pauses.length, 2);
});

test('002 AC2 待处置、已结束、已作废的单子不受理登记（409）', async () => {
  // 待处置：约定取回日 12 月 10 日，1 月 17 日转入
  const pend = await create({ orderedOn: '2026-12-01', checkIn: '2026-12-01', pickupDate: '2026-12-10' }, 'front', '2026-12-01');
  await as('front', '2026-12-10', 'POST', `/api/orders/${pend}/notices`, { date: '2026-12-10' });
  await as('front', '2026-12-15', 'POST', `/api/orders/${pend}/notices`, { date: '2026-12-15' });
  assert.equal((await as('sup', '2027-01-17', 'POST', `/api/orders/${pend}/transfer`, {})).status, 200);
  const p1 = await pause(pend, '2027-01-18', { start: '2027-01-20', end: '2027-01-22' });
  assert.deepEqual([p1.status, p1.body.error.status, p1.body.error.message], [409, 'pending_disposal', '该单当前状态是“待处置”，不能登记参展暂停（只受理在养、待取、代管的单子）']);
  assert.equal((await detail(pend, '2027-01-18')).body.actions.pauseDisabledReason, '该单当前状态是“待处置”，不能登记参展暂停（只受理在养、待取、代管的单子）');

  const closed = await create();
  await as('front', '2026-02-05', 'POST', `/api/orders/${closed}/checkout`, { date: '2026-02-05' });
  const p2 = await pause(closed, '2026-02-06', { start: '2026-02-10', end: '2026-02-12' });
  assert.deepEqual([p2.status, p2.body.error.message], [409, '该单已结束，不能登记参展暂停']);

  const voided = await create();
  assert.equal((await as('sup', '2026-02-05', 'POST', `/api/orders/${voided}/void`, { reason: '下错了' })).status, 200);
  const p3 = await pause(voided, '2026-02-06', { start: '2026-02-10', end: '2026-02-12' });
  assert.deepEqual([p3.status, p3.body.error.message], [409, '该单已作废，不能登记参展暂停']);
});

test('002 AC3 回园日当天能改、第二天 409；主管能改前台登记的；修改、撤销留痕；I-2 代管起始日随之重算', async () => {
  const id = await create();
  const created = await pause(id, '2026-02-20', { start: '2026-03-03', end: '2026-03-06' });
  const pid = created.body.pauses[0].id;
  assert.deepEqual(messages(await editEnd(id, pid, '2026-03-06', '2026-03-06')), ['新的回园日期与原来相同，没有改变']);
  assert.deepEqual(messages(await editEnd(id, pid, '2026-03-06', '2026-03-20')), ['从开始日到回园日共 18 天（首尾两天都算），单次暂停最多 14 天']);
  // 回园日当天，主管修改前台登记的暂停
  const edited = await editEnd(id, pid, '2026-03-06', '2026-03-08', 'sup');
  assert.equal(edited.status, 200);
  const p = edited.body.pauses[0];
  assert.deepEqual([p.end, p.days, p.createdBy.name], ['2026-03-08', 6, '测试前台']);
  assert.deepEqual(p.edits, [{ fromEnd: '2026-03-06', toEnd: '2026-03-08', date: '2026-03-06', by: { name: '测试主管' } }]);
  assert.equal(edited.body.dates.custodyFrom, '2026-03-15');
  assert.equal(await stored(id), '2026-03-15');
  // 新回园日的第二天起不能改
  const locked = await editEnd(id, pid, '2026-03-09', '2026-03-10');
  assert.deepEqual([locked.status, locked.body.error.code, locked.body.error.reason], [409, 'PAUSE_LOCKED', 'returned']);
  assert.equal(locked.body.error.message, '回园日期（2026年3月8日）已过，这次暂停不能再修改或撤销');
  assert.equal((await cancel(id, pid, '2026-03-09')).status, 409);
  const d = await detail(id, '2026-03-09');
  assert.deepEqual([d.body.pauses[0].editable, d.body.pauses[0].lockedReason, d.body.pauses[0].state], [false, '回园日期（2026年3月8日）已过，这次暂停不能再修改或撤销', 'returned']);

  // 撤销：留痕，恢复计养护日，不计次数
  const other = await create();
  const c1 = await pause(other, '2026-02-20', { start: '2026-03-03', end: '2026-03-06' });
  const cid = c1.body.pauses[0].id;
  const cancelled = await cancel(other, cid, '2026-03-04', 'sup');
  assert.equal(cancelled.status, 200);
  assert.deepEqual(cancelled.body.pauses[0].cancelled, { date: '2026-03-04', by: { name: '测试主管' } });
  assert.deepEqual([cancelled.body.pauses[0].state, cancelled.body.pauses[0].yearIndex], ['cancelled', null]);
  assert.equal(cancelled.body.dates.custodyFrom, '2026-03-09');
  assert.equal(await stored(other), null);
  const again = await cancel(other, cid, '2026-03-04');
  assert.deepEqual([again.status, again.body.error.reason, again.body.error.message], [409, 'cancelled', '这次暂停已撤销，不能再修改或撤销']);
  assert.equal((await pause(other, '2026-03-04', { start: '2026-03-05', end: '2026-03-06' })).status, 201);
  assert.equal((await pause(other, '2026-03-04', { start: '2026-03-07', end: '2026-03-08' })).status, 201);
  // 不属于这张单的暂停编号
  const nf = await editEnd(id, cid, '2026-03-04', '2026-03-07');
  assert.deepEqual([nf.status, nf.body.error.code], [404, 'PAUSE_NOT_FOUND']);
  assert.equal((await as('front', '2026-03-04', 'POST', `/api/orders/${id}/pauses/abc/end`, { end: '2026-03-07' })).body.error.code, 'NOT_FOUND');
});

test('002 AC3 已出园的单子暂停不能再改；A-1 待处置的单子已有暂停仍能改', async () => {
  const id = await create();
  const r = await pause(id, '2026-02-05', { start: '2026-02-10', end: '2026-02-12' });
  const pid = r.body.pauses[0].id;
  assert.equal((await as('front', '2026-02-13', 'POST', `/api/orders/${id}/checkout`, { date: '2026-02-13' })).status, 200);
  // 单子状态先于暂停本身判断
  const e = await editEnd(id, pid, '2026-02-13', '2026-02-11');
  assert.deepEqual([e.status, e.body.error.message], [409, '该单已结束，不能修改参展暂停']);
  const c = await cancel(id, pid, '2026-02-13');
  assert.deepEqual([c.status, c.body.error.message], [409, '该单已结束，不能撤销参展暂停']);

  const pend = await create({ orderedOn: '2026-12-01', checkIn: '2026-12-01', pickupDate: '2026-12-10' }, 'front', '2026-12-01');
  const pp = await pause(pend, '2027-01-10', { start: '2027-01-20', end: '2027-01-25' });
  await as('front', '2026-12-10', 'POST', `/api/orders/${pend}/notices`, { date: '2026-12-10' });
  await as('front', '2026-12-15', 'POST', `/api/orders/${pend}/notices`, { date: '2026-12-15' });
  assert.equal((await as('sup', '2027-01-17', 'POST', `/api/orders/${pend}/transfer`, {})).status, 200);
  assert.equal((await editEnd(pend, pp.body.pauses[0].id, '2027-01-18', '2027-01-22')).status, 200);
});

test('002 AC4 出园预览与登记出园：暂停期间不计养护日、单独成行，合计与手算一致', async () => {
  const id = await create();
  await pause(id, '2026-02-05', { start: '2026-02-10', end: '2026-02-13' });
  const pv = await as('front', '2026-02-20', 'GET', `/api/orders/${id}/checkout-preview?date=2026-02-20`);
  assert.equal(pv.status, 200);
  assert.deepEqual(pv.body.segments[0].rows.map((r) => [r.from, r.to, r.days, r.paused, r.potAmounts[0]]), [
    ['2026-02-02', '2026-02-09', 8, false, '32'], ['2026-02-10', '2026-02-13', 4, true, '0'], ['2026-02-14', '2026-02-20', 7, false, '28'],
  ]);
  // 手算：19 天减暂停 4 天 = 15 个养护日 × 4 元 = 60
  assert.deepEqual([pv.body.totalCareDays, pv.body.pausedDays, pv.body.total], [15, 4, '60.0']);
  const out = await as('front', '2026-02-20', 'POST', `/api/orders/${id}/checkout`, { date: '2026-02-20' });
  assert.equal(out.status, 200);
  assert.deepEqual(out.body.settlement, pv.body);
  assert.equal(out.body.checkOut.reason, 'checkout');
});

test('002 AC4 出园日落在暂停期间或早于暂停开始日：预览 400 指明出园日，出园 400，单子不变', async () => {
  const id = await create();
  await pause(id, '2026-02-05', { start: '2026-02-10', end: '2026-02-13' });
  const inside = await as('front', '2026-02-20', 'GET', `/api/orders/${id}/checkout-preview?date=2026-02-13`);
  assert.deepEqual([inside.status, inside.body.error.param, inside.body.error.reason], [400, 'date', '出园日落在参展暂停期间（2026年2月10日至2月13日），请先撤销这次暂停或修改回园日期']);
  const before = await as('front', '2026-02-20', 'POST', `/api/orders/${id}/checkout`, { date: '2026-02-09' });
  assert.deepEqual(before.body.error.problems, [{ field: 'date', message: '2026年2月10日起还有一次已登记的参展暂停，出园日不能早于它的开始日期；盆栽不再回园的，请先撤销这次暂停' }]);
  assert.equal((await detail(id, '2026-02-20')).body.checkOut, null);
});

test('002 AC5 保底：5 个养护日中 3 个暂停，按 3 个计，补足 1 个按原价与大盆倍率', async () => {
  const id = await create({ pots: [{ diameterCm: 30, dailyPrice: 4 }, { diameterCm: 40, dailyPrice: 4 }] });
  await pause(id, '2026-02-02', { start: '2026-02-03', end: '2026-02-05' });
  const out = await as('front', '2026-02-06', 'POST', `/api/orders/${id}/checkout`, { date: '2026-02-06' });
  const s = out.body.settlement;
  assert.deepEqual([s.totalCareDays, s.minimum.topUpDays, s.minimum.potAmounts], [2, 1, ['4', '6']]);
  // 手算：盆 1 3 × 4 = 12，盆 2 3 × 6 = 18，共 30
  assert.deepEqual(s.pots.map((p) => p.amount), ['12', '18']);
  assert.equal(s.total, '30.0');
});

test('002 AC7 暂停与代管、待处置重叠的日子不收费不加价，其余照加价', async () => {
  // 约定取回日 12 月 10 日，代管 12 月 18 日起；代管中暂停 12 月 20～23 日，待处置中暂停 2 月 1～2 日
  const id = await create({ orderedOn: '2026-12-01', checkIn: '2026-12-01', pickupDate: '2026-12-10' }, 'front', '2026-12-01');
  await pause(id, '2026-12-19', { start: '2026-12-20', end: '2026-12-23' });
  await as('front', '2026-12-10', 'POST', `/api/orders/${id}/notices`, { date: '2026-12-10' });
  await as('front', '2026-12-15', 'POST', `/api/orders/${id}/notices`, { date: '2026-12-15' });
  const d = await detail(id, '2027-01-20');
  assert.equal(d.body.dates.earliestTransferDate, '2027-01-21');
  assert.equal((await as('sup', '2027-01-20', 'POST', `/api/orders/${id}/transfer`, {})).status, 422);
  assert.equal((await as('sup', '2027-01-21', 'POST', `/api/orders/${id}/transfer`, {})).status, 200);
  await pause(id, '2027-01-25', { start: '2027-02-01', end: '2027-02-02' }).then((r) => assert.equal(r.status, 409));
  const out = await as('front', '2027-02-05', 'POST', `/api/orders/${id}/checkout`, { date: '2027-02-05' });
  const rows = out.body.settlement.segments[0].rows.map((r) => [r.status, r.days, r.paused, r.surcharged, r.potAmounts[0]]);
  assert.deepEqual(rows, [
    ['boarding', 8, false, false, '32'], ['awaiting_pickup', 8, false, false, '32'], ['custody', 2, false, true, '16'],
    ['custody', 4, true, false, '0'], ['custody', 28, false, true, '224'], ['pending_disposal', 16, false, true, '128'],
  ]);
  // 手算：原价 16 天 64 + 加价 46 天 × 8 = 368，共 432
  assert.equal(out.body.settlement.total, '432.0');
});

test('002 AC8 续寄链各单的暂停都扣掉，明细分段写明暂停；保底按全链', async () => {
  const a = await create({ pickupDate: '2026-02-10' });
  await pause(a, '2026-02-04', { start: '2026-02-05', end: '2026-02-07' });
  const extra = await pause(a, '2026-02-11', { start: '2026-02-12', end: '2026-02-13' });
  const extraId = extra.body.pauses.find((p) => p.start === '2026-02-12').id;
  assert.equal((await cancel(a, extraId, '2026-02-11')).status, 200);
  const r = await as('front', '2026-02-20', 'POST', `/api/orders/${a}/renewals`, { renewDate: '2026-02-20', pickupDate: '2026-03-10' });
  assert.equal(r.status, 201);
  const b = r.body.id;
  await pause(b, '2026-02-24', { start: '2026-02-25', end: '2026-02-26' });
  const out = await as('front', '2026-03-01', 'POST', `/api/orders/${b}/checkout`, { date: '2026-03-01' });
  const s = out.body.settlement;
  assert.deepEqual(s.segments.map((g) => [g.orderId, g.careDays, g.pausedDays, g.pauses]), [
    [a, 16, 3, [{ start: '2026-02-05', end: '2026-02-07' }]], [b, 7, 2, [{ start: '2026-02-25', end: '2026-02-26' }]],
  ]);
  assert.deepEqual([s.pausedDays, s.totalCareDays, s.total], [5, 23, '104.0']);
  // 续寄链各节点写明本单未撤销的暂停次数（原型“暂停 N 次”；撤销的不计）
  const d = await detail(b, '2026-03-01');
  assert.deepEqual(d.body.chain.map((c) => [c.id, c.pauseCount]), [[a, 1], [b, 1]]);
});

test('002 AC-103 续寄日落在暂停期间或早于暂停开始日时不能续寄', async () => {
  const id = await create({ pickupDate: '2026-02-10' });
  await pause(id, '2026-02-11', { start: '2026-02-15', end: '2026-02-17' });
  const inside = await as('front', '2026-02-20', 'POST', `/api/orders/${id}/renewals`, { renewDate: '2026-02-16', pickupDate: '2026-03-01' });
  assert.deepEqual(inside.body.error.problems, [{ field: 'renewDate', message: '续寄日落在参展暂停期间（2026年2月15日至2月17日），请先撤销这次暂停或修改回园日期' }]);
  const early = await as('front', '2026-02-20', 'POST', `/api/orders/${id}/renewals`, { renewDate: '2026-02-12', pickupDate: '2026-03-01' });
  assert.equal(early.body.error.problems[0].message, '2026年2月15日起还有一次已登记的参展暂停，续寄日不能早于它的开始日期；盆栽不再回园的，请先撤销这次暂停');
  assert.equal((await detail(id, '2026-02-20')).body.renewal, null);
});

test('002 AC-102 暂停期间能记通知（计入次数）、被主管转待处置、被转苗圃', async () => {
  await create({ nursery: 'MV2' });
  const id = await create({ orderedOn: '2026-12-01', checkIn: '2026-12-01', pickupDate: '2026-12-10' }, 'front', '2026-12-01');
  await pause(id, '2027-01-19', { start: '2027-01-20', end: '2027-01-25' });
  assert.equal((await as('front', '2026-12-10', 'POST', `/api/orders/${id}/notices`, { date: '2026-12-10' })).status, 201);
  const n = await as('front', '2027-01-21', 'POST', `/api/orders/${id}/notices`, { date: '2027-01-21' });
  assert.equal(n.status, 201);
  assert.deepEqual(n.body.activePause, { start: '2027-01-20', end: '2027-01-25' });
  assert.equal(n.body.transferCheck.conditions.find((c) => c.key === 'noticeCount').facts.validCount, 2);
  const t = await as('sup', '2027-01-21', 'POST', `/api/orders/${id}/transfer`, {});
  assert.equal(t.status, 200);
  assert.equal(t.body.status, 'pending_disposal');
  const m = await as('front', '2027-01-22', 'POST', `/api/orders/${id}/moves`, { nursery: 'MV2' });
  assert.equal(m.status, 200);
  assert.deepEqual([m.body.nursery, m.body.pauses.length], ['MV2', 1]);
});
