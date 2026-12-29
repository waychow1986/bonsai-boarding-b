// 口令散列、会话（编码计划 6.1、6.2、第十节）。会话令牌只存 SHA-256；距上次已登录的请求超过 8 小时失效。

import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);
const N = 16384;
const R = 8;
const P = 1;
const KEY_LEN = 64;

export const SESSION_COOKIE = 'pb_session';
export const SESSION_IDLE_MINUTES = 480;

export const ROLE_LABELS = { frontdesk: '前台', supervisor: '主管', finance: '财务' };

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// 账号不存在时也做一次同样的计算，两种失败耗时相近
let dummyHash = null;
export async function burnPasswordCheck(password) {
  dummyHash ??= await hashPassword(randomBytes(12).toString('hex'));
  await verifyPassword(password, dummyHash);
}

const tokenHash = (token) => createHash('sha256').update(token).digest('hex');

export function toAccount(row) {
  // nursery：设了所属苗圃的主管为苗圃代码，其他为 null（005 编码计划 5.1）
  return {
    login: row.login, name: row.name, role: row.role, roleLabel: ROLE_LABELS[row.role], nursery: row.role === 'supervisor' ? (row.nursery ?? null) : null,
  };
}

export async function login(pool, loginName, password, now) {
  const { rows } = await pool.query('SELECT login, name, role, nursery, password_hash, disabled FROM accounts WHERE login = $1', [loginName]);
  const row = rows[0];
  if (!row || row.disabled) {
    await burnPasswordCheck(password);
    return null;
  }
  if (!(await verifyPassword(password, row.password_hash))) return null;
  const token = randomBytes(32).toString('base64url');
  await pool.query('INSERT INTO sessions (token_hash, login, created_at, last_seen_at) VALUES ($1, $2, $3, $3)', [tokenHash(token), row.login, now]);
  return { token, account: toAccount(row) };
}

// 返回 { account } 或 { reason: 'missing' | 'expired' }；有效时把 last_seen_at 更新为 now
export async function resolveSession(pool, token, now) {
  if (!token) return { reason: 'missing' };
  const hash = tokenHash(token);
  const { rows } = await pool.query(
    `SELECT s.last_seen_at, a.login, a.name, a.role, a.nursery, a.disabled
       FROM sessions s JOIN accounts a ON a.login = s.login WHERE s.token_hash = $1`,
    [hash],
  );
  const row = rows[0];
  if (!row || row.disabled) {
    if (row) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hash]);
    return { reason: 'missing' };
  }
  if (now.getTime() - row.last_seen_at.getTime() > SESSION_IDLE_MINUTES * 60_000) {
    await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hash]);
    return { reason: 'expired' };
  }
  await pool.query('UPDATE sessions SET last_seen_at = $2 WHERE token_hash = $1', [hash, now]);
  return { account: toAccount(row) };
}

export async function logout(pool, token) {
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(token)]);
}

export function sessionCookie(token) {
  return `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/`;
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}
