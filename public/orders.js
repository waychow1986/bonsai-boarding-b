'use strict';
// 寄养单列表（FR-020～FR-026、LF-003、LF-004）。筛选条件放在网址里，原样转给 GET /api/orders。

(async function () {
  const app = document.getElementById('app');
  await loadMe();
  shell('list');
  const today = ME.today;
  const params = new URLSearchParams(location.search);
  const r = await api('GET', `/api/orders${location.search}`);
  clear(app);
  const flash = takeFlash();

  const head = h('div', { class: 'page-head' },
    h('div', {}, h('h1', {}, '寄养单'), h('div', { class: 'muted' }, `状态按今天（${fd(today)}）自动判断，不需要手动修改；作废的单子在“全部”和“已作废”里能查到`)),
    h('a', { class: 'btn primary', href: '/orders/new' }, '＋ 新建寄养单'));

  if (!r.ok) {
    // 筛选条件不合要求：不显示列表，说明是哪个条件、什么原因（不回显原值）
    const e = r.error;
    const text = e.code === 'INVALID_QUERY' ? `筛选条件不合要求：${e.param}（${e.reason}）。` : e.message;
    append(app, [head, h('div', { class: 'card' },
      h('div', { class: 'alert err', role: 'alert' }, text),
      h('a', { href: '/orders' }, '清除筛选，查看全部寄养单'))]);
    return;
  }

  const d = r.data;
  const status = params.get('status') || 'all';
  const nursery = params.get('nursery') || '';
  const q = params.get('q') || '';
  const keep = { status: status === 'all' ? '' : status, nursery, q };
  const listHref = (over) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...keep, ...over })) if (v) p.set(k, v);
    const s = p.toString();
    return `/orders${s ? `?${s}` : ''}`;
  };

  if (flash) {
    app.appendChild(h('div', { class: 'alert ok', role: 'status' }, flash.newId
      ? ['寄养单已保存，系统给的单号是 ', h('b', { class: 'mono' }, flash.newId), `，状态为“${flash.statusLabel}”。请把单号告诉客户。`]
      : flash.msg));
  }
  app.appendChild(head);

  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': '按状态筛选' },
    STATUS_TABS.map(([key, label]) => h('a', {
      role: 'tab', href: listHref({ status: key === 'all' ? '' : key, page: '' }), 'aria-selected': String(key === status),
    }, `${label} `, h('span', { class: 'cnt' }, String(d.statusCounts[key])))));

  const search = h('input', { type: 'search', name: 'q', 'aria-label': '按单号查找', placeholder: '按单号查找（含原单号）' });
  search.value = q;
  const select = h('select', { name: 'nursery', 'aria-label': '苗圃' },
    h('option', { value: '' }, '全部苗圃'),
    d.nurseries.map((n) => h('option', { value: n, selected: n === nursery }, n)));
  const filter = h('form', { class: 'toolbar', role: 'search' }, search, select,
    h('button', { class: 'btn', type: 'submit' }, '查找'),
    h('span', { class: 'muted small note' }, '默认显示全部状态，新登记的在前；正式单号：JY + 年份两位 + 苗圃代码 + 四位流水号'));
  filter.addEventListener('submit', (e) => {
    e.preventDefault();
    location.assign(listHref({ q: search.value.trim(), nursery: select.value, page: '' }));
  });

  const card = h('section', { class: 'card', 'aria-label': '寄养单列表' }, tabs, filter);
  app.appendChild(card);

  if (!d.items.length) {
    const filtered = q || nursery || status !== 'all';
    const label = (STATUS_TABS.find(([k]) => k === status) || [])[1];
    let text;
    if (d.total > 0) text = '这一页没有寄养单了。';
    else if (q || nursery) text = '没有找到符合条件的寄养单，换个单号或苗圃试试。';
    else if (status !== 'all') text = `目前没有“${label}”的寄养单。`;
    else text = '还没有寄养单。';
    card.appendChild(h('div', { class: 'empty' }, h('div', { class: 'icon' }, '🪴'), text,
      filtered ? h('div', { class: 'mt8' }, h('a', { href: '/orders' }, '清除筛选')) : h('div', { class: 'mt12' }, h('a', { class: 'btn primary', href: '/orders/new' }, '新建寄养单'))));
    card.appendChild(h('div', { class: 'pager' }, h('span', { class: 'muted', role: 'status' }, `共 ${d.total} 张`)));
    return;
  }

  const rows = d.items.map((o) => {
    const href = `/orders/${encodeURIComponent(o.id)}`;
    const note = statusNote(o.status, o.noteFacts, today);
    const sub = [];
    if (o.renewedFrom) sub.push(`续自 ${o.renewedFrom}`);
    if (o.formerIds.length) sub.push(`原单号 ${o.formerIds.join('、')}`);
    const cls = [flash && flash.highlight === o.id ? 'hl' : '', o.status === 'voided' ? 'voided' : ''].join(' ').trim() || null;
    return h('tr', { class: cls },
      h('td', { class: 'nowrap' }, h('a', { href, class: 'mono' }, o.id),
        sub.length || o.matchedFormerId ? h('div', { class: 'small muted' }, sub.join('；'),
          o.matchedFormerId ? [' ', h('span', { class: 'tag moved' }, '按原单号找到')] : null) : null,
        h('div', { class: 'm-only', 'aria-hidden': 'true' }, badge(o.status, o.statusLabel))),
      h('td', { class: 'm-hide' }, o.nursery, o.moved ? [' ', h('span', { class: 'tag moved', title: '转过苗圃' }, '转入')] : null),
      h('td', { class: 'nowrap m-hide' }, fd(o.checkIn)),
      h('td', { class: 'nowrap' }, fd(o.pickupDate)),
      h('td', { class: 'num m-hide' }, String(o.potCount)),
      h('td', { class: 'm-hide' }, badge(o.status, o.statusLabel)),
      h('td', { class: 'small' }, note, o.noteFacts.transferEligible ? [' ', h('span', { class: 'tag ready' }, '可转待处置')] : null,
        o.activePause ? [' ', pauseTag(o.activePause)] : null),
      h('td', { class: 'small nowrap m-hide' }, o.lastNotice ? `${fmd(o.lastNotice.date)}（共 ${o.lastNotice.count} 次）` : h('span', { class: 'muted' }, '—')),
      h('td', { class: 'm-hide' }, h('a', { href, 'aria-label': `查看 ${o.id}` }, '查看')));
  });
  const heads = ['单号', '苗圃', '进园日', '约定取回日', '盆数', '状态', '说明', '最近通知', '查看'];
  card.appendChild(h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '寄养单列表' },
    h('thead', {}, h('tr', {}, heads.map((t) => h('th', { scope: 'col', class: [t === '盆数' ? 'num' : '', ['苗圃', '进园日', '盆数', '状态', '最近通知', '查看'].includes(t) ? 'm-hide' : ''].join(' ').trim() || null }, t === '查看' ? h('span', { class: 'sr-only' }, t) : t)))),
    h('tbody', {}, rows))));

  const page = d.page;
  const pager = h('div', { class: 'pager' }, h('span', { class: 'muted', role: 'status' }, d.pageCount > 1 ? `共 ${d.total} 张，每页 ${d.pageSize} 张` : `共 ${d.total} 张`));
  if (d.pageCount > 1) {
    const nav = h('nav', { class: 'pages', 'aria-label': '分页' });
    nav.appendChild(page > 1 ? h('a', { href: listHref({ page: page - 1 === 1 ? '' : String(page - 1) }) }, '上一页') : h('span', { class: 'off' }, '上一页'));
    for (let n = 1; n <= d.pageCount; n += 1) {
      nav.appendChild(n === page
        ? h('span', { 'aria-current': 'page', 'aria-label': `第 ${n} 页` }, String(n))
        : h('a', { href: listHref({ page: n === 1 ? '' : String(n) }), 'aria-label': `第 ${n} 页` }, String(n)));
    }
    nav.appendChild(page < d.pageCount ? h('a', { href: listHref({ page: String(page + 1) }) }, '下一页') : h('span', { class: 'off' }, '下一页'));
    pager.appendChild(nav);
  }
  card.appendChild(pager);
})();
