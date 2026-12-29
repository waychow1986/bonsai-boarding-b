import { test } from 'node:test';
import assert from 'node:assert/strict';
import { customerProblems, maskPhone, normalizePhone, phoneQuery, sameCustomer } from '../../src/domain/customer.mjs';

const ok = { customerName: '张丽华', customerPhone: '13812345678' };
const msgs = (over) => customerProblems({ ...ok, ...over }).problems;

test('004 AC-102 电话去掉首尾空白、中间的空格与短横线', () => {
  for (const v of ['138-1234-5678', '138 1234 5678', ' 13812345678 ', '138　1234\t5678']) assert.equal(normalizePhone(v), '13812345678', v);
  assert.equal(normalizePhone(null), '');
});

test('004 AC11 客户姓名的每种问题与提示原文', () => {
  for (const v of [undefined, null, '', '   ']) assert.deepEqual(msgs({ customerName: v }), [{ field: 'customerName', message: '请填写客户姓名' }]);
  for (const v of [5, ['张'], { a: 1 }, true]) assert.deepEqual(msgs({ customerName: v }), [{ field: 'customerName', message: '客户姓名 必须是文字' }]);
  assert.deepEqual(msgs({ customerName: '字'.repeat(51) }), [{ field: 'customerName', message: '客户姓名最多 50 个字，现在是 51 个字' }]);
  assert.deepEqual(msgs({ customerName: ` ${'字'.repeat(50)} ` }), []);
  // 按码点计：表情符号算 1 个字
  assert.deepEqual(msgs({ customerName: '😀'.repeat(50) }), []);
  assert.equal(msgs({ customerName: '😀'.repeat(51) })[0].message, '客户姓名最多 50 个字，现在是 51 个字');
});

test('004 AC11 客户电话的每种问题与提示原文', () => {
  const phone = (v) => msgs({ customerPhone: v });
  for (const v of [undefined, null, '', '  ', ' - ']) assert.deepEqual(phone(v), [{ field: 'customerPhone', message: '请填写客户电话' }], String(v));
  for (const v of [13812345678, ['13812345678'], true]) assert.deepEqual(phone(v), [{ field: 'customerPhone', message: '客户电话 必须是文字' }]);
  assert.equal(phone('1381234567a')[0].message, '客户电话只能填数字');
  assert.equal(phone('+8613812345678')[0].message, '客户电话只能填数字');
  assert.equal(phone('1381234567')[0].message, '客户电话应为 11 位手机号，现在是 10 位');
  assert.equal(phone('138123456789')[0].message, '客户电话应为 11 位手机号，现在是 12 位');
  assert.equal(phone('03812345678')[0].message, '客户电话应为 1 开头的 11 位手机号');
});

test('004 AC11 两项都错时都列出，先姓名后电话；消息不含输入原值', () => {
  const p = customerProblems({ customerName: 'X'.repeat(60), customerPhone: '139SECRET99' }).problems;
  assert.deepEqual(p.map((x) => x.field), ['customerName', 'customerPhone']);
  assert.equal(JSON.stringify(p).includes('SECRET'), false);
  assert.equal(JSON.stringify(p).includes('XXXX'), false);
});

test('004 AC11 通过时返回规范化后的值', () => {
  assert.deepEqual(customerProblems({ customerName: '  张丽华 ', customerPhone: '138-1234-5678' }), {
    problems: [], value: { name: '张丽华', phone: '13812345678' },
  });
});

test('004 AC2 电话查询条件：后四位、完整号码、空、不合要求', () => {
  assert.deepEqual(phoneQuery('5678'), { mode: 'last4', digits: '5678' });
  assert.deepEqual(phoneQuery('56-78'), { mode: 'last4', digits: '5678' });
  assert.deepEqual(phoneQuery('138 1234 5678'), { mode: 'full', digits: '13812345678' });
  // 11 位数字按完整号码查，不另查是否以 1 开头（FR-011）
  assert.deepEqual(phoneQuery('03812345678'), { mode: 'full', digits: '03812345678' });
  for (const v of ['', '  ', ' - ']) assert.deepEqual(phoneQuery(v), { empty: true });
  for (const v of ['123456', '1381234567', '138123456789', '56a8', '567']) assert.deepEqual(phoneQuery(v), { invalid: true }, v);
});

test('004 AC9 导出用的脱敏：前 3 位 + **** + 后 4 位', () => {
  assert.equal(maskPhone('13812345678'), '138****5678');
  assert.equal(maskPhone(null), '');
  assert.equal(maskPhone(''), '');
});

test('004 AC-105 只差首尾空白、电话中的空格与短横线时为没有改动', () => {
  const order = { customerName: '张丽华', customerPhone: '13812345678' };
  assert.equal(sameCustomer(order, customerProblems({ customerName: ' 张丽华 ', customerPhone: '138-1234 5678' }).value), true);
  assert.equal(sameCustomer(order, { name: '张丽', phone: '13812345678' }), false);
  assert.equal(sameCustomer(order, { name: '张丽华', phone: '13812345679' }), false);
  assert.equal(sameCustomer({ customerName: null, customerPhone: null }, { name: '张丽华', phone: '13812345678' }), false);
});
