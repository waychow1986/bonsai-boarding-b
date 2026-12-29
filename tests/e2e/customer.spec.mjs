// 004 客户信息：新建、续寄、转苗圃、补填与修改、记录（编码计划 10.3）。
// 标题以“004 ”开头，且不含冒烟集的筛选串（AC14、AC10、002 AC-9、002 AC-4），所以 AC14 写成 AC-14。
import { test, expect } from '@playwright/test';
import { at, cleanup, createLegacyOrder, createOrder, nurseryFor, phoneFor, prefixFor, seed, setNow } from './support/env.mjs';

const P = 'CU';
test.afterAll(() => cleanup(P));

const listRows = (page) => page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr');
const dashed = (p) => `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}`;
const spaced = (p) => `${p.slice(0, 3)} ${p.slice(3, 7)} ${p.slice(7)}`;
const records = (page) => page.getByRole('list', { name: '客户信息记录' }).getByRole('listitem');

async function searchPhone(page, phone, q = '') {
  await page.goto('/orders');
  await page.getByRole('searchbox', { name: '按客户电话查找' }).fill(phone);
  if (q) await page.getByRole('searchbox', { name: '按单号查找' }).fill(q);
  await page.getByRole('button', { name: '查找' }).click();
  await expect(page).toHaveURL(new RegExp(`phone=${phone.replace(/[\s-]/g, '')}`));
}

test('004 AC11 新建时客户姓名、电话不合规则不保存并提示原因；带短横线的号码可以保存，列表与详情显示分段号码与“新建时登记”', async ({ page, context }) => {
  const code = `${P}N`;
  const phone = phoneFor(code);
  await setNow(context, page, at('2026-12-28'), 'front');
  await page.goto('/orders/new');
  await page.getByLabel('苗圃').fill(nurseryFor(code));
  await page.getByLabel('约定取回日').fill('2027-01-20');
  await page.getByRole('spinbutton', { name: '第 1 盆盆径（厘米）' }).fill('30');
  await page.getByRole('spinbutton', { name: '第 1 盆日单价（元）' }).fill('4');

  await page.getByRole('button', { name: '保存' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('没有保存');
  await expect(alert).toContainText('客户姓名：请填写客户姓名');
  await expect(alert).toContainText('客户电话：请填写客户电话');
  await expect(page).toHaveURL(/\/orders\/new$/);

  await page.getByLabel('客户姓名').fill('字'.repeat(51));
  await page.getByLabel('客户电话').fill(phone.slice(0, 10));
  await page.getByRole('button', { name: '保存' }).click();
  await expect(alert).toContainText('客户姓名：客户姓名最多 50 个字，现在是 51 个字');
  await expect(alert).toContainText('客户电话：客户电话应为 11 位手机号，现在是 10 位');
  await expect(page.getByLabel('客户电话')).toHaveClass(/invalid/);

  await page.getByLabel('客户姓名').fill('  核验客户甲 ');
  await page.getByLabel('客户电话').fill(dashed(phone));
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page).toHaveURL(/\/orders$/);
  const saved = page.getByRole('status').filter({ hasText: '系统给的单号是' });
  const id = (await saved.textContent()).match(/系统给的单号是 (\S+?)，/)[1];

  await page.goto(`/orders?q=${id}`);
  await expect(listRows(page)).toHaveCount(1);
  await expect(listRows(page).first().getByRole('cell').nth(1)).toHaveText('核验客户甲');
  await expect(listRows(page).first().getByRole('cell').nth(2)).toHaveText(spaced(phone));
  await page.goto(`/orders/${id}`);
  const section = page.getByRole('region', { name: '客户信息' });
  await expect(section).toContainText('核验客户甲');
  await expect(section).toContainText(spaced(phone));
  await expect(records(page)).toHaveCount(1);
  await expect(records(page).first()).toContainText('新建时登记客户信息');
  await expect(records(page).first()).toContainText('核验前台 · 2026年12月28日');
});

test('004 AC12、AC-110 续寄单显示与原单相同的客户信息与“续寄时沿用原单”，按电话两张都列出；旧单续寄后续寄单为“未登记”', async ({ page, context }) => {
  const code = `${P}R`;
  const phone = phoneFor(code);
  const a = await createOrder(code, { customerName: '核验续寄客户' });
  const b = await seed('sup', '2026-12-20', async (api) => {
    const r = await api.post(`/api/orders/${a}/renewals`, { renewDate: '2026-12-20', pickupDate: '2027-01-10' });
    expect(r.status).toBe(201);
    return r.body.id;
  });
  await setNow(context, page, at('2026-12-21'), 'front');
  await page.goto(`/orders/${b}`);
  await expect(page.getByRole('region', { name: '客户信息' })).toContainText('核验续寄客户');
  await expect(page.getByRole('region', { name: '客户信息' })).toContainText(spaced(phone));
  await expect(records(page)).toHaveCount(1);
  await expect(records(page).first()).toContainText('续寄时沿用原单客户信息');
  await expect(records(page).first()).toContainText('核验主管 · 2026年12月20日');
  await expect(page.getByRole('region', { name: '续寄链' })).toContainText('续寄单沿用原单的客户姓名和电话；之后修改其中一张，不连带修改另一张。');
  // LF-020：按原型，“续寄链”在右栏；左栏第一节是“客户信息”
  const cols = page.locator('.layout > div');
  await expect(cols.nth(1).getByRole('region', { name: '续寄链' })).toBeVisible();
  await expect(cols.nth(0).locator(':scope > section').first()).toHaveAttribute('aria-label', '客户信息');
  await expect(page.locator('#app > section[aria-label="续寄链"]')).toHaveCount(0);

  await searchPhone(page, phone);
  await expect(page.getByRole('link', { name: `查看 ${a}` })).toBeVisible();
  await expect(page.getByRole('link', { name: `查看 ${b}` })).toBeVisible();
  await expect(listRows(page)).toHaveCount(2);

  const old = await createLegacyOrder(code, `${prefixFor(code)}1`);
  const c = await seed('front', '2026-12-20', async (api) => (await api.post(`/api/orders/${old}/renewals`, { renewDate: '2026-12-20', pickupDate: '2027-01-10' })).body.id);
  await page.goto(`/orders?q=${c}`);
  await expect(listRows(page).first().getByRole('cell').nth(1)).toHaveText('未登记');
  await expect(listRows(page).first().getByRole('cell').nth(2)).toHaveText('未登记');
  await page.goto(`/orders/${c}`);
  await expect(page.getByRole('button', { name: '补填客户信息' })).toBeVisible();
  await expect(page.getByRole('list', { name: '客户信息记录' })).toHaveCount(0);
});

test('004 AC13 转苗圃后客户信息不变、不加记录；按电话查到新单号', async ({ page, context }) => {
  const code = `${P}M`;
  const phone = phoneFor(code);
  await createOrder(`${code}B`);
  const a = await createOrder(code, { customerName: '核验转苗圃客户', pickupDate: '2027-01-20' });
  const moved = await seed('front', '2026-12-10', async (api) => {
    const r = await api.post(`/api/orders/${a}/moves`, { nursery: nurseryFor(`${code}B`) });
    expect(r.status).toBe(200);
    return r.body.id;
  });
  expect(moved).not.toBe(a);
  await setNow(context, page, at('2026-12-10'), 'front');
  await page.goto(`/orders/${moved}`);
  await expect(page.getByRole('region', { name: '客户信息' })).toContainText('核验转苗圃客户');
  await expect(page.getByRole('region', { name: '客户信息' })).toContainText(spaced(phone));
  await expect(records(page)).toHaveCount(1);
  await expect(page.getByRole('region', { name: '转苗圃记录' })).toContainText('转苗圃不改变客户姓名和电话。');
  await searchPhone(page, phone);
  await expect(listRows(page)).toHaveCount(1);
  await expect(page.getByRole('link', { name: `查看 ${moved}` })).toBeVisible();
});

test('004 AC-14、AC-104、AC-105、AC-106 旧单显示“未登记”与补填入口；补填不合规则时提示；补填后按电话查到；再改两次记录为修改、修改、补填；没有改动不保存', async ({ page, context }) => {
  const code = `${P}F`;
  const phone = phoneFor(code);
  const old = await createLegacyOrder(code, `${prefixFor(code)}1`);
  await setNow(context, page, at('2026-12-28'), 'front');
  await page.goto(`/orders?q=${old}`);
  await expect(listRows(page).first().getByRole('cell').nth(1)).toHaveText('未登记');
  await expect(listRows(page).first().getByRole('cell').nth(2)).toHaveText('未登记');
  await page.goto(`/orders/${old}`);
  const section = page.getByRole('region', { name: '客户信息' });
  await expect(section).toContainText('这张单还没有客户信息，按电话查不到；导出时客户姓名、客户电话两列为空。');
  await expect(section.getByRole('button', { name: '修改' })).toHaveCount(0);

  await section.getByRole('button', { name: '补填客户信息' }).click();
  let dialog = page.getByRole('dialog', { name: '补填客户信息' });
  await expect(dialog).toContainText(`补填客户信息 · ${old}`);
  await expect(dialog).toContainText('保存后记录办理人（核验前台）和日期（2026年12月28日）；只改这一张单，不连带修改续寄链上的其他单。');
  await dialog.getByLabel('客户姓名').fill('核验补填客户');
  await dialog.getByLabel('客户电话').fill('1234');
  await dialog.getByRole('button', { name: '保存' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('没有保存：客户电话应为 11 位手机号，现在是 4 位');
  await dialog.getByLabel('客户电话').fill(spaced(phone));
  await dialog.getByRole('button', { name: '保存' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: '客户信息已保存。按这个电话可以在列表查到这张单。' })).toBeVisible();
  await expect(section).toContainText('核验补填客户');
  await expect(section).toContainText(spaced(phone));
  await expect(records(page)).toHaveCount(1);
  await expect(records(page).first()).toContainText('补填客户信息');
  await expect(records(page).first()).toContainText('核验前台 · 2026年12月28日');

  await searchPhone(page, phone);
  await expect(page.getByRole('link', { name: `查看 ${old}` })).toBeVisible();

  // 再修改两次：第二次由主管、在另一天
  await page.goto(`/orders/${old}`);
  await section.getByRole('button', { name: '修改' }).click();
  dialog = page.getByRole('dialog', { name: '修改客户信息' });
  await expect(dialog.getByLabel('客户姓名')).toHaveValue('核验补填客户');
  await expect(dialog.getByLabel('客户电话')).toHaveValue(phone);
  // AC-105：只加了首尾空白和短横线，算没有改动
  await dialog.getByLabel('客户姓名').fill(' 核验补填客户 ');
  await dialog.getByLabel('客户电话').fill(dashed(phone));
  await dialog.getByRole('button', { name: '保存' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('客户信息没有改动，没有保存。');
  await dialog.getByLabel('客户姓名').fill('核验补填客户乙');
  await dialog.getByRole('button', { name: '保存' }).click();
  await expect(dialog).toBeHidden();

  await setNow(context, page, at('2026-12-29'), 'sup');
  await page.goto(`/orders/${old}`);
  await section.getByRole('button', { name: '修改' }).click();
  await page.getByRole('dialog', { name: '修改客户信息' }).getByLabel('客户姓名').fill('核验补填客户丙');
  await page.getByRole('dialog', { name: '修改客户信息' }).getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(records(page)).toHaveCount(3);
  await expect(records(page).nth(0)).toContainText('修改客户信息');
  await expect(records(page).nth(0)).toContainText('核验主管 · 2026年12月29日');
  await expect(records(page).nth(1)).toContainText('修改客户信息');
  await expect(records(page).nth(1)).toContainText('核验前台 · 2026年12月28日');
  await expect(records(page).nth(2)).toContainText('补填客户信息');
  // 记录里没有修改前的姓名
  await expect(page.getByRole('list', { name: '客户信息记录' })).not.toContainText('核验补填客户乙');
});

test('004 AC-108、AC-109 改续寄链上一张单不影响另一张；已作废的单子能补填，状态与结算不变', async ({ page, context }) => {
  const code = `${P}V`;
  const a = await createOrder(code, { customerName: '核验链客户' });
  const b = await seed('front', '2026-12-20', async (api) => (await api.post(`/api/orders/${a}/renewals`, { renewDate: '2026-12-20', pickupDate: '2027-01-10' })).body.id);
  const newPhone = phoneFor(code, 1);
  await setNow(context, page, at('2026-12-21'), 'front');
  await page.goto(`/orders/${b}`);
  await page.getByRole('region', { name: '客户信息' }).getByRole('button', { name: '修改' }).click();
  await page.getByRole('dialog', { name: '修改客户信息' }).getByLabel('客户电话').fill(newPhone);
  await page.getByRole('dialog', { name: '修改客户信息' }).getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('region', { name: '客户信息' })).toContainText(spaced(newPhone));
  await page.goto(`/orders/${a}`);
  await expect(page.getByRole('region', { name: '客户信息' })).toContainText(spaced(phoneFor(code)));
  await expect(records(page)).toHaveCount(1);

  const old = await createLegacyOrder(code, `${prefixFor(code)}1`);
  await seed('sup', '2026-12-21', (api) => api.post(`/api/orders/${old}/void`, { reason: '核验作废' }));
  await page.goto(`/orders/${old}`);
  await expect(page.getByRole('region', { name: '作废说明' })).toContainText('客户信息照常可以补填、修改。');
  await expect(page.getByLabel('状态')).toHaveText('已作废');
  const basicBefore = await page.getByRole('region', { name: '基本信息' }).textContent();
  await page.getByRole('button', { name: '补填客户信息' }).click();
  await page.getByRole('dialog', { name: '补填客户信息' }).getByLabel('客户姓名').fill('核验作废单客户');
  await page.getByRole('dialog', { name: '补填客户信息' }).getByLabel('客户电话').fill(phoneFor(code, 2));
  await page.getByRole('dialog', { name: '补填客户信息' }).getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('region', { name: '客户信息' })).toContainText('核验作废单客户');
  await expect(page.getByLabel('状态')).toHaveText('已作废');
  expect(await page.getByRole('region', { name: '基本信息' }).textContent()).toBe(basicBefore);
  await searchPhone(page, phoneFor(code, 2));
  await expect(page.getByRole('link', { name: `查看 ${old}` })).toBeVisible();
});
