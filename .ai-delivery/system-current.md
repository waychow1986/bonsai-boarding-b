# 系统现状

本文件按分支上的代码记录盆栽寄养系统 `plant-boarding` 的整体状态，分技术层和产品层；每条结论给出仓库相对路径（需要时带行号）。说明文档与代码不一致时以代码为准，并写出两处出处。

# 一、技术层

## 模块结构

| 位置 | 职责 |
| --- | --- |
| `src/orders.mjs` | 寄养单登记规则与内存存储：`createStore`、`orderProblems`（按登记规则列出全部问题）、`createOrder`、`findOrder`、`listOrders` |
| `src/domain/rulebook.mjs` | 计费与代管的三版口径（原口径、第 2 版、第 3 版）常量表与两个分界日；按日期取口径 `ruleFor`、按版本取口径 `ruleByVersion`、接口用的口径视图 `ruleView`、口径必填检查 `requireRule` |
| `src/domain/status.mjs` | 寄养单状态（含已作废）与关键日期（待取起始、代管起始、最早可转待处置日，均扣除参展暂停日），按“今天”与今天适用的口径计算；日期函数要求显式传入口径；某一养护日的计价状态 |
| `src/domain/pauses.mjs` | 参展暂停的规矩（单次天数、同年次数、重叠、不早于进园日）、出园日与续寄日和暂停的关系、能否修改或撤销、暂停所处阶段 |
| `src/domain/billing.mjs` | 养护费结算：续寄链合并结算、大盆倍率、参展暂停期间不计、3 天保底、加价、整单取整；大盆界线与代管起始按出园日适用的口径，结果带口径记录 |
| `src/domain/transfer.mjs` | 转待处置的四项条件判断与差距说明 |
| `src/domain/rules.mjs` | 各操作（记录通知、登记出园、续寄、转待处置、登记/修改/撤销参展暂停、作废、转苗圃、生成交接凭条）的前提状态与日期规则，某操作在某状态下是否可办 `isAllowed`；作废原因规则；详情页可办操作（财务账号全部不可办，原因文字 `FINANCE_READ_ONLY`） |
| `src/domain/customer.mjs` | 寄养单客户信息：电话规范化 `normalizePhone`（去掉首尾空白及中间的空白与短横线）、姓名与电话校验 `customerProblems`（新建与补填、修改共用）、电话查询条件 `phoneQuery`（4 位按末 4 位、11 位按完整号码）、导出用的手机号脱敏 `maskPhone`、补填/修改时判断有无改动 `sameCustomer` |
| `src/domain/dates.mjs` | `YYYY-MM-DD` 日期计算、日历有效性、按时区取“今天”、中文日期与日期范围显示；月份（`YYYY-MM`）的校验 `isYearMonth`、所在月份 `monthOf`、月初 `monthStart`、前后月 `prevMonth`/`nextMonth`、中文年月显示 `formatYearMonth` |
| `src/domain/decimal.mjs` | 精确十进制运算（BigInt）、金额文字格式、四舍五入到角；减法 `sub`（结果可为负）、带负号文字的解析 `parseSigned` |
| `src/domain/statement.mjs` | 月度对账单：应收拆分 `breakdownValues`/`breakdown`（只读已保存的结算快照）、正式单号按前缀分组与旧单号组、断号候选号 `gapCandidates` 与断号说明分类 `classifyGap`、汇总与各列合计 `buildStatement`；页面与导出共用的组标题、行说明与断号说明文字 `groupTitle`、`legacyTitle`、`rowNoteLines`、`gapText` |
| `src/domain/receipt.mjs` | 交接凭条：能生成的角色 `RECEIPT_ROLES`、不能生成的原因 `receiptBlock`（按角色 → 状态取第一条）、详情页入口 `receiptEntry`（只看状态）、下载文件名 `receiptFileName`、凭条视图 `receiptView`（客户电话用 `maskPhone` 脱敏） |
| `src/domain/joint.mjs` | 几张单一起结账：不能一起结的原因 `jointProblem`（按顺序取第一条）、编号前缀 `jointPrefix` 与编号 `jointNumber`、电话 3-4-4 分段 `phone344` |
| `src/server/main.mjs` | 服务入口：读环境变量、执行迁移、同步配置账号、监听端口 |
| `src/server/app.mjs` | HTTP 应用 `createApp`：接口与页面路由、只在测试环境注册的造数路由、登录检查、路由级角色检查（寄养单清单导出只放行主管；全部办理与预览接口、一起结账接口只放行前台与主管）、对账单接口的守卫与 HTML 拒绝页、查询参数检查（声明 `queryInHandler` 的路由交给处理函数检查）、凭条下载接口在浏览器直接打开且不能给文件时转向凭条页或登录页（`htmlFallback`）、JSON 与原样字节（导出文件）响应、静态文件 |
| `src/server/api.mjs` | 各接口的处理函数与响应视图（列表摘要、详情、客户信息与其记录、暂停、转苗圃记录、作废、一起结账 `jointCheckoutView`）；列表与导出的查询参数声明；客户信息的补填与修改；导出 xlsx；口径视图（今天的口径、第 2 版与第 3 版口径提前提示、盆栽一节的口径、结算的口径）；登记出园与续寄单作废时记出园的办理日；只在测试环境的造数入口（旧单、用掉一个单号）；详情中能否生成交接凭条的 `receipt` 字段 |
| `src/server/statement-api.mjs` | 月度对账单的查看与导出：守卫 `statementGuard`、导出拒绝页 `statementDeniedHtml`、查询参数声明 `STATEMENT_QUERY`、苗圃与月份的缺省和范围、在同一个只读快照里取数并交给 `buildStatement`、导出工作表的行 `statementSheetRows` |
| `src/server/receipt-api.mjs` | 交接凭条的两个接口：在一个只读快照里取单与盆栽并按“单号 → 角色 → 查询参数 → 状态”判断 `loadReceipt`、凭条数据 `getReceiptHandler`、下载文件 `getReceiptFileHandler`；版本响应头 `RECEIPT_VERSION_HEADER`；下载文件的 HTML `receiptFileHtml`（内嵌 `public/receipt.css`，没有脚本） |
| `src/server/joint-api.mjs` | 几张单一起结账：候选 `optionsHandler`、预览 `previewHandler`（都不改数据）、确认 `confirmHandler`（一个事务里锁住全部单子、重新检查、取编号、逐张结算） |
| `src/server/input.mjs` | 请求体的类型与形状检查（含新建时与补填、修改时的客户姓名、电话），再交给登记规则与领域规则 |
| `src/server/repo.mjs` | 寄养单（含客户姓名、电话）、客户信息记录、盆栽、通知、出园（含办理日与一起结账编号）、转待处置、续寄、参展暂停、作废、转苗圃的 SQL；正式单号取号；按当前单号或原单号找单；可选的每页条数与排序；列表与导出：取出进行中的单子供领域函数判断状态，再按判断结果筛选、计数与分页（导出不分页）；对账单的查询（某苗圃某月的已结算单、一起结账各单、断号候选号的现状、最早出园日）；一起结账的读写（编号取号、记录、同一电话同一苗圃还没结束的单、盆数） |
| `src/server/xlsx.mjs` | 最小的 xlsx 写出 `writeXlsx`：一个工作表、文字格为内联文字、表头加粗并冻结到表头行、可在表头前写若干行（`preamble`）、可指定列宽（缺省按内容估算）、数字格 `{ num, fmt? }`（十进制文字原样写入，`fmt` 为一位小数或带正负号，只在用到时写入数字格式），工作表每 1000 行让出一次事件循环，用 `node:zlib` 压缩打包成 zip；`crc32`、`xmlText` 供测试读取与转义 |
| `src/server/db.mjs` | 数据库连接池、迁移执行、事务、只读快照事务（列表用） |
| `src/server/auth.mjs` | 口令散列、登录、会话解析与失效、会话 Cookie；角色名称（前台、主管、财务）；账号视图带主管的所属苗圃 |
| `src/server/accounts.mjs` | 账号配置解析与同步（建立、更新、停用；角色 `frontdesk`/`supervisor`/`finance`，主管可带所属苗圃） |
| `src/server/clock.mjs` | “现在”与“今天”；测试时钟 |
| `src/server/http.mjs` | 错误类型、JSON 请求与响应、Cookie 解析、查询参数严格解析、安全响应头 |
| `src/server/log.mjs` | 单行 JSON 日志 |
| `public/` | 页面：`login.html`/`login.js`（登录）、`orders.html`/`orders.js`（寄养单列表）、`new.html`/`new.js`（新建寄养单）、`order.html`/`order.js`/`settlement.js`/`pauses.js`（寄养单详情、结算明细、参展暂停一节与其对话框）、`statement.html`/`statement.js`（月度对账单）、`together.html`/`together.js`（几张单一起结账）、`receipt.html`/`receipt.js`/`receipt.css`（交接凭条页；`receipt.css` 为凭条的屏幕与打印样式，也嵌进下载文件）、`app.js`（公用脚本：接口调用、日期与年月显示、取整的正负号显示、状态说明、计费口径标签与判断依据、三版口径的分界说明 `RULE_SWITCH_TEXT` 与补登提醒 `ruleDiffNotice`、顶部栏（按角色显示导航与“主管 · {苗圃}”）、对话框、客户姓名与电话的即时校验和电话分段显示、客户信息记录的名称、记住列表地址供“返回列表”、是否财务账号 `isFinance`）、`app.css`、`export-denied.html`（非主管在浏览器中直接打开寄养单清单导出地址时的拒绝页）、`statement-denied.html`（在浏览器中直接打开对账单导出地址被拒时的页面模板，由服务端填入文字） |
| `migrations/001_init.sql` | 建表脚本（账号、会话、寄养单、盆栽、取回通知） |
| `migrations/002_pause_number_void_move.sql` | 寄养单加正式单号标记、代管起始日、作废字段与约束；外键改为随单号级联更新；建参展暂停、暂停修改记录、转苗圃记录、单号流水表 |
| `migrations/003_customer.sql` | 寄养单加客户姓名、客户电话两列与约束；建客户信息记录表 |
| `migrations/004_statement_joint.sql` | 账号角色加 `finance`、账号加所属苗圃列与约束；寄养单加出园办理日、一起结账编号两列与约束、索引；建一起结账记录表与编号流水表 |
| `scripts/provision-test-accounts.mjs` | 测试环境准备：执行迁移并建四个核验账号（前台、主管、财务、带所属苗圃的主管） |
| `scripts/probe-db.sh` | 依赖 `db` 的探测脚本（平台在隔离环境中执行） |
| `docs/api.md` | 接口说明 |
| `docs/dependencies.json` | 依赖声明（数据库与密钥、配置项） |
| `docs/deployment.json` | 部署声明：服务 `web`、测试环境准备命令、测试身份、错误日志规则 |
| `Dockerfile`、`.dockerignore` | 服务镜像构建 |
| `.gitignore` | 忽略 `node_modules/` 与端到端依赖安装锁目录 `.e2e-install.lock/` |
| `tests/orders.test.mjs`、`tests/unit/` | 单元测试（`src/orders.mjs` 与 `src/domain/`、`src/server/input.mjs`、查询参数解析、`src/server/xlsx.mjs`、账号配置解析）；`tests/unit/fixtures/` 为原口径结算的对照场景（`settle-scenarios.mjs`）与预期结果（`settle-original.json`）、第 2 版结算的对照场景（`settle-scenarios-v2.mjs`）与预期结果（`settle-v2.json`），供 `tests/unit/rules-switch.test.mjs` 比对（`tests/unit/rules-switch.test.mjs:171`、`181`），以及寄养单清单导出的样例（`orders-export-sample.mjs`）与其生成的文件各部分（`orders-export-parts.json`），供 `tests/unit/xlsx-statement.test.mjs` 核对清单导出的文件不变 |
| `tests/integration/` | 集成测试：连数据库、进程内启动服务、经 HTTP 调接口；公用 `helpers.mjs` |
| `tests/support/xlsx-read.mjs` | 测试用的 xlsx 读取（只用 `node:zlib` 解 zip，取出各格的类型与文字），单元、集成、端到端测试共用 |
| `tests/e2e/` | 端到端测试（Playwright）：`*.spec.mjs`、配置 `playwright.config.mjs`、公用 `support/env.mjs`、依赖自举 `support/bootstrap.mjs` |
| `README.md` | 项目说明、环境变量、运行与测试命令 |
| `AGENTS.md` | 项目宪章 |

分层：`src/domain/` 不访问数据库，只做业务计算（`README.md:8`；各文件没有数据库导入）；`src/server/` 负责 HTTP、数据库与会话；页面只调用 `/api` 接口（`public/app.js:2`）。

## 技术栈和版本

| 项 | 内容 | 出处 |
| --- | --- | --- |
| 语言与模块 | JavaScript，ES 模块，源文件 `.mjs`（页面脚本为普通脚本 `.js`） | `package.json:5`；`public/*.js` |
| 包 | `plant-boarding`，版本 `0.3.0`，`private: true` | `package.json:2-4` |
| Node.js | 声明 `>=22`；镜像基于 `node:26-bookworm-slim` | `package.json:7-9`；`Dockerfile:1` |
| 运行时依赖 | `pg`（PostgreSQL 客户端），声明 `^8.23.1`，锁定 8.23.1 | `package.json:16-18`；`package-lock.json` |
| 开发依赖 | `@playwright/test` 1.65.1（端到端，只用 Chromium） | `package.json:19-21`；`tests/e2e/playwright.config.mjs:22` |
| 数据库 | PostgreSQL（依赖声明为容器镜像 `postgres:17-bookworm`） | `docs/dependencies.json`；`src/server/db.mjs` |
| HTTP | Node.js 内置 `node:http`，无 Web 框架 | `src/server/main.mjs:3`；`src/server/app.mjs` |
| 口令散列 | Node.js 内置 `node:crypto` 的 scrypt | `src/server/auth.mjs:3-10` |
| 交接凭条下载文件（HTML） | 服务端拼接 HTML 文字，样式读自 `public/receipt.css` 内嵌，没有模板库 | `src/server/receipt-api.mjs:12`、`73-115` |
| 导出文件（xlsx） | 自行生成，压缩用 Node.js 内置 `node:zlib`，没有第三方表格库 | `src/server/xlsx.mjs:5-7`；`package.json:16-21` |
| 单元与集成测试 | Node.js 内置 `node:test`、`node:assert/strict` | `tests/orders.test.mjs:1-2`；`tests/integration/helpers.mjs:5` |
| 前端 | 无框架、无构建；日期显示用浏览器自带 `Intl.DateTimeFormat`（`zh-CN`） | `public/app.js:28-38` |

## 构建、运行、测试命令

| 命令 | 作用 | 出处 |
| --- | --- | --- |
| `npm ci` | 安装依赖 | `README.md:41` |
| `npm start`（即 `node src/server/main.mjs`） | 执行数据库迁移、同步配置账号、监听端口 | `package.json:11`；`src/server/main.mjs` |
| `node scripts/provision-test-accounts.mjs` | 测试环境准备：执行迁移、建四个核验账号 | `README.md:43`；`docs/deployment.json` `testEnvironmentSetupCommands` |
| `npm test`（即 `node --test tests/orders.test.mjs tests/unit/`） | 单元测试，不需要数据库 | `package.json:12` |
| `npm run test:integration`（即 `node --test --test-concurrency=1 tests/integration/`） | 集成测试，需要 `AIDH_DEP_DB_*` 指向的数据库 | `package.json:13`；`tests/integration/helpers.mjs:30-37` |
| `npm run test:e2e`（即 `playwright test -c tests/e2e/playwright.config.mjs`） | 端到端测试，需要已部署的服务、测试时钟令牌与核验账号口令（前台、主管两个口令启动时检查；财务、带所属苗圃的主管两个口令在用到这两个账号时才检查）；4 个并行 worker，不重试 | `package.json:14`；`tests/e2e/support/env.mjs:7-31`；`tests/e2e/playwright.config.mjs:11-27` |
| `npx playwright test -c tests/e2e/playwright.config.mjs`（全新检出、没装依赖时） | 加载配置时发现本仓库没装 `@playwright/test` 或 `pg`，先在仓库根目录 `npm ci`（用锁目录 `.e2e-install.lock` 排队），再用本仓库的 playwright 以同样参数重跑，退出码照传 | `tests/e2e/playwright.config.mjs:1-9`；`tests/e2e/support/bootstrap.mjs` |
| `docker build`（`Dockerfile`） | 镜像：`npm ci --omit=dev`，复制 `src`、`public`、`migrations`，以 `node` 用户运行，暴露 8080 | `Dockerfile` |

没有前端构建步骤（`public/` 中的文件原样由服务读入内存提供，`src/server/app.mjs:140-144`）。

## 外部依赖和配置

外部服务只有 PostgreSQL（依赖名 `db`，`docs/dependencies.json`）：保存账号（含主管的所属苗圃）、会话、寄养单（含客户姓名、电话）、客户信息记录、盆栽、取回通知、出园（含办理日）、转待处置、续寄、参展暂停、作废、转苗圃记录与正式单号流水、一起结账记录与编号流水；服务启动时自动执行迁移（`src/server/main.mjs:22-29`；`src/server/db.mjs:48-77`）。

环境变量（只写名字与用途；取值由平台注入）：

| 名字 | 用途 | 缺少时 | 出处 |
| --- | --- | --- | --- |
| `AIDH_DEP_DB_ADDRESS`、`AIDH_DEP_DB_DATABASE`、`AIDH_DEP_DB_USER`、`AIDH_DEP_DB_PASSWORD` | 数据库地址（主机:端口，缺端口按 5432）、库名、用户、口令 | 启动失败退出 | `src/server/db.mjs:9`、`19-40`；`src/server/main.mjs:12-16` |
| `AIDH_DEP_DB_SSLMODE` | `disable` 不加密，其他取值要求 TLS 并校验证书 | 按 `disable`（`README.md:34` 把它与其他连接变量并列写“缺少时启动失败”，以代码为准：启动只检查前四个） | `src/server/db.mjs:9`、`28-35`；`README.md:34` |
| `AIDH_SECRET_ACCOUNTS` | 员工账号 JSON 数组 `[{login,name,role,password,nursery?}]`，`role` 为 `frontdesk`、`supervisor` 或 `finance`；`nursery`（所属苗圃代码）可省略，出现时须为非空文字，否则整份配置不合格；只对主管保存，其他角色不存；启动时同步 | 只记警告，不同步 | `src/server/main.mjs:31-41`；`src/server/accounts.mjs:6-59`；`README.md:35` |
| `AIDH_CONFIG_NURSERY_TIME_ZONE` | 苗圃时区（IANA 名），决定“今天”，也因此决定今天适用哪一版计费口径 | 按 `Asia/Shanghai`；不合法时启动失败 | `src/server/main.mjs:17-21` |
| `AIDH_SECRET_TEST_CLOCK_TOKEN` | 测试时钟令牌；同时决定是否注册两个造数入口（旧单、用掉一个单号，见“只供测试的入口与开关”） | 测试时钟关闭，造数入口不存在 | `src/server/main.mjs:43-46`；`src/server/clock.mjs`；`src/server/app.mjs:139`；`README.md:37` |
| `PORT` | 监听端口 | 8080 | `src/server/main.mjs:47` |
| `AIDH_SECRET_E2E_FRONTDESK_PASSWORD`、`AIDH_SECRET_E2E_SUPERVISOR_PASSWORD`、`AIDH_SECRET_E2E_FINANCE_PASSWORD`、`AIDH_SECRET_E2E_NURSERY_SUPERVISOR_PASSWORD` | 四个核验账号（前台、主管、财务、带所属苗圃的主管）的口令，只供测试环境准备命令与端到端测试 | 准备命令退出；端到端测试缺前两个时加载即报错，缺后两个时用到该账号的用例报错 | `scripts/provision-test-accounts.mjs:8-21`；`tests/e2e/support/env.mjs:9-31`；`docs/deployment.json` `testIdentities` |
| `AIDH_SERVICE_WEB_URL` | 端到端测试访问的服务地址 | 端到端测试报错 | `tests/e2e/support/env.mjs:7`、`22-25`；`tests/e2e/playwright.config.mjs:21` |

计费口径的两个分界日 `2027-03-01`、`2027-09-01` 与三版口径的取值写在代码里，没有配置项或环境变量，也没有切换开关（`src/domain/rulebook.mjs:1-21`）。

依赖与密钥的声明（名字、用途、哪些环境需要）在 `docs/dependencies.json`；服务、健康检查路径 `/healthz`、端口 8080、测试身份与错误日志规则（`level` 为 `error` 的日志）在 `docs/deployment.json`。

日志：每行一个 JSON 对象（`time`、`level`、`msg` 及字段）写到标准输出；每个请求（含导出）记方法、路由名（路由模板，不含路径中的单号与查询参数）、状态码、耗时；不写口令、令牌、Cookie、请求体（含作废原因、客户姓名与电话）、查询参数（含按电话查询的号码）、单号、苗圃、姓名，错误只记类别与错误码（`src/server/log.mjs`；`src/server/app.mjs:248-295`）。

## 对外接口

### HTTP 通用约定

路由表在 `src/server/app.mjs:36-96`（只在测试环境注册的路由在 `src/server/app.mjs:98-108`），处理函数在 `src/server/api.mjs`，接口说明在 `docs/api.md`。

- 请求与响应为 JSON（寄养单清单导出与对账单导出成功时响应为 xlsx 文件；无权的账号在浏览器中直接打开这两个导出地址时为 HTML 拒绝页，见“导出”“对账单”；交接凭条下载成功时响应为 HTML 文件，浏览器直接打开且不能给文件时转向，见“交接凭条”）；带请求体的接口要求 `Content-Type: application/json`（否则 415），请求体上限 64 KB（否则 413），必须是 JSON 对象（否则 400 `INVALID_JSON`）（`src/server/http.mjs:3`、`35-57`）。请求体中契约以外的字段不使用；新建时带了 `id`、续寄时带了 `newId` 也不使用、不报错（`src/server/input.mjs:29-38`、`146-155`）。
- 除 `GET /healthz`、`POST /api/session`、`DELETE /api/session` 外，接口都要求已登录（`src/server/app.mjs:37-39`、`198-204`）。
- 处理顺序：测试时钟 → 路径中的单号解码（解码失败 404）→ 暂停编号 → 会话 → 路由级角色（寄养单清单导出声明只放行主管；全部办理与预览接口、一起结账接口用 `op()` 声明只放行前台与主管）→ 对账单守卫（只有两个对账单接口有）→ 查询参数 → 请求体 → 业务处理（`src/server/app.mjs:29-34`、`162-233`）。两个交接凭条接口声明 `queryInHandler`，路由层不查角色与查询参数，由处理函数按“单号 → 角色 → 查询参数 → 状态”判断（`src/server/app.mjs:49-57`、`220-222`；`src/server/receipt-api.mjs:17-29`）。处理函数返回 `raw`（字节）时原样写出，带通用安全响应头与 `Cache-Control: no-store`，否则写 JSON（`src/server/app.mjs:224-231`）。
- 路径中的 `{id}` 可以是当前单号，也可以是转苗圃前的原单号，都解析到同一张单；修改操作按不变的内部序号 `seq` 锁行（`src/server/repo.mjs:73-98`）。`{pauseId}` 须匹配 `^[1-9][0-9]{0,17}$`，不匹配时没有路由，返回 404 `NOT_FOUND`（`src/server/app.mjs:28`、`260-261`）。
- 查询参数严格解析：每个接口只接受自己声明的参数；未识别的参数名、同一参数出现多次、取值不合要求都返回 400 `INVALID_QUERY`，附 `param`、`reason`，不回显原值；多个问题时按声明顺序报第一个，未识别参数最后（`src/server/http.mjs:72-97`）。
- 错误体 `{ "error": { "code", "message", ...附加字段 } }`（`src/server/http.mjs:31-33`）。未预期的错误返回 500 `INTERNAL`“系统出错，请稍后再试”，日志只记错误类别（`src/server/app.mjs:285-292`）。
- 响应头带 `Content-Security-Policy`、`X-Content-Type-Options`、`Referrer-Policy`（`src/server/http.mjs:14-18`）；JSON 响应 `Cache-Control: no-store`（`src/server/http.mjs:20-29`）。
- 日期为 `YYYY-MM-DD`；金额为十进制文字：逐盆与明细金额去掉末尾 0（如 `"67.5"`、`"45"`），整单合计固定一位小数（如 `"27.0"`）（`src/domain/decimal.mjs:61-84`）。
- 状态取值：`boarding` 在养、`awaiting_pickup` 待取、`custody` 代管、`pending_disposal` 待处置、`closed` 已结束、`voided` 已作废（`src/domain/status.mjs:9-18`）。
- 计费口径取值：`original` 原口径、`new` 第 2 版口径、`v3` 第 3 版口径；接口中的口径对象 `RuleView` = `{ version, label, shortLabel, largePotCm, custodyNthDay }`（`src/domain/rulebook.mjs:10-14`、`30-32`）：

| `version` | `label` | `shortLabel` | `largePotCm` | `custodyNthDay` |
| --- | --- | --- | --- | --- |
| `original` | 原口径（2027年3月1日前） | 原口径 | `"40"` | 8 |
| `new` | 第 2 版口径（2027年3月1日起） | 第 2 版口径 | `"35"` | 6 |
| `v3` | 第 3 版口径（2027年9月1日起） | 第 3 版口径 | `"35"` | 4 |

  `largePotCm` 为大盆界线（含），`custodyNthDay` 为约定取回日之后第几个非暂停养护日起代管，`shortLabel` 为不带日期的名称。第 2 版的版本标识为 `new`，已保存的结算快照里存的就是它，读出时按版本补上现在的名称（`src/domain/rulebook.mjs:5`、`23-27`；`src/server/api.mjs:186-200`）。

错误码一览：

| HTTP | `code` | 何时 | 附加字段 | 出处 |
| --- | --- | --- | --- | --- |
| 400 | `INVALID_JSON` | 请求体不是 JSON 或不是 JSON 对象 | — | `src/server/http.mjs:47-55` |
| 400 | `VALIDATION_FAILED` | 请求体字段不合要求，全部问题一并列出；补填/修改客户信息时姓名、电话都与原来相同（`field: "customer"`，“客户信息没有改动”）；一起结账的请求体问题（见“几张单一起结账”）；`X-Test-Now` 不合法 | `problems: [{ field, message }]` | `src/server/api.mjs:90`、`578`；`src/server/joint-api.mjs:16`、`21-48`、`113`；`src/server/clock.mjs:27-31` |
| 400 | `INVALID_QUERY` | 查询参数不合要求（含出园预览的日期规则、转苗圃预览的转入苗圃、对账单的苗圃不存在与月份不在可选范围；交接凭条两个接口带了任何查询参数） | `param`、`reason` | `src/server/http.mjs:95-97`；`src/server/receipt-api.mjs:24`；`src/server/api.mjs:512`、`719`；`src/server/statement-api.mjs:108`、`114-116` |
| 401 | `UNAUTHENTICATED` | 没有会话、会话无效或已过期（过期时清除 Cookie） | `reason`: `missing` / `expired` | `src/server/app.mjs:198-202`、`287` |
| 401 | `INVALID_CREDENTIALS` | 账号不存在、已停用或口令不对，消息固定“账号或密码不对，请重新输入” | — | `src/server/api.mjs:370` |
| 403 | `FORBIDDEN_ROLE` | 财务账号请求任何办理或预览接口、一起结账接口（“财务账号只能查看，不能办理寄养单的操作”），在路由层判断，先于单号、状态、查询参数与请求体；前台转待处置（“只有主管能转待处置”）、作废或请求作废预览（“只有主管能作废”），先于单子与状态的判断；非主管（前台、财务）导出寄养单清单（“只有主管能导出寄养单清单”），先于查询参数检查；导出请求的 `Accept` 含 `text/html` 时不返回 JSON 错误体，改为 403 的 HTML 页 `public/export-denied.html`；财务请求交接凭条两个接口（“只有前台和主管能生成交接凭条”，附 `id` 为现在的单号），在处理函数里判断，先于查询参数与状态、后于单号是否存在 | 凭条接口：`id` | `src/domain/receipt.mjs:7-14`；`src/server/receipt-api.mjs:23`；`src/server/api.mjs:93`、`530`、`674`、`690`；`src/server/app.mjs:29-34`、`45`、`205-211`；`src/domain/rules.mjs:96` |
| 403 | `STATEMENT_FORBIDDEN` | 无权查看或导出这张对账单（见“对账单”），先于查询参数检查；对账单导出请求的 `Accept` 含 `text/html` 时改为 403 的 HTML 页 | `reason`: `role` / `no_nursery` / `other_nursery`；`other_nursery` 时另有 `ownNursery` | `src/server/statement-api.mjs:15-33`；`src/server/app.mjs:212-218` |
| 403 | `TEST_CLOCK_FORBIDDEN` | 带了测试时钟令牌头但令牌不对 | — | `src/server/clock.mjs:22-24` |
| 403 | `TEST_SEED_FORBIDDEN` | 两个造数入口没带测试令牌头 | — | `src/server/api.mjs:447`、`469` |
| 404 | `ORDER_NOT_FOUND` | 当前单号与原单号都没有这个号，或路径中的单号无法解码；一起结账请求体中的进入时的单（`from`）找不到；交接凭条两个接口的单号不存在 | — | `src/server/receipt-api.mjs:20`；`src/server/api.mjs:91`；`src/server/app.mjs:167`；`src/server/joint-api.mjs:17`、`75`、`121` |
| 404 | `PAUSE_NOT_FOUND` | 暂停编号不属于这张单，“找不到这次参展暂停” | — | `src/server/api.mjs:634` |
| 404 | `NOT_FOUND` | 没有这个接口、页面或静态文件 | — | `src/server/app.mjs:261`、`270`、`278` |
| 405 | `METHOD_NOT_ALLOWED` | 路径存在、方法不对；非 GET/HEAD 访问页面路径 | — | `src/server/app.mjs:258`、`283` |
| 409 | `ORDER_STATE_CONFLICT` | 当前状态不能做这个操作；交接凭条两个接口的单子已结束或已作废（消息见“交接凭条”） | `status`；凭条接口另有 `id` | `src/server/receipt-api.mjs:25`；`src/domain/receipt.mjs:13-19`；`src/server/api.mjs:92`、`483-492`；`src/domain/rules.mjs:44-50` |
| 409 | `JOINT_CHECKOUT_REJECTED` | 一起结账所选的单子里有查不到或不满足条件的，“选中的单子里有 {n} 张在{日期}不能一起结账” | `orders: [{ id, reason }]` | `src/server/joint-api.mjs:97-102`、`105-128` |
| 409 | `PAUSE_LOCKED` | 暂停已撤销，或今天晚于回园日期 | `reason`: `cancelled` / `returned` | `src/domain/pauses.mjs:78-79`；`src/server/api.mjs:635-636` |
| 409 | `ID_SERIAL_EXHAUSTED` | 该苗圃该年份的流水号已到 9999，“该苗圃 {yyyy} 年的单号已用完（最多 9999 张）”（新建、续寄、转苗圃、用掉一个单号的造数入口） | — | `src/server/api.mjs:96-105`、`472`、`722`；`src/server/repo.mjs:166`、`180` |
| 413 | `PAYLOAD_TOO_LARGE` | 请求体超过 64 KB | — | `src/server/http.mjs:44` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | 请求体不是 JSON 类型 | — | `src/server/http.mjs:37-39` |
| 422 | `TRANSFER_CONDITIONS_NOT_MET` | 转待处置条件不全满足 | `status`、`shortfalls: [{ key, message }]` | `src/server/api.mjs:534-538` |
| 500 | `INTERNAL` | 未预期的错误 | — | `src/server/app.mjs:289-290` |

### 接口列表

| 方法与路径 | 请求 | 成功响应 | 出处 |
| --- | --- | --- | --- |
| `GET /healthz` | — | 200 `{ ok: true }`；数据库不可用 503 `{ ok: false }`；不要求登录 | `src/server/app.mjs:120-127` |
| `POST /api/session` | `{ login, password }`（非空文字，否则 400“请填写账号”/“请填写密码”） | 200 `{ account }`，设置会话 Cookie | `src/server/api.mjs:366-372`；`src/server/input.mjs:194-199` |
| `DELETE /api/session` | — | 204，删除会话并清除 Cookie | `src/server/api.mjs:374-377` |
| `GET /api/me` | — | 200 `{ account, today, sessionIdleMinutes: 480, rules, nextRules }`：`rules` 为今天适用的口径 `RuleView`；`nextRules` 在今天早于 2027-03-01 时为第 2 版口径的 `RuleView` 加 `switchDate: "2027-03-01"`，否则 `null`（没有对应第 3 版的下一版字段）；今天在 2027-09-01（含）以后 `rules` 为第 3 版 | `src/server/api.mjs:379-388`；`src/domain/rulebook.mjs:17-21` |
| `GET /api/orders` | 查询参数 `status`、`nursery`、`q`、`page`、`phone`、`pageSize`、`sort`（见下） | 200 列表 | `src/server/api.mjs:35-69`、`407-430` |
| `GET /api/orders/export` | 查询参数 `status`、`nursery`、`q`、`phone`、`sort`（同列表；不接受 `page`、`pageSize`）；只有主管 | 200 xlsx 文件（见“导出”） | `src/server/app.mjs:43-47`；`src/server/api.mjs:72`、`587-614` |
| `POST /api/orders` | `{ customerName, customerPhone, nursery, orderedOn, checkIn, pickupDate, pots: [{ diameterCm, dailyPrice }] }` | 201 `OrderDetail`（单号由系统给；同一事务里写一条 `created` 客户信息记录） | `src/server/api.mjs:433-443` |
| `GET /api/orders/{id}` | — | 200 `OrderDetail` | `src/server/api.mjs:476-480` |
| `POST /api/orders/{id}/customer` | `{ customerName, customerPhone }` | 200 `OrderDetail`（补填或修改客户信息，见“客户信息的补填与修改”） | `src/server/app.mjs:58`；`src/server/api.mjs:569-585` |
| `POST /api/orders/{id}/notices` | `{ date }` | 201 `OrderDetail` | `src/server/api.mjs:494-503` |
| `GET /api/orders/{id}/checkout-preview` | 查询参数 `date`（必填） | 200 `Settlement`（带 `rules`），不改数据 | `src/server/api.mjs:74-83`、`505-515` |
| `POST /api/orders/{id}/checkout` | `{ date }` | 200 `OrderDetail` | `src/server/api.mjs:517-527` |
| `POST /api/orders/{id}/transfer` | `{}` | 200 `OrderDetail` | `src/server/api.mjs:529-543` |
| `POST /api/orders/{id}/renewals` | `{ renewDate, pickupDate }` | 201 `OrderDetail`（续寄单，单号由系统给） | `src/server/api.mjs:546-566` |
| `POST /api/orders/{id}/pauses` | `{ start, end }` | 201 `OrderDetail` | `src/server/api.mjs:618-628` |
| `POST /api/orders/{id}/pauses/{pauseId}/end` | `{ end }`（新的回园日期） | 200 `OrderDetail` | `src/server/api.mjs:641-653` |
| `POST /api/orders/{id}/pauses/{pauseId}/cancel` | `{}` | 200 `OrderDetail` | `src/server/api.mjs:655-661` |
| `GET /api/orders/{id}/void-preview` | — | 200 `{ original: { id, renewedOn } \| null, settlement: Settlement \| null }`（`settlement` 带 `rules`），不改数据 | `src/server/api.mjs:666-685` |
| `POST /api/orders/{id}/void` | `{ reason }` | 200 `OrderDetail` | `src/server/api.mjs:689-702` |
| `GET /api/orders/{id}/move-preview` | 查询参数 `nursery`（必填） | 200 `{ nursery, newId, idChanges }`，不改数据、不占号 | `src/server/api.mjs:86-88`、`711-724` |
| `POST /api/orders/{id}/moves` | `{ nursery }` | 200 转后的 `OrderDetail`（`id` 可能已变） | `src/server/api.mjs:726-739` |
| `POST /api/joint-checkouts/options` | `{ from, date, added? }` | 200 候选单（见“几张单一起结账”），不改数据 | `src/server/app.mjs:84`；`src/server/joint-api.mjs:70-95` |
| `POST /api/joint-checkouts/preview` | `{ from, date, orderIds }` | 200 各单结算预览与合计，不改数据 | `src/server/app.mjs:85`；`src/server/joint-api.mjs:131-154` |
| `POST /api/joint-checkouts` | `{ from, date, orderIds }` | 201 `{ jointCheckout: JointCheckoutView }` | `src/server/app.mjs:86`；`src/server/joint-api.mjs:156-172` |
| `GET /api/statements` | 查询参数 `nursery`、`month`（见“对账单”）；财务、设了所属苗圃的主管 | 200 `Statement` | `src/server/app.mjs:88-91`；`src/server/statement-api.mjs:138-141` |
| `GET /api/statements/export` | 同上 | 200 xlsx 文件（见“对账单”） | `src/server/app.mjs:92-95`；`src/server/statement-api.mjs:177-198` |
| `GET /api/orders/{id}/receipt` | 不接受查询参数；前台与主管；单子为在养、待取、代管、待处置 | 200 交接凭条数据（见“交接凭条”），响应头 `X-Receipt-Ver: 1`，不改数据 | `src/server/app.mjs:50-53`；`src/server/receipt-api.mjs:34-49` |
| `GET /api/orders/{id}/receipt/file` | 同上 | 200 HTML 文件 `{单号}_hx.html`（见“交接凭条”），不改数据 | `src/server/app.mjs:54-57`；`src/server/receipt-api.mjs:52-67` |
| `POST /api/test-support/legacy-orders` | 见“只供测试的入口与开关” | 201 `OrderDetail` | `src/server/app.mjs:98-108`；`src/server/api.mjs:446-464` |
| `POST /api/test-support/used-serials` | 见“只供测试的入口与开关” | 201 `{ id }` | `src/server/app.mjs:104-107`；`src/server/api.mjs:466-474` |

只放行前台与主管的接口（财务 403 `FORBIDDEN_ROLE`）：`POST /api/orders`；`POST /api/orders/{id}/customer`、`/notices`、`/checkout`、`/transfer`、`/renewals`、`/pauses`、`/pauses/{pauseId}/end`、`/pauses/{pauseId}/cancel`、`/void`、`/moves`；`GET /api/orders/{id}/checkout-preview`、`/void-preview`、`/move-preview`；三个一起结账接口（`src/server/app.mjs:59-86`）。财务能调用的是 `GET /api/me`、`GET /api/orders`、`GET /api/orders/{id}` 与两个对账单接口（`src/server/app.mjs:40-41`、`48`、`87-95`）。两个交接凭条接口不在路由层限制角色，由处理函数只放行前台与主管，财务 403（`src/server/app.mjs:49-57`；`src/domain/receipt.mjs:7-14`；`src/server/receipt-api.mjs:23`）。

`Account` = `{ login, name, role: "frontdesk" | "supervisor" | "finance", roleLabel: "前台" | "主管" | "财务", nursery }`：`nursery` 为设了所属苗圃的主管的苗圃代码，其他账号为 `null`；会话每次请求都从库里读角色与所属苗圃（`src/server/auth.mjs:15`、`41-46`、`62-70`）。

`GET /api/orders` 的查询参数（`src/server/api.mjs:35-69`；每页条数与排序的取值在 `src/server/repo.mjs:7-16`）：

| 参数 | 允许的取值 | 缺省 | 不合要求时的 `reason` |
| --- | --- | --- | --- |
| `status` | `all`、`boarding`、`awaiting_pickup`、`custody`、`pending_disposal`、`closed`、`voided` | `all` | 必须是 all、boarding、awaiting_pickup、custody、pending_disposal、closed、voided 之一 |
| `nursery` | 非空文字，苗圃代码精确匹配 | 全部苗圃 | 不能为空 |
| `q` | 非空文字，当前单号或任一原单号包含它（区分大小写，按字面；`strpos`） | 不查找 | 不能为空 |
| `page` | 匹配 `^[1-9][0-9]*$` | 1 | 必须是大于等于 1 的整数 |
| `phone` | 去掉首尾空白、中间的空白与短横线后为 4 位数字（客户电话末 4 位相同）或 11 位数字（客户电话完全相同）；没有客户电话的单子在两种条件下都不匹配 | 不按电话筛选 | 空值或去掉后为空：不能为空；其他：应为完整的 11 位手机号或手机号后四位 |
| `pageSize` | `20`、`50`、`100` | `20` | 必须是 20、50、100 之一 |
| `sort` | `checkin_desc` 进园日从新到旧、`checkin_asc` 进园日从旧到新；进园日相同时两种排序都按登记先后倒序（`seq DESC`） | `checkin_desc` | 必须是 checkin_desc、checkin_asc 之一 |

电话条件的出处：`src/domain/customer.mjs:7-10`、`46-53`；`src/server/api.mjs:48-57`；`src/server/repo.mjs:348-360`。排序表达式从固定的两项中选取（`src/server/repo.mjs:11-16`）。

列表响应：`{ items: [OrderSummary], total, page, pageSize, pageCount, statusCounts: { all, boarding, awaiting_pickup, custody, pending_disposal, closed, voided }, nurseries }`；`pageSize` 为所选条数，`pageCount = max(1, ceil(total / pageSize))`；按 `sort` 排序；状态的判断：已作废、已结束、待处置在 SQL 中直接判断；在养、待取、代管的单子在同一个只读快照事务（`REPEATABLE READ READ ONLY`）里先按 `nursery`、`q`、`phone` 条件取出（带参展暂停），用与详情相同的领域函数 `currentStatus` 按今天适用的口径判断，再把代管、待取的 `seq` 列表作为参数交给 SQL 筛选、计数、分页，不读取 `orders.custody_from`；`statusCounts` 在 `phone`、`nursery`、`q` 条件下统计，`all` 含已作废，其他各项按各自状态计（已作废的只计入 `voided`）；页码大于总页数时 `items` 为空；`nurseries` 为库中全部寄养单（含已作废）上出现过的苗圃代码；响应中没有口径字段（`src/server/api.mjs:392-430`；`src/server/repo.mjs:18-31`、`348-435`；`src/server/db.mjs:79-94`）。

`OrderSummary` = `{ id, nursery, customer: { name, phone } | null, checkIn, pickupDate, potCount, status, statusLabel, renewedFrom, noteFacts, lastNotice: { date, count } | null, formerIds, matchedFormerId, moved, activePause: { start, end } | null }`：`customer` 为客户姓名与 11 位连写的客户电话，没有客户信息时为 `null`（`src/server/api.mjs:112`、`154`）；`formerIds` 为转苗圃换下来的原单号（按先后）；`matchedFormerId` 在给了 `q` 且当前单号不含 `q` 时为含 `q` 的原单号，否则 `null`；`moved` 为是否转过苗圃（含旧单不换号的转苗圃）；`activePause` 在未结束、未作废且今天落在某次未撤销暂停内时为这次暂停（`src/server/api.mjs:114-119`、`146-168`；`src/server/repo.mjs:147-148`）。
`noteFacts` = `{ checkIn, pickupDate, custodyFrom, custodyFromPlain, custodyShifted, custodyDay, custodyPauseNote, transferEligible, transferredOn, transferredBy: { name } | null, checkedOutOn, renewedTo, renewedOn, voidedOn, voidedBy: { name } | null }`：代管起始日按今天适用的口径；`custodyFromPlain` 为不考虑暂停时的代管起始日，`custodyShifted` 为代管起始日是否因暂停推后，`custodyDay` 不含暂停日（可为 0），`custodyPauseNote` 为代管期间是否有暂停日不计（`src/server/api.mjs:121-144`）。

`OrderDetail`（`src/server/api.mjs:255-343`）：`id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate`、`status`、`statusLabel`；`formalId`（`true` 为系统给的正式单号，`false` 为旧单）；`customer: { name, phone } | null`（`phone` 为 11 位连写数字）；`customerRecords: [{ kind: "created" | "renewal" | "filled" | "edited", date, by: { name } }]`（本单全部客户信息记录，从新到旧：新建时登记、续寄时沿用原单、补填、修改；不含修改前后的姓名与电话，`src/server/api.mjs:291-292`；`src/server/repo.mjs:284-292`）；`formerIds`；`openedByFormerId`（用原单号打开时为该原单号，否则 `null`）；`rules`（今天适用的口径 `RuleView`；状态、`dates`、`custodyDay`、`transferCheck`、`noteFacts` 都按它）；`upcomingRules`（今天早于 2027-03-01 且状态为在养、待取、代管时为第 2 版口径的 `RuleView` 加 `custodyFrom`、`earliestTransferDate`（按第 2 版、含参展暂停推后），否则 `null`，`src/server/api.mjs:277-279`）；`upcomingRulesV3`（今天早于 2027-09-01 且状态为在养、待取、代管时为第 3 版口径的 `RuleView` 加 `switchDate: "2027-09-01"`、`custodyFrom`、`custodyShiftDays`、`earliestTransferDate`、`transferShiftDays`、`custodyDayOnSwitch`，否则 `null`（含待处置、已结束、已作废）：两个日期按第 3 版、扣除未撤销的参展暂停日；`*ShiftDays` 为比不暂停时推后的天数；`custodyDayOnSwitch` 在按第 3 版的代管起始日早于 2027-09-01 时为 2027-09-01 当天的代管第几个养护日（不含暂停日，可为 0），否则 `null`；只供显示，不改变当天的状态、日期与金额，`src/server/api.mjs:239-253`、`281`）；`dates: { awaitingFrom, custodyFrom, custodyFromPlain, earliestTransferDate, earliestTransferDatePlain }`（按今天适用的口径；`*Plain` 为不考虑暂停时的日期：原口径为约定取回日 + 8 / + 38 天，第 2 版 + 6 / + 36 天，第 3 版 + 4 / + 34 天，`src/domain/status.mjs:49-57`；`src/domain/rulebook.mjs:11-13`）；`custodyDay`（代管中为第几个代管养护日，不含暂停日，否则 `null`）；`potRules`（盆栽一节用的口径：`RuleView` 加 `basis: "settlement" | "today"`；本单有自己的结算快照时为这份结算的口径，否则为今天适用的口径）；`pots: [{ position, diameterCm, dailyPrice, large, largeFromSwitch, multiplier, dailyBase, dailySurcharged }]`（`large`、`multiplier`、`daily*` 按 `potRules` 计算；`largeFromSwitch` 在今天早于 2027-03-01、单子为在养/待取/代管/待处置、`potRules.basis` 为 `today`、盆径按原口径不是大盆而按第 2 版是大盆时为 `true`，`src/server/api.mjs:170-184`、`202`、`270-279`）；`notices: [{ id, date, recordedBy: { name }, recordedAt, countsForTransfer }]`（按通知日期、记录先后排序，`src/server/repo.mjs:205-213`）；`pauses: [{ id, start, end, days, state: "upcoming" | "active" | "returned" | "cancelled", yearIndex, createdOn, createdBy: { name }, edits: [{ fromEnd, toEnd, date, by: { name } }], cancelled: { date, by: { name } } | null, editable, lockedReason }]`（含已撤销，按开始日期排序；`days` 首尾都算；`yearIndex` 为开始年份内未撤销暂停中的第几次，已撤销为 `null`，`src/server/api.mjs:204-220`；`src/domain/pauses.mjs:20-39`；`src/server/repo.mjs:100-131`）；`activePause`；`moves: [{ date, from, to, oldId, newId, idChanged, by: { name } }]`；`void: { date, reason, by: { name } } | null`；`transfer: { date, by: { name } } | null`；`transferCheck`（待取、代管时为 `{ conditions: [{ key, met, facts, text, detail }], allMet, shortfalls }`，否则 `null`）；`checkOut: { date, by: { name }, reason: "checkout" | "renewal_voided" } | null`（`renewal_voided` 为续寄单作废时原单按续寄日出园结算）；`renewedFrom`；`renewal: { to, date, by: { name } } | null`；`voidedRenewal: { id } | null`（本单续寄到的单已作废时）；`chain: [{ id, status, statusLabel, checkIn, endDate, endReason: "renewal" | "checkout" | null, pauseCount, current }]`（`pauseCount` 为该单未撤销的暂停次数）；`settlement`（本单有出园日时为保存的结算快照，读出时补上 `rules`，否则 `null`）；`jointCheckout`（本单是某次一起结账的一张时为 `JointCheckoutView`，否则 `null`，`src/server/api.mjs:223-237`、`337`）；`settledAt`（本单已续寄时为链上本单之后第一张有出园日的单的单号，否则 `null`）；`noteFacts`；`actions: { canCheckOut, canNotice, canRenew, canTransfer, transferDisabledReason, canPause, pauseDisabledReason, canVoid, voidDisabledReason, canMove, moveDisabledReason, moveTargets }`（`*DisabledReason` 在可办时为 `null`；前台的 `voidDisabledReason` 为“只有主管能作废”；财务账号全部 `can*` 为 `false`，`transferDisabledReason`、`pauseDisabledReason`、`voidDisabledReason`、`moveDisabledReason` 为“财务账号只能查看，不能办理寄养单的操作”；`moveTargets` 为已有苗圃去掉当前苗圃，不能转时为 `[]`，`src/domain/rules.mjs:96-137`；`src/server/api.mjs:340`）；`receipt: { canGenerate, disabledReason }`（这张单此刻的状态能否生成交接凭条，与当前账号的角色无关：在养、待取、代管、待处置为 `{ true, null }`；已结束为 `{ false, "已结束的寄养单不能生成交接凭条" }`；已作废为 `{ false, "已作废的寄养单不能生成交接凭条" }`，`src/server/api.mjs:342`；`src/domain/receipt.mjs:22-28`）。

`Settlement`（`src/domain/billing.mjs:26-126`）：`{ total, unroundedTotal, merged, checkOutDate, totalCareDays, pausedDays, minimum: { applied, topUpDays, potAmounts }, pots: [{ position, diameterCm, dailyPrice, multiplier, baseDays, surchargedDays, amount }], segments: [{ orderId, checkIn, endDate, endReason, careDays, pausedDays, pauses: [{ start, end }], rows: [{ from, to, status, statusLabel, days, surcharged, paused, pause: { start, end } | null, potAmounts }] }], rules }`。连续的日子按“状态 + 所属暂停”分行；暂停行 `paused: true`、`surcharged: false`、各盆金额 `"0"`；`careDays`、`totalCareDays` 为扣掉暂停日后的养护日。已保存的结算快照按保存时的内容返回，金额不重算；没有 `pausedDays` 等字段的快照，页面按没有暂停显示（`src/server/api.mjs:270`、`336`；`public/settlement.js:3`、`12`）。

`Settlement.rules`（这份结算用的口径）= `RuleView` 加 `basis: { kind: "checkout" | "chain" | "renewal_voided", date }` 与 `preRelease`：`kind` 为普通出园、续寄链合并结算、续寄单作废后原单按续寄日结算，`date` 为判断口径的日子（所填出园日 / 链尾出园日 / 续寄日）。保存进库的快照只存 `rules: { version, basis }`（判断日在 2027-09-01（含）以后时 `version` 为 `v3`），接口读出时按版本补全名称等并置 `preRelease: false`；库中没有 `rules` 的快照（口径记录出现之前保存的），读出时一律为原口径、`preRelease: true`，`basis.kind` 按出园方式推出（本单有续寄为 `renewal_voided`，合并结算为 `chain`，否则 `checkout`）、`basis.date` 为出园日，库里的快照不改写。出园预览与作废预览的 `preRelease` 恒为 `false`（`src/domain/billing.mjs:121-124`；`src/server/api.mjs:186-200`）。

查询参数（`src/server/api.mjs:74-88`）：`GET /api/orders/{id}/checkout-preview` 的 `date` 必填，`YYYY-MM-DD` 且日历上存在；不合要求或不满足出园日规则时 400 `INVALID_QUERY`，`param: "date"`，`reason` 为规则消息（`src/server/api.mjs:505-515`）。`GET /api/orders/{id}/move-preview` 的 `nursery` 必填，`reason`：`缺少 转入苗圃`、`不能为空`、`不是系统里已有的苗圃代码`、`不能是当前苗圃`；正式单号时 `newId` 为按当时计数算出的下一个号（`src/server/repo.mjs:187-195`）、`idChanges: true`，旧单 `newId` 等于当前单号、`idChanges: false`；号已用完时 409 `ID_SERIAL_EXHAUSTED`（`src/server/api.mjs:711-724`）。两个对账单接口的 `nursery`、`month` 见“对账单”。两个交接凭条接口不接受任何查询参数，在处理函数里于单号与角色之后检查（见“交接凭条”）；其他接口不接受任何查询参数（`src/server/app.mjs:220-222`；`src/server/receipt-api.mjs:17-29`）。

### 请求体校验与消息原文

`POST /api/orders`（`src/server/input.mjs:27-38`、`71-126`；`src/orders.mjs:11-41`；`src/server/api.mjs:433-443`），先列客户姓名、客户电话的问题（规则见下表“客户姓名与客户电话的校验”），再按“类型检查 → 现有登记规则”列出其他字段的全部问题；单号由系统在同一事务里给出，不校验请求里的 `id`；保存去掉首尾空白的姓名与规范化后的 11 位电话：

| 字段 | 接受 | 不合要求时的消息 |
| --- | --- | --- |
| `customerName`、`customerPhone` | 必填，见下表 | 见下表 |
| `nursery` | 非空文字 | 缺少：`缺少 nursery`；非文字：`nursery 必须是文字` |
| `orderedOn`、`checkIn`、`pickupDate` | 文字，`YYYY-MM-DD` 且日历上存在 | 缺少：`缺少 {字段}`；其他：`{字段} 不是 YYYY-MM-DD 格式` |
| `pickupDate` 与 `checkIn` | 约定取回日不早于进园日 | `约定取回日不能早于进园日` |
| `pots` | 非空数组 | `至少要有一盆`（`field: "pots"`） |
| `pots[i]` | 对象；`diameterCm`、`dailyPrice` 为有限 JSON 数字或匹配 `^\d+(\.\d+)?$` 的文字，且大于 0 | `每盆要有大于 0 的盆径和日单价`（`field: "pots[i]"`） |

盆径、日单价规范化为普通十进制文字后保存（`src/server/input.mjs:17-21`；`src/domain/decimal.mjs:87-108`）。

客户姓名与客户电话的校验（新建与补填、修改共用；两项的问题都列出，先姓名后电话；每项只报第一条命中的问题；消息不含输入原值）（`src/domain/customer.mjs:12-44`）：

| `field` | 情况 | 消息 |
| --- | --- | --- |
| `customerName` | 缺少、`null`、空或只有空白 | `请填写客户姓名` |
| `customerName` | 不是文字 | `客户姓名 必须是文字` |
| `customerName` | 去掉首尾空白后超过 50 个字（按 Unicode 码点计） | `客户姓名最多 50 个字，现在是 {n} 个字` |
| `customerPhone` | 缺少、`null`，或去掉首尾空白及中间的空白、短横线后为空 | `请填写客户电话` |
| `customerPhone` | 不是文字 | `客户电话 必须是文字` |
| `customerPhone` | 去掉空白、短横线后含数字以外的字符 | `客户电话只能填数字` |
| `customerPhone` | 不是 11 位 | `客户电话应为 11 位手机号，现在是 {n} 位` |
| `customerPhone` | 不以 1 开头 | `客户电话应为 1 开头的 11 位手机号` |

其他修改接口（全部在事务中先以 `FOR UPDATE` 锁住该单，再判断前提状态（补填或修改客户信息不判断状态），`src/server/api.mjs:483-492`；`src/server/repo.mjs:85-98`）：

| 接口 | 允许的当前状态（否则 409） | 400 的消息原文 | 出处 |
| --- | --- | --- | --- |
| 记录通知 | 在养、待取、代管、待处置 | `缺少 通知日期`；`通知日期 不是 YYYY-MM-DD 格式`；`通知日期不能早于进园日`；`通知日期不能晚于今天` | `src/domain/rules.mjs:22-34`、`61-66`；`src/server/input.mjs:135-138` |
| 登记出园、出园预览 | 在养、待取、代管、待处置 | `缺少 出园日`；`出园日 不是 YYYY-MM-DD 格式`；`出园日不能早于进园日`；`出园日不能晚于今天`；`出园日不能早于转待处置日`；`出园日落在参展暂停期间（{范围}），请先撤销这次暂停或修改回园日期`；`{开始日期}起还有一次已登记的参展暂停，出园日不能早于它的开始日期；盆栽不再回园的，请先撤销这次暂停` | `src/domain/rules.mjs:68-77`；`src/domain/pauses.mjs:66-72`；`src/server/input.mjs:140-143` |
| 转待处置 | 主管（否则 403，先于其他判断）；在养、待取、代管、待处置（否则 409）；四项条件（否则 422） | — | `src/server/api.mjs:529-543`；`src/domain/transfer.mjs` |
| 续寄 | 待取、代管、待处置 | `缺少 续寄日`/`缺少 新的约定取回日`；`… 不是 YYYY-MM-DD 格式`；`续寄日不能早于原单约定取回日`；`续寄日不能晚于今天`；`续寄日不能早于转待处置日`；续寄日与参展暂停的两条（同出园，把“出园日”换成“续寄日”）；`新的约定取回日不能早于续寄日`（按续寄日、新的约定取回日的顺序列出） | `src/domain/rules.mjs:80-94`；`src/server/input.mjs:146-155`；`src/server/api.mjs:546-566` |
| 登记参展暂停 | 在养、待取、代管（待处置时“该单当前状态是“待处置”，不能登记参展暂停（只受理在养、待取、代管的单子）”） | `缺少 开始日期`、`开始日期 不是 YYYY-MM-DD 格式`、`缺少 回园日期`、`回园日期 不是 YYYY-MM-DD 格式`；两项都有效时按下表的规矩一次列全 | `src/domain/rules.mjs:27`、`44-50`；`src/server/input.mjs:157-171`；`src/server/api.mjs:618-628` |
| 修改回园日期 | 在养、待取、代管、待处置；再查暂停是否属于本单（404）、是否锁定（409 `PAUSE_LOCKED`） | `缺少 新的回园日期`、`新的回园日期 不是 YYYY-MM-DD 格式`、`新的回园日期与原来相同，没有改变`；再按下表（开始日期不变，排除本条） | `src/domain/rules.mjs:28`；`src/server/input.mjs:174-176`；`src/server/api.mjs:631-653` |
| 撤销参展暂停 | 同修改回园日期 | — | `src/domain/rules.mjs:29`；`src/server/api.mjs:655-661` |
| 作废 | 主管（否则 403，先于其他判断）；在养、待取、代管、待处置 | `请填写作废原因`（缺少、空或只有空白）；`作废原因 必须是文字`；`作废原因最多 200 字，现在 {n} 字`（去掉首尾空白后按 Unicode 码点计） | `src/domain/rules.mjs:30`、`36`、`53-59`；`src/server/input.mjs:179-184`；`src/server/api.mjs:689-702` |
| 补填或修改客户信息 | 全部状态（含已结束、已作废），不做状态判断；单子不存在时 404 先于 400 | 见“客户姓名与客户电话的校验”；姓名、电话都与原来相同时 `客户信息没有改动`（`field: "customer"`） | `src/server/api.mjs:569-585`；`src/server/input.mjs:40-43`；`src/domain/customer.mjs:61-64` |
| 转苗圃 | 在养、待取、代管、待处置 | `缺少 转入苗圃`；`转入苗圃 必须是文字`；`转入苗圃不是系统里已有的苗圃代码`；`转入苗圃不能是当前苗圃` | `src/domain/rules.mjs:31`；`src/server/input.mjs:187-192`；`src/server/api.mjs:705-709`、`726-739` |

参展暂停的规矩（`src/domain/pauses.mjs:42-63`）：

| 规则 | `field` | 消息 |
| --- | --- | --- |
| 开始日期早于进园日 | `start` | `开始日期不能早于进园日（{进园日}）` |
| 回园日期不晚于开始日期 | `end` | `回园日期必须晚于开始日期` |
| 首尾都算超过 14 天 | `end` | `从开始日到回园日共 {n} 天（首尾两天都算），单次暂停最多 14 天` |
| 开始日期所在年份已有 2 次未撤销的暂停 | `start` | `这张单 {yyyy} 年已暂停 2 次（{范围1}；{范围2}），同一自然年最多 2 次，按开始日期所在年份计` |
| 与未撤销的暂停有任一天重叠（首尾紧挨着不算） | `end` | `与已登记的暂停（{范围}）日期重叠` |

修改、撤销的锁定（`src/domain/pauses.mjs:75-81`）：单子已结束或已作废时 409 `ORDER_STATE_CONFLICT`；暂停已撤销时 409 `PAUSE_LOCKED`“这次暂停已撤销，不能再修改或撤销”；今天晚于回园日期时 409 `PAUSE_LOCKED`“回园日期（{日期}）已过，这次暂停不能再修改或撤销”。

409 的消息：已作废时“该单已作废，不能{操作}”，已结束时“该单已结束，不能{操作}”，其他状态“该单当前状态是“{状态}”，不能{操作}”；操作名为记录通知、登记出园、续寄、转待处置、登记参展暂停、修改参展暂停、撤销参展暂停、作废、转苗圃（`src/domain/rules.mjs:7-50`）。

### 客户信息的补填与修改

`POST /api/orders/{id}/customer`（`src/server/api.mjs:569-585`；`src/server/repo.mjs:270-292`）：前台、主管都能办，财务 403（`src/server/app.mjs:58`）；`{id}` 可为原单号；不接受查询参数。在事务中锁住这张单 → 不存在时 404 `ORDER_NOT_FOUND` → 校验（400 `VALIDATION_FAILED`）→ 规范化后的姓名、电话都与现有值相同时 400“客户信息没有改动” → 更新这张单的两列 → 写一条客户信息记录：原来没有客户信息为 `filled`，原来有为 `edited`，办理人为当前账号、日期为今天。只改这一张单，不连带续寄链上的其他单；不改状态、日期、金额、结算快照与可办操作。被拒时不写记录。

### 导出

`GET /api/orders/export`（`src/server/app.mjs:43-47`、`205-231`；`src/server/api.mjs:587-614`；`src/server/repo.mjs:437-453`；`src/server/xlsx.mjs`）：

- 只有主管。未登录 401；非主管（前台、财务）403：请求头 `Accept` 含 `text/html` 时返回 HTML 拒绝页（`public/export-denied.html`：标题“只有主管能导出寄养单清单”、链接“← 返回列表”），否则 JSON `FORBIDDEN_ROLE`；角色检查先于查询参数检查。
- 查询参数 `status`、`nursery`、`q`、`phone`、`sort`，取值规则与列表相同；`page`、`pageSize` 不接受，带了按未识别参数 400 `INVALID_QUERY`（`src/server/api.mjs:72`）。
- 在同一个只读快照里按与列表相同的筛选条件与排序取出全部单子，不分页、不设上限，只取单号、客户姓名、客户电话、苗圃、进园日、约定取回日、盆数。
- 成功 200，正文为 xlsx；响应头 `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`、`Content-Disposition: attachment; filename="orders-{今天}.xlsx"; filename*=UTF-8''{“寄养单清单-{今天}.xlsx”的百分号编码}`、`Content-Length`、`X-Export-Count`（文件中的单子张数）、`Cache-Control: no-store` 与通用安全响应头；“今天”为苗圃所在地的今天（`src/server/api.mjs:603-613`）。
- 文件：一个工作表“寄养单”；第 1 行表头 `单号、客户姓名、客户电话、苗圃、进园日、约定取回日、盆数`（加粗，冻结首行）；第 2 行起每行一张单，顺序同 `sort`；单号、苗圃为当前值；日期为 `YYYY-MM-DD` 文字；盆数为数字格；客户电话在写入前脱敏为前 3 位 + `****` + 后 4 位；没有客户信息的单子姓名、电话两格为空；已作废的单子在结果中照常导出（`src/server/api.mjs:589`、`597-602`；`src/domain/customer.mjs:55-59`）。
- 文字格一律写成内联文字，不写公式，以 `=`、`+`、`-`、`@` 开头的文字按文字显示；XML 不允许的控制字符去掉（`src/server/xlsx.mjs:1-3`、`16-65`）。
- 生成出错时 500 `INTERNAL`（`src/server/app.mjs:285-292`）。

### 对账单

`GET /api/statements`、`GET /api/statements/export`（`src/server/app.mjs:87-95`；`src/server/statement-api.mjs`；`src/domain/statement.mjs`；`src/server/repo.mjs:456-529`）。对账单不另存数据，每次查看或导出时在同一个只读快照里按当时已保存的结算现算；查看与导出用同一份计算结果（`src/server/statement-api.mjs:98-136`、`177-178`）。

谁能看（守卫，在路由级角色检查之后、查询参数检查之前，被拒时不读寄养单数据，`src/server/statement-api.mjs:24-33`；`src/server/app.mjs:212-218`）：

| 账号 | 情况 | 结果 |
| --- | --- | --- |
| 未登录 | — | 401 `UNAUTHENTICATED` |
| 前台 | 任何请求 | 403 `STATEMENT_FORBIDDEN`，`reason: "role"`，“只有财务和主管能查看对账单” |
| 主管，没设所属苗圃 | 任何请求 | 403，`reason: "no_nursery"`，“你的账号还没有设置所属苗圃，暂时看不到对账单” |
| 主管，所属苗圃 P | 地址里有 `nursery` 且任一取值不是 P（不论苗圃是否存在、取值是否合格） | 403，`reason: "other_nursery"`、`ownNursery: P`，“你只能查看所属苗圃 P 的对账单” |
| 主管（P）且 `nursery` 缺省或为 P；财务 | — | 进入查询参数检查 |

导出接口被拒且请求头 `Accept` 含 `text/html` 时返回 403 HTML 页：模板 `public/statement-denied.html`，由 `statementDeniedHtml` 填入并转义文字，不含脚本；一级标题为上表的消息；`role` 的说明“对账单由财务和主管查看，前台账号没有这个入口。”、`no_nursery` 的说明“请联系管理员在账号配置里为你设置所属苗圃。”，两者链接“← 返回寄养单列表”（`/orders`）；`other_nursery` 的说明“其他苗圃的单子和金额不显示。”，链接“查看 P 的对账单”（`/statements?nursery=P`）（`src/server/statement-api.mjs:15-21`、`35-47`）。查看接口 `GET /api/statements` 被拒时一律返回 JSON。

查询参数（`src/server/statement-api.mjs:51-61`、`99-116`）：

| 参数 | 允许的取值 | 缺省 | 不合要求时的 `reason` |
| --- | --- | --- | --- |
| `nursery` | 财务：系统里已有寄养单（含已作废）上出现过的苗圃代码；主管：只能是所属苗圃（守卫已判断），即使还没有单子 | 财务：按代码码点序的第一个苗圃，系统里没有寄养单时为 `null`（返回空对账单）；主管：所属苗圃 | 空值：不能为空；财务给了不存在的苗圃：不是系统里已有的苗圃代码 |
| `month` | `YYYY-MM`（月份 01～12），在可选范围内：系统里最早的出园日（全部苗圃）所在月份到苗圃所在地的本月；还没有任何结算时只有本月 | 上个月；上个月不在范围内时为本月 | 空值：不能为空；格式：必须是 YYYY-MM 格式的年月；范围：不在可选范围内（{起始年月} 至 {本月年月}） |

形式问题（空值、格式、重复、不认识的参数）先查，苗圃是否存在、月份范围再对照数据查（`src/server/statement-api.mjs:99-116`）。

`GET /api/statements` 的 200 响应 `Statement`（`src/server/statement-api.mjs:125-141`；`src/domain/statement.mjs:155-207`）：

- `nursery`、`month`、`currentMonth`（是否本月）、`generatedAt`（苗圃所在地带时区偏移的 ISO 8601 时刻）、`generatedOn`（今天）；`choices: { nurseries, nurseryFixed, months: { from, to } }`：财务 `nurseries` 为全部苗圃、`nurseryFixed: false`，主管为 `[所属苗圃]`、`nurseryFixed: true`；`months.to` 为本月。
- `summary: { count, legacyCount, gapCount, voidGapCount, jointCount, jointOrderCount, total }`：应收行张数、其中旧单号张数、断号个数、其中作废个数、一起结账次数与涉及的行数、应收合计（一位小数）。
- `groups`：正式单号按前缀（单号去掉末 4 位流水）分组，按前缀码点序，`{ kind: "formal", prefix, first, last, count, gapCount, voidGapCount, items }`，`items` 为该组最小号到最大号之间按流水逐个排列的应收行与断号；旧单号（`formalId: false`）另成一组排最后，`{ kind: "legacy", count, items }`，按单号码点序，不参与断号判断；没有应收行时为 `[]`（`src/domain/statement.mjs:57-71`、`155-185`）。
- 应收行 `{ type: "row", id, formalId, checkOutDate, jointId, care, large, surcharge, minimum, rounding, total, pausedDays, chain, renewalVoided, joint, backfill }`（`src/domain/statement.mjs:90-119`）：
  - 取数：该苗圃、出园日在该月的每张已结算单一行（`src/server/repo.mjs:456-477`）；续寄链为链尾一行，`chain` 为快照各段的单号，否则 `null`；续寄单作废后按续寄日结算的原单，`renewalVoided: { id: 续寄单号, date: 出园日 }`（快照有口径记录时按 `basis.kind`，没有时按本单有续寄判断）。
  - `total` 为结算快照的整单合计原样，不重算；拆分只读快照逐盆的 `dailyPrice`、`multiplier`、`baseDays`（含保底补足日）、`surchargedDays` 与 `minimum.topUpDays`：`care` = Σ 原价 × 养护日数（含加价日）；`large` = Σ 原价 × (倍率 − 1) × 养护日数；`surcharge` = Σ 原价 × 倍率 × 加价日数；`minimum` = Σ 原价 × 倍率 × 保底补足天数；`rounding` = `total` − 前四项（可为负，带 `-`）。各项去掉末尾 0；`pausedDays` 取快照的 `pausedDays`，没有时 0（`src/domain/statement.mjs:13-46`）。
  - `joint`：本行有一起结账编号时为 `{ id, others: 同一次的其他单号（码点序）, count, total: 同一次各单整单合计之和 }`，否则 `null`。
  - `backfill`：出园的办理日与出园日不在同一个月时为 `{ recordedOn }`，否则 `null`；办理日为 `orders.checked_out_recorded_on`，续寄单作废后的原单为续寄单的作废日；没有办理日的结算不标（`src/domain/statement.mjs:95`、`117`）。
- 断号 `{ type: "gap", id, kind, orderId, voided, otherMonth, merged, unsettled, moved }`：每组最小与最大流水之间不是本月应收行的号；`kind` 按顺序取第一条命中的（`src/domain/statement.mjs:75-87`、`124-148`；`src/server/statement-api.mjs:77-96`；`src/server/repo.mjs:494-524`）：
  1. `voided`：这个号是一张已作废的单，`voided: { date, by: { name }, renewalOf: 续自的原单号 | null }`；
  2. `other_month`：这张单有出园日（在其他月份结算），`otherMonth: { month, checkOutDate }`；
  3. `merged`：已续寄、链上往后有出园的单，`merged: { into: 该单号, month: 该单出园月份，等于本月时 null }`；
  4. `unsettled`：已续寄、整条链还没结算（`unsettled.renewedTo` 为链尾单号），或还没结算（`unsettled: { status, statusLabel }` 按今天判断，`renewedTo: null`）；
  5. `moved`：转苗圃换下的号，`moved: { newId, nursery }`，`orderId` 为现在的单号；
  6. `unused`：号已用掉、没有对应的寄养单，`orderId: null`。
- `totals: { care, large, surcharge, minimum, rounding, total, pausedDays }`：各应收行相加，`total` 一位小数（`src/domain/statement.mjs:187-191`）。

`GET /api/statements/export` 的 200 响应为 xlsx（`src/server/statement-api.mjs:143-198`）：

- 响应头 `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`、`Content-Disposition: attachment; filename="statement-{yyyy}-{mm}.xlsx"; filename*=UTF-8''{“对账单-{苗圃}-{yyyy}年{m}月.xlsx”的百分号编码}`、`Content-Length`、`Cache-Control: no-store` 与通用安全响应头。
- 一个工作表“对账单”：第 1～3 行“苗圃 | {代码}”“月份（按出园日） | {yyyy年m月}”“生成时间 | {YYYY-MM-DD HH:mm}”；第 4 行加粗表头（冻结到此行）`单号、出园日、一起结账、普通养护费、大盆多出、代管和待处置加价、保底补足、取整、应收、参展暂停扣掉的天数、断号、说明`；之后按 `groups` 的顺序写组标题行（只有 A 格，文字同页面组标题）、应收行、断号行（逐个号一行，K 格“断号”或“断号·作废”，L 格断号说明）；最后一行“合计（n 张）”与各列合计。列宽固定。
- 应收行：出园日为 `YYYY-MM-DD` 文字；拆分各项、应收为数字格，值为原样十进制文字；应收用格式 `0.0`；取整用带正负号的格式（有小数部分为 `+0.##########;-0.##########;0`，整数为 `+0;-0;0`）；其他金额为通用格式；暂停天数为数字；说明为页面说明各行以“；”连接（`src/domain/statement.mjs:220-228`；`src/server/xlsx.mjs:34-65`、`104-121`）。
- 文件中没有客户姓名、电话。没有应收行时只有前 3 行、表头与合计行（合计 0.0）。

### 几张单一起结账

`POST /api/joint-checkouts/options`、`POST /api/joint-checkouts/preview`、`POST /api/joint-checkouts`（`src/server/app.mjs:83-86`；`src/server/joint-api.mjs`；`src/domain/joint.mjs`）：只放行前台与主管（财务 403）；都要求 JSON 请求体，不接受查询参数。

不能一起结的原因（按顺序取第一条；对进入时的那张单只查 1、4～6）（`src/domain/joint.mjs:10-24`）：

| 顺序 | 原因原文 |
| --- | --- |
| 1 | 这张单没有客户信息，不能一起结账；补填客户信息后可以 |
| 2 | 客户电话与 {进入时的单号}（{3-4-4 分段的电话}）不同，不能一起结账 |
| 3 | 在 {苗圃} 苗圃，与这次结账的 {苗圃} 苗圃不同，不能一起结账 |
| 4 | 已作废，不能登记出园 |
| 5 | 已结束，不能再登记出园 |
| 6 | 按所填出园日不能登记出园：登记出园的全部日期规则原因，以“；”连接 |

- 请求体检查（400 `VALIDATION_FAILED`，`src/server/joint-api.mjs:21-48`）：`缺少 from`、`from 必须是文字`；出园日 `缺少 出园日`、`出园日 不是 YYYY-MM-DD 格式`；候选的 `added` 不是文字数组时 `added 必须是文字组成的数组`；预览与确认的 `orderIds`：`orderIds 必须是文字组成的数组`、`至少选 2 张单才能一起结账；只结一张请用“登记出园”。`、`同一张单不能选两次`（含按原单号与当前单号重复指向同一张单）、`所选的单子里没有进入时的单 {from}`。
- 候选 `options` `{ from, date, added? }` → 200 `{ from: { id, nursery, customer }, date, today, orders, missing }`：`orders` 依次为进入时的单本身（`source: "from"`）、同一客户电话、同一苗圃、没有作废、出园、续寄的其他单（`"auto"`，按单号码点序）、`added` 中查到且不在前面的单（`"added"`，按添加先后）；进入时的单没有客户电话时只有它自己；每项 `{ id, source, nursery, status, statusLabel, checkIn, pickupDate, potCount, customer, eligible, reason }`；`missing` 为 `added` 中查不到的单号；`from` 查不到 404（`src/server/joint-api.mjs:52-95`；`src/server/repo.mjs:564-577`）。
- 预览 `preview` `{ from, date, orderIds }` → 200 `{ from, date, rules, orders: [{ id, total, settlement }], count, total }`：在只读快照里逐张检查，有查不到（“没有单号为 {单号} 的寄养单”）或不满足上表的单时 409 `JOINT_CHECKOUT_REJECTED` 逐张列出；否则各单的 `settlement` 与单独出园预览相同（续寄链为整条链），`orders` 按单号码点序，`total` 为各单整单合计之和（一位小数），`rules` 为按所填出园日的口径；不改数据（`src/server/joint-api.mjs:104-154`）。
- 确认 `POST /api/joint-checkouts`：请求体与 400、409 同预览。一个事务里按不变的内部序号从小到大锁住全部单子、重新检查，任一张不满足整次不办；取一起结账编号（`HJ` + 出园日年份两位 + 苗圃代码 + 至少三位流水，按前缀在 `joint_serials` 单独计数，与已有编号相同时跳过，不占寄养单单号流水），写一条一起结账记录（办理人、办理日为今天），每张单按现有登记出园各自结算、各自保存结算快照与办理日，并记上编号。201 `{ jointCheckout: JointCheckoutView }`（`src/server/joint-api.mjs:156-172`；`src/server/repo.mjs:531-562`；`src/domain/joint.mjs:27-28`）。
- `JointCheckoutView` = `{ id, nursery, date, recordedOn, by: { name }, count, total, orders: [{ id, status: "closed", statusLabel: "已结束", total }] }`：`orders` 按单号码点序，`total` 为各单整单合计之和（一位小数）（`src/server/api.mjs:223-237`；`src/server/repo.mjs:479-492`）。
- 没有撤销一起结账的接口；同一请求再提交时这些单已结束，409 `JOINT_CHECKOUT_REJECTED`。

### 交接凭条

`GET /api/orders/{id}/receipt`、`GET /api/orders/{id}/receipt/file`（`src/server/app.mjs:49-57`；`src/server/receipt-api.mjs`；`src/domain/receipt.mjs`）。凭条不存库：每次请求在一个只读快照（`withSnapshot`）里取这张单与盆栽现算，不写数据，处理函数不写日志（`src/server/receipt-api.mjs:17-29`；`src/server/db.mjs:81-94`）。接口说明见 `docs/api.md` 第 15 节。

- `{id}` 为当前单号或原单号；要求登录；不接受任何查询参数（`parseQuery(…, [])`）（`src/server/receipt-api.mjs:24`）。
- 判断顺序：登录（401）→ 单号是否存在（404 `ORDER_NOT_FOUND`“找不到该寄养单”）→ 角色（不是前台、主管时 403 `FORBIDDEN_ROLE`“只有前台和主管能生成交接凭条”，附 `id` 为现在的单号）→ 查询参数（400 `INVALID_QUERY`）→ 此刻的状态（按今天用 `currentStatus` 判断；在养、待取、代管、待处置以外为 409 `ORDER_STATE_CONFLICT`，附 `status`（`closed`/`voided`）与 `id`）（`src/server/receipt-api.mjs:17-29`；`src/domain/receipt.mjs:13-19`；`src/domain/rules.mjs:33`、`39-41`）。
- 409 的消息：已作废“这张寄养单已作废，不能生成交接凭条”；已结束且有出园日（含续寄单作废后按续寄日出园结算的原单）“这张寄养单已结束（已出园），不能生成交接凭条”；已结束且没有出园日（已续寄）“这张寄养单已结束（已续寄），不能生成交接凭条”（`src/domain/receipt.mjs:16-18`）。
- `GET /api/orders/{id}/receipt` 200，响应头 `X-Receipt-Ver: 1`，正文 `{ id, openedByFormerId, status, statusLabel, fileName, downloadUrl, receipt }`：`id` 为现在的单号；`openedByFormerId` 用原单号打开时为该原单号，否则 `null`；`fileName` 为 `{单号}_hx.html`；`downloadUrl` 为 `/api/orders/{现在的单号}/receipt/file`（`src/server/receipt-api.mjs:31-49`；`src/server/repo.mjs:97`；`src/domain/receipt.mjs:30-32`）。
- `receipt` = `{ id, pickupDate, checkIn, nursery, customer: { name, phone } | null, potCount, pots: [{ position, diameterCm }], issuedOn, issuedBy: { name } }`：`id` 为现在的单号；`customer` 没有客户信息时为 `null`，`phone` 为前 3 位 + `****` + 后 4 位（`maskPhone`），响应中没有完整号码；`pots` 按 `position` 升序，`diameterCm` 为十进制文字；`issuedOn` 为苗圃所在地的今天（测试时钟生效）；`issuedBy.name` 为当前账号姓名（`src/domain/receipt.mjs:35-48`；`src/domain/customer.mjs:56-59`）。
- `GET /api/orders/{id}/receipt/file` 判断同上。200：正文为完整的 HTML 文件（`lang="zh-CN"`，文件内 `Content-Security-Policy` 为 `default-src 'none'; style-src 'unsafe-inline'`，样式内嵌 `public/receipt.css` 全文，没有脚本与外部引用；标题“寄养交接单 {单号}”；日期用 `formatFull` 写成“2026年12月2日”）；响应头 `Content-Type: text/html; charset=utf-8`、`Content-Disposition: attachment; filename="{单号}_hx.html"; filename*=UTF-8''{百分号编码的“{单号}_hx.html”}`（`filename` 中 `[A-Za-z0-9._-]` 以外的字符换成 `_`）、`Content-Length`、`X-Receipt-Ver: 1`、`Cache-Control: no-store` 与通用安全响应头（`src/server/receipt-api.mjs:12-14`、`52-115`；`src/server/app.mjs:226-229`；`src/domain/dates.mjs:53`、`57-59`）。
- 只有下载接口有浏览器转向：请求头 `Accept` 含 `text/html` 且不能给文件时，404、403、409 改为 303，`Location: /orders/{路径中的单号}/receipt`；未登录或会话过期改为 302 到 `/login?next=%2Forders%2F{单号}%2Freceipt`（过期时加 `&reason=expired` 并清除会话 Cookie）；400、500 与路径中单号无法解码时照常返回 JSON。`Accept` 不含 `text/html` 时错误一律为 JSON（`src/server/app.mjs:165-193`）。错误响应不带 `X-Receipt-Ver`（`src/server/app.mjs:285-288`）。
- 凭条页与下载文件的版面同一结构：上半部分“留存联”（“寄养交接单”“留存联 · 苗圃留存”、单号、盆数、逐盆“{序号}号 {盆径}”，单位“（厘米）”写在标签上）；中间虚线与“✂ 沿虚线撕开 · 上联苗圃留存，下联交客户”；下半部分“客户联”（“寄养交接单”“客户联”、单号、加框的约定取回日、苗圃、客户姓名、客户电话、进园日、盆数、盆径，底部开凭条日期、办理人）；没有客户信息时客户姓名、客户电话写“未登记”（`public/receipt.js:7-26`；`src/server/receipt-api.mjs:73-93`）。

除补填或修改客户信息外，没有修改寄养单字段（含单号）、删除寄养单、删除或修改通知、撤销出园、撤销转待处置、撤销作废、撤销一起结账、账号管理的接口（`src/server/app.mjs:36-96`）。

### 模块接口 `src/orders.mjs`

供调用方直接 `import`，数据存在调用方传入的内存存储对象中，单号由调用方指定；网页服务只用其中的 `orderProblems`（`src/server/input.mjs:4`；`README.md:15`）。

| 函数 | 行为 | 出处 |
| --- | --- | --- |
| `createStore()` | 返回 `{ orders: Map }`，键为单号 | `src/orders.mjs:5-7` |
| `orderProblems(input)` | 按登记规则返回全部问题 `[{ field, message }]`：先“缺少”，再日期格式（只做 `YYYY-MM-DD` 正则，不查日历有效性；已缺少的字段不再报格式），再约定取回日不早于进园日，再盆栽 | `src/orders.mjs:11-41` |
| `createOrder(store, input)` | 有问题时抛出第一个问题消息的 `Error`；单号已存在抛出 `寄养单 {id} 已存在`；保存 `input` 的浅拷贝，`checkOut` 置 `null`，`pots` 逐项拷贝；返回保存的对象 | `src/orders.mjs:43-58` |
| `findOrder(store, id)` | 返回存储中的对象，没有时 `null` | `src/orders.mjs:60-62` |
| `listOrders(store, nursery)` | `nursery` 为假值时返回全部，否则精确匹配；按登记顺序 | `src/orders.mjs:64-66` |

## 数据模型

PostgreSQL 表由 `migrations/001_init.sql`、`migrations/002_pause_number_void_move.sql`、`migrations/003_customer.sql`、`migrations/004_statement_joint.sql` 定义；迁移记录表 `schema_migrations` 由 `src/server/db.mjs:51-53` 创建。迁移按文件名序号执行，每个文件一个事务，用咨询锁防止并发执行（`src/server/db.mjs:48-77`）。`date` 列按 `YYYY-MM-DD` 文字读出，不转成 JS 日期（`src/server/db.mjs:11-17`）。

| 表 | 是什么 | 主要字段与约束 | 出处 |
| --- | --- | --- | --- |
| `accounts` | 员工账号 | `login` 主键；`name`；`role` 取 `frontdesk`/`supervisor`/`finance`；`password_hash`（scrypt）；`source` 取 `config`（配置同步）/`test-setup`（测试环境准备）；`disabled`；`updated_at`；`nursery`（主管的所属苗圃代码，可为空；约束：只有主管能有，且不能是空文字） | `migrations/001_init.sql:3-11`；`migrations/004_statement_joint.sql:4-8` |
| `sessions` | 登录会话 | `token_hash`（令牌的 SHA-256）主键；`login` 引用账号（级联删除）；`created_at`；`last_seen_at` | `migrations/001_init.sql:13-19`；`src/server/auth.mjs:39`、`57` |
| `orders` | 寄养单（含续寄单） | `seq` 自增（进园日相同时的列表与导出排序、锁行）；`id` 单号主键（转苗圃换号时直接更新）；`nursery`；`ordered_on`、`check_in`、`pickup_date`；`created_at`、`created_by`；`renewed_from`、`renewed_to`（互相引用、各自唯一，随单号级联更新）、`renewed_on`、`renewed_by`；`checked_out_on`、`checked_out_by`；`transferred_on`、`transferred_by`；`settlement`（jsonb，出园时的结算快照，含口径记录 `rules: { version, basis }`；口径记录出现之前保存的快照没有这一项）；`formal_id`（是否系统给的正式单号，迁移前已有的行为 `false`）；`custody_from`（登记、修改、撤销暂停后按原口径算出的、因暂停推后的代管起始日，没有推后时为空；现行代码只写不读，状态与日期不用它）；`voided_on`、`voided_by`、`void_reason`；`customer_name`、`customer_phone`（客户姓名与 11 位连写的客户电话，迁移前已有的行为空）；`checked_out_recorded_on`（登记出园的办理日：登记出园、一起结账、续寄单作废给原单结算时写当天；迁移前已有的结算与旧单造数入口造的结算为空）；`joint_checkout_id`（一起结账编号，引用 `joint_checkouts`）。约束：约定取回日不早于进园日；`renewed_to` 与 `renewed_on` 同时有或同时无；`checked_out_on` 与 `settlement` 同时有或同时无；同时有出园日与续寄时出园日须等于续寄日；作废三项同时有或同时无，原因 1～200 字；已作废的不能有出园日或续寄；客户姓名与电话同时有或同时无，姓名 1～50 字，电话匹配 `^1[0-9]{10}$`；办理日、一起结账编号只能在有出园日时有。索引：有出园日的行按 (`nursery`, `checked_out_on`)；有一起结账编号的行按 `joint_checkout_id` | `migrations/001_init.sql:21-46`；`migrations/002_pause_number_void_move.sql:4-18`、`25-28`；`migrations/003_customer.sql:4-11`；`migrations/004_statement_joint.sql:24-32` |
| `pots` | 寄养单的盆栽 | 主键 (`order_id`, `position`)；`diameter_cm`、`daily_price` 为 `numeric`，大于 0 且非无穷；随寄养单级联删除与级联改号 | `migrations/001_init.sql:48-54`；`migrations/002_pause_number_void_move.sql:21-22` |
| `notices` | 取回通知记录 | `id` 自增主键；`order_id`（级联删除、级联改号）；`notice_date`；`recorded_by`；`recorded_at` | `migrations/001_init.sql:56-63`；`migrations/002_pause_number_void_move.sql:23-24` |
| `pauses` | 参展暂停 | `id` 自增主键；`order_id`（级联删除、级联改号）；`start_on`、`end_on`；`created_on`、`created_by`、`created_at`；`cancelled_on`、`cancelled_by`、`cancelled_at`（三项同时有或同时无）。约束：回园日期晚于开始日期；首尾相差不超过 13 天 | `migrations/002_pause_number_void_move.sql:32-47` |
| `pause_edits` | 回园日期的修改记录 | `id` 自增主键；`pause_id`（级联删除）；`from_end`、`to_end`；`edited_on`、`edited_by`、`edited_at` | `migrations/002_pause_number_void_move.sql:49-58` |
| `order_moves` | 转苗圃记录 | `id` 自增主键；`order_id`（级联删除、级联改号）；`moved_on`；`from_nursery`、`to_nursery`（不能相同）；`old_id`、`new_id`（旧单两者相同）；`moved_by`、`moved_at`。`old_id <> new_id` 时 `old_id` 唯一 | `migrations/002_pause_number_void_move.sql:60-73` |
| `id_serials` | 正式单号流水 | `prefix`（`JY` + 年份两位 + 苗圃代码）主键；`last_serial` 已用到的流水号 | `migrations/002_pause_number_void_move.sql:75-78`；`src/server/repo.mjs:167-184` |
| `joint_checkouts` | 一起结账记录 | `id` 主键（`HJ` + 出园日年份两位 + 苗圃代码 + 至少三位流水）；`nursery`；`checkout_date`（几张单共同的出园日）；`created_by`（引用账号）；`created_on`（办理日）；`created_at`。各单经 `orders.joint_checkout_id` 关联 | `migrations/004_statement_joint.sql:10-18`；`src/server/repo.mjs:531-562` |
| `joint_serials` | 一起结账编号流水 | `prefix`（`HJ` + 年份两位 + 苗圃代码）主键；`last_serial` 已用到的流水号（≥ 1） | `migrations/004_statement_joint.sql:19-22`；`src/server/repo.mjs:543-555` |
| `customer_records` | 客户信息记录 | `id` 自增主键；`order_id`（级联删除、级联改号）；`kind` 取 `created`（新建时登记）/`renewal`（续寄时沿用原单）/`filled`（补填）/`edited`（修改）；`recorded_on`、`recorded_by`（引用账号）、`recorded_at`；只存类别、办理人与日期，不存姓名和电话；按 `order_id` 建索引 | `migrations/003_customer.sql:14-22`；`src/server/repo.mjs:270-292` |

状态不入库，按“今天”与今天适用的口径由领域函数 `currentStatus` 计算（`src/domain/status.mjs:70-77`）；读单张与列表都用它，列表 SQL 只直接判断已作废、已结束、待处置，在养、待取、代管按领域函数的结果以 `seq` 列表传入（`src/server/api.mjs:392-430`；`src/server/repo.mjs:18-31`、`362-435`）。`orders.custody_from` 在登记、修改、撤销暂停后按原口径重算写回，现行代码不读取它判断状态或日期（`src/server/api.mjs:353-362`；`src/server/repo.mjs:317-322`）。

口径不单独建表：三版口径是代码中的常量（`src/domain/rulebook.mjs:10-14`），结算用的口径随结算快照存在 `orders.settlement` 中（`src/domain/billing.mjs:121-124`；`src/server/repo.mjs:253-260`）。迁移文件 `migrations/001_init.sql`～`migrations/004_statement_joint.sql` 中都没有存口径的表或列。

交接凭条不单独建表、不另存，也不记生成或打印历史：每次请求由 `orders` 与 `pots` 现算（`src/server/receipt-api.mjs:17-29`）；迁移文件中没有与凭条有关的表或列。

对账单不单独建表：每次查看或导出时由 `orders` 中已保存的出园日、结算快照、办理日与一起结账编号现算（`src/server/statement-api.mjs:98-136`；`src/server/repo.mjs:456-529`）。

`src/orders.mjs` 另有一个进程内存储（`createStore()` 返回的 `Map`），不持久化，网页服务不使用（`src/orders.mjs:5-7`）。寄养单对象示例见 `README.md:13-24`。

说明文档与代码的差异（以代码为准）：

- `README.md:21` 写日单价“元，两位小数”；代码不限制小数位数，只要求大于 0（`src/orders.mjs:35`；`src/server/input.mjs:17-25`；`migrations/001_init.sql:52`）。新建页的日单价输入框步长为 0.01（`public/new.js:65`）。
- `README.md:26` 写日期“按苗圃所在地的日历日”；`src/orders.mjs` 只做 `YYYY-MM-DD` 正则匹配（`src/orders.mjs:3`、`21-26`），网页服务在接口层另查日历有效性并按 `AIDH_CONFIG_NURSERY_TIME_ZONE` 取“今天”（`src/server/input.mjs:82-89`、`129-133`；`src/server/clock.mjs`）。
- `docs/api.md:97` 写流水号“取该前缀已用的最大号加 1”；代码按流水表 `id_serials.last_serial` 加 1（没有计数行时从 1 起），不扫描已有单号，取到的号与某张当前单号或原单号相同时跳过再取（`src/server/repo.mjs:171-184`）。

## 可测性约定

关键控件的角色与名称（页面元素由 `public/*.js` 生成；对话框为 `role=dialog`，以名称为 `aria-label`，`public/app.js:200-209`）：

| 页面 | 控件（角色：名称） | 出处 |
| --- | --- | --- |
| 登录 `/login` | 文本框：账号；密码框：密码（标签“密码”）；按钮：登录；提示 `role=alert` | `public/login.html:14-17`；`public/login.js:17-19` |
| 顶部栏（登录后各页） | 导航“主导航”内链接：寄养单、新建寄养单（财务没有）、对账单（只有财务和主管）；`aria-label="当前账号"` 的元素显示姓名与角色（前台/主管/财务；设了所属苗圃的主管为“主管 · {苗圃代码}”）；按钮：退出；文字“今天：{日期}” | `public/app.js:171-191` |
| 寄养单列表 `/orders` | 主管：按钮“导出 Excel”（导出中显示“导出中……”并禁用；共 0 张时禁用并注明“没有可导出的寄养单”），前台没有这个按钮；链接“＋ 新建寄养单”；导出时 `aria-label="导出进度"` 的面板（进行中与完成为 `role=status`，失败为 `role=alert`）：“正在导出 N 张寄养单……”“已完成 n%”、所导出条件的标签、进度条，完成后“导出完成：{文件名}，共 N 张寄养单”、链接“下载”、按钮“关闭”；导出进行中离开时的对话框“导出还没完成”（按钮“留在本页”“离开”）；区域“寄养单列表”；标签页列表“按状态筛选”，标签页：全部、在养、待取、代管、待处置、已结束、已作废（各带张数）；`role=search` 的表单：搜索框“按客户电话查找”（占位“客户电话（完整手机号或后四位）”）、搜索框“按单号查找”（占位“按单号查找（含原单号）”）、下拉框“苗圃”、按钮“查找”、`role=status` 的“共 N 张”；电话不合要求时 `role=alert`（`id=phone-err`）的“客户电话：请输入完整的 11 位手机号，或手机号后四位。没有查询，列表暂不显示。”；表格“寄养单列表”（列：单号、客户姓名、客户电话、苗圃、进园日（列头按钮“进园日 ↓/↑”切换排序，带 `aria-sort`）、约定取回日、盆数、状态、说明、最近通知、查看）；没有客户信息时两列显示“未登记”；按电话查到时号码中匹配的部分以 `mark` 突出；链接“查看 {单号}”；下拉框“排序”（进园日从新到旧/从旧到新）、下拉框“每页条数”（20、50、100）、“第 n / m 页”；导航“分页”内“第 n 页”、上一页、下一页（页数多时以“…”省略）；标签“可转待处置”“参展暂停中 · {M月D日}回园”“按原单号找到”“转入”；保存新单后 `role=status` 提示系统给的单号；财务：没有“导出 Excel”与“＋ 新建寄养单”，页头有 `role=note` 的“财务账号只能查看，不能办理寄养单的操作” | `public/orders.js:57-301`、`394-437`；`public/app.js:88-91`、`142-144`、`249` |
| 新建寄养单 `/orders/new` | `role=group`“单号（自动生成）”（显示随苗圃、下单日期变化的前缀，没有可填写的单号框）；“客户”一组：带标签的输入框“客户姓名”“客户电话”（必填，标签后的 `*` 不计入名称；电话框占位“11 位手机号”）；“寄养”一组：带标签的输入框：苗圃、下单日期、进园日、约定取回日；`aria-label="大盆说明"` 的说明（内含 `aria-label="计费口径"` 的口径标签）；表格“盆栽”；数字框“第 n 盆盆径（厘米）”“第 n 盆日单价（元）”，每行“说明”列显示大盆提示；按钮：删除第 n 盆、＋ 再加一盆、保存；链接：取消；保存失败时 `role=alert`“没有保存，请修改以下问题”，客户两项写成“客户姓名：…”“客户电话：…”；财务打开时不显示表单，只有一级标题“财务账号只能查看，不能办理寄养单的操作”与链接“← 返回列表” | `public/new.js:9-15`、`22-34`、`77-111`、`127-137`；`public/app.js:120-122` |
| 寄养单详情 `/orders/{id}` | 链接“← 返回列表”；一级标题为当前单号；`aria-label="状态"` 的状态标记；页头最前为“生成交接凭条”（可生成时为链接，指向 `/orders/{单号}/receipt`；已结束、已作废时为禁用按钮，`aria-describedby="receipt-note"` 指向页头下方的原因“已结束的寄养单不能生成交接凭条”/“已作废的寄养单不能生成交接凭条”；财务没有）；按钮：转苗圃、作废（前台为禁用按钮，说明“只有主管能作废”）、续寄、链接“一起结账”（可登记出园时，财务没有）、按钮“登记出园”；财务：一级标题下 `role=note` 的“财务账号只能查看，不能办理寄养单的操作”，没有任何办理按钮（含“修改”“补填客户信息”“＋ 记录通知”“转为待处置”“＋ 登记参展暂停”“修改回园日期”“撤销暂停”）；本单是一起结账的一张时，页头下方区域“一起结账”（二级标题“一起结账 {编号}”、“{日期}出园，{姓名}办理，这次一起结了 n 张单”、表格“这次一起结账的单子”（列：单号、整单合计（元）；本单标“（本单）”，其他单号为链接；末行“这次一起结账合计”））；用原单号打开时 `role=status` 提示现在的单号；区域：作废说明、客户信息（有客户信息时显示客户姓名、按 3-4-4 分段的客户电话与按钮“修改”；没有时显示“这张单还没有客户信息”与按钮“补填客户信息”；有记录时列表“客户信息记录”，每条为记录名称与“{姓名} · {日期}”）、续寄链、基本信息、参展暂停、盆栽、结算明细（或“结算”）、取回通知记录、转待处置、转苗圃记录；基本信息中 `role=note`、`aria-label="第 2 版口径提前提示"` 的提示（有 `upcomingRules` 时）与 `role=note`、`aria-label="第 3 版口径提前提示"` 的提示（有 `upcomingRulesV3` 时）；盆栽一节 `aria-label="盆栽口径说明"`；还没出园时结算一节 `aria-label="结算口径说明"` 与按钮“登记出园并预览结算”、链接“一起结账”（可登记出园时；财务没有链接）；按钮：＋ 记录通知；列表“通知记录”；列表“转待处置条件”（每项“满足/不满足”），其下 `aria-label="代管起始日口径说明"`；按钮：转为待处置；列表“转苗圃记录”；口径标签均为 `aria-label="计费口径"` | `public/order.js:22-350`（页头 `52-102`，一起结账一节 `238-250`，客户信息一节 `254-273`）；`public/pauses.js:26-40`；`public/app.js:120-122` |
| 参展暂停一节 | 按钮：＋ 登记参展暂停（不能登记时禁用并显示原因）；列表“暂停记录”（每条显示范围、阶段“未开始/暂停中/已回园/已撤销”、年内第几次、登记与修改、撤销留痕）；可改的记录有按钮：修改回园日期、撤销暂停；不受理时 `role=alert`“没有保存，不受理的原因：”并列出全部原因 | `public/pauses.js:6-63` |
| 详情页对话框 | “补填客户信息”/“修改客户信息”（带标签的输入框“客户姓名”“客户电话”，修改时预填现有值；按钮“保存”；不合要求时各框下显示原因并 `role=alert` 汇总“没有保存：…”，没有改动时 `role=alert`“客户信息没有改动，没有保存。”）；“记录通知”（日期框“通知日期”，按钮“保存通知”）；“登记出园”（日期框“出园日”，结算预览；所选出园日适用的口径与今天不同时预览上方 `role=status` 提醒；按钮“确认出园”）；“续寄”（`role=group`“续寄单号（自动生成）”、“续寄日”“新的约定取回日”，按钮“确认续寄”）；“确认转为待处置”（按钮“确认转入”）；“登记参展暂停”（“开始日期”“回园日期”，按钮“保存”）；“修改回园日期”（“新的回园日期”，按钮“保存”）；“撤销参展暂停”（按钮“撤销暂停”）；“作废寄养单”（文本框“作废原因（必填）”，续寄单先显示原单结算预览，按钮“确认作废”在预览出来前禁用）；“转苗圃”（下拉框“转入苗圃”，`aria-label="转后单号"` 的转后单号或“单号不变”，按钮“确认转苗圃”）；各有按钮“取消”，Esc 关闭 | `public/order.js:293-350`、`369-617`、`626-647`；`public/pauses.js:71-113`；`public/app.js:200-217` |
| 结算明细 | 有口径记录时顶部一行“计费口径”、`aria-label="计费口径"` 的口径标签与 `aria-label="口径判断依据"` 的判断依据；`aria-label="整单合计"`、`aria-label="逐盆相加"`、有暂停时 `aria-label="已扣参展暂停"`；表格“每盆小计”“按日期的明细”；加价行标签“加价 ×2”；暂停行标签“参展暂停期间”；保底行“保底补足” | `public/settlement.js:6-93`；`public/app.js:120-131` |
| 导出拒绝页（前台、财务在浏览器中直接打开 `/api/orders/export`） | 导航“主导航”；链接“← 返回列表”；一级标题“只有主管能导出寄养单清单” | `public/export-denied.html`；`src/server/app.mjs:207-209` |
| 对账单 `/statements` | 一级标题“对账单”；财务：下拉框“苗圃”；主管：苗圃为固定文字“{代码}（所属苗圃）”；下拉框“月份”（选项“{yyyy年m月}”，本月加“（本月）”，从新到旧）；链接“导出 Excel”（指向 `/api/statements/export?…`，带 `download`）；本月时 `role=note` 的“本月还没结束，之后出园的单子会继续加进来。”；有应收行时区域“对账单汇总”（四块：“{苗圃} · {年月} 应收合计”、“结算的寄养单”、“断号”、“一起结账”）；“按 {日期} 的数据生成；…”；表格“对账单”（列：单号、出园日、一起结账、普通养护费、大盆多出、代管和待处置加价、保底补足、取整、应收（元）、参展暂停扣掉、说明）；组标题行（`th scope=row`）“{前缀} 组 · {起号}～{止号} · 结算 n 张 · 断号 n 个（作废 n 个）/单号连续，没有断号”或“旧单号 · 正式单号启用前的单子，不参与断号判断 · n 张”；单号为链接，旧单号标“旧单号”；一起结账列为按钮“一起结账 {编号}”（`aria-pressed`，点一下突出同一编号的行）；断号行带标签“断号”，作废的再带“作废”，有单子的单号为链接；连续 3 个及以上在同一个其他月份结算的断号合成一行“{起号}～{止号}”“共 n 个号，都在 {年月}结算 · ”与按钮“逐个展开”/“收起”（`aria-expanded`）；表尾“合计（n 张）”；没有应收行时 `role=status` 的“{苗圃} 苗圃 {年月}没有出园日在这个月的结算寄养单”与“应收合计 ¥0.0”；被拒时卡片一级标题为拒绝消息，链接“← 返回寄养单列表”或“查看 {代码} 的对账单”；查询参数不合要求时 `role=alert` 的“没有显示对账单：{苗圃/月份}：{原因}”与链接“查看默认的对账单” | `public/statement.html`；`public/statement.js` |
| 一起结账 `/orders/{id}/together` | 链接“← 返回 {单号}”；一级标题“一起结账”；`aria-label="步骤"` 的“1 选单子和出园日”“2 预览并确认”；客户、客户电话、苗圃；日期框“出园日”（默认今天，最大今天），其下 `aria-label="结算口径说明"` 的分界说明；列表“候选单”，每项复选框“选 {单号}”（不能一起结的禁用并显示原因；进入时的单标“（从这张单进入）”，按单号添加的标“（按单号添加）”）；搜索框“按单号添加”与按钮“添加”（进入时的单有客户信息时）；添加的提示 `role=alert`；不能预览的原因 `role=status`；按钮“预览结算（n 张）”、链接“取消”；被拒时 `role=alert` 的消息与逐张原因；对话框“预览一起结账”（“计费口径”、`aria-label="计费口径"` 的口径标签与判断依据、表格“各单结算”（列：单号（可展开“结算明细”）、养护日（原价 / 加价）、整单合计（元））、“这次一起结账合计”、按钮“返回修改”“确认一起结账”）；完成后 `role=status` 的“已一起结账 {编号}：n 张单，合计 ¥…”与表格“这次结的单子”；财务打开时一级标题“财务账号不能办理一起结账”与链接“← 返回寄养单” | `public/together.html`；`public/together.js` |
| 交接凭条 `/orders/{id}/receipt` | 链接“← 返回 {单号}”；用原单号打开时 `role=status` 的“{原单号} 是转苗圃前的原单号，已停用；凭条按现在的单号 {单号} 生成，下载的文件名也用现在的单号。”；一级标题“交接凭条”、单号与 `aria-label="状态"` 的状态标记；按钮“打印”（调浏览器打印）；链接“下载”（指向下载接口）；`aria-label="交接凭条"` 的凭条，内有区域“留存联”“客户联”与 `role=separator` 的撕开线；不能生成时卡片一级标题为接口消息（403、409）或“没有找到寄养单 {单号}”（404），链接“← 返回 {单号}”或“← 返回列表”，没有凭条、打印与下载 | `public/receipt.js:7-79` |
| 对账单导出拒绝页（在浏览器中直接打开 `/api/statements/export` 被拒） | 导航“主导航”内链接“寄养单”；一级标题为拒绝消息；说明文字；链接“← 返回寄养单列表”或“查看 {代码} 的对账单” | `public/statement-denied.html`；`src/server/statement-api.mjs:35-47` |

造数与清理：

- 端到端测试经公开接口造数：`apiAs`/`seed` 以指定账号、指定“今天”调用接口；`orderBody` 为新建请求体，带客户姓名“核验客户{用例码}”与 `phoneFor(用例码, 序号)` 算出的、在同一次测试运行内唯一的 11 位手机号；`createOrder` 在用例专用的苗圃代码 `T{运行号}{用例码}` 下建单并返回系统给的单号；`createManyOrders` 分几路并发、每路用苗圃代码 `T{运行号}{用例码}{路号}` 批量建单（导出大量单子用）；`createLegacyOrder` 经只供测试的旧单造数入口建旧单，单号以 `E2E{运行号}{用例码}` 开头；`createLegacySettledOrder` 经同一入口带 `checkOut` 建已出园结算、快照没有口径记录的旧单；旧单造数入口不接受客户信息，建出的单子没有客户姓名、电话，用来造“没有客户信息”的单子；`addNotices` 记通知；`burnSerial` 经只供测试的“用掉一个单号”入口在本用例苗圃用掉一个正式单号（造“号已用掉，没有对应的寄养单”的断号）；带所属苗圃的核验主管固定用苗圃 `E2ESUP`（`NSUP_NURSERY`），这个苗圃里的单子由用例逐张记下单号（`tests/e2e/support/env.mjs:20`、`33-44`、`63-155`）。
- 端到端测试清理：`cleanup(用例码)` 直连测试库，删除苗圃代码以本用例苗圃开头或单号以本用例旧单前缀开头的 `orders`（盆栽、通知、暂停、转苗圃记录、客户信息记录级联删除），以及这些苗圃的 `id_serials` 计数行、`joint_checkouts` 记录与 `joint_serials` 计数行；`cleanupIds(单号列表)` 按单号逐张删除 `orders`（用于固定苗圃 `E2ESUP` 中本用例造的单子）（`tests/e2e/support/env.mjs:157-196`）。
- 集成测试：每次在数据库中建独立 schema、迁移、建四个账号，进程内启动服务；结束时删除该 schema（`tests/integration/helpers.mjs:28-53`）；`uid()` 生成唯一文字，`orderBody()` 为不带单号、带固定客户姓名与电话的新建请求体（`tests/integration/helpers.mjs:96-105`）。
- 单元测试：`createStore()` 建独立的内存存储（`tests/orders.test.mjs`）；`src/domain/` 为纯函数，直接调用（`tests/unit/`）。
- 导出文件的核对：`tests/support/xlsx-read.mjs` 解开导出的 xlsx，取出各格的类型与文字，单元、集成、端到端测试共用。

测试身份：

| 身份 | 角色 | 建立方式 | 出处 |
| --- | --- | --- | --- |
| `e2e-frontdesk`（姓名“核验前台”） | 前台 | `scripts/provision-test-accounts.mjs` 以 `source = 'test-setup'` 建立，口令取 `AIDH_SECRET_E2E_FRONTDESK_PASSWORD` | `scripts/provision-test-accounts.mjs:8-29`；`docs/deployment.json` `testIdentities` |
| `e2e-supervisor`（姓名“核验主管”） | 主管 | 同上，口令取 `AIDH_SECRET_E2E_SUPERVISOR_PASSWORD` | 同上 |
| `e2e-finance`（姓名“核验财务”） | 财务 | 同上，口令取 `AIDH_SECRET_E2E_FINANCE_PASSWORD` | 同上 |
| `e2e-nursery-supervisor`（姓名“核验苗圃主管”） | 主管，所属苗圃 `E2ESUP` | 同上，口令取 `AIDH_SECRET_E2E_NURSERY_SUPERVISOR_PASSWORD` | 同上；`tests/e2e/support/env.mjs:13-20` |
| `it-front`（“测试前台”）、`it-sup`（“测试主管”）、`it-fin`（“测试财务”）、`it-nsup`（“测试苗圃主管”，所属苗圃 `QS`） | 前台、主管、财务、主管 | 集成测试在自己的 schema 中建立，口令每次随机生成 | `tests/integration/helpers.mjs:13-24`、`39` |

端到端用例的默认时刻为苗圃所在地（`+08:00`）当天 9 点，改“今天”后重新登录（`tests/e2e/support/env.mjs:45-60`）。项目冒烟集由平台写在 `.ai-delivery/smoke/`（清单 `index.json`），受保护，用于部署后的端到端冒烟。

## 代码约定

- 领域规则放 `src/domain/`，纯函数、不访问数据库；HTTP 与数据库放 `src/server/`：`src/domain/*.mjs`、`src/server/*.mjs`。
- 日期一律是 `YYYY-MM-DD` 文字，计算时换成日序号：`src/domain/dates.mjs`。
- 金额全程用精确十进制，不用浮点，只在整单合计时取整：`src/domain/decimal.mjs`、`src/domain/billing.mjs`。
- 接口处理函数收 `ctx`，返回 `{ status, body, headers? }`（文件下载返回 `{ status, raw, headers }`）或抛出 `HttpError`：`src/server/api.mjs:1-2`、`src/server/http.mjs:5-12`、`src/server/app.mjs:224-231`。
- 只限某些角色的接口在路由表上声明 `roles`（与被拒时的消息、拒绝页 `denied`），办理类接口用 `op()` 包一层只放行前台与主管，由路由层在查询参数检查之前统一拒绝：`src/server/app.mjs:29-34`、`43-47`、`205-211`。
- 按账号与苗圃判断的权限写成路由上的守卫 `guard`，同样先于查询参数检查，被拒时不读业务数据：`src/server/app.mjs:212-218`、`src/server/statement-api.mjs:24-33`。
- 对账单只读已保存的结算快照，不按今天的口径重算；页面与导出用同一份 `buildStatement` 结果，说明文字由同一组函数生成：`src/domain/statement.mjs`、`src/server/statement-api.mjs:98-198`、`public/statement.js`。
- 一起结账复用登记出园的结算与日期规则，不另写计费：`src/domain/joint.mjs:10-24`、`src/server/joint-api.mjs:156-172`。
- 导出文件中的金额写成数字格，值为十进制文字原样，不经过浮点：`src/server/xlsx.mjs:34-65`。
- 修改操作在事务中先锁住该单再判断（按 `seq` 锁行，路径单号可为原单号）：`src/server/api.mjs:483-492`、`src/server/repo.mjs:85-98`、`src/server/db.mjs:96-109`。
- 各操作的前提状态集中在一张表，409 消息由同一函数生成，页面按钮的可用与否也由它推出：`src/domain/rules.mjs:7-50`、`98-137`。
- 状态只由领域函数判断，列表把领域函数的判断结果交给 SQL 筛选、计数、分页，与详情一致：`src/domain/status.mjs:70-77`、`src/server/api.mjs:392-430`、`src/server/repo.mjs:18-31`。
- 计费口径集中在一张常量表，按判断日取用；用到大盆界线或代管时点的领域函数都要求显式传入口径，漏传时抛错：`src/domain/rulebook.mjs`、`src/domain/status.mjs:47-68`、`src/domain/billing.mjs:11-24`。
- 页面不自己推算口径，口径、界线与按下一版口径算好的提前提示日期都由接口给出；三版分界的说明文字与补登提醒写在一处共用：`public/app.js:118-139`、`src/server/api.mjs:379-388`。
- 取号（新建、续寄、转苗圃）在保存的同一事务里进行，号用完时统一转成 409：`src/server/repo.mjs:170-184`、`src/server/api.mjs:95-105`。
- 请求体问题一次列全，以 `[{ field, message }]` 返回：`src/server/input.mjs`、`src/server/api.mjs:90`。
- 客户姓名与电话的校验、电话规范化与电话查询条件写在一处，新建与补填、修改共用；页面的即时检查用同样的规则与消息，保存以服务端为准：`src/domain/customer.mjs`、`public/app.js:223-249`。
- 导出文件中的手机号用公用函数 `maskPhone` 在写入单元格前脱敏；交接凭条在服务端生成视图时用同一函数脱敏，凭条页与下载文件都拿不到完整号码；其他页面显示不脱敏：`src/domain/customer.mjs:55-59`、`src/server/api.mjs:597-602`、`src/domain/receipt.mjs:35-48`。
- 交接凭条能否生成取自操作前提状态表（`receipt` 一项），详情页入口只看状态，角色在接口里判断；凭条页与下载文件同一结构、同一份样式 `public/receipt.css`：`src/domain/rules.mjs:17`、`33`、`39-41`，`src/domain/receipt.mjs`，`public/receipt.js:7-26`，`src/server/receipt-api.mjs:12`、`73-115`。
- 需要先查单号与角色、再查查询参数的接口在路由上声明 `queryInHandler`，由处理函数调用 `parseQuery`：`src/server/app.mjs:220-222`、`src/server/receipt-api.mjs:24`。
- 列表与导出共用同一套筛选条件、状态判断与排序表达式；排序从固定的取值表中选，不拼接用户输入：`src/server/repo.mjs:11-16`、`348-360`、`src/server/api.mjs:391-404`。
- 日志单行 JSON，不写客户内容与凭据：`src/server/log.mjs`。
- 页面元素用 `h()` 构造，数据一律以文本写入：`public/app.js:5-26`。
- 测试命名为 `*.test.mjs`（单元、集成）与 `*.spec.mjs`（端到端），测试名用中文描述业务规则：`tests/`。

## 只供测试的入口与开关

| 入口或开关 | 说明 | 出处 |
| --- | --- | --- |
| 测试时钟 | 配置了 `AIDH_SECRET_TEST_CLOCK_TOKEN` 时开启：请求头 `X-Test-Clock-Token`（令牌）与 `X-Test-Now`（带时区的 ISO 8601 时刻）按请求指定“现在”，影响状态、今天适用的计费口径、日期上下限、登记/修改/撤销/作废/转苗圃/转待处置的办理日期、登记出园与一起结账的办理日、对账单的本月与生成时间、会话有效期；令牌不对 403 `TEST_CLOCK_FORBIDDEN`，时刻不合法 400。未配置时这两个头被忽略。依赖声明中标为只在测试环境提供 | `src/server/clock.mjs`；`src/server/main.mjs:43-46`；`docs/dependencies.json`（`TEST_CLOCK_TOKEN`，`testOnly`）；`docs/api.md:53-55` |
| 旧单造数入口 `POST /api/test-support/legacy-orders` | 只在配置了测试时钟令牌时注册路由，未配置时与不存在的路径相同（404 `NOT_FOUND`）。要求已登录并带 `X-Test-Clock-Token`：缺少时 403 `TEST_SEED_FORBIDDEN`，令牌不对时 403 `TEST_CLOCK_FORBIDDEN`。请求体 `{ id, nursery, orderedOn, checkIn, pickupDate, pots }`，单号由调用方指定（必填、文字：`缺少 id`、`id 必须是文字`），其他字段校验同新建；与任何当前单号或原单号相同时 400 `寄养单 {id} 已存在`；建出的单 `formalId: false`，用来造正式单号之前已有的旧单；不使用请求体中的客户姓名、电话，建出的单没有客户信息，也没有客户信息记录。可选字段 `checkOut: { date }`：带了它时在同一事务里写出园日、出园人（调用的账号）与结算快照，快照按原口径计算并去掉 `rules`，读出时标原口径、`preRelease: true`，不写出园办理日（对账单上不标补登），用来造没有口径记录的已结算单子；校验（与其他字段问题一并列出）：`checkOut 必须是对象`；`缺少 checkOut.date`；`checkOut.date 不是 YYYY-MM-DD 格式`；日期有效时再查 `出园日不能早于进园日`、`出园日不能晚于今天`、`上线前已结算的出园日必须早于 2027-03-01` | `src/server/app.mjs:98-108`、`139`；`src/server/api.mjs:446-464`；`src/server/input.mjs:46-69`；`docs/api.md:57-66` |
| 用掉一个单号的造数入口 `POST /api/test-support/used-serials` | 与旧单造数入口相同：只在配置了测试时钟令牌时注册路由；要求已登录并带 `X-Test-Clock-Token`（缺少 403 `TEST_SEED_FORBIDDEN`，不对 403 `TEST_CLOCK_FORBIDDEN`）。请求体 `{ nursery, orderedOn }`：`缺少 nursery`、`nursery 必须是文字`、`缺少 orderedOn`、`orderedOn 不是 YYYY-MM-DD 格式`（400 `VALIDATION_FAILED`）。按正式单号规则在该苗圃、该年份的流水上取一个号（与新建取号同一函数），不建单，201 `{ id }`；号用完时 409 `ID_SERIAL_EXHAUSTED`。用来造对账单断号“号已用掉，没有对应的寄养单” | `src/server/app.mjs:104-107`；`src/server/api.mjs:466-474`；`src/server/input.mjs:201-210`；`docs/api.md` |
| 测试环境准备命令 | `node scripts/provision-test-accounts.mjs`：执行迁移并建核验账号 `e2e-frontdesk`、`e2e-supervisor`、`e2e-finance`、`e2e-nursery-supervisor`（所属苗圃 `E2ESUP`），可重复执行 | `scripts/provision-test-accounts.mjs`；`docs/deployment.json` |
| 账号来源 `test-setup` | 测试环境准备建的账号不受配置账号同步的停用影响（停用只针对 `source = 'config'`） | `src/server/accounts.mjs:49-59`；`migrations/001_init.sql:8` |
| `createApp` 的 `realNow`、`testClockToken` 参数 | 进程内启动时可注入“现在”的取值函数与测试令牌（集成测试用）；服务入口不传 `realNow` | `src/server/app.mjs:137-139`；`src/server/clock.mjs:12`；`src/server/main.mjs:46` |
| `setLogSink` | 替换日志输出目标，集成测试用来收集日志 | `src/server/log.mjs:5-9`；`tests/integration/helpers.mjs:40` |

没有只供测试的页面。

# 二、产品层

## 角色与权限

| 角色 | 能做什么 | 出处 |
| --- | --- | --- |
| 未登录 | 只能打开登录页；打开其他页面转到登录页，调用接口返回 401 | `src/server/app.mjs:198-204`、`235-246` |
| 前台（`frontdesk`） | 查看所有苗圃的寄养单列表与详情、新建寄养单、记录取回通知、登记出园、办理续寄、登记参展暂停、修改回园日期与撤销暂停（不限于原登记人）、转苗圃、补填和修改任一张单的客户姓名与电话、几张单一起结账、为在养/待取/代管/待处置的单子生成、打印、下载交接凭条（`src/domain/receipt.mjs:7`）；不能转待处置（按钮不可用，接口 403“只有主管能转待处置”）；不能作废（详情页“作废”按钮禁用并注明“只有主管能作废”，作废与作废预览接口 403，单子不变）；不能导出（列表上没有“导出 Excel”按钮；直接请求导出接口 403，在浏览器中直接打开导出地址显示“只有主管能导出寄养单清单”的页面，得不到文件）；看不到对账单（导航里没有“对账单”；打开对账单页显示“只有财务和主管能查看对账单”，直接请求对账单或导出接口 403） | `src/server/api.mjs:407-739`；`src/server/joint-api.mjs`；`src/server/statement-api.mjs:24-26`；`public/app.js:182-185`；`src/domain/rules.mjs:98-137`；`public/order.js:69-100`、`237`；`public/orders.js:12`、`126-133`；`src/server/app.mjs:45`、`207-219`；`public/export-denied.html` |
| 主管（`supervisor`） | 前台的全部操作，另外能转待处置、作废、把列表当前查询结果导出为 Excel 文件；账号配置了所属苗圃时，能查看、导出所属苗圃的对账单，打开或导出其他苗圃的对账单被拒绝；没有配置所属苗圃时看不到任何对账单（显示“你的账号还没有设置所属苗圃，暂时看不到对账单”）；所属苗圃只限制对账单，寄养单上的查看与办理不受影响 | `src/server/api.mjs:530`、`674`、`690`、`587-614`；`src/domain/rules.mjs:98-131`；`src/server/app.mjs:45`；`public/orders.js:126-133`；`src/server/statement-api.mjs:24-33`、`104-107` |
| 财务（`finance`） | 查看所有苗圃的寄养单列表与详情（与主管看到的内容相同，含客户姓名与完整电话）；查看、导出任何苗圃、任何可选月份的对账单；不能办理寄养单的任何操作：列表没有“＋ 新建寄养单”和“导出 Excel”，详情页不显示任何办理按钮，页头注明“财务账号只能查看，不能办理寄养单的操作”；直接请求新建、补填/修改客户信息、记录通知、登记出园、转待处置、续寄、暂停的登记/修改/撤销、作废、转苗圃、各种预览与一起结账接口都 403 同一消息，单子不变；直接请求寄养单清单导出 403“只有主管能导出寄养单清单”；不能生成、打印、下载交接凭条：详情页没有“生成交接凭条”，直接打开凭条页显示“只有前台和主管能生成交接凭条”，直接打开下载地址转到凭条页，拿不到凭条（`public/order.js:78-84`；`src/domain/receipt.mjs:7-14`；`src/server/app.mjs:171-181`；`public/receipt.js:46-52`） | `src/server/app.mjs:29-34`、`42-86`；`src/domain/rules.mjs:96-114`；`public/orders.js:134-139`；`public/order.js:68-103`；`public/new.js:9-15`；`public/together.js:17-22`；`src/server/statement-api.mjs:25` |

- 账号事先配置，没有账号管理页面：服务启动时按 `AIDH_SECRET_ACCOUNTS` 建立或更新账号，不在列表中的配置账号被停用并结束其会话；口令变更时结束该账号已有会话（`src/server/accounts.mjs:32-59`）。
- 寄养单上没有按苗圃的权限限制：所有账号都能看所有苗圃的单子，前台、主管都能办所有苗圃的单子（`src/server/repo.mjs:341-435`；`src/server/api.mjs` 中无苗圃权限判断）。按苗圃的限制只在对账单上：主管只能看所属苗圃（`src/server/statement-api.mjs:24-33`）。
- 账号的角色与所属苗圃只能在账号配置里设：`role` 为 `finance` 即财务；主管可带 `nursery`（所属苗圃代码），其他角色带了也不保存（`src/server/accounts.mjs:6-46`；`migrations/004_statement_joint.sql:4-8`）。
- 登录：账号不存在、已停用或口令不对时提示“账号或密码不对，请重新输入”，不区分原因；输错口令不锁定账号（`src/server/auth.mjs:48-59`；`src/server/api.mjs:366-372`）。
- 会话：距上次已登录的请求超过 8 小时（480 分钟）失效，需重新登录，登录页提示“登录已过期，请重新登录”；每次已登录的请求续期（`src/server/auth.mjs:13`、`62-81`；`public/login.js:21-22`）。退出后回到登录页（`public/app.js:192-196`）。
- 登录后顶部栏显示当前账号的姓名和角色（前台/主管/财务；设了所属苗圃的主管显示“主管 · {苗圃代码}”）；导航“新建寄养单”只对前台和主管显示，“对账单”只对财务和主管显示（`public/app.js:172-191`）。
- 暂停的登记、修改、撤销，作废，转苗圃，客户信息的新建时登记、续寄时沿用、补填与修改，一起结账，与出园、续寄、转待处置一样记录办理人姓名和办理日期（当天），在详情页显示；登记出园另记办理日，供对账单标“补登”（`src/server/repo.mjs:254-260`、`531-562`；`public/order.js:256-268`；`src/server/repo.mjs:270-339`；`public/pauses.js:14-17`；`public/order.js:108-112`、`241-247`、`284-289`）。

## 页面与入口

| 页面 | 地址 | 内容 | 出处 |
| --- | --- | --- | --- |
| 登录 | `/login` | 账号、密码、登录；登录后回到原来要打开的站内页面，缺省回列表 | `public/login.html`；`public/login.js` |
| 寄养单列表 | `/orders`（`/` 转到这里） | 页头：主管有“导出 Excel”，前台和财务没有；前台和主管有“＋ 新建寄养单”，财务没有，页头注明“财务账号只能查看，不能办理寄养单的操作”。按状态标签筛选（全部、在养、待取、代管、待处置、已结束、已作废，各带张数）、按客户电话查找（完整手机号或后四位）、按单号查找（含原单号）、按苗圃筛选，几项同时生效；“共 N 张”；每行单号（续寄单另显示“续自 {原单号}”，转过苗圃的显示“原单号 …”，只因原单号查到时标“按原单号找到”）、客户姓名、客户电话（按 3-4-4 分段显示完整号码，没有客户信息时两列显示灰色“未登记”；按电话查到时突出匹配部分）、苗圃（转过苗圃的标“转入”）、进园日、约定取回日、盆数、状态、说明、最近通知（日期与共几次）、查看；窄屏时客户姓名与电话显示在单号下方；满足转待处置全部条件的代管单显示“可转待处置”；今天在参展暂停中的显示“参展暂停中 · {回园日}回园”；已作废的行另有样式；表下方排序（进园日从新到旧/从旧到新，也可点“进园日”列头切换）、每页条数（20、50、100）、“第 n / m 页”与分页；查询条件、页码、每页条数、排序都在网址中，翻页与换条件在本页内完成；按电话没有查到时提示“没有客户电话为 … 的寄养单”并说明没补填客户信息的单子按电话查不到；导出进度与结果显示在列表上方；新建保存后提示系统给的单号并高亮该行；列表上不显示计费口径 | `public/orders.js`；`src/server/app.mjs:263-266`；`src/server/repo.mjs:7-16` |
| 新建寄养单 | `/orders/new` | 单号不填写，只显示随苗圃、下单日期变化的前缀（如 `JY26QS····`）与“保存后自动生成，不能手改”；“客户”一组：客户姓名（提示“1～50 个字”）、客户电话（提示“1 开头的 11 位手机号，可用于按电话查单”），都必填；“寄养”一组：苗圃（可从已有苗圃中选）、下单日期（默认今天，单号年份取它）、进园日（默认今天）、约定取回日（说明写“从这天起为“待取”，之后第 {8、6 或 4} 个养护日起为“代管””，按今天适用的口径；今天早于 2027-09-01 时不提示第 3 版）、盆栽（可加减行；表上方写“大盆按 {口径标签}：盆径 {界线} 厘米及以上（含 {界线} 厘米整），日单价按 1.5 倍计。”，今天早于 2027-03-01 时再加“2027年3月1日起改为 35 厘米及以上。”；盆径达到今天适用口径的界线时该行提示“大盆，日单价按 1.5 倍计”，今天早于 2027-03-01 且盆径在 35～40 厘米之间（不含 40）时提示“2027年3月1日（含）以后出园按大盆计”）；保存后回列表并提示系统给的单号与状态。财务打开时不显示表单，显示“财务账号只能查看，不能办理寄养单的操作”“新建寄养单由前台或主管办理。”与“← 返回列表” | `public/new.js:9-15`、`41-51`、`82-111`（约定取回日说明 `94`）；`src/server/api.mjs:379-388`；`public/orders.js:75-78` |
| 寄养单详情 | `/orders/{单号或原单号}` | “← 返回列表”（回到打开详情前的列表网址，含查询条件、页码、每页条数与排序；没有记下时回 `/orders`）；状态、参展暂停中标记与状态说明、续自/续寄到/原单号；作废说明（日期、主管姓名、原因，注“客户信息照常可以补填、修改。”）；左栏第一节客户信息（客户姓名、客户电话按 3-4-4 分段显示完整号码与“修改”；没有客户信息时显示“这张单还没有客户信息，按电话查不到；导出时客户姓名、客户电话两列为空。”与“补填客户信息”；下列修改记录，从新到旧，每条为“新建时登记客户信息”“续寄时沿用原单客户信息”“补填客户信息”“修改客户信息”之一与办理人姓名、日期，不显示修改前的内容）；右栏最上方续寄链（各单状态、进园日、续寄或出园日、暂停次数，注“续寄单沿用原单的客户姓名和电话；之后修改其中一张，不连带修改另一张。”）；基本信息（单号与“旧单号”标记、苗圃与原苗圃、下单日期、进园日、约定取回日、出园日、盆数、原单号；未结束、未作废的单子另显示待取与代管起始日（代管注“约定取回日后第 {8、6 或 4} 个养护日”，按今天适用的口径），未转待处置的另显示最早可转待处置日；日期因暂停推后时写“原为 …，因参展暂停推后 n 天”；今天早于 2027-03-01 且单子为在养、待取、代管时，另有提示“2027年3月1日（含）以后出园时按第 2 版口径：代管从 {日期} 起，最早 {日期} 可转待处置；现在的状态与金额仍按原口径。”；今天早于 2027-09-01 且单子为在养、待取、代管时，另有提示“2027年9月1日（含）以后出园时按第 3 版口径：代管从 {日期}{（因参展暂停推后 n 天）} 起，最早 {日期}{（因参展暂停推后 n 天）} 可转待处置；现在的状态与金额仍按{今天的口径简称}。”，按第 3 版的代管起始日早于 2027-09-01 时第二行写“9月1日起这张单即显示为代管（到 9 月 1 日为代管第 n 个养护日）。”，n 为 0 时写“9月1日起这张单即显示为代管（9 月 1 日在参展暂停中，暂不计代管养护日）。”；今天早于 2027-03-01 时两条提示同时出现）；参展暂停（规矩说明、记录与操作）；盆栽（大盆标记、每日原价与加价金额，下注“按这张单结算时的 {口径} 显示”或“按今天适用的 {口径} 显示”；今天早于 2027-03-01、单子还没自己结算、盆径 35～40 厘米（不含 40）的盆另注“2027年3月1日（含）以后出园按大盆计”）；结算明细（带计费口径与判断依据），或结算说明（还没出园时写“登记出园时按出园日适用的口径结算：出园日在 2027年9月1日（含）以后按第 3 版口径，2027年3月1日（含）～8月31日按第 2 版口径，更早的按原口径。”，可登记出园时有按钮“登记出园并预览结算”；已续寄、还没合并结算时注明“口径按链尾的出园日判断”）；取回通知记录（暂停期间的通知标“暂停期间”）；转待处置条件与操作（注“代管起始日按 {今天的口径}：约定取回日后第 {8、6 或 4} 个养护日。”）；转苗圃记录（注“转苗圃不改变客户姓名和电话。”）；按钮转苗圃、作废、续寄、登记出园按可办操作显示；能登记出园时“登记出园”旁和结算一节另有“一起结账”（进入一起结账页，结算一节注“同一位客户在同一苗圃的几张单，可以按同一个出园日一起结。”）；本单是一起结账的一张时，页头下方有“一起结账 {编号}”一节：出园日、办理人、这次一起结了几张单，各单单号（本单标“（本单）”，其他单号可点开）与整单合计、这次合计，注“每张单各自结算、各自取整，合计为各单整单合计之和。一起结账确认后不能撤销。”。财务打开时页头注明“财务账号只能查看，不能办理寄养单的操作”，不显示任何办理按钮（不是灰掉），也不显示“寄养单已结束，不能再记录通知”和暂停锁定之类的办理说明。用原单号打开时提示该号已停用、现在的单号是什么。页头最前为“生成交接凭条”（前台、主管；已结束、已作废的单子按钮灰掉，页头下方写“已结束的寄养单不能生成交接凭条”或“已作废的寄养单不能生成交接凭条”；财务不显示按钮与说明），在当前标签页打开凭条页 | `public/order.js:78-101`、`16-19`、`33-48`、`53-350`（提前提示 `154-158`，结算说明 `202`）；`public/pauses.js:26-43`；`public/app.js:250-260`；`public/pauses.js`；`public/settlement.js`；`public/app.js:118-139` |
| 对账单 | `/statements`（顶部导航“对账单”，只对财务和主管显示） | 页头“对账单”与说明“按苗圃、按月份列出出园日在这个月的已结算寄养单与应收合计。金额取各单保存的结算，不重算。”。条件：苗圃（财务可从全部苗圃中选，默认按代码排序的第一个；主管固定为所属苗圃，不能切换）、月份（按出园日；从系统里最早有结算的月份到本月，从新到旧，本月标“（本月）”；默认上个月）；换条件即重新打开页面；“导出 Excel”直接下载。本月时注明“本月还没结束，之后出园的单子会继续加进来。”。有单子时显示四块汇总：应收合计、结算的寄养单张数（其中旧单号几张）、断号个数（其中作废几个，没有时“单号连续，没有断号”）、一起结账次数（共几张单，没有时“本月没有一起结账”）；注“按 {日期} 的数据生成；之后补登过去的出园日，这个月的对账单会跟着变。”。表格标题“{苗圃} 苗圃 · {年月} · 按单号从小到大”，图例说明“断号”“作废”“一起结账 HJ…”；每组单号前缀一个小标题（号段、结算张数、断号个数），旧单号一组排最后；每行单号（可点开详情）、出园日、一起结账编号（点一下突出同一编号的行）、普通养护费、大盆多出、代管和待处置加价、保底补足、取整（带正负号，0 显示 0）、应收（一位小数）、参展暂停扣掉的天数、说明（续寄链、续寄单作废按续寄日结算、与哪几张一起结账及合计、补登）；断号整行灰底标“断号”，作废的再标“作废”，写明这个号现在的情况，有单子的可点开详情；连续 3 个及以上在同一个其他月份结算的断号合成一行，可逐个展开；表底合计行；表下注明“普通养护费 + 大盆多出 + 代管和待处置加价 + 保底补足 + 取整 = 应收，等于这张单详情页结算明细里的整单合计。拆分各项按实际值显示，不取整；应收保留一位小数。”。没有单子时显示“{苗圃} 苗圃 {年月}没有出园日在这个月的结算寄养单”和“应收合计 ¥0.0”。无权查看时显示拒绝说明 | `public/statement.html`；`public/statement.js`；`public/app.js:182-185`；`src/server/app.mjs:115` |
| 一起结账 | `/orders/{单号或原单号}/together`（详情页“一起结账”进入） | “← 返回 {单号}”；页头“一起结账”与说明“同一位客户、同一苗圃的几张单，按同一个出园日一起结。每张单仍按现有规则各自结算、各自取整。”；步骤“1 选单子和出园日”“2 预览并确认”；客户、客户电话、苗圃；出园日（默认今天，不能晚于今天，可以补登过去的日子；下注“计费口径按所填的出园日判断：出园日在 2027年9月1日（含）以后按第 3 版口径，2027年3月1日（含）～8月31日按第 2 版口径，更早的按原口径。”）；“这位客户在 {苗圃} 苗圃还没结束的单子”：自动列出进入时的单与同一客户电话、同一苗圃还没结束的其他单，能一起结的可勾选，不能的灰掉并写原因；可输入单号添加；改出园日后重新检查各单；不能预览时写明原因（进入的单没有客户信息、选中的单有不能登记出园的、不足 2 张）；“预览结算（n 张）”弹出预览，顶部写一次“计费口径 {口径名称} {判断依据}，这次各单相同”，各单展开的结算明细顶部照常写这张单的口径与判断依据；补登分界日以前的出园日时预览中没有“所选出园日早于…”的提醒；确认后显示结果 | `public/together.html`；`public/together.js`（分界说明 `124-126`，预览顶部 `161-163`）；`src/server/app.mjs:116` |
| 交接凭条 | `/orders/{单号或原单号}/receipt`（详情页“生成交接凭条”进入） | 顶部栏照常；“← 返回 {单号}”；用原单号打开时提示原单号已停用、凭条按现在的单号生成、下载的文件名也用现在的单号；页头“交接凭条”、单号、状态，说明“按寄养单现在的数据生成，系统不另存凭条；可以重复打印、下载。”；按钮“打印”“下载”；左侧凭条（上方标“← 76 毫米 →”），右侧说明“打印”“下载留底”与“客户电话在凭条、打印出的纸和下载的文件上都只显示前 3 位和后 4 位。”。不能生成时只显示原因、说明（财务“财务账号只能查看寄养单。”；已结束、已作废“在养、待取、代管、待处置的寄养单才能生成交接凭条。”）与“← 返回 {单号}”；单号不存在时“没有找到寄养单 {单号}”“请核对单号。”与“← 返回列表” | `public/receipt.html`；`public/receipt.js`；`src/server/app.mjs:117` |
| 对账单导出拒绝页 | 在浏览器中直接打开 `/api/statements/export` 被拒时 | 拒绝消息、说明与返回链接（见规则 88） | `public/statement-denied.html`；`src/server/statement-api.mjs:35-47` |

页面都要求登录，未登录时转到 `/login?next=…`（`src/server/app.mjs:110-118`、`235-246`）。退出登录时清除记下的列表网址，下次打开列表恢复默认（每页 20 张、进园日从新到旧）（`public/app.js:192-196`）。页面上的日期用 `Intl.DateTimeFormat`（`zh-CN`）显示为“2026年12月2日”“12月10日”（`public/app.js:28-46`）。

## 业务规则

### 登记与单号

1. 新建寄养单要有客户姓名、客户电话（规则见 61）、苗圃代码、下单日期、进园日、约定取回日，至少一盆，每盆盆径（厘米）和日单价（元）都大于 0；不合要求时不保存，一次列出全部问题，客户两项在前（`src/orders.mjs:11-41`；`src/server/input.mjs:27-38`；`public/new.js:127-137`；单位见 `README.md:21`）。`src/orders.mjs` 的内存模块不涉及客户信息（`src/orders.mjs:11-41`）。
2. 日期为 `YYYY-MM-DD`；经网页服务登记时还须是日历上存在的日期（`src/server/input.mjs:82-89`）；`src/orders.mjs` 直接调用时只查格式（`src/orders.mjs:21-26`）。
3. 约定取回日不能早于进园日，可以同一天；下单日期与其他日期之间没有先后限制；进园日可以晚于今天（`src/orders.mjs:28-30`）。
4. 单号由系统在保存时自动给出，页面没有单号输入框，接口不接受指定单号，也没有修改单号的接口：`JY` + 下单日期年份后两位 + 苗圃代码（原样使用，不校验格式）+ 四位流水号，如 `JY26HQ0007`（`src/server/repo.mjs:167-184`；`src/server/api.mjs:433-443`；`src/server/input.mjs:27-38`；`public/new.js:76-81`）。
5. 流水号按“`JY` + 年份两位 + 苗圃代码”分别计数，从 0001 起，每取一次加 1；作废、转苗圃换下、跳过的号都算用掉，不回收；取到的号与某张单的当前单号或原单号相同时跳过取下一个；同时保存的多张单不会拿到同一个号；到 9999 后再取号时不保存，提示“该苗圃 {yyyy} 年的单号已用完（最多 9999 张）”（`src/server/repo.mjs:166-184`；`src/server/api.mjs:95-105`）。
6. 单号在全系统唯一，不区分苗圃；当前单号与转苗圃换下的原单号都算在内（`migrations/001_init.sql:23`；`migrations/002_pause_number_void_move.sql:73`；`src/server/repo.mjs:150-157`）。
7. 正式单号启用前已有的单子单号保持原样（`formal_id` 为 `false`），按原单号查找、打开照常；详情页单号旁标“旧单号”（`migrations/002_pause_number_void_move.sql:5`；`public/order.js:138`）。
8. 盆数、盆径、日单价没有上限，日单价不限小数位数（`src/orders.mjs:31-39`；`src/server/input.mjs:17-25`）。请求体上限 64 KB（`src/server/http.mjs:3`）。
9. 新登记的单子没有出园日（`src/orders.mjs:55`；`src/server/repo.mjs:235-247`）。

### 状态

10. 状态六种：在养、待取、代管、待处置、已结束、已作废，按苗圃所在地的“今天”与今天适用的计费口径自动判断，不需要人修改；列表、标签张数与详情用同一个判断（`src/domain/status.mjs:70-77`；`src/server/api.mjs:392-430`）：
    - 已作废的为已作废（先于其他判断）；
    - 已出园或已续寄的为已结束；
    - 已转待处置的为待处置；
    - 代管起始日起为代管：约定取回日之后（不含当天）不在参展暂停期间的日子满 N 天，下一天为代管起始日；N 按今天适用的口径，原口径 7、第 2 版 5、第 3 版 3；没有暂停时即约定取回日 + 8 天（原口径）、+ 6 天（第 2 版）或 + 4 天（第 3 版）（`src/domain/status.mjs:49-63`；`src/domain/rulebook.mjs:11-13`）；
    - 约定取回日当天起为待取；
    - 其余为在养（包括进园日晚于今天的单子）。
11. 参展暂停不改变状态：暂停期间状态照常按日期变化，约定取回日不顺延（`src/domain/status.mjs:70-87`；`public/order.js:142`）。
12. “今天”按 `AIDH_CONFIG_NURSERY_TIME_ZONE`（缺省 `Asia/Shanghai`）的日历日确定（`src/server/clock.mjs`；`src/server/main.mjs:17`）。

### 参展暂停

13. 只受理在养、待取、代管的单子；待处置、已结束、已作废的不受理，提示原因（`src/domain/rules.mjs:27`、`44-50`）。
14. 登记时填开始日期和回园日期：开始日期不早于进园日；回园日期晚于开始日期；从开始日到回园日首尾两天都算，共不超过 14 天；开始、回园日期与今天没有先后限制，可以提前登记，也可以补登（`src/domain/pauses.mjs:42-50`；`public/pauses.js:73-80`）。
15. 同一张单在同一自然年内未撤销的暂停最多 2 次，跨年的按开始日期所在年份计；与本单未撤销的暂停不能有日子重叠，后一次开始日为前一次回园日的第二天不算重叠（`src/domain/pauses.mjs:51-61`）。
16. 不合规矩时不保存，一次列出全部原因（`src/server/api.mjs:618-628`；`public/pauses.js:46-63`）。
17. 回园日期当天及之前，前台和主管都能修改回园日期或撤销这次暂停，不限于原登记人；第二天起不能再改；已撤销的不能再改；单子已结束或已作废时不能改，待处置时仍能改。开始日期不能改。修改后的暂停同样要合以上规矩（不与自身比较），与原回园日期相同时不保存（`src/domain/pauses.mjs:75-81`；`src/domain/rules.mjs:28-29`；`src/server/api.mjs:631-661`；`public/pauses.js:92-102`）。
18. 修改留痕：记录原回园日期、新回园日期、修改人、日期；撤销的暂停记录保留，标“已撤销”及撤销人、日期，不计入同年次数，也不扣养护日（`src/server/repo.mjs:305-315`；`src/domain/pauses.mjs:11-13`；`public/pauses.js:14-23`）。
19. 暂停期间照常可以记录通知（计入转待处置的通知次数）、转待处置、转苗圃（`src/domain/rules.mjs:20-34`；`src/domain/transfer.mjs`）。
20. 详情页列出全部暂停：日期范围、阶段（未开始、暂停中、已回园、已撤销）、该年第几次、共几天、登记与修改、撤销记录；今天在暂停期间时列表与详情头部显示“参展暂停中 · {回园日}回园”（`public/pauses.js:6-44`；`public/app.js:141-144`；`src/server/api.mjs:114-119`）。
21. 代管起始日、代管养护日与最早可转待处置日都不含暂停日：代管养护日只数不在暂停期间的日子；最早可转待处置日为从代管起始日起第 31 个不在暂停期间的日子。推后时，详情页写明原来的日期与推后天数，列表与详情说明写“（因参展暂停顺延）”“代管第 n 个养护日（暂停日不计）”，代管中今天在暂停期间且还没有代管养护日时写“代管（参展暂停中，暂不计代管养护日）”，转待处置条件说明末尾加“（参展暂停的日子不计，比不暂停时的 {日期} 推后 {n} 天）”（`src/domain/status.mjs:59-68`、`89-98`；`public/app.js:97-116`；`public/order.js:134-148`；`src/domain/transfer.mjs:44-45`）。

### 结算（登记出园）

22. 养护日：进园当天不计，出园当天计；未撤销的参展暂停从开始日到回园日（两头都含）不计养护日（`src/domain/billing.mjs:44-65`）。
23. 大盆：盆径达到结算所用口径的界线（含界线本身）即为大盆，日单价按 1.5 倍；原口径 40 厘米及以上，第 2 版与第 3 版 35 厘米及以上；按精确十进制比较（如 34.9 厘米不是大盆）（`src/domain/billing.mjs:11-18`；`src/domain/rulebook.mjs:11-13`）。
24. 加价：处于代管或待处置的养护日，日单价翻倍，与大盆倍率相乘；每个养护日按当天的状态计价，代管从按结算所用口径算出的（因暂停推后的）代管起始日起，即约定取回日之后第 8 个（原口径）、第 6 个（第 2 版）或第 4 个（第 3 版）非暂停养护日起；暂停期间的日子不收养护费，也不加价（`src/domain/billing.mjs:20-24`、`45`、`76-91`；`src/domain/status.mjs:20`、`59-63`、`79-87`）。
25. 3 天保底：整单（续寄链按全链）扣掉暂停日后的养护日合计不足 3 个时补足到 3 个，补足部分按原价与大盆倍率计，不翻倍；进园当天出园（0 个养护日）同样按 3 个计（`src/domain/billing.mjs:9`、`94-100`）。
26. 取整：逐盆金额不取整，按实际值去掉末尾 0 显示；整单合计只在最后四舍五入到角（分位满 5 进一角），固定一位小数显示（`src/domain/billing.mjs:102-105`；`src/domain/decimal.mjs:61-84`）。节假日没有特殊处理（`src/domain/billing.mjs` 中无日历节假日判断）。
27. 出园日不能早于进园日、不能晚于今天；已转待处置的单子不能早于转待处置日；不能落在未撤销的暂停期间，也不能早于某次未撤销暂停的开始日期，须先撤销该次暂停或修改回园日期（`src/domain/rules.mjs:68-77`；`src/domain/pauses.mjs:66-72`）。在养、待取、代管、待处置的单子都可以登记出园（`src/domain/rules.mjs:20-24`）。每张单（或一条续寄链）可以单独登记出园，也可以与同一客户电话、同一苗圃的其他单按同一个出园日一起结账（见规则 72～78）。
28. 登记出园前可预览结算（不改数据）；确认后单子进入已结束，结算结果（含所用口径）保存为快照，同时记下办理日（当天），不能撤销（`src/server/api.mjs:505-527`；`public/order.js:393-454`）。系统不收款，页面提示按整单合计线下收取；确认后的提示写明“按{口径名称}计算”（`public/order.js:404`、`439-444`）。登记出园对话框的出园日说明写“计费口径按所填的出园日判断：出园日在 2027年9月1日（含）以后按第 3 版口径，2027年3月1日（含）～8月31日按第 2 版口径，更早的按原口径。”；所选出园日适用的口径与今天不同时，预览上方提醒“所选出园日早于 2027年9月1日，整单按第 2 版口径计算”（所选出园日按原口径时为“所选出园日早于 2027年3月1日，整单按原口径计算”），照常可以确认（`public/order.js:399`、`419-422`；`public/app.js:132-139`）。
29. 结算明细显示整单合计、逐盆相加、每盆小计（倍率、原价养护日数、加价养护日数、金额），以及按日期分段的明细（当时状态、天数、是否“加价 ×2”、每盆金额）和保底补足行；暂停期间单独成行，标“参展暂停期间”，写明暂停起止日期（只覆盖一部分时注“（部分）”）、天数，金额为 0；有暂停时显示“已扣参展暂停 n 天”，保底行写“扣掉暂停日后只有 n 个养护日”；计费说明中的大盆界线与代管时点按这份结算的口径写（没有口径记录时按 40 厘米写）；有口径记录时顶部标出计费口径与判断依据（见规则 54～58）（`public/settlement.js:68-79`）。

### 取回通知记录

30. 在养、待取、代管、待处置的单子都可以记录通知；已结束、已作废的不能（`src/domain/rules.mjs:20-23`；`public/order.js:212`、`220`）。
31. 只记日期，默认今天，可补记过去的日期；不早于进园日、不晚于今天；同一天可记多条；只能追加，不能删除或修改；显示记录人姓名（`src/domain/rules.mjs:61-66`；`src/server/app.mjs:36-96`；`public/order.js:210-220`、`369-391`）。
32. 早于约定取回日的通知在详情页标为“早于约定取回日，转待处置时不计”（`src/server/api.mjs:309`；`public/order.js:216`）。

### 转待处置

33. 只有主管能操作；下列条件全部满足才转，转入日期为当天，记录操作人（`src/server/api.mjs:529-543`；`src/domain/transfer.mjs:21-91`）：
    - 当前状态为代管；
    - 今天是第 31 个代管养护日或之后（代管起始日按今天适用的口径；代管养护日不含暂停日，从代管起始日数起，分界日以前的非暂停日也计入；没有暂停时即约定取回日 + 38 天（原口径）、+ 36 天（第 2 版）或 + 34 天（第 3 版）起）（`src/domain/status.mjs:54-68`、`89-98`；`src/domain/transfer.mjs:34-45`）；
    - 日期在约定取回日当天及之后的通知至少 2 次；
    - 这些通知中最早与最晚两次相差不少于 5 天。
34. 不满足时不转，单子保持原状态，逐项说明还差什么：代管养护日还差几天及最早可转日期、还差几次通知（并列出不计的早期通知）、两次通知相隔还差几天（`src/domain/transfer.mjs:34-91`；`public/order.js:619-624`）。
35. 转入后不能退回；只需确认，不填原因（`public/order.js:636-641`；`src/server/app.mjs:36-96` 无撤销接口）。

### 续寄

36. 待取、代管、待处置的单子可以续寄；填续寄日、新的约定取回日；续寄单号由系统给，规则同新建，苗圃同原单、年份取续寄日（`src/domain/rules.mjs:25`；`src/server/input.mjs:146-155`；`src/server/api.mjs:546-566`；`public/order.js:457-482`）。
37. 续寄日默认今天，不早于原单约定取回日、不晚于今天，已转待处置的不早于转待处置日，不能落在未撤销的暂停期间或早于某次未撤销暂停的开始日期；新的约定取回日不早于续寄日，可以同一天（`src/domain/rules.mjs:80-94`；`public/order.js:458-467`）。
38. 续寄单：苗圃同原单，下单日期与进园日取续寄日，盆栽（盆径、日单价、序号）复制原单，暂停记录不复制；客户姓名、电话复制原单此刻的值，原单有客户信息时给续寄单记一条“续寄时沿用原单”（办理人为办理续寄的账号），原单没有时续寄单也没有。原单记录续寄到哪张单、续寄日与办理人，进入已结束（`src/server/api.mjs:546-566`）。
39. 续寄单按自己的约定取回日重新判断在养、待取、代管；转待处置只看续寄单自己的代管日和通知（`src/domain/status.mjs:70-77`；`src/server/api.mjs:531-533`）。
40. 续寄时不收费；从链尾出园时整条续寄链合并结算：各段分别按当时状态计价、各自扣掉本单的暂停日（原单养护日截止到续寄日，含当天），续寄前已发生的加价照收，3 天保底按全链扣掉暂停日后的养护日判断，整单只取整一次；整条链按同一版口径（按链尾出园日判断）计算各段的大盆与代管起始日；明细每段写明本单的参展暂停（`src/domain/billing.mjs:26-126`；`src/server/api.mjs:346-351`；`public/settlement.js:15-21`）。原单详情显示续寄到哪张单，链尾出园后显示在哪张单合并结算（`src/server/api.mjs:321`、`338`；`public/order.js:192-197`）。

### 作废

41. 只有主管能作废；在养、待取、代管、待处置的单子可以作废，已结束（已出园或已续寄）的不能；必须填原因，去掉首尾空白后 1～200 字，自由填写；作废日期为办理当天，不能补填；记录操作人（`src/domain/rules.mjs:30`、`36-59`；`src/server/api.mjs:689-702`；`migrations/002_pause_number_void_move.sql:12-14`；`public/order.js:516-530`）。
42. 作废后不能恢复，也不能再记录通知、登记或修改暂停、登记出园、续寄、转苗圃、转待处置，接口拒绝并提示“该单已作废，不能{操作}”（`src/domain/rules.mjs:20-50`；`src/domain/pauses.mjs:77`；`src/server/app.mjs:36-96` 无撤销作废接口）。
43. 已作废的单子在列表“全部”和按单号查找中照常显示，状态“已作废”，说明栏“{日期}由{姓名}作废”；“已作废”标签只筛出作废的单子；其他状态标签的张数不计入它；详情页显示作废日期、操作人与原因，结算一节写“已作废的单子不结算”（`src/server/repo.mjs:24-25`、`386-403`；`public/app.js:99`；`public/order.js:108-114`、`189-191`）。
44. 作废的单号留在这张单上，不再分配给其他单子（`src/server/repo.mjs:150-157`、`171-184`）。
45. 续寄单作废时，在同一事务里给原单按续寄日出园结算并保存：出园日记为续寄日，办理人记为作废的主管；结算为从续寄链第一张到原单的合并结算（含各单的参展暂停，3 天保底按全链判断；口径按续寄日判断）；原单保留续寄关系。作废对话框先显示这份结算的预览，预览出来之前不能确认；原单详情显示结算明细并注明“续寄单作废，按续寄日出园结算”，状态说明为“续寄单 {单号} 已作废，按续寄日 {日期} 出园结算”；按整单合计线下收取（`src/server/api.mjs:665-702`；`public/order.js:149-150`、`176-184`、`532-542`；`public/app.js:113`）。

### 转苗圃

46. 前台和主管都能办；在养、待取、代管、待处置的单子可以转（暂停期间也可以），已结束、已作废的不能；只选转入苗圃并确认，不填原因；转入苗圃须是系统里已有寄养单（含已作废）上出现过的苗圃代码，且不能是当前苗圃（`src/domain/rules.mjs:31`；`src/server/api.mjs:705-739`；`src/server/repo.mjs:341-344`；`public/order.js:565-578`）。
47. 正式单号的单子在转入苗圃按正式编号规则给新单号：年份仍取这张单的下单日期，接着转入苗圃该年份的流水往下编；原单号停用、不再分配，按先后记在单上；同一张单可以多次转，每转一次换一个新号，转回原苗圃也给新号（`src/server/api.mjs:733-735`；`src/server/repo.mjs:147-148`、`329-339`）。
48. 正式单号启用前的旧单转苗圃后单号不变，只改苗圃（`src/server/api.mjs:733`；`public/order.js:570-571`）。
49. 转苗圃不结算：下单日期、进园日、约定取回日、盆栽、通知、暂停、转待处置、续寄关系、客户姓名与电话及客户信息记录都不变（客户信息记录随单号级联改号，按电话仍能查到，显示新单号），出园时连续计费；续寄链显示各单现在的单号（`src/server/repo.mjs:328-331`；`migrations/002_pause_number_void_move.sql:21-28`、`34`、`62`；`migrations/003_customer.sql:16`）。
50. 转苗圃对话框选好苗圃后显示转后单号（按确认时为准）或“单号不变”；转后详情页显示转苗圃记录（日期、苗圃变化、单号变化或“单号不变（旧单）”、操作人），基本信息显示原苗圃与原单号（`public/order.js:138-153`、`241-247`、`580-597`）。
51. 按原单号能找到并打开转过苗圃的单子：列表查找同时匹配原单号，只因原单号查到时标“按原单号找到”；用原单号打开详情时提示该号已停用及现在的单号（`src/server/repo.mjs:73-82`、`348-349`；`public/orders.js:228-229`；`public/order.js:22-24`、`59-62`）。

### 列表

52. 默认显示全部状态（含已结束、已作废），按进园日从新到旧排列（进园日相同的按登记先后倒序），每页 20 张；可切换为进园日从旧到新（跨页的顺序随之改变）；每页条数可选 20、50、100；可按状态、客户电话（见规则 62）、苗圃（精确匹配）、单号（当前单号或原单号包含，区分大小写）筛选，几项条件同时满足才列出；各状态标签上的张数按电话、苗圃、单号条件统计；改变查询条件、每页条数或排序后回到第 1 页；翻页时查询条件、每页条数与排序不变；筛选条件不合要求时不显示列表，提示是哪个条件、什么原因（`src/server/repo.mjs:7-16`、`348-435`；`src/server/api.mjs:35-69`；`public/orders.js:21-34`、`176`、`249`、`277-280`、`290`）。每页条数与排序记在网址里，不记到账号上；从列表打开详情再点“← 返回列表”回到原来的查询条件、页码、每页条数和排序；退出登录后再打开列表恢复默认（`public/orders.js:21-34`、`53`；`public/app.js:192-196`、`254-260`；`public/order.js:86`）。
53. 列表“说明”栏：已作废显示何日由谁作废；在养显示进园日或离约定取回日还有几天；待取显示待取第几天及代管起始日（因暂停推后时注明顺延）；代管显示代管第几天（按今天适用的口径的代管起始日数起；第 31 天起注明“天数已够转待处置”；有暂停时按“第 n 个养护日（暂停日不计）”）；待处置显示何日由谁转入；已结束显示何日出园、续寄到哪张单，或续寄单已作废、按续寄日出园结算（`public/app.js:97-116`；`src/server/api.mjs:121-144`）。

### 计费口径

54. 计费与代管有三版口径，按判断日（苗圃所在地日历日）取用（`src/domain/rulebook.mjs:7-21`）：

    | 口径（页面名称） | 判断日 | 大盆界线 | 代管起始 |
    | --- | --- | --- | --- |
    | 原口径（2027年3月1日前） | 早于 2027-03-01 | 40 厘米及以上 | 约定取回日之后第 8 个非暂停养护日 |
    | 第 2 版口径（2027年3月1日起） | 2027-03-01（含）～2027-08-31 | 35 厘米及以上 | 第 6 个非暂停养护日 |
    | 第 3 版口径（2027年9月1日起） | 2027-09-01（含）以后 | 35 厘米及以上 | 第 4 个非暂停养护日 |

    各版只有这两项不同，大盆倍率 1.5、代管与待处置翻倍、第 31 个代管养护日起可转待处置、通知条件、3 天保底、取整与参展暂停规矩各版相同。分界日写在代码里，页面与配置都没有选择或切换口径的地方（`src/domain/rulebook.mjs:1-21`；`src/domain/status.mjs:22`；`src/domain/billing.mjs:9`）。三版的代管时点依次提前，同一张单在分界日前后按今天判断时，状态不会从代管变回待取或在养（`src/domain/rulebook.mjs:11-13`；`src/domain/status.mjs:70-77`）。
55. 按“今天”判断口径的地方：状态（列表、标签张数与详情）、待取与代管起始日、代管第几个养护日、最早可转待处置日、列表与详情的说明文字、转待处置条件，以及还没有自己结算的单子的盆栽一节和新建页的大盆提示（`src/domain/status.mjs:70-98`；`src/domain/transfer.mjs:34-45`；`src/server/api.mjs:121-144`、`267-279`、`379-388`；`public/new.js:41-51`）。
56. 按结算的出园日判断口径，整张单（包括所用口径分界日以前的养护日，如出园日在 2027-09-01（含）以后时 9 月 1 日以前的养护日）用同一版；一起结账各单同样按所填出园日：出园预览与登记出园按所填的出园日（补登过去的出园日时按所填日期，不按办理日）；续寄链合并结算按链尾的出园日，整条链同一口径；续寄单作废后给原单的结算及作废前的预览按续寄日（`src/domain/billing.mjs:28-32`、`121-124`；`src/server/api.mjs:505-527`、`665-702`）。
57. 已保存的结算不重算，金额与口径版本按快照原样显示（存为第 2 版的结算显示现在的名称“第 2 版口径（2027年3月1日起）”）；库中没有口径记录的结算快照（口径记录出现之前保存的）一律显示为原口径，判断依据后注明“本次调整上线前已结算，金额不变”。已转待处置的单子保持待处置，不因口径不同退回（`src/server/api.mjs:186-200`；`src/domain/rulebook.mjs:12`；`public/app.js:123-131`；`src/domain/status.mjs:73`）。
58. 结算明细（出园预览、已出园单子的结算明细、作废续寄单时的原单结算预览、原单详情中的结算）顶部写明“计费口径”及口径名称“原口径（2027年3月1日前）”“第 2 版口径（2027年3月1日起）”或“第 3 版口径（2027年9月1日起）”，旁边写判断依据：普通出园“按出园日 {日期} 判断”；续寄链合并结算“按链尾出园日 {日期} 判断，整条续寄链同一口径”；续寄单作废“按续寄日 {日期} 判断”。一起结账预览顶部另写一次口径与判断依据，后接“，这次各单相同”（`public/settlement.js:68-75`；`public/app.js:118-139`；`src/domain/rulebook.mjs:11-13`；`public/together.js:161-163`）。
59. 详情页盆栽一节：本单已出园结算时，大盆标记与每日金额按这张单结算时的口径显示（口径记录出现之前的结算按原口径）；还没出园、已续寄未自己结算、已作废的单子按今天适用的口径显示；下方注明所用口径（`src/server/api.mjs:270-276`；`public/order.js:160-174`）。
60. 提前提示，都不改变状态与金额：
    - 今天早于 2027-03-01 时：新建页盆径 35～40 厘米（不含 40）的盆提示“2027年3月1日（含）以后出园按大盆计”，表上方注明 3 月 1 日起的界线；详情页对在养、待取、代管、待处置且还没自己结算的单子的这类盆同样提示；对在养、待取、代管的单子在基本信息中提示按第 2 版的代管起始日与最早可转待处置日（含参展暂停推后）。今天在 2027-03-01（含）以后不再显示这些提示（`src/server/api.mjs:202`、`276-279`；`public/new.js:41-51`、`97-99`；`public/order.js:154-156`、`170-171`）。
    - 今天早于 2027-09-01 时：对在养、待取、代管的单子在详情页基本信息中提示 2027年9月1日（含）以后出园按第 3 版的代管起始日与最早可转待处置日（扣除参展暂停，推后时注明推后天数），并写明现在的状态与金额仍按今天的口径；按第 3 版的代管起始日早于 9 月 1 日时另写“9月1日起这张单即显示为代管”及到 9 月 1 日为代管第几个养护日（为 0 时写 9 月 1 日在参展暂停中，暂不计代管养护日）。待处置、已结束、已作废的单子不显示；今天在 2027-09-01（含）以后不再显示。今天早于 2027-03-01 时与上一条的提示同时显示。新建页不显示第 3 版的提前提示，大盆界线在第 2 版与第 3 版之间不变（`src/server/api.mjs:239-253`、`281`；`public/order.js:33-48`、`157-158`；`public/new.js:41-51`；`src/domain/rulebook.mjs:12-13`）。

### 客户信息

61. 客户姓名去掉首尾空白后 1～50 个字（按 Unicode 码点计）；客户电话去掉首尾空白及中间的空格、短横线后须为 1 开头的 11 位数字（可直接粘贴“138-1234-5678”“138 1234 5678”）；保存的是去掉空白后的姓名与连写的 11 位电话。不合要求时不保存，提示是哪一项、什么原因（见“客户姓名与客户电话的校验”）。新建与补填、修改用同一套规则（`src/domain/customer.mjs:7-44`；`src/server/input.mjs:27-43`；`migrations/003_customer.sql:8-11`）。
62. 列表的客户电话查询框只接受 4 位数字（按客户电话末 4 位查）或 11 位数字（按完整号码查），同样先去掉空格和短横线；一位客户有几张单的都列出；输入其他内容时不查询，查询框标红并提示“客户电话：请输入完整的 11 位手机号，或手机号后四位。没有查询，列表暂不显示。”（`src/domain/customer.mjs:46-53`；`src/server/repo.mjs:348-360`；`public/app.js:241-247`；`public/orders.js:110-113`、`163-176`）。
63. 没有客户信息的单子按任何电话都查不到；列表的客户姓名、客户电话两列显示灰色“未登记”；详情页显示“这张单还没有客户信息，按电话查不到”与“补填客户信息”。正式上线客户信息之前已有的单子都没有客户信息（`src/server/repo.mjs:348-351`；`public/orders.js:208-209`、`234`；`public/order.js:281-283`；`migrations/003_customer.sql:1-2`）。
64. 前台和主管都能在详情页补填或修改客户姓名、电话（财务不能）；所有状态的单子都可以（含已结束、已作废）；只改这一张单，不连带修改续寄链上的其他单；不影响状态、日期、金额与结算。姓名和电话都与原来相同时不保存，提示“客户信息没有改动”，也不记录（`src/server/api.mjs:569-585`；`public/order.js:293-350`）。
65. 客户信息记录：新建时记“新建时登记”，续寄单记“续寄时沿用原单”，没有客户信息的单子第一次填写记“补填”，之后记“修改”；每条记办理人与日期（当天），在详情页按时间从新到旧列出，不记也不显示修改前后的姓名与电话（`src/server/api.mjs:439`、`561-562`、`578-581`；`src/server/repo.mjs:276-292`；`migrations/003_customer.sql:13-22`；`public/app.js:250-252`）。
66. 列表、详情等页面上客户电话按“3-4-4”分段显示完整号码（如 138 1234 5678），不隐藏（`public/app.js:249`；`public/orders.js:208-216`；`public/order.js:280`）；交接凭条页、打印出的凭条与下载的凭条文件只显示脱敏号码（见规则 92）。

### 寄养单清单导出

67. 只有主管能导出寄养单清单：列表页头有“导出 Excel”；前台和财务没有这个按钮，直接请求导出接口被拒绝，在浏览器中直接打开导出地址显示“只有主管能导出寄养单清单”与“← 返回列表”，不生成文件（`public/orders.js:126-133`；`src/server/app.mjs:45`、`207-219`；`public/export-denied.html`）。
68. 导出的是点“导出 Excel”那一刻列表的全部查询结果（客户电话、状态、苗圃、单号条件与排序），不只是当前页；不弹确认，不设条数上限；已作废的单子在结果里的照常导出；文件中单子的顺序与列表排序一致。当前条件下共 0 张时按钮不可用，旁边注明“没有可导出的寄养单”（`public/orders.js:126-133`、`340-351`；`src/server/api.mjs:593-596`；`src/server/repo.mjs:437-453`）。
69. 导出期间列表上方显示“正在导出 N 张寄养单……”、已完成的百分比、所导出的条件与进度条，“导出 Excel”按钮暂不可用（显示“导出中……”）；列表照常可以查询、翻页、点击；完成后显示“导出完成：{文件名}，共 N 张寄养单”与“下载”“关闭”；失败时显示“导出没有完成，可以重新导出。”（`public/orders.js:126-131`、`340-417`）。
70. 导出进行中离开列表页：点页面里的链接或“退出”时先弹“导出还没完成”（“正在导出 N 张寄养单，离开列表页后导出会中断，需要回来重新导出。”，可“留在本页”或“离开”，离开则中断导出）；浏览器自身的刷新、关闭标签、地址栏跳转或后退时弹浏览器自带的离开确认（`public/orders.js:419-469`；`public/app.js:189`）。
71. 导出文件为 Excel 能直接打开的 `.xlsx`，文件名“寄养单清单-{今天}.xlsx”（日期为苗圃所在地的今天）；一个工作表“寄养单”，列依次为单号、客户姓名、客户电话、苗圃、进园日、约定取回日、盆数；单号、苗圃为当前值，日期写成 `YYYY-MM-DD`，盆数为数字；客户电话只显示前 3 位和后 4 位，中间为 `****`（如 138****1234），同一张单在页面上照常显示完整号码；没有客户信息的单子客户姓名、客户电话两格为空（`src/server/api.mjs:589-613`；`src/domain/customer.mjs:55-59`；`src/server/xlsx.mjs:1-3`）。

### 几张单一起结账

72. 前台和主管都能办，财务不能（没有入口，接口拒绝）。能登记出园的单子在详情页“登记出园”旁和结算一节有“一起结账”，进入一起结账页（`public/order.js:77`、`98`、`204-206`；`public/together.js:17-22`；`src/server/app.mjs:83-86`）。
73. 只限客户电话相同、在同一个苗圃、按所填出园日都能登记出园的单子，按同一个出园日一起结账；至少选 2 张，不设上限；同一张单不能选两次（用原单号和现在的单号选同一张也不行）。不能一起结的单子写明原因，按顺序取第一条：没有客户信息（“这张单没有客户信息，不能一起结账；补填客户信息后可以”）、客户电话不同、苗圃不同、已作废、已结束、按所填出园日不能登记出园（登记出园的日期规则，见规则 27）。从没有客户信息的单子进入时只列出它自己，不能一起结账，页面提示单独登记出园（`src/domain/joint.mjs:10-24`；`src/server/joint-api.mjs:37-48`、`78-90`；`public/together.js:50-53`）。
74. 进入后自动列出这张单和同一客户电话、同一苗圃、还没结束（没有作废、出园、续寄）的其他单子（按单号），进入的单默认勾选；能一起结的可以勾选，不能的灰掉并写原因；也可以输入单号添加（含原单号），查不到时提示“没有单号为 {单号} 的寄养单。”，已在列表里时提示“{单号} 已经在上面的列表里了。”，不能一起结时提示原因；出园日默认今天，不能晚于今天，可以补登过去的日子，改出园日后各单重新检查（`src/server/joint-api.mjs:70-95`；`src/server/repo.mjs:564-572`；`public/together.js:24-87`、`123-126`）。
75. 计费不变：每张单（续寄链按整条链）仍按现有登记出园各自结算、各自取整、各自保存结算；口径按所填出园日判断；这次一起结账的合计等于各单整单合计之和，不另行取整（`src/server/joint-api.mjs:131-172`；`public/together.js:170-173`）。
76. 先预览再确认：预览逐张列出单号、养护日（原价 / 加价）、整单合计（可展开结算明细）和这次的合计，注明“各单各自结算、各自取整，合计为各单整单合计之和；确认后这 n 张单都进入“已结束”，不能撤销。系统不收款，请按合计线下收取。”；预览不改数据。确认时重新检查全部单子，任一张不满足整次不办，提示“选中的单子里有 n 张在{日期}不能一起结账”并逐张列出原因。确认后这几张单都进入已结束，页面显示“已一起结账 {编号}：n 张单，合计 ¥…”、出园日、办理人与“系统不收款，请按合计线下收取。”，列出各单与合计（`src/server/joint-api.mjs:104-172`；`public/together.js:144-206`）。
77. 每次一起结账有一个编号：“HJ”+ 出园日年份两位 + 苗圃代码 + 至少三位流水（如 `HJ26QS003`，超过 999 按实际位数），按“HJ + 年份两位 + 苗圃代码”分别计数，不占寄养单单号；对账单、导出文件、各单详情页都用这个编号（`src/domain/joint.mjs:27-28`；`src/server/repo.mjs:543-555`）。
78. 一起结账确认后不能撤销，与单独登记出园一样；各单详情页都有自己的结算明细，另有“一起结账 {编号}”一节写明出园日、办理人、这次一起结的各单与合计（`src/server/app.mjs:36-96` 无撤销接口；`public/order.js:256-268`）。

### 对账单

79. 财务能查看、导出任何苗圃的对账单；主管只能查看、导出账号配置里所属苗圃的对账单；前台和没有设置所属苗圃的主管看不到对账单。顶部导航“对账单”只对财务和主管显示（`src/server/statement-api.mjs:24-33`；`public/app.js:182-185`）。
80. 对账单按苗圃和月份出：财务默认按苗圃代码排序的第一个苗圃，可切换到任何苗圃；主管的苗圃固定为所属苗圃；月份默认上个月（上个月早于系统里最早有结算的月份时为本月），可选从系统里最早有结算的月份到本月，以后的月份不能选；看本月时注明“本月还没结束，之后出园的单子会继续加进来。”。地址里的苗圃不是已有苗圃、月份格式不对或不在可选范围时不显示对账单，提示是哪一项、什么原因（`src/server/statement-api.mjs:99-116`；`public/statement.js:50-79`、`247-253`）。
81. 列入应收的是这个苗圃里出园日在这个月的已结算寄养单，每份结算一行：续寄链在链尾出园时整条链合并结算，只在链尾单号下记一行，说明栏写“续寄链 {单号} → {单号}，整条链合并结算一次”；续寄单作废后原单按续寄日结算的，按续寄日归月，说明栏写“续寄单 {单号} 已作废，按续寄日 {日期}出园结算”。补登过去的出园日时，这张单算进出园日所在的那个月；还没结算、已作废的单子不在应收行里。苗圃按单子现在的苗圃（已结束的单子不能再转苗圃）。对账单每次打开或导出时按当时的数据生成，不另存，页面注明“按 {日期} 的数据生成；之后补登过去的出园日，这个月的对账单会跟着变。”（`src/server/repo.mjs:456-477`；`src/domain/statement.mjs:90-119`；`public/statement.js:79`）。
82. 每张单的应收取这张单已保存的结算整单合计，不重算（等于详情页结算明细里的整单合计）。应收拆成：普通养护费（各盆原价 × 养护日数，含加价的日子）、大盆多出（大盆每个养护日多出的 0.5 倍原价）、代管和待处置加价（加价的日子在含大盆倍率的日单价上再加的一倍）、保底补足（补足天数 × 原价 × 大盆倍率，不翻倍）、取整（应收 − 前四项之和），另列参展暂停扣掉的天数；各项相加正好等于应收；没有的项显示 0；保存得早、没有暂停天数的结算按 0 天显示。拆分各项按实际值显示、不取整（去掉末尾的 0）；取整带正负号（如 +0.025、−0.04）；应收固定一位小数（`src/domain/statement.mjs:13-46`；`public/app.js:52-57`；`public/statement.js:109-120`、`221-222`）。
83. 表底合计行给出每一列的合计（普通养护费、大盆多出、加价、保底补足、取整、应收、暂停天数），应收合计等于各行应收之和（`src/domain/statement.mjs:187-191`；`public/statement.js:199-202`）。
84. 单子按单号排列：正式单号按单号前缀（JY + 年份两位 + 苗圃代码）分组，每组一个小标题（号段、结算几张、断号几个（其中作废几个）或“单号连续，没有断号”），组内按流水号从小到大；正式单号启用前的旧单号在最后单独一组，按单号文字顺序排列，不参与断号判断，照常计入合计。页面上方汇总应收合计、张数（其中旧单号几张）、断号个数（其中作废几个）、一起结账次数（共几张单）（`src/domain/statement.mjs:57-71`、`155-206`、`210-217`；`public/statement.js:74-78`、`186-191`）。
85. 断号：同一前缀下本月最小号与最大号之间、没有出现在本月应收行里的每个号，按单号插在行间，整行灰底标“断号”，写明这个号现在的情况：已作废的再标红色“作废”，写“{日期} {主管}作废”（续寄单另写“这是 {原单号} 的续寄单，原单按续寄日结算”，原因在详情页看）；在其他月份结算的写“在 {年月}结算（出园日 {日期}）”；续寄后并入链上之后结算的单写“续寄后并入 {单号} 结算”（不在本月时另写月份）；已续寄、整条链还没结算的写“已续寄到 {链尾单号}，整条续寄链还没结算”；还没结算的写“还没结算 · 当前状态：{状态}”；转苗圃换下的号写“转苗圃，已换成新号 {新单号}（{新苗圃}）”；号已用掉但没有单子写“号已用掉，没有对应的寄养单”。有单子的断号可点开详情。最小号与最大号之间没有缺号时没有断号。页面上连续 3 个及以上在同一个其他月份结算的断号合成一行“{起号}～{止号}”“共 n 个号，都在 {年月}结算”，可逐个展开；作废、还没结算等其他断号始终单独成行（`src/domain/statement.mjs:75-87`、`124-148`、`230-248`；`public/statement.js:122-184`）。
86. 一起结账的单子在一起结账一列显示编号（同一编号的是同一次结的账，点一下突出同一编号的行），说明栏写“与 {其他单号} 一起结账，n 张合计 ¥…”；单独结账的单子没有编号。登记出园的办理日不在出园日所在月份时（补登），说明栏标“补登 · {办理日}办理”；续寄单作废后的原单按作废日判断；没有办理日的结算（库中办理日一列出现之前保存的）不标（`src/domain/statement.mjs:95-117`、`220-228`；`public/statement.js:90-115`）。
87. 某个苗圃某个月没有出园日在这个月的结算单子时，显示“{苗圃} 苗圃 {年月}没有出园日在这个月的结算寄养单”和应收合计 ¥0.0；照常可以导出，文件里只有表头和合计 0.0。系统里还没有任何寄养单时，财务看到“系统里还没有寄养单”（`public/statement.js:225-229`；`src/server/statement-api.mjs:117-123`、`153-175`）。
88. 无权查看时：前台打开对账单页或在浏览器中直接打开导出地址显示“只有财务和主管能查看对账单”（“对账单由财务和主管查看，前台账号没有这个入口。”）；主管打开或导出其他苗圃显示“你只能查看所属苗圃 {代码} 的对账单”（“其他苗圃的单子和金额不显示。”）并给出“查看 {代码} 的对账单”的链接；没有设置所属苗圃的主管显示“你的账号还没有设置所属苗圃，暂时看不到对账单”（“请联系管理员在账号配置里为你设置所属苗圃。”）；都拿不到其中的单子和金额（`src/server/statement-api.mjs:15-47`；`public/statement.js:11-26`；`public/statement-denied.html`）。
89. 导出：点“导出 Excel”直接下载，不弹确认；文件为 Excel 能直接打开的 `.xlsx`，文件名“对账单-{苗圃}-{yyyy}年{m}月.xlsx”；一个工作表“对账单”，前 3 行写苗圃、月份（按出园日）、生成时间，接着是表头（单号、出园日、一起结账、普通养护费、大盆多出、代管和待处置加价、保底补足、取整、应收、参展暂停扣掉的天数、断号、说明），按屏幕的顺序写组标题行、应收行、断号行（不合并，逐个号一行，标“断号”或“断号·作废”并写说明），最后一行合计；金额写成数字格（可以直接求和），应收显示一位小数，取整带正负号；说明栏的写法与页面相同。导出的数字与屏幕上同一张对账单一致。文件里没有客户姓名、电话（`src/server/statement-api.mjs:143-198`；`src/server/xlsx.mjs:34-65`；`public/statement.js:72`）。

### 交接凭条

90. 前台和主管能在寄养单详情页生成交接凭条：页头“生成交接凭条”在当前标签页打开凭条页 `/orders/{单号}/receipt`，凭条页上可以“打印”“下载”。财务没有入口，直接打开凭条页显示“只有前台和主管能生成交接凭条”，直接打开下载地址转回凭条页，拿不到凭条（`public/order.js:78-101`；`src/domain/receipt.mjs:7-14`；`src/server/app.mjs:171-181`；`public/receipt.js:46-52`）。
91. 只有在养、待取、代管、待处置的单子能生成；已结束（已出园或已续寄）、已作废的单子详情页按钮灰掉并写明“已结束的寄养单不能生成交接凭条”或“已作废的寄养单不能生成交接凭条”；直接打开这类单子的凭条页或下载地址，只显示原因“这张寄养单已结束（已出园），不能生成交接凭条”“这张寄养单已结束（已续寄），不能生成交接凭条”或“这张寄养单已作废，不能生成交接凭条”与“← 返回 {单号}”，不出现凭条内容、不下载文件。有出园日的写“已出园”（包括续寄单作废后按续寄日出园结算的原单），没有出园日的写“已续寄”。能否生成按打开或下载那一刻的状态判断（`src/domain/rules.mjs:33`；`src/domain/receipt.mjs:13-28`；`src/server/receipt-api.mjs:17-29`；`public/receipt.js:46-52`）。
92. 凭条标题“寄养交接单”，分上下两部分，中间印虚线与“✂ 沿虚线撕开 · 上联苗圃留存，下联交客户”，连续印在同一张纸上：上半部分“留存联 · 苗圃留存”印单号、盆数与逐盆盆径；下半部分“客户联”最上方印单号与加框的约定取回日，其后苗圃、客户姓名、客户电话、进园日、盆数、盆径，最下方开凭条日期（当天）与办理人（当前登录账号的姓名）。盆径按序号逐盆列出“1号 42”，单位厘米写一次，每行 4 盆，盆多时全部列出，上下两部分相同。客户电话只显示前 3 位和后 4 位，中间为 `****`（如 138****1234），屏幕、打印与下载文件都一样，完整号码不发到浏览器。没有客户信息的单子客户姓名、客户电话写“未登记”。日期写成“2026年12月2日”。客户联上没有其他说明文字（`public/receipt.js:7-26`；`src/domain/receipt.mjs:35-48`；`src/domain/customer.mjs:56-59`；`public/receipt.css:18-19`；`public/app.js:28-46`；`src/domain/dates.mjs:53`）。
93. 打印：点“打印”打开浏览器的打印对话框，只打印凭条（顶部栏、返回链接、页头、按钮与右侧说明都不打印）；纸张按 76 毫米宽、页边距 3 毫米排版，凭条宽 70 毫米（`public/receipt.css:3-4`、`24-32`；`public/receipt.js:63-72`）。
94. 下载：点“下载”得到文件“{现在的单号}_hx.html”（如 `JY26QS0001_hx.html`），用浏览器打开即显示与屏幕上相同的凭条（同一结构、同一份样式），文件里没有脚本与外部引用（`src/domain/receipt.mjs:30-32`；`src/server/receipt-api.mjs:52-115`）。
95. 用原单号打开时凭条按现在的单号生成，下载的文件名也用现在的单号，凭条页提示原单号已停用（`src/server/receipt-api.mjs:34-49`；`public/receipt.js:58-62`）。
96. 凭条每次按寄养单当时的数据生成，系统不另存，不记录生成或打印历史；同一张单可以重复生成、打印、下载，不限次数；生成、打印、下载都不改变寄养单的状态、日期、盆栽、金额与客户信息（`src/server/receipt-api.mjs:17-29`；`public/receipt.js:66`）。
