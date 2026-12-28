import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderBody, uid, useServer } from './helpers.mjs';

const { env, as, request, login } = useServer();
const TODAY = '2026-12-28';

const countOrders = async () => Number((await env.pool.query('SELECT count(*) FROM orders')).rows[0].count);

test('AC15 新建后出现在列表中，状态为在养', async () => {
  const id = uid('NEW');
  const created = await as('front', TODAY, 'POST', '/api/orders', orderBody(id, { checkIn: '2026-12-20', orderedOn: '2026-12-20', pickupDate: '2027-01-10' }));
  assert.equal(created.status, 201);
  assert.equal(created.body.status, 'boarding');
  assert.equal(created.body.statusLabel, '在养');
  assert.equal(created.body.checkOut, null);
  const list = await as('front', TODAY, 'GET', `/api/orders?q=${id}`);
  assert.deepEqual(list.body.items.map((o) => [o.id, o.status]), [[id, 'boarding']]);
});

test('AC15 约定取回日早于进园日、没有盆栽、单号重复时不保存并给出原因', async () => {
  const id = uid('DUP');
  await as('front', TODAY, 'POST', '/api/orders', orderBody(id));
  const before = await countOrders();
  const early = await as('front', TODAY, 'POST', '/api/orders', orderBody(uid(), { pickupDate: '2026-11-30' }));
  assert.equal(early.status, 400);
  assert.deepEqual(early.body.error.problems, [{ field: 'pickupDate', message: '约定取回日不能早于进园日' }]);
  const noPots = await as('front', TODAY, 'POST', '/api/orders', orderBody(uid(), { pots: [] }));
  assert.deepEqual(noPots.body.error.problems, [{ field: 'pots', message: '至少要有一盆' }]);
  const dup = await as('front', TODAY, 'POST', '/api/orders', orderBody(id));
  assert.deepEqual(dup.body.error.problems, [{ field: 'id', message: `寄养单 ${id} 已存在` }]);
  assert.equal(await countOrders(), before);
});

test('AC-112 提前登记（进园日为明天）保存成功，为在养', async () => {
  const id = uid('ADV');
  const r = await as('front', TODAY, 'POST', '/api/orders', orderBody(id, { orderedOn: TODAY, checkIn: '2026-12-29', pickupDate: '2026-12-29' }));
  assert.equal(r.status, 201);
  assert.equal(r.body.status, 'boarding');
});

test('AC-119 绕过页面提交的非法输入一律 400（不是 500），数据不变', async () => {
  const cookie = await login('front');
  const before = await countOrders();
  const base = orderBody(uid('BAD'));
  const cases = [
    [{ pots: [{ diameterCm: 0, dailyPrice: 4 }] }, 'pots[0]', '每盆要有大于 0 的盆径和日单价'],
    [{ checkIn: '2026/12/01' }, 'checkIn', 'checkIn 不是 YYYY-MM-DD 格式'],
    ...['Infinity', true, [5], '1e3', '-1'].flatMap((v) => [
      [{ pots: [{ diameterCm: 30, dailyPrice: v }] }, 'pots[0]', '每盆要有大于 0 的盆径和日单价'],
      [{ pots: [{ diameterCm: v, dailyPrice: 4 }] }, 'pots[0]', '每盆要有大于 0 的盆径和日单价'],
    ]),
    [{ pots: [null] }, 'pots[0]', '每盆要有大于 0 的盆径和日单价'],
    [{ pots: [[30, 4]] }, 'pots[0]', '每盆要有大于 0 的盆径和日单价'],
    [{ id: 123 }, 'id', 'id 必须是文字'],
    [{ id: ['A'] }, 'id', 'id 必须是文字'],
    [{ nursery: 5 }, 'nursery', 'nursery 必须是文字'],
    [{ nursery: ['QS'] }, 'nursery', 'nursery 必须是文字'],
    ...['orderedOn', 'checkIn', 'pickupDate'].flatMap((f) => [
      [{ [f]: ['2026-12-01'] }, f, `${f} 不是 YYYY-MM-DD 格式`],
      [{ [f]: 20261201 }, f, `${f} 不是 YYYY-MM-DD 格式`],
      [{ [f]: '2026-02-30' }, f, `${f} 不是 YYYY-MM-DD 格式`],
    ]),
  ];
  for (const [over, field, message] of cases) {
    const r = await request('POST', '/api/orders', { cookie, body: { ...base, ...over } });
    assert.equal(r.status, 400, JSON.stringify(over));
    assert.ok(r.body.error.problems.some((p) => p.field === field && p.message === message), JSON.stringify(over));
  }
  assert.equal(await countOrders(), before);
});

test('AC-119 正常取值回归：4.15、"4.15"、1e-7 入库为普通十进制', async () => {
  const id = uid('DEC');
  const r = await as('front', TODAY, 'POST', '/api/orders', orderBody(id, {
    pots: [{ diameterCm: 30, dailyPrice: 4.15 }, { diameterCm: '41', dailyPrice: '4.15' }, { diameterCm: 30, dailyPrice: 1e-7 }],
  }));
  assert.equal(r.status, 201);
  const { rows } = await env.pool.query('SELECT daily_price::text AS p FROM pots WHERE order_id = $1 ORDER BY position', [id]);
  assert.deepEqual(rows.map((x) => x.p), ['4.15', '4.15', '0.0000001']);
  assert.deepEqual(r.body.pots.map((p) => [p.dailyPrice, p.large, p.dailyBase, p.dailySurcharged]), [
    ['4.15', false, '4.15', '8.3'], ['4.15', true, '6.225', '12.45'], ['0.0000001', false, '0.0000001', '0.0000002'],
  ]);
});

test('请求体不是 JSON 对象、不是 JSON 类型、太大', async () => {
  const cookie = await login('front');
  assert.equal((await request('POST', '/api/orders', { cookie, raw: '[1]', headers: { 'Content-Type': 'application/json' } })).body.error.code, 'INVALID_JSON');
  assert.equal((await request('POST', '/api/orders', { cookie, raw: '{bad', headers: { 'Content-Type': 'application/json' } })).status, 400);
  assert.equal((await request('POST', '/api/orders', { cookie, raw: 'id=1', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })).status, 415);
  const big = JSON.stringify({ id: 'x'.repeat(70 * 1024) });
  assert.equal((await request('POST', '/api/orders', { cookie, raw: big, headers: { 'Content-Type': 'application/json' } })).status, 413);
});

test('新建单号并发：同一单号同时保存，一个 201 一个 400，没有 500', async () => {
  const cookie = await login('front');
  const id = uid('RACE');
  const results = await Promise.all([1, 2, 3].map(() => request('POST', '/api/orders', { cookie, body: orderBody(id) })));
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 400, 400]);
  for (const r of results.filter((x) => x.status === 400)) {
    assert.deepEqual(r.body.error.problems, [{ field: 'id', message: `寄养单 ${id} 已存在` }]);
  }
});

test('AC-104 苗圃筛选：选 QS 只列出 QS；前台、主管都能打开两个苗圃的单子', async () => {
  const p = uid('NUR');
  await as('front', TODAY, 'POST', '/api/orders', orderBody(`${p}A`, { nursery: 'QS' }));
  await as('front', TODAY, 'POST', '/api/orders', orderBody(`${p}B`, { nursery: 'BH' }));
  const qs = await as('front', TODAY, 'GET', `/api/orders?nursery=QS&q=${p}`);
  assert.deepEqual(qs.body.items.map((o) => o.id), [`${p}A`]);
  assert.ok(qs.body.nurseries.includes('BH') && qs.body.nurseries.includes('QS'));
  for (const who of ['front', 'sup']) {
    for (const id of [`${p}A`, `${p}B`]) assert.equal((await as(who, TODAY, 'GET', `/api/orders/${id}`)).status, 200);
  }
});

test('AC-105 单号查找：包含匹配，区分大小写、% 和 _ 按字面；不存在时为空', async () => {
  const p = uid('FIND');
  await as('front', TODAY, 'POST', '/api/orders', orderBody(`${p}X1`));
  await as('front', TODAY, 'POST', '/api/orders', orderBody(`${p}X2`));
  assert.deepEqual((await as('front', TODAY, 'GET', `/api/orders?q=${p}X1`)).body.items.map((o) => o.id), [`${p}X1`]);
  assert.equal((await as('front', TODAY, 'GET', `/api/orders?q=${p}`)).body.total, 2);
  assert.equal((await as('front', TODAY, 'GET', `/api/orders?q=${p.toLowerCase()}`)).body.total, 0);
  assert.equal((await as('front', TODAY, 'GET', `/api/orders?q=${p}%25`)).body.total, 0);
  assert.equal((await as('front', TODAY, 'GET', '/api/orders?q=NO-SUCH-ORDER-ZZZ')).body.items.length, 0);
});

test('AC-103 列表默认：新登记的在前，每页 20 张，可翻页；页码超出时空页', async () => {
  const p = uid('PG');
  for (let i = 1; i <= 21; i += 1) await as('front', TODAY, 'POST', '/api/orders', orderBody(`${p}-${String(i).padStart(2, '0')}`));
  const first = await as('front', TODAY, 'GET', `/api/orders?q=${p}`);
  assert.equal(first.body.total, 21);
  assert.equal(first.body.pageCount, 2);
  assert.equal(first.body.pageSize, 20);
  assert.equal(first.body.items.length, 20);
  assert.equal(first.body.items[0].id, `${p}-21`);
  const second = await as('front', TODAY, 'GET', `/api/orders?q=${p}&page=2`);
  assert.deepEqual(second.body.items.map((o) => o.id), [`${p}-01`]);
  const beyond = await as('front', TODAY, 'GET', `/api/orders?q=${p}&page=99999999999999999999`);
  assert.equal(beyond.status, 200);
  assert.deepEqual(beyond.body.items, []);
  assert.equal(beyond.body.total, 21);
});

test('AC-106 筛选条件不合要求：400、指明参数、不回显原值', async () => {
  const cookie = await login('front');
  const cases = [
    ['status=SECRETVAL', 'status'], ['status=', 'status'], ['page=0', 'page'], ['page=1.5', 'page'], ['page=SECRETVAL', 'page'],
    ['status=custody&status=custody', 'status'], ['nursery=', 'nursery'], ['q=', 'q'], ['SECRETVAL=1', 'SECRETVAL'],
  ];
  for (const [qs, param] of cases) {
    const r = await request('GET', `/api/orders?${qs}`, { cookie });
    assert.equal(r.status, 400, qs);
    assert.equal(r.body.error.code, 'INVALID_QUERY');
    assert.equal(r.body.error.param, param);
    if (param !== 'SECRETVAL') assert.equal(r.text.includes('SECRETVAL'), false, qs);
  }
});

test('查询参数统一规则：其他接口带任何参数都拒绝，POST 不执行', async () => {
  const cookie = await login('front');
  const id = uid('QRY');
  await request('POST', '/api/orders', { cookie, body: orderBody(id) });
  for (const path of [`/api/orders/${id}?x=1`, '/api/me?x=1', '/healthz?x=1']) {
    const r = await request('GET', path, { cookie });
    assert.equal(r.status, 400, path);
    assert.equal(r.body.error.param, 'x');
  }
  const post = await request('POST', `/api/orders/${id}/checkout?x=1`, { cookie, body: { date: '2026-12-05' } });
  assert.equal(post.status, 400);
  assert.equal(post.body.error.param, 'x');
  assert.equal((await env.pool.query('SELECT checked_out_on FROM orders WHERE id = $1', [id])).rows[0].checked_out_on, null);
  // 未登录时先得 401
  assert.equal((await request('GET', '/api/me?x=1')).status, 401);
});

test('健康检查与不存在的路径', async () => {
  assert.deepEqual((await request('GET', '/healthz')).body, { ok: true });
  const cookie = await login('front');
  assert.equal((await request('GET', '/api/nothing', { cookie })).body.error.code, 'NOT_FOUND');
  assert.equal((await request('GET', '/api/orders/NO-SUCH', { cookie })).body.error.code, 'ORDER_NOT_FOUND');
  assert.equal((await request('PUT', '/api/orders', { cookie })).status, 405);
});
