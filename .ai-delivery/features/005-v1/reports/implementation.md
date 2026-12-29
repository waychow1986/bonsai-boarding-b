# 实现报告：月度对账单、财务角色与几张单一起结账（005-v1）

依据：已批准的编码计划 `plan.md`（第 3 版）、规格 `spec.md`、已批准原型（提交 b229f7e）。

## 进度

| 项 | 内容 |
| --- | --- |
| 已完成 | 编码计划第 1～6 步全部完成并逐步提交（见下文“改了什么”） |
| 正在做 | 无 |
| 剩余 | 无。测试环境部署、全量端到端与冒烟由平台在准备测试环境时执行 |
| 关键决定 | 见“偏离计划的说明”；需求之外自定的事项在结果信封 `implementation.selfDecided` 中 |
| 下一步 | 测试环境准备（第 8 步） |

## 改了什么

| 模块 | 文件 | 目的 |
| --- | --- | --- |
| 数据 | `migrations/004_statement_joint.sql` | 账号财务角色与所属苗圃；出园办理日 `checked_out_recorded_on`；一起结账表与编号流水（只新增，不改已有行） |
| 账号与权限 | `src/server/accounts.mjs`、`auth.mjs`、`src/domain/rules.mjs`、`src/server/app.mjs` | 配置接受 `finance` 与主管 `nursery`；`Account.nursery`；财务 `actions` 全不可办；路由声明 `roles` + `denied`，财务对全部办理与预览接口 403；对账单守卫先于查询参数检查 |
| 领域规则 | `src/domain/statement.mjs`、`joint.mjs`、`dates.mjs`（月份函数）、`decimal.mjs`（`sub`、`parseSigned`） | 应收拆分（只取快照）、分组排序、断号分类与说明、合计；一起结账条件与编号 |
| 接口 | `src/server/statement-api.mjs`、`joint-api.mjs`、`repo.mjs`、`api.mjs`、`input.mjs`、`xlsx.mjs` | `GET /api/statements` 与导出、拒绝页；一起结账候选/预览/确认；登记出园与作废续寄单写办理日；`OrderDetail.jointCheckout`；测试环境 `used-serials` 造数入口；xlsx 表头前的行、三种数字格式（只在用到时写入）、冻结、列宽 |
| 页面 | `public/statement.html/js`、`together.html/js`、`statement-denied.html`、`order.js`、`orders.js`、`new.js`、`pauses.js`、`app.js`、`app.css` | 对账单页、一起结账页、详情“一起结账”一节与入口、财务只读（不渲染办理按钮）、顶部导航与“主管 · 代码” |
| 测试与运维 | `scripts/provision-test-accounts.mjs`、`tests/e2e/support/env.mjs`、新测试文件 | 另建财务与所属苗圃 `E2ESUP` 的主管两个核验账号；e2e 清理一起结账数据、`burnSerial`、`cleanupIds` |
| 文档 | `docs/api.md` 第 1、5、12～14 节、`README.md` | 接口契约与账号配置说明 |

## 怎么证明

| 验收标准 | 单元 | 集成 | 端到端 |
| --- | --- | --- | --- |
| AC1、AC5、AC-109 | `statement.test.mjs` 分组排序、说明 | `statements.test.mjs` “005 AC1 AC5 …”“005 AC6 AC-109 …” | `statement.spec.mjs` “005 AC1、AC5、AC-109 …” |
| AC2 | `statement.test.mjs` 说明（补登） | “005 AC2 补登上个月的出园日…” | “005 AC2 …” |
| AC3、AC4 | `breakdown` 各例、全部原口径场景五项和 = 应收、七列合计 | “005 AC3 AC4 …” | “005 AC3、AC4 …” |
| AC6 | 断号七种说明、作废个数 | “005 AC6 AC-109 …” | “005 AC6 …”（含合并行展开/收起） |
| AC7、AC-105～AC-107 | `joint.test.mjs` 原因原文与先后、编号 | `joint.test.mjs` 8 个用例（候选、预览=单独出园、整次不办、400、编号、重复与同时提交、原单号、日志） | `joint.spec.mjs` 2 个用例 |
| AC8 | 说明（一起结账） | “005 AC8 …” | “005 AC8 …” |
| AC9、AC-108 | `xlsx-statement.test.mjs`（样式序号、整数/小数正负号格式、守护现有导出逐部件不变） | “005 AC9 AC-108 …”“取整合计为整数…” | “005 AC9、AC-108 …”（逐行比对屏幕与文件） |
| AC10（含细化） | `accounts.test.mjs` | `finance.test.mjs`（列表详情相同、17 个办理接口 403 且单子不变、清单导出拒绝） | `finance.spec.mjs` “005 AC-10 …” |
| AC11、AC12、AC-104 | — | `statements.test.mjs` 守卫 7 种情形×两个接口与 HTML 拒绝页；`finance.test.mjs` E-5 | `finance.spec.mjs` “005 AC11”“005 AC12”“005 AC-104” |
| AC13 | 空输入 | “005 AC13 …” | “005 AC13 …” |
| AC-101～AC-103 | `dates-month.test.mjs` | “005 AC-101 AC-102”“005 AC-103” | “005 AC-101、AC-102、AC-103 …” |
| AC-110 | — | `statements.test.mjs`、`joint.test.mjs` 收集日志，断言不含单号、苗圃、姓名电话、金额 | — |
| E-1～E-10 | 现有单元全部通过 | 现有集成全部通过；`finance.test.mjs` E-5～E-7；`statements.test.mjs` E-1/E-3 | 冒烟 6 条与相关现有 43 个用例本地通过 |

本会话实际运行（本地，Node 26、dev 库）：

- 静态检查、构建：通过。
- 单元 `node --test tests/orders.test.mjs tests/unit/`：174 通过、0 失败，约 1 秒。
- 集成 `node --test --test-concurrency=1 tests/integration/`：147 通过、0 失败，约 62 秒。H-2：300 张结算、299 个断号的对账单生成 56 ms。
- 端到端（本机 `localhost:8091` 起服务，dev 库默认 schema，随机口令的核验账号）：本次新写 14 个（`-g "005 "`）全部通过，连续 3 次各约 11 秒；冒烟集 6 条筛选各 1 个用例通过；相关现有 spec（void、pause、customer、new-order、billing、renewal、transfer、move、auth）43 个通过。
- 未运行：全量端到端（按规则由平台执行）；测试环境上的任何验证。

只能由人确认：AC9“用 Excel 直接打开”、应收显示一位小数、取整显示带正负号——本环境没有 Excel，只检查了文件结构（样式序号与格式代码），需在验收时由产品负责人用 Excel 打开一次（计划 9.7、H-1）。

## 偏离计划的说明（非实质）

- `tests/integration/db.test.mjs`（计划未列）：迁移枚举 `[1, 2, 3]` → `[1, 2, 3, 4]`、`[2, 3]` → `[2, 3, 4]`。新增迁移必然加入，断言含义不变；与 004 交付对同一处的处理相同。
- `writeXlsx` 另加可选参数 `widths`：对账单前缀小标题很长，按内容估算会把单号列撑宽，对账单导出给固定列宽；不传时与原来相同，现有导出解压后逐字节不变（有测试守护）。
- 基准夹具 `tests/unit/fixtures/orders-export-parts.json` 用改 `xlsx.mjs` 之前的代码生成；样例另存为 `orders-export-sample.mjs`，守护测试与基准共用。
- `tests/e2e/support/env.mjs`：两个新核验账号的口令只在用到时检查（不在导入时检查），使已有用例与冒烟集的前置条件不变。
- 对账单页苗圃固定显示为“{代码}（所属苗圃）”（不留空格），与计划 9.2 的控件文字一致。

## 实现中发现、对测试环境有影响的事实

- 浏览器点击链接触发的下载请求不带 Playwright 设置的测试时钟请求头（X-Test-Now），导出按真实时刻处理，并把会话的最近访问时刻续到真实时刻。端到端用例因此：导出文件的“生成时间”只核对格式；下载之后回到测试时钟前重新登录；断号“还没结算”的造数用到 2027 年底仍为“在养”的约定取回日。产品行为不受影响。

## 截图清单（`reports/screenshots/`，localhost，桌面 1366×900，LF-003 为手机宽 390）

| 文件 | 页面 | 检查点 |
| --- | --- | --- |
| LF-001.png | 所属苗圃主管的对账单（顶部导航、“主管 · QS”） | LF-001 |
| LF-003.png | 财务看本月（手机宽 390）：条件行、本月提醒、空状态 | LF-003 |
| LF-004.png | 财务看 QS 2026年12月上部：页头、条件行、四块汇总、生成说明 | LF-004（同图可见 LF-002） |
| LF-008.png | 同上表格：组标题、合并断号、作废断号、说明栏 | LF-008（同图可见 LF-005～LF-007） |
| LF-009.png | 合并断号展开、点一起结账编号后两行突出、补登标签 | LF-009 |
| LF-010.png | 表底合计行与计算关系说明 | LF-010 |
| LF-011.png | HQ 2026年11月空状态 | LF-011 |
| LF-012.png | 主管打开其他苗圃的拒绝卡片 | LF-012 |
| LF-013.png | 一起结账第 1 步（候选、灰掉的原因、按单号添加的提示、不能预览的提示） | LF-013 |
| LF-014.png | 预览一起结账对话框 | LF-014 |
| LF-015.png | 确认后的结果 | LF-015 |
| LF-016.png | 详情页“一起结账 HJ…”一节 | LF-016 |
| LF-017.png | 财务打开详情：只读说明、没有办理按钮 | LF-017 |

LF-018（Excel 打开后的样子）无法截图，见“只能由人确认”。原型逐屏对照后修改了一轮（条件行“导出 Excel”靠右、组标题样式、财务只读说明位置），结束前重截。

## 改了哪个用例与理由

- `tests/integration/auth.test.mjs`：`/api/me` 的 `account` 期望加 `nursery: null`（计划第 11 节）。
- `tests/integration/helpers.mjs`：加财务与所属苗圃主管两个账号（计划第 11 节）。
- `tests/integration/db.test.mjs`：迁移枚举加 4（见上）。
- `tests/e2e/support/env.mjs`：新身份、清理一起结账数据、`burnSerial`、`cleanupIds`（计划第 11 节），口令按需检查（见上）。
- 未改任何已有用例的标题与断言含义。

## 修复说明

本次不是修复核验、评审意见或缺陷，无。
