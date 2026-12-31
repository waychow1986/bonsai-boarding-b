// 接口处理（编码计划第六节）。每个处理函数收到 ctx：{ pool, req, params, query, body, account, now, today }，
// 返回 { status, body, headers? } 或抛出 HttpError。

import { settle, dailyAmounts, isLargePot, potMultiplier } from '../domain/billing.mjs';
import { daysBetween } from '../domain/dates.mjs';
import * as D from '../domain/decimal.mjs';
import { activePauses, editableReason, pauseDays, pauseOn, pauseProblems, pauseState, yearIndex } from '../domain/pauses.mjs';
import {
  ruleByVersion, ruleFor, RULES, ruleView, SWITCH_DATE, SWITCH_DATE_V3,
} from '../domain/rulebook.mjs';
import {
  currentStatus, custodyDayNumber, custodyFrom, earliestTransferDate, plainCustodyFrom, plainEarliestTransferDate, STATUS_LABELS, STATUSES,
} from '../domain/status.mjs';
import { transferCheck } from '../domain/transfer.mjs';
import { receiptEntry } from '../domain/receipt.mjs';
import { maskPhone, phoneQuery, sameCustomer } from '../domain/customer.mjs';
import {
  allowedActions, checkoutProblems, noticeProblems, renewalProblems, stateConflict, voidReasonProblems,
} from '../domain/rules.mjs';
import { clearSessionCookie, login, logout, SESSION_IDLE_MINUTES, sessionCookie } from './auth.mjs';
import { withSnapshot, withTransaction } from './db.mjs';
import { HttpError, invalidQuery } from './http.mjs';
import {
  parseCheckout, parseCustomer, parseDateField, parseLegacyOrder, parseLogin, parseMove, parseNewOrder, parseNotice, parsePause, parsePauseEnd, parseRenewal,
  parseUsedSerial, parseVoid,
} from './input.mjs';
import * as repo from './repo.mjs';
import { writeXlsx } from './xlsx.mjs';

const LIST_STATUS_VALUES = ['all', ...STATUSES];

const SORT_VALUES = Object.keys(repo.SORTS);
const PAGE_SIZE_VALUES = repo.PAGE_SIZES.map(String);

const STATUS_PARAM = {
  name: 'status',
  parse: (v) => (LIST_STATUS_VALUES.includes(v) ? { value: v } : { reason: `必须是 ${LIST_STATUS_VALUES.join('、')} 之一` }),
  missing: () => ({ value: 'all' }),
};
const NURSERY_PARAM = { name: 'nursery', parse: (v) => (v === '' ? { reason: '不能为空' } : { value: v }), missing: () => ({ value: null }) };
const Q_PARAM = { name: 'q', parse: (v) => (v === '' ? { reason: '不能为空' } : { value: v }), missing: () => ({ value: null }) };
const PAGE_PARAM = {
  name: 'page',
  parse: (v) => (/^[1-9][0-9]*$/.test(v) ? { value: v } : { reason: '必须是大于等于 1 的整数' }),
  missing: () => ({ value: '1' }),
};
// 客户电话（004 FR-032）：规范化后 4 位或 11 位数字；空值按不合要求（与 nursery、q 一致，T-8）。值为 phoneQuery 的结果
const PHONE_PARAM = {
  name: 'phone',
  parse: (v) => {
    const r = phoneQuery(v);
    if (r.empty) return { reason: '不能为空' };
    if (r.invalid) return { reason: '应为完整的 11 位手机号或手机号后四位' };
    return { value: r };
  },
  missing: () => ({ value: null }),
};
const PAGE_SIZE_PARAM = {
  name: 'pageSize',
  parse: (v) => (PAGE_SIZE_VALUES.includes(v) ? { value: v } : { reason: `必须是 ${PAGE_SIZE_VALUES.join('、')} 之一` }),
  missing: () => ({ value: String(repo.DEFAULT_PAGE_SIZE) }),
};
const SORT_PARAM = {
  name: 'sort',
  parse: (v) => (SORT_VALUES.includes(v) ? { value: v } : { reason: `必须是 ${SORT_VALUES.join('、')} 之一` }),
  missing: () => ({ value: repo.DEFAULT_SORT }),
};

export const LIST_QUERY = [STATUS_PARAM, NURSERY_PARAM, Q_PARAM, PAGE_PARAM, PHONE_PARAM, PAGE_SIZE_PARAM, SORT_PARAM];

// 导出（004 FR-033）：与列表相同的筛选条件与排序，不分页；带 page、pageSize 按“不认识的参数”拒绝
export const EXPORT_QUERY = [STATUS_PARAM, NURSERY_PARAM, Q_PARAM, PHONE_PARAM, SORT_PARAM];

export const PREVIEW_QUERY = [
  {
    name: 'date',
    parse: (v) => {
      const r = parseDateField(v, 'date', '出园日');
      return r.problem ? { reason: r.problem.message } : { value: r.value };
    },
    missing: () => ({ reason: '缺少 出园日' }),
  },
];

// 转苗圃预览：转入苗圃（是否已有、是否当前苗圃在处理函数里对照数据判断）
export const MOVE_PREVIEW_QUERY = [
  { name: 'nursery', parse: (v) => (v === '' ? { reason: '不能为空' } : { value: v }), missing: () => ({ reason: '缺少 转入苗圃' }) },
];

const validation = (problems) => new HttpError(400, 'VALIDATION_FAILED', problems.map((p) => p.message).join('；'), { problems });
const notFound = () => new HttpError(404, 'ORDER_NOT_FOUND', '找不到该寄养单');
const conflict = (message, status) => new HttpError(409, 'ORDER_STATE_CONFLICT', message, { status });
const onlySupervisorVoids = () => new HttpError(403, 'FORBIDDEN_ROLE', '只有主管能作废');

// 取号时流水号已用完（T-10）
async function withSerialGuard(fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof repo.SerialExhaustedError) {
      throw new HttpError(409, 'ID_SERIAL_EXHAUSTED', `该苗圃 ${err.year} 年的单号已用完（最多 ${repo.MAX_SERIAL} 张）`);
    }
    throw err;
  }
}

/* ---------- 视图 ---------- */

const named = (name) => (name ? { name } : null);

// 客户信息：两项同时有或同时无（004 FR-001）
const customerOf = (order) => (order.customerName ? { name: order.customerName, phone: order.customerPhone } : null);

// 未结束、未作废、今天在暂停期间时为这次暂停（LF-005）
function activePauseOf(order, status, today) {
  if (status === 'closed' || status === 'voided') return null;
  const p = pauseOn(order, today);
  return p ? { start: p.start, end: p.end } : null;
}

// 说明列与详情的说明用今天适用的口径（003 FR-050）
function noteFacts(order, status, today, notices) {
  const rule = ruleFor(today);
  const custodyDay = status === 'custody' ? custodyDayNumber(order, today) : null;
  const start = custodyFrom(order, rule);
  const plain = plainCustodyFrom(order, rule);
  return {
    checkIn: order.checkIn,
    pickupDate: order.pickupDate,
    custodyFrom: start,
    custodyFromPlain: plain,
    custodyShifted: start !== plain,
    custodyDay,
    custodyPauseNote: custodyDay !== null && custodyDay < daysBetween(start, today) + 1,
    transferEligible: status === 'custody' && transferCheck(order, notices, today).allMet,
    transferredOn: order.transferredOn,
    transferredBy: order.transferredOn ? { name: order.transferredByName } : null,
    checkedOutOn: order.checkedOutOn,
    renewedTo: order.renewedTo,
    renewedOn: order.renewedOn,
    voidedOn: order.voidedOn ?? null,
    voidedBy: order.voidedOn ? named(order.voidedByName) : null,
  };
}

export function summaryView(order, potCount, notices, today, q = null) {
  const status = currentStatus(order, today);
  const last = notices.length ? notices.map((n) => n.date).sort().at(-1) : null;
  const moves = order.moves ?? [];
  const formerIds = repo.formerIdsOf(moves);
  return {
    id: order.id,
    nursery: order.nursery,
    customer: customerOf(order),
    checkIn: order.checkIn,
    pickupDate: order.pickupDate,
    potCount,
    status,
    statusLabel: STATUS_LABELS[status],
    renewedFrom: order.renewedFrom,
    noteFacts: noteFacts(order, status, today, notices),
    lastNotice: last ? { date: last, count: notices.length } : null,
    formerIds,
    matchedFormerId: q && !order.id.includes(q) ? (formerIds.find((f) => f.includes(q)) ?? null) : null,
    moved: moves.length > 0,
    activePause: activePauseOf(order, status, today),
  };
}

// 盆栽一节：按 potRules 的口径（003 编码计划 4.3、FR-061）；showSwitchHint 时标出 3 月 1 日起才算大盆的盆（FR-062）
function potView(pot, rule, showSwitchHint) {
  const { base, surcharged } = dailyAmounts(pot, rule);
  return {
    position: pot.position,
    diameterCm: D.format(D.parseDecimal(pot.diameterCm)),
    dailyPrice: D.format(D.parseDecimal(pot.dailyPrice)),
    large: isLargePot(pot.diameterCm, rule),
    largeFromSwitch: showSwitchHint && !isLargePot(pot.diameterCm, RULES.original) && isLargePot(pot.diameterCm, RULES.new),
    multiplier: D.format(potMultiplier(pot.diameterCm, rule)),
    dailyBase: D.format(base),
    dailySurcharged: D.format(surcharged),
  };
}

// 结算的口径（003 编码计划 4.2）：新保存的快照带 rules: { version, basis }；本次上线前保存的快照没有 rules，
// 一律视为原口径、preRelease（判断依据按出园方式推出），库里的快照不改写（BR-2、BR-3）
function settlementRules(snapshot, order) {
  if (snapshot.rules) return { ...ruleView(ruleByVersion(snapshot.rules.version)), basis: snapshot.rules.basis, preRelease: false };
  const kind = order.renewedTo ? 'renewal_voided' : snapshot.merged ? 'chain' : 'checkout';
  return { ...ruleView(RULES.original), basis: { kind, date: order.checkedOutOn }, preRelease: true };
}

export function settlementView(snapshot, order) {
  return { ...snapshot, rules: settlementRules(snapshot, order) };
}

// 出园预览与作废预览：还没保存的结算
export function previewView(settlement) {
  return { ...settlement, rules: { ...ruleView(ruleByVersion(settlement.rules.version)), basis: settlement.rules.basis, preRelease: false } };
}

const BEFORE_SWITCH_OPEN = new Set(['boarding', 'awaiting_pickup', 'custody']);

function pauseView(order, p, today, status) {
  const locked = editableReason(order, p, today, status);
  return {
    id: p.id,
    start: p.start,
    end: p.end,
    days: pauseDays(p),
    state: pauseState(p, today),
    yearIndex: yearIndex(order, p),
    createdOn: p.createdOn,
    createdBy: named(p.createdByName),
    edits: p.edits.map((e) => ({ fromEnd: e.fromEnd, toEnd: e.toEnd, date: e.date, by: named(e.byName) })),
    cancelled: p.cancelled ? { date: p.cancelled.date, by: named(p.cancelled.byName) } : null,
    editable: locked === null,
    lockedReason: locked ? locked.message : null,
  };
}

// 一起结账（005 编码计划 7.3）：编号、出园日、办理日与办理人、各单与合计。各单都已出园，状态为已结束
export async function jointCheckoutView(db, jointId) {
  const j = await repo.findJointCheckout(db, jointId);
  if (!j) return null;
  const members = (await repo.findJointMembers(db, [jointId])).get(jointId) ?? [];
  return {
    id: j.id,
    nursery: j.nursery,
    date: j.date,
    recordedOn: j.recordedOn,
    by: { name: j.byName },
    count: members.length,
    total: D.formatJiao(D.sum(members.map((m) => D.parseDecimal(m.total)))),
    orders: members.map((m) => ({ id: m.id, status: 'closed', statusLabel: STATUS_LABELS.closed, total: m.total })),
  };
}

function upcomingV3(order) {
  const rule = RULES.v3;
  const from = custodyFrom(order, rule);
  const earliest = earliestTransferDate(order, rule);
  return {
    ...ruleView(rule),
    switchDate: SWITCH_DATE_V3,
    custodyFrom: from,
    custodyShiftDays: daysBetween(plainCustodyFrom(order, rule), from),
    earliestTransferDate: earliest,
    transferShiftDays: daysBetween(plainEarliestTransferDate(order, rule), earliest),
    // 今天改为 2027-09-01 后详情页会显示的“代管第几个养护日”（不含暂停日，可为 0）
    custodyDayOnSwitch: from < SWITCH_DATE_V3 ? custodyDayNumber(order, SWITCH_DATE_V3) : null,
  };
}

export async function buildDetail(db, order, today, account) {
  const [pots, notices, chain, nurseries, customerRecords, jointCheckout] = await Promise.all([
    repo.findPots(db, order.id), repo.findNotices(db, order.id), repo.findChain(db, order), repo.listNurseries(db),
    repo.findCustomerRecords(db, order.id), order.jointCheckoutId ? jointCheckoutView(db, order.jointCheckoutId) : null,
  ]);
  const status = currentStatus(order, today);
  const index = chain.findIndex((c) => c.id === order.id);
  const after = chain.slice(index + 1);
  const check = status === 'awaiting_pickup' || status === 'custody' ? transferCheck(order, notices, today) : null;
  const actions = allowedActions(order, today, account.role);
  const moves = order.moves ?? [];
  const voidedNext = order.renewedTo ? after.find((c) => c.id === order.renewedTo && c.voidedOn) : null;
  // 今天适用的口径：状态、日期、说明、转待处置（003 FR-040～FR-043）
  const rule = ruleFor(today);
  const beforeSwitch = today < SWITCH_DATE;
  const settlement = order.checkedOutOn && order.settlement ? settlementView(order.settlement, order) : null;
  // 盆栽一节：本单有自己的结算时按结算的口径，否则按今天的口径（FR-061）
  const potRules = settlement
    ? { ...ruleView(ruleByVersion(settlement.rules.version)), basis: 'settlement' }
    : { ...ruleView(rule), basis: 'today' };
  const potRule = ruleByVersion(potRules.version);
  const potHint = beforeSwitch && potRules.basis === 'today' && (BEFORE_SWITCH_OPEN.has(status) || status === 'pending_disposal');
  const upcomingRules = beforeSwitch && BEFORE_SWITCH_OPEN.has(status)
    ? { ...ruleView(RULES.new), custodyFrom: custodyFrom(order, RULES.new), earliestTransferDate: earliestTransferDate(order, RULES.new) }
    : null;
  // 9 月 1 日提前提示（006 FR-022、FR-023）：今天早于 2027-09-01 且在养、待取、代管时，按第 3 版与同一份暂停数据算好日期，页面只拼文字
  const upcomingRulesV3 = today < SWITCH_DATE_V3 && BEFORE_SWITCH_OPEN.has(status) ? upcomingV3(order) : null;
  return {
    id: order.id,
    nursery: order.nursery,
    orderedOn: order.orderedOn,
    checkIn: order.checkIn,
    pickupDate: order.pickupDate,
    status,
    statusLabel: STATUS_LABELS[status],
    formalId: Boolean(order.formalId),
    customer: customerOf(order),
    customerRecords,
    formerIds: repo.formerIdsOf(moves),
    openedByFormerId: order.openedByFormerId ?? null,
    rules: ruleView(rule),
    upcomingRules,
    upcomingRulesV3,
    dates: {
      awaitingFrom: order.pickupDate,
      custodyFrom: custodyFrom(order, rule),
      custodyFromPlain: plainCustodyFrom(order, rule),
      earliestTransferDate: earliestTransferDate(order, rule),
      earliestTransferDatePlain: plainEarliestTransferDate(order, rule),
    },
    custodyDay: status === 'custody' ? custodyDayNumber(order, today) : null,
    potRules,
    pots: pots.map((p) => potView(p, potRule, potHint)),
    notices: notices.map((n) => ({
      id: n.id, date: n.date, recordedBy: { name: n.recordedByName }, recordedAt: n.recordedAt, countsForTransfer: n.date >= order.pickupDate,
    })),
    pauses: (order.pauses ?? []).map((p) => pauseView(order, p, today, status)),
    activePause: activePauseOf(order, status, today),
    moves: moves.map((m) => ({ date: m.date, from: m.from, to: m.to, oldId: m.oldId, newId: m.newId, idChanged: m.oldId !== m.newId, by: named(m.byName) })),
    void: order.voidedOn ? { date: order.voidedOn, reason: order.voidReason, by: named(order.voidedByName) } : null,
    transfer: order.transferredOn ? { date: order.transferredOn, by: { name: order.transferredByName } } : null,
    transferCheck: check ? { conditions: check.conditions, allMet: check.allMet, shortfalls: check.shortfalls } : null,
    checkOut: order.checkedOutOn
      ? { date: order.checkedOutOn, by: { name: order.checkedOutByName }, reason: order.renewedTo ? 'renewal_voided' : 'checkout' }
      : null,
    renewedFrom: order.renewedFrom,
    renewal: order.renewedTo ? { to: order.renewedTo, date: order.renewedOn, by: { name: order.renewedByName } } : null,
    voidedRenewal: voidedNext ? { id: voidedNext.id } : null,
    chain: chain.map((c) => {
      const s = currentStatus(c, today);
      return {
        id: c.id,
        status: s,
        statusLabel: STATUS_LABELS[s],
        checkIn: c.checkIn,
        endDate: c.renewedOn ?? c.checkedOutOn ?? null,
        endReason: c.renewedOn ? 'renewal' : c.checkedOutOn ? 'checkout' : null,
        pauseCount: activePauses(c).length,
        current: c.id === order.id,
      };
    }),
    settlement,
    jointCheckout: jointCheckout ?? null,
    settledAt: order.renewedTo ? (after.find((c) => c.checkedOutOn)?.id ?? null) : null,
    noteFacts: noteFacts(order, status, today, notices),
    actions: { ...actions, moveTargets: actions.canMove ? nurseries.filter((n) => n !== order.nursery) : [] },
    // 007 编码计划 4.1：这张单此刻的状态能否生成交接凭条（只看状态，与角色无关，D4）
    receipt: receiptEntry(status),
  };
}

// 从原单到 order 的各段，每段带盆栽（与暂停）
export async function chainForSettlement(db, order) {
  const chain = await repo.findChain(db, order);
  const upto = chain.slice(0, chain.findIndex((c) => c.id === order.id) + 1);
  return Promise.all(upto.map(async (c) => ({ ...c, pots: await repo.findPots(db, c.id) })));
}

// 登记、修改、撤销暂停后重算代管起始日并写回（I-2），返回最新的单子。
// custody_from 只按原口径（约定取回日之后第 7 个非暂停养护日的下一天）计算，仅供回退到 003 之前的代码时列表使用；
// 本版代码不读取它判断状态或日期，2027-03-01 以后它与页面显示的代管起始日可能不同，不要读取（003 编码计划第 5 节、T-3）
async function refreshCustody(db, order) {
  const fresh = await repo.findOrder(db, order.id);
  const start = custodyFrom(fresh, RULES.original);
  const stored = start === plainCustodyFrom(fresh, RULES.original) ? null : start;
  if (stored !== fresh.custodyFromStored) await repo.setCustodyFrom(db, fresh.seq, stored);
  return { ...fresh, custodyFromStored: stored };
}

/* ---------- 会话 ---------- */

export async function postSession(ctx) {
  const input = parseLogin(ctx.body);
  if (input.problems.length) throw validation(input.problems);
  const result = await login(ctx.pool, input.value.login, input.value.password, ctx.now);
  if (!result) throw new HttpError(401, 'INVALID_CREDENTIALS', '账号或密码不对，请重新输入');
  return { status: 200, body: { account: result.account }, headers: { 'Set-Cookie': sessionCookie(result.token) } };
}

export async function deleteSession(ctx) {
  await logout(ctx.pool, ctx.sessionToken);
  return { status: 204, headers: { 'Set-Cookie': clearSessionCookie() } };
}

export async function getMe(ctx) {
  // 今天适用的口径与生效前的下一版（新建页的大盆提示用，003 编码计划 4.4）
  const nextRules = ctx.today < SWITCH_DATE ? { ...ruleView(RULES.new), switchDate: SWITCH_DATE } : null;
  return {
    status: 200,
    body: {
      account: ctx.account, today: ctx.today, sessionIdleMinutes: SESSION_IDLE_MINUTES, rules: ruleView(ruleFor(ctx.today)), nextRules,
    },
  };
}

/* ---------- 寄养单 ---------- */

// 筛选条件下进行中单子的状态由领域函数判断（003 编码计划第 5 节），代管、待取的 seq 交给 SQL
async function openStatusSeqs(db, filters, today) {
  const open = await repo.findOpenOrders(db, filters);
  const custodySeqs = [];
  const awaitingSeqs = [];
  for (const o of open) {
    const s = currentStatus(o, today);
    if (s === 'custody') custodySeqs.push(o.seq);
    else if (s === 'awaiting_pickup') awaitingSeqs.push(o.seq);
  }
  return { custodySeqs, awaitingSeqs };
}

// 列表（003 编码计划第 5 节）：同一快照里先用领域函数判断进行中单子的状态，再交给 SQL 筛选、计数、分页。
// 电话条件与苗圃、单号一样进公共筛选条件，所以状态张数也按电话统计（004 FR-013）
export async function listOrdersHandler(ctx) {
  const { status, nursery, q, page, phone, sort } = ctx.query;
  const pageSize = Number(ctx.query.pageSize);
  const filters = { status, nursery, q, page, phone, pageSize, sort };
  const { result, nurseries } = await withSnapshot(ctx.pool, async (db) => {
    const seqs = await openStatusSeqs(db, filters, ctx.today);
    return {
      result: await repo.listOrders(db, filters, seqs),
      nurseries: await repo.listNurseries(db),
    };
  });
  return {
    status: 200,
    body: {
      items: result.items.map((it) => summaryView(it.order, it.potCount, it.notices, ctx.today, q)),
      total: result.total,
      page: Number(page),
      pageSize,
      pageCount: result.pageCount,
      statusCounts: result.statusCounts,
      nurseries,
    },
  };
}

// 新建：单号由系统在保存的事务里给出（002 M-3、FR-033）
export async function createOrderHandler(ctx) {
  const input = parseNewOrder(ctx.body);
  if (input.problems.length) throw validation(input.problems);
  const detail = await withSerialGuard(() => withTransaction(ctx.pool, async (db) => {
    const id = await repo.allocateFormalId(db, input.value.nursery, input.value.orderedOn);
    await repo.insertOrder(db, { ...input.value, id }, ctx.account.login, ctx.now, { formalId: true });
    await repo.insertCustomerRecord(db, id, 'created', ctx.account.login, ctx.today, ctx.now);
    return buildDetail(db, await repo.findOrder(db, id), ctx.today, ctx.account);
  }));
  return { status: 201, body: detail };
}

// 测试环境专用：造“本次上线前已有的旧单”（只在配置了测试令牌时注册路由，002 编码计划 7.3）
export async function createLegacyOrderHandler(ctx) {
  if (ctx.req.headers['x-test-clock-token'] === undefined) throw new HttpError(403, 'TEST_SEED_FORBIDDEN', '旧单造数入口只在测试环境开放，需要测试令牌');
  const input = parseLegacyOrder(ctx.body, { today: ctx.today });
  const problems = [...input.problems];
  if (!problems.length && (await repo.idTaken(ctx.pool, input.value.id))) problems.push({ field: 'id', message: `寄养单 ${input.value.id} 已存在` });
  if (problems.length) throw validation(problems);
  const detail = await withTransaction(ctx.pool, async (db) => {
    await repo.insertOrder(db, input.value, ctx.account.login, ctx.now, { formalId: false });
    // 带 checkOut 时：造“本次上线前已出园结算”的单子，快照按原口径计算、去掉 rules，与上线前保存的格式相同（003 编码计划 4.4）；
    // 办理日留空，模拟上线前没有办理日的结算（005 A-3）
    if (input.value.checkOut) {
      const order = await repo.findOrder(db, input.value.id);
      const { rules: _, ...snapshot } = settle(await chainForSettlement(db, order), input.value.checkOut.date);
      await repo.setCheckout(db, order.id, input.value.checkOut.date, ctx.account.login, snapshot);
    }
    return buildDetail(db, await repo.findOrder(db, input.value.id), ctx.today, ctx.account);
  });
  return { status: 201, body: detail };
}

// 测试环境专用：按正式单号规则在该苗圃、该年份的流水上取一个号，不建单（005 编码计划 9.3、T-11）。
// 产品操作造不出“号已用掉、没有对应的寄养单”，只为让这一种断号说明可以被核验
export async function createUsedSerialHandler(ctx) {
  if (ctx.req.headers['x-test-clock-token'] === undefined) throw new HttpError(403, 'TEST_SEED_FORBIDDEN', '造数入口只在测试环境开放，需要测试令牌');
  const input = parseUsedSerial(ctx.body);
  if (input.problems.length) throw validation(input.problems);
  const id = await withSerialGuard(() => withTransaction(ctx.pool, (db) => repo.allocateFormalId(db, input.value.nursery, input.value.orderedOn)));
  return { status: 201, body: { id } };
}

export async function getOrderHandler(ctx) {
  const order = await repo.findOrder(ctx.pool, ctx.params.id);
  if (!order) throw notFound();
  return { status: 200, body: await buildDetail(ctx.pool, order, ctx.today, ctx.account) };
}

// 在事务中锁住该单（路径中的单号可以是原单号），检查是否存在与前提状态，再交给 fn
async function withLockedOrder(ctx, action, fn) {
  return withTransaction(ctx.pool, async (db) => {
    const order = await repo.findOrder(db, ctx.params.id, { forUpdate: true });
    if (!order) throw notFound();
    const status = currentStatus(order, ctx.today);
    const message = stateConflict(action, status);
    if (message) throw conflict(message, status);
    return fn(db, order, status);
  });
}

export async function postNoticeHandler(ctx) {
  const input = parseNotice(ctx.body);
  const detail = await withLockedOrder(ctx, 'notice', async (db, order) => {
    const problems = input.problems.length ? input.problems : noticeProblems(input.value.date, order, ctx.today);
    if (problems.length) throw validation(problems);
    await repo.insertNotice(db, order.id, input.value.date, ctx.account.login, ctx.now);
    return buildDetail(db, order, ctx.today, ctx.account);
  });
  return { status: 201, body: detail };
}

export async function checkoutPreviewHandler(ctx) {
  const order = await repo.findOrder(ctx.pool, ctx.params.id);
  if (!order) throw notFound();
  const status = currentStatus(order, ctx.today);
  const message = stateConflict('checkout', status);
  if (message) throw conflict(message, status);
  const [problem] = checkoutProblems(ctx.query.date, order, ctx.today);
  if (problem) throw invalidQuery('date', problem.message);
  const chain = await chainForSettlement(ctx.pool, order);
  return { status: 200, body: previewView(settle(chain, ctx.query.date)) };
}

export async function postCheckoutHandler(ctx) {
  const input = parseCheckout(ctx.body);
  const detail = await withLockedOrder(ctx, 'checkout', async (db, order) => {
    const problems = input.problems.length ? input.problems : checkoutProblems(input.value.date, order, ctx.today);
    if (problems.length) throw validation(problems);
    const settlement = settle(await chainForSettlement(db, order), input.value.date);
    await repo.setCheckout(db, order.id, input.value.date, ctx.account.login, settlement, { recordedOn: ctx.today });
    return buildDetail(db, await repo.findOrder(db, order.id), ctx.today, ctx.account);
  });
  return { status: 200, body: detail };
}

export async function postTransferHandler(ctx) {
  if (ctx.account.role !== 'supervisor') throw new HttpError(403, 'FORBIDDEN_ROLE', '只有主管能转待处置');
  const detail = await withLockedOrder(ctx, 'transfer', async (db, order, status) => {
    const notices = await repo.findNotices(db, order.id);
    const check = transferCheck(order, notices, ctx.today);
    if (!check.allMet) {
      throw new HttpError(422, 'TRANSFER_CONDITIONS_NOT_MET', `没有转：条件还不满足，单子保持“${STATUS_LABELS[status]}”`, {
        status, shortfalls: check.shortfalls,
      });
    }
    await repo.setTransfer(db, order.id, ctx.today, ctx.account.login);
    return buildDetail(db, await repo.findOrder(db, order.id), ctx.today, ctx.account);
  });
  return { status: 200, body: detail };
}

// 续寄：续寄单号由系统给，苗圃同原单、年份取续寄日（FR-034）
export async function postRenewalHandler(ctx) {
  const input = parseRenewal(ctx.body);
  const detail = await withSerialGuard(() => withLockedOrder(ctx, 'renew', async (db, order) => {
    const problems = [...input.problems, ...renewalProblems(input.value, order, ctx.today)];
    if (problems.length) {
      const rank = { renewDate: 1, pickupDate: 2 };
      throw validation(problems.sort((a, b) => rank[a.field] - rank[b.field]));
    }
    const { renewDate, pickupDate } = input.value;
    const newId = await repo.allocateFormalId(db, order.nursery, renewDate);
    const pots = await repo.findPots(db, order.id);
    // 续寄单沿用原单此刻的客户信息（004 FR-003）；原单没有时续寄单也没有、不写记录（A-1）
    const customer = customerOf(order);
    await repo.insertOrder(db, {
      id: newId, nursery: order.nursery, orderedOn: renewDate, checkIn: renewDate, pickupDate, pots, customer,
    }, ctx.account.login, ctx.now, { renewedFrom: order.id, formalId: true });
    if (customer) await repo.insertCustomerRecord(db, newId, 'renewal', ctx.account.login, ctx.today, ctx.now);
    await repo.setRenewed(db, order.id, newId, renewDate, ctx.account.login);
    return buildDetail(db, await repo.findOrder(db, newId), ctx.today, ctx.account);
  }));
  return { status: 201, body: detail };
}

/* ---------- 客户信息的补填与修改（004 编码计划 5.3） ---------- */

// 所有状态的单子都受理（不经过 stateConflict），只改这一张单的两列与记录（FR-005、FR-007、BR-2）
export async function postCustomerHandler(ctx) {
  const input = parseCustomer(ctx.body);
  const detail = await withTransaction(ctx.pool, async (db) => {
    const order = await repo.findOrder(db, ctx.params.id, { forUpdate: true });
    if (!order) throw notFound();
    if (input.problems.length) throw validation(input.problems);
    if (sameCustomer(order, input.value)) throw validation([{ field: 'customer', message: '客户信息没有改动' }]);
    const kind = order.customerName ? 'edited' : 'filled';
    await repo.setCustomer(db, order.seq, input.value);
    await repo.insertCustomerRecord(db, order.id, kind, ctx.account.login, ctx.today, ctx.now);
    return buildDetail(db, await repo.findOrder(db, order.id), ctx.today, ctx.account);
  });
  return { status: 200, body: detail };
}

/* ---------- 导出（004 编码计划第 7 节） ---------- */

const EXPORT_HEADER = ['单号', '客户姓名', '客户电话', '苗圃', '进园日', '约定取回日', '盆数'];
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// 只有主管能调用：角色在路由层先于查询参数检查（app.mjs，T-5）。同一只读快照里按列表的条件与排序取出全部单子
export async function exportOrdersHandler(ctx) {
  const { status, nursery, q, phone, sort } = ctx.query;
  const filters = { status, nursery, q, phone, sort };
  const rows = await withSnapshot(ctx.pool, async (db) => repo.exportRows(db, filters, await openStatusSeqs(db, filters, ctx.today)));
  const raw = await writeXlsx({
    sheetName: '寄养单',
    header: EXPORT_HEADER,
    // 电话在写入单元格前脱敏（组织约定）；没有客户信息的两格为空（FR-026）
    rows: rows.map((r) => [r.id, r.customerName, r.customerPhone ? maskPhone(r.customerPhone) : null, r.nursery, r.checkIn, r.pickupDate, r.potCount]),
  });
  const name = `寄养单清单-${ctx.today}.xlsx`;
  return {
    status: 200,
    raw,
    headers: {
      'Content-Type': XLSX_TYPE,
      'Content-Disposition': `attachment; filename="orders-${ctx.today}.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Content-Length': String(raw.length),
      'X-Export-Count': String(rows.length),
    },
  };
}

/* ---------- 参展暂停（002 编码计划 5.3） ---------- */

export async function postPauseHandler(ctx) {
  const input = parsePause(ctx.body);
  const detail = await withLockedOrder(ctx, 'pause', async (db, order) => {
    if (input.problems.length) throw validation(input.problems);
    const problems = pauseProblems(order, input.value);
    if (problems.length) throw validation(problems);
    await repo.insertPause(db, order.id, input.value, ctx.account.login, ctx.today, ctx.now);
    return buildDetail(db, await refreshCustody(db, order), ctx.today, ctx.account);
  });
  return { status: 201, body: detail };
}

// 锁单 → 状态 → 暂停是否存在 → PAUSE_LOCKED，再交给 fn
async function withLockedPause(ctx, action, fn) {
  return withLockedOrder(ctx, action, async (db, order, status) => {
    const pause = (order.pauses ?? []).find((p) => p.id === ctx.params.pauseId);
    if (!pause) throw new HttpError(404, 'PAUSE_NOT_FOUND', '找不到这次参展暂停');
    const locked = editableReason(order, pause, ctx.today, status);
    if (locked) throw new HttpError(409, locked.code, locked.message, locked.reason ? { reason: locked.reason } : { status });
    return fn(db, order, pause);
  });
}

export async function postPauseEndHandler(ctx) {
  const input = parsePauseEnd(ctx.body);
  const detail = await withLockedPause(ctx, 'pauseEdit', async (db, order, pause) => {
    if (input.problems.length) throw validation(input.problems);
    const { end } = input.value;
    if (end === pause.end) throw validation([{ field: 'end', message: '新的回园日期与原来相同，没有改变' }]);
    const problems = pauseProblems(order, { start: pause.start, end }, pause.id);
    if (problems.length) throw validation(problems);
    await repo.updatePauseEnd(db, pause.id, pause.end, end, ctx.account.login, ctx.today, ctx.now);
    return buildDetail(db, await refreshCustody(db, order), ctx.today, ctx.account);
  });
  return { status: 200, body: detail };
}

export async function postPauseCancelHandler(ctx) {
  const detail = await withLockedPause(ctx, 'pauseCancel', async (db, order, pause) => {
    await repo.cancelPause(db, pause.id, ctx.account.login, ctx.today, ctx.now);
    return buildDetail(db, await refreshCustody(db, order), ctx.today, ctx.account);
  });
  return { status: 200, body: detail };
}

/* ---------- 作废（002 编码计划 5.4） ---------- */

// 本单是续寄单时：原单按续寄日出园的结算（全链合并，含各单暂停，FR-046）
async function originalSettlement(db, order, { forUpdate = false } = {}) {
  if (!order.renewedFrom) return null;
  const original = await repo.findOrder(db, order.renewedFrom, { forUpdate });
  const chain = await chainForSettlement(db, original);
  return { original, settlement: settle(chain, original.renewedOn, { basis: 'renewal_voided' }) };
}

export async function voidPreviewHandler(ctx) {
  if (ctx.account.role !== 'supervisor') throw onlySupervisorVoids();
  const order = await repo.findOrder(ctx.pool, ctx.params.id);
  if (!order) throw notFound();
  const status = currentStatus(order, ctx.today);
  const message = stateConflict('void', status);
  if (message) throw conflict(message, status);
  const r = await originalSettlement(ctx.pool, order);
  return {
    status: 200,
    body: r
      ? { original: { id: r.original.id, renewedOn: r.original.renewedOn }, settlement: previewView(r.settlement) }
      : { original: null, settlement: null },
  };
}

export async function postVoidHandler(ctx) {
  if (ctx.account.role !== 'supervisor') throw onlySupervisorVoids();
  const input = parseVoid(ctx.body);
  const detail = await withLockedOrder(ctx, 'void', async (db, order) => {
    const problems = input.problems.length ? input.problems : voidReasonProblems(input.value.reason);
    if (problems.length) throw validation(problems);
    const r = await originalSettlement(db, order, { forUpdate: true });
    if (r) await repo.setCheckout(db, r.original.id, r.original.renewedOn, ctx.account.login, r.settlement, { recordedOn: ctx.today });
    await repo.setVoid(db, order.seq, ctx.today, ctx.account.login, input.value.reason.trim());
    return buildDetail(db, await repo.findOrder(db, order.id), ctx.today, ctx.account);
  });
  return { status: 200, body: detail };
}

/* ---------- 转苗圃（002 编码计划 5.4） ---------- */

async function targetProblem(db, order, nursery) {
  if (!(await repo.listNurseries(db)).includes(nursery)) return '不是系统里已有的苗圃代码';
  if (nursery === order.nursery) return '不能是当前苗圃';
  return null;
}

export async function movePreviewHandler(ctx) {
  const order = await repo.findOrder(ctx.pool, ctx.params.id);
  if (!order) throw notFound();
  const status = currentStatus(order, ctx.today);
  const message = stateConflict('move', status);
  if (message) throw conflict(message, status);
  const { nursery } = ctx.query;
  const problem = await targetProblem(ctx.pool, order, nursery);
  if (problem) throw invalidQuery('nursery', problem);
  if (!order.formalId) return { status: 200, body: { nursery, newId: order.id, idChanges: false } };
  const newId = await repo.peekFormalId(ctx.pool, nursery, order.orderedOn);
  if (!newId) throw new HttpError(409, 'ID_SERIAL_EXHAUSTED', `该苗圃 ${order.orderedOn.slice(0, 4)} 年的单号已用完（最多 ${repo.MAX_SERIAL} 张）`);
  return { status: 200, body: { nursery, newId, idChanges: true } };
}

export async function postMoveHandler(ctx) {
  const input = parseMove(ctx.body);
  const detail = await withSerialGuard(() => withLockedOrder(ctx, 'move', async (db, order) => {
    if (input.problems.length) throw validation(input.problems);
    const { nursery } = input.value;
    const problem = await targetProblem(db, order, nursery);
    if (problem) throw validation([{ field: 'nursery', message: `转入苗圃${problem}` }]);
    const newId = order.formalId ? await repo.allocateFormalId(db, nursery, order.orderedOn) : order.id;
    await repo.moveOrder(db, order.seq, { newId, toNursery: nursery });
    await repo.insertMove(db, newId, { date: ctx.today, from: order.nursery, to: nursery, oldId: order.id, newId }, ctx.account.login, ctx.now);
    return buildDetail(db, await repo.findOrder(db, newId), ctx.today, ctx.account);
  }));
  return { status: 200, body: detail };
}
