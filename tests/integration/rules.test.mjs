// 003：计费和代管按公司新口径调整（编码计划 8.2）。进程内启动服务、连接真实数据库，经 HTTP 调接口。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle } from '../../src/domain/billing.mjs';
import { STATUSES } from '../../src/domain/status.mjs';
import { orderBody, useServer } from './helpers.mjs';

const { env, as, request, login } = useServer();

const NEW = { version: 'new', label: '第 2 版口径（2027年3月1日起）', shortLabel: '第 2 版口径', largePotCm: '35', custodyNthDay: 6 };
const ORIGINAL = { version: 'original', label: '原口径（2027年3月1日前）', shortLabel: '原口径', largePotCm: '40', custodyNthDay: 8 };

const create = async (over = {}, today = over.checkIn ?? '2026-12-01') => {
  const r = await as('front', today, 'POST', '/api/orders', orderBody(over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const detail = (id, today, who = 'front') => as(who, today, 'GET', `/api/orders/${id}`);
const preview = (id, today, date) => as('front', today, 'GET', `/api/orders/${id}/checkout-preview?date=${date}`);
const checkout = (id, today, date) => as('front', today, 'POST', `/api/orders/${id}/checkout`, { date });
const renew = (id, today, renewDate, pickupDate) => as('front', today, 'POST', `/api/orders/${id}/renewals`, { renewDate, pickupDate });
const pots = (...list) => list.map(([diameterCm, dailyPrice]) => ({ diameterCm, dailyPrice }));

test('003 AC1、AC5 今天 3 月 2 日、出园日 3 月 1 日：35 厘米按 1.5 倍、34.9 按原价，标新口径；保存后与预览相同', async () => {
  const id = await create({ orderedOn: '2027-02-20', checkIn: '2027-02-20', pickupDate: '2027-03-10', pots: pots([35, 4], ['34.9', 4]) });
  const pv = await preview(id, '2027-03-02', '2027-03-01');
  assert.equal(pv.status, 200, JSON.stringify(pv.body));
  assert.deepEqual(pv.body.pots.map((p) => p.multiplier), ['1.5', '1']);
  assert.deepEqual(pv.body.rules, { ...NEW, basis: { kind: 'checkout', date: '2027-03-01' }, preRelease: false });
  const out = await checkout(id, '2027-03-02', '2027-03-01');
  assert.equal(out.status, 200);
  assert.deepEqual(out.body.settlement, pv.body);
  assert.deepEqual(out.body.potRules, { ...NEW, basis: 'settlement' });
  // 库里保存的快照带 rules: { version, basis }
  const { rows } = await env.pool.query('SELECT settlement FROM orders WHERE id = $1', [id]);
  assert.deepEqual(rows[0].settlement.rules, { version: 'new', basis: { kind: 'checkout', date: '2027-03-01' } });
});

test('003 AC9、AC-102 今天 3 月 2 日补登出园日 2 月 27 日：按原口径计算并保存，盆栽一节按结算的原口径', async () => {
  const id = await create({ orderedOn: '2027-02-20', checkIn: '2027-02-20', pickupDate: '2027-03-10', pots: pots([37, 4]) });
  const pv = await preview(id, '2027-03-02', '2027-02-27');
  assert.deepEqual(pv.body.rules, { ...ORIGINAL, basis: { kind: 'checkout', date: '2027-02-27' }, preRelease: false });
  assert.equal(pv.body.pots[0].multiplier, '1');
  const out = await checkout(id, '2027-03-02', '2027-02-27');
  assert.equal(out.status, 200);
  assert.equal(out.body.settlement.rules.version, 'original');
  assert.deepEqual(out.body.potRules, { ...ORIGINAL, basis: 'settlement' });
  assert.deepEqual(out.body.pots.map((p) => [p.large, p.largeFromSwitch, p.multiplier]), [[false, false, '1']]);
  // 详情的今天口径仍是新口径
  assert.deepEqual(out.body.rules, NEW);
});

test('003 AC9 续寄日 2 月 20 日的续寄单 3 月 5 日作废：预览与保存的原单结算都按原口径、按续寄日判断，金额相同', async () => {
  const a = await create({ orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-10', pots: pots([37, 4]) });
  const r = await renew(a, '2027-02-20', '2027-02-20', '2027-03-20');
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const b = r.body.id;
  const pv = await as('sup', '2027-03-05', 'GET', `/api/orders/${b}/void-preview`);
  assert.equal(pv.status, 200);
  assert.deepEqual(pv.body.settlement.rules, { ...ORIGINAL, basis: { kind: 'renewal_voided', date: '2027-02-20' }, preRelease: false });
  assert.equal(pv.body.settlement.pots[0].multiplier, '1');
  assert.equal((await as('sup', '2027-03-05', 'POST', `/api/orders/${b}/void`, { reason: '续寄登记错了' })).status, 200);
  const d = await detail(a, '2027-03-05');
  assert.deepEqual(d.body.settlement, pv.body.settlement);
  assert.deepEqual(d.body.potRules, { ...ORIGINAL, basis: 'settlement' });
});

test('003 AC-103 原单 2 月 20 日续寄、链尾 3 月 5 日出园：整条链按新口径，原单段 37 厘米按大盆、代管从 +6 起', async () => {
  const a = await create({ orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-10', pots: pots([37, 4]) });
  const b = (await renew(a, '2027-02-20', '2027-02-20', '2027-03-20')).body.id;
  const out = await checkout(b, '2027-03-05', '2027-03-05');
  assert.equal(out.status, 200, JSON.stringify(out.body));
  const s = out.body.settlement;
  assert.deepEqual(s.rules, { ...NEW, basis: { kind: 'chain', date: '2027-03-05' }, preRelease: false });
  assert.equal(s.merged, true);
  assert.equal(s.pots[0].multiplier, '1.5');
  assert.equal(s.segments[0].rows.find((row) => row.surcharged).from, '2027-02-16');
  // 原单（本单没有自己的结算）：盆栽一节按今天的口径
  const da = await detail(a, '2027-03-05');
  assert.deepEqual([da.body.settlement, da.body.potRules.basis, da.body.potRules.version], [null, 'today', 'new']);
});

// 直接写库造“本次上线前保存的结算”：快照为改动前格式（没有 rules）
const legacySnapshot = (chain, date) => {
  const { rules: _, ...s } = settle(chain, date);
  return s;
};

test('003 AC6、FR-022、AC-108 上线前已结算的单子（普通出园、续寄单作废按续寄日结算）：金额原样、标原口径与上线前已结算，库里快照不改写', async () => {
  // 普通出园：12 月 1 日进园、12 月 10 日约定取回、12 月 28 日出园，37 厘米与 40 厘米各一盆
  const p = await create({ pots: pots([37, 4], [40, 4]) });
  const snapP = legacySnapshot([{ id: p, checkIn: '2026-12-01', pickupDate: '2026-12-10', transferredOn: null, renewedOn: null, pots: [
    { position: 1, diameterCm: '37', dailyPrice: '4' }, { position: 2, diameterCm: '40', dailyPrice: '4' }] }], '2026-12-28');
  await env.pool.query("UPDATE orders SET checked_out_on = '2026-12-28', checked_out_by = 'it-front', settlement = $2 WHERE id = $1", [p, JSON.stringify(snapP)]);
  // 续寄单作废：原单 12 月 20 日续寄，续寄单作废，原单按续寄日结算
  const a = await create({ pots: pots([37, 4]) });
  const b = (await renew(a, '2026-12-20', '2026-12-20', '2027-01-10')).body.id;
  const snapA = legacySnapshot([{ id: a, checkIn: '2026-12-01', pickupDate: '2026-12-10', transferredOn: null, renewedOn: '2026-12-20', pots: [
    { position: 1, diameterCm: '37', dailyPrice: '4' }] }], '2026-12-20');
  await env.pool.query("UPDATE orders SET checked_out_on = '2026-12-20', checked_out_by = 'it-sup', settlement = $2 WHERE id = $1", [a, JSON.stringify(snapA)]);
  await env.pool.query("UPDATE orders SET voided_on = '2026-12-22', voided_by = 'it-sup', void_reason = '下错了' WHERE id = $1", [b]);
  const stored = async () => (await env.pool.query('SELECT id, settlement FROM orders WHERE id = ANY($1) ORDER BY id', [[p, a]])).rows;
  const before = await stored();

  for (const today of ['2027-02-01', '2027-03-10']) {
    const dp = (await detail(p, today)).body;
    const { rules: rp, ...restP } = dp.settlement;
    assert.deepEqual(restP, snapP);
    assert.deepEqual(rp, { ...ORIGINAL, basis: { kind: 'checkout', date: '2026-12-28' }, preRelease: true });
    assert.deepEqual(dp.potRules, { ...ORIGINAL, basis: 'settlement' });
    assert.deepEqual(dp.pots.map((x) => [x.large, x.largeFromSwitch]), [[false, false], [true, false]]);
    const da = (await detail(a, today)).body;
    const { rules: ra, ...restA } = da.settlement;
    assert.deepEqual(restA, snapA);
    assert.deepEqual(ra, { ...ORIGINAL, basis: { kind: 'renewal_voided', date: '2026-12-20' }, preRelease: true });
    assert.equal(da.potRules.version, 'original');
  }
  assert.deepEqual(await stored(), before);
});

test('003 AC6 经造数入口 checkOut 造的上线前已结算单子：快照没有 rules，读出时标原口径与上线前已结算', async () => {
  const id = 'OLD-003-0001';
  const r = await as('front', '2027-03-10', 'POST', '/api/test-support/legacy-orders',
    orderBody({ id, nursery: 'LG', pots: pots([37, 4], [40, 4]), checkOut: { date: '2026-12-28' } }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.deepEqual([r.body.status, r.body.checkOut.date, r.body.checkOut.by.name], ['closed', '2026-12-28', '测试前台']);
  assert.deepEqual(r.body.settlement.rules, { ...ORIGINAL, basis: { kind: 'checkout', date: '2026-12-28' }, preRelease: true });
  // 原口径：37 厘米按原价、40 厘米按 1.5 倍；12 月 18 日起代管
  assert.deepEqual(r.body.settlement.pots.map((x) => x.multiplier), ['1', '1.5']);
  assert.equal(r.body.settlement.segments[0].rows.find((row) => row.surcharged).from, '2026-12-18');
  const { rows } = await env.pool.query('SELECT settlement ? \'rules\' AS has_rules, checked_out_by FROM orders WHERE id = $1', [id]);
  assert.deepEqual(rows[0], { has_rules: false, checked_out_by: 'it-front' });
});

test('003 造数入口 checkOut 的校验：每条消息、不带令牌 403、出园日不早于 2027-03-01 时 400', async () => {
  const legacy = (body, today = '2027-03-05') => as('front', today, 'POST', '/api/test-support/legacy-orders', orderBody({ nursery: 'LV', ...body }));
  const problems = async (body, today) => (await legacy(body, today)).body.error.problems;
  assert.deepEqual(await problems({ id: 'LV-1', checkOut: '2026-12-05' }), [{ field: 'checkOut', message: 'checkOut 必须是对象' }]);
  assert.deepEqual(await problems({ id: 'LV-1', checkOut: {} }), [{ field: 'checkOut.date', message: '缺少 checkOut.date' }]);
  assert.deepEqual(await problems({ id: 'LV-1', checkOut: { date: '2026-02-30' } }), [{ field: 'checkOut.date', message: 'checkOut.date 不是 YYYY-MM-DD 格式' }]);
  assert.deepEqual(await problems({ id: 'LV-1', checkOut: { date: '2026-11-30' } }), [{ field: 'checkOut.date', message: '出园日不能早于进园日' }]);
  assert.deepEqual(await problems({ id: 'LV-1', checkOut: { date: '2027-01-05' } }, '2027-01-04'), [{ field: 'checkOut.date', message: '出园日不能晚于今天' }]);
  assert.deepEqual(await problems({ id: 'LV-1', checkOut: { date: '2027-03-02' } }), [{ field: 'checkOut.date', message: '上线前已结算的出园日必须早于 2027-03-01' }]);
  // 与其他字段的问题一并列出
  const both = await problems({ id: 'LV-1', pickupDate: undefined, checkOut: { date: 'x' } });
  assert.ok(both.some((x) => x.field === 'pickupDate'));
  assert.ok(both.some((x) => x.field === 'checkOut.date'));
  // 不带令牌：403
  const cookie = await login('front');
  const no = await request('POST', '/api/test-support/legacy-orders', { cookie, body: orderBody({ id: 'LV-2', nursery: 'LV', checkOut: { date: '2026-12-05' } }) });
  assert.equal(no.status, 403);
  assert.equal((await env.pool.query("SELECT count(*)::int AS n FROM orders WHERE nursery = 'LV'")).rows[0].n, 0);
});

test('003 AC3、AC4、FR-045、AC-105、AC-106 列表各状态筛出的单子与详情状态一致，张数正确，说明一致', async () => {
  const N = 'RL';
  const mk = (over) => create({ nursery: N, ...over });
  const plain = await mk({ orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-22' }); // AC-106
  const paused = await mk({ orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-22' });
  assert.equal((await as('front', '2027-02-20', 'POST', `/api/orders/${paused}/pauses`, { start: '2027-02-24', end: '2027-02-25' })).status, 201);
  const cancelled = await mk({ orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-20' });
  const cp = await as('front', '2027-02-15', 'POST', `/api/orders/${cancelled}/pauses`, { start: '2027-02-21', end: '2027-02-23' });
  assert.equal((await as('front', '2027-02-16', 'POST', `/api/orders/${cancelled}/pauses/${cp.body.pauses[0].id}/cancel`, {})).status, 200);
  const march = await mk({ orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-03-10' });
  const pend = await mk({});
  await as('front', '2026-12-10', 'POST', `/api/orders/${pend}/notices`, { date: '2026-12-10' });
  await as('front', '2026-12-15', 'POST', `/api/orders/${pend}/notices`, { date: '2026-12-15' });
  assert.equal((await as('sup', '2027-01-17', 'POST', `/api/orders/${pend}/transfer`, {})).status, 200);
  const voided = await mk({});
  await as('sup', '2026-12-05', 'POST', `/api/orders/${voided}/void`, { reason: '下错了' });
  const closed = await mk({});
  await checkout(closed, '2026-12-20', '2026-12-20');
  const orig = await mk({});
  const renewed = (await renew(orig, '2026-12-20', '2026-12-20', '2027-02-25')).body.id;
  const all = [plain, paused, cancelled, march, pend, voided, closed, orig, renewed];

  const expectations = {
    '2027-02-28': { [plain]: 'awaiting_pickup', [paused]: 'awaiting_pickup', [cancelled]: 'custody', [renewed]: 'awaiting_pickup', [march]: 'boarding' },
    '2027-03-01': { [plain]: 'custody', [paused]: 'awaiting_pickup', [cancelled]: 'custody', [renewed]: 'awaiting_pickup', [march]: 'boarding' },
    '2027-03-16': { [plain]: 'custody', [paused]: 'custody', [march]: 'custody', [pend]: 'pending_disposal' },
  };
  for (const today of Object.keys(expectations)) {
    const details = new Map();
    for (const id of all) details.set(id, (await detail(id, today)).body);
    for (const [id, s] of Object.entries(expectations[today])) assert.equal(details.get(id).status, s, `${id} ${today}`);
    let counts = null;
    for (const status of STATUSES) {
      const ids = [];
      for (let page = 1; ; page += 1) {
        const r = await as('front', today, 'GET', `/api/orders?nursery=${N}&status=${status}&page=${page}`);
        assert.equal(r.status, 200);
        counts = r.body.statusCounts;
        for (const it of r.body.items) {
          assert.equal(it.status, status);
          assert.deepEqual(it.noteFacts, details.get(it.id).noteFacts, `${it.id} ${today}`);
          ids.push(it.id);
        }
        if (page >= r.body.pageCount) break;
      }
      const expected = all.filter((id) => details.get(id).status === status).sort();
      assert.deepEqual(ids.sort(), expected, `${status} ${today}`);
      assert.equal(counts[status], expected.length, `${status} ${today}`);
    }
  }
  // AC-106：约定取回 2 月 22 日，3 月 1 日为代管第 2 个养护日
  assert.equal((await detail(plain, '2027-03-01')).body.custodyDay, 2);
});

test('003 AC3 今天 3 月 16 日、约定取回 3 月 10 日：代管 3 月 16 日起，最早可转待处置 4 月 15 日，说明代管第 1 天', async () => {
  const id = await create({ nursery: 'RA', orderedOn: '2027-03-01', checkIn: '2027-03-01', pickupDate: '2027-03-10' }, '2027-03-01');
  const d = (await detail(id, '2027-03-16')).body;
  assert.equal(d.status, 'custody');
  assert.deepEqual(d.rules, NEW);
  assert.deepEqual(d.dates, {
    awaitingFrom: '2027-03-10', custodyFrom: '2027-03-16', custodyFromPlain: '2027-03-16', earliestTransferDate: '2027-04-15', earliestTransferDatePlain: '2027-04-15',
  });
  assert.equal(d.custodyDay, 1);
  assert.equal(d.upcomingRules, null);
  const custody = d.transferCheck.conditions.find((c) => c.key === 'custodyDays');
  assert.match(custody.detail, /最早 2027年4月15日 可以转/);
});

test('003 AC7、AC8、AC-101 今天 2 月 26 日：口径为原口径、提示新口径；3 月 1 日起代管日期等于提前提示的日期', async () => {
  const me = (await as('front', '2027-02-26', 'GET', '/api/me')).body;
  assert.deepEqual(me.rules, ORIGINAL);
  assert.deepEqual(me.nextRules, { ...NEW, switchDate: '2027-03-01' });
  assert.deepEqual((await as('front', '2027-03-01', 'GET', '/api/me')).body.nextRules, null);
  assert.deepEqual((await as('front', '2027-03-01', 'GET', '/api/me')).body.rules, NEW);

  const id = await create({ nursery: 'RB', orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-22', pots: pots([37, 4], [30, 4]) }, '2027-02-01');
  await as('front', '2027-02-20', 'POST', `/api/orders/${id}/pauses`, { start: '2027-02-24', end: '2027-02-25' });
  const d = (await detail(id, '2027-02-26')).body;
  assert.deepEqual([d.status, d.rules.version, d.potRules.version, d.potRules.basis], ['awaiting_pickup', 'original', 'original', 'today']);
  assert.deepEqual(d.pots.map((p) => [p.large, p.largeFromSwitch, p.multiplier]), [[false, true, '1'], [false, false, '1']]);
  // 原口径（含暂停推后）：约定取回日后 7 个非暂停日 → 3 月 4 日
  assert.equal(d.dates.custodyFrom, '2027-03-04');
  // 新口径（含暂停推后）：2 月 23、26、27、28 日与 3 月 1 日 → 3 月 2 日；最早可转 4 月 1 日
  assert.deepEqual(d.upcomingRules, { ...NEW, custodyFrom: '2027-03-02', earliestTransferDate: '2027-04-01' });
  // 出园预览金额按原口径
  const pv = (await preview(id, '2027-02-26', '2027-02-26')).body;
  assert.deepEqual([pv.rules.version, pv.pots[0].multiplier, pv.total], ['original', '1', '184.0']);

  const after = (await detail(id, '2027-03-01')).body;
  assert.deepEqual([after.dates.custodyFrom, after.dates.earliestTransferDate], [d.upcomingRules.custodyFrom, d.upcomingRules.earliestTransferDate]);
  assert.deepEqual(after.dates.custodyFromPlain, '2027-02-28');
  assert.equal(after.upcomingRules, null);
  assert.deepEqual(after.pots.map((p) => [p.large, p.largeFromSwitch, p.multiplier]), [[true, false, '1.5'], [false, false, '1']]);
  assert.equal(after.noteFacts.custodyShifted, true);
});

test('003 H-3 2000 张进行中单子时列表的耗时（只记录，不作为断言）', async (t) => {
  await env.pool.query(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, created_at, created_by)
    SELECT 'PF' || g, 'PF', '2027-01-01', '2027-01-01', DATE '2027-02-01' + (g % 40), now(), 'it-front' FROM generate_series(1, 2000) g`);
  await env.pool.query(`INSERT INTO pauses (order_id, start_on, end_on, created_on, created_by, created_at)
    SELECT 'PF' || g, '2027-02-10', '2027-02-12', '2027-01-05', 'it-front', now() FROM generate_series(1, 2000, 5) g`);
  const cookie = await login('front', '2027-03-05T09:00:00+08:00');
  const started = performance.now();
  const r = await request('GET', '/api/orders?nursery=PF&status=custody', { cookie, now: '2027-03-05T09:00:00+08:00' });
  const ms = Math.round(performance.now() - started);
  assert.equal(r.status, 200);
  t.diagnostic(`2000 张进行中单子，代管 ${r.body.statusCounts.custody} 张，列表请求 ${ms} 毫秒`);
});
