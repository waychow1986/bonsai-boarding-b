// 寄养单、盆栽、通知、出园、转待处置、续寄的 SQL（编码计划第二节第 12 步）。
// 注意：orders.custody_from 只按原口径计算、仅供回退到 003 之前的代码时使用，本版代码不读取（见 statusSql 与 setCustodyFrom 的说明）。
// db 可以是连接池或事务中的连接。

import { jointNumber } from '../domain/joint.mjs';

// 每页条数可选 20、50、100，缺省 20（004 FR-016）
export const PAGE_SIZES = [20, 50, 100];
export const DEFAULT_PAGE_SIZE = 20;

// 排序（004 FR-017）：进园日相同的两种排序下都按登记先后倒序。按参数从固定字符串中选，不拼接用户输入
export const SORTS = {
  checkin_desc: 'o.check_in DESC, o.seq DESC',
  checkin_asc: 'o.check_in ASC, o.seq DESC',
};
export const DEFAULT_SORT = 'checkin_desc';

// 列表的状态表达式（003 编码计划第 5 节）。已作废、已结束、待处置直接在 SQL 里判断；
// 进行中的单子（在养、待取、代管）由 api.mjs 用领域函数 currentStatus 按今天适用的口径判断后，
// 把代管、待取的 seq 列表作为参数传进来（custodyParam、awaitingParam 为参数序号），与详情页用同一个判断（AC4）。
// orders.custody_from 只按原口径（约定取回日之后第 7 个非暂停养护日的下一天）计算，仅供回退到 003 之前的代码时列表使用；
// 本版代码不读取它判断状态或日期，2027-03-01 以后它与页面显示的代管起始日可能不同，不要读取。
export function statusSql(custodyParam, awaitingParam) {
  return `CASE
  WHEN o.voided_on IS NOT NULL THEN 'voided'
  WHEN o.checked_out_on IS NOT NULL OR o.renewed_to IS NOT NULL THEN 'closed'
  WHEN o.transferred_on IS NOT NULL THEN 'pending_disposal'
  WHEN o.seq = ANY($${custodyParam}::bigint[]) THEN 'custody'
  WHEN o.seq = ANY($${awaitingParam}::bigint[]) THEN 'awaiting_pickup'
  ELSE 'boarding' END`;
}

const ORDER_COLUMNS = `o.seq, o.id, o.nursery, o.ordered_on, o.check_in, o.pickup_date, o.created_at,
  o.renewed_from, o.renewed_to, o.renewed_on, o.checked_out_on, o.transferred_on, o.settlement,
  o.formal_id, o.custody_from, o.voided_on, o.void_reason, o.customer_name, o.customer_phone,
  o.checked_out_recorded_on, o.joint_checkout_id,
  rb.name AS renewed_by_name, cb.name AS checked_out_by_name, tb.name AS transferred_by_name, vb.name AS voided_by_name`;

const ORDER_JOINS = `LEFT JOIN accounts rb ON rb.login = o.renewed_by
  LEFT JOIN accounts cb ON cb.login = o.checked_out_by
  LEFT JOIN accounts tb ON tb.login = o.transferred_by
  LEFT JOIN accounts vb ON vb.login = o.voided_by`;

function mapOrder(r) {
  return {
    seq: String(r.seq),
    id: r.id,
    nursery: r.nursery,
    orderedOn: r.ordered_on,
    checkIn: r.check_in,
    pickupDate: r.pickup_date,
    renewedFrom: r.renewed_from,
    renewedTo: r.renewed_to,
    renewedOn: r.renewed_on,
    renewedByName: r.renewed_by_name,
    checkedOutOn: r.checked_out_on,
    checkedOutByName: r.checked_out_by_name,
    transferredOn: r.transferred_on,
    transferredByName: r.transferred_by_name,
    settlement: r.settlement,
    formalId: r.formal_id,
    custodyFromStored: r.custody_from, // 只供 refreshCustody 比较是否需要写回；只按原口径计算、仅供回退，不要读取
    voidedOn: r.voided_on,
    voidedByName: r.voided_by_name,
    voidReason: r.void_reason,
    customerName: r.customer_name,
    customerPhone: r.customer_phone,
    checkedOutRecordedOn: r.checked_out_recorded_on,
    jointCheckoutId: r.joint_checkout_id,
  };
}

// 当前单号或原单号 → { seq, viaFormerId }；找不到时为 null（002 编码计划 M-5）
export async function resolveSeq(db, idOrFormer) {
  const cur = await db.query('SELECT seq FROM orders WHERE id = $1', [idOrFormer]);
  if (cur.rows.length) return { seq: String(cur.rows[0].seq), viaFormerId: false };
  const former = await db.query(
    'SELECT o.seq FROM order_moves m JOIN orders o ON o.id = m.order_id WHERE m.old_id = $1 AND m.old_id <> m.new_id',
    [idOrFormer],
  );
  return former.rows.length ? { seq: String(former.rows[0].seq), viaFormerId: true } : null;
}

// 按当前单号或原单号读出一张单（带参展暂停与转苗圃记录）。forUpdate 时按不变的 seq 先锁住这一行（T-2）
export async function findOrder(db, idOrFormer, { forUpdate = false } = {}) {
  const hit = await resolveSeq(db, idOrFormer);
  if (!hit) return null;
  if (forUpdate) {
    const locked = await db.query('SELECT id FROM orders WHERE seq = $1 FOR UPDATE', [hit.seq]);
    if (!locked.rows.length) return null;
  }
  const { rows } = await db.query(`SELECT ${ORDER_COLUMNS} FROM orders o ${ORDER_JOINS} WHERE o.seq = $1`, [hit.seq]);
  if (!rows[0]) return null;
  const order = mapOrder(rows[0]);
  const pauses = await findPauses(db, order.id);
  const moves = await findMoves(db, order.id);
  return { ...order, pauses, moves, openedByFormerId: hit.viaFormerId ? idOrFormer : null };
}

export async function findPauses(db, orderId) {
  const ids = Array.isArray(orderId) ? orderId : [orderId];
  const { rows } = await db.query(
    `SELECT p.id::text AS id, p.order_id, p.start_on, p.end_on, p.created_on, ca.name AS created_by_name,
            p.cancelled_on, xa.name AS cancelled_by_name
       FROM pauses p JOIN accounts ca ON ca.login = p.created_by LEFT JOIN accounts xa ON xa.login = p.cancelled_by
      WHERE p.order_id = ANY($1::text[]) ORDER BY p.start_on, p.id`,
    [ids],
  );
  const edits = await db.query(
    `SELECT e.pause_id::text AS pause_id, e.from_end, e.to_end, e.edited_on, a.name
       FROM pause_edits e JOIN pauses p ON p.id = e.pause_id JOIN accounts a ON a.login = e.edited_by
      WHERE p.order_id = ANY($1::text[]) ORDER BY e.id`,
    [ids],
  );
  const byPause = new Map();
  for (const e of edits.rows) {
    if (!byPause.has(e.pause_id)) byPause.set(e.pause_id, []);
    byPause.get(e.pause_id).push({ fromEnd: e.from_end, toEnd: e.to_end, date: e.edited_on, byName: e.name });
  }
  const list = rows.map((r) => ({
    id: r.id,
    orderId: r.order_id,
    start: r.start_on,
    end: r.end_on,
    createdOn: r.created_on,
    createdByName: r.created_by_name,
    cancelled: r.cancelled_on ? { date: r.cancelled_on, byName: r.cancelled_by_name } : null,
    edits: byPause.get(r.id) ?? [],
  }));
  return Array.isArray(orderId) ? list : list.map(({ orderId: _, ...p }) => p);
}

export async function findMoves(db, orderId) {
  const ids = Array.isArray(orderId) ? orderId : [orderId];
  const { rows } = await db.query(
    `SELECT m.order_id, m.moved_on, m.from_nursery, m.to_nursery, m.old_id, m.new_id, a.name
       FROM order_moves m JOIN accounts a ON a.login = m.moved_by
      WHERE m.order_id = ANY($1::text[]) ORDER BY m.id`,
    [ids],
  );
  const list = rows.map((r) => ({
    orderId: r.order_id, date: r.moved_on, from: r.from_nursery, to: r.to_nursery, oldId: r.old_id, newId: r.new_id, byName: r.name,
  }));
  return Array.isArray(orderId) ? list : list.map(({ orderId: _, ...m }) => m);
}

// 原单号：转苗圃时换下来的号，按先后排列
export const formerIdsOf = (moves) => moves.filter((m) => m.oldId !== m.newId).map((m) => m.oldId);

// 单号是否已被占用：当前单号或原单号（I-1）
export async function idTaken(db, id) {
  const { rows } = await db.query(
    'SELECT 1 FROM orders WHERE id = $1 UNION ALL SELECT 1 FROM order_moves WHERE old_id = $1 AND old_id <> new_id LIMIT 1',
    [id],
  );
  return rows.length > 0;
}

export class SerialExhaustedError extends Error {
  constructor(year) {
    super('ID_SERIAL_EXHAUSTED');
    this.year = year;
  }
}

export const MAX_SERIAL = 9999;
const formalPrefix = (nursery, orderedOn) => `JY${orderedOn.slice(2, 4)}${nursery}`;
const formalNumber = (prefix, serial) => `${prefix}${String(serial).padStart(4, '0')}`;

// 正式单号（M-3）：计数行按前缀取号并锁住到提交；与现有单号或原单号相同的号跳过（也算用掉，T-6）
export async function allocateFormalId(db, nursery, orderedOn) {
  const prefix = formalPrefix(nursery, orderedOn);
  for (;;) {
    const { rows } = await db.query(
      `INSERT INTO id_serials (prefix, last_serial) VALUES ($1, 1)
       ON CONFLICT (prefix) DO UPDATE SET last_serial = id_serials.last_serial + 1 RETURNING last_serial`,
      [prefix],
    );
    const serial = rows[0].last_serial;
    if (serial > MAX_SERIAL) throw new SerialExhaustedError(orderedOn.slice(0, 4));
    const id = formalNumber(prefix, serial);
    if (!(await idTaken(db, id))) return id;
  }
}

// 只读地算出下一个正式单号（转苗圃预览用）；用完时为 null
export async function peekFormalId(db, nursery, orderedOn) {
  const prefix = formalPrefix(nursery, orderedOn);
  const { rows } = await db.query('SELECT last_serial FROM id_serials WHERE prefix = $1', [prefix]);
  for (let serial = (rows[0]?.last_serial ?? 0) + 1; serial <= MAX_SERIAL; serial += 1) {
    const id = formalNumber(prefix, serial);
    if (!(await idTaken(db, id))) return id;
  }
  return null;
}

export async function findPots(db, orderId) {
  const { rows } = await db.query(
    'SELECT position, diameter_cm::text AS diameter_cm, daily_price::text AS daily_price FROM pots WHERE order_id = $1 ORDER BY position',
    [orderId],
  );
  return rows.map((r) => ({ position: r.position, diameterCm: r.diameter_cm, dailyPrice: r.daily_price }));
}

export async function findNotices(db, orderId) {
  const { rows } = await db.query(
    `SELECT n.id::text AS id, n.notice_date, n.recorded_at, a.name
       FROM notices n JOIN accounts a ON a.login = n.recorded_by
      WHERE n.order_id = $1 ORDER BY n.notice_date, n.id`,
    [orderId],
  );
  return rows.map((r) => ({ id: r.id, date: r.notice_date, recordedAt: r.recorded_at.toISOString(), recordedByName: r.name }));
}

// 整条续寄链（从原单到链尾），每张单带盆栽
export async function findChain(db, order) {
  const before = [];
  let cur = order;
  while (cur.renewedFrom) {
    cur = await findOrder(db, cur.renewedFrom);
    if (!cur) break;
    before.unshift(cur);
  }
  const after = [];
  cur = order;
  while (cur.renewedTo) {
    cur = await findOrder(db, cur.renewedTo);
    if (!cur) break;
    after.push(cur);
  }
  return [...before, order, ...after];
}

// value.customer：{ name, phone } 或空（旧单造数、原单没有客户信息的续寄单）
export async function insertOrder(db, value, by, now, { renewedFrom = null, formalId }) {
  await db.query(
    `INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, created_at, created_by, renewed_from, formal_id, customer_name, customer_phone)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [value.id, value.nursery, value.orderedOn, value.checkIn, value.pickupDate, now, by, renewedFrom, formalId,
      value.customer?.name ?? null, value.customer?.phone ?? null],
  );
  for (const pot of value.pots) {
    await db.query('INSERT INTO pots (order_id, position, diameter_cm, daily_price) VALUES ($1, $2, $3, $4)', [
      value.id, pot.position, pot.diameterCm, pot.dailyPrice,
    ]);
  }
}

export async function insertNotice(db, orderId, date, by, now) {
  await db.query('INSERT INTO notices (order_id, notice_date, recorded_by, recorded_at) VALUES ($1, $2, $3, $4)', [orderId, date, by, now]);
}

// recordedOn：办理日（005 FR-017，补登标记用；旧单造数的“上线前结算”为空）；jointId：一起结账编号（005 FR-041）
export async function setCheckout(db, orderId, date, by, settlement, { recordedOn = null, jointId = null } = {}) {
  await db.query(
    `UPDATE orders SET checked_out_on = $2, checked_out_by = $3, settlement = $4, checked_out_recorded_on = $5, joint_checkout_id = $6
      WHERE id = $1`,
    [orderId, date, by, JSON.stringify(settlement), recordedOn, jointId],
  );
}

export async function setTransfer(db, orderId, date, by) {
  await db.query('UPDATE orders SET transferred_on = $2, transferred_by = $3 WHERE id = $1', [orderId, date, by]);
}

export async function setRenewed(db, orderId, newId, date, by) {
  await db.query('UPDATE orders SET renewed_to = $2, renewed_on = $3, renewed_by = $4 WHERE id = $1', [orderId, newId, date, by]);
}

/* ---------- 客户信息（004 编码计划第 3 节、5.3） ---------- */

export async function setCustomer(db, seq, { name, phone }) {
  await db.query('UPDATE orders SET customer_name = $2, customer_phone = $3 WHERE seq = $1', [seq, name, phone]);
}

// 记录只存类别、办理人与日期，不存姓名和电话（FR-008）
export async function insertCustomerRecord(db, orderId, kind, by, today, now) {
  await db.query(
    'INSERT INTO customer_records (order_id, kind, recorded_on, recorded_by, recorded_at) VALUES ($1, $2, $3, $4, $5)',
    [orderId, kind, today, by, now],
  );
}

// 从新到旧；同一时刻按 id 倒序
export async function findCustomerRecords(db, orderId) {
  const { rows } = await db.query(
    `SELECT r.kind, r.recorded_on, a.name FROM customer_records r JOIN accounts a ON a.login = r.recorded_by
      WHERE r.order_id = $1 ORDER BY r.recorded_at DESC, r.id DESC`,
    [orderId],
  );
  return rows.map((r) => ({ kind: r.kind, date: r.recorded_on, by: { name: r.name } }));
}

/* ---------- 参展暂停、作废、转苗圃（002） ---------- */

export async function insertPause(db, orderId, { start, end }, by, today, now) {
  const { rows } = await db.query(
    `INSERT INTO pauses (order_id, start_on, end_on, created_on, created_by, created_at)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id::text AS id`,
    [orderId, start, end, today, by, now],
  );
  return rows[0].id;
}

export async function updatePauseEnd(db, pauseId, fromEnd, toEnd, by, today, now) {
  await db.query('UPDATE pauses SET end_on = $2 WHERE id = $1', [pauseId, toEnd]);
  await db.query(
    'INSERT INTO pause_edits (pause_id, from_end, to_end, edited_on, edited_by, edited_at) VALUES ($1, $2, $3, $4, $5, $6)',
    [pauseId, fromEnd, toEnd, today, by, now],
  );
}

export async function cancelPause(db, pauseId, by, today, now) {
  await db.query('UPDATE pauses SET cancelled_on = $2, cancelled_by = $3, cancelled_at = $4 WHERE id = $1', [pauseId, today, by, now]);
}

// 代管起始日（I-2）：没有推后时写 NULL。
// custody_from 只按原口径（约定取回日之后第 7 个非暂停养护日的下一天）计算，仅供回退到 003 之前的代码时列表使用；
// 本版代码不读取它判断状态或日期，2027-03-01 以后它与页面显示的代管起始日可能不同，不要读取
export async function setCustodyFrom(db, seq, date) {
  await db.query('UPDATE orders SET custody_from = $2 WHERE seq = $1', [seq, date]);
}

export async function setVoid(db, seq, date, by, reason) {
  await db.query('UPDATE orders SET voided_on = $2, voided_by = $3, void_reason = $4 WHERE seq = $1', [seq, date, by, reason]);
}

// 改主键时，盆栽、通知、暂停、转苗圃记录与续寄引用随外键级联更新（T-1）
export async function moveOrder(db, seq, { newId, toNursery }) {
  await db.query('UPDATE orders SET id = $2, nursery = $3 WHERE seq = $1', [seq, newId, toNursery]);
}

export async function insertMove(db, orderId, { date, from, to, oldId, newId }, by, now) {
  await db.query(
    `INSERT INTO order_moves (order_id, moved_on, from_nursery, to_nursery, old_id, new_id, moved_by, moved_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [orderId, date, from, to, oldId, newId, by, now],
  );
}

export async function listNurseries(db) {
  const { rows } = await db.query('SELECT nursery FROM orders GROUP BY nursery ORDER BY nursery COLLATE "C"');
  return rows.map((r) => r.nursery);
}

// 公共筛选条件：$1 苗圃、$2 单号、$3 完整电话、$4 电话末 4 位（004 编码计划 6.3）。
// 没有客户电话（NULL）的单子在两种电话条件下都不匹配（FR-012）
const LIST_BASE_WHERE = `($1::text IS NULL OR o.nursery = $1) AND ($2::text IS NULL OR strpos(o.id, $2) > 0
    OR EXISTS (SELECT 1 FROM order_moves m WHERE m.order_id = o.id AND m.old_id <> m.new_id AND strpos(m.old_id, $2) > 0))
    AND ($3::text IS NULL OR o.customer_phone = $3) AND ($4::text IS NULL OR right(o.customer_phone, 4) = $4)`;

// phone：phoneQuery 的结果或空 → 公共筛选条件的前 4 个参数
function baseParams({ nursery, q, phone }) {
  return [
    nursery ?? null,
    q ?? null,
    phone?.mode === 'full' ? phone.digits : null,
    phone?.mode === 'last4' ? phone.digits : null,
  ];
}

// 列表筛选条件下“进行中”的单子（未作废、未出园、未续寄、未转待处置），带参展暂停，供领域函数判断状态（003 编码计划第 5 节）
export async function findOpenOrders(db, filters) {
  const { rows } = await db.query(
    `SELECT o.seq, o.id, o.check_in, o.pickup_date FROM orders o
      WHERE ${LIST_BASE_WHERE} AND o.voided_on IS NULL AND o.checked_out_on IS NULL AND o.renewed_to IS NULL AND o.transferred_on IS NULL`,
    baseParams(filters),
  );
  if (!rows.length) return [];
  const byOrder = new Map(rows.map((r) => [r.id, []]));
  for (const p of await findPauses(db, rows.map((r) => r.id))) byOrder.get(p.orderId)?.push(p);
  return rows.map((r) => ({
    seq: String(r.seq),
    id: r.id,
    checkIn: r.check_in,
    pickupDate: r.pickup_date,
    checkedOutOn: null,
    renewedTo: null,
    transferredOn: null,
    voidedOn: null,
    pauses: byOrder.get(r.id),
  }));
}

// 列表：在数据库里筛选、计数和分页。进行中单子的状态由调用方用领域函数判断后，以 seq 列表传入（003 编码计划第 5 节）。
// filters.phone、pageSize、sort 可省略：缺省不按电话筛选、每页 20 张、进园日从新到旧（004 编码计划 6.3）
export async function listOrders(db, filters, { custodySeqs, awaitingSeqs }) {
  const { status, page } = filters;
  const pageSize = filters.pageSize ?? DEFAULT_PAGE_SIZE;
  const orderBy = SORTS[filters.sort ?? DEFAULT_SORT];
  const base = baseParams(filters);
  const STATUS = statusSql(5, 6);
  const counts = await db.query(
    `SELECT ${STATUS} AS status, count(*)::int AS n FROM orders o WHERE ${LIST_BASE_WHERE} GROUP BY 1`,
    [...base, custodySeqs, awaitingSeqs],
  );
  const statusCounts = { all: 0, boarding: 0, awaiting_pickup: 0, custody: 0, pending_disposal: 0, closed: 0, voided: 0 };
  for (const r of counts.rows) {
    statusCounts[r.status] = r.n;
    statusCounts.all += r.n;
  }
  const total = statusCounts[status];
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const pageBig = BigInt(page);
  let rows = [];
  if (pageBig <= BigInt(pageCount)) {
    const offset = (Number(pageBig) - 1) * pageSize;
    const res = await db.query(
      `SELECT ${ORDER_COLUMNS}, ${STATUS} AS status,
              (SELECT count(*)::int FROM pots p WHERE p.order_id = o.id) AS pot_count
         FROM orders o ${ORDER_JOINS}
        WHERE ${LIST_BASE_WHERE} AND ($7::text = 'all' OR ${STATUS} = $7)
        ORDER BY ${orderBy} LIMIT ${Number(pageSize)} OFFSET ${offset}`,
      [...base, custodySeqs, awaitingSeqs, status],
    );
    rows = res.rows;
  }
  const ids = rows.map((r) => r.id);
  const notices = new Map(ids.map((id) => [id, []]));
  if (ids.length) {
    const res = await db.query('SELECT order_id, notice_date FROM notices WHERE order_id = ANY($1::text[]) ORDER BY notice_date, id', [ids]);
    for (const r of res.rows) notices.get(r.order_id).push({ date: r.notice_date });
  }
  const pauses = ids.length ? await findPauses(db, ids) : [];
  const moves = ids.length ? await findMoves(db, ids) : [];
  const items = rows.map((r) => {
    const order = {
      ...mapOrder(r),
      pauses: pauses.filter((p) => p.orderId === r.id),
      moves: moves.filter((m) => m.orderId === r.id),
    };
    return { order, sqlStatus: r.status, potCount: r.pot_count, notices: notices.get(r.id) };
  });
  return { items, total, pageCount, statusCounts };
}

// 导出（004 编码计划 7.1）：与列表相同的条件与排序，不分页、不设上限；只取文件要的列
export async function exportRows(db, filters, { custodySeqs, awaitingSeqs }) {
  const STATUS = statusSql(5, 6);
  const orderBy = SORTS[filters.sort ?? DEFAULT_SORT];
  const { rows } = await db.query(
    `SELECT o.id, o.customer_name, o.customer_phone, o.nursery, o.check_in, o.pickup_date,
            (SELECT count(*)::int FROM pots p WHERE p.order_id = o.id) AS pot_count
       FROM orders o
      WHERE ${LIST_BASE_WHERE} AND ($7::text = 'all' OR ${STATUS} = $7)
      ORDER BY ${orderBy}`,
    [...baseParams(filters), custodySeqs, awaitingSeqs, filters.status],
  );
  return rows.map((r) => ({
    id: r.id, customerName: r.customer_name, customerPhone: r.customer_phone, nursery: r.nursery,
    checkIn: r.check_in, pickupDate: r.pickup_date, potCount: r.pot_count,
  }));
}

/* ---------- 对账单（005 编码计划 6.3）：都在同一个只读快照里调用 ---------- */

// 苗圃 nursery、出园日在 [from, to) 的已结算单子（已作废的单子没有出园日，不会出现）
export async function findSettledInMonth(db, nursery, from, to) {
  const { rows } = await db.query(
    `SELECT o.id, o.formal_id, o.checked_out_on, o.settlement, o.checked_out_recorded_on, o.joint_checkout_id, o.renewed_to,
            r.voided_on AS renewed_to_voided_on
       FROM orders o LEFT JOIN orders r ON r.id = o.renewed_to
      WHERE o.nursery = $1 AND o.checked_out_on >= $2 AND o.checked_out_on < $3`,
    [nursery, from, to],
  );
  return rows.map((r) => ({
    id: r.id,
    formalId: r.formal_id,
    checkOutDate: r.checked_out_on,
    settlement: r.settlement,
    recordedOn: r.checked_out_recorded_on,
    jointId: r.joint_checkout_id,
    renewedTo: r.renewed_to,
    renewedToVoidedOn: r.renewed_to_voided_on,
  }));
}

// 一起结账编号 → 同一次结账的各单 [{ id, total }]
export async function findJointMembers(db, jointIds) {
  const map = new Map();
  if (!jointIds.length) return map;
  const { rows } = await db.query(
    "SELECT id, joint_checkout_id, settlement->>'total' AS total FROM orders WHERE joint_checkout_id = ANY($1::text[]) ORDER BY id COLLATE \"C\"",
    [jointIds],
  );
  for (const r of rows) {
    if (!map.has(r.joint_checkout_id)) map.set(r.joint_checkout_id, []);
    map.get(r.joint_checkout_id).push({ id: r.id, total: r.total });
  }
  return map;
}

// 断号候选号的事实：当前单号命中的单（带暂停，供判断状态）、转苗圃换下的号、已续寄的单往后的各单
export async function findGapOrders(db, ids) {
  if (!ids.length) return { orders: [], moved: new Map(), after: new Map() };
  const { rows } = await db.query(`SELECT ${ORDER_COLUMNS} FROM orders o ${ORDER_JOINS} WHERE o.id = ANY($1::text[])`, [ids]);
  const orders = rows.map(mapOrder);
  const pauses = orders.length ? await findPauses(db, orders.map((o) => o.id)) : [];
  for (const o of orders) o.pauses = pauses.filter((p) => p.orderId === o.id);
  const movedRows = await db.query(
    `SELECT m.old_id, o.id, o.nursery FROM order_moves m JOIN orders o ON o.id = m.order_id
      WHERE m.old_id = ANY($1::text[]) AND m.old_id <> m.new_id`,
    [ids],
  );
  const moved = new Map(movedRows.rows.map((r) => [r.old_id, { newId: r.id, nursery: r.nursery }]));
  const renewed = orders.filter((o) => o.renewedTo).map((o) => o.id);
  const after = new Map();
  if (renewed.length) {
    const chain = await db.query(
      `WITH RECURSIVE c (start_id, id, renewed_to, checked_out_on, depth) AS (
         SELECT o.id, n.id, n.renewed_to, n.checked_out_on, 1 FROM orders o JOIN orders n ON n.id = o.renewed_to WHERE o.id = ANY($1::text[])
         UNION ALL
         SELECT c.start_id, n.id, n.renewed_to, n.checked_out_on, c.depth + 1 FROM c JOIN orders n ON n.id = c.renewed_to WHERE c.depth < 10000
       ) SELECT start_id, id, checked_out_on FROM c ORDER BY start_id, depth`,
      [renewed],
    );
    for (const r of chain.rows) {
      if (!after.has(r.start_id)) after.set(r.start_id, []);
      after.get(r.start_id).push({ id: r.id, checkedOutOn: r.checked_out_on });
    }
  }
  return { orders, moved, after };
}

// 系统里最早的出园日（全部苗圃）；还没有任何结算时为 null
export async function earliestCheckoutDate(db) {
  const { rows } = await db.query('SELECT min(checked_out_on) AS d FROM orders');
  return rows[0].d ?? null;
}

/* ---------- 一起结账（005 编码计划 7.3） ---------- */

export async function findJointCheckout(db, id) {
  const { rows } = await db.query(
    `SELECT j.id, j.nursery, j.checkout_date, j.created_on, a.name FROM joint_checkouts j JOIN accounts a ON a.login = j.created_by WHERE j.id = $1`,
    [id],
  );
  const r = rows[0];
  return r ? { id: r.id, nursery: r.nursery, date: r.checkout_date, recordedOn: r.created_on, byName: r.name } : null;
}


// 一起结账编号：按前缀取流水（计数行锁到提交），与已有编号相同时跳过（A-4）
export async function allocateJointId(db, prefix) {
  for (;;) {
    const { rows } = await db.query(
      `INSERT INTO joint_serials (prefix, last_serial) VALUES ($1, 1)
       ON CONFLICT (prefix) DO UPDATE SET last_serial = joint_serials.last_serial + 1 RETURNING last_serial`,
      [prefix],
    );
    const id = jointNumber(prefix, rows[0].last_serial);
    const taken = await db.query('SELECT 1 FROM joint_checkouts WHERE id = $1', [id]);
    if (!taken.rows.length) return id;
  }
}

export async function insertJointCheckout(db, { id, nursery, date, by, today, now }) {
  await db.query(
    'INSERT INTO joint_checkouts (id, nursery, checkout_date, created_by, created_on, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
    [id, nursery, date, by, today, now],
  );
}

// 同一电话、同一苗圃、还没结束（没有作废、没有出园、没有续寄）的单，按单号码点序（A-10）
export async function findOpenByPhone(db, phone, nursery) {
  const { rows } = await db.query(
    `SELECT o.id FROM orders o WHERE o.customer_phone = $1 AND o.nursery = $2
        AND o.voided_on IS NULL AND o.checked_out_on IS NULL AND o.renewed_to IS NULL ORDER BY o.id COLLATE "C"`,
    [phone, nursery],
  );
  return rows.map((r) => r.id);
}

export async function potCount(db, orderId) {
  const { rows } = await db.query('SELECT count(*)::int AS n FROM pots WHERE order_id = $1', [orderId]);
  return rows[0].n;
}
