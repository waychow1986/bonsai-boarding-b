// 月度对账单的查看与导出（005 编码计划 10.2）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSheet, readZip } from '../support/xlsx-read.mjs';
import * as D from '../../src/domain/decimal.mjs';
import { at, CLOCK_TOKEN, orderBody, useServer } from './helpers.mjs';

const { env, as, request, login, logs } = useServer();

const create = async (nursery, over = {}, today = '2026-12-01') => {
  const r = await as('front', today, 'POST', '/api/orders', orderBody({
    nursery, orderedOn: '2026-12-01', checkIn: '2026-12-01', pickupDate: '2026-12-05', ...over,
  }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const checkout = async (id, date, today = date) => {
  const r = await as('front', today, 'POST', `/api/orders/${encodeURIComponent(id)}/checkout`, { date });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const statement = (who, today, query = '') => as(who, today, 'GET', `/api/statements${query}`);
const exportFile = async (who, today, query = '') => {
  const now = at(today);
  const cookie = await login(who, now);
  const res = await fetch(`${env.base}/api/statements/export${query}`, { headers: { Cookie: cookie, 'X-Test-Clock-Token': CLOCK_TOKEN, 'X-Test-Now': now } });
  return { status: res.status, headers: res.headers, buf: Buffer.from(await res.arrayBuffer()) };
};
const rowsOf = (st) => st.groups.flatMap((g) => g.items).filter((x) => x.type === 'row');
const gapsOf = (st) => st.groups.flatMap((g) => g.items).filter((x) => x.type === 'gap');
const cellText = (c) => (c ? c.text : null);
const five = (r) => D.format(D.sum(['care', 'large', 'surcharge', 'minimum', 'rounding'].map((k) => D.parseSigned(r[k]))));

// SA 苗圃 2026 年 12 月：应收行、续寄链、续寄单作废、未结算、作废、其他月份、其他苗圃、号已用掉、转苗圃、旧单号
const SA = {};
async function seedSA() {
  if (SA.ready) return SA;
  SA.o1 = await create('SA'); // 0001：12-05 出园
  SA.a = await create('SA'); // 0002：续寄到 B
  SA.c = await create('SA'); // 0003：续寄到 D，D 作废 → 按续寄日结算
  SA.u = await create('SA', { pickupDate: '2027-02-01' }); // 0004：还没结算
  SA.v = await create('SA'); // 0005：作废
  SA.o = await create('SA', { pickupDate: '2027-01-10' }); // 0006：1 月出园
  SA.b = (await as('front', '2026-12-08', 'POST', `/api/orders/${SA.a}/renewals`, { renewDate: '2026-12-08', pickupDate: '2026-12-15' })).body.id; // 0007
  SA.d = (await as('front', '2026-12-06', 'POST', `/api/orders/${SA.c}/renewals`, { renewDate: '2026-12-06', pickupDate: '2026-12-20' })).body.id; // 0008
  SA.last = await create('SA', { pots: [{ diameterCm: 40, dailyPrice: '3.085' }, { diameterCm: 30, dailyPrice: 4 }] }); // 0009：大盆、取整
  const used = await request('POST', '/api/test-support/used-serials', {
    cookie: await login('front'), headers: { 'X-Test-Clock-Token': CLOCK_TOKEN }, body: { nursery: 'SA', orderedOn: '2026-12-01' },
  });
  assert.equal(used.status, 201, JSON.stringify(used.body));
  SA.unused = used.body.id; // 0010
  SA.p = await create('SA', { pickupDate: '2026-12-03' }); // 0011：代管加价
  SA.m = await create('SA'); // 0012：转到 SB
  SA.q = await create('SA'); // 0013：12-31 出园（当天，保底）
  SA.other = await create('SB'); // 其他苗圃 12 月出园

  await checkout(SA.o1, '2026-12-05');
  await checkout(SA.b, '2026-12-12');
  const vd = await as('sup', '2026-12-07', 'POST', `/api/orders/${SA.d}/void`, { reason: '续寄登记错了' });
  assert.equal(vd.status, 200);
  assert.equal((await as('sup', '2026-12-02', 'POST', `/api/orders/${SA.v}/void`, { reason: '下错了' })).status, 200);
  await checkout(SA.o, '2027-01-03');
  await checkout(SA.last, '2026-12-08');
  await checkout(SA.p, '2026-12-20');
  const mv = await as('front', '2026-12-10', 'POST', `/api/orders/${SA.m}/moves`, { nursery: 'SB' });
  assert.equal(mv.status, 200);
  SA.mNew = mv.body.id;
  await checkout(SA.q, '2026-12-01', '2026-12-31');
  await checkout(SA.other, '2026-12-10');
  const legacy = await as('front', '2026-12-31', 'POST', '/api/test-support/legacy-orders', {
    id: 'SA-旧-1', nursery: 'SA', orderedOn: '2026-11-25', checkIn: '2026-11-25', pickupDate: '2026-12-01', pots: [{ diameterCm: 30, dailyPrice: 4 }],
    checkOut: { date: '2026-12-02' },
  });
  assert.equal(legacy.status, 201, JSON.stringify(legacy.body));
  SA.ready = true;
  return SA;
}

test('005 AC1 AC5 应收行恰好是 12 月在本苗圃出园的结算，按单号排列；续寄链只在链尾，续寄单作废列在原单', async () => {
  const s = await seedSA();
  const r = await statement('fin', '2027-01-05', '?nursery=SA&month=2026-12');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const st = r.body;
  assert.deepEqual([st.nursery, st.month, st.currentMonth], ['SA', '2026-12', false]);
  assert.deepEqual(st.groups.map((g) => g.kind), ['formal', 'legacy']);
  assert.deepEqual(rowsOf(st).map((x) => x.id), [s.o1, s.c, s.b, s.last, s.p, s.q, 'SA-旧-1']);
  assert.deepEqual(st.groups[0].items.map((x) => x.id), [s.o1, s.a, s.c, s.u, s.v, s.o, s.b, s.d, s.last, s.unused, s.p, s.m, s.q]);
  const byId = new Map(rowsOf(st).map((x) => [x.id, x]));
  assert.deepEqual(byId.get(s.b).chain, [s.a, s.b]);
  assert.deepEqual(byId.get(s.c).renewalVoided, { id: s.d, date: '2026-12-06' });
  assert.equal(byId.get(s.c).checkOutDate, '2026-12-06');
  assert.equal(byId.get('SA-旧-1').formalId, false);
  assert.equal(byId.get('SA-旧-1').backfill, null);
  // 补登：12-01 出园、12-31 办理在同一个月，不标
  assert.equal(byId.get(s.q).backfill, null);
  assert.equal(st.summary.legacyCount, 1);
});

test('005 AC6 AC-109 七种断号说明：作废（含续寄单）、其他月份、并入续寄链、还没结算、转苗圃、号已用掉', async () => {
  const s = await seedSA();
  const st = (await statement('fin', '2027-01-05', '?nursery=SA&month=2026-12')).body;
  const gaps = new Map(gapsOf(st).map((g) => [g.id, g]));
  assert.deepEqual([gaps.get(s.a).kind, gaps.get(s.a).orderId, gaps.get(s.a).merged], ['merged', s.a, { into: s.b, month: null }]);
  assert.deepEqual([gaps.get(s.u).kind, gaps.get(s.u).unsettled], ['unsettled', { status: 'boarding', statusLabel: '在养', renewedTo: null }]);
  assert.deepEqual([gaps.get(s.v).kind, gaps.get(s.v).voided], ['voided', { date: '2026-12-02', by: { name: '测试主管' }, renewalOf: null }]);
  assert.deepEqual([gaps.get(s.o).kind, gaps.get(s.o).otherMonth], ['other_month', { month: '2027-01', checkOutDate: '2027-01-03' }]);
  assert.deepEqual([gaps.get(s.d).kind, gaps.get(s.d).voided.renewalOf], ['voided', s.c]);
  assert.deepEqual([gaps.get(s.unused).kind, gaps.get(s.unused).orderId], ['unused', null]);
  assert.deepEqual([gaps.get(s.m).kind, gaps.get(s.m).orderId, gaps.get(s.m).moved], ['moved', s.mNew, { newId: s.mNew, nursery: 'SB' }]);
  const g = st.groups[0];
  assert.deepEqual([g.prefix, g.first, g.last, g.count, g.gapCount, g.voidGapCount], ['JY26SA', s.o1, s.q, 6, 7, 2]);
  assert.deepEqual([st.summary.gapCount, st.summary.voidGapCount], [7, 2]);
  // 没有缺号的苗圃：没有断号
  const sb = (await statement('fin', '2027-01-05', '?nursery=SB&month=2026-12')).body;
  assert.equal(gapsOf(sb).length, 0);
});

test('005 AC3 AC4 每行应收等于详情页的整单合计；五项和 = 应收；合计 = 各行之和', async () => {
  const s = await seedSA();
  const st = (await statement('fin', '2027-01-05', '?nursery=SA&month=2026-12')).body;
  let sum = D.fromInt(0);
  for (const row of rowsOf(st)) {
    const d = await as('fin', '2027-01-05', 'GET', `/api/orders/${encodeURIComponent(row.id)}`);
    assert.equal(row.total, d.body.settlement.total, row.id);
    assert.equal(five(row), D.format(D.parseDecimal(row.total)), row.id);
    sum = D.add(sum, D.parseDecimal(row.total));
  }
  assert.equal(st.totals.total, D.formatJiao(sum));
  assert.equal(st.summary.total, st.totals.total);
  assert.equal(five(st.totals), D.format(D.parseDecimal(st.totals.total)));
  const byId = new Map(rowsOf(st).map((x) => [x.id, x]));
  // 大盆 3.085 × 1.5 + 4，7 天：60.3925 → 60.4，取整 +0.0075
  assert.deepEqual([byId.get(s.last).care, byId.get(s.last).large, byId.get(s.last).rounding, byId.get(s.last).total], ['49.595', '10.7975', '0.0075', '60.4']);
  // 代管加价、保底补足
  assert.notEqual(byId.get(s.p).surcharge, '0');
  assert.equal(byId.get(s.q).minimum, '12');
});

test('005 AC2 补登上个月的出园日：出现在上个月，合计随之增加，标补登；不在本月', async () => {
  const before = (await statement('fin', '2026-12-03', '?nursery=SC&month=2026-11'));
  // SC 还没有单子：苗圃不存在
  assert.equal(before.status, 400);
  const keep = await create('SC', { orderedOn: '2026-11-20', checkIn: '2026-11-20', pickupDate: '2026-11-25' }, '2026-11-20');
  await checkout(keep, '2026-11-21', '2026-11-21');
  const nov1 = (await statement('fin', '2026-12-03', '?nursery=SC&month=2026-11')).body;
  const id = await create('SC', { orderedOn: '2026-11-20', checkIn: '2026-11-20', pickupDate: '2026-11-25' }, '2026-11-20');
  const done = await checkout(id, '2026-11-28', '2026-12-03');
  const nov = (await statement('fin', '2026-12-03', '?nursery=SC&month=2026-11')).body;
  const row = rowsOf(nov).find((x) => x.id === id);
  assert.ok(row);
  assert.deepEqual(row.backfill, { recordedOn: '2026-12-03' });
  assert.equal(nov.totals.total, D.formatJiao(D.add(D.parseDecimal(nov1.totals.total), D.parseDecimal(done.settlement.total))));
  const dec = (await statement('fin', '2026-12-03', '?nursery=SC&month=2026-12')).body;
  assert.equal(rowsOf(dec).some((x) => x.id === id), false);
  // 当月办理的不标补登
  assert.equal(rowsOf(nov).find((x) => x.id === keep).backfill, null);
});

test('005 AC13 空月份：groups 为空、应收 0.0；导出只有前 4 行与合计行', async () => {
  await seedSA();
  const st = (await statement('fin', '2027-01-05', '?nursery=SB&month=2027-01')).body;
  assert.deepEqual(st.groups, []);
  assert.deepEqual(st.totals, { care: '0', large: '0', surcharge: '0', minimum: '0', rounding: '0', total: '0.0', pausedDays: 0 });
  assert.equal(st.summary.total, '0.0');
  const f = await exportFile('fin', '2027-01-05', '?nursery=SB&month=2027-01');
  assert.equal(f.status, 200);
  const { rows } = readSheet(f.buf);
  assert.equal(rows.length, 5);
  assert.deepEqual(Array.from(rows[4], cellText).slice(0, 10), ['合计（0 张）', null, null, '0', '0', '0', '0', '0', '0.0', '0']);
});


test('005 AC9 AC-108 导出与接口逐行一致；金额为数字格、应收一位小数、取整带正负号；没有客户姓名电话', async () => {
  const s = await seedSA();
  const st = (await statement('fin', '2027-01-05', '?nursery=SA&month=2026-12')).body;
  const f = await exportFile('fin', '2027-01-05', '?nursery=SA&month=2026-12');
  assert.equal(f.status, 200);
  assert.equal(f.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(f.headers.get('content-disposition'),
    `attachment; filename="statement-2026-12.xlsx"; filename*=UTF-8''${encodeURIComponent('对账单-SA-2026年12月.xlsx')}`);
  const parts = readZip(f.buf);
  const sheetXml = parts.get('xl/worksheets/sheet1.xml').data.toString('utf8');
  const { rows } = readSheet(f.buf);
  assert.deepEqual(rows.slice(0, 3).map((r) => Array.from(r, cellText)), [['苗圃', 'SA'], ['月份（按出园日）', '2026年12月'], ['生成时间', rows[2][1].text]]);
  assert.match(rows[2][1].text, /^2027-01-05 09:00$/);
  assert.deepEqual(Array.from(rows[3], cellText), ['单号', '出园日', '一起结账', '普通养护费', '大盆多出', '代管和待处置加价', '保底补足', '取整', '应收', '参展暂停扣掉的天数', '断号', '说明']);
  let i = 4;
  for (const g of st.groups) {
    assert.match(rows[i][0].text, g.kind === 'legacy' ? /^旧单号 · / : new RegExp(`^${g.prefix} 组 · `));
    i += 1;
    for (const it of g.items) {
      const r = rows[i];
      assert.equal(r[0].text, it.id);
      if (it.type === 'row') {
        assert.equal(r[1].text, it.checkOutDate);
        assert.deepEqual([3, 4, 5, 6, 7, 8].map((k) => r[k].type), ['n', 'n', 'n', 'n', 'n', 'n']);
        assert.deepEqual([r[3].text, r[4].text, r[5].text, r[6].text, r[7].text, r[8].text, r[9].text],
          [it.care, it.large, it.surcharge, it.minimum, it.rounding, it.total, String(it.pausedDays)]);
        assert.equal(cellText(r[10]), null);
      } else {
        assert.equal(r[10].text, it.kind === 'voided' ? '断号·作废' : '断号');
        assert.deepEqual(Array.from(r.slice(1, 10), cellText), Array(9).fill(null));
      }
      i += 1;
    }
  }
  const last = rows[i];
  assert.equal(last[0].text, `合计（${st.summary.count} 张）`);
  assert.equal(last[8].text, st.totals.total);
  assert.equal(rows.length, i + 1);
  // 应收为 s="2"（0.0）；取整为 s="3" 或 s="4"
  const refOf = (r, c) => `${String.fromCharCode(65 + c)}${r + 1}`;
  const firstRow = rows.findIndex((r) => r[0]?.text === s.last);
  assert.match(sheetXml, new RegExp(`<c r="${refOf(firstRow, 8)}" s="2"><v>`));
  assert.match(sheetXml, new RegExp(`<c r="${refOf(firstRow, 7)}" s="3"><v>0\\.0075</v>`));
  // 说明栏
  const bRow = rows.find((r) => r[0]?.text === s.b);
  assert.equal(bRow[11].text, `续寄链 ${s.a} → ${s.b}，整条链合并结算一次`);
  const dRow = rows.find((r) => r[0]?.text === s.d);
  assert.match(dRow[11].text, new RegExp(`^12月7日 测试主管作废；这是 ${s.c} 的续寄单，原单按续寄日结算$`));
  // AC-108：没有客户姓名、电话
  const all = [...parts.values()].map((p) => p.data.toString('utf8')).join('\n');
  for (const secret of ['测试客户', '13800000000', '138****0000']) assert.equal(all.includes(secret), false, secret);
});

// 直接写快照造一个月（与 H-2 同样）：每张单取整 +0.05
async function insertSettled(nursery, n, { from = 1, step = 1, price = '3.0125' } = {}) {
  for (let k = 0; k < n; k += 1) {
    const serial = from + k * step;
    const id = `JY26${nursery}${String(serial).padStart(4, '0')}`;
    const unrounded = D.mulInt(D.parseDecimal(price), 4);
    const snapshot = {
      total: D.formatJiao(unrounded), unroundedTotal: D.format(unrounded), merged: false, checkOutDate: '2026-11-05', totalCareDays: 4, pausedDays: 0,
      minimum: { applied: false, topUpDays: 0, potAmounts: [] },
      pots: [{ position: 1, diameterCm: '30', dailyPrice: price, multiplier: '1', baseDays: 4, surchargedDays: 0, amount: D.format(unrounded) }],
      segments: [], rules: { version: 'original', basis: { kind: 'checkout', date: '2026-11-05' } },
    };
    await env.pool.query(
      `INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, created_at, created_by, formal_id, checked_out_on, checked_out_by, settlement)
       VALUES ($1, $2, '2026-11-01', '2026-11-01', '2026-11-04', now(), 'it-front', true, '2026-11-05', 'it-front', $3)`,
      [id, nursery, JSON.stringify(snapshot)],
    );
  }
}

test('005 AC9 取整合计正好为整数时用带正负号的整数格式（s="4"），否则带正负号的小数（s="3"）', async () => {
  await insertSettled('SR', 20);
  const f = await exportFile('fin', '2026-12-05', '?nursery=SR&month=2026-11');
  const xml = readZip(f.buf).get('xl/worksheets/sheet1.xml').data.toString('utf8');
  // 4 行抬头 + 1 行组标题 + 20 行 + 合计 = 第 26 行
  assert.match(xml, /<c r="H26" s="4"><v>1<\/v><\/c>/);
  assert.match(xml, /<c r="I26" s="2"><v>242\.0<\/v><\/c>/);
  await insertSettled('SR', 1, { from: 21, price: '3.085' });
  const g = await exportFile('fin', '2026-12-05', '?nursery=SR&month=2026-11');
  const xml2 = readZip(g.buf).get('xl/worksheets/sheet1.xml').data.toString('utf8');
  assert.match(xml2, /<c r="H27" s="3"><v>0\.96<\/v><\/c>/);
});

test('005 H-2 300 张结算、300 个断号的范围：记录生成耗时', async (t) => {
  await insertSettled('SP', 300, { from: 1, step: 2 });
  const started = Date.now();
  const r = await statement('fin', '2026-12-05', '?nursery=SP&month=2026-11');
  const ms = Date.now() - started;
  assert.equal(r.status, 200);
  assert.equal(r.body.summary.count, 300);
  assert.equal(r.body.summary.gapCount, 299);
  t.diagnostic(`对账单生成耗时 ${ms} ms`);
});

test('005 AC12 AC-104 AC11 SEC-2 前台、没设所属苗圃的主管、主管看其他苗圃：403，原因正确、没有单号与金额', async () => {
  const s = await seedSA();
  const cases = [
    ['front', '?nursery=SA&month=2026-12', 'role', '只有财务和主管能查看对账单'],
    ['front', '', 'role', '只有财务和主管能查看对账单'],
    ['sup', '?nursery=SA', 'no_nursery', '你的账号还没有设置所属苗圃，暂时看不到对账单'],
    ['nsup', '?nursery=SA&month=2026-12', 'other_nursery', '你只能查看所属苗圃 QS 的对账单'],
    ['nsup', '?nursery=NOPE', 'other_nursery', '你只能查看所属苗圃 QS 的对账单'],
    ['nsup', '?nursery=SA&month=bad', 'other_nursery', '你只能查看所属苗圃 QS 的对账单'],
    ['nsup', '?nursery=QS&nursery=SA', 'other_nursery', '你只能查看所属苗圃 QS 的对账单'],
  ];
  for (const [who, q, reason, message] of cases) {
    for (const path of ['/api/statements', '/api/statements/export']) {
      const r = await as(who, '2027-01-05', 'GET', `${path}${q}`);
      assert.equal(r.status, 403, `${who} ${path}${q}`);
      assert.deepEqual([r.body.error.code, r.body.error.reason, r.body.error.message], ['STATEMENT_FORBIDDEN', reason, message]);
      if (reason === 'other_nursery') assert.equal(r.body.error.ownNursery, 'QS');
      for (const id of [s.o1, s.b]) assert.equal(r.text.includes(id), false);
    }
    // 浏览器直接打开导出地址：403 HTML，没有 xlsx
    const cookie = await login(who, at('2027-01-05'));
    const html = await request('GET', `/api/statements/export${q}`, { cookie, now: at('2027-01-05'), headers: { Accept: 'text/html' } });
    assert.equal(html.status, 403);
    assert.match(html.headers.get('content-type'), /^text\/html/);
    assert.ok(html.text.includes(`<h1>${message}</h1>`));
    assert.equal(html.text.includes('<script'), false);
    if (reason === 'other_nursery') assert.ok(html.text.includes('href="/statements?nursery=QS">查看 QS 的对账单</a>'));
    else assert.ok(html.text.includes('href="/orders">← 返回寄养单列表</a>'));
  }
});

test('005 AC11 A-9 主管看自己苗圃 200；不带 nursery 也是自己的苗圃；还没有单子时为空对账单；导出同样', async () => {
  const none = await statement('nsup', '2027-01-05');
  assert.equal(none.status, 200, JSON.stringify(none.body));
  assert.deepEqual([none.body.nursery, none.body.choices.nurseries, none.body.choices.nurseryFixed], ['QS', ['QS'], true]);
  const id = await create('QS', {}, '2026-12-01');
  await checkout(id, '2026-12-04');
  const r = await statement('nsup', '2027-01-05', '?nursery=QS&month=2026-12');
  assert.equal(r.status, 200);
  assert.ok(rowsOf(r.body).some((x) => x.id === id));
  const f = await exportFile('nsup', '2027-01-05', '?month=2026-12');
  assert.equal(f.status, 200);
  assert.ok(readSheet(f.buf).rows.some((row) => row[0]?.text === id));
});

test('005 AC-101 AC-102 缺省苗圃与月份；可选月份范围', async () => {
  await seedSA();
  const fin = (await statement('fin', '2027-01-05')).body;
  const { rows } = await env.pool.query('SELECT nursery FROM orders GROUP BY nursery ORDER BY nursery COLLATE "C"');
  assert.equal(fin.nursery, rows[0].nursery);
  assert.equal(fin.month, '2026-12');
  assert.deepEqual([fin.choices.nurseryFixed, fin.choices.nurseries], [false, rows.map((x) => x.nursery)]);
  const min = (await env.pool.query('SELECT min(checked_out_on) AS d FROM orders')).rows[0].d;
  assert.deepEqual(fin.choices.months, { from: min.slice(0, 7), to: '2027-01' });
  const cur = (await statement('fin', '2027-01-05', '?nursery=SA&month=2027-01')).body;
  assert.equal(cur.currentMonth, true);
  assert.equal(cur.generatedOn, '2027-01-05');
  assert.match(cur.generatedAt, /^2027-01-05T09:00:00\+08:00$/);
});

test('005 AC-103 条件不合要求时 400，指明参数与原因，不回显所填的值', async () => {
  await seedSA();
  const cases = [
    ['?month=2027-02', 'month', '不在可选范围内'],
    ['?month=2000-01', 'month', '不在可选范围内'],
    ['?month=2026-13', 'month', '必须是 YYYY-MM 格式的年月'],
    ['?month=', 'month', '不能为空'],
    ['?month=2026-12&month=2026-11', 'month', '只能出现一次'],
    ['?nursery=ZZZZZ', 'nursery', '不是系统里已有的苗圃代码'],
    ['?nursery=', 'nursery', '不能为空'],
    ['?nursery=SA&nursery=SB', 'nursery', '只能出现一次'],
    ['?page=2', 'page', '不认识的参数'],
  ];
  for (const [q, param, reason] of cases) {
    for (const path of ['/api/statements', '/api/statements/export']) {
      const r = await as('fin', '2027-01-05', 'GET', `${path}${q}`);
      assert.equal(r.status, 400, `${path}${q}`);
      assert.equal(r.body.error.code, 'INVALID_QUERY');
      assert.equal(r.body.error.param, param);
      assert.ok(r.body.error.reason.startsWith(reason), `${q}: ${r.body.error.reason}`);
      for (const v of ['ZZZZZ', '2026-13', '2027-02', '2000-01']) {
        if (q.includes(v)) assert.equal(r.text.includes(v), false);
      }
    }
  }
});

test('005 AC8 一起结账的各行带同一编号、说明写其他单号与 n 张合计；单独结账的没有编号', async () => {
  const a = await create('SJ');
  const b = await create('SJ', { pots: [{ diameterCm: 40, dailyPrice: 5 }] });
  const c = await create('SJ');
  const r = await as('front', '2026-12-09', 'POST', '/api/joint-checkouts', { from: b, date: '2026-12-09', orderIds: [b, a] });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  await checkout(c, '2026-12-09');
  const st = (await statement('fin', '2027-01-05', '?nursery=SJ&month=2026-12')).body;
  const byId = new Map(rowsOf(st).map((x) => [x.id, x]));
  const jc = r.body.jointCheckout;
  assert.deepEqual([byId.get(a).jointId, byId.get(b).jointId, byId.get(c).jointId], [jc.id, jc.id, null]);
  assert.deepEqual(byId.get(a).joint, { id: jc.id, others: [b], count: 2, total: jc.total });
  assert.deepEqual(byId.get(b).joint, { id: jc.id, others: [a], count: 2, total: jc.total });
  assert.equal(byId.get(c).joint, null);
  assert.deepEqual([st.summary.jointCount, st.summary.jointOrderCount], [1, 2]);
  const f = await exportFile('fin', '2027-01-05', '?nursery=SJ&month=2026-12');
  const aRow = readSheet(f.buf).rows.find((row) => row[0]?.text === a);
  assert.equal(aRow[2].text, jc.id);
  assert.equal(aRow[11].text, `与 ${b} 一起结账，2 张合计 ¥${jc.total}`);
});

test('005 E-1 E-3 单张登记出园：结算与详情不变，jointCheckout 为 null；旧单造数入口的结算没有办理日', async () => {
  const id = await create('SE');
  const d = await checkout(id, '2026-12-04');
  assert.equal(d.jointCheckout, null);
  assert.equal(d.settlement.total, '12.0');
  const { rows } = await env.pool.query('SELECT checked_out_recorded_on, joint_checkout_id FROM orders WHERE id = $1', [id]);
  assert.deepEqual(rows[0], { checked_out_recorded_on: '2026-12-04', joint_checkout_id: null });
  const legacy = (await env.pool.query("SELECT checked_out_recorded_on FROM orders WHERE id = 'SA-旧-1'")).rows;
  if (legacy.length) assert.equal(legacy[0].checked_out_recorded_on, null);
});

test('005 used-serials 造数入口：没有令牌 403；字段不合要求 400；取号推进流水', async () => {
  const cookie = await login('front');
  const no = await request('POST', '/api/test-support/used-serials', { cookie, body: { nursery: 'SU', orderedOn: '2026-12-01' } });
  assert.deepEqual([no.status, no.body.error.code], [403, 'TEST_SEED_FORBIDDEN']);
  const bad = await request('POST', '/api/test-support/used-serials', { cookie, headers: { 'X-Test-Clock-Token': CLOCK_TOKEN }, body: { nursery: 1, orderedOn: 'x' } });
  assert.equal(bad.status, 400);
  const ok = await request('POST', '/api/test-support/used-serials', { cookie, headers: { 'X-Test-Clock-Token': CLOCK_TOKEN }, body: { nursery: 'SU', orderedOn: '2026-12-01' } });
  assert.deepEqual([ok.status, ok.body.id], [201, 'JY26SU0001']);
  assert.equal(await create('SU'), 'JY26SU0002');
});

test('005 AC-110 对账单查看与导出的日志里没有单号、苗圃、客户姓名电话、金额', async () => {
  const id = await create('LOGNS', { customerName: '对账日志客户', customerPhone: '13966661234', pots: [{ diameterCm: 30, dailyPrice: '7.77' }] });
  await checkout(id, '2026-12-04');
  logs.length = 0;
  await statement('fin', '2027-01-05', '?nursery=LOGNS&month=2026-12');
  await exportFile('fin', '2027-01-05', '?nursery=LOGNS&month=2026-12');
  await statement('nsup', '2027-01-05', '?nursery=LOGNS');
  await statement('fin', '2027-01-05', '?nursery=LOGNS&month=2099-01');
  const text = logs.join('\n');
  assert.ok(logs.length > 0);
  for (const secret of [id, 'LOGNS', '对账日志客户', '13966661234', '23.31', '23.3', '2099-01']) assert.equal(text.includes(secret), false, secret);
});
