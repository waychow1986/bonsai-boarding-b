// 几张单一起结账（005 编码计划 10.2：AC7、AC-105～AC-107、SEC-3、AC-110）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderBody, useServer } from './helpers.mjs';

const { env, as, logs } = useServer();

const TODAY = '2026-12-12';
const PHONE = '13800000000';

const create = async (nursery, over = {}, today = '2026-12-01') => {
  const r = await as('front', today, 'POST', '/api/orders', orderBody({
    nursery, orderedOn: '2026-12-01', checkIn: '2026-12-01', pickupDate: '2026-12-05', customerPhone: PHONE, ...over,
  }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const renew = async (id, date, pickupDate) => {
  const r = await as('front', date, 'POST', `/api/orders/${id}/renewals`, { renewDate: date, pickupDate });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const options = (body, who = 'front', today = TODAY) => as(who, today, 'POST', '/api/joint-checkouts/options', body);
const preview = (body, who = 'front', today = TODAY) => as(who, today, 'POST', '/api/joint-checkouts/preview', body);
const confirm = (body, who = 'front', today = TODAY) => as(who, today, 'POST', '/api/joint-checkouts', body);
const detail = (id, today = TODAY) => as('front', today, 'GET', `/api/orders/${encodeURIComponent(id)}`);
const singlePreview = (id, date, today = TODAY) => as('front', today, 'GET', `/api/orders/${encodeURIComponent(id)}/checkout-preview?date=${date}`);
const jointCount = async (nursery) => Number((await env.pool.query('SELECT count(*) AS n FROM joint_checkouts WHERE nursery = $1', [nursery])).rows[0].n);

test('005 AC7 候选单：同电话、同苗圃、还没结束的其他单；按单号添加的单写原因；查不到的单号', async () => {
  const j1 = await create('JA');
  const j2 = await create('JA', { pots: [{ diameterCm: 40, dailyPrice: 5 }] });
  const c1 = await create('JA');
  const x1 = await create('JA', { customerPhone: '13911112222' });
  const y1 = await create('JB');
  const v1 = await create('JA');
  const k1 = await create('JA');
  const p1 = await create('JA', { pickupDate: '2026-12-20' });
  const c2 = await renew(c1, '2026-12-06', '2026-12-10');
  assert.equal((await as('sup', '2026-12-02', 'POST', `/api/orders/${v1}/void`, { reason: '下错了' })).status, 200);
  assert.equal((await as('front', '2026-12-04', 'POST', `/api/orders/${k1}/checkout`, { date: '2026-12-04' })).status, 200);
  assert.equal((await as('front', '2026-12-09', 'POST', `/api/orders/${p1}/pauses`, { start: '2026-12-10', end: '2026-12-13' })).status, 201);
  const legacy = await as('front', TODAY, 'POST', '/api/test-support/legacy-orders', {
    id: 'JA-旧-1', nursery: 'JA', orderedOn: '2026-12-01', checkIn: '2026-12-01', pickupDate: '2026-12-05', pots: [{ diameterCm: 30, dailyPrice: 4 }],
  });
  assert.equal(legacy.status, 201);

  const r = await options({ from: j1, date: TODAY, added: [x1, y1, v1, k1, 'NOPE-1', 'JA-旧-1', j2] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.from, { id: j1, nursery: 'JA', customer: { name: '测试客户', phone: PHONE } });
  assert.deepEqual([r.body.date, r.body.today], [TODAY, TODAY]);
  const list = r.body.orders.map((o) => [o.id, o.source, o.eligible, o.reason]);
  assert.deepEqual(list, [
    [j1, 'from', true, null],
    [j2, 'auto', true, null],
    [p1, 'auto', false, '出园日落在参展暂停期间（2026年12月10日至12月13日），请先撤销这次暂停或修改回园日期'],
    [c2, 'auto', true, null],
    [x1, 'added', false, `客户电话与 ${j1}（138 0000 0000）不同，不能一起结账`],
    [y1, 'added', false, `在 JB 苗圃，与这次结账的 JA 苗圃不同，不能一起结账`],
    [v1, 'added', false, '已作废，不能登记出园'],
    [k1, 'added', false, '已结束，不能再登记出园'],
    ['JA-旧-1', 'added', false, '这张单没有客户信息，不能一起结账；补填客户信息后可以'],
  ]);
  assert.deepEqual(r.body.missing, ['NOPE-1']);
  const opt = r.body.orders[1];
  assert.deepEqual([opt.status, opt.statusLabel, opt.checkIn, opt.pickupDate, opt.potCount], ['awaiting_pickup', '待取', '2026-12-01', '2026-12-05', 1]);
  // 改出园日后重新检查：暂停结束后的出园日可以；早于暂停开始日不行
  const later = await options({ from: j1, date: '2026-12-14' }, 'front', '2026-12-14');
  assert.equal(later.body.orders.find((o) => o.id === p1).eligible, true);
  const earlier = await options({ from: j1, date: '2026-12-09' });
  assert.equal(earlier.body.orders.find((o) => o.id === p1).eligible, false);
  // from 没有客户信息：只有它自己且不可一起结
  const none = await options({ from: 'JA-旧-1', date: TODAY, added: [j1] });
  assert.deepEqual(none.body.orders.map((o) => [o.id, o.eligible]), [['JA-旧-1', false]]);
  // from 查不到 404；请求体不合要求 400；不接受查询参数
  assert.equal((await options({ from: 'NOPE', date: TODAY })).status, 404);
  const bad = await options({ from: 1, date: '2026-13-01', added: 'x' });
  assert.equal(bad.status, 400);
  assert.deepEqual(bad.body.error.problems.map((p) => p.message), ['from 必须是文字', '出园日 不是 YYYY-MM-DD 格式', 'added 必须是文字组成的数组']);
  assert.equal((await as('front', TODAY, 'POST', '/api/joint-checkouts/options?x=1', { from: j1, date: TODAY })).status, 400);
});

test('005 AC7 预览与确认：各单与单独登记出园相同、合计为之和；确认后各单已结束、各有结算；不能撤销（AC-105）', async () => {
  const a = await create('JC', { pots: [{ diameterCm: 40, dailyPrice: '3.085' }] });
  const b = await create('JC', { pots: [{ diameterCm: 30, dailyPrice: '4.5' }, { diameterCm: 36, dailyPrice: 3 }] });
  const c1 = await create('JC');
  const c2 = await renew(c1, '2026-12-06', '2026-12-10');
  const single = await create('JC');
  const ids = [a, b, c2];
  const expected = {};
  for (const id of ids) expected[id] = (await singlePreview(id, TODAY)).body;

  const pv = await preview({ from: a, date: TODAY, orderIds: [c2, a, b] });
  assert.equal(pv.status, 200, JSON.stringify(pv.body));
  assert.deepEqual(pv.body.orders.map((o) => o.id), [...ids].sort());
  for (const o of pv.body.orders) {
    assert.deepEqual(o.settlement, expected[o.id]);
    assert.equal(o.total, expected[o.id].total);
  }
  const sum = pv.body.orders.reduce((n, o) => n + Math.round(Number(o.total) * 10), 0);
  assert.equal(pv.body.total, (sum / 10).toFixed(1));
  assert.equal(pv.body.count, 3);
  assert.deepEqual(pv.body.rules.basis, { kind: 'checkout', date: TODAY });
  assert.equal(pv.body.orders.find((o) => o.id === c2).settlement.merged, true);
  // 预览不改数据
  assert.equal((await detail(a)).body.status, 'awaiting_pickup');

  const ok = await confirm({ from: a, date: TODAY, orderIds: [a, b, c2] });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const jc = ok.body.jointCheckout;
  assert.equal(jc.id, 'HJ26JC001');
  assert.deepEqual([jc.nursery, jc.date, jc.recordedOn, jc.by, jc.count, jc.total], ['JC', TODAY, TODAY, { name: '测试前台' }, 3, pv.body.total]);
  assert.deepEqual(jc.orders.map((o) => [o.id, o.status, o.statusLabel, o.total]), [...ids].sort().map((id) => [id, 'closed', '已结束', expected[id].total]));
  for (const id of ids) {
    const d = (await detail(id)).body;
    assert.equal(d.status, 'closed');
    assert.deepEqual(d.checkOut, { date: TODAY, by: { name: '测试前台' }, reason: 'checkout' });
    assert.deepEqual(d.settlement, expected[id]);
    assert.deepEqual(d.jointCheckout, jc);
  }
  // 续寄链：原单也已结束，结算在链尾
  assert.equal((await detail(c1)).body.settledAt, c2);
  // 单独登记出园的单子没有一起结账
  const s = await as('front', TODAY, 'POST', `/api/orders/${single}/checkout`, { date: TODAY });
  assert.equal(s.body.jointCheckout, null);
});

test('005 AC7 A-6 确认时有一张不满足：409 列出原因，所有单子不变，没有一起结账记录、流水不前进', async () => {
  const a = await create('JD');
  const b = await create('JD', { customerPhone: '13911113333' });
  const c = await create('JD');
  const before = await jointCount('JD');
  const r = await confirm({ from: a, date: TODAY, orderIds: [a, b, c, 'NOPE-2'] });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'JOINT_CHECKOUT_REJECTED');
  assert.equal(r.body.error.message, '选中的单子里有 2 张在2026年12月12日不能一起结账');
  assert.deepEqual(r.body.error.orders, [
    { id: 'NOPE-2', reason: '没有单号为 NOPE-2 的寄养单' },
    { id: b, reason: `客户电话与 ${a}（138 0000 0000）不同，不能一起结账` },
  ]);
  const pv = await preview({ from: a, date: TODAY, orderIds: [a, b] });
  assert.equal(pv.status, 409);
  for (const id of [a, b, c]) assert.equal((await detail(id)).body.status, 'awaiting_pickup');
  assert.equal(await jointCount('JD'), before);
  const serial = await env.pool.query("SELECT 1 FROM joint_serials WHERE prefix = 'HJ26JD'");
  assert.equal(serial.rows.length, 0);
  // 出园日晚于今天：每张都不满足
  const late = await confirm({ from: a, date: '2026-12-13', orderIds: [a, c] });
  assert.deepEqual([late.status, late.body.error.orders.map((o) => o.reason)], [409, ['出园日不能晚于今天', '出园日不能晚于今天']]);
});

test('005 AC7 请求体：少于 2 张、重复、不含进入时的单 400', async () => {
  const a = await create('JE');
  const b = await create('JE');
  const cases = [
    [{ from: a, date: TODAY, orderIds: [a] }, '至少选 2 张单才能一起结账；只结一张请用“登记出园”。'],
    [{ from: a, date: TODAY, orderIds: [a, a] }, '同一张单不能选两次'],
    [{ from: a, date: TODAY, orderIds: [b, 'X'] }, `所选的单子里没有进入时的单 ${a}`],
    [{ from: a, date: TODAY, orderIds: 'x' }, 'orderIds 必须是文字组成的数组'],
    [{ date: TODAY, orderIds: [a, b] }, '缺少 from'],
  ];
  for (const [body, message] of cases) {
    for (const fn of [preview, confirm]) {
      const r = await fn(body);
      assert.equal(r.status, 400, message);
      assert.equal(r.body.error.problems.at(-1).message, message);
    }
  }
});

test('005 AC-106 两次一起结账编号不同；年份取出园日；之后新建的寄养单单号不跳号', async () => {
  const ids = [];
  for (let i = 0; i < 4; i += 1) ids.push(await create('JF'));
  const first = await confirm({ from: ids[0], date: TODAY, orderIds: [ids[0], ids[1]] });
  const second = await confirm({ from: ids[2], date: TODAY, orderIds: [ids[2], ids[3]] }, 'sup');
  assert.deepEqual([first.body.jointCheckout.id, second.body.jointCheckout.id], ['HJ26JF001', 'HJ26JF002']);
  assert.deepEqual(second.body.jointCheckout.by, { name: '测试主管' });
  const next = await create('JF');
  assert.equal(next, `JY26JF${String(Number(ids[3].slice(-4)) + 1).padStart(4, '0')}`);
  // 出园日在 2027 年：HJ27
  const y1 = await create('JF', {}, '2026-12-30');
  const y2 = await create('JF', {}, '2026-12-30');
  const y = await confirm({ from: y1, date: '2027-01-02', orderIds: [y1, y2] }, 'front', '2027-01-02');
  assert.equal(y.body.jointCheckout.id, 'HJ27JF001');
});

test('005 AC-107 SEC-3 同一次确认再提交被拒，结算与编号不变；同时提交只有一个成功', async () => {
  const a = await create('JG');
  const b = await create('JG');
  const body = { from: a, date: TODAY, orderIds: [a, b] };
  const ok = await confirm(body);
  assert.equal(ok.status, 201);
  const before = (await detail(a)).body;
  const again = await confirm(body);
  assert.equal(again.status, 409);
  assert.deepEqual(again.body.error.orders.map((o) => o.reason), ['已结束，不能再登记出园', '已结束，不能再登记出园']);
  const after = (await detail(a)).body;
  assert.deepEqual([after.settlement, after.jointCheckout], [before.settlement, before.jointCheckout]);
  assert.equal(await jointCount('JG'), 1);

  const c = await create('JG');
  const d = await create('JG');
  const both = await Promise.all([confirm({ from: c, date: TODAY, orderIds: [c, d] }), confirm({ from: d, date: TODAY, orderIds: [d, c] })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await jointCount('JG'), 2);
});

test('005 AC7 用原单号（转苗圃前的号）也能选；主管不受所属苗圃限制', async () => {
  const a = await create('JH');
  const b = await create('JK');
  const moved = await as('front', TODAY, 'POST', `/api/orders/${b}/moves`, { nursery: 'JH' });
  const newId = moved.body.id;
  const r = await confirm({ from: a, date: TODAY, orderIds: [a, b] }, 'nsup');
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.deepEqual(r.body.jointCheckout.orders.map((o) => o.id), [a, newId].sort());
});

test('005 AC-110 一起结账的日志里没有单号、苗圃、客户姓名电话、金额', async () => {
  const a = await create('LOGJ', { customerName: '结账日志客户', customerPhone: '13977774321', pots: [{ diameterCm: 30, dailyPrice: '6.66' }] });
  const b = await create('LOGJ', { customerName: '结账日志客户', customerPhone: '13977774321' });
  logs.length = 0;
  await options({ from: a, date: TODAY });
  await preview({ from: a, date: TODAY, orderIds: [a, b] });
  const r = await confirm({ from: a, date: TODAY, orderIds: [a, b] });
  await confirm({ from: a, date: TODAY, orderIds: [a, b] });
  const text = logs.join('\n');
  assert.ok(logs.length > 0);
  for (const secret of [a, b, 'LOGJ', r.body.jointCheckout.id, '结账日志客户', '13977774321', r.body.jointCheckout.total]) {
    assert.equal(text.includes(secret), false, secret);
  }
});
