// HTTP 小工具：错误类型、JSON 请求与响应、Cookie、查询参数严格解析（组织约定：不合要求返回 400 并指明参数）。

export const BODY_LIMIT = 64 * 1024;

export class HttpError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};

export function sendJson(res, status, body, headers = {}) {
  const text = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Cache-Control': 'no-store',
    ...(text ? { 'Content-Type': 'application/json; charset=utf-8' } : {}),
    ...headers,
  });
  res.end(text);
}

export function sendError(res, err, headers = {}) {
  sendJson(res, err.status, { error: { code: err.code, message: err.message, ...err.extra } }, headers);
}

export async function readJsonBody(req) {
  const type = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') {
    throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', '请求体必须是 JSON');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new HttpError(413, 'PAYLOAD_TOO_LARGE', '请求体太大');
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'INVALID_JSON', '请求体不是合法的 JSON');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'INVALID_JSON', '请求体必须是 JSON 对象');
  }
  return body;
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    if (!(name in out)) out[name] = part.slice(i + 1).trim();
  }
  return out;
}

// spec：[{ name, parse(value) → { value } | { reason }, missing?: () → { value } | { reason } }]
// 按 spec 顺序检查，未识别的参数最后；返回 { values } 或抛出 400 INVALID_QUERY。错误体不回显原值。
export function parseQuery(searchParams, spec = []) {
  const seen = new Map();
  for (const [name, value] of searchParams) {
    if (!seen.has(name)) seen.set(name, []);
    seen.get(name).push(value);
  }
  const values = {};
  for (const item of spec) {
    const list = seen.get(item.name);
    let r;
    if (!list) r = item.missing ? item.missing() : { value: undefined };
    else if (list.length > 1) r = { reason: '只能出现一次' };
    else r = item.parse(list[0]);
    if (r.reason) throw invalidQuery(item.name, r.reason);
    values[item.name] = r.value;
  }
  const known = new Set(spec.map((s) => s.name));
  for (const name of seen.keys()) {
    if (!known.has(name)) throw invalidQuery(name, '不认识的参数');
  }
  return values;
}

export function invalidQuery(param, reason) {
  return new HttpError(400, 'INVALID_QUERY', `查询参数 ${param} 不合要求：${reason}`, { param, reason });
}
