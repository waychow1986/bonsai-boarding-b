import { test, expect } from '@playwright/test';
import { USERS, at, cleanup, clockHeaders, createOrder } from './support/env.mjs';

// 用例码：本文件的单子都建在本次运行专用的苗圃 nurseryFor(P) 下
const P = 'AU';
test.afterAll(() => cleanup(P));

test('AC16 未登录打开详情页 → 登录 → 回到详情；顶部显示角色；错误口令不能登录', async ({ page, context }) => {
  const id = await createOrder(P);
  await context.setExtraHTTPHeaders(clockHeaders(at('2026-12-05')));
  await page.goto(`/orders/${id}`);
  await expect(page).toHaveURL(/\/login\?next=/);
  await expect(page.getByRole('alert')).toContainText('请先登录');

  await page.getByRole('textbox', { name: '账号' }).fill(USERS.front.login);
  await page.getByLabel('密码').fill('definitely-wrong');
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page.getByRole('alert')).toHaveText('账号或密码不对，请重新输入。');
  await expect(page.getByLabel('密码')).toHaveValue('');
  await page.getByRole('textbox', { name: '账号' }).fill('no-such-user-e2e');
  await page.getByLabel('密码').fill('definitely-wrong');
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page.getByRole('alert')).toHaveText('账号或密码不对，请重新输入。');
  await expect(page.getByLabel('密码')).toHaveValue('');

  await page.getByRole('textbox', { name: '账号' }).fill(USERS.front.login);
  await page.getByLabel('密码').fill(USERS.front.password);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  await expect(page.getByRole('heading', { level: 1, name: id })).toBeVisible();
  await expect(page.getByLabel('当前账号')).toHaveText(`${USERS.front.name} 前台`);

  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/orders');
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('AC-113 连续 8 小时没有操作后再操作，被带回登录页', async ({ page, context }) => {
  await context.setExtraHTTPHeaders(clockHeaders(at('2027-01-05', '08:00')));
  await page.goto('/login');
  for (let i = 0; i < 3; i += 1) {
    await page.getByRole('textbox', { name: '账号' }).fill(USERS.sup.login);
    await page.getByLabel('密码').fill(`wrong-${i}`);
    await page.getByRole('button', { name: '登录' }).click();
    await expect(page.getByRole('alert')).toContainText('账号或密码不对');
    await expect(page.getByLabel('密码')).toHaveValue('');
  }
  await page.getByLabel('密码').fill(USERS.sup.password);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(/\/orders$/);
  await expect(page.getByLabel('当前账号')).toContainText('主管');

  // 特意不重新登录：把“现在”往后调 8 小时 1 分钟
  await context.setExtraHTTPHeaders(clockHeaders(at('2027-01-05', '16:01')));
  await page.getByRole('link', { name: '新建寄养单' }).first().click();
  await expect(page).toHaveURL(/\/login\?next=.*reason=expired/);
  await expect(page.getByRole('alert')).toContainText('登录已过期，请重新登录');
});
