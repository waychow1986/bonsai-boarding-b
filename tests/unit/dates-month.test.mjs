// 月份工具（005 编码计划 10.1）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatYearMonth, isYearMonth, monthOf, monthStart, nextMonth, prevMonth } from '../../src/domain/dates.mjs';

test('005 FR-006 monthOf、monthStart', () => {
  assert.equal(monthOf('2026-12-31'), '2026-12');
  assert.equal(monthStart('2027-01'), '2027-01-01');
});

test('005 FR-005 上个月与下个月跨年', () => {
  assert.equal(prevMonth('2027-01'), '2026-12');
  assert.equal(prevMonth('2026-12'), '2026-11');
  assert.equal(nextMonth('2026-12'), '2027-01');
  assert.equal(nextMonth('2027-01'), '2027-02');
});

test('005 FR-008 isYearMonth：只认 YYYY-MM、月份 01～12', () => {
  for (const ok of ['2026-12', '2027-01', '0001-01']) assert.equal(isYearMonth(ok), true, ok);
  for (const bad of ['2026-13', '2026-00', '2026-1', '26-01', '2026-12-01', '', null, 202612, '２０２６-１２']) assert.equal(isYearMonth(bad), false, String(bad));
});

test('005 FR-016 formatYearMonth：“2026年12月”', () => {
  assert.equal(formatYearMonth('2026-12'), '2026年12月');
  assert.equal(formatYearMonth('2027-01'), '2027年1月');
});
