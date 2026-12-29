# 编码计划：寄养单客户信息、按电话查、分页排序与导出（004-v1）

交付：DLV-20261229-184BF858056F · Feature 004-v1 · 第 2 版（按计划审查意见与产品负责人决定 DC-HT-DLV-20261229-184BF858056F-0001 修订，见第 18 节） · 依据意图第 2 版（已确认）、规格 `spec.md`（已接受，提交 67bc922）、已批准原型（提交 2eab1c7，含产品负责人对 R1～R9 的决定）、系统现状 `.ai-delivery/system-current.md`。

本计划只写本次改什么。项目已有的分层（`src/domain/` 纯函数、`src/server/` HTTP 与数据库）、命名、单行 JSON 日志、错误体、查询参数严格解析（`parseQuery`）、修改操作先锁行再判断、测试时钟、旧单造数入口、造数与清理方式、页面元素用 `h()` 以文本写入、日期用 `Intl.DateTimeFormat`（`zh-CN`）显示，都沿用系统现状，不在这里重写。条目引用规格编号（FR-、BR-、ER-、SP-、QB-、LF-、AC-）。

## 1. 总体做法

- **客户信息存在寄养单上**（FR-001、BR-1）：`orders` 加两列 `customer_name`、`customer_phone`（同时有或同时无），跟着单子走：续寄时在同一事务里复制到续寄单（FR-003），转苗圃改主键不动这两列（FR-004）。客户信息记录单独一张表 `customer_records`，只记类别、办理人、日期，不存姓名和电话（FR-008，“不记修改前的内容”）。
- **校验写成一个领域函数，新建与补填/修改共用**（FR-002、FR-005、FR-034、SP-5）：新增 `src/domain/customer.mjs`，含电话规范化、姓名与电话校验、电话查询条件解析、导出用的脱敏函数 `maskPhone`（组织约定“脱敏写成一个公用函数”）。页面只为即时提示做同样的检查，保存以服务端为准。
- **列表接口加三个查询参数**（FR-032）：`phone`、`pageSize`、`sort`，与现有 `status`、`nursery`、`q`、`page` 同时生效。电话条件放进现有列表 SQL 的公共筛选条件里，因此“进行中单子的状态判断”、各状态张数、筛选、分页都自动叠加电话条件（FR-013、AC17）。排序改为 `ORDER BY check_in, seq DESC`（FR-017）。
- **导出在服务端一次生成 xlsx 文件，页面在后台取回**（FR-022～FR-031、人的答案 R1）：
  - 新接口 `GET /api/orders/export`，按与列表相同的条件（不分页）在同一个只读快照里查出全部单子，生成 `.xlsx` 文件返回；只有主管能调用，前台在路由层就被拒绝（FR-022、SP-4）。
  - 文件用 xlsx 而不是 csv：xlsx 中文不乱码，文字格按“文字”保存，`=1+1` 不会被 Excel 当公式计算（FR-027、AC-114），日期 `2027-01-08` 也不会被 Excel 改写成本地日期格式（FR-024）。
  - xlsx 由本项目自己写一个约 150 行的小模块生成（几个固定的 XML 文件打成 zip），不引入第三方库（T-3）。
  - 页面用 `fetch` 在后台取文件、按收到的字节数显示进度；取完后生成浏览器内的临时下载链接，给出“下载”。这期间页面不刷新，列表照常可用（QB-2）。
- **列表页改为在本页内换条件和翻页**（FR-028“导出期间列表照常查询、翻页、点击”）：现在的列表每次筛选、翻页都整页跳转（`public/orders.js:62`、`113-119`），整页跳转会中断正在进行的导出。改为用 `history.pushState` 更新网址、`fetch` 新数据、在本页重画；浏览器的后退、前进（`popstate`）也在本页重画。网址里的参数仍原样转给 `GET /api/orders`（现有做法不变）。
- **“返回列表”带回原来的列表**（FR-020、AC-103）：列表页每次重画时把当前列表网址记在本标签页的 `sessionStorage`；详情页的“← 返回列表”取这个网址。从顶部导航打开列表仍是默认条件（FR-021、AC-111），退出登录时清掉这一项。
- **只加一个数据库迁移** `migrations/003_customer.sql`，只新增列、约束和表，不改动已有行的取值；本次上线时已有的单子都没有客户信息（BR-3）。

## 2. 改哪些文件与顺序

按下面 5 步逐步实现、逐步提交（编码会话按验收标准在本地 `git commit`），每步结束时该步的测试与此前全部测试通过。

| 步 | 文件 | 改什么 | 对应 |
| --- | --- | --- | --- |
| 1 | `migrations/003_customer.sql`（新） | 第 3 节的列、约束与表 | FR-001、FR-008、BR-3 |
| 1 | `src/domain/customer.mjs`（新） | 第 4 节：`normalizePhone`、`customerProblems`、`phoneQuery`、`maskPhone` | FR-002、FR-011、FR-025 |
| 1 | `tests/unit/customer.test.mjs`（新） | 单元测试 | 第 10.1 节 |
| 2 | `src/server/input.mjs` | `parseNewOrder` 加客户姓名、电话校验（与其他字段问题一并列出）；新增 `parseCustomer` | FR-002、FR-034、AC-115 |
| 2 | `src/server/repo.mjs` | 读出客户两列；`insertOrder` 写客户两列；新增 `setCustomer`、`insertCustomerRecord`、`findCustomerRecords` | 第 5.2、5.3 节 |
| 2 | `src/server/api.mjs` | 新建写“新建时登记”记录；续寄复制客户信息并写“续寄时沿用原单”记录；新增补填/修改处理函数；详情与列表视图加 `customer`、`customerRecords` | FR-002～FR-010、AC11～AC14 |
| 2 | `src/server/app.mjs` | 新路由 `POST /api/orders/{id}/customer` | 第 5.3 节 |
| 2 | `tests/integration/customer.test.mjs`（新）；修改 `tests/integration/helpers.mjs`、`tests/integration/auth.test.mjs`（第 11 节） | 集成测试 | 第 10.2 节 |
| 3 | `src/server/api.mjs` | `LIST_QUERY` 加 `phone`、`pageSize`、`sort`；列表响应 `pageSize` 为所选条数 | FR-011～FR-019、FR-032、AC-113 |
| 3 | `src/server/repo.mjs` | 列表公共筛选条件加电话；`listOrders` 按 `pageSize`、`sort` 分页排序（参数缺省时与现在相同的 20 张，排序改为进园日从新到旧） | 第 6 节 |
| 3 | `tests/integration/list-query.test.mjs`（新）；修改 `tests/unit/query.test.mjs`（第 11 节） | 测试 | 第 10.1、10.2 节 |
| 4 | `src/server/xlsx.mjs`（新） | 最小 xlsx 写出（第 7.3 节） | FR-024、FR-027 |
| 4 | `src/server/repo.mjs`、`src/server/api.mjs`、`src/server/app.mjs` | `exportRows`；`EXPORT_QUERY`、`exportOrdersHandler`；路由级角色检查 `roles` 与前台直接打开时的拒绝页；导出路由排在单号详情路由之前；`handleApi` 增加发出原样字节的分支（第 7.1 节“路由与响应的发出”） | FR-022～FR-027、FR-031、FR-033 |
| 4 | `public/export-denied.html`（新） | 前台在浏览器里直接打开导出地址时显示的页面 | LF-023 |
| 4 | `tests/unit/xlsx.test.mjs`、`tests/integration/export.test.mjs`、`tests/support/xlsx-read.mjs`（新，测试用的 xlsx 读取：用 `node:zlib` 解 zip、取出各格的类型与文字，单元、集成、端到端共用） | 测试 | 第 10.1、10.2 节 |
| 5 | `public/app.js` | 电话规范化与校验（与服务端同样的消息）、`showPhone`（3-4-4 分段）、客户信息记录类别名称、记住/取回列表网址、退出时清除 | FR-009、FR-021、LF-005 |
| 5 | `public/orders.js` | 重写为本页内导航：电话查询框、两列、进园日排序、每页条数、带省略号的分页、导出（进度、完成、出错、离开提示） | FR-011～FR-030、LF-001～LF-012 |
| 5 | `public/new.js` | “客户”一组两栏，即时提示与服务端问题显示 | FR-002、LF-013、LF-014 |
| 5 | `public/order.js` | “客户信息”一节、补填/修改对话框、记录列表、“← 返回列表”、作废说明与续寄链/转苗圃记录下的注 | FR-005～FR-010、LF-015～LF-021 |
| 5 | `public/app.css` | 新增样式，沿用原型 `prototype/app.css` 的写法（`.none`、`.phone-txt`、`mark.hit`、`.export-panel`、`.bar`、`.cond-chips`、`.cust-box`、`.cust-empty`、`.list-foot`、`.gap`） | LF-001～LF-022 |
| 5 | `tests/e2e/customer.spec.mjs`、`tests/e2e/list-query.spec.mjs`、`tests/e2e/export.spec.mjs`（新）；修改 `tests/e2e/support/env.mjs`、`tests/e2e/new-order.spec.mjs`、`tests/e2e/number.spec.mjs`、`tests/e2e/renewal.spec.mjs`（第 11 节） | 端到端用例 | 第 10.3 节 |
| 5 | `docs/api.md`、`README.md` | 接口说明（第 5～7 节）；README 的寄养单对象示例与“列表”一句 | — |

`docs/dependencies.json` 本步骤只改依赖 `db` 的 `purpose` 一句（第 12 节），`docs/deployment.json`、`Dockerfile`、`.github/` 不变，`package.json` 不加依赖。

## 3. 数据模型（`migrations/003_customer.sql`）

只新增列、约束和表，不改动任何已有行；已有的寄养单两列都为空（BR-3）。

```sql
ALTER TABLE orders
  ADD COLUMN customer_name text,     -- 去掉首尾空白后的姓名，1～50 个字（按字符计）
  ADD COLUMN customer_phone text;    -- 去掉空白、空格和短横线后的 11 位数字，以 1 开头

ALTER TABLE orders
  ADD CONSTRAINT orders_customer_complete CHECK ((customer_name IS NULL) = (customer_phone IS NULL)),
  ADD CONSTRAINT orders_customer_name_length CHECK (customer_name IS NULL OR char_length(customer_name) BETWEEN 1 AND 50),
  ADD CONSTRAINT orders_customer_phone_format CHECK (customer_phone IS NULL OR customer_phone ~ '^1[0-9]{10}$');

CREATE TABLE customer_records (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders (id) ON UPDATE CASCADE ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('created', 'renewal', 'filled', 'edited')),
  recorded_on date NOT NULL,
  recorded_by text NOT NULL REFERENCES accounts (login),
  recorded_at timestamptz NOT NULL
);
CREATE INDEX customer_records_order_id_idx ON customer_records (order_id);
```

| 字段 | 取值 | 依据 |
| --- | --- | --- |
| `orders.customer_name` | 空，或去掉首尾空白后 1～50 个字的文字（`char_length` 按字符计，与 JS 按码点计一致） | FR-001、FR-002、A-2 |
| `orders.customer_phone` | 空，或 `^1[0-9]{10}$` | FR-001、FR-002 |
| `customer_records.kind` | `created` 新建时登记；`renewal` 续寄时沿用原单；`filled` 补填（这张单原来没有客户信息）；`edited` 修改（原来已有） | FR-008、R7 |
| `customer_records.recorded_on` | 办理当天（`ctx.today`，按苗圃所在地；续寄单记续寄办理的当天，不是所填的续寄日） | A-7、AC12（细化）“续寄办理日期” |
| `customer_records.recorded_by` | 办理的账号；页面显示其姓名 | FR-008 |
| `customer_records.recorded_at` | 办理时刻，用于“从新到旧”排序（同一时刻再按 `id` 倒序） | FR-008 |

- 记录表不存姓名、电话（FR-008“不记、也不显示修改前的内容”）。
- 转苗圃改主键时，`order_id` 随外键级联更新，记录留在这张单上（FR-004、AC13 细化“不新增记录”）。
- 单子不会被删除（没有删除接口）；`ON DELETE CASCADE` 只为端到端用例按苗圃清理自造数据时一并删掉记录（与 `pauses` 等表相同）。
- 电话查询不建索引：列表 SQL 的条件写法是“参数为空或匹配”，用不上索引；数据量是几千张的量级（意图“几千条”），全表比较代价很小（第 14 节 K-4）。

## 4. 领域规则（`src/domain/customer.mjs`，纯函数）

### 4.1 函数

| 函数 | 行为 | 依据 |
| --- | --- | --- |
| `normalizePhone(text)` | 去掉首尾空白，再去掉中间的空白字符与短横线 `-`（正则 `/[\s-]/g`，与原型 `normPhone` 相同） | FR-002、FR-011、R4 |
| `customerProblems({ customerName, customerPhone })` | 返回 `{ problems: [{ field, message }], value: { name, phone } }`；两项的问题都列出（先姓名后电话），没有问题时 `value` 为规范化后的值 | FR-002、FR-005、FR-034 |
| `phoneQuery(text)` | 查询框/查询参数：规范化后 4 位数字 → `{ mode: 'last4', digits }`；11 位数字 → `{ mode: 'full', digits }`；空 → `{ empty: true }`；其他 → `{ invalid: true }` | FR-011、FR-032 |
| `maskPhone(phone)` | `phone` 为空时 `''`；否则 `前 3 位 + '****' + 后 4 位`（如 `138****5678`）。导出写入单元格前调用，各导出共用 | FR-025、组织约定 |
| `sameCustomer(order, value)` | 单子现有姓名、电话与规范化后的新值都相同时为真 | FR-006、R8 |

页面显示用的“3-4-4 分段”（`138 1234 5678`）只在页面上做（`public/app.js` 的 `showPhone`），接口返回的电话是 11 位连写数字（FR-009、R3）。

### 4.2 校验消息原文（服务端与页面相同，取自原型 `prototype/app.js` 的 `checkName`、`checkPhone`）

| 字段 `field` | 情况 | `message` |
| --- | --- | --- |
| `customerName` | 缺少、`null`、空文字或只有空白 | `请填写客户姓名` |
| `customerName` | 不是文字（数字、数组、对象、布尔） | `客户姓名 必须是文字` |
| `customerName` | 去掉首尾空白后超过 50 个字（按 Unicode 码点计） | `客户姓名最多 50 个字，现在是 {n} 个字` |
| `customerPhone` | 缺少、`null`，或规范化后为空 | `请填写客户电话` |
| `customerPhone` | 不是文字 | `客户电话 必须是文字` |
| `customerPhone` | 规范化后含数字以外的字符 | `客户电话只能填数字` |
| `customerPhone` | 规范化后不是 11 位 | `客户电话应为 11 位手机号，现在是 {n} 位` |
| `customerPhone` | 11 位但不以 1 开头 | `客户电话应为 1 开头的 11 位手机号` |
| `customer` | 补填/修改时姓名、电话都与原来相同（规范化后比较） | `客户信息没有改动` |

- 每个字段只报第一条命中的问题（按表中顺序）。
- 消息不含用户输入的原值（SP-3）；“现在是 {n} 个字 / {n} 位”只含长度。
- 页面在保存失败提示的列表中显示为“客户姓名：{message}”“客户电话：{message}”（LF-014），对话框中显示为“没有保存：{message}；{message}”（LF-017）。

## 5. 接口契约（客户信息）

接口契约的位置：`docs/api.md`（实现第 5 步按第 5～7 节更新）。错误体、`problems: [{ field, message }]`、400 `VALIDATION_FAILED`、路径中的单号可为原单号、修改操作先锁行，都沿用现有约定。

### 5.1 公用对象

```
Customer = { name: string, phone: string }          // phone 为 11 位连写数字
CustomerRecord = {
  kind: "created" | "renewal" | "filled" | "edited",
  date: "YYYY-MM-DD",                                // 办理当天
  by: { name: string }                               // 办理人姓名
}
```

### 5.2 已有接口的变化

| 接口 | 变化 | 依据 |
| --- | --- | --- |
| `POST /api/orders` | 请求体增加必填 `customerName`、`customerPhone`（文字）；按 4.2 校验，问题与其他字段的问题一并列出（客户两项在前，其余顺序不变），400 `VALIDATION_FAILED`，不保存。保存时写入规范化后的值，并在同一事务里写一条 `created` 记录。201 `OrderDetail` | FR-002、FR-034、AC11、AC-115、AC-104 |
| `POST /api/orders/{id}/renewals` | 请求体不变。在已有的锁行事务里，续寄单复制原单此刻的 `customer_name`、`customer_phone`；原单有客户信息时给续寄单写一条 `renewal` 记录（办理人为续寄的账号、日期为当天），没有时两列为空、不写记录 | FR-003、AC12、A-1、AC-110 |
| `POST /api/orders/{id}/moves` | 不变：改主键时客户两列不动，记录随外键改号；不写记录 | FR-004、AC13 |
| `POST /api/test-support/legacy-orders`（只在测试环境） | 不变：不接受客户信息（请求体中的 `customerName`、`customerPhone` 按“契约以外的字段”丢弃），建出的旧单没有客户信息，用来造“上线前已有、还没补填”的单子 | BR-3、AC14、AC15、AC-106 |
| `GET /api/orders/{id}` 及所有返回 `OrderDetail` 的接口 | 增加 `customer: Customer \| null`（没有客户信息时 `null`）与 `customerRecords: CustomerRecord[]`（本单全部记录，按 `recorded_at` 从新到旧，同一时刻按 `id` 倒序） | FR-008、FR-009、FR-010 |
| `GET /api/orders` | `OrderSummary` 增加 `customer: Customer \| null`；查询参数见第 6 节 | FR-009、FR-010 |

### 5.3 新接口：补填或修改客户信息

`POST /api/orders/{id}/customer`

- 请求体：`{ customerName, customerPhone }`（文字）。
- 处理：在事务中按 `seq` 锁住这张单（`{id}` 可为原单号）→ 按 4.2 校验 → 与锁住后的现有值比较（R8）→ 更新两列 → 写一条记录：原来没有客户信息为 `filled`，原来有为 `edited`。
- 所有状态的单子都受理（含已结束、已作废），不经过 `stateConflict`；不改状态、日期、金额、结算快照与可办操作（FR-005、BR-2、AC-109）。
- 只改这一张单，不连带续寄链上的其他单（FR-007、AC-108）。
- 前台、主管都能办（P-1、P-2）。

| 结果 | HTTP | 内容 |
| --- | --- | --- |
| 保存成功 | 200 | 更新后的 `OrderDetail`（`customer` 为新值，`customerRecords` 第一条为本次） |
| 姓名或电话不合规则 | 400 `VALIDATION_FAILED` | `problems` 列出 `customerName`、`customerPhone` 各自的问题；单子不变，不写记录（ER-2） |
| 没有改动 | 400 `VALIDATION_FAILED` | `problems: [{ field: "customer", message: "客户信息没有改动" }]`；不写记录（ER-3、FR-006）。与现有“新的回园日期与原来相同，没有改变”同样按 400 处理 |
| 单号不存在 | 404 `ORDER_NOT_FOUND` | 现有处理（ER-8） |
| 未登录 | 401 `UNAUTHENTICATED` | 现有处理 |
| 请求体不是 JSON 对象等 | 400 `INVALID_JSON` / 413 / 415 | 现有处理 |

查询参数：不接受（现有“其他接口不接受任何查询参数”）。

## 6. 列表：电话条件、每页条数与排序（`GET /api/orders`）

### 6.1 查询参数

在现有 `status`、`nursery`、`q`、`page` 之后增加三个参数。检查顺序与报错规则沿用 `parseQuery`：按下表顺序报第一个问题，未识别的参数名最后报（`不认识的参数`），同一参数出现多次报 `只能出现一次`；400 `INVALID_QUERY`，附 `param`、`reason`，不回显原值。现有四个参数的规则不变（FR-015）。

| 参数 | 含义 | 允许的取值 | 缺省时 | 不合要求时 `reason` |
| --- | --- | --- | --- | --- |
| `phone` | 客户电话 | 去掉首尾空白、中间的空白与短横线后为 4 位数字（按末 4 位）或 11 位数字（按完整号码） | 不按电话筛选 | 空值或规范化后为空：`不能为空`（与 `nursery`、`q` 一致，FR-032 第 1 项）；其他：`应为完整的 11 位手机号或手机号后四位` |
| `pageSize` | 每页条数 | `20`、`50`、`100`（文字完全相同） | `20` | `必须是 20、50、100 之一` |
| `sort` | 排序 | `checkin_desc` 进园日从新到旧；`checkin_asc` 进园日从旧到新 | `checkin_desc` | `必须是 checkin_desc、checkin_asc 之一` |

不传这三个参数时：每页 20 张、进园日从新到旧、不按电话筛选（AC-113）。

### 6.2 响应

结构不变：`{ items, total, page, pageSize, pageCount, statusCounts, nurseries }`。变化：

- `pageSize` 为实际所选的条数（原来固定 20）；`pageCount = max(1, ceil(total / pageSize))`；页码大于总页数时 `items` 为空（现有规则）。
- `items[].customer` 见 5.2。
- `total`、`statusCounts` 都在电话、苗圃、单号条件下统计（FR-013、AC17）；`all` 含已作废（不变）。
- `nurseries` 不受条件影响（不变）。

### 6.3 实现（`src/server/repo.mjs`）

- 现有公共筛选条件 `LIST_BASE_WHERE`（苗圃、单号）加电话条件：
  - `mode: 'full'`：`o.customer_phone = $phoneFull`；
  - `mode: 'last4'`：`right(o.customer_phone, 4) = $phoneLast4`；
  - 没有客户电话（`NULL`）的单子在两种条件下都不匹配（FR-012、AC15）。
- `findOpenOrders`（进行中单子交给领域函数判断状态）、计数、筛选、分页用同一个条件，因此状态张数与电话条件一致（FR-013）；继续在现有的只读快照事务里完成（`withSnapshot`）。
- 排序：`checkin_desc` → `ORDER BY o.check_in DESC, o.seq DESC`；`checkin_asc` → `ORDER BY o.check_in ASC, o.seq DESC`。进园日相同的单子两种排序下都按登记先后倒序（FR-017、AC6 细化）。排序表达式按参数从两个固定字符串中选，不拼接用户输入。
- `listOrders(db, filters, seqs)` 的 `filters` 增加可选的 `phone`（`phoneQuery` 的结果）、`pageSize`（缺省 20）、`sort`（缺省 `checkin_desc`）。不传时只有默认排序改变，`tests/integration/db.test.mjs` 的调用不用改。
- `PAGE_SIZE` 常量改为 `PAGE_SIZES = [20, 50, 100]` 与缺省值 20。

## 7. 导出

### 7.1 接口：`GET /api/orders/export`

- **权限**：只有主管。路由表加 `roles: ['supervisor']`，`app.mjs` 在会话检查之后、查询参数检查之前判断，所以前台无论带什么参数都得到拒绝、不生成文件（FR-022、SP-4、AC16）。未登录与其他接口相同，401（P-3）。
- **查询参数**：`status`、`nursery`、`q`、`phone`、`sort`，允许的取值、缺省时的行为、不合要求时的 400 与列表完全相同（复用同一组参数定义，FR-033）。**不接受 `page`、`pageSize`**：导出不分页，带了按未识别参数返回 400 `INVALID_QUERY`、`reason` “不认识的参数”（与本服务“只接受自己声明的参数”一致，FR-033 第 2 项）。
- **处理**：在一个只读快照事务里，与列表相同地先判断进行中单子的状态，再按全部条件、所选排序取出全部单子（不分页、不设上限，FR-031），生成 xlsx。
- **成功响应**：200，正文为 xlsx 文件。

  | 响应头 | 值 |
  | --- | --- |
  | `Content-Type` | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` |
  | `Content-Disposition` | `attachment; filename="orders-YYYY-MM-DD.xlsx"; filename*=UTF-8''<“寄养单清单-YYYY-MM-DD.xlsx”的百分号编码>`（日期为苗圃所在地的今天，A-5、LF-022） |
  | `Content-Length` | 文件字节数（页面据此显示进度） |
  | `X-Export-Count` | 文件中的单子张数（页面“导出完成：…，共 N 张”用它） |
  | `Cache-Control` | `no-store` |

- **出错响应**（JSON 错误体，沿用现有格式）：

  | 情况 | HTTP | `code` / 内容 |
  | --- | --- | --- |
  | 未登录 | 401 | `UNAUTHENTICATED` |
  | 前台账号，请求头 `Accept` 不含 `text/html`（页面脚本、接口调用） | 403 | `FORBIDDEN_ROLE`，消息“只有主管能导出寄养单清单” |
  | 前台账号，`Accept` 含 `text/html`（在浏览器地址栏直接打开导出地址） | 403 | 返回 `public/export-denied.html`：标题“只有主管能导出寄养单清单”、说明“前台账号的列表上没有“导出 Excel”；直接打开导出地址也会被拒绝，不生成文件。”、链接“← 返回列表”（`/orders`）。纯静态页面，不含脚本（LF-023） |
  | 查询参数不合要求 | 400 | `INVALID_QUERY`，`param`、`reason` |
  | 生成出错 | 500 | `INTERNAL`（现有处理，记一条 `level: error` 日志，只记错误类别）；不返回部分文件（A-4、ER-7） |

- **日志**：沿用现有请求日志（方法、路由名 `/api/orders/export`、状态码、耗时）；不记查询参数、张数以外的内容，不记姓名、电话（SP-2）。

#### 路由与响应的发出（`src/server/app.mjs`，计划审查意见修订）

服务按路由表顺序取第一条路径匹配、方法相同的路由（`app.mjs:155-158`），而单号详情路由 `^/api/orders/([^/]+)$`（`app.mjs:33`）的路径模式也能匹配 `/api/orders/export`；现有 `handleApi` 一律按 JSON 发出响应（`app.mjs:133`）。因此：

1. **路由位置**：`API_ROUTES` 中新增一条 `{ method: 'GET', path: /^\/api\/orders\/export$/, name: '/api/orders/export', roles: ['supervisor'], query: api.EXPORT_QUERY, handler: api.exportOrdersHandler }`，放在 `GET /api/orders` 之后、`GET /api/orders/${ID}` 之前。这样 `GET /api/orders/export` 命中导出路由，请求日志的路由名也是 `/api/orders/export`（取第一条路径匹配的路由名）。其他方法（如 `POST /api/orders/export`）沿用现有规则得到 405。系统给的单号形如 `JY26…`，不会与 `export` 相同。集成测试 `export.test.mjs` 加一条：主管 `GET /api/orders/export` 得到 xlsx 而不是 404 `ORDER_NOT_FOUND`。
2. **角色检查**：`handleApi` 在会话检查、`ctx.account` 赋值之后，查询参数检查之前：路由带 `roles` 且账号角色不在其中时——请求头 `Accept` 含 `text/html` 的，以 403 发出静态文件 `export-denied.html`（用现有 `sendFile(res, name, status)`，它带 `SECURITY_HEADERS`；`public/` 下的 `.html` 文件启动时已载入 `files`）后返回；否则抛 `HttpError(403, 'FORBIDDEN_ROLE', '只有主管能导出寄养单清单')`，由现有错误处理按 JSON 发出。拒绝页的文字只用于导出这一条路由（`roles` 目前只有它用）。
3. **原样字节响应**：处理函数可以返回 `{ status, raw: Buffer, headers }`。`handleApi` 见到 `raw` 时执行 `res.writeHead(status, { ...SECURITY_HEADERS, 'Cache-Control': 'no-store', ...headers }); res.end(raw)`，沿用安全响应头（CSP、`X-Content-Type-Options: nosniff`、`Referrer-Policy`）；没有 `raw` 时仍按现有 `sendJson` 发出，其他接口不受影响。`Content-Type`、`Content-Disposition`、`Content-Length`、`X-Export-Count` 由导出处理函数放在 `headers` 里（见上表）。
4. 生成出错时处理函数在返回之前抛出，响应头尚未发出，现有错误处理照常发 500 JSON（不会出现半个文件）。

### 7.2 文件内容

- 一个工作表，名称“寄养单”。第 1 行表头：`单号`、`客户姓名`、`客户电话`、`苗圃`、`进园日`、`约定取回日`、`盆数`（A～G 列，FR-024、LF-022）。
- 第 2 行起每行一张单，顺序与所选排序相同（FR-023）：

  | 列 | 内容 | 单元格类型 |
  | --- | --- | --- |
  | A 单号 | 当前单号 | 文字 |
  | B 客户姓名 | 原样；没有客户信息时该格为空 | 文字 |
  | C 客户电话 | `maskPhone(phone)`，如 `138****5678`；没有时为空 | 文字 |
  | D 苗圃 | 当前苗圃代码 | 文字 |
  | E 进园日 | `YYYY-MM-DD` | 文字 |
  | F 约定取回日 | `YYYY-MM-DD` | 文字 |
  | G 盆数 | 整数 | 数字 |

- 所有文字格写成 xlsx 的“内联文字”（`t="inlineStr"`），不写公式元素，所以以 `=`、`+`、`-`、`@` 开头的姓名在 Excel 中显示为文字本身（FR-027、AC-114）。日期写成文字，Excel 不会改成本地日期格式。
- XML 中不允许出现的控制字符（U+0000～U+0008、U+000B、U+000C、U+000E～U+001F 与不成对的代理项）在写入前去掉，其余字符原样写入并做 XML 转义（T-4）。
- 已作废的单子在结果里的照常导出（意图假设 14）。

### 7.3 xlsx 写出（`src/server/xlsx.mjs`）

- `writeXlsx({ sheetName, header, rows })` → `Promise<Buffer>`；`rows` 为二维数组，格的值为文字、整数或 `null`（空格）。
- 生成 6 个部件并打成 zip：`[Content_Types].xml`、`_rels/.rels`、`xl/workbook.xml`、`xl/_rels/workbook.xml.rels`、`xl/styles.xml`（最小样式表：默认字体与一个表头加粗样式）、`xl/worksheets/sheet1.xml`（含列宽与冻结首行）。
- zip：每个部件用 `node:zlib` 的 `deflateRaw`（异步，不阻塞事件循环）压缩，CRC32 用模块内 256 项查表计算；写本地文件头、中央目录与目录结束记录（不使用 ZIP64；单个部件超过 4 GB 时抛错，按 500 处理）。
- 工作表 XML 按 1000 行一段拼接，每段之间让出事件循环（`await setImmediate`），几千张时不让其他请求等待（QB-2）。

### 7.4 页面上的导出（`public/orders.js`）

1. 主管点“导出 Excel”（不弹确认，R1）：记下此刻列表的条件（`status`、`nursery`、`q`、`phone`、`sort`）、“共 N 张”的 N 与条件标签，用 `AbortController` 发起 `fetch('/api/orders/export?…')`。
2. 进度区（LF-010）：标题行下方、列表卡片上方，`role="status"`、`aria-label="导出进度"`：粗体“正在导出 N 张寄养单……”、“已完成 {百分比}%”（按已收到字节数 / `Content-Length`；收到响应头之前为 0%）、条件标签、进度条、说明“导出的是点“导出 Excel”时的查询结果；这期间列表可以照常查询、翻页、点击。”。按钮变为不可用的“导出中……”。
3. 这期间换条件、翻页、换每页条数、排序都在本页完成（第 8.1 节），不影响进行中的导出（AC8 细化、AC10）。
4. 完成（LF-011）：同一位置显示“导出完成：{文件名}，共 {X-Export-Count} 张寄养单”、条件标签、“下载”主按钮（`<a download="{文件名}" href="blob:…">`，文件名取 `Content-Disposition` 的 `filename*`）与“关闭”按钮。“导出 Excel”恢复可用。“下载”只在本次停留在列表页期间可用（A-6），“关闭”或离开页面时释放临时链接。
5. 出错（ER-7）：同一位置 `role="alert"` 显示“导出没有完成，可以重新导出。”与“关闭”；不给出文件；“导出 Excel”恢复可用。
6. 离开（FR-029、LF-012、AC-107）：导出进行中，点击会离开列表页的链接或按钮（顶部导航“寄养单”“新建寄养单”、标题行“＋ 新建寄养单”、行内单号与“查看”、退出）时，先弹对话框（`role="dialog"`，名称“导出还没完成”）：正文“正在导出 N 张寄养单，离开列表页后导出会中断，需要回来重新导出。”，按钮“留在本页”“离开”。“留在本页”关闭对话框、导出继续；“离开”中止请求（`abort()`）后前往目标页面。浏览器自身的刷新、关闭、地址栏跳转、后退离开本页时，用 `beforeunload` 让浏览器弹出它自带的离开确认（文字由浏览器决定，同样有离开、取消两个选择）。这一收窄已由产品负责人接受（决定 DC-HT-DLV-20261229-184BF858056F-0001，“按你的推荐”），见第 14 节 K-2。
7. 按钮可用与否（FR-030、LF-009、AC-101）：主管的标题行右侧依次为“导出 Excel”“＋ 新建寄养单”；共 0 张，或电话输入不合要求、列表没有显示时，“导出 Excel”不可用，共 0 张时右侧有灰色小字“没有可导出的寄养单”。前台的页面上没有“导出 Excel”（LF-008）。

## 8. 页面改动（`public/`）

文字以规格为准，排版沿用已批准原型；原型顶部的演示条、“待定 R…”标记与浅黄底色不做（规格第 11 节）。日期显示仍用 `fd()`/`fmd()`（`Intl.DateTimeFormat`，`zh-CN`），不引入日期库。

### 8.1 列表（`orders.js`，重写）

| 项 | 做法 | 依据 |
| --- | --- | --- |
| 本页内导航 | 列表状态 = 网址参数（`status`、`nursery`、`q`、`phone`、`pageSize`、`sort`、`page`，与接口同名、原样转给 `GET /api/orders`）。换条件、翻页、换每页条数或排序时 `history.pushState` 新网址并重画；`popstate` 时按网址重画。打开页面时不改写网址（`/orders` 仍是 `/orders`） | FR-018、FR-028 |
| 回到第 1 页 | 改条件、每页条数、排序时去掉 `page` | FR-019、R5 |
| 默认值不进网址 | `pageSize=20`、`sort=checkin_desc` 时不写进网址 | FR-021 |
| 记住列表网址 | 每次重画后把 `location.pathname + location.search` 存入 `sessionStorage` 的 `pb_list_url` | FR-020 |
| 筛选区（LF-001） | 一行：客户电话查询框（`type=search`，`aria-label="按客户电话查找"`，占位“客户电话（完整手机号或后四位）”）、单号查找框、苗圃下拉框、“查找”、`role="status"` 的“共 N 张”；状态标签在上方 | LF-001 |
| 电话输入 | 提交时 `phoneQuery` 规范化：空 → 去掉 `phone`；4 或 11 位数字 → 网址写规范化后的数字；其他 → 不发请求，显示 LF-006 的出错状态（输入框 `aria-invalid="true"`、红色提示 `role="alert"`“客户电话：请输入完整的 11 位手机号，或手机号后四位。没有查询，列表暂不显示。”，不显示表格与底部行，标签张数显示“–”）。网址中直接带了不合要求的 `phone` 时，接口返回 400 `param: phone`，显示同样的出错状态；其他参数出错沿用现有提示 | FR-011、AC3（细化）、LF-006 |
| 表格（LF-002） | 列：单号、客户姓名、客户电话、苗圃、进园日、约定取回日、盆数、状态、说明、最近通知、查看。电话按 3-4-4 分段（`showPhone`）；按电话查到时匹配部分用 `<mark>` 突出（原型已画出）；没有客户信息的两格显示灰色“未登记” | LF-002、LF-005、FR-010 |
| 进园日列头 | 列头内为按钮“进园日 ↓/↑”（`aria-sort` 为 `descending`/`ascending`），点一下切换排序 | LF-003 |
| 底部一行（LF-004） | “排序”下拉框（`aria-label="排序"`，选项“进园日从新到旧”“进园日从旧到新”）、“每页 [20/50/100] 张”下拉框（`aria-label="每页条数"`）、“第 n / N 页”；多于 1 页时右侧 `nav aria-label="分页"`：上一页、页码（首页、尾页、当前页前后两页，其间“…”）、下一页；页码链接 `aria-label="第 n 页"`（沿用） | LF-004 |
| 没有结果 | 有电话条件时（LF-007）：“没有客户电话为 {号码} 的寄养单”（后四位时“没有客户电话为后四位 {四位} 的寄养单”），下注“还没有补填客户信息的单子按电话查不到，可以改按单号查找。”与“清除查询条件”；没有电话条件时沿用现有文字 | LF-007、AC3 |
| 新建后的提示 | 沿用 `takeFlash`：提示系统给的单号与状态；新单在当前页时高亮 | AF-2、A-3 |
| 导出 | 第 7.4 节 | FR-022～FR-030 |

### 8.2 新建（`new.js`）

- 单号一栏之下、苗圃等字段之上加“客户”一组两栏（LF-013）：带标签的输入框“客户姓名”（下注“1～50 个字”）、“客户电话”（`inputmode="tel"`，占位“11 位手机号”，下注“1 开头的 11 位手机号，可用于按电话查单”）。标签带必填星号，星号不进可见名称（`aria-hidden`）。
- 提交时页面先按 4.2 检查（只为提示）；有问题时输入框标出错、框下显示原因，顶部 `role="alert"` 的“没有保存，请修改以下问题”中以“客户姓名：…”“客户电话：…”列出，与其他字段的问题一起（LF-014）。保存以服务端为准，服务端返回的 `customerName`、`customerPhone` 问题同样显示到对应框下。
- 请求体带 `customerName`（输入原文）、`customerPhone`（输入原文），由服务端规范化。

### 8.3 详情（`order.js`）

| 项 | 做法 | 依据 |
| --- | --- | --- |
| 返回列表 | 左上链接文字改为“← 返回列表”，`href` 取 `sessionStorage` 的 `pb_list_url`，没有时 `/orders`；找不到单子时的“返回列表”按钮同样 | FR-020、LF-021 |
| “客户信息”一节 | 左栏最上方、“基本信息”之上，`section aria-label="客户信息"`。有客户信息时：标题右侧按钮“修改”；并排“客户姓名”“客户电话”（3-4-4 分段） | LF-015 |
| 没有客户信息 | 显示“这张单还没有客户信息，按电话查不到；导出时客户姓名、客户电话两列为空。”与按钮“补填客户信息”；标题右侧没有“修改” | FR-010、LF-016 |
| 记录 | 小标题“修改记录”，列表 `aria-label="客户信息记录"`，按接口顺序（从新到旧）每条左侧“新建时登记客户信息”/“续寄时沿用原单客户信息”/“补填客户信息”/“修改客户信息”，右侧“{办理人} · {日期}”；没有记录时不显示小标题 | FR-008、LF-015 |
| 补填/修改对话框 | `role="dialog"`，名称“补填客户信息”或“修改客户信息”；标题“补填客户信息 · {单号}”/“修改客户信息 · {单号}”；输入框“客户姓名”“客户电话”（修改时预填现有内容）及下注；说明“保存后记录办理人（{姓名}）和日期（{日期}）；只改这一张单，不连带修改续寄链上的其他单。”；按钮“取消”“保存”。不合规则时对话框顶部 `role="alert"`“没有保存：{原因}”，没有改动时“客户信息没有改动，没有保存。”；都不关闭对话框 | FR-005、FR-006、LF-017 |
| 保存后 | 关闭对话框、用返回的详情重画，顶部 `role="status"`“客户信息已保存。按这个电话可以在列表查到这张单。” | LF-018 |
| 作废说明 | 加一行“客户信息照常可以补填、修改。” | LF-019 |
| 续寄链、转苗圃记录 | 下注“续寄单沿用原单的客户姓名和电话；之后修改其中一张，不连带修改另一张。”“转苗圃不改变客户姓名和电话。” | LF-020 |
| 其余各节 | 不变 | AF-8 |

### 8.4 公用（`app.js`）

- `normPhone`、`checkName`、`checkPhone`（消息同 4.2）、`phoneMode`（同 `phoneQuery`）、`showPhone`（3-4-4 分段，返回文本）、`RECORD_LABELS`。
- `rememberListUrl()`、`listUrl()`；`logout()` 先 `sessionStorage.removeItem('pb_list_url')`（FR-021、AC-111）。

## 9. 可测性约定

沿用系统现状“可测性约定”的全部内容（控件角色与名称、测试时钟、旧单造数入口、造数与清理、测试身份、端到端运行方式），下面只写本次新增与改变的部分。

### 9.1 接口契约的位置

`docs/api.md`（第 5～7 节的内容在实现第 5 步写入；“查询参数”表中 `GET /api/orders` 加 `phone`、`pageSize`、`sort`，新增 `GET /api/orders/export` 一行）。

### 9.2 关键控件的无障碍角色与可见名称（新增或改变）

| 页面 | 控件（角色：名称） |
| --- | --- |
| 列表 · 标题行 | 按钮：导出 Excel（只有主管；不可用时 `disabled`，导出中名称为“导出中……”）；共 0 张时旁边文字“没有可导出的寄养单”；链接：＋ 新建寄养单（沿用） |
| 列表 · 筛选区 | 搜索框：按客户电话查找（新）、按单号查找（沿用）；下拉框：苗圃；按钮：查找；`role=status` 的“共 N 张”（沿用，位置移到筛选区）；电话不合要求时 `role=alert` 的提示，搜索框 `aria-invalid="true"` |
| 列表 · 表格 | 表格“寄养单列表”（沿用），列头新增“客户姓名”“客户电话”；“进园日”列头内按钮“进园日 ↓”/“进园日 ↑”，列头 `aria-sort`；没有客户信息的格文字“未登记” |
| 列表 · 底部 | 下拉框：排序（选项“进园日从新到旧”“进园日从旧到新”）、每页条数（选项 20、50、100）；文字“第 n / N 页”；导航“分页”内链接“上一页”“下一页”“第 n 页”（沿用名称），当前页 `aria-current="page"` |
| 列表 · 导出 | `role=status`、`aria-label="导出进度"` 的区域：进行中“正在导出 N 张寄养单……”与“已完成 x%”；完成后“导出完成：{文件名}，共 N 张寄养单”、链接“下载”（带 `download` 属性）、按钮“关闭”；出错时 `role=alert`“导出没有完成，可以重新导出。” |
| 列表 · 离开提示 | 对话框“导出还没完成”，按钮“留在本页”“离开” |
| 新建 | 输入框：客户姓名、客户电话（`getByLabel` 可取）；保存失败 `role=alert` 中的“客户姓名：…”“客户电话：…” |
| 详情 | 区域“客户信息”：文字“客户姓名”“客户电话”及其值；按钮“修改”或“补填客户信息”；列表“客户信息记录”（每项为类别文字与“{办理人} · {日期}”）；链接“← 返回列表” |
| 详情 · 对话框 | 对话框“补填客户信息”/“修改客户信息”：输入框“客户姓名”“客户电话”，按钮“取消”“保存”；`role=alert` 的“没有保存：…”或“客户信息没有改动，没有保存。”；保存后页面顶部 `role=status`“客户信息已保存。按这个电话可以在列表查到这张单。” |
| 导出拒绝页 | 前台在浏览器打开 `/api/orders/export` 时：标题“只有主管能导出寄养单清单”，链接“← 返回列表” |

一个页面上可能同时有几个 `role=status`（“共 N 张”、导出进度、新建后的提示），用例按名称或文字限定后再取。

### 9.3 造数与清理

- **有客户信息的单子**：经公开接口 `POST /api/orders` 造。`tests/e2e/support/env.mjs` 的 `orderBody` 默认带 `customerName: '核验客户{用例码}'` 与 `customerPhone: phoneFor(code)`；新增 `phoneFor(code, n = 0)`：`1` + 由本次运行号、用例码、序号算出的 10 位数字，本次运行内唯一，避免与测试库中其他单子撞号。
- **没有客户信息的单子**（上线前已有、还没补填的单子，AC14、AC15、AC-106、AC-109、AC-110）：经现有的只在测试环境开放的旧单造数入口 `createLegacyOrder` 造（它不接受客户信息，第 5.2 节）。不新增入口、不新增开关。
- **续寄、转苗圃、作废、出园**：经现有公开接口，“今天”用测试时钟。
- **5000 张单子**（AC10、QB-1）：新增 `createManyOrders(code, n, { nurseries = 8 })`，经公开接口 `POST /api/orders` 以 8 路并发创建，每路用自己的苗圃代码 `nurseryFor(code) + 1..8`（单号流水按苗圃分开计数，避免 8 路排队等同一个计数行）；查询时用单号查找 `q = nurseryFor(code)` 把这 5000 张圈在一起。约 1 分钟（H-3）。核验会话同样可以这样经公开接口造：前台或主管账号，8 路并发，每张单的请求体同 `orderBody`。
- **清理**：沿用 `cleanup(code)`（按苗圃代码前缀与旧单前缀删 `orders`，盆栽、通知、暂停、转苗圃记录与新表 `customer_records` 都随外键级联删除，第 3 节）。
- 集成测试：沿用每次独立 schema；`tests/integration/helpers.mjs` 的 `orderBody` 默认带客户姓名与电话（第 11 节），没有客户信息的单子用旧单造数入口或直接写库造。

### 9.4 测试身份与核验账号

不变，不新增：验收涉及前台与主管两种身份。

| 身份 | 固定登录名 | `testIdentities` 机密名 | 建立方式 |
| --- | --- | --- | --- |
| 前台 | `e2e-frontdesk`（姓名“核验前台”） | `E2E_FRONTDESK_PASSWORD` | `testEnvironmentSetupCommands`（`scripts/provision-test-accounts.mjs`，沿用） |
| 主管 | `e2e-supervisor`（姓名“核验主管”） | `E2E_SUPERVISOR_PASSWORD` | 同上 |

### 9.5 公开观察点

| 观察点 | 从哪里读 | 取值 |
| --- | --- | --- |
| 单子的客户信息 | 详情 `customer`；列表 `items[].customer` | `{ name, phone }`（11 位连写）或 `null` |
| 客户信息记录 | 详情 `customerRecords[]` 的 `kind`、`date`、`by.name` | `created` / `renewal` / `filled` / `edited`，从新到旧 |
| 列表所用的每页条数、页数、张数 | 列表响应 `pageSize`、`pageCount`、`total`、`statusCounts` | `pageSize` 为 20 / 50 / 100 |
| 导出的文件 | `GET /api/orders/export` 的正文（xlsx）与响应头 `X-Export-Count`、`Content-Disposition` | 第 7.1、7.2 节 |
| 页面上 | 第 9.2 节的控件与文字 | — |

### 9.6 端到端用例怎么运行

沿用：`npx playwright test -c tests/e2e/playwright.config.mjs`（需要 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_CLOCK_TOKEN`、两个核验账号口令、`AIDH_DEP_DB_*`；全新检出时配置文件自举安装依赖）。本次新用例在 `tests/e2e/customer.spec.mjs`、`list-query.spec.mjs`、`export.spec.mjs`，标题以“004 ”开头，可用 `-g "004 "` 单独运行；标题不含冒烟集的筛选串（第 10.3 节）。每个用例用自己的苗圃代码与旧单前缀造数、结束时清理，互不依赖，可重复执行。

测试执行条件（由测试代码自备）：

- **观察“导出进行中”**：导出在几百毫秒内就会完成。用例用 Playwright 的 `page.route('**/api/orders/export**', …)` 把导出响应扣住（等用例发信号后再 `route.continue()`），在扣住期间翻页、换条件、点链接，检查进度区与离开提示（AC10、AC-107、AC8 细化）。核验会话的临时驱动脚本可以同样做。
- **读取下载的文件**：Playwright 的 `download.path()` 拿到文件后，用 `tests/support/xlsx-read.mjs`（只用 `node:zlib`）读出各格的类型与文字。核验会话没有仓库代码时，可以用 Python 标准库 `zipfile` 读 `xl/worksheets/sheet1.xml`：文字格为 `<c t="inlineStr"><is><t>…</t></is></c>`，数字格为 `<c><v>…</v></c>`，没有 `<f>`（公式）元素。

### 9.7 只能由开发者测试证明、或要在验收时由人确认的验收标准（核验时记为测试缺口 `test-gap`）

| 内容 | 为什么页面与公开接口验证不了 | 由什么证明 |
| --- | --- | --- |
| AC7、AC-114 中“用 Excel 直接打开”“Excel 打开后该格显示 =1+1” | 测试环境与核验会话里没有 Excel，只能按 OOXML 结构检查文件（文字格为内联文字、没有公式元素、UTF-8） | `tests/unit/xlsx.test.mjs`、`tests/integration/export.test.mjs` 检查结构；验收（G4）时由产品负责人用 Excel 打开一次导出文件确认 |
| AC-112 服务日志中没有客户姓名、电话与所查的后四位 | 核验只能操作页面与公开接口，读不到服务日志 | `tests/integration/customer.test.mjs` 的 AC-112 用例：用 `setLogSink` 收集新建、补填、修改、按电话查（完整与后四位）、导出全过程的日志并断言不含这些文字 |

## 10. 怎么证明做对

测试名用中文描述业务规则，带验收标准编号；新用例标题以“004 ”开头。

### 10.1 单元测试（`tests/unit/`）

`customer.test.mjs`：
- `normalizePhone`：“138-1234-5678”“138 1234 5678”“ 13812345678 ”都得到 `13812345678`（AC-102）。
- `customerProblems`：4.2 节每一行的消息原文；姓名 50 个字通过、51 个字报“现在是 51 个字”（含汉字与表情符号，按码点计）；两项都错时两条都列出；不合规则的消息不含输入原值（SP-3）。
- `phoneQuery`：`5678`、`56-78` → 后四位；11 位 → 完整；`''`、`'  '` → 空；6 位、10 位、12 位、含字母 → 不合要求（AC2 细化、AC3 细化）。
- `maskPhone`：`13812345678` → `138****5678`；`null` → `''`（AC9）。
- `sameCustomer`：只差首尾空白、电话中的空格与短横线时为相同（AC-105）。

`xlsx.test.mjs`（用 `tests/support/xlsx-read.mjs` 读回）：
- 6 个部件齐全、`[Content_Types].xml` 声明正确、zip 每项 CRC 正确；表头 7 列逐字相同；文字格为内联文字、没有公式元素；`=1+1`、`+1`、`-1`、`@x` 原样读回为文字（AC-114）；中文原样读回（AC7）；控制字符被去掉、`<&>"` 被转义后读回原字；盆数为数字格；空格（`null`）没有值。

`query.test.mjs`（修改一处，第 11 节）：`phone`、`pageSize`、`sort` 的缺省值与每种不合要求的 `reason`；参数报错顺序（`phone` 在 `page` 之后、`pageSize`、`sort` 之前）。

### 10.2 集成测试（`tests/integration/`，进程内启动服务、连真实数据库）

`customer.test.mjs`：
- AC11、AC-115：新建不带客户信息、带空白、51 个字、10 位、带字母、`0` 开头、数字类型时 400，`problems` 各含对应原文，与 `nursery` 等字段问题一并列出，单子不保存（库中张数不变）；“138-1234-5678”保存为 `13812345678`，详情与列表 `customer` 为所填值；`customerRecords` 为一条 `created`（AC-104）。
- AC12、AC-110：续寄单 `customer` 与原单相同，`customerRecords` 为一条 `renewal`，日期为办理当天（测试时钟指定）、办理人为续寄的账号；原单没有客户信息时续寄单 `customer: null`、没有记录。
- AC13：转苗圃后 `customer` 不变，记录条数不变；按电话查到新单号；用原单号补填也成功（ER-8）。
- AC14、AC-104：旧单补填 → `filled`；再改两次 → `edited`、`edited`；顺序为从新到旧；记录里没有姓名、电话字段。不合规则时 400、两列与记录都不变。
- AC-105：只差空白、空格、短横线时 400 `customer`“客户信息没有改动”，记录不增加。
- AC-108：改续寄链上一张单，另一张的 `customer` 与记录不变。
- AC-109、BR-2：已结束、已作废的单子能补填；补填前后详情中除 `customer`、`customerRecords` 外的字段（状态、日期、结算、`actions`）逐字段相同。
- 数据库约束：直接写库时只有姓名没有电话、电话不合格式、姓名 51 个字都被约束拒绝。
- AC-112：见 9.7。

`list-query.test.mjs`：
- AC1、AC2、AC15、AC-102：同一电话 3 张单（含续寄单、已作废单）按完整号码全部查到、其他电话不出现；后四位相同的两位客户都查到；`phone=138-1234-5678`（编码后）与 `13812345678` 结果相同；没有客户信息的单子按任何电话都查不到。
- AC3：查不到时 `total: 0`、`items: []`。
- AC4：`pageSize=50` 时 `pageSize: 50`、每页不超过 50 张、`pageCount` 与 `total` 一致。
- AC5：电话、状态、苗圃、单号与 `pageSize`、`sort` 同时给出时，逐页取完的并集等于全部满足条件的单子，没有重复。
- AC6：进园日不同的单子默认从新到旧、`sort=checkin_asc` 从旧到新，跨页顺序连续；进园日相同的两种排序下都是后登记的在前。
- AC17、FR-013：电话 + 苗圃 + 单号时 `statusCounts` 各项等于逐个状态筛出的张数；`all` 含已作废。
- AC-113：`phone=123456`、`phone=`、`pageSize=30`、`sort=xyz`、`phone` 出现两次时 400，`param` 正确、正文不含所传的值、不返回 `items`；三个参数都不传时 `pageSize: 20`、按进园日从新到旧、不按电话筛选。
- 回归：不带新参数时，现有 `tests/integration/orders.test.mjs` 的列表用例照常通过（第 11 节说明为何不用改）。

`export.test.mjs`：
- AC16、SP-4：前台请求 403 `FORBIDDEN_ROLE`“只有主管能导出寄养单清单”，即使参数不合要求也是 403；带 `Accept: text/html` 时 403 且正文为拒绝页（含“只有主管能导出寄养单清单”“← 返回列表”）；未登录 401。
- AC7、AC8、AC9、AC15、AC-114：主管按电话 + 状态 + 苗圃 + 单号导出，文件行数 = 同样条件下列表的 `total` = `X-Export-Count`；单号集合与顺序等于列表逐页取完的结果；电话列为 `138****5678` 形式；没有客户信息的行 B、C 两格为空；已作废的单子在内；日期为 `YYYY-MM-DD` 文字、盆数为数字；`Content-Disposition` 的文件名为“寄养单清单-{今天}.xlsx”。
- 路由顺序与响应发出：主管 `GET /api/orders/export` 得到 200 xlsx（不是 404 `ORDER_NOT_FOUND`），响应头含 `SECURITY_HEADERS` 三项与 `Cache-Control: no-store`；前台拒绝页响应同样带安全响应头；请求日志的路由名为 `/api/orders/export`；`POST /api/orders/export` 为 405。
- FR-033、AC-113：`page=1`、`pageSize=20` 时 400“不认识的参数”；`phone=12345` 时 400 `param: phone`。
- AC10、QB-1：直接写库造 5000 张（同一个苗圃代码），导出得到 5000 行；记录生成耗时（只记录，不作断言，H-2）。

### 10.3 端到端用例（Playwright，经页面操作）

**标题不与冒烟集的筛选串重合**（计划审查意见修订）：冒烟集（`.ai-delivery/smoke/index.json`，受保护、本交付不改）按 `-g` 子串筛选：SMK-001 `"AC14"`、SMK-002 `"AC10"`、SMK-003 `"002 AC-9"`、SMK-004 `"002 AC-4"`，目前各只命中已有用例（`tests/e2e/renewal.spec.mjs:8`、`tests/e2e/transfer.spec.mjs:35` 等）。本次新端到端用例的标题一律不得包含这四个子串，因此意图的 AC10、AC14 在标题里写成 `004 AC-10`、`004 AC-14`（加短横线，不含 `AC10`、`AC14`）。其余新标题（`004 AC1`～`004 AC17` 中的其他编号与 `004 AC-101`～`004 AC-115`）已逐个核对不含这四个子串（例如 `AC-104`、`AC-114` 不含 `AC10`、`AC14`）。实现完成时以 `npx playwright test -c tests/e2e/playwright.config.mjs --list -g "AC14"`（以及 `"AC10"`、`"002 AC-9"`、`"002 AC-4"`）核对：列出的用例与改动前相同。这样冒烟的范围与用时（各几秒）不变，也不依赖导出功能。

| 用例（标题前缀） | 做什么 |
| --- | --- |
| `004 AC11` | 前台新建：不填客户信息、电话填 10 位、姓名 51 个字时不保存，框下与顶部提示原文；电话填“138-1234-5678”保存成功，列表该行与详情显示“138 1234 5678”，详情记录“新建时登记客户信息 · 核验前台 · {日期}” |
| `004 AC12`、`004 AC-110` | 续寄后续寄单详情显示同样的客户信息与“续寄时沿用原单客户信息”；按该电话查询原单与续寄单都列出；旧单续寄后续寄单显示“未登记” |
| `004 AC13` | 转苗圃后客户信息不变、记录不增加；按电话查到新单号 |
| `004 AC-14`、`004 AC-104`、`004 AC-105`、`004 AC-106` | 旧单列表显示“未登记”，详情显示说明与“补填客户信息”；补填不合规则时对话框提示；补填后显示内容、办理人与日期，按电话在列表查到；再修改两次，记录从上到下“修改”“修改”“补填”；不改内容保存提示“客户信息没有改动，没有保存。” |
| `004 AC-108`、`004 AC-109` | 改续寄链一张单不影响另一张；已作废单详情有“客户信息照常可以补填、修改。”且能补填，状态与结算明细不变 |
| `004 AC1`、`004 AC2`、`004 AC3`、`004 AC-102` | 完整号码、后四位（含“56-78”）、粘贴带短横线的号码查询；查不到时“共 0 张”与 LF-007 文字；输入 6 位时 LF-006 提示、不显示表格、“导出 Excel”不可用 |
| `004 AC4`、`004 AC5`、`004 AC6` | 25 张进园日各不相同的单：每页 20 → 2 页；改 50 → 1 页、回到第 1 页；设电话、状态、苗圃、单号与排序后翻页，条件与选择保持、每行满足条件；点进园日列头切换排序、跨页顺序随之改变、回到第 1 页 |
| `004 AC17` | 电话 + 苗圃 + 单号时各状态标签张数与点开后的行数一致 |
| `004 AC-103`、`004 AC-111` | 设好条件翻到第 2 页，打开详情点“← 返回列表”回到同样的条件、页码、每页条数与排序；退出再登录、或从顶部导航打开列表时恢复每页 20、从新到旧 |
| `004 AC16` | 前台列表没有“导出 Excel”；前台在浏览器打开 `/api/orders/export` 看到“只有主管能导出寄养单清单”，没有下载事件；主管能看到并使用 |
| `004 AC7`、`004 AC8`、`004 AC9`、`004 AC15`、`004 AC-114` | 主管在跨 3 页的条件下导出：下载的文件行数等于“共 N 张”、单号集合与顺序等于逐页看到的；电话脱敏、页面同一张单显示完整号码；没有客户信息的行 B、C 为空；姓名“=1+1”的格为文字 |
| `004 AC-10`、`004 AC-101`、`004 AC-107` | 造 5000 张后主管导出（扣住响应）：进度区“正在导出 5000 张寄养单……”、按钮“导出中……”不可用；扣住期间翻页、换每页条数、点状态标签照常；点“查看”弹“导出还没完成”，“留在本页”后导出继续，放行后“导出完成”、下载得到 5000 行；再次导出时选“离开”进入详情页、没有下载；共 0 张时按钮不可用并注明“没有可导出的寄养单” |

### 10.4 现有测试

单元、集成、端到端（含冒烟集 SMK-001～SMK-004 引用的用例）全部保留并通过；只按第 11 节修改。

## 11. 要修改的已有测试

只做下面列出的修改；测试名（含冒烟集引用的标题“AC14”“AC10”“002 AC-9”“002 AC-4”）一律不改，断言内容不放宽。

| 文件 | 改什么 | 理由 |
| --- | --- | --- |
| `tests/integration/helpers.mjs` | `orderBody()` 默认加 `customerName: '测试客户'`、`customerPhone: '13800000000'`（调用处可覆盖） | 新建改为客户两项必填（FR-002）；不改的话所有经 `orderBody` 新建的集成用例都会 400 |
| `tests/integration/auth.test.mjs` | “TG-1 日志里不含口令、单号、姓名”中手写的新建请求体加 `customerName`、`customerPhone`，并在原有断言之外加断言：日志不含这两个值 | 同上；同时顺带守住 SP-2 |
| `tests/unit/query.test.mjs` | “列表参数缺省值”的期望值加上 `phone: null`、`pageSize: '20'`、`sort: 'checkin_desc'` | `LIST_QUERY` 增加了三个参数（FR-032），`parseQuery` 的结果多三项；原有四项的期望不变 |
| `tests/e2e/support/env.mjs` | `orderBody` 默认加 `customerName`、`customerPhone: phoneFor(code)`；新增 `phoneFor`、`createManyOrders`（第 9.3 节） | 同上；造数 |
| `tests/e2e/new-order.spec.mjs` | `fillForm` 加填“客户姓名”“客户电话”；用例“AC15 新建保存后出现在列表中，状态为“在养””中断言盆数的 `row.getByRole('cell').nth(4)`（第 39 行）改为 `nth(6)`，期望值 `'2'` 不变 | 新建页两项必填，不填保存不了；列表在单号后插入“客户姓名”“客户电话”两列（LF-002），盆数从第 5 格移到第 7 格，原序号 4 变成“进园日”。只改取哪一格，期望值不变，不是放宽断言。其他已有用例的 `getByRole('cell').nth(…)` 都取详情页、结算表的格（`billing`、`pause`、`rules`、`transfer`），不受列表改列影响（已核对） |
| `tests/e2e/number.spec.mjs` | `createViaPage` 加填“客户姓名”“客户电话”（“002 AC-9”，冒烟 SMK-003，只加填写，标题与断言不变） | 同上 |
| `tests/e2e/renewal.spec.mjs` | 第 72～78 行经新建页建单处加填“客户姓名”“客户电话” | 同上 |

预计不需要改的（已核对）：

- 列表默认排序改为按进园日：现有列表用例里比较先后的单子进园日都相同（`tests/integration/orders.test.mjs` AC-103、`tests/integration/void.test.mjs` 002 AC11、`tests/e2e/list.spec.mjs` AC-103 都用同一进园日），进园日相同按登记先后倒序，结果与现在相同；其余 `.first()` 断言只有一行结果。
- `tests/integration/db.test.mjs` 调 `repo.listOrders` 不带新参数，缺省值保持兼容（第 6.3 节），它比较的是集合与状态，不看顺序。
- 列表页改为本页内导航后，现有端到端用例用的控件名称（“按单号查找”“苗圃”“查找”“共 N 张”的 `role=status`、“分页”中的“第 n 页”、表格“寄养单列表”、状态标签）都保留；没有客户电话条件时查不到的文字沿用现有原文。

实现中如果还有已有用例因本次改动失败，不改它们的期望，提交已做的改动后按 replan 处理。

## 12. 依赖与部署声明

- **依赖声明** `docs/dependencies.json`：外部依赖仍只有 `db`（PostgreSQL，推荐 `container`，探测脚本 `scripts/probe-db.sh`），不新增依赖、不改接入字段与约束、不改 `secrets`。只把 `db` 的 `purpose` 补上它还保存“客户姓名与电话、客户信息记录（004 编码计划第 3 节）”。本步骤已修改该文件。
- **部署声明** `docs/deployment.json`：不变（服务 `web`、端口 8080、`/healthz`、`testEnvironmentSetupCommands`、`testIdentities` 的两个核验账号口令、`operations.errorLogRules` 中 `level` 为 `error` 的规则）。迁移 `003_customer.sql` 由服务启动与测试环境准备命令照常执行（`src/server/main.mjs`、`scripts/provision-test-accounts.mjs`）。本次不新增会写 `error` 日志的路径：导出生成出错经现有 500 处理记一条 `level: error`、只含错误类别的日志，已被现有规则覆盖。
- 不新增环境变量、配置项、测试身份；`package.json` 不加运行时或开发依赖（xlsx 自己写，T-3）。
- **开发者命令**：`.ai-delivery/features/004-v1/runtime/deployment.json`，本步骤已写出：

| 类别 | 命令 | 全量运行一次的大致用时 |
| --- | --- | --- |
| `developerSetupCommands` | `npm ci --no-audit --no-fund` | 约 30 秒 |
| `staticAnalysis` | `git ls-files -z '*.mjs' '*.js' \| xargs -0 -r -n1 node --check` | 约 5 秒 |
| `build` | `node --input-type=module -e "await import('./src/server/app.mjs')"` | 约 2 秒 |
| `developerTests` | `node --test tests/orders.test.mjs tests/unit/` | 约 6 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests/integration/` | 约 1.5 分钟（含写库造 5000 张的导出用例） |
| `functionalTests` | `npm ci --no-audit --no-fund && npx playwright test -c tests/e2e/playwright.config.mjs` | 约 4～5 分钟（含安装与 AC10 经接口造 5000 张约 1 分钟，4 个 worker） |

## 13. 自行决定的技术做法与理由

| 编号 | 做法 | 理由 |
| --- | --- | --- |
| T-1 | 导出由服务端一次生成整个文件，页面用 `fetch` 在后台取回、按字节显示进度，完成后用浏览器内的临时链接给出“下载” | 满足 R1（后台生成、显示进度、完成后给出下载、期间列表可用、离开即作废）所需的最少部件：不需要服务端保存导出任务、不需要轮询接口，也不会在服务端留下文件。已在本会话用 Chromium 验证：在本项目现有的 `Content-Security-Policy: default-src 'self'` 下，`<a download>` 指向 `blob:` 地址能正常下载、文件名为中文（一次性脚本，已删除） |
| T-2 | 列表页改为本页内导航（`pushState` + `fetch` + 重画），网址参数与接口参数同名 | 整页跳转会中断进行中的导出（QB-2、R1）；网址仍完整表达列表状态，刷新、后退、书签照常 |
| T-3 | 导出格式用 xlsx，自己写最小的写出模块，不引入第三方库 | csv 在 Excel 中会把 `=1+1` 当公式、把 `2027-01-08` 改成本地日期格式，满足不了 FR-024、FR-027；xlsx 的内联文字格两者都能满足。常见的 xlsx 库体积大（含读取、样式、公式等本次用不到的功能），本次只需写一个固定格式的工作表，约 150 行，依赖只有 Node 自带的 `zlib` |
| T-4 | 写 xlsx 时去掉 XML 不允许的控制字符 | 这类字符会使文件损坏、Excel 打不开；它们在页面上本来就不可见，去掉不改变可见内容。不在保存时另加限制（规格 FR-002 只规定长度） |
| T-5 | 导出的前台拒绝放在路由层（`roles`），先于查询参数检查 | 与现有“只有主管能作废/转待处置，先于其他判断”一致；前台无论带什么参数都得到同一个拒绝，不会因参数错误拿到 400 而误以为可以导出 |
| T-6 | 前台在浏览器里直接打开导出地址时（`Accept` 含 `text/html`）返回静态拒绝页，其他情况返回 JSON 403 | 规格 LF-023 要求直接打开导出地址时显示一页说明与“← 返回列表”；页面脚本与接口调用方仍拿到统一的 JSON 错误体 |
| T-7 | “返回列表”的列表网址记在 `sessionStorage`，不放进详情页网址 | 详情页网址保持 `/orders/{单号}`（现有链接、核验与书签不变）；本标签页内有效，关闭页面或从导航打开即恢复默认，正合 FR-021；退出时清除 |
| T-8 | 空的 `phone` 参数报“不能为空”，其他不合要求的报“应为完整的 11 位手机号或手机号后四位” | 规格 FR-032 要求空值按不合要求处理，并与 `nursery`、`q` 的“不能为空”一致 |
| T-9 | 排序参数取值用 `checkin_desc`、`checkin_asc` | 只有进园日一种排序（意图不做第 5 条），取值写明字段与方向，以后不需改名 |
| T-10 | 电话规范化去掉的是“空白字符与短横线”（`/[\s-]/g`），与原型 `normPhone` 相同 | 人的答案 R4 说“空格和短横线”，原型按此实现时连同全角空格等空白一并去掉；对用户只是多容忍了粘贴带来的空白，不改变规则 |
| T-11 | 补填/修改“没有改动”按 400 `VALIDATION_FAILED`（`field: "customer"`）返回 | 与现有“新的回园日期与原来相同，没有改变”的处理一致 |
| T-12 | 不为电话查询、进园日排序建索引 | 列表条件写法用不上索引，数据量几千张，全表比较代价很小；需要时再加（K-4） |

## 14. 风险

| 编号 | 风险 | 应对 |
| --- | --- | --- |
| K-1 | 列表页由整页跳转改为本页内导航，改动面大，可能影响现有列表用例与使用习惯（后退、刷新、新建后回列表的提示与高亮） | 网址仍完整表达列表状态，`popstate` 处理后退前进；保留全部现有控件名称；现有列表端到端用例不改即通过（第 11 节）；新增 AC-103、AC-111 用例 |
| K-2 | 浏览器自身的刷新、关闭、地址栏跳转、后退离开页面时，浏览器不允许网页自定义提示文字，只能弹出浏览器自带的离开确认（文字类似“离开此网站？”，同样有“离开”“取消”两个选择）；页面内的链接与按钮按 FR-029 弹出规格要求的提示 | 产品负责人已接受这一收窄（决定 DC-HT-DLV-20261229-184BF858056F-0001，2026-12-29，“按你的推荐”）；结果信封的范围收窄中写明；AC-107 所测的“点列表页以外的链接”完全按规格 |
| K-3 | 自写的 xlsx 能否被各版本 Excel 直接打开，本环境无法用 Excel 验证 | 只用 OOXML 中最基本、各家实现都支持的部件（内联文字、最小样式表、一个工作表）；单元、集成测试检查结构；验收时由产品负责人用 Excel 打开一次（9.7 节）；打不开时的后备做法见 H-1 |
| K-4 | 列表每次请求都要把条件下全部“进行中”单子读出来判断状态（003 的做法），导出不设上限，几千张以上时变慢 | 电话条件同样缩小“进行中”单子的范围；导出分段拼接并让出事件循环（7.3 节）；集成测试记录 5000 张的导出耗时（H-2） |
| K-5 | 客户电话作为查询参数出现在列表网址中，会留在浏览器历史里，也可能出现在网关的访问日志中（本服务自己的日志不记查询参数） | 规格 FR-032 规定电话是列表接口的查询参数；现有 `Referrer-Policy: same-origin` 使网址不会随引用发往站外；本服务日志只记路由名（SP-2 用例守住）。平台网关的访问日志是否记录完整网址不在本项目控制内，在实现报告中提示运维 |
| K-6 | 上线后新建必须填客户信息，已有的单子都要补填才能按电话查到、才会在导出中有姓名电话 | 规格 BR-3 已确认不做批量导入；列表“未登记”与详情“补填客户信息”使补填入口明显 |

**规格本身的问题**：没有发现与意图矛盾、缺少必须规则或做不到的条目。一处平台限制见 K-2：FR-029“导出进行中要离开列表页时，先提示‘导出还没完成，离开后需要重新导出’”在离开由浏览器自身操作（刷新、关闭、地址栏、后退离开本站页面）引起时，只能显示浏览器自带文字的确认框。依据：HTML 标准规定 `beforeunload` 的提示文字由浏览器决定，Chrome、Firefox、Safari 都忽略网页给的文字。计划审查时已交产品负责人决定，回答为接受（决定 DC-HT-DLV-20261229-184BF858056F-0001，“按你的推荐”），按第 7.4 节第 6 项实现，并在结果的范围收窄中写明。

**拆分建议**：不拆。改动分 5 步（第 2 节），每一步可独立测试和提交：第 1～2 步客户信息（FR-001～FR-010），第 3 步列表查询、分页、排序（FR-011～FR-021），第 4 步导出接口（FR-022～FR-027、FR-031），第 5 步页面。若技术负责人希望分两个交付，可在第 3 步之后切开：先交付“客户信息 + 按电话查 + 分页排序”，再交付“导出”；两者之间没有数据结构上的依赖。

## 15. 待验证假设与后备做法

| 编号 | 假设 | 怎么验证 | 验证失败时的后备做法 |
| --- | --- | --- | --- |
| H-1 | 只含内联文字、最小样式表的 xlsx 能被 Excel 直接打开，不提示修复 | 结构由单元、集成测试检查；实际打开由验收时产品负责人确认（9.7 节） | 把文字格改为共享字符串表（`xl/sharedStrings.xml`，同样是文字类型、不是公式），只改 `src/server/xlsx.mjs` |
| H-2 | 5000 张单子的导出在服务端 3 秒内生成完 | `tests/integration/export.test.mjs` 记录耗时（不作断言） | 改为按 1000 行一段从数据库游标读取并流式写出（分块传输，进度按已收到的行数估算），接口契约不变 |
| H-3 | 端到端用例经公开接口 8 路并发造 5000 张约 1 分钟，在平台端到端时限内 | 实现时本地对测试实例跑一次 | 改为 16 路并发、16 个苗圃代码；仍超时时把 AC10 用例拆成单独一条 `functionalTests` 命令，与其他用例同时执行 |

本会话没有可用的数据库实例（未注入 `AIDH_DEP_DB_*`），以上未做实验。浏览器下载 `blob:` 链接是否受现有 CSP 限制已验证（T-1）。

## 16. 回退方式

本次改动涉及数据结构（一个迁移），按下面的顺序撤回。

- **撤回步骤**：
  1. 回退前在正式库执行一条只读查询并留存结果：`SELECT max(seq) AS max_seq, now() AS taken_at FROM orders`（只含序号与时刻，不含客户内容），供重新上线后找出回退期间新登记的单子。
  2. 回退本次合并提交并重新部署。迁移 `003_customer.sql` **不撤销**：旧代码只读写自己列出的列（`src/server/repo.mjs` 的 `SELECT`、`INSERT` 都写明列名），新增的两列允许为空、新表旧代码不访问；旧代码的转苗圃改主键时，`customer_records.order_id` 随外键级联更新，不会出错。迁移记录表中的版本 3 保留，旧代码的迁移执行只看现有文件，不会报错。
  3. 告知前台：回退期间新建不再要求、也不能填客户信息，列表没有按电话查找与导出。
- **撤回后留下的数据与影响**：
  1. 已登记的客户姓名、电话与客户信息记录留在库中，旧代码不显示、不修改它们；重新上线本次改动后照常显示，按电话照常能查到。
  2. 回退期间新建的单子没有客户信息；回退期间办理续寄生成的续寄单不会复制原单的客户信息（旧代码不知道这两列）。重新上线后它们显示“未登记”，需要补填。找出它们：`SELECT id FROM orders WHERE seq > :max_seq AND customer_name IS NULL`。续寄单补填后没有“续寄时沿用原单”记录，只有“补填”记录。
  3. 回退期间转苗圃的单子，客户信息与记录照常跟着单子（外键级联），不受影响。
- **完全删除客户数据**（只在产品负责人明确要求时做，不可恢复）：依次 `DROP TABLE customer_records;`、`ALTER TABLE orders DROP COLUMN customer_name, DROP COLUMN customer_phone;`（约束随列删除），再 `DELETE FROM schema_migrations WHERE version = 3;`。
- **撤不回的**：已经下载的导出文件已离开系统（被转发、留存），系统无法收回；文件中的电话已脱敏，姓名为完整内容。

## 17. 验收标准与证明对照

| 验收标准 | 实现位置 | 单元 | 集成 | 端到端 |
| --- | --- | --- | --- | --- |
| AC1 | 4.1、6.3、8.1 | customer `phoneQuery` | list-query AC1 | 004 AC1 |
| AC2（含细化）、AC-102 | 4.1、6.3、8.1、8.2 | customer `normalizePhone`、`phoneQuery` | list-query AC2 | 004 AC2、004 AC-102 |
| AC3（含细化） | 6.1、8.1 | customer `phoneQuery` | list-query AC3、AC-113 | 004 AC3 |
| AC4（含细化） | 6、8.1 | query | list-query AC4 | 004 AC4 |
| AC5（含细化） | 6、8.1 | — | list-query AC5 | 004 AC5 |
| AC6（含细化） | 6.3、8.1 | — | list-query AC6 | 004 AC6 |
| AC7（含细化） | 7.1～7.3 | xlsx | export AC7 | 004 AC7（Excel 实际打开见 9.7） |
| AC8（含细化） | 7.1、7.4 | — | export AC8 | 004 AC8 |
| AC9（含细化） | 4.1、7.2、8.1 | customer `maskPhone` | export AC9 | 004 AC9 |
| AC10（含细化）、QB-1、QB-2 | 7.3、7.4、8.1 | — | export AC10 | 004 AC-10 |
| AC11（含细化）、AC-115 | 4.2、5.2、8.2 | customer `customerProblems` | customer AC11 | 004 AC11 |
| AC12（含细化）、AC-110 | 5.2 | — | customer AC12、AC-110 | 004 AC12、004 AC-110 |
| AC13（含细化） | 3、5.2 | — | customer AC13 | 004 AC13 |
| AC14（含细化）、AC-104 | 5.3、8.3 | — | customer AC14 | 004 AC-14、004 AC-104 |
| AC15 | 6.3、7.2、8.1、8.3 | — | list-query AC15、export AC15 | 004 AC15 |
| AC16（含细化） | 7.1、8.1 | — | export AC16 | 004 AC16 |
| AC17 | 6.3 | — | list-query AC17 | 004 AC17 |
| AC-101 | 7.4 | — | — | 004 AC-101 |
| AC-103、AC-111 | 8.1、8.3、8.4 | — | — | 004 AC-103、004 AC-111 |
| AC-105 | 4.1、5.3 | customer `sameCustomer` | customer AC-105 | 004 AC-105 |
| AC-106 | 8.1、8.3 | — | — | 004 AC-106 |
| AC-107 | 7.4 | — | — | 004 AC-107 |
| AC-108、AC-109 | 5.3 | — | customer AC-108、AC-109 | 004 AC-108、004 AC-109 |
| AC-112 | 7.1、5 | — | customer AC-112；auth TG-1 | —（9.7） |
| AC-113 | 6.1、7.1 | query | list-query AC-113、export FR-033 | — |
| AC-114 | 7.2、7.3 | xlsx | export AC-114 | 004 AC-114（Excel 实际打开见 9.7） |
| AF-1～AF-10（不破坏） | — | 现有单元测试 | 现有集成测试 | 现有端到端与冒烟集 |

## 18. 计划审查意见与人的决定的处理（第 2 版）

| 来源 | 内容 | 处理 |
| --- | --- | --- |
| 产品负责人决定 DC-HT-DLV-20261229-184BF858056F-0001（2026-12-29） | FR-029 离开提示在浏览器自身操作（刷新、关闭、地址栏、后退离开）时只能用浏览器自带的确认框，是否接受这一收窄 | 回答“按你的推荐”，即接受。按第 7.4 节第 6 项实现：页面内链接与按钮弹规格原文的对话框，浏览器自身操作用 `beforeunload`。已写入第 7.4 节、K-2 与第 14 节“规格本身的问题”，结果信封的范围收窄保留这一条 |
| 计划审查意见：已有端到端用例按列序号取“盆数” | `tests/e2e/new-order.spec.mjs:39` 的 `nth(4)` 在插入两列后指向“进园日” | 同意。第 11 节该文件一行补上：改为 `nth(6)`，期望值 `'2'` 不变；已核对其他按序号取格的已有用例都不在列表表格上 |
| 计划审查意见：新用例标题会被冒烟集 `-g` 匹配 | 原计划新标题 `004 AC14`、`004 AC10` 含冒烟筛选串 `AC14`、`AC10` | 同意。改为 `004 AC-14`、`004 AC-10`，并在第 10.3 节写明新标题一律不含四个冒烟筛选串及实现时的 `--list` 核对方法；第 17 节对照表同步。审查意见举例的“004 意图AC10”仍含子串 `AC10`，所以没有采用这种写法 |
| 计划审查意见：导出路由顺序与非 JSON 响应 | 详情路由会先匹配 `/api/orders/export`；`handleApi` 只发 JSON | 同意。第 7.1 节新增“路由与响应的发出”：导出路由排在详情路由之前；`roles` 检查后按 `Accept` 发拒绝页（`sendFile`，403）或 JSON 403；处理函数可返回 `raw` 字节与响应头，发出时沿用 `SECURITY_HEADERS`；第 2 节第 4 步同步；集成测试加一条防回归 |
