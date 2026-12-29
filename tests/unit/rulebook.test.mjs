import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES, ruleFor, ruleView, SWITCH_DATE } from '../../src/domain/rulebook.mjs';

test('003 分界：2027-02-28 为原口径，2027-03-01 起为新口径', () => {
  assert.equal(SWITCH_DATE, '2027-03-01');
  assert.equal(ruleFor('2026-12-29').version, 'original');
  assert.equal(ruleFor('2027-02-28').version, 'original');
  assert.equal(ruleFor('2027-03-01').version, 'new');
  assert.equal(ruleFor('2027-12-31').version, 'new');
});

test('003 两版只有大盆界线与转代管时点不同；名称与规格 FR-003 逐字相同', () => {
  const diff = Object.keys(RULES.original).filter((k) => RULES.original[k] !== RULES.new[k]).sort();
  assert.deepEqual(diff, ['custodyAfterDays', 'label', 'largePotCm', 'version']);
  assert.deepEqual(ruleView(RULES.original), { version: 'original', label: '原口径（2027年3月1日前）', largePotCm: '40', custodyNthDay: 8 });
  assert.deepEqual(ruleView(RULES.new), { version: 'new', label: '新口径（2027年3月1日起）', largePotCm: '35', custodyNthDay: 6 });
});

test('003 AC-104 口径不可修改（没有切换的入口）', () => {
  assert.throws(() => { RULES.new.largePotCm = '40'; });
  assert.throws(() => { RULES.extra = {}; });
});
