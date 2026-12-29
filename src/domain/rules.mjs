// 其他操作的规则（编码计划 3.4）：输入已经过接口层的类型与日历日期检查（src/server/input.mjs）。
// 返回 [{ field, message }]；前提状态不满足时由 stateConflict 给出 409 的说明。

import { currentStatus, STATUS_LABELS } from './status.mjs';

const ACTION_NAMES = {
  notice: '记录通知',
  checkout: '登记出园',
  renew: '续寄',
  transfer: '转待处置',
};

const ALLOWED = {
  notice: ['boarding', 'awaiting_pickup', 'custody', 'pending_disposal'],
  checkout: ['boarding', 'awaiting_pickup', 'custody', 'pending_disposal'],
  renew: ['awaiting_pickup', 'custody', 'pending_disposal'],
  transfer: ['boarding', 'awaiting_pickup', 'custody', 'pending_disposal'],
};

// 前提状态不满足时返回说明，否则 null
export function stateConflict(action, status) {
  if (ALLOWED[action].includes(status)) return null;
  if (status === 'closed') return `该单已结束，不能${ACTION_NAMES[action]}`;
  return `该单当前状态是“${STATUS_LABELS[status]}”，不能${ACTION_NAMES[action]}`;
}

export function noticeProblems(date, order, today) {
  const problems = [];
  if (date < order.checkIn) problems.push({ field: 'date', message: '通知日期不能早于进园日' });
  if (date > today) problems.push({ field: 'date', message: '通知日期不能晚于今天' });
  return problems;
}

export function checkoutProblems(date, order, today) {
  const problems = [];
  if (date < order.checkIn) problems.push({ field: 'date', message: '出园日不能早于进园日' });
  if (date > today) problems.push({ field: 'date', message: '出园日不能晚于今天' });
  // 已转待处置的单子出园日不早于转待处置日（DC-HT-DLV-20261228-194A8BF0C014-0002）
  if (order.transferredOn && date < order.transferredOn) problems.push({ field: 'date', message: '出园日不能早于转待处置日' });
  return problems;
}

// input：{ renewDate, pickupDate }，各自可能已因类型问题为 undefined（此时不再判断与它有关的规则）
export function renewalProblems(input, order, today) {
  const problems = [];
  const { renewDate, pickupDate } = input;
  if (renewDate !== undefined) {
    if (renewDate < order.pickupDate) problems.push({ field: 'renewDate', message: '续寄日不能早于原单约定取回日' });
    if (renewDate > today) problems.push({ field: 'renewDate', message: '续寄日不能晚于今天' });
    if (order.transferredOn && renewDate < order.transferredOn) problems.push({ field: 'renewDate', message: '续寄日不能早于转待处置日' });
  }
  if (renewDate !== undefined && pickupDate !== undefined && pickupDate < renewDate) {
    problems.push({ field: 'pickupDate', message: '新的约定取回日不能早于续寄日' });
  }
  return problems;
}

export function allowedActions(order, today, role) {
  const status = currentStatus(order, today);
  const isSupervisor = role === 'supervisor';
  let transferDisabledReason = null;
  if (!isSupervisor) transferDisabledReason = '只有主管能转待处置';
  else if (status !== 'custody') transferDisabledReason = '只有“代管”的单子才能转待处置';
  return {
    canCheckOut: stateConflict('checkout', status) === null,
    canNotice: stateConflict('notice', status) === null,
    canRenew: stateConflict('renew', status) === null,
    canTransfer: isSupervisor && status === 'custody',
    transferDisabledReason,
  };
}
