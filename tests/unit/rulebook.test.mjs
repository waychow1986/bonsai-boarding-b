import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES, ruleByVersion, ruleFor, ruleView, SWITCH_DATE, SWITCH_DATE_V3 } from '../../src/domain/rulebook.mjs';

test('003 分界：2027-02-28 为原口径，2027-03-01 起为新口径', () => {
  assert.equal(SWITCH_DATE, '2027-03-01');
  assert.equal(ruleFor('2026-12-29').version, 'original');
  assert.equal(ruleFor('2027-02-28').version, 'original');
  assert.equal(ruleFor('2027-03-01').version, 'new');
  assert.equal(ruleFor('2027-08-31').version, 'new');
  assert.equal(ruleFor('2027-09-01').version, 'v3');
  assert.equal(ruleFor('2027-12-31').version, 'v3');
});

test('003 两版只有大盆界线与转代管时点不同；名称与规格 FR-003 逐字相同', () => {
  const diff = Object.keys(RULES.original).filter((k) => RULES.original[k] !== RULES.new[k]).sort();
  assert.deepEqual(diff, ['custodyAfterDays', 'label', 'largePotCm', 'shortLabel', 'version']);
  assert.deepEqual(ruleView(RULES.original), { version: 'original', label: '原口径（2027年3月1日前）', shortLabel: '原口径', largePotCm: '40', custodyNthDay: 8 });
  assert.deepEqual(ruleView(RULES.new), { version: 'new', label: '第 2 版口径（2027年3月1日起）', shortLabel: '第 2 版口径', largePotCm: '35', custodyNthDay: 6 });
});

test('003 AC-104 口径不可修改（没有切换的入口）', () => {
  assert.throws(() => { RULES.new.largePotCm = '40'; });
  assert.throws(() => { RULES.extra = {}; });
});

test('006 FR-001～FR-003 分界：2027-08-31 为第 2 版，2027-09-01 起为第 3 版（按文字比较的日历日）', () => {
  assert.equal(SWITCH_DATE_V3, '2027-09-01');
  for (const [d, v] of [['2027-02-28', 'original'], ['2027-03-01', 'new'], ['2027-08-31', 'new'], ['2027-09-01', 'v3'], ['2027-09-02', 'v3'], ['2028-03-01', 'v3']]) {
    assert.equal(ruleFor(d).version, v, d);
  }
  assert.throws(() => ruleFor(''), /缺少判断日/);
});

test('006 FR-015 / AC-7 三版名称各不相同、写明起始日期；第 3 版第 4 个养护日起代管、大盆 35', () => {
  assert.deepEqual(ruleView(RULES.v3), { version: 'v3', label: '第 3 版口径（2027年9月1日起）', shortLabel: '第 3 版口径', largePotCm: '35', custodyNthDay: 4 });
  const views = [RULES.original, RULES.new, RULES.v3].map(ruleView);
  assert.equal(new Set(views.map((v) => v.label)).size, 3);
  assert.equal(new Set(views.map((v) => v.shortLabel)).size, 3);
  assert.deepEqual(views.map((v) => v.custodyNthDay), [8, 6, 4]);
});

test('006 FR-002 第 3 版与第 2 版只有版本、名称与转代管时点不同', () => {
  const diff = Object.keys(RULES.new).filter((k) => RULES.new[k] !== RULES.v3[k]).sort();
  assert.deepEqual(diff, ['custodyAfterDays', 'label', 'shortLabel', 'version']);
  assert.deepEqual(Object.keys(RULES).sort(), ['new', 'original', 'v3']);
});

test('006 AC-11 口径表与各项冻结；按版本可取第 3 版，未知版本抛错', () => {
  assert.equal(Object.isFrozen(RULES), true);
  for (const r of Object.values(RULES)) assert.equal(Object.isFrozen(r), true);
  assert.throws(() => { RULES.v3.custodyAfterDays = 5; });
  assert.equal(ruleByVersion('v3'), RULES.v3);
  assert.equal(ruleByVersion('new'), RULES.new);
  assert.throws(() => ruleByVersion('v4'), /未知口径/);
  assert.throws(() => ruleByVersion('toString'), /未知口径/);
});
