// HTTP 应用：路由、登录检查、查询参数检查、页面与静态文件。createApp 供 main.mjs 与集成测试在进程内启动。

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as api from './api.mjs';
import { clearSessionCookie, resolveSession, SESSION_COOKIE } from './auth.mjs';
import { createClock } from './clock.mjs';
import { HttpError, parseCookies, parseQuery, readJsonBody, SECURITY_HEADERS, sendError, sendJson } from './http.mjs';
import { errorFields, log } from './log.mjs';

const PUBLIC_DIR = fileURLToPath(new URL('../../public/', import.meta.url));

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

// 登录页用到的静态文件不要求登录
const PUBLIC_ASSETS = new Set(['app.css', 'app.js', 'login.js', 'favicon.svg']);

const ID = '([^/]+)';
const PAUSE_ID = '([1-9][0-9]{0,17})';

const API_ROUTES = [
  { method: 'GET', path: /^\/healthz$/, name: '/healthz', auth: false, handler: health },
  { method: 'POST', path: /^\/api\/session$/, name: '/api/session', auth: false, body: true, handler: api.postSession },
  { method: 'DELETE', path: /^\/api\/session$/, name: '/api/session', auth: false, handler: api.deleteSession },
  { method: 'GET', path: /^\/api\/me$/, name: '/api/me', handler: api.getMe },
  { method: 'GET', path: /^\/api\/orders$/, name: '/api/orders', query: api.LIST_QUERY, handler: api.listOrdersHandler },
  { method: 'POST', path: /^\/api\/orders$/, name: '/api/orders', body: true, handler: api.createOrderHandler },
  // 导出排在单号详情路由之前：详情路由的路径模式也能匹配 /api/orders/export（004 编码计划 7.1）
  {
    method: 'GET', path: /^\/api\/orders\/export$/, name: '/api/orders/export', roles: ['supervisor'],
    query: api.EXPORT_QUERY, handler: api.exportOrdersHandler,
  },
  { method: 'GET', path: new RegExp(`^/api/orders/${ID}$`), name: '/api/orders/:id', handler: api.getOrderHandler },
  { method: 'POST', path: new RegExp(`^/api/orders/${ID}/customer$`), name: '/api/orders/:id/customer', body: true, handler: api.postCustomerHandler },
  { method: 'POST', path: new RegExp(`^/api/orders/${ID}/notices$`), name: '/api/orders/:id/notices', body: true, handler: api.postNoticeHandler },
  {
    method: 'GET', path: new RegExp(`^/api/orders/${ID}/checkout-preview$`), name: '/api/orders/:id/checkout-preview',
    query: api.PREVIEW_QUERY, handler: api.checkoutPreviewHandler,
  },
  { method: 'POST', path: new RegExp(`^/api/orders/${ID}/checkout$`), name: '/api/orders/:id/checkout', body: true, handler: api.postCheckoutHandler },
  { method: 'POST', path: new RegExp(`^/api/orders/${ID}/transfer$`), name: '/api/orders/:id/transfer', body: true, handler: api.postTransferHandler },
  { method: 'POST', path: new RegExp(`^/api/orders/${ID}/renewals$`), name: '/api/orders/:id/renewals', body: true, handler: api.postRenewalHandler },
  { method: 'POST', path: new RegExp(`^/api/orders/${ID}/pauses$`), name: '/api/orders/:id/pauses', body: true, handler: api.postPauseHandler },
  {
    method: 'POST', path: new RegExp(`^/api/orders/${ID}/pauses/${PAUSE_ID}/end$`), name: '/api/orders/:id/pauses/:pauseId/end',
    body: true, handler: api.postPauseEndHandler,
  },
  {
    method: 'POST', path: new RegExp(`^/api/orders/${ID}/pauses/${PAUSE_ID}/cancel$`), name: '/api/orders/:id/pauses/:pauseId/cancel',
    body: true, handler: api.postPauseCancelHandler,
  },
  { method: 'GET', path: new RegExp(`^/api/orders/${ID}/void-preview$`), name: '/api/orders/:id/void-preview', handler: api.voidPreviewHandler },
  { method: 'POST', path: new RegExp(`^/api/orders/${ID}/void$`), name: '/api/orders/:id/void', body: true, handler: api.postVoidHandler },
  {
    method: 'GET', path: new RegExp(`^/api/orders/${ID}/move-preview$`), name: '/api/orders/:id/move-preview',
    query: api.MOVE_PREVIEW_QUERY, handler: api.movePreviewHandler,
  },
  { method: 'POST', path: new RegExp(`^/api/orders/${ID}/moves$`), name: '/api/orders/:id/moves', body: true, handler: api.postMoveHandler },
];

// 只在配置了测试令牌时存在（正式环境与模拟运行没有这个入口，002 编码计划 7.3）
const TEST_SUPPORT_ROUTES = [
  {
    method: 'POST', path: /^\/api\/test-support\/legacy-orders$/, name: '/api/test-support/legacy-orders',
    body: true, handler: api.createLegacyOrderHandler,
  },
];

const PAGE_ROUTES = [
  { path: /^\/login$/, name: '/login', file: 'login.html', auth: false },
  { path: /^\/orders$/, name: '/orders', file: 'orders.html' },
  { path: /^\/orders\/new$/, name: '/orders/new', file: 'new.html' },
  { path: new RegExp(`^/orders/${ID}$`), name: '/orders/:id', file: 'order.html' },
];

async function health(ctx) {
  try {
    await ctx.pool.query('SELECT 1');
    return { status: 200, body: { ok: true } };
  } catch {
    return { status: 503, body: { ok: false } };
  }
}

function decodeParam(raw) {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export function createApp({ pool, timeZone = 'Asia/Shanghai', testClockToken = null, realNow } = {}) {
  const clock = createClock({ timeZone, testClockToken, realNow });
  const apiRoutes = testClockToken ? [...API_ROUTES, ...TEST_SUPPORT_ROUTES] : API_ROUTES;
  const files = new Map();
  for (const name of readdirSync(PUBLIC_DIR)) {
    const ext = name.slice(name.lastIndexOf('.'));
    if (CONTENT_TYPES[ext]) files.set(name, { body: readFileSync(PUBLIC_DIR + name), type: CONTENT_TYPES[ext] });
  }

  function sendFile(res, name, status = 200) {
    const f = files.get(name);
    res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': f.type, 'Cache-Control': 'no-cache' });
    res.end(f.body);
  }

  async function sessionFor(req, now) {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    return { token, ...(await resolveSession(pool, token, now)) };
  }

  async function handleApi(req, res, url, route, match) {
    const time = clock(req);
    const ctx = { pool, req, now: time.now, today: time.today, params: {}, query: {}, body: {} };
    if (match[1] !== undefined) {
      const id = decodeParam(match[1]);
      if (id === null) throw new HttpError(404, 'ORDER_NOT_FOUND', '找不到该寄养单');
      ctx.params.id = id;
    }
    if (match[2] !== undefined) ctx.params.pauseId = match[2];
    const session = await sessionFor(req, time.now);
    ctx.sessionToken = session.token;
    if (route.auth !== false) {
      if (!session.account) {
        const expired = session.reason === 'expired';
        throw new HttpError(401, 'UNAUTHENTICATED', expired ? '登录已过期，请重新登录' : '请先登录', { reason: session.reason });
      }
      ctx.account = session.account;
    }
    // 路由级角色检查，先于查询参数检查（004 T-5）：浏览器直接打开时给拒绝页，其他给 JSON 403（T-6）
    if (route.roles && !route.roles.includes(ctx.account.role)) {
      if ((req.headers.accept || '').includes('text/html')) return sendFile(res, 'export-denied.html', 403);
      throw new HttpError(403, 'FORBIDDEN_ROLE', '只有主管能导出寄养单清单');
    }
    ctx.query = parseQuery(url.searchParams, route.query ?? []);
    if (route.body) ctx.body = await readJsonBody(req);
    const out = await route.handler(ctx);
    // 原样字节（导出文件）：沿用安全响应头
    if (out.raw) {
      res.writeHead(out.status, { ...SECURITY_HEADERS, 'Cache-Control': 'no-store', ...out.headers });
      res.end(out.raw);
      return undefined;
    }
    sendJson(res, out.status, out.body, out.headers);
    return undefined;
  }

  async function handlePage(req, res, url, page) {
    if (page.auth === false) return sendFile(res, page.file);
    const time = clock(req);
    const session = await sessionFor(req, time.now);
    if (!session.account) {
      const next = encodeURIComponent(url.pathname + url.search);
      const reason = session.reason === 'expired' ? '&reason=expired' : '';
      res.writeHead(302, { ...SECURITY_HEADERS, Location: `/login?next=${next}${reason}`, ...(session.token ? { 'Set-Cookie': clearSessionCookie() } : {}) });
      return res.end();
    }
    return sendFile(res, page.file);
  }

  return async function handler(req, res) {
    const started = Date.now();
    let routeName = 'unmatched';
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname;
      const candidates = apiRoutes.map((r) => ({ r, m: r.path.exec(path) })).filter((x) => x.m);
      if (candidates.length) {
        routeName = candidates[0].r.name;
        const hit = candidates.find((x) => x.r.method === req.method);
        if (!hit) throw new HttpError(405, 'METHOD_NOT_ALLOWED', '不支持这个请求方法');
        await handleApi(req, res, url, hit.r, hit.m);
      } else if (path.startsWith('/api/')) {
        throw new HttpError(404, 'NOT_FOUND', '没有这个接口');
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        if (path === '/') {
          routeName = '/';
          res.writeHead(302, { ...SECURITY_HEADERS, Location: '/orders' });
          res.end();
        } else if (path.startsWith('/static/')) {
          routeName = '/static/:file';
          const name = path.slice('/static/'.length);
          if (!files.has(name)) throw new HttpError(404, 'NOT_FOUND', '没有这个文件');
          if (!PUBLIC_ASSETS.has(name)) {
            const session = await sessionFor(req, clock(req).now);
            if (!session.account) throw new HttpError(401, 'UNAUTHENTICATED', '请先登录', { reason: session.reason });
          }
          sendFile(res, name);
        } else {
          const page = PAGE_ROUTES.map((p) => ({ p, m: p.path.exec(path) })).find((x) => x.m);
          if (!page) throw new HttpError(404, 'NOT_FOUND', '没有这个页面');
          routeName = page.p.name;
          await handlePage(req, res, url, page.p);
        }
      } else {
        throw new HttpError(405, 'METHOD_NOT_ALLOWED', '不支持这个请求方法');
      }
    } catch (err) {
      if (err instanceof HttpError) {
        if (!res.headersSent) sendError(res, err, err.code === 'UNAUTHENTICATED' && err.extra.reason === 'expired' ? { 'Set-Cookie': clearSessionCookie() } : {});
      } else {
        log.error('unexpected error', { route: routeName, method: req.method, ...errorFields(err) });
        if (!res.headersSent) sendError(res, new HttpError(500, 'INTERNAL', '系统出错，请稍后再试'));
        else res.destroy();
      }
    } finally {
      log.info('request', { method: req.method, route: routeName, status: res.statusCode, ms: Date.now() - started });
    }
  };
}
