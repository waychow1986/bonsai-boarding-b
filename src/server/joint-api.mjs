// 几张单一起结账（005 编码计划第 7 节）：候选、预览（都不改数据）与确认。
// 三个接口在路由上只放行前台与主管（财务 403）。单子列表放在 JSON 请求体里，不用查询参数（T-6）。

import { settle } from '../domain/billing.mjs';
import { formatFull } from '../domain/dates.mjs';
import * as D from '../domain/decimal.mjs';
import { jointPrefix, jointProblem } from '../domain/joint.mjs';
import { ruleFor, ruleView } from '../domain/rulebook.mjs';
import { currentStatus, STATUS_LABELS } from '../domain/status.mjs';
import { chainForSettlement, jointCheckoutView, previewView } from './api.mjs';
import { withSnapshot, withTransaction } from './db.mjs';
import { HttpError } from './http.mjs';
import { parseDateField } from './input.mjs';
import * as repo from './repo.mjs';

const validation = (problems) => new HttpError(400, 'VALIDATION_FAILED', problems.map((p) => p.message).join('；'), { problems });
const notFound = () => new HttpError(404, 'ORDER_NOT_FOUND', '找不到该寄养单');
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const isTextArray = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

function parseFromDate(body) {
  const problems = [];
  if (body.from === undefined || body.from === null || body.from === '') problems.push({ field: 'from', message: '缺少 from' });
  else if (typeof body.from !== 'string') problems.push({ field: 'from', message: 'from 必须是文字' });
  const d = parseDateField(body.date, 'date', '出园日');
  if (d.problem) problems.push(d.problem);
  return problems;
}

function parseOptions(body) {
  const problems = parseFromDate(body);
  if (body.added !== undefined && !isTextArray(body.added)) problems.push({ field: 'added', message: 'added 必须是文字组成的数组' });
  if (problems.length) throw validation(problems);
  return { from: body.from, date: body.date, added: body.added ?? [] };
}

function parseSelection(body) {
  const problems = parseFromDate(body);
  const ids = body.orderIds;
  if (!isTextArray(ids)) problems.push({ field: 'orderIds', message: 'orderIds 必须是文字组成的数组' });
  else if (ids.length < 2) problems.push({ field: 'orderIds', message: '至少选 2 张单才能一起结账；只结一张请用“登记出园”。' });
  else if (new Set(ids).size !== ids.length) problems.push({ field: 'orderIds', message: '同一张单不能选两次' });
  else if (typeof body.from === 'string' && body.from !== '' && !ids.includes(body.from)) {
    problems.push({ field: 'orderIds', message: `所选的单子里没有进入时的单 ${body.from}` });
  }
  if (problems.length) throw validation(problems);
  return { from: body.from, date: body.date, orderIds: ids };
}

const customerOf = (o) => (o.customerName ? { name: o.customerName, phone: o.customerPhone } : null);

async function optionView(db, o, source, from, date, today) {
  const status = currentStatus(o, today);
  const reason = jointProblem(o, from, date, today);
  return {
    id: o.id,
    source,
    nursery: o.nursery,
    status,
    statusLabel: STATUS_LABELS[status],
    checkIn: o.checkIn,
    pickupDate: o.pickupDate,
    potCount: await repo.potCount(db, o.id),
    customer: customerOf(o),
    eligible: reason === null,
    reason,
  };
}

// 7.1 候选单：from 本身；同一电话、同一苗圃、还没结束的其他单（按单号）；按单号添加的单（按添加先后）
export async function optionsHandler(ctx) {
  const input = parseOptions(ctx.body);
  const db = ctx.pool;
  const from = await repo.findOrder(db, input.from);
  if (!from) throw notFound();
  const orders = [await optionView(db, from, 'from', from, input.date, ctx.today)];
  const missing = [];
  if (from.customerPhone) {
    for (const id of await repo.findOpenByPhone(db, from.customerPhone, from.nursery)) {
      if (id === from.id) continue;
      const o = await repo.findOrder(db, id);
      if (o) orders.push(await optionView(db, o, 'auto', from, input.date, ctx.today));
    }
    for (const raw of input.added) {
      const o = await repo.findOrder(db, raw);
      if (!o) {
        if (!missing.includes(raw)) missing.push(raw);
      } else if (!orders.some((x) => x.id === o.id)) orders.push(await optionView(db, o, 'added', from, input.date, ctx.today));
    }
  }
  return {
    status: 200,
    body: { from: { id: from.id, nursery: from.nursery, customer: customerOf(from) }, date: input.date, today: ctx.today, orders, missing },
  };
}

const rejected = (problems, date) => new HttpError(
  409,
  'JOINT_CHECKOUT_REJECTED',
  `选中的单子里有 ${problems.length} 张在${formatFull(date)}不能一起结账`,
  { orders: problems },
);

// 读出所选各单并逐张检查；forUpdate 时先按不变的 seq 从小到大逐个锁行（T-5）
async function loadSelection(db, input, today, { forUpdate = false } = {}) {
  const hits = [];
  const problems = [];
  for (const raw of input.orderIds) {
    const hit = await repo.resolveSeq(db, raw);
    if (!hit) problems.push({ id: raw, reason: `没有单号为 ${raw} 的寄养单` });
    else hits.push({ raw, seq: hit.seq });
  }
  if (new Set(hits.map((h) => h.seq)).size !== hits.length) throw validation([{ field: 'orderIds', message: '同一张单不能选两次' }]);
  hits.sort((a, b) => (BigInt(a.seq) < BigInt(b.seq) ? -1 : BigInt(a.seq) > BigInt(b.seq) ? 1 : 0));
  if (forUpdate) {
    for (const h of hits) await db.query('SELECT 1 FROM orders WHERE seq = $1 FOR UPDATE', [h.seq]);
  }
  const orders = [];
  for (const h of hits) orders.push(await repo.findOrder(db, h.raw));
  const from = orders.find((o) => o.id === input.from || o.openedByFormerId === input.from);
  if (!from) throw notFound();
  for (const o of orders) {
    const reason = jointProblem(o, from, input.date, today);
    if (reason) problems.push({ id: o.id, reason });
  }
  if (problems.length) throw rejected(problems, input.date);
  orders.sort((a, b) => byCodePoint(a.id, b.id));
  return { from, orders };
}

// 7.2 预览（不改数据）：各单与单独出园预览相同的结算，合计为各单整单合计之和
export async function previewHandler(ctx) {
  const input = parseSelection(ctx.body);
  const { from, items } = await withSnapshot(ctx.pool, async (db) => {
    const sel = await loadSelection(db, input, ctx.today);
    const list = [];
    for (const o of sel.orders) {
      const settlement = previewView(settle(await chainForSettlement(db, o), input.date));
      list.push({ id: o.id, total: settlement.total, settlement });
    }
    return { from: sel.from, items: list };
  });
  return {
    status: 200,
    body: {
      from: from.id,
      date: input.date,
      rules: { ...ruleView(ruleFor(input.date)), basis: { kind: 'checkout', date: input.date } },
      orders: items,
      count: items.length,
      total: D.formatJiao(D.sum(items.map((x) => D.parseDecimal(x.total)))),
    },
  };
}

// 7.3 确认：一个事务里锁住全部单子、重新检查，取编号，逐张按现有登记出园结算并记上编号；任一张不满足整次不办（A-6）
export async function confirmHandler(ctx) {
  const input = parseSelection(ctx.body);
  const view = await withTransaction(ctx.pool, async (db) => {
    const { from, orders } = await loadSelection(db, input, ctx.today, { forUpdate: true });
    const jointId = await repo.allocateJointId(db, jointPrefix(from.nursery, input.date));
    await repo.insertJointCheckout(db, {
      id: jointId, nursery: from.nursery, date: input.date, by: ctx.account.login, today: ctx.today, now: ctx.now,
    });
    for (const o of orders) {
      const settlement = settle(await chainForSettlement(db, o), input.date);
      await repo.setCheckout(db, o.id, input.date, ctx.account.login, settlement, { recordedOn: ctx.today, jointId });
    }
    return jointCheckoutView(db, jointId);
  });
  return { status: 201, body: { jointCheckout: view } };
}
