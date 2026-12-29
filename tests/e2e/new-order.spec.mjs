import { test, expect } from '@playwright/test';
import { at, cleanup, createOrder, prefixFor, setNow } from './support/env.mjs';

const P = prefixFor('NW');
test.afterAll(() => cleanup(P));

async function fillForm(page, { id, checkIn = '2026-12-28', pickupDate = '2027-01-20' }) {
  await page.getByLabel('单号').fill(id);
  await page.getByLabel('苗圃').fill('QS');
  await page.getByLabel('下单日期').fill('2026-12-28');
  await page.getByLabel('进园日').fill(checkIn);
  await page.getByLabel('约定取回日').fill(pickupDate);
}

test('AC15 新建保存后出现在列表中，状态为“在养”', async ({ page, context }) => {
  const id = `${P}1`;
  await setNow(context, page, at('2026-12-28'), 'front');
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '新建寄养单' }).click();
  await fillForm(page, { id });
  await page.getByRole('spinbutton', { name: '第 1 盆盆径（厘米）' }).fill('42');
  await expect(page.getByText('大盆，日单价按 1.5 倍计')).toBeVisible();
  await page.getByRole('spinbutton', { name: '第 1 盆日单价（元）' }).fill('4.5');
  await page.getByRole('button', { name: '＋ 再加一盆' }).click();
  await page.getByRole('spinbutton', { name: '第 2 盆盆径（厘米）' }).fill('30');
  await page.getByRole('spinbutton', { name: '第 2 盆日单价（元）' }).fill('3');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page).toHaveURL(/\/orders$/);
  await page.getByRole('searchbox', { name: '按单号查找' }).fill(id);
  await page.getByRole('button', { name: '查找' }).click();
  const row = page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('在养');
  await expect(row.getByRole('cell').nth(4)).toHaveText('2');
});

test('AC15 约定取回日早于进园日、没有盆栽、单号重复时不保存并显示原因', async ({ page, context }) => {
  const dup = `${P}DUP`;
  await createOrder(dup);
  await setNow(context, page, at('2026-12-28'), 'front');
  await page.goto('/orders/new');

  await fillForm(page, { id: `${P}2`, checkIn: '2026-12-28', pickupDate: '2026-12-27' });
  await page.getByRole('spinbutton', { name: '第 1 盆盆径（厘米）' }).fill('30');
  await page.getByRole('spinbutton', { name: '第 1 盆日单价（元）' }).fill('4');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('alert')).toContainText('没有保存');
  await expect(page.getByRole('alert')).toContainText('约定取回日不能早于进园日');

  await page.getByLabel('约定取回日').fill('2027-01-20');
  await page.getByRole('button', { name: '删除第 1 盆' }).click();
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('alert')).toContainText('至少要有一盆');

  await page.getByRole('button', { name: '＋ 再加一盆' }).click();
  await page.getByRole('spinbutton', { name: '第 1 盆盆径（厘米）' }).fill('30');
  await page.getByRole('spinbutton', { name: '第 1 盆日单价（元）' }).fill('4');
  await page.getByLabel('单号').fill(dup);
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('alert')).toContainText(`寄养单 ${dup} 已存在`);
  await expect(page).toHaveURL(/\/orders\/new$/);
  // 已填写的内容不丢失
  await expect(page.getByLabel('苗圃')).toHaveValue('QS');
});

test('LF-012 手机宽 390：新建页没有整页横向滚动，每盆的输入框与“删除”都在视口内', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setNow(context, page, at('2026-12-28'), 'front');
  await page.goto('/orders/new');
  await page.getByRole('button', { name: '＋ 再加一盆' }).click();
  await page.getByRole('spinbutton', { name: '第 2 盆盆径（厘米）' }).fill('42');
  await expect(page.getByText('大盆，日单价按 1.5 倍计')).toBeVisible();
  // 保存失败时也要成立（出错提示显示在页面上）
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('alert')).toContainText('没有保存');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  for (const name of ['第 1 盆盆径（厘米）', '第 1 盆日单价（元）', '第 2 盆盆径（厘米）', '第 2 盆日单价（元）']) {
    const box = await page.getByRole('spinbutton', { name }).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
  for (const n of [1, 2]) {
    const del = page.getByRole('button', { name: `删除第 ${n} 盆` });
    await del.scrollIntoViewIfNeeded();
    await expect(del).toBeInViewport({ ratio: 1 });
    const box = await del.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
  await page.getByRole('button', { name: '删除第 2 盆' }).click();
  await expect(page.getByRole('spinbutton', { name: '第 2 盆盆径（厘米）' })).toHaveCount(0);
});
