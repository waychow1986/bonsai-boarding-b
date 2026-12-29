# 编码计划：参展暂停、正式寄养单号、作废、转苗圃（002-v1）

依据：意图第 3 版（已确认）；历次计划审查意见与技术负责人的拆分决定（本版按第 16 节修订）；规格 `spec.md`（已接受，下称“规格”，条目编号 FR-/D-/E-/S-/A-/LF-/R- 沿用）；已批准原型 `prototype/`；产品负责人的决定 R1～R12；系统现状 `.ai-delivery/system-current.md`（下称“现状”）。

现状中已有的约定（分层、日期文字、精确十进制、事务内先锁后判、问题一次列全、单行 JSON 日志、`h()` 以文本构造页面、查询参数严格解析、测试命名）全部沿用，本计划不重写，只写本次改什么。

## 1. 总体做法

| 编号 | 做法 | 指回 |
| --- | --- | --- |
| M-1 | 参展暂停存为每张单的一组记录（新表 `pauses`、`pause_edits`）。“某天是否暂停”只看未撤销的记录。状态、代管起始日、代管养护日、最早可转待处置日、结算全部由 `src/domain/` 中同一组纯函数按“暂停日不计”计算 | FR-001～FR-028 |
| M-2 | 列表的状态在 SQL 中计算（现状），而代管起始日受暂停影响。因此把领域函数算出的代管起始日存进 `orders.custody_from`，每次登记、修改、撤销暂停时在同一事务里重算。SQL 用 `COALESCE(o.custody_from, o.pickup_date + 8)` | FR-021、FR-022、FR-044；R-1 |
| M-3 | 正式单号由服务端在保存的事务里分配：计数表 `id_serials` 按前缀（`JY`+两位年份+苗圃代码）记已用的最大流水号，用 `INSERT … ON CONFLICT DO UPDATE … RETURNING` 取号并锁住计数行，直到提交。取到的号如果与任何现有单号或原单号相同，就跳过取下一个 | FR-030～FR-036；A-2 |
| M-4 | 单号仍是 `orders.id`（主键，也是页面地址）。转苗圃换号时直接改主键，引用它的外键改为 `ON UPDATE CASCADE`。修改操作改为按不变的 `seq` 加行锁，避免并发换号时锁不到 | FR-052～FR-058；E-3 |
| M-5 | 转苗圃记录存在 `order_moves`，原单号就是其中 `old_id <> new_id` 的那些行。按单号查找、按单号打开详情时，当前单号和原单号都认 | FR-056、FR-057 |
| M-6 | 作废信息存在 `orders` 的三个新列中。新增状态 `voided`，判断时排在最前 | FR-040～FR-045；D-4 |
| M-7 | 续寄单作废时，在同一事务里锁住原单，按续寄日给原单生成结算并保存（出园日为续寄日，办理人为作废的主管），用的是现有出园的列 | FR-046；D-2 |
| M-8 | “旧单”以 `orders.formal_id = false` 判断：迁移前的行一律为 false，上线后新建、续寄的单为 true | FR-037、FR-054；A-3 |

## 2. 改哪些文件与顺序

实现按下列步骤进行，每步完成后在本地按验收标准提交一次（`git commit`）。步骤间的依赖：1 → 2 → 3；4 依赖 1；5 依赖 2、4；6 依赖 4；7 贯穿各步。

| 步 | 文件 | 改什么 | 指回 |
| --- | --- | --- | --- |
| 1 | `migrations/002_pause_number_void_move.sql`（新） | 见第 3 节 | D-1～D-4 |
| 1 | `src/server/repo.mjs` | `STATUS_SQL` 加 `voided` 并改用 `custody_from`；`findOrder` 接受当前单号或原单号，按 `seq` 加锁，返回的对象带 `seq`、`formalId`、`custodyFromStored`、作废信息、`pauses`（含修改与撤销记录）、`moves`；新增暂停、作废、转苗圃、取号的 SQL（第 3.3 节） | M-2、M-4、M-5 |
| 1 | `tests/integration/db.test.mjs` | 迁移后旧数据不变；外键级联改号；`STATUS_SQL` 与 `currentStatus` 一致（含暂停与作废）；约束 | AC10、R-1 |
| 2 | `src/domain/pauses.mjs`（新） | 暂停的规矩与日期推算（第 4.1 节） | FR-003～FR-015、FR-022、FR-023 |
| 2 | `src/domain/status.mjs` | 加 `voided`/“已作废”；`custodyFrom`、`earliestTransferDate`、`custodyDayNumber`、`dayStatus`、`currentStatus` 改为扣除暂停日（第 4.2 节） | FR-021～FR-023；D-4 |
| 2 | `src/domain/billing.mjs` | 暂停日不计养护日、不收费、不加价；明细行和段落带暂停信息；保底按扣除后的天数（第 4.3 节） | FR-020、FR-024～FR-027 |
| 2 | `src/domain/transfer.mjs` | 代管养护日、最早可转日按扣除暂停日计算；有推后时在说明后加推后说明，没有暂停时文字不变 | FR-023；R-3 |
| 2 | `src/domain/rules.mjs` | 新操作名与允许状态；已作废的消息；出园日、续寄日与暂停的规则；`allowedActions` 扩展（第 4.4 节） | FR-002、FR-015、FR-041、FR-043、FR-050 |
| 2 | `tests/unit/pauses.test.mjs`（新）、`status.test.mjs`、`billing.test.mjs`、`transfer.test.mjs`、`rules.test.mjs` | 第 8 节所列用例 | AC2～AC8 |
| 3 | `src/server/input.mjs` | `parsePause`、`parsePauseEnd`、`parseVoid`、`parseMove`、`parseLegacyOrder`；`parseNewOrder` 不再要求、也不使用 `id`；`parseRenewal` 去掉 `newId` | FR-033、FR-034；S-1 |
| 3 | `src/server/api.mjs`、`src/server/app.mjs` | 第 5 节的接口；路由支持第二个路径参数 `pauseId` | 第 5 节 |
| 3 | `public/pauses.js`（新）、`public/order.html`、`public/order.js`、`public/settlement.js`、`public/app.js`、`public/app.css` | 详情页“参展暂停”一节与三个对话框；结算明细中的暂停行；状态说明 | LF-005～LF-007、LF-010、LF-011 |
| 3 | `tests/integration/pauses.test.mjs`（新） | 暂停接口与计费的集成用例 | AC1～AC8、AC-102 |
| 4 | `src/server/api.mjs`、`src/server/repo.mjs` | 新建、续寄自动给号；测试环境专用的旧单造数入口 | AC9、AC10 |
| 4 | `public/new.js`、`public/order.js`（续寄对话框）、`public/orders.js`（保存后提示） | 单号只读显示前缀；续寄单号只读 | LF-001、LF-002、LF-014 |
| 4 | `tests/integration/numbers.test.mjs`（新） | 给号、跳号、并发不重号、流水号不回收 | AC9、AC10 |
| 5 | `src/server/api.mjs`、`public/order.js`、`public/orders.js`、`public/app.js`、`public/app.css` | 作废（含续寄单作废时为原单结算）、作废预览、列表“已作废”标签 | AC11～AC13、AC-101 |
| 5 | `tests/integration/void.test.mjs`（新） | 作废的权限、状态、计数、原单结算、日志不含原因 | AC11～AC13、AC-101、AC-106 |
| 6 | `src/server/api.mjs`、`public/order.js`、`public/orders.js` | 转苗圃、转苗圃预览、原单号查找与打开 | AC14、AC-104 |
| 6 | `tests/integration/moves.test.mjs`（新） | 换号、旧单不换号、多次转、按原单号查找与打开、续寄链显示新号 | AC14 |
| 7 | `tests/e2e/support/env.mjs` 与各 `*.spec.mjs`；新 `tests/e2e/pause.spec.mjs`、`number.spec.mjs`、`void.spec.mjs`、`move.spec.mjs` | 第 7.6 节 | 全部 AC |
| 7 | 已有测试的调整 | 第 9 节逐个说明 | — |
| 7 | `docs/api.md`、`README.md` | 接口说明与运行说明同步本计划第 5、7 节；旧单造数入口在 `docs/api.md` 中单独成节，标明“正式环境不存在，不属于产品接口”（第 7.3 节） | — |

`src/orders.mjs`（进程内存储的模块接口）不改：网页服务只用其中的 `orderProblems`，`parseNewOrder` 把它报出的 `id` 问题过滤掉（见第 11 节 T-3）。

## 3. 数据模型

### 3.1 迁移 `migrations/002_pause_number_void_move.sql`

沿用现有迁移执行方式（按文件序号、每个文件一个事务、咨询锁）。只新增列、表和约束，不改动任何已有行的取值（D-3、AC10）。

`orders` 新增列：

| 列 | 类型 | 约束 / 缺省 | 含义 |
| --- | --- | --- | --- |
| `formal_id` | `boolean` | `NOT NULL DEFAULT false` | true 表示正式单号（上线后系统给的号），false 表示旧单。迁移前的行取缺省值 false；新代码插入时一律显式写入 |
| `custody_from` | `date` | 可空 | 按未撤销暂停推后之后的代管起始日。空值表示没有推后，等于 `pickup_date + 8`。迁移不回填 |
| `voided_on` | `date` | 可空 | 作废日期（办理当天） |
| `voided_by` | `text` | `REFERENCES accounts (login)` | 作废的主管 |
| `void_reason` | `text` | 可空 | 作废原因：去掉首尾空白后保存，1～200 个字符（按 Unicode 码点计） |

`orders` 约束变化：

- 新增 `orders_void_complete`：`(voided_on IS NULL) = (voided_by IS NULL) AND (voided_on IS NULL) = (void_reason IS NULL)`。
- 新增 `orders_void_reason_length`：`void_reason IS NULL OR char_length(void_reason) BETWEEN 1 AND 200`。
- 新增 `orders_voided_not_closed`：`NOT (voided_on IS NOT NULL AND (checked_out_on IS NOT NULL OR renewed_to IS NOT NULL))`。
- 删除 `orders_not_both_closed`，改为 `orders_closed_once`：`checked_out_on IS NULL OR renewed_to IS NULL OR checked_out_on = renewed_on`。原因：续寄单作废时，原单保留续寄关系，同时按续寄日出园结算（FR-046，M-7）。
- 外键改为 `ON UPDATE CASCADE`（删除后按原有其他属性重建）：`pots_order_id_fkey`（保留 `ON DELETE CASCADE`）、`notices_order_id_fkey`（保留 `ON DELETE CASCADE`）、`orders_renewed_from_fkey`、`orders_renewed_to_fkey`（保留 `DEFERRABLE INITIALLY DEFERRED`）。
- 新增索引 `orders_voided_on_idx (voided_on)`。

新表：

```sql
CREATE TABLE pauses (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders (id) ON UPDATE CASCADE ON DELETE CASCADE,
  start_on date NOT NULL,            -- 开始日期（含）
  end_on date NOT NULL,              -- 回园日期（含），修改后为最新值
  created_on date NOT NULL,          -- 登记日期（苗圃所在地的今天）
  created_by text NOT NULL REFERENCES accounts (login),
  created_at timestamptz NOT NULL,
  cancelled_on date,
  cancelled_by text REFERENCES accounts (login),
  cancelled_at timestamptz,
  CONSTRAINT pauses_end_after_start CHECK (end_on > start_on),
  CONSTRAINT pauses_at_most_14_days CHECK (end_on - start_on <= 13),
  CONSTRAINT pauses_cancel_complete CHECK ((cancelled_on IS NULL) = (cancelled_by IS NULL) AND (cancelled_on IS NULL) = (cancelled_at IS NULL))
);
CREATE INDEX pauses_order_id_idx ON pauses (order_id);

CREATE TABLE pause_edits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pause_id bigint NOT NULL REFERENCES pauses (id) ON DELETE CASCADE,
  from_end date NOT NULL,            -- 修改前的回园日期
  to_end date NOT NULL,              -- 修改后的回园日期
  edited_on date NOT NULL,
  edited_by text NOT NULL REFERENCES accounts (login),
  edited_at timestamptz NOT NULL
);
CREATE INDEX pause_edits_pause_id_idx ON pause_edits (pause_id);

CREATE TABLE order_moves (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders (id) ON UPDATE CASCADE ON DELETE CASCADE,
  moved_on date NOT NULL,
  from_nursery text NOT NULL,
  to_nursery text NOT NULL,
  old_id text NOT NULL,              -- 转出时的单号
  new_id text NOT NULL,              -- 转入后的单号（旧单与 old_id 相同）；文字快照，之后再转时不随之改变
  moved_by text NOT NULL REFERENCES accounts (login),
  moved_at timestamptz NOT NULL,
  CONSTRAINT order_moves_other_nursery CHECK (from_nursery <> to_nursery)
);
CREATE INDEX order_moves_order_id_idx ON order_moves (order_id);
CREATE UNIQUE INDEX order_moves_former_id_key ON order_moves (old_id) WHERE old_id <> new_id;

CREATE TABLE id_serials (
  prefix text PRIMARY KEY,           -- 'JY' + 两位年份 + 苗圃代码，例如 JY26HQ
  last_serial integer NOT NULL       -- 该前缀已用的最大流水号（含作废、停用的号），只增不减
);
```

“原单号”= `order_moves` 中 `old_id <> new_id` 的 `old_id`，按 `id` 先后排列（FR-053）。

### 3.2 不变量（集成测试逐条验证）

- I-1：单号在全系统唯一，范围包括当前单号和所有原单号。`orders.id` 有主键，`order_moves_former_id_key` 保证原单号互不相同；分配新号时跳过与两者相同的号（M-3）。
- I-2：每张单的 `COALESCE(custody_from, pickup_date + 8)` 等于 `custodyFrom(该单, 未撤销暂停)`。登记、修改、撤销暂停的同一事务里写回 `custody_from`（没有推后时写 NULL）。
- I-3：同一张单未撤销的暂停日期互不重叠，同一年份（按开始日期）最多 2 条。由行锁加应用层检查保证（第 4.1 节）。
- I-4：`id_serials.last_serial` 只增不减。作废、转苗圃都不减少它（FR-032）。

### 3.3 `src/server/repo.mjs` 新增与改动的函数

| 函数 | 行为 |
| --- | --- |
| `STATUS_SQL` | `CASE WHEN o.voided_on IS NOT NULL THEN 'voided' WHEN …closed… WHEN …pending_disposal… WHEN $1::date >= COALESCE(o.custody_from, o.pickup_date + 8) THEN 'custody' …`，其余同现状 |
| `resolveSeq(db, idOrFormer)` | 先按 `orders.id` 找，再按原单号（`order_moves.old_id`，`old_id <> new_id`）找；返回 `{ seq, viaFormerId }`，找不到返回 null |
| `findOrder(db, idOrFormer, { forUpdate })` | 先 `resolveSeq`。`forUpdate` 时 `SELECT … WHERE seq = $1 FOR UPDATE`，再带上姓名读出。返回现有字段，另加 `seq`、`formalId`、`custodyFromStored`、`voidedOn`、`voidedByName`、`voidReason`、`openedByFormerId`、`pauses`（`findPauses`）、`moves`（`findMoves`） |
| `findPauses(db, orderId)` | 全部暂停，按 `start_on, id` 排序；每条带 `edits`（按 `id`）以及登记人、修改人、撤销人姓名 |
| `findMoves(db, orderId)` | 转苗圃记录按 `id` 排序，带办理人姓名 |
| `insertPause`、`updatePauseEnd`（同时插入 `pause_edits`）、`cancelPause`、`setCustodyFrom(db, seq, dateOrNull)` | 写入暂停并维护 I-2 |
| `allocateFormalId(db, nursery, orderedOn)` | M-3。前缀 = `'JY' + orderedOn.slice(2,4) + nursery`；循环执行 `INSERT INTO id_serials VALUES ($1, 1) ON CONFLICT (prefix) DO UPDATE SET last_serial = id_serials.last_serial + 1 RETURNING last_serial`。大于 9999 时抛出 `ID_SERIAL_EXHAUSTED`（事务回滚，计数不变）；号码 = 前缀 + 四位补零；与 `orders.id` 或原单号相同则继续循环 |
| `peekFormalId(db, nursery, orderedOn)` | 与上面相同，但只读：`last_serial + 1` 起跳过已用的号，不写入，供转苗圃预览 |
| `idTaken(db, id)` | `orders.id` 或原单号中是否已有该号（旧单造数入口用） |
| `insertOrder(db, value, by, now, { renewedFrom, formalId })` | 增加写入 `formal_id` |
| `setVoid(db, seq, date, by, reason)`、`moveOrder(db, seq, { newId, toNursery })`、`insertMove(...)` | 作废、转苗圃 |
| `listOrders` | `statusCounts` 增加 `voided`，`all` 含它。`q` 条件改为 `strpos(o.id, $3) > 0 OR EXISTS (SELECT 1 FROM order_moves m WHERE m.order_id = o.id AND m.old_id <> m.new_id AND strpos(m.old_id, $3) > 0)`。本页各单另带 `pauses`、`formerIds` |
| `listNurseries` | 不变（作废的单子的苗圃也算“已有苗圃”） |

## 4. 领域规则（`src/domain/`，纯函数）

单张单对象 `order` 在现有字段之外增加 `pauses: [{ id, start, end, cancelled: {…} | null, … }]`（字段缺省时按空数组处理），以及 `voidedOn`（缺省按 null，即未作废）。这样现有单元测试里不带这两个字段的 `order()` 夹具照常可用。“未撤销的暂停”简称 active。

### 4.1 `src/domain/pauses.mjs`（新）

| 函数 | 规则 |
| --- | --- |
| `activePauses(order)` | `pauses` 中 `cancelled` 为空的那些 |
| `pauseOn(order, day)` | 覆盖 `day` 的那条 active 暂停（`start <= day <= end`），没有时为 null |
| `pauseDays(p)` | `daysBetween(start, end) + 1` |
| `yearIndex(order, p)` | 同一开始年份的 active 暂停按开始日排序后的序号（1 或 2）；已撤销的为 null（FR-013、FR-004） |
| `pauseState(p, today)` | `cancelled` → `cancelled`；`today < start` → `upcoming`（未开始）；`today <= end` → `active`（暂停中）；否则 `returned`（已回园）（FR-013） |
| `pauseProblems(order, { start, end }, excludeId)` | 返回 `[{ field, message }]`，一次列全（FR-007）。`excludeId` 是修改时排除的本条暂停。规则见下表 |
| `pauseDateProblem(order, date, label)` | 出园日、续寄日与 active 暂停的关系（FR-015）；没有问题返回 null |
| `editableReason(order, p, today, status)` | 能修改、撤销时返回 null，否则返回原因（第 5.4 节 `PAUSE_LOCKED` 与状态冲突） |

`pauseProblems` 的规则与消息原文（日期显示用现有 `formatFull`，范围用与页面 `frange` 相同的写法：同年为“2027年3月3日至3月6日”，跨年两头都写年份。`src/domain/dates.mjs` 新增 `formatRange`）：

| 编号 | 条件 | `field` | 消息 | 指回 |
| --- | --- | --- | --- | --- |
| PP-1 | `start < order.checkIn` | `start` | `开始日期不能早于进园日（{进园日}）` | FR-005 |
| PP-2 | `end <= start` | `end` | `回园日期必须晚于开始日期` | FR-005 |
| PP-3 | `end > start` 且 `pauseDays > 14` | `end` | `从开始日到回园日共 {n} 天（首尾两天都算），单次暂停最多 14 天` | FR-003 |
| PP-4 | 排除 `excludeId` 后，与 `start` 同年份的 active 暂停已有 2 条 | `start` | `这张单 {yyyy} 年已暂停 2 次（{范围1}；{范围2}），同一自然年最多 2 次，按开始日期所在年份计` | FR-004 |
| PP-5 | `end > start`，并且排除 `excludeId` 后与某条 active 暂停有任一天重叠（`!(end < p.start || start > p.end)`） | `end` | `与已登记的暂停（{范围}）日期重叠` | FR-006、R7 |

与“今天”没有先后限制（R1）。恰好 14 天（`end = start + 13`）可以保存。

`pauseDateProblem`（`label` 为“出园日”或“续寄日”），按开始日先后检查 active 暂停，报第一个问题：

- `start <= date <= end`：`{label}落在参展暂停期间（{范围}），请先撤销这次暂停或修改回园日期`
- `date < start`：`{开始日期}起还有一次已登记的参展暂停，{label}不能早于它的开始日期；盆栽不再回园的，请先撤销这次暂停`

### 4.2 `src/domain/status.mjs`

- `STATUSES` 增加 `voided`，`STATUS_LABELS.voided = '已作废'`。
- `currentStatus`：先判 `order.voidedOn` → `voided`，其余顺序同现状；代管判断改用新的 `custodyFrom(order)`。
- `custodyFrom(order)`：从约定取回日的第二天起逐日数，不在 active 暂停中的日子数满 7 天后，下一天就是代管起始日（FR-022）。没有暂停时等于 `pickupDate + 8`。循环次数不超过 7 加上暂停总天数。
- `plainCustodyFrom(order)` = `pickupDate + 8`；`plainEarliestTransferDate(order)` = `pickupDate + 38`。显示“原来的日期”时用（LF-010、FR-028）。
- `custodyDayNumber(order, today)`：`today < custodyFrom` 时为 null，否则为 `custodyFrom` 到 `today`（含两端）中不在暂停期间的天数，可以是 0（代管起始日正好在暂停期间时）。
- `earliestTransferDate(order)`：从 `custodyFrom` 起第 31 个不在暂停期间的日子（FR-023）。
- `dayStatus(order, day)`：同现状，代管判断用新的 `custodyFrom`。暂停不改变某天的状态（FR-021）。

### 4.3 `src/domain/billing.mjs`

`settle(chain, checkOutDate)` 的输入同现状，链上每张单另带 `pauses`。改动：

- 逐日计算时，`pauseOn(order, day)` 不为空的日子不计养护日、不计金额、不加价（FR-020）。连续日子按“状态 + 所属暂停”分行。
- 行 `rows[]` 增加 `paused`（boolean）和 `pause`（`{ start, end }` 或 null）。`days` 是这一行的日历天数，暂停行的养护日为 0。暂停行 `surcharged: false`，`potAmounts` 各为 `"0"`（FR-025）。
- 段 `segments[]` 增加 `pauses`（本段计费区间内有交集的 active 暂停 `[{ start, end }]`）和 `pausedDays`。`careDays` 改为扣掉暂停日之后的养护日（FR-026）。
- 结算增加 `pausedDays`（全链合计）。`totalCareDays` 是扣掉暂停日之后的合计，保底按它判断（FR-024）。
- 每盆的 `baseDays` 和 `surchargedDays` 不含暂停日，取整规则不变。没有暂停时输出与现状逐字段相同，只多出值为 0 或空的新字段（R-2）。
- 已保存的旧结算快照不改写；页面读取时新字段缺失按 0 或空处理（D-3）。

### 4.4 `src/domain/rules.mjs`

- `ACTION_NAMES` 增加：`pause` 登记参展暂停、`pauseEdit` 修改参展暂停、`pauseCancel` 撤销参展暂停、`void` 作废、`move` 转苗圃。
- `ALLOWED` 增加：`pause` = 在养、待取、代管；`pauseEdit`、`pauseCancel`、`void`、`move` = 在养、待取、代管、待处置。现有四项不变，`voided` 不在任何一项中。
- `stateConflict`：`voided` 时为 `该单已作废，不能{操作}`，`closed` 同现状。`pause` 遇到 `pending_disposal` 时在末尾加 `（只受理在养、待取、代管的单子）`（FR-002）。
- `checkoutProblems(date, order, today)`：在现有三条之后加 `pauseDateProblem(order, date, '出园日')`（FR-015）。
- `renewalProblems`：`renewDate` 有值时加 `pauseDateProblem(order, renewDate, '续寄日')`（FR-015、AC-103）。
- `voidReasonProblems(text)`：去掉首尾空白后为空时 `请填写作废原因`；超过 200 个字符时 `作废原因最多 200 字，现在 {n} 字`（FR-042）。
- `allowedActions(order, today, role)` 增加：
  - `canPause`、`pauseDisabledReason`（`stateConflict('pause', …)`）；
  - `canVoid`，以及 `voidDisabledReason`：非主管为 `只有主管能作废`，状态不允许时为状态冲突消息；
  - `canMove`、`moveDisabledReason`。
  - `voided` 时所有 `can*` 都为 false。
  - 取值规则：`*DisabledReason` 在对应 `can*` 为 true 时为 `null`；`voidDisabledReason` 先判角色（非主管一律 `只有主管能作废`，与接口 403 先于其他判断一致），再判状态；`pauseDisabledReason`、`moveDisabledReason` 为 `stateConflict` 的消息。例：已结束的单子、前台 → `canPause: false, pauseDisabledReason: '该单已结束，不能登记参展暂停', canVoid: false, voidDisabledReason: '只有主管能作废', canMove: false, moveDisabledReason: '该单已结束，不能转苗圃'`。
  - `moveTargets` 不由 `allowedActions` 给出（它要读苗圃清单），由 `buildDetail` 在 `actions` 上补上，见第 5.5 节。

### 4.5 `src/domain/transfer.mjs`

`custodyDays` 条件改用 4.2 节扣除暂停日之后的函数。`earliestTransferDate(order)` 与 `plainEarliestTransferDate(order)` 不同时，在 `detail` 末尾加 `（参展暂停的日子不计，比不暂停时的 {原日期 M月D日} 推后 {n} 天）`。`facts` 的字段不变（不新增字段：页面需要的不暂停时的日期已由 `OrderDetail.dates.earliestTransferDatePlain` 给出，这样 `tests/unit/transfer.test.mjs:29` 对 `facts` 的整对象比对无需修改）。`CONDITION_TEXTS` 不变，没有暂停的单子说明文字与现状逐字相同（R-3）。

## 5. 接口契约

通用约定（JSON、登录要求、错误体、请求体上限、查询参数严格解析、修改操作在事务中加锁再判断）沿用现状，契约写在 `docs/api.md`（实现时同步更新）。新接口都要求已登录。路径中的 `{id}` 可以是当前单号，也可以是原单号：都解析到同一张单，修改操作锁这张单的 `seq`（M-4、FR-057）。`{pauseId}` 匹配 `^[1-9][0-9]{0,17}$`，不匹配时按现状返回 404 `NOT_FOUND`。

### 5.1 新增与改动的错误码

| HTTP | `code` | 何时 | 附加字段 |
| --- | --- | --- | --- |
| 403 | `FORBIDDEN_ROLE` | 非主管作废或请求作废预览，消息 `只有主管能作废`；先于其他判断（P-2、AC12） | — |
| 404 | `PAUSE_NOT_FOUND` | 暂停编号不属于这张单，消息 `找不到这次参展暂停` | — |
| 409 | `ORDER_STATE_CONFLICT` | 同现状；`status` 新增可能取值 `voided` | `status` |
| 409 | `PAUSE_LOCKED` | 已撤销：`这次暂停已撤销，不能再修改或撤销`；今天晚于回园日期：`回园日期（{日期}）已过，这次暂停不能再修改或撤销` | `reason`: `cancelled` / `returned` |
| 409 | `ID_SERIAL_EXHAUSTED` | 该苗圃该年份的流水号已到 9999，消息 `该苗圃 {yyyy} 年的单号已用完（最多 9999 张）` | — |
| 403 | `TEST_SEED_FORBIDDEN` | 旧单造数入口没带测试令牌（第 7.3 节） | — |

### 5.2 改动的已有接口

| 接口 | 改动 |
| --- | --- |
| `GET /api/orders` | `status` 允许值增加 `voided`，不合要求时 `reason` 为 `必须是 all、boarding、awaiting_pickup、custody、pending_disposal、closed、voided 之一`（FR-060、FR-061）。`q` 也匹配原单号（FR-057）。`statusCounts` 增加 `voided`，`all` 含它，其他各项不含（FR-044）。`OrderSummary` 增加的字段见 5.5 |
| `POST /api/orders` | 请求体 `{ nursery, orderedOn, checkIn, pickupDate, pots }`。带了 `id` 也不使用，不报错（A-4）。单号由 `allocateFormalId(nursery, orderedOn)` 给出。去掉“单号重复”和 `id` 的类型、缺少问题，其他校验与消息不变（R-5）。201 `OrderDetail`；可能出现 409 `ID_SERIAL_EXHAUSTED` |
| `GET /api/orders/{id}` | 用原单号打开时，`openedByFormerId` 为该原单号（FR-057）。`OrderDetail` 增加的字段见 5.5 |
| `POST /api/orders/{id}/notices` | `voided` → 409 `该单已作废，不能记录通知` |
| `GET /api/orders/{id}/checkout-preview` | 出园日违反 FR-015 时 400 `INVALID_QUERY`，`param: "date"`，`reason` 为 4.1 节的消息（FR-062）。`voided` → 409。结算按第 4.3 节计算 |
| `POST /api/orders/{id}/checkout` | 同上，规则问题以 400 `VALIDATION_FAILED`（`field: "date"`）返回 |
| `POST /api/orders/{id}/transfer`（转待处置） | `voided` → 409 `该单已作废，不能转待处置`；条件按扣除暂停日计算 |
| `POST /api/orders/{id}/renewals` | 请求体 `{ renewDate, pickupDate }`，带 `newId` 也不使用。续寄单号由 `allocateFormalId(原单苗圃, renewDate)` 给出（FR-034）。新增 `续寄日` 与暂停的问题（`field: "renewDate"`）。问题按续寄日、新的约定取回日的顺序列出。`voided` → 409。201 续寄单的 `OrderDetail` |

### 5.3 新接口：参展暂停

| 方法与路径 | 请求 | 成功 | 失败 |
| --- | --- | --- | --- |
| `POST /api/orders/{id}/pauses` | `{ start, end }`（`YYYY-MM-DD`） | 201 `OrderDetail` | 409 状态冲突（待处置、已结束、已作废，FR-002）；400 `VALIDATION_FAILED`：`缺少 开始日期`、`开始日期 不是 YYYY-MM-DD 格式`、`缺少 回园日期`、`回园日期 不是 YYYY-MM-DD 格式`，两项都有效时再查 PP-1～PP-5，一次列全 |
| `POST /api/orders/{id}/pauses/{pauseId}/end` | `{ end }` | 200 `OrderDetail` | 404 `PAUSE_NOT_FOUND`；409 状态冲突（已结束、已作废，FR-010；待处置可以改，A-1）；409 `PAUSE_LOCKED`；400：`缺少 新的回园日期`、格式问题、`新的回园日期与原来相同，没有改变`、PP-1～PP-5（`excludeId` 为本条，开始日期不变） |
| `POST /api/orders/{id}/pauses/{pauseId}/cancel` | `{}` | 200 `OrderDetail` | 404、409 同上 |

判断顺序：锁单 → 单子是否存在 → 状态 → 暂停是否存在 → `PAUSE_LOCKED` → 请求体 → 规则。成功后在同一事务里重算并写回 `custody_from`（I-2）。登记日期、修改日期、撤销日期都是“今天”；操作人为当前账号（不限于原登记人，R4）。

### 5.4 新接口：作废、转苗圃

| 方法与路径 | 请求 | 成功 | 失败 |
| --- | --- | --- | --- |
| `GET /api/orders/{id}/void-preview` | 无查询参数 | 200 `{ original: { id, renewedOn } \| null, settlement: Settlement \| null }`：本单是续寄单时，为原单按续寄日出园的结算（全链合并，FR-046），否则两项都为 null。不改数据 | 403（非主管）；409 状态冲突 |
| `POST /api/orders/{id}/void` | `{ reason }` | 200 本单的 `OrderDetail` | 403 `FORBIDDEN_ROLE`（先于一切判断）；409 状态冲突（已结束、已作废，FR-041）；400 `VALIDATION_FAILED`，`field: "reason"`：`请填写作废原因`、`作废原因 必须是文字`、`作废原因最多 200 字，现在 {n} 字` |
| `GET /api/orders/{id}/move-preview` | 查询参数 `nursery`（必填） | 200 `{ nursery, newId, idChanges }`：正式单号时 `newId` 为 `peekFormalId(转入苗圃, 下单日期)`，`idChanges: true`；旧单 `newId` 等于当前单号，`idChanges: false` | 400 `INVALID_QUERY`，`param: "nursery"`，`reason`：缺少 `缺少 转入苗圃`、空 `不能为空`、`不是系统里已有的苗圃代码`、`不能是当前苗圃`；重复出现或未识别参数同现状；409 状态冲突 |
| `POST /api/orders/{id}/moves` | `{ nursery }` | 200 转后的 `OrderDetail`（`id` 可能已变） | 409 状态冲突（已结束、已作废，FR-050、AC-104）；400 `VALIDATION_FAILED`，`field: "nursery"`：`缺少 转入苗圃`、`转入苗圃 必须是文字`、`转入苗圃不是系统里已有的苗圃代码`、`转入苗圃不能是当前苗圃`（S-1，不回显原值） |

作废的处理（`POST …/void`）：

1. 锁住本单，检查角色、状态和原因。
2. 如果本单是续寄单（`renewedFrom` 不为空），再锁住原单，用原单之前的整条链（含各单的 active 暂停）按 `original.renewedOn` 结算，写入原单的 `checked_out_on = renewed_on`、`checked_out_by = 当前主管`、`settlement`（M-7、D-2）。
3. 写入本单的 `voided_on = 今天`、`voided_by`、`void_reason = 去掉首尾空白后的原因`（FR-042）。

以上在同一事务里完成。重复提交的第二次按 `该单已作废，不能作废` 拒绝（E-3）。

转苗圃的处理（`POST …/moves`）：锁单，检查状态和转入苗圃（必须属于 `listNurseries` 且不同于当前苗圃）。正式单号时 `newId = allocateFormalId(转入苗圃, order.orderedOn)`，旧单 `newId = 当前单号`。然后 `UPDATE orders SET id = newId, nursery = 转入苗圃 WHERE seq = …`（外键级联更新盆栽、通知、暂停、转苗圃记录、续寄引用），再插入 `order_moves`。进园日、约定取回日、盆栽、通知、暂停、转待处置、续寄关系都不变（FR-055）。

### 5.5 视图字段（在现状字段之外增加）

`OrderSummary` 增加：

- `formerIds: string[]`。
- `matchedFormerId: string | null`：给了 `q` 且只因原单号匹配时为该原单号，用于 LF-004“按原单号找到”。
- `moved: boolean`：有转苗圃记录。
- `activePause: { start, end } | null`：未结束、未作废、今天在暂停期间时有值（LF-005）。
- `noteFacts` 增加 `custodyFromPlain`、`custodyShifted`（boolean）、`custodyPauseNote`（boolean：代管期间有暂停日不计，用于“（暂停日不计）”）、`voidedOn`、`voidedBy: { name } | null`；`custodyDay` 按扣除暂停日计算。

`OrderDetail` 增加：

- `formalId: boolean`（false 时页面标“旧单号”，LF-010）。
- `formerIds: string[]`、`openedByFormerId: string | null`。
- `moves: [{ date, from, to, oldId, newId, idChanged, by: { name } }]`。
- `void: { date, reason, by: { name } } | null`。
- `pauses: [{ id, start, end, days, state, yearIndex, createdOn, createdBy: { name }, edits: [{ fromEnd, toEnd, date, by: { name } }], cancelled: { date, by: { name } } | null, editable, lockedReason }]`。
- `activePause`（同上）。
- `dates` 增加 `custodyFromPlain`、`earliestTransferDatePlain`。
- `checkOut` 增加 `reason: "checkout" | "renewal_voided"`。后者表示原单在续寄单作废时按续寄日结算（判断条件：本单同时有续寄和出园）。
- `settledAt`：本单已续寄时，为链上本单之后第一张有出园的单的单号，否则 null。续寄单作废后，原单自己有出园，前面各单的 `settledAt` 指向原单。
- `voidedRenewal: { id } | null`：本单续寄到的单已作废时有值。
- `actions` 增加 `canPause`、`pauseDisabledReason`、`canVoid`、`voidDisabledReason`、`canMove`、`moveDisabledReason`、`moveTargets: string[]`（`canMove` 为 true 时为已有苗圃中去掉当前苗圃，按现有排序；`canMove` 为 false 时为 `[]`）。

`Settlement` 增加的字段见第 4.3 节。

### 5.6 日志

新路由的路由名用占位（如 `/api/orders/:id/void`、`/api/orders/:id/pauses/:pauseId/end`），沿用现状每个请求记方法、路由名、状态码和耗时的做法。不记请求体，因此作废原因、苗圃、单号不进日志（S-3、AC-106）。新代码不新增日志调用。

## 6. 页面改动

画面以已批准原型为准（规格第 12 节 LF-001～LF-015）。原型中的“原型演示”栏和 R 标记不实现。页面只调用第 5 节的接口，日期显示沿用 `Intl.DateTimeFormat`（`zh-CN`）。

| 文件 | 改动 | 指回 |
| --- | --- | --- |
| `public/app.js` | `STATUS_TABS` 在“已结束”后加 `['voided', '已作废']`。`statusNote` 规则：<br>· 已作废：`{M月D日}由{姓名}作废`<br>· 待取：代管起始日推后时加 `（因参展暂停顺延）`<br>· 代管：`代管第 {n} 个养护日`，有暂停日不计时加 `（暂停日不计）`；`n = 0` 时为 `代管（参展暂停中，暂不计代管养护日）`<br>· 原单的续寄单已作废：`续寄单 {单号} 已作废，按续寄日 {M月D日} 出园结算`<br>· 没有暂停、未作废、未转苗圃的单子文字与现状相同（R-7）<br>另加 `pauseTag(activePause)`：`参展暂停中 · {M月D日}回园` | LF-003、LF-005、FR-028 |
| `public/app.css` | `st-voided` 徽标、`tag pause`、暂停行、作废横幅等样式，取原型 `app.css` 中对应的部分 | LF-003、LF-008、LF-011 |
| `public/orders.js` | 显示“已作废”标签及张数；单号下方显示 `原单号 {…}`；`moved` 时苗圃栏加 `转入` 标记；`matchedFormerId` 时行内标 `按原单号找到`；说明栏加暂停标记；搜索框占位文字改为 `按单号查找（含原单号）`（可访问名称仍为“按单号查找”）。新建保存后的提示 `寄养单已保存，系统给的单号是 {单号}，状态为“{状态}”。` | LF-002～LF-005、FR-038 |
| `public/new.js` | 去掉单号输入框，改为只读区 `aria-label="单号（自动生成）"`，显示 `JY{yy}{苗圃}····`（随苗圃、下单日期即时变化，未填时用 `··`），提示 `保存后自动生成，不能手改`。请求体不再带 `id` | LF-001、FR-033 |
| `public/order.js` | · 标题区按钮依次为：转苗圃、作废、续寄、登记出园，按 `actions` 显示；前台的“作废”为禁用按钮，旁边显示 `只有主管能作废`<br>· 作废横幅<br>· 用原单号打开时提示 `{原单号} 是转苗圃前的原单号，已停用；现在的单号是 {单号}`，之后的接口调用改用当前单号<br>· 基本信息：单号旁标 `旧单号`；原单号、原苗圃；代管起始日、最早可转待处置日推后时下方写 `原为 {日期}，因参展暂停推后 {n} 天`<br>· “转苗圃记录”一节<br>· 作废对话框；转苗圃对话框（转入苗圃下拉框，选定后调用 `move-preview` 显示 `转后单号`，旧单显示 `单号不变`）<br>· 续寄对话框中“续寄单号”改为只读，显示 `JY{续寄日年份}{苗圃}····` 和 `保存后自动生成`<br>· 转苗圃成功后跳转到新单号的地址并提示<br>· 作废对话框打开时先调用 `void-preview`：续寄单时在原因上方显示原单按续寄日的结算预览，预览加载出来之前“确认作废”不可用<br>· 原单（`checkOut.reason = renewal_voided`）出园日注明 `续寄单作废，按续寄日出园结算`，显示结算明细和“按整单合计线下收取”<br>· 已作废的单子结算区写明 `已作废的单子不结算`；续寄单另链接到原单的结算 | LF-008～LF-010、LF-012～LF-015、FR-046 |
| `public/pauses.js`（新，在 `order.html` 中于 `order.js` 之前引入） | 提供 `pauseSection(o, ctx)`：一节“参展暂停”，右上 `＋ 登记参展暂停`（不可用时禁用，并在节内写明 `pauseDisabledReason`）；列表“暂停记录”，每条显示起止日期、共几天、状态（未开始、暂停中、已回园、已撤销）、该年第几次、登记人和登记日期、每次修改的原回园日期、修改人和日期、撤销人和日期；`editable` 时带“修改回园日期”“撤销暂停”两个按钮。三个对话框：登记参展暂停（开始日期、回园日期，填好后显示 `共 {n} 天（首尾都算）`）；修改回园日期（新的回园日期）；撤销参展暂停。400 时在对话框上方的 `role=alert` 中列出全部原因，并标出有问题的日期框 | LF-006、LF-007；FR-007～FR-013 |
| `public/settlement.js` | 暂停行：日期范围、当时状态、养护日 `0` 和 `暂停 {n} 天`、计价栏 `参展暂停期间` 标记和 `暂停 {范围}`（部分覆盖时加 `（部分）`）、各盆 `0`。`pausedDays > 0` 时：合计下方显示 `已扣参展暂停 {n} 天`；保底行文字改为 `全单/全链扣掉暂停日后只有 {n} 个养护日，按 3 个计`；说明文字加暂停规则。合并结算的段标题加 `；本单参展暂停 {范围、…}`。旧快照缺少新字段时按没有暂停显示 | LF-011、FR-025、FR-026 |

## 7. 可测性约定

现状中的可测性约定（测试时钟、`apiAs`/`seed` 经公开接口造数、默认时刻 9 点、改“今天”后重新登录、测试身份）沿用。下面只写新增和改动的部分。

### 7.1 接口契约的位置

`docs/api.md`（实现时按第 5 节更新）；本计划第 5 节为准。

### 7.2 关键控件的无障碍角色与可见名称

| 页面 | 控件（角色：名称） |
| --- | --- |
| 列表 | 标签页 `已作废 {n}`（在“按状态筛选”中）；搜索框“按单号查找”；行内文字 `原单号 {…}`、`转入`、`按原单号找到`、`参展暂停中 · {M月D日}回园`；状态徽标 `已作废` |
| 新建 | `aria-label="单号（自动生成）"` 的只读元素，文字为前缀加 `····`；页面上没有名称为“单号”的文本框；保存后列表页 `role=status` 的提示含 `系统给的单号是 {单号}` |
| 详情：标题区 | 按钮：转苗圃、作废、续寄、登记出园；前台看到禁用的按钮“作废”，以及文字 `只有主管能作废`；`aria-label="作废说明"` 的区域，含 `已作废`、作废日期、主管姓名和原因；`role=status` 的原单号提示 |
| 详情：参展暂停 | 区域“参展暂停”；按钮 `＋ 登记参展暂停`；列表“暂停记录”，每项含状态文字（未开始/暂停中/已回园/已撤销）；按钮“修改回园日期”“撤销暂停” |
| 详情：基本信息、记录 | 区域“基本信息”中 `旧单号`、`原单号`；区域“转苗圃记录”，列表项为日期、`{转出} → {转入}`、`{原号} → {新号}` 或 `单号不变`、办理人 |
| 对话框 | “登记参展暂停”（日期框“开始日期”“回园日期”，文字 `共 {n} 天（首尾都算）`，按钮“保存”）；“修改回园日期”（日期框“新的回园日期”，按钮“保存”）；“撤销参展暂停”（按钮“撤销暂停”）；“作废寄养单”（多行文本框“作废原因（必填）”，按钮“确认作废”；续寄单时含结算预览，`aria-label="整单合计"`）；“转苗圃”（下拉框“转入苗圃”，`aria-label="转后单号"` 的文字，按钮“确认转苗圃”）；“续寄”（`aria-label="续寄单号（自动生成）"` 的只读元素，没有“续寄单号”文本框）。不受理的原因在对话框内 `role=alert` 中逐条列出 |
| 结算明细 | 按日期的明细中暂停行含 `参展暂停期间`；`aria-label="已扣参展暂停"` 的文字 `已扣参展暂停 {n} 天`；其余同现状 |

### 7.3 造数与清理

- 经公开接口造数（沿用）：新建单、登记暂停、作废、转苗圃、续寄都用第 5 节的接口，配合测试时钟设定“今天”。新建后从响应的 `id` 取得系统给的单号。
- 为避免与其他数据和并行用例撞号，端到端用例的苗圃代码用每次运行唯一的 `T{运行号6位}{用例码}`（例如 `TA1B2C3PZ`），单号因此形如 `JY26TA1B2C3PZ0001`。“换年从 0001 起”“换苗圃从 0001 起”都在这样的专用苗圃上验证（AC9）。
- **只在测试环境开放的造数入口**：`POST /api/test-support/legacy-orders`，用来造“本次上线前已有的旧单”。上线后已没有任何产品入口能产生这种状态，而 AC10、AC14（旧单转苗圃）、FR-036（与旧单撞号时跳过）都要用到它。
  - 开放条件：服务配置了 `AIDH_SECRET_TEST_CLOCK_TOKEN`（依赖声明中 `TEST_CLOCK_TOKEN`，`testOnly`，模拟运行与正式环境没有这个值）。未配置时返回 404 `NOT_FOUND`，与不存在的接口相同。
  - 调用要求：已登录，并带请求头 `X-Test-Clock-Token`（令牌）。缺少时 403 `TEST_SEED_FORBIDDEN`，令牌不对时按现状 403 `TEST_CLOCK_FORBIDDEN`。
  - 请求体：`{ id, nursery, orderedOn, checkIn, pickupDate, pots }`，规则同上线前的新建（单号必填、文字，其他字段校验不变）。单号与任何当前单号或原单号相同时 400 `寄养单 {id} 已存在`。
  - 结果：201 `OrderDetail`，`formal_id = false`，与迁移前的行没有区别。
  - 它不绕开任何数据保护：唯一性、日期与盆栽校验、外键与检查约束照常生效。
  - **它不属于产品接口，不是 AC9 的反例**：AC9“通过页面或接口都无法指定单号”针对的是产品接口（第 5 节）。这个入口只在配置了测试令牌的测试环境存在，正式环境与模拟运行没有这个令牌，入口返回 404，与不存在的路径相同。`docs/api.md` 中把它单独写成一节“测试环境专用造数入口（正式环境不存在，不属于产品接口）”，放在“测试时钟（只在测试环境）”之后，并在该节开头写明：核验 AC9 时只看产品接口，不以本入口为反例。第 5 节的接口一览不列它。
  - 正式环境不存在这一点，核验经公开入口看不到（核验手上有令牌），由集成测试“未配置令牌时返回 404”证明，列入第 8.4 节。
  - 为什么不改用部署声明的测试环境准备命令直接写入几张固定旧单（审查意见提出的另一种做法）：①AC14 的旧单转苗圃会改掉旧单的苗圃，AC10、FR-036 的撞号用例也要按用例构造不同的单号，固定的几张旧单用一次就变了，端到端用例与核验反复执行时无法复原；②端到端用例要求自造自清、可重复执行、多个 worker 并行（第 7.6 节），固定数据做不到互不干扰；③准备命令直连数据库写行，会绕开应用的校验，与“造数默认用应用的公开接口”不符。因此保留这个入口，见第 11 节 T-12。
- 清理（沿用直连测试库的做法，改为按苗圃）：`DELETE FROM orders WHERE nursery LIKE 'T{运行号}%' OR id LIKE 'E2E{运行号}%'`（暂停、转苗圃记录、盆栽、通知级联删除），以及 `DELETE FROM id_serials WHERE prefix LIKE 'JY__T{运行号}%'`。旧单造数的单号用 `E2E{运行号}{用例码}…` 开头。
- 集成测试沿用每次独立 schema 的做法，流水号从 0001 起，可以断言确切的单号。

### 7.4 测试身份与核验账号

沿用现状，不新增。部署声明 `testIdentities` 不变：

| 身份 | 固定登录名 | 姓名 | `testIdentities` 机密名 | 用途 |
| --- | --- | --- | --- | --- |
| 前台 | `e2e-frontdesk` | 核验前台 | `E2E_FRONTDESK_PASSWORD` | 登记、修改、撤销暂停，新建，转苗圃，AC12 前台不能作废 |
| 主管 | `e2e-supervisor` | 核验主管 | `E2E_SUPERVISOR_PASSWORD` | 作废，以及前台的全部操作 |

两个账号都由 `testEnvironmentSetupCommands`（`scripts/provision-test-accounts.mjs`，不改）建好。

### 7.5 公开观察点

产品有意改变行为的状态：

| 状态 | 从哪里读 | 取值 |
| --- | --- | --- |
| 单子状态 | `GET /api/orders/{id}` 的 `status`；列表 `items[].status`、`statusCounts` | 现有五种，加 `voided`（已作废） |
| 暂停的情况 | `OrderDetail.pauses[].state`、`editable`、`yearIndex`、`activePause` | `upcoming`、`active`、`returned`、`cancelled` |
| 推后的日期 | `OrderDetail.dates`（`custodyFrom`/`custodyFromPlain`、`earliestTransferDate`/`earliestTransferDatePlain`）；`noteFacts.custodyDay` | 日期 |
| 单号种类与历史 | `OrderDetail.formalId`、`formerIds`、`moves`、`openedByFormerId` | — |
| 作废 | `OrderDetail.void` | `{ date, reason, by }` 或 null |
| 原单结算的来由 | `OrderDetail.checkOut.reason` | `checkout`、`renewal_voided` |
| 结算中的暂停 | `Settlement.pausedDays`、`segments[].pauses`、`rows[].paused`/`pause` | — |

### 7.6 端到端用例怎么运行

- 命令（`functionalTests`）：`npm ci --no-audit --no-fund && npx playwright test -c tests/e2e/playwright.config.mjs`。
- 需要的环境变量：`AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_CLOCK_TOKEN`、两个测试身份口令，以及清理用的 `AIDH_DEP_DB_*`。
- 新用例文件：
  - `pause.spec.mjs`：AC1～AC8、AC-102、AC-103；
  - `number.spec.mjs`：AC9、AC10；
  - `void.spec.mjs`：AC11～AC13、AC-101、AC-105；
  - `move.spec.mjs`：AC14、AC-104。
- 用例名以 `002 ` 加规格编号开头，写成 `002 AC-1`～`002 AC-14`（带连字符）以及 `002 AC-101`～`002 AC-106`。这样不会被现有冒烟命令 `-g "AC14"`、`-g "AC10"` 意外选中，冒烟仍只跑原有用例；也不会与 001 中同号的 `AC-101` 等混淆。
- 每个用例自造自清、互不依赖，可重复执行。

## 8. 怎么证明做对

### 8.1 新增的开发者测试（单元，`tests/unit/`）

| 文件 | 用例（测试名用中文描述规则） | 指回 |
| --- | --- | --- |
| `pauses.test.mjs` | 以下各条都单独成例：<br>· 恰好 14 天受理，15 天不受理且消息含“共 15 天”<br>· 同年第 2 次受理，第 3 次不受理，消息列出前两次<br>· 已撤销的不计次数<br>· 跨年按开始日年份计<br>· 开始早于进园日<br>· 回园不晚于开始<br>· 重叠<br>· 首尾紧挨不算重叠<br>· 多个问题一次列全<br>· 修改时排除本条<br>· 出园日、续寄日落在暂停期间或早于暂停开始日 | AC2、AC3、FR-015 |
| `status.test.mjs`（加） | 以下各条：<br>· AC6 原例：约定取回日 3 月 1 日、暂停 3 月 3 日至 6 日，代管起始日为 3 月 13 日<br>· 3 月 1 日起为待取，暂停期间仍为待取<br>· 最早可转日按 31 个非暂停日推算<br>· 代管期间暂停时代管养护日不增<br>· 撤销后恢复为 3 月 9 日<br>· 作废优先于其他状态<br>· 没有暂停时与现状相同 | AC6、R-1 |
| `billing.test.mjs`（加） | 以下各条：<br>· 暂停行金额为 0，起止日期正确<br>· 整单合计与手算一致<br>· AC5 原例：5 个养护日中 3 个暂停，补足 1 个按原价和大盆倍率<br>· AC7：暂停与代管、待处置重叠的日子不收费不加价，其余照加价<br>· AC8：续寄链两段各有暂停，段内列出暂停，保底按全链<br>· 没有暂停时输出与现状逐字段相同（新字段除外） | AC4、AC5、AC7、AC8、R-2 |
| `transfer.test.mjs`（加） | 代管养护日不含暂停日；推后说明；没有暂停时文字与现状相同 | AC6、R-3 |
| `rules.test.mjs`（加） | 已作废时各操作的消息；待处置不能登记暂停的消息；作废与转苗圃允许的状态；`allowedActions` 新增项（前台不能作废） | AC11～AC13 |
| `input.test.mjs`（改，见第 9 节） | 新建时 `id` 不再参与校验；暂停、作废、转苗圃的请求体检查 | FR-033、S-1 |

### 8.2 新增的集成测试（`tests/integration/`，进程内启动服务、连接真实数据库）

| 文件 | 用例 | 指回 |
| --- | --- | --- |
| `pauses.test.mjs` | 以下各条：<br>· 登记成功后详情显示登记人与登记日期<br>· 每种不受理情况的 400 或 409 与消息原文<br>· 回园日当天能改，第二天 409 `PAUSE_LOCKED`<br>· 主管能改前台登记的暂停<br>· 修改与撤销留痕<br>· 已出园的单子不能改<br>· `custody_from` 与领域计算一致（I-2）<br>· 列表按推后的状态筛选与计数<br>· 出园预览和出园结算含暂停行，合计与手算一致<br>· 出园日或续寄日与暂停冲突被拒<br>· 暂停期间记通知并计入次数、转待处置、转苗圃都可以 | AC1～AC8、AC-102、AC-103 |
| `numbers.test.mjs` | 以下各条：<br>· 首张为 `JY26HQ0001`，第二张为 `0002`<br>· 2027 年的单从 `JY27HQ0001` 起<br>· QS 同年从 0001 起<br>· 续寄单年份取续寄日<br>· 请求带 `id`、`newId` 不起作用<br>· 并发 10 个新建都得到不同的号<br>· 与旧单撞号时跳过<br>· 作废、转走的号不再分配<br>· 9999 用完时 409<br>· 旧单造数入口在未配置令牌时 404、没带令牌时 403 | AC9、AC10、FR-036 |
| `void.test.mjs` | 以下各条：<br>· 主管作废成功<br>· 前台 403 且单子不变<br>· 已结束、已作废 409<br>· 原因为空白、超过 200 字时 400<br>· 作废后其他操作都 409 `该单已作废，不能…`<br>· 列表“已作废”筛选与各状态计数<br>· 按单号查找能找到<br>· 续寄单作废时原单按续寄日结算（全链、含暂停、保底），预览与保存一致<br>· 日志里不含作废原因（`setLogSink` 收集） | AC11～AC13、AC-101、AC-106 |
| `moves.test.mjs` | 以下各条：<br>· 正式单换号<br>· 原单号记录<br>· 按原单号查找和打开（`openedByFormerId`）<br>· 用原单号调用修改接口作用于同一张单<br>· 多次转，转回原苗圃也给新号<br>· 旧单只改苗圃<br>· 已结束、已作废 409<br>· 转入苗圃不存在或与当前相同时 400<br>· 预览与实际一致<br>· 续寄链显示新号<br>· 盆栽、通知、暂停不变，结算与转之前相同 | AC14、AC-104 |
| `db.test.mjs`（改） | 以下各条：<br>· 001 迁移后插入旧数据，再执行 002，旧行各列不变且 `formal_id = false`<br>· 改主键时盆栽、通知、暂停、续寄引用级联<br>· 新约束生效<br>· `STATUS_SQL` 与 `currentStatus` 一致（含暂停、作废） | AC10、D-3、R-1 |

### 8.3 端到端用例

见第 7.6 节，每条意图 AC 和规格新增的 AC-101～AC-105 至少一个页面用例。AC-106 只能由集成测试和读代码证明。

### 8.4 只能由开发者测试证明的验收标准（核验时记为测试缺口 `test-gap`）

| 验收标准 | 为什么公开入口验证不了 | 由什么证明 |
| --- | --- | --- |
| AC10 中“上线前已有的数据不被迁移改动” | 测试环境里新造的旧单是迁移之后造的，不能证明迁移对真实旧数据没有影响 | `db.test.mjs` 的迁移用例；第 3.1 节只新增列和表 |
| AC-106 作废原因不出现在服务日志中 | 核验看不到服务日志 | `void.test.mjs` 收集日志断言；代码中没有记录请求体的日志调用 |
| FR-036 中“同时保存的多张新单不会拿到同一个单号” | 页面上难以构造真正同时到达的请求（经接口可以并发调用，核验可以尝试，但不保证碰上） | `numbers.test.mjs` 并发用例；计数行加锁（M-3） |
| 9999 用完时的行为（A-7 认为不会发生） | 要造 9999 张单 | `numbers.test.mjs` 直接把计数表设为 9999 |
| AC9 中“正式环境里没有能指定单号的入口”（旧单造数入口 `POST /api/test-support/legacy-orders` 在正式环境不存在） | 核验只能接触测试环境，那里为造旧单配置了测试令牌，入口是开放的；正式环境没有令牌这一点核验看不到 | `numbers.test.mjs`“服务未配置测试令牌时，旧单造数入口返回 404 `NOT_FOUND`，与不存在的路径相同”；`docs/dependencies.json` 中 `TEST_CLOCK_TOKEN` 标 `testOnly`、只在 test 环境提供 |

### 8.5 开发者命令（写在 `runtime/deployment.json`）

| 类别 | 命令 | 全量运行一次的大致用时 |
| --- | --- | --- |
| `developerSetupCommands` | `npm ci --no-audit --no-fund` | 约 30 秒 |
| `staticAnalysis` | `git ls-files -z '*.mjs' '*.js' \| xargs -0 -r -n1 node --check` | 约 10 秒 |
| `build` | `node --input-type=module -e "await import('./src/server/app.mjs')"` | 约 2 秒 |
| `developerTests` | `node --test tests/orders.test.mjs tests/unit/` | 约 10 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests/integration/` | 约 2～3 分钟 |
| `functionalTests` | `npm ci --no-audit --no-fund && npx playwright test -c tests/e2e/playwright.config.mjs` | 约 8～12 分钟（4 个 worker） |

## 9. 要修改的已有测试

产品行为改变（单号不再手填、续寄不再填单号、新增状态与约束）后，下列已有测试必须相应修改。被测的业务规则除单号以外不变。删去或改写的断言只限于手填单号、手填续寄单号这两项已被规格取消的输入（FR-033、FR-034），每处都换成对新行为的断言（“带了也不报错、也不使用”或“系统给号”）；其他字段的断言原样保留，不放宽。

| 文件 | 理由与改法 |
| --- | --- |
| `tests/unit/input.test.mjs` | ① 新建单：测试“AC-119 单号、苗圃必须是文字”第 41 行断言 `['id:id 必须是文字']`，改为断言 `body({ id: 123 })` 不产生问题、解析结果里没有 `id`（第 42 行苗圃的断言不变）；测试“多个问题一并列出”第 53～56 行的期望去掉首项 `'id:id 必须是文字'`，输入仍带 `id: 5`，其余三项 `nursery`、`pickupDate`、`pots[0]` 不变；第 24 行 `body({ id: '' })` 断言 `['id:缺少 id']`，同样改为断言不产生问题、解析结果里没有 `id`。<br>② 测试“续寄输入”（第 67～73 行）：第 68～70 行断言问题含 `newId:续寄单号 必须是文字`，第 71～72 行断言解析结果为 `{ newId: 'JY2', renewDate, pickupDate }`。`parseRenewal` 去掉 `newId` 后（第 2 节第 3 步、第 5.2 节）两处都会失败。改法：第 69 行期望改为 `['renewDate:续寄日 不是 YYYY-MM-DD 格式', 'pickupDate:缺少 新的约定取回日']`（输入仍带 `newId: 7`，即断言“带了类型不对的续寄单号也不报错”）；第 72 行期望改为 `{ problems: [], value: { renewDate: '2026-12-20', pickupDate: '2027-01-10' } }`（输入仍带 `newId: 'JY2'`，即断言“带了也不使用”）。续寄日、新的约定取回日两项的断言不变 |
| `tests/integration/helpers.mjs` | `orderBody(id)` 带 `id`。改为不带 `id`，新增按响应取单号的辅助函数，以及启用旧单造数入口的选项（`testClockToken`） |
| `tests/integration/orders.test.mjs` | 用自定单号建单并按它查找，以及“单号重复”用例。改用响应中的单号；“单号重复”改为“系统给号不重复”（并入 `numbers.test.mjs`） |
| `tests/integration/operations.test.mjs` | ① 用自定单号建单，续寄时传 `newId`（第 54、176、203、219、229、236～237、252、262、331 行）。改用响应中的单号，请求体不再带 `newId`；第 172～194 行“AC14 续寄合并结算”改为从续寄响应的 `id` 取续寄单号，断言它等于系统给的号（形如 `JY26{苗圃}0002`），其后的原单续寄记录、合并结算 152.0、段落与链的断言不变；第 237 行对续寄单再续寄时用上一次响应的 `id`。<br>①-a 测试“AC-107 续寄日期规则”第 208～211 行（续寄到已存在的单号，断言 `寄养单 {id} 已存在`）删除：续寄不再收单号，这种情形不再存在。<br>①-b 同一测试第 212～214 行：第 214 行断言类型错误的提示为 `['续寄单号 必须是文字', '续寄日 不是 YYYY-MM-DD 格式', '新的约定取回日 不是 YYYY-MM-DD 格式']`，会失败。改法：请求体仍带 `newId: 5`，期望改为 `['续寄日 不是 YYYY-MM-DD 格式', '新的约定取回日 不是 YYYY-MM-DD 格式']`，并加一句断言 `types.body.error.problems` 中没有 `field: 'newId'` 的项（带了续寄单号也不报错）。另在本测试第 215 行续寄成功（201）的请求里带上 `newId: '自定的号'`，断言响应 `id` 不等于它（带了也不使用）。第 209～210 行之外的续寄日、新的约定取回日断言不变；第 212 行的 400 断言不变。<br>①-c 测试“续寄单号并发：两张单同时续寄到同一单号，一个成功一个 400”（第 337～347 行）：手填的同一续寄单号已不存在。改为“两张单同时续寄，都成功（201）且得到不同的系统单号”；同时给号不重号由第 8.2 节 `numbers.test.mjs` 的并发用例覆盖。测试“AC-117 并发”第 331 行续寄请求去掉 `newId`，`409` 与 `renewed_to: null` 的断言不变。<br>② 第 21 行 `assert.deepEqual(r.body.checkOut, { date, by })` 整对象比对，`checkOut` 新增 `reason`（第 5.5 节）后会失败：期望对象补上 `reason: 'checkout'`，`date`、`by` 的取值不变。<br>③ 第 284 行 `assert.deepEqual(out.body.actions, {…})` 整对象比对（已结束的单子、前台），新增可办操作后会失败：期望对象补上 `canPause: false, pauseDisabledReason: '该单已结束，不能登记参展暂停', canVoid: false, voidDisabledReason: '只有主管能作废', canMove: false, moveDisabledReason: '该单已结束，不能转苗圃', moveTargets: []`，原有五项取值不变。<br>②③ 只补全新字段，不放宽任何断言 |
| `tests/integration/auth.test.mjs` | TG-1 用固定单号 `LOGCHECK0001` 断言不进日志。改为断言系统给的单号不进日志 |
| `tests/integration/db.test.mjs` | `STATUS_SQL` 的对照用例用只含几列的子查询，新 SQL 还要用到 `custody_from`、`voided_on`。补上这两列，并加第 8.2 节的用例 |
| `tests/e2e/support/env.mjs` | `createOrder(id)` 带自定单号，按单号前缀清理。改为按运行唯一的苗圃造数、返回系统给的单号，按苗圃与前缀清理（第 7.3 节），新增 `createLegacyOrder` |
| `tests/e2e/new-order.spec.mjs` | 填写“单号”文本框和单号重复的用例。改为断言没有单号文本框、显示前缀、保存后提示系统给的单号；删除“单号重复”一项（其他不保存的情形保留） |
| `tests/e2e/renewal.spec.mjs`（含冒烟 SMK-001 的 `AC14`） | 第 15、55、90 行填写“续寄单号”文本框。改为断言对话框中没有“续寄单号”文本框、只读的“续寄单号（自动生成）”显示前缀，保存后从跳转到的地址读取系统给的续寄单号，后续用它断言链接与合并结算；合并结算与续寄日期规则的断言不变 |
| `tests/e2e/transfer.spec.mjs`（含冒烟 SMK-002 的 `AC10`） | `createOrder(id)` 用自定单号。改用返回的单号，断言不变 |
| `tests/e2e/billing.spec.mjs`、`list.spec.mjs`、`auth.spec.mjs`、`concurrency.spec.mjs` | 同上，改用返回的单号。`list.spec.mjs` 的苗圃筛选改用本次运行专用的苗圃；`concurrency.spec.mjs` 的“同一单号并发保存”改为“并发新建得到不同单号” |
| `tests/unit/status.test.mjs`、`billing.test.mjs`、`transfer.test.mjs` | 只追加第 8.1 节的新用例（暂停、作废），已有断言不删不改。已逐个核对这三个文件中的整对象比对：`transfer.test.mjs:13、29、53` 比对的 `met(...)` 与 `facts` 字段不变（第 4.5 节特意不给 `facts` 加字段）；`billing.test.mjs` 只按字段断言，新增的结算字段不影响 |
| `tests/unit/rules.test.mjs` | ① 追加第 8.1 节的新用例。② 第 57～59 行 `assert.deepEqual(allowedActions(order(), '2026-12-05', 'supervisor'), {…})` 整对象比对（在养、主管），新增可办操作后会失败：期望对象补上 `canPause: true, pauseDisabledReason: null, canVoid: true, voidDisabledReason: null, canMove: true, moveDisabledReason: null`（`moveTargets` 不在 `allowedActions` 的返回值中，第 4.4 节），原有五项取值不变。只补全，不放宽断言；其他已有断言不删不改 |
| `tests/unit/query.test.mjs` | 第 23 行断言 `status` 的 `reason` 原文。允许值增加 `voided` 后原文变为 `必须是 all、boarding、awaiting_pickup、custody、pending_disposal、closed、voided 之一`（FR-060），改这一处断言；另加 `status=voided` 被接受的用例 |

`tests/orders.test.mjs`、`tests/unit/order-problems.test.mjs` 测的是不改的 `src/orders.mjs`，保持不变。

## 10. 依赖与部署声明

- **依赖声明** `docs/dependencies.json`：外部依赖仍只有 `db`（PostgreSQL，推荐 `container`，探测脚本 `scripts/probe-db.sh` 不变）。本次只做了两处说明文字的修改：
  - `db.purpose` 补上新保存的数据（暂停、作废、转苗圃、单号流水）；
  - `TEST_CLOCK_TOKEN.purpose` 补上它同时开放旧单造数入口（第 7.3 节），仍标 `testOnly`、只在 test 环境提供。
  - 不新增依赖，不新增机密或配置项。
- **部署声明** `docs/deployment.json`：不改。服务 `web`、端口 8080、`/healthz`、`testEnvironmentSetupCommands`（执行迁移，含新的 002；建核验账号）、`testIdentities`、`errorLogRules`（`level` 为 `error`）都沿用。本次不新增错误日志写法：新接口的错误都是按请求返回的 4xx，未预期的错误仍走现有 `level: error` 的日志。
- **开发者命令** `.ai-delivery/features/002-v1/runtime/deployment.json`：见第 8.5 节。
- 迁移在服务启动时自动执行（现状），不需要额外的部署步骤。

## 11. 自行决定的技术做法与理由

| 编号 | 决定 | 理由 |
| --- | --- | --- |
| T-1 | 转苗圃时直接改主键 `orders.id`，外键级联更新；不引入新的内部主键 | 单号就是页面地址和所有引用的键。级联只要改 4 个外键；引入代理键要改写全部 SQL 和视图，改动面大得多 |
| T-2 | 修改操作按 `seq` 加锁 | `seq` 不会变。按单号加锁时，并发换号后等待中的请求会锁不到行，误报“找不到” |
| T-3 | `src/orders.mjs` 不改，`parseNewOrder` 过滤掉其中 `id` 的问题 | 它是独立的模块接口，规格只要求页面和接口不能指定单号；不改它可以保持调用方行为不变 |
| T-4 | 代管起始日存为列（`custody_from`），可空，SQL 用 `COALESCE` | 列表在 SQL 中筛选、计数、分页（现状），这样不用把每张单的暂停搬进 SQL 计算。可空则旧行不用回填，回退后旧代码插入的行也照常可用（第 13 节） |
| T-5 | 计数表按前缀（`JY26HQ`）而不是（苗圃，年份）建键 | 前缀就是号码的实际组成，“已用的最大流水号”按前缀判断最直接；两位年份相同的不同世纪也不会给出相同的号 |
| T-6 | 取号时跳过的号也算用掉（计数不回退） | 符合“流水号不回收”（FR-032），实现简单 |
| T-7 | 旧单造数入口复用测试时钟令牌，不新增机密 | 两者都只在测试环境开放、用途相同（复现测试状态）；不需要人再提供一个值 |
| T-8 | 作废原因的“字”按 Unicode 码点计（`[...s].length`，数据库用 `char_length`） | 与页面输入框的直觉一致，中英文都按一个字计 |
| T-9 | 路径中的单号也接受原单号，修改接口同样生效 | 用原单号打开的详情页、或在别人转苗圃之前打开的页面，后续操作仍作用于同一张单，不会误报“找不到” |
| T-10 | 9999 用完时拒绝保存并返回 409 | A-7 认为不会发生；出现时不能给出不合格式的号，也不能重号 |
| T-11 | `public/pauses.js` 单独成文件 | 详情页脚本已有 319 行，暂停一节和三个对话框自成一块，分开便于阅读；不需要构建步骤（现状） |
| T-12 | 旧单仍由只在测试环境开放的造数入口造出，不改为测试环境准备命令写入固定旧单 | 固定旧单会被转苗圃等用例改掉、无法重复执行，也绕开应用校验；理由详见第 7.3 节。入口在正式环境不存在，由集成测试证明（第 8.4 节） |
| T-13 | 回退时保留约束 `orders_voided_not_closed`，不在回退步骤中去掉 | 回退后它是旧代码里唯一挡住“已作废的单子被出园结算或续寄”的东西；去掉它，旧代码会把已作废的单子当作正常单子结算收费。代价是旧代码办这两项时报“系统出错”，用回退前交给前台的清单弥补（第 13 节） |

## 12. 待验证假设与后备做法

| 编号 | 假设 | 怎么验证 | 验证失败时的后备做法 |
| --- | --- | --- | --- |
| H-1 | PostgreSQL 中，自引用外键 `renewed_from`、`renewed_to`（后者 `DEFERRABLE INITIALLY DEFERRED`）改为 `ON UPDATE CASCADE` 后，更新被引用行的主键会立即级联更新引用行，且不违反 `UNIQUE`。依据文档：除 `NO ACTION` 外的引用动作不能延迟。本次会话没有可用的数据库，未做实验 | 第 1 步 `db.test.mjs` 的级联用例（实现时最先跑） | 在转苗圃的事务中先 `SET CONSTRAINTS ALL DEFERRED`，再按“改主键 → 手工更新引用列”的顺序显式改写。接口与行为不变 |
| H-2 | 测试环境的数据库里已有的寄养单都是旧单，迁移后 `formal_id = false` | 迁移逻辑本身保证（缺省值） | 不需要 |

## 13. 回退方式

- 本次改动包括代码和一次数据库迁移（只新增列、表、约束，改了 4 个外键的级联属性，删除并替换了一个检查约束），没有发出任何通知或外部资源。
- **撤回步骤**：
  1. 回退前，导出三份清单交给前台（经产品负责人知悉）：
     - 已作废的单号（`SELECT id, voided_on FROM orders WHERE voided_on IS NOT NULL`）；
     - 转苗圃后停用的原单号及其现在的单号（`SELECT old_id, order_id FROM order_moves WHERE old_id <> new_id`）；
     - 有未撤销暂停的单号及暂停起止日期（`SELECT order_id, start_on, end_on FROM pauses WHERE cancelled_on IS NULL`）。
     告诉前台：清单一中的单子不要再办理；新建单子手填单号时不要用清单二中的原单号；清单三中的单子出园时按清单手工扣暂停日。
  2. 回退本次合并提交并重新部署。旧代码的迁移程序会忽略已执行的 002，不报错。
  3. 迁移不撤，约束 `orders_voided_not_closed` 有意保留（第 11 节 T-13）。新增列有缺省值或可空，旧代码照常插入和读取；外键的级联属性和放宽后的 `orders_closed_once` 对旧代码没有影响。
- **撤回后留下的数据与影响**：
  - 暂停记录、作废信息、转苗圃记录、计数表都留在库里，旧代码不读它们。
  - 已作废的单子在旧代码中按日期显示为在养、待取等原状态，作废信息不显示。旧代码对它们**登记出园或续寄会被约束 `orders_voided_not_closed` 拒绝**：页面显示“系统出错，请稍后再试”，服务写一条 `level: error` 日志，单子不变；**记录通知、转待处置不碰这条约束，能办成**。用第 1 步的清单一避免误办。
  - 已登记暂停的单子，旧代码出园时不扣暂停日，代管起始日按约定取回日加 8 天显示（不读 `custody_from`）。
  - 转过苗圃的正式单只能按现在的单号查找，按原单号找不到。
  - **原单号可能被重用**：旧代码新建单子只检查 `orders.id` 是否重复（现状业务规则第 4 条），不查 `order_moves` 中停用的原单号，前台可能手填出一个已停用的原单号并保存成功。若之后重新上线本次版本：按这个号打开详情时，`resolveSeq` 先按当前单号找到，打开的是手填的那张新单；列表按这个号查找时，两张单会同时出现（另一张标“按原单号找到”），容易混淆。处理：第 1 步交清单二避免；重新上线前执行 `SELECT o.id FROM orders o JOIN order_moves m ON m.old_id = o.id AND m.old_id <> m.new_id` 检查，有结果时交产品负责人决定是否人工处理（例如给手填的那张单另换单号）。之后给号时这两种号都会跳过（M-3），不会再产生新的重号。
  - 回退期间旧代码手填的单号如果恰好符合正式格式（如 `JY26HQ0123`），重新上线后它按旧单（`formal_id = false`）处理；给号时与它相同的号会被跳过（M-3）。
  - 已保存的结算快照不变。
  - 系统给出的正式单号保留，旧代码恢复手填单号。
  - 若之后重新上线本次版本：回退期间暂停记录没有被旧代码改动，`custody_from` 仍与暂停一致（I-2），可以直接沿用。
- **撤不回的**：已经给出并告诉客户的正式单号、已经作废的单子按续寄日给原单保存的结算（不会自动撤销），只能人工处理；原因是这些数据已被线下使用。若要重新上线本次版本，留下的数据可以直接沿用。

## 14. 风险

| 编号 | 风险 | 应对 |
| --- | --- | --- |
| K-1 | 改动面大：四项功能同时改了状态、结算、单号与页面，回归风险集中在结算（R-2）和列表状态（R-1） | 单元测试断言“没有暂停时与现状逐字段相同”；`STATUS_SQL` 与领域函数的对照测试；现有结算与列表用例全部保留 |
| K-2 | 并发换号与其他修改同时发生 | 按 `seq` 加锁（T-2）；集成测试覆盖“用原单号调用修改接口” |
| K-3 | 端到端用例和核验会在测试环境里留下很多专用苗圃代码，转苗圃下拉框会变长 | 只影响测试环境；用例结束按苗圃清理 |
| K-4 | 规格本身的问题：代管起始日可能正好落在暂停期间（FR-022 按字面是“下一天起为代管”）。这时状态已是代管，但代管养护日为 0，规格没有写说明栏怎么显示 | 按 FR-070 的显示惯例处理，说明栏显示 `代管（参展暂停中，暂不计代管养护日）`（第 6 节）。不改变任何判断与计费，不需要退回规格 |
| K-5 | 规格本身的问题：现有数据库约束“不能既出园又续寄”与 FR-046（原单保留续寄关系的同时按续寄日出园结算）冲突 | 放宽为“同时有时出园日必须等于续寄日”（第 3.1 节），属于技术实现，产品行为按规格 |
| K-6 | 拆分：本次判断一个交付能完成。曾提出的备选是拆成两个交付（先做 AC1～AC8 的参展暂停及其计费、日期推算，再做 AC9～AC14、AC-101 的正式单号、作废、转苗圃） | **已决定不拆**，按一个交付做（技术负责人 2026-12-29 04:27 UTC，决定编号 DC-HT-DLV-20261229-264F22F05DC8-0001，“按你的推荐”）。用第 2 节的 7 个步骤逐步提交来控制风险；两部分共用同一结算口径（FR-046 要把暂停计入原单结算），不拆可以只做一轮回归 |

规格与意图之间没有发现矛盾；规格中没有做不到的条目。

## 15. 验收标准与证明对照

| 验收标准 | 计划中的做法 | 单元 | 集成 | 端到端（页面） |
| --- | --- | --- | --- | --- |
| AC1 | 5.3、6（`pauses.js`） | — | `pauses.test` | `pause.spec` |
| AC2 | 4.1 PP-1～PP-5、4.4 | `pauses.test` | `pauses.test` | `pause.spec` |
| AC3 | 5.3、`PAUSE_LOCKED` | `pauses.test` | `pauses.test` | `pause.spec` |
| AC4 | 4.3、4.4 `checkoutProblems`、6 `settlement.js` | `billing.test` | `pauses.test` | `pause.spec` |
| AC5 | 4.3 保底 | `billing.test` | `pauses.test` | `pause.spec` |
| AC6 | 4.2、M-2、6 `statusNote` | `status.test`、`transfer.test` | `pauses.test` | `pause.spec` |
| AC7 | 4.3 | `billing.test` | `pauses.test` | `pause.spec` |
| AC8 | 4.3 段落暂停 | `billing.test` | `pauses.test` | `pause.spec` |
| AC9 | M-3、5.2、6 `new.js`、续寄对话框 | `input.test` | `numbers.test` | `number.spec` |
| AC10 | M-8、3.1、7.3 旧单造数 | — | `db.test`、`numbers.test` | `number.spec`（测试缺口见 8.4） |
| AC11 | M-6、5.4、6 | `rules.test` | `void.test` | `void.spec` |
| AC12 | 5.1 403、6 禁用按钮 | `rules.test` | `void.test` | `void.spec` |
| AC13 | 4.4 `stateConflict` | `rules.test` | `void.test` | `void.spec` |
| AC14 | M-4、M-5、5.4 | — | `moves.test` | `move.spec` |
| AC-101 | M-7、`void-preview` | `billing.test` | `void.test` | `void.spec` |
| AC-102 | FR-014（不加限制） | — | `pauses.test` | `pause.spec` |
| AC-103 | 4.4 `renewalProblems` | `pauses.test` | `pauses.test` | `pause.spec` |
| AC-104 | 4.4、5.4 | `rules.test` | `moves.test` | `move.spec` |
| AC-105 | 5.2 `status` 参数 | `query.test`（加 `voided`） | `void.test` | `void.spec` |
| AC-106 | 5.6 | — | `void.test` | —（测试缺口） |

规格第 11 节 R-1～R-9 由现有用例（按第 9 节调整后）与上表中“没有暂停时与现状相同”的用例共同保证。

## 16. 计划审查意见与人的决定的处理（本版修订）

| 来源 | 内容 | 处理 |
| --- | --- | --- |
| 技术负责人决定 DC-HT-DLV-20261229-264F22F05DC8-0001 | 是否拆成两个交付 | 按推荐不拆，第 14 节 K-6 已记下 |
| 计划审查意见（续寄不再收单号） | 输入单元测试“续寄输入”与操作集成测试“AC-107 续寄日期规则”第 212～214 行断言续寄单号的提示，计划第 9 节漏列，且“修改不放宽任何断言”的说法容易被误解 | 采纳。第 9 节 `input.test.mjs` 一行补上 ②“续寄输入”的改法（期望去掉续寄单号的问题和解析结果中的 `newId`，输入仍带 `newId`，即断言带了也不报错、不使用），并把新建单的改法写到具体行；`operations.test.mjs` 一行补上 ①-b 第 212～214 行的改法与“带了也不使用”的断言。按同一思路逐个核对了其余带续寄单号的已有测试，一并列入：同文件“续寄单号并发”（第 337～347 行，改为两张单同时续寄都成功且单号不同）、各处续寄请求体中的 `newId`、“AC14 续寄合并结算”取续寄单号的方式；`tests/e2e/renewal.spec.mjs` 第 15、55、90 行。第 9 节开头改写说明：删改的只限规格已取消的手填单号、手填续寄单号两项输入，每处都换成对新行为的断言，续寄日、新的约定取回日等其他断言不变 |
| 审查意见 1 | 两处现有测试按整对象比对可办操作，计划漏列 | 采纳。第 9 节把 `tests/unit/rules.test.mjs`（第 57～59 行）与 `tests/integration/operations.test.mjs`（第 284 行）单独列出，写明补上的新项取值，原有各项不变；第 4.4 节写明新项的取值规则，第 5.5 节写明 `moveTargets` 在不能转时为 `[]`，使期望值确定。顺带逐个核对了其他整对象比对：`operations.test.mjs` 第 21 行比对 `checkOut`（新增 `reason`），一并列入第 9 节；`transfer.test.mjs` 第 29 行比对 `facts`，改为不给 `facts` 加字段（第 4.5 节），该测试不用改 |
| 审查意见 2 | 回退说明不准，漏了原单号可能被重用 | 采纳。第 13 节改写：已作废单子在旧代码中出园、续寄会被约束拒绝并显示“系统出错”，记录通知、转待处置能办成；约束有意保留（第 11 节 T-13）；回退前把已作废单号、原单号、未撤销暂停三份清单交给前台；写明原单号被重用后重新上线时的表现与检查查询 |
| 审查意见 3 | 旧单造数入口与 AC9 的关系要写清 | 采纳写清的建议：第 7.3 节写明它不属于产品接口、不是 AC9 的反例，`docs/api.md` 中单独成节；第 8.4 节补上“正式环境不存在，由集成测试未配置令牌时返回 404 证明”。不采纳改用测试环境准备命令写固定旧单的另一种做法，理由见第 7.3 节与第 11 节 T-12 |
