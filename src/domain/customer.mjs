// 寄养单客户信息（004 编码计划第 4 节）：电话规范化、姓名与电话校验、电话查询条件、导出用的脱敏。
// 新建与补填/修改共用同一套校验；页面 public/app.js 为即时提示做同样的检查，保存以这里为准。
// 消息不含用户输入的原值，只含长度（SP-3）。

export const NAME_MAX = 50;

// 去掉首尾空白，再去掉中间的空白字符与短横线（人的答案 R4）
export function normalizePhone(text) {
  return String(text ?? '').trim().replace(/[\s-]/g, '');
}

const isAbsent = (v) => v === undefined || v === null;

function nameProblem(v) {
  if (isAbsent(v)) return '请填写客户姓名';
  if (typeof v !== 'string') return '客户姓名 必须是文字';
  const t = v.trim();
  if (!t) return '请填写客户姓名';
  const n = [...t].length;
  if (n > NAME_MAX) return `客户姓名最多 ${NAME_MAX} 个字，现在是 ${n} 个字`;
  return null;
}

function phoneProblem(v) {
  if (isAbsent(v)) return '请填写客户电话';
  if (typeof v !== 'string') return '客户电话 必须是文字';
  const t = normalizePhone(v);
  if (!t) return '请填写客户电话';
  if (!/^\d+$/.test(t)) return '客户电话只能填数字';
  if (t.length !== 11) return `客户电话应为 11 位手机号，现在是 ${t.length} 位`;
  if (t[0] !== '1') return '客户电话应为 1 开头的 11 位手机号';
  return null;
}

// → { problems: [{ field, message }], value?: { name, phone } }；两项的问题都列出（先姓名后电话）
export function customerProblems({ customerName, customerPhone } = {}) {
  const problems = [];
  const np = nameProblem(customerName);
  if (np) problems.push({ field: 'customerName', message: np });
  const pp = phoneProblem(customerPhone);
  if (pp) problems.push({ field: 'customerPhone', message: pp });
  if (problems.length) return { problems };
  return { problems: [], value: { name: customerName.trim(), phone: normalizePhone(customerPhone) } };
}

// 电话查询条件：4 位数字按末 4 位，11 位数字按完整号码
export function phoneQuery(text) {
  const t = normalizePhone(text);
  if (!t) return { empty: true };
  if (/^\d{11}$/.test(t)) return { mode: 'full', digits: t };
  if (/^\d{4}$/.test(t)) return { mode: 'last4', digits: t };
  return { invalid: true };
}

// 导出文件中的手机号脱敏（组织约定）：前 3 位 + **** + 后 4 位；没有时为空。各导出共用
export function maskPhone(phone) {
  if (!phone) return '';
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

// 补填/修改：规范化后的新值与单子现有的姓名、电话都相同（人的答案 R8）
export function sameCustomer(order, value) {
  return order.customerName === value.name && order.customerPhone === value.phone;
}
