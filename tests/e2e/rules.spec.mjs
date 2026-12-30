// 003：计费和代管按公司新口径调整（编码计划 8.3）。每个用例用自己的苗圃代码（与旧单前缀）造数，结束时清理。
import { test, expect } from '@playwright/test';
import {
  addNotices, at, cleanup, createLegacySettledOrder, createOrder, nurseryFor, seed, setNow,
} from './support/env.mjs';

const P = 'RU';
const CODES = [];
const code = (c) => { CODES.push(`${P}${c}`); return `${P}${c}`; };
test.afterAll(async () => { for (const c of CODES) await cleanup(c); });

const NEW = '第 2 版口径（2027年3月1日起）';
const ORIGINAL = '原口径（2027年3月1日前）';
const potTable = (scope) => scope.getByRole('table', { name: '每盆小计' });
const detailTable = (scope) => scope.getByRole('table', { name: '按日期的明细' });
const listRows = (page) => page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr');
const pot = (d, p = 4) => ({ diameterCm: d, dailyPrice: p });
const feb = (over = {}) => ({ orderedOn: '2027-02-01', checkIn: '2027-02-01', ...over });

async function checkoutVia(who, date, id) {
  const r = await seed(who, date, (api) => api.post(`/api/orders/${id}/checkout`, { date }));
  expect(r.status, JSON.stringify(r.body)).toBe(200);
}
async function renewVia(date, id, pickupDate) {
  const r = await seed('front', date, (api) => api.post(`/api/orders/${id}/renewals`, { renewDate: date, pickupDate }));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id;
}

test('003 AC1 今天 3 月 2 日、出园日 3 月 1 日：35 厘米按“大盆 ×1.5”、34.9 厘米按原价，预览与保存后都标新口径', async ({ page, context }) => {
  const id = await createOrder(code('1'), { orderedOn: '2027-02-20', checkIn: '2027-02-20', pickupDate: '2027-03-10', pots: [pot(35), pot('34.9')] }, '2027-02-20');
  await setNow(context, page, at('2027-03-02'), 'front');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '登记出园' });
  await dialog.getByLabel('出园日').fill('2027-03-01');
  await expect(dialog.getByLabel('计费口径')).toHaveText(NEW);
  await expect(potTable(dialog).getByRole('row', { name: /盆 1/ })).toContainText('大盆 ×1.5');
  await expect(potTable(dialog).getByRole('row', { name: /盆 2/ }).getByRole('cell').nth(3)).toHaveText('—');
  await expect(dialog.getByText('所选出园日早于')).toHaveCount(0);
  await dialog.getByRole('button', { name: '确认出园' }).click();
  await expect(dialog).toBeHidden();
  const settled = page.getByRole('region', { name: '结算明细' });
  await expect(settled.getByLabel('计费口径')).toHaveText(NEW);
  await expect(settled.getByLabel('口径判断依据')).toHaveText('按出园日 2027年3月1日 判断');
  await expect(potTable(settled).getByRole('row', { name: /盆 1/ })).toContainText('大盆 ×1.5');
  await expect(potTable(settled).getByRole('row', { name: /盆 2/ }).getByRole('cell').nth(3)).toHaveText('—');
  // 9 个养护日：35 厘米 9 × 6 = 54，34.9 厘米 9 × 4 = 36
  await expect(settled.getByLabel('整单合计')).toHaveText('90.0 元');
});

test('003 AC2 新口径：约定取回 6 月 10 日、6 月 20 日出园，6月16日至6月20日 5 天“加价 ×2”；有暂停时代管起始日推后', async ({ page, context }) => {
  const c = code('2');
  const plain = await createOrder(c, { orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-06-10' }, '2027-06-01');
  const paused = await createOrder(c, { orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-06-10' }, '2027-06-01');
  await seed('front', '2027-06-05', (api) => api.post(`/api/orders/${paused}/pauses`, { start: '2027-06-12', end: '2027-06-13' }));
  await checkoutVia('front', '2027-06-20', plain);
  await checkoutVia('front', '2027-06-20', paused);
  await setNow(context, page, at('2027-06-20'), 'front');
  await page.goto(`/orders/${plain}`);
  const sur = detailTable(page).getByRole('row', { name: /加价 ×2/ });
  await expect(sur).toHaveCount(1);
  await expect(sur).toContainText('2027年6月16日至6月20日');
  await expect(sur.getByRole('cell').nth(2)).toHaveText('5');
  await expect(detailTable(page).getByRole('row', { name: /2027年6月10日至6月15日/ })).toContainText('原价');
  await page.goto(`/orders/${paused}`);
  await expect(detailTable(page).getByRole('row', { name: /加价 ×2/ })).toContainText('2027年6月18日至6月20日');
});

test('003 AC3 今天 3 月 16 日、约定取回 3 月 10 日：列表与详情为“代管”，代管第 1 天，代管 3 月 16 日起，最早可转待处置 4 月 15 日', async ({ page, context }) => {
  const id = await createOrder(code('3'), { orderedOn: '2027-03-01', checkIn: '2027-03-01', pickupDate: '2027-03-10' }, '2027-03-01');
  await setNow(context, page, at('2027-03-16'), 'front');
  await page.goto(`/orders?q=${id}`);
  await expect(listRows(page)).toHaveCount(1);
  await expect(listRows(page).first()).toContainText('代管');
  await expect(listRows(page).first()).toContainText('代管第 1 天');
  await page.goto(`/orders/${id}`);
  await expect(page.getByLabel('状态')).toHaveText('代管');
  const basic = page.getByRole('region', { name: '基本信息' });
  await expect(basic).toContainText('2027年3月16日 起');
  await expect(basic).toContainText('约定取回日后第 6 个养护日');
  await expect(basic).toContainText('2027年4月15日');
  await expect(page.getByLabel('代管起始日口径说明')).toContainText('约定取回日后第 6 个养护日');
});

test('003 AC4 今天 3 月 1 日点“代管”“待处置”标签：每行状态与标签一致，含按新口径刚转为代管的单，张数相等', async ({ page, context }) => {
  const c = code('4');
  const fresh = await createOrder(c, feb({ pickupDate: '2027-02-22' }), '2027-02-01'); // AC-106：3 月 1 日按新口径刚转为代管
  const long = await createOrder(c, feb({ pickupDate: '2027-02-05' }), '2027-02-01');
  await createOrder(c, feb({ pickupDate: '2027-02-27' }), '2027-02-01'); // 待取
  const pend = await createOrder(c, {}, '2026-12-01');
  await addNotices(pend, ['2026-12-10', '2026-12-15']);
  await seed('sup', '2027-01-17', (api) => api.post(`/api/orders/${pend}/transfer`));
  await setNow(context, page, at('2027-03-01'), 'front');
  await page.goto(`/orders?q=${nurseryFor(c)}`);
  await page.getByRole('tab', { name: '代管 2' }).click();
  await expect(page.getByRole('tab', { name: '代管 2' })).toHaveAttribute('aria-selected', 'true');
  await expect(listRows(page)).toHaveCount(2);
  for (const id of [fresh, long]) await expect(page.getByRole('link', { name: `查看 ${id}` })).toBeVisible();
  for (const row of await listRows(page).all()) await expect(row).toContainText('代管');
  await expect(page.getByText('共 2 张')).toBeVisible();
  await page.getByRole('tab', { name: '待处置 1' }).click();
  await expect(listRows(page)).toHaveCount(1);
  await expect(page.getByRole('link', { name: `查看 ${pend}` })).toBeVisible();
  await expect(page.getByText('共 1 张')).toBeVisible();
  await page.goto(`/orders/${fresh}`);
  await expect(page.getByLabel('状态')).toHaveText('代管');
});

test('003 AC5 普通出园、续寄链合并、作废对话框原单预览与作废后原单详情都标“计费口径”与判断依据', async ({ page, context }) => {
  const c = code('5');
  // 普通出园：对话框预览与保存后
  const single = await createOrder(c, feb({ pickupDate: '2027-02-20' }), '2027-02-01');
  await setNow(context, page, at('2027-03-05'), 'front');
  await page.goto(`/orders/${single}`);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '登记出园' });
  await expect(dialog.getByLabel('计费口径')).toHaveText(NEW);
  await expect(dialog.getByLabel('口径判断依据')).toHaveText('按出园日 2027年3月5日 判断');
  await dialog.getByRole('button', { name: '确认出园' }).click();
  await expect(page.getByRole('status').first()).toContainText(`按${NEW}计算`);
  const settled = page.getByRole('region', { name: '结算明细' });
  await expect(settled.getByLabel('计费口径')).toHaveText(NEW);
  await expect(settled.getByLabel('口径判断依据')).toHaveText('按出园日 2027年3月5日 判断');
  // 续寄链合并结算
  const a = await createOrder(c, feb({ pickupDate: '2027-02-10' }), '2027-02-01');
  const b = await renewVia('2027-02-20', a, '2027-03-20');
  await checkoutVia('front', '2027-03-05', b);
  await page.goto(`/orders/${b}`);
  await expect(settled.getByLabel('计费口径')).toHaveText(NEW);
  await expect(settled.getByLabel('口径判断依据')).toHaveText('按链尾出园日 2027年3月5日 判断，整条续寄链同一口径');
  // 作废续寄单：原单按续寄日（3 月 2 日，新口径）
  const x = await createOrder(c, feb({ pickupDate: '2027-02-10' }), '2027-02-01');
  const y = await renewVia('2027-03-02', x, '2027-03-30');
  await setNow(context, page, at('2027-03-05'), 'sup');
  await page.goto(`/orders/${y}`);
  await page.getByRole('button', { name: '作废' }).click();
  const vd = page.getByRole('dialog', { name: '作废寄养单' });
  await expect(vd.getByLabel('计费口径')).toHaveText(NEW);
  await expect(vd.getByLabel('口径判断依据')).toHaveText('按续寄日 2027年3月2日 判断');
  await vd.getByLabel('作废原因（必填）').fill('客户改为直接出园');
  await vd.getByRole('button', { name: '确认作废' }).click();
  await expect(vd).toBeHidden();
  await page.goto(`/orders/${x}`);
  await expect(settled.getByLabel('计费口径')).toHaveText(NEW);
  await expect(settled.getByLabel('口径判断依据')).toHaveText('按续寄日 2027年3月2日 判断');
});

test('003 AC6 上线前已出园结算的单子：金额按原口径不变，标原口径并注明上线前已结算，盆栽一节按原口径', async ({ page, context }) => {
  const c = code('6');
  const id = await createLegacySettledOrder(c, '01', { pots: [pot(37), pot(40)] }, '2026-12-28');
  await setNow(context, page, at('2027-03-10'), 'front');
  await page.goto(`/orders/${id}`);
  const settled = page.getByRole('region', { name: '结算明细' });
  await expect(settled.getByLabel('计费口径')).toHaveText(ORIGINAL);
  await expect(settled.getByLabel('口径判断依据')).toHaveText('按出园日 2026年12月28日 判断；本次调整上线前已结算，金额不变');
  // 手算（原口径）：12 月 2～17 日原价 16 天，12 月 18～28 日代管 11 天；37 厘米 16×4 + 11×8 = 152，40 厘米 16×6 + 11×12 = 228
  await expect(potTable(settled).getByRole('row', { name: /盆 1/ }).getByRole('cell').nth(6)).toHaveText('152');
  await expect(potTable(settled).getByRole('row', { name: /盆 2/ }).getByRole('cell').nth(6)).toHaveText('228');
  await expect(settled.getByLabel('整单合计')).toHaveText('380.0 元');
  await expect(detailTable(settled).getByRole('row', { name: /加价 ×2/ })).toContainText('2026年12月18日至12月28日');
  const note = page.getByLabel('盆栽口径说明');
  await expect(note).toContainText('按这张单结算时的');
  await expect(note.getByLabel('计费口径')).toHaveText(ORIGINAL);
  await expect(note).toContainText('盆径 40 厘米及以上为大盆');
  const pots = page.getByRole('table', { name: '盆栽' });
  await expect(pots.getByRole('row', { name: /盆 1/ }).getByRole('cell').nth(3)).toHaveText('—');
  await expect(pots.getByRole('row', { name: /盆 2/ }).getByRole('cell').nth(3)).toHaveText('大盆，按 1.5 倍');
});

test('003 AC7 今天 2 月 26 日：未出园单状态与出园预览按原口径；约定取回 2 月 20 日、3 月 5 日出园的单 2月26日起加价', async ({ page, context }) => {
  const c = code('7');
  const open = await createOrder(c, { orderedOn: '2027-02-10', checkIn: '2027-02-10', pickupDate: '2027-02-20', pots: [pot(37)] }, '2027-02-10');
  const out = await createOrder(c, { orderedOn: '2027-02-10', checkIn: '2027-02-10', pickupDate: '2027-02-20', pots: [pot(37)] }, '2027-02-10');
  await setNow(context, page, at('2027-02-26'), 'front');
  await page.goto(`/orders/${open}`);
  await expect(page.getByLabel('状态')).toHaveText('待取');
  await expect(page.getByRole('region', { name: '基本信息' })).toContainText('2027年2月28日 起');
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '登记出园' });
  await expect(dialog.getByLabel('计费口径')).toHaveText(ORIGINAL);
  // 2 月 11～26 日 16 个养护日 × 4 元，没有加价
  await expect(dialog.getByLabel('整单合计')).toHaveText('64.0 元');
  await dialog.getByRole('button', { name: '取消' }).click();

  await checkoutVia('front', '2027-03-05', out);
  await setNow(context, page, at('2027-03-05'), 'front');
  await page.goto(`/orders/${out}`);
  const settled = page.getByRole('region', { name: '结算明细' });
  await expect(detailTable(settled).getByRole('row', { name: /加价 ×2/ })).toContainText('2027年2月26日至3月5日');
  await expect(potTable(settled).getByRole('row', { name: /盆 1/ })).toContainText('大盆 ×1.5');
  // 原价 15 天 × 6 = 90，加价 8 天 × 12 = 96
  await expect(settled.getByLabel('整单合计')).toHaveText('186.0 元');
});

test('003 AC8 新建页与详情页的大盆提示按今天的口径：2 月 26 日 37 厘米为提前提示、40 为大盆；3 月 1 日 35 厘米为大盆', async ({ page, context }) => {
  const c = code('8');
  await setNow(context, page, at('2027-02-26'), 'front');
  await page.goto('/orders/new');
  await expect(page.getByLabel('大盆说明')).toContainText('盆径 40 厘米及以上（含 40 厘米整），日单价按 1.5 倍计。2027年3月1日起改为 35 厘米及以上。');
  await expect(page.getByLabel('大盆说明').getByLabel('计费口径')).toHaveText(ORIGINAL);
  const dia = page.getByLabel('第 1 盆盆径（厘米）');
  await dia.fill('37');
  await expect(page.getByText('2027年3月1日（含）以后出园按大盆计')).toBeVisible();
  await expect(page.getByText('大盆，日单价按 1.5 倍计')).toHaveCount(0);
  await dia.fill('40');
  await expect(page.getByText('大盆，日单价按 1.5 倍计')).toBeVisible();
  await expect(page.getByText('2027年3月1日（含）以后出园按大盆计')).toHaveCount(0);

  await setNow(context, page, at('2027-03-01'), 'front');
  await page.goto('/orders/new');
  await expect(page.getByLabel('大盆说明')).toContainText('盆径 35 厘米及以上（含 35 厘米整），日单价按 1.5 倍计。');
  await expect(page.getByLabel('大盆说明')).not.toContainText('改为');
  await page.getByLabel('第 1 盆盆径（厘米）').fill('35');
  await expect(page.getByText('大盆，日单价按 1.5 倍计')).toBeVisible();

  const id = await createOrder(c, feb({ pickupDate: '2027-03-20', pots: [pot(37)] }), '2027-02-01');
  const pots = page.getByRole('table', { name: '盆栽' });
  await setNow(context, page, at('2027-02-26'), 'front');
  await page.goto(`/orders/${id}`);
  await expect(pots.getByRole('row', { name: /盆 1/ }).getByRole('cell').nth(3)).toHaveText('—2027年3月1日（含）以后出园按大盆计');
  await expect(pots.getByRole('row', { name: /盆 1/ }).getByRole('cell').nth(4)).toHaveText('4');
  await expect(page.getByLabel('盆栽口径说明')).toContainText('按今天适用的');
  await setNow(context, page, at('2027-03-01'), 'front');
  await page.goto(`/orders/${id}`);
  await expect(pots.getByRole('row', { name: /盆 1/ }).getByRole('cell').nth(3)).toHaveText('大盆，按 1.5 倍');
  await expect(pots.getByRole('row', { name: /盆 1/ }).getByRole('cell').nth(4)).toHaveText('6');
  await expect(page.getByLabel('盆栽口径说明').getByLabel('计费口径')).toHaveText(NEW);
});

test('003 AC9 今天 3 月 2 日：补登 2 月 27 日出园时提醒、可确认并标原口径；3 月 1 日不提醒、标新口径；续寄日 2 月 20 日的续寄单作废按原口径', async ({ page, context }) => {
  const c = code('9');
  const early = await createOrder(c, { orderedOn: '2027-02-20', checkIn: '2027-02-20', pickupDate: '2027-03-10', pots: [pot(37)] }, '2027-02-20');
  const late = await createOrder(c, { orderedOn: '2027-02-20', checkIn: '2027-02-20', pickupDate: '2027-03-10', pots: [pot(37)] }, '2027-02-20');
  await setNow(context, page, at('2027-03-02'), 'front');
  await page.goto(`/orders/${early}`);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '登记出园' });
  await expect(dialog).toContainText('计费口径按所填的出园日判断：出园日在 2027年9月1日（含）以后按第 3 版口径，2027年3月1日（含）～8月31日按第 2 版口径，更早的按原口径。');
  await dialog.getByLabel('出园日').fill('2027-02-27');
  await expect(dialog.getByRole('status')).toHaveText('所选出园日早于 2027年3月1日，整单按原口径计算');
  await expect(dialog.getByLabel('计费口径')).toHaveText(ORIGINAL);
  await expect(dialog.getByRole('button', { name: '确认出园' })).toBeEnabled();
  await dialog.getByRole('button', { name: '确认出园' }).click();
  await expect(dialog).toBeHidden();
  const settled = page.getByRole('region', { name: '结算明细' });
  await expect(settled.getByLabel('计费口径')).toHaveText(ORIGINAL);
  await expect(settled.getByLabel('口径判断依据')).toHaveText('按出园日 2027年2月27日 判断');
  await expect(potTable(settled).getByRole('row', { name: /盆 1/ }).getByRole('cell').nth(3)).toHaveText('—');

  await page.goto(`/orders/${late}`);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  await dialog.getByLabel('出园日').fill('2027-03-01');
  await expect(dialog.getByLabel('计费口径')).toHaveText(NEW);
  await expect(dialog.getByText('所选出园日早于')).toHaveCount(0);
  await dialog.getByRole('button', { name: '确认出园' }).click();
  await expect(settled.getByLabel('计费口径')).toHaveText(NEW);

  const a = await createOrder(c, feb({ pickupDate: '2027-02-10', pots: [pot(37)] }), '2027-02-01');
  const b = await renewVia('2027-02-20', a, '2027-03-20');
  await setNow(context, page, at('2027-03-05'), 'sup');
  await page.goto(`/orders/${b}`);
  await page.getByRole('button', { name: '作废' }).click();
  const vd = page.getByRole('dialog', { name: '作废寄养单' });
  await expect(vd.getByLabel('计费口径')).toHaveText(ORIGINAL);
  await expect(vd.getByLabel('口径判断依据')).toHaveText('按续寄日 2027年2月20日 判断');
  const total = await vd.getByLabel('整单合计').textContent();
  await vd.getByLabel('作废原因（必填）').fill('续寄登记错了');
  await vd.getByRole('button', { name: '确认作废' }).click();
  await expect(vd).toBeHidden();
  await page.goto(`/orders/${a}`);
  await expect(settled.getByLabel('计费口径')).toHaveText(ORIGINAL);
  await expect(settled.getByLabel('口径判断依据')).toHaveText('按续寄日 2027年2月20日 判断');
  await expect(settled.getByLabel('整单合计')).toHaveText(total);
});

test('003 AC-101 今天 2 月 26 日的提前提示日期与 3 月 1 日后显示的代管起始日、最早可转待处置日相同', async ({ page, context }) => {
  const id = await createOrder(code('101'), feb({ pickupDate: '2027-02-22' }), '2027-02-01');
  await seed('front', '2027-02-20', (api) => api.post(`/api/orders/${id}/pauses`, { start: '2027-02-24', end: '2027-02-25' }));
  await setNow(context, page, at('2027-02-26'), 'front');
  await page.goto(`/orders/${id}`);
  await expect(page.getByLabel('状态')).toHaveText('待取');
  await expect(page.getByRole('note', { name: '第 2 版口径提前提示' })).toHaveText(
    '2027年3月1日（含）以后出园时按第 2 版口径：代管从 2027年3月2日 起，最早 2027年4月1日 可转待处置；现在的状态与金额仍按原口径。');
  await setNow(context, page, at('2027-03-01'), 'front');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('note', { name: '第 2 版口径提前提示' })).toHaveCount(0);
  const basic = page.getByRole('region', { name: '基本信息' });
  await expect(basic).toContainText('2027年3月2日 起');
  await expect(basic).toContainText('原为 2027年2月28日，因参展暂停推后 2 天');
  await expect(basic).toContainText('2027年4月1日');
});

test('003 AC-103 原单 2 月 20 日续寄、链尾 3 月 5 日出园：标新口径、按链尾出园日判断，原单段 37 厘米按大盆', async ({ page, context }) => {
  const c = code('103');
  const a = await createOrder(c, feb({ pickupDate: '2027-02-10', pots: [pot(37)] }), '2027-02-01');
  const b = await renewVia('2027-02-20', a, '2027-03-20');
  await checkoutVia('front', '2027-03-05', b);
  await setNow(context, page, at('2027-03-05'), 'front');
  await page.goto(`/orders/${b}`);
  const settled = page.getByRole('region', { name: '结算明细' });
  await expect(settled.getByLabel('计费口径')).toHaveText(NEW);
  await expect(settled.getByLabel('口径判断依据')).toHaveText('按链尾出园日 2027年3月5日 判断，整条续寄链同一口径');
  await expect(potTable(settled).getByRole('row', { name: /盆 1/ })).toContainText('大盆 ×1.5');
  // 原单段：约定取回 2 月 10 日之后第 6 个养护日（2 月 16 日）起加价
  await expect(detailTable(settled).getByRole('row', { name: /加价 ×2/ }).first()).toContainText('2027年2月16日至2月20日');
  await page.goto(`/orders/${a}`);
  await expect(page.getByRole('region', { name: '结算' })).toContainText(`已在 ${b} 出园时合并结算`);
});

test('003 AC-105、AC-107 2 月转入的待处置单 3 月后仍在“待处置”下；约定取回 3 月 1 日的代管单 4 月 5 日被拒、显示最早 4 月 6 日，4 月 6 日转入成功', async ({ page, context }) => {
  const c = code('105');
  const pend = await createOrder(c, {}, '2026-12-01');
  await addNotices(pend, ['2026-12-10', '2026-12-15']);
  await seed('sup', '2027-02-25', (api) => api.post(`/api/orders/${pend}/transfer`));
  const id = await createOrder(c, { orderedOn: '2027-02-20', checkIn: '2027-02-20', pickupDate: '2027-03-01' }, '2027-02-20');
  await addNotices(id, ['2027-03-01', '2027-03-10']);
  await setNow(context, page, at('2027-03-05'), 'front');
  await page.goto(`/orders?q=${nurseryFor(c)}&status=pending_disposal`);
  await expect(listRows(page)).toHaveCount(1);
  await expect(page.getByRole('link', { name: `查看 ${pend}` })).toBeVisible();

  await setNow(context, page, at('2027-04-05'), 'sup');
  await page.goto(`/orders/${id}`);
  const region = page.getByRole('region', { name: '转待处置' });
  await expect(region).toContainText('最早 2027年4月6日 可以转');
  await region.getByRole('button', { name: '转为待处置' }).click();
  const refused = region.getByRole('alert');
  await expect(refused).toContainText('没有转：条件还不满足，单子保持“代管”。');
  await expect(refused).toContainText('还差 1 天，最早 2027年4月6日 可以转');
  await expect(page.getByLabel('状态')).toHaveText('代管');
  await setNow(context, page, at('2027-04-06'), 'sup');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '转为待处置' }).click();
  await page.getByRole('dialog', { name: '确认转为待处置' }).getByRole('button', { name: '确认转入' }).click();
  await expect(page.getByLabel('状态')).toHaveText('待处置');
});

test('003 AC-104 页面上没有选择或切换口径的控件', async ({ page, context }) => {
  const id = await createOrder(code('104'), feb({ pickupDate: '2027-02-20' }), '2027-02-01');
  await setNow(context, page, at('2027-03-02'), 'front');
  const noSwitch = async (scope) => {
    for (const role of ['combobox', 'listbox', 'radio', 'checkbox', 'switch']) await expect(scope.getByRole(role, { name: /口径/ })).toHaveCount(0);
    await expect(scope.getByRole('button', { name: /口径/ })).toHaveCount(0);
  };
  await page.goto('/orders');
  await noSwitch(page);
  await page.goto('/orders/new');
  await noSwitch(page);
  await page.goto(`/orders/${id}`);
  await noSwitch(page);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '登记出园' }).getByLabel('计费口径')).toBeVisible();
  await noSwitch(page.getByRole('dialog', { name: '登记出园' }));
});

test('003 LF-007 已出园、已续寄的单子基本信息不显示待取、代管起始日与最早可转待处置；还没出园的照常显示', async ({ page, context }) => {
  const c = code('L7');
  const outNew = await createOrder(c, feb({ pickupDate: '2027-02-10' }), '2027-02-01');
  const outOld = await createOrder(c, feb({ pickupDate: '2027-02-10' }), '2027-02-01');
  const renewed = await createOrder(c, feb({ pickupDate: '2027-02-10' }), '2027-02-01');
  const open = await createOrder(c, feb({ pickupDate: '2027-02-10' }), '2027-02-01');
  await checkoutVia('front', '2027-03-01', outNew);
  await checkoutVia('front', '2027-02-27', outOld);
  await renewVia('2027-02-20', renewed, '2027-03-20');
  await setNow(context, page, at('2027-03-02'), 'front');
  for (const id of [outNew, outOld, renewed]) {
    await page.goto(`/orders/${id}`);
    const basic = page.getByRole('region', { name: '基本信息' });
    await expect(basic).toContainText('约定取回日');
    await expect(basic).not.toContainText('2027年2月10日 起');
    await expect(basic).not.toContainText('养护日');
    await expect(basic).not.toContainText('最早可转待处置');
  }
  await page.goto(`/orders/${open}`);
  const basic = page.getByRole('region', { name: '基本信息' });
  await expect(basic).toContainText('2027年2月10日 起');
  await expect(basic).toContainText('约定取回日后第 6 个养护日');
  await expect(basic).toContainText('最早可转待处置');
});

test('003 LF-008 还没出园的单子结算一节有“登记出园并预览结算”，点后打开登记出园对话框；已出园的没有', async ({ page, context }) => {
  const c = code('L8');
  const open = await createOrder(c, feb({ pickupDate: '2027-02-20' }), '2027-02-01');
  const out = await createOrder(c, feb({ pickupDate: '2027-02-20' }), '2027-02-01');
  await checkoutVia('front', '2027-03-01', out);
  await setNow(context, page, at('2027-03-02'), 'front');
  await page.goto(`/orders/${open}`);
  const section = page.getByRole('region', { name: '结算', exact: true });
  await expect(section).toContainText('登记出园时按出园日适用的口径结算：出园日在 2027年9月1日（含）以后按第 3 版口径，2027年3月1日（含）～8月31日按第 2 版口径，更早的按原口径。');
  await section.getByRole('button', { name: '登记出园并预览结算' }).click();
  const dialog = page.getByRole('dialog', { name: '登记出园' });
  await expect(dialog.getByLabel('计费口径')).toHaveText(NEW);
  await page.goto(`/orders/${out}`);
  await expect(page.getByRole('button', { name: '登记出园并预览结算' })).toHaveCount(0);
});
