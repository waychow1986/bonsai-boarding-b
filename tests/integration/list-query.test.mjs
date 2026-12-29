// 004 列表：电话条件、每页条数、排序（编码计划 10.2）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderBody, useServer } from './helpers.mjs';

const { as } = useServer();
const TODAY = '2026-12-28';

const day = (n) => `2026-12-${String(n).padStart(2, '0')}`;
const create = async (over = {}, today = TODAY) => {
  const r = await as('front', today, 'POST', '/api/orders', orderBody(over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const legacy = async (id, over = {}) => {
  const r = await as('front', TODAY, 'POST', '/api/test-support/legacy-orders', orderBody({ id, ...over }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const list = (qs, who = 'front') => as(who, TODAY, 'GET', `/api/orders?${qs}`);
const ids = (r) => r.body.items.map((o) => o.id);

// 逐页取完
async function allPages(qs) {
  const out = [];
  const first = await list(qs);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  out.push(...ids(first));
  for (let p = 2; p <= first.body.pageCount; p += 1) out.push(...ids(await list(`${qs}&page=${p}`)));
  return { ids: out, first: first.body };
}

test('004 AC1、AC2、AC15、AC-102 完整号码、后四位、带短横线的号码；没有客户信息的单子查不到', async () => {
  const a1 = await create({ nursery: 'PA', customerPhone: '13812345678' });
  const a2 = await create({ nursery: 'PB', customerPhone: '13812345678' });
  const a3 = (await as('front', '2026-12-20', 'POST', `/api/orders/${a1}/renewals`, { renewDate: '2026-12-20', pickupDate: '2027-01-10' })).body.id;
  assert.equal((await as('sup', TODAY, 'POST', `/api/orders/${a2}/void`, { reason: '登记错误' })).status, 200);
  const b = await create({ nursery: 'PA', customerPhone: '13987655678' });
  const c = await create({ nursery: 'PA', customerPhone: '13700001234' });
  await legacy('OLD-PH-5678', { nursery: 'PA' });

  assert.deepEqual(ids(await list('phone=13812345678')).sort(), [a1, a2, a3].sort());
  assert.deepEqual(ids(await list(`phone=${encodeURIComponent('138-1234-5678')}`)).sort(), [a1, a2, a3].sort());
  assert.deepEqual(ids(await list(`phone=${encodeURIComponent(' 138 1234 5678 ')}`)).sort(), [a1, a2, a3].sort());
  // 后四位：两位客户都查到，末四位不同的不出现；旧单（单号含 5678、没有客户信息）查不到
  assert.deepEqual(ids(await list('phone=5678')).sort(), [a1, a2, a3, b].sort());
  assert.deepEqual(ids(await list('phone=56-78')).sort(), [a1, a2, a3, b].sort());
  assert.equal(ids(await list('phone=5678')).includes(c), false);
});

test('004 AC3 按电话查不到时 total 为 0、items 为空', async () => {
  const r = await list('phone=19999999999');
  assert.equal(r.status, 200);
  assert.equal(r.body.total, 0);
  assert.deepEqual(r.body.items, []);
});

test('004 AC4、AC6 每页条数与进园日排序，跨页顺序连续；进园日相同两种排序下都是后登记的在前', async () => {
  const made = [];
  for (let i = 1; i <= 25; i += 1) {
    const d = day(i);
    made.push({ id: await create({ nursery: 'SZ', orderedOn: d, checkIn: d, pickupDate: '2027-01-20' }), checkIn: d });
  }
  // 同一进园日的两张：后登记的在前
  const same1 = await create({ nursery: 'SZ', orderedOn: day(10), checkIn: day(10), pickupDate: '2027-01-20' });
  const same2 = await create({ nursery: 'SZ', orderedOn: day(10), checkIn: day(10), pickupDate: '2027-01-20' });

  const def = await list('nursery=SZ');
  assert.deepEqual([def.body.pageSize, def.body.total, def.body.pageCount, def.body.items.length], [20, 27, 2, 20]);
  const desc = await allPages('nursery=SZ');
  const asc = await allPages('nursery=SZ&sort=checkin_asc');
  const byDesc = [...made].reverse().map((m) => m.id);
  const i10 = byDesc.indexOf(made[9].id);
  byDesc.splice(i10, 0, same2, same1);
  assert.deepEqual(desc.ids, byDesc);
  const byAsc = made.map((m) => m.id);
  const j10 = byAsc.indexOf(made[9].id);
  byAsc.splice(j10, 0, same2, same1);
  assert.deepEqual(asc.ids, byAsc);

  const p50 = await list('nursery=SZ&pageSize=50');
  assert.deepEqual([p50.body.pageSize, p50.body.pageCount, p50.body.items.length], [50, 1, 27]);
  const p100 = await list('nursery=SZ&pageSize=100&sort=checkin_asc');
  assert.deepEqual([p100.body.pageSize, p100.body.items[0].id], [100, made[0].id]);
});

test('004 AC5、AC17 电话、状态、苗圃、单号与每页条数、排序同时生效；逐页的并集等于全部满足条件的单子；状态张数按条件统计', async () => {
  // 苗圃 MX 下：电话 13655550001 的 23 张（21 张在养、2 张待取）、别的电话 3 张；苗圃 MY 下同电话 2 张
  const phone = '13655550001';
  const mine = [];
  for (let i = 1; i <= 21; i += 1) mine.push(await create({ nursery: 'MX', customerPhone: phone, orderedOn: day(i), checkIn: day(i), pickupDate: '2027-01-20' }));
  const awaiting = [];
  for (let i = 0; i < 2; i += 1) awaiting.push(await create({ nursery: 'MX', customerPhone: phone, orderedOn: day(1), checkIn: day(1), pickupDate: day(25) }));
  for (let i = 0; i < 3; i += 1) await create({ nursery: 'MX', customerPhone: '13655550002' });
  for (let i = 0; i < 2; i += 1) await create({ nursery: 'MY', customerPhone: phone });
  const voided = await create({ nursery: 'MX', customerPhone: phone });
  assert.equal((await as('sup', TODAY, 'POST', `/api/orders/${voided}/void`, { reason: '登记错误' })).status, 200);

  const base = `phone=${phone}&nursery=MX&q=JY26MX`;
  const all = await allPages(`${base}&status=boarding&pageSize=20&sort=checkin_asc`);
  assert.equal(all.first.total, 21);
  assert.equal(new Set(all.ids).size, 21);
  assert.deepEqual([...all.ids].sort(), [...mine].sort());
  const counts = (await list(base)).body.statusCounts;
  assert.deepEqual(counts, { all: 24, boarding: 21, awaiting_pickup: 2, custody: 0, pending_disposal: 0, closed: 0, voided: 1 });
  for (const [s, n] of Object.entries(counts)) {
    if (s === 'all') continue;
    assert.equal((await list(`${base}&status=${s}&pageSize=100`)).body.items.length, n, s);
  }
  assert.deepEqual(ids(await list(`${base}&status=awaiting_pickup`)).sort(), [...awaiting].sort());
});

test('004 AC-113 phone、pageSize、sort 不合要求或出现两次时 400，指明参数、不回显原值、不返回 items；不传时为缺省', async () => {
  const cases = [
    ['phone=123456', 'phone', '应为完整的 11 位手机号或手机号后四位'],
    ['phone=56a8', 'phone', '应为完整的 11 位手机号或手机号后四位'],
    ['phone=', 'phone', '不能为空'],
    ['phone=%20-%20', 'phone', '不能为空'],
    ['pageSize=30', 'pageSize', '必须是 20、50、100 之一'],
    ['pageSize=020', 'pageSize', '必须是 20、50、100 之一'],
    ['sort=xyz', 'sort', '必须是 checkin_desc、checkin_asc 之一'],
    ['phone=5678&phone=5678', 'phone', '只能出现一次'],
    ['pageSize=20&pageSize=50', 'pageSize', '只能出现一次'],
  ];
  for (const [qs, param, reason] of cases) {
    const r = await list(qs);
    assert.equal(r.status, 400, qs);
    assert.deepEqual([r.body.error.code, r.body.error.param, r.body.error.reason], ['INVALID_QUERY', param, reason], qs);
    assert.equal('items' in r.body, false);
    assert.equal(r.text.includes('123456') || r.text.includes('xyz') || r.text.includes('56a8'), false, qs);
  }
  const def = await list('');
  assert.equal(def.status, 200);
  assert.equal(def.body.pageSize, 20);
  const checkIns = def.body.items.map((o) => o.checkIn);
  assert.deepEqual(checkIns, [...checkIns].sort().reverse());
});
