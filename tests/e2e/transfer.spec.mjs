import { test, expect } from '@playwright/test';
import { addNotices, at, cleanup, createOrder, prefixFor, seed, setNow } from './support/env.mjs';

const P = prefixFor('TR');
test.afterAll(() => cleanup(P));

test('AC9、AC-102 记录两次通知后列出这两个日期和记录人；同一天可记两条', async ({ page, context }) => {
  const id = `${P}9`;
  await createOrder(id);
  await setNow(context, page, at('2026-12-15'), 'front');
  await page.goto(`/orders/${id}`);
  for (const date of ['2026-12-10', '2026-12-15', '2026-12-15']) {
    await page.getByRole('button', { name: '记录通知' }).click();
    const dialog = page.getByRole('dialog', { name: '记录通知' });
    await dialog.getByLabel('通知日期').fill(date);
    await dialog.getByRole('button', { name: '保存通知' }).click();
    await expect(dialog).toBeHidden();
  }
  const items = page.getByRole('list', { name: '通知记录' }).getByRole('listitem');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText('2026年12月10日');
  await expect(items.nth(1)).toContainText('2026年12月15日');
  await expect(items.nth(2)).toContainText('2026年12月15日');
  for (let i = 0; i < 3; i += 1) await expect(items.nth(i)).toContainText('核验前台');
  await expect(page.getByRole('button', { name: /删除|修改/ })).toHaveCount(0);

  // AC-101：晚于今天不记录并说明原因
  await page.getByRole('button', { name: '记录通知' }).click();
  const dialog = page.getByRole('dialog', { name: '记录通知' });
  await dialog.getByLabel('通知日期').fill('2026-12-16');
  await dialog.getByRole('button', { name: '保存通知' }).click();
  await expect(dialog).toContainText('通知日期不能晚于今天');
});

test('AC10、AC-111 1 月 16 日被拒仍为代管；1 月 17 日转为待处置并记录操作人，没有退回按钮', async ({ page, context }) => {
  const id = `${P}10`;
  await createOrder(id);
  await addNotices(id, ['2026-12-10', '2026-12-15']);
  await setNow(context, page, at('2027-01-16'), 'sup');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '转为待处置' }).click();
  await expect(page.getByRole('alert')).toContainText('没有转：条件还不满足');
  await expect(page.getByLabel('状态')).toHaveText('代管');

  await setNow(context, page, at('2027-01-17'), 'sup');
  await page.goto(`/orders/${id}`);
  const conditions = page.getByRole('list', { name: '转待处置条件' }).getByRole('listitem');
  await expect(conditions).toHaveCount(4);
  for (let i = 0; i < 4; i += 1) await expect(conditions.nth(i)).toContainText(/^满足/);
  await page.getByRole('button', { name: '转为待处置' }).click();
  await page.getByRole('dialog', { name: '确认转为待处置' }).getByRole('button', { name: '确认转入' }).click();
  await expect(page.getByLabel('状态')).toHaveText('待处置');
  await expect(page.getByRole('region', { name: '转待处置' })).toContainText('2027年1月17日由核验主管转为待处置');
  await expect(page.getByRole('button', { name: /退回|撤销/ })).toHaveCount(0);
});

test('AC11 第 24 个代管养护日被拒：提示还差 7 天、最早 2027年1月17日', async ({ page, context }) => {
  const id = `${P}11`;
  await createOrder(id);
  await addNotices(id, ['2026-12-10', '2026-12-15']);
  await setNow(context, page, at('2027-01-10'), 'sup');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '转为待处置' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('没有转：条件还不满足，单子保持“代管”');
  await expect(alert).toContainText('代管养护日还没满 30 个：今天是第 24 个，还差 7 天，最早 2027年1月17日 可以转');
  await expect(page.getByLabel('状态')).toHaveText('代管');
});

test('AC12 通知不够被拒：12 月 9 日的通知标明不计，相隔 4 天还差 1 天', async ({ page, context }) => {
  const id = `${P}12`;
  await createOrder(id);
  await addNotices(id, ['2026-12-09', '2026-12-12', '2026-12-16']);
  await setNow(context, page, at('2027-01-17'), 'sup');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('list', { name: '通知记录' }).getByRole('listitem').first()).toContainText('早于约定取回日，转待处置时不计');
  await page.getByRole('button', { name: '转为待处置' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('12月12日与12月16日相隔 4 天，还差 1 天');
  await expect(page.getByRole('list', { name: '转待处置条件' })).toContainText('12月9日的通知早于约定取回日，不计');
  await expect(page.getByLabel('状态')).toHaveText('代管');
});

test('AC13 前台账号：转为待处置不可用并说明只有主管能转', async ({ page, context }) => {
  const id = `${P}13`;
  await createOrder(id);
  await addNotices(id, ['2026-12-10', '2026-12-15']);
  await setNow(context, page, at('2027-01-17'), 'front');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('button', { name: '转为待处置' })).toBeDisabled();
  await expect(page.getByRole('region', { name: '转待处置' })).toContainText('只有主管能转待处置');
  await expect(page.getByLabel('状态')).toHaveText('代管');
});

test('AC8 转为待处置后出园：代管与待处置的养护日都标“加价 ×2”，金额与手算一致', async ({ page, context }) => {
  const id = `${P}8`;
  await createOrder(id);
  await addNotices(id, ['2026-12-10', '2026-12-15']);
  await seed('sup', '2027-01-17', (api) => api.post(`/api/orders/${id}/transfer`));
  await setNow(context, page, at('2027-01-20'), 'front');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '登记出园' }).click();
  await page.getByRole('dialog', { name: '登记出园' }).getByRole('button', { name: '确认出园' }).click();
  const table = page.getByRole('table', { name: '按日期的明细' });
  const custody = table.getByRole('row', { name: /代管/ }).filter({ hasText: '加价 ×2' });
  const pending = table.getByRole('row', { name: /待处置/ }).filter({ hasText: '加价 ×2' });
  await expect(custody.getByRole('cell').nth(4)).toHaveText('240');
  await expect(pending.getByRole('cell').nth(4)).toHaveText('32');
  // 手算：16×4 + 30×8 + 4×8 = 336
  await expect(page.getByLabel('整单合计')).toHaveText('336.0 元');
});
