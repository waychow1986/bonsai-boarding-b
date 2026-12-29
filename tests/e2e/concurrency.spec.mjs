import { test, expect } from '@playwright/test';
import { at, cleanup, createOrder, setNow } from './support/env.mjs';

// 用例码：本文件的单子都建在本次运行专用的苗圃 nurseryFor(P) 下
const P = 'CC';
test.afterAll(() => cleanup(P));

test('AC-117 两个账号同时打开同一张代管单，先后提交出园，第二个被告知已结束', async ({ browser }) => {
  const id = await createOrder(P);
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  try {
    await setNow(ctxA, a, at('2026-12-20'), 'front');
    await setNow(ctxB, b, at('2026-12-20'), 'sup');
    await a.goto(`/orders/${id}`);
    await b.goto(`/orders/${id}`);
    await a.getByRole('button', { name: '登记出园', exact: true }).click();
    await b.getByRole('button', { name: '登记出园', exact: true }).click();
    const dA = a.getByRole('dialog', { name: '登记出园' });
    const dB = b.getByRole('dialog', { name: '登记出园' });
    await expect(dA.getByLabel('整单合计')).toBeVisible();
    await expect(dB.getByLabel('整单合计')).toBeVisible();
    await dA.getByRole('button', { name: '确认出园' }).click();
    await expect(a.getByLabel('状态')).toHaveText('已结束');
    await dB.getByRole('button', { name: '确认出园' }).click();
    await expect(dB.getByRole('alert')).toContainText('已结束');
    await b.reload();
    await expect(b.getByRole('region', { name: '结算明细' })).toContainText('由核验前台登记');
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
});
