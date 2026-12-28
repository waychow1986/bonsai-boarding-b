'use strict';
// 寄养单详情（FR-050～FR-092、LF-005～LF-011）：基本信息、盆栽、结算、取回通知记录、转待处置、续寄链，
// 以及记录通知、登记出园、续寄、确认转为待处置四个对话框。可办理的操作以接口返回的 actions 为准。

(async function () {
  const app = document.getElementById('app');
  await loadMe();
  shell('list');
  const id = decodeURIComponent(location.pathname.slice('/orders/'.length));
  const path = `/api/orders/${encodeURIComponent(id)}`;

  const r = await api('GET', path);
  if (!r.ok) {
    if (r.status === 404) {
      clear(app).appendChild(h('div', { class: 'card empty' }, h('div', { class: 'icon' }, '🔍'),
        h('div', { role: 'alert' }, `找不到寄养单 ${id}。`), h('div', {}, '可能单号有误，请回到列表查找。'),
        h('div', { class: 'mt12' }, h('a', { class: 'btn', href: '/orders' }, '返回列表'))));
    } else showFatal(app, r.error.message);
    return;
  }
  const first = takeFlash();
  render(r.data, first && first.msg);

  async function reload(flash) {
    const again = await api('GET', path);
    if (again.ok) render(again.data, flash);
  }

  function card(label, ...children) {
    return h('section', { class: 'card', 'aria-label': label }, children);
  }

  function render(o, flash) {
    const today = ME.today;
    const a = o.actions;
    clear(app);
    if (flash) app.appendChild(h('div', { class: 'alert ok', role: 'status' }, flash));

    // 头部（LF-005）
    const links = [];
    if (o.renewedFrom) links.push(' · ', h('a', { href: `/orders/${encodeURIComponent(o.renewedFrom)}` }, `续自 ${o.renewedFrom}`));
    if (o.renewal) links.push(' · ', h('a', { href: `/orders/${encodeURIComponent(o.renewal.to)}` }, `续寄到 ${o.renewal.to}`));
    append(app, [
      h('div', { class: 'small' }, h('a', { href: '/orders' }, '← 寄养单列表')),
      h('div', { class: 'page-head mt8' },
        h('div', {},
          h('div', { class: 'title-row' }, h('h1', {}, o.id), badge(o.status, o.statusLabel, { 'aria-label': '状态' })),
          h('div', { class: 'muted' }, statusNote(o.status, o.noteFacts, today), links)),
        h('div', { class: 'head-actions' },
          a.canRenew ? h('button', { class: 'btn', type: 'button', onclick: () => renewDialog(o) }, '续寄') : null,
          a.canCheckOut ? h('button', { class: 'btn primary', type: 'button', onclick: () => checkoutDialog(o) }, '登记出园') : null)),
    ]);

    // 续寄链（LF-006）
    if (o.chain.length > 1) {
      app.appendChild(card('续寄链', h('h2', {}, '续寄链'),
        h('div', { class: 'chain' }, o.chain.map((c, i) => [
          i ? h('span', { class: 'muted', 'aria-hidden': 'true' }, '→') : null,
          h('a', { class: `node${c.current ? ' cur' : ''}`, href: `/orders/${encodeURIComponent(c.id)}`, 'aria-current': c.current ? 'page' : null },
            `${c.id} `, badge(c.status, c.statusLabel),
            h('div', { class: 'small muted' }, `${fd(c.checkIn)} 进园`,
              c.endReason === 'renewal' ? `，${fd(c.endDate)} 续寄` : c.endReason === 'checkout' ? `，${fd(c.endDate)} 出园` : '')),
        ])),
        h('div', { class: 'small muted mt8' }, '续寄单以续寄日为进园日，按自己的约定取回日重新判断状态；整条链在最后一张单出园时合并结算。')));
    }

    // 左栏：基本信息、盆栽、结算
    const kv = (k, ...v) => h('div', {}, h('span', { class: 'k' }, k), v);
    const basic = card('基本信息', h('h2', {}, '基本信息'), h('div', { class: 'kv' },
      kv('苗圃', o.nursery),
      kv('下单日期', fd(o.orderedOn)),
      kv('进园日', fd(o.checkIn), o.renewedFrom ? h('div', { class: 'small muted' }, '（续寄日）') : null),
      kv('约定取回日', fd(o.pickupDate)),
      kv('待取', `${fd(o.dates.awaitingFrom)} 起`),
      kv('代管', `${fd(o.dates.custodyFrom)} 起`, h('div', { class: 'small muted' }, '约定取回日后第 8 个养护日')),
      kv('出园日', o.checkOut ? fd(o.checkOut.date) : o.renewal ? '—（已续寄）' : '—'),
      kv('盆数', String(o.pots.length))));

    const pots = card('盆栽', h('h2', {}, '盆栽'),
      h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '盆栽' },
        h('thead', {}, h('tr', {}, ['盆', '盆径', '日单价（元）', '大盆', '在养/待取 每日', '代管/待处置 每日'].map((t, i) => h('th', { scope: 'col', class: [1, 2, 4, 5].includes(i) ? 'num' : null }, t)))),
        h('tbody', {}, o.pots.map((p) => h('tr', {},
          h('td', {}, `盆 ${p.position}`), h('td', { class: 'num' }, `${p.diameterCm} 厘米`), h('td', { class: 'num' }, price2(p.dailyPrice)),
          h('td', {}, p.large ? '大盆，按 1.5 倍' : '—'), h('td', { class: 'num' }, p.dailyBase), h('td', { class: 'num' }, p.dailySurcharged)))))),
      o.renewedFrom ? h('div', { class: 'small muted mt8' }, '续寄单的盆栽与原单相同，盆径、日单价不变。') : null);

    let settlement;
    if (o.settlement) {
      const chainIds = o.chain.length > 1 ? `；含续寄链 ${o.chain.map((c) => c.id).join(' → ')}` : '';
      settlement = card('结算明细', h('h2', {}, '结算明细'),
        renderSettlement(o.settlement, h('div', {}, `${fd(o.checkOut.date)}出园，由${o.checkOut.by.name}登记${chainIds}`)));
    } else if (o.renewal) {
      const to = h('a', { href: `/orders/${encodeURIComponent(o.renewal.to)}` }, o.renewal.to);
      settlement = card('结算', h('h2', {}, '结算'), h('div', { class: 'alert info' },
        `本单已于 ${fd(o.renewal.date)} 续寄到 `, to, `，不单独收费；养护日截止到 ${fd(o.renewal.date)}（含当天），`,
        o.settledAt ? ['已在 ', h('a', { href: `/orders/${encodeURIComponent(o.settledAt)}` }, o.settledAt), ' 出园时合并结算。']
          : '客户最终从续寄单出园时合并结算，续寄前已发生的加价照收。'));
    } else {
      settlement = card('结算', h('h2', {}, '结算'), h('div', { class: 'muted' },
        '还没出园。客户来取时点“登记出园”，系统按出园日算出每盆的养护日数和金额。',
        o.renewedFrom ? '本单是续寄单，出园时与之前各段合并结算。' : ''));
    }

    // 右栏：取回通知记录（LF-007）
    const notices = card('取回通知记录',
      h('div', { class: 'card-head' }, h('h2', {}, '取回通知记录'),
        a.canNotice ? h('button', { class: 'btn small', type: 'button', onclick: () => noticeDialog(o) }, '＋ 记录通知') : null),
      h('div', { class: 'small muted mt8' }, '每次打电话通知客户来取都记一条，全部保留，不能删除或修改'),
      o.notices.length
        ? h('ul', { class: 'timeline mt8', 'aria-label': '通知记录' }, o.notices.map((n) => h('li', { class: n.countsForTransfer ? null : 'nocount' },
          h('span', {}, fd(n.date), n.countsForTransfer ? null : h('span', { class: 'small' }, '（早于约定取回日，转待处置时不计）')),
          h('span', { class: 'small muted who' }, n.recordedBy.name))))
        : h('div', { class: 'muted mt8' }, '还没有通知记录。'),
      a.canNotice ? null : h('div', { class: 'small muted mt8' }, '寄养单已结束，不能再记录通知。'));

    // 右栏：转待处置（LF-008）
    let transfer = null;
    if (o.transfer) {
      transfer = card('转待处置', h('h2', {}, '转待处置'),
        h('div', {}, `${fd(o.transfer.date)}由${o.transfer.by.name}转为待处置`),
        h('div', { class: 'small muted' }, '待处置期间的养护日按翻倍计价；客户来取仍可登记出园。转入后不能退回。'));
    } else if (o.transferCheck) {
      const msg = h('div', { id: 'xfer-msg' });
      const isSup = ME.account.role === 'supervisor';
      transfer = card('转待处置', h('h2', {}, '转待处置'),
        h('div', { class: 'small muted' }, '以下条件全部满足时，主管才能把单子转为待处置；转入后不能退回。'),
        h('ul', { class: 'checklist', 'aria-label': '转待处置条件' }, o.transferCheck.conditions.map((c) => h('li', { class: c.met ? 'yes' : 'no' },
          h('span', { class: 'mark' }, c.met ? '满足' : '不满足'), c.text, h('span', { class: 'why' }, c.detail)))),
        msg,
        h('button', { class: 'btn warn', type: 'button', disabled: !a.canTransfer, onclick: () => transferAction(o, msg) }, '转为待处置'),
        a.transferDisabledReason ? h('div', { class: 'small muted mt8' }, isSup ? `${a.transferDisabledReason}。` : '只有主管能转待处置') : null);
    }

    app.appendChild(h('div', { class: 'layout' }, h('div', {}, basic, pots, settlement), h('div', {}, notices, transfer)));
  }

  /* ---------- 对话框与操作 ---------- */

  function fieldWithError(id, label, input, hint) {
    input.id = id;
    const err = h('div', { class: 'err', id: `${id}-err` });
    input.setAttribute('aria-describedby', `${id}-err`);
    return { el: h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('div', { class: 'hint' }, hint) : null, err), err, input };
  }
  function dateInput(value, min, max) {
    const el = h('input', { type: 'date', min, max });
    if (value) el.value = value;
    return el;
  }
  function conflictBox(text) {
    return h('div', { class: 'alert err', role: 'alert' }, text);
  }

  function noticeDialog(o) {
    const today = ME.today;
    const f = fieldWithError('notice-date', '通知日期', dateInput(today, o.checkIn, today),
      `默认今天；补记以前打过的电话时改成当天的日期。不能早于进园日（${fd(o.checkIn)}），不能晚于今天。`);
    const top = h('div', {});
    const save = h('button', { class: 'btn primary', type: 'button' }, '保存通知');
    const dialog = openDialog('记录通知', [h('h2', {}, `记录取回通知 · ${o.id}`), top, f.el,
      h('div', { class: 'small muted' }, '只记日期，不记通话内容。同一天打了几次电话可以各记一条；记下后不能删除或修改。'),
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: closeDialog }, '取消'), save)]);
    save.addEventListener('click', async () => {
      const date = f.input.value;
      f.err.textContent = '';
      if (!date) { f.err.textContent = '请选择通知日期。'; f.input.classList.add('invalid'); return; }
      save.disabled = true;
      const res = await api('POST', `${path}/notices`, { date });
      save.disabled = false;
      if (res.ok) { closeDialog(); render(res.data, `已记录 ${fd(date)} 的取回通知。`); return; }
      if (res.status === 400) { f.err.textContent = res.error.problems.map((p) => p.message).join('；'); f.input.classList.add('invalid'); return; }
      clear(top).appendChild(conflictBox(res.error.message));
      if (res.status === 409) reload();
    });
    return dialog;
  }

  function checkoutDialog(o) {
    const today = ME.today;
    const min = o.transfer && o.transfer.date > o.checkIn ? o.transfer.date : o.checkIn;
    const hint = o.transfer
      ? `不能早于转待处置日（${fd(o.transfer.date)}），不能晚于今天。`
      : `不能早于进园日（${fd(o.checkIn)}），不能晚于今天。`;
    const f = fieldWithError('checkout-date', '出园日', dateInput(today, min, today), hint);
    const top = h('div', {});
    const preview = h('div', { class: 'preview', 'aria-live': 'polite' });
    const ok = h('button', { class: 'btn primary', type: 'button' }, '确认出园');
    openDialog('登记出园', [h('h2', {}, `登记出园 · ${o.id}`), top, f.el, preview,
      h('div', { class: 'alert warn small mt12' }, '确认后寄养单进入“已结束”，不能撤销；养护费由前台线下收取。'),
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: closeDialog }, '取消'), ok)], true);

    let seq = 0;
    async function refresh() {
      const date = f.input.value;
      const mine = ++seq;
      f.err.textContent = '';
      f.input.classList.remove('invalid');
      if (!date) { f.err.textContent = '请选择出园日。'; ok.disabled = true; clear(preview); return; }
      const res = await api('GET', `${path}/checkout-preview?date=${encodeURIComponent(date)}`);
      if (mine !== seq) return;
      clear(preview);
      if (res.ok) {
        ok.disabled = false;
        preview.appendChild(h('div', { class: 'card' }, renderSettlement(res.data, h('b', {}, '结算预览'))));
      } else if (res.status === 400) {
        ok.disabled = true;
        f.err.textContent = res.error.reason || res.error.message;
        f.input.classList.add('invalid');
      } else {
        ok.disabled = true;
        clear(top).appendChild(conflictBox(res.error.message));
      }
    }
    f.input.addEventListener('input', refresh);
    f.input.addEventListener('change', refresh);
    refresh();

    ok.addEventListener('click', async () => {
      const date = f.input.value;
      ok.disabled = true;
      const res = await api('POST', `${path}/checkout`, { date });
      if (res.ok) { closeDialog(); render(res.data, '已登记出园，寄养单已结束。结算明细如下，请按整单合计向客户收款。'); return; }
      if (res.status === 400) {
        ok.disabled = false;
        f.err.textContent = res.error.problems.map((p) => p.message).join('；');
        return;
      }
      clear(top).appendChild(conflictBox(res.error.message));
      if (res.status === 409) reload();
    });
  }

  function renewDialog(o) {
    const today = ME.today;
    const min = o.transfer && o.transfer.date > o.pickupDate ? o.transfer.date : o.pickupDate;
    const idField = fieldWithError('renew-id', '续寄单号', h('input', { type: 'text', placeholder: '例如 JY26QS0135', autocomplete: 'off' }),
      '与新建寄养单的单号填法相同，不能与已有单号重复');
    const dateField = fieldWithError('renew-date', '续寄日', dateInput(today, min, today),
      `默认今天；不早于${o.transfer ? '转待处置日' : '约定取回日'}（${fd(min)}），不晚于今天`);
    const pickField = fieldWithError('renew-pickup', '新的约定取回日', dateInput('', min), '不早于续寄日，可以同一天');
    const top = h('div', {});
    const ok = h('button', { class: 'btn primary', type: 'button' }, '确认续寄');
    openDialog('续寄', [h('h2', {}, `续寄 · ${o.id}`), top,
      h('div', { class: 'alert info small' }, '生成一张续寄单，盆栽与原单相同（盆径、日单价不变）。原单养护日截止到续寄日（含当天）并进入“已结束”；续寄时不收费，客户最终出园时整条续寄链合并结算，续寄前已发生的加价照收。'),
      idField.el, h('div', { class: 'grid2' }, dateField.el, pickField.el),
      h('div', { class: 'table-wrap' }, h('table', { class: 'small kvt' }, h('tbody', {},
        h('tr', {}, h('th', { scope: 'row' }, '苗圃、下单日期'), h('td', {}, `苗圃 ${o.nursery}（同原单），下单日期取续寄日`)),
        h('tr', {}, h('th', { scope: 'row' }, '盆栽'), h('td', {}, o.pots.map((p) => `${p.diameterCm} 厘米 · ${price2(p.dailyPrice)} 元/日`).join('；'))),
        h('tr', {}, h('th', { scope: 'row' }, '续寄后'), h('td', {}, `${o.id} 显示“已结束”和续寄单号；续寄单显示续自 ${o.id}，按新的约定取回日重新判断在养、待取、代管；转待处置只看续寄单自己的代管日和通知。`))))),
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: closeDialog }, '取消'), ok)]);

    const fields = { newId: idField, renewDate: dateField, pickupDate: pickField };
    ok.addEventListener('click', async () => {
      for (const fl of Object.values(fields)) { fl.err.textContent = ''; fl.input.classList.remove('invalid'); }
      clear(top);
      const body = { newId: idField.input.value.trim(), renewDate: dateField.input.value, pickupDate: pickField.input.value };
      const local = [];
      if (!body.newId) local.push({ field: 'newId', message: '请填写续寄单号。' });
      if (!body.renewDate) local.push({ field: 'renewDate', message: '请选择续寄日。' });
      if (!body.pickupDate) local.push({ field: 'pickupDate', message: '请选择新的约定取回日。' });
      const show = (problems) => {
        for (const p of problems) {
          const fl = fields[p.field];
          if (!fl) continue;
          fl.err.textContent = fl.err.textContent ? `${fl.err.textContent}；${p.message}` : p.message;
          fl.input.classList.add('invalid');
        }
      };
      if (local.length) { show(local); return; }
      ok.disabled = true;
      const res = await api('POST', `${path}/renewals`, body);
      ok.disabled = false;
      if (res.ok) {
        closeDialog();
        setFlash(`续寄单已生成：盆栽与原单 ${o.id} 相同，原单已结束。客户最终出园时整条续寄链合并结算，续寄时不单独收费。`);
        location.assign(`/orders/${encodeURIComponent(res.data.id)}`);
        return;
      }
      if (res.status === 400) { show(res.error.problems); return; }
      top.appendChild(conflictBox(res.error.message));
      if (res.status === 409) reload();
    });
  }

  function refusal(status, shortfalls) {
    const label = (STATUS_TABS.find(([k]) => k === status) || [])[1] || '';
    return h('div', { class: 'alert err', role: 'alert' },
      h('b', {}, `没有转：条件还不满足，单子保持“${label}”。`), '还差：',
      h('ul', {}, shortfalls.map((s) => h('li', {}, s.message))));
  }

  async function transferAction(o, msg) {
    clear(msg);
    if (!o.transferCheck.allMet) {
      // 条件不满足：仍交服务端判断，按服务端的结论逐条说明还差什么
      const res = await api('POST', `${path}/transfer`, {});
      if (res.ok) { render(res.data, '已转为待处置。'); return; }
      if (res.status === 422) { msg.appendChild(refusal(res.error.status, res.error.shortfalls)); return; }
      msg.appendChild(conflictBox(res.error.message));
      return;
    }
    const top = h('div', {});
    const ok = h('button', { class: 'btn danger', type: 'button' }, '确认转入');
    openDialog('确认转为待处置', [h('h2', {}, `转为待处置 · ${o.id}`), top,
      h('p', {}, '条件已全部满足。转入后状态不能退回，之后的养护日仍按翻倍计价；客户来取仍可登记出园。'),
      h('p', { class: 'small muted' }, `不需要填写原因，单上记录操作人（${ME.account.name}）和日期（${fd(ME.today)}）。`),
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: closeDialog }, '取消'), ok)]);
    ok.addEventListener('click', async () => {
      ok.disabled = true;
      const res = await api('POST', `${path}/transfer`, {});
      if (res.ok) { closeDialog(); render(res.data, '已转为待处置。'); return; }
      closeDialog();
      if (res.status === 422) { await reload(); const box = document.getElementById('xfer-msg'); if (box) box.appendChild(refusal(res.error.status, res.error.shortfalls)); return; }
      await reload();
      const box = document.getElementById('xfer-msg');
      if (box) box.appendChild(conflictBox(res.error.message));
    });
  }
})();
