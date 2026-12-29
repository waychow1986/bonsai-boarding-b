// 004 导出接口（编码计划 10.2）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, CLOCK_TOKEN, orderBody, useServer } from './helpers.mjs';
import { readSheet, sheetText } from '../support/xlsx-read.mjs';

const { env, logs, as, login, request } = useServer();
const TODAY = '2026-12-28';
const HEADER = ['单号', '客户姓名', '客户电话', '苗圃', '进园日', '约定取回日', '盆数'];

const day = (n) => `2026-12-${String(n).padStart(2, '0')}`;
const create = async (over = {}) => {
  const r = await as('front', TODAY, 'POST', '/api/orders', orderBody(over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const legacy = async (id, over = {}) => {
  const r = await as('front', TODAY, 'POST', '/api/test-support/legacy-orders', orderBody({ id, ...over }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};

// 以主管导出，取回原始字节
async function exportAs(who, qs = '', headers = {}) {
  const cookie = await login(who, at(TODAY));
  const res = await fetch(`${env.base}/api/orders/export${qs ? `?${qs}` : ''}`, {
    headers: { Cookie: cookie, 'X-Test-Clock-Token': CLOCK_TOKEN, 'X-Test-Now': at(TODAY), ...headers },
  });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, buf, text: buf.toString('utf8') };
}

async function listAllIds(qs) {
  const out = [];
  const first = await as('sup', TODAY, 'GET', `/api/orders?${qs}`);
  out.push(...first.body.items.map((o) => o.id));
  for (let p = 2; p <= first.body.pageCount; p += 1) out.push(...(await as('sup', TODAY, 'GET', `/api/orders?${qs}&page=${p}`)).body.items.map((o) => o.id));
  return { ids: out, total: first.body.total };
}

test('004 AC16、SP-4 前台请求导出 403（即使参数不合要求）；浏览器打开得到拒绝页；未登录 401', async () => {
  for (const qs of ['', 'phone=123', 'page=1']) {
    const r = await exportAs('front', qs);
    assert.equal(r.status, 403, qs);
    const body = JSON.parse(r.text);
    assert.deepEqual([body.error.code, body.error.message], ['FORBIDDEN_ROLE', '只有主管能导出寄养单清单']);
    assert.notEqual(r.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }
  const page = await exportAs('front', '', { Accept: 'text/html,application/xhtml+xml' });
  assert.equal(page.status, 403);
  assert.match(page.headers.get('content-type'), /^text\/html/);
  assert.ok(page.text.includes('只有主管能导出寄养单清单'));
  assert.ok(page.text.includes('← 返回列表'));
  assert.equal(page.text.includes('<script'), false);
  for (const h of ['content-security-policy', 'x-content-type-options', 'referrer-policy']) assert.ok(page.headers.get(h), h);
  assert.equal(page.headers.get('content-disposition'), null);
  const anon = await request('GET', '/api/orders/export');
  assert.equal(anon.status, 401);
});

test('004 AC7、AC8、AC9、AC15、AC-114 主管按电话 + 状态 + 苗圃 + 单号导出：行数 = total = X-Export-Count，单号与顺序同列表逐页结果', async () => {
  const phone = '13812345678';
  const made = [];
  for (let i = 1; i <= 23; i += 1) made.push(await create({ nursery: 'EX', customerName: i === 1 ? '=1+1' : `客户${i}`, customerPhone: phone, orderedOn: day(i), checkIn: day(i), pickupDate: '2027-01-20' }));
  const voided = await create({ nursery: 'EX', customerPhone: phone });
  assert.equal((await as('sup', TODAY, 'POST', `/api/orders/${voided}/void`, { reason: '登记错误' })).status, 200);
  await create({ nursery: 'EX', customerPhone: '13900000000' });
  await create({ nursery: 'EY', customerPhone: phone });
  const old = await legacy('OLD-EX-1', { nursery: 'EX' });

  // 条件：电话 + 苗圃 + 单号，所有状态，从旧到新（跨 2 页）
  const qs = `phone=${phone}&nursery=EX&q=JY26EX&sort=checkin_asc`;
  const listed = await listAllIds(qs);
  assert.equal(listed.total, 24);
  const r = await exportAs('sup', qs);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(r.headers.get('x-export-count'), '24');
  assert.equal(Number(r.headers.get('content-length')), r.buf.length);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  for (const h of ['content-security-policy', 'x-content-type-options', 'referrer-policy']) assert.ok(r.headers.get(h), h);
  assert.equal(r.headers.get('content-disposition'),
    `attachment; filename="orders-${TODAY}.xlsx"; filename*=UTF-8''${encodeURIComponent(`寄养单清单-${TODAY}.xlsx`)}`);
  const t = sheetText(r.buf);
  assert.deepEqual(t[0], HEADER);
  assert.equal(t.length - 1, listed.total);
  assert.deepEqual(t.slice(1).map((row) => row[0]), listed.ids);
  assert.ok(t.slice(1).some((row) => row[0] === voided), '已作废的单子在内');
  const at1 = t.findIndex((row) => row[0] === made[0]);
  assert.deepEqual(t[at1], [made[0], '=1+1', '138****5678', 'EX', day(1), '2027-01-20', '1']);
  const { rows, sheetXml } = readSheet(r.buf);
  assert.equal(rows[at1][1].type, 'inlineStr');
  assert.equal(rows[at1][6].type, 'n');
  assert.equal(/<f[ >]/.test(sheetXml), false);
  assert.equal(r.text.includes(phone), false);

  // 只按苗圃、状态：没有客户信息的旧单 B、C 两格为空
  const r2 = await exportAs('sup', 'nursery=EX&status=custody&q=OLD-EX');
  assert.deepEqual(sheetText(r2.buf).slice(1), [[old, '', '', 'EX', '2026-12-01', '2026-12-10', '1']]);
});

test('004 AC8 按状态条件导出只含该状态的单子', async () => {
  const a = await create({ nursery: 'ES', customerPhone: '13700000001' });
  const b = await create({ nursery: 'ES', customerPhone: '13700000001', pickupDate: day(25) });
  const r = await exportAs('sup', 'nursery=ES&status=awaiting_pickup');
  assert.deepEqual(sheetText(r.buf).slice(1).map((x) => x[0]), [b]);
  const all = await exportAs('sup', 'nursery=ES');
  assert.deepEqual(sheetText(all.buf).slice(1).map((x) => x[0]).sort(), [a, b].sort());
});

test('004 路由顺序与响应：主管 GET /api/orders/export 得到 xlsx 而不是 404；POST 为 405；请求日志的路由名为 /api/orders/export', async () => {
  logs.length = 0;
  const r = await exportAs('sup');
  assert.equal(r.status, 200);
  assert.equal(r.buf.subarray(0, 2).toString('latin1'), 'PK');
  assert.ok(logs.some((l) => JSON.parse(l).route === '/api/orders/export'));
  const cookie = await login('sup');
  const post = await request('POST', '/api/orders/export', { cookie, body: {} });
  assert.equal(post.status, 405);
});

test('004 FR-033、AC-113 导出不接受 page、pageSize；参数不合要求时 400 指明参数', async () => {
  for (const [qs, param, reason] of [
    ['page=1', 'page', '不认识的参数'], ['pageSize=20', 'pageSize', '不认识的参数'], ['phone=12345', 'phone', '应为完整的 11 位手机号或手机号后四位'],
    ['phone=', 'phone', '不能为空'], ['sort=xyz', 'sort', '必须是 checkin_desc、checkin_asc 之一'], ['status=x', 'status', null],
    ['nursery=a&nursery=b', 'nursery', '只能出现一次'],
  ]) {
    const r = await exportAs('sup', qs);
    assert.equal(r.status, 400, qs);
    const e = JSON.parse(r.text).error;
    assert.deepEqual([e.code, e.param], ['INVALID_QUERY', param], qs);
    if (reason) assert.equal(e.reason, reason);
    assert.equal(r.text.includes('12345') || r.text.includes('xyz'), false);
  }
});

test('004 AC10、QB-1 当前条件下 5000 张时导出完成，文件中 5000 行', async () => {
  await env.pool.query(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, created_at, created_by, formal_id, customer_name, customer_phone)
    SELECT 'BIG' || lpad(g::text, 5, '0'), 'BG', '2026-12-01', date '2026-06-01' + (g % 200), date '2026-12-01' + (g % 60), now(), 'it-front', true,
           CASE WHEN g % 8 = 0 THEN NULL ELSE '客户' || g END, CASE WHEN g % 8 = 0 THEN NULL ELSE '13' || lpad(g::text, 9, '0') END
      FROM generate_series(1, 5000) g`);
  await env.pool.query("INSERT INTO pots (order_id, position, diameter_cm, daily_price) SELECT id, 1, 30, 4 FROM orders WHERE nursery = 'BG'");
  const started = Date.now();
  const r = await exportAs('sup', 'nursery=BG');
  const ms = Date.now() - started;
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-export-count'), '5000');
  const t = sheetText(r.buf);
  assert.equal(t.length, 5001);
  assert.equal(new Set(t.slice(1).map((x) => x[0])).size, 5000);
  // 只记录耗时，不作断言（H-2）
  console.log(`# 004 导出 5000 张用时 ${ms} ms，文件 ${r.buf.length} 字节`);
});
