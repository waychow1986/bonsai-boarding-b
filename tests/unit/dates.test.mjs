import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, daysBetween, formatFull, formatMonthDay, isCalendarDate, todayIn } from '../../src/domain/dates.mjs';

test('日历日期检查：不存在的日期不算', () => {
  assert.equal(isCalendarDate('2026-12-01'), true);
  assert.equal(isCalendarDate('2024-02-29'), true);
  assert.equal(isCalendarDate('2026-02-30'), false);
  assert.equal(isCalendarDate('2026-13-01'), false);
  assert.equal(isCalendarDate('2026-00-10'), false);
  assert.equal(isCalendarDate('20261201'), false);
  assert.equal(isCalendarDate(['2026-12-01']), false);
  assert.equal(isCalendarDate(20261201), false);
});

test('加减天数与相差天数跨年', () => {
  assert.equal(addDays('2026-12-10', 8), '2026-12-18');
  assert.equal(addDays('2026-12-10', 38), '2027-01-17');
  assert.equal(daysBetween('2026-12-18', '2027-01-16'), 29);
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
});

test('按苗圃时区取今天', () => {
  const now = new Date('2026-12-31T17:00:00Z');
  assert.equal(todayIn('Asia/Shanghai', now), '2027-01-01');
  assert.equal(todayIn('UTC', now), '2026-12-31');
});

test('中文日期显示', () => {
  assert.equal(formatFull('2027-01-17'), '2027年1月17日');
  assert.equal(formatMonthDay('2026-12-10'), '12月10日');
});
