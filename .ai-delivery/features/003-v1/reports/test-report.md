# 测试报告：计费和代管按公司新口径调整（003-v1）· 第 2 轮独立核验

- 测试环境：服务 `web`（`AIDH_SERVICE_WEB_URL`，候选提交 de54cbac7cb5，镜像 sha256:16e6f8d8…），苗圃时区 Asia/Shanghai。
- 第 2 轮范围：`recheck` 第 2 轮，`basis: failed`，`items` 为 LF-007、LF-008，**只重验这两条**。其余 24 条（AC1～AC9、AC-101～AC-108、LF-001～LF-006、LF-009）沿用第 1 轮结论（下文保留第 1 轮记录，候选提交 30c74fd），本轮没有重做，平台沿用上一轮结论。
- 方式：Playwright 驱动 Chromium（桌面 1440×900，手机竖屏 390×844），在登录页以 `e2e-frontdesk`（前台）、`e2e-supervisor`（主管）登录；“今天”用测试时钟（请求头 `X-Test-Now`）指定；第 2 轮新造的单子在苗圃 `QAR` 下（`evidence/R2-seed-orders.json`），并复用第 1 轮留在环境里的单子。临时脚本在仓库外（`/tmp/qa2`），不读应用源代码。
- 第 2 轮证据：`evidence/R2-*`，复现步骤 `evidence/R2-steps-reproduce.md`。第 1 轮证据保留，复现步骤 `evidence/steps-reproduce.md`。

## 要判定的条目

| 编号 | 考什么 | 风险 |
| --- | --- | --- |
| AC1 | 大盆界线：新口径 35（含）以上 1.5 倍、34.9 原价；原口径 35～39.9 原价、40 以上 1.5 倍 | 高（金额） |
| AC2 | 新口径第 6 个养护日起代管加价；暂停推后；原口径第 8 个起；续寄链各段（细化） | 高（金额） |
| AC3 | 3 月 1 日起还没出园的单子：待取/代管、代管起始日、最早可转待处置日（+36）、说明文字 | 高（核心流程） |
| AC4 | 列表“代管”“待处置”标签筛选与张数 | 高（核心流程） |
| AC5 | 各种结算明细写明口径与判断依据 | 中 |
| AC6 | 上线前已结算的单子金额不变、标原口径 | 高（金额） |
| AC7 | 新口径单子 3 月 1 日前的养护日也按新口径；今天早于 3/1 行为不变 | 高（金额） |
| AC8 | 新建页、详情盆栽一节的大盆提示按今天的口径 | 中 |
| AC9 | 按登记的出园日 / 续寄日判断口径 | 高（金额） |
| AC-101 | 今天早于 3/1 的提前提示 | 中 |
| AC-102 | 补登 3/1 前出园日的提醒，可确认 | 中 |
| AC-103 | 续寄链按链尾出园日整链同一口径 | 高（金额） |
| AC-104 | 没有口径切换控件，按日期自动生效 | 中 |
| AC-105 | 3/1 前已转待处置的单子保持待处置并按出园日口径计价 | 高 |
| AC-106 | 第 6、7 个养护日跨 3/1 的单子 | 高 |
| AC-107 | 新口径下转待处置的最早日期与条件说明，前台不能转 | 高（状态迁移、权限） |
| AC-108 | 已出园单子再次打开（跨过 3/1）口径与金额不变 | 高（金额） |
| LF-001～LF-009 | 规格第 8 节观感检查点 | 中 |

## 测试数据

全部经公开接口在专用苗圃 `QA1`～`QA8`、`QAN`、`QAX` 下建立（建单时“今天”=进园日），每盆日单价 10 元便于推算；上线前已结算的单子经旧单造数入口建立，单号 `QA9LEG0001`（`evidence/AC6-seed-legacy-settled-request-response.json`）。

| 代号 | 单号 | 进园日 → 约定取回日 | 盆径 | 用途 |
| --- | --- | --- | --- | --- |
| O1a/O1b/O1c | JY27QA10001/2/3 | 2027-02-20 → 2027-03-20 | 34.9、35、39.9、40 | AC1、AC8、AC9、AC-101、AC-102 |
| O2a/O2b | JY27QA20001/2 | 2027-12-01 → 2027-12-10（O2b 暂停 12-12～12-13） | 30 | AC2 |
| O2c | JY26QA20001 | 2026-12-01 → 2026-12-10 | 30 | AC2 原口径 |
| O2d→O2d2 | JY27QA20003→20004 | 2027-12-01 → 12-03，12-12 续寄到 12-14 | 30 | AC2 细化（续寄链） |
| O3a→O3a2 | JY27QA30001→30002 | 2027-02-10 → 02-20，02-25 续寄到 03-03 | 37、30 | AC-103（链尾 3/1 后） |
| O3b→O3b2 | JY27QA30003→30004 | 2027-02-01 → 02-10，02-15 续寄到 02-25 | 37、30 | AC-103（链尾 3/1 前）、AC-108 |
| O4a | JY27QA40001 | 2027-02-10 → 2027-02-20 | 38、30 | AC7 |
| O5a | JY27QA50001 | 2027-02-10 → 2027-02-22 | 30 | AC3、AC-106 |
| O5b | JY27QA50002 | 2027-02-15 → 2027-03-01 | 30 | AC3 |
| O5c | JY27QA50003 | 2027-02-15 → 2027-03-01，暂停 03-03～03-05（3/2 登记） | 30 | AC3 细化、AC4 |
| O5d | JY27QA50004 | 2027-02-10 → 2027-02-25，暂停 02-26～02-27（2/24 登记） | 30 | AC4 细化 |
| O6a | JY26QA60001 | 2026-11-20 → 2026-12-01，通知 12-10、12-16，2027-01-10 主管转待处置 | 37 | AC-105、AC4 |
| O7a | JY27QA70001 | 2027-02-20 → 2027-03-01，通知 03-10、03-16 | 30 | AC-107 |
| O8a→O8a2 | JY27QA80001→80002 | 2027-02-01 → 02-15，02-20 续寄到 03-10 | 37、30 | AC9（作废，原口径） |
| O8b→O8b2 | JY27QA80003→80004 | 2027-02-20 → 03-01，03-03 续寄到 03-20 | 37 | AC5（作废，新口径） |
| O9a | QA9LEG0001 | 2027-02-01 → 02-10，上线前已于 02-25 出园结算 | 37、42 | AC6、AC-108 |

计价口径（规格第 3 节与现状规则，实测一张单印证）：进园当天不计、出园当天计；约定取回日当天起为待取；暂停日（首尾都算）不计。

## 逐条结果

### AC1 大盆界线 — 达标

预期（O1a/O1b/O1c 进园 2/20，约定取回 3/20，没有代管日，每盆 10 元/日）：
- 出园 2027-03-05（新口径，13 个养护日）：34.9 → 130；35、39.9、40 → 13×15=195；合计 715.0。
- 出园 2027-02-27（原口径，7 天）：34.9、35、39.9 → 70；40 → 105；合计 315.0。
- 出园 2027-03-01（新口径，9 天）：90、135、135、135；合计 495.0。

实际：三次出园预览与确认后保存的结算逐盆、合计都与预期相同，倍率列 35/39.9 在新口径为“大盆 ×1.5”、在原口径为“—”；确认后详情的结算明细与预览一致。
证据：`evidence/AC1-O1a-new-checkout-dialog.png`、`evidence/AC1-O1a-new-checkout-preview.json`、`evidence/AC1-O1a-new-after-checkout.png`、`evidence/AC1-O1a-new-detail-after-checkout.json`、`evidence/AC9-O1b-0227-checkout-dialog.png`、`evidence/AC9-O1b-0227-detail-after-checkout.json`、`evidence/AC9-O1c-0301-checkout-dialog.png`、`evidence/AC9-O1c-0301-detail-after-checkout.json`。
另验：出园预览的 `date` 参数缺失、空值、日历上不存在、格式不对、晚于今天、早于进园日、重复出现、未识别参数都返回 400 并指明参数名；已出园后再次登记出园 409（`evidence/AC9-ER1-preview-param-and-repeat-checkout.json`）。

### AC2 新口径代管时点 — 达标

预期（每盆 30 厘米 10 元/日）：
- O2a（取回 12-10，出园 2027-12-20，新口径）：12-10～12-15 待取原价，12-16～12-20 代管 5 天“加价 ×2”；合计 14×10+5×20=240.0。
- O2b（同上，暂停 12-12～12-13）：暂停 2 天不计，待取 12-10～11、12-14～17 共 5 个养护日，代管 12-18 起 3 天；合计 14×10+3×20=200.0；详情注“原为 2027年12月16日，因参展暂停推后 2 天”。
- O2c（取回 2026-12-10，出园 2026-12-20，原口径）：代管 12-18 起（第 8 个养护日）；合计 16×10+3×20=220.0。
- O2d→O2d2 续寄链（细化）：原单取回 12-03 → 12-09 起代管；续寄单取回 12-14 → 12-20 起代管；链尾出园 12-22；合计 150+130=280.0，判断依据“按链尾出园日 2027年12月22日 判断，整条续寄链同一口径”。

实际：四次结算的按日期明细、加价行与合计都与预期相同（见 JSON 中 `segments[].rows`），页面上代管行标“加价 ×2”。
证据：`evidence/AC2-O2a-new-checkout-dialog.png`、`evidence/AC2-O2a-new-detail-after-checkout.json`、`evidence/AC2-O2b-pause-after-checkout.png`、`evidence/AC2-O2b-pause-detail-after-checkout.json`、`evidence/AC2-O2c-original-after-checkout.png`、`evidence/AC2-O2c-original-detail-after-checkout.json`、`evidence/AC2-O2d-chain-after-checkout.png`、`evidence/AC2-O2d-chain-detail-after-checkout.json`。

### AC7 3 月 1 日前的养护日也按新口径；今天早于 3/1 行为不变 — 达标

预期（O4a：进园 2/10，取回 2/20，盆 38、30 厘米各 10 元/日）：
- “今天”2027-02-26：按原口径，状态待取、代管 2/28 起（取回日 +8）、最早可转待处置 3/30（+38）；列表“待取第 7 天，2月28日起代管”；出园预览（出园 2/26）16 个养护日、无加价、38 厘米不按大盆：160+160=320.0，标原口径。
- 出园日 2027-03-05（新口径）：代管 2/26 起（取回日 +6），2/26～3/5 共 8 天加价；38 厘米 1.5 倍：15×15+8×30=465；30 厘米 15×10+8×20=310；合计 775.0。

实际：与预期完全相同；按日期明细代管行 2027-02-26～03-05 标加价。
证据：`evidence/AC7-O4a-detail-today-0226.png`、`evidence/AC7-O4a-detail-today-0226.json`、`evidence/AC7-list-QA4-today-0226.png`、`evidence/AC7-list-QA4-today-0226.json`、`evidence/AC7-O4a-preview-today-0226-checkout-dialog.png`、`evidence/AC7-O4a-preview-today-0226-checkout-preview.json`、`evidence/AC7-O4a-new-checkout-dialog.png`、`evidence/AC7-O4a-new-after-checkout.png`、`evidence/AC7-O4a-new-detail-after-checkout.json`。

### AC-103 续寄链按链尾出园日整链同一口径 — 达标

预期：
- O3a（2/25 续寄）链尾 2027-03-05 出园：整链新口径，原单段 37 厘米也按大盆：23 个养护日，37 厘米 23×15=345，30 厘米 230，合计 575.0；标新口径、“按链尾出园日 2027年3月5日 判断，整条续寄链同一口径”。
- O3b（2/15 续寄）链尾 2027-02-27 出园：整链原口径，37 厘米 26×10=260，30 厘米 260，合计 520.0。
- 链尾出园前，原单详情“结算”一节写明“整条续寄链在最后一张单出园时合并结算，口径按链尾的出园日判断。”

实际：与预期相同。
证据：`evidence/AC-103-O3a-original-before-chain-checkout.png`、`evidence/AC-103-O3a-chain-new-checkout-dialog.png`、`evidence/AC-103-O3a-chain-new-after-checkout.png`、`evidence/AC-103-O3a-chain-new-detail-after-checkout.json`、`evidence/AC-103-O3b-chain-original-checkout-dialog.png`、`evidence/AC-103-O3b-chain-original-detail-after-checkout.json`。

### AC3 3 月 1 日起还没出园的单子按新口径显示 — 达标

预期（新口径：约定取回日之后第 6 个非暂停养护日起代管，最早可转待处置 = 代管起始日起第 31 个非暂停日，无暂停时为取回日 +36）：
- O5a（取回 2/22）：3/1 看代管第 2 天，代管 2/28 起，最早可转 3/30；
- O5b（取回 3/1）：3/6 待取，3/7 代管第 1 天，最早可转 4/6；
- O5c（取回 3/1，暂停 3/3～3/5）：代管 3/10 起，注“原为 2027年3月7日，因参展暂停推后 3 天”，3/12 代管第 3 个养护日，最早可转 4/9（原为 4/6）；
- O5d（取回 2/25，2/24 登记暂停 2/26～2/27）：新口径代管 3/5 起；3/5 代管第 1 个养护日；
- 细化：列表说明在第 31 个代管养护日注“天数已够转待处置”，满足四项条件显示“可转待处置”（O7a 4/6）。

实际：详情 `status`、`dates`、`custodyDay` 与页面文字在 2/28、3/1、3/5、3/6、3/7、3/12 六个“今天”下都与预期相同；列表说明“代管第 2 天”“待取第 1 天，3月7日起代管”“3月10日起代管（因参展暂停顺延）”“代管第 31 天，天数已够转待处置 + 可转待处置”与详情一致。
证据：`evidence/AC3-status-matrix-details.json`、`evidence/AC-106-O5a-detail-today-0301.png`、`evidence/AC-106-list-QA5-today-0301.png`、`evidence/AC3-O5c-pause-detail-today-0312.png`、`evidence/AC3-O5c-pause-detail-today-0312.json`、`evidence/AC3-list-QA5-today-0312.png`、`evidence/AC-107-list-QA7-today-2027-04-06.png`、`evidence/AC-107-transfer-log.json`。

### AC4 列表“代管”“待处置”标签筛选与张数 — 达标

预期：每个状态标签筛出的单子正好是详情页显示为该状态的全部单子，标签张数 = 筛出张数（含 3/1 前登记、修改、撤销过暂停的单子）。
实际：
- 接口逐日核对（2/28、3/1、3/5、3/7、3/12，全部 26 张单逐张打开详情比对）：7 个状态的筛选结果与详情状态完全一致，`statusCounts` = `total` = 返回张数，列表行状态与详情无一不符（`allPass: true`）。
- 3/1 前修改过回园日期（O5e，暂停改为 2/25～2/26）与撤销过暂停（O5f）的单子：3/2 O5f 代管（2/24+6）、3/4 O5e 代管（扣 2 天暂停），在“代管”筛选里出现，张数正确。
- 页面上点“代管”“待处置”标签：3/1“代管 1”筛出 O5a；3/7“代管 4”筛出 4 张均显示代管；“待处置 1”筛出 3/1 前转入的 O6a；“共 N 张”与标签张数一致。
证据：`evidence/AC4-list-filters-vs-details.json`、`evidence/AC4-pause-modify-cancel-before-switch.json`、`evidence/AC4-list-tab-custody-today-2027-03-01.png`、`evidence/AC4-list-tab-custody-today-2027-03-07.png`、`evidence/AC4-list-tab-pending-today-2027-03-07.png`、`evidence/AC4-list-tab-custody-today-2027-02-28.png`。

### AC-106 第 6、7 个养护日跨 3/1 的单子 — 达标

预期：O5a（取回 2/22）2/28 看为待取（原口径 3/2 起代管）；3/1 看为代管，代管 2/28 起，3/1 为代管第 2 个养护日；列表与详情一致，3/1“代管”标签下筛得到。
实际：与预期相同。
证据：`evidence/AC-106-O5a-detail-today-0228.png`、`evidence/AC-106-O5a-detail-today-0228.json`、`evidence/AC-106-O5a-detail-today-0301.png`、`evidence/AC-106-O5a-detail-today-0301.json`、`evidence/AC-106-list-QA5-today-0228.png`、`evidence/AC-106-list-QA5-today-0301.png`、`evidence/AC4-list-tab-custody-today-2027-03-01.png`。

### AC-107 新口径下转待处置 — 达标

预期（O7a：取回 3/1，代管 3/7 起，通知 3/10、3/16）：最早可转 4/6（取回日 +36）；4/5 主管点“转为待处置”被拒，说明“还差 1 天，最早 2027年4月6日 可以转”；4/6 可转入；前台不能转。
实际：4/5 主管点击后显示“没有转：条件还不满足，单子保持“代管”。……今天是第 30 个，还差 1 天，最早 2027年4月6日 可以转”，状态仍为代管；4/6 主管确认转入后状态为待处置、记录“2027年4月6日由核验主管转为待处置”；前台在详情页“转为待处置”按钮为禁用，直接调用接口返回 403“只有主管能转待处置”。
证据：`evidence/AC-107-detail-sup-today-2027-04-05.png`、`evidence/AC-107-after-transfer-click-today-2027-04-05.png`、`evidence/AC-107-transfer-dialog-today-2027-04-06.png`、`evidence/AC-107-after-transfer-click-today-2027-04-06.png`、`evidence/AC-107-detail-frontdesk-O5b-today-2027-04-06.png`、`evidence/AC-107-transfer-log.json`。

### AC-105 3/1 前已转待处置的单子 — 达标

预期（O6a：进园 2026-11-20，取回 2026-12-01，37 厘米 10 元/日，2027-01-10 主管转待处置）：3/5 仍显示待处置，在“待处置”标签下；3/5 出园按新口径：代管 2026-12-07 起（取回日 +6），在养/待取 16 天 ×15 = 240，代管 + 待处置 89 天 ×30 = 2670，合计 2910.0；转入日（1/10）起的养护日仍加价。
实际：与预期相同（明细：代管 2026-12-07～2027-01-09 加价，待处置 2027-01-10～03-05 加价）。
证据：`evidence/AC-105-O6a-detail-today-0305.png`、`evidence/AC-105-O6a-detail-today-0305.json`、`evidence/AC4-list-tab-pending-today-2027-03-07.png`、`evidence/AC-105-O6a-checkout-dialog.png`、`evidence/AC-105-O6a-after-checkout.png`、`evidence/AC-105-O6a-detail-after-checkout.json`。

### AC9 按登记的出园日 / 续寄日判断口径 — 达标

预期：
- “今天”3/2 登记出园日 2/27（O1b）：原口径，合计 315.0，标原口径“按出园日 2027年2月27日 判断”；登记出园日 3/1（O1c）：新口径，495.0，标新口径。
- 续寄日 2/20 的续寄单（O8a2）3/5 由主管作废：原单 O8a 的作废前预览与保存的结算都按原口径：19 个养护日，37 厘米不按大盆，190+190=380.0，标原口径“按续寄日 2027年2月20日 判断”。

实际：与预期相同；作废后原单 `checkOut.reason = renewal_voided`，结算 380.0、原口径。
证据：`evidence/AC9-O1b-0227-checkout-dialog.png`、`evidence/AC9-O1b-0227-checkout-preview.json`、`evidence/AC9-O1b-0227-after-checkout.png`、`evidence/AC9-O1b-0227-detail-after-checkout.json`、`evidence/AC9-O1c-0301-checkout-dialog.png`、`evidence/AC9-O1c-0301-checkout-preview.json`、`evidence/AC9-O1c-0301-detail-after-checkout.json`、`evidence/AC9-O8a-void-dialog.png`、`evidence/AC9-O8a-void-preview.json`、`evidence/AC9-O8a-original-detail-after-void.png`、`evidence/AC9-O8a-original-detail-after-void.json`。

### AC-102 补登 3/1 前出园日的提醒 — 达标

预期：今天 3/2 选出园日 2/27，预览上方提醒“所选出园日早于 2027 年 3 月 1 日，整单按原口径计算”，“确认出园”可用，确认后已出园、标原口径；选 3/1 不显示提醒。
实际：与预期相同（O1b 显示提醒并确认成功；O1c 选 3/1 无提醒）。
证据：`evidence/AC9-O1b-0227-checkout-dialog.png`、`evidence/AC9-O1b-0227-after-checkout.png`、`evidence/AC9-O1c-0301-checkout-dialog.png`。

### AC5 各种结算明细写明口径 — 达标

预期：出园预览、已出园详情、续寄链合并结算、作废对话框原单预览、作废后原单详情，都有“计费口径 + 口径名称”与判断依据（普通出园“按出园日 X 判断”，续寄链“按链尾出园日 X 判断，整条续寄链同一口径”，作废“按续寄日 X 判断”）。
实际：五种场合都显示，文字与规格 FR-021 一致；新口径作废场合（O8b2 续寄日 3/3，3/10 作废）原单预览与结算均为“新口径（2027年3月1日起）· 按续寄日 2027年3月3日 判断”，37 厘米按大盆 11×15=165.0。
证据：`evidence/AC1-O1a-new-checkout-dialog.png`、`evidence/AC1-O1a-new-after-checkout.png`、`evidence/AC2-O2d-chain-after-checkout.png`、`evidence/AC-103-O3a-chain-new-after-checkout.png`、`evidence/AC9-O8a-void-dialog.png`、`evidence/AC9-O8a-original-detail-after-void.png`、`evidence/AC5-O8b-void-dialog-bottom.png`、`evidence/AC5-O8b-void-preview.json`、`evidence/AC5-O8b-original-detail-after-void.png`、`evidence/AC5-O8b-original-detail-after-void.json`。

### AC-108 已出园单子再次打开口径与金额不变 — 达标

预期：出园时保存的结算在“今天”跨过 3/1 后再打开，口径、判断依据、金额与保存时相同。
实际：O3b 链（2/27 出园，原口径 520.0）3/5 打开、O1a（3/5 出园，新口径 715.0）3/20 打开、O8a（作废续寄单按 2/20 结算，原口径 380.0）3/10 打开，结算对象与出园当时返回的逐字段相同；O9a 2/26 与 3/5 打开逐字段相同。
证据：`evidence/AC-108-O3b2-reopen-today-0305.png`、`evidence/AC-108-O3b2-reopen-today-0305.json`、`evidence/AC-108-O1a-reopen-today-0320.png`、`evidence/AC-108-O1a-reopen-today-0320.json`、`evidence/AC-108-O8a-reopen-today-0310.json`、`evidence/AC6-O9a-detail-today-0226.json`、`evidence/AC6-O9a-detail-today-0305.json`。

### AC6 上线前已结算的单子金额不变、标原口径 — 无法验证（测试缺口）

预期：上线前已出园结算的单子（含因续寄单作废已按续寄日结算的），上线后打开详情，合计、逐盆、按日期明细与上线前相同，标原口径，另注“本次调整上线前已结算，金额不变”；盆栽一节按原口径（40 厘米以上为大盆）显示并注明。
已验部分（普通出园）：O9a（2/1 进园、2/10 取回、2/25 出园，37、42 厘米）按原口径手算：代管 2/18 起 8 天加价，37 厘米 16×10+8×20=320，42 厘米 16×15+8×30=480，合计 800.0。2/26、3/5 打开详情，结算与造数时返回的快照逐字段相同、合计 800.0，标“原口径（2027年3月1日前）· 按出园日 2027年2月25日 判断；本次调整上线前已结算，金额不变”，盆栽一节 37 厘米“—”、42 厘米“大盆，按 1.5 倍”，注“按这张单结算时的 原口径 显示”。均符合。
未能验证部分：“因续寄单作废已按续寄日结算”的上线前结算。测试环境只开放普通出园的上线前造数（编码计划 7.3：这类快照只在集成测试中直接写库造出），公开入口造不出这种状态，只能由开发者测试证明。
证据：`evidence/AC6-seed-legacy-settled-request-response.json`、`evidence/AC6-O9a-detail-today-0226.png`、`evidence/AC6-O9a-detail-today-0226.json`、`evidence/AC6-O9a-detail-today-0305.png`、`evidence/AC6-O9a-detail-today-0305.json`。

### AC8 新建页、详情盆栽一节的大盆提示按今天的口径 — 达标

预期：今天 ≥ 3/1，新建页 35 厘米及以上提示“大盆，日单价按 1.5 倍计”，详情盆栽一节（没有自己结算的单子）35～39.9 标大盆、每日 15/30；早于 3/1 按 40 厘米界线。细化：已有自己结算的按结算口径（例：2/27 出园的单 3/2 打开，35～39.9 不标大盆）。
实际：新建页 3/10：35、39.9、40 行“大盆，日单价按 1.5 倍计”，34.9 无提示；2/26：只有 40 行提示大盆。详情 O1a 3/4：35/39.9/40 大盆、每日 15/30；2/26：只有 40。已结算 O1b（2/27 出园）3/2 打开：35/39.9 为“—”、注“按这张单结算时的 原口径”。已作废的 O8a2、已续寄未结算的 O3a 原单按今天口径（新口径）显示。新建页 3/10 保存成功（转到列表）。
证据：`evidence/AC8-new-page-today-2027-02-26.png`、`evidence/AC8-new-page-today-2027-03-10.png`、`evidence/AC8-new-page-texts.json`、`evidence/AC8-new-page-saved-today-2027-03-10.png`、`evidence/AC8-detail-O1a-today-2027-02-26.png`、`evidence/AC8-detail-O1a-today-2027-03-04.png`、`evidence/AC8-detail-O1a-today-2027-03-04.json`、`evidence/AC9-O1b-0227-after-checkout.png`、`evidence/AC8-voided-renewal-O8a2-today-0310.json`、`evidence/AC-103-O3a-original-before-chain-checkout.png`。

### AC-101 今天早于 3/1 的提前提示 — 达标

预期：新建页 35～39.9 行“2027年3月1日（含）以后出园按大盆计”、不提示大盆；40 仍提示大盆；详情盆栽一节同样提示；基本信息提示新口径代管起始日与最早可转日，与 3/1 后显示的相同；状态与金额不变；3/1 起提示消失。
实际：O1a 2/26 提示“代管从 2027年3月26日 起，最早 2027年4月25日 可转待处置”，3/4 基本信息显示代管 3/26 起、最早 4/25（一致）；O5d（有暂停）2/28 提示 3/5、4/4，3/5 后显示 3/5、4/4（一致）；已转待处置的 O6a 不显示提示；状态与金额不变见 AC7；3/4、3/10 页面无提示。
证据：`evidence/AC8-detail-O1a-today-2027-02-26.png`、`evidence/AC8-detail-O1a-today-2027-03-04.png`、`evidence/AC8-new-page-today-2027-02-26.png`、`evidence/AC8-new-page-texts.json`、`evidence/AC3-status-matrix-details.json`、`evidence/AC7-O4a-detail-today-0226.png`。

### AC-104 没有切换口径的控件，按日期自动生效 — 达标

预期：页面上没有选择或切换口径的控件；苗圃所在地 3/1 零点起自动按新口径。
实际：前台、主管在 2/26、3/5 的列表、新建页、详情（在养、已结算）与登记出园对话框中，唯一的下拉框是“苗圃”，没有单选、复选或开关；`/api/me` 在 2027-02-28T23:59:59+08:00 为原口径，2027-03-01T00:00:00+08:00（以及 2027-02-28T16:30Z）为新口径，无人操作。真实日历日到 3/1 无法等待，以测试时钟指定“现在”验证（测试时钟决定的就是应用用的“今天”）。
证据：`evidence/AC-104-controls-scan.json`、`evidence/AC-104-switch-at-nursery-midnight.json`、`evidence/AC8-new-page-today-2027-03-10.png`。

### LF-001 结算明细的口径标注 — 达标
出园预览、已出园详情、作废对话框原单预览、原单详情的结算明细顶部都有“计费口径”+ 口径标签（原口径灰底、新口径绿底）+ 同一行的判断依据（FR-021 文字）。与原型相比位置在明细顶部单独一行，属于已申报的自定事项（FR-070 第 3 项）。
证据：`evidence/AC1-O1a-new-checkout-dialog.png`、`evidence/AC1-O1a-new-after-checkout.png`、`evidence/AC2-O2d-chain-after-checkout.png`、`evidence/AC9-O8a-original-detail-after-void.png`、`evidence/AC6-O9a-detail-today-0305.png`、`evidence/PROTO-detail-settled-original-0310.png`。

### LF-002 登记出园对话框 — 达标
出园日输入框下有“……计费口径按所填的出园日判断：2027年3月1日（含）以后按新口径，之前按原口径。”；补登 3/1 前日期时提醒在结算预览上方、黄色提醒样式，“确认出园”可用；手机 390 宽下同样可读、按钮可点。
证据：`evidence/AC9-O1b-0227-checkout-dialog.png`、`evidence/M390-checkout-dialog-O5b-0228-warning.png`、`evidence/AC9-O1c-0301-checkout-dialog.png`。

### LF-003 作废对话框的原单结算预览 — 达标
作废续寄单对话框里原单结算预览带口径标注，判断依据“按续寄日 2027年2月20日 判断”/“按续寄日 2027年3月3日 判断”。
证据：`evidence/AC9-O8a-void-dialog.png`、`evidence/AC5-O8b-void-dialog-bottom.png`。

### LF-004 盆栽一节口径注 — 达标
有自己结算的单子：“按这张单结算时的 {口径标签} 显示：盆径 N 厘米及以上为大盆。”；其他：“按今天适用的 {口径标签} 显示：盆径 N 厘米及以上为大盆，日单价按 1.5 倍计。”；大盆列“大盆，按 1.5 倍”。
证据：`evidence/AC6-O9a-detail-today-0305.png`、`evidence/AC9-O1b-0227-after-checkout.png`、`evidence/AC8-detail-O1a-today-2027-03-04.png`、`evidence/PROTO-detail-settled-original-0310.png`。

### LF-005 今天早于 3/1 的提前提示 — 达标
新建页与详情盆栽一节 35～39.9 行下显示“2027年3月1日（含）以后出园按大盆计”；基本信息末尾显示代管提前提示并写“现在的状态与金额仍按原口径”。提示不带原型中的“每日 X 元”、文字按规格，均为已申报的偏离（selfDecided 第 7、8 项）。
证据：`evidence/AC8-detail-O1a-today-2027-02-26.png`、`evidence/M390-detail-O1a-today-2027-02-26.png`、`evidence/AC8-new-page-today-2027-02-26.png`、`evidence/PROTO-detail-open-0226.png`、`evidence/PROTO-new-0226.png`。

### LF-006 新建页大盆说明 — 达标
盆栽表上方：“大盆按 原口径（2027年3月1日前）：盆径 40 厘米及以上（含 40 厘米整），日单价按 1.5 倍计。2027年3月1日起改为 35 厘米及以上。”；3/10 为新口径 35 厘米、无后半句。原型把说明画在表格下方，规格 LF-006 明写“盆栽表上方”，按规格。
证据：`evidence/AC8-new-page-today-2027-02-26.png`、`evidence/AC8-new-page-today-2027-03-10.png`、`evidence/AC8-new-page-today-2027-02-26-m390.png`、`evidence/PROTO-new-0226.png`。

### LF-007 详情基本信息“代管”一项与转待处置口径注 — 达标（第 2 轮重验）
考什么：规格 LF-007——基本信息“代管 {日期} 起”，没有暂停推后时注“约定取回日后第 N 个养护日”（N 按今天的口径 6 或 8），推后时注“原为 {日期}，因参展暂停推后 n 天”；转待处置一节注“代管起始日按 {口径标签}：约定取回日后第 N 个养护日。”。第 1 轮不达标点：已结束、已作废的单子仍按今天的口径显示“待取/代管 … 起”，与已保存的结算不一致；已批准原型（`prototype/detail.js` 基本信息 `showDates = isOpen`）对不在进行中的单子不显示“待取”“代管”“最早可转待处置”。

预期：
- 已结束（普通出园、上线前已结算、已续寄、作废续寄单后按续寄日结算、待处置后出园）与已作废的单子：基本信息没有“待取”“代管”“最早可转待处置”三项。
- 进行中的单子照常显示：JY27QAR0003（取回 3/1，无暂停）今天 2/26 为“代管 2027年3月9日 起 · 约定取回日后第 8 个养护日”、最早可转 4/8（+38）；今天 3/5 为“代管 2027年3月7日 起 · 第 6 个养护日”、最早可转 4/6（+36）；JY27QA50003（暂停 3/3～3/5）3/12 为“代管 2027年3月10日 起 · 原为 2027年3月7日，因参展暂停推后 3 天”、最早可转 4/9（原为 4/6）；待处置的 JY27QA70001 显示“待取”“代管”，不显示“最早可转待处置”，有“转待处置 2027年4月6日”（与原型相同）；待取、代管单的转待处置一节注“代管起始日按 新口径（2027年3月1日起）：约定取回日后第 6 个养护日。”。

实际：
- 不显示三项（`checks` 中三项均为 false）：QA9LEG0001（上线前结算，3/5）、JY27QA10002（2/27 出园，3/2）、JY27QA40001（3/5 出园）、JY27QA30001（已续寄、链已结算，3/5）、JY27QAR0001（已续寄、链尾还没出园，3/5，出园日“—（已续寄）”）、JY27QA80001（作废续寄单后按续寄日结算，3/10）、JY27QA80002（已作废续寄单，3/10）、JY26QA60001（待处置后出园，3/5）、JY27QAR0003（本轮 3/5 刚出园）。手机 390 下 QA9LEG0001 同样不显示，无横向滚动。
- 进行中的单子：上面预期的日期、注与转待处置一节注逐项相同（JY27QAR0003 2/26 另有 LF-005 的新口径提前提示“代管从 2027年3月7日 起，最早 2027年4月6日 可转待处置”）；续寄单 JY27QAR0002（3/5，在养）显示“代管 2027年3月16日 起 · 第 6 个养护日”、最早可转 4/15；JY27QA50001（3/1，代管）“代管 2027年2月28日 起 · 第 6 个养护日”。
- 结论：达标。

证据：`evidence/R2-LF007-closed-legacy-QA9LEG0001-today-0305.png`/`.json`、`evidence/R2-LF007-closed-original-JY27QA10002-today-0302.png`/`.json`、`evidence/R2-LF007-closed-new-JY27QA40001-today-0305.png`/`.json`、`evidence/R2-LF007-closed-renewed-chain-settled-JY27QA30001-today-0305.png`/`.json`、`evidence/R2-LF078-renewed-tail-open-JY27QAR0001-today-0305.png`/`.json`、`evidence/R2-LF007-closed-renewal-voided-JY27QA80001-today-0310.png`/`.json`、`evidence/R2-LF007-voided-renewal-JY27QA80002-today-0310.png`/`.json`、`evidence/R2-LF007-closed-from-pending-JY26QA60001-today-0305.png`/`.json`、`evidence/R2-LF007-closed-just-checked-out-JY27QAR0003-today-0305.png`/`.json`、`evidence/R2-LF078-open-JY27QAR0003-today-0226.png`/`.json`、`evidence/R2-LF078-open-JY27QAR0003-today-0305.png`/`.json`、`evidence/R2-LF078-pause-shift-JY27QA50003-today-0312.png`/`.json`、`evidence/R2-LF078-pending-JY27QA70001-today-0410.png`/`.json`、`evidence/R2-LF078-renewal-open-JY27QAR0002-today-0305.png`/`.json`、`evidence/R2-LF078-custody-JY27QA50001-today-0301.png`/`.json`、`evidence/R2-M390-LF007-closed-legacy-QA9LEG0001-today-0305.png`、`evidence/R2-steps-reproduce.md`。

### LF-008 结算一节（还没出园） — 达标（第 2 轮重验）
考什么：规格 LF-008——还没出园的单子“结算”一节写“登记出园时按出园日适用的口径结算：出园日在 2027年3月1日（含）以后按新口径，之前按原口径。”；已续寄、链尾还没出园的原单写“整条续寄链在最后一张单出园时合并结算，口径按链尾的出园日判断。”。第 1 轮不达标点：已批准原型在还没出园单子的结算一节画了按钮“登记出园并预览结算”（`prototype/detail.js` 结算卡片），实现中没有。

预期：还没出园（在养、待取、代管、待处置，含续寄单）的单子，结算一节有上面的文字和“登记出园并预览结算”按钮，点它打开登记出园对话框，可照常预览并确认；已续寄的原单只有续寄链说明、没有按钮；已结束、已作废的单子没有按钮。按钮在前台账号下同样出现（登记出园前台可办）。JY27QAR0003 今天 3/5 出园：13 个养护日（2/21～3/5），代管 3/7 起故无加价，37 厘米按新口径大盆 13×15=195.0 元，标新口径“按出园日 2027年3月5日 判断”。

实际：
- 在养（JY27QAR0003 2/26、续寄单 JY27QAR0002 3/5）、待取（JY27QAR0003 3/5）、代管（JY27QA50001 3/1、JY27QA50003 3/12）、待处置（JY27QA70001 4/10）：结算一节文字与规格一致（纯文字，已申报 selfDecided 第 9 项），下方都有“登记出园并预览结算”按钮（前台、主管都有）。
- 已续寄、链尾没出园的 JY27QAR0001：只有“……整条续寄链在最后一张单出园时合并结算，口径按链尾的出园日判断。”，没有按钮。已结束、已作废的 9 张单都没有按钮。
- 前台在 JY27QAR0003（今天 3/5）点结算一节的“登记出园并预览结算”：打开“登记出园 · JY27QAR0003”对话框，出园日默认 2027-03-05，预览为新口径、195.0 元、37 厘米“大盆 ×1.5”、13 个原价养护日；点“确认出园”后提示“已登记出园……（按新口径（2027年3月1日起）计算）”，详情变为已结束、结算明细 195.0 元；接口返回 `status: closed`、`checkOut.date: 2027-03-05`、`settlement.rules.version: new`、`total: 195.0`，结果已保存。
- 手机 390：续寄单 JY27QAR0002 结算一节按钮完整可见、可点，无横向滚动。
- 结论：达标。

证据：`evidence/R2-LF078-open-JY27QAR0003-today-0226.png`/`.json`、`evidence/R2-LF078-open-JY27QAR0003-today-0305.png`/`.json`、`evidence/R2-LF078-custody-JY27QA50001-today-0301.png`/`.json`、`evidence/R2-LF078-pause-shift-JY27QA50003-today-0312.png`/`.json`、`evidence/R2-LF078-pending-JY27QA70001-today-0410.png`/`.json`、`evidence/R2-LF078-renewal-open-JY27QAR0002-today-0305.png`/`.json`、`evidence/R2-LF078-renewed-tail-open-JY27QAR0001-today-0305.png`/`.json`、`evidence/R2-LF008-JY27QAR0003-0305-settle-section-viewport.png`、`evidence/R2-LF008-JY27QAR0003-0305-dialog-from-section-button.png`、`evidence/R2-LF008-JY27QAR0003-0305-after-checkout.png`、`evidence/R2-LF008-JY27QAR0003-0305-checkout-via-section-button.json`、`evidence/R2-M390-LF078-renewal-open-JY27QAR0002-today-0305.png`、`evidence/R2-steps-reproduce.md`。

### LF-009 列表没有口径列或标记 — 达标
列（单号、苗圃、进园日、约定取回日、盆数、状态、说明、最近通知、查看）与标签页（全部、在养、待取、代管、待处置、已结束、已作废）与原型相同，没有口径列或标记；手机 390 宽无横向滚动，表格在自身容器内滚动，与原型同样处理。
证据：`evidence/AC4-list-tab-custody-today-2027-03-07.png`、`evidence/PROTO-list-0310.png`、`evidence/M390-list-today-0307.png`、`evidence/PROTO-list-0310-m390.png`。

## 桌面与手机宽度检查
桌面 1440：列表、详情（在养/待取/代管/待处置/已结束/已作废/续寄链）、新建页、登记出园与作废对话框都看过截图，页面无横向滚动（`scrollWidth = 1440`）。手机 390：顶部栏、列表、详情（在养、已结束）、新建页、登记出园对话框，`scrollWidth = 390`；盆栽、每盆小计、按日期明细等宽表在自身容器内横向滚动（`overflow-x: auto`），与原型窄屏一致，内容可读、按钮可点（`evidence/M390-*.png`、`evidence/PROTO-*-m390.png`）。
不该让当前用户看到的信息：前台看到的页面与接口返回中没有口令、令牌等内容；前台不能作废、不能转待处置（按钮禁用、接口 403）。

## 未申报的自定事项
无（第 2 轮新增的“登记出园并预览结算”按钮出自已批准原型，“待取/代管”只在进行中单子显示也与原型一致）。第 1 轮：无。实现中看到的结算成功提示带口径名、标注样式、新建页“约定取回日”说明按口径显示 N、计费说明加代管时点等，均在输入 `implementation.selfDecided` 中。

## 观察（不判定）
- 第 2 轮：已结束、已作废单子的详情接口仍返回 `dates`（按今天的口径算，如 QA9LEG0001 3/5 返回 `custodyFrom: 2027-02-16`，而它的结算按原口径 2/18 起代管），页面已不显示这几项；该字段不是不该让用户看到的信息，只记观察（`evidence/R2-LF007-closed-legacy-QA9LEG0001-today-0305.json`）。
- 第 2 轮新造的苗圃 `QAR` 单子留在测试环境（没有删除寄养单的公开接口）。
- 列表“待取第 n 天”按日历天数计（含暂停日），代管用“第 n 个养护日（暂停日不计）”，与现状一致。
- 测试数据留在测试环境（苗圃 `QA*`、旧单 `QA9LEG0001`）：系统没有删除寄养单的公开接口，无法经公开入口清理。

## 冒烟的挑选与确认
- `implementation.smokeUpdates` 为空，没有要确认的更新或去掉的用例。
- 没有挑选候选：本次端到端用例（`tests/e2e/rules.spec.mjs`，标题以“003 ”开头）的逐条标题不在核验可读的工作区内，无法写出能单独执行某一条主流程的确切命令；按标题前缀 `-g "003 "` 会一次跑 13 条，不是单条主路径。

## 汇总
| 结论 | 条目 |
| --- | --- |
| 达标 | 第 2 轮重验：LF-007、LF-008。沿用第 1 轮：AC1、AC2、AC3、AC4、AC5、AC7、AC8、AC9、AC-101、AC-102、AC-103、AC-104、AC-105、AC-106、AC-107、AC-108、LF-001～LF-006、LF-009 |
| 不达标 | 无 |
| 无法验证（测试缺口，沿用第 1 轮） | AC6（上线前因续寄单作废已结算的情形造不出；普通情形已验且符合） |

## 进度
- 本轮（第 2 轮）范围：LF-007、LF-008。
- 已验：LF-007、LF-008（均达标）。
- 剩余：无。
- 下一步：提交结果信封。
