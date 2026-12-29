// 寄养单状态（编码计划 3.1；002 编码计划 4.2；003 编码计划 3.2）。状态不入库，按“今天”与今天适用的口径计算。
// order 的字段：checkIn、pickupDate、checkedOutOn、renewedTo、transferredOn（日期为 YYYY-MM-DD 或 null），
// 以及可选的 pauses（参展暂停，缺省为空）与 voidedOn（作废日期，缺省为 null）。

import { addDays } from './dates.mjs';
import { activePauses } from './pauses.mjs';
import { requireRule, ruleFor } from './rulebook.mjs';

export const STATUSES = ['boarding', 'awaiting_pickup', 'custody', 'pending_disposal', 'closed', 'voided'];

export const STATUS_LABELS = {
  boarding: '在养',
  awaiting_pickup: '待取',
  custody: '代管',
  pending_disposal: '待处置',
  closed: '已结束',
  voided: '已作废',
};

export const SURCHARGED = new Set(['custody', 'pending_disposal']);

export const REQUIRED_CUSTODY_DAY = 31;

function pausedTest(order) {
  const list = activePauses(order);
  return (day) => list.some((p) => p.start <= day && day <= p.end);
}

// 从 from 起（含）数第 n 个不在暂停期间的日子
function nthUnpaused(from, n, paused) {
  let day = from;
  let count = 0;
  for (;;) {
    if (!paused(day)) {
      count += 1;
      if (count === n) return day;
    }
    day = addDays(day, 1);
  }
}

// 约定取回日当天起为待取
export function pickupFrom(order) {
  return order.pickupDate;
}

// 以下几个函数的 rule 为口径（src/domain/rulebook.mjs），必须传入（003 编码计划 3.2、T-2）。

// 不考虑暂停时的代管起始日：原口径为约定取回日 + 8 天，新口径 + 6 天（显示“原来的日期”用）
export function plainCustodyFrom(order, rule) {
  return addDays(order.pickupDate, requireRule(rule).custodyAfterDays + 1);
}

// 不考虑暂停时最早可转待处置日：原口径 + 38 天，新口径 + 36 天
export function plainEarliestTransferDate(order, rule) {
  return addDays(order.pickupDate, requireRule(rule).custodyAfterDays + REQUIRED_CUSTODY_DAY);
}

// 约定取回日之后不在暂停期间的日子满 custodyAfterDays 天（原口径 7、新口径 5）后，下一天起为代管
export function custodyFrom(order, rule) {
  const last = nthUnpaused(addDays(order.pickupDate, 1), requireRule(rule).custodyAfterDays, pausedTest(order));
  return addDays(last, 1);
}

// 第 31 个不在暂停期间的代管养护日起可以转待处置
export function earliestTransferDate(order, rule) {
  return nthUnpaused(custodyFrom(order, rule), REQUIRED_CUSTODY_DAY, pausedTest(order));
}

export function currentStatus(order, today) {
  if (order.voidedOn) return 'voided';
  if (order.checkedOutOn || order.renewedTo) return 'closed';
  if (order.transferredOn) return 'pending_disposal';
  if (today >= custodyFrom(order, ruleFor(today))) return 'custody';
  if (today >= order.pickupDate) return 'awaiting_pickup';
  return 'boarding';
}

// 某一个养护日的状态（计价用）。暂停不改变某天的状态（FR-021）。
// custodyStart 为按结算口径算好的代管起始日，必须传入
export function dayStatus(order, day, custodyStart) {
  if (!custodyStart) throw new Error('缺少代管起始日');
  if (order.transferredOn && day >= order.transferredOn) return 'pending_disposal';
  if (day >= custodyStart) return 'custody';
  if (day >= order.pickupDate) return 'awaiting_pickup';
  return 'boarding';
}

// 今天是第几个代管养护日（不含暂停日，可以为 0）；还没进入代管时为 null。
// 按今天适用的口径的代管起始日数起，3 月 1 日以前的非暂停日也计入（FR-041）
export function custodyDayNumber(order, today) {
  const start = custodyFrom(order, ruleFor(today));
  if (today < start) return null;
  const paused = pausedTest(order);
  let n = 0;
  for (let day = start; day <= today; day = addDays(day, 1)) if (!paused(day)) n += 1;
  return n;
}
