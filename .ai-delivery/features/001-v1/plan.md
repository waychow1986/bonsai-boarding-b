# 编码计划：寄养计费和逾期代管（苗圃前台）

依据：已接受的意图第 3 版（下称“意图”）；已接受的规格 `spec.md`（下称“规格”，条目编号 FR/ER/SP/AC/LF/AS 沿用规格）；已批准原型 `prototype/`（提交 9b94924）；人的答案（R1～R15，见规格 9.3）；系统现状 `.ai-delivery/system-current.md`（下称“现状”）。

本计划只写本次改什么。现状中已有的约定（ES 模块、`.mjs`、具名导出、校验失败抛带中文消息的 `Error`、测试用 `node:test` 放在 `tests/`、测试名用中文描述业务规则、“不存在”用 `null` 表示）全部沿用，不在此重写。

## 一、总体做法

现状只有一个内存里的业务模块 `src/orders.mjs`，没有服务、页面、持久化和账号（现状技术层“模块结构”“外部依赖和配置”）。规格要求有登录（FR-001～FR-005）、三个页面（FR-020～FR-092）、在服务端核对身份和角色（SP-001、SP-002），并且记录在重启后不丢（AS-4）。所以本次新增：

1. 一个 Node.js HTTP 服务 `web`：同一进程提供页面（静态 HTML/CSS/JS）和 JSON 接口 `/api/*`，不引入 Web 框架（用 `node:http`）。理由：只有三个页面、十来个接口，按“最简单架构”（宪章“产品与架构”）不需要框架和前端构建。
2. 一个 PostgreSQL 依赖 `db`：保存账号、会话、寄养单、盆栽、通知、出园、转待处置和续寄记录。理由：AS-4 要求重启不丢；部署声明的服务没有持久存储（`runtime/candidate.md`），数据只能放进外部依赖；修改操作要防止同一张单被出园或续寄两次（ER-001），用行锁加事务最直接。
3. 计费、状态、转待处置条件、续寄规则写成**不碰数据库的纯函数**（`src/domain/`），用单元测试按验收标准里的数字逐条证明；服务只负责读写数据和权限。

只新增一个第三方运行时包 `pg`（PostgreSQL 客户端，Node 没有内置），另加一个开发包 `@playwright/test`（端到端用例）。理由写在“十三、自行决定的技术做法”。

## 二、改哪些文件与顺序

按下面的顺序实现。每一步完成后跑这一步列出的测试，并按验收标准在本地 `git commit`（提交说明写上 AC 编号）。

| 步 | 文件（新增或修改） | 内容 | 对应 | 本步要通过的测试 |
| --- | --- | --- | --- | --- |
| 1 | `package.json`（改）、`package-lock.json`（新） | 加 `dependencies.pg`（`^8.23.1`）、`devDependencies["@playwright/test"]`（固定 `1.65.1`，见 H-2）、`engines.node: ">=22"`；`scripts`：`test` 改为 `node --test tests/orders.test.mjs tests/unit/`，新增 `test:integration`、`test:e2e`、`start` | 开发者命令 | `npm ci` 成功 |
| 2 | `src/orders.mjs`（改） | 把 `check` 的逐条判断抽成导出函数 `orderProblems(input)`，返回 `[{ field, message }]`，**判断条件、消息原文和判断顺序都不变**（某字段缺少时不再对它报格式问题，与原来先报“缺少”一致）；`check` 改为“取第一条问题抛出”，所以 `createOrder` 对外行为不变。逐盆判断先确认这一盆是对象：`pots[i]` 为 `null`/`undefined` 时不读它的属性，直接记该盆的现有消息“每盆要有大于 0 的盆径和日单价”（D-16）。这样“缺少 id、同时某一盆为 `null`”仍先得到“缺少 id”，与原来一致，不会在 `null` 上抛 `TypeError`。**不在这里加任何新的校验**：日历日期检查和 JSON 类型检查只做在接口层（第 8a 步，D-3、D-14） | FR-030、AC15、规格第八节、AS-5 | `tests/orders.test.mjs` 原有 4 个用例不改、全部通过；新增 `tests/unit/order-problems.test.mjs`（另断言 `createOrder` 对 `2026-02-30` 照旧接受，守护“对外行为不变”；另断言“缺少 id 且 `pots: [null]`”时 `createOrder` 抛出“缺少 id”、`orderProblems` 第一条为 `{ field: 'id' }` 且不抛 `TypeError`；“其他字段齐全、`pots: [null]`”时 `createOrder` 抛出“每盆要有大于 0 的盆径和日单价”、不保存） |
| 3 | `src/domain/dates.mjs`（新） | 日期工具：`YYYY-MM-DD` 与日序号互转、加减天数、相差天数、`isCalendarDate(s)`（日历上存在的日期）、`todayIn(timeZone, now)`（用 `Intl.DateTimeFormat` 取苗圃所在地日历日） | A6、FR-040 | `tests/unit/dates.test.mjs` |
| 4 | `src/domain/decimal.mjs`（新） | 用 BigInt 做精确十进制：解析日单价、乘倍率（×1.5、×2）、求和、四舍五入到角、按 R13 格式化；`toPlainDecimal(n)` 把有限的 JSON 数字（含 `1e-7` 这类指数写法）按 `String(n)` 的位数精确展开成普通十进制文字 | FR-073～FR-076、AS-1 | `tests/unit/decimal.test.mjs` |
| 5 | `src/domain/status.mjs`（新） | `currentStatus(order, today)`、`dayStatus(order, day)`、关键日期 `pickupFrom`（P）、`custodyFrom`（P+8）、`earliestTransferDate`（P+38）、`custodyDayNumber(order, today)` | FR-040～FR-042、AC6、AC-112 | `tests/unit/status.test.mjs` |
| 6 | `src/domain/billing.mjs`（新） | `settle(chain, checkOutDate)`：续寄链合并结算，输出结构见 6.5 `Settlement` | FR-072～FR-077、FR-084、AC1～AC5、AC8、AC14、AC-108、AC-114、AC-118 | `tests/unit/billing.test.mjs` |
| 7 | `src/domain/transfer.mjs`（新） | `transferCheck(order, notices, today)`：四项条件逐项满足与否、当前情况和还差什么 | FR-060～FR-062、AC10～AC12、AC-109 | `tests/unit/transfer.test.mjs` |
| 8 | `src/domain/rules.mjs`（新） | 通知日期、出园日（含“已转待处置的单子出园日不早于转待处置日”，DC-0002）、续寄输入的校验，返回 `[{ field, message }]`；可办理操作判断 `allowedActions(order, today, role)` | FR-050～FR-053、FR-070、FR-080、FR-091、AC-101、AC-107、AC-115、DC-0002 | `tests/unit/rules.test.mjs` |
| 8a | `src/server/input.mjs`（新） | 接口层输入检查（6.1“请求体字段的类型检查”）：先查类型与形状，再交给 `orderProblems` / `rules.mjs`，最后查日历日期；输出规范化后的输入（盆径、日单价为普通十进制文字） | SP-002、ER-002、AC-119、D-3、D-14 | `tests/unit/input.test.mjs` |
| 9 | `migrations/001_init.sql`（新）、`src/server/db.mjs`（新） | 建表（第五节）；连接池按 `AIDH_DEP_DB_*` 建立；启动时在 advisory lock 下按版本号执行未执行的迁移；`withTransaction(fn)` | AS-4、ER-001 | `tests/integration/db.test.mjs` |
| 10 | `src/server/log.mjs`、`src/server/http.mjs`、`src/server/clock.mjs`（新） | 单行 JSON 日志；请求体读取（限 64 KB）、JSON 响应、Cookie、查询参数严格解析；`now`/`today` 取值（含测试时钟，见 7.3） | SP-002、SP-003、FR-025 | `tests/unit/query.test.mjs` |
| 11 | `src/server/auth.mjs`、`src/server/accounts.mjs`（新） | scrypt 口令散列与核对、会话的创建/续期/过期/退出、启动时按 `AIDH_SECRET_ACCOUNTS` 同步账号 | FR-001～FR-005、AC16、AC-113、SP-001、SP-003 | `tests/integration/auth.test.mjs` |
| 12 | `src/server/repo.mjs`（新） | 寄养单、盆栽、通知、出园、转待处置、续寄的 SQL；列表查询把状态写成 SQL `CASE`，在数据库里筛选、计数和分页 | FR-020～FR-024、FR-030、FR-050、FR-063、FR-070、FR-080～FR-082 | 由第 13 步的集成测试覆盖 |
| 13 | `src/server/api.mjs`、`src/server/app.mjs`、`src/server/main.mjs`（新） | 路由与第六节的接口契约；`createApp({ pool, timeZone, testClockToken })` 供测试在进程内启动；`main.mjs` 读环境变量、执行迁移、同步账号、监听 `PORT`（缺省 8080） | 第六节全部接口 | `tests/integration/*.test.mjs` |
| 14 | `public/`（新）：`login.html`、`orders.html`、`order.html`、`new.html`、`app.css`、`app.js`、`login.js`、`orders.js`、`order.js`、`new.js` | 三个页面加登录页，画面按原型（LF-001～LF-013），去掉原型专属的演示栏、说明框、导览和“待定”标记；日期显示用 `Intl.DateTimeFormat('zh-CN')` | FR-001～FR-092、LF-001～LF-013 | `tests/e2e/*.spec.mjs` |
| 15 | `Dockerfile`、`.dockerignore`（新） | 见第九节 | 部署 | `node --check` 与构建命令 |
| 16 | `scripts/provision-test-accounts.mjs`（新） | 测试环境准备命令：建核验账号（7.4） | 可测性 | 本地对 dev 库运行两次，第二次不报错 |
| 17 | `tests/e2e/`（新）：`playwright.config.mjs`、`support/*.mjs`、`*.spec.mjs` | 端到端用例（第八节） | 全部 AC | 本地 `localhost` 跑通 |
| 18 | `README.md`（改） | 补“已有功能”“运行”“测试”三段，写明新命令；寄养单数据示例保持不变 | 说明 | — |

已有测试文件 `tests/orders.test.mjs` **不改、不删**。

计划阶段已写出（本次一并交付，实现时按需细化而不改语义）：`docs/dependencies.json`、`docs/deployment.json`、`scripts/probe-db.sh`、`.ai-delivery/features/001-v1/runtime/deployment.json`。

## 三、业务规则的实现口径

下文 P 为约定取回日，T 为今天（苗圃所在地日历日，按 `NURSERY_TIME_ZONE`，见 D-5），日期加减按日历日。

### 3.1 状态（`src/domain/status.mjs`）

接口与数据中的状态取值（页面显示括号中的中文）：`boarding`（在养）、`awaiting_pickup`（待取）、`custody`（代管）、`pending_disposal`（待处置）、`closed`（已结束）。

`currentStatus(order, T)` 按下面顺序判断，命中即返回（FR-040、FR-041、AC6、AC-112）：

1. 有出园日 `checkedOutOn`，或已续寄（有 `renewedTo`）→ `closed`；
2. 有转待处置日 `transferredOn` → `pending_disposal`；
3. T ≥ P+8 → `custody`；
4. T ≥ P → `awaiting_pickup`；
5. 其余（包括进园日晚于 T 的提前登记单）→ `boarding`。

`dayStatus(order, d)`（计价用，FR-042）：`transferredOn` 存在且 d ≥ `transferredOn` → `pending_disposal`；d ≥ P+8 → `custody`；d ≥ P → `awaiting_pickup`；否则 `boarding`。

状态不入库，每次按 T 计算，所以“随日期自动变化、不需要人改”（AC6）自然成立；只往后走由“出园、续寄、转待处置只能写一次、没有撤销接口”保证（FR-041）。

### 3.2 结算（`src/domain/billing.mjs`）

输入：续寄链 `chain`（从原单到链尾，每张单含 `id`、`checkIn`、`pickupDate`、`transferredOn`、`renewedOn`、`pots`）和出园日 `checkOutDate`（属于链尾）。

1. 分段：第 k 张单的养护日是 `checkIn+1` 到截止日（含）；截止日为该单的 `renewedOn`（截止原因 `renewal`），链尾为 `checkOutDate`（截止原因 `checkout`）。进园当天不计、截止当天计（FR-072、FR-082、AC1）。
2. 每个养护日按该段所属单的 `dayStatus` 定状态；状态为 `custody`、`pending_disposal` 的日子加价倍率为 2，其余为 1（FR-073、FR-042、AC5、AC8）。
3. 大盆倍率：盆径 ≥ 40 为 1.5，否则为 1（FR-073、AC2）。续寄单的盆栽与原单相同（FR-081），按盆的序号对齐。
4. 每盆每日金额 = 日单价 × 大盆倍率 × 加价倍率；每盆金额 = 各日之和（FR-075），全程用 `decimal.mjs` 精确计算，不取整。
5. 保底：全链养护日合计 `totalCareDays` < 3 时补 `3 − totalCareDays` 天，按日单价 × 大盆倍率计，不加价（FR-074、AC3）。
6. 整单合计 = 各盆金额之和（未取整值另行返回），四舍五入到角：分位 ≥ 5 进一角（AS-1、AC4）。只在这里取整一次。
7. 明细行：在一段之内，把状态相同的连续日期合成一行（FR-077）；保底补足单列一行。
8. 金额格式（FR-076、R13）：逐盆金额和明细金额为去掉末尾 0 的十进制字符串（`"67.5"`、`"45"`、`"12.45"`、`"18.675"`）；整单合计固定一位小数（`"27.0"`）。

验收数字（单元测试逐条断言）：AC1 13.5/13.5；AC2 67.5、45、112.5；AC3 13.5、13.5、27.0（另测 0 个养护日）；AC4 12.45→12.5、12.34→12.3；AC5 64+24=88.0，40 厘米盆 132；AC14 152.0；AC-108 64、24、28、36、152.0；AC-114 18.675、45；AC-118 原单 12 月 10～12 日按原价。

### 3.3 转待处置条件（`src/domain/transfer.mjs`）

`transferCheck(order, notices, T)` 返回四项 `conditions`，每项 `{ key, met, facts }`，另返回 `allMet` 和 `shortfalls`（未满足项的说明）。N = T − (P+8) + 1；有效通知为日期 ≥ P 的该单自己的通知（FR-060、FR-083、AC-109）：

| key | 满足条件 | `facts` 字段 | 未满足时的说明（`shortfalls[].message`，页面原样显示） |
| --- | --- | --- | --- |
| `status` | 当前状态为 `custody` | `status` | “当前状态是“{状态}”，只有“代管”的单子才能转待处置” |
| `custodyDays` | N ≥ 31 | `custodyFrom`（P+8）、`custodyDay`（N，未进入代管时为 `null`）、`earliestDate`（P+38）、`daysShort`（31−N） | 已进入代管：“代管养护日还没满 30 个：今天是第 N 个，还差 31−N 天，最早 {P+38} 可以转”；未进入代管：“还没进入代管：{P+8} 起代管，最早 {P+38} 可以转” |
| `noticeCount` | 有效通知 ≥ 2 | `validCount`、`countShort`（2−n）、`ignoredDates`（早于 P 的通知日期） | “有效通知 n 次，还差 2−n 次”，有不计数的通知时追加“{日期…}的通知早于约定取回日，不计” |
| `noticeSpan` | 最早与最晚有效通知相差 ≥ 5 天 | `firstDate`、`lastDate`、`gapDays`、`daysShort`（5−g） | “最早 {first} 与最晚 {last} 两次通知相隔 g 天，还差 5−g 天”；有效通知不足 2 次：“有效通知不足 2 次，无法计算相隔天数” |

说明里的日期在服务端以 `YYYY-MM-DD` 放进 `facts`；`message` 里的日期由服务端按“2027年1月17日”格式写好（用 `Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year:'numeric', month:'long', day:'numeric' })`），页面直接显示。AC11 断言“第 24 个、还差 7 天、最早 2027年1月17日”；AC12 断言“12月12日与12月16日相隔 4 天、还差 1 天”及“12月9日的通知不计”。

### 3.4 其他操作的规则（`src/domain/rules.mjs`）

| 操作 | 前提状态（不满足 → 409） | 输入规则（不满足 → 400，消息原文） | 对应 |
| --- | --- | --- | --- |
| 记录通知 | 不是 `closed` | `date` 必填、是日历日期（“通知日期 不是 YYYY-MM-DD 格式”）；≥ 本单进园日（“通知日期不能早于进园日”）；≤ T（“通知日期不能晚于今天”） | FR-050～FR-053、AS-2、AC-101 |
| 登记出园与预览 | 不是 `closed` | `date` 同上格式；≥ 本单进园日（“出园日不能早于进园日”）；≤ T（“出园日不能晚于今天”）；**已转待处置的单子 ≥ 转待处置日**（“出园日不能早于转待处置日”） | FR-070、FR-071、A4、AC-115、AC-116、DC-0002 |
| 转待处置 | 角色为主管（否则 403）；不是 `closed` | 无输入；四项条件按 3.3（不满足 → 422） | FR-010、FR-060～FR-063 |
| 续寄 | `awaiting_pickup`、`custody`、`pending_disposal` | `newId` 必填（“缺少 续寄单号”）、不与已有单号重复（“寄养单 {单号} 已存在”）；`renewDate` 格式同上、≥ 原单 P（“续寄日不能早于原单约定取回日”）、≤ T（“续寄日不能晚于今天”）、待处置单 ≥ 转待处置日（“续寄日不能早于转待处置日”）；`pickupDate` 必填、格式同上、≥ `renewDate`（“新的约定取回日不能早于续寄日”） | FR-080～FR-082、R6～R8、AC-107 |
| 新建 | — | 接口层类型检查（6.1）→ `orderProblems`（现有消息与顺序）→ 日历日期检查（D-3）→ 单号重复 | FR-030、AC15、AC-119 |

“已转待处置的单子出园日不早于转待处置日”来自产品负责人的决定 DC-HT-DLV-20261228-194A8BF0C014-0002（按 D2-1 状态只往后走，系统拒收），规格 FR-070 没有这一条，计划按决定加上（见 12.1 RS-1）。只看要出园的这张单（链尾）自己的 `transferredOn`：链上更早的单如果转过待处置，它的转入日不晚于它的续寄日，也就不晚于链尾的进园日，已由“不早于进园日”覆盖。

一次提交的输入问题全部列出（`problems` 数组），页面逐项显示（ER-002、LF-012）。前提状态在事务内对该单行加锁（`SELECT … FOR UPDATE`）后判断，所以两个人同时出园或续寄时只有一个成功，另一个得到 409 和该单当前状态（ER-001、AC-117）。

续寄在一个事务中完成（FR-081、FR-082、R15）：锁原单 → 校验 → 插入续寄单（`nursery` 同原单，`orderedOn` 与 `checkIn` 取续寄日，`pickupDate` 取新日期，`renewedFrom` 为原单号）→ 复制原单盆栽（盆径、日单价、序号不变）→ 原单写 `renewedTo`、`renewedOn`、`renewedBy`。单号冲突由主键兜底，冲突时回滚并按“寄养单 {单号} 已存在”返回 400。

出园在一个事务中完成：锁链尾单 → 校验 → 用 `settle` 算出结算 → 写 `checkedOutOn`、`checkedOutBy` 和结算快照 `settlement`。已出园的单子详情页显示这份快照，不再重新计算（FR-078；理由见 D-6）。

## 四、页面

页面路径（服务端对未登录的页面请求返回 302 到 `/login?next={原路径}`；`next` 见下方“页面的查询参数”）（FR-001、AC16）：

| 路径 | 文件 | 内容 | 对应 |
| --- | --- | --- | --- |
| `/login` | `login.html`、`login.js` | 登录页（LF-001） | FR-001～FR-003 |
| `/` | — | 302 到 `/orders` | FR-001 |
| `/orders` | `orders.html`、`orders.js` | 寄养单列表；筛选条件放在网址查询参数里（`status`、`nursery`、`q`、`page`），刷新和返回不丢 | FR-020～FR-026、LF-003、LF-004 |
| `/orders/new` | `new.html`、`new.js` | 新建寄养单 | FR-030～FR-032、LF-012 |
| `/orders/{单号}` | `order.html`、`order.js` | 寄养单详情及四个对话框（记录通知、登记出园、续寄、确认转为待处置） | FR-050～FR-092、LF-005～LF-011 |

- **页面的查询参数**（页面是浏览器地址，不是接口；接口的规则见 6.1）：
  - `/orders` 的 `status`、`nursery`、`q`、`page` 由页面脚本原样转给 `GET /api/orders`，取值不合要求时页面显示接口返回的原因（`alert`），不显示列表（FR-025、AC-106）；地址里其他参数也原样转过去，同样被接口拒绝并显示原因，与接口一致。
  - `/login?next=`：只接受以单个 `/` 开头、第二个字符不是 `/` 或 `\` 的站内路径；不合要求时忽略，登录后进入列表。理由：`next` 是登录后跳转的目标，拒收会让用户停在一个登录不了的错误页，而唯一的风险是被引到站外（开放跳转），忽略站外地址就消除了这个风险；它不是返回数据的接口条件，不存在“以为条件生效、实际拿到未过滤数据”的问题（组织约定的原因不适用）。
  - `/`、`/orders/new`、`/orders/{单号}`、`/login` 的其他参数：不读取、不报错（页面不按它们返回任何数据，数据都来自接口）。
- 页面脚本只调用第六节的接口；“今天”一律取 `GET /api/me` 返回的 `today`，不用浏览器时钟（保证与服务端判断一致，也让 7.3 的测试时钟对页面生效）。
- 顶部栏（LF-002）：产品名、导航、今天日期、账号姓名、角色标签、“退出”。
- 接口返回 401 时，页面跳到 `/login?next={当前路径}`，并提示“登录已过期，请重新登录”或“请先登录”（FR-004、ER-003）。
- 日期显示：`Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', … })` 对 `YYYY-MM-DD` 按 UTC 零点格式化，完整日期为“2027年1月17日”，月日为“12月10日”（LF-013、组织决策）。不引入日期库。
- 原型专属内容（演示栏、原型说明、导览页、“待定 R…”标记）不做（规格第七节）。
- 辅助文字（操作成功提示、空列表说明、列表“说明”栏）按原型写法（FR-099）。“说明”栏用接口返回的 `noteFacts` 在页面上拼成原型中的句式（如“代管第 31 天，天数已够转待处置”）。

## 五、数据模型（`migrations/001_init.sql`）

所有表建在连接用户的默认 schema（`search_path` 第一项）中；集成测试为每次运行建独立 schema（7.3）。

### `schema_migrations`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `version` | `integer` | 主键 |
| `applied_at` | `timestamptz` | 非空，缺省 `now()` |

### `accounts`

| 字段 | 类型 | 约束 / 说明 |
| --- | --- | --- |
| `login` | `text` | 主键；登录名 |
| `name` | `text` | 非空；姓名，显示在顶部栏、通知记录人、出园登记人、转待处置操作人 |
| `role` | `text` | 非空，`CHECK (role IN ('frontdesk','supervisor'))` |
| `password_hash` | `text` | 非空；`scrypt$N$r$p$salt(base64)$hash(base64)` |
| `source` | `text` | 非空，`CHECK (source IN ('config','test-setup'))`：来自 `ACCOUNTS` 配置，或测试环境准备命令 |
| `disabled` | `boolean` | 非空，缺省 `false`；停用的账号不能登录，已有会话失效 |
| `updated_at` | `timestamptz` | 非空，缺省 `now()` |

### `sessions`

| 字段 | 类型 | 约束 / 说明 |
| --- | --- | --- |
| `token_hash` | `text` | 主键；会话令牌（32 字节随机数）的 SHA-256 十六进制，库里不存原令牌 |
| `login` | `text` | 非空，外键 → `accounts.login`，`ON DELETE CASCADE` |
| `created_at` | `timestamptz` | 非空 |
| `last_seen_at` | `timestamptz` | 非空；每次已登录的请求更新为“现在” |

### `orders`

| 字段 | 类型 | 约束 / 说明 |
| --- | --- | --- |
| `seq` | `bigint` | `GENERATED ALWAYS AS IDENTITY`，唯一；登记先后，列表按它倒序（R4） |
| `id` | `text` | 主键；寄养单号（含续寄单号），全库唯一（FR-030、FR-080） |
| `nursery` | `text` | 非空；苗圃代码 |
| `ordered_on` | `date` | 非空；下单日期 |
| `check_in` | `date` | 非空；进园日（续寄单为续寄日） |
| `pickup_date` | `date` | 非空；`CHECK (pickup_date >= check_in)` |
| `created_at` | `timestamptz` | 非空 |
| `created_by` | `text` | 非空，外键 → `accounts.login` |
| `renewed_from` | `text` | 可空，唯一，外键 → `orders.id`；续自哪张单 |
| `renewed_to` | `text` | 可空，唯一，外键 → `orders.id`（`DEFERRABLE INITIALLY DEFERRED`）；续寄到哪张单 |
| `renewed_on` | `date` | 可空；续寄日；与 `renewed_to` 同时为空或同时有值（`CHECK`） |
| `renewed_by` | `text` | 可空，外键 → `accounts.login` |
| `checked_out_on` | `date` | 可空；出园日 |
| `checked_out_by` | `text` | 可空，外键 → `accounts.login` |
| `transferred_on` | `date` | 可空；转待处置日 |
| `transferred_by` | `text` | 可空，外键 → `accounts.login` |
| `settlement` | `jsonb` | 可空；出园时写入的结算快照（6.5 `Settlement` 结构），只写在出园的那张单（链尾）上；与 `checked_out_on` 同时为空或同时有值（`CHECK`） |

另加 `CHECK (NOT (checked_out_on IS NOT NULL AND renewed_to IS NOT NULL))`，一张单不能既出园又续寄。索引：`(seq DESC)`、`(nursery)`、`(pickup_date)`。

### `pots`

| 字段 | 类型 | 约束 / 说明 |
| --- | --- | --- |
| `order_id` | `text` | 外键 → `orders.id`，`ON DELETE CASCADE` |
| `position` | `integer` | 从 1 起的序号；主键 `(order_id, position)` |
| `diameter_cm` | `numeric` | 非空，`CHECK (diameter_cm > 0 AND diameter_cm <> 'Infinity')`（兜底，接口层已挡住，6.1） |
| `daily_price` | `numeric` | 非空，`CHECK (daily_price > 0 AND daily_price <> 'Infinity')`；用 `numeric` 保留原值，读出为字符串，交 `decimal.mjs` 精确计算 |

### `notices`

| 字段 | 类型 | 约束 / 说明 |
| --- | --- | --- |
| `id` | `bigint` | `GENERATED ALWAYS AS IDENTITY`，主键 |
| `order_id` | `text` | 非空，外键 → `orders.id`，`ON DELETE CASCADE`；索引 |
| `notice_date` | `date` | 非空 |
| `recorded_by` | `text` | 非空，外键 → `accounts.login` |
| `recorded_at` | `timestamptz` | 非空 |

通知没有修改、删除的接口（FR-053、R1）。列出时按 `notice_date, id` 排序（FR-054）。

`orders` 的外键 `renewed_to`、`renewed_from` 与 `pots`、`notices` 的 `ON DELETE CASCADE` 只为端到端用例按单号前缀清理自造数据（7.3）；产品没有删除功能。

## 六、接口契约

接口契约的正式位置：本节；实现时同步写进 `docs/api.md`（与本节一致，供核验与后续交付查阅）。

### 6.1 通用约定

- 基础路径 `/api`，请求与响应都是 `application/json; charset=utf-8`。带请求体的 `POST` 必须带 `Content-Type: application/json`，否则 415 `UNSUPPORTED_MEDIA_TYPE`（同时挡住跨站表单提交）。请求体上限 64 KB，超过 413 `PAYLOAD_TOO_LARGE`；不是合法 JSON 时 400 `INVALID_JSON`。
- 身份：登录后服务端设置 Cookie `pb_session`（`HttpOnly; Secure; SameSite=Lax; Path=/`，不设过期时间）。除 `POST /api/session` 与 `GET /healthz` 外，全部接口要求已登录。一律带 `Secure` 的依据：测试环境、模拟运行环境与正式环境的对外地址都是平台给的 HTTPS 地址（`runtime/candidate.md`：“对外服务得到平台给出的 HTTPS 地址（TLS 在网关终止，请求以 HTTP 转发到该服务的 `port`）”；`runtime/agent-pod.md`：核验操作“`AIDH_SERVICE_{N}_URL` 给出的 HTTPS 地址”），浏览器看到的是 https；本地开发用 `http://localhost`，已实测 Chromium 接受（H-4）。后备见 H-6。
- 会话有效期：距上次已登录的请求超过 8 小时（480 分钟）即失效，失效后的请求返回 401，不执行操作（FR-004、ER-003）。每次已登录的请求把 `last_seen_at` 更新为现在。
- 日期一律为 `YYYY-MM-DD` 字符串；金额一律为十进制字符串（格式见 3.2 第 8 条）。
- 错误体统一为：

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "给人看的中文说明",
             "problems": [{ "field": "pickupDate", "message": "约定取回日不能早于进园日" }],
             "param": "page", "reason": "必须是大于等于 1 的整数",
             "status": "closed", "shortfalls": [] } }
```

  只有与该错误码相关的字段出现（见下表）。错误体不回显查询参数的原值（组织约定）。

| HTTP | `code` | 何时 | 附加字段 |
| --- | --- | --- | --- |
| 400 | `INVALID_JSON` | 请求体不是 JSON 对象 | — |
| 400 | `VALIDATION_FAILED` | 请求体字段不合要求 | `problems` |
| 400 | `INVALID_QUERY` | 查询参数不合要求（6.4） | `param`、`reason` |
| 401 | `UNAUTHENTICATED` | 没有会话、会话无效或已过期 | `reason`：`missing` / `expired` |
| 401 | `INVALID_CREDENTIALS` | 账号不存在、已停用或口令不对；`message` 固定为“账号或密码不对，请重新输入” | — |
| 403 | `FORBIDDEN_ROLE` | 前台账号执行转待处置；`message` 为“只有主管能转待处置” | — |
| 403 | `TEST_CLOCK_FORBIDDEN` | 带了测试时钟头但令牌不对（7.3） | — |
| 404 | `ORDER_NOT_FOUND` | 单号不存在 | — |
| 404 | `NOT_FOUND` | 路径不存在 | — |
| 405 | `METHOD_NOT_ALLOWED` | 路径存在、方法不对 | — |
| 409 | `ORDER_STATE_CONFLICT` | 该单当前状态不能做这个操作（含被别人先出园、续寄、转待处置） | `status`（当前状态），`message` 如“该单已结束，不能登记出园” |
| 413 | `PAYLOAD_TOO_LARGE` | 请求体超过 64 KB | — |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | `POST` 不是 JSON | — |
| 422 | `TRANSFER_CONDITIONS_NOT_MET` | 转待处置条件不全满足 | `shortfalls`（3.3），`status` |
| 500 | `INTERNAL` | 未预期的错误；`message` 固定为“系统出错，请稍后再试”，不带内部细节 | — |

- 未识别的请求体字段：忽略（与现有 `createOrder` 保存原样字段不同，接口只取契约列出的字段，其余丢弃，不入库）。
- 路径中的单号按 URL 解码后精确匹配。
- **查询参数（全部接口统一，组织约定）**：每个接口只接受下表列出的查询参数；**未识别的参数名一律拒绝**，400 `INVALID_QUERY`，`param` 为该参数名，`reason` “不认识的参数”；同一参数出现不止一次 400，`reason` “只能出现一次”；取值不合要求按该接口的表返回 400 与原因；错误体不回显原值。多个问题时报第一个（按表中顺序，未识别参数最后）。由 `http.mjs` 中一个公用的 `parseQuery(url, spec)` 执行，各接口只传自己的参数表，不各写一遍。查询参数检查在登录检查之后、业务处理之前（未登录时仍先得 401）。`GET /healthz` 不要求登录，同样按此规则。

| 接口 | 接受的查询参数 |
| --- | --- |
| `GET /api/orders` | `status`、`nursery`、`q`、`page`（6.4） |
| `GET /api/orders/{id}/checkout-preview` | `date`（6.6） |
| 其他全部接口：`GET /healthz`、`POST`/`DELETE /api/session`、`GET /api/me`、`POST /api/orders`、`GET /api/orders/{id}`、`POST /api/orders/{id}/notices`、`POST /api/orders/{id}/checkout`、`POST /api/orders/{id}/transfer`、`POST /api/orders/{id}/renewals` | 无；带任何查询参数都按“不认识的参数”拒绝 |

- **请求体字段的类型检查（`src/server/input.mjs`，SP-002、ER-002、AC-119）**：现有 `orderProblems` 的判断（`!(pot.diameterCm > 0)`、`DATE.test(x)`）依赖 JavaScript 隐式转换，对 JSON 输入不够（`"Infinity" > 0`、`true > 0`、`[5] > 0` 为真，`DATE.test(["2026-12-01"])` 为真；`pot` 为 `null` 原来会抛 `TypeError`，第二节第 2 步已改为记现有消息，见 D-16）。所以接口先查类型、再交给现有规则；这只是把现有规则的意图落实到 JSON 输入，不收紧任何正常取值（页面发出的值都能通过）：

| 字段 | 必须是 | 不合要求时（400 `VALIDATION_FAILED`，`problems[]`） |
| --- | --- | --- |
| 新建：`id`、`nursery` | 缺失、`null`、空串时同现有“缺少 {字段}”；其他值必须是 JSON 文字（string） | 非文字：“{字段} 必须是文字”（如“id 必须是文字”） |
| 新建：`orderedOn`、`checkIn`、`pickupDate` | 缺失、`null`、空串时同现有“缺少 {字段}”；其他值必须是文字，再按现有格式规则和日历日期检查（D-3） | 非文字、格式不对或日历上不存在：“{字段} 不是 YYYY-MM-DD 格式” |
| 新建：`pots` | 非空数组（现有规则） | 现有“至少要有一盆” |
| 新建：`pots[i]` | 对象（不是 `null`、数组）；`diameterCm`、`dailyPrice` 各为有限的 JSON 数字（`Number.isFinite`），或匹配 `^\d+(\.\d+)?$` 的文字；然后按现有规则“大于 0” | 任一不合要求：现有“每盆要有大于 0 的盆径和日单价”，`field` 为 `pots[i]` |
| 记录通知：`date`；出园：`date`；续寄：`renewDate`、`pickupDate` | 文字，`YYYY-MM-DD` 且日历上存在 | 缺失或空串：“缺少 {中文字段名}”；非文字、格式不对或不存在：“{中文字段名} 不是 YYYY-MM-DD 格式”（中文字段名为通知日期、出园日、续寄日、新的约定取回日） |
| 续寄：`newId` | 非空文字 | 缺失或空串：“缺少 续寄单号”；非文字：“续寄单号 必须是文字” |
| 登录：`login`、`password` | 非空文字 | 缺失、空串或非文字：“请填写账号” / “请填写密码” |

  - 有类型问题的字段只报类型问题，不再对它跑后续规则（避免隐式转换）；其余字段照常跑现有规则，所有问题一并列出（ER-002、LF-012）。
  - 通过检查的盆径、日单价规范化为普通十进制文字后入库：JSON 数字用 `decimal.toPlainDecimal`（`1e-7` → `"0.0000001"`），文字原样；所以入库的 `numeric` 不会出现 `Infinity`、`NaN`，`decimal.mjs` 一定能解析。
  - 请求体本身不是 JSON 对象（数组、`null`、数字）：400 `INVALID_JSON`。

### 6.2 健康检查与登录

**`GET /healthz`**（不要求登录）：执行 `SELECT 1`。正常 200 `{"ok":true}`；数据库不可用 503 `{"ok":false}`。

**`POST /api/session`** 请求 `{ "login": string, "password": string }`。
- 200 `{ "account": Account }`，并设置 `pb_session`。
- 400 `VALIDATION_FAILED`：`login` 或 `password` 缺失或为空串，`problems` 为 `[{field:"login",message:"请填写账号"}]` / `[{field:"password",message:"请填写密码"}]`。
- 401 `INVALID_CREDENTIALS`。不锁定账号（FR-003）。账号不存在时也做一次 scrypt 计算，使两种失败耗时相近。

`Account` = `{ "login": string, "name": string, "role": "frontdesk" | "supervisor", "roleLabel": "前台" | "主管" }`。

**`DELETE /api/session`**：删除当前会话，清除 Cookie，204。未登录也返回 204。

**`GET /api/me`** → 200 `{ "account": Account, "today": "YYYY-MM-DD", "sessionIdleMinutes": 480 }`。

### 6.3 新建寄养单

**`POST /api/orders`** 请求：

```json
{ "id": "JY26QS0001", "nursery": "QS", "orderedOn": "2026-12-01", "checkIn": "2026-12-01",
  "pickupDate": "2026-12-10", "pots": [{ "diameterCm": 30, "dailyPrice": 4.5 }] }
```

- `diameterCm`、`dailyPrice` 接受有限的 JSON 数字，或匹配 `^\d+(\.\d+)?$` 的文字；规范化为普通十进制文字后存为 `numeric`（6.1“请求体字段的类型检查”）。
- 校验顺序：类型检查（6.1）→ `orderProblems`（现有规则与消息：缺少字段、日期格式、约定取回日不早于进园日、至少一盆、盆径与日单价大于 0）→ 日历日期检查（D-3）→ 查单号是否已存在。`problems[].field` 取 `id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate`、`pots`，单盆问题为 `pots[i]`（i 从 0 起）。
- **单号并发冲突**：先查不存在、插入时却碰到主键冲突（两人同时用同一单号保存，PostgreSQL 错误码 `23505`、约束 `orders_pkey`），与续寄相同处理：回滚，返回 400 `VALIDATION_FAILED`，`problems` 为 `[{field:"id", message:"寄养单 {单号} 已存在"}]`，不返回 500。续寄的 `newId` 冲突同样按约束名判断，`field` 为 `newId`。
- 201 `OrderDetail`（6.5）；400 `VALIDATION_FAILED`。

### 6.4 寄养单列表

**`GET /api/orders`** 查询参数（FR-021～FR-025、组织约定）：

| 参数 | 允许的取值 | 缺省 | 不合要求时（400 `INVALID_QUERY`，`param` 为参数名） |
| --- | --- | --- | --- |
| `status` | `all`、`boarding`、`awaiting_pickup`、`custody`、`pending_disposal`、`closed` | `all` | 空值或不在取值中：`reason` “必须是 all、boarding、awaiting_pickup、custody、pending_disposal、closed 之一” |
| `nursery` | 非空文字（精确匹配苗圃代码） | 全部苗圃 | 空值：“不能为空” |
| `q` | 非空文字（单号包含该文字，区分大小写，按字面匹配，`%`、`_` 不作通配） | 不按单号查找 | 空值：“不能为空” |
| `page` | 匹配 `^[1-9][0-9]*$` 的整数（不设上限：先算总张数，页码大于总页数时直接返回空页，不把大数传进 SQL） | 1 | “必须是大于等于 1 的整数” |

- 同一参数出现不止一次：400，`reason` “只能出现一次”。
- **未识别的参数名：拒绝**，400，`param` 为该参数名，`reason` “不认识的参数”（全服务统一，见 6.1）。理由：本服务没有既有接口可比照，拒绝与“不静默忽略”一致；页面只发上表的参数。
- 多个参数不合要求时报第一个（按上表顺序，未识别参数最后）。
- 页码大于总页数：200，`items` 为空，`total` 照常（FR-025）。

响应 200：

```json
{ "items": [OrderSummary], "total": 37, "page": 1, "pageSize": 20, "pageCount": 2,
  "statusCounts": { "all": 37, "boarding": 10, "awaiting_pickup": 5, "custody": 3, "pending_disposal": 1, "closed": 18 },
  "nurseries": ["BH", "QS"] }
```

- `statusCounts` 在 `nursery`、`q` 条件下统计，不受 `status` 影响（FR-021）；`total` 是同时满足三个条件的张数。
- `nurseries`：库中出现过的全部苗圃代码，升序，供苗圃下拉。
- 排序：`seq` 倒序（新登记的在前，续寄单按办理续寄的时刻算登记）（R4、AC-103）。

`OrderSummary`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id`、`nursery`、`checkIn`、`pickupDate` | string | |
| `potCount` | number | |
| `status` | string | 3.1 的取值 |
| `statusLabel` | string | 在养 / 待取 / 代管 / 待处置 / 已结束 |
| `renewedFrom` | string \| null | 续自哪张单（LF-004） |
| `noteFacts` | object | `{ checkIn, pickupDate, custodyFrom, custodyDay, transferEligible, transferredOn, checkedOutOn, renewedTo, renewedOn }`，页面据此拼“说明”栏 |
| `lastNotice` | `{ date, count }` \| null | 最近一次通知日期与总次数 |

### 6.5 寄养单详情

**`GET /api/orders/{id}`** → 200 `OrderDetail`；404 `ORDER_NOT_FOUND`（页面显示“找不到寄养单”和返回列表的链接，FR-092）。

`OrderDetail`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate` | string | |
| `status`、`statusLabel` | string | 3.1 |
| `dates` | object | `{ awaitingFrom: P, custodyFrom: P+8, earliestTransferDate: P+38 }` |
| `custodyDay` | number \| null | 代管中时为 N |
| `pots` | array | 每项 `{ position, diameterCm, dailyPrice, large, multiplier: "1.5"\|"1", dailyBase, dailySurcharged }`（后两项为每日原价与加价金额） |
| `notices` | array | 按日期先后，每项 `{ id, date, recordedBy: { name }, recordedAt, countsForTransfer }`（`countsForTransfer` 为日期 ≥ P，FR-054） |
| `transfer` | object \| null | `{ date, by: { name } }`（FR-063） |
| `transferCheck` | object \| null | 状态为 `awaiting_pickup`、`custody` 时给出 3.3 的 `{ conditions, allMet }`，否则 `null`（FR-061） |
| `checkOut` | object \| null | `{ date, by: { name } }`（FR-078） |
| `renewedFrom` | string \| null | |
| `renewal` | object \| null | 已续寄时 `{ to, date, by: { name } }` |
| `chain` | array | 整条续寄链（只有一张时为一项），每项 `{ id, status, statusLabel, checkIn, endDate, endReason: "renewal"\|"checkout"\|null, current: boolean }`（FR-085） |
| `settlement` | Settlement \| null | 本单是已出园的链尾时为出园时存下的整条链结算快照；否则 `null` |
| `settledAt` | string \| null | 本单已续寄、链尾已出园时为链尾单号（“已在 {单号} 合并结算”，FR-085） |
| `actions` | object | `{ canCheckOut, canNotice, canRenew, canTransfer, transferDisabledReason }`：按 FR-091 与当前账号角色给出；前台账号的 `transferDisabledReason` 为“只有主管能转待处置”。页面只按它显示按钮，服务端仍逐项再判断 |

`Settlement`（3.2 的输出，FR-077、FR-084）：

```json
{ "total": "152.0", "unroundedTotal": "152", "merged": true,
  "checkOutDate": "2027-01-05", "totalCareDays": 35,
  "minimum": { "applied": false, "topUpDays": 0, "potAmounts": [] },
  "pots": [{ "position": 1, "diameterCm": "30", "dailyPrice": "4", "multiplier": "1",
             "baseDays": 32, "surchargedDays": 3, "amount": "152" }],
  "segments": [{ "orderId": "JY26QS0110", "checkIn": "2026-12-01", "endDate": "2026-12-20",
                 "endReason": "renewal", "careDays": 19,
                 "rows": [{ "from": "2026-12-02", "to": "2026-12-09", "status": "boarding",
                            "statusLabel": "在养", "days": 8, "surcharged": false,
                            "potAmounts": ["32"] }] }] }
```

- `pots[].baseDays` 含保底补足天数；`minimum.applied` 为真时页面单列“保底补足”行（AC3 细化）。
- `segments` 只有一段时 `merged` 为 `false`，页面不显示段标题。

### 6.6 修改操作

都要求已登录；全部在事务内先锁定该单再判断（ER-001）。

| 接口 | 请求体 | 成功 | 失败 |
| --- | --- | --- | --- |
| `POST /api/orders/{id}/notices` | `{ "date": "YYYY-MM-DD" }` | 201 `OrderDetail` | 400 `VALIDATION_FAILED`（`field: "date"`）；404；409 |
| `GET /api/orders/{id}/checkout-preview?date=YYYY-MM-DD` | — | 200 `Settlement`（不改数据，AC-116） | 400 `INVALID_QUERY`（`param: "date"`，`reason` 为 3.4 的原因文字；参数缺失、重复、未识别同 6.4）；404；409 |
| `POST /api/orders/{id}/checkout` | `{ "date": "YYYY-MM-DD" }` | 200 `OrderDetail`（含 `settlement`） | 400；404；409 |
| `POST /api/orders/{id}/transfer` | `{}` | 200 `OrderDetail`（`status: "pending_disposal"`，`transfer.date` 为今天） | 403 `FORBIDDEN_ROLE`（先于其他判断）；404；409（已结束）；422 `TRANSFER_CONDITIONS_NOT_MET` |
| `POST /api/orders/{id}/renewals` | `{ "newId": string, "renewDate": "YYYY-MM-DD", "pickupDate": "YYYY-MM-DD" }` | 201 `OrderDetail`（新的续寄单） | 400（`field` 为 `newId`、`renewDate`、`pickupDate`）；404；409 |

`checkout-preview` 与 `checkout` 用同一个 `settle` 函数，所以确认前看到的结算和确认后入单的完全一致。

没有修改单子字段、删除单子、删除或修改通知、撤销出园、撤销转待处置的接口（FR-041、FR-053）。

## 七、可测性约定

现状没有可沿用的可测性约定（现状技术层“可测性约定”：无页面、无测试身份），本节全部为新增。

### 7.1 接口契约的位置

第六节；实现时同步为 `docs/api.md`。

### 7.2 关键控件的无障碍角色与可见名称

端到端用例与核验按下表定位（Playwright `getByRole` / `getByLabel`）。名称为可见文字或 `aria-label`；带括号的部分为变量。

| 页面 | 控件 | 角色 | 可访问名称 |
| --- | --- | --- | --- |
| 登录 | 账号输入框 | `textbox` | 账号 |
| 登录 | 密码输入框 | （`input type=password`，用 `getByLabel`） | 密码 |
| 登录 | 登录按钮 | `button` | 登录 |
| 登录 | 失败或“请先登录”提示 | `alert` | （提示文字） |
| 各页顶部 | 导航 | `navigation` | 主导航；内含 `link`“寄养单”“新建寄养单”（当前页 `aria-current="page"`） |
| 各页顶部 | 当前账号 | 文本，容器 `aria-label="当前账号"` | 内容为“{姓名} {前台/主管}” |
| 各页顶部 | 退出 | `button` | 退出 |
| 列表 | 页面标题 | `heading` level 1 | 寄养单 |
| 列表 | 新建入口 | `link` | ＋ 新建寄养单 |
| 列表 | 状态页签组 | `tablist` | 按状态筛选 |
| 列表 | 状态页签 | `tab`（选中项 `aria-selected="true"`） | “{状态} {张数}”，如“代管 3”“全部 37” |
| 列表 | 单号查找 | `searchbox` | 按单号查找 |
| 列表 | 苗圃筛选 | `combobox` | 苗圃（首项“全部苗圃”） |
| 列表 | 查找按钮 | `button` | 查找 |
| 列表 | 表格 | `table` | 寄养单列表；列头：单号、苗圃、进园日、约定取回日、盆数、状态、说明、最近通知、查看 |
| 列表 | 行内进入详情 | `link` | 查看 {单号} |
| 列表 | 总张数 | `status` | “共 {n} 张” |
| 列表 | 分页 | `navigation` | 分页；内含 `link`“第 {n} 页”、“下一页”、“上一页” |
| 列表 | 筛选条件错误 | `alert` | （第 6.4 节的原因） |
| 详情 | 单号 | `heading` level 1 | {单号} |
| 详情 | 状态标签 | 文本，`aria-label="状态"` | 在养 / 待取 / 代管 / 待处置 / 已结束 |
| 详情 | 卡片 | `region` | 基本信息、盆栽、结算（未出园）/ 结算明细（已出园）、取回通知记录、转待处置、续寄链 |
| 详情 | 续自 / 续寄到 | `link` | 续自 {单号} / 续寄到 {单号} |
| 详情 | 操作按钮 | `button` | 续寄、登记出园、记录通知、转为待处置（前台为 `disabled`，旁边文字“只有主管能转待处置”） |
| 详情 | 通知列表 | `list`，`aria-label="通知记录"` | 每项 `listitem` 含日期、记录人，及“早于约定取回日，转待处置时不计” |
| 详情 | 转待处置条件 | `list`，`aria-label="转待处置条件"` | 每项开头为“满足”或“不满足” |
| 详情 | 被拒提示 | `alert` | 以“没有转：条件还不满足”开头，逐条列出还差什么 |
| 详情 | 对话框 | `dialog` | 记录通知 / 登记出园 / 续寄 / 确认转为待处置 |
| 对话框 | 输入 | 用 `getByLabel` | 通知日期、出园日、续寄单号、续寄日、新的约定取回日 |
| 对话框 | 按钮 | `button` | 保存通知、确认出园、确认续寄、确认转入、取消 |
| 结算 | 整单合计 | 文本，`aria-label="整单合计"` | “{金额} 元” |
| 结算 | 逐盆相加 | 文本，`aria-label="逐盆相加"` | “逐盆相加 {金额} 元” |
| 结算 | 表格 | `table` | 每盆小计；按日期的明细（加价行含文字“加价 ×2”，保底行首格“保底补足”，段标题行以“原单”或“续寄单”开头并含单号） |
| 新建 | 单号、苗圃、下单日期、进园日、约定取回日 | 用 `getByLabel` | 同左 |
| 新建 | 每盆输入 | `spinbutton` | 第 {i} 盆盆径（厘米）、第 {i} 盆日单价（元） |
| 新建 | 盆栽操作 | `button` | ＋ 再加一盆、删除第 {i} 盆 |
| 新建 | 保存 | `button` | 保存 |
| 新建 | 保存失败 | `alert` | 以“没有保存”开头，逐条列出原因 |

### 7.3 造数与清理

- **造数入口：应用的公开接口。** 第六节的接口（新建、记通知、转待处置、续寄、出园）就是造数入口，数据规则与页面完全相同，不另开后门。进园日、约定取回日、通知日、续寄日、出园日都允许填过去的日期，所以“代管第 31 天”“已有两次通知”之类的状态，用过去的日期直接造出来，不需要等待。
- **只在测试环境开放的造数入口：测试时钟。** 有两类状态靠真实时间造不出来：
  1. AC-113 要“连续 8 小时没有操作”；
  2. 意图和规格的验收数字落在 2026 年 12 月至 2027 年 1 月的具体日期上（如 AC10 在 2027-01-17 转入、AC11 在 2027-01-10 被拒），而今天是 2026-12-28，要原样复现就必须把“今天”设到这些日子。

  做法：服务读到应用值 `TEST_CLOCK_TOKEN`（依赖声明中标 `testOnly`，只在测试环境有值）时，接受请求头 `X-Test-Clock-Token: {令牌}` 与 `X-Test-Now: {ISO 8601 时刻，带时区，如 2027-01-17T09:00:00+08:00}`。两头齐全且令牌相符时，本次请求的“现在”取 `X-Test-Now`（“今天”由它按苗圃时区换算），影响状态判断、日期上限、转入日期、会话有效期与 `last_seen_at`。令牌不符时返回 403 `TEST_CLOCK_FORBIDDEN`；`X-Test-Now` 不是合法时刻时返回 400 `VALIDATION_FAILED`（`field: "X-Test-Now"`）。没有配置 `TEST_CLOCK_TOKEN` 时（模拟运行环境与正式环境）这两个请求头一律忽略。
  - 只按请求生效，不改全局时钟，所以同时运行的用例互不影响。
  - 它不放宽任何校验：所有“不晚于今天”“满 30 个代管养护日”之类的规则照常执行，只是“今天”换了。
  - Playwright 用 `browserContext.setExtraHTTPHeaders` 给页面和接口请求统一加这两个头；页面的“今天”来自 `/api/me`，跟着变。
  - **改“今天”后先重新登录。** 测试时钟同样决定会话有效期（AC-113 要靠它验证 8 小时），所以同一会话里把 `X-Test-Now` 往后调超过 8 小时，下一次请求会得到 401 `expired`。约定：端到端用例和核验每次改 `X-Test-Now` 之后，先在新的时刻重新登录，再继续操作。端到端用例用一个公用函数 `setNow(context, page, isoTime, account)` 完成“换请求头 → 打开 `/login` → 登录”，AC6（12-09、12-10、12-17、12-18 四个“今天”）、AC10（01-16、01-17）等都经它切换；只有 AC-113 的用例特意不重新登录，以验证过期。往前调（新时刻早于 `last_seen_at`）不算过期（过期判断为“现在 − `last_seen_at` > 480 分钟”）。不采用“会话只看真实时间”的做法：那样 AC-113 就要另开一个只影响会话的时钟开关，多一个机制。
  - 理由：规格要求的体验（8 小时后要求重新登录）和验收数字都要能从公开入口验证；按规则只能开一个只在测试环境生效的造数入口。
- **清理：** 每个用例生成本次运行唯一的单号前缀（`E2E{运行号6位}{用例号}`，运行号来自随机数），只用自己的单号，列表断言都加 `q={前缀}` 限定范围，所以不依赖、不影响其他数据。端到端用例在 `afterAll` 中用依赖 `db` 的连接（`AIDH_DEP_DB_*`，平台注入端到端命令）执行 `DELETE FROM orders WHERE id LIKE '{前缀}%'`（级联删除盆栽和通知）。这是测试代码直连测试库清理，服务上不增加删除接口。核验会话不连数据库，核验自造的数据留在本交付独立的测试环境中，同样以各自唯一单号隔离。
- **集成测试**：每次运行在 dev 库建独立 schema `it_{随机}`，测试结束 `DROP SCHEMA … CASCADE`；服务在进程内以 `createApp({ pool })` 启动，连接池的 `search_path` 指向该 schema。

### 7.4 测试身份与核验账号

验收标准涉及两种身份（前台、主管；AC13、AC-110），建两个账号：

| 身份 | 固定登录名 | 姓名 | `testIdentities` 机密名（口令） |
| --- | --- | --- | --- |
| 前台 | `e2e-frontdesk` | 核验前台 | `E2E_FRONTDESK_PASSWORD` |
| 主管 | `e2e-supervisor` | 核验主管 | `E2E_SUPERVISOR_PASSWORD` |

- 由部署声明的 `testEnvironmentSetupCommands` 建好：`npm ci --omit=dev --no-audit --no-fund && node scripts/provision-test-accounts.mjs`。脚本用注入的 `AIDH_DEP_DB_*` 连接测试库，先执行迁移（与服务同一个迁移函数，加 advisory lock，可重复执行），再按上表以 `source='test-setup'` 插入或更新两个账号（口令取 `AIDH_SECRET_E2E_FRONTDESK_PASSWORD`、`AIDH_SECRET_E2E_SUPERVISOR_PASSWORD`，scrypt 散列后入库，`disabled=false`）。可重复执行，只建不清；口令变量缺失时退出码 1，日志只写“缺少 {变量名}”，不写值。
- 测试时钟令牌 `TEST_CLOCK_TOKEN` 是服务自己要读的值，只写进依赖声明（`testOnly`），不写进 `testIdentities`；它的 `test` 值同样注入端到端命令与核验。
- 并发场景（AC-117）用这两个账号各开一个浏览器上下文。

### 7.5 公开观察点

| 观察点 | 从哪里读 | 取值 |
| --- | --- | --- |
| 寄养单当前状态 | `GET /api/orders/{id}` 的 `status`；`GET /api/orders` 每项的 `status`；页面状态标签（`aria-label="状态"`） | `boarding` 在养、`awaiting_pickup` 待取、`custody` 代管、`pending_disposal` 待处置、`closed` 已结束 |
| 转待处置条件 | 详情的 `transferCheck.conditions[]`（`key`、`met`、`facts`）；422 的 `shortfalls` | 3.3 |
| 结算结果 | 详情的 `settlement`；`checkout-preview` | 6.5 |
| 当前账号与“今天” | `GET /api/me` | `account.role`：`frontdesk` / `supervisor`；`today` |
| 会话是否有效 | 任一接口 401 `UNAUTHENTICATED` 的 `reason` | `missing` / `expired` |

### 7.6 端到端用例怎么运行

- 位置：`tests/e2e/`，Playwright Test（`@playwright/test` 固定 1.65.1，与镜像预装的浏览器一致），只用 Chromium，`workers: 4`，`retries: 0`。
- 访问地址取 `AIDH_SERVICE_WEB_URL`；口令取 `AIDH_SECRET_E2E_FRONTDESK_PASSWORD`、`AIDH_SECRET_E2E_SUPERVISOR_PASSWORD`；时钟令牌取 `AIDH_SECRET_TEST_CLOCK_TOKEN`；清理用 `AIDH_DEP_DB_*`。
- 每个用例自造数据（经公开接口，带测试时钟头），互不依赖，可重复执行；切换“今天”一律经 `setNow`（7.3，换时刻后重新登录）。
- 访问地址是平台给的 HTTPS 地址（`runtime/candidate.md`），带 `Secure` 的会话 Cookie 正常保存；本地为 `http://localhost`（H-4）。
- 本地（编码会话）运行：先 `PORT=8080 AIDH_SECRET_TEST_CLOCK_TOKEN=… node src/server/main.mjs`（自设一个本地令牌） 连 dev 库并用 `scripts/provision-test-accounts.mjs` 建账号，再 `AIDH_SERVICE_WEB_URL=http://localhost:8080 npm run test:e2e`。

## 八、怎么证明做对

### 8.1 验收标准与测试

U = 单元测试（`tests/unit/`），I = 集成测试（`tests/integration/`，真实 dev PostgreSQL，进程内启动服务，经 HTTP 调接口），E = 端到端（`tests/e2e/`，Playwright 对测试环境页面）。E 列的日期用 7.3 的测试时钟设成验收标准原文的日期。

| 验收标准 | U | I | E |
| --- | --- | --- | --- |
| AC1 养护日数 | billing：13.5 / 13.5 | checkout 接口返回同值 | 新建→登记出园（今天 12-04）→明细 3 天、13.5、合计 13.5 元 |
| AC2 大盆倍率 | billing：67.5、45、112.5 | — | 明细两盆金额与合计 |
| AC3 保底 | billing：1 天与 0 天两例 | — | “保底补足”行 2 天、27.0 元 |
| AC4 取整 | billing、decimal：12.45→12.5，12.34→12.3 | — | 合计 12.5 元、逐盆相加 12.45 元 |
| AC5 代管加价 | billing：64+24=88.0；40 厘米盆 132 | — | “加价 ×2”行 12-18～12-20 |
| AC6 状态随日期 | status：12-09/10/17/18 与出园后 | 列表、详情 `status` 随测试时钟变化 | 同一张单在 4 个“今天”下的状态标签 |
| AC7 状态筛选 | — | 每种状态各造一张，筛选结果恰为该状态的全部 | 页签“代管”“待处置”只列对应单子 |
| AC8 待处置计价 | billing：转入日起标加价 | — | 转入后出园，明细代管与待处置行都“加价 ×2” |
| AC9 通知记录 | — | 记两次后详情列出两条 | 记 12-10、12-15 后列表显示两条 |
| AC10 起始日 | transfer：01-16 不满足、01-17 满足 | 主管 01-16 得 422、01-17 得 200 | 页面 01-16 被拒仍“代管”，01-17 变“待处置” |
| AC11 天数不够 | transfer：第 24 个、还差 7 天、最早 2027年1月17日 | 422 `shortfalls` | 被拒提示原文 |
| AC12 通知不够 | transfer：相隔 4 天还差 1 天；只有 1 次时还差 1 次 | 422 `shortfalls` | 被拒提示与“早于约定取回日”标记 |
| AC13 权限 | rules：前台 `canTransfer=false` | 前台直接 `POST …/transfer` 得 403，状态不变 | 前台按钮不可用并显示“只有主管能转待处置” |
| AC14 续寄合并结算 | billing：152.0 分两段 | 续寄后原单 `closed`、`renewal.to`；续寄单 `renewedFrom`、盆栽相同 | 全流程页面 |
| AC15 新建 | order-problems：现有消息 | 三种不保存的 400 `problems` | 新建保存出现在列表“在养”；三种失败显示原因 |
| AC16 登录 | — | 错误口令 401；未登录 401 | 未登录打开详情→登录→回到详情；顶部显示角色 |
| AC-101 通知日期范围 | rules | 11-30、明天被拒；已结束单 409 | — |
| AC-102 通知只追加 | — | 同日两条都在；没有删改接口（`DELETE`/`PUT` 得 404/405） | 两条都显示记录人 |
| AC-103 列表默认 | — | 21 张时分两页、倒序 | 翻到第 2 页 |
| AC-104 苗圃筛选 | — | `nursery=QS` 只有 QS | 两种账号都能打开 QS、BH |
| AC-105 单号查找 | — | 包含匹配；不存在为空 | 查找框 |
| AC-106 筛选条件错误 | query：各参数 | 6.4 全部 400 情形、不回显原值 | 网址里填错 `page=0` 页面显示原因 |
| AC-107 续寄日期 | rules：各边界 | 各 400；在养单 409 | 对话框显示原因 |
| AC-108 再次续寄 | billing：三段 152.0 | 两次续寄后出园 | — |
| AC-109 续寄单通知 | transfer | 422“有效通知 0 次，还差 2 次” | — |
| AC-110 主管做前台操作 | — | 主管新建、记通知、续寄、出园都成功 | 主管账号走一遍 |
| AC-111 转入记录 | — | `transfer.date`、`by.name` | 显示“2027年1月17日由核验主管转为待处置”，没有退回按钮 |
| AC-112 提前登记 | status | 新建进园日为明天，`boarding` | — |
| AC-113 不锁定与 8 小时 | — | 连错 5 次后正确口令 200；`X-Test-Now` +8h+1min 得 401 `expired`，+7h59min 仍 200 | 页面在 8 小时后操作被带回登录页 |
| AC-114 金额格式 | decimal、billing：18.675、45 | — | — |
| AC-115 出园日范围 | rules | 11-30、明天 400；已结束 409 | 出园后没有出园、续寄按钮 |
| DC-0002 待处置单出园日 | rules：01-17 转入的单子，出园日 01-16 被拒（“出园日不能早于转待处置日”），01-17 通过 | 同一张单 `checkout` 与 `checkout-preview` 用 01-10 得 400，单子仍“待处置”、无出园日；01-17 成功 | — |
| AC-116 预览 | — | preview 不改数据 | 填日期即显示明细；取消后状态不变 |
| AC-117 并发 | — | 两个请求同时出园：一个 200、一个 409，只有一个出园日 | 两个上下文先后提交，第二个显示“已结束” |
| AC-118 待取续寄 | billing | — | — |
| AC-119 服务端校验 | input：下列每种输入的 `problems` | 盆径 0、日期非年月日、通知日期晚于今天：400，数据不变。另加（审查意见）：日单价或盆径为 `"Infinity"`、`true`、`[5]`、`"1e3"`、`"-1"`；某一盆为 `null`、数组；`id`、`nursery` 为数字或数组；三个日期之一为 `["2026-12-01"]`、`20261201`、`"2026-02-30"`；通知 `date`、出园 `date`、续寄 `renewDate`/`pickupDate` 为数组或数字；续寄 `newId` 为数字——每种都得 400（不是 500）、消息为 6.1 表中原文，且库中寄养单张数、该单通知条数不变。正常取值回归：日单价 `4.15`（数字）与 `"4.15"`（文字）、`1e-7` 都 201，入库为普通十进制 | — |
| 新建单号并发 | — | 两个请求同时用同一新单号 `POST /api/orders`：一个 201、一个 400“寄养单 {单号} 已存在”，没有 500 | — |
| 查询参数统一规则 | query：`parseQuery` | `GET /api/orders/{id}?x=1`、`GET /api/me?x=1`、`GET /healthz?x=1`、`POST …/checkout?x=1` 都得 400 `INVALID_QUERY`、`param:"x"`，且 `POST` 未执行 | — |

规格第八节“受影响的已有功能”：`tests/orders.test.mjs` 原 4 个用例不改、全部通过；按苗圃、按单号由 AC-104、AC-105、FR-092 覆盖。

### 8.2 开发者命令（`.ai-delivery/features/001-v1/runtime/deployment.json`）

| 类别 | 命令 | 全量运行一次的大致用时 |
| --- | --- | --- |
| `developerSetupCommands` | `npm ci --no-audit --no-fund` | 约 20 秒 |
| `staticAnalysis` | `git ls-files -z '*.mjs' '*.js' \| xargs -0 -r -n1 node --check` | 约 5 秒 |
| `build` | `node --input-type=module -e "await import('./src/server/app.mjs')"` | 约 1 秒 |
| `developerTests` | `node --test tests/orders.test.mjs tests/unit/` | 约 3 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests/integration/` | 约 40 秒（需要 dev 库 `AIDH_DEP_DB_*`） |
| `functionalTests` | `npm ci --no-audit --no-fund && npx playwright test -c tests/e2e/playwright.config.mjs` | 约 4 分钟（含安装约 30 秒） |

`staticAnalysis` 只做语法检查，不引入 lint 工具（D-7）。`build` 验证服务的模块图能完整加载（没有编译步骤）。

### 8.3 测试缺口

公开入口（页面、接口、测试时钟）验证不了、只能由开发者测试证明的验收要求，核验记为 `test-gap`，验收（G4）时交产品负责人逐条确认是否接受：

- TG-1 SP-003“密码与客户内容不写入日志”：核验没有日志访问入口；由集成测试检查服务输出的日志行中不含测试口令、单号和姓名。

验收标准 AC1～AC16、AC-101～AC-119 都能由核验经页面、公开接口加测试时钟复现。8.1 中只有 U、I 列的项（如 AC-108、AC-109、AC-112、AC-114、AC-118、AC-119）只是本计划的端到端用例没有重复覆盖，不是测试缺口。

## 九、依赖与部署声明

### 9.1 依赖声明 `docs/dependencies.json`（已写出）

| 依赖 / 应用值 | 内容 | 推荐 | 真实实例 |
| --- | --- | --- | --- |
| `db`（`kind: postgresql`） | 接入字段 `ADDRESS`（目标，主机:端口）、`DATABASE`、`USER`、`PASSWORD`（机密）、`SSLMODE`（`disable`/`require`）；探测脚本 `scripts/probe-db.sh`（只用 bash 与 node 内置模块完成 PostgreSQL 启动握手、SCRAM-SHA-256/MD5/明文认证和 `SELECT 1`，结果写入 `$AIDH_PROBE_RESULT`，不输出口令；没有约束，`results` 为空） | `container`：`postgres:17-bookworm`，端口 `pg`=5432，TCP 健康检查，持久存储 `/var/lib/postgresql/data` 5 Gi，数据目录设在子目录 `pgdata`（挂载根目录属主不是 postgres 用户），以 UID/GID 999 运行，口令由平台生成（`DB_PASSWORD`） | dev、test 都是 |
| 应用机密 `ACCOUNTS` | 7 个员工账号（A7）的 JSON；`requiredInProduction: true`，dev/test 可不给 | — | — |
| 应用配置 `NURSERY_TIME_ZONE`（`secret: false`） | 苗圃时区，缺省 `Asia/Shanghai`；`requiredInProduction: true`，由人确认正式环境取值 | — | — |
| 应用机密 `TEST_CLOCK_TOKEN`（`testOnly: true`） | 测试时钟令牌（7.3），只在 test 环境 | — | — |

服务读取的环境变量：`PORT`（缺省 8080）、`AIDH_DEP_DB_ADDRESS`、`AIDH_DEP_DB_DATABASE`、`AIDH_DEP_DB_USER`、`AIDH_DEP_DB_PASSWORD`、`AIDH_DEP_DB_SSLMODE`、`AIDH_SECRET_ACCOUNTS`、`AIDH_CONFIG_NURSERY_TIME_ZONE`、`AIDH_SECRET_TEST_CLOCK_TOKEN`。`AIDH_DEP_DB_AUTH_MODE` 只会是 `credential`，即用户名口令。`SSLMODE=require` 时用 `ssl: { rejectUnauthorized: true }`。数据库缺少接入字段时启动失败（退出码 1，错误日志只写缺少的变量名）。

### 9.2 部署声明 `docs/deployment.json`（已写出）

- 服务 `web`：构建上下文 `.`，构建文件 `Dockerfile`，端口 8080，健康检查 `/healthz`，对外。
- `testEnvironmentSetupCommands`：建核验账号（7.4）。
- `testIdentities`：`E2E_FRONTDESK_PASSWORD`、`E2E_SUPERVISOR_PASSWORD`（7.4）。
- 不声明 `fullEndToEndCommands`：本交付的端到端用例已在 `functionalTests` 中，避免同一组用例在一次部署后跑两遍；项目级冒烟在第 12 步登记。
- `operations.errorLogRules`：`app-error`，`kind: structured`，`field: level`，`values: ["error"]`，`messageField: msg`，`severity: high`。依据是服务的日志写法：每行一个 JSON 对象 `{"time":ISO时刻,"level":"info"|"warn"|"error","msg":英文短句,"code"?:错误码,"route"?:路由模板,"status"?:HTTP 状态,"ms"?:耗时}`；未预期异常（500）、启动失败、迁移失败、`ACCOUNTS` 格式不对时写 `level:"error"`。日志不写口令、令牌、Cookie、请求体、单号、苗圃、姓名（SP-003）；路由写模板（如 `/api/orders/:id`），不写实际路径。

### 9.3 `Dockerfile`

```
FROM node:26-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src ./src
COPY public ./public
COPY migrations ./migrations
USER node
EXPOSE 8080
CMD ["node", "src/server/main.mjs"]
```

`.dockerignore` 排除 `.git`、`node_modules`、`tests`、`.ai-delivery`、`docs`。基础镜像与 Agent Pod 的 Node 26 一致（开发者测试也在 Node 26 上跑）。

## 十、安全与隐私

- SP-001：除 `/login`、`/healthz`、`POST /api/session` 及登录页用到的静态文件外，页面与接口都在服务端核对会话；转待处置在服务端核对 `role = 'supervisor'`，先于任何业务判断（FR-010、AC13）。
- SP-002：所有输入在服务端按第三节、6.3、6.4 校验；页面检查只为体验。
- SP-003：口令用 `crypto.scrypt`（N=16384、r=8、p=1，16 字节盐，64 字节结果）散列，比较用 `timingSafeEqual`；会话令牌只存 SHA-256；日志按 9.2 写，不含秘密和客户内容。登录页的密码框为 `type=password`。
- Cookie 为 `HttpOnly; Secure; SameSite=Lax`；带请求体的接口只收 JSON，挡住跨站表单提交。
- 响应头：`Content-Security-Policy: default-src 'self'; frame-ancestors 'none'`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: same-origin`。页面用 `textContent` 或转义写入数据，不用 `innerHTML` 拼接未转义的单号、苗圃等输入。
- SP-004：没有新增联系方式，没有导出，组织的脱敏约定在本次没有适用对象。
- 凭据只经平台注入的环境变量读取，仓库中不写任何连接信息或口令。

## 十一、回退方式

本次新增服务 `web`、依赖 `db` 和应用值；对现有 `src/orders.mjs` 只做不改对外行为的重构。

1. 代码：回退本交付的合并提交即可，`src/orders.mjs` 回到原样，原有 4 个单元测试照常通过。
2. 部署：撤下服务 `web`（回退后的提交中没有 `docs/deployment.json` 的这个服务）。
3. 数据库：撤下服务后，`db` 中的表和数据（账号、会话、寄养单、通知、出园与转待处置记录）会**留下**，不自动删除；需要彻底撤回时，由技术负责人决定是否在平台上释放 `db` 实例（释放后数据不可恢复）。建议先保留，便于核对已登记的出园结算。
4. 应用值 `ACCOUNTS`、`NURSERY_TIME_ZONE`、`TEST_CLOCK_TOKEN` 可在平台上删除，不影响其他系统。
5. 撤不回的：前台按系统结算结果线下收的款、按系统状态打出的通知电话，都发生在系统之外，回退不会撤销它们。回退后不再有结算结果可查，需要时在回退前从数据库导出 `orders`、`notices` 留档。

## 十二、风险

### 12.1 规格本身的问题（请技术负责人在批准时决定是否退回规格）

- RS-1 **出园日可以早于转待处置日。** FR-070 只要求出园日“不早于进园日、不晚于今天”；续寄有“待处置的单子不早于转待处置日”（FR-080、R6），出园没有对应规则。例：1 月 17 日转待处置，1 月 20 日登记出园时把出园日填成 1 月 10 日，结算截止 1 月 10 日，待处置的养护日为 0，与“状态只往后走”（D2-1）在直觉上不一致。证据：规格 FR-070 与 FR-080 的对照。**已决定**（DC-HT-DLV-20261228-194A8BF0C014-0002，产品负责人，不退回规格）：按 D2-1，已转待处置的单子出园日不得早于转待处置日，系统拒收。计划在 3.4 出园与预览的输入规则中加这一条（消息“出园日不能早于转待处置日”，400），代码只在 `rules.mjs` 一处，测试见 8.1“DC-0002”一行。
- RS-2 **R13“最多 3 位小数”只在日单价不超过 2 位小数时成立。** 现有登记规则只要求日单价大于 0，不限小数位数（现状“说明文档与代码的差异”第 1 条），规格 FR-030 沿用。日单价为 3 位小数（如 4.155）、按 1.5 倍计时，逐盆金额会有 4 位小数。页面输入框步长 0.01（原型 new.html）挡住了这种输入，只有绕过页面直接调接口才会出现。**本计划按精确值显示（不截断、不四舍五入），整单合计照常四舍五入到角**，不另加日单价的小数位限制（加了就改变现有登记规则）。**已决定**（DC-HT-DLV-20261228-194A8BF0C014-0003，不退回规格）：按此做法实现。
- RS-3 **列表顺序的改变只做在新接口上。** 规格第八节写明列表由“登记先后、不分页”改为“新登记的在前、每页 20 张”。现有 `listOrders`（内存模块）保持原样，由原有测试守护；新的列表接口按 R4 实现。两者不共用。

### 12.2 实现风险

- RK-1 改动量大（服务、数据库、登录、三个页面、计费）。缓解：第二节的顺序先做纯函数并用验收数字证明，再接数据库和页面；每个 AC 单独提交。
- RK-2 端到端用例与冒烟共用一个测试环境同时运行。缓解：只用自己的唯一单号，列表断言加 `q` 前缀限定，状态张数只在前缀范围内断言（7.3）。
- RK-3 测试时钟是只在测试环境开放的能力，若误配到正式环境，知道令牌的人可以改变“今天”。缓解：令牌标 `testOnly`，平台不把它带进模拟运行环境和正式环境；服务启动时若开启测试时钟写一条 `level:"info"` 日志 `test clock enabled`；集成测试覆盖“未配置令牌时请求头被忽略”。
- RK-4 账号口令以明文放在 `ACCOUNTS` 机密中（没有改密码页面，意图非目标）。缓解：只存在平台机密来源，服务入库前散列，不写日志。

### 12.3 拆分建议

不拆分。理由：结算依赖状态与续寄链，转待处置依赖通知与状态，页面依赖全部接口；拆开后任何一个交付都无法独立满足一组完整的验收标准（如 AC14 同时涉及续寄、状态、加价与结算）。按第二节的顺序在一个交付内分步提交，可以在任一步停下并回退。

## 十三、自行决定的技术做法与理由

- D-1 不用 Web 框架，`node:http` 加一个小路由表。路由只有十几条；少一个依赖就少一份升级负担（宪章“最简单架构”）。
- D-2 PostgreSQL（容器）加 `pg` 客户端。理由见第一节；`pg` 是 Node 上最常用的纯 JS 客户端，不需要本地编译。
- D-3 日历日期检查**只做在新接口层**（`src/server/input.mjs`，用 `dates.isCalendarDate`），覆盖新建的三个日期、通知日期、出园日、续寄日、新的约定取回日；日历上不存在的日期（如 `2026-02-30`）返回 400，消息沿用现有的“{字段} 不是 YYYY-MM-DD 格式”。**现有 `createOrder`/`orderProblems` 不加这一条，对外行为不变**（第二节第 2 步，有单元测试守护）。依据：技术负责人的决定 DC-HT-DLV-20261228-194A8BF0C014-0001（“按你的推荐”）；本计划把该推荐理解为“同意收窄，范围只到新接口层”——理由：意图“登记时的校验规则保持不变”与规格 AS-5 管的是现有登记规则，内存模块原样保留即满足；而新接口要把日期写进数据库 `date` 列，存不下 `2026-02-30`，不拦就会变成 500，违反 ER-002；页面的日期控件本来也选不出这种日期，正常取值不受影响。若该决定的本意是别的范围，批准计划时指出即可，改动只在 `input.mjs` 一处。这一点列入结果信封的 `narrowings`。
- D-14 接口层先查 JSON 类型再跑现有规则（6.1“请求体字段的类型检查”），依据计划审查意见与 SP-002、ER-002、AC-119。只拒收页面发不出的类型（非文字、非有限数字、非对象、`"1e3"` 这类非普通十进制写法的文字），不收紧任何正常取值；新增的提示只有“{字段} 必须是文字”一种，其余沿用现有消息。其中单号、苗圃只收 JSON 文字（传数字如 `123` 返回 400“id 必须是文字”）这一项字面上碰到规格 AS-5“不增加格式或取值限制”，已由技术负责人的决定 DC-HT-DLV-20261228-194A8BF0C014-0004（“按你的推荐”，推荐为“同意：只收文字”）确认，按此实现；理由：数字单号存进 `text` 列后会与同字面的文字单号混在一起，精确匹配与查找口径说不清，而页面发出的都是文字，正常使用不受影响。列入 `narrowings`。
- D-16 `orderProblems` 逐盆判断时，不是对象的盆（`null`/`undefined`）直接记现有消息“每盆要有大于 0 的盆径和日单价”，不读属性。依据计划审查意见（第 2 轮）。效果：前面已有问题时，`createOrder` 抛出的第一条与原来完全相同；唯一的差别是“其他字段齐全、某一盆为 `null`”这种输入，原来在 `null` 上抛出 JavaScript 的 `TypeError`（程序出错，不是校验消息），现在抛出现有的校验消息——两者都不保存，判断条件和消息原文没有新增，不算改变登记规则（意图“登记时的校验规则保持不变”、AS-5）。没选“已有问题时不再往下判断”：那样 `orderProblems` 就列不全问题，接口层 `problems` 要逐项显示原因（AC15）。
- D-15 改“今天”后重新登录（7.3），测试时钟继续同时决定会话有效期。理由：AC-113 要经公开入口验证 8 小时过期，复用同一个时钟最简单；代价只是用例和核验在换时刻后多一次登录。
- D-4 金额用 BigInt 定点精确计算，不用浮点。理由：4.15×3 用浮点会得到 12.450000000000001，取整到角会出错（AC4）。
- D-5 苗圃时区用配置 `NURSERY_TIME_ZONE`，缺省 `Asia/Shanghai`，所有苗圃共用一个时区。理由：A6 只说按苗圃所在地日历日，现有数据没有时区字段，苗圃代码（QS、HQ、BH）看不出分属不同时区；正式环境由人确认取值（`requiredInProduction`）。
- D-6 结算在出园时存快照，已出园单显示快照。理由：FR-078 要求出园后“一直显示”完整结算明细；以后计费规则变化（如以后单独做的参展暂停）不会改掉已经收过钱的结算。出园前的预览按当时数据实时算。
- D-7 静态检查只用 `node --check`，不引入 ESLint 等工具。理由：项目没有 lint 约定，新增工具不指向任何需求。
- D-8 员工账号由应用机密 `ACCOUNTS` 在启动时同步，核验账号由测试环境准备命令直接写测试库。理由：A7 账号事先配置、不做账号管理页面；规则要求核验账号由准备命令建好；两者都不在服务上开账号接口。
- D-9 全部接口拒绝未识别的查询参数（FR-025 交编码计划决定；组织约定要求同一服务一致）。理由见 6.4；规则与各接口的参数表见 6.1。登录页 `next` 不合要求时忽略，理由见第四节“页面的查询参数”。
- D-10 状态不入库，按“今天”计算；列表的筛选与计数在 SQL 里用同一个 `CASE` 计算。理由：状态随日期变化（AC6），入库就需要定时任务去改，还会有改漏的窗口（AC7“不漏掉”）。纯函数 `currentStatus` 与 SQL `CASE` 的一致性由集成测试对每种状态逐一比对。
- D-11 页面为静态 HTML 加原生 JS，与原型的写法相同，没有前端构建。
- D-12 请求体中契约以外的字段丢弃。理由：防止通过接口塞入任意字段入库。
- D-13 测试时钟按请求生效（请求头），不做全局可调时钟。理由：测试环境中端到端用例与冒烟同时运行，全局时钟会互相干扰。

## 十四、待验证假设与后备做法

- H-1 `postgres:17-bookworm` 以 UID/GID 999 运行、存储根目录经 fsGroup 可写、数据目录设为子目录 `pgdata` 时能正常初始化。本环境没有容器运行时，无法验证。依赖它的决定：依赖声明的 `container` 段。后备：若第 6 步平台健康检查不过，改为 `postgres:17-alpine`（UID/GID 70）或由技术负责人改选客户提供；接入字段不变，应用代码不受影响。
- H-2 端到端命令所在镜像与 Agent Pod 相同，预装 Playwright 1.65.1 的 Chromium（`PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`）。已在本 Pod 确认（`playwright --version` 为 1.65.1，`/ms-playwright/chromium-1255`）。所以 `@playwright/test` 固定为 `1.65.1`。后备：版本对不上时，在 `functionalTests` 命令里 `npm ci` 之后加 `npx playwright install chromium`。
- H-3 准备命令与端到端命令执行时能访问 npm 源。已在本 Pod 确认（`npm view pg version` 返回 8.23.1）。后备：不能访问时以 `asks` 提出，由技术负责人决定。
- H-4（已验证）Chromium 对 `http://localhost` 接受并回送带 `Secure` 的 Cookie：本 Pod 中用 Playwright 1.65.1 实测，`Set-Cookie: pb=1; HttpOnly; Secure; SameSite=Lax` 后下一次请求带上了该 Cookie（一次性脚本在仓库外临时目录，已删除）。所以 Cookie 一律带 `Secure`，不为本地另设开关。
- H-6 测试环境、模拟运行与正式环境的访问地址是 HTTPS。依据平台文档（`runtime/candidate.md` 第 10、14 行：对外服务得到平台给出的 HTTPS 地址，TLS 在网关终止；`runtime/agent-pod.md` 第 8 行：核验用 HTTPS 地址），未在真实测试环境实测（本步骤没有测试环境）。依赖它的决定：Cookie 一律带 `Secure`。后备：若第 8 步测试环境出现“登录成功但下一次请求又要求登录”，改为按请求协议决定：`X-Forwarded-Proto` 为 `https`（网关转发头）或访问主机为 `localhost` 时带 `Secure`，否则不带；改动只在 `auth.mjs` 设置 Cookie 的一处，并补集成测试两种情形。
- H-5 平台注入的 `AIDH_DEP_DB_*` 在构建验证的开发者命令中可用（`runtime/candidate.md` 写明注入 dev 实例），集成测试依赖它。

## 十五、计划审查意见

第 1 轮计划审查的意见与人的决定，全部采纳，没有不同意的：

| 意见 / 决定 | 处理 | 改在哪里 |
| --- | --- | --- |
| D-3 与“`createOrder` 对外行为不变”矛盾；决定 DC-0001“按你的推荐” | 日历日期检查移到接口层，`createOrder`/`orderProblems` 不加新校验；对推荐的理解写在 D-3 | 第二节第 2、3、8a 步；6.1；D-3 |
| 新建接口不查字段类型（要紧） | 接口层先查类型再跑现有规则；数据库加 `<> 'Infinity'` 兜底；AC-119 补集成测试 | 第二节第 4、8a 步；6.1；6.3；第五节 `pots`；8.1 AC-119；D-14 |
| 测试时钟让同一会话中途过期 | 改“今天”后重新登录，用例经公用函数 `setNow`，只有 AC-113 不重新登录 | 7.3；7.6；D-15 |
| `Secure` 只在 localhost 验证过 | 写明测试环境为 HTTPS（平台文档依据），加待验证假设与后备 | 6.1；7.6；H-6 |
| 其他接口与页面的查询参数规则未写明 | 全部接口统一拒绝未识别参数，列出各接口的参数表；页面参数单列，`next` 写明忽略的理由 | 6.1；6.4；第四节；D-9；8.1 |
| 新建时主键冲突没有转成原因 | 与续寄相同：`23505`/`orders_pkey` → 400“寄养单 {单号} 已存在”；补并发集成测试 | 6.3；8.1 |
| RS-1 待处置单出园日；决定 DC-0002 | 加“出园日不能早于转待处置日”，出园与预览都拒收；补测试 | 3.4；12.1 RS-1；8.1 |
| RS-2 金额小数位；决定 DC-0003 | 按原计划，不改 | 12.1 RS-2 |

第 2 轮计划审查的意见与人的决定，全部采纳，没有不同意的：

| 意见 / 决定 | 处理 | 改在哪里 |
| --- | --- | --- |
| 单号、苗圃只收 JSON 文字是否同意；决定 DC-0004“按你的推荐” | 按审查给出的推荐“同意：只收文字”实现，不改做法，补写决定出处 | D-14 |
| 改成“列出全部问题”后某一盆为 `null` 会抛 `TypeError` | 逐盆判断先确认是对象，`null` 记现有消息；单元测试补“缺少 id 且 `pots: [null]`”与“仅 `pots: [null]`”两例 | 第二节第 2 步；D-16 |
| 出园日规则的决定来源写成技术负责人 | 改为产品负责人 | 3.4（“其他操作的规则”） |
