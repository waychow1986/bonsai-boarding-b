// 端到端用例（编码计划 7.6）：只用 Chromium；访问地址取 AIDH_SERVICE_WEB_URL。
//
// 平台在没有依赖目录的全新检出上执行冒烟集的原命令 `npx playwright test -c …`：
// 这时 npx 找到的是镜像里全局安装的 playwright，用例 import 的 @playwright/test 与清理用的 pg
// 都解析不到。所以本文件不静态 import 任何包；发现本仓库的依赖没装时，先 `npm ci`，
// 再用本仓库的 playwright 以同样的参数重跑，退出码照传（见 support/bootstrap.mjs）。
import { ensureLocalPlaywright } from './support/bootstrap.mjs';

ensureLocalPlaywright();

export default {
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
};
