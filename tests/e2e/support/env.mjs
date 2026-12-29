// 端到端用例公用：测试时钟、登录、经公开接口造数、按本次运行专用的苗圃与单号前缀清理（编码计划 7.3、7.6；002 编码计划 7.3）。

import { createHash, randomBytes } from 'node:crypto';
import { request as pwRequest, expect } from '@playwright/test';
import pg from 'pg';

export const BASE = process.env.AIDH_SERVICE_WEB_URL;
const CLOCK_TOKEN = process.env.AIDH_SECRET_TEST_CLOCK_TOKEN;
export const USERS = {
  front: { login: 'e2e-frontdesk', name: '核验前台', role: '前台', password: process.env.AIDH_SECRET_E2E_FRONTDESK_PASSWORD },
  sup: { login: 'e2e-supervisor', name: '核验主管', role: '主管', password: process.env.AIDH_SECRET_E2E_SUPERVISOR_PASSWORD },
  // 005 编码计划 9.4：财务与设了所属苗圃 E2ESUP 的主管
  fin: { login: 'e2e-finance', name: '核验财务', role: '财务', password: process.env.AIDH_SECRET_E2E_FINANCE_PASSWORD, env: 'AIDH_SECRET_E2E_FINANCE_PASSWORD' },
  nsup: {
    login: 'e2e-nursery-supervisor', name: '核验苗圃主管', role: '主管 · E2ESUP', password: process.env.AIDH_SECRET_E2E_NURSERY_SUPERVISOR_PASSWORD,
    env: 'AIDH_SECRET_E2E_NURSERY_SUPERVISOR_PASSWORD',
  },
};
// 带所属苗圃的核验主管的苗圃（固定，见 scripts/provision-test-accounts.mjs）
export const NSUP_NURSERY = 'E2ESUP';

for (const [name, v] of Object.entries({ AIDH_SERVICE_WEB_URL: BASE, AIDH_SECRET_TEST_CLOCK_TOKEN: CLOCK_TOKEN,
  AIDH_SECRET_E2E_FRONTDESK_PASSWORD: USERS.front.password, AIDH_SECRET_E2E_SUPERVISOR_PASSWORD: USERS.sup.password })) {
  if (!v) throw new Error(`缺少环境变量 ${name}`);
}
// 005 的两个核验账号只在用到时检查口令，已有用例（含冒烟集）的前置条件不变
function passwordOf(who) {
  const u = USERS[who];
  if (!u.password) throw new Error(`缺少环境变量 ${u.env}`);
  return u.password;
}

const RUN = randomBytes(3).toString('hex').toUpperCase();
// 本次运行唯一的苗圃代码：T{运行号6位}{用例码}。单号由系统给，形如 JY26T1A2B3CNW0001，含苗圃代码，按它查找只找到本用例的单子
export const nurseryFor = (code) => `T${RUN}${code}`;
// 旧单（测试环境专用造数入口）的单号前缀：E2E{运行号6位}{用例码}
export const prefixFor = (code) => `E2E${RUN}${code}`;

// 004：本次运行内唯一的客户手机号：1 + 由运行号、用例码、序号算出的 10 位数字（避免与测试库中其他单子撞号）
export function phoneFor(code, n = 0) {
  const hex = createHash('sha256').update(`${RUN}:${code}:${n}`).digest('hex').slice(0, 12);
  return `1${String(BigInt(`0x${hex}`) % 10_000_000_000n).padStart(10, '0')}`;
}

// 苗圃所在地（Asia/Shanghai）的某日上午 9 点
export const at = (date, time = '09:00') => `${date}T${time}:00+08:00`;

export const clockHeaders = (iso) => ({ 'X-Test-Clock-Token': CLOCK_TOKEN, 'X-Test-Now': iso });

// 改“今天”后先在新的时刻重新登录（编码计划 7.3）
export async function setNow(context, page, iso, who) {
  await context.setExtraHTTPHeaders(clockHeaders(iso));
  await context.clearCookies();
  await page.goto('/login');
  await page.getByRole('textbox', { name: '账号' }).fill(USERS[who].login);
  await page.getByLabel('密码').fill(passwordOf(who));
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(/\/orders$/);
  await expect(page.getByLabel('当前账号')).toContainText(USERS[who].name);
}

// 经公开接口造数：以某个账号、在某个“今天”调用接口
export async function apiAs(who, date) {
  const iso = at(date);
  const ctx = await pwRequest.newContext({ baseURL: BASE, extraHTTPHeaders: clockHeaders(iso) });
  const res = await ctx.post('/api/session', { data: { login: USERS[who].login, password: passwordOf(who) } });
  if (res.status() !== 200) throw new Error(`接口登录失败 ${res.status()}`);
  const cookie = res.headers()['set-cookie'].split(';')[0];
  const call = async (method, path, data) => {
    const r = await ctx.fetch(path, { method, data, headers: { Cookie: cookie } });
    const body = await r.json().catch(() => null);
    return { status: r.status(), body };
  };
  return {
    get: (path) => call('GET', path),
    post: (path, data = {}) => call('POST', path, data),
    dispose: () => ctx.dispose(),
  };
}

export async function seed(who, date, fn) {
  const api = await apiAs(who, date);
  try {
    return await fn(api);
  } finally {
    await api.dispose();
  }
}

// 新建请求体：单号由系统给，不带 id；004 起客户姓名、电话必填
export const orderBody = (code, over = {}) => ({
  nursery: nurseryFor(code), orderedOn: '2026-12-01', checkIn: '2026-12-01', pickupDate: '2026-12-10',
  pots: [{ diameterCm: 30, dailyPrice: 4 }], customerName: `核验客户${code}`, customerPhone: phoneFor(code), ...over,
});

// 在用例码对应的苗圃新建一张单，返回系统给的单号
export async function createOrder(code, over = {}, date = '2026-12-01') {
  return seed('front', date, async (api) => {
    const r = await api.post('/api/orders', orderBody(code, over));
    if (r.status !== 201) throw new Error(`造数失败 ${r.status} ${JSON.stringify(r.body)}`);
    return r.body.id;
  });
}

// 造一张“本次上线前已有的旧单”（只在测试环境开放的造数入口，需要测试令牌；单号用 prefixFor 开头）
export async function createLegacyOrder(code, id, over = {}, date = '2026-12-01') {
  return seed('front', date, async (api) => {
    const r = await api.post('/api/test-support/legacy-orders', { ...orderBody(code, over), id });
    if (r.status !== 201) throw new Error(`旧单造数失败 ${r.status} ${JSON.stringify(r.body)}`);
    return r.body.id;
  });
}

// 003：造一张“本次上线前已出园结算”的旧单（同一造数入口带 checkOut；快照按原口径、没有口径记录，与上线前保存的格式相同）
export async function createLegacySettledOrder(code, suffix, over = {}, checkOutDate, date = '2027-03-10') {
  return seed('front', date, async (api) => {
    const r = await api.post('/api/test-support/legacy-orders', { ...orderBody(code, over), id: `${prefixFor(code)}${suffix}`, checkOut: { date: checkOutDate } });
    if (r.status !== 201) throw new Error(`上线前已结算旧单造数失败 ${r.status} ${JSON.stringify(r.body)}`);
    return r.body.id;
  });
}

// 004：经公开接口批量造单（AC10 的 5000 张）。nurseries 路并发，每路用自己的苗圃代码 nurseryFor(code) + 1..nurseries
// （单号流水按苗圃分开计数，不排队等同一个计数行）；按单号查找 nurseryFor(code) 可把它们圈在一起。返回造出的单号
export async function createManyOrders(code, n, { nurseries = 8, date = '2026-12-01', over = {} } = {}) {
  const ids = [];
  const per = Math.ceil(n / nurseries);
  await Promise.all(Array.from({ length: nurseries }, (_, w) => seed('front', date, async (api) => {
    for (let i = 0; i < per && w * per + i < n; i += 1) {
      const r = await api.post('/api/orders', orderBody(code, { nursery: `${nurseryFor(code)}${w + 1}`, ...over }));
      if (r.status !== 201) throw new Error(`批量造数失败 ${r.status} ${JSON.stringify(r.body)}`);
      ids.push(r.body.id);
    }
  })));
  return ids;
}

export async function addNotices(id, dates, today) {
  for (const d of dates) {
    await seed('front', today ?? d, async (api) => {
      const r = await api.post(`/api/orders/${encodeURIComponent(id)}/notices`, { date: d });
      if (r.status !== 201) throw new Error(`记通知失败 ${r.status}`);
    });
  }
}

// 005：在测试环境把某苗圃、某年份的一个正式单号“用掉”而不建单（只在测试环境开放的造数入口），返回这个号
export async function burnSerial(code, orderedOn = '2026-12-01', nursery = nurseryFor(code)) {
  return seed('front', '2027-01-05', async (api) => {
    const r = await api.post('/api/test-support/used-serials', { nursery, orderedOn });
    if (r.status !== 201) throw new Error(`用掉单号失败 ${r.status} ${JSON.stringify(r.body)}`);
    return r.body.id;
  });
}

function dbClient() {
  const address = process.env.AIDH_DEP_DB_ADDRESS;
  if (!address) return null;
  const cut = address.lastIndexOf(':');
  return new pg.Client({
    host: address.slice(0, cut),
    port: Number(address.slice(cut + 1)),
    database: process.env.AIDH_DEP_DB_DATABASE,
    user: process.env.AIDH_DEP_DB_USER,
    password: process.env.AIDH_DEP_DB_PASSWORD,
    ssl: (process.env.AIDH_DEP_DB_SSLMODE || 'disable') === 'disable' ? false : { rejectUnauthorized: true },
  });
}

// 测试代码直连测试库，按本用例码的苗圃与旧单单号前缀清理自造数据（盆栽、通知、暂停、转苗圃记录级联删除），
// 以及这些苗圃的流水号计数；005：再删这些苗圃的一起结账记录与编号流水（单子先删，外键不挡）
export async function cleanup(code) {
  const client = dbClient();
  if (!client) return;
  await client.connect();
  try {
    await client.query("DELETE FROM orders WHERE nursery LIKE $1 || '%' OR id LIKE $2 || '%'", [nurseryFor(code), prefixFor(code)]);
    await client.query("DELETE FROM id_serials WHERE prefix LIKE 'JY__' || $1 || '%'", [nurseryFor(code)]);
    await client.query("DELETE FROM joint_checkouts WHERE nursery LIKE $1 || '%'", [nurseryFor(code)]);
    await client.query("DELETE FROM joint_serials WHERE prefix LIKE 'HJ__' || $1 || '%'", [nurseryFor(code)]);
  } finally {
    await client.end();
  }
}

// 005：按单号逐张清理（固定苗圃 E2ESUP 里本用例造的单子；不按苗圃清理，避免误删同时在跑的其他用例或核验的数据）
export async function cleanupIds(ids) {
  const client = dbClient();
  if (!client || !ids.length) return;
  await client.connect();
  try {
    await client.query('DELETE FROM orders WHERE id = ANY($1::text[])', [ids]);
  } finally {
    await client.end();
  }
}
