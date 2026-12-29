import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery } from '../../src/server/http.mjs';
import { createClock } from '../../src/server/clock.mjs';
import { LIST_QUERY } from '../../src/server/api.mjs';

const q = (s) => new URLSearchParams(s);
const fail = (fn) => {
  try {
    fn();
  } catch (err) {
    return { status: err.status, code: err.code, ...err.extra };
  }
  return null;
};

test('列表参数缺省值', () => {
  assert.deepEqual(parseQuery(q(''), LIST_QUERY), {
    status: 'all', nursery: null, q: null, page: '1', phone: null, pageSize: '20', sort: 'checkin_desc',
  });
});

test('AC-106 状态取值不在允许的取值里', () => {
  const e = fail(() => parseQuery(q('status=代管'), LIST_QUERY));
  assert.deepEqual(e, { status: 400, code: 'INVALID_QUERY', param: 'status', reason: '必须是 all、boarding、awaiting_pickup、custody、pending_disposal、closed、voided 之一' });
  assert.equal(fail(() => parseQuery(q('status='), LIST_QUERY)).param, 'status');
});

test('002 AC-105 状态筛选接受 voided（已作废）', () => {
  assert.equal(parseQuery(q('status=voided'), LIST_QUERY).status, 'voided');
});

test('AC-106 页码为 0、不是整数、前导 0', () => {
  for (const v of ['0', '1.5', 'abc', '-1', '01', '']) {
    const e = fail(() => parseQuery(q(`page=${v}`), LIST_QUERY));
    assert.equal(e.param, 'page', v);
    assert.equal(e.reason, '必须是大于等于 1 的整数');
  }
  assert.equal(parseQuery(q('page=99999999999999999999'), LIST_QUERY).page, '99999999999999999999');
});

test('AC-106 同一参数出现两次', () => {
  const e = fail(() => parseQuery(q('status=custody&status=custody'), LIST_QUERY));
  assert.deepEqual([e.param, e.reason], ['status', '只能出现一次']);
});

test('苗圃、单号为空', () => {
  assert.deepEqual(Object.values(fail(() => parseQuery(q('nursery='), LIST_QUERY))).slice(2), ['nursery', '不能为空']);
  assert.equal(fail(() => parseQuery(q('q='), LIST_QUERY)).param, 'q');
});

test('未识别的参数一律拒绝，排在已知参数之后报', () => {
  assert.deepEqual(Object.values(fail(() => parseQuery(q('x=1'), []))).slice(2), ['x', '不认识的参数']);
  assert.equal(fail(() => parseQuery(q('x=1&page=0'), LIST_QUERY)).param, 'page');
});

test('错误体不回显原值', () => {
  const e = fail(() => parseQuery(q('status=SECRET-VALUE'), LIST_QUERY));
  assert.equal(JSON.stringify(e).includes('SECRET-VALUE'), false);
});

test('测试时钟：未配置令牌时请求头被忽略', () => {
  const clock = createClock({ timeZone: 'Asia/Shanghai', realNow: () => new Date('2026-12-28T02:00:00Z') });
  const r = clock({ headers: { 'x-test-clock-token': 'x', 'x-test-now': '2027-01-17T09:00:00+08:00' } });
  assert.equal(r.today, '2026-12-28');
});

test('测试时钟：令牌相符时按指定时刻，令牌不符 403，时刻不合法 400', () => {
  const clock = createClock({ timeZone: 'Asia/Shanghai', testClockToken: 'tok' });
  assert.equal(clock({ headers: { 'x-test-clock-token': 'tok', 'x-test-now': '2027-01-16T23:30:00Z' } }).today, '2027-01-17');
  assert.equal(fail(() => clock({ headers: { 'x-test-clock-token': 'bad', 'x-test-now': '2027-01-17T09:00:00+08:00' } })).status, 403);
  assert.equal(fail(() => clock({ headers: { 'x-test-now': '2027-01-17T09:00:00+08:00' } })).status, 403);
  assert.equal(fail(() => clock({ headers: { 'x-test-clock-token': 'tok', 'x-test-now': '2027-01-17' } })).status, 400);
});
