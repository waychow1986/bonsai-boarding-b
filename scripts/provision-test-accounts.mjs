// 测试环境准备命令（编码计划 7.4；005 编码计划 9.4）：执行迁移，建好核验与端到端用例用的四个账号。
// 可重复执行，只建不清。口令取 AIDH_SECRET_E2E_FRONTDESK_PASSWORD、AIDH_SECRET_E2E_SUPERVISOR_PASSWORD、
// AIDH_SECRET_E2E_FINANCE_PASSWORD、AIDH_SECRET_E2E_NURSERY_SUPERVISOR_PASSWORD，日志不写值。

import { upsertAccount } from '../src/server/accounts.mjs';
import { createPool, migrate, missingDbEnv } from '../src/server/db.mjs';

const ACCOUNTS = [
  { login: 'e2e-frontdesk', name: '核验前台', role: 'frontdesk', env: 'AIDH_SECRET_E2E_FRONTDESK_PASSWORD' },
  { login: 'e2e-supervisor', name: '核验主管', role: 'supervisor', env: 'AIDH_SECRET_E2E_SUPERVISOR_PASSWORD' },
  { login: 'e2e-finance', name: '核验财务', role: 'finance', env: 'AIDH_SECRET_E2E_FINANCE_PASSWORD' },
  {
    login: 'e2e-nursery-supervisor', name: '核验苗圃主管', role: 'supervisor', nursery: 'E2ESUP', env: 'AIDH_SECRET_E2E_NURSERY_SUPERVISOR_PASSWORD',
  },
];

const missing = [...missingDbEnv(), ...ACCOUNTS.map((a) => a.env).filter((name) => !process.env[name])];
if (missing.length) {
  for (const name of missing) console.error(`缺少 ${name}`);
  process.exit(1);
}

const pool = createPool();
try {
  await migrate(pool);
  for (const a of ACCOUNTS) {
    await upsertAccount(pool, { login: a.login, name: a.name, role: a.role, nursery: a.nursery, password: process.env[a.env] }, 'test-setup');
    console.log(`账号 ${a.login} 已就绪`);
  }
} catch (err) {
  console.error(`准备测试账号失败：${err.code ?? err.name}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
