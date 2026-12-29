// 端到端用例（编码计划 7.6）：只用 Chromium；访问地址取 AIDH_SERVICE_WEB_URL。
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  workers: 4,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  outputDir: `${process.env.TMPDIR || '/tmp'}/pb-e2e-results`,
  use: {
    baseURL: process.env.AIDH_SERVICE_WEB_URL,
    browserName: 'chromium',
    viewport: { width: 1366, height: 900 },
    locale: 'zh-CN',
    trace: 'off',
  },
});
