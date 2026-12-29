'use strict';
// 寄养单列表（FR-020～FR-026、LF-003、LF-004；004 FR-011～FR-030、LF-001～LF-012）。
// 列表状态全部在网址参数里（status、nursery、q、phone、pageSize、sort、page，与接口同名，原样转给 GET /api/orders）。
// 换条件、翻页、换每页条数或排序都在本页完成（history.pushState + fetch + 重画），不整页跳转，
// 因此导出进行中照常可以查询、翻页、点击（004 编码计划 T-2）。

(async function () {
  const app = document.getElementById('app');
  await loadMe();
  shell('list');
  const today = ME.today;
  const isSup = ME.account.role === 'supervisor';
  let flash = takeFlash();
  let seq = 0; // 只画最后一次请求的结果
  let phoneDraftError = null; // 查询框里输入了不合要求的电话：不查询，显示出错状态（LF-006）
  let current = null; // 最近一次画出的列表：{ params, data }
  let typed = null; // 查询框里输入了、还没提交的内容：重画时保留，不被正在返回的上一次结果冲掉
  let exp = null; // 导出：{ state: 'running' | 'done' | 'failed', total, chips, received, length, controller, url, fname, count }

  const SORT_LABELS = { checkin_desc: '进园日从新到旧', checkin_asc: '进园日从旧到新' };
  const DEFAULTS = { pageSize: '20', sort: 'checkin_desc' };

  /* ---------- 网址 ---------- */
  const params = () => new URLSearchParams(location.search);
  // 在当前网址上改几个参数；默认值（每页 20、从新到旧）不进网址（FR-021）
  function hrefWith(over) {
    const p = params();
    for (const [k, v] of Object.entries(over)) {
      if (v === null || v === undefined || v === '' || DEFAULTS[k] === String(v)) p.delete(k);
      else p.set(k, String(v));
    }
    const s = p.toString();
    return `/orders${s ? `?${s}` : ''}`;
  }
  function go(href, { scroll = true } = {}) {
    if (href !== location.pathname + location.search) history.pushState(null, '', href);
    phoneDraftError = null;
    typed = null;
    flash = null;
    load().then(() => { if (scroll) window.scrollTo(0, 0); });
  }
  window.addEventListener('popstate', () => { phoneDraftError = null; typed = null; load(); });

  /* ---------- 取数与重画 ---------- */
  async function load() {
    const my = ++seq;
    const search = location.search;
    const busy = app.querySelector('section.card');
    if (busy) busy.setAttribute('aria-busy', 'true');
    const r = await api('GET', `/api/orders${search}`);
    if (my !== seq) return;
    current = { params: params(), r };
    rememberListUrl();
    render();
  }

  function render() {
    const { r } = current;
    const p = current.params;
    const status = p.get('status') || 'all';
    const nursery = p.get('nursery') || '';
    const q = p.get('q') || '';
    const phoneParam = p.get('phone') || '';
    const sort = p.get('sort') || DEFAULTS.sort;
    // 网址里的电话不合要求（接口 400 param=phone）与查询框里输入不合要求同样显示（LF-006）
    const phoneError = phoneDraftError !== null || (!r.ok && r.error.code === 'INVALID_QUERY' && r.error.param === 'phone');
    const otherError = !r.ok && !phoneError;
    const d = r.ok && !phoneError ? r.data : null;
    const pm = phoneParam && !phoneError ? phoneMode(phoneParam) : { empty: true };

    // 焦点在查询框里时，重画后放回同一个框、同样的光标位置
    const focused = document.activeElement && app.contains(document.activeElement) && document.activeElement.closest('form[role=search]')
      ? { name: document.activeElement.name, start: document.activeElement.selectionStart, end: document.activeElement.selectionEnd } : null;
    clear(app);
    if (flash) {
      app.appendChild(h('div', { class: 'alert ok', role: 'status' }, flash.newId
        ? ['寄养单已保存，系统给的单号是 ', h('b', { class: 'mono' }, flash.newId), `，状态为“${flash.statusLabel}”。请把单号告诉客户。`]
        : flash.msg));
    }
    app.appendChild(header(d));
    const panel = exportPanel();
    if (panel) app.appendChild(panel);

    if (otherError) {
      // 其他筛选条件不合要求：不显示列表，说明是哪个条件、什么原因（不回显原值）
      const e = r.error;
      const text = e.code === 'INVALID_QUERY' ? `筛选条件不合要求：${e.param}（${e.reason}）。` : e.message;
      app.appendChild(h('div', { class: 'card' },
        h('div', { class: 'alert err', role: 'alert' }, text),
        h('a', { href: '/orders', 'data-nav': '' }, '清除筛选，查看全部寄养单')));
      return;
    }

    const card = h('section', { class: 'card', 'aria-label': '寄养单列表' });
    card.appendChild(h('div', { class: 'tabs', role: 'tablist', 'aria-label': '按状态筛选' },
      STATUS_TABS.map(([key, label]) => h('a', {
        role: 'tab', 'data-nav': '', href: hrefWith({ status: key === 'all' ? '' : key, page: '' }), 'aria-selected': String(key === status),
      }, `${label} `, h('span', { class: 'cnt' }, d ? String(d.statusCounts[key]) : '–')))));
    card.appendChild(filterForm({ q, nursery, phoneParam, phoneError, nurseries: d ? d.nurseries : (current.lastNurseries || []), total: d ? d.total : null }));
    if (d) current.lastNurseries = d.nurseries;
    app.appendChild(card);
    if (focused && focused.name) {
      const el = card.querySelector(`form[role=search] [name="${focused.name}"]`);
      if (el) {
        el.focus();
        try { if (focused.start !== null) el.setSelectionRange(focused.start, focused.end); } catch { /* select 没有光标 */ }
      }
    }

    if (phoneError) {
      card.appendChild(h('div', { class: 'alert err', id: 'phone-err', role: 'alert' },
        '客户电话：请输入完整的 11 位手机号，或手机号后四位。没有查询，列表暂不显示。'));
      return;
    }

    if (!d.items.length) {
      card.appendChild(emptyState(d, { status, nursery, q, pm }));
    } else {
      card.appendChild(table(d, { sort, pm }));
    }
    card.appendChild(footer(d, sort));
  }

  function header(d) {
    const actions = h('div', { class: 'head-actions' });
    if (isSup) {
      const running = exp && exp.state === 'running';
      const can = Boolean(d) && d.total > 0 && !running;
      actions.appendChild(h('button', {
        type: 'button', class: `btn${can ? ' primary' : ''}`, disabled: !can, onclick: startExport,
      }, running ? '导出中……' : '导出 Excel'));
      if (d && d.total === 0) actions.appendChild(h('span', { class: 'export-note' }, '没有可导出的寄养单'));
    }
    // 005 FR-050、LF-017：财务没有“新建寄养单”，页头注明只能查看
    if (!isFinance()) actions.appendChild(h('a', { class: `btn${isSup ? '' : ' primary'}`, href: '/orders/new' }, '＋ 新建寄养单'));
    return h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, '寄养单'),
        h('div', { class: 'muted' }, `状态按今天（${fd(today)}）自动判断，不需要手动修改；作废的单子在“全部”和“已作废”里能查到`),
        isFinance() ? h('div', { class: 'small muted', role: 'note' }, '财务账号只能查看，不能办理寄养单的操作') : null),
      actions);
  }

  function filterForm({ q, nursery, phoneParam, phoneError, nurseries, total }) {
    const phone = h('input', {
      type: 'search', class: `phone${phoneError ? ' invalid' : ''}`, name: 'phone', inputmode: 'numeric', autocomplete: 'off',
      'aria-label': '按客户电话查找', placeholder: '客户电话（完整手机号或后四位）',
      'aria-invalid': phoneError ? 'true' : null, 'aria-describedby': phoneError ? 'phone-err' : null,
    });
    phone.value = typed ? typed.phone : phoneDraftError !== null ? phoneDraftError : phoneParam;
    const search = h('input', { type: 'search', class: 'q', name: 'q', 'aria-label': '按单号查找', placeholder: '按单号查找（含原单号）' });
    search.value = typed ? typed.q : q;
    const chosen = typed ? typed.nursery : nursery;
    const select = h('select', { name: 'nursery', 'aria-label': '苗圃' },
      h('option', { value: '' }, '全部苗圃'),
      nurseries.map((n) => h('option', { value: n, selected: n === chosen }, n)));
    if (chosen && !nurseries.includes(chosen)) select.appendChild(h('option', { value: chosen, selected: true }, chosen));
    const form = h('form', { class: 'toolbar', role: 'search', novalidate: true }, phone, search, select,
      h('button', { class: 'btn', type: 'submit' }, '查找'),
      h('span', { class: 'muted small note', role: 'status' }, total === null ? '' : `共 ${total} 张`));
    const remember = () => { typed = { phone: phone.value, q: search.value, nursery: select.value }; };
    form.addEventListener('input', remember);
    form.addEventListener('change', remember);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      typed = null;
      const pm = phoneMode(phone.value);
      if (pm.invalid) {
        // 不发请求，只显示出错状态；网址不变
        phoneDraftError = phone.value;
        flash = null;
        render();
        const again = app.querySelector('input[name=phone]');
        if (again) again.focus();
        return;
      }
      go(hrefWith({ phone: pm.empty ? '' : pm.digits, q: search.value.trim(), nursery: select.value, page: '' }), { scroll: false });
    });
    return form;
  }

  function emptyState(d, { status, nursery, q, pm }) {
    const filtered = q || nursery || status !== 'all' || !pm.empty;
    const box = h('div', { class: 'empty' }, h('div', { class: 'icon', 'aria-hidden': 'true' }, '🪴'));
    if (d.total > 0) {
      box.appendChild(h('div', {}, '这一页没有寄养单了。'));
      box.appendChild(h('div', { class: 'mt8' }, h('a', { href: hrefWith({ page: '' }), 'data-nav': '' }, '回到第 1 页')));
      return box;
    }
    if (!pm.empty) {
      box.appendChild(h('div', {}, pm.mode === 'last4' ? `没有客户电话为后四位 ${pm.digits} 的寄养单` : `没有客户电话为 ${pm.digits} 的寄养单`));
      box.appendChild(h('div', { class: 'small mt8' }, '还没有补填客户信息的单子按电话查不到，可以改按单号查找。'));
      box.appendChild(h('div', { class: 'small mt8' }, h('a', { href: hrefWith({ status: '', nursery: '', q: '', phone: '', page: '' }), 'data-nav': '' }, '清除查询条件')));
      return box;
    }
    const label = (STATUS_TABS.find(([k]) => k === status) || [])[1];
    let text;
    if (q || nursery) text = '没有找到符合条件的寄养单，换个单号或苗圃试试。';
    else if (status !== 'all') text = `目前没有“${label}”的寄养单。`;
    else text = '还没有寄养单。';
    box.appendChild(h('div', {}, text));
    box.appendChild(filtered
      ? h('div', { class: 'mt8' }, h('a', { href: hrefWith({ status: '', nursery: '', q: '', phone: '', page: '' }), 'data-nav': '' }, '清除筛选'))
      : h('div', { class: 'mt12' }, h('a', { class: 'btn primary', href: '/orders/new' }, '新建寄养单')));
    return box;
  }

  // 电话按 3-4-4 分段显示；按电话查到时突出匹配部分（完整号码整段、后四位只末段）
  function phoneCell(phone, pm) {
    if (!phone) return h('span', { class: 'none' }, '未登记');
    const a = phone.slice(0, 3);
    const b = phone.slice(3, 7);
    const c = phone.slice(7);
    if (pm.mode === 'full') return h('mark', { class: 'hit phone-txt' }, showPhone(phone));
    if (pm.mode === 'last4') return h('span', { class: 'phone-txt' }, `${a} ${b} `, h('mark', { class: 'hit' }, c));
    return h('span', { class: 'phone-txt' }, showPhone(phone));
  }

  function table(d, { sort, pm }) {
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
          // 窄屏不显示客户两列，客户姓名与电话放在单号下面
          h('div', { class: 'm-only small', 'aria-hidden': 'true' }, o.customer
            ? [o.customer.name, ' · ', phoneCell(o.customer.phone, pm)] : h('span', { class: 'none' }, '客户未登记')),
          h('div', { class: 'm-only', 'aria-hidden': 'true' }, badge(o.status, o.statusLabel))),
        h('td', { class: 'cust m-hide' }, o.customer ? o.customer.name : h('span', { class: 'none' }, '未登记')),
        h('td', { class: 'nowrap m-hide' }, phoneCell(o.customer && o.customer.phone, pm)),
        h('td', { class: 'm-hide' }, o.nursery, o.moved ? [' ', h('span', { class: 'tag moved', title: '转过苗圃' }, '转入')] : null),
        h('td', { class: 'nowrap m-hide' }, fd(o.checkIn)),
        h('td', { class: 'nowrap' }, fd(o.pickupDate)),
        h('td', { class: 'num m-hide' }, String(o.potCount)),
        h('td', { class: 'm-hide' }, badge(o.status, o.statusLabel)),
        h('td', { class: 'small note' }, note, o.noteFacts.transferEligible ? [' ', h('span', { class: 'tag ready' }, '可转待处置')] : null,
          o.activePause ? [' ', pauseTag(o.activePause)] : null),
        h('td', { class: 'small nowrap m-hide' }, o.lastNotice ? `${fmd(o.lastNotice.date)}（共 ${o.lastNotice.count} 次）` : h('span', { class: 'muted' }, '—')),
        h('td', { class: 'm-hide' }, h('a', { href, 'aria-label': `查看 ${o.id}` }, '查看')));
    });
    const asc = sort === 'checkin_asc';
    const sortBtn = h('button', {
      type: 'button', class: 'sort', title: `点击切换为${asc ? '进园日从新到旧' : '进园日从旧到新'}`,
      onclick: () => go(hrefWith({ sort: asc ? 'checkin_desc' : 'checkin_asc', page: '' }), { scroll: false }),
    }, `进园日 ${asc ? '↑' : '↓'}`);
    const th = (text, cls, extra) => h('th', { scope: 'col', class: cls || null, ...extra }, text);
    const head = h('tr', {},
      th('单号'), th('客户姓名', 'm-hide'), th('客户电话', 'm-hide'), th('苗圃', 'm-hide'),
      th(sortBtn, 'm-hide', { 'aria-sort': asc ? 'ascending' : 'descending' }),
      th('约定取回日'), th('盆数', 'num m-hide'), th('状态', 'm-hide'), th('说明'), th('最近通知', 'm-hide'),
      th(h('span', { class: 'sr-only' }, '查看'), 'm-hide'));
    return h('div', { class: 'table-wrap' }, h('table', { class: 'orders', 'aria-label': '寄养单列表' }, h('thead', {}, head), h('tbody', {}, rows)));
  }

  // 首页、尾页、当前页前后两页，其间以“…”省略（LF-004）
  function pageNumbers(page, count) {
    const want = new Set([1, count, page - 2, page - 1, page, page + 1, page + 2]);
    const out = [];
    let last = 0;
    for (let i = 1; i <= count; i += 1) {
      if (!want.has(i)) continue;
      if (i - last > 1) out.push(null);
      out.push(i);
      last = i;
    }
    return out;
  }

  function footer(d, sort) {
    const sortSel = h('select', { 'aria-label': '排序' },
      Object.entries(SORT_LABELS).map(([v, t]) => h('option', { value: v, selected: v === sort }, t)));
    sortSel.addEventListener('change', () => go(hrefWith({ sort: sortSel.value, page: '' }), { scroll: false }));
    const sizeSel = h('select', { 'aria-label': '每页条数' },
      ['20', '50', '100'].map((n) => h('option', { value: n, selected: Number(n) === d.pageSize }, n)));
    sizeSel.addEventListener('change', () => go(hrefWith({ pageSize: sizeSel.value, page: '' }), { scroll: false }));
    const page = d.page;
    const shown = Math.min(page, d.pageCount);
    const foot = h('div', { class: 'list-foot' },
      h('div', { class: 'opts' },
        h('label', { class: 'inline small' }, '排序 ', sortSel),
        h('label', { class: 'inline small' }, '每页 ', sizeSel, ' 张'),
        h('span', { class: 'muted small' }, `第 ${shown} / ${d.pageCount} 页`)));
    if (d.pageCount > 1) {
      const nav = h('nav', { class: 'pages', 'aria-label': '分页' });
      const link = (n, text, label) => h('a', { href: hrefWith({ page: n === 1 ? '' : String(n) }), 'data-nav': '', 'aria-label': label || null }, text);
      nav.appendChild(page > 1 ? link(Math.min(page - 1, d.pageCount), '上一页') : h('span', { class: 'off' }, '上一页'));
      for (const n of pageNumbers(shown, d.pageCount)) {
        if (n === null) nav.appendChild(h('span', { class: 'gap', 'aria-hidden': 'true' }, '…'));
        else if (n === page) nav.appendChild(h('span', { 'aria-current': 'page', 'aria-label': `第 ${n} 页` }, String(n)));
        else nav.appendChild(link(n, String(n), `第 ${n} 页`));
      }
      nav.appendChild(page < d.pageCount ? link(page + 1, '下一页') : h('span', { class: 'off' }, '下一页'));
      foot.appendChild(h('div', { class: 'pager' }, nav));
    }
    return foot;
  }

  /* ---------- 导出（004 编码计划 7.4；人的答案 R1） ---------- */
  const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  let leaving = false;

  // 本次导出条件的标签（LF-010）
  function chipsOf(p) {
    const out = [];
    const pm = p.get('phone') ? phoneMode(p.get('phone')) : { empty: true };
    if (pm.mode === 'full') out.push(`客户电话 ${showPhone(pm.digits)}`);
    if (pm.mode === 'last4') out.push(`电话后四位 ${pm.digits}`);
    const status = p.get('status') || 'all';
    out.push(status === 'all' ? '全部状态' : (STATUS_TABS.find(([k]) => k === status) || [])[1]);
    out.push(p.get('nursery') ? `苗圃 ${p.get('nursery')}` : '全部苗圃');
    if (p.get('q')) out.push(`单号含 ${p.get('q')}`);
    out.push(SORT_LABELS[p.get('sort') || DEFAULTS.sort]);
    return out;
  }

  // Content-Disposition 的 filename*（UTF-8 百分号编码）；取不到时按今天
  function fileNameOf(header) {
    const m = /filename\*=UTF-8''([^;]+)/i.exec(header || '');
    if (m) {
      try { return decodeURIComponent(m[1]); } catch { /* 用缺省名 */ }
    }
    return `寄养单清单-${today}.xlsx`;
  }

  function percent() {
    if (!exp || !exp.length) return 0;
    return Math.min(100, Math.floor((exp.received / exp.length) * 100));
  }

  function releaseExport() {
    if (exp && exp.url) URL.revokeObjectURL(exp.url);
    exp = null;
  }

  async function startExport() {
    if (!current || !current.r.ok || phoneDraftError !== null || (exp && exp.state === 'running')) return;
    const d = current.r.data;
    if (!d.total) return;
    const p = current.params;
    const qs = new URLSearchParams();
    for (const k of ['status', 'nursery', 'q', 'phone', 'sort']) if (p.get(k)) qs.set(k, p.get(k));
    releaseExport();
    const controller = new AbortController();
    const mine = { state: 'running', total: d.total, chips: chipsOf(p), received: 0, length: 0, controller };
    exp = mine;
    render();
    try {
      const s = qs.toString();
      const res = await fetch(`/api/orders/export${s ? `?${s}` : ''}`, {
        headers: { Accept: XLSX_TYPE }, credentials: 'same-origin', signal: controller.signal,
      });
      if (res.status === 401) {
        leaving = true;
        location.assign(loginUrl('expired'));
        return;
      }
      if (!res.ok || !res.body) throw new Error('EXPORT_FAILED');
      mine.length = Number(res.headers.get('Content-Length')) || 0;
      const reader = res.body.getReader();
      const parts = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        mine.received += value.length;
        if (exp === mine) updateProgress();
      }
      if (exp !== mine) return;
      const count = Number(res.headers.get('X-Export-Count'));
      Object.assign(mine, {
        state: 'done', url: URL.createObjectURL(new Blob(parts, { type: XLSX_TYPE })),
        fname: fileNameOf(res.headers.get('Content-Disposition')), count: Number.isFinite(count) ? count : mine.total,
      });
    } catch {
      if (controller.signal.aborted || exp !== mine) return;
      mine.state = 'failed';
    }
    render();
  }

  function updateProgress() {
    const pct = percent();
    const bar = app.querySelector('.export-panel .bar i');
    const label = app.querySelector('.export-panel [data-pct]');
    if (bar) bar.style.width = `${pct}%`;
    if (label) label.textContent = `已完成 ${pct}%`;
  }

  function exportPanel() {
    if (!exp) return null;
    const chips = h('div', { class: 'small cond-chips mt8' }, exp.chips.map((c) => h('span', { class: 'chip' }, c)));
    const close = h('button', { class: 'btn', type: 'button', onclick: () => { releaseExport(); render(); } }, '关闭');
    if (exp.state === 'running') {
      const pct = percent();
      return h('div', { class: 'export-panel', role: 'status', 'aria-label': '导出进度' },
        h('div', { class: 'grow' },
          h('b', {}, `正在导出 ${exp.total} 张寄养单……`), ' ', h('span', { class: 'small', 'data-pct': '' }, `已完成 ${pct}%`),
          chips,
          h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${pct}%` })),
          h('div', { class: 'small mt8' }, '导出的是点“导出 Excel”时的查询结果；这期间列表可以照常查询、翻页、点击。')));
    }
    if (exp.state === 'failed') {
      return h('div', { class: 'export-panel failed', role: 'alert', 'aria-label': '导出进度' },
        h('div', { class: 'grow' }, h('b', {}, '导出没有完成，可以重新导出。'), chips), close);
    }
    return h('div', { class: 'export-panel done', role: 'status', 'aria-label': '导出进度' },
      h('div', { class: 'grow' },
        h('b', {}, '导出完成'), '：', h('span', { class: 'fname' }, exp.fname), `，共 ${exp.count} 张寄养单`,
        chips),
      h('a', { class: 'btn primary', href: exp.url, download: exp.fname }, '下载'),
      close);
  }

  // 导出进行中离开列表页（FR-029、LF-012）：页面里的链接与按钮先弹规格原文的提示
  function confirmLeave(proceed) {
    const stay = h('button', { class: 'btn', type: 'button', onclick: () => closeDialog() }, '留在本页');
    const leave = h('button', {
      class: 'btn primary', type: 'button',
      onclick: () => {
        leaving = true;
        if (exp && exp.controller) exp.controller.abort();
        releaseExport();
        closeDialog();
        proceed();
      },
    }, '离开');
    openDialog('导出还没完成', [
      h('h2', {}, '导出还没完成'),
      h('p', {}, `正在导出 ${exp.total} 张寄养单，离开列表页后导出会中断，需要回来重新导出。`),
      h('div', { class: 'actions' }, stay, leave),
    ]);
  }

  // 浏览器自身的刷新、关闭、地址栏跳转、后退离开：只能用浏览器自带的离开确认（K-2，产品负责人已接受）
  window.addEventListener('beforeunload', (e) => {
    if (exp && exp.state === 'running' && !leaving) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // 本页内导航（data-nav）与离开前提示；捕获阶段处理，先于退出按钮自己的处理
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (e.target.closest('#mask')) return;
    const a = e.target.closest('a[href]');
    if (a && a.hasAttribute('data-nav')) {
      e.preventDefault();
      go(a.getAttribute('href'));
      return;
    }
    if (!exp || exp.state !== 'running') return;
    if (a && !a.hasAttribute('download') && !a.target) {
      e.preventDefault();
      confirmLeave(() => location.assign(a.href));
      return;
    }
    const b = e.target.closest('[data-leave]');
    if (b) {
      e.preventDefault();
      e.stopImmediatePropagation();
      confirmLeave(() => logout());
    }
  }, true);

  await load();
})();
