# 测试报告：寄养单客户信息、按电话查、分页排序与导出（004-v1）

## 第 2 轮（重验）

- 范围：`recheck` round 2、`basis: failed`，只重验 `items` 中的 **LF-020**（第 1 轮不达标）。其余 54 条不在本轮范围内，沿用第 1 轮结论（见下文“第 1 轮”）。
- 测试环境：`AIDH_SERVICE_WEB_URL`，镜像 `bonsai-boarding-b/web@sha256:0adca816…`，候选提交 `436446cfcace`；第 1 轮造的数据仍在，直接使用。
- 方式：Playwright 驱动 Chromium，前台登录，桌面 1440 与手机竖屏 390 各看一次；同时在浏览器打开已批准原型 `prototype/detail.html` 对照。临时脚本在仓库外 `/tmp/qa2`。

### LF-020 续寄链、转苗圃记录下的注；两节的位置按原型（规格 LF-020，来源原型 detail.html）
- 预期：续寄单（及有续寄到的原单）的“续寄链”一节在右栏，左栏最上方为“客户信息”；续寄链下注“续寄单沿用原单的客户姓名和电话；之后修改其中一张，不连带修改另一张。”；转苗圃单的“转苗圃记录”在右栏，下注“转苗圃不改变客户姓名和电话。”。窄屏（≤900）原型排成单栏，右栏各节在左栏之后。
- 结论：**达标**。
  - 1440 宽：JY26QA10007 与 JY26QA10001 的“续寄链”位于右栏（左 926、宽 360，与原型 JY27QS0002 的位置相同），与左栏“客户信息”顶部对齐；左栏从上到下为客户信息、基本信息、其余各节。续寄链下注原文在。JY26QA20002 的“转苗圃记录”在右栏，下注原文在。不再有页面顶部的通栏卡片。
  - 390 宽：页面单栏，客户信息在最前，续寄链 / 转苗圃记录排在左栏各节之后，与原型窄屏一致；`scrollWidth` 均为 390。
  - 右栏各节先后（续寄链、取回通知记录…；转苗圃单为取回通知记录在转苗圃记录之上）已列在输入 `implementation` 的自定事项中，原型把其余各节标为“与现在相同”，不另判。
- 证据：`evidence/LF-020-r2-JY26QA10007-1440.png`、`evidence/LF-020-r2-JY26QA10001-1440.png`、`evidence/LF-020-r2-JY26QA20002-1440.png`、`evidence/LF-020-r2-JY26QA10007-390.png`、`evidence/LF-020-r2-JY26QA10001-390.png`、`evidence/LF-020-r2-JY26QA20002-390.png`、`evidence/LF-020-r2-prototype-JY27QS0002-1440.png`、`evidence/LF-020-r2-prototype-JY26HQ0044-1440.png`、`evidence/LF-020-r2-prototype-JY27QS0002-390.png`、`evidence/LF-020-r2-prototype-JY26HQ0044-390.png`、`evidence/LF-020-r2-layout.json`、`evidence/steps/LF-020-round2.md`

### 第 2 轮观察（不作判定）
- 右栏 360 宽时，续寄链的两个节点因第一个节点带进园、续寄日期而换行排列，箭头留在第一行末尾；原型两个节点在同一行。内容与先后不变，属样式差异。
- 390 宽时详情页“盆栽”表格最右一列被截在卡片内（本次未改动的一节，页面无横向滚动）。

### 第 2 轮未申报的自定事项
- 没有发现。

### 第 2 轮进度
- 已验：LF-020
- 剩余：无
- 下一步：提交结果信封

---

## 第 1 轮（全量核验，结论沿用）

- 步骤：第 9 步独立核验（verify），第 1 轮，全量核验（`verificationScope: full`，`recheck.items` 为空）。
- 测试环境：`AIDH_SERVICE_WEB_URL`（web 服务，镜像 `bonsai-boarding-b/web@sha256:27a023f1…`，候选提交 `1447e231a598`）；“今天”为 2026-12-29（Asia/Shanghai，`GET /api/me` 的 `today`）。
- 身份：前台 `e2e-frontdesk`（核验前台）、主管 `e2e-supervisor`（核验主管），口令取自注入的机密，未写入任何文件。
- 方式：Playwright 驱动 Chromium 操作页面（桌面 1440×900，手机竖屏 390×844），数据规则另经公开接口核对；临时脚本在仓库外 `/tmp/qa`，用完即弃。服务日志读自平台提供的 `QA_SERVICE_LOGS_DIR`。
- 证据目录：`evidence/`（截图 `*.png`、接口返回 `*.json`、导出文件解析 `*.txt`、操作步骤 `steps/*.md`）。

## 造数

经公开接口 `POST /api/orders`（主管）与测试环境的旧单造数入口建出（见 `evidence/seed.md`）：

| 记号 | 单号 | 苗圃 | 进园日 | 约定取回日 | 客户 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| A3 | JY26QA10001 | QA1 | 2026-11-01 | 2026-12-25 | 张三 13912348765 | |
| A2 | JY26QA20001 | QA2 | 2026-12-05 | 2026-12-20 | 张三（录入“139-1234-8765”） | |
| B1 | JY26QA10002 | QA1 | 2026-12-10 | 2027-01-20 | 李四 13687658765 | 与 A1 同进园日、先登记 |
| A1 | JY26QA10003 | QA1 | 2026-12-10 | 2027-01-20 | 张三（录入“139 1234 8765”） | |
| B2 | JY26QA30001 | QA3 | 2026-12-15 | 2027-01-20 | 李四 13687658765 | |
| C1 | JY26QA10004 | QA1 | 2026-12-01 | 2027-01-20 | 王五 13811112222 | |
| V1 | JY26QA10005 | QA1 | 2026-12-12 | 2027-01-20 | 张三 13912348765 | 已作废 |
| L1 / L2 | QALG001 / QALG002 | QA1 / QA2 | 2026-10-05 | 2026-12-26 | 无（旧单） | 没有客户信息 |
| P0–P44 | JY26QA40001–0045 | QA4 | 2026-11-01 起逐日 | 2027-02-01 | 分页客户 i，1350000(9000+i) | 45 张，分页用 |
| 批量 | JY26QK{1..8}…（各 625 张） | QK1–QK8 | 2026-11-01～28 | 2027-02-01 | 批量客户 n，158 + 8 位 n | 5000 张，用单号查找“QK”圈出 |

客户 A（张三）与客户 B（李四）的电话末 4 位都是 8765；批量单的末 4 位只有 0000～4999，与 8765 不重叠。

## 要判定的条目

意图验收标准 AC1～AC17；规格新增验收标准 AC-101～AC-115；规格观感检查点 LF-001～LF-023。共 55 条。意图验收标准在规格 8.1 有细化的，原句与细化一并判定。

## 进度（第 1 轮）

- 已验：全部 55 条（AC1～AC17、AC-101～AC-115、LF-001～LF-023）
- 剩余：无
- 下一步：提交结果信封

## 结果

风险分级：按电话查（含不该查到的单子）、导出（金额以外的数据外发、权限、条数）、客户信息的保存与校验、参数校验为高风险；分页、排序、返回列表为中风险；纯观感条目按原型逐屏对照。

### AC1 按完整手机号查到该客户全部单子（高）
- 预期：输入 13912348765 → 张三名下 4 张（A1、A2、A3、作废的 V1），共 4 张；李四（13687658765，同末 4 位）的单子不出现。
- 结论：**达标**。页面列出 JY26QA10005、JY26QA10003、JY26QA20001、JY26QA10001 共 4 张，电话均为 139 1234 8765；李四两张不出现。网址为 `phone=13912348765`，页面所取的接口返回同为 4 张。
- 证据：`evidence/AC1-full-phone.png`、`evidence/AC1-AC3-AC17-ui.json`、`evidence/AC1-AC3-AC17-api-responses.json`、`evidence/steps/list-query.md`

### AC2 按后四位查（含细化：带空格、短横线）（高）
- 预期：输入 8765 → 张三 4 张 + 李四 2 张 = 6 张，两位客户；“87-65”“ 87 65 ”结果相同；末 4 位不同的单子不出现。
- 结论：**达标**。三种输入都得到同样 6 张（网址规范化为 `phone=8765`），匹配的后四位以黄底突出；其余单子（如王五 138 1111 2222、QA4 分页单）不出现。
- 证据：`evidence/AC2-last4.png`、`evidence/AC2-last4-hyphen.png`、`evidence/AC1-AC3-AC17-ui.json`、`evidence/steps/list-query.md`

### AC3 查不到时共 0 张（含细化：不合要求的输入不查询）（高）
- 预期：13900000000 与后四位 6543 → 无行、“共 0 张”；123456（6 位）、12ab、1391234876（10 位）→ 不查询、不显示列表，提示“客户电话”一项及应输入完整 11 位手机号或后四位。
- 结论：**达标**。查不到时表格位置为空结果说明、筛选区“共 0 张”、各标签 0；不合要求的三种输入框标红（`aria-invalid="true"`），红色提示“客户电话：请输入完整的 11 位手机号，或手机号后四位。没有查询，列表暂不显示。”，表格与底部行不显示，标签张数显示“–”。
- 证据：`evidence/AC3-no-match-full.png`、`evidence/AC3-LF007-no-match-last4.png`、`evidence/AC3-invalid-6digits.png`、`evidence/AC3-invalid-letters.png`、`evidence/AC1-AC3-AC17-ui.json`

### AC4 每页条数 20/50/100（含细化：改条数回第 1 页）（中）
- 预期：默认 20；QA4（45 张）：20 → 3 页（20/20/5），50 → 1 页 45 行；QK1（625 张）：20 → 32 页，50 → 13 页，100 → 7 页且第 7 页 25 行；改条数回到第 1 页。
- 结论：**达标**。所见与推算一致：QA4 第 2/3 页改 50 → 第 1/1 页 45 行；QK1 第 7/7 页（25 行）改 20 → 第 1/32 页；“共 N 张”不变。
- 证据：`evidence/AC4-qa4-size50.png`、`evidence/AC4-qk1-size100-last-page.png`、`evidence/AC4-qk1-size20.png`、`evidence/AC4-LF004-bottom-row.png`、`evidence/AC4-AC6-ui.json`

### AC5 翻页时条件与选择保持（含细化：改条件回第 1 页）（中）
- 预期：电话 6789 + 单号 QA5 + 苗圃 QA5 + 在养 + 从旧到新 → 47 张、3 页（20/20/7）；下一页、某一页、上一页后条件不变，每行都满足条件，跨页递增。
- 结论：**达标**。每页每行均为 139 5555 6789、QA5、在养、单号含 QA5，进园日递增；输入框、下拉、标签保持；改单号条件后回到第 1 页，其他不变。
- 证据：`evidence/AC5-p1-conditions.png`、`evidence/AC5-next-p2.png`、`evidence/AC5-page3.png`、`evidence/AC5-change-condition-page1.png`、`evidence/AC5-AC103-ui.json`、`evidence/steps/list-query.md`

### AC6 默认按进园日从新到旧，可切换（含细化：同日按登记倒序、切换回第 1 页）（中）
- 预期：默认第一行为进园日最晚（2026-12-15，同日两张中后登记的 JY26QA40045 在前）；切换为从旧到新后跨页递增；同为 12-10 的 JY26QA10003（后登记）两种排序下都在 JY26QA10002 之前；切换后回第 1 页。
- 结论：**达标**。所见与预期一致；在第 2 页点列头切换后回到第 1/3 页，条件与每页条数不变。
- 证据：`evidence/AC6-default-desc.png`、`evidence/AC6-LF003-asc-header.png`、`evidence/AC6-tie-asc-QA1.png`、`evidence/AC4-AC6-ui.json`

### AC17 电话与状态、苗圃、单号同时生效，标签张数按条件统计（高）
- 预期：8765 + QA1 → 4 张（JY26QA10005 作废、10003、10002、10001）；标签：全部 4、在养 2、待取 1、代管 0、已作废 1；再选“在养”→ 2 张；8765 + 单号 QA3 → 1 张；13912348765 + 已作废 → 1 张。
- 结论：**达标**。所见全部一致；只填电话 8765 时标签为全部 6、在养 3、待取 1、代管 1、已作废 1，加苗圃后随之变化。
- 证据：`evidence/AC17-phone-nursery.png`、`evidence/AC17-phone-nursery-status.png`、`evidence/AC17-phone-q.png`、`evidence/AC1-AC3-AC17-ui.json`

### AC-103 从详情“返回列表”回到原来的条件、页码、每页条数与排序（中）
- 结论：**达标**。第 2/3 页（电话 6789、单号 QA5、苗圃 QA5、在养、从旧到新）经“查看”和单号链接打开详情，点“← 返回列表”都回到同一网址与第 2/3 页，各控件值相同。
- 证据：`evidence/AC-103-LF021-detail-back-link.png`、`evidence/AC-103-after-back.png`、`evidence/AC5-AC103-ui.json`

### AC-111 每页条数、排序不记到账号（中）
- 结论：**达标**。选每页 50、从旧到新后，新标签从顶部导航打开列表为每页 20、从新到旧；退出再登录后列表同样恢复默认。
- 证据：`evidence/AC-111-before-logout.png`、`evidence/AC-111-new-tab-from-nav.png`、`evidence/AC-111-after-relogin.png`、`evidence/AC-111-ui.json`

### AC-113 列表与导出接口的查询参数校验（高）
- 预期：phone 为 6 位/空/只含空白短横线/含字母、pageSize=30、sort 不认识或为空、同一参数两次 → 400 `INVALID_QUERY`，`param` 指明参数、`reason` 写原因，不含原值，不返回单子；不传三个参数 → 每页 20、从新到旧、不按电话筛选。
- 结论：**达标**。列表与导出接口逐项均为 400 并给出 `param`/`reason`，错误体不含所传值；导出带 `pageSize`/`page` 时 400“不认识的参数”（编码计划 7.1：导出不接受分页参数）；不传时 `pageSize: 20`、第一张为进园日最晚的单、共 5115 张（全部）。
- 证据：`evidence/AC-113-api.json`

### AC7 导出文件可用 Excel 打开、中文不乱码、列顺序（含细化）（高）
- 预期：第 1 行表头 单号、客户姓名、客户电话、苗圃、进园日、约定取回日、盆数；第 2 行起每行一张；当前单号、苗圃代码、日期 YYYY-MM-DD、盆数为数字；文件名含导出当天日期（2026-12-29）；Excel 打开中文不乱码。
- 结论：**无法验证（测试缺口）**。文件结构部分全部符合：标准 xlsx 六个部件、工作表“寄养单”、表头与 7 列顺序正确、中文以 UTF-8 内联文字写入并能原样读回、日期为文字“2026-12-12”等、盆数为数字格、文件名“寄养单清单-2026-12-29.xlsx”。但“用 Excel 直接打开、中文不乱码”需要 Excel，测试环境与核验 Pod 都没有 Excel（也没有 LibreOffice），只能按 OOXML 结构检查；编码计划 9.7 已将此列为验收时由产品负责人用 Excel 打开一次确认。
- 证据：`evidence/AC7-export-QA1.xlsx`、`evidence/AC7-export-QA1-parsed.json`、`evidence/AC7-export-QA1-ui.json`、`evidence/LF-011-export-done.png`、`evidence/steps/export.md`

### AC8 跨多页时导出全部、只导出条件内的单子（含细化）（高）
- 预期：电话 6789 + 单号 QA5 + 在养 + 从旧到新 → 共 47 张、3 页；在第 2 页导出 → 文件 47 行，与列表逐页结果同序；点击后改条件仍按点击时的条件；作废单在结果里时也导出。
- 结论：**达标**。文件 47 行、与接口逐页取出的单号序列完全相同；进行中改条件（列表变为共 0 张）不影响文件；全部状态时 50 行含 3 张已作废。
- 证据：`evidence/AC8-export-started-p2.png`、`evidence/AC8-conditions-changed-during-export.png`、`evidence/AC8-export-done-after-change.png`、`evidence/AC8-export-multipage.xlsx`、`evidence/AC8-export-multipage-check.json`、`evidence/AC8-export-with-voided.xlsx`、`evidence/AC8-export-with-voided-check.json`

### AC9 导出电话脱敏、页面显示完整号码（含细化：页面 3-4-4 分段）（高）
- 结论：**达标**。同一张单 JY26QA10003 页面列表与详情显示“139 1234 8765”，文件中为“139****8765”；5000 张文件的电话全部符合 3 位 + 4 个 * + 4 位。
- 证据：`evidence/AC7-export-QA1-parsed.json`、`evidence/LF-011-export-done.png`、`evidence/AC-103-LF021-detail-back-link.png`、`evidence/AC10-check.json`

### AC10 5000 张导出能完成，期间页面可用（含细化）（高）
- 预期：共 5000 张时导出完成、文件 5000 行；点后不弹确认，显示“正在导出 5000 张……”，按钮不可用；期间可滚动、翻页、点击；完成后“导出完成”与“下载”。
- 结论：**达标**。约 0.37 秒完成，期间最长帧间隔 18 ms；文件 5000 行、单号不重复；扣住响应时滚动、翻页、改每页条数、点标签都正常，进度区保持，按钮为不可用的“导出中……”。
- 证据：`evidence/AC10-5000-in-progress.png`、`evidence/AC10-scrolled-during-export.png`、`evidence/AC10-interact-during-export.png`、`evidence/AC10-5000-done.png`、`evidence/AC10-export-5000.xlsx`、`evidence/AC10-5000-file-summary.json`、`evidence/AC10-check.json`

### AC15 没有客户电话的单子按电话查不到；导出时两列为空（高）
- 结论：**达标**。对全部 10000 个后四位（0000～9999）与 6 个完整号码逐一查询，返回结果中没有一张 `customer` 为空的单子（旧单 QALG001/QALG002 从不出现）；导出 QA1 时 QALG001 行 B、C 两格为空，其余列照常。
- 证据：`evidence/AC15-phone-never-matches-no-customer.json`、`evidence/AC7-export-QA1-parsed.json`

### AC16 只有主管能导出（含细化）（高）
- 结论：**达标**。主管标题行有“导出 Excel”并能导出；前台标题行没有导出操作；前台在地址栏打开导出地址得到 403 拒绝页“只有主管能导出寄养单清单”，没有下载；前台调用接口一律 403 `FORBIDDEN_ROLE`“只有主管能导出寄养单清单”，未登录 401。
- 证据：`evidence/LF-008-supervisor-head.png`、`evidence/AC16-LF008-frontdesk-no-export.png`、`evidence/AC16-LF023-frontdesk-denied-page.png`、`evidence/AC16-check.json`

### AC-101 共 0 张或电话输入不合要求时不能导出（中）
- 结论：**达标**。共 0 张时按钮不可用、右侧“没有可导出的寄养单”；电话输入不合要求时按钮不可用；有结果时可用。
- 证据：`evidence/AC-101-LF009-zero-disabled.png`、`evidence/AC-101-invalid-phone-disabled.png`、`evidence/AC-101-ui.json`

### AC-107 导出中离开列表页先提示（高）
- 结论：**达标**。点顶部“新建寄养单”、行内“查看”、“退出”都先弹“导出还没完成”；留在本页导出继续并完成；离开后进入目标页、导出请求被取消、没有文件，回到列表没有“下载”。浏览器刷新弹浏览器自带的离开确认，按人的决定 DC-HT-DLV-20261229-184BF858056F-0001 已接受的收窄处理。
- 证据：`evidence/AC-107-LF012-leave-dialog.png`、`evidence/AC-107-stay-export-completed.png`、`evidence/AC-107-left-to-detail.png`、`evidence/AC-107-back-on-list-no-file.png`、`evidence/AC-107-check.json`

### AC-114 姓名“=1+1”在页面与导出文件中按文字显示（高）
- 结论：**无法验证（测试缺口）**。页面列表显示“=1+1”；导出文件中该格为内联文字“=1+1”、全表没有公式元素，按 OOXML 不会被当作公式。但“Excel 打开后该格显示 =1+1”需要 Excel 实际打开，核验环境没有 Excel（编码计划 9.7 列为验收时由产品负责人确认）。
- 证据：`evidence/AC7-export-QA1-parsed.json`、`evidence/AC7-export-QA1.xlsx`、`evidence/LF-011-export-done.png`

### AC11 新建时客户姓名、电话必填与校验（含细化）（高）
- 预期：空、空白、超 50 字、不是 11 位、不以 1 开头、含数字以外字符 → 不保存并指出项与原因（如“现在是 51 个字”“现在是 10 位”），与其他字段问题一并列出；“138-1234-5678”“138 1234 5678”可保存，显示为 138 1234 5678，详情与列表显示所填内容。
- 结论：**达标**。各错误情况都不保存、框标红、框下与顶部列出原因；正确填写后保存成功，回到列表提示单号、新单高亮，列表与详情显示“核验新客 / 138 1234 5678”（首尾空白已去掉），接口存 13812345678。
- 证据：`evidence/AC11-LF014-empty-name-phone.png`、`evidence/AC11-LF014-51chars-10digits.png`、`evidence/AC11-LF014-with-other-field-errors.png`、`evidence/AC11-saved-back-to-list.png`、`evidence/AC11-saved-detail.png`、`evidence/AC11-save-success.json`、`evidence/AC11-AC102-ui.json`、`evidence/steps/detail-customer.md`

### AC12 续寄单沿用原单客户信息（含细化：记录“续寄时沿用原单”）（高）
- 结论：**达标**。续寄单 JY26QA10007 显示“张三 / 139 1234 8765”，记录“续寄时沿用原单客户信息 · 核验主管 · 2026年12月29日”；按 13912348765 查同时列出原单 JY26QA10001 与续寄单。
- 证据：`evidence/AC12-renewal-detail.png`、`evidence/AC12-search-original-and-renewal.png`、`evidence/detail-seed-api.json`、`evidence/detail-ui.json`

### AC13 转苗圃后客户信息不变、按电话查到新单号（含细化：不新增记录）（高）
- 结论：**达标**。JY26QA30001 转到 QA2 后为 JY26QA20002，客户信息不变，记录仍只有“新建时登记”；按电话查到 JY26QA20002。
- 证据：`evidence/AC13-moved-detail.png`、`evidence/AC13-search-new-id.png`、`evidence/detail-seed-api.json`

### AC14 补填客户信息、修改人与日期、校验（含细化）（高）
- 结论：**达标**。前台补填 QALG002 后显示所填内容与“补填客户信息 · 核验前台 · 2026年12月29日”，按该电话查到；不合规则的四种输入都不保存并提示原因，记录不增加；之后主管修改记为“修改”。
- 证据：`evidence/AC14-LF017-invalid-empty.png`、`evidence/AC14-invalid-10digits.png`、`evidence/AC14-LF018-filled-saved.png`、`evidence/AC14-search-filled.png`、`evidence/detail-ui.json`、`evidence/steps/detail-customer.md`

### AC-102 电话中的空格、短横线（查询框、新建、补填/修改）（中）
- 结论：**达标**。列表查询三种写法结果相同；新建“138-1234-5678”“138 1234 5678”都存为 13812345678；补填“137-0000-8888”存为 13700008888，修改框中“137 0000-8888”与原值视为相同。
- 证据：`evidence/AC11-AC102-ui.json`、`evidence/AC-102-search-spaced.png`、`evidence/detail-ui.json`

### AC-104 客户信息记录的类别、顺序与内容（中）
- 结论：**达标**。新建的单有“新建时登记客户信息 · 核验前台 · 2026年12月29日”；QALG002 补填后两次修改，从上到下“修改”“修改”“补填”，每条有办理人与日期，不显示修改前内容。
- 证据：`evidence/AC-104-LF015-records-edit-edit-fill.png`、`evidence/AC11-saved-detail.png`、`evidence/detail-ui.json`

### AC-105 没有改动时不保存（中）
- 结论：**达标**。不改直接保存、或只改首尾空白与电话中的空格短横线，都提示“客户信息没有改动，没有保存。”，记录仍 1 条。
- 证据：`evidence/AC-105-LF017-no-change.png`、`evidence/detail-ui.json`

### AC-106 没有客户信息的单子的显示（中）
- 结论：**达标**。列表两格灰色“未登记”（计算颜色 rgb(163,171,164)）；详情“这张单还没有客户信息，按电话查不到；导出时客户姓名、客户电话两列为空。”与“补填客户信息”，没有“修改”。
- 证据：`evidence/AC-106-LF005-list-unregistered.png`、`evidence/AC-106-LF016-detail-no-customer.png`、`evidence/detail-ui.json`

### AC-108 修改续寄链上一张单不连带其他单（中）
- 结论：**达标**。续寄单 JY26QA10007 改名“张三丰”后，原单 JY26QA10001 的姓名、电话、记录与修改前完全相同。
- 证据：`evidence/AC-108-original-unchanged.png`、`evidence/detail-ui.json`

### AC-109 已结束、已作废的单子同样可补填、修改（高）
- 结论：**达标**。已结束 JY26QA10001 修改电话、已作废旧单 QALG003 补填后都保存成功并可按电话查到；状态、进园日、约定取回日、结算、可办操作与修改前相同（接口前后比对）。
- 证据：`evidence/AC-109-closed-edited.png`、`evidence/AC-109-LF019-voided-before.png`、`evidence/AC-109-voided-filled.png`、`evidence/AC-109-voided-search.png`、`evidence/detail-ui.json`

### AC-110 原单没有客户信息时续寄单也没有（中）
- 结论：**达标**。QALG001 续寄出的 JY26QA10008 没有客户信息，列表“未登记”，没有“续寄时沿用原单”记录。
- 证据：`evidence/AC-110-renewal-of-no-customer.png`、`evidence/AC-110-list-unregistered.png`、`evidence/detail-seed-api.json`

### AC-115 新建与补填/修改接口在服务端校验（高）
- 结论：**达标**。各不合规则的请求体均 400 `VALIDATION_FAILED`，`problems` 分别指出 `customerName`、`customerPhone` 的原因，与其他字段问题一并列出；单子不保存（QA7 张数前后相同）；补填/修改接口同样拒绝，原值与记录不变。
- 证据：`evidence/AC-115-api.json`

### AC-112 服务日志不含客户姓名、电话与所查后四位（高）
- 预期：前台、主管做完整号码与后四位查询、新建、补填、修改、导出后，服务日志中找不到所涉及的姓名、完整电话、后四位。
- 结论：**达标**。平台读取的服务日志（`status: ok`，2026-12-29 11:02～11:23，16759 行，覆盖本次全部操作，含 10 次 `/api/orders/:id/customer`、30 次导出与上万次带 `phone` 的列表查询）中，每一行只有 time、level、msg、method、route、status、ms 七个字段；逐一搜索本次用过的 13 个姓名（张三、孙八、=1+1 等）、11 个完整号码与分段写法、后四位 8765/6789/8888/9999/6543 以及 `phone=`、`customerName`，命中 0 次。说明：日志状态中 `droppedOldest` 为 7920（平台缓冲丢弃了较早行），但已读到的时段覆盖全部操作，且日志行的字段结构本身不含任何请求内容。
- 证据：`evidence/AC-112-service-logs-check.json`

## 观感检查点

对照方式：已批准原型（`prototype/`，原型截图存为 `evidence/prototype-*.png`）与实现逐屏比对，桌面 1440 宽每页一张，本次改动的页面与外壳另在 390 宽各看一次（`evidence/M390-*.png`，`evidence/M390-check.json` 记录各页 `scrollWidth` 均为 390、没有元素伸出视口，对话框按钮在视口内）。

| 编号 | 考什么 | 结论 | 证据 / 现象 |
| --- | --- | --- | --- |
| LF-001 | 筛选区顺序：电话框（占位文字）、单号框、苗圃、查找、共 N 张；状态标签在上方 | 达标 | `evidence/AC2-last4.png`、`evidence/prototype-list.png` |
| LF-002 | 表格列顺序，客户两列紧接单号 | 达标 | `evidence/AC6-default-desc.png`：单号、客户姓名、客户电话、苗圃、进园日、约定取回日、盆数、状态、说明、最近通知、查看 |
| LF-003 | 进园日列头箭头与点击切换 | 达标 | `evidence/AC6-default-desc.png`（↓）、`evidence/AC6-LF003-asc-header.png`（↑，`aria-sort=ascending`） |
| LF-004 | 底部：排序、每页、第 n / N 页、分页（首尾、当前前后两页、…） | 达标 | `evidence/AC4-LF004-bottom-row.png`（1 2 3 … 32）、`evidence/AC4-AC6-ui.json`（第 7 页时“1 … 5 6 7”） |
| LF-005 | 电话 3-4-4 分段；无客户信息两格灰色“未登记” | 达标 | `evidence/AC-106-LF005-list-unregistered.png`、`evidence/AC1-full-phone.png` |
| LF-006 | 电话不合要求：框标出错、红色提示原文、不显示表格与底部行 | 达标 | `evidence/AC3-invalid-6digits.png`、`evidence/prototype-list-invalid-phone.png` |
| LF-007 | 查不到：两种说明文字、注与“清除查询条件”、共 0 张 | 达标 | `evidence/AC3-no-match-full.png`、`evidence/AC3-LF007-no-match-last4.png` |
| LF-008 | 主管标题行“导出 Excel”“＋ 新建寄养单”；前台没有导出 | 达标 | `evidence/LF-008-supervisor-head.png`、`evidence/AC16-LF008-frontdesk-no-export.png` |
| LF-009 | 共 0 张时按钮不可用、右侧灰字 | 达标 | `evidence/AC-101-LF009-zero-disabled.png` |
| LF-010 | 导出进度区：粗体标题、百分比、条件标签、进度条、说明、“导出中……” | 达标 | `evidence/LF-010-export-in-progress.png`、`evidence/AC10-5000-in-progress.png`、`evidence/prototype-list-export-progress.png` |
| LF-011 | 导出完成：文件名与张数、条件标签、“下载”“关闭” | 达标 | `evidence/LF-011-export-done.png`、`evidence/AC10-5000-done.png` |
| LF-012 | 离开对话框标题、正文、按钮 | 达标 | `evidence/AC-107-LF012-leave-dialog.png` |
| LF-013 | 新建页“客户”一组两栏、标签带 *、下注与占位文字 | 达标 | `/orders/new` 截图 `evidence/AC11-LF014-empty-name-phone.png`、`evidence/prototype-new.png` |
| LF-014 | 新建出错：框标出错、框下原因、顶部“客户姓名：…”“客户电话：…” | 达标 | `evidence/AC11-LF014-empty-name-phone.png`、`evidence/AC11-LF014-51chars-10digits.png`、`evidence/AC11-LF014-with-other-field-errors.png` |
| LF-015 | 左栏最上方“客户信息”、“修改”按钮、并排姓名电话、“修改记录”各条“{办理人} · {日期}” | 达标 | `evidence/AC-104-LF015-records-edit-edit-fill.png`、`evidence/AC13-moved-detail.png`（左栏第一节为客户信息，在“基本信息”之上） |
| LF-016 | 无客户信息：说明全文、“补填客户信息”、没有“修改” | 达标 | `evidence/AC-106-LF016-detail-no-customer.png` |
| LF-017 | 补填/修改对话框标题、字段与下注、说明、按钮、预填、“没有保存：…”“客户信息没有改动，没有保存。” | 达标 | `evidence/LF-017-fill-dialog.png`、`evidence/LF-017-edit-dialog.png`、`evidence/AC14-LF017-invalid-empty.png`、`evidence/AC-105-LF017-no-change.png` |
| LF-018 | 保存后顶部提示原文 | 达标 | `evidence/AC14-LF018-filled-saved.png`（回到页顶） |
| LF-019 | 已作废单作废说明区加“客户信息照常可以补填、修改。” | 达标 | `evidence/AC-109-LF019-voided-before.png` |
| LF-020 | 续寄链、转苗圃记录下的注；续寄链一节按原型 | **不达标** | 见下 |
| LF-021 | 详情左上“← 返回列表”带回原条件 | 达标 | `evidence/AC-103-LF021-detail-back-link.png`、`evidence/AC-103-after-back.png` |
| LF-022 | 文件名“寄养单清单-{日期}”、表头、电话脱敏、无客户信息行 B/C 为空 | 达标（按文件内容） | `evidence/AC7-export-QA1-parsed.json`、`evidence/AC7-export-QA1-ui.json`；“用 Excel 打开”这一动作本身见 AC7 的测试缺口 |
| LF-023 | 前台直接打开导出地址：“只有主管能导出寄养单清单”与“← 返回列表”，不下载 | 达标 | `evidence/AC16-LF023-frontdesk-denied-page.png`、`evidence/LF-023-denied-page-390.png`、`evidence/prototype-export-denied.png` |

### LF-020 不达标的现象
- 两句注都在：续寄单 JY26QA10007 续寄链下“续寄单沿用原单的客户姓名和电话；之后修改其中一张，不连带修改另一张。”；JY26QA20002 转苗圃记录下“转苗圃不改变客户姓名和电话。”。转苗圃记录在右栏，与原型一致。
- 偏离：已批准原型 `detail.html`（续寄单 JY27QS0002）把“续寄链”一节画在**右栏**，左栏最上方是“客户信息”；实现中“续寄链”是页面顶部的**通栏卡片**，压在“客户信息”和右栏之上，续寄单打开后首先看到的是续寄链而不是客户信息。原型对这一节没有标“从略”或“与现在相同”（只把参展暂停、盆栽、结算、取回通知等列为从略），规格与输入 `implementation` 的自定事项都没有写这一偏离的理由。
- 归类：产品缺陷（界面与观感）。
- 证据：`evidence/AC12-renewal-detail.png`、`evidence/prototype-detail-renewal-JY27QS0002.png`、`evidence/AC13-moved-detail.png`、`evidence/prototype-detail-moved-JY26HQ0044.png`

## 未申报的自定事项

没有发现。实现中与规格、原型不同的地方均已列在输入 `implementation` 的自定事项中（窄屏列表合并显示客户、新建页“盆栽”标题级别、拒绝页导航、导出出错提示、页码越界提示、保存成功提示等），按规则不另判。

## 观察（不作判定）
- 电话框输入不合要求时，页面不发请求，地址栏仍保留上一次的查询网址（如仍为 `phone=0001`）；此时刷新会回到上一次的查询结果。规格未写网址行为，只记为观察。
- 详情页“取回通知记录”说明文字“不能删除或修改”中的“删”字在多张截图里带浅蓝色底，属于本次没有改动的一节，未深究。
- 新建页单号栏的标签为现有的“单号”，原型写“单号（自动生成）”，框内均写“保存后自动生成，不能手改”；属不改变意思的用词不同。
- 导出很快（5000 张约 0.37 秒），正常网络下几乎看不到进度区；核验用扣住响应的方式观察进行中状态（编码计划 9.6 的做法）。
- 前台拒绝页的顶部导航不显示账号与退出（已申报的自定事项），原型画了账号与退出。

## 冒烟的挑选与确认
- 候选（本次端到端用例中挑主流程、单独运行用时短的两条）：
  - “004 AC11 新建时登记客户信息”：`npx playwright test -c tests/e2e/playwright.config.mjs -g "004 AC11"`
  - “004 AC7 主管跨页导出 Excel”：`npx playwright test -c tests/e2e/playwright.config.mjs -g "004 AC7"`
  - 两条筛选串按编码计划 10.3 的标题前缀写，不与现有冒烟用例的筛选串（AC14、AC10、002 AC-9、002 AC-4）重合。
- 冒烟用例更新：输入 `smokeUpdates` 为空，没有需要确认的更新，也没有要去掉的用例。

## 汇总
- 意图验收标准 17 条：达标 16 条（AC1～AC6、AC8～AC17），无法验证 1 条（AC7，测试缺口：需要 Excel 实际打开）。
- 规格新增验收标准 15 条：达标 14 条，无法验证 1 条（AC-114，测试缺口：需要 Excel 实际打开）。
- 观感检查点 23 条：达标 22 条，不达标 1 条（LF-020：续寄链一节的位置与已批准原型不同）。
- 测试数据：本次在测试环境建了约 5130 张单（苗圃 QA1～QA8、QK1～QK8，旧单 QALG001～003）。测试身份没有删除寄养单的公开接口，数据留在测试环境（单号与苗圃见“造数”一节）。
