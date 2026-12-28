// 接口层输入检查（编码计划 6.1“请求体字段的类型检查”）：先查 JSON 类型与形状，
// 再交给现有登记规则 orderProblems / 领域规则，最后查日历日期。只拒收页面发不出的类型，不收紧正常取值。

import { orderProblems } from '../orders.mjs';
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

// 新建寄养单（6.3）
export function parseNewOrder(body) {
  const typeProblems = [];
  const typeBad = new Set();
  const checked = {};
  for (const field of ['id', 'nursery']) {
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
  if (problems.length) return { problems };
  return {
    problems: [],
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

// 续寄：有问题的字段在 value 中为 undefined，后续规则跳过它
export function parseRenewal(body) {
  const problems = [];
  const value = {};
  const newId = body.newId;
  if (newId === undefined || newId === null || newId === '') problems.push({ field: 'newId', message: '缺少 续寄单号' });
  else if (typeof newId !== 'string') problems.push({ field: 'newId', message: '续寄单号 必须是文字' });
  else value.newId = newId;
  for (const [field, label] of [['renewDate', '续寄日'], ['pickupDate', '新的约定取回日']]) {
    const r = parseDateField(body[field], field, label);
    if (r.problem) problems.push(r.problem);
    else value[field] = r.value;
  }
  return { problems, value };
}

export function parseLogin(body) {
  const problems = [];
  if (typeof body.login !== 'string' || body.login === '') problems.push({ field: 'login', message: '请填写账号' });
  if (typeof body.password !== 'string' || body.password === '') problems.push({ field: 'password', message: '请填写密码' });
  return problems.length ? { problems } : { problems: [], value: { login: body.login, password: body.password } };
}
