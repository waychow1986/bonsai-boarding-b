// 007 交接凭条（编码计划 8.3）：经页面操作；每个用例自造自清（用例码前缀 RC），“今天”由测试时钟指定。
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import {
  at, cleanup, clockHeaders, createLegacyOrder, createOrder, NSUP_NURSERY, nurseryFor, phoneFor, prefixFor, seed, setNow, USERS,
} from './support/env.mjs';

const P = 'RC';
const CODES = [];
const code = (c) => { CODES.push(`${P}${c}`); return `${P}${c}`; };
test.afterAll(async () => {
  for (const c of CODES) await cleanup(c);
});

const RECEIPT = '[aria-label="交接凭条"]';
const POTS3 = [{ diameterCm: 42, dailyPrice: 6 }, { diameterCm: 30, dailyPrice: 4 }, { diameterCm: 58.5, dailyPrice: 6 }];
const mask = (p) => `${p.slice(0, 3)}****${p.slice(-4)}`;
const squash = (s) => s.replace(/\s+/g, ' ').trim();

async function post(who, date, path, data) {
  return seed(who, date, async (api) => {
    const r = await api.post(path, data);
    if (r.status >= 300) throw new Error(`${path} ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  });
}
const getJson = (who, date, path) => seed(who, date, (api) => api.get(path));
const checkout = (id, date) => post('front', date, `/api/orders/${encodeURIComponent(id)}/checkout`, { date });
const voidIt = (id, date) => post('sup', date, `/api/orders/${encodeURIComponent(id)}/void`, { reason: '下错了' });

// 待处置：约定取回日 2026-12-10，两次通知相隔 ≥ 5 天，2027-01-17 主管转待处置
async function makePending(c) {
  const id = await createOrder(c);
  await post('front', '2026-12-10', `/api/orders/${id}/notices`, { date: '2026-12-10' });
  await post('front', '2026-12-15', `/api/orders/${id}/notices`, { date: '2026-12-15' });
  await post('sup', '2027-01-17', `/api/orders/${id}/transfer`, {});
  return id;
}

async function receiptItems(scope) {
  await scope.locator(RECEIPT).waitFor();
  return scope.locator(`${RECEIPT} section`).evaluateAll((sections) => sections.map((s) => ({
    label: s.getAttribute('aria-label'),
    head: [...s.querySelectorAll('p')].map((p) => p.innerText.replace(/\s+/g, ' ').trim()),
    due: s.querySelector('.due') ? s.querySelector('.due').innerText.replace(/\s+/g, ' ').trim() : null,
    pairs: [...s.querySelectorAll('dt')].map((dt) => [dt.innerText.replace(/\s+/g, ' ').trim(), dt.nextElementSibling.innerText.replace(/\s+/g, ' ').trim()]),
  })));
}

test('007 AC1 前台和主管在四种可生成的状态下看到入口并打开凭条', async ({ page, context }) => {
  const c = code('1');
  const id = await createOrder(c);
  const pend = await makePending(c);
  const nsupId = await createOrder(c, { nursery: nurseryFor(`${c}N`) });
  CODES.push(`${c}N`);
  const cases = [[id, '2026-12-05', '在养'], [id, '2026-12-12', '待取'], [id, '2026-12-31', '代管'], [pend, '2027-01-18', '待处置']];
  for (const who of ['front', 'sup']) {
    for (const [oid, date, label] of cases) {
      await setNow(context, page, at(date), who);
      await page.goto(`/orders/${oid}`);
      await expect(page.getByLabel('状态').first()).toHaveText(label);
      await page.getByRole('link', { name: '生成交接凭条' }).click();
      await expect(page).toHaveURL(new RegExp(`/orders/${oid}/receipt$`));
      await expect(page.getByRole('heading', { level: 1, name: '交接凭条' })).toBeVisible();
      await expect(page.locator(RECEIPT)).toBeVisible();
      await expect(page.locator(RECEIPT).getByText('寄养交接单', { exact: true })).toHaveCount(2);
      expect(context.pages()).toHaveLength(1);
    }
  }
  // P-2：带所属苗圃的主管对其他苗圃的单子同样能生成
  await setNow(context, page, at('2026-12-05'), 'nsup');
  expect(nurseryFor(`${c}N`)).not.toBe(NSUP_NURSERY);
  await page.goto(`/orders/${nsupId}`);
  await page.getByRole('link', { name: '生成交接凭条' }).click();
  await expect(page.locator(RECEIPT)).toContainText('核验苗圃主管');
});

test('007 AC2 客户联的内容与详情页一致', async ({ page, context }) => {
  const c = code('2');
  const id = await createOrder(c, { pickupDate: '2027-01-15', checkIn: '2026-12-02', pots: POTS3 });
  await setNow(context, page, at('2026-12-31'), 'front');
  await page.goto(`/orders/${id}`);
  const basic = page.getByRole('region', { name: '基本信息' });
  await expect(basic).toContainText('2027年1月15日');
  await expect(basic).toContainText('2026年12月2日');
  await expect(basic).toContainText(nurseryFor(c));
  await expect(page.getByRole('region', { name: '客户信息' })).toContainText(`核验客户${c}`);
  await page.getByRole('link', { name: '生成交接凭条' }).click();
  const [keep, give] = await receiptItems(page);
  expect(give.label).toBe('客户联');
  expect(give.head).toEqual(['寄养交接单', '客户联', id]);
  expect(give.due).toBe('约定取回日 2027年1月15日');
  expect(give.pairs).toEqual([
    ['苗圃', nurseryFor(c)],
    ['客户姓名', `核验客户${c}`],
    ['客户电话', mask(phoneFor(c))],
    ['进园日', '2026年12月2日'],
    ['盆数', '3 盆'],
    ['盆径 （厘米）', '1号 42 2号 30 3号 58.5'],
    ['开凭条日期', '2026年12月31日'],
    ['办理人', USERS.front.name],
  ]);
  expect(keep.label).toBe('留存联');
});

test('007 AC3 上半部分为留存联、中间有撕开虚线', async ({ page, context }) => {
  const c = code('3');
  const id = await createOrder(c, { pots: Array.from({ length: 6 }, (_, i) => ({ diameterCm: 20 + i, dailyPrice: 4 })) });
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto(`/orders/${id}/receipt`);
  const [keep, give] = await receiptItems(page);
  expect(keep.label).toBe('留存联');
  expect(keep.head).toEqual(['寄养交接单', '留存联 · 苗圃留存', id]);
  expect(keep.due).toBeNull();
  expect(keep.pairs.map(([k]) => k)).toEqual(['盆数', '盆径 （厘米）']);
  expect(keep.pairs[1][1]).toBe(give.pairs.find(([k]) => k === '盆径 （厘米）')[1]);
  const sep = page.locator(RECEIPT).getByRole('separator');
  await expect(sep).toHaveText('✂ 沿虚线撕开 · 上联苗圃留存，下联交客户');
  const yKeep = (await page.getByRole('region', { name: '留存联' }).boundingBox()).y;
  const ySep = (await sep.boundingBox()).y;
  const yGive = (await page.getByRole('region', { name: '客户联' }).boundingBox()).y;
  expect(yKeep < ySep && ySep < yGive).toBe(true);
  // 每行 4 盆：第 5 盆换到下一行
  const ys = await page.getByRole('region', { name: '留存联' }).locator('.pots span').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(ys.slice(0, 4)).size).toBe(1);
  expect(ys[4]).toBeGreaterThan(ys[0]);
});

test('007 AC4 打印只有凭条，纸宽 76 毫米、页边距 3 毫米', async ({ page, context }) => {
  const c = code('4');
  const id = await createOrder(c);
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.addInitScript(() => { window.__prints = 0; window.print = () => { window.__prints += 1; }; });
  await page.goto(`/orders/${id}/receipt`);
  await page.getByRole('button', { name: '打印' }).click();
  expect(await page.evaluate(() => window.__prints)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator(RECEIPT)).toBeVisible();
  for (const loc of [page.locator('.topbar'), page.getByRole('navigation'), page.getByRole('link', { name: `← 返回 ${id}` }),
    page.getByRole('button', { name: '打印' }), page.getByRole('link', { name: '下载' }), page.getByRole('heading', { name: '交接凭条' }),
    page.getByText('下载留底'), page.getByText('← 76 毫米 →')]) await expect(loc).toBeHidden();
  const rule = await page.evaluate(() => {
    for (const sheet of document.styleSheets) for (const r of sheet.cssRules) if (r instanceof CSSPageRule) return { size: r.style.size, margin: r.style.margin };
    return null;
  });
  expect(rule).toEqual({ size: '76mm 297mm', margin: '3mm' });
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  const box = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(pdf);
  const mm = (pt) => (Number(pt) * 25.4) / 72;
  expect(Math.abs(mm(box[1]) - 76)).toBeLessThan(0.5);
});

test('007 AC5 下载的文件名与内容与屏幕上的凭条一致', async ({ page, context, browser }) => {
  const c = code('5');
  const id = await createOrder(c, { pots: POTS3 });
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto(`/orders/${id}/receipt`);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '下载' }).click()]);
  expect(download.suggestedFilename()).toBe(`${id}_hx.html`);
  await expect(page).toHaveURL(new RegExp(`/orders/${id}/receipt$`));
  const screenText = squash(await page.locator(RECEIPT).innerText());
  const screenItems = await receiptItems(page);
  const html = await readFile(await download.path(), 'utf8');
  const filePage = await (await browser.newContext()).newPage();
  await filePage.setContent(html);
  expect(squash(await filePage.locator(RECEIPT).innerText())).toBe(screenText);
  expect(await receiptItems(filePage)).toEqual(screenItems);
  await expect(filePage.locator(RECEIPT).getByRole('separator')).toHaveText('✂ 沿虚线撕开 · 上联苗圃留存，下联交客户');
  expect(await filePage.title()).toBe(`寄养交接单 ${id}`);
  await filePage.context().close();
});

test('007 AC6 财务看不到入口，直接打开凭条与下载地址拿不到凭条', async ({ page, context }) => {
  const c = code('6');
  const open = await createOrder(c);
  const closed = await createOrder(c);
  await checkout(closed, '2026-12-05');
  await setNow(context, page, at('2026-12-06'), 'fin');
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  for (const id of [open, closed]) {
    await page.goto(`/orders/${id}`);
    await expect(page.getByRole('heading', { level: 1, name: id })).toBeVisible();
    await expect(page.getByText('生成交接凭条')).toHaveCount(0);
    await expect(page.locator('#receipt-note')).toHaveCount(0);
    for (const path of [`/orders/${id}/receipt`, `/api/orders/${id}/receipt/file`]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: '只有前台和主管能生成交接凭条' })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/orders/${id}/receipt$`));
      await expect(page.getByRole('link', { name: `← 返回 ${id}` })).toBeVisible();
      await expect(page.locator(RECEIPT)).toHaveCount(0);
      await expect(page.getByRole('button', { name: '打印' })).toHaveCount(0);
    }
  }
  expect(downloads).toBe(0);
});

test('007 AC7 屏幕、打印与下载文件中都只有脱敏电话', async ({ page, context }) => {
  const c = code('7');
  const phone = phoneFor(c);
  const id = await createOrder(c);
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('region', { name: '客户信息' })).toContainText(`${phone.slice(0, 3)} ${phone.slice(3, 7)} ${phone.slice(7)}`);
  const apiResp = page.waitForResponse((r) => r.url().endsWith(`/api/orders/${id}/receipt`));
  await page.getByRole('link', { name: '生成交接凭条' }).click();
  const apiText = await (await apiResp).text();
  await expect(page.locator(RECEIPT)).toContainText(mask(phone));
  expect(await page.content()).not.toContain(phone);
  expect(apiText).toContain(mask(phone));
  expect(apiText).not.toContain(phone);
  await page.emulateMedia({ media: 'print' });
  const printed = await page.locator(RECEIPT).innerText();
  expect(printed).toContain(mask(phone));
  expect(printed).not.toContain(phone);
  await page.emulateMedia({ media: 'screen' });
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '下载' }).click()]);
  const html = await readFile(await download.path(), 'utf8');
  expect(html).toContain(mask(phone));
  expect(html).not.toContain(phone);
});

test('007 AC8 已结束和已作废的单子不能生成', async ({ page, context }) => {
  const c = code('8');
  const out = await createOrder(c);
  await checkout(out, '2026-12-05');
  const ren = await createOrder(c);
  await post('front', '2026-12-12', `/api/orders/${ren}/renewals`, { renewDate: '2026-12-12', pickupDate: '2027-01-10' });
  const vo = await createOrder(c);
  await voidIt(vo, '2026-12-05');
  const cases = [
    [out, '已结束的寄养单不能生成交接凭条', '这张寄养单已结束（已出园），不能生成交接凭条'],
    [ren, '已结束的寄养单不能生成交接凭条', '这张寄养单已结束（已续寄），不能生成交接凭条'],
    [vo, '已作废的寄养单不能生成交接凭条', '这张寄养单已作废，不能生成交接凭条'],
  ];
  await setNow(context, page, at('2026-12-20'), 'front');
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  for (const [id, note, reason] of cases) {
    await page.goto(`/orders/${id}`);
    const btn = page.getByRole('button', { name: '生成交接凭条' });
    await expect(btn).toBeDisabled();
    await expect(page.locator('#receipt-note')).toHaveText(note);
    await expect(btn).toHaveAttribute('aria-describedby', 'receipt-note');
    await expect(page.getByRole('link', { name: '生成交接凭条' })).toHaveCount(0);
    for (const path of [`/orders/${id}/receipt`, `/api/orders/${id}/receipt/file`]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: reason })).toBeVisible();
      await expect(page.getByRole('link', { name: `← 返回 ${id}` })).toBeVisible();
      await expect(page.locator(RECEIPT)).toHaveCount(0);
    }
  }
  expect(downloads).toBe(0);
});

const ownState = (body) => {
  const { moveTargets, ...actions } = body.actions;
  return { ...body, actions };
};

test('007 AC9 生成、打印、下载后寄养单没有变化', async ({ page, context }) => {
  const c = code('9');
  const id = await createOrder(c);
  await post('front', '2026-12-12', `/api/orders/${id}/notices`, { date: '2026-12-12' });
  const before = await getJson('front', '2026-12-12', `/api/orders/${id}`);
  await setNow(context, page, at('2026-12-12'), 'front');
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto(`/orders/${id}`);
  const records = await page.getByRole('region', { name: '客户信息' }).locator('li').count();
  await page.getByRole('link', { name: '生成交接凭条' }).click();
  await page.getByRole('button', { name: '打印' }).click();
  await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '下载' }).click()]);
  const after = await getJson('front', '2026-12-12', `/api/orders/${id}`);
  expect(after.status).toBe(200);
  // actions.moveTargets 列的是环境里全部其他苗圃（可转入的去处），同一环境上并行的用例会新增苗圃，
  // 不属于这张单的数据：比较前去掉，其余字段（状态、日期、盆栽、金额、结算、客户信息、通知、可办理的操作）逐项相等
  expect(ownState(after.body)).toEqual(ownState(before.body));
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('region', { name: '客户信息' }).locator('li')).toHaveCount(records);
});

test('007 AC-101 没有客户信息的旧单印“未登记”', async ({ page, context }) => {
  const c = code('L');
  const id = await createLegacyOrder(c, `${prefixFor(c)}OLD1`);
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto(`/orders/${id}/receipt`);
  const give = (await receiptItems(page))[1];
  expect(give.pairs.find(([k]) => k === '客户姓名')[1]).toBe('未登记');
  expect(give.pairs.find(([k]) => k === '客户电话')[1]).toBe('未登记');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '下载' }).click()]);
  const html = await readFile(await download.path(), 'utf8');
  expect(html).toContain('<dt>客户姓名</dt><dd><span class="none">未登记</span></dd>');
  expect(html).toContain('<dt>客户电话</dt><dd><span class="none">未登记</span></dd>');
});

test('007 AC-102 用原单号打开凭条页印现在的单号', async ({ page, context }) => {
  const c = code('M');
  const to = nurseryFor(`${c}T`);
  CODES.push(`${c}T`);
  await createOrder(`${c}T`); // 转入苗圃须是系统里已有的苗圃
  const old = await createOrder(c);
  const moved = await post('front', '2026-12-05', `/api/orders/${old}/moves`, { nursery: to });
  const now = moved.id;
  expect(now).not.toBe(old);
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto(`/orders/${old}/receipt`);
  await expect(page.getByRole('status')).toHaveText(`${old} 是转苗圃前的原单号，已停用；凭条按现在的单号 ${now} 生成，下载的文件名也用现在的单号。`);
  const [keep, give] = await receiptItems(page);
  expect(keep.head[2]).toBe(now);
  expect(give.head[2]).toBe(now);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '下载' }).click()]);
  expect(download.suggestedFilename()).toBe(`${now}_hx.html`);
});

test('007 AC-103 单号不存在', async ({ page, context }) => {
  const missing = `${prefixFor(code('X'))}NONE`;
  await setNow(context, page, at('2026-12-05'), 'front');
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  for (const path of [`/orders/${missing}/receipt`, `/api/orders/${missing}/receipt/file`]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: `没有找到寄养单 ${missing}` })).toBeVisible();
    await expect(page.getByRole('link', { name: '← 返回列表' })).toBeVisible();
    await expect(page.locator(RECEIPT)).toHaveCount(0);
  }
  expect(downloads).toBe(0);
});

test('007 AC-104 打开凭条页后单子出园，再点下载', async ({ page, context }) => {
  const c = code('O');
  const id = await createOrder(c);
  await setNow(context, page, at('2026-12-06'), 'front');
  await page.goto(`/orders/${id}/receipt`);
  await expect(page.locator(RECEIPT)).toBeVisible();
  await post('sup', '2026-12-06', `/api/orders/${id}/checkout`, { date: '2026-12-06' });
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await page.getByRole('link', { name: '下载' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '这张寄养单已结束（已出园），不能生成交接凭条' })).toBeVisible();
  await expect(page.locator(RECEIPT)).toHaveCount(0);
  expect(downloads).toBe(0);
});

test('007 AC-105 AC-106 接口的查询参数与版本头', async ({ request }) => {
  const c = code('Q');
  const id = await createOrder(c);
  const headers = clockHeaders(at('2026-12-05'));
  const s = await request.post('/api/session', { headers, data: { login: USERS.front.login, password: USERS.front.password } });
  const cookie = s.headers()['set-cookie'].split(';')[0];
  for (const path of [`/api/orders/${id}/receipt`, `/api/orders/${id}/receipt/file`]) {
    const bad = await request.get(`${path}?zz=hidden-value`, { headers: { ...headers, Cookie: cookie, Accept: 'application/json' } });
    expect(bad.status()).toBe(400);
    const text = await bad.text();
    expect(JSON.parse(text).error).toMatchObject({ code: 'INVALID_QUERY', param: 'zz', reason: '不认识的参数' });
    expect(text).not.toContain('hidden-value');
    const ok = await request.get(path, { headers: { ...headers, Cookie: cookie } });
    expect(ok.status()).toBe(200);
    expect(ok.headers()['x-receipt-ver']).toBe('1');
  }
});

test('007 AC-108 AC-109 未登录转登录页，可重复生成与下载', async ({ page, context }) => {
  const c = code('R');
  const id = await createOrder(c);
  await context.setExtraHTTPHeaders(clockHeaders(at('2026-12-05')));
  await context.clearCookies();
  await page.goto(`/orders/${id}/receipt`);
  await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(`/orders/${id}/receipt`)}`));
  await page.getByRole('textbox', { name: '账号' }).fill(USERS.front.login);
  await page.getByLabel('密码').fill(USERS.front.password);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}/receipt$`));
  await expect(page.locator(RECEIPT)).toBeVisible();
  const texts = [];
  for (let i = 0; i < 2; i += 1) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '下载' }).click()]);
    texts.push(await readFile(await download.path(), 'utf8'));
  }
  expect(texts[1]).toBe(texts[0]);
  expect(texts[0]).toContain('<dt>办理人</dt><dd>核验前台</dd>');
  await page.reload();
  await expect(page.locator(RECEIPT)).toBeVisible();
});

test('007 AC-110 18 盆与 50 个字的姓名全部印出且不超宽', async ({ page, context }) => {
  const c = code('B');
  const name = '上官明月青松园艺工作室代收人欧阳慧琳'.padEnd(50, '园');
  expect([...name]).toHaveLength(50);
  const id = await createOrder(c, { customerName: name, pots: Array.from({ length: 18 }, (_, i) => ({ diameterCm: 60 - i, dailyPrice: 4 })) });
  await setNow(context, page, at('2026-12-05'), 'front');
  await page.goto(`/orders/${id}/receipt`);
  const [keep, give] = await receiptItems(page);
  const expected = Array.from({ length: 18 }, (_, i) => `${i + 1}号 ${60 - i}`).join(' ');
  expect(keep.pairs[1][1]).toBe(expected);
  expect(give.pairs.find(([k]) => k === '盆径 （厘米）')[1]).toBe(expected);
  expect(give.pairs.find(([k]) => k === '客户姓名')[1]).toBe(name);
  await page.emulateMedia({ media: 'print' });
  const overflow = await page.locator(RECEIPT).evaluate((el) => [el, ...el.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0).length);
  expect(overflow).toBe(0);
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  const box = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(pdf);
  expect(Math.abs((Number(box[1]) * 25.4) / 72 - 76)).toBeLessThan(0.5);
});


// 核验退回（AC-110）：序号两位数、盆径带小数时，每行第 4 格曾超出 70 毫米凭条右边界，打印时被截断。
// 屏幕、打印媒体与下载文件里，每一格盆径都要完整落在凭条之内。
async function potCellsOutside(scope) {
  return scope.locator(RECEIPT).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [...el.querySelectorAll('.pots span')]
      .filter((s) => { const b = s.getBoundingClientRect(); return b.right > r.right + 0.5 || b.left < r.left - 0.5 || s.scrollWidth > s.clientWidth + 1; })
      .map((s) => s.textContent);
  });
}

test('007 AC-110 两位数序号与带小数的盆径不超出凭条', async ({ page, context, browser }) => {
  const c = code('W');
  const half = [45.5, 42.5, 40.5, 38.5, 36.5, 35.5, 34.5, 33.5, 32.5, 31.5, 30.5, 28.5];
  const wide = Array.from({ length: 18 }, (_, i) => (i === 17 ? 120.75 : 130.25 - i));
  for (const diameters of [half, wide]) {
    const id = await createOrder(c, { pots: diameters.map((d) => ({ diameterCm: d, dailyPrice: 4 })) });
    await setNow(context, page, at('2026-12-05'), 'front');
    await page.emulateMedia({ media: 'screen' });
    await page.goto(`/orders/${id}/receipt`);
    const [keep, give] = await receiptItems(page);
    const expected = diameters.map((d, i) => `${i + 1}号 ${d}`).join(' ');
    expect(squash(keep.pairs[1][1])).toBe(expected);
    expect(squash(give.pairs.find(([k]) => k === '盆径 （厘米）')[1])).toBe(expected);
    expect(await potCellsOutside(page)).toEqual([]);
    await page.emulateMedia({ media: 'print' });
    expect(await potCellsOutside(page)).toEqual([]);
    await page.emulateMedia({ media: 'screen' });
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '下载' }).click()]);
    const html = await readFile(await download.path(), 'utf8');
    const file = await browser.newPage();
    await file.setContent(html);
    expect(await potCellsOutside(file)).toEqual([]);
    await file.emulateMedia({ media: 'print' });
    expect(await potCellsOutside(file)).toEqual([]);
    await file.close();
  }
});
