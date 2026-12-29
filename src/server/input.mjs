// 接口层输入检查（编码计划 6.1“请求体字段的类型检查”）：先查 JSON 类型与形状，
// 再交给现有登记规则 orderProblems / 领域规则，最后查日历日期。只拒收页面发不出的类型，不收紧正常取值。

import { orderProblems } from '../orders.mjs';
import { customerProblems } from '../domain/customer.mjs';
import { isCalendarDate } from '../domain/dates.mjs';
import { toPlainDecimal } from '../domain/decimal.mjs';

const DATE_SHAPE = /^\d{4}-\d{2}-\d{2}$/;
const PLAIN_NUMBER = /^\d+(\.\d+)?$/;
const POT_MESSAGE = '每盆要有大于 0 的盆径和日单价';

const isAbsent = (v) => v === undefined || v === null || v === '';
const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

// 盆径、日单价：有限的 JSON 数字或普通十进制文字 → 普通十进制文字；否则 null
function potNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? toPlainDecimal(v) : null;
  if (typeof v === 'string' && PLAIN_NUMBER.test(v)) return v;
  return null;
}

function isPositiveDecimal(text) {
  return !text.startsWith('-') && /[1-9]/.test(text);
}

// 新建寄养单（6.3）：单号由系统给（002 FR-033），请求里带了 id 也不使用、不报错（A-4）。
// 客户姓名、电话必填（004 FR-002），问题与其他字段一并列出，客户两项在前（004 编码计划 5.2）
export function parseNewOrder(body) {
  const { id: _ignored, customerName, customerPhone, ...rest } = body;
  const c = customerProblems({ customerName, customerPhone });
  const r = parseOrderBody(rest, ['nursery']);
  // src/orders.mjs 的登记规则仍要求 id：把它的问题过滤掉（002 编码计划 T-3）
  const problems = [...c.problems, ...r.problems.filter((p) => p.field !== 'id')];
  if (problems.length) return { problems };
  const { id: _, ...value } = r.value;
  return { problems: [], value: { ...value, customer: c.value } };
}

// 补填或修改客户信息：{ customerName, customerPhone }（004 编码计划 5.3）
export function parseCustomer(body) {
  return customerProblems({ customerName: body.customerName, customerPhone: body.customerPhone });
}

// 测试环境专用的旧单造数入口：规则同上线前的新建（单号必填、文字，002 编码计划 7.3）
export function parseLegacyOrder(body, { today = null } = {}) {
  const r = parseOrderBody(body, ['id', 'nursery']);
  const co = parseLegacyCheckOut(body, today);
  const problems = [...r.problems, ...co.problems];
  return problems.length ? { problems } : { problems: [], value: { ...r.value, checkOut: co.value } };
}

// 旧单造数的可选 checkOut: { date }：造“本次上线前已出园结算”的单子（003 编码计划 4.4）
const LEGACY_CHECKOUT_BEFORE = '2027-03-01';
function parseLegacyCheckOut(body, today) {
  const v = body.checkOut;
  if (isAbsent(v)) return { problems: [], value: null };
  if (!isPlainObject(v)) return { problems: [{ field: 'checkOut', message: 'checkOut 必须是对象' }] };
  const date = v.date;
  if (isAbsent(date)) return { problems: [{ field: 'checkOut.date', message: '缺少 checkOut.date' }] };
  if (typeof date !== 'string' || !isCalendarDate(date)) return { problems: [{ field: 'checkOut.date', message: 'checkOut.date 不是 YYYY-MM-DD 格式' }] };
  const problems = [];
  if (typeof body.checkIn === 'string' && isCalendarDate(body.checkIn) && date < body.checkIn) {
    problems.push({ field: 'checkOut.date', message: '出园日不能早于进园日' });
  }
  if (today && date > today) problems.push({ field: 'checkOut.date', message: '出园日不能晚于今天' });
  if (date >= LEGACY_CHECKOUT_BEFORE) problems.push({ field: 'checkOut.date', message: '上线前已结算的出园日必须早于 2027-03-01' });
  return problems.length ? { problems } : { problems: [], value: { date } };
}

function parseOrderBody(body, textFields) {
  const typeProblems = [];
  const typeBad = new Set();
  const checked = {};
  for (const field of textFields) {
    const v = body[field];
    if (!isAbsent(v) && typeof v !== 'string') {
      typeBad.add(field);
      typeProblems.push({ field, message: `${field} 必须是文字` });
    } else checked[field] = v;
  }
  for (const field of ['orderedOn', 'checkIn', 'pickupDate']) {
    const v = body[field];
    // 非文字，或形状对、日历上不存在（D-3）：只报格式问题，不再跑先后顺序规则
    if ((!isAbsent(v) && typeof v !== 'string') || (typeof v === 'string' && DATE_SHAPE.test(v) && !isCalendarDate(v))) {
      typeBad.add(field);
      typeProblems.push({ field, message: `${field} 不是 YYYY-MM-DD 格式` });
    } else checked[field] = v;
  }

  const badPots = new Set();
  let pots = body.pots;
  if (Array.isArray(pots) && pots.length > 0) {
    pots = pots.map((pot, i) => {
      if (!isPlainObject(pot)) {
        badPots.add(i);
        return null;
      }
      const diameterCm = potNumber(pot.diameterCm);
      const dailyPrice = potNumber(pot.dailyPrice);
      if (diameterCm === null || dailyPrice === null || !isPositiveDecimal(diameterCm) || !isPositiveDecimal(dailyPrice)) {
        badPots.add(i);
        return null;
      }
      return { diameterCm, dailyPrice };
    });
  }
  checked.pots = pots;

  // 现有规则：有类型问题的字段不再参与（传 undefined 后把它的“缺少”问题去掉）
  const ruleProblems = orderProblems(checked).filter((p) => !typeBad.has(p.field));
  const problems = [...typeProblems, ...ruleProblems];
  const usable = problems.every((p) => p.field === 'id');
  if (!usable) return { problems };
  return {
    problems,
    value: {
      id: checked.id,
      nursery: checked.nursery,
      orderedOn: checked.orderedOn,
      checkIn: checked.checkIn,
      pickupDate: checked.pickupDate,
      pots: pots.map((pot, i) => ({ position: i + 1, ...pot })),
    },
  };
}

// 单个日期字段：通知日期、出园日、续寄日、新的约定取回日
export function parseDateField(value, field, label) {
  if (value === undefined || value === null || value === '') return { problem: { field, message: `缺少 ${label}` } };
  if (typeof value !== 'string' || !isCalendarDate(value)) return { problem: { field, message: `${label} 不是 YYYY-MM-DD 格式` } };
  return { value };
}

export function parseNotice(body) {
  const r = parseDateField(body.date, 'date', '通知日期');
  return r.problem ? { problems: [r.problem] } : { problems: [], value: { date: r.value } };
}

export function parseCheckout(body) {
  const r = parseDateField(body.date, 'date', '出园日');
  return r.problem ? { problems: [r.problem] } : { problems: [], value: { date: r.value } };
}

// 续寄：有问题的字段在 value 中为 undefined，后续规则跳过它。续寄单号由系统给，带了 newId 也不使用（002 FR-034）
export function parseRenewal(body) {
  const problems = [];
  const value = {};
  for (const [field, label] of [['renewDate', '续寄日'], ['pickupDate', '新的约定取回日']]) {
    const r = parseDateField(body[field], field, label);
    if (r.problem) problems.push(r.problem);
    else value[field] = r.value;
  }
  return { problems, value };
}

function parseDates(body, fields) {
  const problems = [];
  const value = {};
  for (const [field, label] of fields) {
    const r = parseDateField(body[field], field, label);
    if (r.problem) problems.push(r.problem);
    else value[field] = r.value;
  }
  return problems.length ? { problems } : { problems: [], value };
}

// 登记参展暂停：{ start, end }
export function parsePause(body) {
  return parseDates(body, [['start', '开始日期'], ['end', '回园日期']]);
}

// 修改回园日期：{ end }
export function parsePauseEnd(body) {
  return parseDates(body, [['end', '新的回园日期']]);
}

// 作废：{ reason }，去掉首尾空白后的长度在领域规则 voidReasonProblems 中判断
export function parseVoid(body) {
  const v = body.reason;
  if (v === undefined || v === null || v === '') return { problems: [{ field: 'reason', message: '请填写作废原因' }] };
  if (typeof v !== 'string') return { problems: [{ field: 'reason', message: '作废原因 必须是文字' }] };
  return { problems: [], value: { reason: v } };
}

// 转苗圃：{ nursery }，是否为已有苗圃、是否与当前相同在接口层对照数据判断
export function parseMove(body) {
  const v = body.nursery;
  if (v === undefined || v === null || v === '') return { problems: [{ field: 'nursery', message: '缺少 转入苗圃' }] };
  if (typeof v !== 'string') return { problems: [{ field: 'nursery', message: '转入苗圃 必须是文字' }] };
  return { problems: [], value: { nursery: v } };
}

export function parseLogin(body) {
  const problems = [];
  if (typeof body.login !== 'string' || body.login === '') problems.push({ field: 'login', message: '请填写账号' });
  if (typeof body.password !== 'string' || body.password === '') problems.push({ field: 'password', message: '请填写密码' });
  return problems.length ? { problems } : { problems: [], value: { login: body.login, password: body.password } };
}

// 测试环境专用“用掉一个单号”造数入口：{ nursery, orderedOn }，检查同新建的这两个字段（005 编码计划 9.3）
export function parseUsedSerial(body) {
  const problems = [];
  const { nursery, orderedOn } = body;
  if (isAbsent(nursery)) problems.push({ field: 'nursery', message: '缺少 nursery' });
  else if (typeof nursery !== 'string') problems.push({ field: 'nursery', message: 'nursery 必须是文字' });
  if (isAbsent(orderedOn)) problems.push({ field: 'orderedOn', message: '缺少 orderedOn' });
  else if (typeof orderedOn !== 'string' || !isCalendarDate(orderedOn)) problems.push({ field: 'orderedOn', message: 'orderedOn 不是 YYYY-MM-DD 格式' });
  return problems.length ? { problems } : { problems: [], value: { nursery, orderedOn } };
}
