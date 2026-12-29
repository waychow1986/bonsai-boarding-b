// 005 几张单一起结账（编码计划 10.3）。标题以“005 ”开头，且不含冒烟集的筛选串。
import { test, expect } from '@playwright/test';
import { at, cleanup, nurseryFor, orderBody, phoneFor, seed, setNow } from './support/env.mjs';

const P = 'JT';
test.afterAll(() => cleanup(P));

const TODAY = '2026-12-12';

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
const candidate = (page, id) => page.getByRole('list', { name: '候选单' }).locator('li', { hasText: id });

test('005 AC7、AC-105、AC-106 前台从详情进入一起结账：候选、按单号添加、不能预览的提示、预览、确认、各单详情；再办一次得到不同编号', async ({ page, context }) => {
  const code = `${P}A`;
  const a = await create(code);
  const b = await create(code, { pots: [{ diameterCm: 40, dailyPrice: 5 }] });
  const late = await create(code, { pickupDate: '2026-12-10' }, '2026-12-08');
  const otherPhone = await create(code, { customerPhone: phoneFor(code, 9) });
  const otherNursery = await create(`${code}O`, { customerPhone: phoneFor(code) });
  const single = await create(code);
  await setNow(context, page, at(TODAY), 'front');
  await page.goto(`/orders/${a}`);
  await page.getByRole('link', { name: '一起结账' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/orders/${a}/together$`));
  await expect(page.getByRole('heading', { name: '一起结账', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: `← 返回 ${a}` })).toBeVisible();
  await expect(page.getByLabel('出园日')).toHaveValue(TODAY);
  // 自动列出同一电话、同一苗圃还没结束的单；电话不同、其他苗圃的不列
  const list = page.getByRole('list', { name: '候选单' });
  await expect(list.locator('li')).toHaveCount(4);
  await expect(page.getByLabel(`选 ${a}`)).toBeChecked();
  for (const id of [b, late, single]) await expect(page.getByLabel(`选 ${id}`)).not.toBeChecked();
  await expect(list).not.toContainText(otherPhone);
  await expect(page.getByRole('status')).toHaveText('至少选 2 张单才能一起结账；只结一张请用“登记出园”。');
  await expect(page.getByRole('button', { name: '预览结算（1 张）' })).toBeDisabled();

  // 按单号添加的四种提示
  const add = async (v) => { await page.getByLabel('按单号添加').fill(v); await page.getByRole('button', { name: '添加' }).click(); };
  await add('');
  await expect(page.getByRole('alert')).toHaveText('请输入单号。');
  await add('NO-SUCH-1');
  await expect(page.getByRole('alert')).toHaveText('没有单号为 NO-SUCH-1 的寄养单。');
  await add(b);
  await expect(page.getByRole('alert')).toHaveText(`${b} 已经在上面的列表里了。`);
  await add(otherPhone);
  const spaced = (p) => `${p.slice(0, 3)} ${p.slice(3, 7)} ${p.slice(7)}`;
  await expect(page.getByRole('alert')).toHaveText(`${otherPhone} 不能一起结账：客户电话与 ${a}（${spaced(phoneFor(code))}）不同，不能一起结账。`);
  await expect(page.getByLabel(`选 ${otherPhone}`)).toBeDisabled();
  await add(otherNursery);
  await expect(page.getByRole('alert')).toContainText(`在 ${nurseryFor(`${code}O`)} 苗圃，与这次结账的 ${nurseryFor(code)} 苗圃不同，不能一起结账`);

  // 选了按所填出园日不能登记出园的单：保持勾选、写原因、不能预览
  await page.getByLabel(`选 ${b}`).check();
  await page.getByLabel(`选 ${late}`).check();
  await page.getByLabel('出园日').fill('2026-12-06');
  await page.getByLabel('出园日').dispatchEvent('change');
  await expect(candidate(page, late)).toContainText('出园日不能早于进园日');
  await expect(page.getByRole('status')).toHaveText('选中的单子里有 1 张在2026年12月6日不能登记出园（见上面的原因），请改出园日或取消勾选。');
  await expect(page.getByRole('button', { name: '预览结算（3 张）' })).toBeDisabled();
  await page.getByLabel(`选 ${late}`).uncheck();
  await page.getByLabel('出园日').fill(TODAY);
  await page.getByLabel('出园日').dispatchEvent('change');

  // 预览：各单合计与单独出园预览相同，合计为之和
  const pa = await (await page.request.get(`/api/orders/${a}/checkout-preview?date=${TODAY}`)).json();
  const pb = await (await page.request.get(`/api/orders/${b}/checkout-preview?date=${TODAY}`)).json();
  const sum = (Number(pa.total) + Number(pb.total)).toFixed(1);
  await page.getByRole('button', { name: '预览结算（2 张）' }).click();
  const dlg = page.getByRole('dialog', { name: '预览一起结账' });
  await expect(dlg.getByRole('heading')).toHaveText(`预览一起结账 · 2 张单 · 出园日 2026年12月12日`);
  await expect(dlg.locator('tr', { hasText: a })).toContainText(pa.total);
  await expect(dlg.locator('tr', { hasText: b }).first()).toContainText(pb.total);
  await expect(dlg).toContainText(`¥${sum}`);
  await expect(dlg).toContainText('各单各自结算、各自取整，合计为各单整单合计之和；确认后这 2 张单都进入“已结束”，不能撤销。系统不收款，请按合计线下收取。');
  await dlg.getByRole('button', { name: '确认一起结账' }).click();
  const prefix = `HJ26${nurseryFor(code)}`;
  await expect(page.getByRole('status')).toContainText(`已一起结账 ${prefix}001：2 张单，合计 ¥${sum}`);
  await expect(page.getByRole('table', { name: '这次结的单子' })).toContainText('已结束');

  // AC-105：两张单的详情各有“一起结账”一节；单独出园的没有
  for (const [id, other] of [[a, b], [b, a]]) {
    await page.goto(`/orders/${id}`);
    const sec = page.getByRole('region', { name: '一起结账' });
    await expect(sec.getByRole('heading')).toHaveText(`一起结账 ${prefix}001`);
    await expect(sec).toContainText(`${id}（本单）`);
    await expect(sec.getByRole('link', { name: other })).toBeVisible();
    await expect(sec).toContainText(`¥${sum}`);
    await expect(page.getByRole('region', { name: '结算明细' })).toBeVisible();
  }
  await post('front', TODAY, `/api/orders/${single}/checkout`, { date: TODAY });
  await page.goto(`/orders/${single}`);
  await expect(page.getByRole('region', { name: '一起结账' })).toHaveCount(0);

  // AC-106：再办一次得到不同编号；之后新建的单号接着流水
  const c = await create(code);
  const d = await create(code);
  const second = await post('sup', TODAY, '/api/joint-checkouts', { from: c, date: TODAY, orderIds: [c, d] });
  expect(second.jointCheckout.id).toBe(`${prefix}002`);
  const next = await create(code);
  expect(Number(next.slice(-4))).toBe(Number(d.slice(-4)) + 1);
});

test('005 AC-107 确认前单子已被一起结掉：再点确认被拒，结算与编号不变', async ({ page, context, browser }) => {
  const code = `${P}R`;
  const a = await create(code);
  const b = await create(code);
  await setNow(context, page, at(TODAY), 'sup');
  await page.goto(`/orders/${a}/together`);
  await page.getByLabel(`选 ${b}`).check();
  await page.getByRole('button', { name: '预览结算（2 张）' }).click();
  const dlg = page.getByRole('dialog', { name: '预览一起结账' });
  await expect(dlg).toBeVisible();
  // 同一次确认已在别处提交（例如浏览器后退后再点一次）
  const first = await post('front', TODAY, '/api/joint-checkouts', { from: a, date: TODAY, orderIds: [a, b] });
  await dlg.getByRole('button', { name: '确认一起结账' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('选中的单子里有 2 张在2026年12月12日不能一起结账');
  await expect(alert).toContainText(`${a}：已结束，不能再登记出园`);
  const d = await (await page.request.get(`/api/orders/${a}`)).json();
  expect(d.jointCheckout.id).toBe(first.jointCheckout.id);
  expect(d.jointCheckout.count).toBe(2);
});
