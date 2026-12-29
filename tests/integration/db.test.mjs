import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../src/server/db.mjs';
import { STATUS_SQL } from '../../src/server/repo.mjs';
import { currentStatus } from '../../src/domain/status.mjs';
import { useServer } from './helpers.mjs';

const { env } = useServer();

test('迁移可重复执行，已执行的版本不再执行', async () => {
  assert.deepEqual(await migrate(env.pool), []);
  const { rows } = await env.pool.query('SELECT version FROM schema_migrations ORDER BY version');
  assert.deepEqual(rows.map((r) => r.version), [1]);
});

test('数据库约束兜底：盆径不能为 Infinity，出园与结算快照同时有值', async () => {
  await env.pool.query(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, created_at, created_by)
    VALUES ('DBC1', 'QS', '2026-12-01', '2026-12-01', '2026-12-10', now(), 'it-front')`);
  await assert.rejects(env.pool.query("INSERT INTO pots VALUES ('DBC1', 1, 'Infinity', 4)"), { code: '23514' });
  await assert.rejects(env.pool.query("UPDATE orders SET checked_out_on = '2026-12-05' WHERE id = 'DBC1'"), { code: '23514' });
  await assert.rejects(env.pool.query("UPDATE orders SET pickup_date = '2026-11-30' WHERE id = 'DBC1'"), { code: '23514' });
});

test('列表用的 SQL 状态与领域函数 currentStatus 逐一一致', async () => {
  const cases = [
    { pickup_date: '2026-12-10', today: '2026-12-09' },
    { pickup_date: '2026-12-10', today: '2026-12-10' },
    { pickup_date: '2026-12-10', today: '2026-12-17' },
    { pickup_date: '2026-12-10', today: '2026-12-18' },
    { pickup_date: '2026-12-10', today: '2027-01-17', transferred_on: '2027-01-17' },
    { pickup_date: '2026-12-10', today: '2026-12-20', checked_out_on: '2026-12-20' },
    { pickup_date: '2026-12-10', today: '2026-12-20', renewed_to: 'X' },
  ];
  for (const c of cases) {
    const { rows } = await env.pool.query(
      `SELECT ${STATUS_SQL} AS status FROM (SELECT $2::date AS pickup_date, $3::date AS transferred_on, $4::date AS checked_out_on, $5::text AS renewed_to) o`,
      [c.today, c.pickup_date, c.transferred_on ?? null, c.checked_out_on ?? null, c.renewed_to ?? null],
    );
    const expected = currentStatus({
      pickupDate: c.pickup_date, transferredOn: c.transferred_on ?? null, checkedOutOn: c.checked_out_on ?? null, renewedTo: c.renewed_to ?? null,
    }, c.today);
    assert.equal(rows[0].status, expected, JSON.stringify(c));
  }
});
