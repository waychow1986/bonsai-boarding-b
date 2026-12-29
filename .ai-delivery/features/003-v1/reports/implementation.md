# 实现报告：计费和代管按公司新口径调整（003-v1）

依据：编码计划 `plan.md`（第 3 版，已批准）、规格 `spec.md`、意图第 3 版、已批准原型（提交 b0dff14）与产品负责人对 R1～R4 的决定。

## 进度

- 已完成（按编码计划第 2 节 4 步，全部完成）：
  - 第 1 步 领域规则：新增 `src/domain/rulebook.mjs`（两版口径常量、`ruleFor`、`ruleView`）；`status.mjs`、`billing.mjs`、`transfer.mjs` 改为显式传口径（漏传抛错），`settle` 按出园日取口径并在结果中带 `rules: { version, basis }`。单元测试 `tests/unit/rulebook.test.mjs`、`tests/unit/rules-switch.test.mjs`（AC1、AC2、AC3、AC7、AC9、AC-103、AC-105、AC-106、AC-107，以及原口径下结算逐字段不变的不变量）。
  - 第 2 步 服务端：`withSnapshot`；列表改为“领域函数判断进行中单子 + SQL 筛选、计数、分页”（`findOpenOrders`、`statusSql`）；详情 `rules`、`upcomingRules`、`potRules`、`pots[].largeFromSwitch`、`settlement.rules`（上线前快照读出时标原口径、`preRelease: true`）；`/api/me` 的 `rules`、`nextRules`；出园预览与作废预览带口径；作废给原单结算按续寄日、`basis.kind: renewal_voided`；旧单造数入口支持 `checkOut`；`refreshCustody` 显式按原口径写回 `custody_from`，并按计划第 5 节末改写注释。集成测试 `tests/integration/rules.test.mjs`。
  - 第 3 步 页面：`app.js`（`ruleTag`、`ruleBasisText`）、`settlement.js`（口径行与按口径的计费说明）、`order.js`（基本信息代管注与提前提示、盆栽一节口径注与逐盆提示、结算一节说明、转待处置口径注、登记出园对话框的出园日说明与口径提醒）、`new.js`（大盆说明、逐行提示）、`app.css`。端到端用例 `tests/e2e/rules.spec.mjs`（13 个，标题以“003 ”开头）。截图 9 张。
  - 第 4 步 文档：`docs/api.md`（口径对象、新字段、列表状态判断、`custody_from` 说明、造数入口 `checkOut`）、`README.md`。
  - 按计划第 9 节修改已有测试（见下文“改了哪个用例与理由”）。
  - 核验退回 LF-007、LF-008 的修复（第 2 轮，见“修复说明”）：已完成。
- 正在做：无。
- 剩余：无。测试环境部署、全量端到端与冒烟由平台在准备测试环境时执行。
- 关键决定：列表状态与详情用同一个领域函数判断（计划 T-4），不做数据库迁移，`custody_from` 只按原口径写回、本版不读取（计划 T-3）；口径随结算快照保存为 `rules: { version, basis }`，没有 `rules` 的快照视为本次上线前已结算（计划 T-5、T-6）。
- 下一步：交平台准备测试环境。

## 偏离计划的说明（均为非实质偏离）

| 计划位置 | 实际做法 | 理由 |
| --- | --- | --- |
| 3.1 `rulebook.mjs` | 另加 `ruleByVersion`（按保存的版本取口径）与 `requireRule`（口径必填的检查）；`ruleFor` 缺少日期时抛错；口径对象冻结 | 读取快照中的版本、落实 T-2“漏传抛错” |
| 3.2 / 9 `status.test.mjs` | 在文件头用包装函数统一传 `RULES.original`、`dayStatus` 传原口径的代管起始日，没有逐个调用处改写 | 效果与逐处补参数相同，断言不变 |
| 5 `statusSql` | 函数参数为两个 seq 列表的参数序号 `statusSql(custodyParam, awaitingParam)` | 计数与分页两条 SQL 的参数位置不同 |
| 4.4 造数入口 | `parseLegacyOrder(body, { today })` 增加 `today`，用于“出园日不能晚于今天” | 校验需要今天 |
| 8.1 不变量 | 改动前的 `settle` 输出存为 `tests/unit/fixtures/settle-original.json`，场景在 `tests/unit/fixtures/settle-scenarios.mjs`（13 个出园日早于 2027-03-01 的场景，含 35～39.9 厘米、暂停、待处置、续寄链） | 计划要求“把改动前的输出写成期望值” |
| 12 H-3 | 集成测试中加一条只记录不断言的耗时用例：2000 张进行中单子（400 张有暂停）时列表请求 44 毫秒（本机、dev 库） | 验证 H-3，后备做法不需要 |
| 6 `app.css` | 原口径标签的类名用 `.ver.original`（原型为 `.ver.old`），样式相同 | 与接口 `version` 取值一致 |

## 截图清单

截图在 `reports/screenshots/`，在本机 `localhost` 经测试时钟拍摄（桌面 1366×900，LF-006 为手机宽 390），对照已批准原型改过一轮（口径标签与前后文字之间加间距），结束前重拍。

| 文件 | 页面与场景 | 检查点 / 验收标准 |
| --- | --- | --- |
| `LF-001.png` | 详情：今天 2027-03-05，3 月 5 日出园的单子，盆栽一节与结算明细（口径行“新口径 · 按出园日 2027年3月5日 判断”） | LF-001、AC5、AC7 |
| `LF-002.png` | 登记出园对话框：今天 2027-03-02 补登出园日 2027-02-27，出园日说明、提醒“所选出园日早于 2027 年 3 月 1 日，整单按原口径计算”、预览标原口径、“确认出园”可用 | LF-002、AC9、AC-102 |
| `LF-003.png` | 作废续寄单对话框：今天 2027-03-05，原单结算预览标原口径“按续寄日 2027年2月20日 判断” | LF-003、AC9 |
| `LF-004.png` | 详情：上线前已结算的单子（经造数入口），盆栽一节“按这张单结算时的 原口径 显示”与结算明细“本次调整上线前已结算，金额不变” | LF-004、AC6 |
| `LF-005.png` | 详情：今天 2027-02-26、有参展暂停的待取单，基本信息末尾的新口径提前提示，盆栽 37 厘米行“2027年3月1日（含）以后出园按大盆计” | LF-005、AC-101、LF-007（原口径） |
| `LF-006.png` | 新建寄养单（手机宽 390）：今天 2027-02-26，大盆说明带“2027年3月1日起改为 35 厘米及以上。”，输入 37 厘米时的提前提示 | LF-006、LF-005、AC8 |
| `LF-007.png` | 详情：今天 2027-03-16 的代管单，“代管 2027年3月16日 起 · 约定取回日后第 6 个养护日”、最早可转待处置 2027年4月15日、转待处置一节口径注（修复后重拍） | LF-007、AC3 |
| `LF-008.png` | 详情：今天 2027-03-16 还没出园的单子，结算一节“登记出园时按出园日适用的口径结算……”与按钮“登记出园并预览结算”（修复后重拍） | LF-008 |
| `LF-009.png` | 寄养单列表：今天 2027-03-01，列与标签页与现在相同，没有口径列 | LF-009、AC4 |

## 改了哪个用例与理由

按编码计划第 9 节，只做年份平移或签名适配，测试名（含冒烟集引用的“002 AC-4”）与断言含义不变：

| 文件 | 改了什么 | 理由 |
| --- | --- | --- |
| `tests/unit/status.test.mjs` | 领域函数补传原口径；002 一节用 `paused()` 的用例日期从 2027 年平移到 2026 年同月同日 | 函数签名改为必须传口径；这些用例的“今天”在 2027-03 以后会改用新口径，它们要验证的是暂停对原口径的影响 |
| `tests/unit/billing.test.mjs` | “AC7 暂停与代管、待处置重叠…”“FR-025 暂停跨越在养与待取…”“AC8 续寄链两段各有暂停…”三个用例的 2027 年日期平移到 2026 年 | 出园日跨过分界后会按新口径结算，原期望是原口径的结果 |
| `tests/integration/db.test.mjs` | “列表用的 SQL 状态与领域函数 currentStatus 逐一一致”“R-1 含暂停与作废时…”改为写库造单、调用 `repo.listOrders`，与 `currentStatus` 逐张比较（今天取 2026-12 至 2027-03-16 多个日期）；`custody_from` 的断言按 `RULES.original` | 被测 SQL 改为带 seq 参数的 `statusSql`，保留“SQL 与领域函数一致”的不变量 |
| `tests/integration/pauses.test.mjs` | `FEB` 常量及使用它的用例中 2027 年 2～5 月的日期与文字（含“2027 年已暂停 2 次”）平移到 2026 年；“002 AC7 暂停与代管、待处置重叠”（12 月进园的单子）不改 | 同上 |
| `tests/e2e/pause.spec.mjs` | 同上：`FEB` 及使用它的用例（002 AC-1～AC-6、AC-8、AC-103）日期与页面文字平移到 2026 年；“002 AC-7”不改 | 同上；“002 AC-4”（冒烟 SMK-004）只改日期，标题、命令与断言含义不变 |
| `tests/e2e/support/env.mjs` | 新增 `createLegacySettledOrder` | 端到端造上线前已结算的单子（计划 7.3） |

第 2 轮（修复核验退回）：

| 文件 | 改了什么 | 理由 |
| --- | --- | --- |
| `tests/e2e/billing.spec.mjs`、`concurrency.spec.mjs`、`list.spec.mjs`、`pause.spec.mjs`、`renewal.spec.mjs`、`transfer.spec.mjs`、`rules.spec.mjs` | 定位头部按钮 `getByRole('button', { name: '登记出园' })` 加 `exact: true` | 结算一节新增按钮“登记出园并预览结算”后，按名称的默认部分匹配会同时命中两个按钮；只是定位写法，断言含义、用例标题与冒烟命令都不变 |
| `tests/e2e/rules.spec.mjs` | 新增“003 LF-007 …”“003 LF-008 …”两个用例 | 修复的复现与回归 |

`tests/unit/transfer.test.mjs`、`tests/integration/operations.test.mjs` 与其他端到端文件没有改，计划第 9 节的预计成立。

## 修复说明（第 2 轮：核验退回 LF-007、LF-008）

- LF-007
  - 问题：已出园、已续寄、已作废的单子，基本信息仍显示“待取 {日期} 起”“代管 {日期} 起 · 约定取回日后第 N 个养护日”。日期按今天的口径算，所以与这张单保存的结算不一致。
  - 根因：`public/order.js` 中“待取”“代管”两项无条件显示，只有“最早可转待处置”判断了 `isOpen`；已批准原型 `detail.js` 对三项都用 `showDates = isOpen`。
  - 修改：两项改为只在进行中的单子（状态不是“已结束”“已作废”）显示，与原型一致。进行中单子的显示不变，接口没有改。
  - 可能影响：LF-007、AC3、AC6，以及 002 的 AC-5、AC-6（暂停推后说明，都是进行中的单子）。
- LF-008
  - 问题：还没出园的单子，结算一节缺少原型中的“登记出园并预览结算”按钮。
  - 修改：在结算一节口径说明下加这个按钮，打开与头部“登记出园”相同的对话框。只在 `actions.canCheckOut` 为真时显示，权限与头部按钮相同。
  - 可能影响：LF-008、AC9（登记出园对话框）。
- 修改前后的测试结果：
  - 修改前：在旧的 `public/order.js` 上重启服务后运行两个新用例，都失败。LF-007 是 `not.toContainText` 断言失败；LF-008 是找不到按钮，超时。
  - 修改后：两个新用例都通过；全量端到端 61 个全部通过。

## 运行了哪些测试

| 类别 | 命令 | 结果 | 用时 |
| --- | --- | --- | --- |
| 静态检查 | `git ls-files -z '*.mjs' '*.js' \| xargs -0 -r -n1 node --check` | 通过 | 约 1 秒 |
| 构建 | `node --input-type=module -e "await import('./src/server/app.mjs')"` | 通过 | 约 1 秒 |
| 单元 | `node --test tests/orders.test.mjs tests/unit/` | 129 个全部通过（改动前 112 个） | 约 0.4 秒 |
| 集成 | `node --test --test-concurrency=1 tests/integration/`（dev 库） | 95 个全部通过（改动前 84 个） | 约 35 秒 |
| 端到端（本次新写与改动的） | `npx playwright test -c tests/e2e/playwright.config.mjs rules.spec.mjs pause.spec.mjs`，对本机 `localhost:8080` | 23 个全部通过 | 约 12 秒 |

没有在会话里运行全量端到端与冒烟集（由平台在准备测试环境时执行）。

第 2 轮（修复后）：静态检查、构建通过；单元 129 个全部通过（约 2 秒）；集成 95 个全部通过（约 34 秒）。端到端对本机 `localhost:8080` 运行了全部 61 个，全部通过，约 25 秒。全量端到端是因为定位写法改动涉及 7 个用例文件，一并核对。冒烟集没有单独运行，其中 SMK-001～SMK-004 的用例都在这 61 个里。

## 其他说明

- 本机第一次运行端到端时，服务记录过一次 `level: error` 日志：`POST /api/orders/:id/transfer` 的数据库连接被重置（`ECONNRESET`），返回 500；之后各轮（包括单独重跑该用例 3 次）都没有再出现。这是 dev 库空闲连接被断开、连接池复用时报错的现有行为，与本次改动无关，没有修改。同时发现 `003 AC-105、AC-107` 用例的拒绝断言不够严：点“转为待处置”之前页面上已有“还差 1 天”，所以已改为断言点击后出现的拒绝提示（“没有转：条件还不满足，单子保持“代管”。”与“还差 1 天，最早 2027年4月6日 可以转”）。
- 按计划第 5 节末，交给交付后的系统现状更新步骤：`.ai-delivery/system-current.md` 中“状态判断在领域函数与列表 SQL 两处保持一致”（代码约定一节）、“列表 SQL 用的代管起始日……写回 `orders.custody_from`”（状态一节）与 `orders` 表 `custody_from` 的说明已不再成立，本步骤没有修改系统现状。
- `docs/deployment.json` 没有 `fullEndToEndCommands`，`runtime/deployment.json` 的 `functionalTests` 已经是全量端到端命令，包含本次新写的 `rules.spec.mjs`，没有改。依赖声明、部署声明、迁移、Dockerfile、`.github/` 都没有改。
