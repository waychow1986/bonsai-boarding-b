import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCOUNTS, PASSWORDS, at, useServer } from './helpers.mjs';

const { request, login, logs } = useServer();

test('AC16 未登录调用接口得 401 missing；页面 302 到登录页并带回原路径', async () => {
  const api = await request('GET', '/api/orders');
  assert.equal(api.status, 401);
  assert.equal(api.body.error.code, 'UNAUTHENTICATED');
  assert.equal(api.body.error.reason, 'missing');
  const page = await request('GET', '/orders/JY26QS0001?tab=x');
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), `/login?next=${encodeURIComponent('/orders/JY26QS0001?tab=x')}`);
  const loginPage = await request('GET', '/login');
  assert.equal(loginPage.status, 200);
});

test('AC16 错误口令与不存在的账号同一提示；登录后 /api/me 返回角色', async () => {
  const wrong = await request('POST', '/api/session', { body: { login: ACCOUNTS.front.login, password: 'wrong-password' } });
  const unknown = await request('POST', '/api/session', { body: { login: 'nobody', password: 'wrong-password' } });
  for (const r of [wrong, unknown]) {
    assert.equal(r.status, 401);
    assert.deepEqual(r.body.error, { code: 'INVALID_CREDENTIALS', message: '账号或密码不对，请重新输入' });
  }
  const empty = await request('POST', '/api/session', { body: { login: '', password: '' } });
  assert.equal(empty.status, 400);
  assert.deepEqual(empty.body.error.problems.map((p) => p.message), ['请填写账号', '请填写密码']);

  const cookie = await login('sup');
  const me = await request('GET', '/api/me', { cookie });
  assert.equal(me.status, 200);
  assert.deepEqual(me.body.account, { login: ACCOUNTS.sup.login, name: '测试主管', role: 'supervisor', roleLabel: '主管', nursery: null });
  assert.equal(me.body.sessionIdleMinutes, 480);
  assert.match(me.body.today, /^\d{4}-\d{2}-\d{2}$/);
});

test('会话 Cookie 为 HttpOnly、Secure、SameSite=Lax', async () => {
  const res = await request('POST', '/api/session', { body: { login: ACCOUNTS.front.login, password: PASSWORDS.front } });
  const c = res.headers.get('set-cookie');
  assert.match(c, /^pb_session=[^;]+; HttpOnly; Secure; SameSite=Lax; Path=\//);
});

test('退出后会话失效', async () => {
  const cookie = await login('front');
  assert.equal((await request('DELETE', '/api/session', { cookie })).status, 204);
  assert.equal((await request('GET', '/api/me', { cookie })).status, 401);
});

test('AC-113 连续输错 5 次后正确口令仍能登录（不锁定）', async () => {
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await request('POST', '/api/session', { body: { login: ACCOUNTS.front.login, password: `bad-${i}` } })).status, 401);
  }
  assert.equal((await request('POST', '/api/session', { body: { login: ACCOUNTS.front.login, password: PASSWORDS.front } })).status, 200);
});

test('AC-113 8 小时没有操作即过期；7 小时 59 分仍有效', async () => {
  const t0 = at('2027-01-05', '09:00');
  const c1 = await login('front', t0);
  const late = await request('GET', '/api/me', { cookie: c1, now: at('2027-01-05', '17:01') });
  assert.equal(late.status, 401);
  assert.equal(late.body.error.reason, 'expired');
  assert.equal(late.body.error.message, '登录已过期，请重新登录');
  // 过期后再用同一 Cookie 也不行
  assert.equal((await request('GET', '/api/me', { cookie: c1, now: at('2027-01-05', '17:02') })).status, 401);

  const c2 = await login('front', t0);
  assert.equal((await request('GET', '/api/me', { cookie: c2, now: at('2027-01-05', '16:59') })).status, 200);
  // 每次操作都续期：从 16:59 起算，次日 00:58 仍有效
  assert.equal((await request('GET', '/api/me', { cookie: c2, now: at('2027-01-06', '00:58') })).status, 200);
});

test('测试时钟令牌不对时 403', async () => {
  const res = await request('GET', '/api/me', { headers: { 'X-Test-Clock-Token': 'nope', 'X-Test-Now': at('2027-01-01') } });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'TEST_CLOCK_FORBIDDEN');
});

test('TG-1 日志里不含口令、单号、姓名', async () => {
  const cookie = await login('front');
  const created = await request('POST', '/api/orders', {
    cookie,
    body: {
      nursery: 'LG', orderedOn: '2026-12-01', checkIn: '2026-12-01', pickupDate: '2026-12-10', pots: [{ diameterCm: 30, dailyPrice: 4 }],
      customerName: '日志客户甲', customerPhone: '13955551234',
    },
  });
  // 系统给的单号同样不进日志
  const id = created.body.id;
  assert.match(id, /^JY26LG\d{4}$/);
  await request('GET', `/api/orders/${id}`, { cookie });
  await request('POST', '/api/session', { body: { login: ACCOUNTS.sup.login, password: 'not-the-password' } });
  const text = logs.join('\n');
  assert.ok(logs.length > 0);
  for (const secret of [PASSWORDS.front, PASSWORDS.sup, 'not-the-password', id, '测试前台', '测试主管', cookie.split('=')[1]]) {
    assert.equal(text.includes(secret), false, '日志中出现了不该出现的内容');
  }
  // 004 SP-2：客户姓名、电话不进日志
  for (const secret of ['日志客户甲', '13955551234']) assert.equal(text.includes(secret), false, '日志中出现了客户姓名或电话');
  for (const line of logs) JSON.parse(line);
});
