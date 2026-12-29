# 系统现状

本文件按分支上的代码记录盆栽寄养系统 `plant-boarding` 的整体状态，分技术层和产品层；每条结论给出仓库相对路径（需要时带行号）。说明文档与代码不一致时以代码为准，并写出两处出处。

# 一、技术层

## 模块结构

| 位置 | 职责 |
| --- | --- |
| `src/orders.mjs` | 寄养单登记规则与内存存储：`createStore`、`orderProblems`（按登记规则列出全部问题）、`createOrder`、`findOrder`、`listOrders` |
| `src/domain/rulebook.mjs` | 计费与代管的两版口径（原口径、新口径）常量表与分界日；按日期取口径 `ruleFor`、按版本取口径 `ruleByVersion`、接口用的口径视图 `ruleView`、口径必填检查 `requireRule` |
| `src/domain/status.mjs` | 寄养单状态（含已作废）与关键日期（待取起始、代管起始、最早可转待处置日，均扣除参展暂停日），按“今天”与今天适用的口径计算；日期函数要求显式传入口径；某一养护日的计价状态 |
| `src/domain/pauses.mjs` | 参展暂停的规矩（单次天数、同年次数、重叠、不早于进园日）、出园日与续寄日和暂停的关系、能否修改或撤销、暂停所处阶段 |
| `src/domain/billing.mjs` | 养护费结算：续寄链合并结算、大盆倍率、参展暂停期间不计、3 天保底、加价、整单取整；大盆界线与代管起始按出园日适用的口径，结果带口径记录 |
| `src/domain/transfer.mjs` | 转待处置的四项条件判断与差距说明 |
| `src/domain/rules.mjs` | 各操作（记录通知、登记出园、续寄、转待处置、登记/修改/撤销参展暂停、作废、转苗圃）的前提状态与日期规则；作废原因规则；详情页可办操作 |
| `src/domain/customer.mjs` | 寄养单客户信息：电话规范化 `normalizePhone`（去掉首尾空白及中间的空白与短横线）、姓名与电话校验 `customerProblems`（新建与补填、修改共用）、电话查询条件 `phoneQuery`（4 位按末 4 位、11 位按完整号码）、导出用的手机号脱敏 `maskPhone`、补填/修改时判断有无改动 `sameCustomer` |
| `src/domain/dates.mjs` | `YYYY-MM-DD` 日期计算、日历有效性、按时区取“今天”、中文日期与日期范围显示 |
| `src/domain/decimal.mjs` | 精确十进制运算（BigInt）、金额文字格式、四舍五入到角 |
| `src/server/main.mjs` | 服务入口：读环境变量、执行迁移、同步配置账号、监听端口 |
| `src/server/app.mjs` | HTTP 应用 `createApp`：接口与页面路由、只在测试环境注册的造数路由、登录检查、路由级角色检查（导出）、查询参数检查、JSON 与原样字节（导出文件）响应、静态文件 |
| `src/server/api.mjs` | 各接口的处理函数与响应视图（列表摘要、详情、客户信息与其记录、暂停、转苗圃记录、作废）；列表与导出的查询参数声明；客户信息的补填与修改；导出 xlsx；口径视图（今天的口径、新口径提前提示、盆栽一节的口径、结算的口径） |
| `src/server/input.mjs` | 请求体的类型与形状检查（含新建时与补填、修改时的客户姓名、电话），再交给登记规则与领域规则 |
| `src/server/repo.mjs` | 寄养单（含客户姓名、电话）、客户信息记录、盆栽、通知、出园、转待处置、续寄、参展暂停、作废、转苗圃的 SQL；正式单号取号；按当前单号或原单号找单；可选的每页条数与排序；列表与导出：取出进行中的单子供领域函数判断状态，再按判断结果筛选、计数与分页（导出不分页） |
| `src/server/xlsx.mjs` | 最小的 xlsx 写出 `writeXlsx`：一个工作表、文字格为内联文字、表头加粗并冻结首行、按内容估算列宽，工作表每 1000 行让出一次事件循环，用 `node:zlib` 压缩打包成 zip；`crc32`、`xmlText` 供测试读取与转义 |
| `src/server/db.mjs` | 数据库连接池、迁移执行、事务、只读快照事务（列表用） |
| `src/server/auth.mjs` | 口令散列、登录、会话解析与失效、会话 Cookie |
| `src/server/accounts.mjs` | 账号配置解析与同步（建立、更新、停用） |
| `src/server/clock.mjs` | “现在”与“今天”；测试时钟 |
| `src/server/http.mjs` | 错误类型、JSON 请求与响应、Cookie 解析、查询参数严格解析、安全响应头 |
| `src/server/log.mjs` | 单行 JSON 日志 |
| `public/` | 页面：`login.html`/`login.js`（登录）、`orders.html`/`orders.js`（寄养单列表）、`new.html`/`new.js`（新建寄养单）、`order.html`/`order.js`/`settlement.js`/`pauses.js`（寄养单详情、结算明细、参展暂停一节与其对话框）、`app.js`（公用脚本：接口调用、日期显示、状态说明、计费口径标签与判断依据、顶部栏、对话框、客户姓名与电话的即时校验和电话分段显示、客户信息记录的名称、记住列表地址供“返回列表”）、`app.css`、`export-denied.html`（前台在浏览器中直接打开导出地址时的拒绝页） |
| `migrations/001_init.sql` | 建表脚本（账号、会话、寄养单、盆栽、取回通知） |
| `migrations/002_pause_number_void_move.sql` | 寄养单加正式单号标记、代管起始日、作废字段与约束；外键改为随单号级联更新；建参展暂停、暂停修改记录、转苗圃记录、单号流水表 |
| `migrations/003_customer.sql` | 寄养单加客户姓名、客户电话两列与约束；建客户信息记录表 |
| `scripts/provision-test-accounts.mjs` | 测试环境准备：执行迁移并建核验账号 |
| `scripts/probe-db.sh` | 依赖 `db` 的探测脚本（平台在隔离环境中执行） |
| `docs/api.md` | 接口说明 |
| `docs/dependencies.json` | 依赖声明（数据库与密钥、配置项） |
| `docs/deployment.json` | 部署声明：服务 `web`、测试环境准备命令、测试身份、错误日志规则 |
| `Dockerfile`、`.dockerignore` | 服务镜像构建 |
| `.gitignore` | 忽略 `node_modules/` 与端到端依赖安装锁目录 `.e2e-install.lock/` |
| `tests/orders.test.mjs`、`tests/unit/` | 单元测试（`src/orders.mjs` 与 `src/domain/`、`src/server/input.mjs`、查询参数解析、`src/server/xlsx.mjs`）；`tests/unit/fixtures/` 为原口径结算的对照场景（`settle-scenarios.mjs`）与预期结果（`settle-original.json`），供 `tests/unit/rules-switch.test.mjs` 比对 |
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
| 导出文件（xlsx） | 自行生成，压缩用 Node.js 内置 `node:zlib`，没有第三方表格库 | `src/server/xlsx.mjs:5-7`；`package.json:16-21` |
| 单元与集成测试 | Node.js 内置 `node:test`、`node:assert/strict` | `tests/orders.test.mjs:1-2`；`tests/integration/helpers.mjs:5` |
| 前端 | 无框架、无构建；日期显示用浏览器自带 `Intl.DateTimeFormat`（`zh-CN`） | `public/app.js:28-35` |

## 构建、运行、测试命令

| 命令 | 作用 | 出处 |
| --- | --- | --- |
| `npm ci` | 安装依赖 | `README.md:41` |
| `npm start`（即 `node src/server/main.mjs`） | 执行数据库迁移、同步配置账号、监听端口 | `package.json:11`；`src/server/main.mjs` |
| `node scripts/provision-test-accounts.mjs` | 测试环境准备：执行迁移、建核验账号 | `README.md:43`；`docs/deployment.json` `testEnvironmentSetupCommands` |
| `npm test`（即 `node --test tests/orders.test.mjs tests/unit/`） | 单元测试，不需要数据库 | `package.json:12` |
| `npm run test:integration`（即 `node --test --test-concurrency=1 tests/integration/`） | 集成测试，需要 `AIDH_DEP_DB_*` 指向的数据库 | `package.json:13`；`tests/integration/helpers.mjs:24-31` |
| `npm run test:e2e`（即 `playwright test -c tests/e2e/playwright.config.mjs`） | 端到端测试，需要已部署的服务、测试时钟令牌与核验账号口令；4 个并行 worker，不重试 | `package.json:14`；`tests/e2e/support/env.mjs:7-17`；`tests/e2e/playwright.config.mjs:11-27` |
| `npx playwright test -c tests/e2e/playwright.config.mjs`（全新检出、没装依赖时） | 加载配置时发现本仓库没装 `@playwright/test` 或 `pg`，先在仓库根目录 `npm ci`（用锁目录 `.e2e-install.lock` 排队），再用本仓库的 playwright 以同样参数重跑，退出码照传 | `tests/e2e/playwright.config.mjs:1-9`；`tests/e2e/support/bootstrap.mjs` |
| `docker build`（`Dockerfile`） | 镜像：`npm ci --omit=dev`，复制 `src`、`public`、`migrations`，以 `node` 用户运行，暴露 8080 | `Dockerfile` |

没有前端构建步骤（`public/` 中的文件原样由服务读入内存提供，`src/server/app.mjs:101-105`）。

## 外部依赖和配置

外部服务只有 PostgreSQL（依赖名 `db`，`docs/dependencies.json`）：保存账号、会话、寄养单（含客户姓名、电话）、客户信息记录、盆栽、取回通知、出园、转待处置、续寄、参展暂停、作废、转苗圃记录与正式单号流水；服务启动时自动执行迁移（`src/server/main.mjs:22-29`；`src/server/db.mjs:48-77`）。

环境变量（只写名字与用途；取值由平台注入）：

| 名字 | 用途 | 缺少时 | 出处 |
| --- | --- | --- | --- |
| `AIDH_DEP_DB_ADDRESS`、`AIDH_DEP_DB_DATABASE`、`AIDH_DEP_DB_USER`、`AIDH_DEP_DB_PASSWORD` | 数据库地址（主机:端口，缺端口按 5432）、库名、用户、口令 | 启动失败退出 | `src/server/db.mjs:9`、`19-40`；`src/server/main.mjs:12-16` |
| `AIDH_DEP_DB_SSLMODE` | `disable` 不加密，其他取值要求 TLS 并校验证书 | 按 `disable`（`README.md:34` 把它与其他连接变量并列写“缺少时启动失败”，以代码为准：启动只检查前四个） | `src/server/db.mjs:9`、`28-35`；`README.md:34` |
| `AIDH_SECRET_ACCOUNTS` | 员工账号 JSON 数组 `[{login,name,role,password}]`，`role` 为 `frontdesk` 或 `supervisor`；启动时同步 | 只记警告，不同步 | `src/server/main.mjs:31-41`；`src/server/accounts.mjs:9-55`；`README.md:35` |
| `AIDH_CONFIG_NURSERY_TIME_ZONE` | 苗圃时区（IANA 名），决定“今天”，也因此决定今天适用哪一版计费口径 | 按 `Asia/Shanghai`；不合法时启动失败 | `src/server/main.mjs:17-21` |
| `AIDH_SECRET_TEST_CLOCK_TOKEN` | 测试时钟令牌；同时决定是否注册旧单造数入口（见“只供测试的入口与开关”） | 测试时钟关闭，造数入口不存在 | `src/server/main.mjs:43-46`；`src/server/clock.mjs`；`src/server/app.mjs:100`；`README.md:37` |
| `PORT` | 监听端口 | 8080 | `src/server/main.mjs:47` |
| `AIDH_SECRET_E2E_FRONTDESK_PASSWORD`、`AIDH_SECRET_E2E_SUPERVISOR_PASSWORD` | 核验账号口令，只供测试环境准备命令与端到端测试 | 准备命令退出 | `scripts/provision-test-accounts.mjs:7-16`；`tests/e2e/support/env.mjs:9-17` |
| `AIDH_SERVICE_WEB_URL` | 端到端测试访问的服务地址 | 端到端测试报错 | `tests/e2e/support/env.mjs:7`、`14-17`；`tests/e2e/playwright.config.mjs:21` |

计费口径的分界日 `2027-03-01` 与两版口径的取值写在代码里，没有配置项或环境变量，也没有切换开关（`src/domain/rulebook.mjs:1-17`）。

依赖与密钥的声明（名字、用途、哪些环境需要）在 `docs/dependencies.json`；服务、健康检查路径 `/healthz`、端口 8080、测试身份与错误日志规则（`level` 为 `error` 的日志）在 `docs/deployment.json`。

日志：每行一个 JSON 对象（`time`、`level`、`msg` 及字段）写到标准输出；每个请求（含导出）记方法、路由名（路由模板，不含路径中的单号与查询参数）、状态码、耗时；不写口令、令牌、Cookie、请求体（含作废原因、客户姓名与电话）、查询参数（含按电话查询的号码）、单号、苗圃、姓名，错误只记类别与错误码（`src/server/log.mjs`；`src/server/app.mjs:167-214`）。

## 对外接口

### HTTP 通用约定

路由表在 `src/server/app.mjs:26-64`（只在测试环境注册的路由在 `src/server/app.mjs:66-72`），处理函数在 `src/server/api.mjs`，接口说明在 `docs/api.md`。

- 请求与响应为 JSON（导出成功时响应为 xlsx 文件，前台在浏览器中直接打开导出地址时为 HTML 拒绝页，见“导出”）；带请求体的接口要求 `Content-Type: application/json`（否则 415），请求体上限 64 KB（否则 413），必须是 JSON 对象（否则 400 `INVALID_JSON`）（`src/server/http.mjs:3`、`35-57`）。请求体中契约以外的字段不使用；新建时带了 `id`、续寄时带了 `newId` 也不使用、不报错（`src/server/input.mjs:29-38`、`146-155`）。
- 除 `GET /healthz`、`POST /api/session`、`DELETE /api/session` 外，接口都要求已登录（`src/server/app.mjs:27-29`、`129-135`）。
- 处理顺序：测试时钟 → 路径中的单号解码（解码失败 404）→ 暂停编号 → 会话 → 路由级角色（只有导出声明了角色）→ 查询参数 → 请求体 → 业务处理（`src/server/app.mjs:118-152`）。处理函数返回 `raw`（字节）时原样写出，带通用安全响应头与 `Cache-Control: no-store`，否则写 JSON（`src/server/app.mjs:143-150`）。
- 路径中的 `{id}` 可以是当前单号，也可以是转苗圃前的原单号，都解析到同一张单；修改操作按不变的内部序号 `seq` 锁行（`src/server/repo.mjs:68-93`）。`{pauseId}` 须匹配 `^[1-9][0-9]{0,17}$`，不匹配时没有路由，返回 404 `NOT_FOUND`（`src/server/app.mjs:24`、`179-180`）。
- 查询参数严格解析：每个接口只接受自己声明的参数；未识别的参数名、同一参数出现多次、取值不合要求都返回 400 `INVALID_QUERY`，附 `param`、`reason`，不回显原值；多个问题时按声明顺序报第一个，未识别参数最后（`src/server/http.mjs:72-97`）。
- 错误体 `{ "error": { "code", "message", ...附加字段 } }`（`src/server/http.mjs:31-33`）。未预期的错误返回 500 `INTERNAL`“系统出错，请稍后再试”，日志只记错误类别（`src/server/app.mjs:204-211`）。
- 响应头带 `Content-Security-Policy`、`X-Content-Type-Options`、`Referrer-Policy`（`src/server/http.mjs:14-18`）；JSON 响应 `Cache-Control: no-store`（`src/server/http.mjs:20-29`）。
- 日期为 `YYYY-MM-DD`；金额为十进制文字：逐盆与明细金额去掉末尾 0（如 `"67.5"`、`"45"`），整单合计固定一位小数（如 `"27.0"`）（`src/domain/decimal.mjs:61-84`）。
- 状态取值：`boarding` 在养、`awaiting_pickup` 待取、`custody` 代管、`pending_disposal` 待处置、`closed` 已结束、`voided` 已作废（`src/domain/status.mjs:9-18`）。
- 计费口径取值：`original` 原口径、`new` 新口径；接口中的口径对象 `RuleView` = `{ version: "original" | "new", label: "原口径（2027年3月1日前）" | "新口径（2027年3月1日起）", largePotCm: "40" | "35", custodyNthDay: 8 | 6 }`，`largePotCm` 为大盆界线（含），`custodyNthDay` 为约定取回日之后第几个非暂停养护日起代管（`src/domain/rulebook.mjs:8-11`、`26-28`）。

错误码一览：

| HTTP | `code` | 何时 | 附加字段 | 出处 |
| --- | --- | --- | --- | --- |
| 400 | `INVALID_JSON` | 请求体不是 JSON 或不是 JSON 对象 | — | `src/server/http.mjs:47-55` |
| 400 | `VALIDATION_FAILED` | 请求体字段不合要求，全部问题一并列出；补填/修改客户信息时姓名、电话都与原来相同（`field: "customer"`，“客户信息没有改动”）；`X-Test-Now` 不合法 | `problems: [{ field, message }]` | `src/server/api.mjs:89`、`527`；`src/server/clock.mjs:27-31` |
| 400 | `INVALID_QUERY` | 查询参数不合要求（含出园预览的日期规则、转苗圃预览的转入苗圃） | `param`、`reason` | `src/server/http.mjs:95-97`；`src/server/api.mjs:461`、`668` |
| 401 | `UNAUTHENTICATED` | 没有会话、会话无效或已过期（过期时清除 Cookie） | `reason`: `missing` / `expired` | `src/server/app.mjs:129-133`、`206` |
| 401 | `INVALID_CREDENTIALS` | 账号不存在、已停用或口令不对，消息固定“账号或密码不对，请重新输入” | — | `src/server/api.mjs:330` |
| 403 | `FORBIDDEN_ROLE` | 非主管转待处置（“只有主管能转待处置”）、作废或请求作废预览（“只有主管能作废”），先于单子与状态的判断；非主管导出（“只有主管能导出寄养单清单”），先于查询参数检查；导出请求的 `Accept` 含 `text/html` 时不返回 JSON 错误体，改为 403 的 HTML 页 `public/export-denied.html` | — | `src/server/api.mjs:92`、`479`、`623`、`639`；`src/server/app.mjs:35`、`137-140` |
| 403 | `TEST_CLOCK_FORBIDDEN` | 带了测试时钟令牌头但令牌不对 | — | `src/server/clock.mjs:22-24` |
| 403 | `TEST_SEED_FORBIDDEN` | 旧单造数入口没带测试令牌头 | — | `src/server/api.mjs:407` |
| 404 | `ORDER_NOT_FOUND` | 当前单号与原单号都没有这个号，或路径中的单号无法解码 | — | `src/server/api.mjs:90`；`src/server/app.mjs:123` |
| 404 | `PAUSE_NOT_FOUND` | 暂停编号不属于这张单，“找不到这次参展暂停” | — | `src/server/api.mjs:583` |
| 404 | `NOT_FOUND` | 没有这个接口、页面或静态文件 | — | `src/server/app.mjs:180`、`189`、`197` |
| 405 | `METHOD_NOT_ALLOWED` | 路径存在、方法不对；非 GET/HEAD 访问页面路径 | — | `src/server/app.mjs:177`、`202` |
| 409 | `ORDER_STATE_CONFLICT` | 当前状态不能做这个操作 | `status` | `src/server/api.mjs:91`、`432-441`；`src/domain/rules.mjs:36-42` |
| 409 | `PAUSE_LOCKED` | 暂停已撤销，或今天晚于回园日期 | `reason`: `cancelled` / `returned` | `src/domain/pauses.mjs:78-79`；`src/server/api.mjs:584-585` |
| 409 | `ID_SERIAL_EXHAUSTED` | 该苗圃该年份的流水号已到 9999，“该苗圃 {yyyy} 年的单号已用完（最多 9999 张）” | — | `src/server/api.mjs:95-104`、`671`；`src/server/repo.mjs:161`、`175` |
| 413 | `PAYLOAD_TOO_LARGE` | 请求体超过 64 KB | — | `src/server/http.mjs:44` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | 请求体不是 JSON 类型 | — | `src/server/http.mjs:37-39` |
| 422 | `TRANSFER_CONDITIONS_NOT_MET` | 转待处置条件不全满足 | `status`、`shortfalls: [{ key, message }]` | `src/server/api.mjs:483-487` |
| 500 | `INTERNAL` | 未预期的错误 | — | `src/server/app.mjs:208-209` |

### 接口列表

| 方法与路径 | 请求 | 成功响应 | 出处 |
| --- | --- | --- | --- |
| `GET /healthz` | — | 200 `{ ok: true }`；数据库不可用 503 `{ ok: false }`；不要求登录 | `src/server/app.mjs:81-88` |
| `POST /api/session` | `{ login, password }`（非空文字，否则 400“请填写账号”/“请填写密码”） | 200 `{ account }`，设置会话 Cookie | `src/server/api.mjs:326-332`；`src/server/input.mjs:194-199` |
| `DELETE /api/session` | — | 204，删除会话并清除 Cookie | `src/server/api.mjs:334-337` |
| `GET /api/me` | — | 200 `{ account, today, sessionIdleMinutes: 480, rules, nextRules }`：`rules` 为今天适用的口径 `RuleView`；`nextRules` 在今天早于 2027-03-01 时为新口径的 `RuleView` 加 `switchDate: "2027-03-01"`，否则 `null` | `src/server/api.mjs:339-348` |
| `GET /api/orders` | 查询参数 `status`、`nursery`、`q`、`page`、`phone`、`pageSize`、`sort`（见下） | 200 列表 | `src/server/api.mjs:34-68`、`367-390` |
| `GET /api/orders/export` | 查询参数 `status`、`nursery`、`q`、`phone`、`sort`（同列表；不接受 `page`、`pageSize`）；只有主管 | 200 xlsx 文件（见“导出”） | `src/server/app.mjs:33-37`；`src/server/api.mjs:71`、`536-563` |
| `POST /api/orders` | `{ customerName, customerPhone, nursery, orderedOn, checkIn, pickupDate, pots: [{ diameterCm, dailyPrice }] }` | 201 `OrderDetail`（单号由系统给；同一事务里写一条 `created` 客户信息记录） | `src/server/api.mjs:393-403` |
| `GET /api/orders/{id}` | — | 200 `OrderDetail` | `src/server/api.mjs:425-429` |
| `POST /api/orders/{id}/customer` | `{ customerName, customerPhone }` | 200 `OrderDetail`（补填或修改客户信息，见“客户信息的补填与修改”） | `src/server/app.mjs:39`；`src/server/api.mjs:518-534` |
| `POST /api/orders/{id}/notices` | `{ date }` | 201 `OrderDetail` | `src/server/api.mjs:443-452` |
| `GET /api/orders/{id}/checkout-preview` | 查询参数 `date`（必填） | 200 `Settlement`（带 `rules`），不改数据 | `src/server/api.mjs:73-82`、`454-464` |
| `POST /api/orders/{id}/checkout` | `{ date }` | 200 `OrderDetail` | `src/server/api.mjs:466-476` |
| `POST /api/orders/{id}/transfer` | `{}` | 200 `OrderDetail` | `src/server/api.mjs:478-492` |
| `POST /api/orders/{id}/renewals` | `{ renewDate, pickupDate }` | 201 `OrderDetail`（续寄单，单号由系统给） | `src/server/api.mjs:495-515` |
| `POST /api/orders/{id}/pauses` | `{ start, end }` | 201 `OrderDetail` | `src/server/api.mjs:567-577` |
| `POST /api/orders/{id}/pauses/{pauseId}/end` | `{ end }`（新的回园日期） | 200 `OrderDetail` | `src/server/api.mjs:590-602` |
| `POST /api/orders/{id}/pauses/{pauseId}/cancel` | `{}` | 200 `OrderDetail` | `src/server/api.mjs:604-610` |
| `GET /api/orders/{id}/void-preview` | — | 200 `{ original: { id, renewedOn } \| null, settlement: Settlement \| null }`（`settlement` 带 `rules`），不改数据 | `src/server/api.mjs:615-634` |
| `POST /api/orders/{id}/void` | `{ reason }` | 200 `OrderDetail` | `src/server/api.mjs:638-651` |
| `GET /api/orders/{id}/move-preview` | 查询参数 `nursery`（必填） | 200 `{ nursery, newId, idChanges }`，不改数据、不占号 | `src/server/api.mjs:85-87`、`660-673` |
| `POST /api/orders/{id}/moves` | `{ nursery }` | 200 转后的 `OrderDetail`（`id` 可能已变） | `src/server/api.mjs:675-688` |
| `POST /api/test-support/legacy-orders` | 见“只供测试的入口与开关” | 201 `OrderDetail` | `src/server/app.mjs:66-72`；`src/server/api.mjs:406-423` |

`Account` = `{ login, name, role: "frontdesk" | "supervisor", roleLabel: "前台" | "主管" }`（`src/server/auth.mjs:15`、`41-43`）。

`GET /api/orders` 的查询参数（`src/server/api.mjs:34-68`；每页条数与排序的取值在 `src/server/repo.mjs:5-14`）：

| 参数 | 允许的取值 | 缺省 | 不合要求时的 `reason` |
| --- | --- | --- | --- |
| `status` | `all`、`boarding`、`awaiting_pickup`、`custody`、`pending_disposal`、`closed`、`voided` | `all` | 必须是 all、boarding、awaiting_pickup、custody、pending_disposal、closed、voided 之一 |
| `nursery` | 非空文字，苗圃代码精确匹配 | 全部苗圃 | 不能为空 |
| `q` | 非空文字，当前单号或任一原单号包含它（区分大小写，按字面；`strpos`） | 不查找 | 不能为空 |
| `page` | 匹配 `^[1-9][0-9]*$` | 1 | 必须是大于等于 1 的整数 |
| `phone` | 去掉首尾空白、中间的空白与短横线后为 4 位数字（客户电话末 4 位相同）或 11 位数字（客户电话完全相同）；没有客户电话的单子在两种条件下都不匹配 | 不按电话筛选 | 空值或去掉后为空：不能为空；其他：应为完整的 11 位手机号或手机号后四位 |
| `pageSize` | `20`、`50`、`100` | `20` | 必须是 20、50、100 之一 |
| `sort` | `checkin_desc` 进园日从新到旧、`checkin_asc` 进园日从旧到新；进园日相同时两种排序都按登记先后倒序（`seq DESC`） | `checkin_desc` | 必须是 checkin_desc、checkin_asc 之一 |

电话条件的出处：`src/domain/customer.mjs:7-10`、`46-53`；`src/server/api.mjs:47-56`；`src/server/repo.mjs:340-352`。排序表达式从固定的两项中选取（`src/server/repo.mjs:9-14`）。

列表响应：`{ items: [OrderSummary], total, page, pageSize, pageCount, statusCounts: { all, boarding, awaiting_pickup, custody, pending_disposal, closed, voided }, nurseries }`；`pageSize` 为所选条数，`pageCount = max(1, ceil(total / pageSize))`；按 `sort` 排序；状态的判断：已作废、已结束、待处置在 SQL 中直接判断；在养、待取、代管的单子在同一个只读快照事务（`REPEATABLE READ READ ONLY`）里先按 `nursery`、`q`、`phone` 条件取出（带参展暂停），用与详情相同的领域函数 `currentStatus` 按今天适用的口径判断，再把代管、待取的 `seq` 列表作为参数交给 SQL 筛选、计数、分页，不读取 `orders.custody_from`；`statusCounts` 在 `phone`、`nursery`、`q` 条件下统计，`all` 含已作废，其他各项按各自状态计（已作废的只计入 `voided`）；页码大于总页数时 `items` 为空；`nurseries` 为库中全部寄养单（含已作废）上出现过的苗圃代码；响应中没有口径字段（`src/server/api.mjs:352-390`；`src/server/repo.mjs:16-29`、`340-427`；`src/server/db.mjs:79-94`）。

`OrderSummary` = `{ id, nursery, customer: { name, phone } | null, checkIn, pickupDate, potCount, status, statusLabel, renewedFrom, noteFacts, lastNotice: { date, count } | null, formerIds, matchedFormerId, moved, activePause: { start, end } | null }`：`customer` 为客户姓名与 11 位连写的客户电话，没有客户信息时为 `null`（`src/server/api.mjs:111`、`153`）；`formerIds` 为转苗圃换下来的原单号（按先后）；`matchedFormerId` 在给了 `q` 且当前单号不含 `q` 时为含 `q` 的原单号，否则 `null`；`moved` 为是否转过苗圃（含旧单不换号的转苗圃）；`activePause` 在未结束、未作废且今天落在某次未撤销暂停内时为这次暂停（`src/server/api.mjs:113-118`、`145-167`；`src/server/repo.mjs:142-143`）。
`noteFacts` = `{ checkIn, pickupDate, custodyFrom, custodyFromPlain, custodyShifted, custodyDay, custodyPauseNote, transferEligible, transferredOn, transferredBy: { name } | null, checkedOutOn, renewedTo, renewedOn, voidedOn, voidedBy: { name } | null }`：代管起始日按今天适用的口径；`custodyFromPlain` 为不考虑暂停时的代管起始日，`custodyShifted` 为代管起始日是否因暂停推后，`custodyDay` 不含暂停日（可为 0），`custodyPauseNote` 为代管期间是否有暂停日不计（`src/server/api.mjs:120-143`）。

`OrderDetail`（`src/server/api.mjs:221-304`）：`id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate`、`status`、`statusLabel`；`formalId`（`true` 为系统给的正式单号，`false` 为旧单）；`customer: { name, phone } | null`（`phone` 为 11 位连写数字）；`customerRecords: [{ kind: "created" | "renewal" | "filled" | "edited", date, by: { name } }]`（本单全部客户信息记录，从新到旧：新建时登记、续寄时沿用原单、补填、修改；不含修改前后的姓名与电话，`src/server/api.mjs:255-256`；`src/server/repo.mjs:276-284`）；`formerIds`；`openedByFormerId`（用原单号打开时为该原单号，否则 `null`）；`rules`（今天适用的口径 `RuleView`；状态、`dates`、`custodyDay`、`transferCheck`、`noteFacts` 都按它）；`upcomingRules`（今天早于 2027-03-01 且状态为在养、待取、代管时为新口径的 `RuleView` 加 `custodyFrom`、`earliestTransferDate`（按新口径、含参展暂停推后），否则 `null`）；`dates: { awaitingFrom, custodyFrom, custodyFromPlain, earliestTransferDate, earliestTransferDatePlain }`（按今天适用的口径；`*Plain` 为不考虑暂停时的日期：原口径为约定取回日 + 8 / + 38 天，新口径 + 6 / + 36 天，`src/domain/status.mjs:49-57`）；`custodyDay`（代管中为第几个代管养护日，不含暂停日，否则 `null`）；`potRules`（盆栽一节用的口径：`RuleView` 加 `basis: "settlement" | "today"`；本单有自己的结算快照时为这份结算的口径，否则为今天适用的口径）；`pots: [{ position, diameterCm, dailyPrice, large, largeFromSwitch, multiplier, dailyBase, dailySurcharged }]`（`large`、`multiplier`、`daily*` 按 `potRules` 计算；`largeFromSwitch` 在今天早于 2027-03-01、单子为在养/待取/代管/待处置、`potRules.basis` 为 `today`、盆径按原口径不是大盆而按新口径是大盆时为 `true`，`src/server/api.mjs:169-183`、`201`、`236-245`）；`notices: [{ id, date, recordedBy: { name }, recordedAt, countsForTransfer }]`（按通知日期、记录先后排序，`src/server/repo.mjs:200-208`）；`pauses: [{ id, start, end, days, state: "upcoming" | "active" | "returned" | "cancelled", yearIndex, createdOn, createdBy: { name }, edits: [{ fromEnd, toEnd, date, by: { name } }], cancelled: { date, by: { name } } | null, editable, lockedReason }]`（含已撤销，按开始日期排序；`days` 首尾都算；`yearIndex` 为开始年份内未撤销暂停中的第几次，已撤销为 `null`，`src/server/api.mjs:203-219`；`src/domain/pauses.mjs:20-39`；`src/server/repo.mjs:95-126`）；`activePause`；`moves: [{ date, from, to, oldId, newId, idChanged, by: { name } }]`；`void: { date, reason, by: { name } } | null`；`transfer: { date, by: { name } } | null`；`transferCheck`（待取、代管时为 `{ conditions: [{ key, met, facts, text, detail }], allMet, shortfalls }`，否则 `null`）；`checkOut: { date, by: { name }, reason: "checkout" | "renewal_voided" } | null`（`renewal_voided` 为续寄单作废时原单按续寄日出园结算）；`renewedFrom`；`renewal: { to, date, by: { name } } | null`；`voidedRenewal: { id } | null`（本单续寄到的单已作废时）；`chain: [{ id, status, statusLabel, checkIn, endDate, endReason: "renewal" | "checkout" | null, pauseCount, current }]`（`pauseCount` 为该单未撤销的暂停次数）；`settlement`（本单有出园日时为保存的结算快照，读出时补上 `rules`，否则 `null`）；`settledAt`（本单已续寄时为链上本单之后第一张有出园日的单的单号，否则 `null`）；`noteFacts`；`actions: { canCheckOut, canNotice, canRenew, canTransfer, transferDisabledReason, canPause, pauseDisabledReason, canVoid, voidDisabledReason, canMove, moveDisabledReason, moveTargets }`（`*DisabledReason` 在可办时为 `null`；非主管的 `voidDisabledReason` 为“只有主管能作废”；`moveTargets` 为已有苗圃去掉当前苗圃，不能转时为 `[]`，`src/domain/rules.mjs:88-111`；`src/server/api.mjs:302`）。

`Settlement`（`src/domain/billing.mjs:26-126`）：`{ total, unroundedTotal, merged, checkOutDate, totalCareDays, pausedDays, minimum: { applied, topUpDays, potAmounts }, pots: [{ position, diameterCm, dailyPrice, multiplier, baseDays, surchargedDays, amount }], segments: [{ orderId, checkIn, endDate, endReason, careDays, pausedDays, pauses: [{ start, end }], rows: [{ from, to, status, statusLabel, days, surcharged, paused, pause: { start, end } | null, potAmounts }] }], rules }`。连续的日子按“状态 + 所属暂停”分行；暂停行 `paused: true`、`surcharged: false`、各盆金额 `"0"`；`careDays`、`totalCareDays` 为扣掉暂停日后的养护日。已保存的结算快照按保存时的内容返回，金额不重算；没有 `pausedDays` 等字段的快照，页面按没有暂停显示（`src/server/api.mjs:236`、`299`；`public/settlement.js:3`、`12`）。

`Settlement.rules`（这份结算用的口径）= `RuleView` 加 `basis: { kind: "checkout" | "chain" | "renewal_voided", date }` 与 `preRelease`：`kind` 为普通出园、续寄链合并结算、续寄单作废后原单按续寄日结算，`date` 为判断口径的日子（所填出园日 / 链尾出园日 / 续寄日）。保存进库的快照只存 `rules: { version, basis }`，接口读出时补全名称等并置 `preRelease: false`；库中没有 `rules` 的快照（口径记录出现之前保存的），读出时一律为原口径、`preRelease: true`，`basis.kind` 按出园方式推出（本单有续寄为 `renewal_voided`，合并结算为 `chain`，否则 `checkout`）、`basis.date` 为出园日，库里的快照不改写。出园预览与作废预览的 `preRelease` 恒为 `false`（`src/domain/billing.mjs:121-124`；`src/server/api.mjs:185-199`）。

查询参数（`src/server/api.mjs:73-87`）：`GET /api/orders/{id}/checkout-preview` 的 `date` 必填，`YYYY-MM-DD` 且日历上存在；不合要求或不满足出园日规则时 400 `INVALID_QUERY`，`param: "date"`，`reason` 为规则消息（`src/server/api.mjs:454-464`）。`GET /api/orders/{id}/move-preview` 的 `nursery` 必填，`reason`：`缺少 转入苗圃`、`不能为空`、`不是系统里已有的苗圃代码`、`不能是当前苗圃`；正式单号时 `newId` 为按当时计数算出的下一个号（`src/server/repo.mjs:182-190`）、`idChanges: true`，旧单 `newId` 等于当前单号、`idChanges: false`；号已用完时 409 `ID_SERIAL_EXHAUSTED`（`src/server/api.mjs:660-673`）。其他接口不接受任何查询参数（`src/server/app.mjs:141`）。

### 请求体校验与消息原文

`POST /api/orders`（`src/server/input.mjs:27-38`、`71-126`；`src/orders.mjs:11-41`；`src/server/api.mjs:393-403`），先列客户姓名、客户电话的问题（规则见下表“客户姓名与客户电话的校验”），再按“类型检查 → 现有登记规则”列出其他字段的全部问题；单号由系统在同一事务里给出，不校验请求里的 `id`；保存去掉首尾空白的姓名与规范化后的 11 位电话：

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

其他修改接口（全部在事务中先以 `FOR UPDATE` 锁住该单，再判断前提状态（补填或修改客户信息不判断状态），`src/server/api.mjs:432-441`；`src/server/repo.mjs:80-93`）：

| 接口 | 允许的当前状态（否则 409） | 400 的消息原文 | 出处 |
| --- | --- | --- | --- |
| 记录通知 | 在养、待取、代管、待处置 | `缺少 通知日期`；`通知日期 不是 YYYY-MM-DD 格式`；`通知日期不能早于进园日`；`通知日期不能晚于今天` | `src/domain/rules.mjs:21-31`、`53-58`；`src/server/input.mjs:135-138` |
| 登记出园、出园预览 | 在养、待取、代管、待处置 | `缺少 出园日`；`出园日 不是 YYYY-MM-DD 格式`；`出园日不能早于进园日`；`出园日不能晚于今天`；`出园日不能早于转待处置日`；`出园日落在参展暂停期间（{范围}），请先撤销这次暂停或修改回园日期`；`{开始日期}起还有一次已登记的参展暂停，出园日不能早于它的开始日期；盆栽不再回园的，请先撤销这次暂停` | `src/domain/rules.mjs:60-69`；`src/domain/pauses.mjs:66-72`；`src/server/input.mjs:140-143` |
| 转待处置 | 主管（否则 403，先于其他判断）；在养、待取、代管、待处置（否则 409）；四项条件（否则 422） | — | `src/server/api.mjs:478-492`；`src/domain/transfer.mjs` |
| 续寄 | 待取、代管、待处置 | `缺少 续寄日`/`缺少 新的约定取回日`；`… 不是 YYYY-MM-DD 格式`；`续寄日不能早于原单约定取回日`；`续寄日不能晚于今天`；`续寄日不能早于转待处置日`；续寄日与参展暂停的两条（同出园，把“出园日”换成“续寄日”）；`新的约定取回日不能早于续寄日`（按续寄日、新的约定取回日的顺序列出） | `src/domain/rules.mjs:72-86`；`src/server/input.mjs:146-155`；`src/server/api.mjs:495-515` |
| 登记参展暂停 | 在养、待取、代管（待处置时“该单当前状态是“待处置”，不能登记参展暂停（只受理在养、待取、代管的单子）”） | `缺少 开始日期`、`开始日期 不是 YYYY-MM-DD 格式`、`缺少 回园日期`、`回园日期 不是 YYYY-MM-DD 格式`；两项都有效时按下表的规矩一次列全 | `src/domain/rules.mjs:26`、`36-42`；`src/server/input.mjs:157-171`；`src/server/api.mjs:567-577` |
| 修改回园日期 | 在养、待取、代管、待处置；再查暂停是否属于本单（404）、是否锁定（409 `PAUSE_LOCKED`） | `缺少 新的回园日期`、`新的回园日期 不是 YYYY-MM-DD 格式`、`新的回园日期与原来相同，没有改变`；再按下表（开始日期不变，排除本条） | `src/domain/rules.mjs:27`；`src/server/input.mjs:174-176`；`src/server/api.mjs:580-602` |
| 撤销参展暂停 | 同修改回园日期 | — | `src/domain/rules.mjs:28`；`src/server/api.mjs:604-610` |
| 作废 | 主管（否则 403，先于其他判断）；在养、待取、代管、待处置 | `请填写作废原因`（缺少、空或只有空白）；`作废原因 必须是文字`；`作废原因最多 200 字，现在 {n} 字`（去掉首尾空白后按 Unicode 码点计） | `src/domain/rules.mjs:29`、`33`、`45-51`；`src/server/input.mjs:179-184`；`src/server/api.mjs:638-651` |
| 补填或修改客户信息 | 全部状态（含已结束、已作废），不做状态判断；单子不存在时 404 先于 400 | 见“客户姓名与客户电话的校验”；姓名、电话都与原来相同时 `客户信息没有改动`（`field: "customer"`） | `src/server/api.mjs:518-534`；`src/server/input.mjs:40-43`；`src/domain/customer.mjs:61-64` |
| 转苗圃 | 在养、待取、代管、待处置 | `缺少 转入苗圃`；`转入苗圃 必须是文字`；`转入苗圃不是系统里已有的苗圃代码`；`转入苗圃不能是当前苗圃` | `src/domain/rules.mjs:30`；`src/server/input.mjs:187-192`；`src/server/api.mjs:654-658`、`675-688` |

参展暂停的规矩（`src/domain/pauses.mjs:42-63`）：

| 规则 | `field` | 消息 |
| --- | --- | --- |
| 开始日期早于进园日 | `start` | `开始日期不能早于进园日（{进园日}）` |
| 回园日期不晚于开始日期 | `end` | `回园日期必须晚于开始日期` |
| 首尾都算超过 14 天 | `end` | `从开始日到回园日共 {n} 天（首尾两天都算），单次暂停最多 14 天` |
| 开始日期所在年份已有 2 次未撤销的暂停 | `start` | `这张单 {yyyy} 年已暂停 2 次（{范围1}；{范围2}），同一自然年最多 2 次，按开始日期所在年份计` |
| 与未撤销的暂停有任一天重叠（首尾紧挨着不算） | `end` | `与已登记的暂停（{范围}）日期重叠` |

修改、撤销的锁定（`src/domain/pauses.mjs:75-81`）：单子已结束或已作废时 409 `ORDER_STATE_CONFLICT`；暂停已撤销时 409 `PAUSE_LOCKED`“这次暂停已撤销，不能再修改或撤销”；今天晚于回园日期时 409 `PAUSE_LOCKED`“回园日期（{日期}）已过，这次暂停不能再修改或撤销”。

409 的消息：已作废时“该单已作废，不能{操作}”，已结束时“该单已结束，不能{操作}”，其他状态“该单当前状态是“{状态}”，不能{操作}”；操作名为记录通知、登记出园、续寄、转待处置、登记参展暂停、修改参展暂停、撤销参展暂停、作废、转苗圃（`src/domain/rules.mjs:7-42`）。

### 客户信息的补填与修改

`POST /api/orders/{id}/customer`（`src/server/api.mjs:518-534`；`src/server/repo.mjs:262-284`）：前台、主管都能办；`{id}` 可为原单号；不接受查询参数。在事务中锁住这张单 → 不存在时 404 `ORDER_NOT_FOUND` → 校验（400 `VALIDATION_FAILED`）→ 规范化后的姓名、电话都与现有值相同时 400“客户信息没有改动” → 更新这张单的两列 → 写一条客户信息记录：原来没有客户信息为 `filled`，原来有为 `edited`，办理人为当前账号、日期为今天。只改这一张单，不连带续寄链上的其他单；不改状态、日期、金额、结算快照与可办操作。被拒时不写记录。

### 导出

`GET /api/orders/export`（`src/server/app.mjs:33-37`、`136-150`；`src/server/api.mjs:536-563`；`src/server/repo.mjs:429-445`；`src/server/xlsx.mjs`）：

- 只有主管。未登录 401；非主管 403：请求头 `Accept` 含 `text/html` 时返回 HTML 拒绝页（`public/export-denied.html`：标题“只有主管能导出寄养单清单”、链接“← 返回列表”），否则 JSON `FORBIDDEN_ROLE`；角色检查先于查询参数检查。
- 查询参数 `status`、`nursery`、`q`、`phone`、`sort`，取值规则与列表相同；`page`、`pageSize` 不接受，带了按未识别参数 400 `INVALID_QUERY`（`src/server/api.mjs:71`）。
- 在同一个只读快照里按与列表相同的筛选条件与排序取出全部单子，不分页、不设上限，只取单号、客户姓名、客户电话、苗圃、进园日、约定取回日、盆数。
- 成功 200，正文为 xlsx；响应头 `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`、`Content-Disposition: attachment; filename="orders-{今天}.xlsx"; filename*=UTF-8''{“寄养单清单-{今天}.xlsx”的百分号编码}`、`Content-Length`、`X-Export-Count`（文件中的单子张数）、`Cache-Control: no-store` 与通用安全响应头；“今天”为苗圃所在地的今天（`src/server/api.mjs:552-562`）。
- 文件：一个工作表“寄养单”；第 1 行表头 `单号、客户姓名、客户电话、苗圃、进园日、约定取回日、盆数`（加粗，冻结首行）；第 2 行起每行一张单，顺序同 `sort`；单号、苗圃为当前值；日期为 `YYYY-MM-DD` 文字；盆数为数字格；客户电话在写入前脱敏为前 3 位 + `****` + 后 4 位；没有客户信息的单子姓名、电话两格为空；已作废的单子在结果中照常导出（`src/server/api.mjs:538`、`546-551`；`src/domain/customer.mjs:55-59`）。
- 文字格一律写成内联文字，不写公式，以 `=`、`+`、`-`、`@` 开头的文字按文字显示；XML 不允许的控制字符去掉（`src/server/xlsx.mjs:1-3`、`16-43`）。
- 生成出错时 500 `INTERNAL`（`src/server/app.mjs:204-211`）。

除补填或修改客户信息外，没有修改寄养单字段（含单号）、删除寄养单、删除或修改通知、撤销出园、撤销转待处置、撤销作废、账号管理的接口（`src/server/app.mjs:26-64`）。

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

PostgreSQL 表由 `migrations/001_init.sql`、`migrations/002_pause_number_void_move.sql`、`migrations/003_customer.sql` 定义；迁移记录表 `schema_migrations` 由 `src/server/db.mjs:51-53` 创建。迁移按文件名序号执行，每个文件一个事务，用咨询锁防止并发执行（`src/server/db.mjs:48-77`）。`date` 列按 `YYYY-MM-DD` 文字读出，不转成 JS 日期（`src/server/db.mjs:11-17`）。

| 表 | 是什么 | 主要字段与约束 | 出处 |
| --- | --- | --- | --- |
| `accounts` | 员工账号 | `login` 主键；`name`；`role` 取 `frontdesk`/`supervisor`；`password_hash`（scrypt）；`source` 取 `config`（配置同步）/`test-setup`（测试环境准备）；`disabled`；`updated_at` | `migrations/001_init.sql:3-11` |
| `sessions` | 登录会话 | `token_hash`（令牌的 SHA-256）主键；`login` 引用账号（级联删除）；`created_at`；`last_seen_at` | `migrations/001_init.sql:13-19`；`src/server/auth.mjs:39`、`54` |
| `orders` | 寄养单（含续寄单） | `seq` 自增（进园日相同时的列表与导出排序、锁行）；`id` 单号主键（转苗圃换号时直接更新）；`nursery`；`ordered_on`、`check_in`、`pickup_date`；`created_at`、`created_by`；`renewed_from`、`renewed_to`（互相引用、各自唯一，随单号级联更新）、`renewed_on`、`renewed_by`；`checked_out_on`、`checked_out_by`；`transferred_on`、`transferred_by`；`settlement`（jsonb，出园时的结算快照，含口径记录 `rules: { version, basis }`；口径记录出现之前保存的快照没有这一项）；`formal_id`（是否系统给的正式单号，迁移前已有的行为 `false`）；`custody_from`（登记、修改、撤销暂停后按原口径算出的、因暂停推后的代管起始日，没有推后时为空；现行代码只写不读，状态与日期不用它）；`voided_on`、`voided_by`、`void_reason`；`customer_name`、`customer_phone`（客户姓名与 11 位连写的客户电话，迁移前已有的行为空）。约束：约定取回日不早于进园日；`renewed_to` 与 `renewed_on` 同时有或同时无；`checked_out_on` 与 `settlement` 同时有或同时无；同时有出园日与续寄时出园日须等于续寄日；作废三项同时有或同时无，原因 1～200 字；已作废的不能有出园日或续寄；客户姓名与电话同时有或同时无，姓名 1～50 字，电话匹配 `^1[0-9]{10}$` | `migrations/001_init.sql:21-46`；`migrations/002_pause_number_void_move.sql:4-18`、`25-28`；`migrations/003_customer.sql:4-11` |
| `pots` | 寄养单的盆栽 | 主键 (`order_id`, `position`)；`diameter_cm`、`daily_price` 为 `numeric`，大于 0 且非无穷；随寄养单级联删除与级联改号 | `migrations/001_init.sql:48-54`；`migrations/002_pause_number_void_move.sql:21-22` |
| `notices` | 取回通知记录 | `id` 自增主键；`order_id`（级联删除、级联改号）；`notice_date`；`recorded_by`；`recorded_at` | `migrations/001_init.sql:56-63`；`migrations/002_pause_number_void_move.sql:23-24` |
| `pauses` | 参展暂停 | `id` 自增主键；`order_id`（级联删除、级联改号）；`start_on`、`end_on`；`created_on`、`created_by`、`created_at`；`cancelled_on`、`cancelled_by`、`cancelled_at`（三项同时有或同时无）。约束：回园日期晚于开始日期；首尾相差不超过 13 天 | `migrations/002_pause_number_void_move.sql:32-47` |
| `pause_edits` | 回园日期的修改记录 | `id` 自增主键；`pause_id`（级联删除）；`from_end`、`to_end`；`edited_on`、`edited_by`、`edited_at` | `migrations/002_pause_number_void_move.sql:49-58` |
| `order_moves` | 转苗圃记录 | `id` 自增主键；`order_id`（级联删除、级联改号）；`moved_on`；`from_nursery`、`to_nursery`（不能相同）；`old_id`、`new_id`（旧单两者相同）；`moved_by`、`moved_at`。`old_id <> new_id` 时 `old_id` 唯一 | `migrations/002_pause_number_void_move.sql:60-73` |
| `id_serials` | 正式单号流水 | `prefix`（`JY` + 年份两位 + 苗圃代码）主键；`last_serial` 已用到的流水号 | `migrations/002_pause_number_void_move.sql:75-78`；`src/server/repo.mjs:162-179` |
| `customer_records` | 客户信息记录 | `id` 自增主键；`order_id`（级联删除、级联改号）；`kind` 取 `created`（新建时登记）/`renewal`（续寄时沿用原单）/`filled`（补填）/`edited`（修改）；`recorded_on`、`recorded_by`（引用账号）、`recorded_at`；只存类别、办理人与日期，不存姓名和电话；按 `order_id` 建索引 | `migrations/003_customer.sql:14-22`；`src/server/repo.mjs:262-284` |

状态不入库，按“今天”与今天适用的口径由领域函数 `currentStatus` 计算（`src/domain/status.mjs:70-77`）；读单张与列表都用它，列表 SQL 只直接判断已作废、已结束、待处置，在养、待取、代管按领域函数的结果以 `seq` 列表传入（`src/server/api.mjs:352-390`；`src/server/repo.mjs:16-29`、`354-427`）。`orders.custody_from` 在登记、修改、撤销暂停后按原口径重算写回，现行代码不读取它判断状态或日期（`src/server/api.mjs:313-322`；`src/server/repo.mjs:309-314`）。

口径不单独建表：两版口径是代码中的常量（`src/domain/rulebook.mjs`），结算用的口径随结算快照存在 `orders.settlement` 中（`src/domain/billing.mjs:121-124`；`src/server/repo.mjs:248-252`）。迁移文件 `migrations/001_init.sql`、`migrations/002_pause_number_void_move.sql`、`migrations/003_customer.sql` 中都没有存口径的表或列。

`src/orders.mjs` 另有一个进程内存储（`createStore()` 返回的 `Map`），不持久化，网页服务不使用（`src/orders.mjs:5-7`）。寄养单对象示例见 `README.md:13-24`。

说明文档与代码的差异（以代码为准）：

- `README.md:21` 写日单价“元，两位小数”；代码不限制小数位数，只要求大于 0（`src/orders.mjs:35`；`src/server/input.mjs:17-25`；`migrations/001_init.sql:52`）。新建页的日单价输入框步长为 0.01（`public/new.js:58`）。
- `README.md:26` 写日期“按苗圃所在地的日历日”；`src/orders.mjs` 只做 `YYYY-MM-DD` 正则匹配（`src/orders.mjs:3`、`21-26`），网页服务在接口层另查日历有效性并按 `AIDH_CONFIG_NURSERY_TIME_ZONE` 取“今天”（`src/server/input.mjs:82-89`、`129-133`；`src/server/clock.mjs`）。
- `docs/api.md:87` 写流水号“取该前缀已用的最大号加 1”；代码按流水表 `id_serials.last_serial` 加 1（没有计数行时从 1 起），不扫描已有单号，取到的号与某张当前单号或原单号相同时跳过再取（`src/server/repo.mjs:166-179`）。

## 可测性约定

关键控件的角色与名称（页面元素由 `public/*.js` 生成；对话框为 `role=dialog`，以名称为 `aria-label`，`public/app.js:174-183`）：

| 页面 | 控件（角色：名称） | 出处 |
| --- | --- | --- |
| 登录 `/login` | 文本框：账号；密码框：密码（标签“密码”）；按钮：登录；提示 `role=alert` | `public/login.html:14-17`；`public/login.js:17-19` |
| 顶部栏（登录后各页） | 导航“主导航”内链接：寄养单、新建寄养单；`aria-label="当前账号"` 的元素显示姓名与角色（前台/主管）；按钮：退出；文字“今天：{日期}” | `public/app.js:154-164` |
| 寄养单列表 `/orders` | 主管：按钮“导出 Excel”（导出中显示“导出中……”并禁用；共 0 张时禁用并注明“没有可导出的寄养单”），前台没有这个按钮；链接“＋ 新建寄养单”；导出时 `aria-label="导出进度"` 的面板（进行中与完成为 `role=status`，失败为 `role=alert`）：“正在导出 N 张寄养单……”“已完成 n%”、所导出条件的标签、进度条，完成后“导出完成：{文件名}，共 N 张寄养单”、链接“下载”、按钮“关闭”；导出进行中离开时的对话框“导出还没完成”（按钮“留在本页”“离开”）；区域“寄养单列表”；标签页列表“按状态筛选”，标签页：全部、在养、待取、代管、待处置、已结束、已作废（各带张数）；`role=search` 的表单：搜索框“按客户电话查找”（占位“客户电话（完整手机号或后四位）”）、搜索框“按单号查找”（占位“按单号查找（含原单号）”）、下拉框“苗圃”、按钮“查找”、`role=status` 的“共 N 张”；电话不合要求时 `role=alert`（`id=phone-err`）的“客户电话：请输入完整的 11 位手机号，或手机号后四位。没有查询，列表暂不显示。”；表格“寄养单列表”（列：单号、客户姓名、客户电话、苗圃、进园日（列头按钮“进园日 ↓/↑”切换排序，带 `aria-sort`）、约定取回日、盆数、状态、说明、最近通知、查看）；没有客户信息时两列显示“未登记”；按电话查到时号码中匹配的部分以 `mark` 突出；链接“查看 {单号}”；下拉框“排序”（进园日从新到旧/从旧到新）、下拉框“每页条数”（20、50、100）、“第 n / m 页”；导航“分页”内“第 n 页”、上一页、下一页（页数多时以“…”省略）；标签“可转待处置”“参展暂停中 · {M月D日}回园”“按原单号找到”“转入”；保存新单后 `role=status` 提示系统给的单号 | `public/orders.js:57-299`、`392-435`；`public/app.js:78-81`、`125-127`、`223` |
| 新建寄养单 `/orders/new` | `role=group`“单号（自动生成）”（显示随苗圃、下单日期变化的前缀，没有可填写的单号框）；“客户”一组：带标签的输入框“客户姓名”“客户电话”（必填，标签后的 `*` 不计入名称；电话框占位“11 位手机号”）；“寄养”一组：带标签的输入框：苗圃、下单日期、进园日、约定取回日；`aria-label="大盆说明"` 的说明（内含 `aria-label="计费口径"` 的口径标签）；表格“盆栽”；数字框“第 n 盆盆径（厘米）”“第 n 盆日单价（元）”，每行“说明”列显示大盆提示；按钮：删除第 n 盆、＋ 再加一盆、保存；链接：取消；保存失败时 `role=alert`“没有保存，请修改以下问题”，客户两项写成“客户姓名：…”“客户电话：…” | `public/new.js:15-27`、`70-104`、`120-130`；`public/app.js:110-112` |
| 寄养单详情 `/orders/{id}` | 链接“← 返回列表”；一级标题为当前单号；`aria-label="状态"` 的状态标记；按钮：转苗圃、作废（前台为禁用按钮，说明“只有主管能作废”）、续寄、登记出园；用原单号打开时 `role=status` 提示现在的单号；区域：作废说明、客户信息（有客户信息时显示客户姓名、按 3-4-4 分段的客户电话与按钮“修改”；没有时显示“这张单还没有客户信息”与按钮“补填客户信息”；有记录时列表“客户信息记录”，每条为记录名称与“{姓名} · {日期}”）、续寄链、基本信息、参展暂停、盆栽、结算明细（或“结算”）、取回通知记录、转待处置、转苗圃记录；基本信息中 `role=note`、`aria-label="新口径提前提示"` 的提示（有 `upcomingRules` 时）；盆栽一节 `aria-label="盆栽口径说明"`；还没出园时结算一节 `aria-label="结算口径说明"` 与按钮“登记出园并预览结算”（可登记出园时）；按钮：＋ 记录通知；列表“通知记录”；列表“转待处置条件”（每项“满足/不满足”），其下 `aria-label="代管起始日口径说明"`；按钮：转为待处置；列表“转苗圃记录”；口径标签均为 `aria-label="计费口径"` | `public/order.js:22-294`（客户信息一节 `217-235`）；`public/app.js:110-112` |
| 参展暂停一节 | 按钮：＋ 登记参展暂停（不能登记时禁用并显示原因）；列表“暂停记录”（每条显示范围、阶段“未开始/暂停中/已回园/已撤销”、年内第几次、登记与修改、撤销留痕）；可改的记录有按钮：修改回园日期、撤销暂停；不受理时 `role=alert`“没有保存，不受理的原因：”并列出全部原因 | `public/pauses.js:6-62` |
| 详情页对话框 | “补填客户信息”/“修改客户信息”（带标签的输入框“客户姓名”“客户电话”，修改时预填现有值；按钮“保存”；不合要求时各框下显示原因并 `role=alert` 汇总“没有保存：…”，没有改动时 `role=alert`“客户信息没有改动，没有保存。”）；“记录通知”（日期框“通知日期”，按钮“保存通知”）；“登记出园”（日期框“出园日”，结算预览；所选出园日适用的口径与今天不同时预览上方 `role=status` 提醒；按钮“确认出园”）；“续寄”（`role=group`“续寄单号（自动生成）”、“续寄日”“新的约定取回日”，按钮“确认续寄”）；“确认转为待处置”（按钮“确认转入”）；“登记参展暂停”（“开始日期”“回园日期”，按钮“保存”）；“修改回园日期”（“新的回园日期”，按钮“保存”）；“撤销参展暂停”（按钮“撤销暂停”）；“作废寄养单”（文本框“作废原因（必填）”，续寄单先显示原单结算预览，按钮“确认作废”在预览出来前禁用）；“转苗圃”（下拉框“转入苗圃”，`aria-label="转后单号"` 的转后单号或“单号不变”，按钮“确认转苗圃”）；各有按钮“取消”，Esc 关闭 | `public/order.js:237-294`、`313-561`、`570-591`；`public/pauses.js:70-112`；`public/app.js:174-191` |
| 结算明细 | 有口径记录时顶部一行“计费口径”、`aria-label="计费口径"` 的口径标签与 `aria-label="口径判断依据"` 的判断依据；`aria-label="整单合计"`、`aria-label="逐盆相加"`、有暂停时 `aria-label="已扣参展暂停"`；表格“每盆小计”“按日期的明细”；加价行标签“加价 ×2”；暂停行标签“参展暂停期间”；保底行“保底补足” | `public/settlement.js:6-93`；`public/app.js:110-121` |
| 导出拒绝页（前台在浏览器中直接打开 `/api/orders/export`） | 导航“主导航”；链接“← 返回列表”；一级标题“只有主管能导出寄养单清单” | `public/export-denied.html`；`src/server/app.mjs:137-139` |

造数与清理：

- 端到端测试经公开接口造数：`apiAs`/`seed` 以指定账号、指定“今天”调用接口；`orderBody` 为新建请求体，带客户姓名“核验客户{用例码}”与 `phoneFor(用例码, 序号)` 算出的、在同一次测试运行内唯一的 11 位手机号；`createOrder` 在用例专用的苗圃代码 `T{运行号}{用例码}` 下建单并返回系统给的单号；`createManyOrders` 分几路并发、每路用苗圃代码 `T{运行号}{用例码}{路号}` 批量建单（导出大量单子用）；`createLegacyOrder` 经只供测试的旧单造数入口建旧单，单号以 `E2E{运行号}{用例码}` 开头；`createLegacySettledOrder` 经同一入口带 `checkOut` 建已出园结算、快照没有口径记录的旧单；旧单造数入口不接受客户信息，建出的单子没有客户姓名、电话，用来造“没有客户信息”的单子；`addNotices` 记通知（`tests/e2e/support/env.mjs:19-30`、`49-131`）。
- 端到端测试清理：直连测试库，删除苗圃代码以本用例苗圃开头或单号以本用例旧单前缀开头的 `orders`（盆栽、通知、暂停、转苗圃记录、客户信息记录级联删除），以及这些苗圃的 `id_serials` 计数行（`tests/e2e/support/env.mjs:133-154`）。
- 集成测试：每次在数据库中建独立 schema、迁移、建两个账号，进程内启动服务；结束时删除该 schema（`tests/integration/helpers.mjs:22-47`）；`uid()` 生成唯一文字，`orderBody()` 为不带单号、带固定客户姓名与电话的新建请求体（`tests/integration/helpers.mjs:90-99`）。
- 单元测试：`createStore()` 建独立的内存存储（`tests/orders.test.mjs`）；`src/domain/` 为纯函数，直接调用（`tests/unit/`）。
- 导出文件的核对：`tests/support/xlsx-read.mjs` 解开导出的 xlsx，取出各格的类型与文字，单元、集成、端到端测试共用。

测试身份：

| 身份 | 角色 | 建立方式 | 出处 |
| --- | --- | --- | --- |
| `e2e-frontdesk`（姓名“核验前台”） | 前台 | `scripts/provision-test-accounts.mjs` 以 `source = 'test-setup'` 建立，口令取 `AIDH_SECRET_E2E_FRONTDESK_PASSWORD` | `scripts/provision-test-accounts.mjs:7-24`；`docs/deployment.json` `testIdentities` |
| `e2e-supervisor`（姓名“核验主管”） | 主管 | 同上，口令取 `AIDH_SECRET_E2E_SUPERVISOR_PASSWORD` | 同上 |
| `it-front`（“测试前台”）、`it-sup`（“测试主管”） | 前台、主管 | 集成测试在自己的 schema 中建立，口令每次随机生成 | `tests/integration/helpers.mjs:13-18`、`33` |

端到端用例的默认时刻为苗圃所在地（`+08:00`）当天 9 点，改“今天”后重新登录（`tests/e2e/support/env.mjs:31-46`）。项目冒烟集由平台写在 `.ai-delivery/smoke/`（清单 `index.json`），受保护，用于部署后的端到端冒烟。

## 代码约定

- 领域规则放 `src/domain/`，纯函数、不访问数据库；HTTP 与数据库放 `src/server/`：`src/domain/*.mjs`、`src/server/*.mjs`。
- 日期一律是 `YYYY-MM-DD` 文字，计算时换成日序号：`src/domain/dates.mjs`。
- 金额全程用精确十进制，不用浮点，只在整单合计时取整：`src/domain/decimal.mjs`、`src/domain/billing.mjs`。
- 接口处理函数收 `ctx`，返回 `{ status, body, headers? }`（文件下载返回 `{ status, raw, headers }`）或抛出 `HttpError`：`src/server/api.mjs:1-2`、`src/server/http.mjs:5-12`、`src/server/app.mjs:143-150`。
- 只限某些角色的接口在路由表上声明 `roles`，由路由层在查询参数检查之前统一拒绝：`src/server/app.mjs:33-37`、`136-140`。
- 修改操作在事务中先锁住该单再判断（按 `seq` 锁行，路径单号可为原单号）：`src/server/api.mjs:432-441`、`src/server/repo.mjs:80-93`、`src/server/db.mjs:96-109`。
- 各操作的前提状态集中在一张表，409 消息由同一函数生成，页面按钮的可用与否也由它推出：`src/domain/rules.mjs:7-42`、`88-111`。
- 状态只由领域函数判断，列表把领域函数的判断结果交给 SQL 筛选、计数、分页，与详情一致：`src/domain/status.mjs:70-77`、`src/server/api.mjs:352-390`、`src/server/repo.mjs:16-29`。
- 计费口径集中在一张常量表，按判断日取用；用到大盆界线或代管时点的领域函数都要求显式传入口径，漏传时抛错：`src/domain/rulebook.mjs`、`src/domain/status.mjs:47-68`、`src/domain/billing.mjs:11-24`。
- 页面不自己推算口径，口径、界线与按新口径算好的日期都由接口给出：`public/app.js:108-122`、`src/server/api.mjs:339-348`。
- 取号（新建、续寄、转苗圃）在保存的同一事务里进行，号用完时统一转成 409：`src/server/repo.mjs:165-179`、`src/server/api.mjs:94-104`。
- 请求体问题一次列全，以 `[{ field, message }]` 返回：`src/server/input.mjs`、`src/server/api.mjs:89`。
- 客户姓名与电话的校验、电话规范化与电话查询条件写在一处，新建与补填、修改共用；页面的即时检查用同样的规则与消息，保存以服务端为准：`src/domain/customer.mjs`、`public/app.js:197-223`。
- 导出文件中的手机号用公用函数 `maskPhone` 在写入单元格前脱敏，页面显示不脱敏：`src/domain/customer.mjs:55-59`、`src/server/api.mjs:546-551`。
- 列表与导出共用同一套筛选条件、状态判断与排序表达式；排序从固定的取值表中选，不拼接用户输入：`src/server/repo.mjs:9-14`、`340-352`、`src/server/api.mjs:351-364`。
- 日志单行 JSON，不写客户内容与凭据：`src/server/log.mjs`。
- 页面元素用 `h()` 构造，数据一律以文本写入：`public/app.js:5-26`。
- 测试命名为 `*.test.mjs`（单元、集成）与 `*.spec.mjs`（端到端），测试名用中文描述业务规则：`tests/`。

## 只供测试的入口与开关

| 入口或开关 | 说明 | 出处 |
| --- | --- | --- |
| 测试时钟 | 配置了 `AIDH_SECRET_TEST_CLOCK_TOKEN` 时开启：请求头 `X-Test-Clock-Token`（令牌）与 `X-Test-Now`（带时区的 ISO 8601 时刻）按请求指定“现在”，影响状态、今天适用的计费口径、日期上下限、登记/修改/撤销/作废/转苗圃/转待处置的办理日期与会话有效期；令牌不对 403 `TEST_CLOCK_FORBIDDEN`，时刻不合法 400。未配置时这两个头被忽略。依赖声明中标为只在测试环境提供 | `src/server/clock.mjs`；`src/server/main.mjs:43-46`；`docs/dependencies.json`（`TEST_CLOCK_TOKEN`，`testOnly`）；`docs/api.md:49-51` |
| 旧单造数入口 `POST /api/test-support/legacy-orders` | 只在配置了测试时钟令牌时注册路由，未配置时与不存在的路径相同（404 `NOT_FOUND`）。要求已登录并带 `X-Test-Clock-Token`：缺少时 403 `TEST_SEED_FORBIDDEN`，令牌不对时 403 `TEST_CLOCK_FORBIDDEN`。请求体 `{ id, nursery, orderedOn, checkIn, pickupDate, pots }`，单号由调用方指定（必填、文字：`缺少 id`、`id 必须是文字`），其他字段校验同新建；与任何当前单号或原单号相同时 400 `寄养单 {id} 已存在`；建出的单 `formalId: false`，用来造正式单号之前已有的旧单；不使用请求体中的客户姓名、电话，建出的单没有客户信息，也没有客户信息记录。可选字段 `checkOut: { date }`：带了它时在同一事务里写出园日、出园人（调用的账号）与结算快照，快照按原口径计算并去掉 `rules`，读出时标原口径、`preRelease: true`，用来造没有口径记录的已结算单子；校验（与其他字段问题一并列出）：`checkOut 必须是对象`；`缺少 checkOut.date`；`checkOut.date 不是 YYYY-MM-DD 格式`；日期有效时再查 `出园日不能早于进园日`、`出园日不能晚于今天`、`上线前已结算的出园日必须早于 2027-03-01` | `src/server/app.mjs:66-72`、`100`；`src/server/api.mjs:406-423`；`src/server/input.mjs:46-69`；`docs/api.md:53-62` |
| 测试环境准备命令 | `node scripts/provision-test-accounts.mjs`：执行迁移并建核验账号 `e2e-frontdesk`、`e2e-supervisor`，可重复执行 | `scripts/provision-test-accounts.mjs`；`docs/deployment.json` |
| 账号来源 `test-setup` | 测试环境准备建的账号不受配置账号同步的停用影响（停用只针对 `source = 'config'`） | `src/server/accounts.mjs:45-55`；`migrations/001_init.sql:8` |
| `createApp` 的 `realNow`、`testClockToken` 参数 | 进程内启动时可注入“现在”的取值函数与测试令牌（集成测试用）；服务入口不传 `realNow` | `src/server/app.mjs:98-100`；`src/server/clock.mjs:12`；`src/server/main.mjs:46` |
| `setLogSink` | 替换日志输出目标，集成测试用来收集日志 | `src/server/log.mjs:5-9`；`tests/integration/helpers.mjs:34` |

没有只供测试的页面。

# 二、产品层

## 角色与权限

| 角色 | 能做什么 | 出处 |
| --- | --- | --- |
| 未登录 | 只能打开登录页；打开其他页面转到登录页，调用接口返回 401 | `src/server/app.mjs:129-135`、`154-165` |
| 前台（`frontdesk`） | 查看所有苗圃的寄养单列表与详情、新建寄养单、记录取回通知、登记出园、办理续寄、登记参展暂停、修改回园日期与撤销暂停（不限于原登记人）、转苗圃、补填和修改任一张单的客户姓名与电话；不能转待处置（按钮不可用，接口 403“只有主管能转待处置”）；不能作废（详情页“作废”按钮禁用并注明“只有主管能作废”，作废与作废预览接口 403，单子不变）；不能导出（列表上没有“导出 Excel”按钮；直接请求导出接口 403，在浏览器中直接打开导出地址显示“只有主管能导出寄养单清单”的页面，得不到文件） | `src/server/api.mjs:367-688`；`src/domain/rules.mjs:88-111`；`public/order.js:53-69`、`198`；`public/orders.js:12`、`126-133`；`src/server/app.mjs:35`、`137-140`；`public/export-denied.html` |
| 主管（`supervisor`） | 前台的全部操作，另外能转待处置、作废、把列表当前查询结果导出为 Excel 文件 | `src/server/api.mjs:479`、`623`、`639`、`536-563`；`src/domain/rules.mjs:88-105`；`src/server/app.mjs:35`；`public/orders.js:126-133` |

- 账号事先配置，没有账号管理页面：服务启动时按 `AIDH_SECRET_ACCOUNTS` 建立或更新账号，不在列表中的配置账号被停用并结束其会话；口令变更时结束该账号已有会话（`src/server/accounts.mjs:30-55`）。
- 所有账号都能看、能办所有苗圃的单子，没有按苗圃的权限限制（`src/server/repo.mjs:333-427`；`src/server/api.mjs` 中无苗圃权限判断）。
- 登录：账号不存在、已停用或口令不对时提示“账号或密码不对，请重新输入”，不区分原因；输错口令不锁定账号（`src/server/auth.mjs:45-56`；`src/server/api.mjs:326-332`）。
- 会话：距上次已登录的请求超过 8 小时（480 分钟）失效，需重新登录，登录页提示“登录已过期，请重新登录”；每次已登录的请求续期（`src/server/auth.mjs:13`、`59-78`；`public/login.js:21-22`）。退出后回到登录页（`public/app.js:166-170`）。
- 登录后顶部栏显示当前账号的姓名和角色（前台/主管）（`public/app.js:161-163`）。
- 暂停的登记、修改、撤销，作废，转苗圃，客户信息的新建时登记、续寄时沿用、补填与修改，与出园、续寄、转待处置一样记录办理人姓名和办理日期（当天），在详情页显示（`src/server/repo.mjs:262-331`；`public/pauses.js:14-17`；`public/order.js:73-77`、`202-208`、`228-233`）。

## 页面与入口

| 页面 | 地址 | 内容 | 出处 |
| --- | --- | --- | --- |
| 登录 | `/login` | 账号、密码、登录；登录后回到原来要打开的站内页面，缺省回列表 | `public/login.html`；`public/login.js` |
| 寄养单列表 | `/orders`（`/` 转到这里） | 页头：主管有“导出 Excel”，前台没有；“＋ 新建寄养单”。按状态标签筛选（全部、在养、待取、代管、待处置、已结束、已作废，各带张数）、按客户电话查找（完整手机号或后四位）、按单号查找（含原单号）、按苗圃筛选，几项同时生效；“共 N 张”；每行单号（续寄单另显示“续自 {原单号}”，转过苗圃的显示“原单号 …”，只因原单号查到时标“按原单号找到”）、客户姓名、客户电话（按 3-4-4 分段显示完整号码，没有客户信息时两列显示灰色“未登记”；按电话查到时突出匹配部分）、苗圃（转过苗圃的标“转入”）、进园日、约定取回日、盆数、状态、说明、最近通知（日期与共几次）、查看；窄屏时客户姓名与电话显示在单号下方；满足转待处置全部条件的代管单显示“可转待处置”；今天在参展暂停中的显示“参展暂停中 · {回园日}回园”；已作废的行另有样式；表下方排序（进园日从新到旧/从旧到新，也可点“进园日”列头切换）、每页条数（20、50、100）、“第 n / m 页”与分页；查询条件、页码、每页条数、排序都在网址中，翻页与换条件在本页内完成；按电话没有查到时提示“没有客户电话为 … 的寄养单”并说明没补填客户信息的单子按电话查不到；导出进度与结果显示在列表上方；新建保存后提示系统给的单号并高亮该行；列表上不显示计费口径 | `public/orders.js`；`src/server/app.mjs:182-185`；`src/server/repo.mjs:5-14` |
| 新建寄养单 | `/orders/new` | 单号不填写，只显示随苗圃、下单日期变化的前缀（如 `JY26QS····`）与“保存后自动生成，不能手改”；“客户”一组：客户姓名（提示“1～50 个字”）、客户电话（提示“1 开头的 11 位手机号，可用于按电话查单”），都必填；“寄养”一组：苗圃（可从已有苗圃中选）、下单日期（默认今天，单号年份取它）、进园日（默认今天）、约定取回日（说明写“从这天起为“待取”，之后第 {8 或 6} 个养护日起为“代管””，按今天适用的口径）、盆栽（可加减行；表上方写“大盆按 {口径标签}：盆径 {界线} 厘米及以上（含 {界线} 厘米整），日单价按 1.5 倍计。”，今天早于 2027-03-01 时再加“2027年3月1日起改为 35 厘米及以上。”；盆径达到今天适用口径的界线时该行提示“大盆，日单价按 1.5 倍计”，今天早于 2027-03-01 且盆径在 35～40 厘米之间（不含 40）时提示“2027年3月1日（含）以后出园按大盆计”）；保存后回列表并提示系统给的单号与状态 | `public/new.js:34-44`、`75-104`；`src/server/api.mjs:339-348`；`public/orders.js:75-78` |
| 寄养单详情 | `/orders/{单号或原单号}` | “← 返回列表”（回到打开详情前的列表网址，含查询条件、页码、每页条数与排序；没有记下时回 `/orders`）；状态、参展暂停中标记与状态说明、续自/续寄到/原单号；作废说明（日期、主管姓名、原因，注“客户信息照常可以补填、修改。”）；左栏第一节客户信息（客户姓名、客户电话按 3-4-4 分段显示完整号码与“修改”；没有客户信息时显示“这张单还没有客户信息，按电话查不到；导出时客户姓名、客户电话两列为空。”与“补填客户信息”；下列修改记录，从新到旧，每条为“新建时登记客户信息”“续寄时沿用原单客户信息”“补填客户信息”“修改客户信息”之一与办理人姓名、日期，不显示修改前的内容）；右栏最上方续寄链（各单状态、进园日、续寄或出园日、暂停次数，注“续寄单沿用原单的客户姓名和电话；之后修改其中一张，不连带修改另一张。”）；基本信息（单号与“旧单号”标记、苗圃与原苗圃、下单日期、进园日、约定取回日、出园日、盆数、原单号；未结束、未作废的单子另显示待取与代管起始日（代管注“约定取回日后第 {8 或 6} 个养护日”，按今天适用的口径），未转待处置的另显示最早可转待处置日；日期因暂停推后时写“原为 …，因参展暂停推后 n 天”；今天早于 2027-03-01 且单子为在养、待取、代管时，另有提示“2027年3月1日（含）以后出园时按新口径：代管从 {日期} 起，最早 {日期} 可转待处置；现在的状态与金额仍按原口径。”）；参展暂停（规矩说明、记录与操作）；盆栽（大盆标记、每日原价与加价金额，下注“按这张单结算时的 {口径} 显示”或“按今天适用的 {口径} 显示”；今天早于 2027-03-01、单子还没自己结算、盆径 35～40 厘米（不含 40）的盆另注“2027年3月1日（含）以后出园按大盆计”）；结算明细（带计费口径与判断依据），或结算说明（还没出园时写“登记出园时按出园日适用的口径结算：出园日在 2027年3月1日（含）以后按新口径，之前按原口径。”，可登记出园时有按钮“登记出园并预览结算”；已续寄、还没合并结算时注明“口径按链尾的出园日判断”）；取回通知记录（暂停期间的通知标“暂停期间”）；转待处置条件与操作（注“代管起始日按 {今天的口径}：约定取回日后第 {8 或 6} 个养护日。”）；转苗圃记录（注“转苗圃不改变客户姓名和电话。”）；按钮转苗圃、作废、续寄、登记出园按可办操作显示。用原单号打开时提示该号已停用、现在的单号是什么 | `public/order.js:16-19`、`37-294`；`public/app.js:224-234`；`public/pauses.js`；`public/settlement.js`；`public/app.js:108-122` |

页面都要求登录，未登录时转到 `/login?next=…`（`src/server/app.mjs:74-79`、`154-165`）。退出登录时清除记下的列表网址，下次打开列表恢复默认（每页 20 张、进园日从新到旧）（`public/app.js:166-170`）。页面上的日期用 `Intl.DateTimeFormat`（`zh-CN`）显示为“2026年12月2日”“12月10日”（`public/app.js:28-43`）。

## 业务规则

### 登记与单号

1. 新建寄养单要有客户姓名、客户电话（规则见 61）、苗圃代码、下单日期、进园日、约定取回日，至少一盆，每盆盆径（厘米）和日单价（元）都大于 0；不合要求时不保存，一次列出全部问题，客户两项在前（`src/orders.mjs:11-41`；`src/server/input.mjs:27-38`；`public/new.js:120-130`；单位见 `README.md:21`）。`src/orders.mjs` 的内存模块不涉及客户信息（`src/orders.mjs:11-41`）。
2. 日期为 `YYYY-MM-DD`；经网页服务登记时还须是日历上存在的日期（`src/server/input.mjs:82-89`）；`src/orders.mjs` 直接调用时只查格式（`src/orders.mjs:21-26`）。
3. 约定取回日不能早于进园日，可以同一天；下单日期与其他日期之间没有先后限制；进园日可以晚于今天（`src/orders.mjs:28-30`）。
4. 单号由系统在保存时自动给出，页面没有单号输入框，接口不接受指定单号，也没有修改单号的接口：`JY` + 下单日期年份后两位 + 苗圃代码（原样使用，不校验格式）+ 四位流水号，如 `JY26HQ0007`（`src/server/repo.mjs:162-179`；`src/server/api.mjs:393-403`；`src/server/input.mjs:27-38`；`public/new.js:69-74`）。
5. 流水号按“`JY` + 年份两位 + 苗圃代码”分别计数，从 0001 起，每取一次加 1；作废、转苗圃换下、跳过的号都算用掉，不回收；取到的号与某张单的当前单号或原单号相同时跳过取下一个；同时保存的多张单不会拿到同一个号；到 9999 后再取号时不保存，提示“该苗圃 {yyyy} 年的单号已用完（最多 9999 张）”（`src/server/repo.mjs:161-179`；`src/server/api.mjs:94-104`）。
6. 单号在全系统唯一，不区分苗圃；当前单号与转苗圃换下的原单号都算在内（`migrations/001_init.sql:23`；`migrations/002_pause_number_void_move.sql:73`；`src/server/repo.mjs:145-152`）。
7. 正式单号启用前已有的单子单号保持原样（`formal_id` 为 `false`），按原单号查找、打开照常；详情页单号旁标“旧单号”（`migrations/002_pause_number_void_move.sql:5`；`public/order.js:103`）。
8. 盆数、盆径、日单价没有上限，日单价不限小数位数（`src/orders.mjs:31-39`；`src/server/input.mjs:17-25`）。请求体上限 64 KB（`src/server/http.mjs:3`）。
9. 新登记的单子没有出园日（`src/orders.mjs:55`；`src/server/repo.mjs:230-242`）。

### 状态

10. 状态六种：在养、待取、代管、待处置、已结束、已作废，按苗圃所在地的“今天”与今天适用的计费口径自动判断，不需要人修改；列表、标签张数与详情用同一个判断（`src/domain/status.mjs:70-77`；`src/server/api.mjs:352-390`）：
    - 已作废的为已作废（先于其他判断）；
    - 已出园或已续寄的为已结束；
    - 已转待处置的为待处置；
    - 代管起始日起为代管：约定取回日之后（不含当天）不在参展暂停期间的日子满 N 天，下一天为代管起始日；N 按今天适用的口径，原口径 7、新口径 5；没有暂停时即约定取回日 + 8 天（原口径）或 + 6 天（新口径）（`src/domain/status.mjs:49-63`；`src/domain/rulebook.mjs:8-11`）；
    - 约定取回日当天起为待取；
    - 其余为在养（包括进园日晚于今天的单子）。
11. 参展暂停不改变状态：暂停期间状态照常按日期变化，约定取回日不顺延（`src/domain/status.mjs:70-87`；`public/order.js:107`）。
12. “今天”按 `AIDH_CONFIG_NURSERY_TIME_ZONE`（缺省 `Asia/Shanghai`）的日历日确定（`src/server/clock.mjs`；`src/server/main.mjs:17`）。

### 参展暂停

13. 只受理在养、待取、代管的单子；待处置、已结束、已作废的不受理，提示原因（`src/domain/rules.mjs:26`、`36-42`）。
14. 登记时填开始日期和回园日期：开始日期不早于进园日；回园日期晚于开始日期；从开始日到回园日首尾两天都算，共不超过 14 天；开始、回园日期与今天没有先后限制，可以提前登记，也可以补登（`src/domain/pauses.mjs:42-50`；`public/pauses.js:72-79`）。
15. 同一张单在同一自然年内未撤销的暂停最多 2 次，跨年的按开始日期所在年份计；与本单未撤销的暂停不能有日子重叠，后一次开始日为前一次回园日的第二天不算重叠（`src/domain/pauses.mjs:51-61`）。
16. 不合规矩时不保存，一次列出全部原因（`src/server/api.mjs:567-577`；`public/pauses.js:45-62`）。
17. 回园日期当天及之前，前台和主管都能修改回园日期或撤销这次暂停，不限于原登记人；第二天起不能再改；已撤销的不能再改；单子已结束或已作废时不能改，待处置时仍能改。开始日期不能改。修改后的暂停同样要合以上规矩（不与自身比较），与原回园日期相同时不保存（`src/domain/pauses.mjs:75-81`；`src/domain/rules.mjs:27-28`；`src/server/api.mjs:580-610`；`public/pauses.js:91-101`）。
18. 修改留痕：记录原回园日期、新回园日期、修改人、日期；撤销的暂停记录保留，标“已撤销”及撤销人、日期，不计入同年次数，也不扣养护日（`src/server/repo.mjs:297-307`；`src/domain/pauses.mjs:11-13`；`public/pauses.js:14-23`）。
19. 暂停期间照常可以记录通知（计入转待处置的通知次数）、转待处置、转苗圃（`src/domain/rules.mjs:19-31`；`src/domain/transfer.mjs`）。
20. 详情页列出全部暂停：日期范围、阶段（未开始、暂停中、已回园、已撤销）、该年第几次、共几天、登记与修改、撤销记录；今天在暂停期间时列表与详情头部显示“参展暂停中 · {回园日}回园”（`public/pauses.js:6-43`；`public/app.js:124-127`；`src/server/api.mjs:113-118`）。
21. 代管起始日、代管养护日与最早可转待处置日都不含暂停日：代管养护日只数不在暂停期间的日子；最早可转待处置日为从代管起始日起第 31 个不在暂停期间的日子。推后时，详情页写明原来的日期与推后天数，列表与详情说明写“（因参展暂停顺延）”“代管第 n 个养护日（暂停日不计）”，代管中今天在暂停期间且还没有代管养护日时写“代管（参展暂停中，暂不计代管养护日）”，转待处置条件说明末尾加“（参展暂停的日子不计，比不暂停时的 {日期} 推后 {n} 天）”（`src/domain/status.mjs:59-68`、`89-98`；`public/app.js:87-106`；`public/order.js:99-113`；`src/domain/transfer.mjs:44-45`）。

### 结算（登记出园）

22. 养护日：进园当天不计，出园当天计；未撤销的参展暂停从开始日到回园日（两头都含）不计养护日（`src/domain/billing.mjs:44-65`）。
23. 大盆：盆径达到结算所用口径的界线（含界线本身）即为大盆，日单价按 1.5 倍；原口径 40 厘米及以上，新口径 35 厘米及以上；按精确十进制比较（如 34.9 厘米不是大盆）（`src/domain/billing.mjs:11-18`；`src/domain/rulebook.mjs:8-11`）。
24. 加价：处于代管或待处置的养护日，日单价翻倍，与大盆倍率相乘；每个养护日按当天的状态计价，代管从按结算所用口径算出的（因暂停推后的）代管起始日起，即约定取回日之后第 8 个（原口径）或第 6 个（新口径）非暂停养护日起；暂停期间的日子不收养护费，也不加价（`src/domain/billing.mjs:20-24`、`45`、`76-91`；`src/domain/status.mjs:20`、`59-63`、`79-87`）。
25. 3 天保底：整单（续寄链按全链）扣掉暂停日后的养护日合计不足 3 个时补足到 3 个，补足部分按原价与大盆倍率计，不翻倍；进园当天出园（0 个养护日）同样按 3 个计（`src/domain/billing.mjs:9`、`94-100`）。
26. 取整：逐盆金额不取整，按实际值去掉末尾 0 显示；整单合计只在最后四舍五入到角（分位满 5 进一角），固定一位小数显示（`src/domain/billing.mjs:102-105`；`src/domain/decimal.mjs:61-84`）。节假日没有特殊处理（`src/domain/billing.mjs` 中无日历节假日判断）。
27. 出园日不能早于进园日、不能晚于今天；已转待处置的单子不能早于转待处置日；不能落在未撤销的暂停期间，也不能早于某次未撤销暂停的开始日期，须先撤销该次暂停或修改回园日期（`src/domain/rules.mjs:60-69`；`src/domain/pauses.mjs:66-72`）。在养、待取、代管、待处置的单子都可以登记出园（`src/domain/rules.mjs:19-23`）。
28. 登记出园前可预览结算（不改数据）；确认后单子进入已结束，结算结果（含所用口径）保存为快照，不能撤销（`src/server/api.mjs:454-476`；`public/order.js:337-398`）。系统不收款，页面提示按整单合计线下收取；确认后的提示写明“按{口径名称}计算”（`public/order.js:348`、`383-388`）。登记出园对话框的出园日说明写“计费口径按所填的出园日判断：2027年3月1日（含）以后按新口径，之前按原口径。”；所选出园日适用的口径与今天不同时，预览上方提醒“所选出园日早于 2027 年 3 月 1 日，整单按原口径计算”，照常可以确认（`public/order.js:343`、`363-366`）。
29. 结算明细显示整单合计、逐盆相加、每盆小计（倍率、原价养护日数、加价养护日数、金额），以及按日期分段的明细（当时状态、天数、是否“加价 ×2”、每盆金额）和保底补足行；暂停期间单独成行，标“参展暂停期间”，写明暂停起止日期（只覆盖一部分时注“（部分）”）、天数，金额为 0；有暂停时显示“已扣参展暂停 n 天”，保底行写“扣掉暂停日后只有 n 个养护日”；计费说明中的大盆界线与代管时点按这份结算的口径写（没有口径记录时按 40 厘米写）；有口径记录时顶部标出计费口径与判断依据（见规则 54～58）（`public/settlement.js:68-79`）。

### 取回通知记录

30. 在养、待取、代管、待处置的单子都可以记录通知；已结束、已作废的不能（`src/domain/rules.mjs:19-22`；`public/order.js:173`、`181`）。
31. 只记日期，默认今天，可补记过去的日期；不早于进园日、不晚于今天；同一天可记多条；只能追加，不能删除或修改；显示记录人姓名（`src/domain/rules.mjs:53-58`；`src/server/app.mjs:26-64`；`public/order.js:171-181`、`313-335`）。
32. 早于约定取回日的通知在详情页标为“早于约定取回日，转待处置时不计”（`src/server/api.mjs:272`；`public/order.js:177`）。

### 转待处置

33. 只有主管能操作；下列条件全部满足才转，转入日期为当天，记录操作人（`src/server/api.mjs:478-492`；`src/domain/transfer.mjs:21-91`）：
    - 当前状态为代管；
    - 今天是第 31 个代管养护日或之后（代管起始日按今天适用的口径；代管养护日不含暂停日，从代管起始日数起，2027-03-01 以前的非暂停日也计入；没有暂停时即约定取回日 + 38 天（原口径）或 + 36 天（新口径）起）（`src/domain/status.mjs:54-68`、`89-98`；`src/domain/transfer.mjs:34-45`）；
    - 日期在约定取回日当天及之后的通知至少 2 次；
    - 这些通知中最早与最晚两次相差不少于 5 天。
34. 不满足时不转，单子保持原状态，逐项说明还差什么：代管养护日还差几天及最早可转日期、还差几次通知（并列出不计的早期通知）、两次通知相隔还差几天（`src/domain/transfer.mjs:34-91`；`public/order.js:563-568`）。
35. 转入后不能退回；只需确认，不填原因（`public/order.js:580-585`；`src/server/app.mjs:26-64` 无撤销接口）。

### 续寄

36. 待取、代管、待处置的单子可以续寄；填续寄日、新的约定取回日；续寄单号由系统给，规则同新建，苗圃同原单、年份取续寄日（`src/domain/rules.mjs:24`；`src/server/input.mjs:146-155`；`src/server/api.mjs:495-515`；`public/order.js:401-426`）。
37. 续寄日默认今天，不早于原单约定取回日、不晚于今天，已转待处置的不早于转待处置日，不能落在未撤销的暂停期间或早于某次未撤销暂停的开始日期；新的约定取回日不早于续寄日，可以同一天（`src/domain/rules.mjs:72-86`；`public/order.js:402-411`）。
38. 续寄单：苗圃同原单，下单日期与进园日取续寄日，盆栽（盆径、日单价、序号）复制原单，暂停记录不复制；客户姓名、电话复制原单此刻的值，原单有客户信息时给续寄单记一条“续寄时沿用原单”（办理人为办理续寄的账号），原单没有时续寄单也没有。原单记录续寄到哪张单、续寄日与办理人，进入已结束（`src/server/api.mjs:495-515`）。
39. 续寄单按自己的约定取回日重新判断在养、待取、代管；转待处置只看续寄单自己的代管日和通知（`src/domain/status.mjs:70-77`；`src/server/api.mjs:480-482`）。
40. 续寄时不收费；从链尾出园时整条续寄链合并结算：各段分别按当时状态计价、各自扣掉本单的暂停日（原单养护日截止到续寄日，含当天），续寄前已发生的加价照收，3 天保底按全链扣掉暂停日后的养护日判断，整单只取整一次；整条链按同一版口径（按链尾出园日判断）计算各段的大盆与代管起始日；明细每段写明本单的参展暂停（`src/domain/billing.mjs:26-126`；`src/server/api.mjs:306-311`；`public/settlement.js:15-21`）。原单详情显示续寄到哪张单，链尾出园后显示在哪张单合并结算（`src/server/api.mjs:284`、`300`；`public/order.js:155-160`）。

### 作废

41. 只有主管能作废；在养、待取、代管、待处置的单子可以作废，已结束（已出园或已续寄）的不能；必须填原因，去掉首尾空白后 1～200 字，自由填写；作废日期为办理当天，不能补填；记录操作人（`src/domain/rules.mjs:29`、`33-51`；`src/server/api.mjs:638-651`；`migrations/002_pause_number_void_move.sql:12-14`；`public/order.js:460-474`）。
42. 作废后不能恢复，也不能再记录通知、登记或修改暂停、登记出园、续寄、转苗圃、转待处置，接口拒绝并提示“该单已作废，不能{操作}”（`src/domain/rules.mjs:19-42`；`src/domain/pauses.mjs:77`；`src/server/app.mjs:26-64` 无撤销作废接口）。
43. 已作废的单子在列表“全部”和按单号查找中照常显示，状态“已作废”，说明栏“{日期}由{姓名}作废”；“已作废”标签只筛出作废的单子；其他状态标签的张数不计入它；详情页显示作废日期、操作人与原因，结算一节写“已作废的单子不结算”（`src/server/repo.mjs:22-23`、`378-395`；`public/app.js:89`；`public/order.js:73-79`、`152-154`）。
44. 作废的单号留在这张单上，不再分配给其他单子（`src/server/repo.mjs:145-152`、`166-179`）。
45. 续寄单作废时，在同一事务里给原单按续寄日出园结算并保存：出园日记为续寄日，办理人记为作废的主管；结算为从续寄链第一张到原单的合并结算（含各单的参展暂停，3 天保底按全链判断；口径按续寄日判断）；原单保留续寄关系。作废对话框先显示这份结算的预览，预览出来之前不能确认；原单详情显示结算明细并注明“续寄单作废，按续寄日出园结算”，状态说明为“续寄单 {单号} 已作废，按续寄日 {日期} 出园结算”；按整单合计线下收取（`src/server/api.mjs:614-651`；`public/order.js:114-115`、`139-147`、`476-486`；`public/app.js:103`）。

### 转苗圃

46. 前台和主管都能办；在养、待取、代管、待处置的单子可以转（暂停期间也可以），已结束、已作废的不能；只选转入苗圃并确认，不填原因；转入苗圃须是系统里已有寄养单（含已作废）上出现过的苗圃代码，且不能是当前苗圃（`src/domain/rules.mjs:30`；`src/server/api.mjs:654-688`；`src/server/repo.mjs:333-336`；`public/order.js:509-522`）。
47. 正式单号的单子在转入苗圃按正式编号规则给新单号：年份仍取这张单的下单日期，接着转入苗圃该年份的流水往下编；原单号停用、不再分配，按先后记在单上；同一张单可以多次转，每转一次换一个新号，转回原苗圃也给新号（`src/server/api.mjs:682-684`；`src/server/repo.mjs:142-143`、`321-331`）。
48. 正式单号启用前的旧单转苗圃后单号不变，只改苗圃（`src/server/api.mjs:682`；`public/order.js:514-515`）。
49. 转苗圃不结算：下单日期、进园日、约定取回日、盆栽、通知、暂停、转待处置、续寄关系、客户姓名与电话及客户信息记录都不变（客户信息记录随单号级联改号，按电话仍能查到，显示新单号），出园时连续计费；续寄链显示各单现在的单号（`src/server/repo.mjs:320-323`；`migrations/002_pause_number_void_move.sql:21-28`、`34`、`62`；`migrations/003_customer.sql:16`）。
50. 转苗圃对话框选好苗圃后显示转后单号（按确认时为准）或“单号不变”；转后详情页显示转苗圃记录（日期、苗圃变化、单号变化或“单号不变（旧单）”、操作人），基本信息显示原苗圃与原单号（`public/order.js:103-118`、`202-208`、`524-541`）。
51. 按原单号能找到并打开转过苗圃的单子：列表查找同时匹配原单号，只因原单号查到时标“按原单号找到”；用原单号打开详情时提示该号已停用及现在的单号（`src/server/repo.mjs:68-77`、`340-341`；`public/orders.js:226-227`；`public/order.js:22-24`、`43-46`）。

### 列表

52. 默认显示全部状态（含已结束、已作废），按进园日从新到旧排列（进园日相同的按登记先后倒序），每页 20 张；可切换为进园日从旧到新（跨页的顺序随之改变）；每页条数可选 20、50、100；可按状态、客户电话（见规则 62）、苗圃（精确匹配）、单号（当前单号或原单号包含，区分大小写）筛选，几项条件同时满足才列出；各状态标签上的张数按电话、苗圃、单号条件统计；改变查询条件、每页条数或排序后回到第 1 页；翻页时查询条件、每页条数与排序不变；筛选条件不合要求时不显示列表，提示是哪个条件、什么原因（`src/server/repo.mjs:5-14`、`340-427`；`src/server/api.mjs:34-68`；`public/orders.js:21-34`、`174`、`247`、`275-278`、`288`）。每页条数与排序记在网址里，不记到账号上；从列表打开详情再点“← 返回列表”回到原来的查询条件、页码、每页条数和排序；退出登录后再打开列表恢复默认（`public/orders.js:21-34`、`53`；`public/app.js:166-170`、`228-234`；`public/order.js:59`）。
53. 列表“说明”栏：已作废显示何日由谁作废；在养显示进园日或离约定取回日还有几天；待取显示待取第几天及代管起始日（因暂停推后时注明顺延）；代管显示代管第几天（按今天适用的口径的代管起始日数起；第 31 天起注明“天数已够转待处置”；有暂停时按“第 n 个养护日（暂停日不计）”）；待处置显示何日由谁转入；已结束显示何日出园、续寄到哪张单，或续寄单已作废、按续寄日出园结算（`public/app.js:87-106`；`src/server/api.mjs:120-143`）。

### 计费口径

54. 计费与代管有两版口径：原口径（大盆 40 厘米及以上；约定取回日之后第 8 个非暂停养护日起代管）与新口径（大盆 35 厘米及以上；第 6 个非暂停养护日起代管）。两版只有这两项不同，大盆倍率 1.5、代管与待处置翻倍、第 31 个代管养护日起可转待处置、通知条件、3 天保底、取整与参展暂停规矩两版相同。分界日为苗圃所在地日历日 2027-03-01，判断日在这一天（含）以后用新口径，之前用原口径；分界日写在代码里，页面与配置都没有选择或切换口径的地方（`src/domain/rulebook.mjs:1-17`；`src/domain/status.mjs:22`；`src/domain/billing.mjs:9`）。
55. 按“今天”判断口径的地方：状态（列表、标签张数与详情）、待取与代管起始日、代管第几个养护日、最早可转待处置日、列表与详情的说明文字、转待处置条件，以及还没有自己结算的单子的盆栽一节和新建页的大盆提示（`src/domain/status.mjs:70-98`；`src/domain/transfer.mjs:34-45`；`src/server/api.mjs:120-143`、`233-245`、`339-348`；`public/new.js:34-44`）。
56. 按结算的出园日判断口径，整张单（包括 2027-03-01 以前的养护日）用同一版：出园预览与登记出园按所填的出园日（补登过去的出园日时按所填日期，不按办理日）；续寄链合并结算按链尾的出园日，整条链同一口径；续寄单作废后给原单的结算及作废前的预览按续寄日（`src/domain/billing.mjs:28-32`、`121-124`；`src/server/api.mjs:454-476`、`614-651`）。
57. 已保存的结算不重算，金额按快照原样显示；库中没有口径记录的结算快照（口径记录出现之前保存的）一律显示为原口径，判断依据后注明“本次调整上线前已结算，金额不变”。已转待处置的单子保持待处置，不因口径不同退回（`src/server/api.mjs:185-194`；`public/app.js:113-121`；`src/domain/status.mjs:73`）。
58. 结算明细（出园预览、已出园单子的结算明细、作废续寄单时的原单结算预览、原单详情中的结算）顶部写明“计费口径”及口径名称“原口径（2027年3月1日前）”或“新口径（2027年3月1日起）”，旁边写判断依据：普通出园“按出园日 {日期} 判断”；续寄链合并结算“按链尾出园日 {日期} 判断，整条续寄链同一口径”；续寄单作废“按续寄日 {日期} 判断”（`public/settlement.js:68-75`；`public/app.js:108-122`；`src/domain/rulebook.mjs:9-10`）。
59. 详情页盆栽一节：本单已出园结算时，大盆标记与每日金额按这张单结算时的口径显示（口径记录出现之前的结算按原口径）；还没出园、已续寄未自己结算、已作废的单子按今天适用的口径显示；下方注明所用口径（`src/server/api.mjs:236-242`；`public/order.js:123-137`）。
60. 今天早于 2027-03-01 时的提前提示，不改变状态与金额：新建页盆径 35～40 厘米（不含 40）的盆提示“2027年3月1日（含）以后出园按大盆计”，表上方注明 3 月 1 日起的界线；详情页对在养、待取、代管、待处置且还没自己结算的单子的这类盆同样提示；对在养、待取、代管的单子在基本信息中提示按新口径的代管起始日与最早可转待处置日（含参展暂停推后）。今天在 2027-03-01（含）以后不再显示这些提示（`src/server/api.mjs:201`、`242-245`；`public/new.js:34-44`、`90-92`；`public/order.js:119-121`、`133-134`）。

### 客户信息

61. 客户姓名去掉首尾空白后 1～50 个字（按 Unicode 码点计）；客户电话去掉首尾空白及中间的空格、短横线后须为 1 开头的 11 位数字（可直接粘贴“138-1234-5678”“138 1234 5678”）；保存的是去掉空白后的姓名与连写的 11 位电话。不合要求时不保存，提示是哪一项、什么原因（见“客户姓名与客户电话的校验”）。新建与补填、修改用同一套规则（`src/domain/customer.mjs:7-44`；`src/server/input.mjs:27-43`；`migrations/003_customer.sql:8-11`）。
62. 列表的客户电话查询框只接受 4 位数字（按客户电话末 4 位查）或 11 位数字（按完整号码查），同样先去掉空格和短横线；一位客户有几张单的都列出；输入其他内容时不查询，查询框标红并提示“客户电话：请输入完整的 11 位手机号，或手机号后四位。没有查询，列表暂不显示。”（`src/domain/customer.mjs:46-53`；`src/server/repo.mjs:340-352`；`public/app.js:215-221`；`public/orders.js:110-113`、`161-174`）。
63. 没有客户信息的单子按任何电话都查不到；列表的客户姓名、客户电话两列显示灰色“未登记”；详情页显示“这张单还没有客户信息，按电话查不到”与“补填客户信息”。正式上线客户信息之前已有的单子都没有客户信息（`src/server/repo.mjs:340-343`；`public/orders.js:206-207`、`232`；`public/order.js:225-227`；`migrations/003_customer.sql:1-2`）。
64. 前台和主管都能在详情页补填或修改客户姓名、电话；所有状态的单子都可以（含已结束、已作废）；只改这一张单，不连带修改续寄链上的其他单；不影响状态、日期、金额与结算。姓名和电话都与原来相同时不保存，提示“客户信息没有改动”，也不记录（`src/server/api.mjs:518-534`；`public/order.js:237-294`）。
65. 客户信息记录：新建时记“新建时登记”，续寄单记“续寄时沿用原单”，没有客户信息的单子第一次填写记“补填”，之后记“修改”；每条记办理人与日期（当天），在详情页按时间从新到旧列出，不记也不显示修改前后的姓名与电话（`src/server/api.mjs:399`、`510-511`、`527-530`；`src/server/repo.mjs:268-284`；`migrations/003_customer.sql:13-22`；`public/app.js:224-226`）。
66. 页面上客户电话按“3-4-4”分段显示完整号码（如 138 1234 5678），不隐藏（`public/app.js:223`；`public/orders.js:206-214`；`public/order.js:224`）。

### 导出

67. 只有主管能导出：列表页头有“导出 Excel”；前台没有这个按钮，直接请求导出接口被拒绝，在浏览器中直接打开导出地址显示“只有主管能导出寄养单清单”与“← 返回列表”，不生成文件（`public/orders.js:126-133`；`src/server/app.mjs:35`、`137-140`；`public/export-denied.html`）。
68. 导出的是点“导出 Excel”那一刻列表的全部查询结果（客户电话、状态、苗圃、单号条件与排序），不只是当前页；不弹确认，不设条数上限；已作废的单子在结果里的照常导出；文件中单子的顺序与列表排序一致。当前条件下共 0 张时按钮不可用，旁边注明“没有可导出的寄养单”（`public/orders.js:126-133`、`338-349`；`src/server/api.mjs:542-545`；`src/server/repo.mjs:429-445`）。
69. 导出期间列表上方显示“正在导出 N 张寄养单……”、已完成的百分比、所导出的条件与进度条，“导出 Excel”按钮暂不可用（显示“导出中……”）；列表照常可以查询、翻页、点击；完成后显示“导出完成：{文件名}，共 N 张寄养单”与“下载”“关闭”；失败时显示“导出没有完成，可以重新导出。”（`public/orders.js:126-131`、`338-415`）。
70. 导出进行中离开列表页：点页面里的链接或“退出”时先弹“导出还没完成”（“正在导出 N 张寄养单，离开列表页后导出会中断，需要回来重新导出。”，可“留在本页”或“离开”，离开则中断导出）；浏览器自身的刷新、关闭标签、地址栏跳转或后退时弹浏览器自带的离开确认（`public/orders.js:417-467`；`public/app.js:163`）。
71. 导出文件为 Excel 能直接打开的 `.xlsx`，文件名“寄养单清单-{今天}.xlsx”（日期为苗圃所在地的今天）；一个工作表“寄养单”，列依次为单号、客户姓名、客户电话、苗圃、进园日、约定取回日、盆数；单号、苗圃为当前值，日期写成 `YYYY-MM-DD`，盆数为数字；客户电话只显示前 3 位和后 4 位，中间为 `****`（如 138****1234），同一张单在页面上照常显示完整号码；没有客户信息的单子客户姓名、客户电话两格为空（`src/server/api.mjs:538-562`；`src/domain/customer.mjs:55-59`；`src/server/xlsx.mjs:1-3`）。
