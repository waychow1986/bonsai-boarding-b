// 参展暂停（002 编码计划 7.6：AC1～AC8、AC-102、AC-103）
import { test, expect } from '@playwright/test';
import { addNotices, at, cleanup, createOrder, seed, setNow } from './support/env.mjs';

// 用例码：本文件的单子都建在本次运行专用的苗圃 nurseryFor(P) 下
const P = 'PZ';
test.afterAll(() => cleanup(P));

// 进园 2 月 1 日、约定取回日 3 月 1 日
const FEB = { orderedOn: '2026-02-01', checkIn: '2026-02-01', pickupDate: '2026-03-01' };
const createFeb = (code, over = {}) => createOrder(code, { ...FEB, ...over }, '2026-02-01');
const pauseVia = (id, today, start, end, who = 'front') => seed(who, today, async (api) => {
  const r = await api.post(`/api/orders/${encodeURIComponent(id)}/pauses`, { start, end });
  expect(r.status).toBe(201);
  return r.body;
});
const pauseRegion = (page) => page.getByRole('region', { name: '参展暂停' });
const records = (page) => page.getByRole('list', { name: '暂停记录' }).getByRole('listitem');

async function registerPause(page, start, end) {
  await pauseRegion(page).getByRole('button', { name: '＋ 登记参展暂停' }).click();
  const dialog = page.getByRole('dialog', { name: '登记参展暂停' });
  await dialog.getByLabel('开始日期').fill(start);
  await dialog.getByLabel('回园日期').fill(end);
  return dialog;
}

test('002 AC-1 登记参展暂停：保存后详情页显示开始日期、回园日期、登记人与登记日期', async ({ page, context }) => {
  const id = await createFeb(P);
  await setNow(context, page, at('2026-02-20'), 'front');
  await page.goto(`/orders/${id}`);
  const dialog = await registerPause(page, '2026-03-03', '2026-03-06');
  await expect(dialog).toContainText('共 4 天（首尾都算）');
  await dialog.getByRole('button', { name: '保存' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status')).toContainText('参展暂停已登记');
  const item = records(page).first();
  await expect(item).toContainText('2026年3月3日至3月6日');
  await expect(item).toContainText('未开始');
  await expect(item).toContainText('开始日期 2026年3月3日 · 回园日期 2026年3月6日');
  await expect(item).toContainText('核验前台 2026年2月20日 登记');
  await expect(item).toContainText('2026 年第 1 次');
});

test('002 AC-2 不受理的情形一次列出原因；恰好 14 天、同年第 2 次能保存；第 3 次与待处置不受理', async ({ page, context }) => {
  const id = await createFeb(P);
  await setNow(context, page, at('2026-02-10'), 'front');
  await page.goto(`/orders/${id}`);
  let dialog = await registerPause(page, '2026-01-31', '2026-03-04');
  await dialog.getByRole('button', { name: '保存' }).click();
  const alert = dialog.getByRole('alert');
  await expect(alert).toContainText('开始日期不能早于进园日（2026年2月1日）');
  await expect(alert).toContainText('从开始日到回园日共 33 天（首尾两天都算），单次暂停最多 14 天');
  await expect(dialog.getByLabel('开始日期')).toHaveClass(/invalid/);
  await dialog.getByLabel('开始日期').fill('2026-03-03');
  await dialog.getByLabel('回园日期').fill('2026-03-03');
  await dialog.getByRole('button', { name: '保存' }).click();
  await expect(alert).toContainText('回园日期必须晚于开始日期');
  // 恰好 14 天
  await dialog.getByLabel('回园日期').fill('2026-03-16');
  await dialog.getByRole('button', { name: '保存' }).click();
  await expect(dialog).toBeHidden();

  dialog = await registerPause(page, '2026-03-16', '2026-03-18');
  await dialog.getByRole('button', { name: '保存' }).click();
  await expect(dialog.getByRole('alert')).toContainText('与已登记的暂停（2026年3月3日至3月16日）日期重叠');
  // 首尾紧挨着，计第 2 次
  await dialog.getByLabel('开始日期').fill('2026-03-17');
  await dialog.getByRole('button', { name: '保存' }).click();
  await expect(dialog).toBeHidden();
  await expect(records(page)).toHaveCount(2);
  await expect(records(page).nth(1)).toContainText('2026 年第 2 次');

  dialog = await registerPause(page, '2026-05-01', '2026-05-02');
  await dialog.getByRole('button', { name: '保存' }).click();
  await expect(dialog.getByRole('alert')).toContainText('这张单 2026 年已暂停 2 次（2026年3月3日至3月16日；2026年3月17日至3月18日），同一自然年最多 2 次');
  await dialog.getByRole('button', { name: '取消' }).click();
  await expect(records(page)).toHaveCount(2);

  // 待处置：登记按钮不可用，写明原因
  const pend = await createOrder(P);
  await addNotices(pend, ['2026-12-10', '2026-12-15']);
  await seed('sup', '2027-01-17', (api) => api.post(`/api/orders/${pend}/transfer`));
  await setNow(context, page, at('2027-01-18'), 'front');
  await page.goto(`/orders/${pend}`);
  await expect(pauseRegion(page).getByRole('button', { name: '＋ 登记参展暂停' })).toBeDisabled();
  await expect(pauseRegion(page)).toContainText('该单当前状态是“待处置”，不能登记参展暂停（只受理在养、待取、代管的单子）');
});

test('002 AC-3 回园日当天主管能改回园日期并留痕，第二天不能再改；撤销的记录保留并标已撤销', async ({ page, context }) => {
  const id = await createFeb(P);
  await pauseVia(id, '2026-02-20', '2026-03-03', '2026-03-06');
  await setNow(context, page, at('2026-03-06'), 'sup');
  await page.goto(`/orders/${id}`);
  await records(page).first().getByRole('button', { name: '修改回园日期' }).click();
  const dialog = page.getByRole('dialog', { name: '修改回园日期' });
  await dialog.getByLabel('新的回园日期').fill('2026-03-08');
  await dialog.getByRole('button', { name: '保存' }).click();
  await expect(dialog).toBeHidden();
  await expect(records(page).first()).toContainText('2026年3月3日至3月8日');
  await expect(records(page).first()).toContainText('核验主管 2026年3月6日 把回园日期从 3月6日 改为 3月8日');
  await expect(page.getByRole('region', { name: '基本信息' })).toContainText('2026年3月15日 起');

  await setNow(context, page, at('2026-03-09'), 'front');
  await page.goto(`/orders/${id}`);
  await expect(records(page).first()).toContainText('已回园');
  await expect(records(page).first().getByRole('button', { name: '修改回园日期' })).toHaveCount(0);
  await expect(records(page).first()).toContainText('回园日期（2026年3月8日）已过，这次暂停不能再修改或撤销');

  // 回园日之前撤销（今天 3 月 9 日在暂停 3 月 8 日至 12 日期间）
  const other = await createFeb(P);
  await pauseVia(other, '2026-02-20', '2026-03-08', '2026-03-12');
  await page.goto(`/orders/${other}`);
  await expect(page.getByRole('region', { name: '基本信息' })).toContainText('原为 2026年3月9日，因参展暂停推后 5 天');
  await records(page).first().getByRole('button', { name: '撤销暂停' }).click();
  await page.getByRole('dialog', { name: '撤销参展暂停' }).getByRole('button', { name: '撤销暂停' }).click();
  await expect(records(page).first()).toContainText('已撤销');
  await expect(records(page).first()).toContainText('核验前台 2026年3月9日 撤销');
  await expect(page.getByRole('region', { name: '基本信息' })).toContainText('2026年3月9日 起');
  await expect(page.getByRole('region', { name: '基本信息' })).not.toContainText('因参展暂停推后');
});

test('002 AC-4 出园预览与登记出园：暂停期间单独成行、养护日与金额为 0，合计与手算一致；出园日落在暂停期间不能确认', async ({ page, context }) => {
  const id = await createFeb(P);
  await pauseVia(id, '2026-02-05', '2026-02-10', '2026-02-13');
  await setNow(context, page, at('2026-02-20'), 'front');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '登记出园' });
  await dialog.getByLabel('出园日').fill('2026-02-12');
  await expect(dialog).toContainText('出园日落在参展暂停期间（2026年2月10日至2月13日），请先撤销这次暂停或修改回园日期');
  await expect(dialog.getByRole('button', { name: '确认出园' })).toBeDisabled();
  await dialog.getByLabel('出园日').fill('2026-02-20');
  const pausedRow = dialog.getByRole('table', { name: '按日期的明细' }).getByRole('row').filter({ hasText: '参展暂停期间' });
  await expect(pausedRow).toContainText('2026年2月10日至2月13日');
  await expect(pausedRow.getByRole('cell').nth(4)).toHaveText('0');
  // 手算：19 天减暂停 4 天 = 15 个养护日 × 4 元 = 60
  await expect(dialog.getByLabel('整单合计')).toHaveText('60.0 元');
  await dialog.getByRole('button', { name: '确认出园' }).click();
  const settled = page.getByRole('region', { name: '结算明细' });
  await expect(settled.getByLabel('整单合计')).toHaveText('60.0 元');
  await expect(settled.getByLabel('已扣参展暂停')).toHaveText('已扣参展暂停 4 天');
  await expect(settled.getByRole('table', { name: '按日期的明细' }).getByRole('row').filter({ hasText: '参展暂停期间' })).toContainText('暂停 4 天');
});

test('002 AC-5 保底：5 个养护日中 3 个暂停，按 3 个计，补足 1 个按原价与大盆倍率', async ({ page, context }) => {
  const id = await createFeb(P, { pots: [{ diameterCm: 30, dailyPrice: 4 }, { diameterCm: 40, dailyPrice: 4 }] });
  await pauseVia(id, '2026-02-02', '2026-02-03', '2026-02-05');
  await setNow(context, page, at('2026-02-06'), 'front');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  await page.getByRole('dialog', { name: '登记出园' }).getByRole('button', { name: '确认出园' }).click();
  const settled = page.getByRole('region', { name: '结算明细' });
  const topUp = settled.getByRole('row').filter({ hasText: '保底补足' });
  await expect(topUp).toContainText('全单扣掉暂停日后只有 2 个养护日，按 3 个计');
  await expect(topUp.getByRole('cell').nth(4)).toHaveText('4');
  await expect(topUp.getByRole('cell').nth(5)).toHaveText('6');
  // 手算：盆 1 3 × 4 = 12，盆 2 3 × 6 = 18，共 30
  await expect(settled.getByLabel('整单合计')).toHaveText('30.0 元');
});

test('002 AC-6 约定取回日 3 月 1 日、暂停 3 月 3 日至 6 日：暂停期间仍为待取，代管起始日推后到 3 月 13 日', async ({ page, context }) => {
  const id = await createFeb(P);
  await pauseVia(id, '2026-02-20', '2026-03-03', '2026-03-06');
  await setNow(context, page, at('2026-03-04'), 'front');
  await page.goto(`/orders?q=${id}`);
  const row = page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr');
  await expect(row).toContainText('待取');
  await expect(row).toContainText('3月13日起代管（因参展暂停顺延）');
  await expect(row).toContainText('参展暂停中 · 3月6日回园');
  await page.goto(`/orders/${id}`);
  await expect(page.getByLabel('状态')).toHaveText('待取');
  const basic = page.getByRole('region', { name: '基本信息' });
  await expect(basic).toContainText('2026年3月13日 起');
  await expect(basic).toContainText('原为 2026年3月9日，因参展暂停推后 4 天');
  await expect(basic).toContainText('2026年4月12日');
  await expect(basic).toContainText('原为 2026年4月8日，因参展暂停推后 4 天');

  await setNow(context, page, at('2026-03-12'), 'front');
  await page.goto(`/orders/${id}`);
  await expect(page.getByLabel('状态')).toHaveText('待取');
  await setNow(context, page, at('2026-03-13'), 'sup');
  await page.goto(`/orders/${id}`);
  await expect(page.getByLabel('状态')).toHaveText('代管');
  await expect(page.getByRole('list', { name: '转待处置条件' })).toContainText('最早 2026年4月12日 可以转（参展暂停的日子不计，比不暂停时的 4月8日 推后 4 天）');
});

test('002 AC-7 暂停与代管、待处置重叠的日子不收费不加价，其余照加价，合计与手算一致', async ({ page, context }) => {
  const id = await createOrder(P);
  await pauseVia(id, '2026-12-19', '2026-12-20', '2026-12-23');
  await addNotices(id, ['2026-12-10', '2026-12-15']);
  await seed('sup', '2027-01-21', async (api) => expect((await api.post(`/api/orders/${id}/transfer`)).status).toBe(200));
  await setNow(context, page, at('2027-02-05'), 'front');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  await page.getByRole('dialog', { name: '登记出园' }).getByRole('button', { name: '确认出园' }).click();
  const table = page.getByRole('region', { name: '结算明细' }).getByRole('table', { name: '按日期的明细' });
  const paused = table.getByRole('row').filter({ hasText: '参展暂停期间' });
  await expect(paused).toHaveCount(1);
  await expect(paused).toContainText('代管');
  await expect(paused).not.toContainText('加价 ×2');
  await expect(table.getByRole('row').filter({ hasText: '2026年12月24日至2027年1月20日' })).toContainText('加价 ×2');
  // 手算：原价 16 天 × 4 = 64，加价 46 天 × 8 = 368，共 432
  await expect(page.getByLabel('整单合计')).toHaveText('432.0 元');
});

test('002 AC-8 续寄链两段各有暂停：合并结算扣掉暂停日，段标题写明本单暂停', async ({ page, context }) => {
  const a = await createFeb(P, { pickupDate: '2026-02-10' });
  await pauseVia(a, '2026-02-04', '2026-02-05', '2026-02-07');
  const b = await seed('front', '2026-02-20', async (api) => (await api.post(`/api/orders/${a}/renewals`, { renewDate: '2026-02-20', pickupDate: '2026-03-10' })).body.id);
  await pauseVia(b, '2026-02-24', '2026-02-25', '2026-02-26');
  await setNow(context, page, at('2026-03-01'), 'front');
  await page.goto(`/orders/${b}`);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  await page.getByRole('dialog', { name: '登记出园' }).getByRole('button', { name: '确认出园' }).click();
  const table = page.getByRole('region', { name: '结算明细' }).getByRole('table', { name: '按日期的明细' });
  await expect(table.getByRole('row', { name: new RegExp(`^原单 ${a}`) })).toContainText('16 个养护日；本单参展暂停 2026年2月5日至2月7日');
  await expect(table.getByRole('row', { name: new RegExp(`^续寄单 ${b}`) })).toContainText('7 个养护日；本单参展暂停 2026年2月25日至2月26日');
  await expect(page.getByLabel('已扣参展暂停')).toHaveText('已扣参展暂停 5 天');
  await expect(page.getByLabel('整单合计')).toHaveText('104.0 元');
  // 续寄链一节：各单节点写明暂停次数，节下说明各单的暂停都扣掉（按原型）
  const chain = page.getByRole('region', { name: '续寄链' });
  await expect(chain.getByRole('link', { name: new RegExp(`^${a}`) })).toContainText('2026年2月1日 进园，2026年2月20日 续寄，暂停 1 次');
  await expect(chain.getByRole('link', { name: new RegExp(`^${b}`) })).toContainText('2026年2月20日 进园，2026年3月1日 出园，暂停 1 次');
  await expect(chain).toContainText('整条链在最后一张单出园时合并结算，各单登记的参展暂停都扣掉。');
});

test('002 AC-102 暂停期间能记通知（标“暂停期间”并计入次数）、主管能转待处置', async ({ page, context }) => {
  const id = await createOrder(P);
  await pauseVia(id, '2027-01-19', '2027-01-20', '2027-01-25');
  await addNotices(id, ['2026-12-10']);
  await setNow(context, page, at('2027-01-21'), 'sup');
  await page.goto(`/orders/${id}`);
  await expect(page.getByText('参展暂停中 · 1月25日回园')).toBeVisible();
  await page.getByRole('button', { name: '记录通知' }).click();
  await page.getByRole('dialog', { name: '记录通知' }).getByRole('button', { name: '保存通知' }).click();
  await expect(page.getByRole('list', { name: '通知记录' }).getByRole('listitem').nth(1)).toContainText('暂停期间');
  await expect(page.getByRole('list', { name: '转待处置条件' })).toContainText('有效通知 2 次');
  await page.getByRole('button', { name: '转为待处置' }).click();
  await page.getByRole('dialog', { name: '确认转为待处置' }).getByRole('button', { name: '确认转入' }).click();
  await expect(page.getByLabel('状态')).toHaveText('待处置');
});

test('002 AC-103 续寄日落在暂停期间时不能续寄并说明原因', async ({ page, context }) => {
  const id = await createFeb(P, { pickupDate: '2026-02-10' });
  await pauseVia(id, '2026-02-11', '2026-02-15', '2026-02-17');
  await setNow(context, page, at('2026-02-20'), 'front');
  await page.goto(`/orders/${id}`);
  // 约定取回日后的暂停让代管起始日推后到 2 月 21 日，今天仍为待取
  await expect(page.getByLabel('状态')).toHaveText('待取');
  await page.getByRole('button', { name: '续寄' }).click();
  const dialog = page.getByRole('dialog', { name: '续寄' });
  await dialog.getByLabel('续寄日').fill('2026-02-16');
  await dialog.getByLabel('新的约定取回日').fill('2026-03-01');
  await dialog.getByRole('button', { name: '确认续寄' }).click();
  await expect(dialog).toContainText('续寄日落在参展暂停期间（2026年2月15日至2月17日），请先撤销这次暂停或修改回园日期');
  await dialog.getByRole('button', { name: '取消' }).click();
  await expect(page.getByRole('link', { name: /续寄到/ })).toHaveCount(0);
});
