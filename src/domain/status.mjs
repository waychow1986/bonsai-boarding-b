// 寄养单状态（编码计划 3.1）。状态不入库，按“今天”计算。
// order 的字段：checkIn、pickupDate、checkedOutOn、renewedTo、transferredOn（日期为 YYYY-MM-DD 或 null）。

import { addDays, daysBetween } from './dates.mjs';

export const STATUSES = ['boarding', 'awaiting_pickup', 'custody', 'pending_disposal', 'closed'];

export const STATUS_LABELS = {
  boarding: '在养',
  awaiting_pickup: '待取',
  custody: '代管',
  pending_disposal: '待处置',
  closed: '已结束',
};

export const SURCHARGED = new Set(['custody', 'pending_disposal']);

// 约定取回日当天起为待取
export function pickupFrom(order) {
  return order.pickupDate;
}

// 约定取回日之后第 8 个养护日起为代管
export function custodyFrom(order) {
  return addDays(order.pickupDate, 8);
}

// 第 31 个代管养护日起可以转待处置
export function earliestTransferDate(order) {
  return addDays(order.pickupDate, 38);
}

export function currentStatus(order, today) {
  if (order.checkedOutOn || order.renewedTo) return 'closed';
  if (order.transferredOn) return 'pending_disposal';
  if (today >= custodyFrom(order)) return 'custody';
  if (today >= order.pickupDate) return 'awaiting_pickup';
  return 'boarding';
}

// 某一个养护日的状态（计价用，FR-042）
export function dayStatus(order, day) {
  if (order.transferredOn && day >= order.transferredOn) return 'pending_disposal';
  if (day >= custodyFrom(order)) return 'custody';
  if (day >= order.pickupDate) return 'awaiting_pickup';
  return 'boarding';
}

// 今天是第几个代管养护日；还没进入代管时为 null
export function custodyDayNumber(order, today) {
  const n = daysBetween(custodyFrom(order), today) + 1;
  return n >= 1 ? n : null;
}
