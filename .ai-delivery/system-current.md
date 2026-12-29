# 系统现状

本文件按分支上的代码记录盆栽寄养系统 `plant-boarding` 的整体状态，分技术层和产品层；每条结论给出仓库相对路径（需要时带行号）。说明文档与代码不一致时以代码为准，并写出两处出处。

# 一、技术层

## 模块结构

| 位置 | 职责 |
| --- | --- |
| `src/orders.mjs` | 寄养单登记规则与内存存储：`createStore`、`orderProblems`（按登记规则列出全部问题）、`createOrder`、`findOrder`、`listOrders` |
| `src/domain/status.mjs` | 寄养单状态与关键日期（待取起始、代管起始、最早可转待处置日），按“今天”计算 |
| `src/domain/billing.mjs` | 养护费结算：续寄链合并结算、大盆倍率、3 天保底、加价、整单取整 |
| `src/domain/transfer.mjs` | 转待处置的四项条件判断与差距说明 |
| `src/domain/rules.mjs` | 记录通知、登记出园、续寄、转待处置的前提状态与日期规则；详情页可办操作 |
| `src/domain/dates.mjs` | `YYYY-MM-DD` 日期计算、日历有效性、按时区取“今天”、中文日期显示 |
| `src/domain/decimal.mjs` | 精确十进制运算（BigInt）、金额文字格式、四舍五入到角 |
| `src/server/main.mjs` | 服务入口：读环境变量、执行迁移、同步配置账号、监听端口 |
| `src/server/app.mjs` | HTTP 应用 `createApp`：接口与页面路由、登录检查、查询参数检查、静态文件 |
| `src/server/api.mjs` | 各接口的处理函数与响应视图（列表摘要、详情） |
| `src/server/input.mjs` | 请求体的类型与形状检查，再交给登记规则与领域规则 |
| `src/server/repo.mjs` | 寄养单、盆栽、通知、出园、转待处置、续寄的 SQL；列表按状态筛选与分页 |
| `src/server/db.mjs` | 数据库连接池、迁移执行、事务 |
| `src/server/auth.mjs` | 口令散列、登录、会话解析与失效、会话 Cookie |
| `src/server/accounts.mjs` | 账号配置解析与同步（建立、更新、停用） |
| `src/server/clock.mjs` | “现在”与“今天”；测试时钟 |
| `src/server/http.mjs` | 错误类型、JSON 请求与响应、Cookie 解析、查询参数严格解析、安全响应头 |
| `src/server/log.mjs` | 单行 JSON 日志 |
| `public/` | 页面：`login.html`/`login.js`（登录）、`orders.html`/`orders.js`（寄养单列表）、`new.html`/`new.js`（新建寄养单）、`order.html`/`order.js`/`settlement.js`（寄养单详情与结算明细）、`app.js`（公用脚本：接口调用、日期显示、顶部栏、对话框）、`app.css` |
| `migrations/001_init.sql` | 建表脚本（账号、会话、寄养单、盆栽、取回通知） |
| `scripts/provision-test-accounts.mjs` | 测试环境准备：执行迁移并建核验账号 |
| `scripts/probe-db.sh` | 依赖 `db` 的探测脚本（平台在隔离环境中执行） |
| `docs/api.md` | 接口说明 |
| `docs/dependencies.json` | 依赖声明（数据库与密钥、配置项） |
| `docs/deployment.json` | 部署声明：服务 `web`、测试环境准备命令、测试身份、错误日志规则 |
| `Dockerfile`、`.dockerignore` | 服务镜像构建 |
| `tests/orders.test.mjs`、`tests/unit/` | 单元测试（`src/orders.mjs` 与 `src/domain/`、`src/server/input.mjs`、查询参数解析） |
| `tests/integration/` | 集成测试：连数据库、进程内启动服务、经 HTTP 调接口；公用 `helpers.mjs` |
| `tests/e2e/` | 端到端测试（Playwright）：`*.spec.mjs`、配置 `playwright.config.mjs`、公用 `support/env.mjs` |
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
| 开发依赖 | `@playwright/test` 1.65.1（端到端，只用 Chromium） | `package.json:19-21`；`tests/e2e/playwright.config.mjs:15` |
| 数据库 | PostgreSQL（依赖声明为容器镜像 `postgres:17-bookworm`） | `docs/dependencies.json`；`src/server/db.mjs` |
| HTTP | Node.js 内置 `node:http`，无 Web 框架 | `src/server/main.mjs:3`；`src/server/app.mjs` |
| 口令散列 | Node.js 内置 `node:crypto` 的 scrypt | `src/server/auth.mjs:3-10` |
| 单元与集成测试 | Node.js 内置 `node:test`、`node:assert/strict` | `tests/orders.test.mjs:1-2`；`tests/integration/helpers.mjs:5` |
| 前端 | 无框架、无构建；日期显示用浏览器自带 `Intl.DateTimeFormat`（`zh-CN`） | `public/app.js:28-35` |

## 构建、运行、测试命令

| 命令 | 作用 | 出处 |
| --- | --- | --- |
| `npm ci` | 安装依赖 | `README.md:40` |
| `npm start`（即 `node src/server/main.mjs`） | 执行数据库迁移、同步配置账号、监听端口 | `package.json:11`；`src/server/main.mjs` |
| `node scripts/provision-test-accounts.mjs` | 测试环境准备：执行迁移、建核验账号 | `README.md:42`；`docs/deployment.json` `testEnvironmentSetupCommands` |
| `npm test`（即 `node --test tests/orders.test.mjs tests/unit/`） | 单元测试，不需要数据库 | `package.json:12` |
| `npm run test:integration`（即 `node --test --test-concurrency=1 tests/integration/`） | 集成测试，需要 `AIDH_DEP_DB_*` 指向的数据库 | `package.json:13`；`tests/integration/helpers.mjs:24-31` |
| `npm run test:e2e`（即 `playwright test -c tests/e2e/playwright.config.mjs`） | 端到端测试，需要已部署的服务、测试时钟令牌与核验账号口令 | `package.json:14`；`tests/e2e/support/env.mjs:7-17` |
| `docker build`（`Dockerfile`） | 镜像：`npm ci --omit=dev`，复制 `src`、`public`、`migrations`，以 `node` 用户运行，暴露 8080 | `Dockerfile` |

没有前端构建步骤（`public/` 中的文件原样由服务读入内存提供，`src/server/app.mjs:69-74`）。

## 外部依赖和配置

外部服务只有 PostgreSQL（依赖名 `db`，`docs/dependencies.json`）：保存账号、会话、寄养单、盆栽、取回通知、出园、转待处置、续寄记录；服务启动时自动执行迁移（`src/server/main.mjs:22-29`；`src/server/db.mjs:48-77`）。

环境变量（只写名字与用途；取值由平台注入）：

| 名字 | 用途 | 缺少时 | 出处 |
| --- | --- | --- | --- |
| `AIDH_DEP_DB_ADDRESS`、`AIDH_DEP_DB_DATABASE`、`AIDH_DEP_DB_USER`、`AIDH_DEP_DB_PASSWORD` | 数据库地址（主机:端口，缺端口按 5432）、库名、用户、口令 | 启动失败退出 | `src/server/db.mjs:9`、`19-40`；`src/server/main.mjs:12-16` |
| `AIDH_DEP_DB_SSLMODE` | `disable` 不加密，其他取值要求 TLS 并校验证书 | 按 `disable`（`README.md:33` 把它与其他连接变量并列写“缺少时启动失败”，以代码为准：启动只检查前四个） | `src/server/db.mjs:9`、`28-35`；`README.md:33` |
| `AIDH_SECRET_ACCOUNTS` | 员工账号 JSON 数组 `[{login,name,role,password}]`，`role` 为 `frontdesk` 或 `supervisor`；启动时同步 | 只记警告，不同步 | `src/server/main.mjs:31-41`；`src/server/accounts.mjs:9-55`；`README.md:34` |
| `AIDH_CONFIG_NURSERY_TIME_ZONE` | 苗圃时区（IANA 名），决定“今天” | 按 `Asia/Shanghai`；不合法时启动失败 | `src/server/main.mjs:17-21` |
| `AIDH_SECRET_TEST_CLOCK_TOKEN` | 测试时钟令牌（见“只供测试的入口与开关”） | 测试时钟关闭 | `src/server/main.mjs:43-46`；`src/server/clock.mjs` |
| `PORT` | 监听端口 | 8080 | `src/server/main.mjs:47` |
| `AIDH_SECRET_E2E_FRONTDESK_PASSWORD`、`AIDH_SECRET_E2E_SUPERVISOR_PASSWORD` | 核验账号口令，只供测试环境准备命令与端到端测试 | 准备命令退出 | `scripts/provision-test-accounts.mjs:7-16`；`tests/e2e/support/env.mjs:9-17` |
| `AIDH_SERVICE_WEB_URL` | 端到端测试访问的服务地址 | 端到端测试报错 | `tests/e2e/support/env.mjs:7`；`tests/e2e/playwright.config.mjs:14` |

依赖与密钥的声明（名字、用途、哪些环境需要）在 `docs/dependencies.json`；服务、健康检查路径 `/healthz`、端口 8080、测试身份与错误日志规则（`level` 为 `error` 的日志）在 `docs/deployment.json`。

日志：每行一个 JSON 对象（`time`、`level`、`msg` 及字段）写到标准输出；每个请求记方法、路由名、状态码、耗时；不写口令、令牌、Cookie、请求体、单号、苗圃、姓名，错误只记类别与错误码（`src/server/log.mjs`；`src/server/app.mjs:159-168`）。

## 对外接口

### HTTP 通用约定

路由表在 `src/server/app.mjs:25-48`，处理函数在 `src/server/api.mjs`，接口说明在 `docs/api.md`。

- 请求与响应为 JSON；带请求体的接口要求 `Content-Type: application/json`（否则 415），请求体上限 64 KB（否则 413），必须是 JSON 对象（否则 400 `INVALID_JSON`）（`src/server/http.mjs:3`、`35-57`）。请求体中契约以外的字段不使用（`src/server/input.mjs:70-80`、`101-114`）。
- 除 `GET /healthz`、`POST /api/session`、`DELETE /api/session` 外，接口都要求已登录（`src/server/app.mjs:26-28`、`96-102`）。
- 处理顺序：测试时钟 → 路径中的单号解码（解码失败 404）→ 会话 → 查询参数 → 请求体 → 业务处理（`src/server/app.mjs:86-107`）。
- 查询参数严格解析：每个接口只接受自己声明的参数；未识别的参数名、同一参数出现多次、取值不合要求都返回 400 `INVALID_QUERY`，附 `param`、`reason`，不回显原值；多个问题时按声明顺序报第一个，未识别参数最后（`src/server/http.mjs:72-97`）。
- 错误体 `{ "error": { "code", "message", ...附加字段 } }`（`src/server/http.mjs:31-33`）。未预期的错误返回 500 `INTERNAL`“系统出错，请稍后再试”，日志只记错误类别（`src/server/app.mjs:159-166`）。
- 响应头带 `Content-Security-Policy`、`X-Content-Type-Options`、`Referrer-Policy`（`src/server/http.mjs:14-18`）；JSON 响应 `Cache-Control: no-store`（`src/server/http.mjs:20-29`）。
- 日期为 `YYYY-MM-DD`；金额为十进制文字：逐盆与明细金额去掉末尾 0（如 `"67.5"`、`"45"`），整单合计固定一位小数（如 `"27.0"`）（`src/domain/decimal.mjs:61-84`）。
- 状态取值：`boarding` 在养、`awaiting_pickup` 待取、`custody` 代管、`pending_disposal` 待处置、`closed` 已结束（`src/domain/status.mjs:6-14`）。

错误码一览：

| HTTP | `code` | 何时 | 附加字段 | 出处 |
| --- | --- | --- | --- | --- |
| 400 | `INVALID_JSON` | 请求体不是 JSON 或不是 JSON 对象 | — | `src/server/http.mjs:47-55` |
| 400 | `VALIDATION_FAILED` | 请求体字段不合要求，全部问题一并列出；`X-Test-Now` 不合法 | `problems: [{ field, message }]` | `src/server/api.mjs:45`；`src/server/clock.mjs:27-31` |
| 400 | `INVALID_QUERY` | 查询参数不合要求 | `param`、`reason` | `src/server/http.mjs:95-97` |
| 401 | `UNAUTHENTICATED` | 没有会话、会话无效或已过期（过期时清除 Cookie） | `reason`: `missing` / `expired` | `src/server/app.mjs:96-101`、`160-161` |
| 401 | `INVALID_CREDENTIALS` | 账号不存在、已停用或口令不对，消息固定“账号或密码不对，请重新输入” | — | `src/server/api.mjs:154` |
| 403 | `FORBIDDEN_ROLE` | 非主管转待处置，“只有主管能转待处置” | — | `src/server/api.mjs:261` |
| 403 | `TEST_CLOCK_FORBIDDEN` | 带了测试时钟请求头但令牌不对 | — | `src/server/clock.mjs:22-24` |
| 404 | `ORDER_NOT_FOUND` | 单号不存在或无法解码 | — | `src/server/api.mjs:46`；`src/server/app.mjs:91` |
| 404 | `NOT_FOUND` | 没有这个接口、页面或静态文件 | — | `src/server/app.mjs:135`、`144`、`152` |
| 405 | `METHOD_NOT_ALLOWED` | 路径存在、方法不对；非 GET/HEAD 访问页面路径 | — | `src/server/app.mjs:132`、`157` |
| 409 | `ORDER_STATE_CONFLICT` | 当前状态不能做这个操作 | `status` | `src/server/api.mjs:47`、`214-223`；`src/domain/rules.mjs:21-25` |
| 413 | `PAYLOAD_TOO_LARGE` | 请求体超过 64 KB | — | `src/server/http.mjs:44` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | 请求体不是 JSON 类型 | — | `src/server/http.mjs:37-39` |
| 422 | `TRANSFER_CONDITIONS_NOT_MET` | 转待处置条件不全满足 | `status`、`shortfalls: [{ key, message }]` | `src/server/api.mjs:265-269` |
| 500 | `INTERNAL` | 未预期的错误 | — | `src/server/app.mjs:163-164` |

### 接口列表

| 方法与路径 | 请求 | 成功响应 | 出处 |
| --- | --- | --- | --- |
| `GET /healthz` | — | 200 `{ ok: true }`；数据库不可用 503 `{ ok: false }`；不要求登录 | `src/server/app.mjs:50-57` |
| `POST /api/session` | `{ login, password }`（非空文字，否则 400“请填写账号”/“请填写密码”） | 200 `{ account }`，设置会话 Cookie | `src/server/api.mjs:150-156`；`src/server/input.mjs:116-121` |
| `DELETE /api/session` | — | 204，删除会话并清除 Cookie | `src/server/api.mjs:158-161` |
| `GET /api/me` | — | 200 `{ account, today, sessionIdleMinutes: 480 }` | `src/server/api.mjs:163-165` |
| `GET /api/orders` | 查询参数 `status`、`nursery`、`q`、`page`（见下） | 200 列表 | `src/server/api.mjs:19-32`、`169-185` |
| `POST /api/orders` | `{ id, nursery, orderedOn, checkIn, pickupDate, pots: [{ diameterCm, dailyPrice }] }` | 201 `OrderDetail` | `src/server/api.mjs:187-205` |
| `GET /api/orders/{id}` | — | 200 `OrderDetail` | `src/server/api.mjs:207-211` |
| `POST /api/orders/{id}/notices` | `{ date }` | 201 `OrderDetail` | `src/server/api.mjs:225-234` |
| `GET /api/orders/{id}/checkout-preview` | 查询参数 `date`（必填） | 200 `Settlement`，不改数据 | `src/server/api.mjs:34-43`、`236-246` |
| `POST /api/orders/{id}/checkout` | `{ date }` | 200 `OrderDetail` | `src/server/api.mjs:248-258` |
| `POST /api/orders/{id}/transfer` | `{}` | 200 `OrderDetail` | `src/server/api.mjs:260-274` |
| `POST /api/orders/{id}/renewals` | `{ newId, renewDate, pickupDate }` | 201 `OrderDetail`（续寄单） | `src/server/api.mjs:276-301` |

`Account` = `{ login, name, role: "frontdesk" | "supervisor", roleLabel: "前台" | "主管" }`（`src/server/auth.mjs:15`、`41-43`）。

`GET /api/orders` 的查询参数（`src/server/api.mjs:19-32`）：

| 参数 | 允许的取值 | 缺省 | 不合要求时的 `reason` |
| --- | --- | --- | --- |
| `status` | `all`、`boarding`、`awaiting_pickup`、`custody`、`pending_disposal`、`closed` | `all` | 必须是 all、boarding、awaiting_pickup、custody、pending_disposal、closed 之一 |
| `nursery` | 非空文字，苗圃代码精确匹配 | 全部苗圃 | 不能为空 |
| `q` | 非空文字，单号包含它（区分大小写，按字面；`strpos`） | 不查找 | 不能为空 |
| `page` | 匹配 `^[1-9][0-9]*$` | 1 | 必须是大于等于 1 的整数 |

列表响应：`{ items: [OrderSummary], total, page, pageSize: 20, pageCount, statusCounts: { all, boarding, awaiting_pickup, custody, pending_disposal, closed }, nurseries }`；按登记先后倒序（`seq DESC`）；状态在 SQL 中按今天计算后筛选、计数、分页；`statusCounts` 在 `nursery`、`q` 条件下统计；页码大于总页数时 `items` 为空；`nurseries` 为库中全部苗圃代码（`src/server/api.mjs:169-185`；`src/server/repo.mjs:4-12`、`124-165`）。

`OrderSummary` = `{ id, nursery, checkIn, pickupDate, potCount, status, statusLabel, renewedFrom, noteFacts, lastNotice: { date, count } | null }`；`noteFacts` = `{ checkIn, pickupDate, custodyFrom, custodyDay, transferEligible, transferredOn, transferredBy: { name } | null, checkedOutOn, renewedTo, renewedOn }`（`src/server/api.mjs:53-84`）。

`OrderDetail`（`src/server/api.mjs:99-140`）：`id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate`、`status`、`statusLabel`；`dates: { awaitingFrom, custodyFrom, earliestTransferDate }`；`custodyDay`（代管中为第几个代管养护日，否则 `null`）；`pots: [{ position, diameterCm, dailyPrice, large, multiplier, dailyBase, dailySurcharged }]`；`notices: [{ id, date, recordedBy: { name }, recordedAt, countsForTransfer }]`（按通知日期、记录先后排序，`src/server/repo.mjs:64-72`）；`transfer: { date, by: { name } } | null`；`transferCheck`（待取、代管时为 `{ conditions: [{ key, met, facts, text, detail }], allMet, shortfalls }`，否则 `null`）；`checkOut: { date, by: { name } } | null`；`renewedFrom`；`renewal: { to, date, by: { name } } | null`；`chain: [{ id, status, statusLabel, checkIn, endDate, endReason: "renewal" | "checkout" | null, current }]`；`settlement`（本单已出园时为出园时保存的结算快照，否则 `null`）；`settledAt`（本单已续寄且链尾已出园时为链尾单号）；`noteFacts`；`actions: { canCheckOut, canNotice, canRenew, canTransfer, transferDisabledReason }`。

`Settlement`（`src/domain/billing.mjs:26-99`）：`{ total, unroundedTotal, merged, checkOutDate, totalCareDays, minimum: { applied, topUpDays, potAmounts }, pots: [{ position, diameterCm, dailyPrice, multiplier, baseDays, surchargedDays, amount }], segments: [{ orderId, checkIn, endDate, endReason, careDays, rows: [{ from, to, status, statusLabel, days, surcharged, potAmounts }] }] }`。

`GET /api/orders/{id}/checkout-preview` 的查询参数 `date`：必填，`YYYY-MM-DD` 且日历上存在；不合要求或不满足出园日规则时 400 `INVALID_QUERY`，`param: "date"`，`reason` 为规则消息（`src/server/api.mjs:34-43`、`236-246`）。其他接口不接受任何查询参数（`src/server/app.mjs:103`）。

### 请求体校验与消息原文

`POST /api/orders`（`src/server/input.mjs:27-82`；`src/orders.mjs:11-41`；`src/server/api.mjs:187-205`），按“类型检查 → 现有登记规则 → 单号重复”列出全部问题：

| 字段 | 接受 | 不合要求时的消息 |
| --- | --- | --- |
| `id`、`nursery` | 非空文字 | 缺少：`缺少 {字段}`；非文字：`{字段} 必须是文字` |
| `orderedOn`、`checkIn`、`pickupDate` | 文字，`YYYY-MM-DD` 且日历上存在 | 缺少：`缺少 {字段}`；其他：`{字段} 不是 YYYY-MM-DD 格式` |
| `pickupDate` 与 `checkIn` | 约定取回日不早于进园日 | `约定取回日不能早于进园日` |
| `pots` | 非空数组 | `至少要有一盆`（`field: "pots"`） |
| `pots[i]` | 对象；`diameterCm`、`dailyPrice` 为有限 JSON 数字或匹配 `^\d+(\.\d+)?$` 的文字，且大于 0 | `每盆要有大于 0 的盆径和日单价`（`field: "pots[i]"`） |
| `id` 重复 | 不能与已有单号（含续寄单号）相同 | `寄养单 {id} 已存在`；同一单号并发保存时只有一个成功，另一个同样 400 |

盆径、日单价规范化为普通十进制文字后保存（`src/server/input.mjs:16-20`；`src/domain/decimal.mjs:87-108`）。

其他修改接口（全部在事务中先以 `FOR UPDATE` 锁住该单，再判断前提状态，`src/server/api.mjs:214-223`；`src/server/repo.mjs:41-49`）：

| 接口 | 允许的当前状态（否则 409） | 400 的消息原文 | 出处 |
| --- | --- | --- | --- |
| 记录通知 | 在养、待取、代管、待处置 | `缺少 通知日期`；`通知日期 不是 YYYY-MM-DD 格式`；`通知日期不能早于进园日`；`通知日期不能晚于今天` | `src/domain/rules.mjs:13-18`、`27-32`；`src/server/input.mjs:84-93` |
| 登记出园、出园预览 | 在养、待取、代管、待处置 | `缺少 出园日`；`出园日 不是 YYYY-MM-DD 格式`；`出园日不能早于进园日`；`出园日不能晚于今天`；`出园日不能早于转待处置日` | `src/domain/rules.mjs:34-41`；`src/server/input.mjs:95-98` |
| 转待处置 | 主管（否则 403，先于其他判断）；未结束（否则 409）；四项条件（否则 422） | — | `src/server/api.mjs:260-274`；`src/domain/transfer.mjs` |
| 续寄 | 待取、代管、待处置 | `缺少 续寄单号`；`续寄单号 必须是文字`；`寄养单 {单号} 已存在`；`缺少 续寄日`/`缺少 新的约定取回日`；`… 不是 YYYY-MM-DD 格式`；`续寄日不能早于原单约定取回日`；`续寄日不能晚于今天`；`续寄日不能早于转待处置日`；`新的约定取回日不能早于续寄日`（按单号、续寄日、新的约定取回日的顺序列出） | `src/domain/rules.mjs:44-56`；`src/server/input.mjs:101-114`；`src/server/api.mjs:276-301` |

409 的消息：已结束时“该单已结束，不能{操作}”，其他状态“该单当前状态是“{状态}”，不能{操作}”（`src/domain/rules.mjs:6-25`）。

没有修改寄养单字段、删除寄养单、删除或修改通知、撤销出园、撤销转待处置、账号管理的接口（`src/server/app.mjs:25-41`）。

### 模块接口 `src/orders.mjs`

供调用方直接 `import`，数据存在调用方传入的内存存储对象中；网页服务只用其中的 `orderProblems`（`src/server/input.mjs:4`）。

| 函数 | 行为 | 出处 |
| --- | --- | --- |
| `createStore()` | 返回 `{ orders: Map }`，键为单号 | `src/orders.mjs:5-7` |
| `orderProblems(input)` | 按登记规则返回全部问题 `[{ field, message }]`：先“缺少”，再日期格式（只做 `YYYY-MM-DD` 正则，不查日历有效性；已缺少的字段不再报格式），再约定取回日不早于进园日，再盆栽 | `src/orders.mjs:11-41` |
| `createOrder(store, input)` | 有问题时抛出第一个问题消息的 `Error`；单号已存在抛出 `寄养单 {id} 已存在`；保存 `input` 的浅拷贝，`checkOut` 置 `null`，`pots` 逐项拷贝；返回保存的对象 | `src/orders.mjs:43-58` |
| `findOrder(store, id)` | 返回存储中的对象，没有时 `null` | `src/orders.mjs:60-62` |
| `listOrders(store, nursery)` | `nursery` 为假值时返回全部，否则精确匹配；按登记顺序 | `src/orders.mjs:64-66` |

## 数据模型

PostgreSQL 表由 `migrations/001_init.sql` 定义；迁移记录表 `schema_migrations` 由 `src/server/db.mjs:51-53` 创建。迁移按文件名序号执行，每个文件一个事务，用咨询锁防止并发执行（`src/server/db.mjs:48-77`）。`date` 列按 `YYYY-MM-DD` 文字读出，不转成 JS 日期（`src/server/db.mjs:11-17`）。

| 表 | 是什么 | 主要字段与约束 | 出处 |
| --- | --- | --- | --- |
| `accounts` | 员工账号 | `login` 主键；`name`；`role` 取 `frontdesk`/`supervisor`；`password_hash`（scrypt）；`source` 取 `config`（配置同步）/`test-setup`（测试环境准备）；`disabled`；`updated_at` | `migrations/001_init.sql:3-11` |
| `sessions` | 登录会话 | `token_hash`（令牌的 SHA-256）主键；`login` 引用账号（级联删除）；`created_at`；`last_seen_at` | `migrations/001_init.sql:13-19`；`src/server/auth.mjs:39`、`54` |
| `orders` | 寄养单（含续寄单） | `seq` 自增（列表排序）；`id` 单号主键；`nursery`；`ordered_on`、`check_in`、`pickup_date`；`created_at`、`created_by`；`renewed_from`、`renewed_to`（互相引用、各自唯一）、`renewed_on`、`renewed_by`；`checked_out_on`、`checked_out_by`；`transferred_on`、`transferred_by`；`settlement`（jsonb，出园时的结算快照）。约束：约定取回日不早于进园日；`renewed_to` 与 `renewed_on` 同时有或同时无；`checked_out_on` 与 `settlement` 同时有或同时无；不能既出园又续寄 | `migrations/001_init.sql:21-46` |
| `pots` | 寄养单的盆栽 | 主键 (`order_id`, `position`)；`diameter_cm`、`daily_price` 为 `numeric`，大于 0 且非无穷；随寄养单级联删除 | `migrations/001_init.sql:48-54` |
| `notices` | 取回通知记录 | `id` 自增主键；`order_id`（级联删除）；`notice_date`；`recorded_by`；`recorded_at` | `migrations/001_init.sql:56-63` |

状态不入库，按“今天”由 `src/domain/status.mjs:33-40`（读单张）与 `src/server/repo.mjs:7-12`（列表 SQL）两处同样的规则计算。

`src/orders.mjs` 另有一个进程内存储（`createStore()` 返回的 `Map`），不持久化，网页服务不使用（`src/orders.mjs:5-7`）。寄养单对象示例见 `README.md:13-23`。

说明文档与代码的差异（以代码为准）：

- `README.md:21` 写日单价“元，两位小数”；代码不限制小数位数，只要求大于 0（`src/orders.mjs:35`；`src/server/input.mjs:16-25`；`migrations/001_init.sql:52`）。新建页的日单价输入框步长为 0.01（`public/new.js:42`）。
- `README.md:25` 写日期“按苗圃所在地的日历日”；`src/orders.mjs` 只做 `YYYY-MM-DD` 正则匹配（`src/orders.mjs:3`、`21-26`），网页服务在接口层另查日历有效性并按 `AIDH_CONFIG_NURSERY_TIME_ZONE` 取“今天”（`src/server/input.mjs:38-45`、`84-88`；`src/server/clock.mjs`）。

## 可测性约定

关键控件的角色与名称（页面元素由 `public/*.js` 生成）：

| 页面 | 控件（角色：名称） | 出处 |
| --- | --- | --- |
| 登录 `/login` | 文本框：账号；密码框：密码（标签“密码”）；按钮：登录；提示 `role=alert` | `public/login.html:14-17`；`public/login.js:17-19` |
| 顶部栏（登录后各页） | 导航“主导航”内链接：寄养单、新建寄养单；`aria-label="当前账号"` 的元素显示姓名与角色（前台/主管）；按钮：退出；文字“今天：{日期}” | `public/app.js:114-125` |
| 寄养单列表 `/orders` | 标签页列表“按状态筛选”，标签页：全部、在养、待取、代管、待处置、已结束（各带张数）；搜索框“按单号查找”；下拉框“苗圃”；按钮：查找；表格“寄养单列表”（列：单号、苗圃、进园日、约定取回日、盆数、状态、说明、最近通知、查看）；链接“查看 {单号}”；`role=status` 的“共 N 张”；导航“分页”内“第 n 页”、上一页、下一页；“可转待处置”标签 | `public/orders.js:43-111`；`public/app.js:78-80` |
| 新建寄养单 `/orders/new` | 带标签的输入框：单号、苗圃、下单日期、进园日、约定取回日；表格“盆栽”；数字框“第 n 盆盆径（厘米）”“第 n 盆日单价（元）”；按钮：删除第 n 盆、＋ 再加一盆、保存；链接：取消；保存失败时 `role=alert`“没有保存，请修改以下问题” | `public/new.js:13-22`、`29-51`、`53-67`、`76-93` |
| 寄养单详情 `/orders/{id}` | 一级标题为单号；`aria-label="状态"` 的状态标记；按钮：续寄、登记出园；区域：续寄链、基本信息、盆栽、结算明细（或“结算”）、取回通知记录、转待处置；按钮：＋ 记录通知；列表“通知记录”；列表“转待处置条件”（每项“满足/不满足”）；按钮：转为待处置 | `public/order.js:29-134` |
| 详情页对话框 | 对话框“记录通知”（日期框“通知日期”，按钮“保存通知”）；“登记出园”（日期框“出园日”，结算预览，按钮“确认出园”）；“续寄”（“续寄单号”“续寄日”“新的约定取回日”，按钮“确认续寄”）；“确认转为待处置”（按钮“确认转入”）；各有按钮“取消”，Esc 关闭 | `public/order.js:154-318`；`public/app.js:133-150` |
| 结算明细 | `aria-label="整单合计"`、`aria-label="逐盆相加"`；表格“每盆小计”“按日期的明细”；加价行标签“加价 ×2”；保底行“保底补足” | `public/settlement.js:5-70` |

造数与清理：

- 端到端测试经公开接口造数：`apiAs`/`seed` 以指定账号、指定“今天”调用接口，`createOrder`、`addNotices` 建单与记通知；单号以每次运行唯一的前缀 `E2E{运行号}{用例号}` 开头（`tests/e2e/support/env.mjs:19-21`、`41-88`）。
- 端到端测试清理：直连测试库，按单号前缀删除 `orders`，盆栽与通知随之级联删除（`tests/e2e/support/env.mjs:90-109`）。
- 集成测试：每次在数据库中建独立 schema、迁移、建两个账号，进程内启动服务；结束时删除该 schema（`tests/integration/helpers.mjs:22-47`）；单号用 `uid()` 生成（`tests/integration/helpers.mjs:90-93`）。
- 单元测试：`createStore()` 建独立的内存存储（`tests/orders.test.mjs`）；`src/domain/` 为纯函数，直接调用（`tests/unit/`）。

测试身份：

| 身份 | 角色 | 建立方式 | 出处 |
| --- | --- | --- | --- |
| `e2e-frontdesk`（姓名“核验前台”） | 前台 | `scripts/provision-test-accounts.mjs` 以 `source = 'test-setup'` 建立，口令取 `AIDH_SECRET_E2E_FRONTDESK_PASSWORD` | `scripts/provision-test-accounts.mjs:7-24`；`docs/deployment.json` `testIdentities` |
| `e2e-supervisor`（姓名“核验主管”） | 主管 | 同上，口令取 `AIDH_SECRET_E2E_SUPERVISOR_PASSWORD` | 同上 |
| `it-front`（“测试前台”）、`it-sup`（“测试主管”） | 前台、主管 | 集成测试在自己的 schema 中建立，口令每次随机生成 | `tests/integration/helpers.mjs:13-18`、`33` |

端到端用例的默认时刻为苗圃所在地（`+08:00`）当天 9 点，改“今天”后重新登录（`tests/e2e/support/env.mjs:23-38`）。项目冒烟集由平台写在 `.ai-delivery/smoke/`（清单 `index.json`），受保护，用于部署后的端到端冒烟。

## 代码约定

- 领域规则放 `src/domain/`，纯函数、不访问数据库；HTTP 与数据库放 `src/server/`：`src/domain/*.mjs`、`src/server/*.mjs`。
- 日期一律是 `YYYY-MM-DD` 文字，计算时换成日序号：`src/domain/dates.mjs`。
- 金额全程用精确十进制，不用浮点，只在整单合计时取整：`src/domain/decimal.mjs`、`src/domain/billing.mjs`。
- 接口处理函数收 `ctx`，返回 `{ status, body, headers? }` 或抛出 `HttpError`：`src/server/api.mjs:1-2`、`src/server/http.mjs:5-12`。
- 修改操作在事务中先锁住该单再判断：`src/server/api.mjs:214-223`、`src/server/db.mjs:79-92`。
- 请求体问题一次列全，以 `[{ field, message }]` 返回：`src/server/input.mjs`、`src/server/api.mjs:45`。
- 日志单行 JSON，不写客户内容与凭据：`src/server/log.mjs`。
- 页面元素用 `h()` 构造，数据一律以文本写入：`public/app.js:5-26`。
- 测试命名为 `*.test.mjs`（单元、集成）与 `*.spec.mjs`（端到端），测试名用中文描述业务规则：`tests/`。

## 只供测试的入口与开关

| 入口或开关 | 说明 | 出处 |
| --- | --- | --- |
| 测试时钟 | 配置了 `AIDH_SECRET_TEST_CLOCK_TOKEN` 时开启：请求头 `X-Test-Clock-Token`（令牌）与 `X-Test-Now`（带时区的 ISO 8601 时刻）按请求指定“现在”，影响状态、日期上下限、转入日期与会话有效期；令牌不对 403 `TEST_CLOCK_FORBIDDEN`，时刻不合法 400。未配置时这两个头被忽略。依赖声明中标为只在测试环境提供 | `src/server/clock.mjs`；`src/server/main.mjs:43-46`；`docs/dependencies.json`（`TEST_CLOCK_TOKEN`，`testOnly`）；`docs/api.md:42-44` |
| 测试环境准备命令 | `node scripts/provision-test-accounts.mjs`：执行迁移并建核验账号 `e2e-frontdesk`、`e2e-supervisor`，可重复执行 | `scripts/provision-test-accounts.mjs`；`docs/deployment.json` |
| 账号来源 `test-setup` | 测试环境准备建的账号不受配置账号同步的停用影响（停用只针对 `source = 'config'`） | `src/server/accounts.mjs:45-55`；`migrations/001_init.sql:8` |
| `createApp` 的 `realNow` 参数 | 进程内启动时可注入“现在”的取值函数；服务入口不传 | `src/server/app.mjs:67`；`src/server/clock.mjs:12`；`src/server/main.mjs:46` |
| `setLogSink` | 替换日志输出目标，集成测试用来收集日志 | `src/server/log.mjs:5-9`；`tests/integration/helpers.mjs:34` |

没有只供测试的页面。

# 二、产品层

## 角色与权限

| 角色 | 能做什么 | 出处 |
| --- | --- | --- |
| 未登录 | 只能打开登录页；打开其他页面转到登录页，调用接口返回 401 | `src/server/app.mjs:96-102`、`109-120` |
| 前台（`frontdesk`） | 查看所有苗圃的寄养单列表与详情、新建寄养单、记录取回通知、登记出园、办理续寄；不能转待处置（按钮不可用，接口 403“只有主管能转待处置”） | `src/server/api.mjs:169-301`；`src/domain/rules.mjs:58-71`；`public/order.js:130-131` |
| 主管（`supervisor`） | 前台的全部操作，另外能转待处置 | `src/server/api.mjs:260-261`；`src/domain/rules.mjs:58-71` |

- 账号事先配置，没有账号管理页面：服务启动时按 `AIDH_SECRET_ACCOUNTS` 建立或更新账号，不在列表中的配置账号被停用并结束其会话；口令变更时结束该账号已有会话（`src/server/accounts.mjs:30-55`）。
- 所有账号都能看、能办所有苗圃的单子，没有按苗圃的权限限制（`src/server/repo.mjs:130-165`；`src/server/api.mjs` 中无苗圃权限判断）。
- 登录：账号不存在、已停用或口令不对时提示“账号或密码不对，请重新输入”，不区分原因；输错口令不锁定账号（`src/server/auth.mjs:45-56`；`src/server/api.mjs:150-156`）。
- 会话：距上次已登录的请求超过 8 小时（480 分钟）失效，需重新登录，登录页提示“登录已过期，请重新登录”；每次已登录的请求续期（`src/server/auth.mjs:13`、`59-78`；`public/login.js:21-22`）。退出后回到登录页（`public/app.js:126-129`）。
- 登录后顶部栏显示当前账号的姓名和角色（前台/主管）（`public/app.js:121-123`）。

## 页面与入口

| 页面 | 地址 | 内容 | 出处 |
| --- | --- | --- | --- |
| 登录 | `/login` | 账号、密码、登录；登录后回到原来要打开的站内页面，缺省回列表 | `public/login.html`；`public/login.js` |
| 寄养单列表 | `/orders`（`/` 转到这里） | 按状态标签筛选（全部、在养、待取、代管、待处置、已结束，各带张数）、按苗圃筛选、按单号查找；每页 20 张，新登记的在前；每行单号（续寄单另显示“续自 {原单号}”）、苗圃、进园日、约定取回日、盆数、状态、说明、最近通知（日期与共几次）、查看；满足转待处置全部条件的代管单显示“可转待处置” | `public/orders.js`；`src/server/app.mjs:137-140`；`src/server/repo.mjs:4` |
| 新建寄养单 | `/orders/new` | 单号、苗圃（可从已有苗圃中选）、下单日期（默认今天）、进园日（默认今天）、约定取回日、盆栽（可加减行，盆径 40 厘米及以上提示“大盆，日单价按 1.5 倍计”）；保存后回列表并提示状态 | `public/new.js` |
| 寄养单详情 | `/orders/{单号}` | 状态与状态说明、续寄链、基本信息（含待取、代管起始日）、盆栽（每日原价与加价金额）、结算明细或结算说明、取回通知记录、转待处置条件与操作；按钮续寄、登记出园、记录通知、转为待处置按可办操作显示 | `public/order.js`；`public/settlement.js` |

页面都要求登录，未登录时转到 `/login?next=…`（`src/server/app.mjs:43-48`、`109-120`）。页面上的日期用 `Intl.DateTimeFormat`（`zh-CN`）显示为“2026年12月2日”“12月10日”（`public/app.js:28-40`）。

## 业务规则

### 登记

1. 登记寄养单要有单号、苗圃代码、下单日期、进园日、约定取回日，至少一盆，每盆盆径（厘米）和日单价（元）都大于 0（`src/orders.mjs:11-41`；单位见 `README.md:21`）。
2. 日期为 `YYYY-MM-DD`；经网页服务登记时还须是日历上存在的日期（`src/server/input.mjs:38-45`）；`src/orders.mjs` 直接调用时只查格式（`src/orders.mjs:21-26`）。
3. 约定取回日不能早于进园日，可以同一天；下单日期与其他日期之间没有先后限制；进园日可以晚于今天（`src/orders.mjs:28-30`）。
4. 单号在全系统唯一，不区分苗圃，续寄单号也计在内；单号、苗圃不校验格式（`src/server/api.mjs:187-205`；`migrations/001_init.sql:23`）。
5. 盆数、盆径、日单价没有上限，日单价不限小数位数（`src/orders.mjs:31-39`；`src/server/input.mjs:16-25`）。请求体上限 64 KB（`src/server/http.mjs:3`）。
6. 新登记的单子没有出园日（`src/orders.mjs:55`；`src/server/repo.mjs:93-104`）。

### 状态

7. 状态五种：在养、待取、代管、待处置、已结束，按苗圃所在地的“今天”自动判断，不需要人修改，只往后走（`src/domain/status.mjs:33-40`；`src/server/repo.mjs:7-12`）：
   - 已出园或已续寄的单子为已结束；
   - 已转待处置的为待处置；
   - 约定取回日之后第 8 天（约定取回日 + 8）起为代管；
   - 约定取回日当天起为待取；
   - 其余为在养（包括进园日晚于今天的单子）。
8. “今天”按 `AIDH_CONFIG_NURSERY_TIME_ZONE`（缺省 `Asia/Shanghai`）的日历日确定（`src/server/clock.mjs`；`src/server/main.mjs:17`）。

### 结算（登记出园）

9. 养护日：进园当天不计，出园当天计（`src/domain/billing.mjs:38-42`）。
10. 大盆：盆径 40 厘米及以上，日单价按 1.5 倍（`src/domain/billing.mjs:8-17`）。
11. 加价：处于代管或待处置的养护日，日单价翻倍，与大盆倍率相乘；每个养护日按当天的状态计价（`src/domain/billing.mjs:19-22`、`58-66`；`src/domain/status.mjs:16`、`42-47`）。
12. 3 天保底：整单（续寄链按全链）养护日合计不足 3 个时补足到 3 个，补足部分按原价与大盆倍率计，不翻倍；进园当天出园（0 个养护日）同样按 3 个计（`src/domain/billing.mjs:7`、`72-78`）。
13. 取整：逐盆金额不取整，按实际值去掉末尾 0 显示；整单合计只在最后四舍五入到角（分位满 5 进一角），固定一位小数显示（`src/domain/billing.mjs:80-82`；`src/domain/decimal.mjs:61-84`）。节假日没有特殊处理（`src/domain/billing.mjs` 中无日历节假日判断）。
14. 出园日不能早于进园日、不能晚于今天；已转待处置的单子不能早于转待处置日（`src/domain/rules.mjs:34-41`）。在养、待取、代管、待处置的单子都可以登记出园（`src/domain/rules.mjs:13-18`）。
15. 登记出园前可预览结算（不改数据）；确认后单子进入已结束，结算结果保存为快照，不能撤销（`src/server/api.mjs:236-258`；`public/order.js:178-231`）。系统不收款，页面提示按整单合计线下收取（`public/order.js:189`、`222`）。
16. 结算明细显示整单合计、逐盆相加、每盆小计（倍率、原价养护日数、加价养护日数、金额），以及按日期分段的明细（当时状态、天数、是否“加价 ×2”、每盆金额）和保底补足行（`public/settlement.js`）。

### 取回通知记录

17. 在养、待取、代管、待处置的单子都可以记录通知；已结束的不能（`src/domain/rules.mjs:13-18`）。
18. 只记日期，默认今天，可补记过去的日期；不早于进园日、不晚于今天；同一天可记多条；只能追加，不能删除或修改；显示记录人姓名（`src/domain/rules.mjs:27-32`；`src/server/app.mjs:25-41`；`public/order.js:105-114`、`154-176`）。
19. 早于约定取回日的通知在详情页标为“早于约定取回日，转待处置时不计”（`src/server/api.mjs:116`；`public/order.js:111`）。

### 转待处置

20. 只有主管能操作；下列条件全部满足才转，转入日期为当天，记录操作人（`src/server/api.mjs:260-274`；`src/domain/transfer.mjs:18-85`）：
    - 当前状态为代管；
    - 今天是第 31 个代管养护日或之后（即约定取回日 + 38 天起）（`src/domain/status.mjs:29-31`、`50-53`）；
    - 日期在约定取回日当天及之后的通知至少 2 次；
    - 这些通知中最早与最晚两次相差不少于 5 天。
21. 不满足时不转，单子保持原状态，逐项说明还差什么：代管养护日还差几天及最早可转日期、还差几次通知（并列出不计的早期通知）、两次通知相隔还差几天（`src/domain/transfer.mjs:30-85`；`public/order.js:285-290`）。
22. 转入后不能退回；只需确认，不填原因（`public/order.js:302-307`；`src/server/app.mjs:25-41` 无撤销接口）。

### 续寄

23. 待取、代管、待处置的单子可以续寄；填续寄单号、续寄日、新的约定取回日（`src/domain/rules.mjs:13-18`；`src/server/input.mjs:101-114`）。
24. 续寄日默认今天，不早于原单约定取回日、不晚于今天，已转待处置的不早于转待处置日；新的约定取回日不早于续寄日，可以同一天（`src/domain/rules.mjs:44-56`；`public/order.js:233-240`）。
25. 续寄单：苗圃同原单，下单日期与进园日取续寄日，盆栽（盆径、日单价、序号）复制原单；单号与新建寄养单同样须唯一。原单记录续寄到哪张单、续寄日与办理人，进入已结束（`src/server/api.mjs:276-301`）。
26. 续寄单按自己的约定取回日重新判断在养、待取、代管；转待处置只看续寄单自己的代管日和通知（`src/domain/status.mjs:33-40`；`src/server/api.mjs:263-264`）。
27. 续寄时不收费；从链尾出园时整条续寄链合并结算：各段分别按当时状态计价（原单养护日截止到续寄日，含当天），续寄前已发生的加价照收，3 天保底按全链总养护日判断，整单只取整一次（`src/domain/billing.mjs:26-99`；`src/server/api.mjs:142-146`）。原单详情显示续寄到哪张单，链尾出园后显示在哪张单合并结算（`src/server/api.mjs:121-136`；`public/order.js:92-97`）。

### 列表

28. 默认显示全部状态（含已结束），按登记先后倒序，每页 20 张；可按状态、苗圃（精确匹配）、单号（包含，区分大小写）筛选；筛选条件不合要求时不显示列表，提示是哪个条件、什么原因（`src/server/repo.mjs:4`、`130-165`；`src/server/api.mjs:19-32`；`public/orders.js:18-26`）。
29. 列表“说明”栏：在养显示进园日或离约定取回日还有几天；待取显示待取第几天及代管起始日；代管显示代管第几天（第 31 天起注明“天数已够转待处置”）；待处置显示何日由谁转入；已结束显示何日出园或续寄到哪张单（`public/app.js:85-96`）。
