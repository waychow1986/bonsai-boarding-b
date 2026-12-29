# 实现报告：参展暂停、正式寄养单号、作废、转苗圃（002-v1）

## 进度

- 已完成（按编码计划第 2 节的 7 步，均已在本地逐步提交）：
  - 第 1 步：迁移 `migrations/002_pause_number_void_move.sql`；`src/server/repo.mjs`（`STATUS_SQL` 加 `voided`、改用 `custody_from`；按当前单号或原单号找单、按 `seq` 加锁；暂停、作废、转苗圃、取号的 SQL）。
  - 第 2 步：领域层 `src/domain/pauses.mjs`（新）、`status.mjs`、`billing.mjs`、`transfer.mjs`、`rules.mjs`、`dates.mjs`（`formatRange`）。
  - 第 3～6 步：`src/server/input.mjs`、`api.mjs`、`app.mjs` 的全部新接口与改动接口；页面 `public/app.js`、`app.css`、`orders.js`、`new.js`、`order.js`、`order.html`、`settlement.js`、`pauses.js`（新）。
  - 第 7 步：已有测试按计划第 9 节调整；新增单元、集成、端到端用例；`docs/api.md`、`README.md`。
  - LF-001～LF-015 截图，按原型对照修改一轮后全部重截。
- 正在做：无。
- 剩余：无。
- 关键决定：H-1（自引用外键改 `ON UPDATE CASCADE` 后改主键立即级联）由 `db.test.mjs` 验证成立，未用后备做法。其余见“偏离计划的说明”与结果信封中的自定事项。
- 下一步：平台准备测试环境（执行全量端到端与冒烟集）。
- 第 2 次会话（准备测试环境退回 SMK-001、SMK-002）：已完成。判断为冒烟命令没有先安装依赖，不是产品错误。在 `smokeUpdates` 中提出新命令，产品代码和用例代码都没有改，见“修复说明”。
- 第 3 次会话（准备测试环境再次退回 SMK-001、SMK-002）：已完成。冒烟集仍按原命令执行（上次提出的命令更新在准备测试环境时还没有生效），所以改为让原命令本身能在全新检出上运行：端到端配置在依赖没装时先 `npm ci`，再用本仓库的 playwright 以同样参数重跑。产品代码不改，见“修复说明”第 3 次会话一节。
- 第 4 次会话（核验判 AC8 不达标：续寄链一节缺原型画的“暂停 N 次”与说明）：已完成。详情接口 `chain[]` 只增不改地加只读字段 `pauseCount`，详情页续寄链节点按原型写“暂停 N 次”，节下说明补“各单登记的参展暂停都扣掉”。见“修复说明”第 4 次会话一节。

## 改了什么

| 文件 / 模块 | 改动目的 |
| --- | --- |
| `migrations/002_…sql` | 新增 `formal_id`、`custody_from`、作废三列及约束；外键改级联；新表 `pauses`、`pause_edits`、`order_moves`、`id_serials`；不动已有行 |
| `src/domain/pauses.mjs` | 暂停规矩 PP-1～PP-5、出园日 / 续寄日与暂停的关系、可否修改、暂停情况与当年第几次 |
| `src/domain/status.mjs` | 新状态 `voided`；代管起始日、最早可转日、代管养护日扣除暂停日 |
| `src/domain/billing.mjs` | 暂停日不计养护日、不收费不加价，明细分行与段落带暂停，保底按扣除后的天数 |
| `src/domain/transfer.mjs`、`rules.mjs` | 推后说明；新操作与已作废消息；作废原因规则；`allowedActions` 新项 |
| `src/server/repo.mjs`、`api.mjs`、`app.mjs`、`input.mjs` | 第 5 节接口：暂停三接口、作废与预览、转苗圃与预览、自动给号（新建、续寄）、测试环境专用旧单造数入口；视图新字段 |
| `public/*` | 列表、新建、详情、结算明细按原型改；新 `pauses.js` |
| `docs/api.md`、`README.md` | 接口契约与运行说明同步 |

## 怎么证明

本会话实际运行（本机，dev 数据库；端到端对 localhost 上以独立 schema 启动的服务）：

| 命令 | 结果 | 用时 |
| --- | --- | --- |
| 静态检查 `node --check`（全部已跟踪 js/mjs） | 通过 | 约 1 秒 |
| 构建 `import('./src/server/app.mjs')` | 通过 | <1 秒 |
| `node --test tests/orders.test.mjs tests/unit/` | 112 通过，0 失败 | 约 1 秒 |
| `node --test --test-concurrency=1 tests/integration/` | 84 通过，0 失败 | 约 27 秒 |
| `npx playwright test -c tests/e2e/playwright.config.mjs`（全量，含本次新写与改动的用例，4 个 worker） | 46 通过；连续再跑 `--repeat-each 2` 四轮均 92 通过 | 约 18～34 秒 |
| 冒烟选择 `-g "AC14"`、`-g "AC10"` | 各只选中原用例 1 条，通过 | 各约 2 秒 |

全量端到端第一次运行时 `002 AC-9` 失败 1 次：断言读了未筛选列表的第一行，被并行的其他用例新建的单子占住。已改为按本用例苗圃筛选（见“改了哪个用例与理由”），之后多轮全部通过。全量端到端还会在测试环境由平台执行，本会话没有在测试环境运行。

| 验收标准 | 单元 | 集成 | 端到端 |
| --- | --- | --- | --- |
| AC1 | — | `pauses.test` “002 AC1 登记暂停…” | `pause.spec` “002 AC-1” |
| AC2 | `pauses.test`（14 天、同年 2 次、撤销不计、跨年、早于进园日、回园不晚于开始、重叠、紧挨、一次列全）；`rules.test` | `pauses.test` “002 AC2 …”两条 | `pause.spec` “002 AC-2” |
| AC3 | `pauses.test` “AC3 …” | `pauses.test` “002 AC3 …”两条 | `pause.spec` “002 AC-3” |
| AC4 | `billing.test` “AC4 …”；`rules.test` 出园日与暂停 | `pauses.test` “002 AC4 …”两条 | `pause.spec` “002 AC-4” |
| AC5 | `billing.test` “AC5 原例” | `pauses.test` “002 AC5” | `pause.spec` “002 AC-5” |
| AC6 | `status.test` AC6 各条；`transfer.test` | `pauses.test` “002 AC1”“002 AC6”；`db.test` R-1 | `pause.spec` “002 AC-6” |
| AC7 | `billing.test` “AC7”“FR-025” | `pauses.test` “002 AC7” | `pause.spec` “002 AC-7” |
| AC8 | `billing.test` “AC8”两条 | `pauses.test` “002 AC8” | `pause.spec` “002 AC-8” |
| AC9 | `input.test` | `numbers.test` AC9 各条、FR-036 并发与撞号、T-10 | `number.spec` “002 AC-9”；`new-order.spec`、`renewal.spec` |
| AC10 | — | `db.test` 迁移不动旧数据；`numbers.test` “002 AC10” | `number.spec` “002 AC-10” |
| AC11 | `rules.test` | `void.test` AC11 各条；`numbers.test` 作废号不再分配 | `void.spec` “002 AC-11” |
| AC12 | `rules.test` | `void.test` “002 AC12” | `void.spec` “002 AC-12” |
| AC13 | `rules.test` | `void.test` “002 AC13” | `void.spec` “002 AC-13” |
| AC14 | — | `moves.test` 各条 | `move.spec` “002 AC-14”两条 |
| AC-101 | `billing.test` | `void.test` “002 AC-101”两条 | `void.spec` “002 AC-101” |
| AC-102 | — | `pauses.test` “002 AC-102” | `pause.spec` “002 AC-102” |
| AC-103 | `rules.test` | `pauses.test` “002 AC-103” | `pause.spec` “002 AC-103” |
| AC-104 | `rules.test` | `moves.test` “002 AC-104” | `move.spec` “002 AC-104” |
| AC-105 | `query.test` | `void.test` 列表用例 | `void.spec` “002 AC-105” |
| AC-106 | — | `void.test` “002 AC-106”（收集日志断言） | —（核验看不到服务日志） |

只能由开发者测试证明的部分同编码计划 8.4：迁移不动真实旧数据、作废原因不进日志、并发不重号、9999 用完、正式环境没有旧单造数入口（`numbers.test` “服务未配置测试令牌时 404”）。

## 截图清单

`reports/screenshots/`，桌面视口 1366×900（另在 390 宽手机视口查看了列表、详情、暂停一节与作废对话框，未存图）：

| 文件 | 页面 | 检查点 |
| --- | --- | --- |
| LF-001.png | 新建寄养单，苗圃填 HQ 后的单号前缀 | LF-001、AC9 |
| LF-002.png | 新建保存后的列表顶部提示 | LF-002、AC9 |
| LF-003.png | 列表：“已作废”标签与已作废行 | LF-003、AC11 |
| LF-004.png | 列表按原单号查找 | LF-004、AC14 |
| LF-005.png | 列表（苗圃 HQ）中的“参展暂停中”标记与推后说明 | LF-005、AC6 |
| LF-006.png | 详情“参展暂停”一节（暂停中、已撤销、修改留痕） | LF-006、AC1、AC3 |
| LF-007.png | 登记参展暂停对话框，列出全部不受理原因 | LF-007、AC2 |
| LF-008.png | 已作废单详情的作废说明 | LF-008、AC11、AC13 |
| LF-009.png | 详情标题区按钮（前台，作废不可用） | LF-009、AC12 |
| LF-010.png | 基本信息中推后的代管起始日、最早可转日 | LF-010、AC6 |
| LF-011.png | 续寄链合并结算明细中的暂停行与段标题 | LF-011、AC4、AC8 |
| LF-012.png | 作废续寄单对话框，原单结算预览 | LF-012、AC-101 |
| LF-013.png | 转苗圃对话框显示转后单号 | LF-013、AC14 |
| LF-014.png | 续寄对话框中只读的续寄单号前缀 | LF-014、AC9 |
| LF-015.png | 转过苗圃的单子详情：原单号、原苗圃、转苗圃记录 | LF-015、AC14 |
| AC8.png | 续寄单详情“续寄链”一节：各单节点“暂停 1 次”与节下说明（第 4 次会话新增；另在 390 宽视口查看，未存图） | AC8 |

对照原型修改的一轮：结算明细暂停行的说明撑宽了表格、盆的金额列被挤出可视区，已把不换行的规则只用于“养护日”一列（LF-011、LF-012 重截）；基本信息中代管起始日推后时的说明合并成一行“原为…，因参展暂停推后 N 天”。

## 偏离计划的说明（非实质）

- `repo.findPauses`、`findMoves` 同时接受单号数组，列表一次查出本页各单的暂停与转苗圃记录；`insertOrder` 第 5 个参数改为选项对象 `{ renewedFrom, formalId }`。
- 旧单造数入口的路由只在配置了测试令牌时注册，未配置时落到“没有这个接口”的 404 `NOT_FOUND`，结果与计划相同。
- 流水号用完的 409 由 `withSerialGuard` 统一转换（新建、续寄、转苗圃）。
- 端到端造数函数改为 `createOrder(用例码, …)`，在 `nurseryFor(用例码)` 苗圃下建单并返回系统给的单号；另加 `createLegacyOrder`；清理按苗圃前缀、旧单单号前缀，并清理这些苗圃的 `id_serials`。
- 状态说明“代管第 n 天”：没有暂停的单子文字不变（R-7）；有暂停日不计时为“代管第 n 个养护日（暂停日不计）”。

## 改了哪个用例与理由

按编码计划第 9 节，只删改手填单号、手填续寄单号相关的断言，其他断言不放宽：

- `tests/unit/input.test.mjs`、`query.test.mjs`、`rules.test.mjs`：按计划第 9 节逐处修改（带 `id`/`newId` 不报错、不使用；`status` 原文加 `voided`；`allowedActions` 补新字段）。
- `tests/integration/helpers.mjs`：`orderBody` 不再带 `id`。
- `tests/integration/operations.test.mjs`：按计划第 9 节①～③修改；另外“AC7 状态筛选”原用 `${p}-X` 自定单号与按前缀查找，改为本用例专用苗圃代码建单、按苗圃代码（单号含它）查找，各状态的期望不变。
- `tests/integration/orders.test.mjs`：改用响应中的单号；“单号重复”并入 `numbers.test`；“新建单号并发”改为“同时保存都成功、单号不同”；AC-119 的非法输入清单去掉 `id` 的两项（单号不再参与校验，“带了也不使用”由 `numbers.test` 与 `input.test` 断言）；AC-104、AC-105 改按系统给的单号和专用苗圃代码查找，断言含义不变。
- `tests/integration/auth.test.mjs`、`db.test.mjs`：按计划第 9 节。
- `tests/e2e/support/env.mjs`：按计划 7.3 改为按运行专用苗圃造数与清理。
- `tests/e2e/new-order.spec.mjs`：断言没有单号文本框、显示前缀、提示系统给的单号；删去“单号重复”一项。原来借单号重复那一步检查“已填写的内容不丢失”，改为借“约定取回日早于进园日”这一步检查。
- `tests/e2e/renewal.spec.mjs`（含冒烟 SMK-001）：不再填写续寄单号，断言只读的“续寄单号（自动生成）”与前缀，从跳转地址读取续寄单号；AC14 中“基本信息含 QS”改为含本用例苗圃代码（含义仍是“苗圃同原单”）；AC-107 删去“单号已存在”。合并结算 152.0 等断言不变。
- `tests/e2e/transfer.spec.mjs`（含冒烟 SMK-002）、`billing.spec.mjs`、`auth.spec.mjs`、`concurrency.spec.mjs`：只改为使用返回的单号，断言不变。`concurrency.spec.mjs` 里没有计划所说的“同一单号并发保存”用例（只有 AC-117 并发出园），因此只换了造数方式；并发新建不重号由集成测试证明。
- `tests/e2e/list.spec.mjs`：苗圃筛选改用本次运行专用的苗圃代码；分页、查找改用系统给的单号。
- 冒烟 SMK-001、SMK-002（准备测试环境退回后）：用例文件不改，只提出改运行命令，在前面加 `npm ci --no-audit --no-fund &&`。原因：平台在没有依赖目录的全新检出上执行冒烟，原命令找不到开发依赖 `@playwright/test`，用例的清理也要用到 `pg`。详见“修复说明”。
- 冒烟 SMK-001、SMK-002（第 2 次退回后）：改的是两条冒烟共用的端到端配置 `tests/e2e/playwright.config.mjs`，新增 `tests/e2e/support/bootstrap.mjs`；用例文件、选中的用例和断言都不改。理由：平台仍按冒烟集里的原命令 `npx playwright test -c tests/e2e/playwright.config.mjs -g …` 执行，上次只在 `smokeUpdates` 里提出改命令不能解决，要让原命令在没有依赖目录的检出上也能跑。SMK-002 因此不再需要改命令，已从 `smokeUpdates` 中删去；SMK-001 只保留“前置条件改为续寄单号自动生成”这一项，命令沿用原命令。
- `tests/integration/pauses.test.mjs` “002 AC8”、`tests/e2e/pause.spec.mjs` “002 AC-8”（第 4 次会话）：只加断言，不改原有断言。集成用例在原单上另登记并撤销一次暂停，断言续寄链各节点 `pauseCount` 为未撤销的次数；端到端用例断言续寄链节点写“暂停 1 次”与节下说明。
- 本次新写的 `tests/e2e/number.spec.mjs` 在本机第一次全量运行时失败 1 次：断言读了未筛选列表的第一行，被并行的其他用例新建的单子占住，属于用例错。已改为按本用例苗圃筛选后断言。

## 修复说明

### 准备测试环境退回：冒烟 SMK-001、SMK-002 失败（第 2 次实现会话）

- 判断：是用例的运行命令有误，产品没有问题。两条冒烟在两次检查（含重跑）里都在第 0～1 秒失败，报错都是 `Cannot find package '@playwright/test' imported from …/tests/e2e/playwright.config.mjs`，还没有执行任何测试步骤。
- 根因：平台在全新检出上执行冒烟命令，没有依赖目录（`HOME` 也是空目录），平台不执行 `developerSetupCommands`。冒烟命令 `npx playwright test …` 前面没有安装依赖，`npx` 只能找到镜像里全局安装的 `playwright` 命令行，而用例配置和各用例文件 import 的是本仓库的开发依赖 `@playwright/test`，所以解析失败。用例公用的 `tests/e2e/support/env.mjs` 还要用 `pg` 清理自造数据，没有安装依赖时同样找不到。`functionalTests` 的命令前面带了 `npm ci`，所以同时运行的全量端到端用例通过了。测试环境准备命令用的是 `npm ci --omit=dev`，不装开发依赖，靠它也不能解决。
- 复现：在本仓库的干净克隆上（没有 `node_modules`），对本机 localhost 上的服务执行原冒烟命令 `npx playwright test -c tests/e2e/playwright.config.mjs -g "AC14"`，报同一个错误，退出码 1。
- 修改：不改产品代码，也不改用例代码。在结果信封的 `smokeUpdates` 中提出把 SMK-001、SMK-002 的命令改为先安装依赖再运行，写法与 `functionalTests` 相同：`npm ci --no-audit --no-fund && npx playwright test -c tests/e2e/playwright.config.mjs -g "AC14"`（或 `-g "AC10"`）。选中的用例和断言都不变。
- 修改后：在同一个干净克隆上，用空 `HOME`、`bash -euo pipefail` 执行新命令，SMK-001 通过 1 条（AC14 续寄全流程），SMK-002 通过 1 条（AC10、AC-111），每条命令连同安装约 3 秒。每次运行后都删除了 `node_modules`。
- 可能影响的验收标准：没有。产品行为不变。冒烟只是换了运行命令：SMK-001 仍然验证上一交付的 AC14，SMK-002 仍然验证 AC10、AC-111。

### 准备测试环境再次退回：冒烟 SMK-001、SMK-002 仍失败（第 3 次实现会话）

- 判断：仍是用例的运行方式有误，产品没有问题。两次检查（含重跑）里两条冒烟都在第 0～2 秒报同一个错误 `Cannot find package '@playwright/test' imported from …/tests/e2e/playwright.config.mjs`，执行的仍是冒烟集里的原命令（`.ai-delivery/smoke/index.json` 没有变），同时运行的全量端到端（`functionalTests`，前面带 `npm ci`）没有报错。
- 根因：与第 2 次会话相同：全新检出没有依赖目录，`npx` 用的是镜像里全局安装的 playwright（1.65.1），配置文件静态 import 本仓库的开发依赖 `@playwright/test`，加载配置就失败；用例的清理还要用 `pg`。第 2 次会话只在结果信封里提议改冒烟命令，这份提议在准备测试环境时没有生效，所以原命令必须本身就能运行。
- 复现：在本仓库的干净克隆（没有 `node_modules`、空 `HOME`、`bash -euo pipefail`、stdin 为 /dev/null）上对本机 localhost 的服务执行原命令 `npx playwright test -c tests/e2e/playwright.config.mjs -g "AC14"`：报同一个错误，退出码 1。
- 修改：
  - `tests/e2e/playwright.config.mjs` 不再 import 任何包（原来只用到 `defineConfig`，它对配置对象不做改动），直接导出同样的配置对象；加载时先调用 `ensureLocalPlaywright()`。
  - 新增 `tests/e2e/support/bootstrap.mjs`（只用 Node 自带模块）：仓库里已装好 `@playwright/test` 与 `pg` 时什么都不做（开发者与 `functionalTests` 的运行方式不变）；没装时在仓库根目录执行 `npm ci --no-audit --no-fund`（同一检出中同时有几条命令时，用锁目录 `.e2e-install.lock` 排队，只装一次；锁目录已加入 `.gitignore`），再用本仓库的 `@playwright/test` 命令行以原来的参数重跑，并以它的退出码结束。这样运行器和用例用的是同一份 playwright。
  - 产品代码、用例文件、断言、`docs/deployment.json` 与 Feature 的 `runtime/deployment.json` 都不改。
- 修改后（都在干净副本上，没有 `node_modules`，空 `HOME`，`bash -euo pipefail`）：
  - 原命令 SMK-001（`-g "AC14"`）：通过 1 条，退出码 0，连同安装约 4 秒；
  - 原命令 SMK-002（`-g "AC10"`）：通过 1 条，退出码 0，连同安装约 3 秒；
  - 两条原命令在同一副本里同时启动：只安装一次，各通过 1 条。
- 可能影响的验收标准：没有。产品行为不变；冒烟选中的用例和断言不变。

### 核验退回 AC8：续寄链一节缺原型画的暂停信息（第 4 次会话）

- 判断：产品缺陷，可复现。合并结算金额、分段与保底都正确；只是详情页“续寄链”一节与已批准原型（`prototype/detail.js` 续寄链）不一致：各单节点没有“暂停 N 次”，节下说明没有“各单登记的参展暂停都扣掉”。
- 根因：详情接口的 `chain[]` 只给了各单的单号、状态与起止日期，没有暂停信息，页面因此画不出“暂停 N 次”；节下说明沿用了上线前的文字。
- 修改（只限这一处）：
  - `src/server/api.mjs`：`chain[]` 每项增加只读字段 `pauseCount`（该单未撤销的参展暂停次数，撤销的不计），只增不改；`docs/api.md` 同步。
  - `public/order.js`：续寄链节点在“…进园，…续寄 / 出园”之后，`pauseCount` 大于 0 时接“，暂停 N 次”；节下说明末尾改为“整条链在最后一张单出园时合并结算，各单登记的参展暂停都扣掉。”（前半句“续寄单以续寄日为进园日，按自己的约定取回日重新判断状态”保留）。
- 修改前后（测试先行）：
  - 集成 “002 AC8”：修改前失败（`pauseCount` 为 `undefined`，期望 1），修改后通过；
  - 端到端 “002 AC-8”：在旧代码上重启服务后运行失败（收到“2027年2月1日 进园，2027年2月20日 续寄”，没有“暂停 1 次”），修改后通过。
- 可能影响的验收标准：AC8（续寄链显示）；AC-101 作废续寄单后原单详情的续寄链节点同样会显示暂停次数。结算计算没有改。

