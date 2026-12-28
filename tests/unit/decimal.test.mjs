import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../src/domain/decimal.mjs';

test('乘法与求和不产生浮点误差', () => {
  const x = D.mulInt(D.parseDecimal('4.15'), 3);
  assert.equal(D.format(x), '12.45');
  assert.equal(D.format(D.mul(D.mulInt(D.parseDecimal('4.15'), 3), D.ONE_AND_HALF)), '18.675');
});

test('AC4 四舍五入到角：12.45 → 12.5，12.34 → 12.3', () => {
  assert.equal(D.formatJiao(D.parseDecimal('12.45')), '12.5');
  assert.equal(D.formatJiao(D.parseDecimal('12.34')), '12.3');
  assert.equal(D.formatJiao(D.parseDecimal('27')), '27.0');
  assert.equal(D.formatJiao(D.parseDecimal('0.04')), '0.0');
  assert.equal(D.formatJiao(D.parseDecimal('0.05')), '0.1');
  assert.equal(D.formatJiao(D.parseDecimal('9.96')), '10.0');
});

test('AC-114 金额格式：去掉末尾的 0', () => {
  assert.equal(D.format(D.parseDecimal('67.50')), '67.5');
  assert.equal(D.format(D.parseDecimal('45.000')), '45');
  assert.equal(D.format(D.parseDecimal('0.010')), '0.01');
});

test('JSON 数字展开成普通十进制文字', () => {
  assert.equal(D.toPlainDecimal(1e-7), '0.0000001');
  assert.equal(D.toPlainDecimal(4.15), '4.15');
  assert.equal(D.toPlainDecimal(30), '30');
  assert.equal(D.toPlainDecimal(1.5e21), '1500000000000000000000');
  assert.equal(D.toPlainDecimal(1.25e-3), '0.00125');
  assert.throws(() => D.toPlainDecimal(Infinity));
});
