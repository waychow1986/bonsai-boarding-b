// 其他操作的规则（编码计划 3.4）：输入已经过接口层的类型与日历日期检查（src/server/input.mjs）。
// 返回 [{ field, message }]；前提状态不满足时由 stateConflict 给出 409 的说明。

import { pauseDateProblem } from './pauses.mjs';
import { currentStatus, STATUS_LABELS } from './status.mjs';

const ACTION_NAMES = {
  notice: '记录通知',
  checkout: '登记出园',
  renew: '续寄',
  transfer: '转待处置',
  pause: '登记参展暂停',
  pauseEdit: '修改参展暂停',
  pauseCancel: '撤销参展暂停',
  void: '作废',
  move: '转苗圃',
  receipt: '生成交接凭条',
};

const OPEN = ['boarding', 'awaiting_pickup', 'custody', 'pending_disposal'];

const ALLOWED = {
  notice: OPEN,
  checkout: OPEN,
  renew: ['awaiting_pickup', 'custody', 'pending_disposal'],
  transfer: OPEN,
  pause: ['boarding', 'awaiting_pickup', 'custody'],
  pauseEdit: OPEN,
  pauseCancel: OPEN,
  void: OPEN,
  move: OPEN,
  // 007：生成交接凭条（编码计划第 2 节第 0 步、D10）
  receipt: OPEN,
};

export const VOID_REASON_MAX = 200;

// 某操作在这个状态下是否可办（007 编码计划 D10：凭条可否生成也由这张表推出）
export function isAllowed(action, status) {
  return ALLOWED[action].includes(status);
}

// 前提状态不满足时返回说明，否则 null
export function stateConflict(action, status) {
  if (ALLOWED[action].includes(status)) return null;
  if (status === 'voided') return `该单已作废，不能${ACTION_NAMES[action]}`;
  if (status === 'closed') return `该单已结束，不能${ACTION_NAMES[action]}`;
  const tail = action === 'pause' ? '（只受理在养、待取、代管的单子）' : '';
  return `该单当前状态是“${STATUS_LABELS[status]}”，不能${ACTION_NAMES[action]}${tail}`;
}

// 作废原因：去掉首尾空白后 1～200 个字（按 Unicode 码点计）
export function voidReasonProblems(text) {
  const trimmed = text.trim();
  if (!trimmed) return [{ field: 'reason', message: '请填写作废原因' }];
  const n = [...trimmed].length;
  if (n > VOID_REASON_MAX) return [{ field: 'reason', message: `作废原因最多 ${VOID_REASON_MAX} 字，现在 ${n} 字` }];
  return [];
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
  const pause = pauseDateProblem(order, date, '出园日');
  if (pause) problems.push({ field: 'date', message: pause });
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
    const pause = pauseDateProblem(order, renewDate, '续寄日');
    if (pause) problems.push({ field: 'renewDate', message: pause });
  }
  if (renewDate !== undefined && pickupDate !== undefined && pickupDate < renewDate) {
    problems.push({ field: 'pickupDate', message: '新的约定取回日不能早于续寄日' });
  }
  return problems;
}

export const FINANCE_READ_ONLY = '财务账号只能查看，不能办理寄养单的操作';

export function allowedActions(order, today, role) {
  // 财务全部不可办（005 FR-050）；字段与前台、主管相同，不新增
  if (role === 'finance') {
    return {
      canCheckOut: false,
      canNotice: false,
      canRenew: false,
      canTransfer: false,
      transferDisabledReason: FINANCE_READ_ONLY,
      canPause: false,
      pauseDisabledReason: FINANCE_READ_ONLY,
      canVoid: false,
      voidDisabledReason: FINANCE_READ_ONLY,
      canMove: false,
      moveDisabledReason: FINANCE_READ_ONLY,
    };
  }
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
    ...permission('pause', status),
    canVoid: isSupervisor && stateConflict('void', status) === null,
    voidDisabledReason: isSupervisor ? stateConflict('void', status) : '只有主管能作废',
    ...permission('move', status),
  };
}

function permission(action, status) {
  const reason = stateConflict(action, status);
  const key = action[0].toUpperCase() + action.slice(1);
  return { [`can${key}`]: reason === null, [`${action}DisabledReason`]: reason };
}
