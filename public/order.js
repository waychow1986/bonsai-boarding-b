'use strict';
// 寄养单详情（FR-050～FR-092、LF-005～LF-011；002 LF-005～LF-015）：基本信息、参展暂停、盆栽、结算、取回通知记录、
// 转待处置、转苗圃记录、续寄链，以及记录通知、登记出园、续寄、转待处置、作废、转苗圃等对话框。可办理的操作以接口返回的 actions 为准。
// 004：“客户信息”一节、补填/修改对话框与记录（LF-015～LF-020）；“← 返回列表”带回原来的列表（FR-020、LF-021）。

(async function () {
  const app = document.getElementById('app');
  await loadMe();
  shell('list');
  const id = decodeURIComponent(location.pathname.slice('/orders/'.length));
  let path = `/api/orders/${encodeURIComponent(id)}`;

  const r = await api('GET', path);
  if (!r.ok) {
    if (r.status === 404) {
      clear(app).appendChild(h('div', { class: 'card empty' }, h('div', { class: 'icon' }, '🔍'),
        h('div', { role: 'alert' }, `找不到寄养单 ${id}。`), h('div', {}, '可能单号有误，请回到列表查找。'),
        h('div', { class: 'mt12' }, h('a', { class: 'btn', href: listUrl() }, '返回列表'))));
    } else showFatal(app, r.error.message);
    return;
  }
  // 用原单号打开时提示，之后的接口调用改用现在的单号（002 FR-057）
  const viaFormer = r.data.openedByFormerId;
  path = `/api/orders/${encodeURIComponent(r.data.id)}`;
  const first = takeFlash();
  render(r.data, first && first.msg);

  async function reload(flash) {
    const again = await api('GET', path);
    if (again.ok) render(again.data, flash);
  }

  // 第 3 版口径提前提示（006 编码计划 5.2）：u 为接口的 upcomingRulesV3，today 为今天适用口径的 RuleView
  function upcomingV3Note(u, today) {
    const shift = (n) => (n > 0 ? `（因参展暂停推后 ${n} 天）` : '');
    let second = null;
    if (u.custodyDayOnSwitch !== null && u.custodyDayOnSwitch !== undefined) {
      second = u.custodyDayOnSwitch > 0
        ? `9月1日起这张单即显示为代管（到 9 月 1 日为代管第 ${u.custodyDayOnSwitch} 个养护日）。`
        : '9月1日起这张单即显示为代管（9 月 1 日在参展暂停中，暂不计代管养护日）。';
    }
    return h('div', { class: 'pre-note v3', role: 'note', 'aria-label': '第 3 版口径提前提示' },
      // 文字逐字按编码计划 5.2；首句与两个日期加粗（已批准原型 detail.html）
      h('div', {}, h('b', {}, '2027年9月1日（含）以后出园时按第 3 版口径：'), '代管从 ', h('b', {}, fd(u.custodyFrom)), `${shift(u.custodyShiftDays)} 起，最早 `,
        h('b', {}, fd(u.earliestTransferDate)), `${shift(u.transferShiftDays)} 可转待处置；现在的状态与金额仍按${today.shortLabel}。`),
      second ? h('div', { class: 'mt4' }, second) : null);
  }

  function card(label, ...children) {
    return h('section', { class: 'card', 'aria-label': label }, children);
  }

  function render(o, flash) {
    const today = ME.today;
    const a = o.actions;
    clear(app);
    if (flash) app.appendChild(h('div', { class: 'alert ok', role: 'status' }, flash));

    if (viaFormer && viaFormer !== o.id) {
      app.appendChild(h('div', { class: 'alert info', role: 'status' }, h('b', { class: 'mono' }, viaFormer),
        ' 是转苗圃前的原单号，已停用；现在的单号是 ', h('b', { class: 'mono' }, o.id), '。'));
    }

    // 头部（LF-005；002 LF-009）
    const links = [];
    if (o.renewedFrom) links.push(' · ', h('a', { href: `/orders/${encodeURIComponent(o.renewedFrom)}` }, `续自 ${o.renewedFrom}`));
    if (o.renewal) links.push(' · ', h('a', { href: `/orders/${encodeURIComponent(o.renewal.to)}` }, `续寄到 ${o.renewal.to}`));
    if (o.formerIds.length) links.push(' · ', h('span', {}, '原单号 ', h('span', { class: 'mono' }, o.formerIds.join('、'))));
    const isOpen = o.status !== 'closed' && o.status !== 'voided';
    const isSup = ME.account.role === 'supervisor';
    const isFront = ME.account.role === 'frontdesk';
    const fin = isFinance();
    let voidButton = null;
    if (a.canVoid) voidButton = h('button', { class: 'btn ghost-danger', type: 'button', onclick: () => voidDialog(o) }, '作废');
    else if (isOpen && isFront) voidButton = h('button', { class: 'btn', type: 'button', disabled: true, 'aria-describedby': 'void-note' }, '作废');
    // 005 FR-040：能登记出园的单子在“登记出园”旁多一个“一起结账”（财务没有）
    const togetherLink = a.canCheckOut && !fin ? h('a', { class: 'btn', href: `/orders/${encodeURIComponent(o.id)}/together` }, '一起结账') : null;
    // 007 FR-001～FR-004：生成交接凭条。可否点击按 o.receipt（只看状态）；财务不显示按钮与说明
    let receiptEntry = null;
    if (!fin) {
      receiptEntry = o.receipt.canGenerate
        ? h('a', { class: 'btn primary', href: `/orders/${encodeURIComponent(o.id)}/receipt` }, '生成交接凭条')
        : h('button', { class: 'btn', type: 'button', disabled: true, 'aria-describedby': 'receipt-note' }, '生成交接凭条');
    }
    append(app, [
      h('div', { class: 'small' }, h('a', { href: listUrl() }, '← 返回列表')),
      h('div', { class: 'page-head mt8' },
        h('div', {},
          h('div', { class: 'title-row' }, h('h1', { class: 'mono' }, o.id), badge(o.status, o.statusLabel, { 'aria-label': '状态' }), pauseTag(o.activePause)),
          h('div', { class: 'muted' }, statusNote(o.status, o.noteFacts, today), links),
          // 005 FR-050、LF-017：财务只读，写在一级标题下方
          fin ? h('div', { class: 'small muted', role: 'note' }, '财务账号只能查看，不能办理寄养单的操作') : null),
        h('div', { class: 'head-actions' },
          receiptEntry,
          a.canMove ? h('button', { class: 'btn', type: 'button', onclick: () => moveDialog(o) }, '转苗圃') : null,
          voidButton,
          a.canRenew ? h('button', { class: 'btn', type: 'button', onclick: () => renewDialog(o) }, '续寄') : null,
          togetherLink,
          a.canCheckOut ? h('button', { class: 'btn primary', type: 'button', onclick: () => checkoutDialog(o) }, '登记出园') : null)),
      isOpen && isFront ? h('div', { class: 'small muted head-note', id: 'void-note' }, a.voidDisabledReason) : null,
      !fin && !o.receipt.canGenerate ? h('div', { class: 'small muted head-note', id: 'receipt-note' }, o.receipt.disabledReason) : null,
    ]);

    // 005 FR-048、LF-016：一起结账的单子在页头下方、两栏之上有“一起结账 {编号}”一节
    if (o.jointCheckout) app.appendChild(jointSection(o));

    // 作废说明（002 LF-008）
    if (o.void) {
      app.appendChild(h('section', { class: 'void-banner', 'aria-label': '作废说明' },
        h('b', {}, '已作废'), `　${fd(o.void.date)}由主管 ${o.void.by ? o.void.by.name : ''} 作废`,
        h('div', { class: 'reason' }, `原因：${o.void.reason}`),
        h('div', { class: 'small mt8' }, `作废后不能恢复，也不能再记录通知、登记或修改暂停、登记出园、续寄、转苗圃、转待处置；单号 ${o.id} 不再分配给其他单子。`),
        h('div', { class: 'small' }, '客户信息照常可以补填、修改。')));
    }

    // 续寄链（LF-006）：放在右栏最上方，左栏第一节为客户信息（004 LF-020，按原型 detail.html）
    let chain = null;
    if (o.chain.length > 1) {
      chain = card('续寄链', h('h2', {}, '续寄链'),
        h('div', { class: 'chain' }, o.chain.map((c, i) => [
          i ? h('span', { class: 'muted', 'aria-hidden': 'true' }, '→') : null,
          h('a', { class: `node${c.current ? ' cur' : ''}`, href: `/orders/${encodeURIComponent(c.id)}`, 'aria-current': c.current ? 'page' : null },
            `${c.id} `, badge(c.status, c.statusLabel),
            h('div', { class: 'small muted' }, `${fd(c.checkIn)} 进园`,
              c.endReason === 'renewal' ? `，${fd(c.endDate)} 续寄` : c.endReason === 'checkout' ? `，${fd(c.endDate)} 出园` : '',
              c.pauseCount ? `，暂停 ${c.pauseCount} 次` : '')),
        ])),
        h('div', { class: 'small muted mt8' }, '续寄单以续寄日为进园日，按自己的约定取回日重新判断状态；整条链在最后一张单出园时合并结算，各单登记的参展暂停都扣掉。'),
        h('div', { class: 'small muted' }, '续寄单沿用原单的客户姓名和电话；之后修改其中一张，不连带修改另一张。'));
    }

    // 左栏：基本信息、盆栽、结算
    const kv = (k, ...v) => h('div', {}, h('span', { class: 'k' }, k), v);
    const shiftNote = (date, plain) => (date !== plain
      ? h('div', { class: 'small muted' }, `原为 ${fd(plain)}，因参展暂停推后 ${dn(date) - dn(plain)} 天`) : null);
    const hasPauses = o.pauses.some((p) => !p.cancelled);
    const basic = card('基本信息', h('h2', {}, '基本信息'), h('div', { class: 'kv' },
      kv('单号', h('span', { class: 'mono' }, o.id), o.formalId ? null : [' ', h('span', { class: 'tag old' }, '旧单号')]),
      kv('苗圃', o.nursery, o.moves.length ? h('div', { class: 'small muted' }, `原苗圃 ${o.moves[0].from}`) : null),
      kv('下单日期', fd(o.orderedOn)),
      kv('进园日', fd(o.checkIn), o.renewedFrom ? h('div', { class: 'small muted' }, '（续寄日）') : null),
      kv('约定取回日', fd(o.pickupDate), hasPauses ? h('div', { class: 'small muted' }, '参展暂停不顺延') : null),
      // 待取、代管起始日只对进行中的单子显示（003 LF-007，已批准原型）：已出园、已续寄、已作废的单子不再按今天的口径推算
      isOpen ? kv('待取', `${fd(o.dates.awaitingFrom)} 起`) : null,
      isOpen ? kv('代管', `${fd(o.dates.custodyFrom)} 起`, o.dates.custodyFrom !== o.dates.custodyFromPlain
        ? shiftNote(o.dates.custodyFrom, o.dates.custodyFromPlain)
        : h('div', { class: 'small muted' }, `约定取回日后第 ${o.rules.custodyNthDay} 个养护日`)) : null,
      isOpen && !o.transfer ? kv('最早可转待处置', fd(o.dates.earliestTransferDate), shiftNote(o.dates.earliestTransferDate, o.dates.earliestTransferDatePlain)) : null,
      kv('出园日', o.checkOut ? fd(o.checkOut.date) : o.renewal ? '—（已续寄）' : '—',
        o.checkOut && o.checkOut.reason === 'renewal_voided' ? h('div', { class: 'small muted' }, '续寄单作废，按续寄日出园结算') : null),
      kv('盆数', String(o.pots.length)),
      o.formerIds.length ? kv('原单号', h('span', { class: 'mono' }, o.formerIds.join('、')))
        : null),
      // 第 2 版生效前的提前提示（003 FR-062、LF-005；006 FR-024 改名）：日期由接口按第 2 版（含暂停推后）算好
      o.upcomingRules ? h('div', { class: 'pre-note', role: 'note', 'aria-label': '第 2 版口径提前提示' },
        `2027年3月1日（含）以后出园时按第 2 版口径：代管从 ${fd(o.upcomingRules.custodyFrom)} 起，最早 ${fd(o.upcomingRules.earliestTransferDate)} 可转待处置；现在的状态与金额仍按原口径。`) : null,
      // 第 3 版生效前的提前提示（006 FR-022、FR-023、R2、T-4）：日期与天数由接口按第 3 版（含暂停推后）算好
      o.upcomingRulesV3 ? upcomingV3Note(o.upcomingRulesV3, o.rules) : null);

    // 盆栽一节按 potRules 的口径显示（003 FR-061、LF-004）
    const pr = o.potRules;
    const potNote = pr.basis === 'settlement'
      ? ['按这张单结算时的 ', ruleTag(pr), ` 显示：盆径 ${pr.largePotCm} 厘米及以上为大盆。`]
      : ['按今天适用的 ', ruleTag(pr), ` 显示：盆径 ${pr.largePotCm} 厘米及以上为大盆，日单价按 1.5 倍计。`];
    const pots = card('盆栽', h('h2', {}, '盆栽'),
      h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '盆栽' },
        h('thead', {}, h('tr', {}, ['盆', '盆径', '日单价（元）', '大盆', '在养/待取 每日', '代管/待处置 每日'].map((t, i) => h('th', { scope: 'col', class: [1, 2, 4, 5].includes(i) ? 'num' : null }, t)))),
        h('tbody', {}, o.pots.map((p) => h('tr', {},
          h('td', {}, `盆 ${p.position}`), h('td', { class: 'num' }, `${p.diameterCm} 厘米`), h('td', { class: 'num' }, price2(p.dailyPrice)),
          h('td', {}, p.large ? '大盆，按 1.5 倍' : '—',
            p.largeFromSwitch ? h('div', { class: 'big-hint pre' }, '2027年3月1日（含）以后出园按大盆计') : null),
          h('td', { class: 'num' }, p.dailyBase), h('td', { class: 'num' }, p.dailySurcharged)))))),
      h('div', { class: 'small muted mt8', 'aria-label': '盆栽口径说明' }, potNote),
      o.renewedFrom ? h('div', { class: 'small muted mt8' }, '续寄单的盆栽与原单相同，盆径、日单价不变。') : null);

    let settlement;
    if (o.settlement && o.checkOut.reason === 'renewal_voided') {
      // 续寄单作废时，原单按续寄日出园结算（002 FR-046）
      const upto = o.chain.slice(0, o.chain.findIndex((c) => c.current) + 1);
      const chainIds = upto.length > 1 ? `；含续寄链 ${upto.map((c) => c.id).join(' → ')}` : '';
      settlement = card('结算明细', h('h2', {}, '结算明细'),
        h('div', { class: 'alert info small' }, '续寄单 ', h('a', { href: `/orders/${encodeURIComponent(o.renewal.to)}` }, o.renewal.to),
          ' 已作废，本单在续寄日按出园结算，按整单合计线下收取。'),
        renderSettlement(o.settlement, h('div', {}, `出园日记为续寄日 ${fd(o.checkOut.date)}，由${o.checkOut.by.name}在作废续寄单时办理${chainIds}`)));
    } else if (o.settlement) {
      const chainIds = o.chain.length > 1 ? `；含续寄链 ${o.chain.map((c) => c.id).join(' → ')}` : '';
      settlement = card('结算明细', h('h2', {}, '结算明细'),
        renderSettlement(o.settlement, h('div', {}, `${fd(o.checkOut.date)}出园，由${o.checkOut.by.name}登记${chainIds}`)));
    } else if (o.void) {
      settlement = card('结算', h('h2', {}, '结算'), h('div', { class: 'muted' }, '已作废的单子不结算。',
        o.renewedFrom ? ['原单 ', h('a', { href: `/orders/${encodeURIComponent(o.renewedFrom)}` }, o.renewedFrom), ' 已在续寄日按出园结算，请到原单查看结算明细。'] : null));
    } else if (o.renewal) {
      const to = h('a', { href: `/orders/${encodeURIComponent(o.renewal.to)}` }, o.renewal.to);
      settlement = card('结算', h('h2', {}, '结算'), h('div', { class: 'alert info' },
        `本单已于 ${fd(o.renewal.date)} 续寄到 `, to, `，不单独收费；养护日截止到 ${fd(o.renewal.date)}（含当天），`,
        o.settledAt ? ['已在 ', h('a', { href: `/orders/${encodeURIComponent(o.settledAt)}` }, o.settledAt), ' 出园时合并结算。']
          : ['客户最终从续寄单出园时合并结算，续寄前已发生的加价照收。', h('div', { class: 'small mt8' }, '整条续寄链在最后一张单出园时合并结算，口径按链尾的出园日判断。')]));
    } else {
      settlement = card('结算', h('h2', {}, '结算'), h('div', { class: 'muted' },
        '还没出园。客户来取时点“登记出园”，系统按出园日算出每盆的养护日数和金额，参展暂停的日子自动扣掉。',
        o.renewedFrom ? '本单是续寄单，出园时与之前各段合并结算。' : ''),
      h('div', { class: 'small muted mt8', 'aria-label': '结算口径说明' }, `登记出园时按出园日适用的口径结算：${RULE_SWITCH_TEXT}`),
      // 003 LF-008（已批准原型）：与头部“登记出园”打开同一个对话框
      a.canCheckOut ? h('div', { class: 'mt8 btn-row' }, h('button', { class: 'btn small', type: 'button', onclick: () => checkoutDialog(o) }, '登记出园并预览结算'),
        fin ? null : h('a', { class: 'btn small', href: `/orders/${encodeURIComponent(o.id)}/together` }, '一起结账'),
        fin ? null : h('span', { class: 'small muted' }, '同一位客户在同一苗圃的几张单，可以按同一个出园日一起结。')) : null);
    }

    // 右栏：取回通知记录（LF-007）
    const notices = card('取回通知记录',
      h('div', { class: 'card-head' }, h('h2', {}, '取回通知记录'),
        a.canNotice ? h('button', { class: 'btn small', type: 'button', onclick: () => noticeDialog(o) }, '＋ 记录通知') : null),
      h('div', { class: 'small muted mt8' }, '每次打电话通知客户来取都记一条，全部保留，不能删除或修改'),
      o.notices.length
        ? h('ul', { class: 'timeline mt8', 'aria-label': '通知记录' }, o.notices.map((n) => h('li', { class: n.countsForTransfer ? null : 'nocount' },
          h('span', {}, fd(n.date), n.countsForTransfer ? null : h('span', { class: 'small' }, '（早于约定取回日，转待处置时不计）'),
            o.pauses.some((p) => !p.cancelled && p.start <= n.date && n.date <= p.end) ? [' ', h('span', { class: 'tag pause' }, '暂停期间')] : null),
          h('span', { class: 'small muted who' }, n.recordedBy.name))))
        : h('div', { class: 'muted mt8' }, '还没有通知记录。'),
      a.canNotice || fin ? null : h('div', { class: 'small muted mt8' }, o.void ? '寄养单已作废，不能再记录通知。' : '寄养单已结束，不能再记录通知。'));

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
        fin ? null : h('button', { class: 'btn warn', type: 'button', disabled: !a.canTransfer, onclick: () => transferAction(o, msg) }, '转为待处置'),
        a.transferDisabledReason && !fin ? h('div', { class: 'small muted mt8' }, isSup ? `${a.transferDisabledReason}。` : '只有主管能转待处置') : null,
        h('div', { class: 'small muted mt8', 'aria-label': '代管起始日口径说明' }, '代管起始日按', ruleTag(o.rules), `：约定取回日后第 ${o.rules.custodyNthDay} 个养护日。`));
    }

    // 转苗圃记录（002 LF-015）
    const moves = o.moves.length ? card('转苗圃记录', h('h2', {}, '转苗圃记录'),
      h('ul', { class: 'timeline', 'aria-label': '转苗圃记录' }, o.moves.map((m) => h('li', {},
        h('span', {}, `${fd(m.date)} · ${m.from} → ${m.to} · `,
          m.idChanged ? h('span', { class: 'mono' }, `${m.oldId} → ${m.newId}`) : '单号不变（旧单）'),
        h('span', { class: 'small muted who' }, m.by ? m.by.name : '')))),
      o.formerIds.length ? h('div', { class: 'small muted mt8' }, '原单号停用、不再分配给其他单子；按原单号查找仍能找到这张单。') : null,
      h('div', { class: 'small muted mt8' }, '转苗圃不改变客户姓名和电话。')) : null;

    const pauseCtx = { path, done: (data, msg) => render(data, msg), reload: () => reload() };
    app.appendChild(h('div', { class: 'layout' }, h('div', {}, customerSection(o), basic, pauseSection(o, pauseCtx), pots, settlement), h('div', {}, chain, notices, transfer, moves)));
  }

  /* ---------- 005 一起结账（FR-048、LF-016） ---------- */

  function jointSection(o) {
    const j = o.jointCheckout;
    return h('section', { class: 'card', 'aria-label': '一起结账' },
      h('div', { class: 'card-head' }, h('h2', {}, '一起结账 ', h('span', { class: 'hj' }, j.id))),
      h('div', { class: 'mt8' }, `${fd(j.date)}出园，${j.by.name}办理，这次一起结了 ${j.count} 张单`),
      h('div', { class: 'table-wrap mt8' }, h('table', { 'aria-label': '这次一起结账的单子' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '单号'), h('th', { scope: 'col', class: 'num' }, '整单合计（元）'))),
        h('tbody', {}, j.orders.map((x) => h('tr', { class: x.id === o.id ? 'self' : null },
          h('td', {}, x.id === o.id ? [h('b', { class: 'mono' }, x.id), '（本单）'] : h('a', { class: 'mono', href: `/orders/${encodeURIComponent(x.id)}` }, x.id)),
          h('td', { class: 'num' }, x.total))),
        h('tr', { class: 'total-row' }, h('td', {}, '这次一起结账合计'), h('td', { class: 'num' }, `¥${j.total}`))))),
      h('div', { class: 'small muted mt8' }, '每张单各自结算、各自取整，合计为各单整单合计之和。一起结账确认后不能撤销。'));
  }

  /* ---------- 客户信息（004 LF-015～LF-018） ---------- */

  function customerSection(o) {
    const c = o.customer;
    const fin = isFinance();
    const head = h('div', { class: 'card-head' }, h('h2', {}, '客户信息'),
      c && !fin ? h('button', { class: 'btn small', type: 'button', onclick: () => customerDialog(o) }, '修改') : null);
    const body = c
      ? h('div', { class: 'cust-box mt12' },
        h('div', {}, h('span', { class: 'k' }, '客户姓名'), h('div', { class: 'v' }, c.name)),
        h('div', {}, h('span', { class: 'k' }, '客户电话'), h('div', { class: 'v phone-txt' }, showPhone(c.phone))))
      : h('div', { class: 'cust-empty mt12' },
        h('div', {}, h('b', {}, '这张单还没有客户信息'), '，按电话查不到；导出时客户姓名、客户电话两列为空。'),
        fin ? null : h('button', { class: 'btn warn', type: 'button', onclick: () => customerDialog(o) }, '补填客户信息'));
    const records = o.customerRecords.length ? [
      h('h3', {}, '修改记录'),
      h('ul', { class: 'timeline', 'aria-label': '客户信息记录' }, o.customerRecords.map((rec) => h('li', {},
        h('span', {}, RECORD_LABELS[rec.kind] || rec.kind),
        h('span', { class: 'small muted who' }, `${rec.by ? rec.by.name : ''} · ${fd(rec.date)}`)))),
    ] : null;
    return card('客户信息', head, body, records);
  }

  function customerDialog(o) {
    const first = !o.customer;
    const title = first ? '补填客户信息' : '修改客户信息';
    const name = fieldWithError('cust-name', ['客户姓名', h('span', { class: 'req', 'aria-hidden': 'true' }, '*')],
      h('input', { type: 'text', class: 'full', autocomplete: 'off' }), '1～50 个字');
    const phone = fieldWithError('cust-phone', ['客户电话', h('span', { class: 'req', 'aria-hidden': 'true' }, '*')],
      h('input', { type: 'text', class: 'full', inputmode: 'tel', autocomplete: 'off', placeholder: '11 位手机号' }),
      '1 开头的 11 位手机号；中间的空格、短横线会自动去掉');
    if (o.customer) {
      name.input.value = o.customer.name;
      phone.input.value = o.customer.phone;
    }
    const top = h('div', {});
    const save = h('button', { class: 'btn primary', type: 'submit' }, '保存');
    const form = h('form', { novalidate: true }, top, name.el, phone.el,
      h('p', { class: 'small muted' }, `保存后记录办理人（${ME.account.name}）和日期（${fd(ME.today)}）；只改这一张单，不连带修改续寄链上的其他单。`),
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: closeDialog }, '取消'), save));
    const showErrors = (problems) => {
      name.err.textContent = '';
      phone.err.textContent = '';
      name.input.classList.remove('invalid');
      phone.input.classList.remove('invalid');
      for (const p of problems) {
        const f = p.field === 'customerName' ? name : p.field === 'customerPhone' ? phone : null;
        if (f) { f.err.textContent = p.message; f.input.classList.add('invalid'); }
      }
      if (problems.length === 1 && problems[0].field === 'customer') {
        clear(top).appendChild(h('div', { class: 'alert warn', role: 'alert' }, '客户信息没有改动，没有保存。'));
      } else {
        clear(top).appendChild(h('div', { class: 'alert err', role: 'alert' }, `没有保存：${problems.map((p) => p.message).join('；')}`));
      }
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      // 先在页面上检查（只为提示），保存以服务端为准
      const local = [];
      const en = checkName(name.input.value);
      if (en) local.push({ field: 'customerName', message: en });
      const ep = checkPhone(phone.input.value);
      if (ep) local.push({ field: 'customerPhone', message: ep });
      if (!local.length && o.customer && name.input.value.trim() === o.customer.name && normPhone(phone.input.value) === o.customer.phone) {
        local.push({ field: 'customer', message: '客户信息没有改动' });
      }
      if (local.length) { showErrors(local); return; }
      save.disabled = true;
      const res = await api('POST', `${path}/customer`, { customerName: name.input.value, customerPhone: phone.input.value });
      save.disabled = false;
      if (res.ok) {
        closeDialog();
        render(res.data, '客户信息已保存。按这个电话可以在列表查到这张单。');
        window.scrollTo(0, 0);
        return;
      }
      if (res.status === 400 && res.error.problems) { showErrors(res.error.problems); return; }
      clear(top).appendChild(conflictBox(res.error.message));
    });
    openDialog(title, [h('h2', {}, `${title} · `, h('span', { class: 'mono' }, o.id)), form]);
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
    const f = fieldWithError('checkout-date', '出园日', dateInput(today, min, today), `${hint}计费口径按所填的出园日判断：${RULE_SWITCH_TEXT}`);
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
        // 所选出园日适用的口径与今天不同（补登分界日以前的出园日）时提醒，照常可以确认（003 FR-030、LF-002；006 FR-020）
        if (res.data.rules && res.data.rules.version !== o.rules.version) {
          preview.appendChild(h('div', { class: 'alert warn', role: 'status' }, ruleDiffNotice(res.data.rules)));
        }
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
      if (res.ok) {
        closeDialog();
        const label = res.data.settlement && res.data.settlement.rules ? `（按${res.data.settlement.rules.label}计算）` : '';
        render(res.data, `已登记出园，寄养单已结束。结算明细如下${label}，请按整单合计向客户收款。`);
        return;
      }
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
    // 续寄单号由系统给（002 FR-034、LF-014）：年份取续寄日，苗圃同原单
    const renewPrefix = h('span', { class: 'prefix' });
    const idField = h('div', { class: 'field' }, h('div', { class: 'label' }, '续寄单号'),
      h('div', { class: 'idbox', role: 'group', 'aria-label': '续寄单号（自动生成）' }, renewPrefix,
        h('span', { class: 'small muted' }, `保存后自动生成，不用填写；年份取续寄日，苗圃同原单（${o.nursery}）`)));
    const dateField = fieldWithError('renew-date', '续寄日', dateInput(today, min, today),
      `默认今天；不早于${o.transfer ? '转待处置日' : '约定取回日'}（${fd(min)}），不晚于今天`);
    const pickField = fieldWithError('renew-pickup', '新的约定取回日', dateInput('', min), '不早于续寄日，可以同一天');
    const top = h('div', {});
    const ok = h('button', { class: 'btn primary', type: 'button' }, '确认续寄');
    openDialog('续寄', [h('h2', {}, `续寄 · ${o.id}`), top,
      h('div', { class: 'alert info small' }, '生成一张续寄单，盆栽与原单相同（盆径、日单价不变）。原单养护日截止到续寄日（含当天）并进入“已结束”；续寄时不收费，客户最终出园时整条续寄链合并结算，续寄前已发生的加价照收。'),
      idField, h('div', { class: 'grid2' }, dateField.el, pickField.el),
      h('div', { class: 'table-wrap' }, h('table', { class: 'small kvt' }, h('tbody', {},
        h('tr', {}, h('th', { scope: 'row' }, '苗圃、下单日期'), h('td', {}, `苗圃 ${o.nursery}（同原单），下单日期取续寄日`)),
        h('tr', {}, h('th', { scope: 'row' }, '盆栽'), h('td', {}, o.pots.map((p) => `${p.diameterCm} 厘米 · ${price2(p.dailyPrice)} 元/日`).join('；'))),
        h('tr', {}, h('th', { scope: 'row' }, '续寄后'), h('td', {}, `${o.id} 显示“已结束”和续寄单号；续寄单显示续自 ${o.id}，按新的约定取回日重新判断在养、待取、代管；转待处置只看续寄单自己的代管日和通知。`))))),
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: closeDialog }, '取消'), ok)]);

    const showPrefix = () => clear(renewPrefix).append(...idPreview(o.nursery, dateField.input.value));
    dateField.input.addEventListener('input', showPrefix);
    dateField.input.addEventListener('change', showPrefix);
    showPrefix();
    const fields = { renewDate: dateField, pickupDate: pickField };
    ok.addEventListener('click', async () => {
      for (const fl of Object.values(fields)) { fl.err.textContent = ''; fl.input.classList.remove('invalid'); }
      clear(top);
      const body = { renewDate: dateField.input.value, pickupDate: pickField.input.value };
      const local = [];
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
        setFlash(`续寄单已生成，系统给的单号是 ${res.data.id}：盆栽与原单 ${o.id} 相同，原单已结束。客户最终出园时整条续寄链合并结算，续寄时不单独收费。`);
        location.assign(`/orders/${encodeURIComponent(res.data.id)}`);
        return;
      }
      if (res.status === 400) { show(res.error.problems); return; }
      top.appendChild(conflictBox(res.error.message));
      if (res.status === 409) reload();
    });
  }

  // 作废（002 LF-012；只有主管）：续寄单先预览原单按续寄日的结算，预览出来之前不能确认
  function voidDialog(o) {
    const top = h('div', {});
    const preview = h('div', { 'aria-live': 'polite' });
    const reason = h('textarea', { id: 'void-reason', class: 'reason', rows: '3', placeholder: '例如：客户重复下单' });
    const err = h('div', { class: 'err', id: 'void-reason-err' });
    const count = h('div', { class: 'small muted count-hint' }, '0 / 200');
    reason.setAttribute('aria-describedby', 'void-reason-err');
    const ok = h('button', { class: 'btn danger', type: 'button', disabled: true }, '确认作废');
    openDialog('作废寄养单', [h('h2', {}, '作废寄养单 · ', h('span', { class: 'mono' }, o.id)), top,
      h('div', { class: 'alert warn small' }, '作废后', h('b', {}, '不能恢复'), `，这张单不能再记录通知、登记或修改暂停、登记出园、续寄、转苗圃、转待处置；单号 ${o.id} 不再使用，流水号不回收。单子仍能在列表“全部”“已作废”和按单号查找中找到。`),
      preview,
      h('div', { class: 'field' }, h('label', { for: 'void-reason' }, '作废原因（必填）'), reason, count,
        h('div', { class: 'hint' }, `最多 200 字；作废日期记为今天（${fd(ME.today)}），操作人 ${ME.account.name}`), err),
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: closeDialog }, '取消'), ok)], Boolean(o.renewedFrom));
    reason.addEventListener('input', () => { count.textContent = `${[...reason.value.trim()].length} / 200`; });

    (async () => {
      if (!o.renewedFrom) { ok.disabled = false; return; }
      preview.appendChild(h('div', { class: 'muted small' }, '正在计算原单的结算…'));
      const pv = await api('GET', `${path}/void-preview`);
      clear(preview);
      if (!pv.ok) { top.appendChild(conflictBox(pv.error.message)); return; }
      const orig = pv.data.original;
      preview.appendChild(h('div', { class: 'alert info small' }, `这是续寄单。作废后，原单 ${orig.id} 在续寄日（${fd(orig.renewedOn)}）按出园结算，结算保存在原单上，按整单合计线下收取。`));
      preview.appendChild(h('div', { class: 'card' }, renderSettlement(pv.data.settlement, h('b', {}, `原单 ${orig.id} 的结算预览`))));
      ok.disabled = false;
    })();

    ok.addEventListener('click', async () => {
      err.textContent = '';
      reason.classList.remove('invalid');
      if (!reason.value.trim()) { err.textContent = '请填写作废原因'; reason.classList.add('invalid'); reason.focus(); return; }
      ok.disabled = true;
      const res = await api('POST', `${path}/void`, { reason: reason.value });
      ok.disabled = false;
      if (res.ok) {
        closeDialog();
        render(res.data, o.renewedFrom
          ? `续寄单已作废。原单 ${o.renewedFrom} 已在续寄日按出园结算，请到原单查看结算明细并向客户收款。`
          : '寄养单已作废。单号不再使用，这张单不能再办任何操作。');
        return;
      }
      if (res.status === 400 && res.error.problems) { err.textContent = res.error.problems.map((x) => x.message).join('；'); reason.classList.add('invalid'); return; }
      clear(top).appendChild(conflictBox(res.error.message));
      if (res.status === 409) reload();
    });
  }

  // 转苗圃（002 LF-013）：只选转入苗圃；选好后按当时计算显示转后单号，旧单写明单号不变
  function moveDialog(o) {
    const top = h('div', {});
    const select = h('select', { id: 'move-target' }, h('option', { value: '' }, '请选择'), o.actions.moveTargets.map((n) => h('option', { value: n }, n)));
    const err = h('div', { class: 'err', id: 'move-target-err' });
    select.setAttribute('aria-describedby', 'move-target-err');
    const idInfo = h('div', { class: 'alert info small', 'aria-live': 'polite' }, o.formalId ? '选好转入苗圃后，这里显示转后的单号。'
      : ['这是上线前的旧单，转苗圃后', h('b', {}, '单号不变'), `（仍为 ${o.id}），只改苗圃。`]);
    const ok = h('button', { class: 'btn primary', type: 'button' }, '确认转苗圃');
    openDialog('转苗圃', [h('h2', {}, '转苗圃 · ', h('span', { class: 'mono' }, o.id)), top,
      h('p', {}, '当前苗圃 ', h('b', {}, o.nursery), '。转过去仍是这张单：进园日、约定取回日、盆栽、通知、暂停记录都不变，不结算，出园时连续计费。'),
      h('div', { class: 'field' }, h('label', { for: 'move-target' }, '转入苗圃'), select,
        h('div', { class: 'hint' }, '从系统里已有的苗圃代码中选；不用填原因'), err),
      idInfo,
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: closeDialog }, '取消'), ok)]);

    let seq = 0;
    select.addEventListener('change', async () => {
      err.textContent = '';
      select.classList.remove('invalid');
      const nursery = select.value;
      const mine = ++seq;
      if (!nursery) return;
      const pv = await api('GET', `${path}/move-preview?nursery=${encodeURIComponent(nursery)}`);
      if (mine !== seq) return;
      clear(idInfo);
      if (!pv.ok) { append(idInfo, [pv.error.reason || pv.error.message]); return; }
      if (pv.data.idChanges) {
        append(idInfo, ['转后单号：', h('b', { class: 'mono', 'aria-label': '转后单号' }, pv.data.newId), `（按确认时为准）。年份仍取下单日期（${fd(o.orderedOn)}），接着 ${nursery} 苗圃 ${o.orderedOn.slice(0, 4)} 年的流水往下编。`,
          h('br'), `原单号 ${o.id} 停用、不再分配，记在单上，按原单号仍能查到。`]);
      } else {
        append(idInfo, ['这是上线前的旧单，', h('b', { 'aria-label': '转后单号' }, '单号不变'), `（仍为 ${o.id}），只把苗圃改为 ${nursery}。`]);
      }
    });

    ok.addEventListener('click', async () => {
      if (!select.value) { err.textContent = '请选择转入苗圃'; select.classList.add('invalid'); return; }
      ok.disabled = true;
      const res = await api('POST', `${path}/moves`, { nursery: select.value });
      ok.disabled = false;
      if (res.ok) {
        closeDialog();
        const d = res.data;
        setFlash(d.id !== o.id
          ? `已转到苗圃 ${d.nursery}，新单号 ${d.id}；原单号 ${o.id} 停用。请把新单号告诉客户。`
          : `已转到苗圃 ${d.nursery}。这是上线前的旧单，单号不变。`);
        location.assign(`/orders/${encodeURIComponent(d.id)}`);
        return;
      }
      if (res.status === 400 && res.error.problems) { err.textContent = res.error.problems.map((x) => x.message).join('；'); return; }
      clear(top).appendChild(conflictBox(res.error.message));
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
