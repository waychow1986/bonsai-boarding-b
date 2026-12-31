# 盆栽寄养 · 接口说明

与编码计划（`.ai-delivery/features/001-v1/plan.md` 第六节、`.ai-delivery/features/002-v1/plan.md` 第 5 节、`.ai-delivery/features/004-v1/plan.md` 第 5～7 节、`.ai-delivery/features/005-v1/plan.md` 第 5～7 节）一致；本文件随代码维护，供核验与后续交付查阅。
实现位置：路由 `src/server/app.mjs`，处理 `src/server/api.mjs`（005：对账单 `src/server/statement-api.mjs`、一起结账 `src/server/joint-api.mjs`），输入检查 `src/server/input.mjs`，业务规则 `src/domain/`。

## 1. 通用约定

- 基础路径 `/api`；请求与响应为 `application/json; charset=utf-8`。带请求体的 `POST` 必须带 `Content-Type: application/json`（否则 415），请求体上限 64 KB（否则 413），必须是 JSON 对象（否则 400 `INVALID_JSON`）。
- 登录后服务端设置 Cookie `pb_session`（`HttpOnly; Secure; SameSite=Lax; Path=/`）。除 `POST /api/session`、`DELETE /api/session` 与 `GET /healthz` 外，全部接口要求已登录。
- 会话：距上次已登录的请求超过 8 小时（480 分钟）失效，返回 401 `UNAUTHENTICATED`，`reason: "expired"`；每次已登录的请求续期。
- 日期为 `YYYY-MM-DD`（苗圃所在地日历日）；金额为十进制文字：逐盆与明细金额去掉末尾 0（`"67.5"`、`"45"`、`"18.675"`），整单合计固定一位小数（`"27.0"`）。
- 状态取值：`boarding` 在养、`awaiting_pickup` 待取、`custody` 代管、`pending_disposal` 待处置、`closed` 已结束、`voided` 已作废（作废优先于其他状态判断）。
- 路径中的 `{id}` 可以是当前单号，也可以是转苗圃前的原单号：都解析到同一张单，修改操作锁这张单（002）。`{pauseId}` 须匹配 `^[1-9][0-9]{0,17}$`，否则 404 `NOT_FOUND`。
- 请求体中契约以外的字段丢弃。
- 错误体：`{ "error": { "code", "message", ...附加字段 } }`。

| HTTP | `code` | 何时 | 附加字段 |
| --- | --- | --- | --- |
| 400 | `INVALID_JSON` | 请求体不是 JSON 对象 | — |
| 400 | `VALIDATION_FAILED` | 请求体字段不合要求（全部问题一并列出） | `problems: [{ field, message }]` |
| 400 | `INVALID_QUERY` | 查询参数不合要求 | `param`、`reason`（不回显原值） |
| 401 | `UNAUTHENTICATED` | 没有会话、会话无效或已过期 | `reason`: `missing` / `expired` |
| 401 | `INVALID_CREDENTIALS` | 账号不存在、已停用或口令不对；消息固定“账号或密码不对，请重新输入” | — |
| 403 | `FORBIDDEN_ROLE` | 前台账号转待处置（“只有主管能转待处置”）、作废或请求作废预览（“只有主管能作废”）、导出（“只有主管能导出寄养单清单”，004）；先于其他判断。005：财务账号请求任何办理与预览接口（第 12 节）一律“财务账号只能查看，不能办理寄养单的操作”，先于单号、状态、请求体与查询参数的判断 | — |
| 403 | `STATEMENT_FORBIDDEN` | 005：无权查看或导出这张对账单（第 13 节），先于查询参数检查 | `reason`: `role` / `no_nursery` / `other_nursery`；`other_nursery` 时另有 `ownNursery` |
| 403 | `TEST_SEED_FORBIDDEN` | 旧单造数入口没带测试令牌（见“测试环境专用造数入口”） | — |
| 403 | `TEST_CLOCK_FORBIDDEN` | 带了测试时钟头但令牌不对 | — |
| 404 | `ORDER_NOT_FOUND` / `NOT_FOUND` | 单号（当前单号与原单号都没有）不存在 / 路径不存在 | — |
| 404 | `PAUSE_NOT_FOUND` | 暂停编号不属于这张单；“找不到这次参展暂停” | — |
| 405 | `METHOD_NOT_ALLOWED` | 路径存在、方法不对 | — |
| 409 | `ORDER_STATE_CONFLICT` | 该单当前状态不能做这个操作（如“该单已结束，不能登记出园”“该单已作废，不能续寄”） | `status` |
| 409 | `PAUSE_LOCKED` | 暂停已撤销（“这次暂停已撤销，不能再修改或撤销”）或今天晚于回园日期（“回园日期（{日期}）已过，这次暂停不能再修改或撤销”） | `reason`: `cancelled` / `returned` |
| 409 | `JOINT_CHECKOUT_REJECTED` | 005：一起结账所选的单子里有不满足条件的（第 14 节）；“选中的单子里有 {n} 张在{日期}不能一起结账” | `orders: [{ id, reason }]` |
| 409 | `ID_SERIAL_EXHAUSTED` | 该苗圃该年份的流水号已到 9999；“该苗圃 {yyyy} 年的单号已用完（最多 9999 张）” | — |
| 413 / 415 | `PAYLOAD_TOO_LARGE` / `UNSUPPORTED_MEDIA_TYPE` | | — |
| 422 | `TRANSFER_CONDITIONS_NOT_MET` | 转待处置条件不全满足 | `status`、`shortfalls: [{ key, message }]` |
| 500 | `INTERNAL` | 未预期的错误；“系统出错，请稍后再试” | — |

### 查询参数（全部接口统一）

每个接口只接受下表的参数；**未识别的参数名一律拒绝**（400 `INVALID_QUERY`，`reason` “不认识的参数”）；同一参数出现不止一次：“只能出现一次”。多个问题时报第一个（按表中顺序，未识别参数最后）。查询参数检查在登录检查之后、业务处理之前。

| 接口 | 参数 |
| --- | --- |
| `GET /api/orders` | `status`、`nursery`、`q`、`page`、`phone`、`pageSize`、`sort`（后三个 004） |
| `GET /api/orders/export` | `status`、`nursery`、`q`、`phone`、`sort`（004；不接受 `page`、`pageSize`，带了按“不认识的参数”拒绝） |
| `GET /api/orders/{id}/checkout-preview` | `date` |
| `GET /api/orders/{id}/move-preview` | `nursery` |
| `GET /api/statements`、`GET /api/statements/export` | `nursery`、`month`（005，第 13 节） |
| `GET /api/orders/{id}/receipt`、`GET /api/orders/{id}/receipt/file` | 无（007，第 15 节；查询参数在单号与角色之后、状态之前检查） |
| 其他全部接口 | 无 |

### 测试时钟（只在测试环境）

服务配置了 `AIDH_SECRET_TEST_CLOCK_TOKEN` 时，请求头 `X-Test-Clock-Token`（令牌）与 `X-Test-Now`（带时区的 ISO 8601 时刻，如 `2027-01-17T09:00:00+08:00`）按请求指定“现在”，影响状态、日期上限、转入日期与会话有效期。令牌不对 403，时刻不合法 400。没有配置令牌时这两个头被忽略。

### 测试环境专用造数入口（正式环境不存在，不属于产品接口）

**核验 AC9（“通过页面或接口都无法指定单号”）时只看第 3～9 节的产品接口，不以本入口为反例。** 本入口只在服务配置了测试时钟令牌（`AIDH_SECRET_TEST_CLOCK_TOKEN`，依赖声明中标 `testOnly`）的测试环境存在；模拟运行与正式环境没有这个令牌，请求它得到 404 `NOT_FOUND`，与不存在的路径相同（由集成测试 `tests/integration/numbers.test.mjs` 证明）。

`POST /api/test-support/legacy-orders`：造“本次上线前已有的旧单”（AC10、AC14 旧单转苗圃、与旧单撞号时跳过要用；上线后没有产品入口能产生这种单子）。

- 要求已登录，并带请求头 `X-Test-Clock-Token`：缺少时 403 `TEST_SEED_FORBIDDEN`，令牌不对时 403 `TEST_CLOCK_FORBIDDEN`。
- 请求体 `{ id, nursery, orderedOn, checkIn, pickupDate, pots }`，规则同上线前的新建：单号必填、文字（`缺少 id`、`id 必须是文字`），其他字段校验不变；单号与任何当前单号或原单号相同时 400 `寄养单 {id} 已存在`。
- 201 `OrderDetail`，`formalId: false`，与迁移前的行没有区别；唯一性、日期与盆栽校验、外键与检查约束照常生效。
- 003 增加可选字段 `checkOut: { date }`：造“本次调整上线前已出园结算”的单子（003 AC6；上线前的快照没有口径记录，新代码上线后无法经产品接口造出）。带了它时，单子建好后在同一事务里写出园日、出园人（调用的账号）与结算快照；快照按**原口径**计算并去掉 `rules` 字段，与上线前保存的快照格式相同，读出时标原口径与“本次调整上线前已结算”。校验（400 `VALIDATION_FAILED`，与其他字段问题一并列出）：`checkOut 必须是对象`（`field: "checkOut"`）；`缺少 checkOut.date`、`checkOut.date 不是 YYYY-MM-DD 格式`（`field: "checkOut.date"`）；日期有效时再查 `出园日不能早于进园日`、`出园日不能晚于今天`、`上线前已结算的出园日必须早于 2027-03-01`。只建新行，不改任何已有数据。

`POST /api/test-support/used-serials`（005）：按正式单号规则在某苗圃、某年份的流水上“用掉”一个号而不建单，用来核验对账单断号说明“号已用掉，没有对应的寄养单”（产品操作造不出这种状态）。

- 与上面的入口相同：只在配置了测试时钟令牌时存在；要求已登录并带 `X-Test-Clock-Token`（缺少 403 `TEST_SEED_FORBIDDEN`，不对 403 `TEST_CLOCK_FORBIDDEN`）。
- 请求体 `{ nursery, orderedOn }`：`缺少 nursery`、`nursery 必须是文字`、`缺少 orderedOn`、`orderedOn 不是 YYYY-MM-DD 格式`（400 `VALIDATION_FAILED`）。号用完时 409 `ID_SERIAL_EXHAUSTED`。
- 201 `{ id }`：用掉的号（与新建取号同一个函数，与已有单号或原单号相同的号跳过）。只推进流水，不建单、不改任何已有数据。

## 2. 健康检查与登录

- `GET /healthz` → 200 `{"ok":true}`；数据库不可用 503 `{"ok":false}`。
- `POST /api/session` `{ login, password }` → 200 `{ account }` 并设置 Cookie；缺失或空串 400（“请填写账号”/“请填写密码”）；401 `INVALID_CREDENTIALS`。不锁定账号。
- `DELETE /api/session` → 204，清除 Cookie。
- `GET /api/me` → 200 `{ account, today, sessionIdleMinutes: 480, rules, nextRules }`。003 增加：`rules` 为今天适用的口径 `RuleView`；`nextRules` 在今天早于 2027-03-01 时为第 2 版口径的 `RuleView & { switchDate: "2027-03-01" }`，否则 `null`（新建页的大盆提示用）。006：今天 ≥ 2027-09-01 时 `rules` 为第 3 版；不为第 3 版增加 `nextRules`。

### 计费口径（003）

三版口径（006 起）只有大盆界线与转代管时点不同，分界日 2027-03-01（含当天起为第 2 版）与 2027-09-01（含当天起为第 3 版）都是苗圃所在地日历日，写在代码里，不提供切换。第 2 版的版本标识仍为 `new`（已保存的结算快照里存的就是它），只是名称由“新口径（2027年3月1日起）”改为“第 2 版口径（2027年3月1日起）”；已保存的快照一律不改写，读出时按版本补名称。

`RuleView` = `{ version: "original"|"new"|"v3", label: "原口径（2027年3月1日前）"|"第 2 版口径（2027年3月1日起）"|"第 3 版口径（2027年9月1日起）", shortLabel: "原口径"|"第 2 版口径"|"第 3 版口径", largePotCm: "40"|"35"|"35", custodyNthDay: 8|6|4 }`（006 加 `v3` 与 `shortLabel`；`shortLabel` 为不带日期的名称）：`largePotCm` 为大盆界线（含），`custodyNthDay` 为约定取回日后第几个养护日（不含参展暂停日）起代管。

判断日：状态、日期、说明、转待处置条件与没有自己结算的单子的盆栽一节按“今天”；结算（出园预览、登记出园、续寄链合并、续寄单作废给原单结算）按结算的出园日（所填出园日 / 链尾出园日 / 续寄日），整条续寄链同一口径。

`Account` = `{ login, name, role: "frontdesk"|"supervisor"|"finance", roleLabel: "前台"|"主管"|"财务", nursery }`。005：`nursery` 为设了所属苗圃的主管的苗圃代码，其他账号为 `null`。账号配置 `AIDH_SECRET_ACCOUNTS` 每项 `{ login, name, role, password, nursery? }`：`role` 可为 `finance`；`nursery` 可省略，出现时须为非空文字（否则这一项不合格，整份不同步），只对主管生效。已登录的会话每次请求都从库里读角色与所属苗圃。

## 3. 新建寄养单

`POST /api/orders`：`{ customerName, customerPhone, nursery, orderedOn, checkIn, pickupDate, pots: [{ diameterCm, dailyPrice }] }` → 201 `OrderDetail`；流水号用完时 409 `ID_SERIAL_EXHAUSTED`。

**客户姓名、客户电话（004）必填**，按第 10 节校验，问题与其他字段的问题一并列出（客户两项在前），400 `VALIDATION_FAILED`，不保存。保存的是去掉首尾空白的姓名与去掉空白、短横线后的 11 位电话，并在同一事务里给这张单写一条 `created` 客户信息记录。

**单号由系统在保存的事务里给出（002 FR-030～FR-036）**：`JY` + 下单日期年份后两位 + 苗圃代码 + 四位流水号（如 `JY26HQ0007`）；流水号按“前缀（`JY`+年份两位+苗圃代码）”分别从 0001 起，取该前缀已用的最大号加 1；作废、转走的号算已用，不回收；与现有单号或原单号相同的号跳过（跳过的号也算用掉）；同时保存的多张新单不会拿到同一个号。请求里带了 `id` 也不使用、不报错。

校验顺序：类型检查 → 现有登记规则（消息原文：`缺少 {字段}`、`{字段} 不是 YYYY-MM-DD 格式`、`约定取回日不能早于进园日`、`至少要有一盆`、`每盆要有大于 0 的盆径和日单价`）。

| 字段 | 接受 | 不合要求时 |
| --- | --- | --- |
| `nursery` | 文字 | 非文字：“nursery 必须是文字” |
| 三个日期 | 文字，`YYYY-MM-DD` 且日历上存在 | “{字段} 不是 YYYY-MM-DD 格式” |
| `pots[i]` | 对象；`diameterCm`、`dailyPrice` 为有限 JSON 数字或匹配 `^\d+(\.\d+)?$` 的文字，且大于 0 | “每盆要有大于 0 的盆径和日单价”（`field: "pots[i]"`） |

盆径、日单价规范化为普通十进制文字后保存（`1e-7` → `"0.0000001"`）。

## 4. 寄养单列表

`GET /api/orders`

| 参数 | 允许的取值 | 缺省 | 不合要求时的 `reason` |
| --- | --- | --- | --- |
| `status` | `all`、`boarding`、`awaiting_pickup`、`custody`、`pending_disposal`、`closed`、`voided` | `all` | 必须是 all、boarding、awaiting_pickup、custody、pending_disposal、closed、voided 之一 |
| `nursery` | 非空文字，精确匹配 | 全部苗圃 | 不能为空 |
| `q` | 非空文字，当前单号或任一原单号包含它（区分大小写，按字面） | 不查找 | 不能为空 |
| `page` | `^[1-9][0-9]*$` | 1 | 必须是大于等于 1 的整数 |
| `phone`（004） | 去掉首尾空白、中间的空白与短横线后为 4 位数字（客户电话末 4 位相同）或 11 位数字（客户电话完全相同）；没有客户信息的单子都不匹配 | 不按电话筛选 | 空值或去掉后为空：不能为空；其他：应为完整的 11 位手机号或手机号后四位 |
| `pageSize`（004） | `20`、`50`、`100` | 20 | 必须是 20、50、100 之一 |
| `sort`（004） | `checkin_desc` 进园日从新到旧；`checkin_asc` 进园日从旧到新；进园日相同的两种排序下都按登记先后倒序 | `checkin_desc` | 必须是 checkin_desc、checkin_asc 之一 |

响应 200：`{ items: [OrderSummary], total, page, pageSize, pageCount, statusCounts: { all, boarding, awaiting_pickup, custody, pending_disposal, closed, voided }, nurseries: [...] }`。004 起 `pageSize` 为所选条数，`pageCount = max(1, ceil(total / pageSize))`，按 `sort` 排序（004 之前按登记先后倒序）；`statusCounts` 在 `phone`、`nursery`、`q` 条件下统计，`all` 含已作废，其他各项不含；页码大于总页数时 `items` 为空。状态（003 起）：已作废、已结束、待处置在数据库里直接判断；进行中的单子（在养、待取、代管）在同一个只读快照事务里先读出，用与详情相同的领域函数 `currentStatus` 按今天适用的口径判断，再把判断结果交给数据库筛选、计数和分页，所以列表、标签张数与详情一致。`orders.custody_from` 只按原口径（约定取回日之后第 7 个非暂停养护日的下一天）计算，仅供回退到 003 之前的代码时列表使用；本版代码不读取它判断状态或日期，2027-03-01 以后它与页面显示的代管起始日可能不同，不要读取。响应结构不变，不含口径字段。

`OrderSummary`：`{ id, nursery, checkIn, pickupDate, potCount, status, statusLabel, renewedFrom, noteFacts, lastNotice: { date, count } | null }`；
`noteFacts`：`{ checkIn, pickupDate, custodyFrom, custodyFromPlain, custodyShifted, custodyDay, custodyPauseNote, transferEligible, transferredOn, transferredBy: { name } | null, checkedOutOn, renewedTo, renewedOn, voidedOn, voidedBy: { name } | null }`（`transferredBy` 为 001 补充的只读展示字段，页面“说明”栏用于“某日由某某转入”）。002 增加：`custodyFromPlain` 不暂停时的代管起始日，`custodyShifted` 代管起始日是否因暂停推后，`custodyDay` 不含暂停日（可为 0），`custodyPauseNote` 代管期间是否有暂停日不计，`voidedOn`、`voidedBy` 作废日期与操作人。

`OrderSummary` 004 增加：`customer: { name, phone } | null`（`phone` 为 11 位连写数字；没有客户信息时 `null`）。

`OrderSummary` 002 增加：`formerIds: string[]`（原单号，按先后）、`matchedFormerId`（给了 `q` 且只因原单号匹配时为该原单号，否则 `null`）、`moved`（转过苗圃）、`activePause: { start, end } | null`（未结束、未作废、今天在暂停期间）。

## 5. 寄养单详情

`GET /api/orders/{id}` → 200 `OrderDetail`；404 `ORDER_NOT_FOUND`。`{id}` 为原单号时打开这张单，`openedByFormerId` 为该原单号。

| 字段 | 说明 |
| --- | --- |
| `id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate`、`status`、`statusLabel` | |
| `formalId` | `true` 为正式单号（上线后系统给的号），`false` 为旧单 |
| `formerIds`、`openedByFormerId` | 原单号（按先后）；用原单号打开时为该原单号，否则 `null` |
| `customer` | 004：`{ name, phone }`（`phone` 为 11 位连写数字）或 `null`（没有客户信息） |
| `customerRecords[]` | 004：本单全部客户信息记录，从新到旧：`{ kind: "created"|"renewal"|"filled"|"edited", date, by: { name } }`（新建时登记 / 续寄时沿用原单 / 补填 / 修改）；不含修改前的姓名、电话 |
| `rules` | 003：今天适用的口径 `RuleView`（006：今天 ≥ 2027-09-01 时为第 3 版）；状态、`dates`、`custodyDay`、`transferCheck`、`noteFacts` 都按它 |
| `upcomingRules` | 003：今天早于 2027-03-01 且状态为在养、待取、代管时为第 2 版口径的 `RuleView & { custodyFrom, earliestTransferDate }`（按第 2 版、含参展暂停推后），否则 `null`（第 2 版口径提前提示用，不改变状态与金额） |
| `upcomingRulesV3` | 006：今天早于 2027-09-01 且 `status` 为 `boarding`、`awaiting_pickup`、`custody` 时为第 3 版 `RuleView` 加 `{ switchDate: "2027-09-01", custodyFrom, custodyShiftDays, earliestTransferDate, transferShiftDays, custodyDayOnSwitch }`，否则 `null`（含待处置、已结束、已作废）。`custodyFrom`、`earliestTransferDate` 按第 3 版、扣除未撤销的参展暂停日；`*ShiftDays` 为比不暂停时推后的天数（≥ 0）；`custodyDayOnSwitch`：`custodyFrom` 早于 2027-09-01 时为 2027-09-01 当天的代管第几个养护日（不含暂停日，可为 0），否则 `null`。只是显示用，不改变当天的状态、日期与金额（第 3 版口径提前提示用） |
| `dates` | `{ awaitingFrom, custodyFrom, custodyFromPlain, earliestTransferDate, earliestTransferDatePlain }`；`custodyFrom`：约定取回日之后不在暂停期间的日子满 N 天后的下一天，N 按今天适用的口径（原口径 7、第 2 版 5、第 3 版 3）；`earliestTransferDate`：从代管起始日起第 31 个不在暂停期间的日子；`*Plain` 为不暂停时的日期（原口径 +8 / +38，第 2 版 +6 / +36，第 3 版 +4 / +34） |
| `potRules` | 003：盆栽一节用的口径 `RuleView & { basis: "settlement"|"today" }`：本单有自己的结算时为这份结算的口径（上线前的结算即原口径），否则为今天适用的口径 |
| `custodyDay` | 代管中为今天是第几个代管养护日（不含暂停日，可为 0），否则 `null` |
| `pauses[]` | 全部参展暂停（含已撤销），按开始日期：`{ id, start, end, days, state: "upcoming"|"active"|"returned"|"cancelled", yearIndex, createdOn, createdBy: { name }, edits: [{ fromEnd, toEnd, date, by: { name } }], cancelled: { date, by: { name } } | null, editable, lockedReason }` |
| `activePause` | 同 `OrderSummary` |
| `moves[]` | 转苗圃记录：`{ date, from, to, oldId, newId, idChanged, by: { name } }` |
| `void` | `{ date, reason, by: { name } }` 或 `null` |
| `pots[]` | `{ position, diameterCm, dailyPrice, large, largeFromSwitch, multiplier, dailyBase, dailySurcharged }`；`large`、`multiplier`、`daily*` 按 `potRules` 计算；`largeFromSwitch`（003）在今天早于 2027-03-01、单子为在养/待取/代管/待处置、`potRules.basis` 为 `today`、按原口径不是大盆而按新口径是大盆（35～39.9 厘米）时为 `true` |
| `notices[]` | 按日期先后：`{ id, date, recordedBy: { name }, recordedAt, countsForTransfer }` |
| `transfer` | `{ date, by: { name } }` 或 `null` |
| `transferCheck` | 待取、代管时 `{ conditions: [{ key, met, facts, text, detail }], allMet, shortfalls }`，否则 `null`；`text`（条件说明）、`detail`（当前情况）、`shortfalls` 为本次补充的只读展示字段 |
| `checkOut` | `{ date, by: { name }, reason: "checkout"|"renewal_voided" }` 或 `null`；`renewal_voided` 表示续寄单作废时原单按续寄日出园结算 |
| `voidedRenewal` | 本单续寄到的单已作废时 `{ id }`，否则 `null` |
| `renewedFrom`、`renewal` | 续自哪张单；已续寄时 `{ to, date, by: { name } }` |
| `chain[]` | 整条续寄链：`{ id, status, statusLabel, checkIn, endDate, endReason: "renewal"|"checkout"|null, pauseCount, current }`；`pauseCount` 为该单未撤销的参展暂停次数（只读展示） |
| `settlement` | 本单是已出园的链尾时为出园时存下的结算快照 `Settlement`，否则 `null` |
| `jointCheckout` | 005：本单是某次一起结账的一张时为 `JointCheckoutView`（第 14 节），否则 `null` |
| `settledAt` | 本单已续寄时为链上本单之后第一张有出园的单的单号，否则 `null` |
| `noteFacts` | 同 `OrderSummary`（本次补充，详情页头部状态说明用） |
| `actions` | `{ canCheckOut, canNotice, canRenew, canTransfer, transferDisabledReason, canPause, pauseDisabledReason, canVoid, voidDisabledReason, canMove, moveDisabledReason, moveTargets }`；`*DisabledReason` 在对应 `can*` 为 `true` 时为 `null`；非主管的 `voidDisabledReason` 一律为“只有主管能作废”；`moveTargets` 为已有苗圃去掉当前苗圃（不能转时为 `[]`）。005：财务账号全部 `can*` 为 `false`，`*DisabledReason` 为“财务账号只能查看，不能办理寄养单的操作”，`moveTargets: []` |
| `receipt` | 007：`{ canGenerate, disabledReason }`，这张单此刻的状态能否生成交接凭条（第 15 节）。在养、待取、代管、待处置为 `{ true, null }`；已结束 `{ false, "已结束的寄养单不能生成交接凭条" }`；已作废 `{ false, "已作废的寄养单不能生成交接凭条" }`。**与当前账号的角色无关**（财务拿到的值与主管相同；财务能否拿到凭条由第 15 节两个接口的 403 决定） |

转待处置条件 `conditions[].key`：`status`（当前为代管）、`custodyDays`（第 31 个代管养护日起）、`noticeCount`（约定取回日当天及之后的通知至少 2 次）、`noticeSpan`（最早与最晚有效通知相差不少于 5 天）。

`Settlement`：`{ total, unroundedTotal, merged, checkOutDate, totalCareDays, pausedDays, minimum: { applied, topUpDays, potAmounts }, pots: [{ position, diameterCm, dailyPrice, multiplier, baseDays, surchargedDays, amount }], segments: [{ orderId, checkIn, endDate, endReason, careDays, pausedDays, pauses: [{ start, end }], rows: [{ from, to, status, statusLabel, days, surcharged, paused, pause: { start, end } | null, potAmounts }] }], rules }`。

`Settlement.rules`（003）= `RuleView & { basis: { kind: "checkout"|"chain"|"renewal_voided", date }, preRelease }`：这份结算用的口径，按 `basis.date`（所填出园日 / 链尾出园日 / 续寄日）判断；`kind` 为普通出园、续寄链合并结算、续寄单作废后原单按续寄日结算。新保存的快照只存 `rules: { version, basis }`（006：判断日 ≥ 2027-09-01 时 `version` 为 `v3`），接口读出时补全名称等并置 `preRelease: false`；本次调整上线前保存的快照没有 `rules`，读出时一律为原口径、`preRelease: true`，`basis.kind` 按出园方式推出、`basis.date` 为出园日，库里的快照不改写。出园预览与作废预览的 `preRelease` 恒为 `false`。整条链每一段的代管起始日与大盆判定都按这一版口径。

参展暂停（002）：未撤销的暂停从开始日到回园日（两头都含）不计养护日、不计金额、不加价；连续日子按“状态 + 所属暂停”分行，暂停行 `paused: true`、`days` 为日历天数、各盆金额 `"0"`；`careDays`、`totalCareDays` 为扣掉暂停日后的养护日，3 天保底按 `totalCareDays` 判断。没有暂停时输出与上线前相同，只多出值为 0 或空的新字段；上线前保存的结算快照不改写。

## 6. 修改操作

全部在事务内先锁定该单再判断；状态不允许 → 409。

| 接口 | 请求体 | 成功 | 规则（400 的消息原文） |
| --- | --- | --- | --- |
| `POST /api/orders/{id}/notices` | `{ date }` | 201 `OrderDetail` | 未结束；通知日期不能早于进园日；通知日期不能晚于今天 |
| `GET /api/orders/{id}/checkout-preview?date=` | — | 200 `Settlement`（不改数据） | 同出园；不合要求时 400 `INVALID_QUERY`，`param: "date"`，`reason` 为下列原因 |
| `POST /api/orders/{id}/checkout` | `{ date }` | 200 `OrderDetail` | 未结束；出园日不能早于进园日；出园日不能晚于今天；已转待处置的单子：出园日不能早于转待处置日；出园日与参展暂停（见下） |
| `POST /api/orders/{id}/transfer` | `{}` | 200 `OrderDetail` | 主管（否则 403，先于其他判断）；未结束；四项条件（否则 422） |
| `POST /api/orders/{id}/renewals` | `{ renewDate, pickupDate }` | 201 `OrderDetail`（续寄单）；流水号用完时 409 `ID_SERIAL_EXHAUSTED` | 待取、代管、待处置；续寄日不能早于原单约定取回日；续寄日不能晚于今天；续寄日不能早于转待处置日；续寄日与参展暂停（见下）；新的约定取回日不能早于续寄日。问题按续寄日、新的约定取回日的顺序列出 |

续寄单：苗圃同原单，下单日期与进园日取续寄日，盆栽（盆径、日单价、序号）复制原单；客户姓名、电话复制原单此刻的值，原单有客户信息时给续寄单写一条 `renewal` 记录（办理人为续寄的账号、日期为当天），没有时续寄单也没有、不写记录（004）；原单记 `renewed_to`、续寄日与办理人，进入已结束。**续寄单号由系统给**（苗圃同原单、年份取续寄日，规则同新建）；请求里带了 `newId` 也不使用、不报错。

出园日、续寄日与未撤销的参展暂停（按开始日先后检查，报第一个问题）：落在暂停期间（含开始日与回园日）时“{出园日/续寄日}落在参展暂停期间（{范围}），请先撤销这次暂停或修改回园日期”；早于某次暂停的开始日时“{开始日期}起还有一次已登记的参展暂停，{出园日/续寄日}不能早于它的开始日期；盆栽不再回园的，请先撤销这次暂停”。

已作废的单子做以上任何操作 → 409“该单已作废，不能{记录通知/登记出园/转待处置/续寄}”。

除第 10 节的客户信息外，没有修改单子字段（含单号）、删除单子、删除或修改通知、撤销出园、撤销转待处置、撤销作废的接口。

## 7. 参展暂停（002）

前台、主管都能办，不限于原登记人。判断顺序：锁单 → 单子是否存在 → 状态 → 暂停是否存在 → `PAUSE_LOCKED` → 请求体 → 规则。成功后在同一事务里重算并写回代管起始日（`orders.custody_from`）。`custody_from` 只按原口径（约定取回日之后第 7 个非暂停养护日的下一天）计算，仅供回退到 003 之前的代码时列表使用；本版代码不读取它判断状态或日期，2027-03-01 以后它与页面显示的代管起始日可能不同，不要读取。登记、修改、撤销日期都是“今天”，操作人为当前账号。

| 接口 | 请求体 | 成功 | 失败 |
| --- | --- | --- | --- |
| `POST /api/orders/{id}/pauses` | `{ start, end }` | 201 `OrderDetail` | 409：只受理在养、待取、代管（待处置：“该单当前状态是“待处置”，不能登记参展暂停（只受理在养、待取、代管的单子）”；已结束、已作废同 409 惯例）；400 `VALIDATION_FAILED`：`缺少 开始日期`、`开始日期 不是 YYYY-MM-DD 格式`、`缺少 回园日期`、`回园日期 不是 YYYY-MM-DD 格式`，两项都有效时再按下表一次列全 |
| `POST /api/orders/{id}/pauses/{pauseId}/end` | `{ end }` | 200 `OrderDetail` | 404 `PAUSE_NOT_FOUND`；409 已结束、已作废（“该单已结束，不能修改参展暂停”；待处置可以改）；409 `PAUSE_LOCKED`；400：`缺少 新的回园日期`、`新的回园日期 不是 YYYY-MM-DD 格式`、`新的回园日期与原来相同，没有改变`，以及下表（排除本条，开始日期不变） |
| `POST /api/orders/{id}/pauses/{pauseId}/cancel` | `{}` | 200 `OrderDetail` | 404、409 同上（“该单已结束，不能撤销参展暂停”） |

| 规则 | `field` | 消息 |
| --- | --- | --- |
| 开始日期早于进园日 | `start` | `开始日期不能早于进园日（{进园日}）` |
| 回园日期不晚于开始日期 | `end` | `回园日期必须晚于开始日期` |
| 首尾都算超过 14 天 | `end` | `从开始日到回园日共 {n} 天（首尾两天都算），单次暂停最多 14 天` |
| 开始日期所在年份已有 2 次未撤销的暂停 | `start` | `这张单 {yyyy} 年已暂停 2 次（{范围1}；{范围2}），同一自然年最多 2 次，按开始日期所在年份计` |
| 与未撤销的暂停有任一天重叠（首尾紧挨着不算） | `end` | `与已登记的暂停（{范围}）日期重叠` |

开始、回园日期与“今天”没有先后限制。回园日当天仍可修改或撤销，第二天起 409 `PAUSE_LOCKED`。撤销的暂停记录保留，不计次数、不扣养护日。暂停不改变单子状态，约定取回日不顺延；暂停期间照常可以记录通知（计入转待处置的通知次数）、转待处置、转苗圃。转待处置条件的代管养护日不含暂停日；最早可转日推后时，`custodyDays` 条件的 `detail` 末尾加“（参展暂停的日子不计，比不暂停时的 {M月D日} 推后 {n} 天）”。

## 8. 作废（002）

| 接口 | 请求 | 成功 | 失败 |
| --- | --- | --- | --- |
| `GET /api/orders/{id}/void-preview` | 无查询参数 | 200 `{ original: { id, renewedOn } | null, settlement: Settlement | null }`：本单是续寄单时为原单按续寄日出园的结算（续寄链前面各段合并，含各单暂停，按全链判断保底），否则两项都为 `null`；不改数据 | 403 `FORBIDDEN_ROLE`（非主管，先于其他判断）；409 状态冲突 |
| `POST /api/orders/{id}/void` | `{ reason }` | 200 本单的 `OrderDetail` | 403 `FORBIDDEN_ROLE`（先于一切判断，单子不变）；409：已结束“该单已结束，不能作废”、已作废“该单已作废，不能作废”；400 `VALIDATION_FAILED`，`field: "reason"`：`请填写作废原因`（缺少、空或只有空白）、`作废原因 必须是文字`、`作废原因最多 200 字，现在 {n} 字`（去掉首尾空白后按 Unicode 码点计） |

可以作废：在养、待取、代管、待处置。作废日期为今天，原因去掉首尾空白后保存，记操作人；作废后不能恢复，也不能再办任何操作。本单是续寄单时，同一事务里锁住原单，按续寄日给原单生成并保存结算：原单 `checkOut = { date: 续寄日, by: 作废的主管, reason: "renewal_voided" }`，`settlement` 为上述结算；原单保留续寄关系。作废的单号不再分配。请求体不进日志，作废原因不出现在服务日志中。

## 9. 转苗圃（002）

前台、主管都能办。可以转：在养、待取、代管、待处置（暂停期间也可以）。

| 接口 | 请求 | 成功 | 失败 |
| --- | --- | --- | --- |
| `GET /api/orders/{id}/move-preview?nursery=` | `nursery` 必填 | 200 `{ nursery, newId, idChanges }`：正式单号时为按当时计算的新单号（不占号）、`idChanges: true`；旧单 `newId` 等于当前单号、`idChanges: false` | 400 `INVALID_QUERY`，`param: "nursery"`，`reason`：`缺少 转入苗圃`、`不能为空`、`不是系统里已有的苗圃代码`、`不能是当前苗圃`（重复出现、未识别参数同统一规则）；409 状态冲突 |
| `POST /api/orders/{id}/moves` | `{ nursery }` | 200 转后的 `OrderDetail`（`id` 可能已变）；流水号用完时 409 `ID_SERIAL_EXHAUSTED` | 409：“该单已结束，不能转苗圃”“该单已作废，不能转苗圃”；400 `VALIDATION_FAILED`，`field: "nursery"`：`缺少 转入苗圃`、`转入苗圃 必须是文字`、`转入苗圃不是系统里已有的苗圃代码`、`转入苗圃不能是当前苗圃`（不回显原值） |

“系统里已有的苗圃代码”为现有寄养单（含已作废）上出现过的苗圃代码。正式单号的单子在转入苗圃按新建的规则给新号：年份仍取这张单的下单日期，接着转入苗圃该年份的流水往下编；原单号停用、不再分配，记在单上（`formerIds`）。每转一次换一个新号，转回原苗圃也给新号。本次上线前的旧单（`formalId: false`）转苗圃后单号不变，只改苗圃。转苗圃不结算：下单日期、进园日、约定取回日、盆栽、通知、暂停、转待处置、续寄关系、客户姓名与电话及客户信息记录（004）都不变，续寄链显示各单现在的单号。

## 10. 客户信息（004）

`POST /api/orders/{id}/customer`：补填或修改客户姓名、电话。前台、主管都能办；所有状态的单子都受理（含已结束、已作废），不改状态、日期、金额、结算快照与可办操作；只改这一张单，不连带续寄链上的其他单。不接受查询参数。

- 请求体 `{ customerName, customerPhone }`（文字）。处理：锁住这张单（`{id}` 可为原单号）→ 校验 → 与现有值比较 → 更新 → 写一条记录：原来没有客户信息为 `filled`，原来有为 `edited`；办理人为当前账号，日期为今天。
- 200 更新后的 `OrderDetail`；404 `ORDER_NOT_FOUND`；400 `VALIDATION_FAILED`：姓名、电话不合规则（`problems` 中 `customerName`、`customerPhone` 各自的问题），或姓名、电话都与原来相同（去掉空白、空格和短横线后比较）时 `problems: [{ field: "customer", message: "客户信息没有改动" }]`；这两种情况都不写记录。

校验（新建与补填、修改相同；每个字段只报第一条命中的问题，消息不含输入原值）：

| `field` | 情况 | `message` |
| --- | --- | --- |
| `customerName` | 缺少、`null`、空或只有空白 | 请填写客户姓名 |
| `customerName` | 不是文字 | 客户姓名 必须是文字 |
| `customerName` | 去掉首尾空白后超过 50 个字（按 Unicode 码点计） | 客户姓名最多 50 个字，现在是 {n} 个字 |
| `customerPhone` | 缺少、`null`，或去掉空白、短横线后为空 | 请填写客户电话 |
| `customerPhone` | 不是文字 | 客户电话 必须是文字 |
| `customerPhone` | 去掉空白、短横线后含数字以外的字符 | 客户电话只能填数字 |
| `customerPhone` | 不是 11 位 | 客户电话应为 11 位手机号，现在是 {n} 位 |
| `customerPhone` | 不以 1 开头 | 客户电话应为 1 开头的 11 位手机号 |

本次上线前已有的单子都没有客户信息；测试环境专用造数入口（第 1 节）不接受客户信息，建出的旧单没有客户信息。

## 11. 导出（004）

`GET /api/orders/export`：只有主管。按与列表相同的条件（`status`、`nursery`、`q`、`phone`）与排序（`sort`）在同一个只读快照里取出全部单子，不分页、不设上限，生成 xlsx 文件。

- 前台账号：403。请求头 `Accept` 含 `text/html`（浏览器地址栏直接打开）时返回说明页（标题“只有主管能导出寄养单清单”、“← 返回列表”），否则 JSON 错误体 `FORBIDDEN_ROLE`“只有主管能导出寄养单清单”；角色检查先于查询参数检查。未登录 401。
- 查询参数不合要求：400 `INVALID_QUERY`（规则同列表；`page`、`pageSize` 为“不认识的参数”）。
- 成功 200，正文为 xlsx。响应头：`Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`；`Content-Disposition: attachment; filename="orders-YYYY-MM-DD.xlsx"; filename*=UTF-8''<“寄养单清单-YYYY-MM-DD.xlsx”的百分号编码>`（日期为苗圃所在地的今天）；`Content-Length`；`X-Export-Count`（文件中的单子张数）；`Cache-Control: no-store`；以及通用安全响应头。
- 文件：一个工作表“寄养单”，第 1 行表头 `单号、客户姓名、客户电话、苗圃、进园日、约定取回日、盆数`，第 2 行起每行一张单，顺序与 `sort` 相同。单号、苗圃为当前值；日期为 `YYYY-MM-DD` 文字；盆数为数字格；客户电话脱敏为前 3 位 + `****` + 后 4 位（如 `138****5678`）；没有客户信息的单子姓名、电话两格为空。文字格一律为内联文字（不写公式），以 `=`、`+`、`-`、`@` 开头的姓名按文字显示；XML 不允许的控制字符去掉。已作废的单子在结果里的照常导出。
- 生成出错时 500 `INTERNAL`，不返回部分文件。日志只记方法、路由名、状态码与耗时。

## 12. 财务的只读访问（005）

- 财务账号能调用 `GET /api/orders`、`GET /api/orders/{id}`、`GET /api/me`，内容与主管看到的相同（含客户姓名与完整电话）；`OrderDetail.actions` 全部不可办（见第 5 节）。
- 下列接口在路由上只放行前台与主管，财务一律 403 `FORBIDDEN_ROLE`“财务账号只能查看，不能办理寄养单的操作”，先于单号是否存在、状态、请求体与查询参数的判断，单子不变：`POST /api/orders`；`POST /api/orders/{id}/customer`、`/notices`、`/checkout`、`/transfer`、`/renewals`、`/pauses`、`/pauses/{pauseId}/end`、`/pauses/{pauseId}/cancel`、`/void`、`/moves`；`GET /api/orders/{id}/checkout-preview`、`/void-preview`、`/move-preview`；第 14 节的三个一起结账接口。
- `GET /api/orders/export` 仍只有主管：财务同样 403“只有主管能导出寄养单清单”，浏览器直接打开时为同一说明页。
- 前台、主管在这些接口上的结果与 005 之前相同（转待处置、作废的“只有主管能…”仍在处理时判断）；主管的所属苗圃不限制寄养单上的任何操作。

## 13. 月度对账单（005）

对账单不另存数据，每次查看或导出时按当时已保存的结算现算；查看与导出用同一份计算结果。

### 13.1 谁能看（先于查询参数检查）

| 账号 | 情况 | 结果 |
| --- | --- | --- |
| 未登录 | — | 401 `UNAUTHENTICATED` |
| 前台 | 任何请求 | 403 `STATEMENT_FORBIDDEN`，`reason: "role"`，“只有财务和主管能查看对账单” |
| 主管，没设所属苗圃 | 任何请求 | 403，`reason: "no_nursery"`，“你的账号还没有设置所属苗圃，暂时看不到对账单” |
| 主管，所属苗圃 P | 地址里有 `nursery` 且任一取值 ≠ P（不论苗圃是否存在、取值是否合格） | 403，`reason: "other_nursery"`、`ownNursery: P`，“你只能查看所属苗圃 P 的对账单” |
| 主管（P）且 `nursery` 缺省或为 P；财务 | — | 进入查询参数检查 |

被拒时不读任何寄养单数据，响应里没有所请求苗圃的单号与金额。导出接口被拒且请求头 `Accept` 含 `text/html` 时返回 403 HTML 说明页（`public/statement-denied.html` 填入文字，全部 HTML 转义、不含脚本）：一级标题为上表的消息；`role`、`no_nursery` 的链接为“← 返回寄养单列表”（`/orders`），`other_nursery` 为“查看 P 的对账单”（`/statements?nursery=P`）。

### 13.2 `GET /api/statements`

| 参数 | 允许的取值 | 缺省 | 不合要求时 `reason` |
| --- | --- | --- | --- |
| `nursery` | 系统里已有寄养单（含已作废）上出现过的苗圃代码；主管的所属苗圃即使还没有单子也算 | 财务：按代码码点序的第一个苗圃（系统里没有寄养单时为 `null`，返回空对账单）；主管：所属苗圃 | 空值“不能为空”；其他“不是系统里已有的苗圃代码” |
| `month` | `YYYY-MM`，在可选范围内：系统里最早的出园日所在月份（全部苗圃）到苗圃所在地的本月；还没有任何结算时只有本月 | 上个月；上个月不在范围内时为本月 | 空值“不能为空”；格式“必须是 YYYY-MM 格式的年月”；范围“不在可选范围内（{起始年月} 至 {本月}）” |

形式问题（空值、格式、重复、不认识的参数）先查，苗圃是否存在、月份范围再对照数据查。错误体不回显取值。

200 `Statement`：

```
Statement = {
  nursery: string | null, month: "YYYY-MM", currentMonth: boolean,
  generatedAt: "YYYY-MM-DDTHH:mm:ss+08:00", generatedOn: "YYYY-MM-DD",
  choices: { nurseries: string[], nurseryFixed: boolean, months: { from: "YYYY-MM", to: "YYYY-MM" } },
  summary: { count, legacyCount, gapCount, voidGapCount, jointCount, jointOrderCount, total },
  groups: StatementGroup[],      // 前缀组按前缀码点序在前，旧单号组最后；没有应收行时为 []
  totals: { care, large, surcharge, minimum, rounding, total, pausedDays }
}
StatementGroup = { kind: "formal", prefix, first, last, count, gapCount, voidGapCount, items: (StatementRow | StatementGap)[] }
               | { kind: "legacy", count, items: StatementRow[] }
StatementRow = { type: "row", id, formalId, checkOutDate, jointId, care, large, surcharge, minimum, rounding, total, pausedDays,
                 chain: string[] | null, renewalVoided: { id, date } | null,
                 joint: { id, others: string[], count, total } | null, backfill: { recordedOn } | null }
StatementGap = { type: "gap", id, kind: "voided"|"other_month"|"merged"|"unsettled"|"moved"|"unused", orderId,
                 voided: { date, by: { name }, renewalOf } | null, otherMonth: { month, checkOutDate } | null,
                 merged: { into, month } | null, unsettled: { status, statusLabel, renewedTo } | null, moved: { newId, nursery } | null }
```

- 应收行：苗圃为该苗圃、保存的结算出园日在该月的每份结算一行（续寄链为链尾一行，`chain` 为链上单号；续寄单作废后原单按续寄日的结算列在原单，`renewalVoided`）。`total` 为结算快照的整单合计原样（一位小数），不重算。
- 拆分（不重算，取快照逐盆的原价、倍率、天数）：`care` = Σ 原价 × 养护日数（含加价日）；`large` = Σ 原价 × (倍率 − 1) × 养护日数；`surcharge` = Σ 原价 × 倍率 × 加价日数；`minimum` = Σ 原价 × 倍率 × 保底补足天数；`rounding` = `total` − 前四项（可为负，带 `-`）。金额去掉末尾 0；`pausedDays` 为快照的暂停天数，没有时 0。
- `backfill`：登记出园的办理日与出园日不在同一个月时为 `{ recordedOn }`；办理日为 005 上线后登记出园（含一起结账）当天、续寄单作废后的原单为作废日；005 上线前的结算没有办理日，不标。
- 正式单号按前缀（单号去掉末 4 位流水）分组，组内按流水升序；每组最小与最大流水之间不是应收行的号逐个列为断号，按单号插在行间，`kind` 按顺序取第一条命中的：作废 → 有结算（其他月份）→ 已续寄并入某张有结算的单（`merged.month` 为该单出园月份，等于本月时 `null`）→ 已续寄、整条链还没结算（`unsettled.renewedTo` 为链尾）→ 还没结算（状态按今天）→ 转苗圃换下的号（`moved`，`orderId` 为现在的单号）→ 号已用掉、没有单子（`orderId: null`）。
- `totals`：各列相加；`total` 一位小数。

### 13.3 `GET /api/statements/export`

守卫、参数、缺省与 13.2 完全相同。成功 200 xlsx：`Content-Disposition: attachment; filename="statement-YYYY-MM.xlsx"; filename*=UTF-8''<“对账单-{苗圃}-{yyyy}年{m}月.xlsx”的百分号编码>`，`Cache-Control: no-store`。

一个工作表“对账单”：第 1～3 行“苗圃 | 代码”“月份（按出园日） | 2026年12月”“生成时间 | YYYY-MM-DD HH:mm”；第 4 行加粗表头（冻结到此行）`单号、出园日、一起结账、普通养护费、大盆多出、代管和待处置加价、保底补足、取整、应收、参展暂停扣掉的天数、断号、说明`；之后按页面顺序：组标题行（A 格文字）、应收行、断号行（逐个号一行，K 格“断号”或“断号·作废”，L 格说明）、旧单号组；最后一行“合计（n 张）”。金额与天数为数字格（`<v>` 为原样十进制文字）：应收用格式 `0.0`（样式 2）；取整用带正负号的格式（有小数部分样式 3 `+0.##########;-0.##########;0`，整数样式 4 `+0;-0;0`）；其他金额为通用格式。出园日为文字。文件不含客户姓名、电话、邮箱。

## 14. 几张单一起结账（005）

三个接口只放行前台与主管（财务 403，第 12 节）；都要求 JSON 请求体，不接受查询参数。单子列表放在请求体里。候选与预览不改数据。

| 原因（按顺序取第一条；进入时那张单只查 1、4～6） |
| --- |
| 1 这张单没有客户信息，不能一起结账；补填客户信息后可以 |
| 2 客户电话与 {进入时的单号}（{3-4-4 分段}）不同，不能一起结账 |
| 3 在 {苗圃} 苗圃，与这次结账的 {苗圃} 苗圃不同，不能一起结账 |
| 4 已作废，不能登记出园 |
| 5 已结束，不能再登记出园 |
| 6 按所填出园日不能登记出园：现有登记出园的全部原因，以“；”连接 |

- `POST /api/joint-checkouts/options` `{ from, date, added? }` → 200 `{ from: { id, nursery, customer }, date, today, orders: JointOption[], missing: string[] }`。`orders` 依次为：`from` 本身；同一电话、同一苗圃、还没结束（没有作废、出园、续寄）的其他单（按单号）；`added` 中查到且不在前面的单（按添加先后）。`from` 没有客户信息时只有它自己。`JointOption = { id, source: "from"|"auto"|"added", nursery, status, statusLabel, checkIn, pickupDate, potCount, customer, eligible, reason }`。400：`缺少 from`、`from 必须是文字`、`缺少 出园日`、`出园日 不是 YYYY-MM-DD 格式`、`added 必须是文字组成的数组`；404 `ORDER_NOT_FOUND`。
- `POST /api/joint-checkouts/preview` `{ from, date, orderIds }` → 200 `{ from, date, rules, orders: [{ id, total, settlement }], count, total }`：各单的 `settlement` 与单独出园预览相同（续寄链为整条链），`total` 为各单整单合计之和。400：上面 `from`、`date` 的问题；`orderIds 必须是文字组成的数组`；`至少选 2 张单才能一起结账；只结一张请用“登记出园”。`；`同一张单不能选两次`；`所选的单子里没有进入时的单 {from}`。409 `JOINT_CHECKOUT_REJECTED`：查不到（`没有单号为 {单号} 的寄养单`）或不满足上表的单逐张列出。
- `POST /api/joint-checkouts`（确认）：请求体与 400、409 同预览。一个事务里按不变的内部序号从小到大锁住全部单子、重新检查，任一张不满足整次不办；否则取编号（`HJ` + 出园日年份两位 + 苗圃代码 + 至少三位流水，按前缀单独计数，不占寄养单单号流水），每张单按现有登记出园结算、各自保存结算与办理日，并记上编号。201 `{ jointCheckout: JointCheckoutView }`。同一请求再提交一次时这些单已结束，409；没有撤销接口。

`JointCheckoutView = { id, nursery, date, recordedOn, by: { name }, count, total, orders: [{ id, status, statusLabel, total }] }`（`orders` 按单号码点序；`total` 一位小数）。

## 15. 交接凭条（007）

凭条不存库：每次请求在一个只读快照里取这张单与盆栽现算。两个接口的 `{id}` 为当前单号或原单号；要求登录；不接受任何查询参数。判断顺序：登录（401）→ 单号是否存在（404 `ORDER_NOT_FOUND`）→ 角色（财务 403 `FORBIDDEN_ROLE`“只有前台和主管能生成交接凭条”，附 `id` 为现在的单号）→ 查询参数（400 `INVALID_QUERY`）→ 此刻的状态（409 `ORDER_STATE_CONFLICT`，附 `status`（`closed`/`voided`）与 `id`）。409 的 `message`：有出园日的已结束单（含续寄单作废后按续寄日出园结算的原单）“这张寄养单已结束（已出园），不能生成交接凭条”；没有出园日的已结束单“这张寄养单已结束（已续寄），不能生成交接凭条”；已作废“这张寄养单已作废，不能生成交接凭条”。

### 15.1 `GET /api/orders/{id}/receipt`

200，响应头 `X-Receipt-Ver: 1`：

```json
{
  "id": "JY26HQ0011", "openedByFormerId": "JY26QS0010", "status": "boarding", "statusLabel": "在养",
  "fileName": "JY26HQ0011_hx.html", "downloadUrl": "/api/orders/JY26HQ0011/receipt/file",
  "receipt": {
    "id": "JY26HQ0011", "pickupDate": "2027-01-20", "checkIn": "2026-12-10", "nursery": "HQ",
    "customer": { "name": "吴佳怡", "phone": "136****2468" },
    "potCount": 2, "pots": [{ "position": 1, "diameterCm": "32" }, { "position": 2, "diameterCm": "18" }],
    "issuedOn": "2026-12-31", "issuedBy": { "name": "林晓" }
  }
}
```

- `id`、`receipt.id`、`fileName`、`downloadUrl` 一律用现在的单号；`openedByFormerId` 用原单号打开时为该原单号，否则 `null`。
- `receipt.customer`：没有客户信息时 `null`；电话为前 3 位 + `****` + 后 4 位，**响应中没有完整号码**。
- `receipt.pots` 按 `position` 升序，`diameterCm` 为十进制文字；`issuedOn` 为苗圃所在地的今天（测试时钟生效），`issuedBy.name` 为当前账号姓名。

### 15.2 `GET /api/orders/{id}/receipt/file`

判断与 15.1 相同。200：正文为完整的 HTML 文件（内嵌样式、没有脚本与外部引用，文件内 `Content-Security-Policy` 为 `default-src 'none'; style-src 'unsafe-inline'`），客户电话脱敏同上；响应头 `Content-Type: text/html; charset=utf-8`、`Content-Disposition: attachment; filename="{单号}_hx.html"; filename*=UTF-8''{百分号编码的“{单号}_hx.html”}`（`filename` 中 `[A-Za-z0-9._-]` 以外的字符换成 `_`）、`Content-Length`、`X-Receipt-Ver: 1`、`Cache-Control: no-store`。

请求头 `Accept` 含 `text/html`（浏览器点链接或直接打开地址）且不能给文件时：404、403、409 → `303`，`Location: /orders/{路径中的单号}/receipt`（凭条页显示原因）；未登录或会话过期 → `302` 到 `/login?next=%2Forders%2F{单号}%2Freceipt`（过期时加 `&reason=expired` 并清除会话 Cookie）；400、500 与路径中单号无法解码时照常返回 JSON。`Accept` 不含 `text/html` 时错误一律为 JSON。只有本接口有这个转向。

### 15.3 页面

`/orders/{单号或原单号}/receipt`：凭条页（要求登录，未登录转 `/login?next=…`）。详情页页头“生成交接凭条”按 `OrderDetail.receipt` 可点或灰掉；财务不显示。
