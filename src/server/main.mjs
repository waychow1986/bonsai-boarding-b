// 服务入口：读环境变量、执行迁移、同步配置账号、监听 PORT（缺省 8080）。

import { createServer } from 'node:http';
import { isValidTimeZone } from '../domain/dates.mjs';
import { parseAccountsConfig, syncConfiguredAccounts } from './accounts.mjs';
import { createApp } from './app.mjs';
import { createPool, migrate, missingDbEnv } from './db.mjs';
import { errorFields, log } from './log.mjs';

async function main() {
  const env = process.env;
  const missing = missingDbEnv(env);
  if (missing.length) {
    log.error('missing database settings', { missing });
    process.exit(1);
  }
  const timeZone = env.AIDH_CONFIG_NURSERY_TIME_ZONE || 'Asia/Shanghai';
  if (!isValidTimeZone(timeZone)) {
    log.error('invalid NURSERY_TIME_ZONE');
    process.exit(1);
  }
  const pool = createPool(env);
  try {
    const applied = await migrate(pool);
    log.info('migrations done', { applied });
  } catch (err) {
    log.error('migration failed', errorFields(err));
    process.exit(1);
  }

  if (env.AIDH_SECRET_ACCOUNTS) {
    try {
      const result = await syncConfiguredAccounts(pool, parseAccountsConfig(env.AIDH_SECRET_ACCOUNTS));
      log.info('accounts synced', result);
    } catch (err) {
      // 消息只含条目序号，不含账号内容
      log.error('accounts sync failed', { reason: err.message.startsWith('ACCOUNTS') ? err.message : 'database error', ...errorFields(err) });
    }
  } else {
    log.warn('ACCOUNTS not provided; configured staff accounts were not synced');
  }

  const testClockToken = env.AIDH_SECRET_TEST_CLOCK_TOKEN || null;
  if (testClockToken) log.info('test clock enabled');

  const server = createServer(createApp({ pool, timeZone, testClockToken }));
  const port = Number(env.PORT || 8080);
  server.listen(port, () => log.info('listening', { port }));

  const stop = () => {
    server.close(() => pool.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main().catch((err) => {
  log.error('startup failed', errorFields(err));
  process.exit(1);
});
