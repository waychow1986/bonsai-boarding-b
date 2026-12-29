// 005 编码计划 10.1：账号配置接受财务角色与主管的所属苗圃（FR-001、FR-002、E-7）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAccountsConfig } from '../../src/server/accounts.mjs';
import { toAccount } from '../../src/server/auth.mjs';
import { allowedActions, FINANCE_READ_ONLY } from '../../src/domain/rules.mjs';

const base = { login: 'a', name: '甲', password: 'p' };

test('005 AC10 账号配置接受财务角色与带所属苗圃的主管', () => {
  const list = parseAccountsConfig(JSON.stringify([
    { ...base, login: 'f', role: 'finance' },
    { ...base, login: 's', role: 'supervisor', nursery: 'QS' },
  ]));
  assert.equal(list.length, 2);
  assert.equal(list[1].nursery, 'QS');
});

test('005 E-7 没有新内容的旧配置照常通过', () => {
  const list = parseAccountsConfig(JSON.stringify([{ ...base, role: 'frontdesk' }, { ...base, login: 'b', role: 'supervisor' }]));
  assert.deepEqual(list.map((a) => a.role), ['frontdesk', 'supervisor']);
});

test('005 FR-002 所属苗圃为空文字或不是文字时这一项不合格，消息只含序号', () => {
  for (const nursery of ['', 12, null, true]) {
    assert.throws(
      () => parseAccountsConfig(JSON.stringify([{ ...base, role: 'frontdesk' }, { ...base, login: 'b', role: 'supervisor', nursery }])),
      (err) => err.message === 'ACCOUNTS item 1 is invalid',
    );
  }
  assert.throws(() => parseAccountsConfig(JSON.stringify([{ ...base, role: 'cashier' }])), /ACCOUNTS item 0 is invalid/);
});

test('005 FR-001 Account：财务的角色名为“财务”，只有主管带所属苗圃', () => {
  assert.deepEqual(toAccount({ login: 'f', name: '财', role: 'finance', nursery: null }), {
    login: 'f', name: '财', role: 'finance', roleLabel: '财务', nursery: null,
  });
  assert.equal(toAccount({ login: 's', name: '主', role: 'supervisor', nursery: 'QS' }).nursery, 'QS');
  assert.equal(toAccount({ login: 's', name: '主', role: 'supervisor' }).nursery, null);
  assert.equal(toAccount({ login: 't', name: '前', role: 'frontdesk', nursery: 'QS' }).nursery, null);
});

test('005 FR-050 财务的 actions 全部不可办，原因为只读说明', () => {
  const order = { checkIn: '2026-12-01', pickupDate: '2026-12-10', pauses: [] };
  const a = allowedActions(order, '2026-12-05', 'finance');
  const front = allowedActions(order, '2026-12-05', 'frontdesk');
  assert.deepEqual(Object.keys(a).sort(), Object.keys(front).sort());
  for (const [k, v] of Object.entries(a)) {
    if (k.startsWith('can')) assert.equal(v, false, k);
    else assert.equal(v, FINANCE_READ_ONLY, k);
  }
});
