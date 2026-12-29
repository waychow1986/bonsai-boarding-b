// 正式寄养单号（002 编码计划 8.2：AC9、AC10、FR-036）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp } from '../../src/server/app.mjs';
import { orderBody, useServer } from './helpers.mjs';

const { env, as, request, login } = useServer();

const create = async (over = {}, today = '2026-12-28', who = 'front') => {
  const r = await as(who, today, 'POST', '/api/orders', orderBody({ orderedOn: '2026-12-20', checkIn: '2026-12-20', pickupDate: '2027-01-10', ...over }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const legacy = (body, today = '2026-12-28') => as('front', today, 'POST', '/api/test-support/legacy-orders', orderBody(body));

test('002 AC9 首张为 JY26HQ0001，第二张为 0002；下单日期在 2027 年的从 JY27HQ0001 起', async () => {
  const a = await create({ nursery: 'HQ' });
  assert.deepEqual([a.id, a.formalId], ['JY26HQ0001', true]);
  assert.equal((await create({ nursery: 'HQ' })).id, 'JY26HQ0002');
  assert.equal((await create({ nursery: 'HQ', orderedOn: '2027-01-02', checkIn: '2027-01-02' }, '2027-01-02')).id, 'JY27HQ0001');
  assert.equal((await create({ nursery: 'HQ' })).id, 'JY26HQ0003');
});

test('002 AC9 另一苗圃同年也从 0001 起', async () => {
  assert.equal((await create({ nursery: 'QS' })).id, 'JY26QS0001');
});

test('002 AC9 续寄单自动给号：苗圃同原单，年份取续寄日', async () => {
  const a = await create({ nursery: 'RN', pickupDate: '2026-12-25' });
  assert.equal(a.id, 'JY26RN0001');
  const r = await as('front', '2027-01-05', 'POST', `/api/orders/${a.id}/renewals`, { newId: 'JY27RN9999', renewDate: '2027-01-05', pickupDate: '2027-02-01' });
  assert.equal(r.status, 201);
  assert.deepEqual([r.body.id, r.body.nursery, r.body.formalId, r.body.renewedFrom], ['JY27RN0001', 'RN', true, 'JY26RN0001']);
});

test('002 AC9 请求带 id 不起作用：单号仍由系统给', async () => {
  const r = await create({ nursery: 'ID', id: 'JY26ID0777' });
  assert.equal(r.id, 'JY26ID0001');
  assert.equal((await env.pool.query("SELECT count(*)::int AS n FROM orders WHERE id = 'JY26ID0777'")).rows[0].n, 0);
  // 没有修改单号的接口
  const cookie = await login('front');
  for (const method of ['PUT', 'PATCH']) assert.equal((await request(method, `/api/orders/${r.id}`, { cookie, body: { id: 'X' } })).status, 405);
});

test('002 FR-036 并发 10 个新建都得到不同的号，流水连续', async () => {
  const cookie = await login('front');
  const results = await Promise.all(Array.from({ length: 10 }, () => request('POST', '/api/orders', {
    cookie, body: orderBody({ nursery: 'CC', orderedOn: '2026-12-20', checkIn: '2026-12-20', pickupDate: '2027-01-10' }),
  })));
  assert.deepEqual(results.map((r) => r.status), Array(10).fill(201));
  const ids = results.map((r) => r.body.id).sort();
  assert.deepEqual(ids, Array.from({ length: 10 }, (_, i) => `JY26CC${String(i + 1).padStart(4, '0')}`));
});

test('002 FR-036 与旧单手填的单号相同时跳过；旧单不抬高流水号（A-2）', async () => {
  assert.equal((await legacy({ id: 'JY26SK0002', nursery: 'SK' })).status, 201);
  assert.equal((await create({ nursery: 'SK' })).id, 'JY26SK0001');
  assert.equal((await create({ nursery: 'SK' })).id, 'JY26SK0003');
});

test('002 AC11 FR-032 作废、转走的号不再分配', async () => {
  const v = await create({ nursery: 'VD' });
  assert.equal((await as('sup', '2026-12-28', 'POST', `/api/orders/${v.id}/void`, { reason: '下错了' })).status, 200);
  assert.equal((await create({ nursery: 'VD' })).id, 'JY26VD0002');
  await create({ nursery: 'MB' });
  const m = await create({ nursery: 'MA' });
  const moved = await as('front', '2026-12-28', 'POST', `/api/orders/${m.id}/moves`, { nursery: 'MB' });
  assert.equal(moved.body.id, 'JY26MB0002');
  assert.equal((await create({ nursery: 'MA' })).id, 'JY26MA0002');
  const { rows } = await env.pool.query("SELECT prefix, last_serial FROM id_serials WHERE prefix IN ('JY26MA', 'JY26MB', 'JY26VD') ORDER BY prefix");
  assert.deepEqual(rows, [{ prefix: 'JY26MA', last_serial: 2 }, { prefix: 'JY26MB', last_serial: 2 }, { prefix: 'JY26VD', last_serial: 2 }]);
});

test('002 T-10 9999 用完时 409，计数不变，单子不保存', async () => {
  await env.pool.query("INSERT INTO id_serials VALUES ('JY26EX', 9999)");
  const r = await as('front', '2026-12-28', 'POST', '/api/orders', orderBody({ nursery: 'EX', orderedOn: '2026-12-20', checkIn: '2026-12-20', pickupDate: '2027-01-10' }));
  assert.deepEqual([r.status, r.body.error.code, r.body.error.message], [409, 'ID_SERIAL_EXHAUSTED', '该苗圃 2026 年的单号已用完（最多 9999 张）']);
  assert.equal((await env.pool.query("SELECT last_serial FROM id_serials WHERE prefix = 'JY26EX'")).rows[0].last_serial, 9999);
  assert.equal((await env.pool.query("SELECT count(*)::int AS n FROM orders WHERE nursery = 'EX'")).rows[0].n, 0);
});

test('002 AC10 旧单单号不变、按原单号能找到并打开；旧单续寄出的续寄单给正式单号', async () => {
  const r = await legacy({ id: '2026112003', nursery: 'QS', orderedOn: '2026-11-20', checkIn: '2026-11-20', pickupDate: '2026-12-01' });
  assert.equal(r.status, 201);
  assert.deepEqual([r.body.id, r.body.formalId], ['2026112003', false]);
  assert.deepEqual((await as('front', '2026-12-28', 'GET', '/api/orders?q=2026112003')).body.items.map((o) => o.id), ['2026112003']);
  assert.equal((await as('front', '2026-12-28', 'GET', '/api/orders/2026112003')).status, 200);
  const renewed = await as('front', '2026-12-28', 'POST', '/api/orders/2026112003/renewals', { renewDate: '2026-12-28', pickupDate: '2027-01-10' });
  assert.match(renewed.body.id, /^JY26QS\d{4}$/);
  const dup = await legacy({ id: '2026112003' });
  assert.deepEqual(dup.body.error.problems, [{ field: 'id', message: '寄养单 2026112003 已存在' }]);
});

test('002 8.4 旧单造数入口：没带令牌 403；服务未配置测试令牌时 404，与不存在的路径相同', async () => {
  const cookie = await login('front');
  const noToken = await request('POST', '/api/test-support/legacy-orders', { cookie, body: orderBody({ id: 'NOTOKEN1' }) });
  assert.deepEqual([noToken.status, noToken.body.error.code], [403, 'TEST_SEED_FORBIDDEN']);
  const wrong = await request('POST', '/api/test-support/legacy-orders', { cookie, body: orderBody({ id: 'NOTOKEN1' }), headers: { 'X-Test-Clock-Token': 'wrong' } });
  assert.deepEqual([wrong.status, wrong.body.error.code], [403, 'TEST_CLOCK_FORBIDDEN']);

  const server = createServer(createApp({ pool: env.pool, timeZone: 'Asia/Shanghai' }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const res = await fetch(`${base}/api/test-support/legacy-orders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(orderBody({ id: 'NOTOKEN1' })),
    });
    const missing = await fetch(`${base}/api/no-such-path`, { headers: { Cookie: cookie } });
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), await missing.json());
  } finally {
    await new Promise((r) => server.close(r));
  }
  assert.equal((await env.pool.query("SELECT count(*)::int AS n FROM orders WHERE id = 'NOTOKEN1'")).rows[0].n, 0);
});
