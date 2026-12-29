// 作废（002 编码计划 7.6：AC11～AC13、AC-101、AC-105）
import { test, expect } from '@playwright/test';
import { at, cleanup, createOrder, nurseryFor, seed, setNow } from './support/env.mjs';

// 用例码：本文件的单子都建在本次运行专用的苗圃 nurseryFor('VD…') 下
const P = 'VD';
test.afterAll(() => cleanup(P));

const rows = (page) => page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr');

test('002 AC-11 主管作废必须填原因；作废后显示日期、原因、操作人，列表“已作废”能筛出、其他标签不计；流水号不重用；已结束的没有作废', async ({ page, context }) => {
  const code = `${P}11`;
  const n = nurseryFor(code);
  const id = await createOrder(code);
  await createOrder(code);
  await setNow(context, page, at('2026-12-05'), 'sup');
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '作废' }).click();
  const dialog = page.getByRole('dialog', { name: '作废寄养单' });
  await expect(dialog).toContainText('不能恢复');
  await dialog.getByLabel('作废原因（必填）').fill('   ');
  await dialog.getByRole('button', { name: '确认作废' }).click();
  await expect(dialog).toContainText('请填写作废原因');
  await dialog.getByLabel('作废原因（必填）').fill('客户重复下单');
  await dialog.getByRole('button', { name: '确认作废' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByLabel('状态')).toHaveText('已作废');
  const banner = page.getByRole('region', { name: '作废说明' });
  await expect(banner).toContainText('已作废');
  await expect(banner).toContainText('2026年12月5日由主管 核验主管 作废');
  await expect(banner).toContainText('原因：客户重复下单');
  for (const name of ['转苗圃', '作废', '续寄', '登记出园', '记录通知']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);

  await page.goto(`/orders?q=${n}`);
  await expect(page.getByRole('tab', { name: '全部 2' })).toBeVisible();
  await expect(page.getByRole('tab', { name: '在养 1' })).toBeVisible();
  await page.getByRole('tab', { name: '已作废 1' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText(id);
  await expect(rows(page).first()).toContainText('12月5日由核验主管作废');
  await page.goto(`/orders?q=${id}`);
  await expect(rows(page).first()).toContainText('已作废');

  // 同苗圃同年下一张新单不重用作废的号
  const next = await createOrder(code);
  expect(next).toBe(`JY26${n}0003`);
  expect(id).toBe(`JY26${n}0001`);

  // 已出园的单子没有可用的作废操作
  const closed = await createOrder(code);
  await seed('front', '2026-12-05', (api) => api.post(`/api/orders/${closed}/checkout`, { date: '2026-12-05' }));
  await page.goto(`/orders/${closed}`);
  await expect(page.getByLabel('状态')).toHaveText('已结束');
  await expect(page.getByRole('button', { name: '作废' })).toHaveCount(0);
});

test('002 AC-12 前台的作废不可用并注明只有主管能作废；直接调用被拒，单子不变', async ({ page, context }) => {
  const id = await createOrder(P);
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('button', { name: '作废' })).toBeDisabled();
  await expect(page.getByText('只有主管能作废')).toBeVisible();
  const r = await seed('front', '2026-12-05', (api) => api.post(`/api/orders/${id}/void`, { reason: '前台想作废' }));
  expect(r.status).toBe(403);
  expect(r.body.error.message).toBe('只有主管能作废');
  await page.reload();
  await expect(page.getByLabel('状态')).toHaveText('在养');
  await expect(page.getByRole('region', { name: '作废说明' })).toHaveCount(0);
});

test('002 AC-13 已作废的单子不能再记通知、登记暂停、出园、续寄、转苗圃、转待处置，提示该单已作废', async ({ page, context }) => {
  const other = nurseryFor(`${P}13X`);
  await createOrder(`${P}13X`);
  const id = await createOrder(`${P}13`);
  await seed('sup', '2026-12-03', (api) => api.post(`/api/orders/${id}/void`, { reason: '下错了' }));
  const today = '2026-12-20';
  const attempts = [
    ['front', `/api/orders/${id}/notices`, { date: today }, '该单已作废，不能记录通知'],
    ['front', `/api/orders/${id}/pauses`, { start: '2026-12-25', end: '2026-12-26' }, '该单已作废，不能登记参展暂停'],
    ['front', `/api/orders/${id}/checkout`, { date: today }, '该单已作废，不能登记出园'],
    ['front', `/api/orders/${id}/renewals`, { renewDate: today, pickupDate: '2027-01-10' }, '该单已作废，不能续寄'],
    ['front', `/api/orders/${id}/moves`, { nursery: other }, '该单已作废，不能转苗圃'],
    ['sup', `/api/orders/${id}/transfer`, {}, '该单已作废，不能转待处置'],
    ['sup', `/api/orders/${id}/void`, { reason: '再作废' }, '该单已作废，不能作废'],
  ];
  for (const [who, path, body, message] of attempts) {
    const r = await seed(who, today, (api) => api.post(path, body));
    expect([r.status, r.body.error.message], path).toEqual([409, message]);
  }
  await setNow(context, page, at(today), 'front');
  await page.goto(`/orders/${id}`);
  await expect(page.getByLabel('状态')).toHaveText('已作废');
  await expect(page.getByRole('region', { name: '参展暂停' })).toContainText('该单已作废，不能登记参展暂停');
  await expect(page.getByRole('region', { name: '取回通知记录' })).toContainText('寄养单已作废，不能再记录通知');
  await expect(page.getByRole('region', { name: '结算' })).toContainText('已作废的单子不结算');
});

test('002 AC-101 主管作废续寄单：先预览原单按续寄日的结算，作废后原单显示结算明细，出园日为续寄日、办理人为主管', async ({ page, context }) => {
  const a = await createOrder(P);
  await seed('front', '2026-12-02', (api) => api.post(`/api/orders/${a}/pauses`, { start: '2026-12-03', end: '2026-12-05' }));
  const b = await seed('front', '2026-12-20', async (api) => (await api.post(`/api/orders/${a}/renewals`, { renewDate: '2026-12-20', pickupDate: '2027-01-10' })).body.id);
  await setNow(context, page, at('2026-12-22'), 'sup');
  await page.goto(`/orders/${b}`);
  await page.getByRole('button', { name: '作废' }).click();
  const dialog = page.getByRole('dialog', { name: '作废寄养单' });
  await expect(dialog).toContainText(`原单 ${a} 在续寄日（2026年12月20日）按出园结算`);
  // 手算：12 月 2～20 日 19 天，暂停 3 天，原价 13 天 52 + 代管 3 天 24 = 76
  await expect(dialog.getByLabel('整单合计')).toHaveText('76.0 元');
  await expect(dialog.getByLabel('已扣参展暂停')).toHaveText('已扣参展暂停 3 天');
  await dialog.getByLabel('作废原因（必填）').fill('客户改为直接出园');
  await dialog.getByRole('button', { name: '确认作废' }).click();
  await expect(page.getByRole('status')).toContainText(`原单 ${a} 已在续寄日按出园结算`);
  await expect(page.getByRole('region', { name: '结算' })).toContainText('已作废的单子不结算');

  await page.goto(`/orders/${a}`);
  const settled = page.getByRole('region', { name: '结算明细' });
  await expect(settled).toContainText('出园日记为续寄日 2026年12月20日，由核验主管在作废续寄单时办理');
  await expect(settled.getByLabel('整单合计')).toHaveText('76.0 元');
  await expect(page.getByRole('region', { name: '基本信息' })).toContainText('续寄单作废，按续寄日出园结算');
  await expect(page.getByText(`续寄单 ${b} 已作废，按续寄日 12月20日 出园结算`)).toBeVisible();
});

test('002 AC-105 网址里的状态筛选条件不合要求时显示原因，不显示列表、不回显原值', async ({ page, context }) => {
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto('/orders?status=VOIDEDSECRET');
  await expect(page.getByRole('alert')).toContainText('status');
  await expect(page.getByRole('alert')).toContainText('voided');
  await expect(page.getByRole('alert')).not.toContainText('VOIDEDSECRET');
  await expect(page.getByRole('table', { name: '寄养单列表' })).toHaveCount(0);
  await page.goto('/orders?status=voided&status=voided');
  await expect(page.getByRole('alert')).toContainText('只能出现一次');
});
