// 004 客户信息：新建必填、续寄沿用、转苗圃不变、补填与修改、记录、日志（编码计划 10.2）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderBody, useServer } from './helpers.mjs';

const { env, logs, as } = useServer();
const TODAY = '2026-12-28';

const countOrders = async () => Number((await env.pool.query('SELECT count(*) FROM orders')).rows[0].count);
const countRecords = async () => Number((await env.pool.query('SELECT count(*) FROM customer_records')).rows[0].count);
const create = async (over = {}, who = 'front', today = TODAY) => {
  const r = await as(who, today, 'POST', '/api/orders', orderBody(over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const legacy = async (id, over = {}) => {
  const r = await as('front', TODAY, 'POST', '/api/test-support/legacy-orders', orderBody({ id, ...over }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const detail = (id, today = TODAY) => as('front', today, 'GET', `/api/orders/${encodeURIComponent(id)}`);
const setCustomer = (id, body, who = 'front', today = TODAY) => as(who, today, 'POST', `/api/orders/${encodeURIComponent(id)}/customer`, body);
const renew = (id, today = '2026-12-20') => as('front', today, 'POST', `/api/orders/${id}/renewals`, { renewDate: today, pickupDate: '2027-01-10' });
const listBy = (qs) => as('front', TODAY, 'GET', `/api/orders?${qs}`);

test('004 AC11、AC-115 新建不带或带不合规则的客户信息时 400，问题与其他字段一并列出，单子不保存', async () => {
  const before = await countOrders();
  const cases = [
    [{ customerName: undefined, customerPhone: undefined }, [['customerName', '请填写客户姓名'], ['customerPhone', '请填写客户电话']]],
    [{ customerName: '   ' }, [['customerName', '请填写客户姓名']]],
    [{ customerName: '字'.repeat(51) }, [['customerName', '客户姓名最多 50 个字，现在是 51 个字']]],
    [{ customerName: 12 }, [['customerName', '客户姓名 必须是文字']]],
    [{ customerPhone: '1381234567' }, [['customerPhone', '客户电话应为 11 位手机号，现在是 10 位']]],
    [{ customerPhone: '1381234567a' }, [['customerPhone', '客户电话只能填数字']]],
    [{ customerPhone: '03812345678' }, [['customerPhone', '客户电话应为 1 开头的 11 位手机号']]],
    [{ customerPhone: 13812345678 }, [['customerPhone', '客户电话 必须是文字']]],
    // 与其他字段的问题一并列出，客户两项在前
    [{ customerPhone: '', nursery: '', pots: [] }, [['customerPhone', '请填写客户电话'], ['nursery', '缺少 nursery'], ['pots', '至少要有一盆']]],
  ];
  for (const [over, expected] of cases) {
    const body = { ...orderBody(), ...over };
    for (const k of Object.keys(over)) if (over[k] === undefined) delete body[k];
    const r = await as('front', TODAY, 'POST', '/api/orders', body);
    assert.equal(r.status, 400, JSON.stringify(over));
    assert.equal(r.body.error.code, 'VALIDATION_FAILED');
    const got = r.body.error.problems.map((p) => [p.field, p.message]);
    for (const e of expected) assert.ok(got.some((g) => g[0] === e[0] && g[1] === e[1]), `${JSON.stringify(over)} → ${JSON.stringify(got)}`);
    assert.deepEqual(got.slice(0, expected.length).map((g) => g[0]), expected.map((e) => e[0]));
  }
  assert.equal(await countOrders(), before);
});

test('004 AC11、AC-102、AC-104 带短横线的电话保存为 11 位数字；详情、列表显示所填值；记一条“新建时登记”', async () => {
  const d = await create({ customerName: '  张丽华 ', customerPhone: '138-1234-5678', nursery: 'NA' });
  assert.deepEqual(d.customer, { name: '张丽华', phone: '13812345678' });
  assert.deepEqual(d.customerRecords, [{ kind: 'created', date: TODAY, by: { name: '测试前台' } }]);
  assert.deepEqual((await detail(d.id)).body.customer, { name: '张丽华', phone: '13812345678' });
  const list = await listBy(`q=${d.id}`);
  assert.deepEqual(list.body.items.map((o) => o.customer), [{ name: '张丽华', phone: '13812345678' }]);
});

test('004 AC12、AC-110 续寄单沿用原单的客户信息并记“续寄时沿用原单”；原单没有时续寄单也没有、不记录', async () => {
  const a = await create({ customerName: '王建国', customerPhone: '13987655678', nursery: 'RA' });
  const r = await as('sup', '2026-12-20', 'POST', `/api/orders/${a.id}/renewals`, { renewDate: '2026-12-20', pickupDate: '2027-01-10' });
  assert.equal(r.status, 201);
  assert.deepEqual(r.body.customer, { name: '王建国', phone: '13987655678' });
  assert.deepEqual(r.body.customerRecords, [{ kind: 'renewal', date: '2026-12-20', by: { name: '测试主管' } }]);
  // 原单的记录不变
  assert.deepEqual((await detail(a.id)).body.customerRecords.map((x) => x.kind), ['created']);
  const both = await listBy('phone=13987655678');
  assert.deepEqual(both.body.items.map((o) => o.id).sort(), [a.id, r.body.id].sort());

  const old = await legacy('OLD-RN-1', { nursery: 'RB' });
  assert.equal(old.customer, null);
  assert.deepEqual(old.customerRecords, []);
  const r2 = await renew(old.id);
  assert.equal(r2.status, 201);
  assert.equal(r2.body.customer, null);
  assert.deepEqual(r2.body.customerRecords, []);
});

test('004 AC13 转苗圃后客户信息不变、不加记录；按电话查到新单号；用原单号补填也作用于这张单', async () => {
  await create({ nursery: 'MB', customerPhone: '13000000001' });
  const a = await create({ nursery: 'MA', customerName: '陈静', customerPhone: '13600001111' });
  const m = await as('front', TODAY, 'POST', `/api/orders/${a.id}/moves`, { nursery: 'MB' });
  assert.equal(m.status, 200);
  assert.notEqual(m.body.id, a.id);
  assert.deepEqual(m.body.customer, { name: '陈静', phone: '13600001111' });
  assert.deepEqual(m.body.customerRecords.map((x) => x.kind), ['created']);
  const found = await listBy('phone=13600001111');
  assert.deepEqual(found.body.items.map((o) => o.id), [m.body.id]);
  const byOld = await setCustomer(a.id, { customerName: '陈静', customerPhone: '13600002222' });
  assert.equal(byOld.status, 200);
  assert.equal(byOld.body.id, m.body.id);
  assert.deepEqual(byOld.body.customerRecords.map((x) => x.kind), ['edited', 'created']);
});

test('004 AC14、AC-104 旧单补填记“补填”，之后两次修改记“修改”，从新到旧；记录不含姓名电话；不合规则时不变', async () => {
  const old = await legacy('OLD-FILL-1', { nursery: 'FL' });
  const before = await countRecords();
  const bad = await setCustomer(old.id, { customerName: '', customerPhone: '123' });
  assert.equal(bad.status, 400);
  assert.deepEqual(bad.body.error.problems, [
    { field: 'customerName', message: '请填写客户姓名' }, { field: 'customerPhone', message: '客户电话应为 11 位手机号，现在是 3 位' },
  ]);
  assert.equal((await detail(old.id)).body.customer, null);
  assert.equal(await countRecords(), before);

  const f = await setCustomer(old.id, { customerName: '李明', customerPhone: '159 0000 5678' }, 'front', '2027-01-05');
  assert.equal(f.status, 200);
  assert.deepEqual(f.body.customer, { name: '李明', phone: '15900005678' });
  assert.deepEqual(f.body.customerRecords, [{ kind: 'filled', date: '2027-01-05', by: { name: '测试前台' } }]);
  await setCustomer(old.id, { customerName: '李明明', customerPhone: '15900005678' }, 'sup', '2027-01-06');
  const e2 = await setCustomer(old.id, { customerName: '李明明', customerPhone: '15900006789' }, 'front', '2027-01-07');
  assert.deepEqual(e2.body.customerRecords, [
    { kind: 'edited', date: '2027-01-07', by: { name: '测试前台' } },
    { kind: 'edited', date: '2027-01-06', by: { name: '测试主管' } },
    { kind: 'filled', date: '2027-01-05', by: { name: '测试前台' } },
  ]);
  const cols = (await env.pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'customer_records' AND table_schema = current_schema()")).rows.map((r) => r.column_name);
  assert.deepEqual(cols.filter((c) => /name|phone/.test(c)), []);
  // 补填后按电话能查到
  assert.deepEqual((await listBy('phone=15900006789')).body.items.map((o) => o.id), [old.id]);
});

test('004 AC-105 只差空白、空格、短横线时 400“客户信息没有改动”，记录不增加', async () => {
  const d = await create({ nursery: 'NC', customerName: '赵敏', customerPhone: '18611112222' });
  const before = await countRecords();
  for (const body of [{ customerName: '赵敏', customerPhone: '18611112222' }, { customerName: ' 赵敏  ', customerPhone: '186-1111 2222' }]) {
    const r = await setCustomer(d.id, body);
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, 'VALIDATION_FAILED');
    assert.deepEqual(r.body.error.problems, [{ field: 'customer', message: '客户信息没有改动' }]);
  }
  assert.equal(await countRecords(), before);
});

test('004 AC-108 修改续寄链上一张单，另一张的客户信息与记录不变', async () => {
  const a = await create({ nursery: 'CH', customerName: '周芳', customerPhone: '13766668888' });
  const b = (await renew(a.id)).body;
  const r = await setCustomer(b.id, { customerName: '周芳芳', customerPhone: '13766669999' });
  assert.equal(r.status, 200);
  const da = (await detail(a.id)).body;
  assert.deepEqual(da.customer, { name: '周芳', phone: '13766668888' });
  assert.deepEqual(da.customerRecords.map((x) => x.kind), ['created']);
});

test('004 AC-109、BR-2 已结束、已作废的单子能补填；补填前后除客户信息外的详情逐字段相同', async () => {
  const closed = await create({ nursery: 'BC', customerName: '韩梅', customerPhone: '13566667777' });
  assert.equal((await as('front', '2026-12-12', 'POST', `/api/orders/${closed.id}/checkout`, { date: '2026-12-12' })).status, 200);
  const old = await legacy('OLD-VOID-1', { nursery: 'BV' });
  assert.equal((await as('sup', TODAY, 'POST', `/api/orders/${old.id}/void`, { reason: '登记错误' })).status, 200);
  for (const [id, body] of [[closed.id, { customerName: '韩梅梅', customerPhone: '13566667777' }], [old.id, { customerName: '何静', customerPhone: '13655557777' }]]) {
    const { customer: _c, customerRecords: _r, ...before } = (await detail(id)).body;
    const r = await setCustomer(id, body);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const { customer, customerRecords: _r2, ...after } = r.body;
    assert.equal(customer.name, body.customerName);
    assert.deepEqual(after, before);
  }
  assert.deepEqual((await listBy('phone=13655557777')).body.items.map((o) => [o.id, o.status]), [[old.id, 'voided']]);
});

test('004 ER-8 单号不存在时 404；补填接口不接受查询参数', async () => {
  const r = await setCustomer('NOPE-404', { customerName: '甲', customerPhone: '13800000000' });
  assert.equal(r.status, 404);
  assert.equal(r.body.error.code, 'ORDER_NOT_FOUND');
  const d = await create({ nursery: 'QP' });
  const q = await as('front', TODAY, 'POST', `/api/orders/${d.id}/customer?x=1`, { customerName: '乙', customerPhone: '13800000001' });
  assert.equal(q.status, 400);
  assert.equal(q.body.error.code, 'INVALID_QUERY');
});

test('004 数据库约束兜底：只有姓名没有电话、电话不合格式、姓名 51 个字都被拒绝', async () => {
  const d = await create({ nursery: 'DB' });
  for (const sql of [
    'UPDATE orders SET customer_phone = NULL WHERE id = $1',
    "UPDATE orders SET customer_phone = '23800000000' WHERE id = $1",
    `UPDATE orders SET customer_name = '${'字'.repeat(51)}' WHERE id = $1`,
  ]) await assert.rejects(env.pool.query(sql, [d.id]), { code: '23514' });
});

test('004 AC-112 新建、补填、修改、按电话查、导出的全过程中，日志不含客户姓名、电话与所查的后四位', async () => {
  logs.length = 0;
  const d = await create({ nursery: 'LG', customerName: '日志客户乙', customerPhone: '13712344321' });
  const old = await legacy('OLD-LOG-1', { nursery: 'LG' });
  await setCustomer(old.id, { customerName: '日志客户丙', customerPhone: '13798769876' });
  await setCustomer(old.id, { customerName: '日志客户丁', customerPhone: '13798769876' });
  await listBy('phone=13712344321');
  await listBy('phone=9876');
  await listBy('phone=123456');
  const ex = await as('sup', TODAY, 'GET', '/api/orders/export?phone=4321');
  assert.equal(ex.status, 200);
  const text = logs.join('\n');
  assert.ok(text.includes('/api/orders/export'));
  for (const s of ['日志客户乙', '日志客户丙', '日志客户丁', '13712344321', '13798769876', '4321', '9876', '123456', d.id]) {
    assert.equal(text.includes(s), false, '日志中出现了客户内容或所查的号码');
  }
});
