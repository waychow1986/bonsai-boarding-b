// 结算（编码计划 3.2）：续寄链合并结算。全程精确十进制，只在整单合计时四舍五入到角一次。

import { addDays, daysBetween } from './dates.mjs';
import * as D from './decimal.mjs';
import { pauseOn } from './pauses.mjs';
import { requireRule, ruleFor } from './rulebook.mjs';
import { custodyFrom, dayStatus, STATUS_LABELS, SURCHARGED } from './status.mjs';

export const MINIMUM_CARE_DAYS = 3;

// 大盆：盆径达到口径的界线（含）即为大盆，精确十进制比较（原口径 40、新口径 35 厘米，AC1）
export function isLargePot(diameterCm, rule) {
  return D.compare(D.parseDecimal(diameterCm), D.parseDecimal(requireRule(rule).largePotCm)) >= 0;
}

export function potMultiplier(diameterCm, rule) {
  return isLargePot(diameterCm, rule) ? D.ONE_AND_HALF : D.ONE;
}

// 每盆每日的原价与加价金额
export function dailyAmounts(pot, rule) {
  const base = D.mul(D.parseDecimal(pot.dailyPrice), potMultiplier(pot.diameterCm, rule));
  return { base, surcharged: D.mul(base, D.TWO) };
}

// chain：从原单到链尾，每项 { id, checkIn, pickupDate, transferredOn, renewedOn, pauses?, pots: [{ position, diameterCm, dailyPrice }] }
// checkOutDate：链尾的出园日。参展暂停期间（未撤销的暂停，两头都含）不计养护日、不计金额、不加价（002 编码计划 4.3）
// 口径按 checkOutDate 判断（所填出园日 / 链尾出园日 / 续寄日），整条链同一版（003 编码计划 3.3、FR-010～FR-012）。
// basis：'renewal_voided' 表示续寄单作废、原单按续寄日结算；其他情况按链长为 'chain' 或 'checkout'
export function settle(chain, checkOutDate, { basis = 'checkout' } = {}) {
  if (!chain.length) throw new Error('续寄链为空');
  const rule = ruleFor(checkOutDate);
  const last = chain[chain.length - 1];
  const pots = last.pots.map((pot) => ({ ...pot, ...dailyAmounts(pot, rule) }));
  const amounts = pots.map(() => D.fromInt(0));
  const baseDays = pots.map(() => 0);
  const surchargedDays = pots.map(() => 0);
  let totalCareDays = 0;
  let totalPausedDays = 0;

  const segments = chain.map((order, index) => {
    const isLast = index === chain.length - 1;
    const endDate = isLast ? checkOutDate : order.renewedOn;
    const span = Math.max(0, daysBetween(order.checkIn, endDate));
    const custodyStart = custodyFrom(order, rule);
    const rows = [];
    let pausedDays = 0;
    const touched = [];
    for (let i = 1; i <= span; i += 1) {
      const day = addDays(order.checkIn, i);
      const status = dayStatus(order, day, custodyStart);
      const pause = pauseOn(order, day);
      if (pause) {
        pausedDays += 1;
        if (!touched.includes(pause)) touched.push(pause);
      }
      const prev = rows[rows.length - 1];
      if (prev && prev.status === status && prev.pauseRef === pause) {
        prev.to = day;
        prev.days += 1;
      } else {
        rows.push({ from: day, to: day, status, days: 1, pauseRef: pause });
      }
    }
    const careDays = span - pausedDays;
    totalCareDays += careDays;
    totalPausedDays += pausedDays;
    return {
      orderId: order.id,
      checkIn: order.checkIn,
      endDate,
      endReason: isLast ? 'checkout' : 'renewal',
      careDays,
      pausedDays,
      pauses: touched.map((p) => ({ start: p.start, end: p.end })),
      rows: rows.map(({ pauseRef, ...row }) => {
        const paused = Boolean(pauseRef);
        const surcharged = !paused && SURCHARGED.has(row.status);
        const potAmounts = pots.map((pot, p) => {
          if (paused) return '0';
          const amount = D.mulInt(surcharged ? pot.surcharged : pot.base, row.days);
          amounts[p] = D.add(amounts[p], amount);
          if (surcharged) surchargedDays[p] += row.days;
          else baseDays[p] += row.days;
          return D.format(amount);
        });
        return {
          ...row, statusLabel: STATUS_LABELS[row.status], surcharged, potAmounts, paused, pause: paused ? { start: pauseRef.start, end: pauseRef.end } : null,
        };
      }),
    };
  });

  const topUpDays = Math.max(0, MINIMUM_CARE_DAYS - totalCareDays);
  const minimumPotAmounts = pots.map((pot, p) => {
    const amount = D.mulInt(pot.base, topUpDays);
    amounts[p] = D.add(amounts[p], amount);
    baseDays[p] += topUpDays;
    return D.format(amount);
  });

  const unrounded = D.sum(amounts);
  return {
    total: D.formatJiao(unrounded),
    unroundedTotal: D.format(unrounded),
    merged: chain.length > 1,
    checkOutDate,
    totalCareDays,
    pausedDays: totalPausedDays,
    minimum: { applied: topUpDays > 0, topUpDays, potAmounts: topUpDays > 0 ? minimumPotAmounts : [] },
    pots: pots.map((pot, p) => ({
      position: pot.position,
      diameterCm: D.format(D.parseDecimal(pot.diameterCm)),
      dailyPrice: D.format(D.parseDecimal(pot.dailyPrice)),
      multiplier: D.format(potMultiplier(pot.diameterCm, rule)),
      baseDays: baseDays[p],
      surchargedDays: surchargedDays[p],
      amount: D.format(amounts[p]),
    })),
    segments,
    rules: {
      version: rule.version,
      basis: { kind: basis === 'renewal_voided' ? 'renewal_voided' : chain.length > 1 ? 'chain' : 'checkout', date: checkOutDate },
    },
  };
}
