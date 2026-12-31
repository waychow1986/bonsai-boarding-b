// 007 交接凭条的两个接口与详情的 receipt 字段（编码计划 8.2）。进程内启动服务，连真实数据库。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCOUNTS, at, orderBody, useServer } from './helpers.mjs';

const { env, as, login, request, logs } = useServer();

const PHONE = '13812345678';
const MASKED = '138****5678';
const NAME = '凭条客户';
const ROLE_MSG = '只有前台和主管能生成交接凭条';
const CLOSED_OUT = '这张寄养单已结束（已出园），不能生成交接凭条';
const CLOSED_RENEW = '这张寄养单已结束（已续寄），不能生成交接凭条';
const VOIDED = '这张寄养单已作废，不能生成交接凭条';

const body = (over = {}) => orderBody({
  nursery: 'RC', pickupDate: '2026-12-10', customerName: NAME, customerPhone: PHONE,
  pots: [{ diameterCm: 42, dailyPrice: 6 }, { diameterCm: 30, dailyPrice: 4 }, { diameterCm: 58.5, dailyPrice: 6 }], ...over,
});
const create = async (over = {}) => {
  const r = await as('front', '2026-12-01', 'POST', '/api/orders', body(over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const receiptOf = (who, date, id, q = '') => as(who, date, 'GET', `/api/orders/${encodeURIComponent(id)}/receipt${q}`);
const fileOf = (who, date, id, q = '') => as(who, date, 'GET', `/api/orders/${encodeURIComponent(id)}/receipt/file${q}`);
// 浏览器直接打开下载地址（Accept 含 text/html）
async function fileAsBrowser(who, date, id, q = '') {
  const now = at(date);
  const cookie = await login(who, now);
  return request('GET', `/api/orders/${encodeURIComponent(id)}/receipt/file${q}`, { cookie, now, headers: { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' } });
}
const detail = (who, date, id) => as(who, date, 'GET', `/api/orders/${encodeURIComponent(id)}`);

// 四种可生成状态的单子：在养（12-05）、待取（12-12）、代管（12-31）、待处置（2027-01-18）
async function pending() {
  const id = await create();
  await as('front', '2026-12-10', 'POST', `/api/orders/${id}/notices`, { date: '2026-12-10' });
  await as('front', '2026-12-15', 'POST', `/api/orders/${id}/notices`, { date: '2026-12-15' });
  const t = await as('sup', '2027-01-17', 'POST', `/api/orders/${id}/transfer`, {});
  assert.equal(t.status, 200, JSON.stringify(t.body));
  return id;
}
async function checkedOut() {
  const id = await create();
  assert.equal((await as('front', '2026-12-05', 'POST', `/api/orders/${id}/checkout`, { date: '2026-12-05' })).status, 200);
  return id;
}
async function renewed() {
  const id = await create();
  const r = await as('front', '2026-12-12', 'POST', `/api/orders/${id}/renewals`, { renewDate: '2026-12-12', pickupDate: '2027-01-10' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { id, next: r.body.id };
}
async function voided() {
  const id = await create();
  assert.equal((await as('sup', '2026-12-05', 'POST', `/api/orders/${id}/void`, { reason: '下错了' })).status, 200);
  return id;
}

test('007 AC1 AC2 P-2 前台、主管、带所属苗圃的主管在四种可生成状态下拿到凭条，内容与详情一致', async () => {
  const id = await create();
  const pend = await pending();
  const cases = [[id, '2026-12-05', 'boarding'], [id, '2026-12-12', 'awaiting_pickup'], [id, '2026-12-31', 'custody'], [pend, '2027-01-18', 'pending_disposal']];
  for (const [oid, date, status] of cases) {
    for (const who of ['front', 'sup', 'nsup']) {
      const r = await receiptOf(who, date, oid);
      assert.equal(r.status, 200, `${who} ${status} ${JSON.stringify(r.body)}`);
      assert.equal(r.headers.get('x-receipt-ver'), '1');
      const d = (await detail(who, date, oid)).body;
      assert.equal(d.status, status);
      assert.deepEqual(d.receipt, { canGenerate: true, disabledReason: null });
      assert.deepEqual(r.body, {
        id: d.id,
        openedByFormerId: null,
        status,
        statusLabel: d.statusLabel,
        fileName: `${d.id}_hx.html`,
        downloadUrl: `/api/orders/${d.id}/receipt/file`,
        receipt: {
          id: d.id,
          pickupDate: d.pickupDate,
          checkIn: d.checkIn,
          nursery: d.nursery,
          customer: { name: NAME, phone: MASKED },
          potCount: d.pots.length,
          pots: d.pots.map((p) => ({ position: p.position, diameterCm: p.diameterCm })),
          issuedOn: date,
          issuedBy: { name: ACCOUNTS[who].name },
        },
      });
    }
  }
});

test('007 AC6 财务对在养、已结束、已作废的单子两个接口都 403（先于状态）；详情的 receipt 与主管相同', async () => {
  const ids = [await create(), await checkedOut(), await voided()];
  for (const id of ids) {
    for (const call of [receiptOf, fileOf]) {
      const r = await call('fin', '2026-12-06', id);
      assert.deepEqual([r.status, r.body.error.code, r.body.error.message, r.body.error.id], [403, 'FORBIDDEN_ROLE', ROLE_MSG, id]);
      assert.equal(r.headers.get('x-receipt-ver'), null);
      assert.equal(r.headers.get('content-disposition'), null);
    }
    const fin = (await detail('fin', '2026-12-06', id)).body;
    const sup = (await detail('sup', '2026-12-06', id)).body;
    assert.deepEqual(fin.receipt, sup.receipt);
    const { actions: _a, ...finRest } = fin;
    const { actions: _b, ...supRest } = sup;
    assert.deepEqual(finRest, supRest);
  }
  assert.deepEqual((await detail('fin', '2026-12-06', ids[0])).body.receipt, { canGenerate: true, disabledReason: null });
});

test('007 AC8 已出园、已续寄、续寄单作废后的原单、已作废：两个接口 409，原因逐字；详情的入口灰掉并写原因', async () => {
  const out = await checkedOut();
  const ren = await renewed();
  // 续寄单作废后，原单按续寄日出园结算（D5：写“已出园”）
  const ren2 = await renewed();
  assert.equal((await as('sup', '2026-12-13', 'POST', `/api/orders/${ren2.next}/void`, { reason: '续寄下错了' })).status, 200);
  const vo = await voided();
  const cases = [[out, 'closed', CLOSED_OUT], [ren.id, 'closed', CLOSED_RENEW], [ren2.id, 'closed', CLOSED_OUT], [vo, 'voided', VOIDED]];
  for (const [id, status, message] of cases) {
    for (const who of ['front', 'sup']) {
      for (const call of [receiptOf, fileOf]) {
        const r = await call(who, '2026-12-20', id);
        assert.deepEqual([r.status, r.body.error.code, r.body.error.message, r.body.error.status, r.body.error.id],
          [409, 'ORDER_STATE_CONFLICT', message, status, id], `${who} ${id}`);
      }
    }
    const d = (await detail('front', '2026-12-20', id)).body;
    assert.deepEqual(d.receipt, {
      canGenerate: false,
      disabledReason: status === 'voided' ? '已作废的寄养单不能生成交接凭条' : '已结束的寄养单不能生成交接凭条',
    });
  }
  // 续寄出来的新单照常可以生成
  assert.equal((await receiptOf('front', '2026-12-20', ren.next)).status, 200);
});

test('007 AC-103 不存在的单号：前台与财务都是 404（先于角色），带查询参数也是 404', async () => {
  for (const who of ['front', 'fin']) {
    for (const call of [receiptOf, fileOf]) {
      for (const q of ['', '?a=1']) {
        const r = await call(who, '2026-12-05', 'RCNOSUCH01', q);
        assert.deepEqual([r.status, r.body.error.code, r.body.error.message], [404, 'ORDER_NOT_FOUND', '找不到该寄养单']);
      }
    }
  }
});

test('007 AC5 AC7 AC-106 下载：文件名、版本头、no-store、长度一致；正文只有脱敏电话', async () => {
  const id = await create();
  const r = await fileOf('front', '2026-12-05', id);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(r.headers.get('content-disposition'), `attachment; filename="${id}_hx.html"; filename*=UTF-8''${id}_hx.html`);
  assert.equal(r.headers.get('x-receipt-ver'), '1');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(Number(r.headers.get('content-length')), Buffer.byteLength(r.text));
  assert.ok(r.headers.get('content-security-policy'));
  assert.ok(r.text.includes(MASKED));
  assert.ok(!r.text.includes(PHONE));
  assert.ok(r.text.includes(`<title>寄养交接单 ${id}</title>`));
  assert.ok(r.text.includes('<dt>办理人</dt><dd>测试前台</dd>'));
  assert.ok(r.text.includes('<dt>开凭条日期</dt><dd>2026年12月5日</dd>'));
  const j = await receiptOf('front', '2026-12-05', id);
  assert.ok(!j.text.includes(PHONE));
});

test('007 AC-102 用原单号请求：凭条与文件名用现在的单号', async () => {
  await create({ nursery: 'RD' }); // 转入苗圃须是系统里已有的苗圃
  const id = await create();
  const m = await as('front', '2026-12-05', 'POST', `/api/orders/${id}/moves`, { nursery: 'RD' });
  assert.equal(m.status, 200, JSON.stringify(m.body));
  const now = m.body.id;
  assert.notEqual(now, id);
  const r = await receiptOf('front', '2026-12-05', id);
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.id, r.body.openedByFormerId, r.body.receipt.id, r.body.receipt.nursery, r.body.fileName], [now, id, now, 'RD', `${now}_hx.html`]);
  const f = await fileOf('front', '2026-12-05', id);
  assert.ok(f.headers.get('content-disposition').includes(`filename="${now}_hx.html"`));
  // 不能生成时错误体中的 id 也是现在的单号
  const fin = await receiptOf('fin', '2026-12-05', id);
  assert.equal(fin.body.error.id, now);
});

test('007 AC-105 前台、主管带查询参数：两个接口 400 指明参数，不回显原值', async () => {
  const id = await create();
  for (const who of ['front', 'sup']) {
    for (const call of [receiptOf, fileOf]) {
      for (const q of ['?a=secretvalue', '?a=secretvalue&a=2']) {
        const r = await call(who, '2026-12-05', id, q);
        assert.deepEqual([r.status, r.body.error.code, r.body.error.param, r.body.error.reason], [400, 'INVALID_QUERY', 'a', '不认识的参数']);
        assert.ok(!r.text.includes('secretvalue'));
      }
    }
  }
});

test('007 D1 判断顺序：财务带查询参数仍 403；前台对已结束、已作废的单子带查询参数 400（先于状态）', async () => {
  const open = await create();
  const out = await checkedOut();
  const vo = await voided();
  for (const id of [open, out]) {
    for (const call of [receiptOf, fileOf]) assert.equal((await call('fin', '2026-12-06', id, '?a=1')).status, 403);
  }
  for (const id of [out, vo]) {
    for (const call of [receiptOf, fileOf]) assert.equal((await call('front', '2026-12-06', id, '?a=1')).status, 400);
  }
});

test('007 FR-026 FR-028～FR-031 浏览器直接打开下载地址：不能给文件时转回凭条页或登录页', async () => {
  const open = await create();
  const out = await checkedOut();
  const vo = await voided();
  const page = (id) => `/orders/${encodeURIComponent(id)}/receipt`;
  const cases = [['fin', open, ''], ['fin', open, '?a=1'], ['front', out, ''], ['sup', vo, ''], ['front', 'RCNOSUCH02', '']];
  for (const [who, id, q] of cases) {
    const r = await fileAsBrowser(who, '2026-12-06', id, q);
    assert.deepEqual([r.status, r.headers.get('location'), r.text], [303, page(id), ''], `${who} ${id} ${q}`);
    assert.equal(r.headers.get('content-disposition'), null);
    assert.ok(r.headers.get('content-security-policy'));
  }
  // 前台对在养单带查询参数：照常 400 JSON
  const bad = await fileAsBrowser('front', '2026-12-06', open, '?a=1');
  assert.deepEqual([bad.status, bad.body.error.code], [400, 'INVALID_QUERY']);
  // 可以生成时照常下载
  const ok = await fileAsBrowser('front', '2026-12-06', open);
  assert.equal(ok.status, 200);
  assert.ok(ok.headers.get('content-disposition').startsWith('attachment;'));
  // 未登录 → 302 到登录页
  const anon = await request('GET', `/api/orders/${open}/receipt/file`, { headers: { Accept: 'text/html' } });
  assert.deepEqual([anon.status, anon.headers.get('location')], [302, `/login?next=${encodeURIComponent(page(open))}`]);
  // 会话过期 → 加 reason=expired 并清除 Cookie
  const cookie = await login('front', at('2026-12-06', '08:00'));
  const exp = await request('GET', `/api/orders/${open}/receipt/file`, { cookie, now: at('2026-12-06', '17:00'), headers: { Accept: 'text/html' } });
  assert.deepEqual([exp.status, exp.headers.get('location')], [302, `/login?next=${encodeURIComponent(page(open))}&reason=expired`]);
  assert.ok(exp.headers.get('set-cookie').includes('Max-Age=0'));
  // 不带 text/html 时未登录为 JSON 401
  const anonJson = await request('GET', `/api/orders/${open}/receipt/file`);
  assert.deepEqual([anonJson.status, anonJson.body.error.code], [401, 'UNAUTHENTICATED']);
});

test('007 编码计划 4.4 取凭条内容接口带 Accept: text/html 仍返回 JSON 错误', async () => {
  const out = await checkedOut();
  const now = at('2026-12-06');
  const cookie = await login('front', now);
  const r = await request('GET', `/api/orders/${out}/receipt`, { cookie, now, headers: { Accept: 'text/html' } });
  assert.deepEqual([r.status, r.body.error.code], [409, 'ORDER_STATE_CONFLICT']);
  const anon = await request('GET', `/api/orders/${out}/receipt`, { headers: { Accept: 'text/html' } });
  assert.equal(anon.status, 401);
});

test('007 AC-104 打开凭条之后单子才出园：再下载按此刻的状态拒绝', async () => {
  const id = await create();
  assert.equal((await receiptOf('front', '2026-12-06', id)).status, 200);
  assert.equal((await as('sup', '2026-12-06', 'POST', `/api/orders/${id}/checkout`, { date: '2026-12-06' })).status, 200);
  const r = await fileOf('front', '2026-12-06', id);
  assert.deepEqual([r.status, r.body.error.message], [409, CLOSED_OUT]);
  const b = await fileAsBrowser('front', '2026-12-06', id);
  assert.deepEqual([b.status, b.headers.get('location')], [303, `/orders/${id}/receipt`]);
});

const count = async (table) => Number((await env.pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n);

test('007 AC9 AC-108 生成、下载各 3 次前后寄养单完全相同，不写任何数据', async () => {
  const id = await create();
  await as('front', '2026-12-12', 'POST', `/api/orders/${id}/notices`, { date: '2026-12-12' });
  const before = (await detail('front', '2026-12-12', id)).body;
  const tables = ['orders', 'customer_records', 'notices', 'pots'];
  const counts = await Promise.all(tables.map(count));
  const texts = [];
  for (let i = 0; i < 3; i += 1) {
    assert.equal((await receiptOf('front', '2026-12-12', id)).status, 200);
    const f = await fileOf('front', '2026-12-12', id);
    assert.equal(f.status, 200);
    texts.push(f.text);
  }
  assert.equal(new Set(texts).size, 1);
  assert.deepEqual((await detail('front', '2026-12-12', id)).body, before);
  assert.deepEqual(await Promise.all(tables.map(count)), counts);
});

test('007 AC-101 没有客户信息的旧单：customer 为 null，文件中两项“未登记”', async () => {
  const r = await as('front', '2026-12-05', 'POST', '/api/test-support/legacy-orders', orderBody({ id: 'RCOLD-0001' }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const j = await receiptOf('front', '2026-12-05', 'RCOLD-0001');
  assert.deepEqual([j.status, j.body.receipt.customer], [200, null]);
  const f = await fileOf('front', '2026-12-05', 'RCOLD-0001');
  assert.ok(f.text.includes('<dt>客户姓名</dt><dd><span class="none">未登记</span></dd>'));
  assert.ok(f.text.includes('<dt>客户电话</dt><dd><span class="none">未登记</span></dd>'));
});

test('007 AC-107 日志：路由名为模板，不含单号、客户姓名与电话', async () => {
  const id = await create();
  const out = await checkedOut();
  const start = logs.length;
  await receiptOf('front', '2026-12-06', id);
  await fileOf('front', '2026-12-06', id);
  await receiptOf('front', '2026-12-06', id, '?a=1');
  await receiptOf('fin', '2026-12-06', id);
  await receiptOf('front', '2026-12-06', 'RCNOSUCH03');
  await fileOf('front', '2026-12-06', out);
  await fileAsBrowser('front', '2026-12-06', out);
  await request('GET', `/orders/${id}/receipt`);
  const lines = logs.slice(start);
  const routes = new Set(lines.map((l) => JSON.parse(l).route));
  for (const r of ['/api/orders/:id/receipt', '/api/orders/:id/receipt/file', '/orders/:id/receipt']) assert.ok(routes.has(r), r);
  const text = lines.join('\n');
  for (const s of [id, out, 'RCNOSUCH03', NAME, PHONE, MASKED]) assert.ok(!text.includes(s), s);
  assert.ok(!lines.some((l) => JSON.parse(l).level === 'error'));
});

test('007 AF-1 AF-5 现有页面照常，凭条页要求登录', async () => {
  const id = await create();
  const cookie = await login('front', at('2026-12-05'));
  for (const p of [`/orders/${id}`, `/orders/${id}/together`, `/orders/${id}/receipt`]) {
    const r = await request('GET', p, { cookie, now: at('2026-12-05') });
    assert.equal(r.status, 200, p);
  }
  const anon = await request('GET', `/orders/${id}/receipt`);
  assert.deepEqual([anon.status, anon.headers.get('location')], [302, `/login?next=${encodeURIComponent(`/orders/${id}/receipt`)}`]);
  const d = (await detail('front', '2026-12-05', id)).body;
  assert.ok(!Object.keys(d.actions).some((k) => /receipt/i.test(k)));
});
