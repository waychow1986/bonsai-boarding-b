# 测试报告：参展暂停、正式寄养单号、作废、转苗圃（002-v1）

- 步骤：第 9 步独立核验（verify）。第 1 轮全部条目都验；**第 2 轮（本轮）`recheck.basis: failed`，`items` 只有 AC8**，本轮只重验 AC8，其余条目沿用第 1 轮结论（下文保留第 1 轮记录）。
- 第 2 轮测试环境：候选提交 4d79bff8，库中保留第 1 轮的数据；本轮新建 PZ 单 JY26PZ0011～JY26PZ0017 做两条续寄链（其中 JY26PZ0011、JY26PZ0017 是脚本中断/误重跑留下的在养单，不参与判定，见 `evidence/AC8/r2/setup.log`）。
- 测试环境：`AIDH_SERVICE_WEB_URL`（web 服务，候选提交 587b7ffa），核验开始时库中没有寄养单。
- 身份：`e2e-frontdesk`（核验前台）、`e2e-supervisor`（核验主管）；“今天”用测试时钟（请求头 `X-Test-Clock-Token`/`X-Test-Now`，时刻为苗圃所在地当天 9 点）设定，页面操作的浏览器上下文同样带这两个请求头。
- 驱动：仓库外的临时 Playwright 脚本（Chromium），用完即弃；证据在 `evidence/` 下。
- 原型：已批准原型 `prototype/`，渲染后的截图在 `evidence/prototype/`，用于逐屏对照。

## 要判定的条目

| 编号 | 考什么 | 风险 |
| --- | --- | --- |
| AC1 | 登记参展暂停，详情显示起止、登记人（细化：登记日期、可早于/晚于今天） | 高（核心流程） |
| AC2 | 各种不受理情况与原因；恰好 14 天、同年第 2 次可保存（细化：撤销不计次、紧挨不算重叠、一次列全） | 高 |
| AC3 | 回园日前可改回园日期/撤销，改后仍守规矩；回园日过后不能改（细化 R2～R4） | 高 |
| AC4 | 出园预览与出园结算扣暂停日、暂停行单独标出、合计与手算一致；出园日与暂停冲突被拒 | 高（金额） |
| AC5 | 5 个养护日 3 个暂停时保底按 3 个计 | 高（金额） |
| AC6 | 状态不变、代管起始日推后 3月9日→3月13日、最早可转待处置日与条件按扣除后天数 | 高 |
| AC7 | 暂停与待取/代管/待处置重叠的日子不收费不加价，其余照加价 | 高（金额） |
| AC8 | 续寄链合并结算扣暂停、明细看出属于哪张单、保底按全链 | 高（金额） |
| AC9 | 自动给号：无单号输入框、格式与流水、换年换苗圃、续寄单自动给号、无法指定单号 | 高 |
| AC10 | 旧单单号不变、能按原单号查找打开 | 中 |
| AC11 | 主管作废（必填原因）、列表/筛选/计数、详情显示、号不重用、已结束无作废 | 高 |
| AC12 | 前台不能作废（页面与接口） | 高（权限） |
| AC13 | 已作废单不能再办任何操作 | 高 |
| AC14 | 转苗圃换号、原单号记录与停用、旧单只改苗圃（细化 R10、R11） | 高 |
| AC-101 | 作废续寄单：原单按续寄日结算（预览、保存、全链、保底） | 高（金额） |
| AC-102 | 暂停期间能记通知、转待处置、转苗圃，通知计入次数 | 中 |
| AC-103 | 续寄日与暂停冲突时不能续寄 | 中 |
| AC-104 | 已结束不能转苗圃；前台能在四种状态转苗圃 | 中 |
| AC-105 | 列表状态筛选取值不合要求时指明条件、不回显原值 | 中 |
| AC-106 | 作废原因不出现在服务日志中 | 高（隐私） |
| LF-001～LF-015 | 规格第 12 节观感检查点，对照已批准原型 | 中 |

## 逐条结论

数据准备与公共步骤：`evidence/setup/setup2.log`（经公开接口建单、登记暂停、续寄，带测试时钟）。盆栽统一为 盆 1 30 厘米 10 元/日、盆 2 45 厘米 8 元/日（大盆 ×1.5 = 12 元/日；代管/待处置 20、24 元/日）。

### AC1 登记参展暂停 —— 达标

- 预期：在养单 JY26PZ0001（进园 2026-02-01，约定取回 2026-04-30）今天 2026-02-10 前台登记 2026-02-15～2026-02-28，保存后暂停记录显示开始、回园日期、登记人“核验前台”、登记日期 2026年2月10日；日期可晚于今天（R1），也可补登已发生的（AC5 单在 2026-04-06 补登 04-02～04-04 成功）。待取、代管单同样能登记（JY26HQ0001 待取前登记、JY26PZ0004 在 5-19 在养登记、JY26PZ0004 代管中 6-20 登记见 AC7）。
- 实际：页面保存成功，提示“参展暂停已登记…”，记录显示“2026年2月15日至2月28日 未开始 / 2026 年第 1 次 · 共 14 天 / 开始日期 2026年2月15日 · 回园日期 2026年2月28日 / 核验前台 2026年2月10日 登记”；接口 `pauses[0].createdBy.name = 核验前台`、`createdOn = 2026-02-10`。
- 证据：`evidence/AC1-3/01-register-14days.png`、`evidence/AC1-3/steps-ac1-ac2.log`、`evidence/AC1-3/P1-after-register.json`、`evidence/setup/setup2.log`

### AC3 修改回园日期、撤销 —— 达标

- 预期（R2～R4）：回园日当天及之前前台、主管都能改回园日期或撤销；改后仍须守 AC2 规矩；回园日第二天起页面无操作、接口拒绝；改过的记录显示原回园日期、修改人、日期；撤销的保留并标“已撤销”及撤销人、日期，不计次数、恢复养护日；已结束单子的暂停不能改。
- 实际：
  - 今天 2026-02-10 把 3月1日至3月5日 改为 3月6日 → 保存；再改为 3月20日 → 不保存，“共 20 天…最多 14 天”；改为原值 → “新的回园日期与原来相同，没有改变”；把第 1 次改为 3月2日 → 同时列出“共 16 天”与“与已登记的暂停（2026年3月1日至3月6日）日期重叠”。
  - 撤销 3月1日至3月6日 → 记录保留，标“已撤销”，显示“核验前台 2026年2月10日 撤销，不计次数、不扣养护日”和改动痕迹“把回园日期从 3月5日 改为 3月6日”；随后同年再登记一次成功（已撤销不计次）。
  - 主管修改前台登记的暂停 → 保存，记录显示“核验主管 2026年2月10日 把回园日期从 1月2日 改为 1月3日”。
  - 回园日边界（JY26PZ0002，暂停 2月5日～2月8日）：2-08（回园日当天）前台改为 2-09 成功；2-09 仍有两个按钮；2-10 按钮为 0，显示“回园日期（2026年2月9日）已过，这次暂停不能再修改或撤销”；直接调用修改、撤销接口均 409 `PAUSE_LOCKED`。
  - 撤销后恢复养护日：JY26PZ0002 3月1日–3日 的暂停撤销前出园预览（3-05）养护日 24、合计 240.0，撤销后 27、270.0（预期 32−5=27，单盆 10 元 → 270.0）。
  - 已结束单（JY26HQ0001 出园后）暂停记录不再带修改、撤销按钮（见 AC4 截图）。
- 证据：`evidence/AC1-3/10-edit-ok.png`、`evidence/AC1-3/11-edit-reject-20days.png`、`evidence/AC1-3/11b-edit-same.png`、`evidence/AC1-3/12-edit-reject-overlap.png`、`evidence/AC1-3/13-cancel.png`、`evidence/AC1-3/15-supervisor-edit.png`、`evidence/AC1-3/16-returnday-edit-ok.png`、`evidence/AC1-3/17-returnday-buttons.png`、`evidence/AC1-3/18-dayafter-locked.png`、`evidence/AC1-3/steps-ac3.log`、`evidence/AC1-3/P1-after-edits.json`、`evidence/setup/setup2.log`、`evidence/AC4/after-checkout.png`

### AC4 含暂停的出园预览与出园结算 —— 达标

- 预期（手算）：JY26HQ0001 进园 2-01、约定取回 3-01、暂停 3-03～3-06、出园 3-20。养护日 2-02～3-20 共 47，扣暂停 4 → 43；在养 2-02～2-28 27 天，待取 3-01～3-12 12 天扣 4 → 8 天，代管 3-13～3-20 8 天加价。原价 35、加价 8：盆 1 35×10+8×20=510，盆 2 35×12+8×24=612，整单 1122.0；明细暂停行“2026年3月3日至3月6日 待取 0”。出园日 3-04、3-06（暂停期间含回园日）、3-02（早于暂停开始日）都不能预览、不能确认（R5）。
- 实际：3-04、3-06 提示“出园日落在参展暂停期间（2026年3月3日至3月6日），请先撤销这次暂停或修改回园日期”，3-02 提示“2026年3月3日起还有一次已登记的参展暂停，出园日不能早于它的开始日期…”，“确认出园”不可用；3-20 预览与出园后保存的结算一致：整单合计 1122.0 元，每盆 510/612，原价 35、加价 8，暂停行标“参展暂停期间 · 暂停 2026年3月3日至3月6日，不收养护费，不加价”，金额 0，合计下方“已扣参展暂停 4 天”；接口 `status=closed`、`checkOut.reason=checkout`、`settlement.total=1122.0`。
- 证据：`evidence/AC4/reject-2026-03-04.png`、`evidence/AC4/reject-2026-03-06.png`、`evidence/AC4/reject-2026-03-02.png`、`evidence/AC4/preview-2026-03-20.png`、`evidence/AC4/after-checkout.png`、`evidence/AC4/preview-api.json`、`evidence/AC4/after-checkout-api.json`、`evidence/AC4/steps.log`

### AC6 状态与天数 —— 达标

- 预期：JY26HQ0001 约定取回 3-01、暂停 3-03～3-06：3-01 起待取，暂停期间仍待取；代管起始日 3-13（原 3-09）；最早可转待处置日 = 第 31 个非暂停代管养护日 = 4-12（原 4-08）；4-11 为代管第 30 个养护日，不能转；4-12 第 31 个，天数条件满足。对照无暂停的 JY26HQ0002 仍为 3-09 / 4-08（R-1）。
- 实际：列表与详情在 3-01、3-04、3-12 显示待取，“3月13日起代管（因参展暂停顺延）”，3-04 另有“参展暂停中 · 3月6日回园”；详情基本信息“代管 2026年3月13日 起 / 原为 2026年3月9日，因参展暂停推后 4 天”“最早可转待处置 2026年4月12日 / 原为 2026年4月8日…”；3-13 变代管“代管第 1 个养护日（暂停日不计）”；4-11“第 30 个…还差 1 天，最早 2026年4月12日 可以转”，主管转待处置 422 只差天数一项；4-12“第 31 个代管养护日”，`transferCheck.allMet=true`，列表标“可转待处置”。JY26HQ0002 同日为 3-09/4-08、代管第 4/5/34/35 天。
- 证据：`evidence/AC6/list-2026-03-01.png`、`evidence/AC6/list-2026-03-04.png`、`evidence/AC6/list-2026-03-13.png`、`evidence/AC6/detail-2026-03-01.png`、`evidence/AC6/detail-2026-03-04.png`、`evidence/AC6/detail-2026-03-12.png`、`evidence/AC6/detail-2026-03-13.png`、`evidence/AC6/detail-2026-04-11.png`、`evidence/AC6/detail-2026-04-12.png`、`evidence/AC6/api-2026-04-11.json`、`evidence/AC6/api-2026-04-12.json`、`evidence/AC6/steps.log`

### AC5 保底 —— 达标

- 预期（手算）：JY26PZ0003 进园 4-01、出园 4-06，养护日 4-02～4-06 共 5 个，补登暂停 4-02～4-04 共 3 天 → 2 个养护日，不足 3 个按 3 个计，补足 1 个按原价与大盆倍率、不翻倍：盆 1 3×10=30，盆 2 3×12=36，整单 66.0。
- 实际：预览与保存的结算都是 66.0 元；明细“2026年4月2日至4月4日 在养 0 暂停 3 天 参展暂停期间”“4月5日至4月6日 在养 2 原价 20/24”“保底补足 全单扣掉暂停日后只有 2 个养护日，按 3 个计 1 原价（不翻倍）10/12”；接口 `minimum.applied=true, topUpDays=1`。
- 证据：`evidence/AC5/checkout-preview.png`、`evidence/AC5/checkout-after.png`、`evidence/AC5/after-checkout-api.json`、`evidence/AC5/steps.log`

### AC7 暂停与代管、待处置重叠 —— 达标

- 预期（手算）：JY26PZ0004（后转为 JY26PY0002）进园 5-01、约定取回 5-10，暂停 P1 5-20～5-25（代管期间）、P2 6-24～6-28（跨代管与待处置），6-25 转待处置，出园 6-30。养护日 60，扣暂停 11 → 49；在养 8 + 待取 8 = 原价 16；代管 5-18～6-24 共 38 天扣 7 = 31 天加价，待处置 6-25～6-30 共 6 天扣 4 = 2 天加价，合计加价 33。盆 1 16×10+33×20=820，盆 2 16×12+33×24=984，整单 1804.0。
- 实际：预览与保存都为 1804.0 元，每盆 原价 16 / 加价 33 / 820、984，“已扣参展暂停 11 天”；明细中 5-20～5-25 代管 0、6-24 代管 0、6-25～6-28 待处置 0 都标“参展暂停期间”，金额 0；P2 按状态分为两行并各注明“暂停 2026年6月24日至6月28日（部分）”；不在暂停期间的代管、待处置行标“加价 ×2”。
- 证据：`evidence/AC7/06-checkout-preview.png`、`evidence/AC7/06-checkout-after.png`、`evidence/AC7/after-checkout-api.json`、`evidence/AC7/steps.log`

### AC-102 暂停期间记通知、转待处置、转苗圃 —— 达标

- 预期（R6）：代管单在暂停期间能记录通知、被主管转为待处置、被转苗圃；暂停期间记的、约定取回日后的通知计入转待处置的通知次数。
- 实际：JY26PZ0004 在 5-22（P1 暂停中）前台记通知 5-22，通知标“暂停期间”；同日转苗圃 PZ→PY 成功，单号变为 JY26PY0002；6-25（P2 暂停中）转待处置区显示“有效通知 2 次”“5月12日与5月22日相隔 10 天”“今天是第 31 个代管养护日（…比不暂停时的 6月17日 推后 6 天）”，主管确认后变为“待处置”。
- 证据：`evidence/AC7/01-notice-during-pause.png`、`evidence/AC7/02-move-during-pause-dialog.png`、`evidence/AC7/02-move-during-pause-after.png`、`evidence/AC7/04-before-transfer.png`、`evidence/AC7/05-after-transfer.png`、`evidence/AC7/steps.log`

### AC8 续寄链合并结算 —— 达标（第 2 轮重验）

- 考什么：续寄链中任一张单登记过暂停时，从链尾出园的合并结算扣掉这些暂停日，明细看得出暂停属于哪张单，3 天保底按全链判断；另对照已批准原型详情页“续寄链”一节（每张有未撤销暂停的单写“暂停 N 次”，节下说明“整条链在最后一张单出园时合并结算，各单登记的参展暂停都扣掉。”，原型 `detail.js` 续寄链、`evidence/prototype/detail-2026112209.png`）。第 1 轮不达标的原因就是这一节缺这两处。
- 预期（手算，两盆：盆 1 30 厘米 10 元/日；盆 2 45 厘米 8 元/日，大盆 ×1.5 = 12 元/日；全程未到代管，没有加价）：
  - 链 A（保底）：JY26PZ0012 进园 10-01、约定取回 10-05、暂停 10-02～10-04，10-05 续寄为 JY26PZ0013（约定取回 10-10），续寄单暂停 10-06～10-07，10-08 链尾出园。原单养护日 10-02～10-05 共 4 扣 3 = 1；续寄单 10-06～10-08 共 3 扣 2 = 1；全链 2 个 < 3，按全链补足 1 个（原价、不翻倍）。整单 3×10 + 3×12 = **66.0 元**，已扣暂停 5 天。链节点：JY26PZ0012“暂停 1 次”、JY26PZ0013“暂停 1 次”。
  - 链 B（三段、含已撤销、含无暂停的单）：JY26PZ0014 进园 11-01、约定取回 11-03、暂停 11-02～11-03，11-04 续寄为 JY26PZ0015（约定取回 11-06），11-06 再续寄为 JY26PZ0016（约定取回 11-30）；JY26PZ0016 暂停 11-07～11-08、11-12～11-13，另一次 11-10～11-11 已撤销；11-15 链尾出园。养护日：第 1 段 11-02～11-04 共 3 扣 2 = 1；第 2 段 11-05～11-06 = 2；第 3 段 11-07～11-15 共 9 扣 4 = 5（已撤销的 11-10～11-11 照计）；全链 8 ≥ 3，不补足。整单 8×10 + 8×12 = **176.0 元**，已扣暂停 6 天。链节点：JY26PZ0014“暂停 1 次”，JY26PZ0015 不写暂停，JY26PZ0016“暂停 2 次”（已撤销不计）。
- 实际：
  - 链 A：前台页面上“登记出园”，出园日 2026-10-08，预览与确认后的结算明细都为 66.0 元、“已扣参展暂停 5 天”，每盆原价养护日 3、金额 30/36；分段“原单 JY26PZ0012 … 1 个养护日；本单参展暂停 2026年10月2日至10月4日”“续寄单 JY26PZ0013 … 1 个养护日；本单参展暂停 2026年10月6日至10月7日”，暂停行标“参展暂停期间”、金额 0；“保底补足 全链扣掉暂停日后只有 2 个养护日，按 3 个计 1 原价（不翻倍） 10 12”；接口 `status=closed`、`total=66.0`、`merged=true`、`minimum.topUpDays=1`。
  - 链 B：预览与确认后都是 176.0 元、“已扣参展暂停 6 天”，每盆原价养护日 8、金额 80/96，“共 3 段”；第 1 段暂停按状态分为 11-02（在养）、11-03（待取）两行，各注“暂停 2026年11月2日至11月3日（部分）”；第 2 段没有暂停；第 3 段写“本单参展暂停 2026年11月7日至11月8日、2026年11月12日至11月13日”，11-09～11-11 养护日 3（已撤销的暂停照计）；没有保底行；接口 `total=176.0`、`minimum.applied=false`。
  - 续寄链一节（1440）：出园前后、在链上各张单的详情页都显示同样的链：链 A“JY26PZ0012 已结束 2026年10月1日 进园，2026年10月5日 续寄，暂停 1 次 → JY26PZ0013 … 2026年10月8日 出园，暂停 1 次”；链 B“JY26PZ0014 … 续寄，暂停 1 次 → JY26PZ0015 2026年11月4日 进园，2026年11月6日 续寄 → JY26PZ0016 … 暂停 2 次”；节下说明“续寄单以续寄日为进园日，按自己的约定取回日重新判断状态；整条链在最后一张单出园时合并结算，各单登记的参展暂停都扣掉。”接口 `chain[].pauseCount` 为 1/1 和 1/0/2。与原型一致。
  - 390 宽：续寄链各节点纵向排列，“暂停 1 次”“暂停 2 次”与说明都完整可见，页面 `scrollWidth = 390`。
- 证据：`evidence/AC8/r2/setup.log`、`evidence/AC8/r2/ui-steps-part1.log`、`evidence/AC8/r2/ui-steps.log`、`evidence/AC8/r2/A-chain-before-checkout.png`、`evidence/AC8/r2/A-chain-before-checkout.txt`、`evidence/AC8/r2/A-checkout-preview.png`、`evidence/AC8/r2/A-checkout-after.png`、`evidence/AC8/r2/A-chain-JY26PZ0012-after.png`、`evidence/AC8/r2/A-chain-JY26PZ0013-after.png`、`evidence/AC8/r2/JY26PZ0013-after-checkout-api.json`、`evidence/AC8/r2/B-chain-before-checkout.png`、`evidence/AC8/r2/B-chain-before-checkout-page.png`、`evidence/AC8/r2/B-checkout-preview.png`、`evidence/AC8/r2/B-checkout-after.png`、`evidence/AC8/r2/B-chain-JY26PZ0014-after.png`、`evidence/AC8/r2/B-chain-JY26PZ0015-after.png`、`evidence/AC8/r2/B-chain-JY26PZ0016-after.png`、`evidence/AC8/r2/B-chain-JY26PZ0016-390.png`、`evidence/AC8/r2/JY26PZ0016-after-checkout-api.json`、`evidence/prototype/detail-2026112209.png`
- 第 1 轮记录（不达标，续寄链一节缺“暂停 N 次”与说明）的证据仍在 `evidence/AC8/` 下。

### AC-103 续寄日与暂停冲突 —— 达标

- 预期（R5）：JY26PZ0010 约定取回 9-03、暂停 9-05～9-08，今天 9-10：续寄日 9-06、9-08（暂停期间含回园日）与 9-04（早于暂停开始日）都不能续寄，提示先撤销暂停或修改回园日期。
- 实际：三种续寄日都没有保存，对话框分别提示“续寄日落在参展暂停期间（2026年9月5日至9月8日），请先撤销这次暂停或修改回园日期”和“2026年9月5日起还有一次已登记的参展暂停，续寄日不能早于它的开始日期；盆栽不再回园的，请先撤销这次暂停”；接口 400 `field: renewDate`；单子仍为待取、没有续寄记录。
- 证据：`evidence/AC-103/renew-2026-09-06-dialog.png`、`evidence/AC-103/renew-2026-09-06-after.png`、`evidence/AC-103/renew-2026-09-04-after.png`、`evidence/AC-103/steps.log`

### AC9 自动给号 —— 达标

- 预期：新建页没有可填写的单号框，显示随苗圃、下单日期变化的前缀；库中原本没有正式单号，HQ 2026 首张 JY26HQ0001、第二张 0002；下单日期 2027 的 HQ 单 JY27HQ0001；QS 2026 首张 JY26QS0001；接口带 `id` 不起作用；与旧单手填单号相同的号跳过（A-2、意图假设 7）；续寄单自动给号，年份取续寄日；没有修改单号的入口。
- 实际：
  - 页面：新建页无“单号”文本框（`getByRole('textbox',{name:'单号'})` 为 0），“单号（自动生成）”显示“JY26HQ····”“JY27HQ····”“JY26QS····”及“保存后自动生成，不能手改”；四次保存后提示依次为 JY26HQ0001、JY26HQ0002、JY27HQ0001、JY26QS0001。
  - 接口：带 `id: JY26HQ9999` 得 JY26HQ0003，带 `id: MYOWN-1` 得 JY26HQ0004；对单子 PATCH/PUT/POST 均 405，单号不变。经测试环境专用入口造旧单 JY26HQ0005 后，新建 HQ 2026 单得 JY26HQ0006（跳过撞号）。
  - 续寄：JY26PZ0005 续寄对话框无“续寄单号”文本框，显示“JY26PZ····”，得 JY26PZ0009；旧单 2026112003（下单 2026-11-20）2027-01-03 续寄，对话框前缀 JY27HQ····，得 JY27HQ0002；续寄接口带 `newId: MY-RENEW-1` 得 JY26QS0005。
  - 测试环境专用的旧单造数入口不属于产品接口（编码计划 7.3），不作为反例；它在正式环境不存在由开发者测试证明（计划 8.4）。
- 证据：`evidence/AC9/01-HQ-2026-first-form.png`、`evidence/AC9/01-HQ-2026-first-saved.png`、`evidence/AC9/02-HQ-2026-second-saved.png`、`evidence/AC9/03-HQ-2027-form.png`、`evidence/AC9/03-HQ-2027-saved.png`、`evidence/AC9/04-QS-2026-saved.png`、`evidence/AC9/steps.log`、`evidence/AC9/legacy-collision.log`、`evidence/AC9/05-legacy-renew-2027-dialog.png`、`evidence/AC9/renewal-cross-year.log`、`evidence/AC8/01-renew-dialog.png`

### AC10 旧单不变 —— 达标

- 预期：上线前的单子单号保持原样，按原单号查找能找到并打开。测试环境中没有真正的上线前数据，用编码计划 7.3 的测试环境专用入口造旧单（2026112003、2025120501、A-0007、JY26HQ0005）。“迁移不改动真实旧数据”公开入口验证不了，见下文测试缺口说明。
- 实际：三张旧单按单号查找各得 1 行，单号原样；打开详情一级标题为原单号，基本信息单号旁标“旧单号”；接口 `formalId=false`。
- 证据：`evidence/AC10/search-2026112003.png`、`evidence/AC10/detail-2026112003.png`、`evidence/AC10/search-A-0007.png`、`evidence/AC10/detail-A-0007.png`、`evidence/AC10/detail-2025120501.png`、`evidence/AC10/steps.log`
- 说明：迁移对真实旧数据不做改动（D-3）由开发者 `db.test.mjs` 证明（计划 8.4），本条按公开入口可验的部分判达标。

### AC14 转苗圃 —— 达标

- 预期：JY26HQ0002（下单 2026-02-01，QS 2026 已用 0001）转 QS → JY26QS0002；列表、详情苗圃为 QS，详情显示原单号 JY26HQ0002；之后新建 HQ 2026 不得得到 0002；转入苗圃只能从已有苗圃选、不含当前苗圃、不填原因；再转回 HQ 给新号（不恢复 0002）并按先后记下全部原单号；按原单号查找、打开都指向这张单；旧单转苗圃单号不变、只改苗圃；转前后进园日、约定取回日、盆栽不变。
- 实际：前台转苗圃对话框下拉为“PY、PZ、QS”（无 HQ），选 QS 后显示“转后单号：JY26QS0002…原单号 JY26HQ0002 停用”，确认后跳到 /orders/JY26QS0002，提示新单号；详情“苗圃 QS / 原苗圃 HQ”“原单号 JY26HQ0002”，转苗圃记录“2026年4月20日 · HQ → QS · JY26HQ0002 → JY26QS0002 · 核验前台”；之后新建 QS 得 JY26QS0003、新建 HQ 得 JY26HQ0007；按 JY26HQ0002 查找得 JY26QS0002 行，标“原单号 JY26HQ0002”“按原单号找到”、苗圃“QS 转入”；打开 /orders/JY26HQ0002 提示“JY26HQ0002 是转苗圃前的原单号，已停用；现在的单号是 JY26QS0002。”；再转回 HQ 得 JY26HQ0008，`formerIds=[JY26HQ0002, JY26QS0002]`，两条转苗圃记录；进园日、约定取回日、盆栽与转前相同。旧单 2025120501 转 QS：对话框写“这是上线前的旧单，单号不变”，转后单号仍 2025120501、苗圃 QS，记录 `idChanged=false`，列表苗圃“QS 转入”。
- 证据：`evidence/AC14/01-move-HQ0002-to-QS-dialog.png`、`evidence/AC14/01-move-HQ0002-to-QS-after.png`、`evidence/AC14/02-search-former.png`、`evidence/AC14/03-open-by-former.png`、`evidence/AC14/04-move-back-to-HQ-dialog.png`、`evidence/AC14/05-detail-after-two-moves.png`、`evidence/AC14/06-list-QS.png`、`evidence/AC14/07-legacy-move-dialog.png`、`evidence/AC14/08-legacy-list.png`、`evidence/AC14/after-two-moves-api.json`、`evidence/AC14/steps.log`

### AC-104 转苗圃的状态限制 —— 达标

- 预期：已结束单没有转苗圃操作，直接提交被拒、苗圃单号不变；前台能对在养、待取、代管、待处置单转苗圃。
- 实际：已结束 JY26HQ0001 无“转苗圃”按钮；直接提交 409“该单已结束，不能转苗圃”，单号、苗圃不变。前台转苗圃成功：在养（旧单 2025120501，4-20）、待取（JY26HQ0003→JY26QS0004，3-05）、代管（JY26HQ0002→JY26QS0002，4-20）、待处置（JY26HQ0004→JY26PY0003，4-09，页面操作）。
- 证据：`evidence/AC-104/01-closed-no-move.png`、`evidence/AC-104/02-frontdesk-move-pending-dialog.png`、`evidence/AC-104/02-frontdesk-move-pending-after.png`、`evidence/AC-104/steps.log`、`evidence/AC14/steps.log`

### AC2 不受理的情况 —— 达标

- 预期：以下都不保存并说明原因：待处置（并注明只受理在养、待取、代管）、已结束、已作废；超过 14 天；同年已 2 次；开始日早于进园日；回园日不晚于开始日；与已有暂停重叠。恰好 14 天、同年第 2 次能保存。细化：已撤销不计次、首尾紧挨不算重叠、多个原因一次列全、跨年按开始日所在年份计。
- 实际（页面，JY26PZ0001，今天 2026-02-10）：
  - 2-15～2-28（14 天）保存成功；3-10～3-24 → “从开始日到回园日共 15 天（首尾两天都算），单次暂停最多 14 天”。
  - 1-25～1-25 → 一次列出“开始日期不能早于进园日（2026年2月1日）”“回园日期必须晚于开始日期”，两个日期框标红；3-12～3-10 → “回园日期必须晚于开始日期”。
  - 2-20～3-02 → “与已登记的暂停（2026年2月15日至2月28日）日期重叠”；3-01～3-05（紧挨上一次）保存成功，记为“2026 年第 2 次”。
  - 12-30～2027-01-02 → “这张单 2026 年已暂停 2 次（2026年2月15日至2月28日；2026年3月1日至3月5日），同一自然年最多 2 次，按开始日期所在年份计”；撤销第 2 次后同样的申请保存成功（AC3）；之后再登记 2027-01-10～01-12 保存成功、记“2027 年第 1 次”。
  - 状态：待处置 JY26PY0002 节内写“该单当前状态是“待处置”，不能登记参展暂停（只受理在养、待取、代管的单子）。”，接口 409 同文；已结束 JY26HQ0001 按钮不可用并写“该单已结束，不能登记参展暂停。”，接口 409；已作废 JY26HQ0007 按钮不可用（disabled）并写“该单已作废，不能登记参展暂停。”，接口 409。
  - 每次不受理后暂停记录不变（`P1-after-register.json`）。
- 证据：`evidence/AC1-3/01-register-14days.png`、`evidence/AC1-3/02-reject-15days.png`、`evidence/AC1-3/03-reject-multi.png`、`evidence/AC1-3/03b-reject-end-before-start.png`、`evidence/AC1-3/04-reject-overlap.png`、`evidence/AC1-3/05-register-adjacent-2nd.png`、`evidence/AC1-3/06-reject-3rd-same-year.png`、`evidence/AC1-3/14-register-after-cancel.png`、`evidence/AC1-3/steps-ac1-ac2.log`、`evidence/AC1-3/P1-after-register.json`、`evidence/setup/setup2.log`、`evidence/AC7/05-after-transfer.png`、`evidence/AC7/pending-register-api.json`、`evidence/AC4/after-checkout.png`、`evidence/AC11/05-after-void.png`、`evidence/AC2/state-rejections.log`

### AC11 主管作废 —— 达标

- 预期：主管作废在养/待取/代管/待处置单，原因必填（空白不能确认、超过 200 字不保存）；作废后列表“全部”与按单号查找能找到、状态“已作废”；“已作废”标签能筛出；其他标签不计入；详情显示作废日期、原因、操作人；同苗圃同年下一张新单流水号不重用；已出园、已续寄单没有作废操作。
- 实际：
  - 主管在 2026-04-21 打开在养单 JY26HQ0007，对话框写明“作废后不能恢复…”，原因为空或只有空格时点“确认作废”只出现“请填写作废原因”，不保存；201 字时显示“201 / 200”并提示“作废原因最多 200 字，现在 201 字”，单子仍为在养；填原因后作废成功。
  - 详情顶部深色横幅“已作废　2026年4月21日由主管 核验主管 作废 / 原因：客户下错单QA核验原因甲乙丙”，结算区“已作废的单子不结算”，没有可用操作按钮；接口 `void={date:2026-04-21, reason, by:核验主管}`。
  - 列表“全部”中该行状态“已作废”、说明“4月21日由核验主管作废”；点“已作废 1”标签只列出这张；`status=boarding/awaiting_pickup/custody/pending_disposal/closed&q=JY26HQ0007` 结果都为 0；`statusCounts` 全部 26 = 在养 9 + 待取 0 + 代管 6 + 待处置 1 + 已结束 9 + 已作废 1；按单号查找能找到。
  - 作废后新建 HQ 2026 单得 JY26HQ0009（已用最大为 0008，0007 不重用）。
  - 待取（A-0007）、代管（JY26HQ0008）、待处置（JY26PY0003）单主管作废都成功。
  - 已出园 JY26HQ0001、已续寄 JY26PZ0005 没有“作废”按钮，直接提交 409“该单已结束，不能作废”；重复作废 409“该单已作废，不能作废”。
- 证据：`evidence/AC11/01-before-void-supervisor.png`、`evidence/AC11/02-blank-reason.png`、`evidence/AC11/03-201-chars.png`、`evidence/AC11/04-void-dialog-filled.png`、`evidence/AC11/05-after-void.png`、`evidence/AC11/06-list-all.png`、`evidence/AC11/07-list-voided-tab.png`、`evidence/AC11/08-search-voided.png`、`evidence/AC11/09-no-void-JY26HQ0001.png`、`evidence/AC11/09-no-void-JY26PZ0005.png`、`evidence/AC11/after-void-api.json`、`evidence/AC11/list-counts.json`、`evidence/AC11/steps.log`

### AC12 前台不能作废 —— 达标

- 预期：前台详情页作废不可用并注明“只有主管能作废”；前台直接调用作废被拒、提示只有主管能作废、单子不变。
- 实际：前台打开待取单 JY26QS0004，“作废”按钮存在但 disabled，下方写“只有主管能作废”；`POST /void` 403 `FORBIDDEN_ROLE`“只有主管能作废”，`GET /void-preview` 同样 403；之后单子仍为待取、`void=null`。
- 证据：`evidence/AC12/01-frontdesk-detail.png`、`evidence/AC12/steps.log`

### AC13 已作废单不能再办 —— 达标

- 预期：已作废单不能记通知、登记/修改/撤销暂停、出园（含预览）、续寄、转苗圃、转待处置，不能恢复；提示“该单已作废”。
- 实际：主管对 JY26HQ0007 依次调用 12 个操作接口，全部 409，消息为“该单已作废，不能记录通知/登记参展暂停/修改参展暂停/撤销参展暂停/登记出园/续寄/转苗圃/转待处置/作废”；尝试 `restore`、`unvoid` 404，`DELETE /void` 405；之后仍为已作废，暂停 `editable=false`，通知 0 条。页面上唯一的按钮“＋ 登记参展暂停”为 disabled，并写明“该单已作废，不能登记参展暂停。”“寄养单已作废，不能再记录通知。”
- 证据：`evidence/AC13/api-attempts.json`、`evidence/AC13/detail-voided.png`、`evidence/AC13/steps.log`

### AC-101 作废续寄单时原单按续寄日结算 —— 达标

- 预期（手算）：链 JY26PZ0006（进园 8-01、约定取回 8-03、暂停 8-02～8-03，8-04 续寄）→ JY26PZ0007（8-05 续寄）→ JY26PZ0008。主管 8-06 作废 JY26PZ0008：原单 JY26PZ0007 按续寄日 8-05 结算，全链养护日 0006 段 3 扣 2 = 1、0007 段 1，共 2，按全链补足 1：整单 3×10+3×12 = 66.0；出园日 8-05、办理人核验主管；作废的续寄单不结算。
- 实际：作废对话框在原因上方显示“原单 JY26PZ0007 的结算预览 66.0 元…已扣参展暂停 2 天”，两段明细（各写本单暂停）与“全链扣掉暂停日后只有 2 个养护日，按 3 个计”；作废后原单详情“出园日 2026年8月5日 / 续寄单作废，按续寄日出园结算”“由核验主管在作废续寄单时办理”，结算明细 66.0 元，与预览一致；接口 `checkOut={date:2026-08-05, by:核验主管, reason:renewal_voided}`；JY26PZ0008 结算区“已作废的单子不结算…请到原单查看”，`settlement=null`；JY26PZ0006 `settledAt=JY26PZ0007`。
- 证据：`evidence/AC-101/01-void-dialog-preview.png`、`evidence/AC-101/01b-void-dialog-element.png`、`evidence/AC-101/02-after-void-renewal.png`、`evidence/AC-101/03-original-detail.png`、`evidence/AC-101/04-list.png`、`evidence/AC-101/void-preview-api.json`、`evidence/AC-101/original-after-api.json`、`evidence/AC-101/steps.log`

### AC-105 列表状态筛选取值不合要求 —— 达标

- 预期：不认识的状态取值、空值（以及出现多次）时不显示列表，指明哪个条件、什么原因，不显示原值。
- 实际：接口 `status=bogus-VALUE`、`status=`、`status=VOIDED` → 400 `param: status`“必须是 all、…、voided 之一”；`status` 出现两次 → 400“只能出现一次”；未识别参数 `stat` → 400“不认识的参数”；均不回显原值。页面 `/orders?status=bogus-VALUE` 与 `/orders?status=` 不显示表格，显示“筛选条件不合要求：status（必须是 …之一）。”和“清除筛选，查看全部寄养单”，页面不含 bogus-VALUE。`status=voided` 200，共 5 张。
- 证据：`evidence/AC-105/page-bogus.png`、`evidence/AC-105/page-empty.png`、`evidence/AC-105/steps.log`

### AC-106 作废原因不出现在服务日志中 —— 达标

- 预期：作废原因不进服务日志。
- 实际：平台读取的 web 服务日志（`status.json` 为 ok，读取时刻 06:01:07 UTC 晚于本核验最后一次作废 06:00:52）中，作废路由只记方法、路由名、状态码与耗时；本核验用过的 6 种作废原因原文、201 字的长原因、`reason` 字样均 0 次出现（单号、姓名、苗圃也未出现）。
- 证据：`evidence/AC-106/log-check.txt`
- 说明：规格写“需要读代码证明”；本条按测试环境可见的服务日志判定，未覆盖的代码路径（例如出错时）仍由开发者测试证明。

### 观感检查点（规格第 12 节）

对照方法：已批准原型在 1440 宽渲染的截图（`evidence/prototype/`）与测试环境同类页面逐屏比较；原型中的“原型演示”栏、R 标记不计。输入 `implementation` 中已申报的三处偏离（暂停行说明去掉“开始当天和回园当天都不计”、列表转入旧单不另写一行、详情页不显示“登记人”）有理由，不作为不达标依据。

| 编号 | 结论 | 看到的 | 证据 |
| --- | --- | --- | --- |
| LF-001 | 达标 | 新建页“单号”为只读区，显示“JY26HQ····”并随苗圃、下单日期变为 JY27HQ····、JY26QS····，写“保存后自动生成，不能手改”；没有单号输入框 | `evidence/AC9/01-HQ-2026-first-form.png`、`evidence/AC9/03-HQ-2027-form.png`、`evidence/prototype/new.png` |
| LF-002 | 达标 | 保存后回列表，顶部提示“寄养单已保存，系统给的单号是 JY26HQ0001，状态为“在养”…” | `evidence/AC9/01-HQ-2026-first-saved.png` |
| LF-003 | 达标 | “已结束”之后有“已作废 n”标签；作废行状态“已作废”，说明“4月21日由核验主管作废” | `evidence/AC11/06-list-all.png`、`evidence/AC11/07-list-voided-tab.png`、`evidence/prototype/list.png` |
| LF-004 | 达标 | 单号下方“原单号 JY26HQ0002”，苗圃栏“QS 转入”，行内“按原单号找到” | `evidence/AC14/02-search-former.png`、`evidence/prototype/list-q-former.png` |
| LF-005 | 达标 | 3-04 列表说明栏与详情标题旁“参展暂停中 · 3月6日回园” | `evidence/AC6/list-2026-03-04.png`、`evidence/AC6/detail-2026-03-04.png` |
| LF-006 | 达标 | “参展暂停”一节右上“＋ 登记参展暂停”；已结束/待处置/已作废时按钮不可用并在节内黄框写原因；记录列表中已撤销的灰底删除线并标“已撤销”；可改的带“修改回园日期”“撤销暂停” | `evidence/AC1-3/15-supervisor-edit.png`、`evidence/AC4/after-checkout.png`、`evidence/prototype/detail-HQ0004.png` |
| LF-007 | 达标 | 对话框两个日期框，填好后显示“共 15 天（首尾都算）”；不受理时上方红框列出全部原因，有问题的日期框标红 | `evidence/AC1-3/02-reject-15days.png`、`evidence/AC1-3/03-reject-multi.png`、`evidence/prototype/dlg-pause.png` |
| LF-008 | 达标 | 已作废详情顶部深色横幅“已作废 2026年4月21日由主管 核验主管 作废 / 原因：…” | `evidence/AC11/05-after-void.png`、`evidence/prototype/detail-HQ0005-void.png` |
| LF-009 | 达标 | 标题右侧按钮依次为 转苗圃、作废、续寄、登记出园（按可办显示）；前台“作废”置灰，下方“只有主管能作废” | `evidence/AC6/detail-2026-03-04.png`、`evidence/AC12/01-frontdesk-detail.png` |
| LF-010 | 达标 | 代管、最早可转待处置下方“原为 2026年3月9日，因参展暂停推后 4 天”等；旧单单号旁“旧单号”；转过苗圃的显示“原苗圃 HQ”与“原单号 …” | `evidence/AC6/detail-2026-03-01.png`、`evidence/AC10/detail-2026112003.png`、`evidence/AC14/05-detail-after-two-moves.png` |
| LF-011 | 达标 | 暂停行标“参展暂停期间”和起止日期，养护日与各盆为 0；合计下方“已扣参展暂停 N 天”；续寄链分段段标题写“本单参展暂停 …” | `evidence/AC4/after-checkout.png`、`evidence/AC8/03-checkout-preview.png`、`evidence/AC-101/03-original-detail.png` |
| LF-012 | 达标 | 作废对话框醒目写“作废后不能恢复”，多行文本框“作废原因（必填）”；作废续寄单时原因上方先显示原单按续寄日的结算预览 | `evidence/AC11/04-void-dialog-filled.png`、`evidence/AC-101/01-void-dialog-preview.png`、`evidence/prototype/dlg-void-renewal.png` |
| LF-013 | 达标 | 转苗圃对话框“转入苗圃”下拉，选后显示“转后单号：JY26QS0002…”；旧单写“单号不变（仍为 2025120501）” | `evidence/AC14/01-move-HQ0002-to-QS-dialog.png`、`evidence/AC14/07-legacy-move-dialog.png`、`evidence/prototype/dlg-move.png` |
| LF-014 | 达标 | 续寄对话框“续寄单号”为只读区，显示随续寄日变化的“JY26PZ····”“JY27HQ····”和“保存后自动生成…” | `evidence/AC8/01-renew-dialog.png`、`evidence/AC9/05-legacy-renew-2027-dialog.png`、`evidence/prototype/dlg-renew.png` |
| LF-015 | 达标 | 详情“转苗圃记录”逐条“2026年4月20日 · HQ → QS · JY26HQ0002 → JY26QS0002 · 核验前台”；旧单记录写单号不变 | `evidence/AC14/05-detail-after-two-moves.png`、`evidence/AC14/07-legacy-move-after.png` |

### 手机竖屏（390）检查

列表（含已作废筛选、原单号查找）、新建、详情（暂停中、多条暂停、已作废、转过苗圃、续寄链结算）、登记暂停/作废/转苗圃/续寄/出园对话框都看过：页面没有横向滚动（`scrollWidth = 390`），按钮可点；高于屏幕的出园对话框滚动后“确认出园”可点。证据：`evidence/mobile-390/` 下各图与 `evidence/mobile-390/steps.log`。

## 未申报的自定事项

无。看到的偏离原型之处都已在输入 `implementation` 的自定事项中申报。第 2 轮：续寄链“暂停 N 次”与节下说明已按原型补上，并在自定事项（续寄链 `pauseCount`）中申报。

## 观察（不判不达标）

- 390 宽度下列表隐藏了苗圃、进园日、盆数、最近通知等列，“转入”标记因此在手机上看不到；原型没有画窄屏样子，规格也没有窄屏要求，记为观察。
- 390 宽度下详情页“盆栽”表、出园对话框中的每盆小计与按日期明细表在卡片内横向滚动，内容可滚动查看。
- 同一张单 HQ→QS→HQ 转回原苗圃后，详情基本信息显示“苗圃 HQ / 原苗圃 HQ”（原苗圃指最初的苗圃），转苗圃记录中两次转入转出都在。
- 新建页“单号”只读区为半栏宽、原型为整栏宽；作废说明、对话框等文字与原型有不改变意思的用词差异。
- （第 2 轮）续寄链节下说明在原型那句之前还保留了“续寄单以续寄日为进园日，按自己的约定取回日重新判断状态；”，原型只有后一句；自定事项写明“节下说明末尾为……”，属不改变意思的多出说明，记为观察。
- （第 2 轮）出园对话框按元素截图时只截到视口高度（`B-checkout-preview.png` 下半部是背后页面），完整预览文字见 `ui-steps.log`，确认后的完整明细见 `B-checkout-after.png`；第 1 轮已确认对话框可滚动。
- 已作废单的暂停记录在暂停日期内仍显示状态“暂停中”（`evidence/mobile-390/detail-voided.png`），标题旁没有暂停标记，记录仍不可改。

## 测试缺口说明

- AC10 中“迁移不改动真实旧数据”、AC9 中“正式环境没有旧单造数入口”、FR-036 并发不重号、9999 用完：测试环境无法观察，由开发者测试证明（编码计划 8.4）；对应条目按公开入口可验的部分判定。

## 冒烟的挑选与确认

- 候选（本次端到端用例中单独运行用时短的主路径）：`002 AC-9`（新建自动给号）`npx playwright test -c tests/e2e/playwright.config.mjs -g "002 AC-9"`；`002 AC-4`（含暂停的出园结算）`npx playwright test -c tests/e2e/playwright.config.mjs -g "002 AC-4"`。用例名按编码计划 7.6 的命名，核验工作区没有测试目录，未在本地运行。
- 确认更新 SMK-001：本次需求确实把续寄单号改为系统自动给号（意图 AC9“续寄单同样自动给号”），该用例的前置条件随之改变；第 2 轮输入给出的命令为 `npx playwright test -c tests/e2e/playwright.config.mjs -g "AC14"`，按此确认。

## 汇总

- 第 2 轮：只重验 AC8，达标（计算、分段、全链保底正确，续寄链一节已有“暂停 N 次”与原型说明）。
- 合计（第 1 轮沿用 + 第 2 轮）：验收标准 20 条全部达标。
- 观感检查点 15 条：全部达标。
- 未申报的自定事项：无。

## 进度

- 第 1 轮已验：AC1～AC14、AC-101～AC-106、LF-001～LF-015，手机 390 检查，原型逐屏对照
- 第 2 轮（recheck items = AC8）：AC8 已验，达标
- 剩余：无
- 下一步：提交结果信封（`results` 只写 AC8）
