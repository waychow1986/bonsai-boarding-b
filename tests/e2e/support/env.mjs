// 端到端用例公用：测试时钟、登录、经公开接口造数、按单号前缀清理（编码计划 7.3、7.6）。

import { randomBytes } from 'node:crypto';
import { request as pwRequest, expect } from '@playwright/test';
import pg from 'pg';

export const BASE = process.env.AIDH_SERVICE_WEB_URL;
const CLOCK_TOKEN = process.env.AIDH_SECRET_TEST_CLOCK_TOKEN;
export const USERS = {
  front: { login: 'e2e-frontdesk', name: '核验前台', role: '前台', password: process.env.AIDH_SECRET_E2E_FRONTDESK_PASSWORD },
  sup: { login: 'e2e-supervisor', name: '核验主管', role: '主管', password: process.env.AIDH_SECRET_E2E_SUPERVISOR_PASSWORD },
};

for (const [name, v] of Object.entries({ AIDH_SERVICE_WEB_URL: BASE, AIDH_SECRET_TEST_CLOCK_TOKEN: CLOCK_TOKEN,
  AIDH_SECRET_E2E_FRONTDESK_PASSWORD: USERS.front.password, AIDH_SECRET_E2E_SUPERVISOR_PASSWORD: USERS.sup.password })) {
  if (!v) throw new Error(`缺少环境变量 ${name}`);
}

const RUN = randomBytes(3).toString('hex').toUpperCase();
// 本次运行唯一的单号前缀：E2E{运行号6位}{用例号}
export const prefixFor = (code) => `E2E${RUN}${code}`;

// 苗圃所在地（Asia/Shanghai）的某日上午 9 点
export const at = (date, time = '09:00') => `${date}T${time}:00+08:00`;

export const clockHeaders = (iso) => ({ 'X-Test-Clock-Token': CLOCK_TOKEN, 'X-Test-Now': iso });

// 改“今天”后先在新的时刻重新登录（编码计划 7.3）
export async function setNow(context, page, iso, who) {
  await context.setExtraHTTPHeaders(clockHeaders(iso));
  await context.clearCookies();
  await page.goto('/login');
  await page.getByRole('textbox', { name: '账号' }).fill(USERS[who].login);
  await page.getByLabel('密码').fill(USERS[who].password);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(/\/orders$/);
  await expect(page.getByLabel('当前账号')).toContainText(USERS[who].name);
}

// 经公开接口造数：以某个账号、在某个“今天”调用接口
export async function apiAs(who, date) {
  const iso = at(date);
  const ctx = await pwRequest.newContext({ baseURL: BASE, extraHTTPHeaders: clockHeaders(iso) });
  const res = await ctx.post('/api/session', { data: { login: USERS[who].login, password: USERS[who].password } });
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

export const orderBody = (id, over = {}) => ({
  id, nursery: 'QS', orderedOn: '2026-12-01', checkIn: '2026-12-01', pickupDate: '2026-12-10',
  pots: [{ diameterCm: 30, dailyPrice: 4 }], ...over,
});

export async function createOrder(id, over = {}, date = '2026-12-01') {
  return seed('front', date, async (api) => {
    const r = await api.post('/api/orders', orderBody(id, over));
    if (r.status !== 201) throw new Error(`造数失败 ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  });
}

export async function addNotices(id, dates, today) {
  for (const d of dates) {
    await seed('front', today ?? d, async (api) => {
      const r = await api.post(`/api/orders/${encodeURIComponent(id)}/notices`, { date: d });
      if (r.status !== 201) throw new Error(`记通知失败 ${r.status}`);
    });
  }
}

// 测试代码直连测试库，按本用例的单号前缀清理自造数据（盆栽、通知级联删除）
export async function cleanup(prefix) {
  const address = process.env.AIDH_DEP_DB_ADDRESS;
  if (!address) return;
  const cut = address.lastIndexOf(':');
  const client = new pg.Client({
    host: address.slice(0, cut),
    port: Number(address.slice(cut + 1)),
    database: process.env.AIDH_DEP_DB_DATABASE,
    user: process.env.AIDH_DEP_DB_USER,
    password: process.env.AIDH_DEP_DB_PASSWORD,
    ssl: (process.env.AIDH_DEP_DB_SSLMODE || 'disable') === 'disable' ? false : { rejectUnauthorized: true },
  });
  await client.connect();
  try {
    await client.query("DELETE FROM orders WHERE id LIKE $1 || '%'", [prefix]);
  } finally {
    await client.end();
  }
}
