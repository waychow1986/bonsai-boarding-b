// 寄养单详情：状态、关键日期、9 月 1 日提前提示、盆栽、结算、转待处置条件；登记出园与作废续寄单的预览。
'use strict';
(function () {
  shell('list');
  const app = document.getElementById('app');
  const o = order(Q.get('id') || 'JY27QS0301');
  if (!o) { app.innerHTML = '<div class="card empty">找不到这张寄养单</div>'; return; }
  const st = statusOf(o);
  const isFin = ME.role === 'finance';
  const canAct = !isFin;
  const saved = savedSettlement(o);
  const tail = o.renewedTo ? (() => { let t = order(o.renewedTo); while (t && t.renewedTo) t = order(t.renewedTo); return t; })() : null;
  const tailSaved = tail && tail.out && tail.out <= TODAY ? tail : null;
  const canCheckOut = canAct && (ACTIVE.includes(st) || st === 'pending_disposal');

  /* ---- 页头 ---- */
  const fresh = o.fresh && saved && o.outReason !== 'renewal_voided'
    ? `<div class="alert ok">已登记出园，按${saved.rule.label}计算，整单合计 <b>${saved.total} 元</b>，请按整单合计线下收取。${o.hj ? `（一起结账 ${o.hj.no}）` : ''}</div>` : '';
  const voidBanner = st === 'voided' ? `<div class="void-banner"><b>已作废</b> <span class="small">${fd(o.voided.on)} · ${o.voided.by}</span><div class="reason">${esc(o.voided.reason)}</div><div class="small">客户信息照常可以补填、修改。</div></div>` : '';
  const sub = [];
  if (o.renewedFrom) sub.push(`续自 <a class="mono" href="${url('detail.html', { id: o.renewedFrom })}">${o.renewedFrom}</a>`);
  if (o.renewedTo) sub.push(`续寄到 <a class="mono" href="${url('detail.html', { id: o.renewedTo })}">${o.renewedTo}</a>`);
  const voidable = ME.role === 'supervisor' && (ACTIVE.includes(st) || st === 'pending_disposal');
  const actions = isFin ? '' : `
      <button class="btn" disabled title="本次没有改动，原型从略">转苗圃</button>
      <button class="btn ghost-danger" id="btnVoid" ${voidable ? '' : 'disabled'} title="${ME.role === 'frontdesk' ? '只有主管能作废' : voidable ? '' : '这张单不能作废'}">作废</button>
      <button class="btn" disabled title="本次没有改动，原型从略">续寄</button>
      ${canCheckOut ? `<a class="btn" href="${url('together.html', { id: o.id })}">一起结账</a><button class="btn primary" id="btnOut">登记出园</button>` : ''}`;
  const head = `<p><a href="${url('list.html')}">← 返回列表</a></p>${fresh}${voidBanner}
    <div class="page-head"><div><div class="title-row"><h1 class="mono">${o.id}</h1>${badge(st)}${pauseTag(o)}</div>
      <div class="small muted mt8"><span class="${ACTIVE.includes(st) ? 'changed' : ''}">${statusNote(o)}</span>${sub.length ? ' · ' + sub.join(' · ') : ''}</div></div>
      <div class="head-actions">${actions}</div></div>
    ${isFin ? '<p class="small muted head-note">财务账号只能查看，不能办理寄养单的操作</p>' : ''}`;

  /* ---- 基本信息与关键日期 ---- */
  const kv = (k, v, cls) => `<div${cls ? ` class="${cls}"` : ''}><span class="k">${k}</span>${v}</div>`;
  const shiftTxt = (plain, n) => (n ? `<span class="shift">原为 ${fmd(plain)}，因参展暂停推后 ${n} 天</span>` : '');
  let dates = '';
  if (ACTIVE.includes(st) || st === 'pending_disposal') {
    const k = keyDates(o, TODAY_RULE);
    dates = kv('待取起始日', fd(o.pickup))
      + kv('代管起始日', `${fd(k.cf)}<span class="shift">约定取回日后第 ${TODAY_RULE.custodyNth} 个养护日</span>${shiftTxt(k.cfPlain, k.cfShift)}`, 'changed')
      + (st === 'pending_disposal' ? kv('转待处置', `${fd(o.transferredOn)} · ${o.transferredBy}`) : kv('最早可转待处置日', `${fd(k.et)}<span class="shift">第 31 个代管养护日</span>${shiftTxt(k.etPlain, k.etShift)}`, 'changed'));
    if (st === 'custody') dates += kv('代管养护日', `第 ${custodyDayOn(o, TODAY_RULE, TODAY)} 个`, 'changed');
  }
  let upcoming = '';
  if (TODAY < '2027-09-01' && ACTIVE.includes(st)) {
    const k3 = keyDates(o, RULEBOOK.v3);
    const sh = (n) => (n ? `（因参展暂停推后 ${n} 天）` : '');
    upcoming = `<div class="upcoming changed" role="note"><b>2027年9月1日（含）以后出园时按第 3 版口径：</b>代管从 <b>${fd(k3.cf)}</b>${sh(k3.cfShift)}起，最早 <b>${fd(k3.et)}</b>${sh(k3.etShift)}可转待处置；现在的状态与金额仍按${TODAY_RULE.short}。${k3.cf < '2027-09-01' ? `<br>按第 3 版的代管起始日早于 9 月 1 日，9月1日起这张单即显示为代管（到 9 月 1 日为代管第 ${custodyDayOn(o, RULEBOOK.v3, '2027-09-01')} 个养护日）。` : ''} ${tbd('R2')}</div>`;
  }
  const basic = `<div class="card"><h2>基本信息</h2><div class="kv">
      ${kv('苗圃', o.nursery)}${kv('下单日期', fd(o.orderedOn))}${kv('进园日', fd(o.checkIn))}${kv('约定取回日', fd(o.pickup))}
      ${kv('出园日', o.out && o.out <= TODAY ? fd(o.out) : '—')}${kv('盆数', o.pots.length)}${kv('客户', `${esc(o.name)} · ${phone344(o.phone)}`)}
      ${dates}</div>${upcoming}</div>`;

  /* ---- 参展暂停 ---- */
  const pauses = `<div class="card"><h2>参展暂停</h2>${o.pauses.length ? `<ul class="pause-list">${o.pauses.map((p) => {
    const state = TODAY < p[0] ? ['upcoming', '未开始'] : TODAY <= p[1] ? ['active', '暂停中'] : ['', '已回园'];
    return `<li><div class="row"><span class="range">${fd(p[0])}～${fd(p[1])}</span><span class="pstate ${state[0]}">${state[1]}</span></div><div class="small muted">${p[0].slice(0, 4)}年第 1 次 · 共 ${dn(p[1]) - dn(p[0]) + 1} 天 · ${fmd(p[3])}由${p[2]}登记</div></li>`;
  }).join('')}</ul>` : '<p class="muted small">没有参展暂停。</p>'}<p class="small muted">参展暂停的规矩与操作本次没有改动，原型从略。</p></div>`;

  /* ---- 盆栽 ---- */
  const potRule = saved ? saved.rule : TODAY_RULE;
  const pots = `<div class="card"><h2>盆栽</h2><div class="table-wrap"><table><thead><tr><th>盆</th><th class="num">盆径</th><th class="num">日单价（元）</th><th>大盆</th><th class="num">每日原价</th><th class="num">每日加价后</th></tr></thead><tbody>
      ${o.pots.map(([cm, price], i) => { const m = cm >= potRule.largeCm ? 1.5 : 1; return `<tr><td>盆 ${i + 1}</td><td class="num">${cm} 厘米</td><td class="num">${price.toFixed(2)}</td><td>${m > 1 ? '大盆 ×1.5' : '—'}</td><td class="num">${fm(milli(price * m))}</td><td class="num">${fm(milli(price * m * 2))}</td></tr>`; }).join('')}
      </tbody></table></div><p class="small muted">${saved ? `按这张单结算时的${saved.rule.label}显示` : `按今天适用的${TODAY_RULE.label}显示`}</p></div>`;

  /* ---- 结算 ---- */
  let settleBody;
  if (saved) {
    const title = o.outReason === 'renewal_voided' ? `续寄单作废，按续寄日出园结算（${fd(o.out)} · 办理人 ${o.outBy}）` : `${fd(o.out)}出园 · 办理人 ${o.outBy}`;
    settleBody = renderSettlement(saved, title);
  } else if (st === 'voided') {
    settleBody = '<p class="muted">已作废的单子不结算。</p>';
  } else if (o.renewedTo) {
    settleBody = tailSaved
      ? `<p>已续寄，在 <a class="mono" href="${url('detail.html', { id: tailSaved.id })}">${tailSaved.id}</a> 合并结算（链尾出园日 ${fd(tailSaved.out)}）。</p>`
      : `<p class="muted">已续寄到 ${o.renewedTo}，在链尾出园时整条续寄链合并结算；<span class="changed">口径按链尾的出园日判断</span>。</p>`;
  } else {
    settleBody = `<p class="changed">登记出园时按出园日适用的口径结算：${SWITCH_TEXT}。${tbd('R3')}</p>${o.renewedFrom ? '<p class="small muted">续寄链合并结算，口径按链尾的出园日判断，整条链同一口径。</p>' : ''}
      ${canCheckOut ? `<div class="toolbar mt12"><button class="btn primary" id="btnOut2">登记出园并预览结算</button><a class="btn" href="${url('together.html', { id: o.id })}">一起结账</a><span class="small muted">同一位客户在同一苗圃的几张单，可以按同一个出园日一起结。</span></div>` : ''}`;
  }
  const settlement = `<div class="card"><h2>结算</h2>${settleBody}</div>`;

  /* ---- 右栏：续寄链、通知、转待处置 ---- */
  const chain = [...chainOf(o)]; let t = o; while (t.renewedTo) { t = order(t.renewedTo); chain.push(t); }
  const chainCard = chain.length > 1 ? `<div class="card"><h2>续寄链</h2><div class="chain">${chain.map((c) => `<a class="node${c === o ? ' cur' : ''}" href="${url('detail.html', { id: c.id })}">${c.id} ${badge(statusOf(c))}</a>`).join('→')}</div></div>` : '';
  const ns = noticesOf(o);
  const notices = `<div class="card"><h2>取回通知</h2>${ns.length ? `<ul class="timeline">${ns.map((d) => `<li class="${d < o.pickup ? 'nocount' : ''}"><span>${fd(d)}${d < o.pickup ? '<span class="small"> · 早于约定取回日，转待处置时不计</span>' : ''}</span><span class="who small muted">林晓</span></li>`).join('')}</ul>` : '<p class="muted small">还没有通知记录。</p>'}</div>`;
  let transfer = '';
  if (st === 'awaiting_pickup' || st === 'custody') {
    const tc = transferCheck(o);
    const canT = ME.role === 'supervisor' && tc.allMet;
    transfer = `<div class="card"><h2>转待处置</h2><ul class="checklist">${tc.conditions.map((c) => `<li class="${c.met ? 'yes' : 'no'}"><span class="mark">${c.met ? '满足' : '不满足'}</span>${c.text}<span class="why changed">${c.detail}</span></li>`).join('')}</ul>
      <p class="small muted changed">代管起始日按${TODAY_RULE.label}：约定取回日后第 ${TODAY_RULE.custodyNth} 个养护日。</p>
      ${isFin ? '' : `<button class="btn warn block" ${canT ? '' : 'disabled'} title="${ME.role === 'frontdesk' ? '只有主管能转待处置' : canT ? '转待处置本次没有改动，原型里不办理' : '条件还不全满足'}">转待处置</button>`}</div>`;
  }

  app.innerHTML = `${head}<div class="layout"><div>${basic}${pauses}${pots}${settlement}</div><div>${chainCard}${notices}${transfer}</div></div>`;

  /* ---- 登记出园对话框（含预览） ---- */
  function checkoutDialog() {
    const minD = o.checkIn;
    const dlg = openDialog('登记出园', `<h2>登记出园 · <span class="mono">${o.id}</span></h2>
      <div class="field"><label for="outDate">出园日</label><input class="date-in" type="date" id="outDate" value="${TODAY}" min="${minD}" max="${TODAY}">
        <div class="hint changed">计费口径按所填的出园日判断：${SWITCH_TEXT}。可以补登过去的日子，不能晚于今天。${tbd('R3')}</div><div class="err" id="outErr"></div></div>
      <div id="outWarn"></div><div class="preview" id="outPreview"></div>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn primary" id="outOk">确认出园</button></div>`, true);
    const inp = dlg.querySelector('#outDate');
    const render = () => {
      const d = inp.value; const err = dlg.querySelector('#outErr'); const ok = dlg.querySelector('#outOk');
      let msg = '';
      if (!d) msg = '请填写出园日';
      else if (d < o.checkIn) msg = '出园日不能早于进园日';
      else if (d > TODAY) msg = '出园日不能晚于今天';
      else if (o.transferredOn && d < o.transferredOn) msg = '已转待处置的单子，出园日不能早于转待处置日';
      else if (pauseOn(o, d)) msg = '出园日落在参展暂停期间，须先撤销这次暂停或修改回园日期';
      else if (o.pauses.some((p) => d < p[0])) msg = '出园日不能早于未撤销的参展暂停开始日期，须先撤销这次暂停或修改回园日期';
      err.textContent = msg; ok.disabled = !!msg;
      if (msg) { dlg.querySelector('#outPreview').innerHTML = ''; dlg.querySelector('#outWarn').innerHTML = ''; return; }
      const r = ruleFor(d);
      dlg.querySelector('#outWarn').innerHTML = r !== TODAY_RULE
        ? `<div class="alert warn small changed">所选出园日早于 ${r === RULEBOOK.original ? '2027年3月1日，整单按原口径计算' : '2027年9月1日，整单按第 2 版口径计算'}。${tbd('R3')}</div>` : '';
      dlg.querySelector('#outPreview').innerHTML = `<div class="card">${renderSettlement(settle(o, d), '结算预览（还没保存）')}<p class="small muted">确认后单子进入已结束，结算保存后不重算，不能撤销；按整单合计线下收取。</p></div>`;
    };
    inp.addEventListener('input', render); render();
    dlg.querySelector('#outOk').addEventListener('click', () => {
      const co = (CO_RAW ? CO_RAW + ';' : '') + `${o.id}:${inp.value}`;
      location.href = url('detail.html', { id: o.id, co });
    });
  }
  ['btnOut', 'btnOut2'].forEach((b) => { const el = document.getElementById(b); if (el) el.addEventListener('click', checkoutDialog); });

  /* ---- 作废（续寄单作废时先预览原单按续寄日的结算） ---- */
  const bv = document.getElementById('btnVoid');
  if (bv && voidable) bv.addEventListener('click', () => {
    const org = o.renewedFrom ? order(o.renewedFrom) : null;
    const prev = org ? settle(org, org.renewedOn, 'renewal_voided') : null;
    const dlg = openDialog('作废寄养单', `<h2>作废 <span class="mono">${o.id}</span></h2>
      ${org ? `<div class="alert info small">这是 <span class="mono">${org.id}</span> 的续寄单。作废后，原单按续寄日 ${fd(org.renewedOn)} 出园结算，办理人记为你；口径按续寄日判断。</div>
        <div class="preview"><div class="card">${renderSettlement(prev, `原单 ${org.id} 的结算预览（还没保存）`)}</div></div>` : ''}
      <div class="field mt12"><label for="vr">作废原因</label><textarea id="vr" rows="3" style="width:100%">客户改主意，不续寄了，按续寄日取回</textarea><div class="hint">1～200 字</div></div>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn danger" id="vOk" ${org ? '' : 'disabled title="普通单子的作废本次没有改动，原型里不办理"'}>确认作废</button></div>`, true);
    const ok = dlg.querySelector('#vOk');
    if (org) ok.addEventListener('click', () => { location.href = url('detail.html', { id: org.id, vd: o.id }); });
  });
})();
