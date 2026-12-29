// 数据库连接与迁移。连接信息只取平台注入的 AIDH_DEP_DB_*。

import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const MIGRATIONS_DIR = fileURLToPath(new URL('../../migrations/', import.meta.url));
const MIGRATION_LOCK = 734_221_001;
const DB_FIELDS = ['ADDRESS', 'DATABASE', 'USER', 'PASSWORD'];

// date 列按原样的 YYYY-MM-DD 文字读出，不转成 JS Date（避免时区偏移）
const types = {
  getTypeParser(oid, format) {
    if (oid === 1082) return (v) => v;
    return pg.types.getTypeParser(oid, format);
  },
};

export function missingDbEnv(env = process.env) {
  return DB_FIELDS.map((f) => `AIDH_DEP_DB_${f}`).filter((name) => !env[name]);
}

export function dbConfig(env = process.env, { searchPath } = {}) {
  const address = env.AIDH_DEP_DB_ADDRESS;
  const cut = address.lastIndexOf(':');
  const host = cut > 0 ? address.slice(0, cut) : address;
  const port = cut > 0 ? Number(address.slice(cut + 1)) : 5432;
  const sslmode = (env.AIDH_DEP_DB_SSLMODE || 'disable').toLowerCase();
  return {
    host,
    port,
    database: env.AIDH_DEP_DB_DATABASE,
    user: env.AIDH_DEP_DB_USER,
    password: env.AIDH_DEP_DB_PASSWORD,
    ssl: sslmode === 'disable' ? false : { rejectUnauthorized: true },
    types,
    max: 10,
    ...(searchPath ? { options: `-c search_path=${searchPath}` } : {}),
  };
}

export function createPool(env = process.env, opts = {}) {
  const pool = new pg.Pool(dbConfig(env, opts));
  pool.on('error', () => {}); // 空闲连接断开时由下一次查询报错，不让进程退出
  return pool;
}

export async function migrate(pool) {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Set((await client.query('SELECT version FROM schema_migrations')).rows.map((r) => r.version));
    const files = (await readdir(MIGRATIONS_DIR)).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
    const applied = [];
    for (const file of files) {
      const version = Number(file.split('_')[0]);
      if (done.has(version)) continue;
      const sql = await readFile(new URL(file, `file://${MIGRATIONS_DIR}`), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
        await client.query('COMMIT');
        applied.push(version);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK]).catch(() => {});
    client.release();
  }
}

// 只读的同一数据库快照（003 编码计划第 5 节）：列表先读进行中的单子判断状态，再按判断结果筛选、计数、分页，
// 几步之间别人新建或出园不会让张数对不上
export async function withSnapshot(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
