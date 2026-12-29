# 实现报告：寄养计费和逾期代管（苗圃前台）

依据：已批准的编码计划 `plan.md`（第 1 版）、规格 `spec.md`、已批准原型 `prototype/`、意图第 3 版与人的决定（R1～R15、DC-0001～DC-0004）。

## 进度

- 已完成：编码计划第二节第 1～18 步全部完成，并按 AC 分批提交（领域规则 → 服务端与集成测试 → 页面 → 端到端用例 → 接口说明、README、截图）。
- 已完成（本轮，核验退回 LF-012）：新建页手机宽 390 的整页横向滚动与盆栽表“删除”按钮在视口外，已修复并补端到端用例。
- 正在做：无。
- 剩余：无。测试环境部署、冒烟与独立核验由后续步骤进行（本会话没有测试环境）。
- 关键决定：见下文“偏离计划的说明”；需求之外自定的事项在结果信封 `implementation.selfDecided` 中列出。
- 下一步：第 8 步准备测试环境（`testEnvironmentSetupCommands` 建核验账号，平台执行 `functionalTests`）。

## 改了什么

| 位置 | 内容 |
| --- | --- |
| `package.json`、`package-lock.json` | 加运行时依赖 `pg`、开发依赖 `@playwright/test`（1.65.1）、`engines.node >=22`；脚本 `test`、`test:integration`、`test:e2e`、`start` |
| `src/orders.mjs` | 抽出 `orderProblems(input)` 列出全部登记问题；判断条件、消息原文、顺序不变，`createOrder` 对外行为不变（`2026-02-30` 照旧接受）；某一盆为 `null` 时记现有消息而不抛 `TypeError`（D-16） |
| `src/domain/` | 纯函数：`dates`（日期、时区、中文显示）、`decimal`（BigInt 精确十进制、四舍五入到角）、`status`（五种状态与每日状态）、`billing`（续寄链合并结算）、`transfer`（转待处置四项条件与“还差什么”）、`rules`（通知、出园、续寄的日期规则，含 DC-0002 出园日不早于转待处置日；可办理操作） |
| `src/server/` | `input`（接口层类型检查，D-3、D-14）、`db`（连接池、advisory lock 下迁移、事务）、`http`（JSON、Cookie、统一的查询参数严格解析）、`clock`（苗圃“今天”与测试时钟）、`auth`（scrypt、会话 8 小时）、`accounts`（ACCOUNTS 同步）、`repo`（SQL，列表状态用 SQL `CASE` 筛选计数分页）、`api`（第六节全部接口）、`app`（路由、登录检查、页面与静态文件、安全响应头）、`main`（启动） |
| `migrations/001_init.sql` | 第五节的表与约束 |
| `public/` | 登录、列表、详情（含四个对话框）、新建四个页面；`app.css`、`app.js`、`settlement.js` 等 |
| `scripts/provision-test-accounts.mjs` | 测试环境准备：迁移并建 `e2e-frontdesk`、`e2e-supervisor` |
| `Dockerfile`、`.dockerignore` | 按计划 9.3 |
| `docs/api.md`、`README.md` | 接口说明（与计划第六节一致，含只增的展示字段）；运行与测试说明 |
| `tests/unit/`、`tests/integration/`、`tests/e2e/` | 见“怎么证明” |

`tests/orders.test.mjs` 未改，4 个用例全部通过。`docs/dependencies.json`、`docs/deployment.json`、`scripts/probe-db.sh`、`runtime/deployment.json` 未改。

## 偏离计划的说明（非实质）

1. 文件拆分：结算明细的页面渲染单独放在 `public/settlement.js`（详情页与出园预览共用）；集成测试拆为 `helpers.mjs`、`auth`、`orders`、`operations`、`db` 五个文件；端到端公用函数放在 `tests/e2e/support/env.mjs`。
2. 会话过期时，页面请求 302 到 `/login?next=…&reason=expired`，登录页据此显示“登录已过期，请重新登录”（计划第四节写 `/login` 其他参数不读取；这里只多读一个提示用的参数，不影响登录与跳转规则）。
3. 接口在计划契约上只增不改地补了只读展示字段：`noteFacts.transferredBy`（列表“说明”栏“某日由某某转入”）、`OrderDetail.noteFacts`（详情头部状态说明）、`transferCheck.conditions[].text/detail` 与 `transferCheck.shortfalls`（条件清单的当前情况）。已写进 `docs/api.md`。
4. 转待处置提示文字：AC12 的相隔天数写成“最早、最晚两次有效通知 12月12日与12月16日相隔 4 天，还差 1 天”，通知次数写成“有效通知 n 次，还差 k 次通知”，以同时满足计划 3.3 的句式与计划 8.1 写明要断言的原文（“12月12日与12月16日相隔 4 天、还差 1 天”“有效通知 0 次，还差 2 次”）。
5. 静态文件中只有登录页用到的 `app.css`、`app.js`、`login.js` 不要求登录，其余页面脚本要求登录。

## 怎么证明

本会话实际运行（Node 26.13.1，dev PostgreSQL 17，`localhost:8080`）：

| 类别 | 命令 | 结果 | 用时 |
| --- | --- | --- | --- |
| 安装 | `npm ci --no-audit --no-fund` | 成功 | 约 0.5 秒（有缓存） |
| 静态检查 | `git ls-files -z '*.mjs' '*.js' \| xargs -0 -r -n1 node --check` | 通过 | 约 1 秒 |
| 构建 | `node --input-type=module -e "await import('./src/server/app.mjs')"` | 通过 | <1 秒 |
| 单元 | `node --test tests/orders.test.mjs tests/unit/` | 71 通过，0 失败 | 约 0.3 秒 |
| 集成 | `node --test --test-concurrency=1 tests/integration/` | 43 通过，0 失败 | 约 12 秒 |
| 端到端（本次新写，全部） | `npx playwright test -c tests/e2e/playwright.config.mjs`（`AIDH_SERVICE_WEB_URL=http://localhost:8080`） | 首轮 25 通过，0 失败；连跑两次，结束后库中没有残留的 `E2E%` 单子 | 约 10 秒 |
| LF-012 修复后重跑 | 上面五行的静态检查、构建、单元、集成、端到端全部命令 | 静态检查、构建通过；单元 71 通过；集成 43 通过；端到端 26 通过（含新增的「LF-012 手机宽 390…」），0 失败 | 约 1 秒、<1 秒、0.3 秒、12 秒、10 秒 |

没有运行：测试环境（HTTPS 网关后）上的部署、端到端与冒烟——本步骤没有测试环境；H-6（测试环境为 HTTPS、`Secure` Cookie 可用）仍待第 8 步验证。

验收标准与测试（U＝`tests/unit/`，I＝`tests/integration/`，E＝`tests/e2e/`；用例名以 AC 编号开头）：

| 验收标准 | U | I | E |
| --- | --- | --- | --- |
| AC1 | billing.test「AC1」 | operations.test「AC1」 | billing.spec「AC1」 |
| AC2 | billing.test「AC2」 | operations.test「AC-116」 | billing.spec「AC2」 |
| AC3 | billing.test「AC3」×3 | — | billing.spec「AC3」 |
| AC4 | billing.test「AC4」、decimal.test「AC4」 | — | billing.spec「AC4」 |
| AC5 | billing.test「AC5」 | — | billing.spec「AC5」 |
| AC6 | status.test「AC6」×2 | operations.test「AC6」 | list.spec「AC6」 |
| AC7 | — | operations.test「AC7」、db.test「SQL 状态…一致」 | list.spec「AC7」 |
| AC8 | billing.test「AC8」 | operations.test「AC-115…AC8」 | transfer.spec「AC8」 |
| AC9、AC-102 | — | operations.test「AC9、AC-102」 | transfer.spec「AC9、AC-102」 |
| AC10、AC-111 | transfer.test「AC10」 | operations.test「AC10…AC-111」 | transfer.spec「AC10、AC-111」 |
| AC11 | transfer.test「AC11」 | operations.test「AC11」 | transfer.spec「AC11」 |
| AC12 | transfer.test「AC12」×2 | operations.test「AC12」 | transfer.spec「AC12」 |
| AC13 | rules.test「AC13」 | operations.test「AC13」 | transfer.spec「AC13」 |
| AC14 | billing.test「AC14」 | operations.test「AC14」 | renewal.spec「AC14」 |
| AC15 | order-problems.test、input.test「AC15」 | orders.test「AC15」×2 | new-order.spec「AC15」×2 |
| AC16 | — | auth.test「AC16」×2 | auth.spec「AC16」 |
| AC-101 | rules.test「AC-101」×2 | operations.test「AC-101」 | transfer.spec「AC9…」（晚于今天） |
| AC-103、AC-105 | — | orders.test「AC-103」「AC-105」 | list.spec「AC-103…AC-105」 |
| AC-104 | — | orders.test「AC-104」 | list.spec「AC-104」 |
| AC-106 | query.test「AC-106」×3 | orders.test「AC-106」「查询参数统一规则」 | list.spec「AC-106」 |
| AC-107 | rules.test「AC-107」×2 | operations.test「AC-107」 | renewal.spec「AC-107」 |
| AC-108 | billing.test「AC-108」 | operations.test「AC-108」 | — |
| AC-109 | transfer.test「AC-109」 | operations.test「AC-109」 | — |
| AC-110 | — | operations.test「AC-110」 | renewal.spec「AC-110」 |
| AC-112 | status.test「AC-112」 | orders.test「AC-112」 | — |
| AC-113 | — | auth.test「AC-113」×2 | auth.spec「AC-113」 |
| AC-114 | billing.test、decimal.test「AC-114」 | — | — |
| AC-115 | rules.test「AC-115」 | operations.test「AC-115…」 | billing.spec「AC1…AC-115」 |
| AC-116 | — | operations.test「AC-116」 | billing.spec「AC-116」 |
| AC-117 | — | operations.test「AC-117」「续寄单号并发」 | concurrency.spec「AC-117」 |
| AC-118 | billing.test「AC-118」 | — | — |
| AC-119 | input.test「AC-119」×4 | orders.test「AC-119」×2、「请求体不是 JSON 对象…」 | — |
| DC-0002 | rules.test「DC-0002」 | operations.test「DC-0002」 | — |
| 新建单号并发 | — | orders.test「新建单号并发」 | — |
| TG-1 日志不含口令与客户内容 | — | auth.test「TG-1」 | 核验无日志入口，记为测试缺口（计划 8.3） |

## 截图清单

`reports/screenshots/`，桌面 1366×900、手机宽 390×844，“今天”经测试时钟设为 2027 年 1 月 17 日，数据为截图脚本经公开接口自造：

| 文件 | 页面 | 检查点 |
| --- | --- | --- |
| LF-001.png | 登录页（被要求先登录） | LF-001、AC16 |
| LF-002.png | 列表，手机宽 390 | LF-002、LF-004（窄屏只留单号与状态、约定取回日、说明） |
| LF-003.png | 列表（全部） | LF-003、LF-004、AC7 |
| LF-004.png | 列表（代管页签，“可转待处置”标记） | LF-004、AC7 |
| LF-005.png | 详情头部与操作按钮（前台，代管单） | LF-005、AC13 |
| LF-006.png | 详情（续寄链卡片、左右两栏） | LF-006、AC14 |
| LF-007.png | 详情的取回通知记录，手机宽 390 | LF-007、AC12 |
| LF-008.png | 转待处置被拒（主管） | LF-008、AC12 |
| LF-009.png | 续寄链合并结算明细 | LF-009、AC14 |
| LF-010.png | 登记出园对话框与预览（待处置单） | LF-010、AC8、AC-116 |
| LF-011.png | 续寄对话框 | LF-011 |
| LF-012.png | 新建页保存失败，手机宽 390（盆栽两盆，每盆一张小卡片，“删除”在视口内，无整页横向滚动）；桌面 1366 的两列排布与盆栽表格未改，已由核验确认 | LF-012、AC15 |

LF-013（中文日期）在以上各图中体现。与原型逐屏对照后改过一轮：日期范围改为“2026年12月2日至12月9日”（原型的 `formatRange` 在 Chromium 中显示为“2026/12/2 – 2026/12/9”）、结算合计改为与说明并排、通知记录人不折行、表格数字不折行、新建页先在页面上按登记规则提示、手机宽度列表收起次要列。

## 改了哪个用例与理由

无（本次没有因测试环境退回而修改用例）。

## 修复说明

### 核验退回 LF-012：手机宽 390 新建页整页横向滚动，盆栽行“删除”在视口外

- 复现：本机 390×844 打开新建页，`document.documentElement.scrollWidth` 为 409；盆栽表宽 471 px，“删除”右边缘 x=457，与核验描述一致。
- 根因（两处）：
  1. 盆栽表表头最后一格的“操作”用 `.sr-only`（`position: absolute`）隐藏，它的祖先都没有定位，绝对定位元素逃出了 `.table-wrap` 的 `overflow-x: auto`，按表格右端的位置把整页撑到 409 px。
  2. 盆栽表在窄屏仍是五列表格（盆、盆径、日单价、说明、删除，输入框固定 120 px），宽于 336 px 的可用宽度，“删除”只能横向拖动表格才看到。
- 修改：
  - `public/app.css`：`.table-wrap` 加 `position: relative`，表格里的 `.sr-only` 留在可滚动区域内（各页共用；列表、详情原本没有整页横向滚动，改后仍然没有，端到端全部通过）；≤600px 时 `table.pots` 改为每盆一张小卡片——第一行“盆 n”与“删除”，第二行盆径、日单价两个输入框各占一半（上方显示栏名），大盆说明在下一行。
  - `public/new.js`：盆栽表加 `class="pots"`，盆径、日单价、删除三格加类名与 `data-label`（栏名），供窄屏显示；输入框的无障碍名称、校验与提交不变。
- 测试：新增端到端用例 `tests/e2e/new-order.spec.mjs`「LF-012 手机宽 390：新建页没有整页横向滚动，每盆的输入框与“删除”都在视口内」。修改前运行：失败（`scrollWidth` 预期 ≤390，实际 409）；修改后运行：通过；全量端到端 26 通过。
- 可能影响：LF-012、AC15（新建页）；`.table-wrap` 为各页共用，涉及 LF-002～LF-011 的表格，本机复查：列表页 390 宽 `scrollWidth` 为 390；详情页没有单独复查，它的表格同在 `.table-wrap` 内，`position: relative` 只会把溢出限制在表格的滚动区域内，不会让页面变宽。
