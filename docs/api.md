# 盆栽寄养 · 接口说明

与编码计划（`.ai-delivery/features/001-v1/plan.md`）第六节一致；本文件随代码维护，供核验与后续交付查阅。
实现位置：路由 `src/server/app.mjs`，处理 `src/server/api.mjs`，输入检查 `src/server/input.mjs`，业务规则 `src/domain/`。

## 1. 通用约定

- 基础路径 `/api`；请求与响应为 `application/json; charset=utf-8`。带请求体的 `POST` 必须带 `Content-Type: application/json`（否则 415），请求体上限 64 KB（否则 413），必须是 JSON 对象（否则 400 `INVALID_JSON`）。
- 登录后服务端设置 Cookie `pb_session`（`HttpOnly; Secure; SameSite=Lax; Path=/`）。除 `POST /api/session`、`DELETE /api/session` 与 `GET /healthz` 外，全部接口要求已登录。
- 会话：距上次已登录的请求超过 8 小时（480 分钟）失效，返回 401 `UNAUTHENTICATED`，`reason: "expired"`；每次已登录的请求续期。
- 日期为 `YYYY-MM-DD`（苗圃所在地日历日）；金额为十进制文字：逐盆与明细金额去掉末尾 0（`"67.5"`、`"45"`、`"18.675"`），整单合计固定一位小数（`"27.0"`）。
- 状态取值：`boarding` 在养、`awaiting_pickup` 待取、`custody` 代管、`pending_disposal` 待处置、`closed` 已结束。
- 请求体中契约以外的字段丢弃。
- 错误体：`{ "error": { "code", "message", ...附加字段 } }`。

| HTTP | `code` | 何时 | 附加字段 |
| --- | --- | --- | --- |
| 400 | `INVALID_JSON` | 请求体不是 JSON 对象 | — |
| 400 | `VALIDATION_FAILED` | 请求体字段不合要求（全部问题一并列出） | `problems: [{ field, message }]` |
| 400 | `INVALID_QUERY` | 查询参数不合要求 | `param`、`reason`（不回显原值） |
| 401 | `UNAUTHENTICATED` | 没有会话、会话无效或已过期 | `reason`: `missing` / `expired` |
| 401 | `INVALID_CREDENTIALS` | 账号不存在、已停用或口令不对；消息固定“账号或密码不对，请重新输入” | — |
| 403 | `FORBIDDEN_ROLE` | 前台账号转待处置；“只有主管能转待处置” | — |
| 403 | `TEST_CLOCK_FORBIDDEN` | 带了测试时钟头但令牌不对 | — |
| 404 | `ORDER_NOT_FOUND` / `NOT_FOUND` | 单号不存在 / 路径不存在 | — |
| 405 | `METHOD_NOT_ALLOWED` | 路径存在、方法不对 | — |
| 409 | `ORDER_STATE_CONFLICT` | 该单当前状态不能做这个操作（如“该单已结束，不能登记出园”） | `status` |
| 413 / 415 | `PAYLOAD_TOO_LARGE` / `UNSUPPORTED_MEDIA_TYPE` | | — |
| 422 | `TRANSFER_CONDITIONS_NOT_MET` | 转待处置条件不全满足 | `status`、`shortfalls: [{ key, message }]` |
| 500 | `INTERNAL` | 未预期的错误；“系统出错，请稍后再试” | — |

### 查询参数（全部接口统一）

每个接口只接受下表的参数；**未识别的参数名一律拒绝**（400 `INVALID_QUERY`，`reason` “不认识的参数”）；同一参数出现不止一次：“只能出现一次”。多个问题时报第一个（按表中顺序，未识别参数最后）。查询参数检查在登录检查之后、业务处理之前。

| 接口 | 参数 |
| --- | --- |
| `GET /api/orders` | `status`、`nursery`、`q`、`page` |
| `GET /api/orders/{id}/checkout-preview` | `date` |
| 其他全部接口 | 无 |

### 测试时钟（只在测试环境）

服务配置了 `AIDH_SECRET_TEST_CLOCK_TOKEN` 时，请求头 `X-Test-Clock-Token`（令牌）与 `X-Test-Now`（带时区的 ISO 8601 时刻，如 `2027-01-17T09:00:00+08:00`）按请求指定“现在”，影响状态、日期上限、转入日期与会话有效期。令牌不对 403，时刻不合法 400。没有配置令牌时这两个头被忽略。

## 2. 健康检查与登录

- `GET /healthz` → 200 `{"ok":true}`；数据库不可用 503 `{"ok":false}`。
- `POST /api/session` `{ login, password }` → 200 `{ account }` 并设置 Cookie；缺失或空串 400（“请填写账号”/“请填写密码”）；401 `INVALID_CREDENTIALS`。不锁定账号。
- `DELETE /api/session` → 204，清除 Cookie。
- `GET /api/me` → 200 `{ account, today, sessionIdleMinutes: 480 }`。

`Account` = `{ login, name, role: "frontdesk"|"supervisor", roleLabel: "前台"|"主管" }`。

## 3. 新建寄养单

`POST /api/orders`：`{ id, nursery, orderedOn, checkIn, pickupDate, pots: [{ diameterCm, dailyPrice }] }` → 201 `OrderDetail`。

校验顺序：类型检查 → 现有登记规则（消息原文：`缺少 {字段}`、`{字段} 不是 YYYY-MM-DD 格式`、`约定取回日不能早于进园日`、`至少要有一盆`、`每盆要有大于 0 的盆径和日单价`）→ 单号重复（`寄养单 {单号} 已存在`）。

| 字段 | 接受 | 不合要求时 |
| --- | --- | --- |
| `id`、`nursery` | 文字 | 非文字：“{字段} 必须是文字” |
| 三个日期 | 文字，`YYYY-MM-DD` 且日历上存在 | “{字段} 不是 YYYY-MM-DD 格式” |
| `pots[i]` | 对象；`diameterCm`、`dailyPrice` 为有限 JSON 数字或匹配 `^\d+(\.\d+)?$` 的文字，且大于 0 | “每盆要有大于 0 的盆径和日单价”（`field: "pots[i]"`） |

盆径、日单价规范化为普通十进制文字后保存（`1e-7` → `"0.0000001"`）。同一单号同时保存时只有一个成功，另一个 400“寄养单 {单号} 已存在”。

## 4. 寄养单列表

`GET /api/orders`

| 参数 | 允许的取值 | 缺省 | 不合要求时的 `reason` |
| --- | --- | --- | --- |
| `status` | `all`、`boarding`、`awaiting_pickup`、`custody`、`pending_disposal`、`closed` | `all` | 必须是 all、boarding、awaiting_pickup、custody、pending_disposal、closed 之一 |
| `nursery` | 非空文字，精确匹配 | 全部苗圃 | 不能为空 |
| `q` | 非空文字，单号包含它（区分大小写，按字面） | 不查找 | 不能为空 |
| `page` | `^[1-9][0-9]*$` | 1 | 必须是大于等于 1 的整数 |

响应 200：`{ items: [OrderSummary], total, page, pageSize: 20, pageCount, statusCounts: { all, boarding, awaiting_pickup, custody, pending_disposal, closed }, nurseries: [...] }`。按登记先后倒序；`statusCounts` 在 `nursery`、`q` 条件下统计；页码大于总页数时 `items` 为空。

`OrderSummary`：`{ id, nursery, checkIn, pickupDate, potCount, status, statusLabel, renewedFrom, noteFacts, lastNotice: { date, count } | null }`；
`noteFacts`：`{ checkIn, pickupDate, custodyFrom, custodyDay, transferEligible, transferredOn, transferredBy: { name } | null, checkedOutOn, renewedTo, renewedOn }`（`transferredBy` 为本次补充的只读展示字段，页面“说明”栏用于“某日由某某转入”）。

## 5. 寄养单详情

`GET /api/orders/{id}` → 200 `OrderDetail`；404 `ORDER_NOT_FOUND`。

| 字段 | 说明 |
| --- | --- |
| `id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate`、`status`、`statusLabel` | |
| `dates` | `{ awaitingFrom, custodyFrom, earliestTransferDate }` |
| `custodyDay` | 代管中为今天是第几个代管养护日，否则 `null` |
| `pots[]` | `{ position, diameterCm, dailyPrice, large, multiplier, dailyBase, dailySurcharged }` |
| `notices[]` | 按日期先后：`{ id, date, recordedBy: { name }, recordedAt, countsForTransfer }` |
| `transfer` | `{ date, by: { name } }` 或 `null` |
| `transferCheck` | 待取、代管时 `{ conditions: [{ key, met, facts, text, detail }], allMet, shortfalls }`，否则 `null`；`text`（条件说明）、`detail`（当前情况）、`shortfalls` 为本次补充的只读展示字段 |
| `checkOut` | `{ date, by: { name } }` 或 `null` |
| `renewedFrom`、`renewal` | 续自哪张单；已续寄时 `{ to, date, by: { name } }` |
| `chain[]` | 整条续寄链：`{ id, status, statusLabel, checkIn, endDate, endReason: "renewal"|"checkout"|null, current }` |
| `settlement` | 本单是已出园的链尾时为出园时存下的结算快照 `Settlement`，否则 `null` |
| `settledAt` | 本单已续寄、链尾已出园时为链尾单号 |
| `noteFacts` | 同 `OrderSummary`（本次补充，详情页头部状态说明用） |
| `actions` | `{ canCheckOut, canNotice, canRenew, canTransfer, transferDisabledReason }` |

转待处置条件 `conditions[].key`：`status`（当前为代管）、`custodyDays`（第 31 个代管养护日起）、`noticeCount`（约定取回日当天及之后的通知至少 2 次）、`noticeSpan`（最早与最晚有效通知相差不少于 5 天）。

`Settlement`：`{ total, unroundedTotal, merged, checkOutDate, totalCareDays, minimum: { applied, topUpDays, potAmounts }, pots: [{ position, diameterCm, dailyPrice, multiplier, baseDays, surchargedDays, amount }], segments: [{ orderId, checkIn, endDate, endReason, careDays, rows: [{ from, to, status, statusLabel, days, surcharged, potAmounts }] }] }`。

## 6. 修改操作

全部在事务内先锁定该单再判断；状态不允许 → 409。

| 接口 | 请求体 | 成功 | 规则（400 的消息原文） |
| --- | --- | --- | --- |
| `POST /api/orders/{id}/notices` | `{ date }` | 201 `OrderDetail` | 未结束；通知日期不能早于进园日；通知日期不能晚于今天 |
| `GET /api/orders/{id}/checkout-preview?date=` | — | 200 `Settlement`（不改数据） | 同出园；不合要求时 400 `INVALID_QUERY`，`param: "date"`，`reason` 为下列原因 |
| `POST /api/orders/{id}/checkout` | `{ date }` | 200 `OrderDetail` | 未结束；出园日不能早于进园日；出园日不能晚于今天；已转待处置的单子：出园日不能早于转待处置日 |
| `POST /api/orders/{id}/transfer` | `{}` | 200 `OrderDetail` | 主管（否则 403，先于其他判断）；未结束；四项条件（否则 422） |
| `POST /api/orders/{id}/renewals` | `{ newId, renewDate, pickupDate }` | 201 `OrderDetail`（续寄单） | 待取、代管、待处置；缺少 续寄单号；寄养单 {单号} 已存在；续寄日不能早于原单约定取回日；续寄日不能晚于今天；续寄日不能早于转待处置日；新的约定取回日不能早于续寄日 |

续寄单：苗圃同原单，下单日期与进园日取续寄日，盆栽（盆径、日单价、序号）复制原单；原单记 `renewed_to`、续寄日与办理人，进入已结束。

没有修改单子字段、删除单子、删除或修改通知、撤销出园、撤销转待处置的接口。
