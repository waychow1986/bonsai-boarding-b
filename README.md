# 盆栽寄养

苗圃的盆栽寄养服务：客户把盆栽寄放在苗圃，按天付养护费，到期取回。本仓库包含业务核心模块与一个 Node.js 网页服务（ES 模块；运行时只依赖 PostgreSQL 客户端 `pg`）。

## 已有功能

- `src/orders.mjs`：寄养单的登记与查询（`createOrder`、`findOrder`、`listOrders`），数据存在调用方传入的存储对象里（`createStore()`）；`orderProblems(input)` 按同一套登记规则列出全部问题。
- `src/domain/`：不碰数据库的业务规则——状态（在养、待取、代管、待处置、已结束、已作废，按“今天”自动判断）、养护费结算（养护日、大盆 1.5 倍（大盆界线与转代管时点按口径：原口径（2027 年 3 月 1 日前出园）40 厘米、第 8 个养护日起代管；第 2 版（3 月 1 日起）35 厘米、第 6 个；第 3 版（9 月 1 日起）35 厘米、第 4 个，见 `rulebook.mjs`）、3 天保底、代管与待处置翻倍、参展暂停期间不计、整单四舍五入到角、续寄链合并结算）、转待处置条件、参展暂停的规矩（`pauses.mjs`）、通知 / 出园 / 续寄 / 作废的规则。
- `src/server/`：网页服务 `web`——登录（前台、主管、财务三种角色；财务只读，005）、寄养单列表（按状态、苗圃、单号或原单号、客户电话（完整号码或后四位）筛选，每页 20 / 50 / 100 张，按进园日排序，主管可把当前查询结果导出为 Excel 文件）、详情（客户信息的补填与修改、参展暂停的登记 / 修改 / 撤销、取回通知记录、转待处置、续寄、登记出园与结算明细、主管作废、转苗圃）、新建寄养单（客户姓名、电话必填；系统自动给正式单号 `JY` + 年份两位 + 苗圃代码 + 四位流水号）、几张单一起结账（同一客户电话、同一苗圃，编号 `HJ…`，005）、月度对账单（按苗圃、按出园月份列出应收、拆分与断号，可导出 Excel；财务看全部苗圃，主管看所属苗圃，005）、交接凭条（前台、主管在详情页生成，凭条页 `/orders/{单号}/receipt` 可打印（76 毫米纸宽）、下载 `{单号}_hx.html`，接口 `GET /api/orders/{id}/receipt` 与 `GET /api/orders/{id}/receipt/file`，客户电话脱敏，007）。页面在 `public/`，接口说明见 `docs/api.md`。

## 寄养单的数据

```js
{
  id: 'JY26QS0001',          // 寄养单号（网页服务新建时由系统给；src/orders.mjs 的内存存储仍由调用方指定）
  nursery: 'QS',             // 苗圃代码
  orderedOn: '2026-04-01',   // 下单日期
  checkIn: '2026-04-02',     // 进园日
  pickupDate: '2026-04-20',  // 约定取回日
  checkOut: null,            // 出园日，取走前为 null
  pots: [{ diameterCm: 32, dailyPrice: 4.5 }], // 每盆的盆径（厘米）和日单价（元，两位小数）
  customer: { name: '张丽华', phone: '13812345678' } // 客户姓名与 11 位手机号（网页服务，004）；上线前已有、还没补填的单子为 null
}
```

日期一律是 `YYYY-MM-DD` 字符串，按苗圃所在地的日历日，不含时刻。

## 运行

服务只从平台注入的环境变量读取配置：

| 变量 | 用途 |
| --- | --- |
| `AIDH_DEP_DB_ADDRESS`、`AIDH_DEP_DB_DATABASE`、`AIDH_DEP_DB_USER`、`AIDH_DEP_DB_PASSWORD`、`AIDH_DEP_DB_SSLMODE` | PostgreSQL 连接（缺少时启动失败） |
| `AIDH_SECRET_ACCOUNTS` | 员工账号 JSON 数组 `[{login,name,role,password,nursery?}]`，`role` 为 `frontdesk`、`supervisor` 或 `finance`；主管可带 `nursery`（所属苗圃代码，只限制对账单）；启动时同步，不在列表中的配置账号停用 |
| `AIDH_CONFIG_NURSERY_TIME_ZONE` | 苗圃时区，缺省 `Asia/Shanghai` |
| `AIDH_SECRET_TEST_CLOCK_TOKEN` | 只在测试环境：开启按请求指定“现在”的测试时钟，以及造数入口 `POST /api/test-support/legacy-orders`、`POST /api/test-support/used-serials`（见 `docs/api.md`） |
| `PORT` | 监听端口，缺省 8080 |

```
npm ci
npm start                                   # 即 node src/server/main.mjs：执行数据库迁移、同步账号、监听端口
node scripts/provision-test-accounts.mjs    # 测试环境准备：建核验账号 e2e-frontdesk、e2e-supervisor、e2e-finance、e2e-nursery-supervisor（所属苗圃 E2ESUP）
```

## 测试

```
npm test                  # 单元测试：node --test tests/orders.test.mjs tests/unit/，几秒内完成
npm run test:integration  # 集成测试：连 dev 库，每次建独立 schema，约 15 秒
npm run test:e2e          # 端到端（Playwright）：需要 AIDH_SERVICE_WEB_URL、测试时钟令牌与核验账号口令；
                          # 每次运行在专用的苗圃代码 T{运行号}{用例码} 下造数，结束时按苗圃清理（清理要连库的 AIDH_DEP_DB_*）
```
