// 几张单一起结账的条件与编号（005 编码计划 4.3）。纯函数：order 与 from 是 repo.findOrder 读出的单（带参展暂停）。

import { checkoutProblems } from './rules.mjs';
import { currentStatus } from './status.mjs';

// 3-4-4 分段（与页面显示相同）
export const phone344 = (p) => `${p.slice(0, 3)} ${p.slice(3, 7)} ${p.slice(7)}`;

// 不能一起结的原因（文字）或 null，按顺序取第一条；对 from 自己只查 1、4～6（FR-043）
export function jointProblem(order, from, date, today) {
  const self = order.id === from.id;
  if (!order.customerPhone) return '这张单没有客户信息，不能一起结账；补填客户信息后可以';
  if (!self && order.customerPhone !== from.customerPhone) {
    return from.customerPhone
      ? `客户电话与 ${from.id}（${phone344(from.customerPhone)}）不同，不能一起结账`
      : `客户电话与 ${from.id} 不同，不能一起结账`;
  }
  if (!self && order.nursery !== from.nursery) return `在 ${order.nursery} 苗圃，与这次结账的 ${from.nursery} 苗圃不同，不能一起结账`;
  const status = currentStatus(order, today);
  if (status === 'voided') return '已作废，不能登记出园';
  if (status === 'closed') return '已结束，不能再登记出园';
  const problems = checkoutProblems(date, order, today);
  return problems.length ? problems.map((p) => p.message).join('；') : null;
}

// 编号：HJ + 出园日年份两位 + 苗圃代码 + 流水（至少三位，超过 999 按实际位数，A-4）
export const jointPrefix = (nursery, date) => `HJ${date.slice(2, 4)}${nursery}`;
export const jointNumber = (prefix, serial) => `${prefix}${String(serial).padStart(3, '0')}`;
