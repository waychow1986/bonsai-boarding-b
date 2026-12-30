// 006：2027-09-01 起的第 3 版口径（编码计划 8.3）。每个用例用自己的苗圃代码（用例码前缀 V3）造数，“今天”由测试时钟指定，结束时清理。
import { test, expect } from '@playwright/test';
import {
  addNotices, at, cleanup, createLegacySettledOrder, createOrder, nurseryFor, phoneFor, seed, setNow,
} from './support/env.mjs';

const P = 'V3';
const CODES = [];
const code = (c) => { CODES.push(`${P}${c}`); return `${P}${c}`; };
test.afterAll(async () => { for (const c of CODES) await cleanup(c); });

const V3 = '第 3 版口径（2027年9月1日起）';
const V2 = '第 2 版口径（2027年3月1日起）';
const ORIGINAL = '原口径（2027年3月1日前）';
const SWITCH = '出园日在 2027年9月1日（含）以后按第 3 版口径，2027年3月1日（含）～8月31日按第 2 版口径，更早的按原口径。';
const potTable = (scope) => scope.getByRole('table', { name: '每盆小计' });
const detailTable = (scope) => scope.getByRole('table', { name: '按日期的明细' });
const listRows = (page) => page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr');
const rowOf = (page, id) => listRows(page).filter({ has: page.getByRole('link', { name: `查看 ${id}` }) });
const aug = (over = {}) => ({ orderedOn: '2027-08-20', checkIn: '2027-08-20', ...over });

async function checkoutVia(who, date, id) {
  const r = await seed(who, date, (api) => api.post(`/api/orders/${id}/checkout`, { date }));
  expect(r.status, JSON.stringify(r.body)).toBe(200);
}
async function renewVia(date, id, pickupDate) {
  const r = await seed('front', date, (api) => api.post(`/api/orders/${id}/renewals`, { renewDate: date, pickupDate }));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id;
}
async function pauseVia(today, id, start, end) {
  const r = await seed('front', today, (api) => api.post(`/api/orders/${id}/pauses`, { start, end }));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
}
async function transferVia(today, id) {
  const r = await seed('sup', today, (api) => api.post(`/api/orders/${id}/transfer`));
  expect(r.status, JSON.stringify(r.body)).toBe(200);
}

// 列表某个标签筛出的单号集合（本用例苗圃），以及标签上的张数
async function tabIds(page, c, label, n) {
  await page.goto(`/orders?q=${nurseryFor(c)}`);
  const tab = page.getByRole('tab', { name: `${label} ${n}`, exact: true });
  await expect(tab).toBeVisible();
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(listRows(page)).toHaveCount(n);
  if (n) await expect(page.getByText(`共 ${n} 张`)).toBeVisible();
  return n;
}

test('006 AC-1、AC-2、AC-102 08-31 按第 2 版、09-01 按第 3 版：列表状态、标签张数、代管与待处置筛选、说明与详情一致', async ({ page, context }) => {
  const c = code('1');
  const p25 = await createOrder(c, aug({ pickupDate: '2027-08-25' }), '2027-08-20');
  const p28 = await createOrder(c, aug({ pickupDate: '2027-08-28' }), '2027-08-20');
  const p30 = await createOrder(c, aug({ pickupDate: '2027-08-30' }), '2027-08-20');
  const p01 = await createOrder(c, aug({ pickupDate: '2027-09-01' }), '2027-08-20');
  const pend = await createOrder(c, { orderedOn: '2027-06-20', checkIn: '2027-06-20', pickupDate: '2027-07-01' }, '2027-06-20');
  await addNotices(pend, ['2027-07-01', '2027-07-10']);
  await transferVia('2027-08-20', pend);
  const expected = {
    '2027-08-31': {
      status: { [p25]: '代管', [p28]: '待取', [p30]: '待取', [p01]: '在养', [pend]: '待处置' },
      note: { [p25]: '代管第 1 天', [p28]: '9月3日起代管' },
      tabs: { 在养: 1, 待取: 2, 代管: 1, 待处置: 1 },
    },
    '2027-09-01': {
      status: { [p25]: '代管', [p28]: '代管', [p30]: '待取', [p01]: '待取', [pend]: '待处置' },
      note: { [p25]: '代管第 4 天', [p28]: '代管第 1 天', [p30]: '9月3日起代管' },
      tabs: { 在养: 0, 待取: 2, 代管: 2, 待处置: 1 },
    },
  };
  for (const [today, exp] of Object.entries(expected)) {
    await setNow(context, page, at(today), 'front');
    await page.goto(`/orders?q=${nurseryFor(c)}`);
    await expect(listRows(page)).toHaveCount(5);
    for (const [id, s] of Object.entries(exp.status)) await expect(rowOf(page, id)).toContainText(s);
    for (const [id, n] of Object.entries(exp.note)) await expect(rowOf(page, id)).toContainText(n);
    for (const [label, n] of Object.entries(exp.tabs)) await expect(page.getByRole('tab', { name: `${label} ${n}`, exact: true })).toBeVisible();
    // AC-102：9 月 1 日起不另外提示口径已调整
    await expect(page.getByText(/口径已调整|口径调整/)).toHaveCount(0);
    // 点“代管”“待处置”：筛出的恰好是预期的单子
    for (const label of ['代管', '待处置']) {
      const want = Object.keys(exp.status).filter((id) => exp.status[id] === label);
      await tabIds(page, c, label, want.length);
      for (const id of want) await expect(page.getByRole('link', { name: `查看 ${id}` })).toBeVisible();
      for (const row of await listRows(page).all()) await expect(row).toContainText(label);
    }
    for (const [id, s] of Object.entries(exp.status)) {
      await page.goto(`/orders/${id}`);
      await expect(page.getByLabel('状态')).toHaveText(s);
      await expect(page.getByText(/口径已调整/)).toHaveCount(0);
    }
  }
});

test('006 AC-3 今天 09-01：详情的待取、代管起始日（+4）、最早可转待处置（+34）、代管第几天与口径说明；有暂停时推后；第 31 个代管养护日可转', async ({ page, context }) => {
  const c = code('3');
  const plain = await createOrder(c, { orderedOn: '2027-08-01', checkIn: '2027-08-01', pickupDate: '2027-08-20' }, '2027-08-01');
  const paused = await createOrder(c, { orderedOn: '2027-08-01', checkIn: '2027-08-01', pickupDate: '2027-08-20' }, '2027-08-01');
  await pauseVia('2027-08-15', paused, '2027-08-22', '2027-08-23');
  await setNow(context, page, at('2027-09-01'), 'front');
  await page.goto(`/orders/${plain}`);
  await expect(page.getByLabel('状态')).toHaveText('代管');
  const basic = page.getByRole('region', { name: '基本信息' });
  await expect(basic).toContainText('2027年8月20日 起');
  await expect(basic).toContainText('2027年8月24日 起');
  await expect(basic).toContainText('约定取回日后第 4 个养护日');
  await expect(basic).toContainText('2027年9月23日');
  await expect(page.getByLabel('代管起始日口径说明')).toHaveText(`代管起始日按${V3}：约定取回日后第 4 个养护日。`);
  await expect(page.getByText('代管第 9 天').first()).toBeVisible();
  await page.goto(`/orders/${paused}`);
  await expect(basic).toContainText('2027年8月26日 起');
  await expect(basic).toContainText('原为 2027年8月24日，因参展暂停推后 2 天');
  await expect(basic).toContainText('原为 2027年9月23日，因参展暂停推后 2 天');
  await page.goto(`/orders?q=${nurseryFor(c)}`);
  await expect(rowOf(page, plain)).toContainText('代管第 9 天');
  await expect(rowOf(page, paused)).toContainText('代管第 7 个养护日（暂停日不计）');

  await addNotices(plain, ['2027-08-20', '2027-08-26']);
  await setNow(context, page, at('2027-09-23'), 'front');
  await page.goto(`/orders?q=${nurseryFor(c)}`);
  await expect(rowOf(page, plain)).toContainText('代管第 31 天，天数已够转待处置');
  await expect(rowOf(page, plain)).toContainText('可转待处置');
  await expect(rowOf(page, paused)).not.toContainText('天数已够转待处置');
});

test('006 AC-4、AC-105 约定取回 09-10、09-20 出园：9月10日至9月13日待取 4 天原价，9月14日至9月20日代管 7 天“加价 ×2”，标第 3 版', async ({ page, context }) => {
  const c = code('4');
  const id = await createOrder(c, { orderedOn: '2027-09-01', checkIn: '2027-09-01', pickupDate: '2027-09-10', pots: [{ diameterCm: 30, dailyPrice: 4 }, { diameterCm: 35, dailyPrice: 4 }] }, '2027-09-01');
  await setNow(context, page, at('2027-09-20'), 'front');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '登记出园' });
  await dialog.getByLabel('出园日').fill('2027-09-20');
  await expect(dialog.getByLabel('计费口径')).toHaveText(V3);
  await expect(dialog.getByLabel('口径判断依据')).toHaveText('按出园日 2027年9月20日 判断');
  await expect(dialog.getByText('所选出园日早于')).toHaveCount(0);
  const wait = detailTable(dialog).getByRole('row', { name: /2027年9月10日至9月13日/ });
  await expect(wait).toContainText('待取');
  await expect(wait).toContainText('原价');
  await expect(wait.getByRole('cell').nth(2)).toHaveText('4');
  const sur = detailTable(dialog).getByRole('row', { name: /加价 ×2/ });
  await expect(sur).toHaveCount(1);
  await expect(sur).toContainText('2027年9月14日至9月20日');
  await expect(sur.getByRole('cell').nth(2)).toHaveText('7');
  await expect(dialog).toContainText('约定取回日后第 4 个养护日起代管');
  await expect(dialog.getByLabel('整单合计')).toHaveText('260.0 元');
  const previewRows = await detailTable(dialog).locator('tbody tr').allTextContents();
  await dialog.getByRole('button', { name: '确认出园' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status').first()).toContainText(`按${V3}计算`);
  const settled = page.getByRole('region', { name: '结算明细' });
  await expect(settled.getByLabel('计费口径')).toHaveText(V3);
  await expect(settled.getByLabel('整单合计')).toHaveText('260.0 元');
  expect(await detailTable(settled).locator('tbody tr').allTextContents()).toEqual(previewRows);
});

test('006 AC-5、AC-7 今天 09-05：一起结账顶部一行第 3 版、续寄链明细按链尾出园日；续寄日 09-02 的续寄单作废按续寄日、第 3 版', async ({ page, context }) => {
  const c = code('5');
  const phone = phoneFor(c);
  const a = await createOrder(c, { orderedOn: '2027-08-10', checkIn: '2027-08-10', pickupDate: '2027-08-20', customerPhone: phone }, '2027-08-10');
  const r1 = await createOrder(c, { orderedOn: '2027-08-10', checkIn: '2027-08-10', pickupDate: '2027-08-20', customerPhone: phone }, '2027-08-10');
  const r2 = await renewVia('2027-08-25', r1, '2027-09-20');
  await setNow(context, page, at('2027-09-05'), 'front');
  await page.goto(`/orders/${a}/together`);
  await expect(page.getByLabel('结算口径说明')).toHaveText(`计费口径按所填的出园日判断：${SWITCH}`);
  await page.getByRole('checkbox', { name: new RegExp(r2) }).check();
  await page.getByRole('button', { name: /预览/ }).click();
  const dlg = page.getByRole('dialog', { name: '预览一起结账' });
  await expect(dlg).toBeVisible();
  // 顶部只有一行口径信息（LF-002）；各单明细收起时看不到自己的口径
  const top = dlg.locator('.ver-line').first();
  await expect(top).toHaveText(`计费口径${V3}按出园日 2027年9月5日 判断，这次各单相同`);
  await expect(dlg.locator('.ver-line:visible')).toHaveCount(1);
  const chainRow = dlg.getByRole('row').filter({ hasText: r2 });
  await chainRow.getByText('结算明细').click();
  await expect(chainRow.getByLabel('计费口径')).toHaveText(V3);
  await expect(chainRow.getByLabel('口径判断依据')).toHaveText('按链尾出园日 2027年9月5日 判断，整条续寄链同一口径');
  await dlg.getByRole('button', { name: '确认一起结账' }).click();
  await expect(dlg).toBeHidden();
  for (const [id, basis] of [[a, '按出园日 2027年9月5日 判断'], [r2, '按链尾出园日 2027年9月5日 判断，整条续寄链同一口径']]) {
    await page.goto(`/orders/${id}`);
    const settled = page.getByRole('region', { name: '结算明细' });
    await expect(settled.getByLabel('计费口径')).toHaveText(V3);
    await expect(settled.getByLabel('口径判断依据')).toHaveText(basis);
  }

  const x = await createOrder(c, { orderedOn: '2027-08-10', checkIn: '2027-08-10', pickupDate: '2027-08-20' }, '2027-08-10');
  const y = await renewVia('2027-09-02', x, '2027-09-30');
  await setNow(context, page, at('2027-09-05'), 'sup');
  await page.goto(`/orders/${y}`);
  await page.getByRole('button', { name: '作废' }).click();
  const vd = page.getByRole('dialog', { name: '作废寄养单' });
  await expect(vd.getByLabel('计费口径')).toHaveText(V3);
  await expect(vd.getByLabel('口径判断依据')).toHaveText('按续寄日 2027年9月2日 判断');
  const total = await vd.getByLabel('整单合计').textContent();
  await vd.getByLabel('作废原因（必填）').fill('客户改为直接出园');
  await vd.getByRole('button', { name: '确认作废' }).click();
  await expect(vd).toBeHidden();
  await page.goto(`/orders/${x}`);
  const settled = page.getByRole('region', { name: '结算明细' });
  await expect(settled.getByLabel('计费口径')).toHaveText(V3);
  await expect(settled.getByLabel('口径判断依据')).toHaveText('按续寄日 2027年9月2日 判断');
  await expect(settled.getByLabel('整单合计')).toHaveText(total);
});

test('006 AC-5、AC-9 补登 今天 09-03：出园日 08-31 提醒第 2 版、02-27 提醒原口径，照常可确认；09-03 不提醒', async ({ page, context }) => {
  const c = code('59');
  const b = await createOrder(c, aug({ pickupDate: '2027-08-25' }), '2027-08-20');
  const early = await createOrder(c, { orderedOn: '2027-02-10', checkIn: '2027-02-10', pickupDate: '2027-02-20' }, '2027-02-10');
  await setNow(context, page, at('2027-09-03'), 'front');
  await page.goto(`/orders/${b}`);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '登记出园' });
  await expect(dialog.getByLabel('计费口径')).toHaveText(V3);
  await expect(dialog.getByText('所选出园日早于')).toHaveCount(0);
  await dialog.getByLabel('出园日').fill('2027-08-31');
  await expect(dialog.getByRole('status')).toHaveText('所选出园日早于 2027年9月1日，整单按第 2 版口径计算');
  await expect(dialog.getByLabel('计费口径')).toHaveText(V2);
  await expect(dialog.getByRole('button', { name: '确认出园' })).toBeEnabled();
  await dialog.getByRole('button', { name: '确认出园' }).click();
  await expect(dialog).toBeHidden();
  const settled = page.getByRole('region', { name: '结算明细' });
  await expect(settled.getByLabel('计费口径')).toHaveText(V2);
  await expect(settled.getByLabel('口径判断依据')).toHaveText('按出园日 2027年8月31日 判断');

  await page.goto(`/orders/${early}`);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  await dialog.getByLabel('出园日').fill('2027-02-27');
  await expect(dialog.getByRole('status')).toHaveText('所选出园日早于 2027年3月1日，整单按原口径计算');
  await expect(dialog.getByLabel('计费口径')).toHaveText(ORIGINAL);
  await expect(dialog.getByRole('button', { name: '确认出园' })).toBeEnabled();
  await dialog.getByLabel('出园日').fill('2027-09-03');
  await expect(dialog.getByLabel('计费口径')).toHaveText(V3);
  await expect(dialog.getByText('所选出园日早于')).toHaveCount(0);
});

test('006 AC-6、AC-8 08-31 已结算的第 2 版与上线前的原口径结算到 09-05 原样显示；待处置仍为待处置、代管仍为代管', async ({ page, context }) => {
  const c = code('6');
  const settledV2 = await createOrder(c, { orderedOn: '2027-08-01', checkIn: '2027-08-01', pickupDate: '2027-08-20', pots: [{ diameterCm: 36, dailyPrice: 4 }, { diameterCm: 30, dailyPrice: 3 }] }, '2027-08-01');
  await checkoutVia('front', '2027-08-31', settledV2);
  const legacy = await createLegacySettledOrder(c, '0001', { pots: [{ diameterCm: 37, dailyPrice: 4 }] }, '2026-12-28', '2027-08-31');
  const pend = await createOrder(c, { orderedOn: '2027-06-20', checkIn: '2027-06-20', pickupDate: '2027-07-01' }, '2027-06-20');
  await addNotices(pend, ['2027-07-01', '2027-07-10']);
  await transferVia('2027-08-20', pend);
  const custody = await createOrder(c, aug({ pickupDate: '2027-08-24' }), '2027-08-20');

  const snapshot = async (id) => {
    await page.goto(`/orders/${id}`);
    const s = page.getByRole('region', { name: '结算明细' });
    await expect(s.getByLabel('整单合计')).toBeVisible();
    return {
      total: await s.getByLabel('整单合计').textContent(),
      pots: await potTable(s).locator('tbody tr').allTextContents(),
      rows: await detailTable(s).locator('tbody tr').allTextContents(),
    };
  };
  await setNow(context, page, at('2027-08-31'), 'front');
  const before = { [settledV2]: await snapshot(settledV2), [legacy]: await snapshot(legacy) };
  await page.goto(`/orders/${custody}`);
  await expect(page.getByLabel('状态')).toHaveText('代管');

  await setNow(context, page, at('2027-09-05'), 'front');
  for (const id of [settledV2, legacy]) expect(await snapshot(id)).toEqual(before[id]);
  await page.goto(`/orders/${settledV2}`);
  const s = page.getByRole('region', { name: '结算明细' });
  await expect(s.getByLabel('计费口径')).toHaveText(V2);
  await expect(s.getByLabel('口径判断依据')).toHaveText('按出园日 2027年8月31日 判断');
  await expect(page.getByText('新口径（2027年3月1日起）')).toHaveCount(0);
  await page.goto(`/orders/${legacy}`);
  await expect(s.getByLabel('计费口径')).toHaveText(ORIGINAL);
  await expect(s.getByLabel('口径判断依据')).toHaveText('按出园日 2026年12月28日 判断；本次调整上线前已结算，金额不变');
  await page.goto(`/orders/${pend}`);
  await expect(page.getByLabel('状态')).toHaveText('待处置');
  await page.goto(`/orders/${custody}`);
  await expect(page.getByLabel('状态')).toHaveText('代管');
  await tabIds(page, c, '待处置', 1);
  await expect(page.getByRole('link', { name: `查看 ${pend}` })).toBeVisible();
  await tabIds(page, c, '代管', 1);
  await expect(page.getByRole('link', { name: `查看 ${custody}` })).toBeVisible();
  await expect(page.getByText('新口径（2027年3月1日起）')).toHaveCount(0);
});

test('006 AC-9 今天 09-01：登记出园对话框、结算一节、一起结账页的分界说明逐字相同', async ({ page, context }) => {
  const c = code('9');
  const id = await createOrder(c, aug({ pickupDate: '2027-08-28' }), '2027-08-20');
  await setNow(context, page, at('2027-09-01'), 'front');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('region', { name: '结算', exact: true }).getByLabel('结算口径说明')).toHaveText(`登记出园时按出园日适用的口径结算：${SWITCH}`);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '登记出园' });
  await expect(dialog).toContainText(`不能早于进园日（2027年8月20日），不能晚于今天。计费口径按所填的出园日判断：${SWITCH}`);
  await page.goto(`/orders/${id}/together`);
  await expect(page.getByLabel('结算口径说明')).toHaveText(`计费口径按所填的出园日判断：${SWITCH}`);
});

test('006 AC-10 今天 08-31 的第 3 版口径提前提示逐字；改到 09-01 后日期相同、提示消失；待处置、已结束、已作废没有提示', async ({ page, context }) => {
  const c = code('10');
  const boarding = await createOrder(c, aug({ pickupDate: '2027-09-05' }), '2027-08-20');
  const awaiting = await createOrder(c, aug({ pickupDate: '2027-08-24' }), '2027-08-20');
  await pauseVia('2027-08-21', awaiting, '2027-08-26', '2027-08-27');
  const cust = await createOrder(c, aug({ pickupDate: '2027-08-22' }), '2027-08-20');
  const inPause = await createOrder(c, { orderedOn: '2027-08-10', checkIn: '2027-08-10', pickupDate: '2027-08-26' }, '2027-08-10');
  await pauseVia('2027-08-20', inPause, '2027-08-30', '2027-09-02');
  const pend = await createOrder(c, { orderedOn: '2027-06-20', checkIn: '2027-06-20', pickupDate: '2027-07-01' }, '2027-06-20');
  await addNotices(pend, ['2027-07-01', '2027-07-10']);
  await transferVia('2027-08-20', pend);
  const closed = await createOrder(c, aug({ pickupDate: '2027-08-24' }), '2027-08-20');
  await checkoutVia('front', '2027-08-25', closed);
  const voided = await createOrder(c, aug({ pickupDate: '2027-08-24' }), '2027-08-20');
  expect((await seed('sup', '2027-08-21', (api) => api.post(`/api/orders/${voided}/void`, { reason: '下错了' }))).status).toBe(200);

  const cases = {
    [boarding]: {
      status: '在养', text: '2027年9月1日（含）以后出园时按第 3 版口径：代管从 2027年9月9日 起，最早 2027年10月9日 可转待处置；现在的状态与金额仍按第 2 版口径。',
      from: '2027年9月9日', earliest: '2027年10月9日', day: null,
    },
    // 约定取回 08-24，08-26～27 暂停：第 3 版 25、28、29 → 08-30 起代管；09-01 为代管第 3 个养护日
    [awaiting]: {
      status: '待取',
      text: '2027年9月1日（含）以后出园时按第 3 版口径：代管从 2027年8月30日（因参展暂停推后 2 天） 起，最早 2027年9月29日（因参展暂停推后 2 天） 可转待处置；现在的状态与金额仍按第 2 版口径。'
        + '9月1日起这张单即显示为代管（到 9 月 1 日为代管第 3 个养护日）。',
      from: '2027年8月30日', earliest: '2027年9月29日', day: 3,
    },
    [cust]: {
      status: '代管',
      text: '2027年9月1日（含）以后出园时按第 3 版口径：代管从 2027年8月26日 起，最早 2027年9月25日 可转待处置；现在的状态与金额仍按第 2 版口径。'
        + '9月1日起这张单即显示为代管（到 9 月 1 日为代管第 7 个养护日）。',
      from: '2027年8月26日', earliest: '2027年9月25日', day: 7,
    },
    // 9 月 1 日正在参展暂停中：代管第 0 个养护日的写法（T-4）
    [inPause]: {
      status: '待取',
      text: '2027年9月1日（含）以后出园时按第 3 版口径：代管从 2027年8月30日 起，最早 2027年10月3日（因参展暂停推后 4 天） 可转待处置；现在的状态与金额仍按第 2 版口径。'
        + '9月1日起这张单即显示为代管（9 月 1 日在参展暂停中，暂不计代管养护日）。',
      from: '2027年8月30日', earliest: '2027年10月3日', day: 0,
    },
  };
  const note = page.getByRole('note', { name: '第 3 版口径提前提示' });
  await setNow(context, page, at('2027-08-31'), 'front');
  for (const [id, w] of Object.entries(cases)) {
    await page.goto(`/orders/${id}`);
    await expect(page.getByLabel('状态')).toHaveText(w.status);
    await expect(note).toHaveText(w.text);
  }
  for (const id of [pend, closed, voided]) {
    await page.goto(`/orders/${id}`);
    await expect(page.getByRole('region', { name: '基本信息' })).toBeVisible();
    await expect(note).toHaveCount(0);
  }
  await setNow(context, page, at('2027-09-01'), 'front');
  const basic = page.getByRole('region', { name: '基本信息' });
  for (const [id, w] of Object.entries(cases)) {
    await page.goto(`/orders/${id}`);
    await expect(basic).toContainText(`${w.from} 起`);
    await expect(basic).toContainText(w.earliest);
    await expect(note).toHaveCount(0);
    if (w.day !== null) {
      await expect(page.getByLabel('状态')).toHaveText('代管');
      const t = page.getByRole('region', { name: '转待处置' });
      await expect(t).toContainText(w.day ? `今天是第 ${w.day} 个` : '今天是第 0 个');
    }
  }
});

test('006 AC-104 今天 02-26：一张待取单同时有第 2 版与第 3 版两条提前提示', async ({ page, context }) => {
  const c = code('104');
  const id = await createOrder(c, { orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-22', pots: [{ diameterCm: 37, dailyPrice: 4 }] }, '2027-02-01');
  await setNow(context, page, at('2027-02-26'), 'front');
  await page.goto(`/orders/${id}`);
  await expect(page.getByLabel('状态')).toHaveText('待取');
  await expect(page.getByRole('note', { name: '第 2 版口径提前提示' })).toHaveText(
    '2027年3月1日（含）以后出园时按第 2 版口径：代管从 2027年2月28日 起，最早 2027年3月30日 可转待处置；现在的状态与金额仍按原口径。');
  await expect(page.getByRole('note', { name: '第 3 版口径提前提示' })).toHaveText(
    '2027年9月1日（含）以后出园时按第 3 版口径：代管从 2027年2月26日 起，最早 2027年3月28日 可转待处置；现在的状态与金额仍按原口径。'
    + '9月1日起这张单即显示为代管（到 9 月 1 日为代管第 188 个养护日）。');
  await expect(page.getByText('2027年3月1日（含）以后出园按大盆计').first()).toBeVisible();
  await page.goto('/orders/new');
  await expect(page.getByText('之后第 8 个养护日起为“代管”')).toBeVisible();
});

test('006 AC-103 新建页“约定取回日”说明：09-01 为第 4 个，08-31 为第 6 个且没有 9 月 1 日的提前提示', async ({ page, context }) => {
  await setNow(context, page, at('2027-09-01'), 'front');
  await page.goto('/orders/new');
  await expect(page.getByText('从这天起为“待取”，之后第 4 个养护日起为“代管”')).toBeVisible();
  await setNow(context, page, at('2027-08-31'), 'front');
  await page.goto('/orders/new');
  await expect(page.getByText('从这天起为“待取”，之后第 6 个养护日起为“代管”')).toBeVisible();
  await expect(page.getByText(/第 4 个/)).toHaveCount(0);
  await expect(page.getByText(/2027年9月1日/)).toHaveCount(0);
});

test('006 AC-11 前台、主管、财务在 09-01 的各页都没有选择或切换计费口径的控件', async ({ page, context }) => {
  const c = code('11');
  const id = await createOrder(c, aug({ pickupDate: '2027-08-28' }), '2027-08-20');
  const noSwitch = async (scope = page) => {
    for (const role of ['combobox', 'listbox', 'radio', 'checkbox', 'switch', 'button']) await expect(scope.getByRole(role, { name: /口径/ })).toHaveCount(0);
    for (const sel of await scope.locator('select').all()) expect(await sel.textContent()).not.toMatch(/口径/);
  };
  for (const who of ['front', 'sup', 'fin']) {
    await setNow(context, page, at('2027-09-01'), who);
    await noSwitch();
    await page.goto(`/orders/${id}`);
    await expect(page.getByLabel('状态')).toHaveText('代管');
    await noSwitch();
    for (const path of ['/orders/new', `/orders/${id}/together`]) {
      await page.goto(path);
      await expect(page.locator('main, body').first()).toBeVisible();
      await noSwitch();
    }
    if (who !== 'front') {
      await page.goto(`/statements?nursery=${nurseryFor(c)}`);
      await expect(page.locator('body')).toBeVisible();
      await noSwitch();
    }
  }
});
