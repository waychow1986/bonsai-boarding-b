# 编码计划：月度对账单、财务角色与几张单一起结账（005-v1）

交付：DLV-20261229-3CAA87C72BC1 · Feature 005-v1 · 第 3 版（按两轮计划审查意见修订第 6.5、10.1 等节，见第 18 节） · 依据意图第 2 版（已确认）、规格 `spec.md`（已接受，提交 5618ed3）、已批准原型（提交 b229f7e，含产品负责人对 R1～R17 的决定）、系统现状 `.ai-delivery/system-current.md`。

本计划只写本次改什么。项目已有的分层（`src/domain/` 纯函数、`src/server/` HTTP 与数据库）、单行 JSON 日志（不记单号、苗圃、客户内容、查询参数）、错误体、查询参数严格解析 `parseQuery`、修改操作先锁行再判断、路由级角色检查、原样字节响应（xlsx）、测试时钟与旧单造数入口、造数与清理方式、页面用 `h()` 以文本写入、日期用 `Intl.DateTimeFormat`（`zh-CN`）显示、导出文字格写内联文字，都沿用系统现状，不在这里重写。条目引用规格编号（FR-、BR-、SEC-、A-、LF-、AC-、E-）。

## 1. 总体做法

- **对账单不存数据，每次按库里已保存的结算现算**（BR-1、FR-011）：按“苗圃 + 出园日所在月份”查出已结算的寄养单（`orders.checked_out_on` 与 `settlement` 快照），拆分、排序、断号都由一个领域模块 `src/domain/statement.mjs` 在内存里算出；页面与导出用同一份计算结果，所以两者一致（FR-032）。
- **应收拆分只读快照里已保存的数字**（FR-012、FR-014）：快照的 `pots[]` 自第一版起就带 `dailyPrice`、`multiplier`、`baseDays`（含保底补足日）、`surchargedDays`，`minimum.topUpDays` 也一直存在（已核对 `src/domain/billing.mjs` 的全部历史版本：5ae2beb、c234c49、30c74fd），所以任何一份已保存的结算都能拆，不重算、不按今天的口径判断（第 4.1 节）。
- **断号按单号前缀分组现查**（FR-018～FR-024）：每组前缀取本月应收行的最小、最大流水号，逐个列出中间缺的号，再一次性查出这些号现在的情况（当前单号、转苗圃换下的原单号、续寄链），归到规格的六种说明之一（第 4.2 节）。
- **补登要知道“办理日”**（FR-017、A-3）：现有数据只记出园日与办理人，不记办理日。新增列 `orders.checked_out_recorded_on`，本次上线后的登记出园与一起结账写入当天；上线前的结算为空，不标补登。续寄单作废后的原单结算用作废日（已有）。
- **一起结账 = 一次事务里对几张单分别做现有的登记出园**（BR-2、G-5、FR-046）：每张单照旧调用 `settle` 各自结算、各自取整、各自保存快照；另记一条一起结账记录（编号、苗圃、出园日、办理人），各单记上编号。编号按“HJ + 年份两位 + 苗圃代码”单独计数，不占寄养单单号流水（BR-3、A-4）。
- **权限都在服务端判断**（SEC-1）：
  - 新角色 `finance`；主管账号可配置所属苗圃 `nursery`（FR-001、FR-002、BR-5）。
  - 寄养单的全部办理接口（含各种预览、一起结账）在路由层只放行前台和主管，财务一律 403（FR-051、A-7）；寄养单清单导出保持只有主管（E-4）。
  - 对账单的查看与导出由一个守卫在查询参数检查之前判断（前台、没设所属苗圃的主管、主管看其他苗圃都拒绝，FR-004、SEC-2）。
- **只加一个迁移** `migrations/004_statement_joint.sql`：账号角色与所属苗圃、出园办理日、一起结账表与流水表，只新增，不改动已有行的取值。

## 2. 改哪些文件与顺序

分 6 步实现，每步结束时该步的测试与此前全部测试通过，按验收标准在本地 `git commit`。

| 步 | 文件 | 改什么 | 对应 |
| --- | --- | --- | --- |
| 1 | `migrations/004_statement_joint.sql`（新） | 第 3 节 | FR-001、FR-002、FR-017、FR-041、BR-2、BR-3 |
| 1 | `src/server/accounts.mjs`、`src/server/auth.mjs` | 账号配置接受 `role: "finance"` 与可选 `nursery`；`upsertAccount` 写 `nursery`；会话读出 `nursery`；`ROLE_LABELS` 加 `finance: '财务'`；`Account` 加 `nursery`（第 5.1 节） | FR-001、FR-002、A-8、E-7 |
| 1 | `src/domain/rules.mjs` | `allowedActions` 对 `finance` 全部为不可办，原因“财务账号只能查看，不能办理寄养单的操作” | FR-050 |
| 1 | `src/server/app.mjs` | 路由级角色检查改为按路由声明的 `roles` 与 `denied`（消息、拒绝页）；全部办理与预览路由加 `roles: OPERATORS`（第 5.2 节） | FR-051、A-7、SEC-1 |
| 1 | `tests/unit/accounts.test.mjs`（新）、`tests/integration/finance.test.mjs`（新）；修改 `tests/integration/helpers.mjs`、`tests/integration/auth.test.mjs`（第 11 节） | 测试 | AC10、E-5～E-7 |
| 2 | `src/domain/decimal.mjs` | 新增 `sub(a, b)`（取整一项可为负） | FR-014 |
| 2 | `src/domain/dates.mjs` | 新增 `monthOf(date)`（`YYYY-MM`）、`monthStart(ym)`、`nextMonth(ym)`、`prevMonth(ym)`、`isYearMonth(s)`、`formatYearMonth(ym)`（“2026年12月”） | FR-006、FR-016 |
| 2 | `src/domain/statement.mjs`（新） | 拆分、分组排序、断号判定与说明分类、合计、导出用的文字（第 4 节） | FR-010～FR-027 |
| 2 | `tests/unit/statement.test.mjs`（新）、`tests/unit/dates-month.test.mjs`（新） | 单元测试 | 第 10.1 节 |
| 3 | `src/server/repo.mjs` | `setCheckout` 加办理日参数；新增对账单与断号查询、一起结账的读写（第 6.3、7.4 节） | FR-010、FR-017、FR-022、FR-046 |
| 3 | `src/server/api.mjs` | 登记出园写办理日；`OrderDetail` 加 `jointCheckout`；旧单造数入口带 `checkOut` 时办理日为空（模拟上线前的结算）；新增只在测试环境的“用掉一个单号”造数入口（第 9.3 节） | FR-017、FR-048、A-3 |
| 3 | `src/server/statement-api.mjs`（新）、`src/server/app.mjs` | 对账单接口、导出接口、守卫、拒绝页（第 6 节） | FR-004～FR-008、FR-030～FR-034、SEC-2 |
| 3 | `src/server/xlsx.mjs` | 向后兼容地扩展：表头前的若干行、按格指定的数字格式（一位小数、带正负号的小数与整数，只在用到时写进样式表）、冻结到表头行（第 6.5 节） | FR-031、AC9 |
| 3 | `public/statement-denied.html`（新） | 浏览器直接打开对账单导出地址被拒时的页面模板 | FR-004、FR-030、LF-012 |
| 3 | `tests/integration/statements.test.mjs`（新）、`tests/unit/xlsx-statement.test.mjs`（新） | 测试 | 第 10.2 节 |
| 4 | `src/domain/joint.mjs`（新）、`src/server/joint-api.mjs`（新）、`src/server/app.mjs` | 一起结账的条件判断、候选、预览、确认（第 7 节） | FR-040～FR-049、SEC-3 |
| 4 | `tests/unit/joint.test.mjs`、`tests/integration/joint.test.mjs`（新） | 测试 | 第 10.1、10.2 节 |
| 5 | `public/app.js`、`public/app.css` | 顶部导航“对账单”（财务、主管）、财务没有“新建寄养单”、角色处“主管 · {代码}”；金额与正负号显示函数；新样式沿用原型 `prototype/app.css`（`.tiles`、`.tile`、`table.stmt`、`tr.grp`、`tr.gap`、`tr.fold`、`.gtag`、`.hj`、`tr.hjhl`、`.denied`、`.steps`、`ul.cand`、`.why`、`.sum-line`、`.big-total`、`.legend`、`.split-help`） | FR-002、FR-003、LF-001 |
| 5 | `public/statement.html`、`public/statement.js`（新）、`src/server/app.mjs` 页面路由 `/statements` | 对账单页面（第 8.1 节） | FR-005～FR-028、LF-002～LF-012 |
| 5 | `public/together.html`、`public/together.js`（新）、页面路由 `/orders/{id}/together` | 一起结账页（第 8.2 节） | FR-040～FR-047、LF-013～LF-015 |
| 5 | `public/order.js` | “一起结账 {编号}”一节；“登记出园”旁的“一起结账”；财务只读（第 8.3 节） | FR-040、FR-048、FR-050、LF-016、LF-017 |
| 5 | `public/orders.js`、`public/new.js` | 财务没有“导出 Excel”“＋ 新建寄养单”；财务直接打开新建页时显示只读说明 | FR-050、LF-017 |
| 6 | `scripts/provision-test-accounts.mjs` | 另建财务与“带所属苗圃的主管”两个核验账号（第 9.4 节） | AC10、AC11 |
| 6 | `tests/e2e/statement.spec.mjs`、`tests/e2e/joint.spec.mjs`、`tests/e2e/finance.spec.mjs`（新）；修改 `tests/e2e/support/env.mjs`（第 11 节） | 端到端用例 | 第 10.3 节 |
| 6 | `docs/api.md`、`README.md` | 接口说明（第 5～7 节）；README 的角色、账号配置一行与功能一句 | — |

本步骤已改 `docs/dependencies.json`（只改两段说明文字）与 `docs/deployment.json`（加两个测试身份），已写 `.ai-delivery/features/005-v1/runtime/deployment.json`（第 12 节）。`Dockerfile`、`.github/` 不变，`package.json` 不加依赖。

## 3. 数据模型（`migrations/004_statement_joint.sql`）

只新增列、约束、表与索引，不改已有行的取值（已有账号 `nursery` 为空，已有结算 `checked_out_recorded_on`、`joint_checkout_id` 为空）。

```sql
-- 账号：财务角色；主管的所属苗圃（FR-001、FR-002、BR-5）
ALTER TABLE accounts DROP CONSTRAINT accounts_role_check;
ALTER TABLE accounts ADD CONSTRAINT accounts_role_check CHECK (role IN ('frontdesk', 'supervisor', 'finance'));
ALTER TABLE accounts ADD COLUMN nursery text;
ALTER TABLE accounts ADD CONSTRAINT accounts_nursery_supervisor CHECK (nursery IS NULL OR (role = 'supervisor' AND nursery <> ''));

-- 一起结账（FR-041、BR-2、BR-3、A-4）
CREATE TABLE joint_checkouts (
  id text PRIMARY KEY,                 -- HJ + 出园日年份两位 + 苗圃代码 + 流水（至少三位）
  nursery text NOT NULL,
  checkout_date date NOT NULL,         -- 几张单共同的出园日
  created_by text NOT NULL REFERENCES accounts (login),
  created_on date NOT NULL,            -- 办理日（苗圃所在地的今天）
  created_at timestamptz NOT NULL
);
CREATE TABLE joint_serials (
  prefix text PRIMARY KEY,             -- HJ + 年份两位 + 苗圃代码
  last_serial integer NOT NULL CHECK (last_serial >= 1)
);

-- 出园的办理日（补登标记，FR-017、A-3）与一起结账编号
ALTER TABLE orders
  ADD COLUMN checked_out_recorded_on date,
  ADD COLUMN joint_checkout_id text REFERENCES joint_checkouts (id);
ALTER TABLE orders
  ADD CONSTRAINT orders_recorded_on_needs_checkout CHECK (checked_out_recorded_on IS NULL OR checked_out_on IS NOT NULL),
  ADD CONSTRAINT orders_joint_needs_checkout CHECK (joint_checkout_id IS NULL OR checked_out_on IS NOT NULL);
CREATE INDEX orders_nursery_checked_out_idx ON orders (nursery, checked_out_on) WHERE checked_out_on IS NOT NULL;
CREATE INDEX orders_joint_checkout_idx ON orders (joint_checkout_id) WHERE joint_checkout_id IS NOT NULL;
```

| 字段 | 取值 | 依据 |
| --- | --- | --- |
| `accounts.role` | `frontdesk` 前台、`supervisor` 主管、`finance` 财务 | FR-001 |
| `accounts.nursery` | 只有主管可以有：非空的苗圃代码（原样，不校验是否已有寄养单，A-9）；其他角色恒为空（配置里填了也不存，A-8） | FR-002、A-8、A-9 |
| `orders.checked_out_recorded_on` | 登记出园（单张、一起结账、续寄单作废时给原单的结算）办理当天（`ctx.today`）；本次上线前保存的结算、旧单造数入口带 `checkOut` 造的“上线前结算”为空 | FR-017、A-3 |
| `orders.joint_checkout_id` | 一起结账确认时写入，各单相同；续寄链只写在链尾（保存结算的那张）上；单独登记出园的为空 | FR-028、FR-041、BR-2 |
| `joint_checkouts.*` | 每次一起结账一行；单子不会被删除，记录长期保留 | BR-2 |
| `joint_serials` | 一起结账编号的流水，与寄养单的 `id_serials` 分开（BR-3、AC-106） | A-4 |

- `accounts_role_check` 是 `migrations/001_init.sql:6` 列级约束按 PostgreSQL 默认规则得到的名字；迁移在集成测试的新 schema 与测试库上都会实际执行，名字不对会直接失败，不会悄悄跳过。
- 一起结账表不设级联删除：寄养单没有删除接口；端到端用例的清理先删单子再删本用例苗圃的一起结账记录与流水（第 11 节）。
- 两个索引服务于“按苗圃、按月查已结算的单”和“按编号查同一次结账的各单”。

## 4. 领域规则（纯函数）

### 4.1 应收拆分（`src/domain/statement.mjs` 的 `breakdown(snapshot)`）

输入一份已保存的结算快照（续寄链为链尾上的整条链快照），按 FR-014 逐盆计算后相加。记某盆的原价日单价为 `p`、倍率为 `m`（快照的 `multiplier`，1 或 1.5）、`B = baseDays`、`S = surchargedDays`，整单补足天数 `T = minimum.topUpDays`（没有时 0）。快照的 `baseDays` 已含补足日（`src/domain/billing.mjs:94-100`），所以这盆的实际养护日数（含加价的日子）为 `B − T + S`：

| 项 | 每盆 | 依据 |
| --- | --- | --- |
| `care` 普通养护费 | `p × (B − T + S)` | FR-014 第 1 项 |
| `large` 大盆多出 | `p × (m − 1) × (B − T + S)`（不是大盆时为 0） | FR-014 第 2 项 |
| `surcharge` 代管和待处置加价 | `p × m × S` | FR-014 第 3 项 |
| `minimum` 保底补足 | `p × m × T` | FR-014 第 4 项 |
| `rounding` 取整 | 整单：`total − (care + large + surcharge + minimum)`，可正可负 | FR-014 第 5 项 |
| `pausedDays` | 快照 `pausedDays`，没有这个字段时 0 | FR-014、意图假设 7 |
| `total` 应收 | 快照 `total` 原样（一位小数文字） | FR-012、AC3 |

- 全程用 `decimal.mjs` 精确十进制；返回去掉末尾 0 的文字（`format`），`total` 保持一位小数。前四项之和恒等于逐盆金额之和（`p·m·(B+2S)`），因此五项相加恰好等于应收（AC4“不差一分”）。单元测试另断言前四项之和等于快照的 `unroundedTotal`，作为“快照与拆分口径一致”的守护。
- 不读 `rules`、不调 `ruleFor`：倍率、天数全取快照（FR-014“不按今天重新判断”；上线前没有口径记录的快照同样能拆）。

### 4.2 对账单的组成（`buildStatement(input)`）

输入：本月应收行（已结算单子的快照与事实）、断号候选号的事实（第 6.3 节查出），输出第 6.2 节的 `Statement` 结构（不含权限与选项）。

**应收行**（FR-010、FR-013、FR-017）：每份结算一行，列在保存结算的单号下（续寄链为链尾，续寄单作废为原单）。每行附带：

| 字段 | 取值 | 依据 |
| --- | --- | --- |
| `chain` | 快照 `merged` 为真时为快照 `segments[].orderId`（原单 → 链尾；链上的单在结算前都已结束，单号之后不会再变）；否则 `null` | FR-017 第 1 项 |
| `renewalVoided` | 这份结算是续寄单作废后按续寄日的结算时（快照 `rules.basis.kind` 为 `renewal_voided`；没有 `rules` 的旧快照按“本单有续寄”判断，与 `src/server/api.mjs:187-191` 相同）为 `{ id: 作废的续寄单号, date: 续寄日 }` | FR-017 第 2 项 |
| `joint` | 有一起结账编号时为 `{ id, others: [同一次的其他单号，按单号排序], count, total: 同一次各单应收之和 }` | FR-017 第 3 项、FR-028 |
| `backfill` | 办理日所在月份 ≠ 出园日所在月份时为 `{ recordedOn }`；办理日：普通出园与一起结账取 `checked_out_recorded_on`（为空则不标），续寄单作废的原单取续寄单的作废日 | FR-017 第 4 项、A-3 |

**分组与排序**（FR-018、FR-019、AC5）：`formalId` 为真的行按 `id.slice(0, -4)`（前缀，流水固定 4 位，现状规则 4）分组，组按前缀文字排序（码点序，与 `listNurseries` 的 `COLLATE "C"` 相同），组内按流水号数值升序；`formalId` 为假的旧单放最后一组，按单号码点序。

**断号判定**（FR-020）：每组取应收行的最小、最大流水号，其间不是本月应收行（也不是本对账单上任何一行）的流水号都是断号，`id = 前缀 + 四位流水`。断号按单号插在应收行之间。

**断号说明的分类**（FR-022，每个号只归一类，按下表顺序判断第一条命中的）：

| 顺序 | 情况（按断号查到的事实） | `kind` | 说明原文（页面与导出相同） |
| --- | --- | --- | --- |
| 1 | 有单子当前单号是它，且已作废 | `voided` | `{作废日期 M月D日} {作废主管姓名}作废`；作废的是续寄单时接着写 `；这是 {原单号} 的续寄单，原单按续寄日结算` |
| 2 | 有单子当前单号是它，且有结算（出园日在其他月份） | `other_month` | `在 {yyyy年m月}结算（出园日 {M月D日}）` |
| 3 | 有单子当前单号是它，已续寄、没有自己的结算；沿 `renewed_to` 往后找到第一张有结算的单 | `merged` | `续寄后并入 {那张单号} 结算`；那张单的出园日不在本月时后加 `（{yyyy年m月}）` |
| 4 | 同上，往后一直没有结算的单 | `unsettled` | `已续寄到 {链尾单号}，整条续寄链还没结算` |
| 5 | 有单子当前单号是它，没有结算、没有续寄、没有作废 | `unsettled` | `还没结算 · 当前状态：{状态名}`（状态按今天、与列表相同的 `currentStatus`，A-5） |
| 6 | 它是某张单转苗圃换下的原单号（`order_moves.old_id`，`old_id <> new_id`） | `moved` | `转苗圃，已换成新号 {现在的单号}（{现在的苗圃}）` |
| 7 | 以上都不是 | `unused` | `号已用掉，没有对应的寄养单` |

- 第 2 类在本月、本苗圃出园的单子本来就是应收行，不会成为断号；在本月但属于其他苗圃的只有旧单号与 JY 号恰好同形的极端情况，同样按第 2 类写。
- `voided` 的断号带作废标记（页面红色“作废”，导出“断号·作废”，FR-021、FR-031）；有单子的断号带 `orderId`（第 1～5 类为该单，第 6 类为现在的单），页面可点开（AC-109）；第 7 类没有链接。
- 合并显示（FR-024）只在页面做：同组里相邻的断号（中间没有应收行）连续 3 个及以上都是 `other_month` 且月份相同，合成一行。导出逐个号一行。

**小标题与汇总**（FR-018、FR-019、FR-023、FR-025）：

- 前缀组标题：`{前缀} 组 · {最小单号}～{最大单号} · 结算 {n} 张 · 断号 {g} 个（作废 {v} 个）`；没有断号时最后一段为 `单号连续，没有断号`。
- 旧单号组标题：`旧单号 · 正式单号启用前的单子，不参与断号判断 · {n} 张`。
- 汇总：应收合计、张数（其中旧单号几张）、断号个数（其中作废几个）、一起结账次数（不同编号的个数）与涉及张数。
- 合计行：七列各自相加（`care`、`large`、`surcharge`、`minimum`、`rounding`、`total`、`pausedDays`）；`total` 合计固定一位小数。

**导出与页面共用的文字**：`groupTitle`、`legacyTitle`、`rowNoteLines(row)`（FR-017 的各行，导出时以“；”连接成一格）、`gapText(gap)`（上表原文）都在本模块；日期写法用 `dates.mjs` 的 `formatMonthDay`、`formatYearMonth`（Node 自带 `Intl.DateTimeFormat('zh-CN')`，与浏览器显示的“12月2日”“2026年12月”相同）。页面用 `Intl.DateTimeFormat` 自己排版同样的文字（FR-016），并在其中的单号处加链接；端到端用例逐行比对页面与导出文件的说明文字（AC9）。

### 4.3 一起结账的条件（`src/domain/joint.mjs`）

`jointProblem(order, from, date, today)` 返回不能一起结的原因（文字）或 `null`，按下表顺序取第一条（`from` 为进入时的那张单，对它自己只查 1、4～6）：

| 顺序 | 情况 | 原因原文 | 依据 |
| --- | --- | --- | --- |
| 1 | 这张单没有客户信息 | `这张单没有客户信息，不能一起结账；补填客户信息后可以` | FR-043、意图假设 11 |
| 2 | 电话与 `from` 不同（按保存的 11 位比较） | `客户电话与 {from 单号}（{3-4-4 分段}）不同，不能一起结账` | FR-043 |
| 3 | 苗圃不同 | `在 {苗圃} 苗圃，与这次结账的 {from 的苗圃} 苗圃不同，不能一起结账` | FR-043 |
| 4 | 已作废 | `已作废，不能登记出园` | FR-043 |
| 5 | 已结束（已出园或已续寄） | `已结束，不能再登记出园` | FR-043、A-10 |
| 6 | 按所填出园日不能登记出园 | 现有 `checkoutProblems` 的全部消息，以“；”连接（如“出园日不能晚于今天”“出园日落在参展暂停期间（…），请先撤销这次暂停或修改回园日期”） | FR-043、现状规则 27 |

- `from` 没有客户信息时，候选列表只有它自己且不可一起结（页面照 FR-043 末句提示单独登记出园）。
- 编号：`jointPrefix(nursery, date) = 'HJ' + date.slice(2, 4) + nursery`；`jointNumber(prefix, serial) = prefix + String(serial).padStart(3, '0')`（超过 999 时按实际位数，A-4）。

## 5. 账号与权限

接口契约的位置：`docs/api.md`（实现第 6 步按第 5～7 节写入）。错误体、`problems: [{ field, message }]`、查询参数 400 `INVALID_QUERY`（`param`、`reason`，不回显原值，未识别的参数名一律拒绝）都沿用现有约定。

### 5.1 账号配置与 `Account`

- `AIDH_SECRET_ACCOUNTS` 每项 `{ login, name, role, password, nursery? }`：
  - `role` 为 `frontdesk`、`supervisor`、`finance` 之一（FR-001）；
  - `nursery` 可省略；出现时须为非空文字，否则这一项不合格（与现有“ACCOUNTS item {i} is invalid”同样处理：整份不同步、记一条 `error` 日志，只含序号）；只对 `supervisor` 生效，其他角色的不存（A-8）。
  - 没有这两项新内容的现有配置照常生效（BR-5、E-7）。
- `upsertAccount(db, { login, name, role, password, nursery }, source)` 同时写 `nursery`（非主管写空）；配置改掉所属苗圃后，下次启动同步时更新。已登录的会话每次请求都从库里读角色与苗圃（`resolveSession`），改动在下一次请求生效。
- `Account` = `{ login, name, role: "frontdesk" | "supervisor" | "finance", roleLabel: "前台" | "主管" | "财务", nursery: string | null }`（`nursery` 只有设了所属苗圃的主管有值）。`GET /api/me`、`POST /api/session` 返回它；页面顶部栏显示“{姓名} 财务”或“{姓名} 主管 · {代码}”（FR-002、LF-001）。

### 5.2 路由级角色检查（`src/server/app.mjs`）

现有做法是路由声明 `roles`，在会话检查之后、查询参数检查之前拒绝，拒绝消息写死为导出那一条。改为路由同时声明 `denied: { message, page? }`：

| 路由 | `roles` | 被拒时 |
| --- | --- | --- |
| `GET /api/orders/export` | `['supervisor']`（不变） | 403 `FORBIDDEN_ROLE`“只有主管能导出寄养单清单”；`Accept` 含 `text/html` 时发 `export-denied.html`（不变；财务同样得到这一页，FR-051、E-4） |
| `POST /api/orders`、`/customer`、`/notices`、`GET …/checkout-preview`、`POST …/checkout`、`/transfer`、`/renewals`、`/pauses`、`/pauses/{pauseId}/end`、`/pauses/{pauseId}/cancel`、`GET …/void-preview`、`POST …/void`、`GET …/move-preview`、`POST …/moves`，以及第 7 节的三个一起结账接口 | `OPERATORS = ['frontdesk', 'supervisor']` | 403 `FORBIDDEN_ROLE`“财务账号只能查看，不能办理寄养单的操作” |
| 对账单两个接口 | 不用 `roles`，用守卫（第 6.1 节） | 第 6.1 节 |

- 财务被拒先于单号是否存在、状态、请求体与查询参数的判断，单子不变（FR-051、SEC-1）。前台、主管走到原有的处理，结果与现在相同（转待处置、作废“只有主管能…”仍在处理函数里判断，E-5、E-6）。
- 只在测试环境注册的两个造数入口不加角色限制（与现在相同）。
- `GET /api/orders`、`GET /api/orders/{id}`、`GET /api/me` 对三种角色都开放：财务看到的列表与详情内容与现在相同，含客户姓名与完整电话（FR-050）。`OrderDetail.actions` 对财务全部为不可办，`*DisabledReason` 为“财务账号只能查看，不能办理寄养单的操作”（`moveTargets: []`）。前台、主管的 `actions` 不变（`actions` 不新增字段，现有用例 `tests/integration/void.test.mjs:22`、`tests/integration/operations.test.mjs:281` 对整个 `actions` 的断言不受影响）。

## 6. 对账单

### 6.1 查看与导出的守卫（先于查询参数检查）

按当前账号与地址中的原始 `nursery` 取值判断（FR-004、SEC-2）；被拒时不读任何寄养单数据：

| 账号 | 情况 | HTTP / `code` | 附加字段 | 消息 |
| --- | --- | --- | --- | --- |
| 未登录 | — | 401 `UNAUTHENTICATED`（现有；页面转登录页） | — | — |
| 前台 | 任何请求 | 403 `STATEMENT_FORBIDDEN` | `reason: "role"` | `只有财务和主管能查看对账单` |
| 主管，没设所属苗圃 | 任何请求 | 403 `STATEMENT_FORBIDDEN` | `reason: "no_nursery"` | `你的账号还没有设置所属苗圃，暂时看不到对账单` |
| 主管，所属苗圃 P | 地址里有 `nursery`，且任一取值 ≠ P（不论这个苗圃是否存在、取值是否合格） | 403 `STATEMENT_FORBIDDEN` | `reason: "other_nursery"`、`ownNursery: P` | `你只能查看所属苗圃 {P} 的对账单` |
| 主管（P）且 `nursery` 缺省或等于 P；财务 | — | 放行，进入查询参数检查 | — | — |

导出接口被拒、且 `Accept` 含 `text/html`（浏览器直接打开）时，不返回 JSON，返回 403 的 HTML 页：由 `public/statement-denied.html` 模板填入（文字一律 HTML 转义，页面不含脚本）：

| `reason` | 标题 | 说明 | 按钮（链接） |
| --- | --- | --- | --- |
| `role` | 只有财务和主管能查看对账单 | 对账单由财务和主管查看，前台账号没有这个入口。 | ← 返回寄养单列表（`/orders`） |
| `no_nursery` | 你的账号还没有设置所属苗圃，暂时看不到对账单 | 请联系管理员在账号配置里为你设置所属苗圃。 | ← 返回寄养单列表（`/orders`） |
| `other_nursery` | 你只能查看所属苗圃 {P} 的对账单 | 其他苗圃的单子和金额不显示。 | 查看 {P} 的对账单（`/statements?nursery={P}`，编码后） |

页面 `/statements` 本身是静态页（要求登录），调用接口得到 403 时显示同样的卡片（第 8.1 节），因此页面与导出地址的拒绝内容相同（AC11、AC12、AC-104）。

### 6.2 `GET /api/statements`

查询参数（`parseQuery` 先做形式检查，存在与范围在处理函数里对照数据判断，按 `nursery`、`month` 的顺序报第一个问题；未识别的参数名、同一参数出现多次沿用现有 `不认识的参数`、`只能出现一次`）：

| 参数 | 允许的取值 | 缺省 | 不合要求时 `reason` |
| --- | --- | --- | --- |
| `nursery` | 苗圃代码：系统里已有寄养单（含已作废）上出现过的代码（与 `listNurseries` 相同，FR-007）；主管的所属苗圃即使还没有单子也算（A-9） | 财务：按代码排序（码点序）的第一个苗圃；主管：所属苗圃（FR-005） | 空值：`不能为空`；其他：`不是系统里已有的苗圃代码` |
| `month` | `YYYY-MM`，月份 01～12，且在可选范围内：从系统里最早的出园日所在月份（全部苗圃）到苗圃所在地的本月；系统里还没有任何结算时只有本月（FR-006、A-1、A-2） | 上个月；上个月不在可选范围内时为本月（A-1） | 空值：`不能为空`；格式不对：`必须是 YYYY-MM 格式的年月`；不在范围内：`不在可选范围内（{起始年月} 至 {本月}）` |

财务在系统里还没有任何寄养单时没有可选苗圃：缺省 `nursery` 时返回 `nursery: null` 的空对账单（页面写“系统里还没有寄养单”）。

成功 200 `Statement`：

```
Statement = {
  nursery: string | null,
  month: "YYYY-MM",
  currentMonth: boolean,                 // 是否本月（页面注明“本月还没结束…”，FR-006）
  generatedAt: string,                   // 生成时刻 ISO 8601（带时区偏移，按苗圃所在地）
  generatedOn: "YYYY-MM-DD",             // 生成日（FR-011“按 {生成日期} 的数据生成”）
  choices: {
    nurseries: string[],                 // 财务：全部可选苗圃（码点序）；主管：[所属苗圃]
    nurseryFixed: boolean,               // 主管为 true（不能切换，FR-005）
    months: { from: "YYYY-MM", to: "YYYY-MM" }
  },
  summary: { count, legacyCount, gapCount, voidGapCount, jointCount, jointOrderCount, total },   // total 一位小数文字
  groups: StatementGroup[],              // 前缀组在前（按前缀排序），旧单号组最后；没有应收行时为 []
  totals: { care, large, surcharge, minimum, rounding, total, pausedDays }                         // 合计行（FR-025）
}
StatementGroup =
  { kind: "formal", prefix, first, last, count, gapCount, voidGapCount, items: (StatementRow | StatementGap)[] }
| { kind: "legacy", count, items: StatementRow[] }
StatementRow = {
  type: "row", id, formalId: boolean, checkOutDate: "YYYY-MM-DD", jointId: string | null,
  care, large, surcharge, minimum, rounding,   // 去掉末尾 0 的十进制文字；rounding 可带 "-"
  total,                                       // 一位小数文字，等于这张单详情页结算明细的整单合计（AC3）
  pausedDays: integer,
  chain: string[] | null,
  renewalVoided: { id, date } | null,
  joint: { id, others: string[], count: integer, total } | null,
  backfill: { recordedOn: "YYYY-MM-DD" } | null
}
StatementGap = {
  type: "gap", id, kind: "voided" | "other_month" | "merged" | "unsettled" | "moved" | "unused",
  orderId: string | null,                      // 可点开的单号；unused 为 null
  voided: { date, by: { name }, renewalOf: string | null } | null,
  otherMonth: { month: "YYYY-MM", checkOutDate } | null,
  merged: { into: string, month: "YYYY-MM" | null } | null,   // month 为并入那张单的出园月份，等于本月时 null
  unsettled: { status, statusLabel, renewedTo: string | null } | null,   // renewedTo：已续寄、整条链还没结算时为链尾单号
  moved: { newId, nursery } | null
}
```

`summary`、`groups`、`totals` 由 `buildStatement` 算出（第 4.2 节）。空月份：`groups: []`，`summary`、`totals` 各项为 0，`total` 为 `"0.0"`（FR-026、AC13）。

### 6.3 数据读取（`src/server/repo.mjs`，全部在同一个只读快照事务 `withSnapshot` 里）

1. `findSettledInMonth(db, nursery, from, to)`：`nursery = $1 AND checked_out_on >= $2 AND checked_out_on < $3`（月初与下月初），带 `settlement`、`formal_id`、`checked_out_recorded_on`、`joint_checkout_id`、`renewed_to`（续寄单作废时为作废的续寄单号）及续寄单的 `voided_on`。已作废的单子不会有出园日（现有约束），自然不在其中（FR-010）。
2. 一起结账的同批单：`SELECT id, joint_checkout_id, settlement->>'total' FROM orders WHERE joint_checkout_id = ANY($1)`。
3. 断号候选号（每组最小与最大之间、不在应收行里的号，一次查完）：
   - `orders WHERE id = ANY($1)`：当前单号命中的单，带作废、出园、续寄、苗圃与参展暂停（状态判断要用，沿用 `findPauses` 的数组形式）；
   - `order_moves m JOIN orders o ON o.id = m.order_id WHERE m.old_id = ANY($1) AND m.old_id <> m.new_id`：转苗圃换下的号 → 现在的单号与苗圃；
   - 已续寄的命中单，用一条递归查询沿 `renewed_to` 取出后续各单的单号、出园日与作废情况（第 4.2 节第 3、4 类）。
4. `earliestCheckoutDate(db)`：`SELECT min(checked_out_on) FROM orders`；`listNurseries` 沿用。

### 6.4 `GET /api/statements/export`

- 守卫与查询参数同 6.1、6.2（参数的缺省与检查完全相同）；被拒、`Accept` 含 `text/html` 时为 6.1 的 HTML 页，否则 JSON 403。
- 成功 200，正文 xlsx（与 6.2 用同一个 `buildStatement` 结果）：

  | 响应头 | 值 |
  | --- | --- |
  | `Content-Type` | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` |
  | `Content-Disposition` | `attachment; filename="statement-{yyyy}-{mm}.xlsx"; filename*=UTF-8''<“对账单-{苗圃}-{yyyy}年{m}月.xlsx”的百分号编码>`（FR-031） |
  | `Content-Length`、`Cache-Control: no-store` | 沿用 |

- 文件内容（FR-031、FR-033、LF-018），一个工作表“对账单”，列 A～L：

  | 行 | A | B | C | D～H | I | J | K | L |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | 1 | 苗圃 | 苗圃代码 | | | | | | |
  | 2 | 月份（按出园日） | `2026年12月` | | | | | | |
  | 3 | 生成时间 | `YYYY-MM-DD HH:mm`（苗圃所在地） | | | | | | |
  | 4（加粗，冻结到此行） | 单号 | 出园日 | 一起结账 | 普通养护费、大盆多出、代管和待处置加价、保底补足、取整 | 应收 | 参展暂停扣掉的天数 | 断号 | 说明 |
  | 前缀组标题 | 第 4.2 节组标题原文 | | | | | | | |
  | 应收行 | 单号 | 出园日 `YYYY-MM-DD`（文字） | 一起结账编号或空 | 五个数字格（实际值；取整一列用 `signed` 格式） | 数字格，格式 `0.0` | 数字格（整数） | 空 | 第 4.2 节说明各行以“；”连接 |
  | 断号行 | 单号 | | | | | | `断号` 或 `断号·作废` | 第 4.2 节断号说明原文（逐个号一行，不合并） |
  | 旧单号组标题 | 第 4.2 节旧单号组标题原文 | | | | | | | |
  | 合计（最后一行） | `合计（{n} 张）` | | | 五列合计（数字格；取整合计用 `signed`，是整数时自动用整数一档，第 6.5 节） | 合计（`0.0`） | 合计天数 | | |

- 数字格的值直接写十进制文字（如 `12.375`、`-0.04`），不经过浮点（第 6.5 节）。空月份只有第 1～4 行与合计行（`合计（0 张）`，应收 0.0，其余 0，FR-033）。
- 文件不含客户姓名、电话、邮箱（FR-034、AC-108）；文字格仍为内联文字，不写公式（SEC-5）。

### 6.5 xlsx 写出的扩展（`src/server/xlsx.mjs`，向后兼容）

- `writeXlsx({ sheetName, header, rows, preamble = [] })`：`preamble` 为写在表头之前的行；表头在 `preamble.length + 1` 行，加粗，冻结到表头为止。
- 格的值除现有的文字、整数、`null` 外，可以是 `{ num: "十进制文字", fmt?: "oneDecimal" | "signed" }`：写成 `<c r="…" s="…"><v>十进制文字</v></c>`。`num` 必须匹配 `^-?\d+(\.\d+)?$`，否则抛错（不会写出坏文件）。不带 `fmt` 的数字格用默认样式（通用格式，不写 `s`）。
- 三种自定义数字格式与样式序号（固定）：

  | `fmt` | 何时用 | 格式代码 | `numFmtId` | `cellXfs` 序号（`s`） | 显示举例 |
  | --- | --- | --- | --- | --- | --- |
  | `oneDecimal` | 应收列及其合计 | `0.0` | 164 | 2 | `12.4`、`0.0` |
  | `signed`，`num` 有非零小数部分 | 取整一列及其合计 | `+0.##########;-0.##########;0` | 165 | 3 | `+0.025`、`-0.04`、`+0.1` |
  | `signed`，`num` 是整数（没有小数部分，或小数部分全为 0，如 `1`、`-1.0`、`0`、`0.000`） | 同上 | `+0;-0;0` | 166 | 4 | `+1`、`-1`、`0` |

  `signed` 选 165 还是 166 由 `num` 的十进制文字判断（去掉末尾的 0 后是否还有小数点），不经过浮点。单张单的取整绝对值小于 0.05，不会是非零整数；但合计行的取整是一个月各单取整之和，可能正好是整数（如 30 张单合计 `+1.0`），格式 165 在 Excel 中会显示成“+1.”，所以整数改用 166，显示 `+1`，与屏幕（FR-015：去掉末尾的 0、带正负号、0 显示 0）相同。
- **样式表只在用到时才增加**（守护现有导出）：`styles(withNumFmts)`。一份文件里没有任何带 `fmt` 的数字格时，`styles.xml` 与现在逐字节相同；有时整份样式表在现有内容上增加 `<numFmts count="3">`（164、165、166）并把 `cellXfs` 扩成 5 项（序号 0、1 与现在完全相同，2～4 见上表）。三种格式一起写入、序号固定，不按实际用到哪几种分别编号，使测试与核验可以按固定序号判断。
- 现有寄养单清单导出不传 `preamble`、不用 `{ num }` 格，所以文件里每个部件（工作表、样式表与其余各部分）解压后的内容与现在逐字节相同，部件名称与顺序不变（第 10.1 节守护；压缩后的字节随 Node 自带的 `zlib` 版本可能不同，不作为守护口径）。

## 7. 几张单一起结账

三个接口都在路由上声明 `roles: OPERATORS`（财务 403，FR-040、A-7），都要求 `Content-Type: application/json`，不接受查询参数。单子列表放在请求体里而不是查询参数里：单号可以含任意字符（旧单号、苗圃代码都不校验格式），用逗号拼进一个参数会有歧义，同一参数重复出现又按现有约定拒绝（T-6）。

### 7.1 `POST /api/joint-checkouts/options`（候选单，不改数据）

- 请求体：`{ from: string, date: "YYYY-MM-DD", added?: string[] }`。`from` 为进入时的单号（可以是原单号）；`added` 为页面上“按单号添加”过的单号，按添加先后。
- 400 `VALIDATION_FAILED`：`缺少 from`、`from 必须是文字`；`缺少 出园日`、`出园日 不是 YYYY-MM-DD 格式`（`field: "date"`）；`added 必须是文字组成的数组`。
- 404 `ORDER_NOT_FOUND`：`from` 不存在。
- 200：

```
{
  from: { id, nursery, customer: { name, phone } | null },
  date, today,
  orders: JointOption[],      // 依次：from 本身；同一电话、同一苗圃、还没结束（没有作废、没有出园、没有续寄）的其他单，按单号排序；
                              //        added 中存在且不在前面的单，按添加先后（A-10、FR-042）
  missing: string[]           // added 中查不到的单号（页面提示“没有单号为 {单号} 的寄养单。”）
}
JointOption = {
  id, source: "from" | "auto" | "added", nursery, status, statusLabel, checkIn, pickupDate, potCount,
  customer: { name, phone } | null,
  eligible: boolean, reason: string | null    // 第 4.3 节；from 没有客户信息时不列其他单
}
```

### 7.2 `POST /api/joint-checkouts/preview`（预览，不改数据）

- 请求体：`{ from, date, orderIds: string[] }`，`orderIds` 为要一起结的全部单号（含 `from`）。
- 400 `VALIDATION_FAILED`：上面 `from`、`date` 的问题；`orderIds 必须是文字组成的数组`；少于 2 张：`至少选 2 张单才能一起结账；只结一张请用“登记出园”。`；有重复：`同一张单不能选两次`；不含 `from`：`所选的单子里没有进入时的单 {from}`（`field: "orderIds"`）。
- 409 `JOINT_CHECKOUT_REJECTED`：任一张单查不到或不满足第 4.3 节；附 `orders: [{ id, reason }]`（只列不满足的，查不到的原因为 `没有单号为 {单号} 的寄养单`）；消息 `选中的单子里有 {n} 张在{日期}不能一起结账`。
- 200：

```
{
  from, date,
  rules: RuleView & { basis: { kind: "checkout", date } },   // 按出园日判断的口径（FR-045），与现有出园预览的口径对象相同
  orders: [{ id, total, settlement: Settlement }],            // 按单号排序；settlement 与现有出园预览相同（含 rules；续寄链为整条链）
  count, total                                                // total = 各单 total 之和，一位小数（AC7）
}
```

### 7.3 `POST /api/joint-checkouts`（确认）

- 请求体与 400 同 7.2。
- 处理（一个事务，FR-046、A-6、SEC-3）：
  1. 把 `orderIds` 解析为不变的 `seq`（单号或原单号均可），按 `seq` 从小到大逐个 `FOR UPDATE` 锁行（顺序固定，两次一起结账或与单张登记出园同时办理时不会互相死锁）；
  2. 锁住后重新读出每张单，按第 4.3 节判断；任一张不满足 → 409 `JOINT_CHECKOUT_REJECTED`（同 7.2），事务回滚，什么都不写；
  3. 取一起结账编号（`joint_serials` 按前缀 `INSERT … ON CONFLICT DO UPDATE … RETURNING`，与正式单号同样的写法，计数行锁到提交；编号与 `joint_checkouts.id` 已有的相同时跳过取下一个）；
  4. 写 `joint_checkouts` 一行（苗圃、出园日、办理人、办理日、时刻）；
  5. 对每张单：`settle(chain, date)`（与单张登记出园完全相同的调用），`setCheckout(db, id, date, by, settlement, { recordedOn: today, jointId })`。
- 201：`{ jointCheckout: JointCheckoutView }`。
- 同一请求再提交一次：这些单已结束，按第 4.3 节第 5 条 409，结算与编号都不变（AC-107）。
- 没有撤销接口（FR-049）。

```
JointCheckoutView = {
  id, nursery, date,                 // date：出园日
  recordedOn, by: { name },          // 办理日与办理人
  count, total,                      // total 一位小数
  orders: [{ id, status, statusLabel, total }]   // 按单号排序
}
```

### 7.4 已有接口的变化

| 接口 | 变化 | 依据 |
| --- | --- | --- |
| `POST /api/orders/{id}/checkout` | 另写 `checked_out_recorded_on = 今天`；响应不变 | FR-017 |
| `POST /api/orders/{id}/void`（续寄单） | 给原单的结算同样写办理日（作废当天）；响应不变 | FR-017 |
| `GET /api/orders/{id}` 等返回 `OrderDetail` 的接口 | 增加 `jointCheckout: JointCheckoutView \| null`（本单是某次一起结账的一张时） | FR-048、AC-105 |
| `POST /api/test-support/legacy-orders`（只在测试环境） | 带 `checkOut` 时办理日留空，模拟“上线前保存、没有办理日”的结算（A-3） | A-3 |
| 全部办理与预览接口 | 财务 403（第 5.2 节） | FR-051 |

## 8. 页面改动（`public/`）

文字以规格为准，排版沿用已批准原型；原型顶部的演示条、“待定 R…”标记不做。日期一律用 `fd()`/`fmd()` 与新增的 `fym()`（`Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long' })`），不引入日期库。金额显示新增 `fsign()`：取整为正时前加“+”、为负时用“−”（U+2212），为 0 时 `0`（FR-015）。

### 8.1 对账单 `/statements`（`statement.html`、`statement.js`）

| 项 | 做法 | 依据 |
| --- | --- | --- |
| 数据 | 把地址里的 `nursery`、`month` 原样转给 `GET /api/statements`；切换苗圃或月份时改地址并重新载入（`location.assign`） | FR-005、FR-008 |
| 被拒 | 接口 403 `STATEMENT_FORBIDDEN` 时只显示拒绝卡片（锁形图标、标题与说明、按钮，文字同第 6.1 节表），没有条件行与表格 | FR-004、LF-012 |
| 条件不合要求 | 接口 400 时只显示 `role=alert`“没有显示对账单：{苗圃/月份}：{reason}”与“查看默认的对账单”（`/statements`），不回显所填的值 | FR-008、AC-103 |
| 条件行 | 财务：下拉框“苗圃”（`choices.nurseries`）；主管：文字“{代码}（所属苗圃）”；下拉框“月份（按出园日）”（`choices.months` 从新到旧，本月标“（本月）”）；右侧主按钮“导出 Excel”（链接 `/api/statements/export?nursery=…&month=…`，直接下载，不弹确认、不显示进度）；本月时下方提醒“本月还没结束，之后出园的单子会继续加进来。” | FR-005、FR-006、FR-030、LF-003 |
| 汇总 | 四块：“{苗圃} · {yyyy年m月} 应收合计”与 ¥ 金额；结算的寄养单 n 张（其中旧单号 n 张 / 全部为正式单号）；断号 n 个（其中作废 n 个）/ 无、单号连续，没有断号；一起结账 n 次（共 n 张单）/ 无、本月没有一起结账；下方“按 {生成日期} 的数据生成；之后补登过去的出园日，这个月的对账单会跟着变。” | FR-011、FR-023、LF-004 |
| 表格 | 标题“{苗圃} 苗圃 · {yyyy年m月} · 按单号从小到大”、图例；表格（`aria-label="对账单"`）列：单号、出园日、一起结账、普通养护费、大盆多出、代管和待处置加价、保底补足、取整、应收（元）、参展暂停扣掉、说明；组标题行、应收行、断号行、合并断号行；表底合计行 | FR-013、FR-018～FR-025、LF-005～LF-010 |
| 说明栏 | 续寄链（各单号为链接）、续寄单作废、“与 … 一起结账，n 张合计 ¥…”、标签“补登 · {M月D日}办理”，多项分行 | FR-017 |
| 断号行 | 整行灰底，“断号”标签，作废再加红色“作废”标签，说明（第 4.2 节原文，单号为链接）；R17 合并行“{起号}～{止号}”“共 n 个号，都在 {yyyy年m月}结算 · 逐个展开”，按钮“逐个展开”/“收起” | FR-021、FR-022、FR-024、LF-008 |
| 一起结账编号 | 按钮“一起结账 {编号}”，点一下同一编号的行加 `hjhl` 样式，再点取消 | FR-028、LF-009 |
| 空月份 | 居中“{苗圃} 苗圃 {yyyy年m月}没有出园日在这个月的结算寄养单”与“应收合计 ¥0.0”，没有汇总块与表格；“导出 Excel”照常 | FR-026、LF-011 |
| 表下说明 | FR-027 原文 | FR-027 |

### 8.2 一起结账 `/orders/{id}/together`（`together.html`、`together.js`）

| 项 | 做法 | 依据 |
| --- | --- | --- |
| 财务 | 不调接口，只显示卡片“财务账号不能办理一起结账”“一起结账由前台或主管办理。”与“← 返回寄养单”（回详情） | FR-040、AC10（细化） |
| 第 1 步 | “← 返回 {单号}”；标题“一起结账”与说明；步骤条；客户、客户电话（3-4-4）、苗圃；日期框“出园日”（默认今天，`max` 为今天）；小标题“这位客户在 {苗圃} 苗圃还没结束的单子”，列表每张单一行：复选框“选 {单号}”、单号、状态标签、进园日、约定取回日、盆数，不能选的整行变灰、复选框禁用，下面写原因；进入时那张单已勾选 | FR-042、LF-013 |
| 按单号添加 | 搜索框“按单号添加”、按钮“添加”；提示原文：`请输入单号。`、`没有单号为 {单号} 的寄养单。`、`{单号} 已经在上面的列表里了。`、`{单号} 不能一起结账：{原因}。`（不勾选，列表中显示为灰行）；能结的加入并勾选 | FR-042 |
| 重新检查 | 改出园日、添加单号时调用 7.1（带全部已添加的单号），按返回的 `eligible` 重画；已勾选但变成不能结的保持勾选、整行标原因 | FR-044 |
| 预览按钮 | “预览结算（n 张）”；所选有不能结的：黄色提示“选中的单子里有 {n} 张在{日期}不能登记出园（见上面的原因），请改出园日或取消勾选。”；只选 1 张：“至少选 2 张单才能一起结账；只结一张请用‘登记出园’。”；两种情况按钮禁用；“取消”回详情 | FR-044 |
| 预览对话框 | 调 7.2；对话框“预览一起结账”：标题“预览一起结账 · n 张单 · 出园日 {日期}”、计费口径一行、表格每张单（单号下可展开“结算明细”，用现有 `settlement.js` 画；养护日“原价 / 加价”；整单合计）、“这次一起结账合计”与大字金额、FR-045 的提醒原文；按钮“返回修改”“确认一起结账” | FR-045、LF-014 |
| 确认 | 调 7.3；成功后页面换成结果：`role=status` 的“已一起结账 {编号}：n 张单，合计 ¥…”、出园日与办理人、FR-047 的提示；表格“这次结的单子”（单号链接、状态、整单合计、合计行）与 FR-047 的注；409 时关闭对话框，`role=alert` 列出“{单号}：{原因}”，并重新检查列表 | FR-046、FR-047、LF-015 |

### 8.3 详情（`order.js`）

- 一起结账的单子：页头下方、两栏之上 `section aria-label="一起结账"`：标题“一起结账 {编号}”，一行“{出园日}出园，{办理人}办理，这次一起结了 {n} 张单”，表格各单号（本单标“（本单）”并突出，其他为链接）与整单合计、合计行，注 FR-048 原文（AC-105、LF-016）。
- 还没出园、能登记出园（`actions.canCheckOut`）且不是财务：页头按钮“登记出园”旁加链接按钮“一起结账”（`/orders/{id}/together`）；结算一节“登记出园并预览结算”旁同样有“一起结账”及一句“同一位客户在同一苗圃的几张单，可以按同一个出园日一起结。”（FR-040、LF-016）。
- 财务：页头不显示转苗圃、作废、续寄、登记出园、一起结账；各节不显示补填/修改客户信息、记录通知、登记/修改/撤销参展暂停、转为待处置、登记出园并预览结算等全部办理按钮（不渲染，不是禁用）；一级标题下一行“财务账号只能查看，不能办理寄养单的操作”（FR-050、LF-017）。前台、主管看到的按钮与现在相同（E-9）。

### 8.4 列表、新建与顶部栏

- `orders.js`：财务没有“导出 Excel”与“＋ 新建寄养单”（主管、前台不变）。
- `new.js`：财务直接打开 `/orders/new` 时不显示表单，只显示“财务账号只能查看，不能办理寄养单的操作”与“← 返回列表”（服务端同样拒绝保存，第 5.2 节）。
- `app.js` 顶部栏：导航“主导航”内依次为“寄养单”、（非财务）“新建寄养单”、（财务、主管）“对账单”（`/statements`）；当前账号处主管有所属苗圃时角色写“主管 · {代码}”（FR-003、LF-001）。

## 9. 可测性约定

沿用系统现状“可测性约定”的全部内容（控件角色与名称、测试时钟、旧单造数入口、造数与清理、端到端运行方式），下面只写本次新增与改变的部分。

### 9.1 接口契约的位置

`docs/api.md`（第 5～7 节的内容在实现第 6 步写入：账号配置与 `Account`、财务被拒、对账单两个接口与 `Statement`、一起结账三个接口与 `JointCheckoutView`、`OrderDetail.jointCheckout`、新的只在测试环境的造数入口）。

### 9.2 关键控件的无障碍角色与可见名称（新增或改变）

| 页面 | 控件（角色：名称） |
| --- | --- |
| 顶部栏 | 导航“主导航”内链接：寄养单、新建寄养单（财务没有）、对账单（只有财务、主管）；`aria-label="当前账号"` 的元素显示“{姓名} 财务”或“{姓名} 主管 · {代码}” |
| 对账单 `/statements` | 一级标题“对账单”；下拉框“苗圃”（财务）或文字“{代码}（所属苗圃）”（主管）；下拉框“月份”（选项文字“2026年12月”，本月“…（本月）”）；链接“导出 Excel”；`role=note` 的“本月还没结束，之后出园的单子会继续加进来。”；区域“对账单汇总”（四块，文字见 8.1）；表格“对账单”（列头见 8.1；组标题行为跨列的 `rowheader`；应收行第一格为链接“{单号}”；断号行含文字“断号”“作废”；按钮“一起结账 {编号}”“逐个展开”/“收起”）；表底合计行以“合计（n 张）”开头；空月份 `role=status` 的“{苗圃} 苗圃 {yyyy年m月}没有出园日在这个月的结算寄养单”；条件不合要求时 `role=alert` |
| 对账单拒绝卡片 | 一级标题为拒绝原因（第 6.1 节原文）；链接“← 返回寄养单列表”或“查看 {代码} 的对账单” |
| 对账单导出拒绝页 | 浏览器直接打开 `/api/statements/export…` 被拒时：一级标题同上，链接同上；HTTP 403 |
| 寄养单详情 | 链接按钮“一起结账”（页头与结算一节）；区域“一起结账”（标题“一起结账 {编号}”，表格“这次一起结账的单子”）；财务：文字“财务账号只能查看，不能办理寄养单的操作”，页面上没有任何办理按钮 |
| 一起结账 `/orders/{id}/together` | 一级标题“一起结账”；日期框“出园日”；列表“候选单”（`aria-label`），每项复选框“选 {单号}”，原因文字在该项内；搜索框“按单号添加”、按钮“添加”；`role=alert` 的添加提示；`role=status` 的不能预览原因；按钮“预览结算（n 张）”、链接“取消”；对话框“预览一起结账”内按钮“返回修改”“确认一起结账”；结果 `role=status`“已一起结账 {编号}：n 张单，合计 ¥…”与表格“这次结的单子”；财务看到一级标题“财务账号不能办理一起结账”与链接“← 返回寄养单” |

### 9.3 造数与清理

- **默认经公开接口**：新建、续寄、转苗圃、作废、参展暂停、登记出园、一起结账都用现有或本次新增的公开接口，“今天”用测试时钟（补登、其他月份结算、本月与上个月都靠它造）。
- **上线前保存、没有办理日的结算**（A-3）、旧单号（FR-019）：沿用旧单造数入口 `POST /api/test-support/legacy-orders`（带 `checkOut` 时办理日留空，第 7.4 节）。
- **“号已用掉，没有对应的寄养单”的断号**（AC6 第六种情况）：产品里的任何操作都不会让一个正式单号“用掉却没有单子”（作废、续寄、转苗圃都留有单子或原单号记录），只有数据被删除等异常才会出现，因此新增一个**只在测试环境开放**的造数入口：
  - `POST /api/test-support/used-serials`，请求体 `{ nursery, orderedOn }`（校验同新建的这两个字段）；按正式单号规则在该苗圃、该年份的流水上取一个号（与新建取号同一个函数 `allocateFormalId`，不建单），201 `{ id }` 返回这个号。
  - 与旧单造数入口相同：只在配置了 `AIDH_SECRET_TEST_CLOCK_TOKEN` 时注册路由，要求已登录并带 `X-Test-Clock-Token`（缺少 403 `TEST_SEED_FORBIDDEN`，不对 403 `TEST_CLOCK_FORBIDDEN`）；号用完时 409 `ID_SERIAL_EXHAUSTED`。不新增开关或令牌，依赖声明中的 `TEST_CLOCK_TOKEN`（已标 `testOnly`）说明补上这一用途。
  - 它只推进流水号，不绕开任何数据保护（单号唯一、约束、权限都不变）；理由：AC6 要求这一种说明可被核验，而公开接口造不出这种状态。
- **端到端清理**：`cleanup(code)` 在现有删除之后，再删本用例苗圃的一起结账记录与流水：`DELETE FROM joint_checkouts WHERE nursery LIKE {苗圃前缀}%`、`DELETE FROM joint_serials WHERE prefix LIKE 'HJ__' || {苗圃前缀} || '%'`（单子先删，外键不挡）。带所属苗圃的核验主管用固定苗圃 `E2ESUP`（第 9.4 节）：在这个苗圃造的单子按本用例记下的单号逐张清理，不按苗圃清理，避免误删同时在跑的其他用例或核验会话的数据。
- 集成测试：沿用每次独立 schema；`helpers.mjs` 另建财务与带所属苗圃的主管两个账号（第 11 节）；`setLogSink` 收集日志。

### 9.4 测试身份与核验账号

验收标准涉及四种身份：前台、没设所属苗圃的主管、设了所属苗圃的主管、财务。前两个沿用，后两个由 `scripts/provision-test-accounts.mjs`（`testEnvironmentSetupCommands`，可重复执行、只建不清）新建：

| 身份 | 固定登录名（姓名） | 所属苗圃 | `testIdentities` 机密名 |
| --- | --- | --- | --- |
| 前台 | `e2e-frontdesk`（核验前台） | — | `E2E_FRONTDESK_PASSWORD`（沿用） |
| 主管，没设所属苗圃 | `e2e-supervisor`（核验主管） | — | `E2E_SUPERVISOR_PASSWORD`（沿用） |
| 主管，设了所属苗圃 | `e2e-nursery-supervisor`（核验苗圃主管） | `E2ESUP` | `E2E_NURSERY_SUPERVISOR_PASSWORD`（新） |
| 财务 | `e2e-finance`（核验财务） | — | `E2E_FINANCE_PASSWORD`（新） |

现有的 `e2e-supervisor` 保持没有所属苗圃，因此它在寄养单上的全部用例与冒烟不受影响（E-5），同时用于 AC-104。

### 9.5 公开观察点

| 观察点 | 从哪里读 | 取值 |
| --- | --- | --- |
| 账号角色与所属苗圃 | `GET /api/me` 的 `account.role`、`account.nursery` | `frontdesk` / `supervisor` / `finance`；苗圃代码或 `null` |
| 对账单内容 | `GET /api/statements` 的 `Statement`（第 6.2 节） | 行、拆分、断号 `kind`、合计 |
| 对账单被拒的原因 | 403 错误体 `code: "STATEMENT_FORBIDDEN"`、`reason` | `role` / `no_nursery` / `other_nursery`（附 `ownNursery`） |
| 一起结账的结果 | `POST /api/joint-checkouts` 的 `jointCheckout`；`GET /api/orders/{id}` 的 `jointCheckout` | 编号、出园日、各单与合计；单独出园为 `null` |
| 补登 | `Statement` 行的 `backfill` | `{ recordedOn }` 或 `null` |
| 导出文件 | `GET /api/statements/export` 的正文（xlsx）与 `Content-Disposition` | 第 6.4 节 |
| 页面上 | 第 9.2 节的控件与文字 | — |

### 9.6 端到端用例怎么运行

沿用：`npx playwright test -c tests/e2e/playwright.config.mjs`（需要 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_CLOCK_TOKEN`、四个核验账号口令、`AIDH_DEP_DB_*`；全新检出时配置文件自举安装依赖）。本次新用例在 `tests/e2e/statement.spec.mjs`、`joint.spec.mjs`、`finance.spec.mjs`，标题以“005 ”开头，可用 `-g "005 "` 单独运行。每个用例用自己的苗圃代码造数、结束时清理，互不依赖，可重复执行；对账单的月份都由测试时钟指定（2026 年 11 月～2027 年 2 月），断言只针对本用例苗圃的对账单。

测试执行条件（由测试代码自备）：

- **读取下载的文件**：Playwright `download.path()` 后用 `tests/support/xlsx-read.mjs` 读各格类型与文字。核验会话没有仓库代码时可用 Python 标准库 `zipfile` 读 `xl/worksheets/sheet1.xml`：文字格为 `<c t="inlineStr"><is><t>…</t></is></c>`，数字格为 `<c s="…"><v>…</v></c>`，`s` 指向 `xl/styles.xml` 中 `cellXfs` 的序号（只在对账单导出中有：序号 2 为 `numFmtId` 164 `0.0`；序号 3 为 165 带正负号的小数；序号 4 为 166 带正负号的整数，见第 6.5 节）。
- **核验月份范围**：“最早有结算的月份”是全库的，核验会话可经 `GET /api/statements` 的 `choices.months.from` 读到，再与页面月份下拉框的最后一项比对。
- **重复提交与同时确认**（AC-107、SEC-3）：用公开接口把同一请求体对 `POST /api/joint-checkouts` 先后或同时发两次，第二次 409，`GET /api/orders/{id}` 的结算与 `jointCheckout.id` 不变。

### 9.7 只能由开发者测试证明、或要在验收时由人确认的验收标准（核验时记为测试缺口 `test-gap`）

| 内容 | 为什么页面与公开接口验证不了 | 由什么证明 |
| --- | --- | --- |
| AC9“用 Excel 能直接打开”，应收显示一位小数、取整带正负号 | 测试环境与核验会话里没有 Excel，只能检查文件结构（格类型、样式序号与格式代码） | `tests/unit/xlsx-statement.test.mjs`、`tests/integration/statements.test.mjs` 检查结构；验收（G4）时由产品负责人用 Excel 打开一次导出的对账单确认 |
| AC-110 对账单查看、导出与一起结账留下的日志中没有单号、苗圃、客户姓名与电话、金额 | 核验读不到服务日志 | `tests/integration/statements.test.mjs`、`tests/integration/joint.test.mjs`：`setLogSink` 收集全过程日志，断言不含这些文字 |

## 10. 怎么证明做对

测试名用中文描述业务规则，带验收标准编号；新用例标题以“005 ”开头。

### 10.1 单元测试（`tests/unit/`）

`statement.test.mjs`：
- `breakdown`：普通盆、大盆（倍率 1.5）、有加价（代管、待处置）、保底补足（0、1、2 个养护日）、有参展暂停、续寄链合并结算的快照，各项与手算相同；五项相加 = `total`，前四项之和 = `unroundedTotal`；取整为正、为负、为 0；没有 `pausedDays` 的旧快照暂停天数为 0；用 `tests/unit/fixtures/settle-scenarios.mjs` 的全部原口径场景各跑一遍 `settle` 再拆，逐个断言“五项和 = total”（AC4）。
- 分组排序：两个年份的前缀各成一组、组按前缀排序、组内按流水数值（`0009` 在 `0010` 前）；旧单号放最后、按码点序（AC5）。
- 断号：最小与最大之间缺的号逐个列出、插在对应位置；没有缺号时没有断号行；第 4.2 节七种情况各一例的分类与说明原文，作废的续寄单的附加句，并入链尾在其他月份时的月份后缀（AC6）。
- 说明：续寄链、续寄单作废、一起结账（他人单号排序、n 张合计）、补登（办理日与出园日跨月才标；办理日为空不标）（AC1、AC2、AC8）。
- 汇总与合计：张数、旧单号张数、断号与作废个数、一起结账次数与张数；七列合计，金额列合计之和 = 应收合计（AC3、FR-025）；空输入时全为 0、应收 `0.0`（AC13）。

`dates-month.test.mjs`：`monthOf`、`prevMonth`（1 月 → 上一年 12 月）、`nextMonth`、`isYearMonth`（`2026-13`、`2026-1`、`26-01` 不合格）、`formatYearMonth`。

`joint.test.mjs`：第 4.3 节每条原因的原文与先后；`from` 自身只查 1、4～6；编号 `HJ26QS001`、`HJ26QS1000`（AC7、A-4）。

`accounts.test.mjs`：`parseAccountsConfig` 接受 `finance` 与带 `nursery` 的主管；`nursery` 为空文字或非文字时这一项不合格、错误消息只含序号；没有新内容的旧配置照常通过（E-7）。

`xlsx-statement.test.mjs`：
- `preamble` 三行在表头前、表头加粗、冻结在第 4 行；`num` 不是十进制文字时抛错。
- 守护现有寄养单清单导出（比对解压后的各部件，不比对压缩后的字节）：不传 `preamble`、没有 `{ num }` 格时，用现有寄养单清单导出的列与几行样例（含中文、需要转义的 `& < > "`、空格）生成文件，用现有 `tests/support/xlsx-read.mjs` 的 `readZip` 解开，断言：①部件名称与先后顺序与基准完全相同；②每个部件解压后的字节（`[Content_Types].xml`、`_rels/.rels`、`xl/workbook.xml`、`xl/_rels/workbook.xml.rels`、`xl/styles.xml`、`xl/worksheets/sheet1.xml` 等全部部件，含样式表与工作表）与基准逐字节相同；③每个部件 `crcOk` 为真。基准文件 `tests/unit/fixtures/orders-export-parts.json`（`[{ "name", "text" }]`，按 zip 中的顺序）在改 `xlsx.mjs` 之前用现在的代码生成、解压后写出，作为测试夹具提交。压缩后的字节由 Node 自带的 `zlib` 决定（`src/server/xlsx.mjs:151` 的 `deflateRaw`），项目允许 Node 22 及以上（`package.json` engines）、容器用 26（`Dockerfile:1`），不同版本可能压出不同字节，所以不把它固定在基准里；守护口径（现有导出的内容一字不变）不变。另断言其中 `xl/styles.xml` 没有 `numFmts`、`cellXfs count="2"`。
- 有 `{ num, fmt }` 格时：`styles.xml` 含 164 `0.0`、165、166 三种格式，`cellXfs` 序号 0、1 与现在相同；`oneDecimal` 的格 `s="2"`；`signed` 时 `0.025`、`-0.04`、`0.1` 为 `s="3"`，`1`、`-1`、`1.0`、`-2.00`、`0`、`0.000` 为 `s="4"`（取整合计正好是整数的例子）；`<v>` 中是原样的十进制文字。

现有 `decimal.test.mjs` 不改，`sub` 的用例写在 `statement.test.mjs`。

### 10.2 集成测试（`tests/integration/`，进程内启动服务、连真实数据库）

`finance.test.mjs`：
- AC10：财务 `GET /api/orders`、`GET /api/orders/{id}` 200，内容与主管看到的相同（客户电话为完整号码），`actions` 全部不可办；第 5.2 节表中每个办理与预览接口财务都得到 403“财务账号只能查看，不能办理寄养单的操作”，即使单号不存在、请求体或查询参数不合要求也是 403；请求前后单子逐字段不变；财务请求寄养单清单导出 403，`Accept: text/html` 时为现有拒绝页。
- E-5、E-6：设了所属苗圃 `QS` 的主管能在 `HQ` 的单子上转待处置、作废、转苗圃、登记出园；前台照常办理，`actions` 与改动前相同。
- E-7：同步不含新内容的配置后前台、主管照常登录；配置把主管的所属苗圃改掉后，已登录的会话在下一次请求看到新的苗圃。
- AC-104（接口部分）：没设所属苗圃的主管在寄养单上的操作与现在相同。

`statements.test.mjs`：
- AC1、AC2、AC5：同一苗圃造 12 月、1 月、其他苗圃的出园，续寄链（链尾 12 月出园）、续寄单作废（续寄日在 12 月）、还没结算、已作废的单；12 月对账单的应收行恰好是应出现的那些，顺序按单号；补登一张出园日在 11 月的单（测试时钟“今天”为 12 月），11 月出现、合计增加、`backfill.recordedOn` 为办理日，12 月没有它。
- AC3、AC4：每行 `total` 等于 `GET /api/orders/{id}` 的 `settlement.total`；五项和 = `total`；合计 = 各行之和。
- AC6、AC-109：七种断号各造一个（“号已用掉”用 `POST /api/test-support/used-serials`），`kind`、说明所需字段、`orderId` 正确；连续 3 个其他月份结算的断号在接口里逐个列出。
- AC8：一起结账的各行 `jointId` 相同、`joint.others`、`joint.total` 正确；单独出园的 `jointId: null`。
- AC9、AC-108：导出文件第 1～4 行、组标题行、应收行、断号行（逐个号）、旧单号组、合计行与接口 `Statement` 一一对应；金额为数字格、应收样式为 `0.0`（`s="2"`）、取整样式为带正负号的格式（小数 `s="3"`、整数 `s="4"`）；另写库造一个月（与 H-2 同样直接写快照）：20 张单各取整 `+0.05`，取整合计 `1.00`，断言合计行取整格 `<v>` 为原样十进制文字、`s="4"`；再加一张取整 `-0.04` 的单，合计 `0.96`，断言为 `s="3"`；文件里没有任何客户姓名、电话（用造数时的姓名和电话逐格查找）；`Content-Disposition` 文件名。
- AC11、AC12、AC-104、SEC-2：前台、没设所属苗圃的主管、主管看其他苗圃（存在的与不存在的代码、带不合格的 `month`）都 403 且 `reason` 正确、正文不含其他苗圃的任何单号与金额；导出同样，`Accept: text/html` 时为 403 HTML、含第 6.1 节原文、没有 xlsx；主管看自己苗圃 200，地址不带 `nursery` 时也是自己的苗圃；所属苗圃还没有单子时为空对账单（A-9）。
- AC13：空月份 `groups: []`、`total: "0.0"`；导出只有第 1～4 行与合计行。
- AC-101、AC-102、AC-103：缺省苗圃（财务为码点序第一个、主管为所属苗圃）与缺省月份（上个月；最早结算就在本月时为本月）；`month` 早于最早月份、晚于本月、`2026-13`、空值、重复出现，`nursery` 不存在、空值，带 `page` 等其他参数时 400，`param` 与 `reason` 正确，正文不含所传的值。
- AC-110：见 9.7。
- E-1、E-3、E-8：单张登记出园的结算与详情和改动前相同（对照现有 `operations.test.mjs` 的金额），`jointCheckout: null`；一起结账后新建寄养单取到的单号接着流水往下编。

`joint.test.mjs`：
- AC7：同电话同苗圃 3 张（含一条续寄链的链尾）候选列表正确；电话不同、苗圃不同、没有客户信息、已作废、已结束、出园日落在暂停期间的单各自的 `reason`；预览各单 `total` 与单张出园预览相同、合计为之和；确认后各单 `status: closed`、各有自己的 `settlement`（续寄链为整条链合并），与单张登记出园算出的逐字段相同（BR-2）；有一张不满足时 409、所有单子不变、没有写一起结账记录、流水不前进。
- AC-105、AC-106：各单 `jointCheckout` 相同、列出全部单号与合计；两次一起结账编号不同、年份取出园日、苗圃代码正确；一起结账后新建寄养单的单号不跳号。
- AC-107、SEC-3：同一请求再发一次 409、结算不变、没有新编号；两个请求同时发（`Promise.all`）只有一个成功。
- 少于 2 张、重复、不含 `from` 时 400；财务 403（与 `finance.test.mjs` 互补）。

### 10.3 端到端用例（Playwright，经页面操作）

**标题不与冒烟集的筛选串重合**：冒烟集（`.ai-delivery/smoke/index.json`，受保护）按 `-g` 子串筛选 `"AC14"`、`"AC10"`、`"002 AC-9"`、`"002 AC-4"`、`"004 AC11"`、`"004 AC7"`。本次新标题一律以“005 ”开头，意图的 AC10 写成 `005 AC-10`（不含子串 `AC10`）；其余编号逐个核对不含上述子串（如 `AC-101`～`AC-109` 不含 `AC10`）。实现完成时用 `npx playwright test -c tests/e2e/playwright.config.mjs --list -g "<筛选串>"` 对六个筛选串逐一核对，列出的用例与改动前相同。

| 用例（标题前缀） | 做什么 |
| --- | --- |
| `005 AC1`、`005 AC5`、`005 AC-109` | 财务选本用例苗圃与 12 月：应收行与接口一致、按单号排列、续寄链只在链尾一行并列出链上单号、续寄单作废的原单一行；其他月份、其他苗圃、未结算、作废的单不在应收行；点单号与断号中的单号打开对应详情 |
| `005 AC2` | 测试时钟到 1 月补登一张出园日 12 月的单：12 月对账单多了这一行、合计增加、说明“补登 · 1月…办理”；1 月对账单没有它 |
| `005 AC3`、`005 AC4` | 含大盆、代管加价、保底、暂停的几张单：每行各项与应收的关系、合计行、上方应收合计；打开详情核对整单合计 |
| `005 AC6` | 六种断号说明与“作废”标签、组标题的断号个数、上方汇总；同一组连续 3 个在 11 月结算的号合成一行，“逐个展开”后逐个显示；没有缺号的另一苗圃显示“单号连续，没有断号” |
| `005 AC8` | 一起结账的两张单带同一编号按钮，点一下这两行突出，单独结账的行没有编号 |
| `005 AC9`、`005 AC-108` | 导出：下载文件名、第 1～3 行、逐行比对单号、顺序、各项金额、断号与说明、一起结账编号、合计与屏幕一致（合并的断号在文件里逐个号）；文件中没有客户姓名、电话 |
| `005 AC13` | 空月份的文字与 ¥0.0；导出文件只有前 3 行、表头与合计 0.0 |
| `005 AC-101`、`005 AC-102`、`005 AC-103` | 财务默认苗圃与上个月；月份下拉最早为全库最早结算月、最晚为本月（标“（本月）”），选本月时有提醒；地址带不合要求的条件时提示是哪一项、不显示表格 |
| `005 AC-10` | 财务：导航有“对账单”、没有“新建寄养单”；能看任意苗圃的对账单并导出；列表没有“导出 Excel”“＋ 新建寄养单”；详情页头有“财务账号只能查看…”、没有任何办理按钮；打开一起结账页看到“财务账号不能办理一起结账”；直接调用登记出园、出园预览被拒、单子不变 |
| `005 AC11` | 苗圃主管：顶部“主管 · E2ESUP”，看到并导出 `E2ESUP` 的对账单（含本用例造的单），没有苗圃下拉；改地址看其他苗圃显示拒绝卡片与“查看 E2ESUP 的对账单”；在浏览器打开其他苗圃的导出地址显示拒绝页、没有下载；在其他苗圃的单子上照常登记出园 |
| `005 AC12` | 前台：导航没有“对账单”；打开 `/statements` 与导出地址都显示“只有财务和主管能查看对账单”，没有下载 |
| `005 AC-104` | 没设所属苗圃的主管：对账单与导出地址显示“你的账号还没有设置所属苗圃…”；寄养单操作照常 |
| `005 AC7`、`005 AC-105`、`005 AC-106`、`005 AC-107` | 前台从详情进入一起结账：候选列表与灰掉的原因；按单号添加的四种提示；只选 1 张、选了不能结的单时按钮禁用与提示；预览各单合计与合计；确认后结果编号、张数、合计；各单详情有“一起结账 {编号}”一节、单独出园的单没有；再办一次得到不同编号；浏览器后退再点确认被拒 |

### 10.4 现有测试

单元、集成、端到端（含冒烟集 SMK-001～SMK-006 引用的用例）全部保留并通过；只按第 11 节修改。

## 11. 要修改的已有测试

只做下面列出的修改；测试名（含冒烟集引用的标题）一律不改，断言内容不放宽。

| 文件 | 改什么 | 理由 |
| --- | --- | --- |
| `tests/integration/auth.test.mjs` | 第 33 行 `/api/me` 的 `account` 期望值加上 `nursery: null` | `Account` 增加 `nursery` 字段（第 5.1 节）；原有四项的期望不变 |
| `tests/integration/helpers.mjs` | `PASSWORDS`、`ACCOUNTS` 加 `fin`（`it-fin`，“测试财务”，`finance`）与 `nsup`（`it-nsup`，“测试苗圃主管”，`supervisor`，`nursery: 'QS'`），`useServer` 一并建立 | 新集成用例要用四种身份；原有两个账号不变 |
| `tests/e2e/support/env.mjs` | `USERS` 加 `fin`、`nsup`（口令取 `AIDH_SECRET_E2E_FINANCE_PASSWORD`、`AIDH_SECRET_E2E_NURSERY_SUPERVISOR_PASSWORD`，缺少时与现有两个一样报错）；`cleanup` 增加删除本用例苗圃的一起结账记录与流水（第 9.3 节）；新增 `burnSerial`（调只在测试环境的造数入口）、`cleanupIds(ids)`（按单号清理 `E2ESUP` 中本用例的单） | 新身份与造数、清理 |

预计不需要改的（已核对）：

- `tests/integration/void.test.mjs:22`、`tests/integration/operations.test.mjs:281` 断言整个 `actions`：本次对前台、主管的 `actions` 不加字段、不改取值（第 5.2 节）。
- `tests/integration/export.test.mjs:46` 的前台导出拒绝消息不变（导出路由的 `denied` 沿用原消息与拒绝页）。
- 端到端用例按导航“主导航”取“新建寄养单”“寄养单”的用例（`new-order.spec.mjs:19`、`export.spec.mjs:170`、`list-query.spec.mjs:192`）都用前台或主管，“新建寄养单”仍在；`e2e-supervisor` 没设所属苗圃，顶部栏角色仍是“主管”。
- 详情页按钮“登记出园”旁新增的是链接“一起结账”，现有用例按名称取“登记出园”“登记出园并预览结算”不受影响。
- 单张登记出园、作废续寄单的响应不变，现有结算金额用例不变。

实现中如果还有已有用例因本次改动失败，不改它们的期望，提交已做的改动后按 replan 处理。

## 12. 依赖与部署声明

- **依赖声明** `docs/dependencies.json`：外部依赖仍只有 `db`（PostgreSQL，推荐 `container`，探测脚本 `scripts/probe-db.sh`），不新增依赖、不改接入字段、约束与容器内容。本步骤已修改三段说明文字：
  - `db.purpose` 补上它还保存“一起结账记录与编号流水、出园办理日、账号的所属苗圃（005 编码计划第 3 节）”；
  - `secrets.ACCOUNTS.purpose` 写明 `role` 可为 `finance`，主管可带 `nursery`（所属苗圃代码）；
  - `secrets.TEST_CLOCK_TOKEN.purpose` 补上它还开放只在测试环境的“用掉一个单号”造数入口（第 9.3 节）。
- **部署声明** `docs/deployment.json`：服务 `web`、端口 8080、`/healthz`、`testEnvironmentSetupCommands`（命令不变，脚本另建两个账号）、`operations.errorLogRules`（`level` 为 `error`）不变；`testIdentities` 本步骤已新增两项：
  - `E2E_FINANCE_PASSWORD`：财务核验账号 `e2e-finance` 的口令；
  - `E2E_NURSERY_SUPERVISOR_PASSWORD`：所属苗圃为 `E2ESUP` 的主管核验账号 `e2e-nursery-supervisor` 的口令。
  - 两者只供测试环境准备命令与端到端用例、核验使用，服务不读。
- 迁移 `004_statement_joint.sql` 由服务启动与测试环境准备命令照常执行。本次不新增会写 `error` 日志的路径：对账单、导出、一起结账出错都经现有 500 处理记一条只含错误类别的 `level: error` 日志，已被现有规则覆盖；账号配置里 `nursery` 不合格时沿用现有“accounts sync failed”（`error`）。
- 不新增环境变量与配置项；`package.json` 不加依赖。
- **开发者命令**：`.ai-delivery/features/005-v1/runtime/deployment.json`，本步骤已写出：

| 类别 | 命令 | 全量运行一次的大致用时 |
| --- | --- | --- |
| `developerSetupCommands` | `npm ci --no-audit --no-fund` | 约 30 秒 |
| `staticAnalysis` | `git ls-files -z '*.mjs' '*.js' \| xargs -0 -r -n1 node --check` | 约 6 秒 |
| `build` | `node --input-type=module -e "await import('./src/server/app.mjs')"` | 约 2 秒 |
| `developerTests` | `node --test tests/orders.test.mjs tests/unit/` | 约 8 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests/integration/` | 约 2 分钟 |
| `functionalTests` | `npm ci --no-audit --no-fund && npx playwright test -c tests/e2e/playwright.config.mjs` | 约 6～7 分钟（含安装与 004 的 5000 张造数，4 个 worker） |

## 13. 自行决定的技术做法与理由

| 编号 | 做法 | 理由 |
| --- | --- | --- |
| T-1 | 对账单每次现算，不建汇总表或缓存 | BR-1 要求按当时数据生成；一个苗圃一个月几十到几百张单，现算只需几条查询，汇总表反而要处理补登、一起结账后的失效 |
| T-2 | 拆分从快照的逐盆天数与倍率推出，不重放 `settle` | FR-012 不重算；重放会按今天的代码与口径表计算，旧结算可能对不上保存的金额。快照字段自第一版起不变（第 1 节已核对） |
| T-3 | 新增 `orders.checked_out_recorded_on` 记办理日；上线前的结算留空、不标补登 | FR-017 需要办理日而现有数据没有；规格 A-3 已规定旧数据不标 |
| T-4 | 一起结账编号单独一张流水表 `joint_serials`，不复用 `id_serials` | BR-3 要求不占寄养单单号流水；分表后寄养单的取号代码完全不碰（E-8） |
| T-5 | 一起结账在一个事务里按 `seq` 顺序锁全部单子，任一张不满足整次回滚 | A-6“全部办成或全部不办”；固定加锁顺序避免两次一起结账互相死锁；重复提交时单子已结束，自然被拒（SEC-3） |
| T-6 | 一起结账的候选、预览、确认都用 `POST` + JSON 请求体，不用查询参数 | 要传一组单号：单号与苗圃代码都可能含逗号等字符，拼进一个查询参数有歧义；同一参数重复出现按组织约定要 400。候选与预览不改数据，在接口说明中写明 |
| T-7 | 路由级角色检查扩展为 `roles` + `denied`，财务对全部办理与预览接口统一拒绝；对账单用独立守卫 | 与现有“角色先于查询参数检查”一致；集中在路由表一处，新增办理接口时不易漏掉（SEC-1） |
| T-8 | 对账单导出被拒时用服务端填好的 HTML 模板返回 403 | 规格要求直接打开导出地址看到与页面相同的三种拒绝文字（含苗圃代码与链接），静态页无法带出苗圃代码；模板只做文字替换并转义，不含脚本 |
| T-9 | 页面与导出各自排版说明文字：页面用浏览器的 `Intl.DateTimeFormat`，导出用 `dates.mjs`（Node 自带的同一接口、同样 `zh-CN` 选项）；端到端逐行比对 | FR-016 要求页面日期用浏览器格式；两边同一格式化接口与选项，输出相同 |
| T-10 | 导出的取整列及其合计用带正负号的自定义数字格式：有小数部分的用 `+0.##########;-0.##########;0`，整数（合计可能出现）用 `+0;-0;0`，按十进制文字逐格选择 | 保持数字格（FR-031 可求和），又显示与屏幕相同的正负号；单一格式遇到整数会显示“+1.”，按值选格式两种情况都与屏幕一致 |
| T-15 | 三种数字格式只在文件里有带格式的数字格时才写进样式表 | 现有寄养单清单导出不受影响、解压后的各部件可以逐字节守护（第 10.1 节）；对账单导出的样式序号仍然固定 |
| T-11 | 新增只在测试环境的造数入口 `POST /api/test-support/used-serials` | AC6 的“号已用掉，没有对应的寄养单”在产品操作中造不出来（第 9.3 节）；复用现有测试令牌，不加新开关 |
| T-12 | 财务直接打开新建页时不显示表单，只显示只读说明 | FR-050 不给财务新建入口；页面直接打开时给出说明比显示一张保存不了的表单清楚；服务端同样拒绝 |
| T-13 | 财务在系统还没有任何寄养单时对账单的苗圃为 `null`，页面写“系统里还没有寄养单” | 规格没有覆盖这一边界（没有可选苗圃）；只影响空系统 |
| T-14 | 月份下拉按从新到旧排列 | FR-060；最常用的上个月、本月在最上面 |

## 14. 风险

| 编号 | 风险 | 应对 |
| --- | --- | --- |
| K-1 | 断号范围很宽时（某月最小号 0001、最大号 0900）要查几百个候选号 | 候选号一次以数组参数查询（`= ANY($1)`），续寄链一条递归查询；单号上限 9999，最坏几千个号仍是几条查询。集成测试造 300 个号的范围记录耗时（H-2） |
| K-2 | “最早有结算的月份”取全库，测试库里有其他用例与其他交付的数据 | 用例不断言具体的最早月份，只与接口 `choices.months.from` 及库里 `min(checked_out_on)` 比对 |
| K-3 | 自写 xlsx 新增三种数字格式，Excel 能否直接打开、显示是否如预期，本环境无法用 Excel 验证 | 只用 OOXML 标准的自定义数字格式；单元、集成测试检查结构；验收时由产品负责人用 Excel 打开一次（9.7）；后备见 H-1 |
| K-4 | 带所属苗圃的核验主管用固定苗圃 `E2ESUP`，几次运行与核验会话会在同一个苗圃里造数，对账单内容会彼此可见 | `005 AC11` 只断言“包含本用例的单”与拒绝行为，不断言合计与断号；按单号逐张清理（第 9.3 节） |
| K-5 | 旧单号恰好与 JY 正式单号同形时，可能被当成某组断号的“当前单子”，说明按其实际情况写 | 只出现在正式单号启用前有人手写过 JY 形单号的旧数据里；按第 4.2 节表照常归类，不影响应收行与合计 |
| K-6 | 回退时财务账号在旧代码里会被当作能办理的账号 | 第 16 节回退第 1 步先停用财务账号 |

**规格本身的问题**：没有发现与意图矛盾、缺少必须规则或做不到的条目。两点说明：

1. FR-022 的“号已用掉，没有对应的寄养单”在产品操作中不会出现（作废、续寄、转苗圃都留下单子或原单号记录，取号与建单在同一事务），只有数据被删除等异常才会出现；计划照样实现这一类，并用只在测试环境的造数入口让它可以被核验（T-11），不影响产品行为。
2. FR-042 规定自动列出“同一客户电话、同一苗圃”的单，已批准原型的自动列表还列出了同一电话、其他苗圃的单（灰掉写原因）。计划按规格只列同一苗圃的单；其他苗圃的单经“按单号添加”时按 FR-043 写“在 {苗圃} 苗圃…不同”。

**拆分建议**：不拆。6 步各自可测试、可提交（第 2 节）。若技术负责人希望分两个交付，可在第 3 步之后切开：先交付“财务角色 + 主管所属苗圃 + 对账单与导出”（AC1～AC6、AC9～AC13），再交付“一起结账”（AC7、AC8）；第一个交付里对账单的一起结账一栏恒为空，第二个交付不需要改对账单的计算。

## 15. 待验证假设与后备做法

| 编号 | 假设 | 怎么验证 | 验证失败时的后备做法 |
| --- | --- | --- | --- |
| H-1 | Excel 能直接打开带三种自定义数字格式（`0.0`、带正负号的小数、带正负号的整数）的文件，应收显示一位小数、取整显示 `+0.025` / `-0.04`、取整合计为整数时显示 `+1` | 结构由单元、集成测试检查；实际打开由验收时产品负责人确认（9.7） | 带正负号的格式不被接受时，取整列改用通用格式（只显示负号），在验收时交产品负责人确认。只改 `src/server/xlsx.mjs` 与对账单导出列的格式，接口与页面不变 |
| H-2 | 一个苗圃一个月数百张结算、断号范围数百个号时，对账单在 1 秒内生成 | `tests/integration/statements.test.mjs` 写库造 300 张与 300 个号的范围，记录耗时（不断言） | 断号说明改为分批查询并加 `order_moves (old_id)` 索引；接口契约不变 |

本会话没有可用的数据库实例（没有注入 `AIDH_DEP_DB_*`），以上未做实验；没有其他会改变决定的未知技术事实。

## 16. 回退方式

本次改动涉及数据结构（一个迁移）与账号配置，按下面的顺序撤回。

- **撤回步骤**：
  1. **先停用财务账号**（旧代码不认识 `finance`，会按非主管放行全部前台操作）：在正式库执行 `UPDATE accounts SET disabled = true, updated_at = now() WHERE role = 'finance'; DELETE FROM sessions WHERE login IN (SELECT login FROM accounts WHERE role = 'finance');`。
  2. 回退本次合并提交并重新部署。迁移 `004_statement_joint.sql` **不撤销**：旧代码只读写自己列出的列与表；新增的列允许为空、新表旧代码不访问；`accounts.role` 的约束放宽后仍包含旧的两个取值。
  3. 在项目机密里把 `ACCOUNTS` 中的财务账号删掉（主管的 `nursery` 字段旧代码会忽略，可以保留）；否则旧代码同步配置时会因为不认识 `finance` 而整份不同步（只记一条错误日志）。
  4. 告知财务与主管：回退期间没有对账单与一起结账；前台、主管照常单张登记出园。
- **撤回后留下的数据与影响**：
  1. 已办的一起结账：各单的结算照常保存在各单上，旧代码照常显示每张单的结算明细；一起结账记录与编号留在库中，旧代码不显示。重新上线本次改动后照常显示。
  2. 回退期间登记出园的单子没有办理日（旧代码不写这一列），重新上线后这些行即使是补登也不标“补登”；库里没有出园的办理时刻，事后无法补出，不做数据修补，在实现报告与回退通知中写明。
  3. 账号的所属苗圃留在 `accounts.nursery`，旧代码不读。
- **完全删除新增数据**（只在产品负责人明确要求时做，不可恢复）：依次 `ALTER TABLE orders DROP COLUMN joint_checkout_id, DROP COLUMN checked_out_recorded_on;`、`DROP TABLE joint_checkouts, joint_serials;`、`ALTER TABLE accounts DROP COLUMN nursery;`（先删除财务账号行），恢复约束 `CHECK (role IN ('frontdesk', 'supervisor'))`，再 `DELETE FROM schema_migrations WHERE version = 4;`。
- **撤不回的**：一起结账确认后各单已进入“已结束”并保存了结算（与单张登记出园一样不能撤销，回退代码也不会把它们变回进行中）；已经下载的对账单文件已离开系统（文件不含客户姓名与电话）。

## 17. 验收标准与证明对照

| 验收标准 | 实现位置 | 单元 | 集成 | 端到端 |
| --- | --- | --- | --- | --- |
| AC1（含细化） | 4.2、6.2、6.3、8.1 | statement 说明、分组 | statements AC1 | 005 AC1 |
| AC2（含细化） | 3、4.2、7.4 | statement 补登 | statements AC2 | 005 AC2 |
| AC3（含细化） | 4.1、4.2 | statement 合计 | statements AC3 | 005 AC3 |
| AC4（含细化） | 4.1 | statement `breakdown` | statements AC4 | 005 AC4 |
| AC5（含细化） | 4.2 | statement 分组排序 | statements AC5 | 005 AC5 |
| AC6（含细化） | 4.2、6.3、9.3 | statement 断号 | statements AC6 | 005 AC6 |
| AC7（含细化） | 4.3、7、8.2 | joint | joint AC7 | 005 AC7 |
| AC8（含细化） | 4.2、8.1 | statement 一起结账 | statements AC8 | 005 AC8 |
| AC9（含细化） | 6.4、6.5 | xlsx-statement | statements AC9 | 005 AC9（Excel 实际打开见 9.7） |
| AC10（含细化） | 5、8.2～8.4 | accounts | finance AC10 | 005 AC-10 |
| AC11（含细化） | 6.1、8.1 | — | statements AC11、finance E-5 | 005 AC11 |
| AC12（含细化） | 6.1、8.4 | — | statements AC12 | 005 AC12 |
| AC13（含细化） | 4.2、6.4、8.1 | statement 空输入 | statements AC13 | 005 AC13 |
| AC-101、AC-102、AC-103 | 6.2、8.1 | dates-month | statements AC-101～AC-103 | 005 AC-101、005 AC-102、005 AC-103 |
| AC-104 | 6.1、8.1 | — | statements AC-104、finance AC-104 | 005 AC-104 |
| AC-105、AC-106、AC-107 | 7.3、7.4、8.2、8.3 | joint 编号 | joint AC-105～AC-107 | 005 AC-105、005 AC-106、005 AC-107 |
| AC-108 | 6.4 | — | statements AC-108 | 005 AC-108 |
| AC-109 | 4.2、8.1 | statement 断号 `orderId` | statements AC-109 | 005 AC-109 |
| AC-110 | 5、6、7（沿用日志约定） | — | statements、joint AC-110 | —（9.7） |
| E-1～E-10（不破坏） | — | 现有单元测试 | 现有集成测试；finance E-5～E-7；statements E-1、E-3、E-8 | 现有端到端与冒烟集 |

## 18. 计划审查意见的处理

各轮意见都采纳，没有不同意的。

| 意见 | 处理 |
| --- | --- |
| （第 3 版）现有导出的逐字节基准把压缩后的字节也固定住了，换 Node 版本可能误报失败 | 采纳建议的第一种做法：守护改为解压后逐个部件比对，部件名称与顺序相同、每个部件（含样式表与工作表）解压后的字节与基准相同、CRC 正确；基准夹具改为 `tests/unit/fixtures/orders-export-parts.json`，存放改动前代码生成的各部件文字，不再存放压缩后的 xlsx（第 6.5、10.1 节、T-15）。守护口径不变，不涉及任何验收标准，生产代码的做法不变 |
| 样式表总是加数字格式，与“不传表头前的行时输出逐字节不变”矛盾 | 选第一种做法：数字格式只在文件里有带格式的数字格时才写进样式表（第 6.5 节、T-15）；守护口径仍为现有导出内容一字不变（第 3 版起按解压后的各部件逐字节比对，见上一行），并加断言现有导出的样式表没有 `numFmts`（第 10.1 节）。没有放宽守护 |
| 取整合计为整数时格式 `+0.##########` 在 Excel 显示“+1.” | 带正负号的格按十进制文字逐格选格式：有小数部分用 165，整数用新增的 166 `+0;-0;0`（第 6.5 节、T-10）；单元测试加取整合计为整数的例子，集成测试加一个取整合计正好为整数的月份（第 10.1、10.2 节）。接口、页面与验收标准不变 |
