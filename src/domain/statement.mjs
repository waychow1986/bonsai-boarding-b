// 月度对账单（005 编码计划第 4 节）：应收拆分、分组排序、断号判定与说明、汇总与合计、页面与导出共用的说明文字。
// 纯函数：输入是已保存的结算快照与查出来的事实，不读库、不按今天的口径重算（FR-012、FR-014）。

import { formatMonthDay, formatYearMonth, monthOf } from './dates.mjs';
import * as D from './decimal.mjs';

const ZERO = D.fromInt(0);

/* ---------- 4.1 应收拆分 ---------- */

// 一份已保存的结算快照（续寄链为链尾上的整条链快照）→ 各项（十进制值）。
// 快照 pots[] 的 baseDays 已含保底补足日，所以每盆实际养护日数（含加价的日子）为 B − T + S
export function breakdownValues(snapshot) {
  const T = snapshot.minimum?.topUpDays ?? 0;
  let care = ZERO;
  let large = ZERO;
  let surcharge = ZERO;
  let minimum = ZERO;
  for (const pot of snapshot.pots ?? []) {
    const p = D.parseDecimal(pot.dailyPrice);
    const m = D.parseDecimal(pot.multiplier ?? '1');
    const S = pot.surchargedDays ?? 0;
    const careDays = (pot.baseDays ?? 0) - T + S;
    care = D.add(care, D.mulInt(p, careDays));
    large = D.add(large, D.mulInt(D.mul(p, D.sub(m, D.ONE)), careDays));
    surcharge = D.add(surcharge, D.mulInt(D.mul(p, m), S));
    minimum = D.add(minimum, D.mulInt(D.mul(p, m), T));
  }
  const total = D.parseDecimal(snapshot.total);
  const rounding = D.sub(total, D.sum([care, large, surcharge, minimum]));
  return { care, large, surcharge, minimum, rounding, total, pausedDays: snapshot.pausedDays ?? 0 };
}

// 文字形式：各项去掉末尾 0，取整可带“-”，应收原样一位小数（AC3、AC4、FR-015）
export function breakdown(snapshot) {
  const v = breakdownValues(snapshot);
  return {
    care: D.format(v.care),
    large: D.format(v.large),
    surcharge: D.format(v.surcharge),
    minimum: D.format(v.minimum),
    rounding: D.format(v.rounding),
    total: snapshot.total,
    pausedDays: v.pausedDays,
  };
}

/* ---------- 4.2 对账单的组成 ---------- */

const SERIAL_DIGITS = 4;
const prefixOf = (id) => id.slice(0, -SERIAL_DIGITS);
const serialOf = (id) => Number(id.slice(-SERIAL_DIGITS));
const serialId = (prefix, n) => `${prefix}${String(n).padStart(SERIAL_DIGITS, '0')}`;
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// 正式单号按前缀分组（组内按流水升序），旧单号另成一组（按码点序）
function splitRows(rows) {
  const byPrefix = new Map();
  const legacy = [];
  for (const r of rows) {
    if (!r.formalId) {
      legacy.push(r);
      continue;
    }
    const p = prefixOf(r.id);
    if (!byPrefix.has(p)) byPrefix.set(p, []);
    byPrefix.get(p).push(r);
  }
  for (const list of byPrefix.values()) list.sort((a, b) => serialOf(a.id) - serialOf(b.id));
  legacy.sort((a, b) => byCodePoint(a.id, b.id));
  return { prefixes: [...byPrefix.keys()].sort(byCodePoint), byPrefix, legacy };
}

// 断号候选号：每组最小与最大流水号之间、不是本月应收行的号（FR-020）
export function gapCandidates(rows) {
  const { prefixes, byPrefix } = splitRows(rows);
  const taken = new Set(rows.map((r) => r.id));
  const out = [];
  for (const p of prefixes) {
    const list = byPrefix.get(p);
    for (let n = serialOf(list[0].id) + 1; n < serialOf(list.at(-1).id); n += 1) {
      const id = serialId(p, n);
      if (!taken.has(id)) out.push(id);
    }
  }
  return out;
}

// 一行的说明所需事实（FR-017）
function rowView(r, jointMembers) {
  const s = r.settlement;
  const b = breakdown(s);
  const voidedBasis = s.rules ? s.rules.basis?.kind === 'renewal_voided' : Boolean(r.renewedTo);
  const renewalVoided = voidedBasis && r.renewedTo ? { id: r.renewedTo, date: r.checkOutDate } : null;
  const recordedOn = renewalVoided ? (r.renewedToVoidedOn ?? null) : (r.recordedOn ?? null);
  let joint = null;
  if (r.jointId) {
    const members = jointMembers.get(r.jointId) ?? [{ id: r.id, total: s.total }];
    const total = D.sum(members.map((m) => D.parseDecimal(m.total)));
    joint = {
      id: r.jointId,
      others: members.map((m) => m.id).filter((id) => id !== r.id).sort(byCodePoint),
      count: members.length,
      total: D.formatJiao(total),
    };
  }
  return {
    type: 'row',
    id: r.id,
    formalId: Boolean(r.formalId),
    checkOutDate: r.checkOutDate,
    jointId: r.jointId ?? null,
    ...b,
    chain: s.merged && Array.isArray(s.segments) ? s.segments.map((x) => x.orderId) : null,
    renewalVoided,
    joint,
    backfill: recordedOn && monthOf(recordedOn) !== monthOf(r.checkOutDate) ? { recordedOn } : null,
  };
}

// 断号说明的分类（第 4.2 节表，按顺序取第一条命中的）。
// fact：{ order: { id, voidedOn, voidedByName, renewedFrom, checkedOutOn, renewedTo, status, statusLabel, after: [{ id, checkedOutOn }] } | null,
//         moved: { newId, nursery } | null }
export function classifyGap(id, fact, month) {
  const base = { type: 'gap', id, orderId: null, voided: null, otherMonth: null, merged: null, unsettled: null, moved: null };
  const o = fact?.order;
  if (o) {
    if (o.voidedOn) {
      return { ...base, kind: 'voided', orderId: o.id, voided: { date: o.voidedOn, by: { name: o.voidedByName ?? '' }, renewalOf: o.renewedFrom ?? null } };
    }
    if (o.checkedOutOn) {
      return { ...base, kind: 'other_month', orderId: o.id, otherMonth: { month: monthOf(o.checkedOutOn), checkOutDate: o.checkedOutOn } };
    }
    if (o.renewedTo) {
      const after = o.after ?? [];
      const into = after.find((x) => x.checkedOutOn);
      if (into) {
        const m = monthOf(into.checkedOutOn);
        return { ...base, kind: 'merged', orderId: o.id, merged: { into: into.id, month: m === month ? null : m } };
      }
      const tail = after.length ? after.at(-1).id : o.renewedTo;
      return { ...base, kind: 'unsettled', orderId: o.id, unsettled: { status: o.status, statusLabel: o.statusLabel, renewedTo: tail } };
    }
    return { ...base, kind: 'unsettled', orderId: o.id, unsettled: { status: o.status, statusLabel: o.statusLabel, renewedTo: null } };
  }
  if (fact?.moved) return { ...base, kind: 'moved', orderId: fact.moved.newId, moved: { newId: fact.moved.newId, nursery: fact.moved.nursery } };
  return { ...base, kind: 'unused' };
}

const TOTAL_KEYS = ['care', 'large', 'surcharge', 'minimum', 'rounding'];

// input：{ month, rows: [{ id, formalId, checkOutDate, settlement, recordedOn, jointId, renewedTo, renewedToVoidedOn }],
//          jointMembers: Map(编号 → [{ id, total }]), gapFacts: Map(单号 → fact) }
// → { summary, groups, totals }（第 6.2 节 Statement 的这三项）
export function buildStatement({ month, rows, jointMembers = new Map(), gapFacts = new Map() }) {
  const { prefixes, byPrefix, legacy } = splitRows(rows);
  const view = (r) => rowView(r, jointMembers);
  const groups = [];
  let gapCount = 0;
  let voidGapCount = 0;
  for (const prefix of prefixes) {
    const list = byPrefix.get(prefix);
    const present = new Map(list.map((r) => [serialOf(r.id), r]));
    const items = [];
    const first = serialOf(list[0].id);
    const last = serialOf(list.at(-1).id);
    let g = 0;
    let v = 0;
    for (let n = first; n <= last; n += 1) {
      if (present.has(n)) items.push(view(present.get(n)));
      else {
        const id = serialId(prefix, n);
        const gap = classifyGap(id, gapFacts.get(id), month);
        g += 1;
        if (gap.kind === 'voided') v += 1;
        items.push(gap);
      }
    }
    gapCount += g;
    voidGapCount += v;
    groups.push({
      kind: 'formal', prefix, first: list[0].id, last: list.at(-1).id, count: list.length, gapCount: g, voidGapCount: v, items,
    });
  }
  if (legacy.length) groups.push({ kind: 'legacy', count: legacy.length, items: legacy.map(view) });

  const rowViews = groups.flatMap((gr) => gr.items.filter((x) => x.type === 'row'));
  const totals = {};
  for (const k of TOTAL_KEYS) totals[k] = D.format(D.sum(rowViews.map((r) => D.parseSigned(r[k]))));
  totals.total = D.formatJiao(D.sum(rowViews.map((r) => D.parseDecimal(r.total))));
  totals.pausedDays = rowViews.reduce((n, r) => n + r.pausedDays, 0);
  const jointIds = new Set(rowViews.map((r) => r.jointId).filter(Boolean));
  return {
    summary: {
      count: rowViews.length,
      legacyCount: legacy.length,
      gapCount,
      voidGapCount,
      jointCount: jointIds.size,
      jointOrderCount: rowViews.filter((r) => r.jointId).length,
      total: totals.total,
    },
    groups,
    totals,
  };
}

/* ---------- 页面与导出共用的文字 ---------- */

export function groupTitle(group) {
  const gaps = group.gapCount ? `断号 ${group.gapCount} 个（作废 ${group.voidGapCount} 个）` : '单号连续，没有断号';
  return `${group.prefix} 组 · ${group.first}～${group.last} · 结算 ${group.count} 张 · ${gaps}`;
}

export function legacyTitle(group) {
  return `旧单号 · 正式单号启用前的单子，不参与断号判断 · ${group.count} 张`;
}

// 应收行的说明（FR-017），每项一行；导出时以“；”连接
export function rowNoteLines(row) {
  const out = [];
  if (row.chain) out.push(`续寄链 ${row.chain.join(' → ')}，整条链合并结算一次`);
  if (row.renewalVoided) out.push(`续寄单 ${row.renewalVoided.id} 已作废，按续寄日 ${formatMonthDay(row.renewalVoided.date)}出园结算`);
  if (row.joint) out.push(`与 ${row.joint.others.join('、')} 一起结账，${row.joint.count} 张合计 ¥${row.joint.total}`);
  if (row.backfill) out.push(`补登 · ${formatMonthDay(row.backfill.recordedOn)}办理`);
  return out;
}

// 断号说明（FR-022）
export function gapText(gap) {
  switch (gap.kind) {
    case 'voided':
      return `${formatMonthDay(gap.voided.date)} ${gap.voided.by.name}作废`
        + (gap.voided.renewalOf ? `；这是 ${gap.voided.renewalOf} 的续寄单，原单按续寄日结算` : '');
    case 'other_month':
      return `在 ${formatYearMonth(gap.otherMonth.month)}结算（出园日 ${formatMonthDay(gap.otherMonth.checkOutDate)}）`;
    case 'merged':
      return `续寄后并入 ${gap.merged.into} 结算${gap.merged.month ? `（${formatYearMonth(gap.merged.month)}）` : ''}`;
    case 'unsettled':
      return gap.unsettled.renewedTo
        ? `已续寄到 ${gap.unsettled.renewedTo}，整条续寄链还没结算`
        : `还没结算 · 当前状态：${gap.unsettled.statusLabel}`;
    case 'moved':
      return `转苗圃，已换成新号 ${gap.moved.newId}（${gap.moved.nursery}）`;
    default:
      return '号已用掉，没有对应的寄养单';
  }
}
