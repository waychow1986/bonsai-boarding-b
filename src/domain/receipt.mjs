// 007 交接凭条（编码计划第 3 节）：能否生成、详情页入口的说明、凭条视图与文件名。纯函数，不访问数据库。
// 可以生成的状态取 rules.mjs 的 ALLOWED（isAllowed('receipt', …)），这里只生成规格定死的文字（FR-003、FR-026）。

import { maskPhone } from './customer.mjs';
import { isAllowed } from './rules.mjs';

export const RECEIPT_ROLES = ['frontdesk', 'supervisor'];

const ROLE_MESSAGE = '只有前台和主管能生成交接凭条';

// 不能生成的原因，按“财务 → 已结束 → 已作废”取第一条（FR-026、A-3）；可以生成时为 null。
// status 为 currentStatus(order, today)；order 只用到 checkedOutOn（有出园日写“已出园”，否则“已续寄”，D5）
export function receiptBlock(role, status, order) {
  if (!RECEIPT_ROLES.includes(role)) return { kind: 'role', message: ROLE_MESSAGE };
  if (isAllowed('receipt', status)) return null;
  if (status === 'voided') return { kind: 'voided', message: '这张寄养单已作废，不能生成交接凭条' };
  const how = order.checkedOutOn ? '已出园' : '已续寄';
  return { kind: 'closed', message: `这张寄养单已结束（${how}），不能生成交接凭条` };
}

// 详情页页头的入口（FR-002、FR-003）：只看状态，不看角色（D4）
export function receiptEntry(status) {
  if (isAllowed('receipt', status)) return { canGenerate: true, disabledReason: null };
  return {
    canGenerate: false,
    disabledReason: status === 'voided' ? '已作废的寄养单不能生成交接凭条' : '已结束的寄养单不能生成交接凭条',
  };
}

export function receiptFileName(id) {
  return `${id}_hx.html`;
}

// 凭条视图（编码计划 4.2 的 receipt 字段）：电话在这里脱敏，页面与文件都拿不到完整号码（FR-017）
export function receiptView(order, pots, account, today) {
  const sorted = [...pots].sort((a, b) => a.position - b.position);
  return {
    id: order.id,
    pickupDate: order.pickupDate,
    checkIn: order.checkIn,
    nursery: order.nursery,
    customer: order.customerName ? { name: order.customerName, phone: maskPhone(order.customerPhone) } : null,
    potCount: sorted.length,
    pots: sorted.map((p) => ({ position: p.position, diameterCm: p.diameterCm })),
    issuedOn: today,
    issuedBy: { name: account.name },
  };
}
