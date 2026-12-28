import { test, expect } from '@playwright/test';
import { at, cleanup, createOrder, prefixFor, seed, setNow } from './support/env.mjs';

const P = prefixFor('BL');
test.afterAll(() => cleanup(P));

const detailTable = (page) => page.getByRole('table', { name: '按日期的明细' });
const potTable = (page) => page.getByRole('table', { name: '每盆小计' });

test('AC1 登记出园：预览后确认，明细 3 个养护日、13.5 元，合计 13.5 元；AC-115 出园后没有出园、续寄按钮', async ({ page, context }) => {
  const id = `${P}1`;
  await createOrder(id, { pots: [{ diameterCm: 30, dailyPrice: 4.5 }] });
  await setNow(context, page, at('2026-12-04'), 'front');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '登记出园' }).click();
  const dialog = page.getByRole('dialog', { name: '登记出园' });
  await expect(dialog.getByLabel('出园日')).toHaveValue('2026-12-04');
  await expect(dialog.getByLabel('整单合计')).toHaveText('13.5 元');
  await dialog.getByRole('button', { name: '确认出园' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByLabel('状态')).toHaveText('已结束');
  const row = potTable(page).getByRole('row', { name: /盆 1/ });
  await expect(row).toContainText('30 厘米');
  await expect(row.getByRole('cell').nth(4)).toHaveText('3');
  await expect(row.getByRole('cell').nth(6)).toHaveText('13.5');
  await expect(page.getByLabel('整单合计')).toHaveText('13.5 元');
  await expect(page.getByRole('button', { name: '登记出园' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '续寄' })).toHaveCount(0);
});

test('AC2 大盆倍率：40 厘米 67.5，39 厘米 45，合计 112.5', async ({ page, context }) => {
  const id = `${P}2`;
  await createOrder(id, { pickupDate: '2026-12-15', pots: [{ diameterCm: 40, dailyPrice: 4.5 }, { diameterCm: 39, dailyPrice: 4.5 }] });
  await seed('front', '2026-12-11', (api) => api.post(`/api/orders/${id}/checkout`, { date: '2026-12-11' }));
  await setNow(context, page, at('2026-12-11'), 'front');
  await page.goto(`/orders/${id}`);
  await expect(potTable(page).getByRole('row', { name: /盆 1/ })).toContainText('大盆 ×1.5');
  await expect(potTable(page).getByRole('row', { name: /盆 1/ }).getByRole('cell').nth(6)).toHaveText('67.5');
  await expect(potTable(page).getByRole('row', { name: /盆 2/ }).getByRole('cell').nth(6)).toHaveText('45');
  await expect(page.getByLabel('整单合计')).toHaveText('112.5 元');
});

test('AC3 保底：1 个养护日按 3 个计，“保底补足”行 2 天，合计 27.0 元', async ({ page, context }) => {
  const id = `${P}3`;
  await createOrder(id, { pickupDate: '2026-12-05', pots: [{ diameterCm: 30, dailyPrice: 4.5 }, { diameterCm: 40, dailyPrice: 3 }] });
  await seed('front', '2026-12-02', (api) => api.post(`/api/orders/${id}/checkout`, { date: '2026-12-02' }));
  await setNow(context, page, at('2026-12-02'), 'front');
  await page.goto(`/orders/${id}`);
  const fill = detailTable(page).getByRole('row', { name: /保底补足/ });
  await expect(fill.getByRole('cell').nth(2)).toHaveText('2');
  await expect(fill).toContainText('原价（不翻倍）');
  await expect(fill).not.toContainText('加价');
  await expect(potTable(page).getByRole('row', { name: /盆 1/ }).getByRole('cell').nth(6)).toHaveText('13.5');
  await expect(potTable(page).getByRole('row', { name: /盆 2/ }).getByRole('cell').nth(6)).toHaveText('13.5');
  await expect(page.getByLabel('整单合计')).toHaveText('27.0 元');
});

test('AC4 取整：逐盆相加 12.45 元，合计 12.5 元', async ({ page, context }) => {
  const id = `${P}4`;
  await createOrder(id, { pickupDate: '2026-12-08', pots: [{ diameterCm: 30, dailyPrice: 4.15 }] });
  await seed('front', '2026-12-04', (api) => api.post(`/api/orders/${id}/checkout`, { date: '2026-12-04' }));
  await setNow(context, page, at('2026-12-04'), 'front');
  await page.goto(`/orders/${id}`);
  await expect(page.getByLabel('整单合计')).toHaveText('12.5 元');
  await expect(page.getByLabel('逐盆相加')).toHaveText('逐盆相加 12.45 元');
});

test('AC5 代管加价：12 月 18 日至 20 日标“加价 ×2”，合计 88.0 元', async ({ page, context }) => {
  const id = `${P}5`;
  await createOrder(id);
  await seed('front', '2026-12-20', (api) => api.post(`/api/orders/${id}/checkout`, { date: '2026-12-20' }));
  await setNow(context, page, at('2026-12-20'), 'front');
  await page.goto(`/orders/${id}`);
  const sur = detailTable(page).getByRole('row', { name: /加价 ×2/ });
  await expect(sur).toHaveCount(1);
  await expect(sur).toContainText('2026年12月18日至12月20日');
  await expect(sur).toContainText('代管');
  await expect(sur.getByRole('cell').nth(2)).toHaveText('3');
  await expect(sur.getByRole('cell').nth(4)).toHaveText('24');
  await expect(page.getByLabel('整单合计')).toHaveText('88.0 元');
});

test('AC-116 预览：填出园日即显示明细；取消后状态不变', async ({ page, context }) => {
  const id = `${P}6`;
  await createOrder(id);
  await setNow(context, page, at('2026-12-20'), 'front');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '登记出园' }).click();
  const dialog = page.getByRole('dialog', { name: '登记出园' });
  await dialog.getByLabel('出园日').fill('2026-12-04');
  await expect(dialog.getByLabel('整单合计')).toHaveText('12.0 元');
  await dialog.getByLabel('出园日').fill('2026-12-20');
  await expect(dialog.getByLabel('整单合计')).toHaveText('88.0 元');
  await dialog.getByRole('button', { name: '取消' }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByLabel('状态')).toHaveText('代管');
});
