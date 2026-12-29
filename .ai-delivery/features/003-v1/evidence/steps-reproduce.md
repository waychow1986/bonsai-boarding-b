# 复现步骤（第 1 轮独立核验）

通用：浏览器请求带测试时钟头 `X-Test-Clock-Token`（取自测试环境注入的机密，此处不写值）与 `X-Test-Now: {日期}T09:00:00+08:00` 指定“今天”；以 `e2e-frontdesk`（前台）或 `e2e-supervisor`（主管）登录。

1. 造数：按测试报告“测试数据”一节，用 `POST /api/orders`（今天 = 进园日）建单；暂停 `POST /api/orders/{id}/pauses`、通知 `POST .../notices`、续寄 `POST .../renewals`、转待处置（主管）`POST .../transfer`；上线前已结算单经 `POST /api/test-support/legacy-orders` 带 `checkOut: {date}`。
2. 出园（AC1/AC2/AC7/AC9/AC-103/AC-105）：详情页点“登记出园”→ 在“出园日”填日期 → 等结算预览 → 截图 → 点“确认出园” → 截图详情；同时取 `GET /api/orders/{id}/checkout-preview?date=` 与 `GET /api/orders/{id}` 存 JSON。
3. 作废（AC9/AC5）：主管打开续寄单详情 → “作废” → 看原单结算预览 → 填原因 → “确认作废” → 打开原单详情。
4. 状态与列表（AC3/AC4/AC-106）：分别以 2/28、3/1、3/5、3/6、3/7、3/12 为今天打开详情与列表；对每个状态标签调用 `GET /api/orders?status=` 并与逐张详情状态比对；页面上点“代管”“待处置”标签截图。
5. 转待处置（AC-107）：主管 4/5、4/6 打开 O7a 点“转为待处置”（4/6 在确认框点“确认转入”）；前台 4/6 看按钮并直接调用接口。
6. 新建页（AC8/AC-101）：2/26、3/10 打开 /orders/new，填盆径 34.9/35/39.9/40，读每行提示与“大盆说明”；桌面 1440 与手机 390 各一次。
7. 原型对照：用同一 Chromium 打开已批准原型 `prototype/*.html`（file://）对应场景截图，文件名 `PROTO-*.png`。
