// 005 月度对账单（编码计划 10.3）。标题以“005 ”开头，且不含冒烟集的筛选串（AC14、AC10、002 AC-9、002 AC-4、004 AC11、004 AC7）。
// 每个用例用自己的苗圃代码造数、结束时清理；月份由测试时钟指定，断言只针对本用例苗圃的对账单。
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { at, burnSerial, cleanup, createLegacySettledOrder, nurseryFor, orderBody, seed, setNow } from './support/env.mjs';
import { readSheet } from '../support/xlsx-read.mjs';

const P = 'ST';
test.afterAll(() => cleanup(P));

const TODAY = '2027-01-05';
const table = (page) => page.getByRole('table', { name: '对账单' });

async function post(who, date, path, body) {
  return seed(who, date, async (api) => {
    const r = await api.post(path, body);
    if (r.status >= 300) throw new Error(`${path} ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  });
}
const create = async (code, over = {}, date = '2026-12-01') => (await post('front', date, '/api/orders', orderBody(code, {
  orderedOn: date, checkIn: date, pickupDate: '2026-12-03', ...over,
}))).id;
const checkout = (id, date, today = date) => post('front', today, `/api/orders/${encodeURIComponent(id)}/checkout`, { date });
const renew = async (id, date, pickupDate) => (await post('front', date, `/api/orders/${encodeURIComponent(id)}/renewals`, { renewDate: date, pickupDate })).id;
const voidIt = (id, date) => post('sup', date, `/api/orders/${encodeURIComponent(id)}/void`, { reason: '核验作废' });

// 本苗圃 12 月：应收行 0001、0008（续寄单作废）、0011（续寄链链尾）、0013；断号 0002～0004（11 月结算，合并）、0005 作废、
// 0006 并入续寄链、0007 还没结算、0009 号已用掉、0010 转苗圃、0012 作废的续寄单
async function seedGaps(code) {
  const other = nurseryFor(`${code}O`);
  await create(`${code}O`); // 转入苗圃要先有单子
  const s = {};
  s.r1 = await create(code);
  s.f = [];
  for (let i = 0; i < 3; i += 1) s.f.push(await create(code, { pickupDate: '2026-11-05' }, '2026-11-01'));
  s.v = await create(code);
  s.a = await create(code);
  s.u = await create(code, { pickupDate: '2027-12-31' }); // 到 2027 年底都是“在养”（下载请求不带测试时钟，按真实的今天判断）
  s.c = await create(code);
  s.unused = await burnSerial(code);
  s.m = await create(code);
  s.b = await renew(s.a, '2026-12-05', '2026-12-10');
  s.d = await renew(s.c, '2026-12-04', '2026-12-20');
  s.last = await create(code, { pots: [{ diameterCm: 42, dailyPrice: '3.085' }] });
  await checkout(s.r1, '2026-12-03');
  for (const id of s.f) await checkout(id, '2026-11-08');
  await voidIt(s.v, '2026-12-02');
  await checkout(s.b, '2026-12-12');
  await voidIt(s.d, '2026-12-06');
  s.mNew = (await post('front', '2026-12-02', `/api/orders/${s.m}/moves`, { nursery: other })).id;
  await checkout(s.last, '2026-12-20');
  return s;
}

const statementUrl = (code, month) => `/statements?nursery=${encodeURIComponent(nurseryFor(code))}&month=${month}`;

test('005 AC1、AC5、AC-109 应收行按单号排列：续寄链只在链尾，续寄单作废列在原单；其他月份、其他苗圃、未结算、作废不在应收行；单号可点开', async ({ page, context }) => {
  const code = `${P}A`;
  const s = await seedGaps(code);
  const elsewhere = await create(`${code}O`);
  await checkout(elsewhere, '2026-12-10');
  await setNow(context, page, at(TODAY), 'fin');
  await page.goto(statementUrl(code, '2026-12'));
  await expect(page.getByRole('heading', { name: '对账单', level: 1 })).toBeVisible();
  const rows = table(page).locator('tbody tr:not(.grp):not(.gap):not(.fold)');
  await expect(rows).toHaveCount(4);
  expect(await rows.evaluateAll((trs) => trs.map((tr) => tr.cells[0].textContent.trim()))).toEqual([s.r1, s.c, s.b, s.last]);
  // 应收行与接口一致
  const api = await (await page.request.get(`/api/statements?nursery=${encodeURIComponent(nurseryFor(code))}&month=2026-12`)).json();
  const apiRows = api.groups.flatMap((g) => g.items).filter((x) => x.type === 'row').map((x) => x.id);
  expect(apiRows).toEqual([s.r1, s.c, s.b, s.last]);
  const bRow = table(page).locator('tr:not(.gap)', { has: page.getByRole('link', { name: s.b, exact: true }) }).first();
  await expect(bRow).toContainText(`续寄链 ${s.a} → ${s.b}，整条链合并结算一次`);
  const cRow = table(page).locator('tr', { hasText: `续寄单 ${s.d} 已作废` });
  await expect(cRow).toContainText('按续寄日 12月4日出园结算');
  // 其他苗圃的单不在这里
  await expect(table(page).getByText(elsewhere)).toHaveCount(0);
  // AC-109：断号中有单子的号可点开详情；号已用掉的没有链接
  await expect(table(page).getByRole('link', { name: s.unused, exact: true })).toHaveCount(0);
  await expect(table(page).locator('tr.gap', { hasText: s.unused })).toContainText('号已用掉，没有对应的寄养单');
  await table(page).getByRole('link', { name: s.a, exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/orders/${s.a}$`));
  await page.goBack();
  await table(page).getByRole('link', { name: s.mNew, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(s.mNew);
});

test('005 AC6 断号：六种说明与“作废”标签、组标题与上方汇总；同月结算的连续断号合成一行可逐个展开；没有缺号时写单号连续', async ({ page, context }) => {
  const code = `${P}G`;
  const s = await seedGaps(code);
  const lone = await create(`${code}N`);
  await checkout(lone, '2026-12-05');
  await setNow(context, page, at(TODAY), 'fin');
  await page.goto(statementUrl(code, '2026-12'));
  const prefix = s.r1.slice(0, -4);
  await expect(table(page).getByRole('rowheader').first()).toHaveText(`${prefix} 组 · ${s.r1}～${s.last} · 结算 4 张 · 断号 9 个（作废 2 个）`);
  const summary = page.getByRole('region', { name: '对账单汇总' });
  await expect(summary).toContainText('断号9 个其中作废 2 个');
  const gap = (id) => table(page).locator('tr.gap', { has: page.locator('td.id', { hasText: id }) });
  await expect(gap(s.v)).toContainText('断号作废12月2日 核验主管作废');
  await expect(gap(s.d)).toContainText(`作废12月6日 核验主管作废；这是 ${s.c} 的续寄单，原单按续寄日结算`);
  await expect(gap(s.a)).toContainText(`续寄后并入 ${s.b} 结算`);
  await expect(gap(s.u)).toContainText('还没结算 · 当前状态：在养');
  await expect(gap(s.m)).toContainText(`转苗圃，已换成新号 ${s.mNew}（${nurseryFor(`${code}O`)}）`);
  await expect(gap(s.unused)).toContainText('号已用掉，没有对应的寄养单');
  // 0002～0004 合成一行
  const fold = table(page).locator('tr.fold');
  await expect(fold).toContainText(`${s.f[0]}～${s.f[2]}`);
  await expect(fold).toContainText('共 3 个号，都在 2026年11月结算');
  for (const id of s.f) await expect(gap(id)).toBeHidden();
  await fold.getByRole('button', { name: '逐个展开' }).click();
  for (const id of s.f) await expect(gap(id)).toContainText('在 2026年11月结算（出园日 11月8日）');
  await fold.getByRole('button', { name: '收起' }).click();
  await expect(gap(s.f[0])).toBeHidden();
  // 没有缺号的苗圃
  await page.goto(statementUrl(`${code}N`, '2026-12'));
  await expect(table(page).getByRole('rowheader').first()).toContainText('单号连续，没有断号');
  await expect(page.getByRole('region', { name: '对账单汇总' })).toContainText('断号无单号连续，没有断号');
  await expect(table(page).locator('tr.gap')).toHaveCount(0);
});

test('005 AC2 补登上个月的出园日：出现在上个月的对账单、合计增加、标“补登”；本月没有它', async ({ page, context }) => {
  const code = `${P}B`;
  const keep = await create(code, { pickupDate: '2026-12-05' });
  await checkout(keep, '2026-12-06');
  await setNow(context, page, at('2027-01-06'), 'fin');
  await page.goto(statementUrl(code, '2026-12'));
  const tile = page.getByRole('region', { name: '对账单汇总' }).locator('.tile.main .value');
  await expect(tile).toHaveText('¥20.0');
  const late = await create(code, { pickupDate: '2026-12-05' });
  const done = await checkout(late, '2026-12-30', '2027-01-06');
  await page.reload();
  await expect(tile).toHaveText(`¥${(20 + Number(done.settlement.total)).toFixed(1)}`);
  await expect(table(page).locator('tr', { has: page.getByRole('link', { name: late, exact: true }) })).toContainText('补登 · 1月6日办理');
  await page.goto(statementUrl(code, '2027-01'));
  await expect(page.getByRole('status')).toContainText('2027年1月没有出园日在这个月的结算寄养单');
});

test('005 AC3、AC4 每行的拆分相加等于应收、等于详情页的整单合计；表底合计与上方应收合计相同', async ({ page, context }) => {
  const code = `${P}C`;
  const big = await create(code, { pots: [{ diameterCm: 45, dailyPrice: '3.085' }, { diameterCm: 30, dailyPrice: 4 }] });
  const custody = await create(code, { checkIn: '2026-11-20', orderedOn: '2026-11-20', pickupDate: '2026-11-22' }, '2026-11-20');
  const min = await create(code, { pickupDate: '2026-12-02' });
  const paused = await create(code, { pickupDate: '2026-12-20' });
  await post('front', '2026-12-02', `/api/orders/${paused}/pauses`, { start: '2026-12-04', end: '2026-12-07' });
  for (const [id, d] of [[big, '2026-12-09'], [custody, '2026-12-15'], [min, '2026-12-02'], [paused, '2026-12-10']]) await checkout(id, d);
  await setNow(context, page, at(TODAY), 'fin');
  await page.goto(statementUrl(code, '2026-12'));
  await expect(table(page).locator('tbody tr:not(.grp):not(.gap):not(.fold)')).toHaveCount(4);
  const rows = await table(page).locator('tbody tr:not(.grp):not(.gap):not(.fold)').evaluateAll((trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent.trim())));
  expect(rows).toHaveLength(4);
  const num = (t) => Number(t.replace('−', '-').replace('+', ''));
  let sum = 0;
  for (const r of rows) {
    const parts = r.slice(3, 8).map(num);
    const total = num(r[8]);
    expect(Math.abs(parts.reduce((a, b) => a + b, 0) - total)).toBeLessThan(1e-9);
    sum += total;
    const d = await (await page.request.get(`/api/orders/${encodeURIComponent(r[0])}`)).json();
    expect(r[8]).toBe(d.settlement.total);
  }
  const byId = new Map(rows.map((r) => [r[0], r]));
  expect(byId.get(big)[4]).not.toBe('0'); // 大盆多出
  expect(byId.get(custody)[5]).not.toBe('0'); // 代管加价
  expect(byId.get(min)[6]).toBe('8'); // 保底补足 2 天 × 4
  expect(byId.get(paused)[9]).toBe('4 天');
  const foot = await table(page).locator('tfoot tr').evaluate((tr) => [...tr.cells].map((c) => c.textContent.trim()));
  expect(foot[0]).toBe('合计（4 张）');
  expect(foot[6]).toBe(`¥${sum.toFixed(1)}`);
  await expect(page.getByRole('region', { name: '对账单汇总' }).locator('.tile.main .value')).toHaveText(`¥${sum.toFixed(1)}`);
  // 打开详情核对整单合计
  await table(page).getByRole('link', { name: min, exact: true }).click();
  await expect(page.getByRole('region', { name: '结算明细' })).toContainText(byId.get(min)[8]);
});

test('005 AC8 一起结账的两张单带同一编号，点一下这两行突出；单独结账的行没有编号', async ({ page, context }) => {
  const code = `${P}J`;
  const a = await create(code);
  const b = await create(code);
  const c = await create(code);
  const jc = await post('front', '2026-12-08', '/api/joint-checkouts', { from: a, date: '2026-12-08', orderIds: [a, b] });
  await checkout(c, '2026-12-08');
  await setNow(context, page, at(TODAY), 'fin');
  await page.goto(statementUrl(code, '2026-12'));
  const id = jc.jointCheckout.id;
  const buttons = table(page).getByRole('button', { name: `一起结账 ${id}` });
  await expect(buttons).toHaveCount(2);
  await buttons.first().click();
  await expect(table(page).locator('tr.hjhl')).toHaveCount(2);
  await expect(buttons.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(table(page).locator('tr', { has: page.getByRole('link', { name: a, exact: true }) }).first()).toContainText(`与 ${b} 一起结账，2 张合计 ¥${jc.jointCheckout.total}`);
  const cRow = table(page).locator('tr', { has: page.getByRole('link', { name: c, exact: true }) });
  await expect(cRow.getByRole('button')).toHaveCount(0);
  await buttons.first().click();
  await expect(table(page).locator('tr.hjhl')).toHaveCount(0);
  await expect(page.getByRole('region', { name: '对账单汇总' })).toContainText('一起结账1 次共 2 张单');
});

// 屏幕上的对账单 → 与导出文件同样的行（断号展开逐个号、合并行不算；说明各行以“；”连接）
async function screenRows(page) {
  return table(page).evaluate((t) => {
    const out = [];
    for (const tr of t.tBodies[0].rows) {
      if (tr.classList.contains('fold')) continue;
      const c = [...tr.cells].map((x) => x.textContent.trim());
      if (tr.classList.contains('grp')) out.push({ kind: 'title', text: c[0] });
      else if (tr.classList.contains('gap')) {
        const voided = Boolean(tr.querySelector('.gtag.void'));
        const text = [...tr.cells[1].childNodes].filter((n) => !(n.classList && n.classList.contains('gtag'))).map((n) => n.textContent).join('');
        out.push({ kind: 'gap', id: c[0], mark: voided ? '断号·作废' : '断号', text });
      } else {
        out.push({
          kind: 'row', id: tr.cells[0].querySelector('a').textContent, date: c[1], joint: c[2].replace(/^一起结账 /, ''),
          amounts: c.slice(3, 9), paused: c[9], note: [...tr.cells[10].children].map((d) => d.textContent).join('；'),
        });
      }
    }
    const f = [...t.tFoot.rows[0].cells].map((x) => x.textContent.trim());
    out.push({ kind: 'total', label: f[0], amounts: f.slice(1, 7), paused: f[7] });
    return out;
  });
}

const toPlain = (s) => s.replace('−', '-').replace(/^\+/, '').replace(/^¥/, '');
const mdOf = (iso) => `${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`;

test('005 AC9、AC-108 导出：文件名、前 3 行、逐行的单号、顺序、各项金额、断号与说明、一起结账编号、合计与屏幕一致；没有客户姓名电话', async ({ page, context }) => {
  const code = `${P}X`;
  const s = await seedGaps(code);
  const j1 = await create(code);
  const j2 = await create(code);
  await post('front', '2026-12-21', '/api/joint-checkouts', { from: j1, date: '2026-12-21', orderIds: [j1, j2] });
  await createLegacySettledOrder(code, 'OLD1', { orderedOn: '2026-11-20', checkIn: '2026-11-20', pickupDate: '2026-11-25' }, '2026-12-02', TODAY);
  await setNow(context, page, at(TODAY), 'fin');
  await page.goto(statementUrl(code, '2026-12'));
  await expect(table(page)).toBeVisible();
  const screen = await screenRows(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '导出 Excel' }).click()]);
  expect(dl.suggestedFilename()).toBe(`对账单-${nurseryFor(code)}-2026年12月.xlsx`);
  const buf = readFileSync(await dl.path());
  const { rows } = readSheet(buf);
  const t = (c) => (c ? c.text : null);
  expect([t(rows[0][0]), t(rows[0][1]), t(rows[1][0]), t(rows[1][1]), t(rows[2][0])]).toEqual(['苗圃', nurseryFor(code), '月份（按出园日）', '2026年12月', '生成时间']);
  // 生成时间：浏览器下载请求不带测试时钟请求头，这里只核对格式
  expect(t(rows[2][1])).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  expect(Array.from(rows[3], t)).toEqual(['单号', '出园日', '一起结账', '普通养护费', '大盆多出', '代管和待处置加价', '保底补足', '取整', '应收', '参展暂停扣掉的天数', '断号', '说明']);
  const file = rows.slice(4);
  expect(file).toHaveLength(screen.length);
  screen.forEach((sc, i) => {
    const r = Array.from(file[i], t);
    if (sc.kind === 'title') expect(r[0]).toBe(sc.text);
    else if (sc.kind === 'gap') expect([r[0], r[10], r[11]]).toEqual([sc.id, sc.mark, sc.text]);
    else if (sc.kind === 'row') {
      expect(r[0]).toBe(sc.id);
      expect(mdOf(r[1])).toBe(sc.date);
      expect(r[2] ?? '').toBe(sc.joint);
      expect(r.slice(3, 9)).toEqual(sc.amounts.map(toPlain));
      expect(r[9] === '0' ? '0' : `${r[9]} 天`).toBe(sc.paused);
      expect(r[11] ?? '').toBe(sc.note);
      expect(file[i].slice(3, 10).every((c) => c.type === 'n')).toBe(true);
    } else {
      expect(r[0]).toBe(sc.label);
      expect(r.slice(3, 9)).toEqual(sc.amounts.map(toPlain));
      expect(`${r[9]} 天`).toBe(sc.paused);
    }
  });
  // 合并显示的断号在文件里逐个号一行
  for (const id of s.f) expect(file.some((r) => t(r[0]) === id && t(r[10]) === '断号')).toBe(true);
  // AC-108：文件中没有客户姓名、电话
  const all = rows.flat().map(t).join('\n');
  for (const secret of [`核验客户${code}`, orderBody(code).customerPhone]) expect(all.includes(secret)).toBe(false);
});

test('005 AC13 没有结算单子的月份：空状态与 ¥0.0；导出文件只有前 3 行、表头与合计 0.0', async ({ page, context }) => {
  const code = `${P}E`;
  const id = await create(code);
  await checkout(id, '2026-12-05');
  // 让 11 月在可选范围内（范围从全库最早的结算月份起，不依赖其他用例的数据）
  const nov = await create(`${code}M`, { pickupDate: '2026-11-05' }, '2026-11-01');
  await checkout(nov, '2026-11-06');
  await setNow(context, page, at(TODAY), 'fin');
  await page.goto(statementUrl(code, '2026-11'));
  await expect(page.getByRole('status')).toContainText(`${nurseryFor(code)} 苗圃 2026年11月没有出园日在这个月的结算寄养单`);
  await expect(page.getByRole('status')).toContainText('应收合计 ¥0.0');
  await expect(table(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: '对账单汇总' })).toHaveCount(0);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '导出 Excel' }).click()]);
  const { rows } = readSheet(readFileSync(await dl.path()));
  expect(rows).toHaveLength(5);
  expect(Array.from(rows[4], (c) => (c ? c.text : null)).slice(0, 10)).toEqual(['合计（0 张）', null, null, '0', '0', '0', '0', '0', '0.0', '0']);
});

test('005 AC-101、AC-102、AC-103 财务默认第一个苗圃与上个月；月份从最早结算月到本月；本月有提醒；条件不合要求时提示是哪一项', async ({ page, context }) => {
  const code = `${P}D`;
  const id = await create(code);
  await checkout(id, '2026-12-05');
  await setNow(context, page, at(TODAY), 'fin');
  await page.goto('/statements');
  const api = await (await page.request.get('/api/statements')).json();
  await expect(page.getByRole('combobox', { name: '苗圃' })).toHaveValue(api.choices.nurseries[0]);
  await expect(page.getByRole('combobox', { name: '月份' })).toHaveValue('2026-12');
  expect(api.month).toBe('2026-12');
  const options = await page.getByRole('combobox', { name: '月份' }).locator('option').evaluateAll((os) => os.map((o) => [o.value, o.textContent]));
  expect(options[0]).toEqual(['2027-01', '2027年1月（本月）']);
  expect(options.at(-1)[0]).toBe(api.choices.months.from);
  await expect(page.getByRole('note')).toHaveCount(0);
  // 切换苗圃与本月：地址记下所选条件，本月有提醒
  await page.getByRole('combobox', { name: '苗圃' }).selectOption(nurseryFor(code));
  await expect(page).toHaveURL(new RegExp(`nursery=${nurseryFor(code)}&month=2026-12`));
  await page.getByRole('combobox', { name: '月份' }).selectOption('2027-01');
  await expect(page).toHaveURL(/month=2027-01/);
  await expect(page.getByRole('note')).toHaveText('本月还没结束，之后出园的单子会继续加进来。');
  // 不合要求的条件：提示是哪一项与原因，不显示对账单，不回显所填的值
  for (const [q, text] of [
    ['?month=2027-02', '没有显示对账单：月份：不在可选范围内'],
    ['?month=2026-13', '没有显示对账单：月份：必须是 YYYY-MM 格式的年月'],
    ['?nursery=', '没有显示对账单：苗圃：不能为空'],
    ['?nursery=NO-SUCH-NURSERY', '没有显示对账单：苗圃：不是系统里已有的苗圃代码'],
    ['?month=2026-12&month=2026-11', '没有显示对账单：月份：只能出现一次'],
    ['?page=2', '没有显示对账单：条件 page：不认识的参数'],
  ]) {
    await page.goto(`/statements${q}`);
    await expect(page.getByRole('alert')).toContainText(text);
    await expect(page.getByRole('alert')).not.toContainText('NO-SUCH-NURSERY');
    await expect(table(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name: '查看默认的对账单' })).toHaveAttribute('href', '/statements');
    const res = await page.request.get(`/api/statements/export${q}`);
    expect(res.status()).toBe(400);
  }
});
