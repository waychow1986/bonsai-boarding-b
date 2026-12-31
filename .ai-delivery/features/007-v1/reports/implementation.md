# 实现报告：寄养交接凭条（007-v1）

## 进度

- 已完成：编码计划第 2 节第 0～7 步全部完成；AC1～AC9、AC-101～AC-110 都有对应的单元、集成或端到端用例（对照见编码计划第 14 节），本地全部通过。
  - 第 0、1 步：`src/domain/rules.mjs`（`ACTION_NAMES.receipt`、`ALLOWED.receipt = OPEN`、`isAllowed`）、`src/domain/receipt.mjs`（`receiptBlock`、`receiptEntry`、`receiptFileName`、`receiptView`）；`tests/unit/receipt.test.mjs` 14 条。
  - 第 2～4 步：`src/server/receipt-api.mjs`（两个接口、`receiptFileHtml`）、`src/server/app.mjs`（两个接口路由、凭条页路由、路由选项 `queryInHandler` 与 `htmlFallback: 'receipt'`）、`src/server/api.mjs`（`OrderDetail.receipt`）；`tests/integration/receipt.test.mjs` 15 条。
  - 第 5 步：`public/receipt.css`、`public/receipt.html`、`public/receipt.js`、`public/order.js`（页头入口与 `#receipt-note`）、`public/app.css`（凭条页布局）。
  - 第 6 步：`tests/e2e/receipt.spec.mjs` 16 条（标题以“007 ”开头）。
  - 第 7 步：`docs/api.md`（第 15 节、查询参数表、`OrderDetail.receipt`）、`README.md`。
- 准备测试环境退回（functionalTests[0] 中 `007 AC9` 失败）：判定为用例错，已改用例（见“改了哪个用例与理由”“修复说明”）。
- 正在做：无。
- 剩余：无。测试环境部署、全量端到端与独立核验由后续步骤完成。
- 关键决定：见“偏离计划的说明”；没有新的产品规则。
- 下一步：平台重新准备测试环境。

## 本次运行的检查（Agent Pod，dev 依赖实例）

| 类别 | 命令 | 结果 | 用时 |
| --- | --- | --- | --- |
| 静态检查 | `git ls-files -z '*.mjs' '*.js' \| xargs -0 -r -n1 node --check` | 通过 | 约 3 秒 |
| 构建 | `node --input-type=module -e "await import('./src/server/app.mjs')"` | 通过 | 约 1 秒 |
| 单元测试 | `node --test tests/orders.test.mjs tests/unit/` | 205 条通过（改动前 191 条） | 约 1 秒 |
| 集成测试 | `node --test --test-concurrency=1 tests/integration/` | 171 条通过（改动前 156 条） | 约 77 秒 |
| 本次新写的端到端 | `npx playwright test -c tests/e2e/playwright.config.mjs tests/e2e/receipt.spec.mjs`（对着 localhost 上启动的服务） | 16 条通过，连续两次 | 约 12 秒/次 |
| 受详情页改动影响的已有端到端 | `void`、`renewal`、`finance`、`move`、`customer`、`transfer` 六个用例文件 | 26 条通过 | 约 11 秒 |
| 冒烟集的过滤条件 | SMK-001～SMK-010 的 `-g` 条件与 `joint.spec` | 13 + 2 条通过 | 约 13 秒 |

修复 AC9 用例后（退回后的会话）重跑：静态检查、构建通过（约 3 秒）；单元 205 条通过（约 1 秒）；集成 171 条通过（约 78 秒）；`receipt.spec.mjs` 16 条通过（约 13 秒）；`receipt`、`customer`、`billing`、`move` 并行 `--repeat-each 2` 共 60 条通过，连续两次（约 25 秒/次）。

未在会话中运行全量端到端（按规定由平台在准备测试环境时执行）。新写的单元与集成用例在实现前确认失败（单元：找不到模块；集成：撤掉 `app.mjs`、`api.mjs` 的改动后 15 条全部失败）。

## 偏离计划的说明（非实质）

- 凭条上“盆径（厘米）”一项的名称在“盆径”后换行（`盆径<br>（厘米）`），与已批准原型 `data.js` 的 `receiptHtml` 相同；计划 5.3 写作一行。原因：17 毫米宽的名称列放不下一行，不换行时会断成“盆径（厘 / 米）”。屏幕与下载文件同样写法，压空白后名称为“盆径 （厘米）”。
- 打印样式在 `public/receipt.css` 的 `@media print` 中另加 `.receipt-stage, .paper-frame { display: block }` 与 `.rcpt { max-width: 70mm }`：否则打印时纸样外框按内容收缩，盆径网格被挤成一列（截图检查时发现）。纸宽、页边距的规则不变（PDF 页面宽 76 毫米）。
- 不能生成时的说明卡片按原型写作 `div.card > div.denied`（计划写 `div.card.denied`），沿用现有 `.denied` 样式；文字、标题与链接与计划相同。
- 浏览器打开下载地址的转向写在 `app.mjs` 的 `handleApi` 中（把原来的主体拆成 `runApi`，只有设了 `htmlFallback` 且 `Accept` 含 `text/html` 的请求包一层），其他路由的行为不变。
- 端到端用例 AC1 中“带所属苗圃的主管对其他苗圃的单子”使用用例自己的苗圃 `nurseryFor('RC1N')`（不是 `E2ESUP`），由 `cleanup` 按用例码前缀一并清理。

## 截图清单（`reports/screenshots/`，“今天”为 2026年12月31日，前台账号）

| 文件 | 页面 | 视口 | 检查点 |
| --- | --- | --- | --- |
| `LF-001.png` | 在养单的寄养单详情，页头“生成交接凭条”主按钮 | 1366×900 | LF-001、AC1 |
| `LF-002.png` | 已出园单的详情，灰掉的按钮与“已结束的寄养单不能生成交接凭条” | 1366×900 | LF-002、AC8 |
| `LF-003.png` | 凭条页：返回链接、标题、单号、状态、打印、下载、凭条与右侧说明 | 1366×900 | LF-003、AC1 |
| `LF-004.png` | 凭条页（手机宽） | 390×844 | LF-004、AC3 |
| `LF-006.png` | 18 盆、50 字姓名的凭条 | 1366×900（凭条元素） | LF-006、AC-110 |
| `LF-007.png` | 3 盆的凭条（两部分、加框约定取回日、开凭条日期与办理人） | 1366×900（凭条元素） | LF-005、LF-007、LF-008、AC2、AC3、AC7 |
| `LF-009.png` | 凭条页的打印媒体画面（只有凭条） | 1366×900 | LF-009、AC4 |
| `LF-010.png` | 已出园单直接打开下载地址后转到的说明页 | 1366×900 | LF-010、AC8 |
| `LF-011.png` | 下载的 `{单号}_hx.html` 用浏览器打开 | 1366×900 | LF-011、AC5 |

与已批准原型（`prototype/receipt.js`、`detail.js`、`data.js`）逐屏对照：入口位置与样式、凭条两部分的抬头、虚线与撕开文字、加框约定取回日、逐盆列出每行 4 盆、说明卡片与不能生成的说明页一致；原型专用的“待定”标记、浅黄框、模拟打印预览链接按计划不做。对照后改了一轮（盆径名称换行、打印时纸样外框不收缩），结束前重新截图。

## 改了哪个用例与理由

- `tests/e2e/receipt.spec.mjs` 的 `007 AC9 生成、打印、下载后寄养单没有变化`（本次新写的用例）：原来把操作前后两次 `GET /api/orders/{单号}` 的整个响应体直接比较，其中 `actions.moveTargets` 是“转苗圃”可选的去处，列的是环境里全部其他苗圃，不属于这张单的数据。测试环境上并行的用例（同一份数据上的冒烟集与其他端到端用例）各自新建苗圃，两次读取之间多出一个苗圃（两次检查分别多出 `TD9CAC9V35`、`T25F01CRU3`），断言失败。这违反了“断言只核对自己造的数据，不按环境里的全量列表比较”。改为比较前去掉 `actions.moveTargets`，其余字段（状态、日期、盆栽、金额、结算、客户信息与记录、通知、可办理的操作与不可用原因）仍逐项相等；AC9 的判定不变。产品代码没有改。

## 修复说明

- 缺陷：准备测试环境时 `007 AC9` 两次失败。根因：用例把含环境全量苗圃列表的字段纳入了“前后相等”的比较（用例错，不是产品错：差异只在 `moveTargets` 里多出别的用例新建的苗圃，这张单的状态、日期、盆栽、金额与客户信息都没变）。
- 修改前：在本地服务上让 `receipt`、`customer`、`billing`、`move` 四个用例文件以 4 个 worker、`--repeat-each 2` 并行，`007 AC9` 1 条失败（与测试环境相同的 `moveTargets` 差异），59 条通过。
- 修改后：同样条件连续两次，60 条全部通过；`receipt.spec.mjs` 单独 16 条通过。
- 可能影响的验收标准：只有 AC9 的端到端证据；其他验收标准与产品行为不受影响。
- 同一次检查的重跑中另有 `tests/e2e/list-query.spec.mjs:164`（004 AC-103、AC-111，第 2 页应为 2 行、读到 20 行）失败：这是 004 的已有用例，本次没有改动列表的页面、接口与数据，首次检查中它通过；不属于本次范围，未修改，如在测试环境复现需另行处理。
