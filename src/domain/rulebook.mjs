// 计费与代管的两版口径（003 编码计划 3.1，规格第 3 节、FR-001～FR-003）。
// 两版只有“大盆界线”和“约定取回日之后第几个非暂停养护日的下一天起代管”不同；
// 其余规则（大盆 1.5 倍、加价 ×2、第 31 个代管养护日、通知条件、3 天保底、取整、暂停规矩）两版相同，不放在这里。
// 分界日写死在代码里，不做配置、不提供切换（意图不做第 3 条，T-1）。

export const SWITCH_DATE = '2027-03-01'; // 苗圃所在地日历日；含当天起为新口径

export const RULES = Object.freeze({
  original: Object.freeze({ version: 'original', label: '原口径（2027年3月1日前）', largePotCm: '40', custodyAfterDays: 7 }),
  new: Object.freeze({ version: 'new', label: '新口径（2027年3月1日起）', largePotCm: '35', custodyAfterDays: 5 }),
});

// date 为 YYYY-MM-DD（判断日：今天、出园日、链尾出园日或续寄日），按文字比较
export function ruleFor(date) {
  if (typeof date !== 'string' || !date) throw new Error('缺少判断日');
  return date >= SWITCH_DATE ? RULES.new : RULES.original;
}

export function ruleByVersion(version) {
  const rule = RULES[version];
  if (!rule) throw new Error(`未知口径：${version}`);
  return rule;
}

// 接口用的口径对象 RuleView（编码计划 4.1）
export function ruleView(rule) {
  return { version: rule.version, label: rule.label, largePotCm: rule.largePotCm, custodyNthDay: rule.custodyAfterDays + 1 };
}

// 口径参数必填（T-2）：漏传时抛错，避免某处静默沿用某一版
export function requireRule(rule) {
  if (!rule || typeof rule.custodyAfterDays !== 'number' || typeof rule.largePotCm !== 'string') throw new Error('缺少口径');
  return rule;
}
