'use strict';
// 寄养单详情：基本信息、参展暂停、作废、转苗圃、续寄链、盆栽、通知、转待处置、出园与结算明细
if (requireLogin()) {
  shell('list');
  const map = buildState();
  const id = Q.get('id');
  const found = id && findById(map, id);
  const app = document.getElementById('app');
  if (!found) {
    app.innerHTML = `<div class="card empty"><div class="icon">🔍</div>找不到寄养单 ${esc(id || '')}。<br>
      可能单号有误，或在${fd(TODAY)}时还没登记。<div style="margin-top:12px"><a class="btn" href="${href('list.html')}">返回列表</a></div></div>`;
  } else {
    renderDetail(map, found.o, found.via);
  }
}

function renderDetail(map, o, via) {
  const s = statusOf(o);
  const chain = chainOf(map, o);
  const open = OPEN.includes(s);
  const isSup = ME.role === 'sup';
  const canRenew = ['待取', '代管', '待处置'].includes(s);
  const ok = Q.get('ok');
  const flash = {
    note: `已记录 ${fd(Q.get('d') || TODAY)} 的取回通知。`,
    out: '已登记出园，寄养单已结束。结算明细如下，请按整单合计向客户收款。',
    renew: `续寄单已生成，系统给的单号是 ${o.id}。盆栽与原单相同，原单已结束；最终出园时整条续寄链合并结算。`,
    xfer: '已转为待处置。',
    pause: '参展暂停已登记。暂停期间不计养护日；单子状态不变。',
    pedit: '回园日期已修改。',
    pcancel: '这次参展暂停已撤销，暂停期间的日子恢复计费。',
    void: o.renewOf ? `续寄单已作废。原单 ${map.get(o.renewOf).id} 已在续寄日按出园结算，请到原单查看结算明细并向客户收款。` : '寄养单已作废。单号不再使用，这张单不能再办任何操作。',
    move: o.formerIds.length ? `已转到苗圃 ${o.nursery}，新单号 ${o.id}；原单号 ${o.formerIds[o.formerIds.length - 1]} 停用。请把新单号告诉客户。` : `已转到苗圃 ${o.nursery}。这是上线前的旧单，单号不变。`,
  }[ok];

  const cs = custodyStartN(o), csPlain = custodyStartPlainN(o);
  const tc = ['待取', '代管'].includes(s) ? transferCheck(o) : null;

  /* 作废横幅 */
  const voidHtml = o.voided ? `<div class="void-banner" id="void-info"><b>已作废</b>　${fd(o.voided.d)}由主管 ${esc(o.voided.by)} 作废
      <div style="margin-top:4px">原因：${esc(o.voided.reason)}</div>
      <div class="small" style="margin-top:4px">作废后不能恢复，也不能再记录通知、登记或修改暂停、登记出园、续寄、转苗圃、转待处置；单号 ${o.id} 不再分配给其他单子。</div></div>` : '';

  /* 续寄链 */
  const chainHtml = chain.length > 1 ? `<div class="card"><h2>续寄链</h2><div class="chain">${chain.map((c, i) =>
    `${i ? '<span class="muted">→</span>' : ''}<a class="node ${c === o ? 'cur' : ''}" href="${href('detail.html', { id: c.id })}"><span class="mono">${c.id}</span> ${badge(statusOf(c))}
     <div class="small muted">${fd(c.checkIn)} 进园${c.renewOn ? '，' + fd(c.renewOn) + ' 续寄' : c.checkOut ? '，' + fd(c.checkOut.d) + ' 出园' : ''}${activePauses(c).length ? `，暂停 ${activePauses(c).length} 次` : ''}</div></a>`).join('')}</div>
    <div class="small muted" style="margin-top:8px">整条链在最后一张单出园时合并结算，各单登记的参展暂停都扣掉。</div></div>` : '';

  /* 盆栽 */
  const potsHtml = o.pots.map((p, i) => {
    const u = Math.round(p.dailyPrice * 100) * (p.diameterCm >= 40 ? 15 : 10);
    return `<tr><td>盆 ${i + 1}</td><td class="num">${p.diameterCm} 厘米</td><td class="num">${p.dailyPrice.toFixed(2)}</td>
    <td>${p.diameterCm >= 40 ? '大盆，按 1.5 倍' : '—'}</td><td class="num">${money(u)}</td><td class="num">${money(u * 2)}</td></tr>`;
  }).join('');

  /* 结算区 */
  let settleHtml = '';
  if (o.checkOut) {
    settleHtml = `<div class="card" id="settlement"><h2>结算明细</h2>${renderSettlement(settle(map, o, o.checkOut.d), {
      title: `<div>${fd(o.checkOut.d)}出园，由${o.checkOut.by}登记${chain.length > 1 ? `；含续寄链 ${chain.map((c) => c.id).join(' → ')}` : ''}</div>`,
    })}</div>`;
  } else if (voidedRenewal(map, o)) {
    const vr = voidedRenewal(map, o);
    settleHtml = `<div class="card" id="settlement"><h2>结算明细</h2>
      <div class="alert info small">续寄单 <a href="${href('detail.html', { id: vr.id })}">${vr.id}</a> 已于 ${fd(vr.voided.d)} 由主管${esc(vr.voided.by)}作废，本单在续寄日按出园结算，不漏收 ${tbd('R9')} ${tbd('R12')}</div>
      ${renderSettlement(settle(map, o, o.renewOn), {
      title: `<div>出园日记为续寄日 ${fd(o.renewOn)}，由${esc(vr.voided.by)}在作废续寄单时办理${chain.indexOf(o) > 0 ? `；含续寄链 ${chain.slice(0, chain.indexOf(o) + 1).map((c) => c.id).join(' → ')}` : ''}</div>`,
    })}</div>`;
  } else if (o.renewedTo) {
    const last = chain[chain.length - 1];
    settleHtml = `<div class="card"><h2>结算</h2><div class="alert info">本单已于 ${fd(o.renewOn)} 续寄到
      <a href="${href('detail.html', { id: map.get(o.renewedTo).id })}">${map.get(o.renewedTo).id}</a>，不单独收费；
      ${last.checkOut ? `已在 <a href="${href('detail.html', { id: last.id })}">${last.id}</a> 出园时合并结算。` : '客户最终从续寄单出园时合并结算，本单登记的参展暂停同样扣掉。'}</div></div>`;
  } else if (o.voided) {
    settleHtml = `<div class="card"><h2>结算</h2><div class="muted">已作废的单子不结算。${o.renewOf ? `原单 <a href="${href('detail.html', { id: map.get(o.renewOf).id })}">${map.get(o.renewOf).id}</a> 已在续寄日（${fd(map.get(o.renewOf).renewOn)}）按出园结算 ${tbd('R9')}` : ''}</div></div>`;
  } else {
    settleHtml = `<div class="card"><h2>结算</h2><div class="muted">还没出园。客户来取时点“登记出园”，系统按出园日算出每盆的养护日数和金额，参展暂停的日子自动扣掉。
      ${chain.length > 1 ? '本单是续寄单，出园时与之前各段合并结算。' : ''}</div></div>`;
  }

  /* 参展暂停 */
  const pausable = PAUSABLE.includes(s);
  const pauses = o.pauses.slice().sort((a, b) => a.start.localeCompare(b.start));
  const yearCount = {};
  activePauses(o).forEach((p) => { yearCount[yearOf(p.start)] = (yearCount[yearOf(p.start)] || 0) + 1; });
  const pauseItems = pauses.map((p) => {
    const st = pauseState(p), ed = pauseEditable(o, p);
    const nth = p.cancelled ? '' : `${yearOf(p.start)} 年第 ${activePauses(o).filter((x) => yearOf(x.start) === yearOf(p.start) && x.start <= p.start).length} 次`;
    return `<li class="${p.cancelled ? 'cancelled' : ''}" data-pid="${p.pid}">
      <div class="row"><span><span class="range">${frange(p.start, p.end)}</span> <span class="pstate ${st.cls}">${st.text}</span></span>
        <span class="small muted">${nth}${nth ? ' · ' : ''}共 ${pauseDays(p)} 天${p.cancelled ? '' : '，不计养护日'}</span></div>
      <div class="small muted">开始日期 ${fd(p.start)} · 回园日期 ${fd(p.end)}</div>
      <div class="small muted">${esc(p.by)} ${fd(p.at)} 登记${p.edits.map((e) => `；${esc(e.by)} ${fd(e.at)} 把回园日期从 ${fmd(e.from)} 改为 ${fmd(e.to)}`).join('')}${p.edits.length ? ' ' + tbd('R4') : ''}
        ${p.cancelled ? `；${esc(p.cancelled.by)} ${fd(p.cancelled.at)} 撤销，不计次数、不扣养护日 ${tbd('R3')}` : ''}</div>
      ${ed ? `<div style="margin-top:6px;display:flex;gap:6px;align-items:center"><button class="btn small" data-pedit="${p.pid}">修改回园日期</button><button class="btn small ghost-danger" data-pcancel="${p.pid}">撤销暂停</button>
        <span class="small muted">回园日（${fmd(p.end)}）当天之后不能再改 ${tbd('R2')}</span></div>`
        : (!p.cancelled && open ? `<div class="small muted" style="margin-top:4px">已过回园日期，不能再修改或撤销 ${tbd('R2')}</div>` : '')}
    </li>`;
  }).join('');
  const pauseHtml = `<div class="card" id="pauses"><div style="display:flex;justify-content:space-between;align-items:center">
      <h2 style="margin:0">参展暂停</h2>
      ${pausable ? `<button class="btn small" id="btn-pause">＋ 登记参展暂停</button>` : open || o.voided || o.checkOut || o.renewedTo ? `<button class="btn small" disabled title="${blockedText(o, '登记参展暂停')}">＋ 登记参展暂停</button>` : ''}</div>
    <div class="small muted" style="margin:6px 0 8px">客户把盆栽拿去参展、之后送回时登记。单次最多 14 天（首尾都算），同一自然年最多 2 次${Object.keys(yearCount).length ? `（本单 ${Object.entries(yearCount).map(([y, n]) => `${y} 年已 ${n} 次`).join('，')}）` : ''}。</div>
    ${!pausable ? `<div class="alert warn small" style="margin-bottom:8px">${blockedText(o, '登记参展暂停')}${s === '待处置' ? '：只受理在养、待取、代管的单子' : ''}。</div>` : ''}
    ${pauses.length ? `<ul class="pause-list" aria-label="暂停记录">${pauseItems}</ul>` : '<div class="muted">没有参展暂停记录。</div>'}
  </div>`;

  /* 通知记录 */
  const notices = o.notices.slice().sort((a, b) => a.d.localeCompare(b.d));
  const noticeHtml = `<div class="card" id="notices"><div style="display:flex;justify-content:space-between;align-items:center">
      <h2 style="margin:0">取回通知记录</h2>
      ${open ? `<button class="btn small" id="btn-note">＋ 记录通知</button>` : ''}</div>
    ${notices.length ? `<ul class="timeline" style="margin-top:8px">${notices.map((n) => `<li class="${n.d < o.pickupDate ? 'nocount' : ''}"><span>${fd(n.d)}${n.d < o.pickupDate ? ' <span class="small">（早于约定取回日，转待处置时不计）</span>' : ''}${pauseOn(o, dn(n.d)) ? ' <span class="tag pause">暂停期间</span>' : ''}</span><span class="small muted">${esc(n.by)}</span></li>`).join('')}</ul>`
      : '<div class="muted" style="margin-top:8px">还没有通知记录。</div>'}</div>`;

  /* 转待处置 */
  let xferHtml = '';
  if (o.transfer) {
    xferHtml = `<div class="card"><h2>转待处置</h2><div>${fd(o.transfer.d)}由主管${esc(o.transfer.by)}转为待处置</div>
      <div class="small muted">待处置期间的养护日按翻倍计价（参展暂停的日子除外）；客户来取仍可登记出园。</div></div>`;
  } else if (tc) {
    xferHtml = `<div class="card" id="transfer"><h2>转待处置</h2>
      <div class="small muted" style="margin-bottom:6px">以下条件全部满足时，主管才能把单子转为待处置；转入后不能退回。</div>
      <ul class="checklist" aria-label="转待处置条件">${tc.items.map((i) => `<li class="${i.ok ? 'yes' : 'no'}">${i.text}<span class="why">${i.why}</span></li>`).join('')}</ul>
      <div id="xfer-msg"></div>
      ${isSup ? `<button class="btn warn" id="btn-xfer"${s === '代管' ? '' : ' disabled'}>转为待处置</button>`
        : `<button class="btn" disabled title="只有主管能操作">转为待处置</button><div class="small muted" style="margin-top:6px">只有主管能转待处置。</div>`}
      ${pauseOn(o, dn(TODAY)) ? `<div class="small muted" style="margin-top:6px">暂停期间也能转 ${tbd('R6')}</div>` : ''}
    </div>`;
  }

  /* 办理记录：转苗圃 */
  const movesHtml = o.moves.length ? `<div class="card" id="moves"><h2>转苗圃记录</h2><ul class="timeline">${o.moves.map((m) =>
    `<li><span>${fd(m.d)} 从 ${m.from} 转到 ${m.to}${m.oldId !== m.newId ? `：<span class="mono">${m.oldId}</span> → <span class="mono">${m.newId}</span>` : '（旧单，单号不变）'}</span><span class="small muted">${esc(m.by)}</span></li>`).join('')}</ul>
    ${o.formerIds.length ? `<div class="small muted" style="margin-top:6px">原单号停用、不再分配给其他单子；按原单号查找仍能找到这张单。</div>` : ''}</div>` : '';

  const shifted = cs !== csPlain;
  const earliest = ds(earliestTransferN(o)), earliestPlain = ds(csPlain + 30);
  app.innerHTML = `
    ${flash ? `<div class="alert ok" role="status">${flash}</div>` : ''}
    ${via ? `<div class="alert info">单号 <b class="mono">${esc(via)}</b> 是这张单转苗圃前的原单号，已停用；现在的单号是 <b class="mono">${o.id}</b>。</div>` : ''}
    <div class="small"><a href="${href('list.html')}">← 寄养单列表</a></div>
    <div class="page-head" style="margin-top:8px">
      <div><h1><span class="mono">${o.id}</span> <span aria-label="状态">${badge(s)}</span> ${pauseTag(o)}</h1>
        <div class="muted">${statusNote(o, map)}${o.renewOf ? ` · 续自 <a href="${href('detail.html', { id: map.get(o.renewOf).id })}">${map.get(o.renewOf).id}</a>` : ''}${o.renewedTo ? ` · 续寄到 <a href="${href('detail.html', { id: map.get(o.renewedTo).id })}">${map.get(o.renewedTo).id}</a>` : ''}${o.formerIds.length ? ` · 原单号 <span class="mono">${o.formerIds.join('、')}</span>` : ''}</div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${open ? `<button class="btn" id="btn-move">转苗圃</button>` : ''}
        ${open ? (isSup ? `<button class="btn ghost-danger" id="btn-void">作废</button>` : `<button class="btn" disabled title="只有主管能作废">作废</button>`) : ''}
        ${canRenew ? `<button class="btn" id="btn-renew">续寄</button>` : ''}
        ${open ? `<button class="btn primary" id="btn-out">登记出园</button>` : ''}
      </div>
    </div>
    ${!isSup && open ? '<div class="small muted" style="margin:-8px 0 12px;text-align:right">只有主管能作废</div>' : ''}
    ${voidHtml}
    ${chainHtml}
    <div class="layout">
      <div>
        <div class="card"><h2>基本信息</h2><div class="kv">
          <div><span>单号</span><span class="mono" style="display:inline;font-size:14px;color:inherit">${o.id}</span> ${isFormal(o.id) ? '' : '<span class="tag old">旧单号</span>'}</div>
          <div><span>苗圃</span>${o.nursery}${o.moves.length ? `<div class="small muted">原为 ${o.moves[0].from}</div>` : ''}</div>
          <div><span>下单日期</span>${fd(o.orderedOn)}</div>
          <div><span>进园日</span>${fd(o.checkIn)}${o.renewOf ? '<div class="small muted">（续寄日）</div>' : ''}</div>
          <div><span>约定取回日</span>${fd(o.pickupDate)}<div class="small muted">暂停不顺延</div></div>
          <div><span>待取</span>${fd(o.pickupDate)} 起</div>
          <div id="custody-from"><span>代管</span>${fd(ds(cs))} 起
            <div class="small muted">约定取回日后满 7 个养护日${shifted ? `；参展暂停不计，比原来的 ${fmd(ds(csPlain))} 推后 ${cs - csPlain} 天` : ''}</div></div>
          <div id="earliest-transfer"><span>最早可转待处置</span>${o.transfer ? '—（已转）' : fd(earliest)}
            ${!o.transfer && earliest !== earliestPlain ? `<div class="small muted">暂停日不计，原为 ${fmd(earliestPlain)}</div>` : ''}</div>
          <div><span>出园日</span>${o.checkOut ? fd(o.checkOut.d) : voidedRenewal(map, o) ? `${fd(o.renewOn)}<div class="small muted">续寄单作废，按续寄日出园结算</div>` : o.renewedTo ? '—（已续寄）' : '—'}</div>
          <div><span>盆数</span>${o.pots.length}</div>
          <div><span>登记人</span>${esc(o.by || '—')}</div>
          ${o.formerIds.length ? `<div><span>原单号</span><span class="mono">${o.formerIds.join('、')}</span></div>` : ''}
        </div></div>
        ${pauseHtml}
        <div class="card"><h2>盆栽</h2>
          <table aria-label="盆栽"><thead><tr><th>盆</th><th class="num">盆径</th><th class="num">日单价（元）</th><th>大盆</th><th class="num">在养/待取 每日</th><th class="num">代管/待处置 每日</th></tr></thead><tbody>${potsHtml}</tbody></table>
        </div>
        ${settleHtml}
      </div>
      <div>${noticeHtml}${xferHtml}${movesHtml}</div>
    </div>`;

  bindActions(map, o, s);
}

function bindActions(map, o, s) {
  const $ = (sel) => document.querySelector(sel);
  const go = (ev, okKey, extra = {}) => act({ key: o.key, d: TODAY, by: ME.name, ...ev }, 'detail.html', (m) => ({ id: m.get(o.key).id, ok: okKey, ...extra }));
  const showProblems = (d, probs) => {
    d.querySelector('#p-msg').innerHTML = probs.length ? `<div class="alert err" role="alert"><b>没有保存，不受理的原因：</b><ul>${probs.map((p) => `<li>${p.m}</li>`).join('')}</ul></div>` : '';
    ['start', 'end'].forEach((f) => d.querySelector('#p-' + f)?.classList.toggle('invalid', probs.some((p) => p.f === f)));
  };

  /* 登记参展暂停 */
  $('#btn-pause')?.addEventListener('click', () => {
    const d = openDialog(`<h2>登记参展暂停 · <span class="mono">${o.id}</span></h2>
      <div class="alert info small">暂停期间（开始当天到回园当天）不计养护日，不收养护费也不加价；单子状态照常变化，约定取回日不顺延，代管起始日、最早可转待处置日相应推后。</div>
      <div id="p-msg"></div>
      <div class="grid2">
        <div class="field"><label for="p-start">开始日期</label><input type="date" id="p-start">
          <div class="hint">不早于进园日（${fd(o.checkIn)}）；可提前登记，也可补登 ${tbd('R1')}</div></div>
        <div class="field"><label for="p-end">回园日期</label><input type="date" id="p-end">
          <div class="hint">盆栽送回苗圃的日期，晚于开始日期</div></div>
      </div>
      <div class="small" id="p-len" style="min-height:20px"></div>
      <div class="small muted">规矩：单次从开始日到回园日最多 14 天（首尾都算）；同一张单同一自然年最多 2 次，按开始日期所在年份计；与本单已有的暂停不能重叠 ${tbd('R7')}。</div>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn primary" id="p-ok">保存</button></div>`);
    const len = () => { const a = d.querySelector('#p-start').value, b = d.querySelector('#p-end').value;
      d.querySelector('#p-len').textContent = a && b && b > a ? `共 ${dn(b) - dn(a) + 1} 天（首尾都算），这些天不计养护日` : ''; };
    d.querySelectorAll('input').forEach((i) => i.addEventListener('input', len));
    d.querySelector('#p-ok').addEventListener('click', () => {
      const start = d.querySelector('#p-start').value, end = d.querySelector('#p-end').value;
      const probs = pauseProblems(o, start, end, null);
      showProblems(d, probs);
      if (!probs.length) go({ t: 'pause', pid: o.pauses.length + 1, start, end }, 'pause');
    });
  });

  /* 修改回园日期 / 撤销 */
  document.querySelectorAll('[data-pedit]').forEach((b) => b.addEventListener('click', () => {
    const p = o.pauses.find((x) => x.pid === Number(b.dataset.pedit));
    const d = openDialog(`<h2>修改回园日期</h2>
      <div id="p-msg"></div>
      <p>这次暂停从 <b>${fd(p.start)}</b> 开始（开始日期不能改；要改开始日期请撤销后重新登记）。</p>
      <div class="field"><label for="p-end">新的回园日期</label><input type="date" id="p-end" value="${p.end}">
        <div class="hint">原回园日期 ${fd(p.end)}；修改后同样要符合 14 天、不重叠等规矩</div></div>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn primary" id="p-ok">保存</button></div>`);
    d.querySelector('#p-ok').addEventListener('click', () => {
      const end = d.querySelector('#p-end').value;
      const probs = end === p.end ? [{ f: 'end', m: '回园日期没有改变' }] : pauseProblems(o, p.start, end, p.pid);
      showProblems(d, probs);
      if (!probs.length) go({ t: 'pedit', pid: p.pid, end }, 'pedit');
    });
  }));
  document.querySelectorAll('[data-pcancel]').forEach((b) => b.addEventListener('click', () => {
    const p = o.pauses.find((x) => x.pid === Number(b.dataset.pcancel));
    const d = openDialog(`<h2>撤销参展暂停</h2>
      <p>撤销 ${frange(p.start, p.end)} 这次暂停？撤销后这些日子恢复计养护日，代管起始日等按不暂停重新算。</p>
      <p class="small muted">盆栽参展后不再回园的，先撤销这次暂停，再按开始日期登记出园。撤销的记录保留，标“已撤销”，不计入同一年的次数 ${tbd('R3')}</p>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn danger" id="p-ok">撤销暂停</button></div>`);
    d.querySelector('#p-ok').addEventListener('click', () => go({ t: 'pcancel', pid: p.pid }, 'pcancel'));
  }));

  /* 记录取回通知 */
  $('#btn-note')?.addEventListener('click', () => {
    const d = openDialog(`<h2>记录通知</h2>
      <div class="field"><label for="nd">通知日期</label><input type="date" id="nd" value="${TODAY}">
        <div class="hint">默认今天；不能早于进园日（${fd(o.checkIn)}），不能晚于今天。参展暂停期间也能记 ${tbd('R6')}</div>
        <div class="err" id="nd-err"></div></div>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn primary" id="nd-ok">保存通知</button></div>`);
    d.querySelector('#nd-ok').addEventListener('click', () => {
      const v = d.querySelector('#nd').value, err = d.querySelector('#nd-err');
      if (!v) { err.textContent = '缺少 通知日期'; return; }
      if (v < o.checkIn) { err.textContent = '通知日期不能早于进园日'; return; }
      if (v > TODAY) { err.textContent = '通知日期不能晚于今天'; return; }
      act({ t: 'note', key: o.key, d: v, by: ME.name }, 'detail.html', { id: o.id, ok: 'note', d: v });
    });
  });

  /* 登记出园：先预览结算，再确认 */
  $('#btn-out')?.addEventListener('click', () => {
    const d = openDialog(`<h2>登记出园 · <span class="mono">${o.id}</span></h2>
      <div class="field"><label for="od">出园日</label><input type="date" id="od" value="${TODAY}">
        <div class="hint">不能早于进园日（${fd(o.checkIn)}），不能晚于今天${o.transfer ? '，不能早于转待处置日' : ''}；不能落在参展暂停期间 ${tbd('R5')}</div><div class="err" id="od-err"></div></div>
      <div id="od-preview"></div>
      <div class="alert warn small" style="margin-top:12px">确认后寄养单进入“已结束”，不能撤销；养护费按整单合计线下收取。</div>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn primary" id="od-ok">确认出园</button></div>`, true);
    const input = d.querySelector('#od'), err = d.querySelector('#od-err'), pv = d.querySelector('#od-preview'), btn = d.querySelector('#od-ok');
    const check = () => {
      const v = input.value;
      let e = '';
      if (!v) e = '缺少 出园日';
      else if (v < o.checkIn) e = '出园日不能早于进园日';
      else if (v > TODAY) e = '出园日不能晚于今天';
      else if (o.transfer && v < o.transfer.d) e = '出园日不能早于转待处置日';
      else e = pauseDateProblem(o, v, '出园日');
      err.textContent = e; input.classList.toggle('invalid', !!e); btn.disabled = !!e;
      pv.innerHTML = e ? '' : `<div class="card" style="padding:14px;margin:0">${renderSettlement(settle(map, o, v), { title: '<b>结算预览</b>' })}</div>`;
      return !e;
    };
    input.addEventListener('input', check);
    check();
    btn.addEventListener('click', () => { if (check()) act({ t: 'out', key: o.key, d: input.value, by: ME.name }, 'detail.html', { id: o.id, ok: 'out' }); });
  });

  /* 续寄：续寄单自动给号 */
  $('#btn-renew')?.addEventListener('click', () => {
    const minRenew = o.transfer && o.transfer.d > o.pickupDate ? o.transfer.d : o.pickupDate;
    const d = openDialog(`<h2>续寄 · <span class="mono">${o.id}</span></h2>
      <div class="alert info small">生成一张续寄单，盆栽与原单相同。原单养护日截止到续寄日（含当天）并进入“已结束”；续寄时不收费，最终出园时整条链合并结算，各单的参展暂停都扣掉。</div>
      <div class="field"><label>续寄单号</label><div class="idbox"><span class="prefix" id="r-prefix"></span><span class="small muted">保存后自动生成，不用填写；年份取续寄日，苗圃同原单（${o.nursery}）</span></div></div>
      <div class="grid2">
        <div class="field"><label for="rd">续寄日</label><input type="date" id="rd" value="${TODAY}">
          <div class="hint">不早于${o.transfer ? '转待处置日' : '约定取回日'}（${fd(minRenew)}），不晚于今天；不能落在参展暂停期间 ${tbd('R5')}</div><div class="err" id="rd-err"></div></div>
        <div class="field"><label for="rp">新的约定取回日</label><input type="date" id="rp">
          <div class="hint">不早于续寄日，可以同一天</div><div class="err" id="rp-err"></div></div>
      </div>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn primary" id="r-ok">确认续寄</button></div>`);
    const pf = () => { d.querySelector('#r-prefix').innerHTML = `${idPrefix(o.nursery, d.querySelector('#rd').value)}<span class="ph">····</span>`; };
    d.querySelector('#rd').addEventListener('input', pf); pf();
    d.querySelector('#r-ok').addEventListener('click', () => {
      const rd = d.querySelector('#rd').value, rp = d.querySelector('#rp').value;
      const e1 = !rd ? '缺少 续寄日' : rd < o.pickupDate ? '续寄日不能早于原单约定取回日' : rd > TODAY ? '续寄日不能晚于今天' : o.transfer && rd < o.transfer.d ? '续寄日不能早于转待处置日' : pauseDateProblem(o, rd, '续寄日');
      const e2 = !rp ? '缺少 新的约定取回日' : rd && rp < rd ? '新的约定取回日不能早于续寄日' : '';
      d.querySelector('#rd-err').textContent = e1; d.querySelector('#rp-err').textContent = e2;
      if (e1 || e2) return;
      const newKey = 'R' + Date.now().toString(36);
      act({ t: 'renew', key: o.key, d: rd, pickup: rp, newKey, by: ME.name }, 'detail.html', (m) => ({ id: m.get(newKey).id, ok: 'renew' }));
    });
  });

  /* 作废（只有主管） */
  $('#btn-void')?.addEventListener('click', () => {
    if (ME.role !== 'sup') return;
    const d = openDialog(`<h2>作废寄养单 · <span class="mono">${o.id}</span></h2>
      <div class="alert warn small">作废后<b>不能恢复</b>，这张单不能再记录通知、登记或修改暂停、登记出园、续寄、转苗圃、转待处置；单号 ${o.id} 不再使用，流水号不回收。
        单子仍能在列表“全部”“已作废”和按单号查找中找到。</div>
      ${o.renewOf ? `<div class="alert info small">这是续寄单。作废后，原单 ${map.get(o.renewOf).id} 在续寄日（${fd(map.get(o.renewOf).renewOn)}）按出园结算，结算保存在原单上，按整单合计线下收取 ${tbd('R9')} ${tbd('R12')}</div>
        <div class="card" style="padding:14px;margin:0 0 12px">${renderSettlement(settle(map, map.get(o.renewOf), map.get(o.renewOf).renewOn), { title: `<b>原单 ${map.get(o.renewOf).id} 的结算预览</b>` })}</div>` : ''}
      <div class="field"><label for="vr">作废原因（必填）</label>
        <textarea id="vr" rows="3" maxlength="200" style="width:100%;border:1px solid #cfd5cc;border-radius:6px;padding:6px 10px;font:inherit" placeholder="例如：客户重复下单"></textarea>
        <div class="hint">最多 200 字；作废日期记为今天（${fd(TODAY)}），操作人 ${esc(ME.name)} ${tbd('R8')}</div><div class="err" id="vr-err"></div></div>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn danger" id="v-ok">确认作废</button></div>`, !!o.renewOf);
    d.querySelector('#v-ok').addEventListener('click', () => {
      const r = d.querySelector('#vr').value.trim();
      if (!r) { d.querySelector('#vr-err').textContent = '请填写作废原因'; d.querySelector('#vr').classList.add('invalid'); return; }
      go({ t: 'void', reason: r }, 'void');
    });
  });

  /* 转苗圃 */
  $('#btn-move')?.addEventListener('click', () => {
    const targets = NURSERY_CODES.filter((n) => n !== o.nursery);
    const formal = isFormal(o.id);
    const d = openDialog(`<h2>转苗圃 · <span class="mono">${o.id}</span></h2>
      <p>当前苗圃 <b>${o.nursery}</b>。转过去仍是这张单：进园日、约定取回日、盆栽、通知、暂停记录都不变，不结算，出园时连续计费。</p>
      <div class="field"><label for="mt">转入苗圃</label><select id="mt"><option value="">请选择</option>${targets.map((n) => `<option>${n}</option>`).join('')}</select>
        <div class="hint">从已有苗圃中选；不用填原因 ${tbd('R11')}</div><div class="err" id="mt-err"></div></div>
      <div class="alert info small" id="mt-id">${formal ? '选好转入苗圃后，这里显示新单号。' : `这是上线前的旧单，转苗圃后<b>单号不变</b>（仍为 ${o.id}），只改苗圃。`}</div>
      ${o.moves.length ? `<div class="small muted">本单之前转过苗圃，可以再转 ${tbd('R10')}</div>` : ''}
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn primary" id="m-ok">确认转苗圃</button></div>`);
    const sel = d.querySelector('#mt');
    sel.addEventListener('change', () => {
      if (!formal || !sel.value) return;
      const nid = nextFormalId(map, sel.value, o.orderedOn);
      d.querySelector('#mt-id').innerHTML = `转后单号：<b class="mono" style="font-size:15px">${nid}</b>（按确认时为准）。年份仍取下单日期（${fd(o.orderedOn)}），接着 ${sel.value} 苗圃 ${yearOf(o.orderedOn)} 年的流水往下编。<br>
        原单号 <span class="mono">${o.id}</span> 停用、不再分配，记在单上，按原单号仍能查到。`;
    });
    d.querySelector('#m-ok').addEventListener('click', () => {
      if (!sel.value) { d.querySelector('#mt-err').textContent = '请选择转入苗圃'; return; }
      go({ t: 'move', to: sel.value }, 'move');
    });
  });

  /* 转待处置（只有主管） */
  $('#btn-xfer')?.addEventListener('click', () => {
    if (ME.role !== 'sup') return;
    const c = transferCheck(o);
    if (!c.ok) {
      $('#xfer-msg').innerHTML = `<div class="alert err"><b>没有转：条件还不满足，单子保持“${s}”。</b>还差：<ul>${c.items.filter((i) => !i.ok).map((i) => `<li>${i.why}</li>`).join('')}</ul></div>`;
      return;
    }
    const d = openDialog(`<h2>确认转为待处置 · <span class="mono">${o.id}</span></h2>
      <p>条件已全部满足。转入后不能退回；之后的养护日按翻倍计价（参展暂停的日子除外）。</p>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn danger" id="x-ok">确认转入</button></div>`);
    d.querySelector('#x-ok').addEventListener('click', () => go({ t: 'xfer' }, 'xfer'));
  });
}
