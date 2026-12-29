// 004 导出（编码计划 10.3、9.6）。标题以“004 ”开头，且不含冒烟集的筛选串（AC14、AC10、002 AC-9、002 AC-4），所以 AC10 写成 AC-10。
// 导出在几百毫秒内完成：用 page.route 扣住导出响应，在扣住期间检查进度区、列表照常可用与离开提示。
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { at, cleanup, createLegacyOrder, createManyOrders, nurseryFor, orderBody, phoneFor, prefixFor, seed, setNow } from './support/env.mjs';
import { readSheet, sheetText } from '../support/xlsx-read.mjs';

const P = 'EX';
test.afterAll(() => cleanup(P));

const listRows = (page) => page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr');
const total = (page, n) => expect(page.getByRole('search').getByRole('status')).toHaveText(`共 ${n} 张`);
const spaced = (p) => `${p.slice(0, 3)} ${p.slice(3, 7)} ${p.slice(7)}`;
const HEADER = ['单号', '客户姓名', '客户电话', '苗圃', '进园日', '约定取回日', '盆数'];

// 扣住导出响应，直到调用 release()
async function holdExport(page) {
  let release;
  const gate = new Promise((r) => { release = r; });
  await page.route('**/api/orders/export**', async (route) => {
    await gate;
    await route.continue().catch(() => {});
  });
  return () => release();
}

async function download(page) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '下载' }).click()]);
  return { name: dl.suggestedFilename(), buf: readFileSync(await dl.path()) };
}

test('004 AC16 前台列表没有“导出 Excel”，直接打开导出地址被拒绝、不下载；主管能看到并使用', async ({ page, context }) => {
  const code = `${P}R`;
  await seed('front', '2026-12-01', (api) => api.post('/api/orders', orderBody(code)));
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto(`/orders?q=${nurseryFor(code)}`);
  await expect(listRows(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: '导出 Excel' })).toHaveCount(0);
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await page.goto('/api/orders/export');
  await expect(page.getByText('只有主管能导出寄养单清单')).toBeVisible();
  await expect(page.getByRole('link', { name: '← 返回列表' })).toHaveAttribute('href', '/orders');
  const res = await page.request.get('/api/orders/export');
  expect(res.status()).toBe(403);
  expect((await res.json()).error.code).toBe('FORBIDDEN_ROLE');
  expect(downloads).toBe(0);

  await setNow(context, page, at('2026-12-05'), 'sup');
  await page.goto(`/orders?q=${nurseryFor(code)}`);
  await expect(page.getByRole('button', { name: '导出 Excel' })).toBeEnabled();
  await page.getByRole('button', { name: '导出 Excel' }).click();
  await expect(page.getByRole('status', { name: '导出进度' })).toContainText('导出完成');
  const file = await download(page);
  expect(sheetText(file.buf).length).toBe(2);
});

test('004 AC7、AC8、AC9、AC15、AC-114 跨 3 页的条件下导出：行数等于“共 N 张”，单号与顺序同逐页所见；电话脱敏、页面完整；没有客户信息的两格为空；=1+1 为文字', async ({ page, context }) => {
  const code = `${P}F`;
  const phone = phoneFor(code);
  await seed('front', '2026-11-28', async (api) => {
    for (let i = 1; i <= 45; i += 1) {
      const d = `2026-11-${String((i % 27) + 1).padStart(2, '0')}`;
      const r = await api.post('/api/orders', orderBody(code, {
        customerName: i === 1 ? '=1+1' : `核验导出客户${i}`, customerPhone: phone, orderedOn: d, checkIn: d, pickupDate: '2027-01-31',
        pots: Array.from({ length: (i % 3) + 1 }, () => ({ diameterCm: 30, dailyPrice: 4 })),
      }));
      expect(r.status).toBe(201);
    }
    // 条件以外：别的电话
    await api.post('/api/orders', orderBody(code, { customerPhone: phoneFor(code, 1), orderedOn: '2026-11-02', checkIn: '2026-11-02', pickupDate: '2027-01-31' }));
  });
  const old = await createLegacyOrder(code, `${prefixFor(code)}1`, { orderedOn: '2026-11-02', checkIn: '2026-11-02', pickupDate: '2027-01-31' }, '2026-11-28');

  await setNow(context, page, at('2026-11-28'), 'sup');
  await page.goto(`/orders?phone=${phone}&q=${nurseryFor(code)}&nursery=${nurseryFor(code)}&status=boarding&sort=checkin_asc`);
  await total(page, 45);
  // 逐页记下单号与页面上的电话
  const seen = [];
  for (let p = 1; p <= 3; p += 1) {
    if (p > 1) await page.getByRole('navigation', { name: '分页' }).getByRole('link', { name: `第 ${p} 页` }).click();
    await expect(page.getByRole('navigation', { name: '分页' }).locator('[aria-current="page"]')).toHaveText(String(p));
    await expect(listRows(page)).toHaveCount(p < 3 ? 20 : 5);
    for (const row of await listRows(page).all()) {
      seen.push((await row.getByRole('cell').first().getByRole('link').textContent()).trim());
      await expect(row.getByRole('cell').nth(2)).toHaveText(spaced(phone));
    }
  }
  await page.getByRole('button', { name: '导出 Excel' }).click();
  const panel = page.getByRole('status', { name: '导出进度' });
  await expect(panel).toContainText(/导出完成：寄养单清单-2026-11-28\.xlsx，共 45 张寄养单/);
  const file = await download(page);
  expect(file.name).toBe('寄养单清单-2026-11-28.xlsx');
  const t = sheetText(file.buf);
  expect(t[0]).toEqual(HEADER);
  expect(t.length - 1).toBe(45);
  expect(t.slice(1).map((r) => r[0])).toEqual(seen);
  const masked = `${phone.slice(0, 3)}****${phone.slice(7)}`;
  for (const r of t.slice(1)) {
    expect(r[2]).toBe(masked);
    expect(r[3]).toBe(nurseryFor(code));
    expect(r[4]).toMatch(/^2026-11-\d{2}$/);
    expect(r[5]).toBe('2027-01-31');
  }
  expect(file.buf.includes(Buffer.from(phone))).toBe(false);
  const { rows, sheetXml } = readSheet(file.buf);
  const eq = rows.findIndex((r) => r && r[1] && r[1].text === '=1+1');
  expect(eq).toBeGreaterThan(0);
  expect(rows[eq][1].type).toBe('inlineStr');
  expect(rows[eq][6].type).toBe('n');
  expect(/<f[ >]/.test(sheetXml)).toBe(false);
  // 页面上同一张单显示 =1+1 原文
  await page.goto(`/orders/${t[eq][0]}`);
  await expect(page.getByRole('region', { name: '客户信息' })).toContainText('=1+1');

  // AC15：没有客户信息的单子在导出中 B、C 两格为空
  await page.goto(`/orders?q=${old}`);
  await total(page, 1);
  await page.getByRole('button', { name: '导出 Excel' }).click();
  await expect(panel).toContainText('导出完成');
  const f2 = await download(page);
  expect(sheetText(f2.buf).slice(1)).toEqual([[old, '', '', nurseryFor(code), '2026-11-02', '2027-01-31', '1']]);
});

test('004 AC-10、AC-101、AC-107 5000 张时导出：进度区与按钮状态，期间列表照常翻页、换条数、点标签；离开前提示（留下继续、离开作废）；共 0 张时不可导出', async ({ page, context }) => {
  test.setTimeout(420_000);
  const code = `${P}B`;
  await createManyOrders(code, 5000, { over: { pickupDate: '2027-01-31' } });
  await setNow(context, page, at('2026-12-05'), 'sup');
  await page.goto(`/orders?q=${nurseryFor(code)}`);
  await total(page, 5000);

  const release = await holdExport(page);
  await page.getByRole('button', { name: '导出 Excel' }).click();
  const panel = page.getByRole('status', { name: '导出进度' });
  await expect(panel).toContainText('正在导出 5000 张寄养单……');
  await expect(panel).toContainText('已完成 0%');
  await expect(panel).toContainText('导出的是点“导出 Excel”时的查询结果；这期间列表可以照常查询、翻页、点击。');
  await expect(page.getByRole('button', { name: '导出中……' })).toBeDisabled();
  // 导出期间列表照常可用
  await page.getByRole('navigation', { name: '分页' }).getByRole('link', { name: '第 2 页' }).click();
  await expect(page.getByRole('navigation', { name: '分页' }).locator('[aria-current="page"]')).toHaveText('2');
  await page.getByRole('combobox', { name: '每页条数' }).selectOption('50');
  await expect(listRows(page)).toHaveCount(50);
  await page.getByRole('tab', { name: /^在养/ }).click();
  await expect(page.getByRole('tab', { name: /^在养/ })).toHaveAttribute('aria-selected', 'true');
  await expect(panel).toContainText('正在导出 5000 张寄养单……');
  // 离开提示：留在本页，导出继续
  const firstId = (await listRows(page).first().getByRole('cell').first().getByRole('link').textContent()).trim();
  await page.getByRole('link', { name: `查看 ${firstId}` }).click();
  const dialog = page.getByRole('dialog', { name: '导出还没完成' });
  await expect(dialog).toContainText('正在导出 5000 张寄养单，离开列表页后导出会中断，需要回来重新导出。');
  await dialog.getByRole('button', { name: '留在本页' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/orders\?/);
  release();
  await expect(panel).toContainText('导出完成', { timeout: 60_000 });
  await expect(panel).toContainText('共 5000 张寄养单');
  await expect(page.getByRole('button', { name: '导出 Excel' })).toBeEnabled();
  const file = await download(page);
  expect(sheetText(file.buf).length - 1).toBe(5000);
  await page.unroute('**/api/orders/export**');

  // 再导出一次，离开：进入详情页，不给出文件
  await holdExport(page);
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await page.getByRole('button', { name: '导出 Excel' }).click();
  await expect(panel).toContainText('正在导出');
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '新建寄养单' }).click();
  await page.getByRole('dialog', { name: '导出还没完成' }).getByRole('button', { name: '离开' }).click();
  await expect(page).toHaveURL(/\/orders\/new$/);
  expect(downloads).toBe(0);
  await page.unroute('**/api/orders/export**');

  // AC-101：共 0 张时不可用并注明
  await page.goto(`/orders?q=${nurseryFor(code)}NOPE`);
  await total(page, 0);
  await expect(page.getByRole('button', { name: '导出 Excel' })).toBeDisabled();
  await expect(page.getByText('没有可导出的寄养单')).toBeVisible();
  // 电话输入不合要求时也不可用
  await page.getByRole('searchbox', { name: '按客户电话查找' }).fill('12345');
  await page.getByRole('button', { name: '查找' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: '导出 Excel' })).toBeDisabled();
});
