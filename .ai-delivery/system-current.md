# 系统现状

基线提交：`58a1737a77c894dc34853328abc1287cabdde6d4`。仓库共 6 个受版本管理的文件：`.gitignore`、`AGENTS.md`、`README.md`、`package.json`、`src/orders.mjs`、`tests/orders.test.mjs`。仓库中没有 `.ai-delivery/` 目录。

# 一、技术层

## 模块结构

| 位置 | 职责 |
| --- | --- |
| `src/orders.mjs` | 寄养单的登记与查询：`createStore`、`createOrder`、`findOrder`、`listOrders`，以及内部校验函数 `check`（`src/orders.mjs:9-31`） |
| `tests/orders.test.mjs` | `src/orders.mjs` 的单元测试（4 个用例） |
| `package.json` | 包信息与测试脚本 |
| `README.md` | 项目说明：业务背景、已有功能、寄养单数据示例、测试命令 |
| `AGENTS.md` | 项目宪章 |
| `.gitignore` | 忽略 `node_modules/` |

本仓库只是业务核心模块，没有服务端入口、页面、命令行入口或启动脚本（`package.json:7-9` 只有 `test` 脚本；`README.md:3`）。

## 技术栈和版本

- 语言与运行时：Node.js，ES 模块（`package.json:5` `"type": "module"`；源文件扩展名 `.mjs`；`README.md:3`）。仓库未声明 Node.js 版本（`package.json` 中没有 `engines` 字段，也没有 `.nvmrc` 等版本文件）。
- 包：`plant-boarding`，版本 `0.3.0`，`private: true`（`package.json:2-4`）。
- 第三方依赖：无。`package.json` 没有 `dependencies` / `devDependencies`，仓库中没有锁文件（`package.json`；`README.md:3` “不依赖第三方包”）。
- 测试框架：Node.js 内置 `node:test` 与 `node:assert/strict`（`tests/orders.test.mjs:1-2`）。

## 构建、运行、测试命令

- 构建：无构建步骤（`package.json:7-9`）。
- 运行：无可运行的入口；模块由调用方 `import` 使用（`src/orders.mjs` 只有导出函数）。
- 测试：`npm test`，即 `node --test tests/`（`package.json:8`；`README.md:25-29`）。

## 外部依赖和配置

- 外部服务（数据库、缓存、消息、第三方接口）：无。数据保存在调用方传入的内存存储对象中（`src/orders.mjs:5-7`）。
- 环境变量与配置文件：无。代码中没有读取 `process.env` 或任何配置文件（`src/orders.mjs`）。

## 对外接口

本模块没有 HTTP 接口；对外接口是 `src/orders.mjs` 导出的 4 个函数。错误一律以抛出 `Error` 表示，没有错误码，只有错误消息文本。

### `createStore()`（`src/orders.mjs:5-7`）

- 参数：无。
- 返回：`{ orders: Map }`，`orders` 以寄养单号为键、寄养单对象为值。

### `createOrder(store, input)`（`src/orders.mjs:33-41`）

- 参数：`store` 为 `createStore()` 的返回值；`input` 为寄养单字段：`id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate`、`pots`（每项 `diameterCm`、`dailyPrice`）。
- 处理：先按 `check` 校验（`src/orders.mjs:34`），再检查单号是否已存在（`src/orders.mjs:35-37`）；保存的对象为 `input` 的浅拷贝，`checkOut` 强制为 `null`，`pots` 中每项再浅拷贝一次（`src/orders.mjs:38`）。`input` 中上述字段以外的其他字段也会原样保存（同一行的展开写法）。
- 返回：保存进存储的寄养单对象本身（`src/orders.mjs:39-40`）。
- 错误（抛出 `Error`，消息原文）：

| 条件 | 消息 | 出处 |
| --- | --- | --- |
| `id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate` 任一为假值（缺失、空字符串等） | `缺少 {字段名}` | `src/orders.mjs:10-14` |
| `orderedOn`、`checkIn`、`pickupDate` 任一不匹配 `/^\d{4}-\d{2}-\d{2}$/` | `{字段名} 不是 YYYY-MM-DD 格式` | `src/orders.mjs:3`、`src/orders.mjs:15-19` |
| `pickupDate` 按字符串比较小于 `checkIn` | `约定取回日不能早于进园日` | `src/orders.mjs:20-22` |
| `pots` 不是数组或为空数组 | `至少要有一盆` | `src/orders.mjs:23-25` |
| 任一盆的 `diameterCm > 0` 或 `dailyPrice > 0` 不成立 | `每盆要有大于 0 的盆径和日单价` | `src/orders.mjs:26-30` |
| 存储中已有同一 `id` | `寄养单 {id} 已存在` | `src/orders.mjs:35-37` |

校验按上表自上而下进行，遇到第一个不合要求的条件即抛出（`src/orders.mjs:9-31`、`src/orders.mjs:34-37`）。

### `findOrder(store, id)`（`src/orders.mjs:43-45`）

- 返回：存储中该单号的寄养单对象（存储中的同一对象，不是拷贝）；不存在时返回 `null`。不抛错。

### `listOrders(store, nursery)`（`src/orders.mjs:47-49`）

- 参数 `nursery`：苗圃代码，可省略。
- 返回：新数组。`nursery` 为假值（省略、空字符串等）时返回全部寄养单；否则只返回 `order.nursery === nursery` 的寄养单。顺序为登记顺序（`Map` 的插入顺序）。数组元素是存储中的同一对象。不抛错。

## 数据模型

没有数据库，也没有表。唯一的数据集合是存储对象中的 `orders`（`Map`，键为寄养单号），由 `createStore()` 创建（`src/orders.mjs:5-7`），存在进程内存中，不持久化。

寄养单对象的字段（`src/orders.mjs:10-30`、`src/orders.mjs:38`；示例见 `README.md:11-21`）：

| 字段 | 含义 | 代码中的约束 |
| --- | --- | --- |
| `id` | 寄养单号，例 `JY26QS0001` | 必填（非假值）；存储内唯一。代码不校验单号格式 |
| `nursery` | 苗圃代码，例 `QS` | 必填（非假值）。代码不校验取值范围 |
| `orderedOn` | 下单日期 | 必填，`YYYY-MM-DD` 格式（仅正则校验，不校验是否为真实日期）；与其他日期之间无先后校验 |
| `checkIn` | 进园日 | 必填，`YYYY-MM-DD` 格式 |
| `pickupDate` | 约定取回日 | 必填，`YYYY-MM-DD` 格式，不得早于 `checkIn`（可以等于） |
| `checkOut` | 出园日 | 登记时固定写为 `null`，模块中没有修改它的函数 |
| `pots` | 盆栽列表，每项 `{ diameterCm, dailyPrice }` | 非空数组；每项盆径、日单价都须大于 0 |

说明文档与代码的差异（以代码为准）：

- `README.md:19` 写日单价为“元，两位小数”；代码只校验 `dailyPrice > 0`，不校验小数位数（`src/orders.mjs:27`）。
- `README.md:23` 写日期“按苗圃所在地的日历日”；代码只做 `YYYY-MM-DD` 正则匹配，不做日历有效性或时区处理（`src/orders.mjs:3`、`src/orders.mjs:15-19`）。

## 可测性约定

- 关键控件：无页面，无控件。
- 造数入口：`createStore()` 创建独立的空存储，`createOrder(store, input)` 写入数据（`src/orders.mjs:1` 注释说明存储由调用方传入“便于测试各用各的数据”；`src/orders.mjs:5-7`、`src/orders.mjs:33-41`）。测试中用工厂函数 `input(id, nursery = 'QS')` 生成合法登记数据（`tests/orders.test.mjs:5-8`）。
- 清理入口：无专门的清理函数；每个测试新建自己的存储（`tests/orders.test.mjs:11`、`17`、`23`、`28`），存储随进程结束消失。
- 测试身份：无（模块没有用户、登录或权限概念）。

## 代码约定

- ES 模块、具名导出，源文件 `.mjs`：`package.json:5`、`src/orders.mjs`。
- 存储对象由调用方创建并作为第一个参数传入每个函数：`src/orders.mjs:1`、`src/orders.mjs:33`、`43`、`47`。
- 输入校验集中在内部函数 `check`，校验失败抛出带中文消息的 `Error`：`src/orders.mjs:9-31`。
- 返回给调用方的“不存在”用 `null` 表示：`src/orders.mjs:44`。
- 测试文件放在 `tests/`，命名 `*.test.mjs`，测试名用中文描述业务规则：`tests/orders.test.mjs`。

## 只供测试的入口与开关

无。`createStore()` 是正式接口，不是只为测试开放的入口（`src/orders.mjs:5-7`）；代码中没有测试专用的接口、页面或配置开关。

# 二、产品层

## 角色与权限

无。代码中没有用户、角色、登录或权限校验，任何调用方都可以调用全部 4 个函数（`src/orders.mjs`）。

## 页面与入口

无页面。业务入口只有 `src/orders.mjs` 导出的函数：登记寄养单（`createOrder`）、按单号查询（`findOrder`）、列出寄养单（可按苗圃筛选，`listOrders`）。`README.md:7` 的功能说明与此一致。

## 业务规则

1. 业务背景：客户把盆栽寄放在苗圃，按天付养护费，到期取回（`README.md:3`）。代码中目前只有寄养单的登记与查询，没有计费、取回（出园）、修改或删除寄养单的功能（`src/orders.mjs`）。
2. 登记寄养单必须给出单号、苗圃代码、下单日期、进园日、约定取回日（`src/orders.mjs:10-14`）。
3. 三个日期都必须是 `YYYY-MM-DD` 格式，不含时刻（`src/orders.mjs:15-19`；`README.md:23`）。
4. 约定取回日不能早于进园日，可与进园日同一天（`src/orders.mjs:20-22`；测试 `tests/orders.test.mjs:22-25`）。
5. 一张寄养单至少要有一盆；每盆的盆径（厘米）和日单价（元）都必须大于 0（`src/orders.mjs:23-30`；单位见 `README.md:19`）。盆数没有上限，盆径、日单价没有上限（`src/orders.mjs:23-30` 中无上限判断）。
6. 同一单号不能登记两次（`src/orders.mjs:35-37`；测试 `tests/orders.test.mjs:16-20`）。单号在同一存储内唯一，不区分苗圃。
7. 新登记的寄养单出园日为空（`null`），表示尚未取走（`src/orders.mjs:38`；`README.md:18`；测试 `tests/orders.test.mjs:10-14`）。
8. 按单号查询，查不到时返回空（`null`）（`src/orders.mjs:43-45`）。
9. 列出寄养单时可按苗圃代码筛选（精确匹配），不给苗圃代码时列出全部，结果按登记先后排列；没有分页（`src/orders.mjs:47-49`；测试 `tests/orders.test.mjs:27-32`）。
