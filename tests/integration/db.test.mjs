import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../src/server/db.mjs';
import * as repo from '../../src/server/repo.mjs';
import { currentStatus } from '../../src/domain/status.mjs';
import { RULES } from '../../src/domain/rulebook.mjs';
import { useServer } from './helpers.mjs';

const { env } = useServer();

test('迁移可重复执行，已执行的版本不再执行', async () => {
  assert.deepEqual(await migrate(env.pool), []);
  const { rows } = await env.pool.query('SELECT version FROM schema_migrations ORDER BY version');
  assert.deepEqual(rows.map((r) => r.version), [1, 2, 3, 4]);
});

test('数据库约束兜底：盆径不能为 Infinity，出园与结算快照同时有值', async () => {
  await env.pool.query(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, created_at, created_by)
    VALUES ('DBC1', 'QS', '2026-12-01', '2026-12-01', '2026-12-10', now(), 'it-front')`);
  await assert.rejects(env.pool.query("INSERT INTO pots VALUES ('DBC1', 1, 'Infinity', 4)"), { code: '23514' });
  await assert.rejects(env.pool.query("UPDATE orders SET checked_out_on = '2026-12-05' WHERE id = 'DBC1'"), { code: '23514' });
  await assert.rejects(env.pool.query("UPDATE orders SET pickup_date = '2026-11-30' WHERE id = 'DBC1'"), { code: '23514' });
});

// 003：列表的状态改为“领域函数判断进行中单子 + SQL 筛选”（编码计划第 5 节）。按接口同样的做法取某个苗圃的全部单子，
// 返回 SQL 给出的状态与列表行上的单子（带暂停、作废等字段）
async function listAll(today, nursery) {
  const open = await repo.findOpenOrders(env.pool, { nursery, q: null });
  const custodySeqs = [];
  const awaitingSeqs = [];
  for (const o of open) {
    const s = currentStatus(o, today);
    if (s === 'custody') custodySeqs.push(o.seq);
    else if (s === 'awaiting_pickup') awaitingSeqs.push(o.seq);
  }
  const items = [];
  for (let page = 1; ; page += 1) {
    const r = await repo.listOrders(env.pool, { status: 'all', nursery, q: null, page: String(page) }, { custodySeqs, awaitingSeqs });
    items.push(...r.items);
    if (page >= r.pageCount) return items;
  }
}

test('列表用的 SQL 状态与领域函数 currentStatus 逐一一致', async () => {
  const q = (sql, args) => env.pool.query(sql, args);
  await q(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, created_at, created_by) VALUES
    ('LS1', 'LS', '2026-12-01', '2026-12-01', '2026-12-10', now(), 'it-front'),
    ('LS2', 'LS', '2026-12-01', '2026-12-01', '2026-12-10', now(), 'it-front'),
    ('LS3', 'LS', '2026-12-01', '2026-12-01', '2026-12-10', now(), 'it-front'),
    ('LS4', 'LS', '2026-12-01', '2026-12-01', '2026-12-10', now(), 'it-front'),
    ('LS5', 'LS', '2027-02-01', '2027-02-01', '2027-02-22', now(), 'it-front'),
    ('LS6', 'LS', '2027-02-01', '2027-02-01', '2027-03-10', now(), 'it-front')`);
  await q("UPDATE orders SET transferred_on = '2027-01-17', transferred_by = 'it-sup' WHERE id = 'LS2'");
  await q("UPDATE orders SET checked_out_on = '2026-12-20', checked_out_by = 'it-front', settlement = '{}' WHERE id = 'LS3'");
  await q("UPDATE orders SET renewed_to = 'LS6', renewed_on = '2027-02-01', renewed_by = 'it-front' WHERE id = 'LS4'");
  for (const today of ['2026-12-09', '2026-12-10', '2026-12-17', '2026-12-18', '2027-01-17', '2027-02-27', '2027-02-28', '2027-03-01', '2027-03-15', '2027-03-16']) {
    const items = await listAll(today, 'LS');
    assert.equal(items.length, 6);
    for (const it of items) assert.equal(it.sqlStatus, currentStatus(it.order, today), `${it.order.id} ${today}`);
  }
});

/* ---------- 002：迁移不动旧数据、改号级联、新约束、状态一致 ---------- */
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { createPool, dbConfig } from '../../src/server/db.mjs';
import { custodyFrom, plainCustodyFrom } from '../../src/domain/status.mjs';

test('AC10、D-3 只执行过 001 的库插入旧数据，再执行 002：旧行各列不变，formal_id 为 false', async () => {
  const schema = `it_mig_${randomBytes(5).toString('hex')}`;
  const admin = new pg.Client(dbConfig(process.env));
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  await admin.end();
  const pool = createPool(process.env, { searchPath: schema });
  try {
    await pool.query(await readFile(new URL('../../migrations/001_init.sql', import.meta.url), 'utf8'));
    await pool.query('CREATE TABLE schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    await pool.query('INSERT INTO schema_migrations (version) VALUES (1)');
    await pool.query("INSERT INTO accounts VALUES ('old', '旧前台', 'frontdesk', 'x', 'config', false, now())");
    await pool.query(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, created_at, created_by, renewed_from, renewed_to, renewed_on, renewed_by,
        checked_out_on, checked_out_by, settlement) VALUES
      ('2026112003', 'QS', '2026-11-20', '2026-11-20', '2026-12-01', '2026-11-20T01:00:00Z', 'old', NULL, '2026120501', '2026-12-05', 'old', NULL, NULL, NULL),
      ('2026120501', 'QS', '2026-12-05', '2026-12-05', '2026-12-20', '2026-12-05T01:00:00Z', 'old', '2026112003', NULL, NULL, NULL, '2026-12-22', 'old', '{"total":"99.0"}')`);
    await pool.query("INSERT INTO pots VALUES ('2026112003', 1, 30, 4), ('2026120501', 1, 30, 4)");
    await pool.query("INSERT INTO notices (order_id, notice_date, recorded_by, recorded_at) VALUES ('2026112003', '2026-12-02', 'old', now())");
    const snapshot = async () => (await pool.query(
      `SELECT id, nursery, ordered_on, check_in, pickup_date, created_at, created_by, renewed_from, renewed_to, renewed_on, renewed_by,
              checked_out_on, checked_out_by, transferred_on, transferred_by, settlement FROM orders ORDER BY seq`,
    )).rows;
    const before = await snapshot();
    const pots = (await pool.query('SELECT * FROM pots ORDER BY order_id')).rows;
    assert.deepEqual(await migrate(pool), [2, 3, 4]);
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual((await pool.query('SELECT * FROM pots ORDER BY order_id')).rows, pots);
    const extra = (await pool.query('SELECT formal_id, custody_from, voided_on FROM orders')).rows;
    assert.deepEqual(extra, [{ formal_id: false, custody_from: null, voided_on: null }, { formal_id: false, custody_from: null, voided_on: null }]);
  } finally {
    await pool.end();
    const a = new pg.Client(dbConfig(process.env));
    await a.connect();
    await a.query(`DROP SCHEMA ${schema} CASCADE`);
    await a.end();
  }
});

test('H-1 改主键时盆栽、通知、暂停、转苗圃记录与续寄引用都级联更新', async () => {
  const q = (sql, args) => env.pool.query(sql, args);
  await q(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, created_at, created_by) VALUES
    ('CASA', 'QS', '2026-12-01', '2026-12-01', '2026-12-10', now(), 'it-front'),
    ('CASB', 'QS', '2026-12-12', '2026-12-12', '2026-12-20', now(), 'it-front'),
    ('CASC', 'QS', '2026-12-22', '2026-12-22', '2026-12-30', now(), 'it-front')`);
  await q("UPDATE orders SET renewed_to = 'CASB', renewed_on = '2026-12-12', renewed_from = NULL WHERE id = 'CASA'");
  await q("UPDATE orders SET renewed_from = 'CASA', renewed_to = 'CASC', renewed_on = '2026-12-22' WHERE id = 'CASB'");
  await q("UPDATE orders SET renewed_from = 'CASB' WHERE id = 'CASC'");
  await q("INSERT INTO pots VALUES ('CASB', 1, 30, 4)");
  await q("INSERT INTO notices (order_id, notice_date, recorded_by, recorded_at) VALUES ('CASB', '2026-12-20', 'it-front', now())");
  await q("INSERT INTO pauses (order_id, start_on, end_on, created_on, created_by, created_at) VALUES ('CASB', '2026-12-14', '2026-12-15', '2026-12-13', 'it-front', now())");
  await q("INSERT INTO order_moves (order_id, moved_on, from_nursery, to_nursery, old_id, new_id, moved_by, moved_at) VALUES ('CASB', '2026-12-13', 'HQ', 'QS', 'CASOLD', 'CASB', 'it-front', now())");
  await q("UPDATE orders SET id = 'CASB2' WHERE id = 'CASB'");
  const one = async (sql) => (await q(sql)).rows;
  assert.deepEqual(await one("SELECT renewed_to FROM orders WHERE id = 'CASA'"), [{ renewed_to: 'CASB2' }]);
  assert.deepEqual(await one("SELECT renewed_from FROM orders WHERE id = 'CASC'"), [{ renewed_from: 'CASB2' }]);
  assert.deepEqual(await one("SELECT order_id FROM pots WHERE order_id LIKE 'CAS%'"), [{ order_id: 'CASB2' }]);
  assert.deepEqual(await one("SELECT order_id FROM notices WHERE order_id LIKE 'CAS%'"), [{ order_id: 'CASB2' }]);
  assert.deepEqual(await one("SELECT order_id FROM pauses WHERE order_id LIKE 'CAS%'"), [{ order_id: 'CASB2' }]);
  assert.deepEqual(await one("SELECT order_id FROM order_moves WHERE old_id = 'CASOLD'"), [{ order_id: 'CASB2' }]);
});

test('002 新约束：作废信息完整、原因 1～200 字、作废的单不能出园或续寄、暂停最多 14 天、原单号唯一', async () => {
  const q = (sql, args) => env.pool.query(sql, args);
  await q(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, created_at, created_by)
    VALUES ('CON1', 'QS', '2026-12-01', '2026-12-01', '2026-12-10', now(), 'it-front')`);
  await assert.rejects(q("UPDATE orders SET voided_on = '2026-12-02' WHERE id = 'CON1'"), { code: '23514' });
  await assert.rejects(q(`UPDATE orders SET voided_on = '2026-12-02', voided_by = 'it-sup', void_reason = '${'字'.repeat(201)}' WHERE id = 'CON1'`), { code: '23514' });
  await q("UPDATE orders SET voided_on = '2026-12-02', voided_by = 'it-sup', void_reason = '下错了' WHERE id = 'CON1'");
  await assert.rejects(q(`UPDATE orders SET checked_out_on = '2026-12-05', checked_out_by = 'it-front', settlement = '{}' WHERE id = 'CON1'`), { code: '23514' });
  const pause = (s, e) => q(`INSERT INTO pauses (order_id, start_on, end_on, created_on, created_by, created_at) VALUES ('CON1', '${s}', '${e}', '2026-12-01', 'it-front', now())`);
  await assert.rejects(pause('2026-12-03', '2026-12-17'), { code: '23514' });
  await assert.rejects(pause('2026-12-03', '2026-12-03'), { code: '23514' });
  await pause('2026-12-03', '2026-12-16');
  const move = (old) => q(`INSERT INTO order_moves (order_id, moved_on, from_nursery, to_nursery, old_id, new_id, moved_by, moved_at)
    VALUES ('CON1', '2026-12-01', 'HQ', 'QS', '${old}', 'CON1', 'it-front', now())`);
  await move('CONOLD');
  await assert.rejects(move('CONOLD'), { code: '23505' });
  // 出园日等于续寄日时允许同时有（续寄单作废时原单按续寄日结算）
  await q(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, created_at, created_by)
    VALUES ('CON2', 'QS', '2026-12-01', '2026-12-01', '2026-12-10', now(), 'it-front'), ('CON3', 'QS', '2026-12-12', '2026-12-12', '2026-12-20', now(), 'it-front')`);
  await q("UPDATE orders SET renewed_to = 'CON3', renewed_on = '2026-12-12' WHERE id = 'CON2'");
  await assert.rejects(q("UPDATE orders SET checked_out_on = '2026-12-13', checked_out_by = 'it-sup', settlement = '{}' WHERE id = 'CON2'"), { code: '23514' });
  await q("UPDATE orders SET checked_out_on = '2026-12-12', checked_out_by = 'it-sup', settlement = '{}' WHERE id = 'CON2'");
});

test('R-1 含暂停与作废时，列表用的 SQL 状态与领域函数一致（custody_from 按原口径的领域函数写入）', async () => {
  const pauses = [{ id: 1, start: '2027-03-03', end: '2027-03-06', cancelled: null }];
  const base = { pickupDate: '2027-03-01', transferredOn: null, checkedOutOn: null, renewedTo: null, pauses };
  // custody_from 只按原口径计算、仅供回退（003 编码计划第 5 节）
  const stored = custodyFrom(base, RULES.original) === plainCustodyFrom(base, RULES.original) ? null : custodyFrom(base, RULES.original);
  assert.equal(stored, '2027-03-13');
  const q = (sql, args) => env.pool.query(sql, args);
  await q(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, created_at, created_by, custody_from) VALUES
    ('R1A', 'RP', '2027-02-01', '2027-02-01', '2027-03-01', now(), 'it-front', $1),
    ('R1B', 'RP', '2027-02-01', '2027-02-01', '2027-03-01', now(), 'it-front', NULL),
    ('R1C', 'RP', '2027-02-01', '2027-02-01', '2027-03-01', now(), 'it-front', $1)`, [stored]);
  for (const id of ['R1A', 'R1C']) {
    await q(`INSERT INTO pauses (order_id, start_on, end_on, created_on, created_by, created_at) VALUES ($1, '2027-03-03', '2027-03-06', '2027-03-01', 'it-front', now())`, [id]);
  }
  // R1B：登记过又撤销的暂停
  await q(`INSERT INTO pauses (order_id, start_on, end_on, created_on, created_by, created_at, cancelled_on, cancelled_by, cancelled_at)
    VALUES ('R1B', '2027-03-03', '2027-03-06', '2027-02-20', 'it-front', now(), '2027-02-25', 'it-front', now())`);
  await q("UPDATE orders SET voided_on = '2027-03-02', voided_by = 'it-sup', void_reason = '下错了' WHERE id = 'R1C'");
  for (const today of ['2027-02-28', '2027-03-01', '2027-03-06', '2027-03-07', '2027-03-08', '2027-03-09', '2027-03-10', '2027-03-11', '2027-03-12', '2027-03-13']) {
    const items = await listAll(today, 'RP');
    assert.equal(items.length, 3);
    for (const it of items) assert.equal(it.sqlStatus, currentStatus(it.order, today), `${it.order.id} ${today}`);
  }
});
