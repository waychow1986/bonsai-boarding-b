# 编码计划：计费和代管按公司新口径调整（003-v1）

交付：DLV-20261229-445BA12F6D61 · Feature 003-v1 · 第 3 版（按计划审查意见修订，见第 16、17 节）· 依据意图第 3 版（已接受）、规格 `spec.md`（已接受，提交 06896d3）、已批准原型（提交 b0dff14）、系统现状 `.ai-delivery/system-current.md`。

本计划只写本次改什么；项目已有的分层、命名、日志、错误体、查询参数严格解析、事务加锁、测试时钟、造数与清理方式都沿用系统现状，不在这里重写。条目引用规格编号（FR-、BR-、ER-、LF-、AC-、IM-）。

## 1. 总体做法

- **两版口径写成一张常量表，按日期取用**（FR-001～FR-003）：新增 `src/domain/rulebook.mjs`，只有两项不同——大盆界线（40 / 35 厘米）与“约定取回日之后第几个非暂停养护日的下一天起代管”（7 / 5）。分界日 `2027-03-01` 写死在代码里，不做配置项，也不做开关（意图不做第 3 条）。
- **每个场合显式传入口径**：领域函数里凡是用到这两项的（代管起始日、最早可转待处置日、大盆判定、结算）都改为必须传入口径对象，调用方按规格第 3 节的判断日取口径：
  - 状态、日期、说明、转待处置：`ruleFor(今天)`；
  - 结算（出园预览、登记出园、续寄链合并、续寄单作废给原单结算）：`ruleFor(结算的出园日)`。这三种场合传给 `settle` 的出园日恰好就是判断日（所填出园日 / 链尾出园日 / 续寄日），所以 `settle` 内部按出园日取口径，不会出现预览和保存口径不同（ER-2、ER-3）；
  - 详情页盆栽一节：本单有自己的结算时取结算保存的口径，否则取 `ruleFor(今天)`（FR-061）。
- **口径随结算快照一起保存**（BR-1、FR-023）：`settle` 的结果多一个 `rules` 字段（版本与判断依据），随快照存进 `orders.settlement`（jsonb）。本次上线前保存的快照没有这个字段，读出时一律视为原口径并标“上线前已结算”（BR-2、FR-022），不改写库里的快照（BR-3、FR-013）。
- **列表状态改为和详情同一个领域函数判断**（FR-050、FR-051、AC4）：现在列表 SQL 用 `orders.custody_from`（只按一种口径算出、暂停改动时写回）判断代管，它无法同时表达两版口径。改为在同一个只读快照事务里：先取出未结束、未作废、未转待处置的单子（“进行中”的单子）及其暂停，用领域函数 `currentStatus` 判断状态；再把判断结果（各状态的 `seq` 列表）作为参数交给 SQL 做筛选、计数和分页。已作废、已结束、待处置照旧在 SQL 里直接判断。这样列表、标签张数与详情页用的是同一个判断，不需要迁移、不需要补算历史数据。
- **没有数据库迁移**：不新增表、列、约束（BR-3）。`orders.custody_from` 照旧在登记、修改、撤销暂停时按**原口径**写回，只是本版代码不再读它（`refreshCustody` 读已存值只为比较是否需要写回）；保留它是为了回退到上一版代码时列表仍然正确（第 13 节）。2027 年 3 月 1 日以后它的值与页面上显示的代管起始日会不同，实现时在写入它的代码与接口说明中注明“只按原口径计算、仅供回退，不要读取”（第 5 节末）。
- 页面只改显示：口径标注、判断依据、提醒与提前提示，数据全部来自接口，页面不自己推算口径（`public/app.js:2` 的现有约定）。

## 2. 改哪些文件与顺序

按下面 4 步逐步实现、逐步提交，每步结束时该步的测试全部通过。

| 步 | 文件 | 改什么 | 对应 |
| --- | --- | --- | --- |
| 1 | `src/domain/rulebook.mjs`（新） | 口径常量表、`ruleFor`、`ruleView` | FR-001～FR-003 |
| 1 | `src/domain/status.mjs` | 代管起始日等函数改为显式传口径；`currentStatus`、`custodyDayNumber` 按今天取口径 | FR-040～FR-045 |
| 1 | `src/domain/billing.mjs` | 大盆判定传口径；`settle` 按出园日取口径并在结果中带 `rules` | FR-010～FR-012、BR-1 |
| 1 | `src/domain/transfer.mjs` | 按今天的口径算代管起始日与第 31 个代管养护日 | FR-043 |
| 1 | `tests/unit/rulebook.test.mjs`（新）、`tests/unit/rules-switch.test.mjs`（新）；修改 `tests/unit/status.test.mjs`、`tests/unit/billing.test.mjs`（第 9 节） | 单元测试 | 第 8.1 节 |
| 2 | `src/server/db.mjs` | 新增 `withSnapshot`（`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY`） | 第 5 节 |
| 2 | `src/server/repo.mjs` | 列表改为“领域函数判断进行中单子 + SQL 筛选分页”；`STATUS_SQL` 改为带参数的 `statusSql`；新增造数用的 `insertLegacySettlement`；改写 `custody_from` 相关注释（第 5 节末） | 第 5 节、第 4.4 节 |
| 2 | `src/server/api.mjs` | 视图：`rules`、`upcomingRules`、`potRules`、盆栽字段、`settlementView`；`/api/me` 增加口径；出园预览、作废预览、登记出园、作废按新的 `settle`；`refreshCustody` 改为显式按原口径写回，并改写其注释（第 5 节末）；旧单造数入口支持 `checkOut` | 第 4 节 |
| 2 | `src/server/input.mjs` | `parseLegacyOrder` 增加可选的 `checkOut` | 第 4.4 节 |
| 2 | `tests/integration/rules.test.mjs`（新）；修改 `tests/integration/db.test.mjs`、`tests/integration/pauses.test.mjs`（第 9 节） | 集成测试 | 第 8.2 节 |
| 3 | `public/app.js` | 口径标签与判断依据的公用函数 | LF-001 |
| 3 | `public/settlement.js` | 结算明细顶部口径行；计费说明里的大盆界线与代管时点按口径 | FR-020～FR-022、LF-001、LF-003 |
| 3 | `public/order.js` | 基本信息（代管注、提前提示）、盆栽一节（口径注、逐盆提示）、结算一节与续寄链说明、登记出园对话框（出园日说明、口径提醒） | FR-030、FR-031、FR-042、FR-061、FR-062、LF-002、LF-004、LF-005、LF-007、LF-008 |
| 3 | `public/new.js` | 大盆提示按今天的口径；表上方大盆说明；35～39.9 厘米的提前提示 | FR-060、FR-062、LF-005、LF-006 |
| 3 | `public/app.css` | 口径标签、提醒、提前提示的样式（沿用原型 `prototype/app.css` 的 `.ver`、`.big-hint.pre`、`.alert.warn` 写法） | LF-001～LF-006 |
| 3 | `tests/e2e/rules.spec.mjs`（新）；修改 `tests/e2e/pause.spec.mjs`、`tests/e2e/support/env.mjs`（第 9 节） | 端到端用例 | 第 8.3 节 |
| 4 | `docs/api.md`、`README.md` | 接口说明（第 4 节的字段与造数入口；列表的状态判断改写，`custody_from` 的说明按第 5 节末改）；README 中“大盆 1.5 倍”一句补“界线按口径” | — |

`docs/dependencies.json` 本步骤已修订（第 10 节），`docs/deployment.json` 不变，`migrations/` 不变，`Dockerfile`、`.github/` 不变。

## 3. 领域规则（`src/domain/`，纯函数）

### 3.1 `src/domain/rulebook.mjs`（新）

```js
export const SWITCH_DATE = '2027-03-01';            // 苗圃所在地日历日；含当天起为新口径
export const RULES = {
  original: { version: 'original', label: '原口径（2027年3月1日前）', largePotCm: '40', custodyAfterDays: 7 },
  new:      { version: 'new',      label: '新口径（2027年3月1日起）', largePotCm: '35', custodyAfterDays: 5 },
};
export const ruleFor = (date) => (date >= SWITCH_DATE ? RULES.new : RULES.original);   // date 为 YYYY-MM-DD
// 给接口用的视图：{ version, label, largePotCm, custodyNthDay }，custodyNthDay = custodyAfterDays + 1（8 或 6）
export function ruleView(rule) { ... }
```

- 两版其余规则相同（倍率 1.5、加价 ×2、第 31 个代管养护日、通知 2 次相隔 5 天、3 天保底、取整、暂停规矩），不放进表里（意图不做第 4 条）。
- `date >= SWITCH_DATE` 按 `YYYY-MM-DD` 文字比较，与现有日期写法一致（`src/domain/dates.mjs`）。“今天”已由 `src/server/clock.mjs` 按 `AIDH_CONFIG_NURSERY_TIME_ZONE` 取，到 3 月 1 日自动生效（AC-104）。

### 3.2 `src/domain/status.mjs`

| 函数 | 改成 | 说明 |
| --- | --- | --- |
| `CUSTODY_AFTER_DAYS` | 删除，改读 `rule.custodyAfterDays` | — |
| `plainCustodyFrom(order, rule)` | `pickupDate + custodyAfterDays + 1` | 原口径 +8、新口径 +6（FR-042、A-3） |
| `plainEarliestTransferDate(order, rule)` | `pickupDate + custodyAfterDays + 31` | 原口径 +38、新口径 +36（意图假设 1） |
| `custodyFrom(order, rule)` | 约定取回日之后第 `custodyAfterDays` 个非暂停日的下一天 | FR-040、FR-045 |
| `earliestTransferDate(order, rule)` | 从 `custodyFrom(order, rule)` 起第 31 个非暂停日 | FR-042 |
| `currentStatus(order, today)` | 签名不变，内部用 `custodyFrom(order, ruleFor(today))` | FR-040、FR-041；待处置先于代管判断，不变（FR-044） |
| `custodyDayNumber(order, today)` | 签名不变，内部按 `ruleFor(today)` 的代管起始日数 | FR-041（3 月 1 日以前的非暂停日也计入，AC-106） |
| `dayStatus(order, day, custodyStart)` | `custodyStart` 改为必填 | 结算时由 `settle` 按结算口径算好传入 |

`rule` 参数没有缺省值：漏传时抛出 `Error('缺少口径')`，避免某处静默沿用旧口径。

### 3.3 `src/domain/billing.mjs`

- `LARGE_POT_CM` 删除。`isLargePot(diameterCm, rule)`、`potMultiplier(diameterCm, rule)`、`dailyAmounts(pot, rule)` 都改为必须传口径；比较仍用精确十进制，`>= largePotCm`（35 厘米整为大盆，34.9 不是，AC1）。
- `settle(chain, checkOutDate, { basis = 'checkout' } = {})`：
  - `rule = ruleFor(checkOutDate)`（FR-010～FR-012）；整条链每一段的 `custodyFrom(order, rule)` 与大盆判定都用这一版（FR-011，AC2 细化、AC-103）。
  - 结果在现有字段之外多一个 `rules: { version, basis: { kind, date } }`：`date = checkOutDate`；`kind` 为 `'renewal_voided'`（`basis` 参数为 `'renewal_voided'` 时）、`'chain'`（链长大于 1 时）或 `'checkout'`。
  - 其他计算（养护日、暂停、保底、取整、行合并）一字不改。原口径下同样输入的结果除多出 `rules` 外与现在逐字段相同（IM-1、IM-2，单元测试断言）。
- 调用处：出园预览、登记出园用 `settle(chain, date)`；续寄单作废给原单结算用 `settle(chain, original.renewedOn, { basis: 'renewal_voided' })`。

### 3.4 `src/domain/transfer.mjs`

- `transferCheck(order, notices, today)` 签名不变；内部 `rule = ruleFor(today)`，`custodyFrom`、`earliestTransferDate`、`plainEarliestTransferDate` 都传它。`REQUIRED_CUSTODY_DAY`、通知条件与文字不变（FR-043、IM-6）。说明文字中的日期因此按新口径（AC-107）。
- `src/domain/rules.mjs` 不改（出园日规则不变，ER-1；补登 3 月 1 日以前的出园日不算错误，FR-030）。

## 4. 接口契约

接口契约的位置：`docs/api.md`（实现第 4 步按本节更新）。本次**不新增接口、不新增查询参数、不新增错误码**（BR-4）；`GET /api/orders` 的 `status` 等参数、`GET /api/orders/{id}/checkout-preview` 的 `date` 参数，允许的取值、缺省行为、不合要求时 400 `INVALID_QUERY` 附 `param`、`reason` 的做法都不变。下面只列响应中新增或改变的字段；未列出的字段与现状相同。

### 4.1 公用的口径对象 `RuleView`

```
RuleView = {
  version: "original" | "new",
  label: "原口径（2027年3月1日前）" | "新口径（2027年3月1日起）",
  largePotCm: "40" | "35",          // 大盆界线（含）
  custodyNthDay: 8 | 6              // 约定取回日后第几个养护日起代管（不含暂停日）
}
```

### 4.2 `Settlement`（出园预览、作废预览、详情 `settlement`、登记出园与作废后的详情）

在现有字段之外增加：

```
rules: RuleView & {
  basis: { kind: "checkout" | "chain" | "renewal_voided", date: "YYYY-MM-DD" },
  preRelease: boolean
}
```

| 字段 | 取值 | 依据 |
| --- | --- | --- |
| `rules.version` 等 | 按 `basis.date` 判断的口径 | FR-020、FR-023 |
| `basis.kind` | `checkout` 普通出园；`chain` 续寄链合并结算（`merged: true`）；`renewal_voided` 续寄单作废、原单按续寄日结算 | FR-021 |
| `basis.date` | 所填出园日 / 链尾出园日 / 续寄日 | 规格第 3 节 |
| `preRelease` | 本次上线前保存的快照为 `true`，其他为 `false` | FR-021 第 4 项、BR-2、A-4 |

- 新保存的快照存 `rules: { version, basis }`（不存 `label` 等可由版本推出的字段，也不存 `preRelease`）。接口读出时由 `settlementView(snapshot, order)` 补全 `label`、`largePotCm`、`custodyNthDay`，并置 `preRelease: false`。
- 快照里没有 `rules` 的（本次上线前保存的）：`settlementView` 返回 `version: "original"`，`basis.kind` 按 `order.checkOut.reason === 'renewal_voided'` → `renewal_voided`，否则 `snapshot.merged` → `chain`，否则 `checkout`；`basis.date = order.checkedOutOn`；`preRelease: true`。快照其余字段原样返回，库里的快照不改写（AC6、FR-013）。
- 出园预览与作废预览没有已保存的快照，`preRelease` 恒为 `false`。

### 4.3 `OrderDetail`（`GET /api/orders/{id}` 及所有返回详情的接口）

| 字段 | 新增 / 改变 | 取值 | 依据 |
| --- | --- | --- | --- |
| `rules` | 新增 | `RuleView`，`ruleFor(今天)`：状态、`dates`、`custodyDay`、`transferCheck`、`noteFacts` 用的口径 | FR-040～FR-043、LF-007 |
| `dates.custodyFrom`、`custodyFromPlain`、`earliestTransferDate`、`earliestTransferDatePlain` | 改变 | 按 `rules`（今天的口径）计算；`*Plain` 新口径为约定取回日 +6 / +36 | FR-042、A-3 |
| `upcomingRules` | 新增 | 今天早于 2027-03-01、且状态为在养/待取/代管（未出园、未续寄、未转待处置、未作废）时为 `RuleView`（新口径）`& { custodyFrom, earliestTransferDate }`（按新口径、含暂停推后）；其他情况 `null` | FR-062 第 3 项、A-2、AC-101 |
| `potRules` | 新增 | `RuleView & { basis: "settlement" \| "today" }`：本单有自己的结算（`checkOut` 不为 `null`）时取 `settlement.rules`（上线前的快照即原口径），`basis: "settlement"`；否则 `ruleFor(今天)`，`basis: "today"` | FR-061、AC6 细化、AC8 细化 |
| `pots[].large`、`multiplier`、`dailyBase`、`dailySurcharged` | 改变 | 按 `potRules` 计算 | FR-061 |
| `pots[].largeFromSwitch` | 新增 | 今天早于 2027-03-01、本单状态为在养/待取/代管/待处置、`potRules.basis === "today"`、按原口径不是大盆而按新口径是大盆（35～39.9 厘米）时为 `true`，否则 `false` | FR-062 第 2 项 |
| `settlement` | 改变 | 经 `settlementView`，带 4.2 节的 `rules` | FR-020～FR-023 |
| `noteFacts` | 改变 | `custodyFrom`、`custodyFromPlain`、`custodyShifted`、`custodyDay`、`custodyPauseNote`、`transferEligible` 按今天的口径 | FR-050 |

### 4.4 其他接口

- `GET /api/orders`：响应结构不变（FR-052，不加口径字段）；`items[].status`、`noteFacts`、`statusCounts` 按今天的口径（第 5 节）。
- `GET /api/me`：增加 `rules`（`RuleView`，今天的口径）与 `nextRules`（今天早于 2027-03-01 时为新口径的 `RuleView & { switchDate: "2027-03-01" }`，否则 `null`）。新建页用它们显示大盆提示（FR-060、FR-062 第 1 项、LF-006）。
- `GET /api/orders/{id}/checkout-preview`、`POST /api/orders/{id}/checkout`：结算按所填出园日的口径；响应中的结算带 `rules`（FR-010、FR-030、AC9）。出园日校验与出错不变（ER-1）。
- `GET /api/orders/{id}/void-preview`、`POST /api/orders/{id}/void`：原单结算按续寄日的口径，`basis.kind: "renewal_voided"`（FR-012、AC9）。
- `POST /api/orders/{id}/transfer`：条件按今天的口径（FR-043）；422 的 `shortfalls` 文字随之变化，结构不变。
- 只在测试环境开放的旧单造数入口 `POST /api/test-support/legacy-orders`（开放条件、令牌要求、403 与单号规则都不变）：请求体增加可选字段 `checkOut: { date }`，用来造“本次上线前已出园结算”的单子（AC6）。
  - 带了 `checkOut` 时：单子建好后在同一事务里写出园日、出园人（调用的账号）与结算快照；快照按**原口径**计算，并去掉 `rules` 字段，与本次上线前保存的快照格式相同。
  - 校验（400 `VALIDATION_FAILED`，与其他字段问题一并列出）：`checkOut 必须是对象`（`field: "checkOut"`）；`缺少 checkOut.date`、`checkOut.date 不是 YYYY-MM-DD 格式`（`field: "checkOut.date"`）；日期有效时再查 `出园日不能早于进园日`、`出园日不能晚于今天`、`上线前已结算的出园日必须早于 2027-03-01`。
  - 只建新行，不改任何已有数据；单号前缀规则、清理方式与现有旧单造数相同（第 7.3 节）。

## 5. 列表的状态判断（`src/server/repo.mjs`、`src/server/api.mjs`）

1. `listOrdersHandler` 用 `withSnapshot(pool, fn)`（新，`src/server/db.mjs`：`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY` … `COMMIT`）把下面几步放在同一个数据库快照里，避免两步之间有人新建或出园导致张数对不上。
2. `repo.findOpenOrders(db, { nursery, q })`：按与现在相同的苗圃、单号（含原单号）条件，取出 `voided_on`、`checked_out_on`、`renewed_to`、`transferred_on` 都为空的单子（`seq, id, check_in, pickup_date`）及其暂停（复用 `findPauses(db, ids)`）。
3. 在 `api.mjs` 中对每张用 `currentStatus(order, today)` 判断（只会得到在养、待取、代管），得到 `custodySeqs`、`awaitingSeqs`。
4. `repo.listOrders(db, filters, { custodySeqs, awaitingSeqs })`：状态表达式改为

   ```sql
   CASE WHEN o.voided_on IS NOT NULL THEN 'voided'
        WHEN o.checked_out_on IS NOT NULL OR o.renewed_to IS NOT NULL THEN 'closed'
        WHEN o.transferred_on IS NOT NULL THEN 'pending_disposal'
        WHEN o.seq = ANY($custody::bigint[]) THEN 'custody'
        WHEN o.seq = ANY($awaiting::bigint[]) THEN 'awaiting_pickup'
        ELSE 'boarding' END
   ```

   计数、筛选、排序、分页、`nurseries`、通知与暂停的读取都与现在相同（IM-8）。
5. 列表行的 `status` 与 `noteFacts` 仍由 `summaryView` 用同一个 `currentStatus` 算出，与 SQL 的结果来自同一函数（AC4）。

`orders.custody_from` 不再被读取；`refreshCustody` 照旧在暂停改动后写回，但显式用 `RULES.original` 计算（第 11 节 T-3）。

为免以后误读这个字段，实现时同步改写下面几处的说明，统一写明：“`custody_from` 只按原口径（约定取回日之后第 7 个非暂停养护日的下一天）计算，仅供回退到 003 之前的代码时列表使用；本版代码不读取它判断状态或日期，2027-03-01 以后它与页面显示的代管起始日可能不同，不要读取”：

- `src/server/repo.mjs` 文件头注释（现第 7 行“由领域函数算出后存进 custody_from”）与 `setCustodyFrom` 的注释；`rowToOrder` 中 `custodyFromStored` 一行注明“只供 refreshCustody 比较是否需要写回”；
- `src/server/api.mjs` 中 `refreshCustody` 的注释；
- `docs/api.md`：列表一节（现第 98 行“代管起始日取 `orders.custody_from`”）改为按领域函数判断；撤销暂停一节（现第 161 行“重算并写回代管起始日（`orders.custody_from`）”）补上上面的说明；`dates.custodyFrom` 的定义（现第 114 行“满 7 天”）改为按今天适用的口径（原口径 7 个、新口径 5 个养护日）。

系统现状 `.ai-delivery/system-current.md` 中“状态判断在领域函数与列表 SQL 两处保持一致”（代码约定一节）、“列表 SQL 用的代管起始日……写回 `orders.custody_from`”（状态一节）与 `orders` 表中 `custody_from` 的说明已不再成立；本步骤不改系统现状，交由交付后的系统现状更新步骤按代码改写，实现报告中提示这几处。

## 6. 页面改动（`public/`）

文字以规格为准，排版沿用已批准原型。日期显示仍用 `fd()`/`fmd()`（`Intl.DateTimeFormat`，`zh-CN`），不引入日期库。

| 位置 | 改动 | 依据 |
| --- | --- | --- |
| `app.js` | 新增 `ruleTag(rules)`：`<span class="ver {version}" aria-label="计费口径">{label}</span>`；`ruleBasisText(rules)`：`checkout` →“按出园日 {fd(date)} 判断”，`chain` →“按链尾出园日 {fd(date)} 判断，整条续寄链同一口径”，`renewal_voided` →“按续寄日 {fd(date)} 判断”；`preRelease` 时再接“；本次调整上线前已结算，金额不变” | FR-021、LF-001 |
| `settlement.js` | 明细顶部加一行（`class="ver-line"`）：“计费口径” + `ruleTag` + 判断依据（`aria-label="口径判断依据"`）。计费说明中的“盆径 40 厘米及以上按 1.5 倍”改为按 `st.rules.largePotCm`，并加“约定取回日后第 {custodyNthDay} 个养护日起代管”。出园预览、已出园详情、作废对话框原单预览、原单详情都经 `renderSettlement`，一处改动全部覆盖 | FR-020～FR-022、LF-001、LF-003 |
| `order.js` 基本信息 | “代管 {日期} 起”下方：没有暂停推后时注“约定取回日后第 {rules.custodyNthDay} 个养护日”，推后时沿用“原为 {custodyFromPlain}，因参展暂停推后 n 天”。`upcomingRules` 不为空时在本节末尾加提示（`role="note"`，`aria-label="新口径提前提示"`）：“2027年3月1日（含）以后出园时按新口径：代管从 {日期} 起，最早 {日期} 可转待处置；现在的状态与金额仍按原口径。” | FR-042、FR-062、LF-005、LF-007 |
| `order.js` 盆栽一节 | 每盆“大盆”列按 `pots[].large` 显示“大盆，按 1.5 倍”或“—”；`largeFromSwitch` 时在该格下方加“2027年3月1日（含）以后出园按大盆计”。表格下方注（`aria-label="盆栽口径说明"`）：`potRules.basis === "settlement"` 时“按这张单结算时的 {ruleTag} 显示：盆径 {N} 厘米及以上为大盆。”，否则“按今天适用的 {ruleTag} 显示：盆径 {N} 厘米及以上为大盆，日单价按 1.5 倍计。” | FR-061、FR-062、LF-004、LF-005 |
| `order.js` 结算一节（还没出园） | 加“登记出园时按出园日适用的口径结算：出园日在 2027年3月1日（含）以后按新口径，之前按原口径。”；已续寄、链尾还没出园的原单加“整条续寄链在最后一张单出园时合并结算，口径按链尾的出园日判断。” | LF-008 |
| `order.js` 转待处置一节 | 条件列表下方注“代管起始日按 {ruleTag}：约定取回日后第 {custodyNthDay} 个养护日。” | LF-007 |
| `order.js` 登记出园对话框 | 出园日输入框下说明“计费口径按所填的出园日判断：2027年3月1日（含）以后按新口径，之前按原口径。”；预览返回的 `rules.version` 与详情的 `rules.version` 不同时，在预览上方显示提醒（`role="status"`，`class="alert warn"`）：“所选出园日早于 2027 年 3 月 1 日，整单按原口径计算”，“确认出园”照常可用 | FR-030、FR-031、LF-002、AC-102 |
| `order.js` 作废对话框 | 原单结算预览经 `renderSettlement`，自动带口径与“按续寄日 {日期} 判断” | LF-003 |
| `new.js` | 盆栽表上方大盆说明（`aria-label="大盆说明"`）：“大盆按 {ME.rules 的 ruleTag}：盆径 N 厘米及以上（含 N 厘米整），日单价按 1.5 倍计。”，`ME.nextRules` 不为空时后接“2027年3月1日起改为 35 厘米及以上。”。每行盆径 ≥ `ME.rules.largePotCm` 时提示“大盆，日单价按 1.5 倍计”；否则 `ME.nextRules` 不为空且盆径 ≥ `nextRules.largePotCm` 时提示“2027年3月1日（含）以后出园按大盆计”。比较用十进制文字转数字即可（只用于提示，保存规则不变） | FR-060、FR-062、LF-005、LF-006 |
| `orders.js` | 不改（列表列、标签不变；数据已按口径） | FR-052、LF-009 |
| `app.css` | `.ver`、`.ver.original`、`.ver.new`、`.ver-line`、`.big-hint.pre`、`.alert.warn` | — |

FR-070 的惯例项（成功提示是否带口径名称、标注样式细节、提示排版）由实现自定，在实现报告中列为自定事项；不改变规则、金额与数据。

## 7. 可测性约定

沿用系统现状“可测性约定”的全部内容（控件角色与名称、测试时钟、造数与清理、测试身份、端到端运行方式），下面只写本次新增与改变的部分。

### 7.1 接口契约的位置

`docs/api.md`（第 4 节的字段、造数入口的 `checkOut` 字段在实现第 4 步写入）。

### 7.2 关键控件的无障碍角色与可见名称（新增）

| 页面 | 控件（角色或标签：名称） |
| --- | --- |
| 结算明细（4 种场合同一组件） | `aria-label="计费口径"` 的元素，文字为口径名称；`aria-label="口径判断依据"` 的元素，文字为 FR-021 的判断依据（上线前的结算带“本次调整上线前已结算，金额不变”） |
| 登记出园对话框 | 出园日说明文字；`role="status"` 的提醒“所选出园日早于 2027 年 3 月 1 日，整单按原口径计算”（只在口径与今天不同时出现）；按钮“确认出园” |
| 详情 · 基本信息 | `role="note"`、`aria-label="新口径提前提示"`（只在今天早于 3 月 1 日、单子在养/待取/代管时出现） |
| 详情 · 盆栽 | 表格“盆栽”（沿用）；表格下方 `aria-label="盆栽口径说明"`，其中含 `aria-label="计费口径"` 的口径标签 |
| 详情 · 转待处置 | 条件列表下方口径注，含 `aria-label="计费口径"` 的口径标签 |
| 新建寄养单 | `aria-label="大盆说明"` 的说明；每行提示文字（“大盆，日单价按 1.5 倍计”或“2027年3月1日（含）以后出园按大盆计”） |

一个页面上可能同时有几处“计费口径”标签，用例按所在区域（`getByRole('region', { name: '结算明细' })`、对话框等）限定后再取。

### 7.3 造数与清理

- 沿用：端到端用例经公开接口造数（`apiAs`/`seed`/`createOrder`/`createLegacyOrder`/`addNotices`），测试时钟指定“今天”，按本用例专用苗圃与旧单前缀清理（`tests/e2e/support/env.mjs`）。
- “今天”在 2027 年 3 月 1 日前后的状态、出园日早于或晚于 3 月 1 日的结算，都经测试时钟 `X-Test-Now` 造出，不需要新的入口。
- 新增：`createLegacySettledOrder(code, suffix, over, checkOutDate)`（`tests/e2e/support/env.mjs`）经只在测试环境开放的旧单造数入口（`POST /api/test-support/legacy-orders`，带 `checkOut: { date }`，第 4.4 节）造“本次上线前已出园结算”的单子。理由：上线前的快照没有口径记录，这个状态在新代码上线后无法经公开接口造出（AC6）。开放它所需的令牌沿用 `TEST_CLOCK_TOKEN`（依赖声明中已标 `testOnly`），不新增开关。单号以本用例旧单前缀开头，按现有方式清理。
- 集成测试另可直接写库造“上线前因续寄单作废已按续寄日结算”的快照（第 8.2 节）。

### 7.4 测试身份与核验账号

不变：`e2e-frontdesk`（前台，“核验前台”，`testIdentities` 的 `E2E_FRONTDESK_PASSWORD`）、`e2e-supervisor`（主管，“核验主管”，`E2E_SUPERVISOR_PASSWORD`），由 `testEnvironmentSetupCommands` 建立。本次验收涉及前台与主管两种身份（作废、转待处置要主管），不需要新账号。

### 7.5 公开观察点

| 观察点 | 从哪里读 | 取值 |
| --- | --- | --- |
| 今天适用的口径 | `GET /api/me` 的 `rules.version`；详情 `rules.version` | `original`（今天早于 2027-03-01）/ `new` |
| 生效前的下一版 | `GET /api/me` 的 `nextRules`；详情 `upcomingRules` | 新口径对象或 `null` |
| 一份结算用的口径与依据 | 出园预览、作废预览、详情的 `settlement.rules`：`version`、`basis.kind`、`basis.date`、`preRelease` | 见第 4.2 节 |
| 盆栽一节用的口径 | 详情 `potRules.version`、`potRules.basis`；`pots[].large`、`pots[].largeFromSwitch` | 见第 4.3 节 |
| 状态与关键日期 | 详情 `status`、`dates.*`、`custodyDay`；列表 `items[].status`、`statusCounts` | 现有取值 |
| 页面上 | 第 7.2 节的标签与文字 | — |

### 7.6 端到端用例怎么运行

沿用：`npx playwright test -c tests/e2e/playwright.config.mjs`（需要 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_CLOCK_TOKEN`、两个核验账号口令、`AIDH_DEP_DB_*`；全新检出时配置文件自举安装依赖）。本次新用例在 `tests/e2e/rules.spec.mjs`，标题以“003 ”开头，可用 `-g "003 "` 单独运行。每个用例用自己的苗圃代码与旧单前缀造数、结束时清理，互不依赖，可重复执行。

## 8. 怎么证明做对

### 8.1 新增的开发者测试（单元，`tests/unit/`）

`tests/unit/rulebook.test.mjs`：
- `ruleFor('2027-02-28')` 为原口径，`ruleFor('2027-03-01')`、`ruleFor('2027-12-31')` 为新口径；两版只有 `largePotCm`、`custodyAfterDays` 不同；`ruleView` 的 `custodyNthDay` 为 8 / 6；名称与 FR-003 逐字相同。

`tests/unit/rules-switch.test.mjs`（测试名带 AC 编号）：
- AC1：新口径 35、35.0、39.9、40 为大盆，34.9 不是；原口径 39.9 不是、40 是；`settle` 出园日 2027-03-01 起 35 厘米的盆 `multiplier` 为 `1.5`，2027-02-28 为 `1`。
- AC2：进园 2027-12-01、约定取回 2027-12-10、出园 2027-12-20、无暂停：12-10～12-15 待取原价、12-16～12-20 代管 5 天加价；同样日期的单按原口径（把 `ruleFor` 换成原口径调用 `custodyFrom`）从 12-18 起代管；有暂停 12-12～12-13 时代管起始日推后到 12-18（新口径）。
- AC7：约定取回 2027-02-20、出园 2027-03-05：2-26 起加价，37 厘米的盆整单按 1.5 倍；同一单出园日 2027-02-28 时按原口径（2-28 起加价、37 厘米不按大盆）。
- AC9：出园日 2027-02-27 → `rules.version: original`、`basis.kind: checkout`；2027-03-01 → `new`；续寄日 2027-02-20 的作废结算 → `original`、`renewal_voided`、`date: 2027-02-20`；链尾出园 2027-03-05、原单 2027-02-20 续寄 → `new`、`chain`（AC-103）。
- AC3 / AC-106：约定取回 2027-02-22：`currentStatus` 2-28 为待取、3-01 为代管；`custodyDayNumber(…, '2027-03-01')` 为 2。约定取回 2027-03-10：3-15 待取、3-16 代管；`earliestTransferDate(o, RULES.new)` 为 4-15（+36）；有暂停时按非暂停日推后。
- AC-107：`transferCheck` 今天为约定取回日 +35 天时不满足、说明“还差 1 天，最早 {+36}”，+36 天满足（通知条件满足时）；今天早于 3 月 1 日时为 +38。
- AC-105 / FR-044：已转待处置的单子 3 月 1 日后仍为待处置；出园日在 3 月后结算时代管从新口径起算、转入日起按待处置加价。
- 不变量：原口径下，现有 `billing.test.mjs` 的每个场景 `settle` 的结果除 `rules` 外与改动前逐字段相同（把改动前的输出写成期望值，IM-1、IM-2）。

### 8.2 新增的集成测试（`tests/integration/rules.test.mjs`，进程内启动服务、连接真实数据库）

- AC1、AC5：今天 2027-03-02，出园预览 `date=2027-03-01` 与登记出园：35 厘米的盆按 1.5 倍；`settlement.rules` 为 `new`/`checkout`/`2027-03-01`/`preRelease: false`；确认后详情中的结算与预览的金额、明细与 `rules` 相同（ER-3）。
- AC9、AC-102：同一天预览 `date=2027-02-27` 为 `original`，登记出园成功，详情 `settlement.rules.version: original`、`potRules.version: original`、`potRules.basis: settlement`（AC8 细化）。
- AC9（作废）：续寄日 2027-02-20 的续寄单在 2027-03-05 由主管作废：作废预览与作废后原单详情的结算 `rules` 都为 `original`/`renewal_voided`/`2027-02-20`，两者金额相同（ER-2）。
- AC-103：原单 2027-02-20 续寄、续寄单 2027-03-05 出园：`rules` 为 `new`/`chain`，原单段 37 厘米的盆按 1.5 倍、原单段代管按 +6。
- AC6、FR-022、AC-108：直接写库造两张“上线前”的单（普通出园与续寄单作废按续寄日结算各一张，快照为改动前格式、没有 `rules`）；今天分别为 2027-02-01 与 2027-03-10 读详情：`settlement` 除新增的 `rules` 外与写入的快照逐字段相同，`rules` 为 `original`、`preRelease: true`、`basis.kind` 分别为 `checkout` 与 `renewal_voided`；库里的快照没有被改写；`potRules.version: original`。经造数入口 `checkOut` 造的单子得到同样结果。
- AC3、AC4、FR-045：同一批单子（无暂停、有暂停、3 月 1 日前登记过又撤销暂停、已转待处置、已作废、已出园、续寄）在今天 2027-02-28、2027-03-01、2027-03-16 分别取列表：每种 `status` 筛出的集合等于对每张单 `GET` 详情得到该状态的集合；`statusCounts` 等于各状态筛出的张数（翻页累加）；`noteFacts` 与详情一致。
- AC-105：2027-02-25 转为待处置的单子，3 月 1 日后在 `status=pending_disposal` 下筛得到。
- AC7、AC8、AC-101：今天 2027-02-26：`/api/me` 的 `rules: original`、`nextRules` 为新口径；37 厘米的未出园单详情 `pots[].large: false`、`largeFromSwitch: true`、`upcomingRules.custodyFrom` 为约定取回日 +6（含暂停推后）、`earliestTransferDate` 为 +36；状态、`dates` 与金额与按原口径一致；同一单在今天 2027-03-01 时 `dates.custodyFrom` 等于前一天的 `upcomingRules.custodyFrom`；`upcomingRules` 为 `null`、`largeFromSwitch: false`、`large: true`。
- 造数入口：`checkOut` 的每条校验消息；不带令牌 403；出园日 ≥ 2027-03-01 时 400。

### 8.3 端到端用例（`tests/e2e/rules.spec.mjs`，Playwright，经页面操作）

| 用例（标题前缀） | 做什么 |
| --- | --- |
| `003 AC1` | 今天 2027-03-02，35 厘米与 34.9 厘米两盆的单登记出园（出园日 3-01）：预览与保存后的“每盆小计”倍率列分别为“大盆 ×1.5”“—”，口径标签为新口径 |
| `003 AC2` | 约定取回 2027-12-10、12-20 出园：明细中 12月16日至12月20日一行“加价 ×2”、5 天；有暂停的单代管行起始日推后 |
| `003 AC3` | 今天 2027-03-16 的列表与详情：约定取回 3-10 的单为“代管”，说明“代管第 1 天”；详情“代管 2027年3月16日 起”，注“约定取回日后第 6 个养护日”，最早可转待处置 2027年4月15日 |
| `003 AC4` | 今天 2027-03-01，点“代管”“待处置”标签：每行状态与标签一致、包含按新口径刚转为代管的单（AC-106 的单）、“共 N 张”等于标签上的张数 |
| `003 AC5` | 普通出园、续寄链合并、作废对话框原单预览与作废后原单详情 4 处都有“计费口径”标签与 FR-021 的判断依据 |
| `003 AC6` | 用 `createLegacySettledOrder` 造上线前已结算的单，今天 2027-03-10 打开：合计、每盆小计与按原口径手算一致，标原口径，判断依据带“本次调整上线前已结算，金额不变”；盆栽一节按原口径注明 |
| `003 AC7` | 今天 2027-02-26：未出园单的状态、出园预览金额按原口径；约定取回 2-20、3-05 出园时 2月26日起加价 |
| `003 AC8` | 新建页：今天 2027-02-26 输入 37 显示“2027年3月1日（含）以后出园按大盆计”、40 显示“大盆，日单价按 1.5 倍计”，大盆说明带“2027年3月1日起改为 35 厘米及以上。”；今天 2027-03-01 输入 35 提示大盆；详情盆栽一节同样 |
| `003 AC9` | 今天 2027-03-02：出园日填 2-27 时预览上方出现提醒、“确认出园”可用、保存后标原口径“按出园日 2027年2月27日 判断”；填 3-01 时没有提醒、标新口径；续寄日 2-20 的续寄单 3-05 作废，预览与原单详情都标原口径、“按续寄日 2027年2月20日 判断” |
| `003 AC-101` | 今天 2027-02-26，未出园单详情“新口径提前提示”的日期与今天改到 3 月 1 日后该单显示的代管起始日、最早可转待处置日相同 |
| `003 AC-103` | 原单 2-20 续寄、链尾 3-05 出园：标新口径、“按链尾出园日 2027年3月5日 判断，整条续寄链同一口径”，原单段 37 厘米按大盆 |
| `003 AC-105`、`003 AC-107` | 2 月转待处置的单 3 月后仍在“待处置”标签下；主管对约定取回 3-01 的代管单 4-05 转入被拒并显示最早 2027年4月6日，4-06 转入成功 |
| `003 AC-104` | 页面上没有选择口径的控件（详情、新建、列表、登记出园对话框中找不到口径的下拉框、单选或开关） |

### 8.4 只能由开发者测试证明的验收标准（核验时记为测试缺口 `test-gap`）

| 内容 | 为什么页面与公开接口验证不了 | 由哪个测试证明 |
| --- | --- | --- |
| AC6 中“因续寄单作废已按续寄日结算”的上线前单子 | 造数入口只造普通出园的上线前结算（第 7.3 节），续寄链作废的上线前快照只能直接写库造 | `tests/integration/rules.test.mjs` AC6 |
| AC6 中“与上线前完全相同”的逐字段对比 | 核验看不到上线前的数据，只能看到造出的上线前格式快照的显示 | 同上（写入的快照与读出逐字段比较） |
| AC-104 中“真实日期到 3 月 1 日自动生效” | 核验只能用测试时钟模拟日期 | `tests/unit/rulebook.test.mjs`；“今天”取法沿用现有 `clock.mjs` |

### 8.5 开发者命令（写在 `runtime/deployment.json`，沿用 002）

| 类别 | 命令 | 全量运行一次的大致用时 |
| --- | --- | --- |
| `developerSetupCommands` | `npm ci --no-audit --no-fund` | 约 30 秒 |
| `staticAnalysis` | `git ls-files -z '*.mjs' '*.js' \| xargs -0 -r -n1 node --check` | 约 5 秒 |
| `build` | `node --input-type=module -e "await import('./src/server/app.mjs')"` | 约 2 秒 |
| `developerTests` | `node --test tests/orders.test.mjs tests/unit/` | 约 5 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests/integration/` | 约 1 分钟 |
| `functionalTests` | `npm ci --no-audit --no-fund && npx playwright test -c tests/e2e/playwright.config.mjs` | 约 2～3 分钟（含安装，4 个 worker） |

## 9. 要修改的已有测试

只做下面列出的修改；测试名（含冒烟集引用的标题，如“002 AC-4”“AC14”“AC10”“002 AC-9”）一律不改。

| 文件 | 改什么 | 理由 |
| --- | --- | --- |
| `tests/unit/status.test.mjs` | ① `custodyFrom`、`plainCustodyFrom`、`earliestTransferDate`、`plainEarliestTransferDate` 的调用补上 `RULES.original`；`dayStatus` 补上 `custodyStart`。② 用 `paused()`（进园 2027-02-01、约定取回 2027-03-01）的 002 用例，把用例内所有 2027 年日期改为 2026 年同月同日（2026、2027 都不是闰年，2～5 月天数相同，期望的日期差不变） | ① 签名改为必须传口径（第 3.2 节）。② 这些用例的“今天”在 2027 年 3 月以后，按本次规则会改用新口径；它们要验证的是暂停对原口径的影响，提前一年后仍然验证原内容。新口径下的暂停情形由新用例覆盖 |
| `tests/unit/billing.test.mjs` | 出园日在 2027-03-01 及以后的 3 个 002 用例（“AC7 暂停与代管、待处置重叠…”“FR-025 暂停跨越在养与待取…”“AC8 续寄链两段各有暂停…”）把用例内所有 2027 年日期改为 2026 年同月同日；其余用例不改 | 同上：出园日跨过分界后会按新口径结算，原期望是原口径的结果 |
| `tests/integration/db.test.mjs` | “列表用的 SQL 状态与领域函数 currentStatus 逐一一致”与“R-1 含暂停与作废时，列表用的 SQL 状态与领域函数一致”两个用例：`STATUS_SQL` 已改为带 `seq` 列表参数的 `statusSql`，改为对 `repo.listOrders` 的结果与 `currentStatus` 逐张比较（今天取 2026-12、2027-02-28、2027-03-01 等多个日期）；“custody_from 按领域函数写入”的断言改为按 `RULES.original` 计算 | 被测的 SQL 形式变了（第 5 节）；保留“SQL 与领域函数一致”这一不变量 |
| `tests/integration/pauses.test.mjs` | `FEB` 常量（2027-02-01 / 2027-03-01）及使用它的用例中所有 2027 年日期改为 2026 年同月同日（含期望的日期与“2027 年已暂停 2 次”之类的年份文字）；用 `orderBody()` 默认日期（2026 年 12 月起）的用例不改 | 这些用例的“今天”或出园日在 2027 年 3 月以后，原期望是原口径的结果 |
| `tests/e2e/pause.spec.mjs` | 同上：`FEB` 常量及使用它的用例（含 002 AC-1～AC-6、AC-8、AC-103）中所有 2027 年日期与对应的页面文字（如“2027年3月13日”）改为 2026 年 | 同上。“002 AC-4”（冒烟 SMK-004）只改日期，标题与断言内容不变 |
| `tests/e2e/support/env.mjs` | 新增 `createLegacySettledOrder`（第 7.3 节），其余不改 | 端到端造上线前已结算的单子 |

`tests/unit/transfer.test.mjs`、`tests/integration/operations.test.mjs` 与其他端到端文件的日期都早于 2027-03-01（或只读取已保存的结算），预计不需要改；实现中若发现还有用例因分界改变结果，不改它们的期望，按 replan 处理。

## 10. 依赖与部署声明

- **依赖声明** `docs/dependencies.json`：外部依赖仍只有 `db`（PostgreSQL，推荐 `container`，探测脚本 `scripts/probe-db.sh`），本次不新增依赖、不改接入字段与约束。只修订顶层 `secrets` 中 `TEST_CLOCK_TOKEN` 的说明，写明同一令牌开放的旧单造数入口现在也能造“本次上线前已出园结算”的单子（仍标 `testOnly`，只在 `test` 环境提供）。`ACCOUNTS`、`NURSERY_TIME_ZONE` 不变。本步骤已修改该文件。
- **部署声明** `docs/deployment.json`：不变（服务 `web`、端口 8080、`/healthz`、`testEnvironmentSetupCommands`、`testIdentities` 的两个核验账号口令、`operations.errorLogRules` 中 `level` 为 `error` 的规则）。本次不新增会写 `error` 日志的路径：缺少口径（第 3.2 节）是编程错误，会经现有 500 处理记一条 `level: error` 日志，已被现有规则覆盖。
- 不新增环境变量、不新增配置项（口径分界写死在代码中，第 11 节 T-1）。
- 开发者命令：`.ai-delivery/features/003-v1/runtime/deployment.json`（第 8.5 节），本步骤已写出。

## 11. 自行决定的技术做法与理由

| 编号 | 做法 | 理由 |
| --- | --- | --- |
| T-1 | 分界日与两版口径写成代码常量，不做环境变量或配置 | 意图不做第 3 条：配置上也不提供选择口径的开关；公司口径变化时再改代码更可审 |
| T-2 | 领域函数的口径参数必填、没有缺省值 | 防止某个调用处静默沿用旧口径（例如列表、转待处置与详情不一致） |
| T-3 | 不加迁移；`custody_from` 保留并继续按原口径写回，但本版不再读取 | 列表改为领域函数判断后不需要按口径存日期；继续写回保证回退到上一版代码时列表仍正确（第 13 节）；代码与接口说明中注明只按原口径、仅供回退、不要读取（第 5 节末） |
| T-4 | 列表先用领域函数判断“进行中”单子，再把 `seq` 列表交给 SQL 筛选分页，放在一个只读的可重复读事务里 | 两版口径下代管起始日不同，SQL 里重写“第 N 个非暂停日”既难读又要与 JS 保持两份一致；进行中的单子数量受苗圃容量限制（前台 5～6 人的规模），一次读出代价小；同一快照保证张数与列表一致（AC4） |
| T-5 | 口径随快照保存为 `rules: { version, basis }`，名称等由接口按版本补全 | 名称是显示用的，不必冗余存储；版本与判断日是结算事实，必须随快照保存（BR-1） |
| T-6 | 上线前快照的识别方式是“快照里没有 `rules` 字段” | 本次上线前的所有快照都由旧代码写出，必然没有这个字段；不需要记录上线时刻或改写旧数据（BR-2、BR-3） |
| T-7 | 新建页的大盆提示由 `/api/me` 提供今天的口径与下一版口径，页面只比较盆径 | 页面不自己判断日期分界，“今天”与口径都以服务端为准（现有约定 `public/app.js:2`） |
| T-8 | 扩展已有的旧单造数入口（可选 `checkOut`）而不是新增端点 | 系统现状已有只在测试环境开放、需要令牌的造数入口；“上线前已结算”是新代码上线后无法经公开接口产生的状态 |

## 12. 待验证假设与后备做法

| 编号 | 假设 | 怎么验证 | 验证失败时的后备做法 |
| --- | --- | --- | --- |
| H-1 | `pg` 把 JS 字符串数组作为 `bigint[]` 参数传入，`o.seq = ANY($n::bigint[])` 可用；数组为空时条件为假 | 第 2 步的 `db.test.mjs` 改写用例（本会话没有可用的数据库，未做实验） | 改为 `text[]` 并比较 `o.seq::text` |
| H-2 | 现有连接池的事务里可以执行 `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY` | 同上 | 用普通 `BEGIN` + `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY` |
| H-3 | 进行中的单子在正式环境中是几百张的量级，每次列表请求读出它们及其暂停在 100 毫秒以内 | 集成测试中造 2000 张进行中单子测一次列表耗时（只记录，不作为断言） | 先按 `pickup_date` 在 SQL 中排除约定取回日晚于今天的单子（它们只能是在养），只对其余单子用领域函数判断 |

## 13. 回退方式

- 本次只改代码与依赖声明中的一段说明文字：没有数据库迁移、没有新的外部资源、不发通知。
- **撤回步骤**：
  1. 回退前在正式库执行三条只读查询并留存结果（供第 4 步核对，结果只含单号、序号、日期与时刻，不含客户内容）：
     - A：还没结算的单子——`SELECT id FROM orders WHERE settlement IS NULL AND voided_on IS NULL`；
     - B：新口径期间转入待处置的单子——`SELECT id, pickup_date, transferred_on FROM orders WHERE transferred_on >= '2027-03-01'`（回退发生在 2027-03-01 以前时为空，可跳过）；
     - C：寄养单表当前最大序号与查询时刻——`SELECT max(seq) AS max_seq, now() AS taken_at FROM orders`。回退期间新登记的寄养单（含回退期间办理续寄生成的续寄单）序号都大于 `max_seq`（`seq` 为 `GENERATED ALWAYS AS IDENTITY`，只增不复用，`migrations/001_init.sql:22`）。
  2. 回退本次合并提交并重新部署。
  3. 回退期间记下开始与结束时刻（精确到分钟，带时区），告知产品负责人回退期间系统按原口径判断状态与结算。
  4. 重新上线本次改动前，按下面“需要人工核对的范围”逐项核对，结论交产品负责人。
- **撤回后留下的数据与影响**：
  1. 本次上线后保存的结算快照多一个 `rules` 字段，旧代码不读它，金额与明细照常显示（不显示口径标注）；按新口径保存的结算金额保留新口径的结果，不会被重算。
  2. **旧代码的计费说明与新口径快照不符**：回退后旧代码的结算明细说明仍写“盆径 40 厘米及以上按 1.5 倍”（`public/settlement.js:70`），而新口径快照中盆径 35～39.9 厘米的盆按大盆、×1.5 计，逐盆一列显示“大盆 ×1.5”；代管从约定取回日之后第 6 个养护日起加价，与旧说明也不一致。只影响显示，金额以快照为准；重新上线后恢复按口径显示。
  3. **新口径期间转入的待处置单不会退回**：新口径上线期间（且“今天”在 2027-03-01 及以后），没有暂停的单子最早在约定取回日 + 36 天即可被主管转为待处置；按原口径要到 + 38 天（有暂停时两者同样相应推后）。在这两天差内转入的单子，回退后仍是待处置（现有规则：转入后不能退回，系统现状业务规则 35），而旧代码详情页显示的“最早可转待处置日”按原口径计算，会晚于转入日。系统不自动处理。
  4. **回退期间的结算快照没有口径字段**：回退期间由旧代码保存的结算快照（登记出园、续寄链合并、续寄单作废给原单结算）都按原口径计算、没有 `rules` 字段。重新上线后，本版把没有 `rules` 的快照一律视为“本次上线前已结算”（T-6），显示“原口径”与“本次调整上线前已结算，金额不变”。回退发生在 2027-03-01 以后时：判断日（出园日 / 链尾出园日 / 续寄日）在 2027-03-01 及以后的这些单子本应按新口径结算，“原口径”标注如实反映了实际算法，但“上线前已结算”的说明与事实不符，金额也与公司规定不符。按 BR-3 本版不改写已保存的快照。
  5. `orders.custody_from` 在本版中一直按原口径写回，旧代码的列表照常正确。
- **需要人工核对的范围（重新上线前）**：
  - 第 4 项：回退期间结算的单子是下面两部分的并集，都要求重新上线前已有结算快照（`settlement IS NOT NULL`）且快照里没有 `rules` 字段（`NOT (settlement ? 'rules')`）：
    1. 回退前清单 A 中的单子（回退前已登记、还没结算）；
    2. 回退期间新登记的单子：`seq` 大于清单 C 的 `max_seq`。这部分包括回退期间办理续寄生成的续寄单——续寄链合并结算的快照存在链尾这张单上，链尾若是回退期间生成的，只有这一条能找到它；也包括回退期间登记、又补登了更早出园日的单子（这一条不看出园日，不会漏）。
    
    合起来的查询（在重新上线前、回退代码仍在运行时执行，`:ids_a` 为清单 A，`:max_seq` 为清单 C 的值）：`SELECT id, seq, created_at, checked_out_on, renewed_on FROM orders WHERE settlement IS NOT NULL AND NOT (settlement ? 'rules') AND (id = ANY(:ids_a) OR seq > :max_seq)`。
    
    后备做法：没有留存清单 C 时，第 2 部分改用 `created_at >= 回退开始时刻`（第 3 步记下的时刻，`created_at` 是登记时写入的时刻，`migrations/001_init.sql:28`，不随补登出园日改变）。没有留存清单 A 时，第 1 部分退而取 `checked_out_on` 不早于回退开始日、快照没有 `rules` 的单子，这样会漏掉回退前已登记、回退期间补登更早出园日的单子，需对照回退期间前台办理出园的记录补齐。
    
    其中判断日 `checked_out_on` 在 2027-03-01 及以后的（普通出园为登记的出园日，续寄链为链尾的出园日，续寄单作废给原单结算的为续寄日——这种情况原单的 `checked_out_on` 就是续寄日，系统现状 `checkOut.reason = "renewal_voided"`），逐张列出单号、判断日与整单合计，交产品负责人决定是否线下补收或说明；这些单子重新上线后会显示“本次调整上线前已结算”，核对结论需告知前台。
  - 第 3 项：清单 B 中每张单，在回退后的详情页对照“最早可转待处置日”，转入日早于它的列出，交产品负责人决定是否线下处理（系统不能退回待处置）。
  - 第 2 项：只影响显示，不需核对数据；回退期间前台查看新口径快照时以金额为准，需事先告知前台。
- **撤不回的**：已经按新口径结算并按整单合计线下收取的金额，系统撤回不了（系统不收款，钱已线下结清），只能人工处理；新口径期间转入待处置的单子系统撤回不了（见上面第 3 项）。

## 14. 风险

| 编号 | 风险 | 应对 |
| --- | --- | --- |
| K-1 | 回归：改了领域函数签名，漏改的调用处会在运行时抛错 | 参数必填 + 抛错（T-2）；全部现有单元、集成、端到端测试保留并通过；原口径下结算逐字段不变的断言（第 8.1 节） |
| K-2 | 修改 002 的已有测试（日期提前一年）可能掩盖原本要验证的内容 | 只做年份平移，断言内容不变；新口径下的暂停情形另有新用例覆盖（第 9 节） |
| K-3 | 列表一次读出全部进行中的单子 | 规模小；后备做法见 H-3 |
| K-4 | 2027 年 3 月 1 日当天的切换依赖服务器取“今天”的时区配置 | 沿用现有 `AIDH_CONFIG_NURSERY_TIME_ZONE`（依赖声明中 `requiredInProduction: true`），不新增逻辑 |

规格本身的问题：没有发现与意图矛盾、缺少必须规则或做不到的条目。说明一处规格与原型的细微差别，按规格做：原型对已续寄、已作废的单子也显示 35～39.9 厘米的提前提示；规格 FR-062 只对“还没出园的单子”显示，计划按规格只对在养、待取、代管、待处置的单子显示（第 4.3 节 `largeFromSwitch`）。

拆分建议：无。改动集中在两项口径与随之变化的显示，一个交付可以完成，按第 2 节 4 步逐步提交。

## 15. 验收标准与证明对照

| 验收标准 | 实现位置 | 单元 | 集成 | 端到端 |
| --- | --- | --- | --- | --- |
| AC1 | 3.1、3.3 | rules-switch AC1 | rules AC1 | 003 AC1 |
| AC2（含细化） | 3.2、3.3 | rules-switch AC2 | rules AC-103 | 003 AC2 |
| AC3（含细化）、AC-106 | 3.2、4.3、5、6 | rules-switch AC3 | rules AC3、AC4 | 003 AC3、003 AC4 |
| AC4（含细化） | 5 | — | rules AC3、AC4；db 改写用例 | 003 AC4 |
| AC5（含细化） | 3.3、4.2、6 | rules-switch AC9 | rules AC1、AC9 | 003 AC5 |
| AC6（含细化）、AC-108 | 4.2、4.3 | — | rules AC6 | 003 AC6（部分，见 8.4） |
| AC7 | 3.2、3.3 | rules-switch AC7 | rules AC7 | 003 AC7 |
| AC8（含细化）、AC-101 | 4.3、4.4、6 | — | rules AC7、AC8、AC-101 | 003 AC8、003 AC-101 |
| AC9、AC-102 | 3.3、4.2、6 | rules-switch AC9 | rules AC9 | 003 AC9 |
| AC-103 | 3.3 | rules-switch AC9 | rules AC-103 | 003 AC-103 |
| AC-104 | 3.1、6 | rulebook | — | 003 AC-104 |
| AC-105 | 3.2 | rules-switch AC-105 | rules AC-105 | 003 AC-105 |
| AC-107 | 3.4 | rules-switch AC-107 | — | 003 AC-107 |
| IM-1～IM-10（不破坏） | — | 现有单元测试 | 现有集成测试 | 现有端到端与冒烟集 |

## 16. 计划审查意见的处理（第 2 版）

| 意见 | 处理 |
| --- | --- |
| 回退方式漏写两种回退后留下的情况与旧代码计费说明的不符 | 接受。第 13 节“撤回后留下的数据与影响”补第 2～4 项（旧说明写 40 厘米、新口径期间转入的待处置单不退回、回退期间快照会被显示为“上线前已结算”），并新增回退前留存的两条只读查询与“需要人工核对的范围” |
| `custody_from` 只写不读，没有说明它只按原口径计算 | 接受。第 1 节、第 2 节、第 5 节末与 T-3 写明实现时在 `repo.mjs`、`api.mjs` 的注释和 `docs/api.md` 中注明“只按原口径计算、仅供回退，不要读取”，并提示系统现状更新步骤改写相关几处 |

## 17. 计划审查意见的处理（第 3 版）

| 意见 | 处理 |
| --- | --- |
| 回退后人工核对的范围漏掉回退期间新登记并已结算的单子（含回退期间续寄生成、作为链尾结算的续寄单）；按出园日的后备做法也找不到补登更早出园日的单子 | 接受。第 13 节撤回步骤第 1 步新增只读查询 C（回退前寄养单表的最大 `seq` 与查询时刻），第 3 步改为记下回退开始与结束时刻；“需要人工核对的范围”第 4 项改为清单 A 中的单子与 `seq` 大于 C 的单子的并集（都要求有快照且快照没有 `rules`），给出合起来的查询；没有留存 C 时用 `created_at` 不早于回退开始时刻作后备。只涉及回退时的人工核对，不影响验收标准与实现 |
