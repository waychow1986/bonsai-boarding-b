import { test, expect } from '@playwright/test';
import { addNotices, at, cleanup, createOrder, nurseryFor, orderBody, seed, setNow } from './support/env.mjs';

// 用例码：本文件的单子都建在本次运行专用的苗圃 nurseryFor(P) 下
const P = 'LS';
test.afterAll(() => cleanup(P));

const listRows = (page) => page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr');

test('AC6 同一张单在不同的“今天”下状态随日期变化；出园后为已结束', async ({ page, context }) => {
  const id = await createOrder(P);
  for (const [day, label] of [['2026-12-09', '在养'], ['2026-12-10', '待取'], ['2026-12-17', '待取'], ['2026-12-18', '代管']]) {
    await setNow(context, page, at(day), 'front');
    await page.goto(`/orders/${id}`);
    await expect(page.getByLabel('状态')).toHaveText(label);
    await page.goto(`/orders?q=${id}`);
    await expect(listRows(page)).toHaveCount(1);
    await expect(listRows(page).first()).toContainText(label);
  }
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '登记出园', exact: true }).click();
  await page.getByRole('dialog', { name: '登记出园' }).getByRole('button', { name: '确认出园' }).click();
  await expect(page.getByLabel('状态')).toHaveText('已结束');
});

test('AC7 状态页签：“代管”“待处置”只列出对应状态的单子，不漏', async ({ page, context }) => {
  // 本用例专用的苗圃：系统给的单号都含它，按它查找只找到这 4 张
  const code = `${P}7`;
  const p = nurseryFor(code);
  await createOrder(code, { pickupDate: '2027-01-30' });
  const c1 = await createOrder(code);
  const c2 = await createOrder(code, { pickupDate: '2026-12-05' });
  const d = await createOrder(code);
  await addNotices(d, ['2026-12-10', '2026-12-15']);
  await seed('sup', '2027-01-17', (api) => api.post(`/api/orders/${d}/transfer`));
  await setNow(context, page, at('2027-01-17'), 'sup');
  await page.goto(`/orders?q=${p}`);
  await expect(page.getByRole('tab', { name: '全部 4' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: '代管 2' }).click();
  await expect(page.getByRole('tab', { name: '代管 2' })).toHaveAttribute('aria-selected', 'true');
  await expect(listRows(page)).toHaveCount(2);
  for (const id of [c1, c2]) await expect(page.getByRole('link', { name: `查看 ${id}` })).toBeVisible();
  await page.getByRole('tab', { name: '待处置 1' }).click();
  await expect(listRows(page)).toHaveCount(1);
  await expect(page.getByRole('link', { name: `查看 ${d}` })).toBeVisible();
  await expect(listRows(page).first()).toContainText('待处置');
});

test('AC-103 超过 20 张时分页，可翻到第 2 页；AC-105 按单号查找', async ({ page, context }) => {
  const code = `${P}PG`;
  const p = nurseryFor(code);
  const ids = [];
  await seed('front', '2026-12-28', async (api) => {
    for (let i = 1; i <= 21; i += 1) {
      const r = await api.post('/api/orders', orderBody(code, { orderedOn: '2026-12-28', checkIn: '2026-12-28', pickupDate: '2027-01-20' }));
      expect(r.status).toBe(201);
      ids.push(r.body.id);
    }
  });
  await setNow(context, page, at('2026-12-28'), 'front');
  await page.goto('/orders');
  await page.getByRole('searchbox', { name: '按单号查找' }).fill(p);
  await page.getByRole('button', { name: '查找' }).click();
  await expect(page.getByRole('status').filter({ hasText: '共 21 张' })).toBeVisible();
  await expect(listRows(page)).toHaveCount(20);
  await expect(listRows(page).first()).toContainText(ids[20]);
  await page.getByRole('navigation', { name: '分页' }).getByRole('link', { name: '第 2 页' }).click();
  await expect(listRows(page)).toHaveCount(1);
  await expect(listRows(page).first()).toContainText(ids[0]);

  await page.getByRole('searchbox', { name: '按单号查找' }).fill(ids[6]);
  await page.getByRole('button', { name: '查找' }).click();
  await expect(listRows(page)).toHaveCount(1);
  await page.getByRole('searchbox', { name: '按单号查找' }).fill(`${p}NOPE`);
  await page.getByRole('button', { name: '查找' }).click();
  await expect(page.getByText('没有找到符合条件的寄养单')).toBeVisible();
});

// 两个苗圃改用本次运行专用的苗圃代码（单号由系统给，含苗圃代码）
test('AC-104 苗圃筛选；前台、主管都能打开两个苗圃的单子', async ({ page, context }) => {
  const q = await createOrder(`${P}NUQ`);
  const b = await createOrder(`${P}NUB`);
  for (const who of ['front', 'sup']) {
    await setNow(context, page, at('2026-12-05'), who);
    await page.goto(`/orders?q=${nurseryFor(`${P}NU`)}`);
    await page.getByRole('combobox', { name: '苗圃' }).selectOption(nurseryFor(`${P}NUQ`));
    await page.getByRole('button', { name: '查找' }).click();
    await expect(listRows(page)).toHaveCount(1);
    await expect(listRows(page).first()).toContainText(q);
    for (const id of [q, b]) {
      await page.goto(`/orders/${id}`);
      await expect(page.getByRole('heading', { level: 1, name: id })).toBeVisible();
    }
  }
});

test('AC-106 网址里的筛选条件不合要求时显示原因，不显示列表、不回显原值', async ({ page, context }) => {
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto('/orders?page=0');
  await expect(page.getByRole('alert')).toContainText('page');
  await expect(page.getByRole('alert')).toContainText('必须是大于等于 1 的整数');
  await expect(page.getByRole('table', { name: '寄养单列表' })).toHaveCount(0);
  await page.goto('/orders?status=XYZSECRET');
  await expect(page.getByRole('alert')).toContainText('status');
  await expect(page.getByRole('alert')).not.toContainText('XYZSECRET');
});
