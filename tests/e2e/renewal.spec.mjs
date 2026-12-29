import { test, expect } from '@playwright/test';
import { at, cleanup, createOrder, prefixFor, setNow } from './support/env.mjs';

const P = prefixFor('RN');
test.afterAll(() => cleanup(P));

test('AC14 续寄全流程：原单已结束并显示续寄单号，续寄单 12 月 21 日为在养，1 月 5 日出园合计 152.0 元', async ({ page, context }) => {
  const id = `${P}14`;
  const newId = `${P}14R`;
  await createOrder(id);
  await setNow(context, page, at('2026-12-20'), 'front');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '续寄' }).click();
  const dialog = page.getByRole('dialog', { name: '续寄' });
  await dialog.getByLabel('续寄单号').fill(newId);
  await expect(dialog.getByLabel('续寄日')).toHaveValue('2026-12-20');
  await dialog.getByLabel('新的约定取回日').fill('2027-01-10');
  await dialog.getByRole('button', { name: '确认续寄' }).click();

  await expect(page).toHaveURL(new RegExp(`/orders/${newId}$`));
  await expect(page.getByRole('link', { name: `续自 ${id}` }).first()).toBeVisible();
  const basic = page.getByRole('region', { name: '基本信息' });
  await expect(basic).toContainText('QS');
  await expect(basic).toContainText('2026年12月20日');
  await expect(page.getByRole('region', { name: '盆栽' })).toContainText('30 厘米');
  await page.goto(`/orders/${id}`);
  await expect(page.getByLabel('状态')).toHaveText('已结束');
  await expect(page.getByRole('link', { name: `续寄到 ${newId}` }).first()).toBeVisible();

  await setNow(context, page, at('2026-12-21'), 'front');
  await page.goto(`/orders/${newId}`);
  await expect(page.getByLabel('状态')).toHaveText('在养');

  await setNow(context, page, at('2027-01-05'), 'front');
  await page.goto(`/orders/${newId}`);
  await page.getByRole('button', { name: '登记出园' }).click();
  await page.getByRole('dialog', { name: '登记出园' }).getByRole('button', { name: '确认出园' }).click();
  const table = page.getByRole('table', { name: '按日期的明细' });
  await expect(table.getByRole('row', { name: new RegExp(`^原单 ${id}`) })).toBeVisible();
  await expect(table.getByRole('row', { name: new RegExp(`^续寄单 ${newId}`) })).toContainText('16 个养护日');
  await expect(table.getByRole('row', { name: /加价 ×2/ })).toContainText('2026年12月18日至12月20日');
  await expect(page.getByRole('heading', { name: /只收这一次/ })).toBeVisible();
  await expect(page.getByLabel('整单合计')).toHaveText('152.0 元');
});

test('AC-107 续寄对话框显示原因：续寄日早于约定取回日、单号已存在；在养的单子没有续寄', async ({ page, context }) => {
  const id = `${P}107`;
  await createOrder(id);
  await createOrder(`${P}107X`);
  await createOrder(`${P}107B`, { pickupDate: '2027-02-01' });
  await setNow(context, page, at('2026-12-28'), 'front');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '续寄' }).click();
  const dialog = page.getByRole('dialog', { name: '续寄' });
  await dialog.getByLabel('续寄单号').fill(`${P}107X`);
  await dialog.getByLabel('续寄日').fill('2026-12-09');
  await dialog.getByLabel('新的约定取回日').fill('2027-01-10');
  await dialog.getByRole('button', { name: '确认续寄' }).click();
  await expect(dialog).toContainText(`寄养单 ${P}107X 已存在`);
  await expect(dialog).toContainText('续寄日不能早于原单约定取回日');
  await dialog.getByRole('button', { name: '取消' }).click();
  await expect(page.getByLabel('状态')).toHaveText('代管');

  await page.goto(`/orders/${P}107B`);
  await expect(page.getByLabel('状态')).toHaveText('在养');
  await expect(page.getByRole('button', { name: '续寄' })).toHaveCount(0);
});

test('AC-110 主管账号新建、记通知、续寄、出园', async ({ page, context }) => {
  const id = `${P}110`;
  await setNow(context, page, at('2026-12-12'), 'sup');
  await page.goto('/orders/new');
  await page.getByLabel('单号').fill(id);
  await page.getByLabel('苗圃').fill('BH');
  await page.getByLabel('下单日期').fill('2026-12-01');
  await page.getByLabel('进园日').fill('2026-12-01');
  await page.getByLabel('约定取回日').fill('2026-12-10');
  await page.getByRole('spinbutton', { name: '第 1 盆盆径（厘米）' }).fill('30');
  await page.getByRole('spinbutton', { name: '第 1 盆日单价（元）' }).fill('4');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('status').filter({ hasText: `寄养单 ${id} 已保存` })).toBeVisible();

  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '记录通知' }).click();
  await page.getByRole('dialog', { name: '记录通知' }).getByRole('button', { name: '保存通知' }).click();
  await expect(page.getByRole('list', { name: '通知记录' })).toContainText('核验主管');

  await page.getByRole('button', { name: '续寄' }).click();
  const dialog = page.getByRole('dialog', { name: '续寄' });
  await dialog.getByLabel('续寄单号').fill(`${id}R`);
  await dialog.getByLabel('新的约定取回日').fill('2026-12-30');
  await dialog.getByRole('button', { name: '确认续寄' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}R$`));

  await page.getByRole('button', { name: '登记出园' }).click();
  await page.getByRole('dialog', { name: '登记出园' }).getByRole('button', { name: '确认出园' }).click();
  await expect(page.getByLabel('状态')).toHaveText('已结束');
  await expect(page.getByRole('region', { name: '结算明细' })).toContainText('由核验主管登记');
});
