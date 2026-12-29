// 参展暂停的规矩与日期推算（002 编码计划 4.1）。
// order.pauses：[{ id, start, end, cancelled: {…} | null }]，字段缺省按空数组处理；“未撤销的暂停”简称 active。

import { daysBetween, formatFull, formatRange } from './dates.mjs';

export const MAX_PAUSE_DAYS = 14;
export const MAX_PAUSES_PER_YEAR = 2;

const byStart = (a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : Number(a.id) - Number(b.id));

export function activePauses(order) {
  return (order.pauses ?? []).filter((p) => !p.cancelled).sort(byStart);
}

// 覆盖 day 的那条 active 暂停，没有时为 null
export function pauseOn(order, day) {
  return activePauses(order).find((p) => p.start <= day && day <= p.end) ?? null;
}

// 首尾两天都算
export function pauseDays(p) {
  return daysBetween(p.start, p.end) + 1;
}

// 同一开始年份的 active 暂停中的序号（1 或 2）；已撤销的为 null
export function yearIndex(order, p) {
  if (p.cancelled) return null;
  const year = p.start.slice(0, 4);
  const same = activePauses(order).filter((x) => x.start.slice(0, 4) === year);
  const i = same.findIndex((x) => String(x.id) === String(p.id));
  return i < 0 ? null : i + 1;
}

export function pauseState(p, today) {
  if (p.cancelled) return 'cancelled';
  if (today < p.start) return 'upcoming';
  if (today <= p.end) return 'active';
  return 'returned';
}

// 登记或修改的暂停是否合规矩，一次列全（FR-003～FR-007）。excludeId：修改时排除的本条暂停
export function pauseProblems(order, { start, end }, excludeId = null) {
  const problems = [];
  const others = activePauses(order).filter((p) => excludeId === null || String(p.id) !== String(excludeId));
  if (start < order.checkIn) problems.push({ field: 'start', message: `开始日期不能早于进园日（${formatFull(order.checkIn)}）` });
  if (end <= start) problems.push({ field: 'end', message: '回园日期必须晚于开始日期' });
  else {
    const n = daysBetween(start, end) + 1;
    if (n > MAX_PAUSE_DAYS) problems.push({ field: 'end', message: `从开始日到回园日共 ${n} 天（首尾两天都算），单次暂停最多 ${MAX_PAUSE_DAYS} 天` });
  }
  const year = start.slice(0, 4);
  const sameYear = others.filter((p) => p.start.slice(0, 4) === year);
  if (sameYear.length >= MAX_PAUSES_PER_YEAR) {
    const list = sameYear.map((p) => formatRange(p.start, p.end)).join('；');
    problems.push({ field: 'start', message: `这张单 ${year} 年已暂停 ${sameYear.length} 次（${list}），同一自然年最多 ${MAX_PAUSES_PER_YEAR} 次，按开始日期所在年份计` });
  }
  if (end > start) {
    for (const p of others) {
      if (!(end < p.start || start > p.end)) problems.push({ field: 'end', message: `与已登记的暂停（${formatRange(p.start, p.end)}）日期重叠` });
    }
  }
  return problems;
}

// 出园日、续寄日与 active 暂停的关系（FR-015）；label 为“出园日”或“续寄日”。没有问题返回 null
export function pauseDateProblem(order, date, label) {
  for (const p of activePauses(order)) {
    if (p.start <= date && date <= p.end) return `${label}落在参展暂停期间（${formatRange(p.start, p.end)}），请先撤销这次暂停或修改回园日期`;
    if (date < p.start) return `${formatFull(p.start)}起还有一次已登记的参展暂停，${label}不能早于它的开始日期；盆栽不再回园的，请先撤销这次暂停`;
  }
  return null;
}

// 能修改、撤销时返回 null；否则返回 { code, message, reason? }（FR-008、FR-010；单子状态先于暂停本身判断）
export function editableReason(order, p, today, status) {
  if (status === 'closed') return { code: 'ORDER_STATE_CONFLICT', message: '该单已结束，不能修改参展暂停' };
  if (status === 'voided') return { code: 'ORDER_STATE_CONFLICT', message: '该单已作废，不能修改参展暂停' };
  if (p.cancelled) return { code: 'PAUSE_LOCKED', reason: 'cancelled', message: '这次暂停已撤销，不能再修改或撤销' };
  if (today > p.end) return { code: 'PAUSE_LOCKED', reason: 'returned', message: `回园日期（${formatFull(p.end)}）已过，这次暂停不能再修改或撤销` };
  return null;
}
