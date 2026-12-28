// 寄养单的登记与查询。存储对象由调用方创建并传入，便于测试各用各的数据。

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function createStore() {
  return { orders: new Map() };
}

// 登记规则逐条判断，返回全部问题 [{ field, message }]；判断条件、消息原文和顺序与原来的 check 相同。
// 某字段缺少时不再对它报格式问题（原来遇到“缺少”就抛出，不会走到格式判断）。
export function orderProblems(input) {
  const problems = [];
  const missing = new Set();
  for (const field of ['id', 'nursery', 'orderedOn', 'checkIn', 'pickupDate']) {
    if (!input[field]) {
      missing.add(field);
      problems.push({ field, message: `缺少 ${field}` });
    }
  }
  const badFormat = new Set();
  for (const field of ['orderedOn', 'checkIn', 'pickupDate']) {
    if (!missing.has(field) && !DATE.test(input[field])) {
      badFormat.add(field);
      problems.push({ field, message: `${field} 不是 YYYY-MM-DD 格式` });
    }
  }
  const datesUsable = (field) => !missing.has(field) && !badFormat.has(field);
  if (datesUsable('checkIn') && datesUsable('pickupDate') && input.pickupDate < input.checkIn) {
    problems.push({ field: 'pickupDate', message: '约定取回日不能早于进园日' });
  }
  if (!Array.isArray(input.pots) || input.pots.length === 0) {
    problems.push({ field: 'pots', message: '至少要有一盆' });
  } else {
    input.pots.forEach((pot, i) => {
      if (pot === null || pot === undefined || !(pot.diameterCm > 0) || !(pot.dailyPrice > 0)) {
        problems.push({ field: `pots[${i}]`, message: '每盆要有大于 0 的盆径和日单价' });
      }
    });
  }
  return problems;
}

function check(input) {
  const [first] = orderProblems(input);
  if (first) {
    throw new Error(first.message);
  }
}

export function createOrder(store, input) {
  check(input);
  if (store.orders.has(input.id)) {
    throw new Error(`寄养单 ${input.id} 已存在`);
  }
  const order = { ...input, checkOut: null, pots: input.pots.map((pot) => ({ ...pot })) };
  store.orders.set(order.id, order);
  return order;
}

export function findOrder(store, id) {
  return store.orders.get(id) ?? null;
}

export function listOrders(store, nursery) {
  return [...store.orders.values()].filter((order) => !nursery || order.nursery === nursery);
}
