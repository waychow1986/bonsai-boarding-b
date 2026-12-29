// 端到端运行前的依赖自举（只用 Node 自带模块）。
// 由 playwright.config.mjs 在加载配置时调用：
// - 本仓库已装好 @playwright/test：什么都不做；
// - 没装（全新检出，由全局 playwright 加载到这里）：在仓库根目录执行 `npm ci`
//   （同一检出里同时有别的命令在装时，用锁目录排队等它装完），
//   然后用本仓库的 playwright 命令行以同样的参数重跑，并以它的退出码结束当前进程。
//   这样用例与运行器用的是同一份 @playwright/test，不会出现两份 playwright 并存。
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const LOCK = path.join(ROOT, '.e2e-install.lock');
const STALE_MS = 10 * 60_000;

function localCli() {
  const cli = path.join(ROOT, 'node_modules', '@playwright', 'test', 'cli.js');
  return existsSync(cli) && existsSync(path.join(ROOT, 'node_modules', 'pg', 'package.json')) ? cli : null;
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function installOnce() {
  for (;;) {
    try {
      mkdirSync(LOCK);
      break;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      try {
        if (Date.now() - statSync(LOCK).mtimeMs > STALE_MS) rmSync(LOCK, { recursive: true, force: true });
      } catch { /* 锁刚被释放 */ }
      sleep(500);
    }
  }
  try {
    if (localCli()) return;
    const r = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: ROOT, stdio: ['ignore', 2, 2] });
    if (r.status !== 0) {
      console.error(`端到端依赖安装失败（npm ci 退出码 ${r.status ?? r.signal}）`);
      process.exit(r.status || 1);
    }
  } finally {
    rmSync(LOCK, { recursive: true, force: true });
  }
}

export function ensureLocalPlaywright() {
  if (localCli()) return;
  installOnce();
  const cli = localCli();
  if (!cli) {
    console.error('端到端依赖安装后仍找不到 @playwright/test 或 pg');
    process.exit(1);
  }
  const r = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });
  process.exit(r.status ?? 1);
}
