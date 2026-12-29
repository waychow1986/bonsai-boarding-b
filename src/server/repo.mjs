// 寄养单、盆栽、通知、出园、转待处置、续寄的 SQL（编码计划第二节第 12 步）。
// db 可以是连接池或事务中的连接。

export const PAGE_SIZE = 20;

// 与 src/domain/status.mjs 的 currentStatus 一致（D-10），$1 为今天
export const STATUS_SQL = `CASE
  WHEN o.checked_out_on IS NOT NULL OR o.renewed_to IS NOT NULL THEN 'closed'
  WHEN o.transferred_on IS NOT NULL THEN 'pending_disposal'
  WHEN $1::date >= o.pickup_date + 8 THEN 'custody'
  WHEN $1::date >= o.pickup_date THEN 'awaiting_pickup'
  ELSE 'boarding' END`;

const ORDER_COLUMNS = `o.seq, o.id, o.nursery, o.ordered_on, o.check_in, o.pickup_date, o.created_at,
  o.renewed_from, o.renewed_to, o.renewed_on, o.checked_out_on, o.transferred_on, o.settlement,
  rb.name AS renewed_by_name, cb.name AS checked_out_by_name, tb.name AS transferred_by_name`;

const ORDER_JOINS = `LEFT JOIN accounts rb ON rb.login = o.renewed_by
  LEFT JOIN accounts cb ON cb.login = o.checked_out_by
  LEFT JOIN accounts tb ON tb.login = o.transferred_by`;

function mapOrder(r) {
  return {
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
  };
}

export async function findOrder(db, id, { forUpdate = false } = {}) {
  if (forUpdate) {
    // 先锁住这一行，再带上姓名读出
    const locked = await db.query('SELECT id FROM orders WHERE id = $1 FOR UPDATE', [id]);
    if (!locked.rows.length) return null;
  }
  const { rows } = await db.query(`SELECT ${ORDER_COLUMNS} FROM orders o ${ORDER_JOINS} WHERE o.id = $1`, [id]);
  return rows[0] ? mapOrder(rows[0]) : null;
}

export async function orderExists(db, id) {
  const { rows } = await db.query('SELECT 1 FROM orders WHERE id = $1', [id]);
  return rows.length > 0;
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

export async function insertOrder(db, value, by, now, renewedFrom = null) {
  await db.query(
    `INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, created_at, created_by, renewed_from)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [value.id, value.nursery, value.orderedOn, value.checkIn, value.pickupDate, now, by, renewedFrom],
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

export async function setCheckout(db, orderId, date, by, settlement) {
  await db.query('UPDATE orders SET checked_out_on = $2, checked_out_by = $3, settlement = $4 WHERE id = $1', [
    orderId, date, by, JSON.stringify(settlement),
  ]);
}

export async function setTransfer(db, orderId, date, by) {
  await db.query('UPDATE orders SET transferred_on = $2, transferred_by = $3 WHERE id = $1', [orderId, date, by]);
}

export async function setRenewed(db, orderId, newId, date, by) {
  await db.query('UPDATE orders SET renewed_to = $2, renewed_on = $3, renewed_by = $4 WHERE id = $1', [orderId, newId, date, by]);
}

export async function listNurseries(db) {
  const { rows } = await db.query('SELECT nursery FROM orders GROUP BY nursery ORDER BY nursery COLLATE "C"');
  return rows.map((r) => r.nursery);
}

// 列表：状态在 SQL 里按今天计算，在数据库里筛选、计数和分页（D-10）
export async function listOrders(db, { status, nursery, q, page }, today) {
  const baseWhere = `($2::text IS NULL OR o.nursery = $2) AND ($3::text IS NULL OR strpos(o.id, $3) > 0)`;
  const counts = await db.query(
    `SELECT ${STATUS_SQL} AS status, count(*)::int AS n FROM orders o WHERE ${baseWhere} GROUP BY 1`,
    [today, nursery, q],
  );
  const statusCounts = { all: 0, boarding: 0, awaiting_pickup: 0, custody: 0, pending_disposal: 0, closed: 0 };
  for (const r of counts.rows) {
    statusCounts[r.status] = r.n;
    statusCounts.all += r.n;
  }
  const total = statusCounts[status];
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageBig = BigInt(page);
  let rows = [];
  if (pageBig <= BigInt(pageCount)) {
    const offset = (Number(pageBig) - 1) * PAGE_SIZE;
    const res = await db.query(
      `SELECT ${ORDER_COLUMNS}, ${STATUS_SQL} AS status,
              (SELECT count(*)::int FROM pots p WHERE p.order_id = o.id) AS pot_count
         FROM orders o ${ORDER_JOINS}
        WHERE ${baseWhere} AND ($4::text = 'all' OR ${STATUS_SQL} = $4)
        ORDER BY o.seq DESC LIMIT ${PAGE_SIZE} OFFSET ${offset}`,
      [today, nursery, q, status],
    );
    rows = res.rows;
  }
  const ids = rows.map((r) => r.id);
  const notices = new Map(ids.map((id) => [id, []]));
  if (ids.length) {
    const res = await db.query('SELECT order_id, notice_date FROM notices WHERE order_id = ANY($1::text[]) ORDER BY notice_date, id', [ids]);
    for (const r of res.rows) notices.get(r.order_id).push({ date: r.notice_date });
  }
  const items = rows.map((r) => ({ order: mapOrder(r), sqlStatus: r.status, potCount: r.pot_count, notices: notices.get(r.id) }));
  return { items, total, pageCount, statusCounts };
}
