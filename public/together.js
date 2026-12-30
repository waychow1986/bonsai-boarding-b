// 005 几张单一起结账（编码计划 8.2、FR-040～FR-047、LF-013～LF-015）：候选、预览、确认都以服务端判断为准。
'use strict';

(async function () {
  const app = document.getElementById('app');
  try {
    await loadMe();
  } catch (e) {
    showFatal(app, e.message);
    return;
  }
  shell('list');
  const fromId = decodeURIComponent(location.pathname.slice('/orders/'.length, -'/together'.length));
  const detailHref = `/orders/${encodeURIComponent(fromId)}`;
  const idLink = (id) => h('a', { class: 'mono', href: `/orders/${encodeURIComponent(id)}` }, id);

  if (isFinance()) {
    clear(app).appendChild(h('div', { class: 'card denied' }, h('div', { class: 'icon', 'aria-hidden': 'true' }, '🔒'),
      h('h1', {}, '财务账号不能办理一起结账'), h('p', { class: 'muted' }, '一起结账由前台或主管办理。'),
      h('p', {}, h('a', { class: 'btn', href: detailHref }, '← 返回寄养单'))));
    return;
  }

  const state = {
    date: ME.today, added: [], selected: new Set(), data: null, addMsg: null, rejected: null,
  };

  async function load() {
    const r = await api('POST', '/api/joint-checkouts/options', { from: fromId, date: state.date, added: state.added });
    if (!r.ok) {
      if (r.status === 404) {
        clear(app).appendChild(h('div', { class: 'card empty' }, h('div', { role: 'alert' }, `找不到寄养单 ${fromId}。`),
          h('div', { class: 'mt12' }, h('a', { class: 'btn', href: '/orders' }, '返回列表'))));
      } else showFatal(app, r.error.message);
      return false;
    }
    state.data = r.data;
    if (!state.selected.size) state.selected.add(r.data.from.id);
    // 查不到的单号不再带着
    state.added = state.added.filter((x) => !r.data.missing.includes(x));
    return true;
  }

  function render() {
    const d = state.data;
    const from = d.from;
    const list = d.orders;
    const chosen = list.filter((o) => state.selected.has(o.id));
    const bad = chosen.filter((o) => !o.eligible);
    let block = null;
    if (!from.customer) block = '这张单没有客户信息，不能一起结账，请单独登记出园；补填客户信息后可以一起结账。';
    else if (bad.length) block = `选中的单子里有 ${bad.length} 张在${fd(state.date)}不能登记出园（见上面的原因），请改出园日或取消勾选。`;
    else if (chosen.length < 2) block = '至少选 2 张单才能一起结账；只结一张请用“登记出园”。';

    const dateInput = h('input', { type: 'date', id: 'jc-date', value: state.date, max: ME.today });
    dateInput.addEventListener('change', async () => {
      if (!dateInput.value) return;
      state.date = dateInput.value;
      state.addMsg = null;
      if (await load()) render();
    });
    const addInput = h('input', { type: 'search', id: 'jc-add', class: 'q', 'aria-label': '按单号添加', placeholder: '输入单号' });
    const addBtn = h('button', { type: 'button', class: 'btn small' }, '添加');
    const doAdd = async () => {
      const v = addInput.value.trim();
      if (!v) state.addMsg = '请输入单号。';
      else if (list.some((o) => o.id === v)) state.addMsg = `${v} 已经在上面的列表里了。`;
      else {
        const before = new Set(list.map((o) => o.id));
        state.added.push(v);
        if (!(await load())) return;
        if (state.data.missing.includes(v)) state.addMsg = `没有单号为 ${v} 的寄养单。`;
        else {
          const fresh = state.data.orders.find((o) => !before.has(o.id));
          if (!fresh) state.addMsg = `${v} 已经在上面的列表里了。`;
          else if (fresh.eligible) {
            state.selected.add(fresh.id);
            state.addMsg = null;
          } else state.addMsg = `${fresh.id} 不能一起结账：${fresh.reason}。`;
        }
      }
      render();
      const again = document.getElementById('jc-add');
      if (again) again.focus();
    };
    addBtn.addEventListener('click', doAdd);
    addInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } });

    const items = list.map((o) => {
      const on = state.selected.has(o.id);
      const box = h('input', { type: 'checkbox', checked: on, disabled: !o.eligible && !on, 'aria-label': `选 ${o.id}` });
      box.addEventListener('change', () => {
        if (box.checked) state.selected.add(o.id); else state.selected.delete(o.id);
        state.rejected = null;
        render();
      });
      const otherCustomer = o.customer && from.customer && o.customer.phone !== from.customer.phone;
      return h('li', { class: !o.eligible ? 'off' : on ? 'on' : null }, box,
        h('div', { class: 'grow' },
          h('b', { class: 'mono' }, o.id), ' ', badge(o.status, o.statusLabel),
          o.source === 'from' ? h('span', { class: 'small muted' }, '（从这张单进入）') : null,
          o.source === 'added' ? h('span', { class: 'small muted' }, '（按单号添加）') : null,
          h('div', { class: 'small muted' }, `${o.nursery} · 进园 ${fd(o.checkIn)} · 约定取回 ${fd(o.pickupDate)} · ${o.potCount} 盆`,
            otherCustomer ? ` · 客户 ${o.customer.name} ${showPhone(o.customer.phone)}` : '', !o.customer ? ' · 客户信息未登记' : ''),
          o.reason ? h('span', { class: 'why' }, o.reason) : null));
    });

    const previewBtn = h('button', { type: 'button', class: 'btn primary', disabled: Boolean(block) }, `预览结算（${chosen.length} 张）`);
    previewBtn.addEventListener('click', () => preview(chosen.map((o) => o.id)));

    clear(app);
    append(app, [
      h('div', { class: 'small' }, h('a', { href: detailHref }, `← 返回 ${fromId}`)),
      h('div', { class: 'page-head mt8' }, h('div', {}, h('h1', {}, '一起结账'),
        h('div', { class: 'muted small' }, '同一位客户、同一苗圃的几张单，按同一个出园日一起结。每张单仍按现有规则各自结算、各自取整。'))),
      h('div', { class: 'steps', 'aria-label': '步骤' }, h('span', { class: 'cur' }, '1 选单子和出园日'), h('span', {}, '2 预览并确认')),
      state.rejected,
      h('div', { class: 'card' },
        h('div', { class: 'kv three' },
          h('div', {}, h('span', { class: 'k' }, '客户'), from.customer ? from.customer.name : '未登记'),
          h('div', {}, h('span', { class: 'k' }, '客户电话'), h('span', { class: 'phone-txt' }, from.customer ? showPhone(from.customer.phone) : '—')),
          h('div', {}, h('span', { class: 'k' }, '苗圃'), from.nursery)),
        h('div', { class: 'field mt12' }, h('label', { for: 'jc-date' }, '出园日'), dateInput, ' ',
          h('span', { class: 'small muted' }, '几张单都用这一天；不能晚于今天，可以补登过去的日子。'),
          // 006 FR-021、R3：与登记出园对话框同一句分界说明
          h('div', { class: 'small muted', 'aria-label': '结算口径说明' }, `计费口径按所填的出园日判断：${RULE_SWITCH_TEXT}`)),
        h('h3', {}, `这位客户在 ${from.nursery} 苗圃还没结束的单子`),
        h('ul', { class: 'cand', 'aria-label': '候选单' }, items),
        from.customer ? h('div', { class: 'toolbar mt8' }, h('label', { class: 'inline', for: 'jc-add' }, '按单号添加'), addInput, addBtn,
          h('span', { class: 'small muted' }, '只能添加同一客户电话、同一苗圃、能登记出园的单子')) : null,
        state.addMsg ? h('div', { class: 'alert err small mt8', role: 'alert' }, state.addMsg) : null,
        block ? h('div', { class: 'alert warn small mt8', role: 'status' }, block) : null,
        h('div', { class: 'form-actions mt12' }, previewBtn, h('a', { class: 'btn', href: detailHref }, '取消'))),
    ]);
  }

  function careDays(st) {
    let normal = st.minimum.topUpDays || 0;
    let sur = 0;
    for (const seg of st.segments) for (const r of seg.rows) if (!r.paused) { if (r.surcharged) sur += r.days; else normal += r.days; }
    return `${normal} / ${sur}`;
  }

  function showRejected(err) {
    state.rejected = h('div', { class: 'alert err', role: 'alert' }, h('b', {}, err.message),
      h('ul', {}, (err.orders || []).map((x) => h('li', {}, `${x.id}：${x.reason}`))));
  }

  async function preview(orderIds) {
    const r = await api('POST', '/api/joint-checkouts/preview', { from: state.data.from.id, date: state.date, orderIds });
    if (!r.ok) {
      if (r.status === 409) showRejected(r.error);
      else state.rejected = h('div', { class: 'alert err', role: 'alert' }, r.error.message);
      if (await load()) render();
      return;
    }
    const p = r.data;
    const confirmBtn = h('button', { type: 'button', class: 'btn primary' }, '确认一起结账');
    const dlg = openDialog('预览一起结账', [
      h('h2', {}, `预览一起结账 · ${p.count} 张单 · 出园日 ${fd(p.date)}`),
      h('div', { class: 'ver-line' }, h('span', { class: 'small muted' }, '计费口径'), ruleTag(p.rules),
        h('span', { class: 'small muted' }, `${ruleBasisText(p.rules)}，这次各单相同`)),
      h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '各单结算' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '单号'), h('th', { scope: 'col', class: 'num' }, '养护日（原价 / 加价）'), h('th', { scope: 'col', class: 'num' }, '整单合计（元）'))),
        h('tbody', {}, p.orders.map((o) => h('tr', {},
          h('td', {}, h('b', { class: 'mono' }, o.id), o.settlement.merged ? h('span', { class: 'small muted' }, '（续寄链合并结算）') : null,
            h('details', { class: 'more' }, h('summary', {}, '结算明细'), renderSettlement(o.settlement))),
          h('td', { class: 'num' }, careDays(o.settlement)),
          h('td', { class: 'num' }, h('b', {}, o.total))))))),
      h('div', { class: 'sum-line' }, h('span', {}, '这次一起结账合计', h('br'), h('span', { class: 'small muted' }, '= 各单整单合计之和；各单各自结算、各自取整')),
        h('span', { class: 'big-total' }, `¥${p.total}`)),
      h('div', { class: 'alert warn small mt12' },
        `各单各自结算、各自取整，合计为各单整单合计之和；确认后这 ${p.count} 张单都进入“已结束”，不能撤销。系统不收款，请按合计线下收取。`),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: closeDialog }, '返回修改'), confirmBtn),
    ], true);
    confirmBtn.addEventListener('click', async () => {
      confirmBtn.disabled = true;
      const c = await api('POST', '/api/joint-checkouts', { from: state.data.from.id, date: state.date, orderIds });
      if (!c.ok) {
        closeDialog();
        if (c.status === 409) showRejected(c.error);
        else state.rejected = h('div', { class: 'alert err', role: 'alert' }, c.error.message);
        if (await load()) render();
        return;
      }
      closeDialog();
      done(c.data.jointCheckout);
    });
    return dlg;
  }

  function done(j) {
    clear(app);
    append(app, [
      h('div', { class: 'small' }, h('a', { href: detailHref }, `← 返回 ${fromId}`)),
      h('div', { class: 'page-head mt8' }, h('div', {}, h('h1', {}, '一起结账'))),
      h('div', { class: 'alert ok', role: 'status' }, h('b', {}, `已一起结账 ${j.id}：${j.count} 张单，合计 ¥${j.total}`),
        h('div', {}, `出园日 ${fd(j.date)}，${j.by.name}办理。系统不收款，请按合计线下收取。这几张单都已进入“已结束”。`)),
      h('div', { class: 'card' }, h('h2', {}, '这次结的单子'),
        h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '这次结的单子' },
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '单号'), h('th', { scope: 'col' }, '状态'), h('th', { scope: 'col', class: 'num' }, '整单合计（元）'))),
          h('tbody', {}, j.orders.map((o) => h('tr', {}, h('td', {}, idLink(o.id)), h('td', {}, badge(o.status, o.statusLabel)), h('td', { class: 'num' }, o.total))),
            h('tr', { class: 'total-row' }, h('td', { colspan: '2' }, '合计'), h('td', { class: 'num' }, `¥${j.total}`))))),
        h('p', { class: 'small muted mt8' }, '每张单的详情页都有自己的结算明细。一起结账确认后不能撤销。')),
    ]);
  }

  if (await load()) render();
})();
