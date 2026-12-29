// 财务的只读访问与主管所属苗圃不影响寄养单权限（005 编码计划 10.2：AC10、E-5～E-7、AC-104）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upsertAccount } from '../../src/server/accounts.mjs';
import { ACCOUNTS, at, orderBody, PASSWORDS, useServer } from './helpers.mjs';

const { env, as, request, login } = useServer();

const TODAY = '2026-12-10';
const READ_ONLY = '财务账号只能查看，不能办理寄养单的操作';

const create = async (over = {}, today = TODAY) => {
  const r = await as('front', today, 'POST', '/api/orders', orderBody({ nursery: 'FN', ...over }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};

// 第 5.2 节表中的办理与预览接口（单号用 {id} 占位）
const OPERATIONS = [
  ['POST', '/api/orders', {}],
  ['POST', '/api/orders/{id}/customer', { customerName: '新名字', customerPhone: '13900000000' }],
  ['POST', '/api/orders/{id}/notices', { date: TODAY }],
  ['GET', `/api/orders/{id}/checkout-preview?date=${TODAY}`],
  ['POST', '/api/orders/{id}/checkout', { date: TODAY }],
  ['POST', '/api/orders/{id}/transfer', {}],
  ['POST', '/api/orders/{id}/renewals', { renewDate: TODAY, pickupDate: '2026-12-20' }],
  ['POST', '/api/orders/{id}/pauses', { start: '2026-12-11', end: '2026-12-13' }],
  ['POST', '/api/orders/{id}/pauses/1/end', { end: '2026-12-14' }],
  ['POST', '/api/orders/{id}/pauses/1/cancel', {}],
  ['GET', '/api/orders/{id}/void-preview'],
  ['POST', '/api/orders/{id}/void', { reason: '下错了' }],
  ['GET', '/api/orders/{id}/move-preview?nursery=QS'],
  ['POST', '/api/orders/{id}/moves', { nursery: 'QS' }],
  ['POST', '/api/joint-checkouts/options', { from: '{id}', date: TODAY }],
  ['POST', '/api/joint-checkouts/preview', { from: '{id}', date: TODAY, orderIds: ['{id}', 'X'] }],
  ['POST', '/api/joint-checkouts', { from: '{id}', date: TODAY, orderIds: ['{id}', 'X'] }],
];

const fill = (v, id) => JSON.parse(JSON.stringify(v ?? null).replaceAll('{id}', id));

test('005 AC10 财务能看列表与详情（内容与主管相同，电话完整），actions 全部不可办', async () => {
  const id = await create({ customerName: '财务看客户', customerPhone: '13712345678' });
  const finList = await as('fin', TODAY, 'GET', '/api/orders?nursery=FN');
  const supList = await as('sup', TODAY, 'GET', '/api/orders?nursery=FN');
  assert.equal(finList.status, 200);
  assert.deepEqual(finList.body, supList.body);
  assert.deepEqual(finList.body.items[0].customer, { name: '财务看客户', phone: '13712345678' });
  const fin = await as('fin', TODAY, 'GET', `/api/orders/${id}`);
  const sup = await as('sup', TODAY, 'GET', `/api/orders/${id}`);
  assert.equal(fin.status, 200);
  const { actions: finActions, ...finRest } = fin.body;
  const { actions: _, ...supRest } = sup.body;
  assert.deepEqual(finRest, supRest);
  for (const [k, v] of Object.entries(finActions)) {
    if (k === 'moveTargets') assert.deepEqual(v, []);
    else if (k.startsWith('can')) assert.equal(v, false, k);
    else assert.equal(v, READ_ONLY, k);
  }
});

test('005 AC10 财务直接请求任何办理与预览都 403（先于单号、请求体与查询参数的判断），单子不变', async () => {
  const id = await create();
  const before = await as('sup', TODAY, 'GET', `/api/orders/${id}`);
  const cookie = await login('fin', at(TODAY));
  for (const target of [id, 'NO-SUCH-ORDER']) {
    for (const [method, path, body] of OPERATIONS) {
      const r = await request(method, path.replaceAll('{id}', encodeURIComponent(target)), { cookie, now: at(TODAY), body: method === 'POST' ? fill(body, target) : undefined });
      assert.deepEqual([r.status, r.body.error.code, r.body.error.message], [403, 'FORBIDDEN_ROLE', READ_ONLY], `${method} ${path}`);
    }
  }
  // 请求体不合要求、查询参数多余时同样 403
  const bad = await request('POST', `/api/orders/${id}/checkout`, { cookie, now: at(TODAY), body: { date: 'x' } });
  assert.equal(bad.status, 403);
  const badQuery = await request('GET', `/api/orders/${id}/checkout-preview?foo=1`, { cookie, now: at(TODAY) });
  assert.equal(badQuery.status, 403);
  const after = await as('sup', TODAY, 'GET', `/api/orders/${id}`);
  assert.deepEqual(after.body, before.body);
});

test('005 AC10 财务请求寄养单清单导出被拒；浏览器打开时为现有拒绝页', async () => {
  const cookie = await login('fin');
  const json = await request('GET', '/api/orders/export', { cookie });
  assert.deepEqual([json.status, json.body.error.code, json.body.error.message], [403, 'FORBIDDEN_ROLE', '只有主管能导出寄养单清单']);
  const html = await request('GET', '/api/orders/export', { cookie, headers: { Accept: 'text/html' } });
  assert.equal(html.status, 403);
  assert.match(html.headers.get('content-type'), /text\/html/);
  assert.match(html.text, /只有主管能导出寄养单清单/);
});

test('005 E-5 设了所属苗圃 QS 的主管在 HQ 的单子上照常转待处置、作废、转苗圃、登记出园', async () => {
  const today = '2026-12-01';
  // 代管满 30 个养护日、两次有效通知：可以转待处置
  const custody = await create({ nursery: 'HQ', orderedOn: '2026-09-20', checkIn: '2026-09-20', pickupDate: '2026-10-01' }, '2026-09-20');
  for (const date of ['2026-10-02', '2026-10-10']) {
    assert.equal((await as('front', today, 'POST', `/api/orders/${custody}/notices`, { date })).status, 201);
  }
  const list = await as('nsup', today, 'GET', '/api/orders?nursery=HQ');
  assert.equal(list.status, 200);
  assert.ok(list.body.items.some((it) => it.id === custody));
  const tr = await as('nsup', today, 'POST', `/api/orders/${custody}/transfer`, {});
  assert.equal(tr.status, 200, JSON.stringify(tr.body));
  assert.equal(tr.body.status, 'pending_disposal');

  const v = await create({ nursery: 'HQ' }, today);
  assert.equal((await as('nsup', today, 'POST', `/api/orders/${v}/void`, { reason: '下错了' })).body.status, 'voided');
  const m = await create({ nursery: 'HQ' }, today);
  const moved = await as('nsup', today, 'POST', `/api/orders/${m}/moves`, { nursery: 'FN' });
  assert.equal(moved.status, 200);
  const c = await create({ nursery: 'HQ' }, today);
  const out = await as('nsup', '2026-12-05', 'POST', `/api/orders/${c}/checkout`, { date: '2026-12-05' });
  assert.equal(out.status, 200);
  assert.equal(out.body.status, 'closed');
});

test('005 E-6 前台照常办理，actions 与改动前相同；AC-104 没设所属苗圃的主管同样照常', async () => {
  const id = await create();
  const front = await as('front', TODAY, 'GET', `/api/orders/${id}`);
  assert.deepEqual(front.body.actions, {
    canCheckOut: true, canNotice: true, canRenew: true, canTransfer: false, transferDisabledReason: '只有主管能转待处置',
    canPause: true, pauseDisabledReason: null, canVoid: false, voidDisabledReason: '只有主管能作废', canMove: true, moveDisabledReason: null,
    moveTargets: front.body.actions.moveTargets,
  });
  const sup = await as('sup', TODAY, 'GET', `/api/orders/${id}`);
  assert.equal(sup.body.actions.canVoid, true);
  assert.equal((await as('sup', TODAY, 'POST', `/api/orders/${id}/notices`, { date: TODAY })).status, 201);
  assert.equal((await as('front', TODAY, 'POST', `/api/orders/${id}/checkout`, { date: TODAY })).status, 200);
});

test('005 E-7 不含新内容的配置照常登录；改掉所属苗圃后已登录的会话在下一次请求看到新的苗圃', async () => {
  const plain = { login: 'it-plain', name: '旧配置前台', role: 'frontdesk', password: 'pw-plain-123' };
  await upsertAccount(env.pool, plain, 'test-setup');
  const r = await request('POST', '/api/session', { body: { login: plain.login, password: plain.password } });
  assert.equal(r.status, 200);
  assert.equal(r.body.account.nursery, null);

  const cookie = await login('nsup');
  assert.equal((await request('GET', '/api/me', { cookie })).body.account.nursery, 'QS');
  await upsertAccount(env.pool, { ...ACCOUNTS.nsup, nursery: 'HQ', password: PASSWORDS.nsup }, 'test-setup');
  const me = await request('GET', '/api/me', { cookie });
  assert.equal(me.status, 200);
  assert.deepEqual(me.body.account, { login: 'it-nsup', name: '测试苗圃主管', role: 'supervisor', roleLabel: '主管', nursery: 'HQ' });
  await upsertAccount(env.pool, { ...ACCOUNTS.nsup, password: PASSWORDS.nsup }, 'test-setup');
  // 财务配置里填了所属苗圃也不存（A-8）
  await upsertAccount(env.pool, { ...ACCOUNTS.fin, nursery: 'QS', password: PASSWORDS.fin }, 'test-setup');
  const fin = await request('GET', '/api/me', { cookie: await login('fin') });
  assert.deepEqual(fin.body.account, { login: 'it-fin', name: '测试财务', role: 'finance', roleLabel: '财务', nursery: null });
});
