# 编码计划：寄养交接凭条（007-v1）

依据：意图第 2 版（已确认）；规格 `spec.md`（已接受，下文 FR/BR/AC/E/S/AF/LF/A 编号均指规格）；已批准原型 `prototype/`（提交 `98fcaaa`）；原型批准时产品负责人的答案 GR-ca21b081a0cb41dfa579c4831ac4821b:1（R1～R8）；系统现状 `.ai-delivery/system-current.md`（下文“现状规则 n”“现状‘…’”）。

系统现状中的模块分层、接口通用约定（错误体、查询参数严格解析、安全响应头、日志）、测试时钟、造数入口、测试身份与代码约定全部沿用，这里只写本次改什么。

本版按计划审查意见与产品负责人的回答修订（第 15 节列出改了什么）。

## 1. 总体做法

- 凭条不建表、不存数据：每次打开凭条页、每次下载时，在一个只读快照里取这张单与它的盆栽，现算凭条内容（FR-007、BR-2，意图假设 1）。不加迁移、不加依赖、不加配置项或开关。
- 可以生成凭条的状态放进现有集中管理前提状态的表 `src/domain/rules.mjs` 的 `ALLOWED`（新增一项 `receipt: OPEN`），不另写状态清单（现状“代码约定”：前提状态集中一处、页面按钮的可用与否由它推出）。能否生成凭条只由一个领域函数 `receiptBlock`（角色 + 此刻的状态）判断，两个凭条接口都用它（BR-1、FR-027）；详情页按钮的可用与否与原因只看状态（`receiptEntry`），财务不显示按钮由页面按现有 `isFinance()` 处理（见 D4）。
- 新增两个接口：取凭条内容（JSON，供凭条页显示）与下载凭条文件（HTML 文件）。两者用同一个领域函数生成同一份凭条数据（下称“凭条视图”），电话在凭条视图里就已脱敏，页面与文件都拿不到完整号码（FR-017、S-2）。
- 新增页面 `/orders/{单号或原单号}/receipt`（凭条页）。凭条的样式写在一个文件 `public/receipt.css` 里：凭条页用它，下载文件把同一文件的内容内嵌进去，屏幕、打印与下载用同一份排版（FR-023、LF-011）。
- 详情页页头加“生成交接凭条”入口；可否点击与灰掉时的原因取自详情接口新增的 `receipt` 字段（FR-001～FR-004）。
- 凭条页上的“下载”是指向下载接口的普通链接：成功时服务端以附件返回文件，浏览器下载、停留在凭条页；不能生成时（含打开凭条页之后单子才结束或作废），服务端把浏览器转回凭条页，凭条页显示原因。在浏览器中直接打开下载地址走同一条路（FR-026、FR-028、AC-104，见第 10 节 D2）。

## 2. 改哪些文件与顺序

每一步结束时 `npm test` 全部通过后提交。

| 步 | 文件 | 改什么 | 对应 |
| --- | --- | --- | --- |
| 0 | `src/domain/rules.mjs` | `ACTION_NAMES` 加 `receipt: '生成交接凭条'`，`ALLOWED` 加 `receipt: OPEN`；新增导出 `isAllowed(action, status)`（`ALLOWED[action].includes(status)`）。`allowedActions`、`stateConflict` 与已有各项不变（`ALLOWED` 未导出，`allowedActions` 只按名取已有各项，新增一项不改变 `actions` 的字段与取值） | BR-1；现状“代码约定” |
| 1 | `src/domain/receipt.mjs`（新）、`tests/unit/receipt.test.mjs`（新） | 能否生成的判断 `receiptBlock`、详情页按钮的说明 `receiptEntry`、凭条视图 `receiptView`、文件名 `receiptFileName`（第 3 节）；单元测试（第 8.1 节） | FR-003、FR-015～FR-018、FR-022、FR-026、BR-1、BR-2 |
| 2 | `src/server/receipt-api.mjs`（新） | 两个接口的处理函数，下载文件的 HTML 生成 `receiptFileHtml`（第 4.2、4.3、5.4 节） | FR-007、FR-022～FR-028、S-4 |
| 3 | `src/server/app.mjs` | 注册两个接口路由与凭条页路由；路由新选项 `queryInHandler: true`：路由层不调用 `parseQuery`，改为把 `url.searchParams` 放进 `ctx.searchParams`，由处理函数在角色检查之后调用现有 `parseQuery(ctx.searchParams, [])`（判断顺序见 4.2、D1；其他路由不设此选项，行为不变）；下载接口被浏览器直接打开且不能给文件时转回凭条页或登录页（第 4.4 节） | FR-026、FR-028～FR-031 |
| 4 | `src/server/api.mjs` | `buildDetail` 返回对象加 `receipt` 字段（第 4.1 节）；其他函数不改 | FR-001～FR-004 |
| 5 | `public/receipt.css`（新）、`public/receipt.html`（新）、`public/receipt.js`（新）、`public/order.js`、`public/app.css` | 凭条页、凭条样式与打印样式、详情页入口（第 5 节） | FR-001～FR-006、FR-008、FR-010～FR-021、LF-001～LF-011 |
| 6 | `tests/integration/receipt.test.mjs`（新）、`tests/e2e/receipt.spec.mjs`（新） | 第 8.2、8.3 节 | — |
| 7 | `docs/api.md`、`README.md` | 接口契约（第 4 节）写入 `docs/api.md`；README 的页面与接口清单加凭条页、两个接口 | 可测性约定 |

不改：迁移、`src/server/repo.mjs`（只调用已有的 `findOrder`、`findPots`）、`src/server/http.mjs`、`src/server/log.mjs`、`OrderDetail.actions` 的字段与取值（见 D4）、`src/domain/customer.mjs`（复用 `maskPhone`）、`src/domain/dates.mjs`（复用 `formatFull`）、其他页面、`Dockerfile`（已复制整个 `public/`）、`docs/dependencies.json`、`docs/deployment.json`、`.github/`。已有测试一个都不改：`OrderDetail.receipt` 只按状态取值、与角色无关，财务与主管拿到的同一张单的详情（去掉 `actions` 后）仍完全相同，现有 `tests/integration/finance.test.mjs` 第 41～59 行“财务看到的详情与主管相同”照常通过（D4、8.4）。

## 3. 领域函数（`src/domain/receipt.mjs`，纯函数，不访问数据库）

可以生成的状态取 `rules.mjs` 的 `isAllowed('receipt', status)`（即 `OPEN`：在养、待取、代管、待处置），本文件不另写状态清单；这里只生成规格定死的文字（与 `stateConflict` 的通用文字不同，FR-003、FR-026）。

```js
export const RECEIPT_ROLES = ['frontdesk', 'supervisor'];

// 不能生成的原因，按顺序取第一条（FR-026、A-3）；可以生成时返回 null。
// order 只用到 checkedOutOn（是否有出园日）；status 为 currentStatus(order, today) 的结果
export function receiptBlock(role, status, order)
  // → null
  // | { kind: 'role',   message: '只有前台和主管能生成交接凭条' }
  // | { kind: 'closed', message: '这张寄养单已结束（已出园），不能生成交接凭条' }   // order.checkedOutOn 有值
  // | { kind: 'closed', message: '这张寄养单已结束（已续寄），不能生成交接凭条' }   // 没有出园日（已续寄）
  // | { kind: 'voided', message: '这张寄养单已作废，不能生成交接凭条' }

// 详情页页头的入口（FR-002、FR-003、R1）：只看状态，不看角色（D4）
export function receiptEntry(status)
  // → { canGenerate: true,  disabledReason: null }                              四种可生成的状态
  // | { canGenerate: false, disabledReason: '已结束的寄养单不能生成交接凭条' }   已结束
  // | { canGenerate: false, disabledReason: '已作废的寄养单不能生成交接凭条' }   已作废
  // 财务不显示按钮由详情页按 isFinance() 处理（FR-004）；财务拿不到凭条由两个凭条接口的 403 保证（FR-027）

export function receiptFileName(id) // → `${id}_hx.html`

// 凭条视图（第 4.2 节 receipt 字段），电话在这里脱敏（复用 customer.mjs 的 maskPhone，组织约定“脱敏写成一个公用函数”）
export function receiptView(order, pots, account, today)
```

- “已结束”区分出园与续寄：单子有出园日（`checkedOutOn`）时写“已出园”，否则写“已续寄”。续寄单作废后原单“按续寄日出园结算”的那种单子有出园日与结算，写“已出园”（产品负责人决定 DC-HT-DLV-20261231-9856F9EDB580-0001“按推荐”，见 D5）。
- `receiptView` 的盆栽按 `position` 从小到大排列；`diameterCm` 原样用库里规范化后的十进制文字（A-5，不取整）。

## 4. 接口契约（字段级）

### 4.1 `OrderDetail` 新增字段 `receipt`（`GET /api/orders/{id}` 及所有返回 `OrderDetail` 的接口）

| 字段 | 类型 | 取值 |
| --- | --- | --- |
| `receipt.canGenerate` | boolean | 状态为在养、待取、代管、待处置时 `true`，已结束、已作废时 `false`；**与当前账号的角色无关**（财务看到的取值与主管相同） |
| `receipt.disabledReason` | string \| null | 可以生成时 `null`；已结束“已结束的寄养单不能生成交接凭条”；已作废“已作废的寄养单不能生成交接凭条” |

`actions` 的字段与取值不变。状态按现有 `currentStatus` 与今天判断（BR-1）。这个字段只说明“这张单此刻的状态能否生成凭条”，不代表当前账号有权生成：财务的详情页不显示入口（5.1），凭条接口对财务一律 403（4.2）。

### 4.2 `GET /api/orders/{id}/receipt`（取凭条内容）

- `{id}` 为当前单号或原单号（现状规则 51）；要求已登录；不接受任何查询参数。
- 判断顺序：登录（401）→ 单号是否存在（404）→ 角色（403）→ 查询参数（400）→ 此刻的状态（409）→ 200。单号不存在先于角色与状态（A-3）；角色先于查询参数，与现有接口“角色检查与守卫先于查询参数检查”一致（财务带了查询参数仍为 403），见 D1。路径中的单号无法解码时沿用现有路由层的 404（先于登录，与现有接口相同）。
- 在一个只读快照（现有 `withSnapshot`）里取单与盆栽；不写任何数据（FR-009）。处理函数的写法：取单（不存在 → 404）→ `receiptBlock` 结果为 `kind: 'role'` 时 403 → `parseQuery(ctx.searchParams, [])`（不合要求 → 400）→ `receiptBlock` 结果为 `closed`/`voided` 时 409 → 生成凭条视图。
- 200 响应同样带响应头 `X-Receipt-Ver: 1`（与下载接口相同，见 D9）；错误响应不带。

200 响应：

```json
{
  "id": "JY26HQ0011",
  "openedByFormerId": "JY26QS0010",
  "status": "boarding",
  "statusLabel": "在养",
  "fileName": "JY26HQ0011_hx.html",
  "downloadUrl": "/api/orders/JY26HQ0011/receipt/file",
  "receipt": {
    "id": "JY26HQ0011",
    "pickupDate": "2027-01-20",
    "checkIn": "2026-12-10",
    "nursery": "HQ",
    "customer": { "name": "吴佳怡", "phone": "136****2468" },
    "potCount": 2,
    "pots": [{ "position": 1, "diameterCm": "32" }, { "position": 2, "diameterCm": "18" }],
    "issuedOn": "2026-12-31",
    "issuedBy": { "name": "林晓" }
  }
}
```

| 字段 | 说明 |
| --- | --- |
| `id` | 现在的单号（用原单号打开时也是现在的单号） |
| `openedByFormerId` | 用原单号打开时为该原单号，否则 `null`（与 `OrderDetail` 同义） |
| `status`、`statusLabel` | 现状六种取值中的四种可生成状态之一 |
| `fileName` | `{现在的单号}_hx.html` |
| `downloadUrl` | `/api/orders/{encodeURIComponent(现在的单号)}/receipt/file` |
| `receipt.pickupDate`、`receipt.checkIn` | `YYYY-MM-DD`，与详情页基本信息相同（续寄单为续寄单自己的） |
| `receipt.nursery` | 现在的苗圃代码（A-4） |
| `receipt.customer` | 没有客户信息时 `null`（页面与文件印“未登记”，FR-018）；有时 `name` 为完整姓名，`phone` 为脱敏后的“前 3 位 + `****` + 后 4 位”，**响应中没有完整号码** |
| `receipt.potCount` | 盆数 |
| `receipt.pots` | 按 `position` 升序；`diameterCm` 为十进制文字 |
| `receipt.issuedOn` | 苗圃所在地的今天（BR-4；测试时钟生效） |
| `receipt.issuedBy.name` | 当前登录账号的姓名 |

错误（错误体沿用 `{ error: { code, message, ...附加字段 } }`）：

| HTTP | `code` | 何时 | `message` | 附加字段 |
| --- | --- | --- | --- | --- |
| 401 | `UNAUTHENTICATED` | 没有会话或已过期 | 沿用 | `reason` |
| 404 | `ORDER_NOT_FOUND` | 当前单号与原单号都没有这个号，或路径中的单号无法解码 | `找不到该寄养单` | — |
| 403 | `FORBIDDEN_ROLE` | 财务（不论是否带了查询参数） | `只有前台和主管能生成交接凭条` | `id`（现在的单号，供“← 返回 {单号}”） |
| 400 | `INVALID_QUERY` | 前台、主管带了任何查询参数（`reason`“不认识的参数”；同名出现多次时同样按不认识的参数）；先于状态判断 | `查询参数 {param} 不合要求：{reason}` | `param`、`reason`（不回显原值） |
| 409 | `ORDER_STATE_CONFLICT` | 已结束、已作废 | 第 3 节 `receiptBlock` 的文字 | `status`（`closed`/`voided`）、`id`（现在的单号） |
| 500 | `INTERNAL` | 未预期的错误 | 沿用 | — |

### 4.3 `GET /api/orders/{id}/receipt/file`（下载凭条文件）

- 路径、登录、查询参数、判断顺序与 4.2 相同；数据同样在一个只读快照里现取，所以打开凭条页之后单子才结束或作废时，下载按此刻的状态拒绝（FR-028）。
- 200：正文为一个完整的 HTML 文件（第 5.4 节），响应头：
  - `Content-Type: text/html; charset=utf-8`
  - `Content-Disposition: attachment; filename="{ASCII 文件名}"; filename*=UTF-8''{encodeURIComponent("{现在的单号}_hx.html")}`；ASCII 文件名为把单号中 `[A-Za-z0-9._-]` 以外的字符换成 `_` 后加 `_hx.html`（正式单号都是 ASCII，两者相同）
  - `Content-Length`
  - `X-Receipt-Ver: 1`（FR-025、AC-106）
  - `Cache-Control: no-store` 与通用安全响应头（沿用 `app.mjs` 对 `raw` 响应的处理）
- 错误：请求头 `Accept` 不含 `text/html` 时与 4.2 完全相同（JSON）。`Accept` 含 `text/html`（浏览器点链接或直接打开地址）时见 4.4。

### 4.4 浏览器直接打开下载地址时（`Accept` 含 `text/html`）

只对下载接口生效（路由上的新选项 `htmlFallback: 'receipt'`），其他接口的行为不变：

| 情况 | 响应 |
| --- | --- |
| 404、403、409（见 4.2） | `303 See Other`，`Location: /orders/{encodeURIComponent(路径中的单号)}/receipt`；浏览器打开凭条页，凭条页再按 4.2 显示“没有找到寄养单 {单号}”或不能生成的原因与返回链接；不下载任何文件（FR-026、FR-029、AC6、AC8、AC-103、AC-104） |
| 401 | `302`，`Location: /login?next={encodeURIComponent('/orders/{路径中的单号}/receipt')}`，会话过期时再加 `&reason=expired` 并清除会话 Cookie（与现有页面未登录时的转向相同）；登录后回到凭条页（FR-030、E-4） |
| 400（只会是前台、主管带了查询参数；财务带了查询参数按 403 转回凭条页）、500 | 照常返回 JSON |
| 路径中的单号无法解码 | 照常返回 JSON 404（没有可以转去的凭条页） |

转向的响应同样带通用安全响应头，正文为空。

### 4.5 页面路由

| 地址 | 文件 | 说明 |
| --- | --- | --- |
| `/orders/{单号或原单号}/receipt` | `public/receipt.html` | 要求登录，未登录时按现有做法转 `/login?next=…`（AC-109）；路由名 `/orders/:id/receipt` |

### 4.6 数据模型

不变：不建表、不加列、不加迁移。凭条只读 `orders`（单号、苗圃、进园日、约定取回日、出园日、续寄、作废、客户姓名与电话）与 `pots`（序号、盆径）。

### 4.7 日志

不新增日志语句。两个接口与凭条页的请求按现有请求日志记方法、路由名（`/api/orders/:id/receipt`、`/api/orders/:id/receipt/file`、`/orders/:id/receipt`，路由模板不含单号）、状态码、耗时；处理函数不写日志，错误体中的 `id` 不进日志（现有日志不记响应体）（FR-032、S-3）。

## 5. 页面改动（`public/`）

画面以已批准原型为准（`prototype/detail.js`、`prototype/receipt.js`、`prototype/data.js` 的 `receiptHtml`、`prototype/receipt.css`）；原型中的“待定 R…”标记、浅黄框、“模拟打印预览”与右侧说明里指向原型的链接不做。

### 5.1 寄养单详情（`public/order.js`）

- 页头 `head-actions` 中，排在现有按钮之前：
  - `o.receipt.canGenerate` 为 `true`：链接（`a.btn.primary`）“生成交接凭条”，`href` 为 `/orders/{encodeURIComponent(o.id)}/receipt`，当前标签页打开（FR-002、LF-001）。
  - 以下两条只对前台、主管（`!isFinance()`）生效。
  - 为 `false`：禁用的按钮（`button.btn`，`disabled`，`aria-describedby="receipt-note"`）“生成交接凭条”；页头下方一行 `div.small.muted.head-note#receipt-note`，文字为 `o.receipt.disabledReason`（FR-003、LF-002）。
  - 财务（`isFinance()`）：不论 `o.receipt` 取什么值，都不显示按钮，也不显示说明（FR-004、AF-2）。
- 用原单号打开详情时，`o.id` 已是现在的单号，入口自然指向现在的单号（FR-005）。
- 其他按钮、说明与各节不变（AF-1）。

### 5.2 凭条页（`public/receipt.html`、`public/receipt.js`）

`receipt.html` 与现有页面同构：引用 `/static/app.css`、`/static/receipt.css`、`/static/app.js`、`/static/receipt.js`，`<main class="page" id="app">`。`receipt.js`：

1. `loadMe()`、`shell('list')`；从地址取路径中的单号，调用 `GET /api/orders/{encodeURIComponent(单号)}/receipt`。
2. 成功时依次显示（FR-006、FR-008、LF-003）：
   - 链接“← 返回 {现在的单号}”（指向详情页，`class="no-print"`）；
   - 用原单号打开时 `role=status` 的提示：“{原单号} 是转苗圃前的原单号，已停用；凭条按现在的单号 {单号} 生成，下载的文件名也用现在的单号。”（AC-102）；
   - 页头：一级标题“交接凭条”、单号、状态标记（`badge`）；说明“按寄养单现在的数据生成，系统不另存凭条；可以重复打印、下载。”；右侧按钮“打印”（主按钮，点后 `window.print()`）与链接“下载”（`a.btn`，`href` 为响应的 `downloadUrl`，**不带 `download` 属性**，见 D2）；
   - 主体左侧为凭条（5.3），右侧两张说明卡（打印、下载留底）与“客户电话在凭条、打印出的纸和下载的文件上都只显示前 3 位和后 4 位。”——这些辅助文字按规格 3.8 自定，文字取原型、去掉原型专用的链接。
3. 失败时（LF-010）：
   - 403、409：一张卡片（`div.card.denied`），一级标题为错误 `message`；说明文字财务为“财务账号只能查看寄养单。”，其他为“在养、待取、代管、待处置的寄养单才能生成交接凭条。”；链接（`a.btn`）“← 返回 {error.id}”指向详情页。没有凭条画面、没有打印与下载（FR-026、R8）。
   - 404：卡片，一级标题“没有找到寄养单 {路径中的单号}”，说明“请核对单号。”，链接“← 返回列表”（`listUrl()`）（FR-029）。
   - 其他：沿用 `showFatal`（“系统出错，请稍后再试”，E-6）。
   - 401：沿用 `api()` 的转登录页（FR-030）。
4. 页面不提供任何改动寄养单的操作（FR-009）。页面标题 `document.title`：成功时“交接凭条 {单号} · 盆栽寄养”，失败时“不能生成交接凭条 · 盆栽寄养”。

### 5.3 凭条画面（`receipt.js` 中的 `receiptNode(view)`，用 `h()` 构造，数据一律以文本写入）

结构与类名照原型 `receiptHtml`（下载文件用同样的结构，见 5.4）：

```
div.rcpt[aria-label=交接凭条]
  section.part.keep[aria-label=留存联]
    p.t 寄养交接单 / p.sub 留存联 · 苗圃留存 / p.no {单号}
    dl: 盆数 → “{n} 盆”；盆径（厘米） → div.pots > span “{序号}号 {盆径}” × n
  div.cut[role=separator] > span “✂ 沿虚线撕开 · 上联苗圃留存，下联交客户”
  section.part.give[aria-label=客户联]
    p.t 寄养交接单 / p.sub 客户联 / p.no {单号}
    div.due > span.k 约定取回日 + span.v {约定取回日}
    dl: 苗圃、客户姓名、客户电话、进园日、盆数、盆径（厘米）
    dl.foot: 开凭条日期 {issuedOn}、办理人 {issuedBy.name}
```

- 日期用 `app.js` 的 `fd()`（`Intl.DateTimeFormat` `zh-CN`，“2026年12月31日”）（FR-019、组织决策）。
- 没有客户信息时客户姓名、客户电话两项写 `span.none`“未登记”（FR-018）。
- 盆径每行 4 盆（`.pots` 四列网格），全部列出（FR-016、R5）；客户联不印其他说明文字（FR-014、R7）。

### 5.4 下载文件（`src/server/receipt-api.mjs` 的 `receiptFileHtml(view)`）

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>寄养交接单 {单号}</title>
<style>
body { margin: 0; background: #fff; }
.wrap { padding: 3mm; width: 76mm; box-sizing: border-box; }
@media print { .wrap { padding: 0; width: auto; } }
{public/receipt.css 的全文}
</style>
</head>
<body><div class="wrap">{与 5.3 相同结构的凭条}</div></body>
</html>
```

- 所有文字经 HTML 转义（`& < > " '`）后写入（S-4）；没有脚本、没有外部引用，离线用浏览器打开即显示凭条（A-2、LF-011）。
- 日期用 `src/domain/dates.mjs` 的 `formatFull`（同为 `Intl.DateTimeFormat` `zh-CN`，与页面写法一致，A-6）。
- `public/receipt.css` 在模块加载时读入一次（`readFileSync`，与 `app.mjs` 读 `public/` 相同的目录）。

### 5.5 样式（`public/receipt.css`、`public/app.css`）

- `public/receipt.css`：原型 `receipt.css` 去掉 `.tbd` 一行，其余照用：`@page { size: 76mm 297mm; margin: 3mm; }`、`.rcpt` 宽 70 mm（76 − 2 × 3）、各部分、虚线、加框的约定取回日、盆径四列网格、`overflow-wrap: anywhere`（长姓名换行不超宽，AC-110）；`@media print` 中 `.part`、`.cut` 不跨页断开（FR-021、R3）。
- 打印时只留凭条（FR-020、LF-009）：在 `public/receipt.css` 的 `@media print` 中加 `.topbar, .no-print { display: none !important; }`，凭条页上凭条以外的元素（返回链接、提示、页头、右侧说明、纸样外框的标尺）都带 `no-print`；`.page`、纸样外框在打印时去掉外边距、内边距、背景与阴影。这几条规则在下载文件里没有匹配的元素，不影响文件。
- `public/app.css`：凭条页屏幕布局 `.receipt-stage`（左凭条、右说明，窄屏换行）、`.paper-frame`（浅灰纸样外框与“← 76 毫米 →”标尺），取原型 `app.css` 中对应几行。

## 6. 可测性约定

沿用系统现状“可测性约定”与“只供测试的入口与开关”的全部内容，下面只写本次新增的部分。

### 6.1 接口契约的位置

`docs/api.md`（实现第 7 步按第 4 节写入：`OrderDetail.receipt`、`GET /api/orders/{id}/receipt`、`GET /api/orders/{id}/receipt/file`、浏览器直接打开下载地址时的转向、凭条页地址）。

### 6.2 关键控件的无障碍角色与可见名称（新增）

| 页面 | 控件（角色：名称）与文字 |
| --- | --- |
| 寄养单详情页头 | 可生成时：链接“生成交接凭条”；已结束、已作废时：禁用的按钮“生成交接凭条”，其 `aria-describedby` 指向页头下方 `id=receipt-note` 的文字“已结束的寄养单不能生成交接凭条”或“已作废的寄养单不能生成交接凭条”；财务：两者都没有 |
| 凭条页 `/orders/{id}/receipt` | 链接“← 返回 {单号}”；一级标题“交接凭条”；`aria-label="状态"` 的状态标记；按钮“打印”；链接“下载”；用原单号打开时 `role=status` 的原单号提示；`aria-label="交接凭条"` 的凭条，其中区域 `aria-label="留存联"`、`aria-label="客户联"` 与 `role=separator` 的撕开虚线（名称为文字“✂ 沿虚线撕开 · 上联苗圃留存，下联交客户”）；凭条各项为 `dt`（名称）/`dd`（取值）对 |
| 凭条页 · 不能生成 | 一级标题为原因（“只有前台和主管能生成交接凭条”“这张寄养单已结束（已出园），不能生成交接凭条”“这张寄养单已结束（已续寄），不能生成交接凭条”“这张寄养单已作废，不能生成交接凭条”）；链接“← 返回 {单号}”；页面上没有 `aria-label="交接凭条"` 的元素、没有“打印”“下载” |
| 凭条页 · 单号不存在 | 一级标题“没有找到寄养单 {单号}”；链接“← 返回列表” |
| 下载的文件 | 与凭条页同结构（`aria-label="交接凭条"`、`"留存联"`、`"客户联"`、`role=separator`），`<title>` 为“寄养交接单 {单号}” |

### 6.3 造数与清理

- 一律经公开接口与测试时钟造数，不新增造数入口、开关或令牌：
  - 在养、待取、代管、待处置：新建后用 `X-Test-Now` 把“今天”放在进园日后、约定取回日、代管起始日之后；待处置用现有的记通知（两次、相隔 ≥ 5 天）+ 主管转待处置。
  - 已结束（已出园）：登记出园；已结束（已续寄）：续寄（原单即为已续寄结束）；已作废：主管作废。
  - 转过苗圃（原单号）：转苗圃。
  - 没有客户信息：现有旧单造数入口 `POST /api/test-support/legacy-orders`（不接受客户信息，建出的单没有客户姓名、电话）。
  - 18 盆、50 个字的客户姓名：新建请求体直接给出（新建没有盆数上限，姓名上限 50 字）。
- 清理沿用 `cleanup(用例码)`（按用例苗圃前缀与旧单前缀删除，级联删除盆栽、通知、续寄、转苗圃与客户信息记录）。新用例文件用用例码前缀 `RC`。
- 凭条不写任何数据，生成、下载不产生需要清理的东西。

### 6.4 测试身份与核验账号

沿用，不新增：验收标准涉及前台、主管、财务三种身份，另用带所属苗圃的主管确认“所属苗圃不限制凭条”（P-2）。

| 身份 | 固定登录名（姓名） | `testIdentities` 机密名 |
| --- | --- | --- |
| 前台 | `e2e-frontdesk`（核验前台） | `E2E_FRONTDESK_PASSWORD` |
| 主管（没设所属苗圃） | `e2e-supervisor`（核验主管） | `E2E_SUPERVISOR_PASSWORD` |
| 财务 | `e2e-finance`（核验财务） | `E2E_FINANCE_PASSWORD` |
| 主管（所属苗圃 `E2ESUP`） | `e2e-nursery-supervisor`（核验苗圃主管） | `E2E_NURSERY_SUPERVISOR_PASSWORD` |

由现有 `testEnvironmentSetupCommands`（`node scripts/provision-test-accounts.mjs`）建立，本次不改。凭条上的办理人即这些账号的姓名（AC2）。

### 6.5 公开观察点

| 观察点 | 从哪里读 | 取值 |
| --- | --- | --- |
| 这张单的状态能否生成（详情页入口） | `GET /api/orders/{id}` 的 `receipt.canGenerate`、`receipt.disabledReason` | `true`/`false`；原因见 4.1；只看状态，各角色取值相同（财务是否有权看第二行） |
| 能否生成（凭条） | `GET /api/orders/{id}/receipt` 的状态码与 `error.code`、`error.message` | 200 / 403 `FORBIDDEN_ROLE` / 409 `ORDER_STATE_CONFLICT` / 404 `ORDER_NOT_FOUND` |
| 凭条内容 | 同上 200 响应的 `receipt`；凭条页 `aria-label="交接凭条"` 的元素 | 4.2 |
| 下载文件 | `GET /api/orders/{id}/receipt/file` 的响应头 `Content-Disposition`、`X-Receipt-Ver`、正文 | 4.3 |
| 凭条版本 | 两个凭条接口 200 响应的响应头 `X-Receipt-Ver` | `1` |
| 寄养单没有变化（AC9） | `GET /api/orders/{id}` 的全部字段（含 `customerRecords`、`notices`、`settlement`） | 生成、下载前后相同 |
| 打印排版 | 凭条页在打印媒体下的样式；`page.pdf({ preferCSSPageSize: true })` 的页面尺寸 | 宽 76 mm；`@page` 页边距 3 mm |

### 6.6 端到端用例怎么运行

沿用：`npx playwright test -c tests/e2e/playwright.config.mjs`（需要 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_CLOCK_TOKEN`、核验账号口令、`AIDH_DEP_DB_*`；全新检出时配置文件自举安装依赖）。本次新用例在 `tests/e2e/receipt.spec.mjs`，标题以“007 ”开头，可用 `-g "007 "` 单独运行。标题中的验收标准编号写成“AC1 ”～“AC9 ”（后跟空格）与“AC-101”～“AC-110”（带短横线），因此不会被现有冒烟过滤条件选中：“AC14”“AC10”匹配不到带空格或短横线的写法，其余过滤条件都带别的交付编号前缀（“002 ”“004 ”“005 ”“006 ”）。每个用例自造自清、互不依赖、可重复执行，“今天”都由测试时钟指定。

### 6.7 只能由开发者测试证明的验收标准（核验时记为测试缺口 `test-gap`）

| 内容 | 为什么页面与公开接口验证不了 | 由什么证明 |
| --- | --- | --- |
| AC-107 生成、下载凭条及被拒的请求所写的日志中没有客户姓名、客户电话与单号 | 核验只能经页面与公开接口操作，看不到服务的日志 | 集成测试用 `setLogSink` 收集两个接口各种结果（200、400、403、404、409、转向）时的日志，断言其中不含客户姓名、电话、单号（8.2）；代码上处理函数不写日志（4.7） |
| AC3、AC4 “打印出的纸上”两部分分开排列、实际纸张 76 mm | 核验没有实体打印机 | 端到端用 Chromium 的打印媒体与 `page.pdf({ preferCSSPageSize: true })` 证明打印排版（页面宽 76 mm、只有凭条、留存联在客户联之上、中间有虚线）；实体打印机的输出不在开发者测试范围，由验收时人判断 |

## 7. 依赖与部署声明

- **依赖声明** `docs/dependencies.json`：不变。外部依赖仍只有 `db`（PostgreSQL，推荐 `container`，探测脚本 `scripts/probe-db.sh`）；凭条不需要新的外部服务、应用值、开关或令牌。`TEST_CLOCK_TOKEN`（`testOnly`）照旧用于指定“今天”与旧单造数入口。
- **部署声明** `docs/deployment.json`：不变。服务 `web`（端口 8080、`/healthz`、对外）、`testEnvironmentSetupCommands`、`testIdentities`（四个核验账号口令）、`operations.errorLogRules`（`level` 为 `error` 的 JSON 日志行）照旧。本次不新增日志语句；凭条处理中未预期的错误经现有 500 处理记一条 `level: "error"` 的 `unexpected error`，已被现有规则 `app-error` 覆盖。
- 不加环境变量与配置项；`package.json` 不加依赖（页面日期显示用浏览器自带的 `Intl.DateTimeFormat`，组织决策）。镜像已复制整个 `public/`，新文件随之进入镜像，`Dockerfile` 不改。
- **开发者命令**：`.ai-delivery/features/007-v1/runtime/deployment.json`，本步骤已写出，命令与现有项目相同：

| 类别 | 命令 | 全量运行一次的大致用时 |
| --- | --- | --- |
| `developerSetupCommands` | `npm ci --no-audit --no-fund` | 约 30 秒 |
| `staticAnalysis` | `git ls-files -z '*.mjs' '*.js' \| xargs -0 -r -n1 node --check` | 约 6 秒 |
| `build` | `node --input-type=module -e "await import('./src/server/app.mjs')"` | 约 2 秒 |
| `developerTests`（单元） | `node --test tests/orders.test.mjs tests/unit/` | 约 10 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests/integration/` | 约 3 分钟（本次新增约 15 个用例，约 15 秒） |
| `functionalTests`（端到端） | `npm ci --no-audit --no-fund && npx playwright test -c tests/e2e/playwright.config.mjs` | 约 8～9 分钟（含安装；本次新增约 16 个用例，约 1.5 分钟） |

## 8. 怎么证明做对

测试名用中文描述业务规则，带规格编号；端到端用例标题以“007 ”开头。

### 8.1 单元测试（`tests/unit/receipt.test.mjs`，新）

- `rules.mjs`：`isAllowed('receipt', s)` 对在养、待取、代管、待处置为 `true`，对已结束、已作废为 `false`；`allowedActions` 对三种角色 × 六种状态的结果与改动前逐字相同（已有 `rules` 单元测试照常通过即证明，另在新文件中断言 `actions` 不含任何凭条字段）。
- `receiptBlock`：前台、主管 × 四种可生成状态 → `null`；财务 × 任何状态（含已结束、已作废）→ 角色原因（财务先于状态，FR-026 第 1 条）；已结束且有出园日 →“（已出园）”；已结束、没有出园日、有续寄 →“（已续寄）”；续寄单作废后原单（有出园日、有续寄）→“（已出园）”；已作废 → 作废原因。
- `receiptEntry`：六种状态各自的 `canGenerate` 与 `disabledReason` 文字逐字（四种可生成 → `true`/`null`；已结束、已作废 → 各自原因）；函数只接受状态，不接受角色。
- `receiptFileName`：`JY26QS0001` → `JY26QS0001_hx.html`。
- `receiptView`：电话脱敏为 `138****5678`，视图中任何字段都不含完整号码（`JSON.stringify` 后查找）；没有客户信息时 `customer: null`；盆栽按 `position` 升序，盆径原样（`58.5`）；`issuedOn`、`issuedBy.name` 取传入的今天与账号。
- `receiptFileHtml`（从 `src/server/receipt-api.mjs` 导出，纯函数）：含两次“寄养交接单”、“留存联 · 苗圃留存”、“客户联”、撕开虚线文字、加框的约定取回日、“开凭条日期”“办理人”，日期为“2026年12月2日”格式；18 盆全部列出“1号 …”～“18号 …”；没有客户信息时两项“未登记”；姓名为 `<script>alert(1)</script>&"'` 时原样转义、文件中没有 `<script`；内嵌样式含 `@page`、`76mm`、`margin: 3mm`；不含完整号码；不含 `src=`、`href=` 等外部引用。

### 8.2 集成测试（`tests/integration/receipt.test.mjs`，新；进程内启动服务、连真实数据库）

| 用例 | 断言 | 对应 |
| --- | --- | --- |
| 前台、主管、带所属苗圃（`QS`）的主管对其他苗圃的单子，四种可生成状态 | `GET …/receipt` 200，字段逐项与 4.2 一致（单号、约定取回日、进园日、苗圃、脱敏电话、盆数、盆径、`issuedOn` 为测试时钟的今天、`issuedBy.name` 为账号姓名）；与同一时刻 `GET /api/orders/{id}` 的对应字段相同 | AC1、AC2、P-1、P-2、BR-4 |
| 财务 | 在养、已结束、已作废的单子：两个接口都 403 `FORBIDDEN_ROLE`“只有前台和主管能生成交接凭条”，附 `id`（财务先于状态）；`OrderDetail.receipt` 与主管对同一张单拿到的相同（在养单为 `{ canGenerate: true, disabledReason: null }`），即财务能否拿到凭条只由接口的 403 决定，不由这个字段决定 | AC6、FR-027、D4 |
| 已出园、已续寄、续寄单作废后的原单、已作废 | 两个接口 409 `ORDER_STATE_CONFLICT`，`message` 逐字，`status`、`id`；`OrderDetail.receipt.disabledReason` 逐字 | AC8、FR-003、FR-026 |
| 不存在的单号 | 前台与财务都是 404 `ORDER_NOT_FOUND`（先于角色） | FR-029、A-3 |
| 取内容 200 | 响应头 `X-Receipt-Ver: 1`；错误响应没有这个头 | D9 |
| 下载 200 | `Content-Type`、`Content-Disposition`（`filename` 与 `filename*` 都是 `{单号}_hx.html`）、`X-Receipt-Ver: 1`、`Cache-Control: no-store`、`Content-Length` 与正文长度一致；正文含脱敏电话、不含完整号码 | AC5、AC7、AC-106、FR-024 |
| 用原单号请求 | 200，`id` 为现在的单号，`openedByFormerId` 为原单号；下载文件名用现在的单号 | AC-102、AC5（细化） |
| 查询参数 | 前台、主管对在养单 `?a=1`、`?a=1&a=2` 两个接口都 400 `INVALID_QUERY`，`param: "a"`，错误体中没有参数原值 | AC-105、FR-031 |
| 判断顺序（D1） | 财务对在养单与已结束单带 `?a=1` → 403 `FORBIDDEN_ROLE`（角色先于查询参数，与现有 `finance.test.mjs`“005 AC10”同一约定）；任何账号对不存在的单号带 `?a=1` → 404（单号先于角色与查询参数）；前台对已结束、已作废的单子带 `?a=1` → 400（查询参数先于状态） | A-3、现状“角色检查先于查询参数检查” |
| 下载接口带 `Accept: text/html` | 财务（含带 `?a=1`）、已结束、已作废、不存在 → 303，`Location` 为 `/orders/{路径中的单号}/receipt`，正文为空、没有 `Content-Disposition`；未登录 → 302 到 `/login?next=%2Forders%2F{单号}%2Freceipt`；会话过期 → 同上加 `&reason=expired` 并清除 Cookie；前台对在养单 `?a=1` 仍为 400 JSON | FR-026、FR-028～FR-031 |
| 取内容接口带 `Accept: text/html` | 仍为 JSON 错误（转向只对下载接口） | 4.4 |
| 打开后才结束 | 先 200，再登记出园，再下载 → 409（JSON）/ 303（HTML） | AC-104、FR-028 |
| 生成、下载不改数据 | 生成、下载各 3 次前后，`GET /api/orders/{id}` 的完整响应 `deepEqual`（含 `customerRecords`、`notices`、`pauses`、`settlement`、`status`）；`orders`、`customer_records`、`notices` 表的行数不变 | AC9、AC-108、FR-009 |
| 没有客户信息的旧单 | 200，`receipt.customer` 为 `null`；文件中客户姓名、电话为“未登记” | AC-101、FR-018 |
| 日志 | 以上各种结果的请求日志：路由名为 4.7 的三个模板，不含单号、客户姓名、电话（`setLogSink` 收集） | AC-107、FR-032 |
| 现有页面与接口不受影响 | `/orders/{id}/together`、`/orders/{id}` 照常返回页面；`GET /api/orders/{id}` 的 `actions` 与改动前同形（只多了顶层 `receipt`）；同一张单财务与主管的详情去掉 `actions` 后 `deepEqual`（与现有 `finance.test.mjs` 同一断言，覆盖已结束、已作废的单子） | AF-1、AF-5、现状“角色与权限·财务” |

### 8.3 端到端用例（`tests/e2e/receipt.spec.mjs`，新；Playwright，经页面操作，用例码前缀 `RC`）

| 标题（以“007 ”开头） | 做法与断言 |
| --- | --- |
| `007 AC1 前台和主管在四种可生成的状态下看到入口并打开凭条` | 造在养、待取、代管、待处置四张单；前台、主管分别打开详情，链接“生成交接凭条”可见，点击后地址为 `/orders/{单号}/receipt`（同一标签页），一级标题“交接凭条”，凭条中“寄养交接单”出现两次 |
| `007 AC2 客户联的内容与详情页一致` | 客户联依次为单号、约定取回日（加框）、苗圃、客户姓名、客户电话、进园日、盆数、盆径（厘米）、开凭条日期、办理人；与详情页显示的单号、日期、苗圃、姓名、盆数、盆径逐项相同；开凭条日期为测试时钟的今天（“2026年12月31日”格式），办理人为“核验前台” |
| `007 AC3 上半部分为留存联、中间有撕开虚线` | 留存联只有单号、盆数、盆径；`role=separator` 的文字；留存联在客户联之上（`boundingBox` 的 `y`）；两部分盆径列法相同、每行 4 盆 |
| `007 AC4 打印只有凭条，纸宽 76 毫米、页边距 3 毫米` | `page.emulateMedia({ media: 'print' })` 后顶部栏、导航、返回链接、按钮、说明都不可见，凭条可见；`page.pdf({ preferCSSPageSize: true })` 的页面宽度为 76 mm（±0.5 mm）；从 CSSOM 读出 `@page` 规则的 `margin` 为 3mm；点“打印”调用了 `window.print`（打桩计数） |
| `007 AC5 下载的文件名与内容与屏幕上的凭条一致` | 点“下载”得到下载事件，`suggestedFilename()` 为 `{单号}_hx.html`，页面仍在凭条页；把文件内容载入新页面（`page.setContent`），比较两边 `aria-label="交接凭条"` 元素的内容：(1) 取各自的 `innerText`，把连续空白（含换行）压成一个空格、去掉首尾空白后相等；(2) 按顺序取两边留存联、客户联中全部 `dt`/`dd` 名称—取值对（同样压空白）逐项相等，并比较两边的标题行（“寄养交接单”、联名、单号）与撕开虚线文字。页面用 `h()` 构造、文件由服务端拼字符串，两边换行与缩进不同，因此不比较 `textContent` 原文 |
| `007 AC6 财务看不到入口，直接打开凭条与下载地址拿不到凭条` | 财务打开在养单与已结束单的详情：没有“生成交接凭条”（链接与按钮都没有）、没有 `#receipt-note`；打开凭条地址：一级标题“只有前台和主管能生成交接凭条”、链接“← 返回 {单号}”，没有凭条；打开下载地址：没有下载事件，落在凭条页并显示同样的原因 |
| `007 AC7 屏幕、打印与下载文件中都只有脱敏电话` | 凭条页 `page.content()`、凭条接口响应、打印媒体下的凭条文字、下载文件都含 `138****xxxx` 形式、都不含完整号码；详情页照常显示 3-4-4 完整号码（AF-3） |
| `007 AC8 已结束和已作废的单子不能生成` | 已出园、已续寄、已作废三张单：详情页禁用的按钮“生成交接凭条”与说明文字逐字；凭条地址与下载地址显示原因（已出园/已续寄/已作废三种文字）与“← 返回 {单号}”，没有下载事件 |
| `007 AC9 生成、打印、下载后寄养单没有变化` | 生成、打印（打桩）、下载前后 `GET /api/orders/{id}` 的响应完全相同；详情页客户信息记录条数不变 |
| `007 AC-101 没有客户信息的旧单印“未登记”` | 旧单造数入口建单，凭条客户姓名、客户电话为“未登记”，下载文件同样 |
| `007 AC-102 用原单号打开凭条页印现在的单号` | 转苗圃后用原单号打开凭条地址：`role=status` 提示文字；凭条印现在的单号；下载文件名用现在的单号 |
| `007 AC-103 单号不存在` | 凭条地址与下载地址：一级标题“没有找到寄养单 {单号}”与“← 返回列表”，没有下载事件 |
| `007 AC-104 打开凭条页后单子出园，再点下载` | 前台打开凭条页；主管经接口登记出园；前台点“下载”：没有下载事件，页面显示“这张寄养单已结束（已出园），不能生成交接凭条” |
| `007 AC-105 AC-106 接口的查询参数与版本头` | 经 `request` 调两个接口：带查询参数 400 指明参数；下载与取内容的 200 响应头都有 `X-Receipt-Ver: 1` |
| `007 AC-108 AC-109 未登录转登录页，可重复生成与下载` | 未登录打开凭条地址转到 `/login?next=…`，登录后回到凭条页；同一张单连续下载两次都成功、内容相同（开凭条日期、办理人相同） |
| `007 AC-110 18 盆与 50 个字的姓名全部印出且不超宽` | 18 盆全部列出（“1号”～“18号”），姓名完整；打印媒体下凭条元素 `scrollWidth <= clientWidth`；PDF 页面宽仍为 76 mm |

另：带所属苗圃的主管（`e2e-nursery-supervisor`）对其他苗圃的单子能生成凭条，合在 AC1 用例里断言（P-2）。

### 8.4 现有测试

全部照常通过，不修改；本次不删除任何测试。逐项说明为什么不受影响：

- `tests/integration/finance.test.mjs` 第 41～59 行（财务与主管的详情去掉 `actions` 后 `deepEqual`）：`receipt` 只按状态取值，两者相同（D4）。
- 对 `actions` 整形比较的测试（`finance.test.mjs` 第 118 行、`operations.test.mjs` 第 281 行、`void.test.mjs` 第 22、30 行、`moves.test.mjs` 第 83 行）：`actions` 的字段与取值不变；`rules.mjs` 只新增 `ALLOWED.receipt`、`ACTION_NAMES.receipt` 与 `isAllowed`，`allowedActions` 不读新增项。
- 生成前后比较同一账号详情的测试：同一账号前后 `receipt` 相同。

实现第 0、4 步后各跑一次全部单元与集成测试确认。

## 9. 要修改的已有测试

无（理由见 8.4）。

## 10. 自行决定的技术做法与理由

| 编号 | 做法 | 理由 |
| --- | --- | --- |
| D1 | 判断顺序为登录 → 单号是否存在 → 角色 → 查询参数 → 状态。角色、查询参数与状态都在处理函数里判断，不用路由级 `roles`；路由设 `queryInHandler: true`，路由层不解析查询参数，处理函数在角色检查之后调用现有 `parseQuery` | 规格 A-3 要求“单号不存在先于以上判断”，而路由级角色检查在读单子之前，所以角色只能放进处理函数；财务本来就能查看全部寄养单，先查单号不泄露任何内容。现有接口的角色检查与守卫都先于查询参数检查（现状接口错误表 `FORBIDDEN_ROLE` 一行、“代码约定”；`finance.test.mjs`“005 AC10”），因此查询参数检查也挪进处理函数、放在角色之后，财务带了查询参数仍得到 403，与现有接口一致（按计划审查意见修订）。查询参数放在状态之前，与现有办理、预览接口“查询参数先于单子状态”一致。`parseQuery` 与错误体沿用，不另写解析 |
| D2 | “下载”用不带 `download` 属性的普通链接；下载接口在 `Accept` 含 `text/html` 且不能给文件时转回凭条页（303）或登录页（302） | 带 `download` 属性的链接遇到错误时浏览器只显示“下载失败”，看不到原因，满足不了 FR-028/AC-104；转回凭条页后由凭条页按此刻的状态显示原因，“点下载”“直接打开下载地址”“会话过期后点下载”走同一条路，不必再做一个服务端拼文字的说明页 |
| D3 | 凭条页用 `h()` 按凭条视图构造凭条，下载文件由服务端按同一凭条视图拼 HTML，两者共用 `public/receipt.css` 与同一结构 | 沿用“页面元素用 `h()` 构造，数据一律以文本写入”的约定；不把服务端拼好的 HTML 塞进页面。内容一致由同一视图与端到端比较两边文字（压空白后整体比较加名称—取值对逐项比较，AC5）保证 |
| D4 | 详情接口新增顶层字段 `receipt`，不往 `actions` 里加；`receipt` 只按状态取值、不看角色。财务不显示入口由详情页按 `isFinance()` 隐藏，财务拿不到凭条由两个凭条接口在服务端返回 403 保证 | 现有测试对 `actions` 做整形比较，`finance.test.mjs` 第 51～53 行要求财务与主管的详情去掉 `actions` 后完全相同（现状“角色与权限·财务”：财务看到的详情内容与主管相同，只有可办操作不同）。按状态取值既满足 FR-003 的灰掉原因，又保持这条约定，已有测试不用改；FR-004、FR-027 由页面与接口分别满足（按计划审查意见修订） |
| D5 | 已结束的单子有出园日写“已出园”，否则写“已续寄” | 规格 FR-026 要求“按这张单是出园还是续寄结束的写”；续寄单作废后原单是“按续寄日出园结算”，有出园日与结算，详情页也写“出园结算”，归为“已出园”。这一种单子的写法已由产品负责人决定按此推荐做（DC-HT-DLV-20261231-9856F9EDB580-0001，2026-12-31） |
| D6 | 取单与盆栽在一个只读快照里进行 | 与列表、导出的做法一致，避免凭条上的盆数与盆径取自不同时刻 |
| D7 | 下载文件加 `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`，不含脚本与外部引用 | 文件离开系统后在本地打开，没有服务端的安全响应头；即使转义有疏漏也不会执行脚本或外连（S-4） |
| D8 | `@page` 沿用原型 `size: 76mm 297mm; margin: 3mm` | 已批准原型的写法；CSS 不支持只定宽度、高度随内容，297 mm 足够常见单子（18 盆的凭条约 150 mm），更长时按 `.part` 不断开的规则分页（风险 K-1） |
| D9 | 取凭条内容接口的 200 响应也带 `X-Receipt-Ver: 1` | 前台实际打印走凭条页与取凭条内容接口；组织经验加这个头是为了“前台反映打印结果不对时，便于排查打印的是哪一版凭条”。规格 FR-025、AC-106 只要求文件接口带，多带一个响应头不改变任何产品行为（按计划审查意见采纳） |
| D10 | 可以生成的状态放进 `rules.mjs` 的 `ALLOWED`（`receipt: OPEN`），`receipt.mjs` 经新导出的 `isAllowed` 读取，只负责规格定死的文字 | 现状“代码约定”要求各操作的前提状态集中在这张表；避免两份状态清单日后不一致（按计划审查意见采纳）。不用 `stateConflict` 生成文字，因为规格的文字（FR-003、FR-026）与它的通用写法不同 |

## 11. 风险

| 编号 | 风险 | 应对 |
| --- | --- | --- |
| K-1 | 盆数没有上限（现状规则 8），盆很多的单子凭条可能长过一页 297 mm | 18 盆的凭条约 150 mm，常见单子在一页内；更长时 `.part`、`.cut` 不跨页断开，留存联与客户联各自完整，最坏情况分在两页上连续打印。端到端用 18 盆证明不超宽、全部列出（AC-110） |
| K-2 | 实际打印效果受打印机驱动与浏览器打印对话框设置影响（例如在对话框里把“边距”改成“无”或选了别的纸张） | 页面按 CSS `@page` 指定纸宽与页边距，Chromium 在“默认”设置下照此排版（端到端以 PDF 证明）；实体打印机的输出列为测试缺口（6.7），验收时由人确认 |
| K-3 | 下载文件离开系统后在没有中文字体的电脑上打开，字形可能不同 | 宽度按毫米固定、长文字 `overflow-wrap: anywhere`，换字体只影响字形，不超出 76 mm；不内嵌字体（体积与授权都不划算） |
| K-4 | 旧单的单号是自由文字，可能含文件名不允许或非 ASCII 的字符 | `filename*` 用 UTF-8 百分号编码给出原样文件名，`filename` 给 ASCII 替代名（4.3）；路径中的单号沿用现有解码，解码失败为 404 |
| K-5 | 规格本身的问题 | 未发现与意图矛盾、缺少必须的规则或做不到的地方。两处需要按规格原文解释的：A-3“单号不存在先于以上判断”与现有“角色检查在路由层、先于读数据”的做法不同，按规格做，角色仍先于查询参数，与现有约定一致（D1）；FR-026“按出园还是续寄结束的写”在“续寄单作废、原单按续寄日出园结算”这种单子上，按有出园日写“已出园”（D5），产品负责人已于 2026-12-31 决定按此做（DC-HT-DLV-20261231-9856F9EDB580-0001） |
| K-6 | 拆分建议 | 无需拆分：改动集中在一个领域文件、一个接口文件、一个新页面和详情页一处入口，一次交付可以完成 |

## 12. 待验证假设与后备做法

| 假设 | 依赖它的做法 | 验证失败时的后备 |
| --- | --- | --- |
| H-1 端到端环境的 Chromium 在 `page.pdf({ preferCSSPageSize: true })` 时按 `@page size` 给出 76 mm 宽的页面 | AC4、AC-110 用 PDF 页面宽度证明纸宽 | 改为在打印媒体下读凭条元素的实际宽度（≤ 70 mm 换算的像素）并从 CSSOM 读出 `@page` 的 `size` 与 `margin`，仍能证明排版按 76 mm、3 mm 设计 |
| H-2 Playwright 中点普通链接、服务端回 `Content-Disposition: attachment` 时触发下载事件且页面停在凭条页；回 303 时页面转到凭条页 | AC5、AC6、AC8、AC-104 的下载断言 | 改为在用例里用 `page.request` 带 `Accept: text/html` 请求下载地址，断言 303 与 `Location`，再打开该地址断言原因；凭条页的下载链接做法不变 |

两项都是浏览器的标准行为，由实现第 6 步的端到端用例在测试环境验证；结论不改变任何产品行为。

## 13. 回退方式

本次只改代码，不改数据结构、配置与外部资源，不写任何数据。

- 出问题时回退本次合并提交并重新部署即可：详情页的“生成交接凭条”入口、凭条页与两个接口随之消失，寄养单数据不受影响（凭条从不写库）。
- 回退后留下的：无库内数据。
- 撤不回的：已经打印交给客户的凭条和已经下载留底的文件留在客户与苗圃手里，系统无法收回；其中客户电话已脱敏、没有完整号码。

## 14. 验收标准与证明对照

| 验收标准 | 单元 | 集成 | 端到端 |
| --- | --- | --- | --- |
| AC1（含细化） | `receiptEntry` | 四种状态 × 三种账号 200；`OrderDetail.receipt` | `007 AC1` |
| AC2（含细化） | `receiptView`、`receiptFileHtml` | 字段与详情一致 | `007 AC2` |
| AC3（含细化） | `receiptFileHtml` | — | `007 AC3` |
| AC4 | `receiptFileHtml`（样式） | — | `007 AC4`；实体打印为测试缺口 |
| AC5（含细化） | `receiptFileName` | 下载响应头、原单号 | `007 AC5`、`007 AC-102` |
| AC6（含细化） | `receiptBlock` | 财务 403、HTML 转向；财务详情与主管相同 | `007 AC6` |
| AC7 | `receiptView`、`receiptFileHtml` | 正文不含完整号码 | `007 AC7` |
| AC8（含细化） | `receiptBlock`、`receiptEntry` | 409、HTML 转向 | `007 AC8` |
| AC9 | — | 前后 `deepEqual`、表行数 | `007 AC9` |
| AC-101 | `receiptView`、`receiptFileHtml` | 旧单 | `007 AC-101` |
| AC-102 | — | 原单号 | `007 AC-102` |
| AC-103 | — | 404 先于角色、转向 | `007 AC-103` |
| AC-104 | — | 打开后才结束 | `007 AC-104` |
| AC-105 | — | 查询参数 400 | `007 AC-105 AC-106` |
| AC-106 | — | 版本头（下载；取内容见 D9） | `007 AC-105 AC-106` |
| AC-107 | — | 日志（测试缺口，6.7） | — |
| AC-108 | — | 重复 3 次 | `007 AC-108 AC-109` |
| AC-109 | — | 未登录、过期转向 | `007 AC-108 AC-109` |
| AC-110 | `receiptFileHtml`（18 盆） | — | `007 AC-110` |
| AF-1～AF-8 | — | `actions` 同形、其他页面照常、日志 | `007 AC7`（AF-3）；现有用例全部照常通过 |

## 15. 本版修订（对计划审查意见与人的回答）

| 来源 | 处理 |
| --- | --- |
| 审查意见（要紧）：`receipt` 随角色取值会让 `finance.test.mjs` 第 51～53 行失败 | 采纳推荐改法：`receipt` 只按状态取值（3、4.1、6.5、8.2、8.4、D4）；财务不显示入口仍由页面 `isFinance()` 隐藏（5.1），财务拿不到凭条仍由接口 403 保证（4.2）。已有测试仍一个不改，8.4 逐项写明理由 |
| 审查意见：能生成的状态另写一份 | 采纳：放进 `rules.mjs` 的 `ALLOWED`（`receipt: OPEN`），新增 `isAllowed`；`receipt.mjs` 只生成规格文字（第 2 节第 0 步、第 3 节、D10） |
| 审查意见：AC5 逐字比较要写明空白处理 | 采纳：压连续空白后比较 `innerText`，并逐项比较名称—取值对（8.3） |
| 审查意见：取凭条内容接口也带版本头 | 采纳：取内容接口 200 响应也带 `X-Receipt-Ver: 1`（4.2、6.5、8.2、8.3、D9） |
| 审查意见（第二轮）：凭条接口先查查询参数再查角色，与现有接口“角色检查先于查询参数检查”不一致 | 采纳第一种改法：判断顺序改为登录 → 单号是否存在 → 角色 → 查询参数 → 状态（2 第 3 步、4.2、4.4、8.2、D1、K-5）；路由新选项 `queryInHandler` 让处理函数在角色之后调用现有 `parseQuery`。财务带查询参数得到 403；新增集成用例断言这一顺序 |
| 产品负责人回答 DC-HT-DLV-20261231-9856F9EDB580-0001（续寄单作废后原单的原因文字） | 按推荐：写“这张寄养单已结束（已出园），不能生成交接凭条”（3、D5、K-5），不再是待确认项 |

没有不同意的审查意见。
