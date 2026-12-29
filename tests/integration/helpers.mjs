// 集成测试公用：在 dev 库建独立 schema，进程内启动服务，经 HTTP 调接口（编码计划 7.3）。

import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { after, before } from 'node:test';
import pg from 'pg';
import { createApp } from '../../src/server/app.mjs';
import { createPool, dbConfig, migrate } from '../../src/server/db.mjs';
import { upsertAccount } from '../../src/server/accounts.mjs';
import { setLogSink } from '../../src/server/log.mjs';

export const CLOCK_TOKEN = randomBytes(24).toString('hex');
export const PASSWORDS = {
  front: randomBytes(12).toString('hex'), sup: randomBytes(12).toString('hex'),
  fin: randomBytes(12).toString('hex'), nsup: randomBytes(12).toString('hex'),
};
export const ACCOUNTS = {
  front: { login: 'it-front', name: '测试前台', role: 'frontdesk' },
  sup: { login: 'it-sup', name: '测试主管', role: 'supervisor' },
  // 005 编码计划第 11 节：财务与设了所属苗圃的主管
  fin: { login: 'it-fin', name: '测试财务', role: 'finance' },
  nsup: { login: 'it-nsup', name: '测试苗圃主管', role: 'supervisor', nursery: 'QS' },
};

// 本地时刻（苗圃时区 Asia/Shanghai）上午 9 点
export const at = (date, time = '09:00') => `${date}T${time}:00+08:00`;

export function useServer() {
  const env = {};
  const logs = [];
  before(async () => {
    env.schema = `it_${randomBytes(6).toString('hex')}`;
    const admin = new pg.Client(dbConfig(process.env));
    await admin.connect();
    await admin.query(`CREATE SCHEMA ${env.schema}`);
    await admin.end();
    env.pool = createPool(process.env, { searchPath: env.schema });
    await migrate(env.pool);
    for (const key of Object.keys(ACCOUNTS)) await upsertAccount(env.pool, { ...ACCOUNTS[key], password: PASSWORDS[key] }, 'test-setup');
    env.prevSink = setLogSink((line) => logs.push(line));
    env.server = createServer(createApp({ pool: env.pool, timeZone: 'Asia/Shanghai', testClockToken: CLOCK_TOKEN }));
    await new Promise((r) => env.server.listen(0, '127.0.0.1', r));
    env.base = `http://127.0.0.1:${env.server.address().port}`;
  });
  after(async () => {
    setLogSink(env.prevSink);
    await new Promise((r) => env.server.close(r));
    await env.pool.end();
    const admin = new pg.Client(dbConfig(process.env));
    await admin.connect();
    await admin.query(`DROP SCHEMA ${env.schema} CASCADE`);
    await admin.end();
  });

  async function request(method, path, { body, cookie, now, headers = {}, raw } = {}) {
    const h = { ...headers };
    if (cookie) h.Cookie = cookie;
    if (now) {
      h['X-Test-Clock-Token'] = CLOCK_TOKEN;
      h['X-Test-Now'] = now;
    }
    let payload;
    if (raw !== undefined) payload = raw;
    else if (body !== undefined) {
      h['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(env.base + path, { method, headers: h, body: payload, redirect: 'manual' });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, body: json, text, headers: res.headers };
  }

  async function login(who, now) {
    const res = await request('POST', '/api/session', { body: { login: ACCOUNTS[who].login, password: PASSWORDS[who] }, now });
    if (res.status !== 200) throw new Error(`登录失败 ${res.status}`);
    return res.headers.get('set-cookie').split(';')[0];
  }

  // 以某个账号、在某个“今天”调用接口（每次新登录，避免测试时钟跨度让会话过期）
  async function as(who, date, method, path, body) {
    const now = at(date);
    const cookie = await login(who, now);
    return request(method, path, { body, cookie, now });
  }

  return { env, logs, request, login, as };
}

let counter = 0;
export function uid(prefix = 'IT') {
  counter += 1;
  return `${prefix}${randomBytes(3).toString('hex').toUpperCase()}${counter}`;
}

// 新建请求体：单号由系统给，不带 id（002 FR-033）
export const orderBody = (over = {}) => ({
  nursery: 'QS', orderedOn: '2026-12-01', checkIn: '2026-12-01', pickupDate: '2026-12-10',
  pots: [{ diameterCm: 30, dailyPrice: 4 }], customerName: '测试客户', customerPhone: '13800000000', ...over,
});
