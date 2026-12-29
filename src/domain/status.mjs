// 寄养单状态（编码计划 3.1；002 编码计划 4.2）。状态不入库，按“今天”计算。
// order 的字段：checkIn、pickupDate、checkedOutOn、renewedTo、transferredOn（日期为 YYYY-MM-DD 或 null），
// 以及可选的 pauses（参展暂停，缺省为空）与 voidedOn（作废日期，缺省为 null）。

import { addDays } from './dates.mjs';
import { activePauses } from './pauses.mjs';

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

export const CUSTODY_AFTER_DAYS = 7;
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

// 不考虑暂停时的代管起始日：约定取回日之后第 8 天（显示“原来的日期”用）
export function plainCustodyFrom(order) {
  return addDays(order.pickupDate, CUSTODY_AFTER_DAYS + 1);
}

// 不考虑暂停时最早可转待处置日
export function plainEarliestTransferDate(order) {
  return addDays(order.pickupDate, CUSTODY_AFTER_DAYS + REQUIRED_CUSTODY_DAY);
}

// 约定取回日之后不在暂停期间的日子满 7 天后，下一天起为代管（FR-022）
export function custodyFrom(order) {
  const last = nthUnpaused(addDays(order.pickupDate, 1), CUSTODY_AFTER_DAYS, pausedTest(order));
  return addDays(last, 1);
}

// 第 31 个不在暂停期间的代管养护日起可以转待处置（FR-023）
export function earliestTransferDate(order) {
  return nthUnpaused(custodyFrom(order), REQUIRED_CUSTODY_DAY, pausedTest(order));
}

export function currentStatus(order, today) {
  if (order.voidedOn) return 'voided';
  if (order.checkedOutOn || order.renewedTo) return 'closed';
  if (order.transferredOn) return 'pending_disposal';
  if (today >= custodyFrom(order)) return 'custody';
  if (today >= order.pickupDate) return 'awaiting_pickup';
  return 'boarding';
}

// 某一个养护日的状态（计价用）。暂停不改变某天的状态（FR-021）
export function dayStatus(order, day, custodyStart = custodyFrom(order)) {
  if (order.transferredOn && day >= order.transferredOn) return 'pending_disposal';
  if (day >= custodyStart) return 'custody';
  if (day >= order.pickupDate) return 'awaiting_pickup';
  return 'boarding';
}

// 今天是第几个代管养护日（不含暂停日，可以为 0）；还没进入代管时为 null
export function custodyDayNumber(order, today) {
  const start = custodyFrom(order);
  if (today < start) return null;
  const paused = pausedTest(order);
  let n = 0;
  for (let day = start; day <= today; day = addDays(day, 1)) if (!paused(day)) n += 1;
  return n;
}
