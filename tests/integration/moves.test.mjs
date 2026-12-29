// 转苗圃（002 编码计划 8.2：AC14、AC-104）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderBody, useServer } from './helpers.mjs';

const { as } = useServer();

const TODAY = '2026-12-28';
const create = async (over = {}) => {
  const r = await as('front', TODAY, 'POST', '/api/orders', orderBody({ orderedOn: '2026-12-20', checkIn: '2026-12-20', pickupDate: '2027-01-10', ...over }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const move = (id, nursery, who = 'front', today = TODAY) => as(who, today, 'POST', `/api/orders/${encodeURIComponent(id)}/moves`, { nursery });
const preview = (id, nursery, today = TODAY) => as('front', today, 'GET', `/api/orders/${encodeURIComponent(id)}/move-preview?nursery=${nursery}`);
const detail = (id, today = TODAY) => as('front', today, 'GET', `/api/orders/${encodeURIComponent(id)}`);

test('002 AC14 正式单号转苗圃：在转入苗圃按下单年份给新号，预览与实际一致，记下原单号', async () => {
  await create({ nursery: 'QS' });
  for (let i = 0; i < 7; i += 1) await create({ nursery: 'HQ' });
  const id = 'JY26HQ0007';
  const pv = await preview(id, 'QS');
  assert.deepEqual(pv.body, { nursery: 'QS', newId: 'JY26QS0002', idChanges: true });
  const r = await move(id, 'QS');
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.id, r.body.nursery, r.body.formerIds], ['JY26QS0002', 'QS', [id]]);
  assert.deepEqual(r.body.moves, [{ date: TODAY, from: 'HQ', to: 'QS', oldId: id, newId: 'JY26QS0002', idChanged: true, by: { name: '测试前台' } }]);
  // 原单号不再分配给其他单子
  assert.equal(await create({ nursery: 'HQ' }), 'JY26HQ0008');
  // 列表显示转入苗圃；按苗圃筛选按转入后的苗圃
  const list = await as('front', TODAY, 'GET', '/api/orders?nursery=QS&q=JY26QS0002');
  assert.deepEqual(list.body.items.map((o) => [o.id, o.nursery, o.moved, o.formerIds]), [['JY26QS0002', 'QS', true, [id]]]);
});

test('002 AC14 按原单号查找与打开；用原单号调用修改接口作用于同一张单', async () => {
  await create({ nursery: 'FB' });
  const old = await create({ nursery: 'FA' });
  const moved = (await move(old, 'FB')).body.id;
  const found = await as('front', TODAY, 'GET', `/api/orders?q=${old}`);
  assert.deepEqual(found.body.items.map((o) => [o.id, o.matchedFormerId]), [[moved, old]]);
  const own = await as('front', TODAY, 'GET', `/api/orders?q=${moved}`);
  assert.equal(own.body.items[0].matchedFormerId, null);
  const opened = await detail(old);
  assert.deepEqual([opened.status, opened.body.id, opened.body.openedByFormerId], [200, moved, old]);
  assert.equal((await detail(moved)).body.openedByFormerId, null);
  const n = await as('front', '2027-01-10', 'POST', `/api/orders/${old}/notices`, { date: '2027-01-10' });
  assert.deepEqual([n.status, n.body.id, n.body.notices.length], [201, moved, 1]);
});

test('002 AC14 R10 多次转苗圃：每次换新号，转回原苗圃也给新号，全部原单号按先后记下', async () => {
  await create({ nursery: 'RB' });
  const first = await create({ nursery: 'RA' });
  // 苗圃代码取自已有的单子：RA 还要有别的单子，才能转回去
  assert.equal(await create({ nursery: 'RA' }), 'JY26RA0002');
  const second = (await move(first, 'RB')).body.id;
  const third = await move(second, 'RA', 'sup');
  assert.equal(third.status, 200);
  assert.deepEqual([first, second, third.body.id], ['JY26RA0001', 'JY26RB0002', 'JY26RA0003']);
  assert.deepEqual(third.body.formerIds, [first, second]);
  assert.deepEqual(third.body.moves.map((m) => [m.from, m.to, m.oldId, m.newId, m.by.name]), [
    ['RA', 'RB', first, second, '测试前台'], ['RB', 'RA', second, third.body.id, '测试主管'],
  ]);
  assert.equal((await detail(first)).body.id, third.body.id);
});

test('002 AC14 旧单转苗圃单号不变，只改苗圃', async () => {
  await create({ nursery: 'LB' });
  const legacy = await as('front', TODAY, 'POST', '/api/test-support/legacy-orders', orderBody({ id: 'OLD-2026-0042', nursery: 'LA' }));
  assert.equal(legacy.status, 201);
  assert.deepEqual((await preview('OLD-2026-0042', 'LB')).body, { nursery: 'LB', newId: 'OLD-2026-0042', idChanges: false });
  const r = await move('OLD-2026-0042', 'LB');
  assert.deepEqual([r.body.id, r.body.nursery, r.body.formerIds, r.body.formalId], ['OLD-2026-0042', 'LB', [], false]);
  assert.deepEqual(r.body.moves.map((m) => [m.from, m.to, m.idChanged]), [['LA', 'LB', false]]);
});

test('002 AC-104 已结束、已作废不能转（409，单号与苗圃不变）；转入苗圃不存在或与当前相同时 400', async () => {
  await create({ nursery: 'XB' });
  const closed = await create({ nursery: 'XA' });
  await as('front', TODAY, 'POST', `/api/orders/${closed}/checkout`, { date: TODAY });
  const r = await move(closed, 'XB');
  assert.deepEqual([r.status, r.body.error.message], [409, '该单已结束，不能转苗圃']);
  const d = await detail(closed);
  assert.deepEqual([d.body.id, d.body.nursery, d.body.actions.canMove, d.body.actions.moveTargets], [closed, 'XA', false, []]);
  const open = await create({ nursery: 'XA' });
  const od = await detail(open);
  assert.equal(od.body.actions.canMove, true);
  assert.ok(od.body.actions.moveTargets.includes('XB') && !od.body.actions.moveTargets.includes('XA'));
  for (const [nursery, msg] of [['ZZ-NONE', '转入苗圃不是系统里已有的苗圃代码'], ['XA', '转入苗圃不能是当前苗圃'], [5, '转入苗圃 必须是文字'], [undefined, '缺少 转入苗圃']]) {
    const x = await move(open, nursery);
    assert.deepEqual([x.status, x.body.error.problems], [400, [{ field: 'nursery', message: msg }]], String(nursery));
  }
  for (const [qs, reason] of [['nursery=ZZ-NONE', '不是系统里已有的苗圃代码'], ['nursery=XA', '不能是当前苗圃'], ['nursery=', '不能为空'], ['', '缺少 转入苗圃']]) {
    const x = await as('front', TODAY, 'GET', `/api/orders/${open}/move-preview${qs ? `?${qs}` : ''}`);
    assert.deepEqual([x.status, x.body.error.param, x.body.error.reason], [400, 'nursery', reason], qs);
  }
  assert.equal((await detail(open)).body.nursery, 'XA');
});

test('002 FR-055 FR-058 转苗圃后盆栽、通知、暂停不变，续寄链显示新号，结算与转之前相同', async () => {
  await create({ nursery: 'CB' });
  const a = await create({ nursery: 'CA', pickupDate: '2026-12-25' });
  await as('front', '2026-12-21', 'POST', `/api/orders/${a}/pauses`, { start: '2026-12-22', end: '2026-12-23' });
  await as('front', '2026-12-25', 'POST', `/api/orders/${a}/notices`, { date: '2026-12-25' });
  const b = (await as('front', TODAY, 'POST', `/api/orders/${a}/renewals`, { renewDate: TODAY, pickupDate: '2027-01-20' })).body.id;
  const before = await as('front', '2027-01-05', 'GET', `/api/orders/${b}/checkout-preview?date=2027-01-05`);
  const movedA = (await move(a, 'CB', 'front', '2027-01-05')).status;
  assert.equal(movedA, 409); // 原单已续寄（已结束）
  const r = await move(b, 'CB', 'front', '2027-01-05');
  const nb = r.body.id;
  assert.notEqual(nb, b);
  assert.deepEqual([r.body.renewedFrom, r.body.checkIn, r.body.pickupDate, r.body.pots.length], [a, TODAY, '2027-01-20', 1]);
  const orig = await detail(a, '2027-01-05');
  assert.equal(orig.body.renewal.to, nb);
  assert.deepEqual(orig.body.chain.map((c) => c.id), [a, nb]);
  assert.deepEqual([orig.body.pauses.length, orig.body.notices.length], [1, 1]);
  const after = await as('front', '2027-01-05', 'GET', `/api/orders/${nb}/checkout-preview?date=2027-01-05`);
  assert.deepEqual(after.body.total, before.body.total);
  assert.deepEqual(after.body.segments.map((s) => s.orderId), [a, nb]);
});
