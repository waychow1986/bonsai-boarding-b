// 转待处置的条件（编码计划 3.3、规格 FR-060～FR-062）。
// notices：该单自己的通知 [{ date }]；today：苗圃所在地的今天。

import { daysBetween, formatFull, formatMonthDay } from './dates.mjs';
import { ruleFor } from './rulebook.mjs';
import {
  currentStatus, custodyDayNumber, custodyFrom, earliestTransferDate, plainEarliestTransferDate, STATUS_LABELS,
} from './status.mjs';

export const REQUIRED_CUSTODY_DAY = 31;
export const REQUIRED_NOTICES = 2;
export const REQUIRED_NOTICE_GAP = 5;

export const CONDITION_TEXTS = {
  status: '当前状态为代管',
  custodyDays: '代管满 30 个养护日（从第 31 个代管养护日起可转）',
  noticeCount: '取回通知至少 2 次（只计约定取回日当天及之后的）',
  noticeSpan: '最早与最晚两次有效通知相隔不少于 5 天',
};

export function transferCheck(order, notices, today) {
  const status = currentStatus(order, today);
  const label = STATUS_LABELS[status];
  const conditions = [];

  const statusMet = status === 'custody';
  conditions.push({
    key: 'status',
    met: statusMet,
    facts: { status },
    detail: statusMet ? '当前状态是“代管”' : `当前状态是“${label}”，只有“代管”的单子才能转待处置`,
  });

  const rule = ruleFor(today); // 代管起始日与第 31 个代管养护日按今天适用的口径（003 FR-043）
  const start = custodyFrom(order, rule);
  const earliest = earliestTransferDate(order, rule);
  const n = custodyDayNumber(order, today);
  const daysMet = n !== null && n >= REQUIRED_CUSTODY_DAY;
  let daysDetail;
  if (daysMet) daysDetail = `今天是第 ${n} 个代管养护日`;
  else if (n !== null) {
    daysDetail = `代管养护日还没满 30 个：今天是第 ${n} 个，还差 ${REQUIRED_CUSTODY_DAY - n} 天，最早 ${formatFull(earliest)} 可以转`;
  } else daysDetail = `还没进入代管：${formatFull(start)} 起代管，最早 ${formatFull(earliest)} 可以转`;
  const plain = plainEarliestTransferDate(order, rule);
  if (earliest !== plain) daysDetail += `（参展暂停的日子不计，比不暂停时的 ${formatMonthDay(plain)} 推后 ${daysBetween(plain, earliest)} 天）`;
  conditions.push({
    key: 'custodyDays',
    met: daysMet,
    facts: { custodyFrom: start, custodyDay: n, earliestDate: earliest, daysShort: daysMet ? 0 : REQUIRED_CUSTODY_DAY - (n ?? 0) },
    detail: daysDetail,
  });

  const dates = notices.map((x) => x.date).sort();
  const valid = dates.filter((d) => d >= order.pickupDate);
  const ignored = dates.filter((d) => d < order.pickupDate);
  const ignoredText = ignored.length ? `；${ignored.map(formatMonthDay).join('、')}的通知早于约定取回日，不计` : '';
  const countMet = valid.length >= REQUIRED_NOTICES;
  const countShort = Math.max(0, REQUIRED_NOTICES - valid.length);
  conditions.push({
    key: 'noticeCount',
    met: countMet,
    facts: { validCount: valid.length, countShort, ignoredDates: ignored },
    detail: countMet ? `有效通知 ${valid.length} 次${ignoredText}` : `有效通知 ${valid.length} 次，还差 ${countShort} 次通知${ignoredText}`,
  });

  if (valid.length >= REQUIRED_NOTICES) {
    const first = valid[0];
    const last = valid[valid.length - 1];
    const gap = daysBetween(first, last);
    const spanMet = gap >= REQUIRED_NOTICE_GAP;
    const pair = `${formatMonthDay(first)}与${formatMonthDay(last)}相隔 ${gap} 天`;
    conditions.push({
      key: 'noticeSpan',
      met: spanMet,
      facts: { firstDate: first, lastDate: last, gapDays: gap, daysShort: spanMet ? 0 : REQUIRED_NOTICE_GAP - gap },
      detail: spanMet ? `最早、最晚两次有效通知 ${pair}` : `最早、最晚两次有效通知 ${pair}，还差 ${REQUIRED_NOTICE_GAP - gap} 天`,
    });
  } else {
    conditions.push({
      key: 'noticeSpan',
      met: false,
      facts: { firstDate: valid[0] ?? null, lastDate: valid[0] ?? null, gapDays: null, daysShort: null },
      detail: '有效通知不足 2 次，无法计算相隔天数',
    });
  }

  for (const c of conditions) c.text = CONDITION_TEXTS[c.key];
  const allMet = conditions.every((c) => c.met);
  const shortfalls = conditions.filter((c) => !c.met).map((c) => ({ key: c.key, message: c.detail }));
  return { conditions, allMet, shortfalls };
}
