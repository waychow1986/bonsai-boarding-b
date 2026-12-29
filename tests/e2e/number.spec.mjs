// 正式寄养单号（002 编码计划 7.6：AC9、AC10）。换年、换苗圃从 0001 起都在本次运行专用的苗圃上验证（编码计划 7.3）
import { test, expect } from '@playwright/test';
import { at, cleanup, createLegacyOrder, createOrder, nurseryFor, orderBody, prefixFor, seed, setNow } from './support/env.mjs';

// 用例码：本文件的单子都建在本次运行专用的苗圃 nurseryFor('NB…') 下
const P = 'NB';
test.afterAll(() => cleanup(P));

async function createViaPage(page, nursery, orderedOn) {
  await page.goto('/orders/new');
  await expect(page.getByRole('textbox', { name: '单号' })).toHaveCount(0);
  await page.getByLabel('客户姓名').fill('核验客户');
  await page.getByLabel('客户电话').fill('13800000000');
  await page.getByLabel('苗圃').fill(nursery);
  await page.getByLabel('下单日期').fill(orderedOn);
  await page.getByLabel('进园日').fill(orderedOn);
  await expect(page.getByRole('group', { name: '单号（自动生成）' })).toContainText(`JY${orderedOn.slice(2, 4)}${nursery}····`);
  await page.getByRole('group', { name: '单号（自动生成）' }).getByText('保存后自动生成，不能手改').waitFor();
  await page.getByLabel('约定取回日').fill('2027-01-20');
  await page.getByRole('spinbutton', { name: '第 1 盆盆径（厘米）' }).fill('30');
  await page.getByRole('spinbutton', { name: '第 1 盆日单价（元）' }).fill('4');
  await page.getByRole('button', { name: '保存' }).click();
  const saved = page.getByRole('status').filter({ hasText: '系统给的单号是' });
  await expect(saved).toBeVisible();
  return (await saved.textContent()).match(/系统给的单号是 (\S+?)，/)[1];
}

test('002 AC-9 新建页没有单号输入框；同苗圃同年按流水接着编，换年、换苗圃从 0001 起；续寄单也自动给号；接口带单号不起作用', async ({ page, context }) => {
  const a = nurseryFor(`${P}A`);
  const b = nurseryFor(`${P}B`);
  await setNow(context, page, at('2026-12-28'), 'front');
  expect(await createViaPage(page, a, '2026-12-28')).toBe(`JY26${a}0001`);
  expect(await createViaPage(page, a, '2026-12-28')).toBe(`JY26${a}0002`);
  expect(await createViaPage(page, a, '2027-01-02')).toBe(`JY27${a}0001`);
  expect(await createViaPage(page, b, '2026-12-28')).toBe(`JY26${b}0001`);
  // 保存后的单子在列表中（只看本用例苗圃的单子）
  await page.goto(`/orders?nursery=${b}`);
  await expect(page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr')).toHaveCount(1);
  await expect(page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr').first()).toContainText(`JY26${b}0001`);

  // 接口：带 id 也不起作用
  const viaApi = await seed('front', '2026-12-28', (api) => api.post('/api/orders', { ...orderBody(`${P}A`), id: `JY26${a}0777` }));
  expect(viaApi.status).toBe(201);
  expect(viaApi.body.id).toBe(`JY26${a}0003`);

  // 续寄单：年份取续寄日，苗圃同原单
  const orig = await createOrder(`${P}A`, { orderedOn: '2026-12-01', checkIn: '2026-12-01', pickupDate: '2026-12-25' });
  expect(orig).toBe(`JY26${a}0004`);
  await setNow(context, page, at('2027-01-05'), 'front');
  await page.goto(`/orders/${orig}`);
  await page.getByRole('button', { name: '续寄' }).click();
  const dialog = page.getByRole('dialog', { name: '续寄' });
  await expect(dialog.getByRole('group', { name: '续寄单号（自动生成）' })).toContainText(`JY27${a}····`);
  await dialog.getByLabel('新的约定取回日').fill('2027-02-01');
  await dialog.getByRole('button', { name: '确认续寄' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/JY27${a}0002$`));
  await expect(page.getByRole('status')).toContainText(`系统给的单号是 JY27${a}0002`);
});

test('002 AC-10 上线前的旧单单号不变，按原单号查找能找到并打开，标“旧单号”', async ({ page, context }) => {
  const legacyId = `${prefixFor(P)}2026112003`;
  await createLegacyOrder(`${P}L`, legacyId, { orderedOn: '2026-11-20', checkIn: '2026-11-20', pickupDate: '2026-12-01' }, '2026-11-20');
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto('/orders');
  await page.getByRole('searchbox', { name: '按单号查找' }).fill(legacyId);
  await page.getByRole('button', { name: '查找' }).click();
  const rows = page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr');
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole('link', { name: legacyId, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: legacyId })).toBeVisible();
  await expect(page.getByRole('region', { name: '基本信息' })).toContainText('旧单号');
});
