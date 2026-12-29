// 账号同步：服务启动时按 ACCOUNTS 配置新增或更新（口令散列后入库），不在列表中的配置账号停用（编码计划 D-8）；
// 测试环境准备命令另建核验账号（source = 'test-setup'）。

import { hashPassword, verifyPassword } from './auth.mjs';

const ROLES = new Set(['frontdesk', 'supervisor', 'finance']);

// 错误消息不带配置内容
export function parseAccountsConfig(text) {
  let list;
  try {
    list = JSON.parse(text);
  } catch {
    throw new Error('ACCOUNTS is not valid JSON');
  }
  if (!Array.isArray(list)) throw new Error('ACCOUNTS must be a JSON array');
  const seen = new Set();
  list.forEach((a, i) => {
    const ok = a && typeof a === 'object' && typeof a.login === 'string' && a.login !== ''
      && typeof a.name === 'string' && a.name !== '' && ROLES.has(a.role)
      && typeof a.password === 'string' && a.password !== ''
      // 所属苗圃可省略；出现时须为非空文字（005 编码计划 5.1）
      && (a.nursery === undefined || (typeof a.nursery === 'string' && a.nursery !== ''));
    if (!ok) throw new Error(`ACCOUNTS item ${i} is invalid`);
    if (seen.has(a.login)) throw new Error(`ACCOUNTS item ${i} duplicates an earlier login`);
    seen.add(a.login);
  });
  return list;
}

// 新增或更新一个账号；口令没变时保留原散列，变了则作废该账号已有的会话。
// 所属苗圃只对主管生效，其他角色不存（005 A-8）
export async function upsertAccount(db, { login, name, role, password, nursery }, source) {
  const ownNursery = role === 'supervisor' && typeof nursery === 'string' && nursery !== '' ? nursery : null;
  const { rows } = await db.query('SELECT password_hash FROM accounts WHERE login = $1', [login]);
  const existing = rows[0]?.password_hash;
  const same = existing ? await verifyPassword(password, existing) : false;
  const hash = same ? existing : await hashPassword(password);
  await db.query(
    `INSERT INTO accounts (login, name, role, password_hash, source, disabled, updated_at, nursery)
     VALUES ($1, $2, $3, $4, $5, false, now(), $6)
     ON CONFLICT (login) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, password_hash = EXCLUDED.password_hash,
       source = EXCLUDED.source, disabled = false, updated_at = now(), nursery = EXCLUDED.nursery`,
    [login, name, role, hash, source, ownNursery],
  );
  if (existing && !same) await db.query('DELETE FROM sessions WHERE login = $1', [login]);
}

export async function syncConfiguredAccounts(pool, list) {
  for (const account of list) await upsertAccount(pool, account, 'config');
  const logins = list.map((a) => a.login);
  const { rows } = await pool.query(
    `UPDATE accounts SET disabled = true, updated_at = now()
      WHERE source = 'config' AND NOT disabled AND NOT (login = ANY($1::text[])) RETURNING login`,
    [logins],
  );
  if (rows.length) await pool.query('DELETE FROM sessions WHERE login = ANY($1::text[])', [rows.map((r) => r.login)]);
  return { upserted: list.length, disabled: rows.length };
}
