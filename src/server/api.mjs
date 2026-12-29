// 接口处理（编码计划第六节）。每个处理函数收到 ctx：{ pool, req, params, query, body, account, now, today }，
// 返回 { status, body, headers? } 或抛出 HttpError。

import { settle, dailyAmounts, isLargePot, potMultiplier } from '../domain/billing.mjs';
import * as D from '../domain/decimal.mjs';
import {
  currentStatus, custodyDayNumber, custodyFrom, earliestTransferDate, STATUS_LABELS, STATUSES,
} from '../domain/status.mjs';
import { transferCheck } from '../domain/transfer.mjs';
import { allowedActions, checkoutProblems, noticeProblems, renewalProblems, stateConflict } from '../domain/rules.mjs';
import { clearSessionCookie, login, logout, SESSION_IDLE_MINUTES, sessionCookie } from './auth.mjs';
import { withTransaction } from './db.mjs';
import { HttpError, invalidQuery } from './http.mjs';
import { parseCheckout, parseDateField, parseLogin, parseNewOrder, parseNotice, parseRenewal } from './input.mjs';
import * as repo from './repo.mjs';

const LIST_STATUS_VALUES = ['all', ...STATUSES];

export const LIST_QUERY = [
  {
    name: 'status',
    parse: (v) => (LIST_STATUS_VALUES.includes(v) ? { value: v } : { reason: `必须是 ${LIST_STATUS_VALUES.join('、')} 之一` }),
    missing: () => ({ value: 'all' }),
  },
  { name: 'nursery', parse: (v) => (v === '' ? { reason: '不能为空' } : { value: v }), missing: () => ({ value: null }) },
  { name: 'q', parse: (v) => (v === '' ? { reason: '不能为空' } : { value: v }), missing: () => ({ value: null }) },
  {
    name: 'page',
    parse: (v) => (/^[1-9][0-9]*$/.test(v) ? { value: v } : { reason: '必须是大于等于 1 的整数' }),
    missing: () => ({ value: '1' }),
  },
];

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

const validation = (problems) => new HttpError(400, 'VALIDATION_FAILED', problems.map((p) => p.message).join('；'), { problems });
const notFound = () => new HttpError(404, 'ORDER_NOT_FOUND', '找不到该寄养单');
const conflict = (message, status) => new HttpError(409, 'ORDER_STATE_CONFLICT', message, { status });

const isDuplicateId = (err) => err?.code === '23505' && err?.constraint === 'orders_pkey';

/* ---------- 视图 ---------- */

function noteFacts(order, status, today, notices) {
  const custodyDay = status === 'custody' ? custodyDayNumber(order, today) : null;
  return {
    checkIn: order.checkIn,
    pickupDate: order.pickupDate,
    custodyFrom: custodyFrom(order),
    custodyDay,
    transferEligible: status === 'custody' && transferCheck(order, notices, today).allMet,
    transferredOn: order.transferredOn,
    transferredBy: order.transferredOn ? { name: order.transferredByName } : null,
    checkedOutOn: order.checkedOutOn,
    renewedTo: order.renewedTo,
    renewedOn: order.renewedOn,
  };
}

export function summaryView(order, potCount, notices, today) {
  const status = currentStatus(order, today);
  const last = notices.length ? notices.map((n) => n.date).sort().at(-1) : null;
  return {
    id: order.id,
    nursery: order.nursery,
    checkIn: order.checkIn,
    pickupDate: order.pickupDate,
    potCount,
    status,
    statusLabel: STATUS_LABELS[status],
    renewedFrom: order.renewedFrom,
    noteFacts: noteFacts(order, status, today, notices),
    lastNotice: last ? { date: last, count: notices.length } : null,
  };
}

function potView(pot) {
  const { base, surcharged } = dailyAmounts(pot);
  return {
    position: pot.position,
    diameterCm: D.format(D.parseDecimal(pot.diameterCm)),
    dailyPrice: D.format(D.parseDecimal(pot.dailyPrice)),
    large: isLargePot(pot.diameterCm),
    multiplier: D.format(potMultiplier(pot.diameterCm)),
    dailyBase: D.format(base),
    dailySurcharged: D.format(surcharged),
  };
}

export async function buildDetail(db, order, today, account) {
  const [pots, notices, chain] = await Promise.all([repo.findPots(db, order.id), repo.findNotices(db, order.id), repo.findChain(db, order)]);
  const status = currentStatus(order, today);
  const tail = chain[chain.length - 1];
  const check = status === 'awaiting_pickup' || status === 'custody' ? transferCheck(order, notices, today) : null;
  return {
    id: order.id,
    nursery: order.nursery,
    orderedOn: order.orderedOn,
    checkIn: order.checkIn,
    pickupDate: order.pickupDate,
    status,
    statusLabel: STATUS_LABELS[status],
    dates: { awaitingFrom: order.pickupDate, custodyFrom: custodyFrom(order), earliestTransferDate: earliestTransferDate(order) },
    custodyDay: status === 'custody' ? custodyDayNumber(order, today) : null,
    pots: pots.map(potView),
    notices: notices.map((n) => ({
      id: n.id, date: n.date, recordedBy: { name: n.recordedByName }, recordedAt: n.recordedAt, countsForTransfer: n.date >= order.pickupDate,
    })),
    transfer: order.transferredOn ? { date: order.transferredOn, by: { name: order.transferredByName } } : null,
    transferCheck: check ? { conditions: check.conditions, allMet: check.allMet, shortfalls: check.shortfalls } : null,
    checkOut: order.checkedOutOn ? { date: order.checkedOutOn, by: { name: order.checkedOutByName } } : null,
    renewedFrom: order.renewedFrom,
    renewal: order.renewedTo ? { to: order.renewedTo, date: order.renewedOn, by: { name: order.renewedByName } } : null,
    chain: chain.map((c) => {
      const s = currentStatus(c, today);
      return {
        id: c.id,
        status: s,
        statusLabel: STATUS_LABELS[s],
        checkIn: c.checkIn,
        endDate: c.renewedOn ?? c.checkedOutOn ?? null,
        endReason: c.renewedOn ? 'renewal' : c.checkedOutOn ? 'checkout' : null,
        current: c.id === order.id,
      };
    }),
    settlement: order.checkedOutOn ? order.settlement : null,
    settledAt: order.renewedTo && tail.checkedOutOn ? tail.id : null,
    noteFacts: noteFacts(order, status, today, notices),
    actions: allowedActions(order, today, account.role),
  };
}

async function chainForSettlement(db, order) {
  const chain = await repo.findChain(db, order);
  const upto = chain.slice(0, chain.findIndex((c) => c.id === order.id) + 1);
  return Promise.all(upto.map(async (c) => ({ ...c, pots: await repo.findPots(db, c.id) })));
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
  return { status: 200, body: { account: ctx.account, today: ctx.today, sessionIdleMinutes: SESSION_IDLE_MINUTES } };
}

/* ---------- 寄养单 ---------- */

export async function listOrdersHandler(ctx) {
  const { status, nursery, q, page } = ctx.query;
  const result = await repo.listOrders(ctx.pool, { status, nursery, q, page }, ctx.today);
  const nurseries = await repo.listNurseries(ctx.pool);
  return {
    status: 200,
    body: {
      items: result.items.map((it) => summaryView(it.order, it.potCount, it.notices, ctx.today)),
      total: result.total,
      page: Number(page),
      pageSize: repo.PAGE_SIZE,
      pageCount: result.pageCount,
      statusCounts: result.statusCounts,
      nurseries,
    },
  };
}

export async function createOrderHandler(ctx) {
  const input = parseNewOrder(ctx.body);
  const problems = [...input.problems];
  const id = ctx.body.id;
  if (typeof id === 'string' && id !== '' && (await repo.orderExists(ctx.pool, id))) {
    problems.push({ field: 'id', message: `寄养单 ${id} 已存在` });
  }
  if (problems.length) throw validation(problems);
  try {
    const detail = await withTransaction(ctx.pool, async (db) => {
      await repo.insertOrder(db, input.value, ctx.account.login, ctx.now);
      return buildDetail(db, await repo.findOrder(db, input.value.id), ctx.today, ctx.account);
    });
    return { status: 201, body: detail };
  } catch (err) {
    if (isDuplicateId(err)) throw validation([{ field: 'id', message: `寄养单 ${input.value.id} 已存在` }]);
    throw err;
  }
}

export async function getOrderHandler(ctx) {
  const order = await repo.findOrder(ctx.pool, ctx.params.id);
  if (!order) throw notFound();
  return { status: 200, body: await buildDetail(ctx.pool, order, ctx.today, ctx.account) };
}

// 在事务中锁住该单，检查是否存在与前提状态，再交给 fn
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
  return { status: 200, body: settle(chain, ctx.query.date) };
}

export async function postCheckoutHandler(ctx) {
  const input = parseCheckout(ctx.body);
  const detail = await withLockedOrder(ctx, 'checkout', async (db, order) => {
    const problems = input.problems.length ? input.problems : checkoutProblems(input.value.date, order, ctx.today);
    if (problems.length) throw validation(problems);
    const settlement = settle(await chainForSettlement(db, order), input.value.date);
    await repo.setCheckout(db, order.id, input.value.date, ctx.account.login, settlement);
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

export async function postRenewalHandler(ctx) {
  const input = parseRenewal(ctx.body);
  try {
    const detail = await withLockedOrder(ctx, 'renew', async (db, order) => {
      const problems = [...input.problems, ...renewalProblems(input.value, order, ctx.today)];
      if (input.value.newId !== undefined && (await repo.orderExists(db, input.value.newId))) {
        problems.push({ field: 'newId', message: `寄养单 ${input.value.newId} 已存在` });
      }
      if (problems.length) {
        const rank = { newId: 0, renewDate: 1, pickupDate: 2 };
        throw validation(problems.sort((a, b) => rank[a.field] - rank[b.field]));
      }
      const { newId, renewDate, pickupDate } = input.value;
      const pots = await repo.findPots(db, order.id);
      await repo.insertOrder(db, {
        id: newId, nursery: order.nursery, orderedOn: renewDate, checkIn: renewDate, pickupDate, pots,
      }, ctx.account.login, ctx.now, order.id);
      await repo.setRenewed(db, order.id, newId, renewDate, ctx.account.login);
      return buildDetail(db, await repo.findOrder(db, newId), ctx.today, ctx.account);
    });
    return { status: 201, body: detail };
  } catch (err) {
    if (isDuplicateId(err)) throw validation([{ field: 'newId', message: `寄养单 ${input.value.newId} 已存在` }]);
    throw err;
  }
}
