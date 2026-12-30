// 006：2027-09-01 起的第 3 版口径（编码计划 8.2）。进程内启动服务、连接真实数据库，经 HTTP 调接口。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle } from '../../src/domain/billing.mjs';
import { orderBody, useServer } from './helpers.mjs';

const { env, as } = useServer();

const V3 = { version: 'v3', label: '第 3 版口径（2027年9月1日起）', shortLabel: '第 3 版口径', largePotCm: '35', custodyNthDay: 4 };
const V2 = { version: 'new', label: '第 2 版口径（2027年3月1日起）', shortLabel: '第 2 版口径', largePotCm: '35', custodyNthDay: 6 };
const ORIGINAL = { version: 'original', label: '原口径（2027年3月1日前）', shortLabel: '原口径', largePotCm: '40', custodyNthDay: 8 };

const create = async (over = {}, today = over.checkIn) => {
  const r = await as('front', today, 'POST', '/api/orders', orderBody(over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const detail = (id, today, who = 'front') => as(who, today, 'GET', `/api/orders/${encodeURIComponent(id)}`);
const preview = (id, today, date) => as('front', today, 'GET', `/api/orders/${encodeURIComponent(id)}/checkout-preview?date=${date}`);
const checkout = (id, today, date) => as('front', today, 'POST', `/api/orders/${encodeURIComponent(id)}/checkout`, { date });
const renew = async (id, today, renewDate, pickupDate) => {
  const r = await as('front', today, 'POST', `/api/orders/${encodeURIComponent(id)}/renewals`, { renewDate, pickupDate });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const pause = async (id, today, start, end) => {
  const r = await as('front', today, 'POST', `/api/orders/${encodeURIComponent(id)}/pauses`, { start, end });
  assert.equal(r.status, 201, JSON.stringify(r.body));
};
const notice = async (id, date) => {
  const r = await as('front', date, 'POST', `/api/orders/${encodeURIComponent(id)}/notices`, { date });
  assert.ok(r.status < 300, JSON.stringify(r.body));
};
const pots = (...list) => list.map(([diameterCm, dailyPrice]) => ({ diameterCm, dailyPrice }));

async function listIds(who, today, nursery, status) {
  const ids = [];
  let counts = null;
  const items = [];
  for (let page = 1; ; page += 1) {
    const r = await as(who, today, 'GET', `/api/orders?nursery=${nursery}&status=${status}&page=${page}`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    counts = r.body.statusCounts;
    for (const it of r.body.items) { ids.push(it.id); items.push(it); }
    if (page >= r.body.pageCount) break;
  }
  return { ids: ids.sort(), counts, items };
}

test('006 FR-003、FR-009、AC-103 /api/me：08-31 为第 2 版、没有 nextRules；09-01 起为第 3 版', async () => {
  const a = (await as('front', '2027-08-31', 'GET', '/api/me')).body;
  assert.deepEqual([a.rules, a.nextRules], [V2, null]);
  const b = (await as('front', '2027-09-01', 'GET', '/api/me')).body;
  assert.deepEqual([b.rules, b.nextRules], [V3, null]);
  assert.deepEqual((await as('front', '2028-01-10', 'GET', '/api/me')).body.rules, V3);
});

// 8.2 第二行那组单子：没有暂停；约定取回日 08-25、08-28、08-30、09-01，另一张已转待处置、一张已出园、一张已作废
async function makeGroup(N) {
  const mk = (pickupDate) => create({ nursery: N, orderedOn: '2027-08-20', checkIn: '2027-08-20', pickupDate });
  const g = {
    p25: await mk('2027-08-25'), p28: await mk('2027-08-28'), p30: await mk('2027-08-30'), p01: await mk('2027-09-01'),
  };
  g.pend = await create({ nursery: N, orderedOn: '2027-06-20', checkIn: '2027-06-20', pickupDate: '2027-07-01' });
  await notice(g.pend, '2027-07-01');
  await notice(g.pend, '2027-07-10');
  const t = await as('sup', '2027-08-20', 'POST', `/api/orders/${g.pend}/transfer`, {});
  assert.equal(t.status, 200, JSON.stringify(t.body));
  g.closed = await mk('2027-08-24');
  assert.equal((await checkout(g.closed, '2027-08-25', '2027-08-25')).status, 200);
  g.voided = await mk('2027-08-26');
  assert.equal((await as('sup', '2027-08-21', 'POST', `/api/orders/${g.voided}/void`, { reason: '下错了' })).status, 200);
  return g;
}

test('006 AC-1、AC-2、AC-8、FR-005、FR-007、FR-008 08-31 按第 2 版、09-01 按第 3 版：列表状态、张数、代管与待处置筛选、详情状态一致', async () => {
  const N = 'VA';
  const g = await makeGroup(N);
  const expected = {
    '2027-08-31': {
      [g.p25]: 'custody', [g.p28]: 'awaiting_pickup', [g.p30]: 'awaiting_pickup', [g.p01]: 'boarding',
      [g.pend]: 'pending_disposal', [g.closed]: 'closed', [g.voided]: 'voided',
    },
    '2027-09-01': {
      [g.p25]: 'custody', [g.p28]: 'custody', [g.p30]: 'awaiting_pickup', [g.p01]: 'awaiting_pickup',
      [g.pend]: 'pending_disposal', [g.closed]: 'closed', [g.voided]: 'voided',
    },
  };
  const custodyDays = { '2027-08-31': { [g.p25]: 1 }, '2027-09-01': { [g.p25]: 4, [g.p28]: 1 } };
  const rank = { boarding: 0, awaiting_pickup: 1, custody: 2, pending_disposal: 3, closed: 4, voided: 4 };
  for (const today of Object.keys(expected)) {
    const exp = expected[today];
    for (const [id, s] of Object.entries(exp)) {
      const d = (await detail(id, today)).body;
      assert.equal(d.status, s, `${id} ${today}`);
      if (s === 'custody') assert.equal(d.custodyDay, custodyDays[today][id], `${id} ${today}`);
    }
    const all = await listIds('front', today, N, 'all');
    for (const status of ['boarding', 'awaiting_pickup', 'custody', 'pending_disposal', 'closed', 'voided']) {
      const want = Object.keys(exp).filter((id) => exp[id] === status).sort();
      assert.equal(all.counts[status], want.length, `${status} ${today}`);
      if (status === 'custody' || status === 'pending_disposal') {
        const got = await listIds('front', today, N, status);
        assert.deepEqual(got.ids, want, `${status} ${today}`);
        assert.equal(got.counts[status], got.ids.length);
      }
    }
    for (const it of all.items) assert.equal(it.status, exp[it.id], `${it.id} ${today}`);
  }
  // 不退回：每张单 09-01 的状态不早于 08-31
  for (const id of Object.keys(expected['2027-08-31'])) {
    assert.ok(rank[expected['2027-09-01'][id]] >= rank[expected['2027-08-31'][id]], id);
  }
});

test('006 AC-3 今天 09-01：详情的关键日期、代管第几天、转待处置条件与列表说明按第 3 版；有暂停时推后', async () => {
  const N = 'VB';
  const plain = await create({ nursery: N, orderedOn: '2027-08-01', checkIn: '2027-08-01', pickupDate: '2027-08-20' });
  const paused = await create({ nursery: N, orderedOn: '2027-08-01', checkIn: '2027-08-01', pickupDate: '2027-08-20' });
  await pause(paused, '2027-08-15', '2027-08-22', '2027-08-23');
  const d = (await detail(plain, '2027-09-01')).body;
  assert.deepEqual([d.status, d.rules], ['custody', V3]);
  assert.deepEqual(d.dates, {
    awaitingFrom: '2027-08-20', custodyFrom: '2027-08-24', custodyFromPlain: '2027-08-24', earliestTransferDate: '2027-09-23', earliestTransferDatePlain: '2027-09-23',
  });
  assert.equal(d.custodyDay, 9);
  const days = d.transferCheck.conditions.find((c) => c.key === 'custodyDays');
  assert.deepEqual([days.facts.custodyFrom, days.facts.earliestDate, days.facts.custodyDay], ['2027-08-24', '2027-09-23', 9]);
  assert.match(days.detail, /最早 2027年9月23日 可以转/);
  assert.equal(d.noteFacts.custodyFrom, '2027-08-24');
  assert.equal(d.upcomingRulesV3, null);
  const p = (await detail(paused, '2027-09-01')).body;
  assert.deepEqual([p.dates.custodyFrom, p.dates.custodyFromPlain, p.dates.earliestTransferDate, p.dates.earliestTransferDatePlain],
    ['2027-08-26', '2027-08-24', '2027-09-25', '2027-09-23']);
  assert.equal(p.custodyDay, 7);
  const list = await listIds('front', '2027-09-01', N, 'custody');
  assert.deepEqual(list.ids, [plain, paused].sort());
  for (const it of list.items) assert.deepEqual(it.noteFacts, (it.id === plain ? d : p).noteFacts);
  // 第 31 个代管养护日：09-23 可转
  await notice(plain, '2027-08-20');
  await notice(plain, '2027-08-26');
  assert.equal((await detail(plain, '2027-09-22')).body.transferCheck.allMet, false);
  const ready = (await detail(plain, '2027-09-23')).body;
  assert.equal(ready.transferCheck.allMet, true);
  const li = (await listIds('front', '2027-09-23', N, 'custody')).items.find((x) => x.id === plain);
  assert.deepEqual([li.noteFacts.custodyDay, li.noteFacts.canTransfer ?? ready.noteFacts.canTransfer], [31, ready.noteFacts.canTransfer]);
});

test('006 AC-10、FR-022～FR-024、AC-104 08-31 的第 3 版提前提示数据等于 09-01 详情的日期；待处置、已结束、已作废为 null', async () => {
  const N = 'VC';
  const g = await makeGroup(N);
  const paused = await create({ nursery: N, orderedOn: '2027-08-20', checkIn: '2027-08-20', pickupDate: '2027-08-27' });
  await pause(paused, '2027-08-21', '2027-08-29', '2027-08-30');
  const inPause = await create({ nursery: N, orderedOn: '2027-08-10', checkIn: '2027-08-10', pickupDate: '2027-08-26' });
  await pause(inPause, '2027-08-20', '2027-08-30', '2027-09-02');
  const want = {
    [g.p25]: { custodyFrom: '2027-08-29', custodyShiftDays: 0, earliestTransferDate: '2027-09-28', transferShiftDays: 0, custodyDayOnSwitch: 4 },
    [g.p28]: { custodyFrom: '2027-09-01', custodyShiftDays: 0, earliestTransferDate: '2027-10-01', transferShiftDays: 0, custodyDayOnSwitch: null },
    [g.p30]: { custodyFrom: '2027-09-03', custodyShiftDays: 0, earliestTransferDate: '2027-10-03', transferShiftDays: 0, custodyDayOnSwitch: null },
    [g.p01]: { custodyFrom: '2027-09-05', custodyShiftDays: 0, earliestTransferDate: '2027-10-05', transferShiftDays: 0, custodyDayOnSwitch: null },
    // 约定取回 08-27，08-29～30 暂停：28、31、09-01 → 09-02 起代管
    [paused]: { custodyFrom: '2027-09-02', custodyShiftDays: 2, earliestTransferDate: '2027-10-02', transferShiftDays: 2, custodyDayOnSwitch: null },
    // 约定取回 08-26，08-30～09-02 暂停：第 3 版 08-30 起代管，但 08-30～09-01 都在暂停中 → 9 月 1 日为代管第 0 个养护日
    [inPause]: { custodyFrom: '2027-08-30', custodyShiftDays: 0, earliestTransferDate: '2027-10-03', transferShiftDays: 4, custodyDayOnSwitch: 0 },
  };
  for (const [id, w] of Object.entries(want)) {
    const before = (await detail(id, '2027-08-31')).body;
    assert.deepEqual(before.upcomingRulesV3, { ...V3, switchDate: '2027-09-01', ...w }, id);
    assert.equal(before.rules.shortLabel, '第 2 版口径');
    assert.equal(before.upcomingRules, null);
    const after = (await detail(id, '2027-09-01')).body;
    assert.deepEqual([after.dates.custodyFrom, after.dates.earliestTransferDate], [w.custodyFrom, w.earliestTransferDate], id);
    // 第 3 版代管起始日早于 9 月 1 日时，提示里的 n 就是 9 月 1 日详情的代管第几个养护日
    if (w.custodyDayOnSwitch !== null) assert.equal(after.custodyDay, w.custodyDayOnSwitch, id);
    else assert.ok(after.custodyDay === null || w.custodyFrom === '2027-09-01', id);
    assert.equal(after.upcomingRulesV3, null);
  }
  for (const id of [g.pend, g.closed, g.voided]) assert.equal((await detail(id, '2027-08-31')).body.upcomingRulesV3, null, id);
  // 今天 02-26：第 2 版与第 3 版两条提前提示的数据同时存在，今天口径为原口径
  const early = await create({ nursery: N, orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-22' });
  const e = (await detail(early, '2027-02-26')).body;
  assert.equal(e.rules.shortLabel, '原口径');
  assert.deepEqual(e.upcomingRules, { ...V2, custodyFrom: '2027-02-28', earliestTransferDate: '2027-03-30' });
  assert.deepEqual(e.upcomingRulesV3, {
    ...V3, switchDate: '2027-09-01', custodyFrom: '2027-02-26', custodyShiftDays: 0, earliestTransferDate: '2027-03-28', transferShiftDays: 0, custodyDayOnSwitch: 188,
  });
});

test('006 AC-4、AC-5、AC-9 出园预览与登记出园：09-20 出园按第 3 版；补登 08-31 为第 2 版、02-27 为原口径', async () => {
  const N = 'VD';
  const id = await create({ nursery: N, orderedOn: '2027-09-01', checkIn: '2027-09-01', pickupDate: '2027-09-10', pots: pots([30, 4], [35, 4]) });
  const pv = await preview(id, '2027-09-20', '2027-09-20');
  assert.equal(pv.status, 200, JSON.stringify(pv.body));
  assert.deepEqual(pv.body.rules, { ...V3, basis: { kind: 'checkout', date: '2027-09-20' }, preRelease: false });
  assert.deepEqual(pv.body.segments[0].rows.map((r) => [r.from, r.to, r.status, r.days, r.surcharged]), [
    ['2027-09-02', '2027-09-09', 'boarding', 8, false],
    ['2027-09-10', '2027-09-13', 'awaiting_pickup', 4, false],
    ['2027-09-14', '2027-09-20', 'custody', 7, true],
  ]);
  assert.equal(pv.body.total, '260.0');
  const out = await checkout(id, '2027-09-20', '2027-09-20');
  assert.equal(out.status, 200);
  assert.deepEqual(out.body.settlement, pv.body);
  const { rows } = await env.pool.query('SELECT settlement FROM orders WHERE id = $1', [id]);
  assert.deepEqual(rows[0].settlement.rules, { version: 'v3', basis: { kind: 'checkout', date: '2027-09-20' } });

  const b = await create({ nursery: N, orderedOn: '2027-02-10', checkIn: '2027-02-10', pickupDate: '2027-08-25' });
  assert.equal((await preview(b, '2027-09-03', '2027-08-31')).body.rules.version, 'new');
  assert.equal((await preview(b, '2027-09-03', '2027-02-27')).body.rules.version, 'original');
  const ob = await checkout(b, '2027-09-03', '2027-08-31');
  assert.equal(ob.status, 200);
  assert.deepEqual(ob.body.settlement.rules, { ...V2, basis: { kind: 'checkout', date: '2027-08-31' }, preRelease: false });
  assert.deepEqual(ob.body.rules, V3);
});

test('006 AC-5、AC-101 一起结账：出园日 09-05 预览顶部与各单都为第 3 版，确认后各单快照为 v3；出园日 08-31 为第 2 版', async () => {
  const N = 'VE';
  const phone = '13800000006';
  const mk = (over = {}) => create({ nursery: N, orderedOn: '2027-08-10', checkIn: '2027-08-10', pickupDate: '2027-08-20', customerPhone: phone, ...over });
  const a = await mk();
  const c1 = await mk();
  const c2 = await renew(c1, '2027-08-25', '2027-08-25', '2027-09-10');
  const old = await preview(a, '2027-09-05', '2027-08-31');
  const p8 = await as('front', '2027-09-05', 'POST', '/api/joint-checkouts/preview', { from: a, date: '2027-08-31', orderIds: [a, c2] });
  assert.equal(p8.status, 200, JSON.stringify(p8.body));
  assert.equal(p8.body.rules.version, 'new');
  for (const o of p8.body.orders) assert.equal(o.settlement.rules.version, 'new');
  assert.deepEqual(p8.body.orders.find((o) => o.id === a).settlement, old.body);

  const pv = await as('front', '2027-09-05', 'POST', '/api/joint-checkouts/preview', { from: a, date: '2027-09-05', orderIds: [a, c2] });
  assert.equal(pv.status, 200, JSON.stringify(pv.body));
  assert.deepEqual(pv.body.rules, { ...V3, basis: { kind: 'checkout', date: '2027-09-05' } });
  const chain = pv.body.orders.find((o) => o.id === c2).settlement;
  assert.deepEqual(chain.rules, { ...V3, basis: { kind: 'chain', date: '2027-09-05' }, preRelease: false });
  assert.equal(chain.segments[0].rows.find((r) => r.surcharged).from, '2027-08-24');
  assert.equal(pv.body.orders.find((o) => o.id === a).settlement.rules.version, 'v3');
  const ok = await as('front', '2027-09-05', 'POST', '/api/joint-checkouts', { from: a, date: '2027-09-05', orderIds: [a, c2] });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const { rows } = await env.pool.query("SELECT id, settlement->'rules'->>'version' AS v FROM orders WHERE id = ANY($1) ORDER BY id", [[a, c2]]);
  assert.deepEqual(rows.map((r) => r.v), ['v3', 'v3']);
});

test('006 AC-5、AC-7 续寄链按链尾出园日、续寄单作废按续寄日：09-03 / 09-02 为第 3 版，续寄日 08-30 为第 2 版', async () => {
  const N = 'VF';
  const a = await create({ nursery: N, orderedOn: '2027-08-01', checkIn: '2027-08-01', pickupDate: '2027-08-10' });
  const b = await renew(a, '2027-08-25', '2027-08-25', '2027-09-20');
  const out = await checkout(b, '2027-09-03', '2027-09-03');
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.deepEqual(out.body.settlement.rules, { ...V3, basis: { kind: 'chain', date: '2027-09-03' }, preRelease: false });
  assert.equal(out.body.settlement.segments[0].rows.find((r) => r.surcharged).from, '2027-08-14');

  for (const [renewDate, version, rv] of [['2027-09-02', 'v3', V3], ['2027-08-30', 'new', V2]]) {
    const x = await create({ nursery: N, orderedOn: '2027-08-01', checkIn: '2027-08-01', pickupDate: '2027-08-20' });
    const y = await renew(x, renewDate, renewDate, '2027-09-30');
    const vp = await as('sup', '2027-09-04', 'GET', `/api/orders/${y}/void-preview`);
    assert.equal(vp.status, 200, JSON.stringify(vp.body));
    assert.deepEqual(vp.body.settlement.rules, { ...rv, basis: { kind: 'renewal_voided', date: renewDate }, preRelease: false });
    assert.equal((await as('sup', '2027-09-04', 'POST', `/api/orders/${y}/void`, { reason: '续寄登记错了' })).status, 200);
    const d = (await detail(x, '2027-09-04')).body;
    assert.deepEqual(d.settlement, vp.body.settlement);
    const { rows } = await env.pool.query("SELECT settlement->'rules'->>'version' AS v FROM orders WHERE id = $1", [x]);
    assert.equal(rows[0].v, version);
  }
});

test('006 AC-6、AC-7 细化、FR-014、AF-2 已保存的结算：09-05 读出金额原样，名称按新名称，对账单应收不变，库里快照不改写', async () => {
  const N = 'VG';
  // 今天 08-31 登记出园（第 2 版）
  const a = await create({ nursery: N, orderedOn: '2027-08-01', checkIn: '2027-08-01', pickupDate: '2027-08-20', pots: pots([36, 4]) });
  const sa = (await checkout(a, '2027-08-31', '2027-08-31')).body.settlement;
  // 按上线前格式直接写入库的第 2 版快照
  const b = await create({ nursery: N, orderedOn: '2027-08-01', checkIn: '2027-08-01', pickupDate: '2027-08-10', pots: pots([30, 4]) });
  const snapB = settle([{ id: b, checkIn: '2027-08-01', pickupDate: '2027-08-10', transferredOn: null, renewedOn: null, pots: [
    { position: 1, diameterCm: '30', dailyPrice: '4' }] }], '2027-08-28');
  assert.deepEqual(snapB.rules, { version: 'new', basis: { kind: 'checkout', date: '2027-08-28' } });
  await env.pool.query("UPDATE orders SET checked_out_on = '2027-08-28', checked_out_by = 'it-front', settlement = $2 WHERE id = $1", [b, JSON.stringify(snapB)]);
  // 口径记录出现之前的结算（造数入口）
  const c = 'OLD-006-0001';
  const lr = await as('front', '2027-08-31', 'POST', '/api/test-support/legacy-orders',
    orderBody({ id: c, nursery: N, pots: pots([37, 4]), checkOut: { date: '2026-12-28' } }));
  assert.equal(lr.status, 201, JSON.stringify(lr.body));
  const stored = async () => (await env.pool.query('SELECT id, settlement FROM orders WHERE id = ANY($1) ORDER BY id', [[a, b, c]])).rows;
  const before = await stored();
  const at831 = {};
  for (const id of [a, b, c]) at831[id] = (await detail(id, '2027-08-31')).body.settlement;

  const labels = { [a]: V2, [b]: V2, [c]: ORIGINAL };
  for (const id of [a, b, c]) {
    const s = (await detail(id, '2027-09-05')).body.settlement;
    const { rules, ...rest } = s;
    const { rules: _r, ...rest0 } = at831[id];
    assert.deepEqual(rest, rest0, id);
    assert.deepEqual({ ...rules, basis: undefined, preRelease: undefined }, { ...labels[id], basis: undefined, preRelease: undefined }, id);
    assert.equal(rules.preRelease, id === c, id);
  }
  const { rules: _ra, ...restA } = sa;
  const { rules: _rb, ...restB } = snapB;
  assert.deepEqual((({ rules, ...r }) => r)((await detail(a, '2027-09-05')).body.settlement), restA);
  assert.deepEqual((({ rules, ...r }) => r)((await detail(b, '2027-09-05')).body.settlement), restB);
  assert.deepEqual(await stored(), before);
  // 对账单：这些单的应收与快照合计相同
  const st = (await as('fin', '2027-09-05', 'GET', `/api/statements?nursery=${N}&month=2027-08`)).body;
  const rowsOf = (stm) => stm.groups.flatMap((gr) => gr.items).filter((x) => x.type === 'row');
  const totals = Object.fromEntries(rowsOf(st).map((r) => [r.id, r.total]));
  assert.deepEqual([totals[a], totals[b]], [sa.total, snapB.total]);
  const sd = (await as('fin', '2027-09-05', 'GET', `/api/statements?nursery=${N}&month=2026-12`)).body;
  assert.equal(rowsOf(sd).find((r) => r.id === c).total, at831[c].total);
});

test('006 P-2、AF-6 财务 09-01 读列表与详情的状态与主管相同；办理与预览照旧 403', async () => {
  const N = 'VH';
  const g = await makeGroup(N);
  const fin = await listIds('fin', '2027-09-01', N, 'all');
  const sup = await listIds('sup', '2027-09-01', N, 'all');
  assert.deepEqual(fin.counts, sup.counts);
  assert.deepEqual(fin.items.map((x) => [x.id, x.status]), sup.items.map((x) => [x.id, x.status]));
  for (const id of [g.p25, g.p28]) {
    const f = (await detail(id, '2027-09-01', 'fin')).body;
    assert.deepEqual([f.status, f.rules], ['custody', V3]);
  }
  assert.equal((await as('fin', '2027-09-01', 'GET', `/api/orders/${g.p28}/checkout-preview?date=2027-09-01`)).status, 403);
  assert.equal((await as('fin', '2027-09-01', 'POST', `/api/orders/${g.p28}/checkout`, { date: '2027-09-01' })).status, 403);
});
