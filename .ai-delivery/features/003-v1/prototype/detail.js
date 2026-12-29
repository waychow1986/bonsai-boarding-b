'use strict';
// 寄养单详情：本次改动的是状态与说明、待取/代管起始日、最早可转待处置日、转待处置条件、盆栽一节的大盆与金额、结算明细（口径标注）、
// 登记出园与作废续寄单时的结算预览。其他操作本次没有改动，原型里只占位。
shell('list');
(function () {
  const app = document.getElementById('app');
  const o = byId(Q.get('id') || '');
  if (!o || !visible(o)) {
    app.innerHTML = `<div class="card empty"><div class="icon">🔍</div><div role="alert">找不到寄养单 ${esc(Q.get('id') || '')}。</div>
      <div>可能单号有误，请回到列表查找。</div><div class="mt12"><a class="btn" href="${url('list.html')}">返回列表</a></div></div>`;
    return;
  }
  const st = statusOf(o);
  const isOpen = st !== 'closed' && st !== 'voided';
  const isSup = AS === 'sup';
  const reg = statusReg();
  const saved = savedSettlement(o);
  const ap = activePause(o);
  const link = (id) => `<a class="mono" href="${url('detail.html', { id })}">${id}</a>`;
  const flash = Q.get('flash');

  /* 头部 */
  const links = [];
  if (o.renewedFrom) links.push(`续自 ${link(o.renewedFrom)}`);
  if (on(o.renewal)) links.push(`续寄到 ${link(o.renewal.to)}`);
  const head = `
    ${flash ? `<div class="alert ok" role="status">${esc(flash)}</div>` : ''}
    <div class="small"><a href="${url('list.html')}">← 寄养单列表</a></div>
    <div class="page-head mt8"><div>
        <div class="title-row"><h1 class="mono">${o.id}</h1><span aria-label="状态">${badge(st)}</span>${ap ? `<span class="tag pause">参展暂停中 · ${fmd(ap.end)}回园</span>` : ''}</div>
        <div class="muted">${statusNote(o)}${links.length ? ' · ' + links.join(' · ') : ''}</div></div>
      <div class="head-actions">
        ${isOpen ? '<button class="btn" type="button" data-same="转苗圃">转苗圃</button>' : ''}
        ${isOpen ? (isSup ? '<button class="btn ghost-danger" type="button" id="btn-void">作废</button>' : '<button class="btn" type="button" disabled aria-describedby="void-note">作废</button>') : ''}
        ${isOpen && st !== 'boarding' ? '<button class="btn" type="button" data-same="续寄">续寄</button>' : ''}
        ${isOpen ? '<button class="btn primary" type="button" id="btn-co">登记出园</button>' : ''}
      </div></div>
    ${isOpen && !isSup ? '<div class="small muted head-note" id="void-note">只有主管能作废</div>' : ''}`;

  /* 作废说明 */
  const voidBanner = on(o.void) ? `<section class="void-banner" aria-label="作废说明"><b>已作废</b>　${fd(o.void.on)}由主管 ${o.void.by} 作废
    <div class="reason">原因：${esc(o.void.reason)}</div></section>` : '';

  /* 续寄链 */
  const chain = fullChain(o);
  const chainCard = chain.length > 1 ? `<section class="card" aria-label="续寄链"><h2>续寄链</h2><div class="chain">${chain.map((c, i) => {
    const cs = statusOf(c);
    const end = on(c.renewal) ? `，${fmd(c.renewal.date)} 续寄` : on(c.checkOut) ? `，${fmd(c.checkOut.date)} 出园` : '';
    return `${i ? '<span class="muted" aria-hidden="true">→</span>' : ''}<a class="node${c === o ? ' cur' : ''}" href="${url('detail.html', { id: c.id })}">${c.id} ${badge(cs)}<div class="small muted">${fmd(c.checkIn)} 进园${end}</div></a>`;
  }).join('')}</div><div class="small muted mt8">续寄单以续寄日为进园日，按自己的约定取回日重新判断状态；整条链在最后一张单出园时合并结算，口径按链尾的出园日判断。</div></section>` : '';

  /* 基本信息 */
  const kv = (k, v) => `<div><span class="k">${k}</span>${v}</div>`;
  const cfN = custodyFromN(o, reg), cfPlain = custodyFromN(o, reg, true);
  const etN = earliestTransferN(o, reg), etPlain = earliestTransferN(o, reg, true);
  const shift = (a, b) => (a !== b ? `<div class="small muted">原为 ${fd(ds(b))}，因参展暂停推后 ${a - b} 天</div>` : '');
  const showDates = isOpen;
  // R1：生效前的提前提示（今天早于 3 月 1 日、还没出园、还没转待处置）
  let preHint = '';
  if (showDates && reg.key === 'old' && !on(o.transfer)) {
    const ncf = custodyFromN(o, REG.new), net = earliestTransferN(o, REG.new);
    preHint = `<div class="tbd-box">2027年3月1日（含）以后出园时按新口径：约定取回日后第 6 个养护日起代管，即 <b>${fd(ds(ncf))}</b> 起代管，最早 ${fd(ds(net))} 可转待处置；现在的状态与金额仍按原口径。${tbd('R1')}</div>`;
  }
  const basic = `<section class="card" aria-label="基本信息"><h2>基本信息</h2><div class="kv">
      ${kv('单号', `<span class="mono">${o.id}</span>`)}${kv('苗圃', o.nursery)}${kv('下单日期', fd(o.orderedOn))}
      ${kv('进园日', fd(o.checkIn) + (o.renewedFrom ? '<div class="small muted">（续寄日）</div>' : ''))}
      ${kv('约定取回日', fd(o.pickup) + (pausesOf(o).length ? '<div class="small muted">参展暂停不顺延</div>' : ''))}
      ${showDates ? kv('待取', `${fd(o.pickup)} 起`) : ''}
      ${showDates ? kv('代管', `<span class="changed">${fd(ds(cfN))} 起</span>${cfN !== cfPlain ? shift(cfN, cfPlain) : `<div class="small muted">约定取回日后第 ${reg.nth} 个养护日</div>`}`) : ''}
      ${showDates && !on(o.transfer) ? kv('最早可转待处置', `<span class="changed">${fd(ds(etN))}</span>${shift(etN, etPlain)}`) : ''}
      ${on(o.transfer) ? kv('转待处置', `${fd(o.transfer.date)}<div class="small muted">由${o.transfer.by}转入</div>`) : ''}
      ${kv('出园日', on(o.checkOut) ? fd(o.checkOut.date) + (o.checkOut.reason === 'renewal_voided' ? '<div class="small muted">续寄单作废，按续寄日出园结算</div>' : o.checkOut.on !== o.checkOut.date ? `<div class="small muted">${fmd(o.checkOut.on)}补登</div>` : '') : on(o.renewal) ? '—（已续寄）' : '—')}
      ${kv('盆数', String(o.pots.length))}
    </div>${preHint}</section>`;

  /* 参展暂停（本次没有改动，只列记录） */
  const ps = pausesOf(o);
  const pauses = `<section class="card" aria-label="参展暂停"><div class="card-head"><h2>参展暂停</h2>${isOpen && st !== 'pending_disposal' ? '<button class="btn small" type="button" data-same="登记参展暂停">＋ 登记参展暂停</button>' : ''}</div>
    ${ps.length ? `<ul class="pause-list" aria-label="暂停记录">${ps.map((p, i) => `<li><div class="row"><span class="range">${frange(p.start, p.end)}</span><span class="pstate${dn(TODAY) >= dn(p.start) && dn(TODAY) <= dn(p.end) ? ' active' : ''}">${dn(TODAY) < dn(p.start) ? '未开始' : dn(TODAY) <= dn(p.end) ? '暂停中' : '已回园'}</span></div>
      <div class="small muted">${p.start.slice(0, 4)} 年第 ${i + 1} 次 · 共 ${dn(p.end) - dn(p.start) + 1} 天 · ${fmd(p.on)}由${p.by}登记</div></li>`).join('')}</ul>`
      : '<div class="muted small mt8">没有参展暂停。</div>'}</section>`;

  /* 盆栽：已出园结算的按结算口径（R2），其余按今天适用的口径 */
  const potReg = saved ? saved.reg : reg;
  const potRows = o.pots.map((p, i) => {
    const big = isLarge(p.d, potReg), base = milli(p.p) * (big ? 1.5 : 1);
    const pre = !saved && potReg.key === 'old' && isLarge(p.d, REG.new) && !big
      ? `<div class="big-hint pre">2027年3月1日（含）以后出园按大盆计，每日 ${money(milli(p.p) * 1.5)} 元 ${tbd('R1')}</div>` : '';
    return `<tr><td class="nowrap">盆 ${i + 1}</td><td class="num nowrap">${p.d} 厘米</td><td class="num">${price2(p.p)}</td>
      <td>${big ? '<span class="changed">大盆，按 1.5 倍</span>' : '—'}${pre}</td><td class="num">${money(base)}</td><td class="num">${money(base * 2)}</td></tr>`;
  }).join('');
  const potNote = saved
    ? `按这张单结算时的 ${verTag(potReg)} 显示：盆径 ${potReg.large} 厘米及以上为大盆。${tbd('R2')}`
    : `按今天适用的 ${verTag(potReg)} 显示：盆径 ${potReg.large} 厘米及以上为大盆，日单价按 1.5 倍计。`;
  const pots = `<section class="card" aria-label="盆栽"><h2>盆栽</h2>
    <div class="table-wrap"><table aria-label="盆栽"><thead><tr><th>盆</th><th class="num">盆径</th><th class="num">日单价（元）</th><th>大盆</th><th class="num">在养/待取 每日</th><th class="num">代管/待处置 每日</th></tr></thead><tbody>${potRows}</tbody></table></div>
    <div class="small muted mt8">${potNote}</div></section>`;

  /* 结算 */
  let settleCard;
  if (saved && o.checkOut.reason === 'renewal_voided') {
    settleCard = `<section class="card" aria-label="结算明细"><h2>结算明细</h2>
      <div class="alert info small">续寄单 ${link(o.renewal.to)} 已作废，本单在续寄日按出园结算，按整单合计线下收取。</div>
      ${settlementHTML(saved, `<div>出园日记为续寄日 ${fd(o.checkOut.date)}，由${o.checkOut.by}在${fmd(o.checkOut.on)}作废续寄单时办理${saved.merged ? `；含续寄链 ${chainUpTo(o).map((c) => c.id).join(' → ')}` : ''}</div>`)}</section>`;
  } else if (saved) {
    settleCard = `<section class="card" aria-label="结算明细"><h2>结算明细</h2>
      ${settlementHTML(saved, `<div>${fd(o.checkOut.date)}出园，由${o.checkOut.by}${o.checkOut.on !== o.checkOut.date ? `在${fd(o.checkOut.on)}补登` : '登记'}${saved.merged ? `；含续寄链 ${chainUpTo(o).map((c) => c.id).join(' → ')}` : ''}</div>`)}</section>`;
  } else if (on(o.void)) {
    settleCard = `<section class="card" aria-label="结算"><h2>结算</h2><div class="muted">已作废的单子不结算。${o.renewedFrom ? `原单 ${link(o.renewedFrom)} 已在续寄日按出园结算，请到原单查看结算明细。` : ''}</div></section>`;
  } else if (on(o.renewal)) {
    const tail = chain[chain.length - 1];
    const tailSaved = on(tail.checkOut);
    settleCard = `<section class="card" aria-label="结算"><h2>结算</h2><div class="alert info">本单已续寄到 ${link(o.renewal.to)}，续寄时不收费。${tailSaved
      ? `整条续寄链已在 ${link(tail.id)} 出园时合并结算，请到该单查看结算明细。`
      : '整条续寄链在最后一张单出园时合并结算，口径按链尾的出园日判断。'}</div></section>`;
  } else {
    settleCard = `<section class="card" aria-label="结算"><h2>结算</h2><div class="muted">还没有出园。登记出园时按出园日适用的口径结算：出园日在 2027年3月1日（含）以后按${verTag(REG.new)}，之前按${verTag(REG.old)}。</div>
      <div class="mt8"><button class="btn small" type="button" id="btn-co2">登记出园并预览结算</button></div></section>`;
  }

  /* 取回通知记录（本次没有改动） */
  const ns = (o.notices || []).filter((x) => x.date <= TODAY);
  const notices = `<section class="card" aria-label="取回通知记录"><div class="card-head"><h2>取回通知记录</h2>${isOpen ? '<button class="btn small" type="button" data-same="记录通知">＋ 记录通知</button>' : ''}</div>
    ${ns.length ? `<ul class="timeline mt8" aria-label="通知记录">${ns.map((x) => `<li class="${x.date < o.pickup ? 'nocount' : ''}"><span>${fd(x.date)}${x.date < o.pickup ? '<div class="small">早于约定取回日，转待处置时不计</div>' : ''}</span><span class="who small muted">${x.by} 记录</span></li>`).join('')}</ul>`
      : '<div class="muted small mt8">还没有通知记录。</div>'}</section>`;

  /* 转待处置 */
  let transferCard = '';
  if (st === 'awaiting_pickup' || st === 'custody') {
    const tc = transferCheck(o);
    transferCard = `<section class="card" aria-label="转待处置"><h2>转待处置</h2>
      <ul class="checklist" aria-label="转待处置条件">${tc.conds.map((c) => `<li class="${c.met ? 'yes' : 'no'}"><span class="mark">${c.met ? '满足' : '不满足'}</span>${c.text}<span class="why">${c.why}</span></li>`).join('')}</ul>
      ${isSup ? `<button class="btn warn" type="button" ${tc.allMet ? 'data-same="转为待处置"' : 'disabled'}>转为待处置</button>` : '<button class="btn" type="button" disabled>转为待处置</button><div class="small muted mt8">只有主管能转待处置</div>'}
      <div class="small muted mt8">代管起始日按${verTag(reg)}：约定取回日后第 ${reg.nth} 个养护日。</div></section>`;
  } else if (on(o.transfer)) {
    transferCard = `<section class="card" aria-label="转待处置"><h2>转待处置</h2><div>${fd(o.transfer.date)}由主管 ${o.transfer.by} 转入，转入后不能退回。</div>
      <div class="small muted mt8">2027年3月1日前已经转为待处置的单子保持待处置。</div></section>`;
  }

  app.innerHTML = `${head}${voidBanner}${chainCard}<div class="layout"><div>${basic}${pauses}${pots}${settleCard}</div><div>${notices}${transferCard}</div></div>`;

  app.querySelectorAll('[data-same]').forEach((b) => b.addEventListener('click', () => {
    openDialog(b.dataset.same, `<h2>${b.dataset.same}</h2><p class="muted">这项操作本次没有改动，与现在的系统相同，原型从略。</p><div class="actions"><button class="btn" type="button" data-close>知道了</button></div>`);
  }));

  /* 登记出园对话框：出园日决定口径（AC9） */
  function checkoutDialog() {
    const dlg = openDialog('登记出园', `<h2>登记出园 · <span class="mono">${o.id}</span></h2>
      <div class="field"><label for="co-date">出园日</label><input type="date" id="co-date" value="${TODAY}" min="${o.checkIn}" max="${TODAY}">
        <div class="hint">默认今天；可以补登过去的出园日。计费口径按所填的出园日判断：2027年3月1日（含）以后按新口径，之前按原口径。</div><div class="err" id="co-err"></div></div>
      <div id="co-pre"></div><div class="preview" id="co-prev"></div>
      <div class="actions"><button class="btn" type="button" data-close>取消</button><button class="btn primary" type="button" id="co-ok">确认出园</button></div>`, true);
    const input = dlg.querySelector('#co-date');
    const draw = () => {
      const d = input.value;
      const prob = checkoutProblem(o, d);
      dlg.querySelector('#co-err').textContent = prob || '';
      input.classList.toggle('invalid', !!prob);
      dlg.querySelector('#co-ok').disabled = !!prob;
      dlg.querySelector('#co-pre').innerHTML = !prob && regimeFor(d) !== reg
        ? `<div class="alert warn small">所选出园日早于 2027年3月1日，整单按${verTag(REG.old)}计算（与今天适用的新口径不同）。${tbd('R4')}</div>` : '';
      dlg.querySelector('#co-prev').innerHTML = prob ? '' : `<div class="card">${settlementHTML(settle(o, d, 'checkout'), '<div><b>结算预览</b><span class="muted small">（确认后保存，系统不收款，按整单合计线下收取）</span></div>')}</div>`;
    };
    input.addEventListener('input', draw);
    draw();
    dlg.querySelector('#co-ok').addEventListener('click', () => {
      const d = input.value;
      location.href = url('detail.html', { id: o.id, sim: [...SIM, `co:${o.id}:${d}`].join(','), flash: `已登记出园（出园日 ${fd(d)}，按${regimeFor(d).label}结算），请按整单合计线下收取。` });
    });
  }
  const bco = document.getElementById('btn-co'); if (bco) bco.addEventListener('click', checkoutDialog);
  const bco2 = document.getElementById('btn-co2'); if (bco2) bco2.addEventListener('click', checkoutDialog);

  /* 作废对话框（主管）：续寄单先预览原单按续寄日的结算（口径按续寄日） */
  const bv = document.getElementById('btn-void');
  if (bv) bv.addEventListener('click', () => {
    const orig = o.renewedFrom && byId(o.renewedFrom);
    const prev = orig ? settle(orig, orig.renewal.date, 'renewal_voided') : null;
    const dlg = openDialog('作废寄养单', `<h2>作废寄养单 · <span class="mono">${o.id}</span></h2>
      <div class="field"><label for="v-reason">作废原因（必填）</label><textarea class="reason" id="v-reason" rows="3" maxlength="200"></textarea><div class="err" id="v-err"></div></div>
      ${prev ? `<div class="alert info small">这是续寄单。作废后，原单 <b class="mono">${orig.id}</b> 在续寄日 ${fd(orig.renewal.date)} 按出园结算，结算保存在原单上，按整单合计线下收取。</div>
        <div class="preview"><div class="card">${settlementHTML(prev, `<div><b>原单结算预览</b></div>`)}</div></div>` : ''}
      <div class="actions"><button class="btn" type="button" data-close>取消</button><button class="btn danger" type="button" id="v-ok">确认作废</button></div>`, !!prev);
    dlg.querySelector('#v-ok').addEventListener('click', () => {
      if (!dlg.querySelector('#v-reason').value.trim()) { dlg.querySelector('#v-err').textContent = '请填写作废原因'; return; }
      location.href = url('detail.html', { id: o.id, sim: [...SIM, `void:${o.id}`].join(','), flash: prev ? `已作废。原单 ${orig.id} 已按续寄日 ${fd(orig.renewal.date)} 出园结算（${prev.reg.label}），请到原单查看结算并收款。` : '已作废。' });
    });
  });
})();
