# 测试报告：月度对账（财务和苗圃主管）与几张单一起结账（005-v1）

- 步骤：第 9 步独立核验，第 1 轮（`recheck.round = 1`，全量核验，`verificationScope: full`）
- 测试环境：`AIDH_SERVICE_WEB_URL`（候选提交 4805f4bd，镜像 `web@sha256:a3e8dd7d…`），核验时间 2026-12-29 22:00～22:15（苗圃所在地 Asia/Shanghai），“今天”按真实时钟为 2026-12-29，没有使用测试时钟改“今天”。
- 身份：前台 `e2e-frontdesk`、没设所属苗圃的主管 `e2e-supervisor`、所属苗圃 `E2ESUP` 的主管 `e2e-nursery-supervisor`、财务 `e2e-finance`（口令取自注入的测试身份机密，未写入任何证据文件）。
- 操作方式：Playwright 驱动 Chromium（桌面 1440×900，手机竖屏 390×844）亲手操作页面并截图；纯数据规则与越权请求经公开接口验证，接口返回存为证据。临时脚本放在仓库外，用完即弃。没有读应用源代码。
- 依据：意图（第 2 版）AC1～AC13；规格 `spec.md` 第 8 节细化与 AC-101～AC-110；第 10 节观感检查点 LF-001～LF-018；人的决定 GR-62783d14521945108ee2b7d9c21670d5:1（原型待定规则 R1～R17）；已批准原型 `prototype/`。

## 进度

| 项 | 内容 |
| --- | --- |
| 已验 | AC1～AC13、AC-101～AC-110、LF-001～LF-018，全部 41 条 |
| 剩余 | 无 |
| 下一步 | 无（本轮完成，提交结果信封） |

## 要判定的条目

意图验收标准 AC1～AC13（各含规格 8.1 节的细化）；规格新增验收标准 AC-101～AC-110；观感检查点 LF-001～LF-018。

风险分级：AC1～AC9、AC13、AC-106、AC-107（金额、计算、核心流程、重复提交）为高风险；AC10～AC12、AC-103、AC-104、AC-108、AC-110（权限、不该看到的信息、输入校验）为高风险；AC-101、AC-102、AC-105、AC-109 与 LF 各条为中风险。全部逐条亲手验证，没有抽查。

## 造数（经公开接口，`evidence/D00-build-data-log.json`）

系统开始核验时没有任何寄养单（先截了“系统里还没有寄养单”的样子：`evidence/S00-finance-statement-empty-system.png`）。用主管与前台账号经公开接口造了以下数据（苗圃 QV、QW 为本次核验专用代码）：

| 单号 | 造法 | 用途 |
| --- | --- | --- |
| JY26QV0001 | 30 cm、2.31 元/日，11-01 进园，11-04 出园 | 取整为负（6.93 → 6.9） |
| JY26QV0002 | 45 cm 大盆、3 元/日，10-01 进园、10-05 约定取回，参展暂停 10-03～10-04，11-02 出园 | 大盆、代管加价、暂停天数 |
| JY26QV0003 | 42 cm 大盆、1.333 元/日，11-10 进园，11-11 出园 | 保底补足、取整为正（+0.0015） |
| JY26QV0004 | 11-01 进园后由主管作废 | 断号·作废 |
| JY26QV0005～0007 | 10-03 出园 | 连续 3 个在其他月份结算（合并行） |
| JY26QV0008 | 约定取回 2027-06-30，未出园 | 断号·还没结算 |
| JY26QV0009 → 0010 | 0009 于 11-01 续寄为 0010，0010 于 11-15 出园 | 续寄链合并结算；断号·续寄后并入 |
| JY26QV0011 | 转苗圃到 QW，换成 JY26QW0003 | 断号·转苗圃换新号 |
| JY26QV0012 | 测试环境造数入口 `used-serials` 用掉的号 | 断号·号已用掉 |
| JY26QV0013 → 0014 | 0013 于 11-08 续寄为 0014，主管作废 0014 | 原单按续寄日结算；断号·作废的续寄单 |
| JY26QV0015、0016 | 同一电话，前台在页面上一起结账，出园日 11-20 | 一起结账 HJ26QV001 |
| JY26QV0017 | 在页面上补登出园日 11-30 | AC2 补登 |
| JY26QV0018、0019、JY26QW0002 | 未出园；0018 同一电话但进园晚于 11-20，0019 电话不同，QW0002 在其他苗圃 | 一起结账不能选的原因 |
| JY25QV0001 | 下单日期 2025-12-20，11-03 出园 | 另一组单号前缀 |
| QV-OLD-A、QV-OLD-B | 旧单造数入口，11-15 出园（上线前结算、没有办理日） | 旧单号组 |
| JY26QW0001 | QW 苗圃，11-10 出园 | 其他苗圃不出现在 QV 的对账单 |
| JY26QV0020～0024 | 12 月：两次一起结账（并发提交、整次不办理后重办），0023 单独出园 | AC-106、AC-107、A-6 |
| JY25E2ESUP0001 | E2ESUP 苗圃，2026-10-06 出园 | 所属苗圃主管查看自己苗圃有数据的对账单 |

公开接口没有删除入口，这些数据留在测试环境中。E2ESUP 的那张单特意用 2025 年前缀、结算在 2026 年 10 月，避开端到端用例使用的 2026 年 11 月～2027 年 2 月（计划 9.6），以免影响它们的断言。

## 预期值（操作前推算）

原口径（大盆 40 cm 及以上、约定取回日后第 8 个非暂停养护日起代管），按 R3 的拆分口径：

| 单号 | 普通养护费 | 大盆多出 | 加价 | 保底补足 | 取整 | 应收 | 暂停 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| JY25QV0001 | 1×2=2 | 0 | 0 | 1×1=1 | 0 | 3.0 | 0 |
| JY26QV0001 | 2.31×3=6.93 | 0 | 0 | 0 | −0.03 | 6.9 | 0 |
| JY26QV0002 | 3×30=90 | 3×0.5×30=45 | 3×1.5×21=94.5 | 0 | 0 | 229.5 | 2 |
| JY26QV0003 | 1.333×1 | 1.333×0.5=0.6665 | 0 | 2×1.333×1.5=3.999 | +0.0015 | 6.0 | 0 |
| JY26QV0010（链） | 1×26=26 | 0 | 1×3=3 | 0 | 0 | 29.0 | 0 |
| JY26QV0013 | 0.5×38=19 | 0 | 0.5×22=11 | 0 | 0 | 30.0 | 0 |
| JY26QV0015 | 1.15×10=11.5 | 0 | 0 | 0 | 0 | 11.5 | 0 |
| JY26QV0016 | 0.77×8=6.16 | 3.08 | 0 | 0 | −0.04 | 9.2 | 0 |
| JY26QV0017 | 4×5=20 | 0 | 0 | 0 | 0 | 20.0 | 0 |
| QV-OLD-A/B | 5 / 5 | 0 | 0 | 0 | 0 | 5.0 / 5.0 | 0 |
| 合计（11 张） | 192.923 | 48.7465 | 108.5 | 4.999 | −0.0685 | 355.1 | 2 |

补登 JY26QV0017 前 QV 2026 年 11 月应收合计 335.1，补登后 355.1。断号：0004（作废）、0005～0007（10 月结算，合并一行）、0008（还没结算）、0009（并入 0010）、0011（转苗圃）、0012（号已用掉）、0014（作废的续寄单），共 9 个，其中作废 2 个。一起结账 HJ26QV001 = 11.5 + 9.2 = 20.7。

页面与接口上看到的数值与上表逐项一致（见 AC3、AC4）。

## 逐条结论：意图验收标准

### AC1 对账单收录哪些单子（细化：续寄链只在链尾一行、续寄单作废时原单有行、每行显示出园日/拆分/一起结账编号/说明）— 达标

- 预期：QV 2026 年 11 月应收行只有出园日在 11 月的 QV 已结算单：JY25QV0001、JY26QV0001/0002/0003/0010/0013/0015/0016/0017、QV-OLD-A/B；续寄链只在链尾 0010 一行，0009 不出现在应收行；续寄单作废的情形原单 0013 有行（按续寄日 11-08），作废的 0014 没有应收行；10 月出园的 0005～0007、QW 的 JY26QW0001、未结算的 0008、作废的 0004 都不在应收行。
- 操作：财务在对账单页选苗圃 QV、月份 2026年11月。
- 看到：应收行正是上述 11 张；0009、0014、0004、0005～0007、0008 只以“断号”行出现；JY26QW0001 不在页面上（QW 的 11 月对账单单独列出它，合计 9.0）。0010 说明写“续寄链 JY26QV0009 → JY26QV0010，整条链合并结算一次”，0013 说明写“续寄单 JY26QV0014 已作废，按续寄日 11月8日出园结算”。每行显示出园日、五项拆分、应收、暂停天数、一起结账编号（0015、0016）与说明。
- 证据：`evidence/A2-05-QV-2026-11-after-backfill.png`、`evidence/A2-QV-2026-11-after-backfill-pagetext.txt`、`evidence/A2-statement-QV-2026-11-after-backfill.json`、`evidence/P01-statement-permissions-and-query-api.json`（`fin_view_?nursery=QW&month=2026-11`）、`evidence/D00-build-data-log.json`

### AC2 补登上个月的出园日（细化：说明栏标“补登 · {办理日}办理”，导出同样写）— 达标

- 预期：补登前 QV 11 月合计 335.1、10 张；主管在 12-29 把 JY26QV0017 的出园日登记为 11-30 后，11 月出现 0017（应收 20.0，标“补登 · 12月29日办理”），合计 355.1；12 月对账单没有 0017。
- 操作：先存 11 月对账单；主管打开 0017 详情 → 登记出园 → 出园日填 2026-11-30 → 预览 20.0 元 → 确认出园；财务重新打开 11 月、12 月对账单。
- 看到：补登前 `count 10 / total 335.1`，补登后 `count 11 / total 355.1`，0017 行说明为“补登 · 12月29日办理”；12 月对账单只有 0020～0024，没有 0017。导出文件 0017 行说明列为“补登 · 12月29日办理”。上线前结算的旧单（QV-OLD-A/B，没有办理日）不标补登，符合 A-3；12 月当月办理当月出园的 0020～0024 不标补登。
- 证据：`evidence/A2-01-QV-2026-11-before-backfill.png`、`evidence/A2-statement-QV-2026-11-before-backfill.json`、`evidence/A2-03-checkout-preview-2026-11-30.png`、`evidence/A2-04-o17-after-checkout.png`、`evidence/A2-05-QV-2026-11-after-backfill.png`、`evidence/A2-statement-QV-2026-11-after-backfill.json`、`evidence/A2-06-QV-2026-12-current-month.png`、`evidence/A2-statement-QV-2026-12.json`、`evidence/A9-export-QV-2026-11-parsed.json`

### AC3 应收合计与各单应收（细化：表底每列合计、各金额列合计相加等于应收合计、上方合计与表底相同）— 达标

- 预期：表底应收 ¥355.1 = 各行应收之和；每行应收等于该单详情页结算明细的整单合计；拆分列合计 192.923 + 48.7465 + 108.5 + 4.999 − 0.0685 = 355.1；上方汇总 ¥355.1。
- 看到：表底“合计（11 张）192.923 / 48.7465 / 108.5 / 4.999 / −0.0685 / ¥355.1 / 2 天”，上方第一块“QV · 2026年11月 应收合计 ¥355.1”；逐张用 `GET /api/orders/{id}` 对比 11 张单的 `settlement.total`，全部相等；详情页截图 JY26QV0015 整单合计 11.5 元与对账单一致。
- 证据：`evidence/A2-05-QV-2026-11-after-backfill.png`、`evidence/A3-row-total-vs-detail.json`、`evidence/P26-fin-detail-o15.png`

### AC4 应收拆分（细化：按 R3 计算、按 R4 显示）— 达标

- 预期：见“预期值”表；没有的项显示 0；取整带正负号（−0.03、+0.0015、−0.04），应收一位小数，拆分按实际值不取整（1.333、0.6665、3.999）。
- 看到：页面与接口各行数值与预期表逐项相同；每行五项相加等于应收（例：0003 为 1.333 + 0.6665 + 0 + 3.999 + 0.0015 = 6.0；0002 为 90 + 45 + 94.5 = 229.5）；暂停天数 0002 显示“2 天”，其余 0。
- 证据：`evidence/A2-05-QV-2026-11-after-backfill.png`、`evidence/A2-statement-QV-2026-11-after-backfill.json`、`evidence/A3-row-total-vs-detail.json`

### AC5 按单号从小到大（细化：按前缀分组、组按前缀排序、旧单号最后按文字顺序）— 达标

- 看到：JY25QV 组在前、JY26QV 组在后，组内 0001→0017 递增（断号按号插在行间）；旧单号组在最后，QV-OLD-A 在 QV-OLD-B 之前（造数时先建 B 后建 A）。
- 证据：`evidence/A6-statement-rows-dom.json`、`evidence/A6-01-expanded-and-joint-highlight.png`

### AC6 断号（细化：说明按 FR-022、组小标题、上方汇总、连续 3 个以上同月结算合并且可展开）— 达标

- 预期：9 个断号、作废 2 个；七种说明各按 FR-022 写；0005～0007 合并为一行；JY25QV 组与 12 月 QV 组写“单号连续，没有断号”。
- 看到：组标题“JY26QV 组 · JY26QV0001～JY26QV0017 · 结算 8 张 · 断号 9 个（作废 2 个）”；上方“断号 9 个 / 其中作废 2 个”；说明原文：“12月29日 核验主管作废”（带红色“作废”）、“共 3 个号，都在 2026年10月结算 · 逐个展开”（展开后逐个“在 2026年10月结算（出园日 10月3日）”，再点“收起”收回）、“还没结算 · 当前状态：在养”、“续寄后并入 JY26QV0010 结算”、“转苗圃，已换成新号 JY26QW0003（QW）”、“号已用掉，没有对应的寄养单”、“12月29日 核验主管作废；这是 JY26QV0013 的续寄单，原单按续寄日结算”（带“作废”）。12 月 QV 对账单与 JY25QV 组没有断号行，汇总写“无 / 单号连续，没有断号”。
- 证据：`evidence/A2-05-QV-2026-11-after-backfill.png`、`evidence/A6-01-expanded-and-joint-highlight.png`、`evidence/A6-statement-rows-dom.json`、`evidence/A2-06-QV-2026-12-current-month.png`

### AC7 几张单一起结账（细化：至少 2 张、自动列出、不能的灰掉写原因、按单号添加、预览注明、确认后编号张数合计、确认时不满足则整次不办理）— 达标

- 预期：前台从 JY26QV0015 详情页进入“一起结账”；自动列出同电话同苗圃还没结束的 0016、0018；出园日 11-20 时 0018 灰掉写“出园日不能早于进园日”；其他苗圃、电话不同、没有客户信息、已结束、已作废的按 FR-043 原文写原因；预览 11.5 + 9.2 = ¥20.7；确认后两张都已结束，各有结算明细，没有撤销操作。
- 操作与看到：
  - 入口：前台详情页页头“登记出园”旁与结算一节都有“一起结账”（`J01`）。进入后显示客户、电话“139 1234 0009”、苗圃 QV，列出 0015（已勾选，从这张单进入）、0016、0018（`J02`）。
  - 出园日改为 2026-11-20：0018 灰掉、复选框禁用，写“出园日不能早于进园日”。按单号添加：空 →“请输入单号。”；JY26QV9999 →“没有单号为 JY26QV9999 的寄养单。”；0016 →“JY26QV0016 已经在上面的列表里了。”；QW0002 →“…在 QW 苗圃，与这次结账的 QV 苗圃不同，不能一起结账。”；0019 →“客户电话与 JY26QV0015（139 1234 0009）不同，不能一起结账。”；QV-OLD-A →“这张单没有客户信息，不能一起结账；补填客户信息后可以。”，均列为灰行不勾选（`J03`）。同电话的已结束、已作废单经接口得到“已结束，不能再登记出园”“已作废，不能登记出园”（`J10`）。
  - 只选 1 张：黄色提示“至少选 2 张单才能一起结账；只结一张请用‘登记出园’。”，“预览结算（1 张）”禁用；勾了 0018 后把日期改回 11-20：提示“选中的单子里有 1 张在2026年11月20日不能登记出园（见上面的原因），请改出园日或取消勾选。”，按钮禁用（`J04`）。
  - 选 0015、0016 预览：标题“预览一起结账 · 2 张单 · 出园日 2026年11月20日”，0015 11.5、0016 9.2，合计 ¥20.7，提醒原文齐全，可展开结算明细（`J06`、`J07`）。确认后“已一起结账 HJ26QV001：2 张单，合计 ¥20.7”，两张“已结束”，页面上没有撤销操作（`J08`）。两张单详情各有自己的结算明细（`P26-fin-detail-o15`、`J20-fd-detail-o16`）。
  - 确认时不满足条件（A-6）：对 0022、0023 预览成功后，主管把 0023 单独登记出园，再确认一起结账 → 409“选中的单子里有 1 张在2026年12月29日不能一起结账”，列出“JY26QV0023：已结束，不能再登记出园”；0022 仍为代管、没有出园日、没有结算、没有一起结账编号（`J10` 中 `a6_*`）。
- 证据：`evidence/J01-frontdesk-detail-o15-before.png`、`evidence/J02-together-step1-default.png`、`evidence/J03-together-added-ineligible.png`、`evidence/J04-together-selected-ineligible-after-date-change.png`、`evidence/J05-together-two-selected.png`、`evidence/J06-together-preview-dialog.png`、`evidence/J07-preview-expanded-settlement.png`、`evidence/J08-together-confirmed-result.png`、`evidence/J10-joint-api-checks.json`、`evidence/J20-fd-detail-o16.png`、`evidence/P26-fin-detail-o15.png`

### AC8 一起结账在对账单上的标识（细化：编号 HJ+年份两位+苗圃+三位流水；说明写其他单号与合计；点编号突出）— 达标

- 看到：0015、0016 两行“一起结账 HJ26QV001”，说明分别为“与 JY26QV0016 一起结账，2 张合计 ¥20.7”“与 JY26QV0015 一起结账，2 张合计 ¥20.7”；点编号后两行底色变黄，再点取消；单独结账的行（如 0017、12 月的 0023）一起结账一栏为空。12 月两次一起结账分别为 HJ26QV002、HJ26QV003，汇总“一起结账 2 次 / 共 4 张单”。
- 证据：`evidence/A6-01-expanded-and-joint-highlight.png`、`evidence/A6-statement-rows-dom.json`、`evidence/A2-QV-2026-12-pagetext.txt`

### AC9 导出 .xlsx（细化：文件名、工作表、前 3 行、数字格、断号逐个一行）— 无法验证（测试缺口）

- 预期：点“导出 Excel”直接下载“对账单-QV-2026年11月.xlsx”；一个工作表“对账单”；前 3 行苗圃、月份（按出园日）、生成时间；内容与屏幕一致；金额与天数为数字格，应收格式 0.0；断号逐个一行。
- 看到：点按钮直接下载，没有对话框或进度；文件名“对账单-QV-2026年11月.xlsx”；工作表只有“对账单”；第 1～3 行为“苗圃 QV”“月份（按出园日） 2026年11月”“生成时间 2026-12-29 22:06”，第 4 行加粗表头并冻结；之后 24 行与展开后的屏幕逐行一致（单号、顺序、五项拆分、应收、暂停天数、断号/断号·作废、说明、一起结账编号），0005～0007 在文件中逐个一行；合计行 192.923 / 48.7465 / 108.5 / 4.999 / −0.0685 / 355.1 / 2。金额与天数为数字格（`<v>`），应收样式为 `0.0`，取整为带正负号格式（小数 `+0.##########;-0.##########;0`、整数 `+0;-0;0`），没有公式。用独立的 xlsx 读取库 openpyxl 能正常打开三份文件并读出同样内容。
- 无法验证的部分：意图原句“用 Excel 能直接打开”。核验环境没有 Excel，无法在 Excel 中实际打开并看显示效果（应收显示一位小数、取整带正负号的呈现）。编码计划 9.7 也把这一点列为验收时由人用 Excel 打开确认。其余细化各句均已核对、未见不符。
- 证据：`evidence/A9-export-QV-2026-11.xlsx`、`evidence/A9-export-QV-2026-11-filename.txt`、`evidence/A9-export-QV-2026-11-parsed.json`、`evidence/A9-screen-vs-file-compare.txt`、`evidence/A9-openpyxl-read.txt`、`evidence/A6-statement-rows-dom.json`

### AC10 财务账号（细化：可选月份范围、列表无新建与导出、详情无办理按钮且注明、一起结账页拒绝、预览请求也拒绝）— 达标

- 看到：
  - 对账单：财务的苗圃下拉有 E2ESUP、QV、QW；查看并导出 QV 11 月、QV 12 月、QW 11 月、E2ESUP 10 月都成功（200，xlsx）；月份下拉为 2026年12月（本月）～2026年10月，地址指定 2027-01 时页面提示“没有显示对账单：月份：不在可选范围内（2026年10月 至 2026年12月）”，不显示表格。
  - 寄养单：列表能查看（32 张，含客户姓名与完整电话），页头“财务账号只能查看，不能办理寄养单的操作”，没有“导出 Excel”和“＋ 新建寄养单”，只有“查找”与排序按钮；详情页（在养 0019、一起结账的 0015、在养 0018）页面上没有任何按钮，标题下写“财务账号只能查看，不能办理寄养单的操作”；直接打开新建页只显示“财务账号只能查看，不能办理寄养单的操作”与“← 返回列表”，没有表单；直接打开一起结账页显示“财务账号不能办理一起结账”与“← 返回寄养单”；浏览器打开寄养单清单导出地址显示“只有主管能导出寄养单清单”（403）。
  - 直接请求：新建、补填/修改客户信息、记录通知、出园预览、登记出园、转待处置、续寄、登记/修改/撤销参展暂停、作废预览、作废、转苗圃预览、转苗圃、一起结账候选/预览/确认共 17 个接口都返回 403“财务账号只能查看，不能办理寄养单的操作”，清单导出 403“只有主管能导出寄养单清单”；前后对比 JY26QV0019 的状态、客户、通知、暂停、出园、作废、转苗圃都没变，寄养单总数 31 → 31。
- 证据：`evidence/P01-statement-permissions-and-query-api.json`、`evidence/P02-finance-operations-denied-api.json`、`evidence/P-ui-role-walkthrough.json`、`evidence/P20-fin-default-statement.png`、`evidence/P22-fin-bad-month-range.png`、`evidence/P25-fin-orders-list.png`、`evidence/P26-fin-detail-o19.png`、`evidence/P26-fin-detail-o15.png`、`evidence/P27-fin-new-page.png`、`evidence/P28-fin-together-page.png`、`evidence/P29-fin-orders-export-url.png`、`evidence/A9-export-QV-2026-11.xlsx`

### AC11 所属苗圃的主管（细化：拒绝页文字与链接、苗圃固定不能切换）— 达标

- 看到：`e2e-nursery-supervisor`（E2ESUP）打开对账单默认 E2ESUP，苗圃处为文字“E2ESUP（所属苗圃）”，没有苗圃下拉；选 2026年10月看到 JY25E2ESUP0001（¥7.5），点“导出 Excel”下载“对账单-E2ESUP-2026年10月.xlsx”。打开 `?nursery=QV&month=2026-11` 显示“你只能查看所属苗圃 E2ESUP 的对账单”“其他苗圃的单子和金额不显示。”与按钮“查看 E2ESUP 的对账单”（点后回到 `/statements?nursery=E2ESUP`），页面 HTML 中没有任何 JY26QV 单号；浏览器打开 QV 的导出地址同样是这张拒绝页（403），不下载文件。接口：`nursery=QV`、不存在的 `nursery=NOPE`、`nursery=QV&month=bad` 都是 403 `other_nursery`，响应里没有单号与金额。
- 其他操作不变：这个主管在 QV 苗圃新建单、记录通知、转苗圃预览、出园预览、作废预览与作废、按 QV 筛选列表、导出寄养单清单都成功；在 QV 的单子上 `actions` 与普通主管相同（可登记出园、暂停、作废、转苗圃）。
- 证据：`evidence/P15-nsup-default-statement.png`、`evidence/P16-nsup-own-nursery-2026-10.png`、`evidence/P16-nsup-export-E2ESUP-2026-10.xlsx`、`evidence/P17-nsup-other-nursery-denied.png`、`evidence/P18-nsup-export-other-denied.png`、`evidence/P01-statement-permissions-and-query-api.json`、`evidence/P03-nursery-supervisor-other-ops-api.json`、`evidence/P-ui-role-walkthrough.json`

### AC12 前台（细化：直接打开页面或导出地址都显示“只有财务和主管能查看对账单”，不生成文件）— 达标

- 看到：前台导航只有“寄养单”“新建寄养单”；打开 `/statements` 显示锁形卡片“只有财务和主管能查看对账单”“对账单由财务和主管查看，前台账号没有这个入口。”“← 返回寄养单列表”；浏览器打开导出地址显示同样的拒绝页（403，不下载）；接口各种参数组合都是 403 `reason: role`，没有单号与金额。
- 证据：`evidence/P10-fd-orders-nav.png`、`evidence/P11-fd-statements-denied.png`、`evidence/P12-fd-export-url-denied.png`、`evidence/P01-statement-permissions-and-query-api.json`

### AC13 没有结算单子的月份（细化：文字与 ¥0.0、照常导出、文件只有前 3 行、表头和合计 0.0）— 达标

- 看到：财务看 QW 2026年10月：居中“QW 苗圃 2026年10月没有出园日在这个月的结算寄养单”“应收合计 ¥0.0”，没有汇总块与表格；“导出 Excel”下载“对账单-QW-2026年10月.xlsx”，文件只有第 1～3 行、第 4 行表头与“合计（0 张）…应收 0.0”。E2ESUP 2026年11月同样（主管与财务的默认页）。
- 证据：`evidence/A13-01-QW-2026-10-empty.png`、`evidence/A13-QW-2026-10-pagetext.txt`、`evidence/A9-export-QW-2026-10.xlsx`、`evidence/A13-export-QW-2026-10-parsed.json`、`evidence/A9-openpyxl-read.txt`

## 逐条结论：规格新增验收标准

### AC-101 默认苗圃与月份 — 达标

- 预期：今天 2026-12-29，上个月 2026-11；财务默认按代码排序第一个苗圃（E2ESUP < QV < QW，码点序）；主管默认所属苗圃。
- 看到：财务打开 `/statements` 显示 E2ESUP、2026年11月；主管显示 E2ESUP（所属苗圃）、2026年11月；接口 `nursery: "E2ESUP"`、`month: "2026-11"`。系统里还没有单子时（核验开始时），财务页面写“系统里还没有寄养单”，月份为本月（A-1）。
- 证据：`evidence/P20-fin-default-statement.png`、`evidence/P15-nsup-default-statement.png`、`evidence/P01-statement-permissions-and-query-api.json`、`evidence/S00-finance-statement-empty-system.png`

### AC-102 月份可选范围 — 达标

- 预期：最早有结算的月份为 2026-10（0005～0007 于 10-03 出园），最晚本月 2026-12。
- 看到：下拉依次“2026年12月（本月）”“2026年11月”“2026年10月”，没有以后的月份；`choices.months` 为 `2026-10`～`2026-12`；选本月时显示“本月还没结束，之后出园的单子会继续加进来。”；指定 2027-01 或 2026-09 都提示不在可选范围内。
- 证据：`evidence/P-ui-role-walkthrough.json`、`evidence/P21-fin-QV-current-month.png`、`evidence/P01-statement-permissions-and-query-api.json`

### AC-103 条件不合要求 — 达标

- 看到：对页面接口与导出接口分别请求：`nursery=`（不能为空）、`nursery=ZZZ`（不是系统里已有的苗圃代码）、`month=`（不能为空）、`2026-13`/`202611`/`2026-1`（必须是 YYYY-MM 格式的年月）、`2027-01`/`2026-09`（不在可选范围内（2026年10月 至 2026年12月））、`nursery` 重复与 `month` 重复（只能出现一次）、`foo=1`、`sort=x`、`Nursery=QV`（不认识的参数），全部 400 `INVALID_QUERY`，带 `param` 与 `reason`，错误体中不含所填的值，导出没有生成文件。页面上显示 `role=alert`“没有显示对账单：月份：不在可选范围内（…）”“…苗圃：不是系统里已有的苗圃代码”“…条件 foo：不认识的参数”与“查看默认的对账单”，没有表格。
- 证据：`evidence/P01-statement-permissions-and-query-api.json`、`evidence/P22-fin-bad-month-range.png`、`evidence/P23-fin-unknown-param.png`、`evidence/P24-fin-bad-nursery.png`

### AC-104 没有设置所属苗圃的主管 — 达标

- 看到：`e2e-supervisor` 导航有“对账单”；打开对账单与导出地址都显示“你的账号还没有设置所属苗圃，暂时看不到对账单”“请联系管理员在账号配置里为你设置所属苗圃。”“← 返回寄养单列表”，接口任何参数都是 403 `no_nursery`，没有单子与金额。这个主管照常新建、登记出园、续寄、暂停、作废、转苗圃（造数全部由它办成）。
- 证据：`evidence/P13-sup-no-nursery-denied.png`、`evidence/P14-sup-no-nursery-export-denied.png`、`evidence/P01-statement-permissions-and-query-api.json`、`evidence/D00-build-data-log.json`

### AC-105 详情页“一起结账”一节 — 达标

- 看到：0015、0016 详情页在页头下方有“一起结账 HJ26QV001”一节：“2026年11月20日出园，核验前台办理，这次一起结了 2 张单”，列出两张单号与整单合计（本单标“（本单）”并以底色突出，另一张为链接）、“这次一起结账合计 ¥20.7”与说明原文；单独登记出园的 0017 没有这一节，接口 `jointCheckout: null`（单独出园的 0023 同样为 null）。
- 证据：`evidence/P26-fin-detail-o15.png`、`evidence/J20-fd-detail-o16.png`、`evidence/J20-fd-detail-o17.png`、`evidence/M00-mobile-and-detail-checks.json`、`evidence/J10-joint-api-checks.json`

### AC-106 编号不同、年份取出园日、不占寄养单流水 — 达标

- 看到：三次一起结账依次为 HJ26QV001（出园日 2026-11-20）、HJ26QV002、HJ26QV003（出园日 2026-12-29），苗圃代码 QV；中间失败的一次（409）没有占用编号。一起结账前最后一张单为 0024，之后新建的单号为 JY26QV0025，没有跳号。
- 证据：`evidence/J10-joint-api-checks.json`、`evidence/J08-together-confirmed-result.png`

### AC-107 重复提交 — 达标

- 看到：对已完成的 HJ26QV001 再提交同一请求 → 409，两张单“已结束，不能再登记出园”，0015 的结算合计 11.5、出园信息、`jointCheckout.id` 前后一致。用前台、主管两个会话同时提交同一次一起结账（0020、0021）：一个 201（HJ26QV002），一个 409；两张单都只记 HJ26QV002，下一次一起结账取到 HJ26QV003，没有多出编号。
- 证据：`evidence/J10-joint-api-checks.json`

### AC-108 导出文件没有客户姓名、电话、邮箱 — 达标

- 看到：QV 11 月导出文件工作表中没有“核验客户”字样、没有 139 开头的号码、没有“@”，列中也没有客户列；E2ESUP、QW 文件同样。
- 证据：`evidence/A9-screen-vs-file-compare.txt`、`evidence/A9-export-QV-2026-11-parsed.json`、`evidence/A9-openpyxl-read.txt`

### AC-109 断号可点开详情 — 达标

- 看到：断号行的单号与说明中的单号都是链接：0004、0005～0007、0008、0009（及 0010）、0014（及 0013）指向各自详情；转苗圃的 0011 指向 `/orders/JY26QW0003`，点开进入 JY26QW0003 的详情；“号已用掉”的 0012 没有链接。
- 证据：`evidence/A6-statement-rows-dom.json`、`evidence/A6-02-gap-link-moved-opens-detail.png`

### AC-110 日志不含单号、苗圃、客户姓名电话、金额 — 达标（依赖假设）

- 预期：对账单查看、导出与一起结账请求的日志只有方法、路由模板、状态码、耗时。
- 看到：平台提供的服务日志（`status: ok`，覆盖 13:57～14:09 UTC，没有缺段，含本次核验的全部请求）中，对账单（200/400/401/403）、导出（200/400/401/403）、一起结账候选/预览/确认（200/201/400/403/409）的日志行只有 `method`、`route`（路由模板）、`status`、`ms`；全部日志中搜不到 JY26QV、JY25QV、JY26QW、QV-OLD、HJ26QV、E2ESUP、苗圃代码字段、“核验客户”、139123、355.1、229.5、“¥”、`nursery=`、`month=`、`orderIds`、`customerPhone`。
- 假设：平台给的是“已脱敏”的日志副本，按它与服务原始输出内容一致来判断；规格注明本条“需要读代码证明”，本轮以运行时日志作证据，只覆盖本次实际走过的请求路径。
- 证据：`evidence/L01-service-log-scan.txt`

## 逐条结论：观感检查点（与已批准原型逐屏对照：`prototype/statement.html`、`together.html`、`detail.html`、`list.html`、`export.html`）

| 编号 | 考什么 | 结论 | 看到的情况 | 证据 |
| --- | --- | --- | --- | --- |
| LF-001 | 顶部导航与账号显示 | 达标 | 财务“寄养单 对账单”、账号“核验财务 财务”；主管“寄养单 新建寄养单 对账单”，有所属苗圃的显示“主管 · E2ESUP”；前台“寄养单 新建寄养单”。手机宽 390 下导航与账号两行显示，可用 | `evidence/P-ui-role-walkthrough.json`、`evidence/P10-fd-orders-nav.png`、`evidence/P17-nsup-other-nursery-denied.png`、`evidence/P25-fin-orders-list.png`、`evidence/M06-390-fd-list-shell.png`、`evidence/M07-390-fin-list-shell.png` |
| LF-002 | 对账单页头 | 达标 | 一级标题“对账单”，下方灰色说明原文与原型相同 | `evidence/A2-05-QV-2026-11-after-backfill.png` |
| LF-003 | 条件行 | 达标 | 财务为“苗圃”下拉、主管为文字“E2ESUP（所属苗圃）”；“月份（按出园日）”下拉；最右主按钮“导出 Excel”；本月时下方提醒原文。手机宽下按钮换到下一行，仍可点 | `evidence/A2-05-QV-2026-11-after-backfill.png`、`evidence/P15-nsup-default-statement.png`、`evidence/P21-fin-QV-current-month.png`、`evidence/M01-390-fin-statement-QV-2026-11.png` |
| LF-004 | 四块汇总与生成说明 | 达标 | 第一块绿色突出“QV · 2026年11月 应收合计 ¥355.1”，其后 11 张（其中旧单号 2 张）、断号 9 个（其中作废 2 个）、一起结账 1 次（共 2 张单）；下方“按 2026年12月29日 的数据生成；…”，与原型一致 | `evidence/A2-05-QV-2026-11-after-backfill.png` |
| LF-005 | 表格标题与图例 | 达标 | “QV 苗圃 · 2026年11月 · 按单号从小到大”，图例“断号”“作废”“一起结账 HJ…”及说明 | `evidence/A2-05-QV-2026-11-after-backfill.png` |
| LF-006 | 列与对齐 | 达标 | 列顺序与规格一致，金额与天数右对齐，应收加粗，单号为链接，旧单号旁有“旧单号”标签 | `evidence/A2-05-QV-2026-11-after-backfill.png` |
| LF-007 | 组小标题 | 达标 | 每组前跨整表的小标题；旧单号组在最后，写“旧单号 · 正式单号启用前的单子，不参与断号判断 · 2 张” | `evidence/A2-05-QV-2026-11-after-backfill.png` |
| LF-008 | 断号行 | 达标 | 单号列写号，其余合成一格：“断号”标签、作废的再跟红色“作废”标签、说明；合并行“JY26QV0005～JY26QV0007”“共 3 个号，都在 2026年10月结算 · 逐个展开”。作废断号行底色为浅红，与原型 `app.css`（`tr.gap.void`）相同 | `evidence/A2-05-QV-2026-11-after-backfill.png`、`evidence/A6-01-expanded-and-joint-highlight.png` |
| LF-009 | 一起结账标签与补登标签 | 达标 | “一起结账 HJ26QV001”为可点标签，点后同编号两行底色突出；说明栏“补登 · 12月29日办理”为标签 | `evidence/A6-01-expanded-and-joint-highlight.png` |
| LF-010 | 合计行与表下说明 | 达标 | “合计（11 张）”，各列合计，应收“¥355.1”；表下 FR-027 原文 | `evidence/A2-05-QV-2026-11-after-backfill.png` |
| LF-011 | 空月份 | 达标 | 居中空状态，粗体文字与“应收合计 ¥0.0”，没有汇总块与表格 | `evidence/A13-01-QW-2026-10-empty.png`、`evidence/M02-390-fin-statement-empty.png` |
| LF-012 | 拒绝页 | 达标 | 中间卡片、锁形图标、一级标题为拒绝原因、灰色说明、一个按钮（其他苗圃为“查看 E2ESUP 的对账单”，其余“← 返回寄养单列表”）；导出地址的拒绝页同样 | `evidence/P11-fd-statements-denied.png`、`evidence/P12-fd-export-url-denied.png`、`evidence/P13-sup-no-nursery-denied.png`、`evidence/P17-nsup-other-nursery-denied.png`、`evidence/M03-390-nsup-denied.png` |
| LF-013 | 一起结账页 | 达标 | “← 返回 JY26QV0015”、标题与说明、步骤条、客户/电话/苗圃三项、出园日框与说明、小标题“这位客户在 QV 苗圃还没结束的单子”、每张一行（勾选框、单号、状态、进园日、约定取回日、盆数），不能选的变灰并在下面写原因；“按单号添加”与“添加”；主按钮“预览结算（n 张）”与“取消”，不能预览时禁用并有黄色提示。与原型一致；手机宽下按单号添加改为上下排列，可用 | `evidence/J02-together-step1-default.png`、`evidence/J03-together-added-ineligible.png`、`evidence/J04-together-selected-ineligible-after-date-change.png`、`evidence/M04-390-fd-together.png` |
| LF-014 | 预览对话框 | 达标 | 标题“预览一起结账 · 2 张单 · 出园日 2026年11月20日”、计费口径行、每张单一行（单号下“结算明细”可展开、养护日“原价 / 加价”10 / 0、整单合计）、“这次一起结账合计”与小字、右侧大字 ¥20.7、黄色提醒、“返回修改”“确认一起结账” | `evidence/J06-together-preview-dialog.png`、`evidence/J07-preview-expanded-settlement.png` |
| LF-015 | 确认后结果 | 达标 | 绿色提示“已一起结账 HJ26QV001：2 张单，合计 ¥20.7”及出园日、办理人、线下收取提示；表格“这次结的单子”单号、状态、整单合计、合计行 | `evidence/J08-together-confirmed-result.png` |
| LF-016 | 详情页一起结账一节与入口 | 达标 | 一起结账的单子在页头下方、两栏之上有“一起结账 HJ26QV001”一节，本单一行突出；能登记出园的单子页头“登记出园”旁与结算一节“登记出园并预览结算”旁都有“一起结账”及用法说明 | `evidence/J01-frontdesk-detail-o15-before.png`、`evidence/J20-fd-detail-o16.png`、`evidence/M05-390-fd-detail-joint.png` |
| LF-017 | 财务详情与列表 | 达标 | 详情标题下一行“财务账号只能查看，不能办理寄养单的操作”，页面上没有任何办理按钮；列表页头没有“导出 Excel”与“＋ 新建寄养单” | `evidence/P26-fin-detail-o19.png`、`evidence/P26-fin-detail-o18.png`、`evidence/P25-fin-orders-list.png`、`evidence/M08-390-fin-detail.png` |
| LF-018 | 导出文件的样子 | 达标 | 工作表“对账单”；第 1～3 行左格“苗圃”“月份（按出园日）”“生成时间”、右格对应内容；第 4 行加粗表头并冻结；前缀小标题与旧单号小标题各占一行；断号行只有单号、断号、说明三格有内容；最后一行合计。按文件结构（openpyxl 读取的格内容、加粗、冻结）判断，与原型 `export.html` 一致 | `evidence/A9-openpyxl-read.txt`、`evidence/A9-export-QV-2026-11-parsed.json` |

桌面 1440 宽：对账单（有数据、本月、空月份、条件不合要求）、拒绝页、一起结账（第 1 步、预览、结果）、详情（前台、财务）、列表（财务）、新建页（财务）各看过截图。手机 390 宽：对账单、空月份、拒绝页、一起结账、详情、列表外壳（前台与财务）各看过，页面没有横向滚动（`scrollWidth` 等于 390），对账单宽表在表格容器内横向滚动，与原型 `.table-wrap` 的做法相同（`evidence/M00-mobile-and-detail-checks.json`）。没有看到内容被遮挡、按钮点不到或报错信息。

## 未申报的自定事项

无。核验中看到的、意图与规格没写的行为，都已在输入 `implementation.selfDecided` 中列出（例如财务在系统里还没有寄养单时显示“系统里还没有寄养单”、月份下拉从新到旧、未识别参数提示“条件 {参数名}：不认识的参数”、财务的新建页只显示提示、对账单拒绝页导航只放“寄养单”、一起结账预览的“养护日（原价 / 加价）”、按单号添加支持回车且不满足条件的单列为灰行），或与已批准原型一致（一起结账候选中按单号添加的其他客户的单显示其姓名与电话、不能结的原因按“没有客户信息 → 电话不同 → 苗圃不同 → 作废/结束 → 日期规则”只写一条）。

## 观察（不作为判定依据）

1. 已批准原型 `list.html` 在寄养单列表“说明”栏为一起结账的单子带编号（如“12月28日出园 · 一起结账 HJ26QS002”）；实现的列表说明只写“11月20日出园”。规格 E-9 写明前台、主管看到的列表说明栏与现在相同、FR-050 写明财务看到的列表内容与现在相同，规格对此有明确依据，故不判不达标，记为观察（`evidence/P25-fin-orders-list.png`）。
2. 在浏览器里直接打开带不合要求条件的导出地址（如 `/api/statements/export?month=2027-01`）时，返回的是 400 的 JSON 错误体（指明参数与原因），不是像拒绝页那样的网页；页面上的“导出 Excel”链接总是带合法条件，正常使用走不到这里（`evidence/P01-statement-permissions-and-query-api.json` 的 `ac103_export_html`）。
3. 财务在浏览器打开寄养单清单导出地址看到的是现有的“只有主管能导出寄养单清单”页面（FR-051 要求沿用），这张旧页面的导航里有“新建寄养单”、说明写“前台账号的列表上没有…”，对财务的措辞不完全贴切（`evidence/P29-fin-orders-export-url.png`）。
4. 对账单组小标题的号段写全号（“JY26QV0001～JY26QV0017”），原型写简号（“JY26QS0369～0423”），只是写法不同。
5. 一起结账页“出园日”日期框在无界面 Chromium 中按浏览器区域显示为“11/20/2026”，这是浏览器自带日期框的呈现。
6. 公开接口没有删除入口，本次造的 QV、QW、E2ESUP 数据留在测试环境中（见“造数”）。

## 冒烟的挑选与确认

- 挑选（本次端到端用例中两条主路径，单独运行用时短；实现报告记 14 个“005 ”用例合计约 11 秒）：
  - “005 AC3、AC4 对账单应收与拆分”：`npx playwright test -c tests/e2e/playwright.config.mjs -g "005 AC3"`
  - “005 一起结账（joint.spec）”：`npx playwright test -c tests/e2e/playwright.config.mjs joint.spec`
- 更新与去掉：输入 `implementation.smokeUpdates` 为空，没有要确认的冒烟用例更新，也没有要去掉的用例。

## 汇总

| 结论 | 条目 |
| --- | --- |
| 达标 | AC1～AC8、AC10～AC13、AC-101～AC-110、LF-001～LF-018（共 40 条） |
| 不达标 | 无 |
| 无法验证 | AC9（测试缺口：核验环境没有 Excel，无法确认“用 Excel 能直接打开”与 Excel 中的显示格式；文件内容、结构与屏幕一致均已核对） |

没有发现产品缺陷。AC-110 依赖“平台日志副本与服务原始输出一致”的假设。
