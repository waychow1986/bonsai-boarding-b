// 004 列表：按电话查、每页条数、排序、条件保持与返回列表（编码计划 10.3）。
// 标题以“004 ”开头，且不含冒烟集的筛选串（AC14、AC10、002 AC-9、002 AC-4）。断言只核对本用例自己造的单子。
import { test, expect } from '@playwright/test';
import { at, cleanup, createLegacyOrder, nurseryFor, orderBody, phoneFor, prefixFor, seed, setNow, USERS } from './support/env.mjs';

const P = 'LQ';
test.afterAll(() => cleanup(P));

const listRows = (page) => page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr');
const spaced = (p) => `${p.slice(0, 3)} ${p.slice(3, 7)} ${p.slice(7)}`;
const total = (page, n) => expect(page.getByRole('search').getByRole('status')).toHaveText(`共 ${n} 张`);
const day = (m, d) => `2026-${m}-${String(d).padStart(2, '0')}`;

// 在 code 对应的苗圃按顺序造单，返回单号（按给出的顺序）
async function make(code, list, date = '2026-11-28') {
  return seed('front', date, async (api) => {
    const ids = [];
    for (const over of list) {
      const r = await api.post('/api/orders', orderBody(code, over));
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      ids.push(r.body.id);
    }
    return ids;
  });
}

async function search(page, { phone = '', q = '', nursery = '' } = {}) {
  await page.getByRole('searchbox', { name: '按客户电话查找' }).fill(phone);
  await page.getByRole('searchbox', { name: '按单号查找' }).fill(q);
  if (nursery) await page.getByRole('combobox', { name: '苗圃' }).selectOption(nursery);
  await page.getByRole('button', { name: '查找' }).click();
}

test('004 AC1、AC2、AC3、AC-102 完整号码、后四位、带短横线的号码查询；查不到时“共 0 张”与说明；输入其他内容时不查询', async ({ page, context }) => {
  const code = `${P}P`;
  const phone = phoneFor(code);
  // 另一位客户：末四位相同、前面不同
  const other = `1${String((Number(phone.slice(1, 7)) + 1) % 1000000).padStart(6, '0')}${phone.slice(7)}`;
  const third = phoneFor(code, 3);
  const mine = await make(code, [{ customerPhone: phone }, { customerPhone: phone }, { customerPhone: phone }]);
  const [o2] = await make(code, [{ customerPhone: other }]);
  const [o3] = await make(code, [{ customerPhone: third }]);
  await createLegacyOrder(code, `${prefixFor(code)}${phone.slice(7)}`);

  await setNow(context, page, at('2026-11-28'), 'front');
  await page.goto('/orders');
  // AC1：完整号码，只有这位客户的 3 张
  await search(page, { phone });
  await total(page, 3);
  for (const id of mine) await expect(page.getByRole('link', { name: `查看 ${id}` })).toBeVisible();
  await expect(listRows(page).first().getByRole('cell').nth(2)).toHaveText(spaced(phone));
  // AC-102：粘贴带短横线、空格的号码结果相同
  await search(page, { phone: `${phone.slice(0, 3)}-${phone.slice(3, 7)}-${phone.slice(7)}` });
  await total(page, 3);
  await expect(page).toHaveURL(new RegExp(`phone=${phone}`));
  // AC2：后四位（带短横线），只看本用例的单子：两位客户共 4 张，末四位不同的、没有客户信息的不出现
  await search(page, { phone: `${phone.slice(7, 9)}-${phone.slice(9)}`, q: nurseryFor(code) });
  await total(page, 4);
  for (const id of [...mine, o2]) await expect(page.getByRole('link', { name: `查看 ${id}` })).toBeVisible();
  await expect(page.getByRole('link', { name: `查看 ${o3}` })).toHaveCount(0);
  await expect(page.getByRole('link', { name: `查看 ${prefixFor(code)}${phone.slice(7)}` })).toHaveCount(0);
  // AC3：查不到
  const none = phoneFor(code, 99);
  await search(page, { phone: none });
  await total(page, 0);
  await expect(listRows(page)).toHaveCount(0);
  await expect(page.getByText(`没有客户电话为 ${none} 的寄养单`)).toBeVisible();
  await expect(page.getByText('还没有补填客户信息的单子按电话查不到，可以改按单号查找。')).toBeVisible();
  // AC3（细化）：6 位数字不查询，提示是客户电话这一项
  await search(page, { phone: '123456' });
  await expect(page.getByRole('alert')).toHaveText('客户电话：请输入完整的 11 位手机号，或手机号后四位。没有查询，列表暂不显示。');
  await expect(page.getByRole('searchbox', { name: '按客户电话查找' })).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('table', { name: '寄养单列表' })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: '每页条数' })).toHaveCount(0);
});

test('004 AC4、AC5、AC6 每页条数、翻页时条件保持、按进园日排序（跨页、回到第 1 页）', async ({ page, context }) => {
  const code = `${P}S`;
  const phone = phoneFor(code);
  // 25 张进园日各不相同（11 月 1 日～25 日），同一电话；另 2 张别的电话
  const ids = await make(code, Array.from({ length: 25 }, (_, i) => ({
    customerPhone: phone, orderedOn: day(11, i + 1), checkIn: day(11, i + 1), pickupDate: '2027-01-31',
  })));
  await make(code, [{ customerPhone: phoneFor(code, 1), pickupDate: '2027-01-31' }, { customerPhone: phoneFor(code, 2), pickupDate: '2027-01-31' }]);
  await setNow(context, page, at('2026-11-28'), 'front');
  await page.goto('/orders');
  await search(page, { phone, q: nurseryFor(code), nursery: nurseryFor(code) });
  await total(page, 25);
  // AC4：默认每页 20 张；默认进园日从新到旧
  await expect(page.getByRole('combobox', { name: '每页条数' })).toHaveValue('20');
  await expect(page.getByRole('combobox', { name: '排序' })).toHaveValue('checkin_desc');
  await expect(listRows(page)).toHaveCount(20);
  await expect(page.getByText('第 1 / 2 页')).toBeVisible();
  await expect(listRows(page).first()).toContainText(ids[24]);
  // 改 50：1 页、回到第 1 页
  await page.getByRole('navigation', { name: '分页' }).getByRole('link', { name: '第 2 页' }).click();
  await expect(listRows(page)).toHaveCount(5);
  await page.getByRole('combobox', { name: '每页条数' }).selectOption('50');
  await expect(listRows(page)).toHaveCount(25);
  await expect(page.getByText('第 1 / 1 页')).toBeVisible();
  await expect(page).not.toHaveURL(/page=/);
  await page.getByRole('combobox', { name: '每页条数' }).selectOption('20');
  await expect(listRows(page)).toHaveCount(20);

  // AC5：加上状态标签与排序，翻页后条件与选择都保持，每行满足条件
  await page.getByRole('tab', { name: /^在养/ }).click();
  await expect(page.getByRole('tab', { name: /^在养/ })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('combobox', { name: '排序' }).selectOption('checkin_asc');
  await expect(listRows(page).first()).toContainText(ids[0]);
  await page.getByRole('navigation', { name: '分页' }).getByRole('link', { name: '下一页' }).click();
  await expect(page.getByRole('navigation', { name: '分页' }).locator('[aria-current="page"]')).toHaveText('2');
  await expect(listRows(page)).toHaveCount(5);
  await expect(page.getByRole('searchbox', { name: '按客户电话查找' })).toHaveValue(phone);
  await expect(page.getByRole('searchbox', { name: '按单号查找' })).toHaveValue(nurseryFor(code));
  await expect(page.getByRole('combobox', { name: '苗圃' })).toHaveValue(nurseryFor(code));
  await expect(page.getByRole('tab', { name: /^在养/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('combobox', { name: '排序' })).toHaveValue('checkin_asc');
  await expect(page.getByRole('combobox', { name: '每页条数' })).toHaveValue('20');
  for (let i = 0; i < 5; i += 1) {
    await expect(listRows(page).nth(i)).toContainText(ids[20 + i]);
    await expect(listRows(page).nth(i)).toContainText(spaced(phone));
    await expect(listRows(page).nth(i)).toContainText('在养');
  }
  await page.getByRole('navigation', { name: '分页' }).getByRole('link', { name: '上一页' }).click();
  await expect(listRows(page)).toHaveCount(20);
  await expect(listRows(page).first()).toContainText(ids[0]);

  // AC6：点进园日列头切换为从新到旧，回到第 1 页、跨页顺序随之改变
  await page.getByRole('navigation', { name: '分页' }).getByRole('link', { name: '第 2 页' }).click();
  await expect(listRows(page)).toHaveCount(5);
  await page.getByRole('button', { name: '进园日 ↑' }).click();
  await expect(page.getByRole('columnheader', { name: '进园日 ↓' })).toHaveAttribute('aria-sort', 'descending');
  await expect(page).not.toHaveURL(/page=/);
  await expect(listRows(page)).toHaveCount(20);
  await expect(listRows(page).first()).toContainText(ids[24]);
  await page.getByRole('navigation', { name: '分页' }).getByRole('link', { name: '第 2 页' }).click();
  await expect(listRows(page).last()).toContainText(ids[0]);
});

test('004 AC17 电话 + 苗圃 + 单号时各状态标签张数与点开后的行数一致', async ({ page, context }) => {
  const code = `${P}T`;
  const phone = phoneFor(code);
  const nov = { orderedOn: '2026-11-01', checkIn: '2026-11-01' };
  await make(code, [
    { customerPhone: phone, pickupDate: '2027-01-31' }, { customerPhone: phone, pickupDate: '2027-01-31' }, { customerPhone: phone, pickupDate: '2027-01-31' },
    { customerPhone: phone, pickupDate: '2026-11-25' }, { customerPhone: phone, pickupDate: '2026-11-26' },
    { customerPhone: phoneFor(code, 1), pickupDate: '2027-01-31' },
  ].map((o) => ({ ...nov, ...o })));
  const [v] = await make(code, [{ ...nov, customerPhone: phone, pickupDate: '2027-01-31' }]);
  await seed('sup', '2026-11-28', (api) => api.post(`/api/orders/${v}/void`, { reason: '核验作废' }));
  await setNow(context, page, at('2026-11-28'), 'front');
  await page.goto('/orders');
  await search(page, { phone, q: nurseryFor(code), nursery: nurseryFor(code) });
  const expected = { 全部: 6, 在养: 3, 待取: 2, 代管: 0, 待处置: 0, 已结束: 0, 已作废: 1 };
  for (const [label, n] of Object.entries(expected)) await expect(page.getByRole('tab', { name: `${label} ${n}` })).toBeVisible();
  for (const [label, n] of Object.entries(expected)) {
    await page.getByRole('tab', { name: `${label} ${n}` }).click();
    await expect(page.getByRole('tab', { name: `${label} ${n}` })).toHaveAttribute('aria-selected', 'true');
    await expect(listRows(page)).toHaveCount(n);
    await total(page, n);
  }
});

test('004 AC-103、AC-111 从详情“← 返回列表”回到原来的条件、页码、每页条数与排序；退出再登录、从导航打开时恢复默认', async ({ page, context }) => {
  const code = `${P}B`;
  const phone = phoneFor(code);
  const ids = await make(code, Array.from({ length: 22 }, (_, i) => ({
    customerPhone: phone, orderedOn: day(11, i + 1), checkIn: day(11, i + 1), pickupDate: '2027-01-31',
  })));
  await setNow(context, page, at('2026-11-28'), 'front');
  await page.goto('/orders');
  await search(page, { phone, q: nurseryFor(code), nursery: nurseryFor(code) });
  await page.getByRole('tab', { name: /^在养/ }).click();
  await page.getByRole('combobox', { name: '排序' }).selectOption('checkin_asc');
  await expect(listRows(page).first()).toContainText(ids[0]);
  await page.getByRole('navigation', { name: '分页' }).getByRole('link', { name: '第 2 页' }).click();
  await expect(listRows(page)).toHaveCount(2);
  const listUrl = page.url();
  await page.getByRole('link', { name: `查看 ${ids[21]}` }).click();
  await expect(page.getByRole('heading', { level: 1, name: ids[21] })).toBeVisible();
  await page.getByRole('link', { name: '← 返回列表' }).click();
  await expect(page).toHaveURL(listUrl);
  await expect(listRows(page)).toHaveCount(2);
  await expect(page.getByRole('searchbox', { name: '按客户电话查找' })).toHaveValue(phone);
  await expect(page.getByRole('tab', { name: /^在养/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('combobox', { name: '排序' })).toHaveValue('checkin_asc');
  await expect(page.getByRole('navigation', { name: '分页' }).locator('[aria-current="page"]')).toHaveText('2');

  // 改每页 50 后从顶部导航打开列表：恢复默认
  await page.getByRole('combobox', { name: '每页条数' }).selectOption('50');
  await expect(listRows(page)).toHaveCount(22);
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '寄养单', exact: true }).click();
  await expect(page).toHaveURL(/\/orders$/);
  await expect(page.getByRole('combobox', { name: '每页条数' })).toHaveValue('20');
  await expect(page.getByRole('combobox', { name: '排序' })).toHaveValue('checkin_desc');

  // 退出再登录：返回列表也回到默认
  await page.goto(`/orders?q=${nurseryFor(code)}&pageSize=50&sort=checkin_asc`);
  await expect(listRows(page)).toHaveCount(22);
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByRole('textbox', { name: '账号' }).fill(USERS.front.login);
  await page.getByLabel('密码').fill(USERS.front.password);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(/\/orders$/);
  await expect(page.getByRole('combobox', { name: '每页条数' })).toHaveValue('20');
  await expect(page.getByRole('combobox', { name: '排序' })).toHaveValue('checkin_desc');
  await page.goto(`/orders/${ids[0]}`);
  await expect(page.getByRole('link', { name: '← 返回列表' })).toHaveAttribute('href', '/orders');
});
