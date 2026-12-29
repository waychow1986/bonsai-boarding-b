// 005 财务只读、主管所属苗圃、前台没有对账单（编码计划 10.3）。标题以“005 ”开头；意图的 AC10 写成 AC-10，不含冒烟集的筛选串。
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { at, cleanup, cleanupIds, NSUP_NURSERY, nurseryFor, orderBody, seed, setNow, USERS } from './support/env.mjs';
import { readSheet } from '../support/xlsx-read.mjs';

const P = 'FN';
test.afterAll(() => cleanup(P));

const TODAY = '2027-01-05';
const nav = (page) => page.getByRole('navigation', { name: '主导航' });

async function post(who, date, path, body) {
  return seed(who, date, async (api) => {
    const r = await api.post(path, body);
    if (r.status >= 300) throw new Error(`${path} ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  });
}
const create = async (code, over = {}, date = '2026-12-01') => (await post('front', date, '/api/orders', orderBody(code, {
  orderedOn: date, checkIn: date, pickupDate: '2026-12-05', ...over,
}))).id;

test('005 AC-10 财务：导航有对账单、没有新建；列表与详情只读、没有办理按钮；一起结账页拒绝；直接请求办理被拒、单子不变；能看并导出任何苗圃', async ({ page, context }) => {
  const code = `${P}A`;
  const open = await create(code, { pickupDate: '2027-01-20' }, '2026-12-20');
  const settled = await create(code);
  await post('front', '2026-12-06', `/api/orders/${settled}/checkout`, { date: '2026-12-06' });
  await setNow(context, page, at(TODAY), 'fin');
  await expect(page.getByLabel('当前账号')).toHaveText(`${USERS.fin.name} 财务`);
  await expect(nav(page).getByRole('link')).toHaveText(['寄养单', '对账单']);
  // 列表：没有“导出 Excel”“＋ 新建寄养单”
  await page.goto(`/orders?nursery=${nurseryFor(code)}`);
  await expect(page.getByRole('table', { name: '寄养单列表' })).toContainText(open);
  await expect(page.getByRole('button', { name: '导出 Excel' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '＋ 新建寄养单' })).toHaveCount(0);
  // 详情：只读说明，页面上没有任何办理按钮
  await page.goto(`/orders/${open}`);
  await expect(page.getByText('财务账号只能查看，不能办理寄养单的操作')).toBeVisible();
  await expect(page.getByRole('region', { name: '客户信息' })).toContainText(orderBody(code).customerName);
  for (const name of ['登记出园', '续寄', '作废', '转苗圃', '＋ 记录通知', '＋ 登记参展暂停', '修改', '补填客户信息', '转为待处置', '登记出园并预览结算']) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  }
  await expect(page.getByRole('link', { name: '一起结账' })).toHaveCount(0);
  await page.goto(`/orders/${open}/together`);
  await expect(page.getByRole('heading', { name: '财务账号不能办理一起结账' })).toBeVisible();
  await expect(page.getByRole('link', { name: '← 返回寄养单' })).toHaveAttribute('href', `/orders/${open}`);
  await page.goto('/orders/new');
  await expect(page.getByRole('heading', { name: '财务账号只能查看，不能办理寄养单的操作' })).toBeVisible();
  // 直接请求办理与预览被拒，单子不变
  const before = await (await page.request.get(`/api/orders/${open}`)).json();
  const co = await page.request.post(`/api/orders/${open}/checkout`, { data: { date: TODAY } });
  expect(co.status()).toBe(403);
  expect((await co.json()).error.message).toBe('财务账号只能查看，不能办理寄养单的操作');
  expect((await page.request.get(`/api/orders/${open}/checkout-preview?date=${TODAY}`)).status()).toBe(403);
  expect((await page.request.post('/api/joint-checkouts/preview', { data: { from: open, date: TODAY, orderIds: [open, settled] } })).status()).toBe(403);
  expect(await (await page.request.get(`/api/orders/${open}`)).json()).toEqual(before);
  // 能看并导出这个苗圃的对账单
  await page.goto(`/statements?nursery=${nurseryFor(code)}&month=2026-12`);
  await expect(page.getByRole('table', { name: '对账单' })).toContainText(settled);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '导出 Excel' }).click()]);
  expect(readSheet(readFileSync(await dl.path())).rows.some((r) => r[0]?.text === settled)).toBe(true);
});

test('005 AC11 苗圃主管：只看并导出所属苗圃，没有苗圃下拉；其他苗圃显示拒绝卡片与链接；导出地址被拒；寄养单上的操作照常', async ({ page, context }) => {
  const ids = [];
  try {
    const mine = await create('', { nursery: NSUP_NURSERY });
    ids.push(mine);
    await post('front', '2026-12-04', `/api/orders/${mine}/checkout`, { date: '2026-12-04' });
    const code = `${P}S`;
    const other = await create(code);
    await setNow(context, page, at(TODAY), 'nsup');
    await expect(page.getByLabel('当前账号')).toHaveText(`${USERS.nsup.name} 主管 · ${NSUP_NURSERY}`);
    await expect(nav(page).getByRole('link')).toHaveText(['寄养单', '新建寄养单', '对账单']);
    await nav(page).getByRole('link', { name: '对账单' }).click();
    await expect(page.getByText(`${NSUP_NURSERY}（所属苗圃）`)).toBeVisible();
    await expect(page.getByRole('combobox', { name: '苗圃' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: '月份' })).toHaveValue('2026-12');
    await expect(page.getByRole('table', { name: '对账单' })).toContainText(mine);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '导出 Excel' }).click()]);
    expect(dl.suggestedFilename()).toBe(`对账单-${NSUP_NURSERY}-2026年12月.xlsx`);
    expect(readSheet(readFileSync(await dl.path())).rows.some((r) => r[0]?.text === mine)).toBe(true);
    // 浏览器下载请求不带测试时钟请求头，会话按真实时刻续期；回到测试时钟前重新登录
    await setNow(context, page, at(TODAY), 'nsup');
    // 其他苗圃：拒绝卡片，拿不到单号与金额
    await page.goto(`/statements?nursery=${nurseryFor(code)}&month=2026-12`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`你只能查看所属苗圃 ${NSUP_NURSERY} 的对账单`);
    await expect(page.getByText('其他苗圃的单子和金额不显示。')).toBeVisible();
    await expect(page.getByRole('link', { name: `查看 ${NSUP_NURSERY} 的对账单` })).toHaveAttribute('href', `/statements?nursery=${NSUP_NURSERY}`);
    await expect(page.getByRole('table', { name: '对账单' })).toHaveCount(0);
    let downloads = 0;
    page.on('download', () => { downloads += 1; });
    await page.goto(`/api/statements/export?nursery=${nurseryFor(code)}&month=2026-12`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`你只能查看所属苗圃 ${NSUP_NURSERY} 的对账单`);
    await expect(page.getByRole('link', { name: `查看 ${NSUP_NURSERY} 的对账单` })).toBeVisible();
    expect(await page.content()).not.toContain(other);
    expect(downloads).toBe(0);
    // 在其他苗圃的单子上照常登记出园
    await page.goto(`/orders/${other}`);
    await page.getByRole('button', { name: '登记出园', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '确认出园' }).click();
    await expect(page.getByRole('status')).toContainText('已登记出园');
  } finally {
    await cleanupIds(ids);
  }
});

test('005 AC12 前台：导航没有对账单；打开对账单页面与导出地址都显示“只有财务和主管能查看对账单”，不下载', async ({ page, context }) => {
  await setNow(context, page, at(TODAY), 'front');
  await expect(nav(page).getByRole('link')).toHaveText(['寄养单', '新建寄养单']);
  await page.goto('/statements');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('只有财务和主管能查看对账单');
  await expect(page.getByRole('link', { name: '← 返回寄养单列表' })).toHaveAttribute('href', '/orders');
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await page.goto('/api/statements/export');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('只有财务和主管能查看对账单');
  expect(downloads).toBe(0);
  expect((await page.request.get('/api/statements')).status()).toBe(403);
});

test('005 AC-104 没设所属苗圃的主管：对账单与导出地址都显示还没有设置所属苗圃；寄养单操作照常', async ({ page, context }) => {
  const code = `${P}N`;
  const id = await create(code);
  await setNow(context, page, at(TODAY), 'sup');
  await expect(page.getByLabel('当前账号')).toHaveText(`${USERS.sup.name} 主管`);
  await expect(nav(page).getByRole('link')).toHaveText(['寄养单', '新建寄养单', '对账单']);
  await page.goto('/statements');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('你的账号还没有设置所属苗圃，暂时看不到对账单');
  await expect(page.getByText('请联系管理员在账号配置里为你设置所属苗圃。')).toBeVisible();
  await page.goto(`/api/statements/export?nursery=${nurseryFor(code)}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('你的账号还没有设置所属苗圃，暂时看不到对账单');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('button', { name: '作废' })).toBeEnabled();
  await expect(page.getByRole('link', { name: '一起结账' }).first()).toBeVisible();
});
