// 转苗圃（002 编码计划 7.6：AC14、AC-104）
import { test, expect } from '@playwright/test';
import { at, cleanup, createLegacyOrder, createOrder, nurseryFor, prefixFor, seed, setNow } from './support/env.mjs';

// 用例码：本文件的单子都建在本次运行专用的苗圃 nurseryFor('MV…') 下
const P = 'MV';
test.afterAll(() => cleanup(P));

const rows = (page) => page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr');

test('002 AC-14 正式单号转苗圃：确认前显示新单号，转后单号与苗圃改变，记下原单号；按原单号能查到并打开；原单号不再分配', async ({ page, context }) => {
  const from = nurseryFor(`${P}A`);
  const to = nurseryFor(`${P}B`);
  await createOrder(`${P}B`);
  for (let i = 0; i < 6; i += 1) await createOrder(`${P}A`);
  const id = await createOrder(`${P}A`);
  expect(id).toBe(`JY26${from}0007`);
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '转苗圃' }).click();
  const dialog = page.getByRole('dialog', { name: '转苗圃' });
  await dialog.getByLabel('转入苗圃').selectOption(to);
  await expect(dialog.getByLabel('转后单号')).toHaveText(`JY26${to}0002`);
  await dialog.getByRole('button', { name: '确认转苗圃' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/JY26${to}0002$`));
  await expect(page.getByRole('status')).toContainText(`原单号 ${id} 停用`);
  const basic = page.getByRole('region', { name: '基本信息' });
  await expect(basic).toContainText(to);
  await expect(basic).toContainText(`原单号${id}`);
  await expect(basic).toContainText(`原苗圃 ${from}`);
  const record = page.getByRole('list', { name: '转苗圃记录' }).getByRole('listitem');
  await expect(record).toHaveCount(1);
  await expect(record.first()).toContainText(`2026年12月5日 · ${from} → ${to}`);
  await expect(record.first()).toContainText(`${id} → JY26${to}0002`);
  await expect(record.first()).toContainText('核验前台');

  // 列表：按原单号查找能找到，苗圃显示转入后的苗圃
  await page.goto('/orders');
  await page.getByRole('searchbox', { name: '按单号查找' }).fill(id);
  await page.getByRole('button', { name: '查找' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText(`JY26${to}0002`);
  await expect(rows(page).first()).toContainText(`原单号 ${id}`);
  await expect(rows(page).first()).toContainText('按原单号找到');
  await expect(rows(page).first()).toContainText('转入');
  // 按原单号打开详情：提示已停用及现在的单号
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('status').filter({ hasText: '是转苗圃前的原单号，已停用' })).toContainText(`现在的单号是 JY26${to}0002`);
  // 原单号不再分配
  expect(await createOrder(`${P}A`)).toBe(`JY26${from}0008`);
});

test('002 AC-14 上线前的旧单转苗圃：单号不变，只改苗圃', async ({ page, context }) => {
  const to = nurseryFor(`${P}D`);
  await createOrder(`${P}D`);
  const legacyId = `${prefixFor(P)}OLD42`;
  await createLegacyOrder(`${P}C`, legacyId);
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto(`/orders/${legacyId}`);
  await page.getByRole('button', { name: '转苗圃' }).click();
  const dialog = page.getByRole('dialog', { name: '转苗圃' });
  await expect(dialog).toContainText('单号不变');
  await dialog.getByLabel('转入苗圃').selectOption(to);
  await expect(dialog.getByLabel('转后单号')).toHaveText('单号不变');
  await dialog.getByRole('button', { name: '确认转苗圃' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${legacyId}$`));
  await expect(page.getByRole('region', { name: '基本信息' })).toContainText(to);
  await expect(page.getByRole('list', { name: '转苗圃记录' })).toContainText('单号不变');
});

test('002 AC-104 前台能转在养的单子；已结束的单子没有转苗圃，直接提交被拒，苗圃与单号不变', async ({ page, context }) => {
  const to = nurseryFor(`${P}F`);
  await createOrder(`${P}F`);
  const closed = await createOrder(`${P}E`);
  await seed('front', '2026-12-05', (api) => api.post(`/api/orders/${closed}/checkout`, { date: '2026-12-05' }));
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto(`/orders/${closed}`);
  await expect(page.getByRole('button', { name: '转苗圃' })).toHaveCount(0);
  const r = await seed('front', '2026-12-05', (api) => api.post(`/api/orders/${closed}/moves`, { nursery: to }));
  expect([r.status, r.body.error.message]).toEqual([409, '该单已结束，不能转苗圃']);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: closed })).toBeVisible();
  await expect(page.getByRole('region', { name: '基本信息' })).toContainText(nurseryFor(`${P}E`));
});
