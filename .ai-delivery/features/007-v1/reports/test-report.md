# 测试报告：寄养交接凭条（007-v1）· 独立核验（第 2 轮复验 AC-110）

- 第 2 轮（本轮）：候选提交 20e598fb，`recheck` 第 2 轮、`basis: failed`，只重验 `items` 中的 AC-110（第 1 轮不达标）；其余条目沿用第 1 轮结论，本轮未重做。见下文“第 2 轮复验”。
- 第 1 轮测试环境：`web` https://cand-9856f9edb580.eastus2.cloudapp.azure.com（候选提交 02b8e789），Chromium（Playwright）亲手操作；“今天”为苗圃所在地 2026-12-31（真实时钟，未改）。
- 范围：`recheck` 第 1 轮、`verificationScope: full`，判定全部条目。
- 依据：意图第 2 版 AC1～AC9；规格 `spec.md` 第 5 节细化与 AC-101～AC-110；第 9 节观感检查点 LF-001～LF-011；已批准原型 `prototype/`；人的决定 GR-ca21b081a0cb41dfa579c4831ac4821b:1（R1～R8）、DC-HT-DLV-20261231-9856F9EDB580-0001。
- 造数：见 `evidence/00-seed-steps.md`、`evidence/00-seed-orders.json`。

## 要判定的条目

| 编号 | 考什么 | 风险 |
| --- | --- | --- |
| AC1 | 前台/主管在四种可生成状态下有入口，点后显示标题“寄养交接单”的凭条（细化：页头按钮、当前标签页 `/orders/{单号}/receipt`、返回/打印/下载） | 高（核心流程） |
| AC2 | 客户联内容、顺序与详情页一致；开凭条日期为今天、办理人为当前账号姓名 | 高 |
| AC3 | 上半部分留存联（单号、盆数、盆径）、撕开虚线、两部分抬头 | 中 |
| AC4 | 打印只有凭条，76 毫米纸宽、3 毫米页边距 | 中 |
| AC5 | 下载文件名 `{单号}_hx.html`，文件内容与屏幕凭条一致；原单号打开时用现在的单号 | 高 |
| AC6 | 财务没有入口，直接打开凭条/下载地址拿不到凭条 | 高（权限） |
| AC7 | 屏幕、打印、下载中电话只显示前 3 后 4 | 高（隐私） |
| AC8 | 已结束/已作废不能生成：灰掉按钮与原因；直接打开地址显示原因 | 高 |
| AC9 | 生成、打印、下载后寄养单不变 | 高（数据） |
| AC-101 | 没有客户信息印“未登记” | 中 |
| AC-102 | 原单号打开：提示、印现在的单号 | 中 |
| AC-103 | 单号不存在 | 中 |
| AC-104 | 打开凭条页后单子出园/作废，再点下载 | 高 |
| AC-105 | 两个接口带查询参数 400，指明参数，不回显原值 | 中 |
| AC-106 | 凭条文件响应头 `X-Receipt-Ver: 1` | 中 |
| AC-107 | 日志不含客户姓名、电话、单号 | 中 |
| AC-108 | 重复生成、打印、下载 | 中 |
| AC-109 | 未登录转登录页，登录后回到凭条页 | 中 |
| AC-110 | 18 盆、50 字姓名全部印出且不超 76 毫米 | 中 |
| LF-001～LF-011 | 观感检查点（规格第 9 节），逐屏对照原型 | 中 |

## 进度

- 第 1 轮已验：AC1～AC9、AC-101～AC-110（AC-110 不达标）、LF-001～LF-011，截图对照、未申报事项、冒烟挑选
- 第 2 轮范围：AC-110（`recheck.items`）
- 第 2 轮已验：AC-110 —— 达标
- 剩余：无
- 下一步：无（第 2 轮完成）

## 逐条结论

### AC1 前台或主管在可生成状态下的入口与凭条 —— 达标

- 预期：前台、主管（含设了所属苗圃 E2ESUP 的主管，规格 P-2）打开在养、待取、代管、待处置的详情页，页头有“生成交接凭条”；点后在当前标签页打开 `/orders/{单号}/receipt`，页上有“← 返回 {单号}”“打印”“下载”，凭条两部分标题都为“寄养交接单”（AC1 原句 + 规格 AC1 细化、FR-001/002、R1/R2）。
- 操作：三个账号分别登录，依次打开 A（在养）、B（待取）、C（代管，苗圃 QAH）、D（待处置）的详情页，点“生成交接凭条”。
- 看到：12 次都有可点的主按钮“生成交接凭条”，排在办理按钮一排的最前面；点后地址为 `/orders/{单号}/receipt`，标签页数不变（同一标签页）；一级标题“交接凭条”，凭条两处 `.t` 均为“寄养交接单”；“← 返回 {单号}”“打印”“下载”都可见。所属苗圃为 E2ESUP 的主管对 QAS、QAH 的单子同样能生成，办理人印“核验苗圃主管”。
- 证据：`evidence/AC1-steps-result.json`；`evidence/AC1-front-A-detail.png`、`evidence/AC1-front-A-receipt.png`（以及 B/C/D 同名截图）、`evidence/AC1-sup-A-receipt.png`、`evidence/AC1-nsup-C-receipt.png`。

### AC2 客户联内容与详情页一致 —— 达标

- 预期：客户联依次为单号、加框的约定取回日、苗圃、客户姓名、客户电话、进园日、盆数、盆径（厘米），最下方开凭条日期、办理人（R6）；单号、约定取回日、苗圃、客户姓名、进园日、盆数与逐盆盆径与详情页一致（盆径按详情原样，A-5）；开凭条日期 = 2026年12月31日；办理人 = 当前账号姓名；不印其他说明文字（R7）；盆径逐盆“{序号}号 {盆径}”（R5）。
- 操作：前台对 A、B、C、D、E（18 盆、长姓名）、G2（续寄单）、L（姓名含 `<b>&"'`）分别打开详情与凭条页，读取客户联全部名称—取值，与同一张单的详情（页面与 `GET /api/orders/{id}`）逐项比对。
- 看到：7 张单逐项一致（`diffs` 全为空）；顺序为 苗圃|客户姓名|客户电话|进园日|盆数|盆径（厘米）|开凭条日期|办理人，单号与约定取回日在其上；G2 的约定取回日、进园日为续寄单自己的（2027年1月31日、2026年12月31日）；58.5、32.5 原样印出；L 的姓名按文字原样显示。办理人：前台为“核验前台”，主管“核验主管”，苗圃主管“核验苗圃主管”（见 AC1 截图）。客户联除上述各项外没有其他文字（PDF 图见 AC4）。
- 证据：`evidence/AC2-detail-vs-receipt.json`、`evidence/AC2-compare.json`、`evidence/AC1-front-A-detail.png`、`evidence/AC1-front-A-receipt.png`。

### AC3 上半部分为留存联，与下半部分分开排列 —— 达标

- 预期：上半部分“寄养交接单”“留存联 · 苗圃留存”、单号、盆数、盆径，不印其他内容；中间虚线与“✂ 沿虚线撕开 · 上联苗圃留存，下联交客户”；下半部分“寄养交接单”“客户联”；同一张纸上连续打印；留存联盆径印法与客户联相同（R3、R4、R5）。
- 看到：留存联只有 标题/留存联 · 苗圃留存/单号/盆数/盆径（厘米）；撕开虚线文字逐字一致；打印输出（Chromium 打印 PDF）为 1 页，留存联（y 0～140）在虚线（y 156）之上，客户联（y 164 起）在下；18 盆时两部分盆径都逐盆全部列出、每行 4 盆。
- 证据：`evidence/AC2-detail-vs-receipt.json`（`keep` 字段）、`evidence/AC4-A-print-pdfpage-1.png`、`evidence/AC4-E-print-pdfpage-1.png`、`evidence/AC4-print-check.json`。

### AC4 打印只有凭条，76 毫米纸宽、3 毫米页边距 —— 达标

- 预期：点“打印”打开浏览器打印；打印内容只有凭条（两部分与虚线），没有顶部栏、导航、返回链接、按钮、说明；纸宽 76 毫米，页边距 3 毫米。
- 操作：A、E 凭条页点“打印”（替换 `window.print` 计数，无头浏览器不弹对话框）；切换为打印媒体，检查可见内容；用 Chromium 的打印管线输出 PDF（`preferCSSPageSize`），用 pdfinfo 读页面尺寸并转图查看。
- 看到：点“打印”调用 `window.print` 1 次；打印媒体下顶部栏、导航不可见，凭条以外没有任何可见文字；样式表中 `@page { size: 76mm 297mm; margin: 3mm; }`；PDF 页面 215.04 × 841.92 pt（= 75.9 × 297 毫米，即 76 毫米纸宽），凭条宽 264.6 px = 70 毫米（76 − 2×3）；凭条内无溢出元素。
- 说明：实体打印机的纸面输出无法在测试环境观察，以浏览器打印管线的输出为准。
- 证据：`evidence/AC4-print-check.json`、`evidence/AC4-A-print-media.png`、`evidence/AC4-A-print.pdf`、`evidence/AC4-A-print-pdfpage-1.png`、`evidence/AC4-E-print.pdf`、`evidence/AC4-E-print-pdfpage-1.png`。

### AC5 下载文件名与内容 —— 达标

- 预期：点“下载”得到 `{现在的单号}_hx.html`；用浏览器打开显示的凭条与屏幕一致；用原单号打开凭条页时文件名用现在的单号（规格 AC5 细化）；文件中电话脱敏（FR-024）。
- 操作：前台对 A、E、J0（原单号 JY26QAS0010，现单号 JY26QAH0003）、K（旧单 QA-1107）、L 打开凭条页点“下载”，保存文件，在一个没有登录的新浏览器上下文中以 `file://` 打开，比较两边“交接凭条”区域的文字（空白压缩后）。
- 看到：文件名分别为 `JY26QAS0001_hx.html`、`JY26QAS0004_hx.html`、`JY26QAH0003_hx.html`、`QA-1107_hx.html`、`JY26QAS0011_hx.html`；点后页面仍在凭条页；5 份文件离线打开均显示两部分与虚线，文字与屏幕完全相同（`sameText: true`）；文件 `<title>` 为“寄养交接单 {单号}”；文件中没有脚本与外部引用。接口响应头 `Content-Disposition: attachment; filename="JY26QAS0001_hx.html"; filename*=UTF-8''JY26QAS0001_hx.html`。
- 证据：`evidence/AC5-download-check.json`、`evidence/AC5-A-JY26QAS0001_hx.html`、`evidence/AC5-A-file-opened.png`、`evidence/AC5-J0-JY26QAH0003_hx.html`、`evidence/AC5-J0-file-opened.png`、`evidence/AC5-K-file-opened.png`、`evidence/AC5-AC106-file-response-headers.json`。

### AC6 财务拿不到凭条 —— 达标

- 预期：财务打开任一详情页都没有“生成交接凭条”（链接、按钮都没有），也没有灰掉说明；直接打开凭条地址、下载地址看到“只有前台和主管能生成交接凭条”与“← 返回 {单号}”，没有凭条、没有文件（AC6 原句 + 细化、FR-004、FR-026/027、R1/R8）。
- 操作：财务打开 A、B、C、D（四种可生成状态）、F（已结束）、H（已作废）、J 的详情页、凭条地址与下载地址；另经接口直接请求两个凭条接口。
- 看到：7 张单详情页都没有入口与 `#receipt-note`，页头照常写“财务账号只能查看，不能办理寄养单的操作”；凭条地址一级标题“只有前台和主管能生成交接凭条”、说明“财务账号只能查看寄养单。”、“← 返回 {单号}”，没有凭条、没有打印/下载；下载地址转回凭条页并显示同样原因，没有下载事件；接口 `GET …/receipt` 与 `…/receipt/file` 都是 403 `FORBIDDEN_ROLE`，正文无凭条内容（含已结束、已作废的单子，财务先于状态）。
- 证据：`evidence/deny-browser-results.json`、`evidence/deny-api-results.json`、`evidence/deny-fin-A-detail.png`、`evidence/deny-fin-A-receipt.png`、`evidence/deny-fin-A-dlurl.png`、`evidence/deny-fin-F-detail.png`。

### AC7 电话只显示前 3 后 4 —— 达标

- 预期：屏幕凭条、打印、下载文件都为 `138****5678` 形式，任何一处（含页面源代码与凭条接口返回，S-2）不出现完整号码；详情页照常显示 3-4-4 完整号码（AF-3）。
- 看到：A 凭条页加载的全部响应（页面、脚本、`/api/me`、`/api/orders/JY26QAS0001/receipt`）中都没有 `13812345678`，接口 `receipt.customer.phone` 为 `138****5678`；页面源代码、打印媒体下的文字、打印 PDF 文本、下载文件都只有 `138****5678`；其他单 `177****9876`、`136****2468`、`139****1111` 同样；详情页显示“138 1234 5678”。
- 证据：`evidence/AC7-phone-mask-check.json`、`evidence/AC4-A-print-pdfpage-1.png`、`evidence/AC5-download-check.json`、`evidence/AC1-front-A-detail.png`、`evidence/AC1-front-A-receipt.png`。

### AC8 已结束、已作废不能生成 —— 达标

- 预期：详情页“生成交接凭条”为灰掉按钮，页头下方写“已结束的寄养单不能生成交接凭条”或“已作废的寄养单不能生成交接凭条”；直接打开凭条/下载地址显示“这张寄养单已结束（已出园）/（已续寄），不能生成交接凭条”或“这张寄养单已作废，不能生成交接凭条”与“← 返回 {单号}”，不下载（AC8 原句 + 细化、R1/R8）；续寄单作废后的原单写“已出园”（决定 DC-HT-DLV-20261231-9856F9EDB580-0001）。
- 操作：前台对 F（已出园）、G（已续寄）、H（已作废）、I（续寄单作废后的原单）、I2（已作废的续寄单），主管对 F、H，打开详情、凭条地址、下载地址；另经接口请求。
- 看到：详情页都只有禁用的按钮“生成交接凭条”与对应说明；凭条地址一级标题分别为“…已结束（已出园）…”（F、I）、“…已结束（已续寄）…”（G）、“…已作废…”（H、I2），说明“在养、待取、代管、待处置的寄养单才能生成交接凭条。”与“← 返回 {单号}”，没有凭条；下载地址转回凭条页显示同样原因，没有下载事件；接口 409 `ORDER_STATE_CONFLICT`，消息相同。
- 证据：`evidence/deny-browser-results.json`、`evidence/deny-api-results.json`、`evidence/deny-front-F-detail.png`、`evidence/deny-front-F-receipt.png`、`evidence/deny-front-G-dlurl.png`、`evidence/deny-front-H-detail.png`、`evidence/deny-front-H-receipt.png`、`evidence/deny-front-I-receipt.png`、`evidence/deny-sup-H-detail.png`。

### AC9 生成、打印、下载后寄养单不变 —— 达标

- 预期：生成、打印、下载前后，状态、日期、盆栽、金额、结算与客户信息（含客户信息记录）不变（FR-009）。
- 操作：对 A（在养）、D（待处置）、J（转过苗圃）各取一次主管视角的完整详情 `GET /api/orders/{id}` 与列表行；前台、主管各在浏览器里重复 3 轮“详情 → 生成交接凭条 → 打印 → 下载”；再取一次比较。比较时去掉 `actions.moveTargets`（转苗圃可选的苗圃清单，是环境中全部苗圃，不属于这张单）。
- 看到：3 张单前后完整详情逐字相同（`identical: true`），列表行相同，客户信息记录条数 1 → 1，状态不变。
- 证据：`evidence/AC9-before-after.json`。

### AC-101 没有客户信息印“未登记” —— 达标

- 预期：旧单（没有客户信息）能生成，客户联客户姓名、客户电话两项“未登记”，下载文件同样（FR-018）。
- 看到：K（QA-1107）凭条页客户联“客户姓名 未登记 客户电话 未登记”，接口 `receipt.customer: null`；下载文件 `QA-1107_hx.html` 离线打开同样“未登记”。
- 证据：`evidence/AC101-legacy-receipt.png`、`evidence/AC5-K-file-opened.png`、`evidence/misc-AC101-110-results.json`（`ac101`）。

### AC-102 用原单号打开凭条页 —— 达标

- 预期：页上提示原单号已停用，凭条印现在的单号（FR-008），文件名用现在的单号（见 AC5）；从原单号打开的详情页入口指向现在的单号（FR-005）。
- 看到：打开 `/orders/JY26QAS0010/receipt`：`role=status` 提示“JY26QAS0010 是转苗圃前的原单号，已停用；凭条按现在的单号 JY26QAH0003 生成，下载的文件名也用现在的单号。”；两处单号均为 JY26QAH0003，返回链接“← 返回 JY26QAH0003”；从 `/orders/JY26QAS0010` 详情页点入口指向 `/orders/JY26QAH0003/receipt`；下载文件名 `JY26QAH0003_hx.html`。
- 证据：`evidence/AC102-former-id-receipt.png`、`evidence/misc-AC101-110-results.json`（`ac102`）、`evidence/AC5-download-check.json`。

### AC-104 打开凭条页后单子出园或作废，再点下载 —— 达标

- 预期：不下载文件，看到不能生成的原因（FR-028）。
- 操作：新建 M1（JY26QAS0012）、M2（JY26QAS0013）两张在养单；前台打开凭条页后，主管经接口分别登记出园（2026-12-31）、作废；前台再点“下载”。
- 看到：两次都没有下载事件，页面转回凭条页，分别显示“这张寄养单已结束（已出园），不能生成交接凭条”“这张寄养单已作废，不能生成交接凭条”与“← 返回 {单号}”，没有凭条。
- 证据：`evidence/AC104-M1-before.png`、`evidence/AC104-M1-after-download.png`、`evidence/AC104-M2-after-download.png`、`evidence/misc-AC101-110-results.json`（`ac104`）。

### AC-105 查询参数 400 —— 达标

- 预期：两个接口带任何查询参数时 400，错误体指明参数名与原因，不回显原值（FR-031）。
- 看到：前台对 `…/receipt` 与 `…/receipt/file` 带 `?a=1`、`?a=1&a=2`、`?a`、`?a=`、`?=x`、`?download=1`、`?单号=1`、`?secret=［已隐藏：疑似凭据］`：全部 400 `INVALID_QUERY`，`param` 为参数名、`reason`“不认识的参数”，正文不含参数原值；已结束单带 `?a=1` 400（查询参数先于状态）；财务带 `?a=1` 403（角色先于查询参数，编码计划 D1）。只有 `?` 或 `?&`（没有任何参数）时 200。
- 证据：`evidence/misc-AC101-110-results.json`（`ac105`）、`evidence/AC105-edge-query.json`。

### AC-106 凭条文件响应头 `X-Receipt-Ver: 1` —— 达标

- 看到：前台 `GET /api/orders/JY26QAS0001/receipt/file` 200，`x-receipt-ver: 1`、`content-type: text/html; charset=utf-8`、`cache-control: no-store`；主管用原单号请求同样带此头（取内容接口也带，编码计划 D9）。
- 证据：`evidence/AC5-AC106-file-response-headers.json`、`evidence/misc-AC101-110-results.json`（`ac106`）。

### AC-107 日志不含客户姓名、电话与单号 —— 达标

- 预期：生成、下载及被拒请求的日志中没有客户姓名、客户电话、单号（FR-032）。规格写明“需要读代码证明”，编码计划 6.7 列为测试缺口；本次测试环境提供了平台读取的服务日志（`QA_SERVICE_LOGS_DIR`，`status: ok`，覆盖本次核验时段），据此在公开入口外部观察。
- 看到：本次核验时段 1607 行日志，字段只有 `time, level, msg, method, route, status, ms`；凭条相关请求按路由模板记录（`/orders/:id/receipt`、`/api/orders/:id/receipt`、`/api/orders/:id/receipt/file`），覆盖 200、302、303、400、401、403、404、409；搜索本次全部单号、客户姓名、完整与脱敏电话、`寄养交接单`，命中均为 0；没有脱敏标记行。
- 证据：`evidence/AC107-log-check.txt`。

### AC-108 重复生成、打印、下载 —— 达标

- 看到：同一张单前台、主管各重复 3 轮生成、打印、下载都成功（每次都有下载事件，见 AC9 步骤）；前台连续两次下载的文件逐字相同；主管下载的文件与前台的只差办理人姓名（规格 A-1）。
- 证据：`evidence/AC9-before-after.json`、`evidence/misc-AC101-110-results.json`（`ac108`）。

### AC-109 未登录转登录页，登录后回到凭条页 —— 达标

- 看到：未登录打开 `/orders/JY26QAS0001/receipt` 转到 `/login?next=%2Forders%2FJY26QAS0001%2Freceipt`，前台登录后回到 `/orders/JY26QAS0001/receipt` 并显示凭条；未登录在浏览器打开下载地址同样转登录页、没有下载；接口未登录 401 `UNAUTHENTICATED`。
- 证据：`evidence/AC109-login-redirect.png`、`evidence/AC109-after-login.png`、`evidence/misc-AC101-110-results.json`（`ac109`）。

### AC-110 盆多、姓名长时全部印出且不超宽 —— 第 1 轮不达标（产品缺陷）；第 2 轮复验达标，见下文

- 预期：盆数很多（如 18 盆）、客户姓名很长（50 字以内）时，凭条上全部盆径与完整姓名都印出，打印时不超出 76 毫米纸宽（R5、组织决策“纸宽”）。
- 操作：前台对以下单子打开凭条页，切打印媒体，测量盆径各格相对凭条（70 毫米）右边界的位置，并用浏览器打印管线输出 PDF 转图查看：E（18 盆，整数与 58.5、32.5，46 字姓名）；N1、N2（18 盆、第 18 盆 120.75，49 字汉字姓名 / 50 个 W）；Q1（12 盆，盆径都是 x.5：45.5…28.5）；对照 P1～P4、Q2、Q3（4～12 盆，含 100、102.5、120.75 等）。
- 看到：
  - E、P1～P4、Q2、Q3：不超宽，全部印出；长姓名 N1、N2 完整换行印出，不超宽。
  - Q1（12 盆，盆径都带 .5）：每行第 4 格（“4号 38.5”“8号 33.5”“12号 28.5”）超出凭条右边界 4.3 px；打印输出中第 4 列贴到纸边，“12号 28.5”被截成“12号 28.!”，留存联、客户联都如此。
  - N1、N2（18 盆含 120.75）：第 4 列超出 5 px，打印输出中“12号 32.5”被截成“12号 32.!”。
  - 屏幕上（纸样外框内）这些格子伸出凭条白底，文字可见。
- 结论：两位数序号 + 带小数的盆径时，打印出的凭条盆径被截断，不满足“全部盆径都印出、打印时不超出 76 毫米纸宽”。
- 证据：`evidence/AC110-overflow-variants-2.json`、`evidence/AC110-Q1-print.pdf`、`evidence/AC110-Q1-print-page-1.png`、`evidence/AC110-check.json`、`evidence/AC110-N2-print-page-1.png`、`evidence/AC110-N2-screen.png`、`evidence/AC110-overflow-variants.json`、`evidence/AC4-E-print-pdfpage-1.png`。

### AC-103 单号不存在 —— 达标

- 预期：凭条地址与下载地址显示“没有找到寄养单 {单号}”与“← 返回列表”，没有凭条、不下载（FR-029）。
- 看到：前台打开 `/orders/QA-NOPE-9/receipt` 与 `/api/orders/QA-NOPE-9/receipt/file`：一级标题“没有找到寄养单 QA-NOPE-9”、“请核对单号。”、“← 返回列表”；下载地址转回凭条页，没有下载事件；接口 404 `ORDER_NOT_FOUND`（财务同样 404，先于角色）。
- 证据：`evidence/deny-front-NOPE-receipt.png`、`evidence/deny-front-NOPE-dlurl.png`、`evidence/deny-browser-results.json`、`evidence/deny-api-results.json`。


### 观感检查点（规格第 9 节；与已批准原型逐屏对照：`evidence/LF-proto-*.png` 为原型，`evidence/LF-app-*.png` 为实现，各 1440 与 390 宽）

| 编号 | 考什么 | 结论 | 看到 | 证据 |
| --- | --- | --- | --- | --- |
| LF-001 | 页头办理按钮一排中有“生成交接凭条”，四种可生成状态为主按钮样式 | 达标 | 绿色主按钮排在“转苗圃”等之前，与原型 `detail.js` 位置相同；390 宽时按钮换行仍可见可点 | `evidence/AC1-front-A-detail.png`、`evidence/LF-proto-detail-open-1440.png`、`evidence/LF-app-detail-open-1440.png`、`evidence/LF-app-detail-open-390.png` |
| LF-002 | 已结束/已作废灰掉不隐藏，页头下小字写原因；财务没有按钮 | 达标 | F、H 灰掉按钮 + 右下小字“已结束/已作废的寄养单不能生成交接凭条”，与原型一致；财务页头只有“财务账号只能查看…” | `evidence/deny-front-F-detail.png`、`evidence/LF-proto-detail-closed-1440.png`、`evidence/LF-app-detail-voided-1440.png`、`evidence/LF-app-detail-closed-390.png`、`evidence/deny-fin-A-detail.png`、`evidence/LF-app-detail-fin-390.png` |
| LF-003 | 凭条页左上返回、页头“交接凭条”+单号+状态，右侧“打印”（主）与“下载”，主体左侧 76 毫米凭条 | 达标 | 与原型 `receipt.js` 布局一致；390 宽时按钮移到标题下、说明卡移到凭条下，原型窄屏同样 | `evidence/LF-app-receipt-1440.png`、`evidence/LF-proto-receipt-1440.png`、`evidence/LF-app-receipt-390.png`、`evidence/LF-proto-receipt-390.png` |
| LF-004 | 两部分之间横向虚线，中间写撕开提示 | 达标 | 同原型 | `evidence/LF-app-receipt-1440.png`、`evidence/AC4-A-print-pdfpage-1.png` |
| LF-005 | 每部分顶端“寄养交接单”，下一行联名，再下单号 | 达标 | 同原型 | `evidence/AC2-detail-vs-receipt.json`、`evidence/LF-app-receipt-1440.png` |
| LF-006 | “盆径（厘米）”，逐盆“1号 42”，每行 4 盆，换行续列，上下相同 | 达标 | 名称“盆径/（厘米）”两行（自定事项已申报，同原型）；18 盆每行 4 格续列，上下相同（超宽截断见 AC-110） | `evidence/AC4-E-print-pdfpage-1.png`、`evidence/LF-app-receipt-18-1440.png` |
| LF-007 | 客户联单号下加框约定取回日，字号大于下面各项；其后名称—取值两列 | 达标 | 同原型 | `evidence/AC1-front-A-receipt.png`、`evidence/LF-proto-receipt-1440.png` |
| LF-008 | 客户联最下方开凭条日期与办理人 | 达标 | 分隔线下“开凭条日期”“办理人” | `evidence/AC1-front-A-receipt.png` |
| LF-009 | 打印预览只有凭条 | 达标 | 见 AC4 | `evidence/AC4-A-print-media.png`、`evidence/AC4-A-print-pdfpage-1.png` |
| LF-010 | 不能生成时一张卡片，一级标题为原因，下有“← 返回 {单号}”，没有凭条 | 达标 | 同原型 `receipt.js` 拒绝卡片；390 宽可读 | `evidence/deny-front-G-dlurl.png`、`evidence/LF-proto-receipt-denied-1440.png`、`evidence/LF-app-receipt-denied-1440.png`、`evidence/LF-app-receipt-denied-390.png` |
| LF-011 | 下载文件用浏览器打开为相同凭条，无顶部栏、导航与按钮 | 达标 | 见 AC5 | `evidence/AC5-A-file-opened.png` |

各页桌面 1440 与手机 390：列表、详情（在养/已结束/已作废/财务）、凭条页（3 盆/18 盆）、不能生成页、单号不存在页均无横向滚动（`evidence/LF-viewport-scroll.json`），内容可读、按钮可点（`evidence/LF-app-*-1440.png`、`evidence/LF-app-*-390.png`）。

## 未申报的自定事项

1. **浏览器直接打开下载地址被拒时，说明页少了原型中的一句**：原型 `receipt.js`（`dl=1`）在不能生成的说明卡片上另写“你打开的是 {单号} 凭条的下载地址，没有生成文件。”；实现把下载地址转回凭条页（303），显示与凭条地址相同的卡片，没有这句。规格与自定事项都没写理由，出自编码计划第 1 节、第 4.4 节与第 10 节 D2。证据：`evidence/deny-front-G-dlurl.png`、`evidence/deny-browser-results.json`（`dlUrlLanded`）。
2. **取凭条内容的 JSON 接口 200 响应也带 `X-Receipt-Ver: 1`**：规格 FR-025/AC-106 只要求凭条文件接口带；出自编码计划 4.2 与 D9。证据：`evidence/misc-AC101-110-results.json`（`ac106.receipt`）。

## 观察（不判定）

- 详情页“盆栽”表格在 390 宽时在自己的框内横向滚动、右侧列被遮（现有一节，本次未改）。证据：`evidence/LF-app-detail-open-390.png`。
- 测试数据无法经公开接口删除，留在测试环境（专用苗圃 QAS、QAH 与旧单 QA-1107）。

## 冒烟的挑选与确认

- 候选（本次端到端用例中单独运行用时短的主路径）：`007 AC1 `（入口与打开凭条）、`007 AC5 `（下载文件名与内容）；`-g` 带尾随空格，不会选中 AC-101～AC-110。
- `smokeUpdates` 为空，没有需要确认的更新或去掉的用例。

## 汇总

- 意图 AC1～AC9：全部达标。
- 规格 AC-101～AC-109：达标；**AC-110 不达标（产品缺陷，界面与观感）**：序号两位数且盆径带小数（如 12 盆都是 x.5，或 18 盆含 120.75）时，每行第 4 格超出 70 毫米凭条宽，打印输出中被截断（“12号 28.5”印成“12号 28.!”）。
- 观感检查点 LF-001～LF-011：达标。
- 未申报的自定事项 2 项，交产品负责人决定。

## 第 2 轮复验（候选提交 20e598fb，2026-12-31）

### 范围与理由

- `recheck` 第 2 轮，`basis: failed`，`items` 只有 AC-110，本轮只重验 AC-110；`results` 只写 AC-110，其余条目由平台沿用第 1 轮结论。
- 实现交来的修复说明（输入 `implementation` 自定事项最后一项）：盆径格放不下时在序号与盆径之间换行，盆径本身仍放不下才在数字中间断开；仍每行 4 盆、逐盆全部列出。这一项已申报，不算未申报的自定事项。

### AC-110 盆多、姓名长时全部印出且不超宽 —— 达标

- 考什么：规格 AC-110“盆数很多（如 18 盆）、客户姓名很长（50 个字以内）的单子，凭条上全部盆径与完整姓名都印出，打印时不超出 76 毫米纸宽”（来源：人的答案 R5；组织决策“纸宽”）。
- 预期：
  - 打印页宽 76 毫米、页边距 3 毫米，凭条内容宽 76 − 2×3 = 70 毫米 ≈ 264.6 px；PDF 中任何词的横坐标都在 [8.5 pt, 215.0 − 8.5 = 206.5 pt] 内；
  - 第 1 轮被截断的“12号 28.5”（Q1）、“12号 32.5”“18号 120.75”（N1/N2）完整印出；
  - 每盆盆径都印出，留存联与客户联相同，仍每行 4 盆、逐盆列出（R5）；姓名完整。
- 操作：见 `evidence/AC110-r2-steps.md`。第 1 轮的 Q1、N1、N2（不达标）与 E、Q2（对照），加上本轮新建的 R1（18 盆，每盆 120.75）、R2（18 盆，每盆 999.99）、R3（含 12345.6789、0.123456789、1000000.25）、R4（120 盆、50 字姓名）；前台从详情页点“生成交接凭条”进入凭条页，屏幕与打印媒体下测量，输出打印 PDF 转图逐张查看；Q1、N2、R1、R3 再下载文件，离线打开后测量并打印成 PDF。
- 看到：
  - 9 张单在屏幕与打印媒体下，凭条宽 264.6 px，`scrollWidth = clientWidth = 265`；所有盆径格的文字都没有伸出凭条右边界（离右边界最近的还差 4.9 px，R3），也没有格子被裁切（`offenders` 都为空）；客户姓名等取值同样不超出（`AC110-r2-measure.json`）。
  - 打印 PDF 页宽 75.9 毫米；各词最右 202.99 pt，没有词落在 3 毫米页边距外（`wordsOutsideMargin` 都为空，`AC110-r2-pdf-check.json`）。
  - 转图逐格核对：Q1 的“10号 31.5”“11号 30.5”“12号 28.5”在序号后换行，完整印出（第 1 轮印成“12号 28.!”）；N2 的“12号 32.5”“18号 120.75”完整；N2 的 50 个 W 换成 3 行完整印出；R1 每格“N号 / 120.75”两行，18 格全部印出；R3 的 12345.6789、0.123456789、1000000.25 在数字中间断开，完整印出，不超宽；R4 的 120 盆（含“100号”～“120号”）全部列出，共 4 页，最后一页到“120号 88.5”后是开凭条日期与办理人。留存联与客户联印法相同，仍每行 4 盆。
  - 下载文件离线打开、按打印媒体：Q1、N2、R1、R3 都不超宽（离右边界最近还差 3.77 px），打印成 PDF 后与凭条页的打印输出相同（`AC110-r2-Q1-file-print-page-1.png`）。
  - 凭条页 1440 与 390 宽都没有横向滚动，凭条完整可读（`AC110-r2-viewport.json`、截图）。
- 证据：`evidence/AC110-r2-steps.md`、`evidence/AC110-r2-measure.json`、`evidence/AC110-r2-pdf-check.json`、`evidence/AC110-r2-Q1-print.pdf`、`evidence/AC110-r2-Q1-print-page-1.png`、`evidence/AC110-r2-N2-print-page-1.png`、`evidence/AC110-r2-N1-print-page-1.png`、`evidence/AC110-r2-R1-print-page-1.png`、`evidence/AC110-r2-R3-print-page-1.png`、`evidence/AC110-r2-R4-print-page-1.png`、`evidence/AC110-r2-R4-print-page-4.png`、`evidence/AC110-r2-download-check.json`、`evidence/AC110-r2-Q1-file-print-page-1.png`、`evidence/AC110-r2-Q1-screen.png`、`evidence/AC110-r2-viewport.json`、`evidence/AC110-r2-R1-page-390.png`、`evidence/AC110-r2-Q1-page-1440.png`。

### 第 2 轮观察（不判定）

- 换行的格子，盆径在第二行稍向右缩进（屏幕上较明显，如 Q1“10号 / 31.5”），读数不受影响；属于没有出处的样式差异。证据：`evidence/AC110-r2-Q1-page-1440.png`。
- 120 盆的凭条打印出来共 4 页（留存联与客户联各自连续），与编码计划 K-1 所写的处理一致；规格的举例是 18 盆，18 盆在 1 页内。证据：`evidence/AC110-r2-R4-print-page-1.png`、`evidence/AC110-r2-R4-print-page-4.png`。

### 第 2 轮汇总

- AC-110：达标（第 1 轮的截断已修复）。
- 未申报的自定事项：本轮没有新增；第 1 轮的 2 项照旧交产品负责人决定。
- 冒烟：沿用第 1 轮的挑选（`007 AC1 `、`007 AC5 `）；`smokeUpdates` 为空。
