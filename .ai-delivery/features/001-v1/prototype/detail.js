'use strict';
// 寄养单详情：基本信息、续寄链、盆栽、通知记录、转待处置、续寄、出园登记与结算明细
if (requireLogin()) {
  shell('list');
  const map = buildState();
  const id = Q.get('id');
  const o = map.get(id);
  const app = document.getElementById('app');
  if (!o) {
    app.innerHTML = `<div class="card empty"><div class="icon">🔍</div>找不到寄养单 ${esc(id || '')}。<br>
      可能单号有误，或在${fd(TODAY)}时还没登记。<div style="margin-top:12px"><a class="btn" href="${href('list.html')}">返回列表</a></div></div>`;
  } else {
    renderDetail(map, o);
  }
}

function renderDetail(map, o) {
  const s = statusOf(o);
  const chain = chainOf(map, o);
  const open = s !== '已结束';
  const canRenew = ['待取', '代管', '待处置'].includes(s);
  const ok = Q.get('ok');
  const flash = {
    note: `已记录 ${fd(Q.get('d') || TODAY)} 的取回通知。`,
    out: '已登记出园，寄养单已结束。结算明细如下，请按整单合计向客户收款。',
    renew: `续寄单已生成：盆栽与原单 ${o.renewOf} 相同，原单已结束。客户最终出园时整条续寄链合并结算，续寄时不单独收费。`,
    xfer: '已转为待处置。',
  }[ok];

  const chainHtml = chain.length > 1 ? `<div class="card"><h2>续寄链</h2><div class="chain">${chain.map((c, i) =>
    `${i ? '<span class="muted">→</span>' : ''}<a class="node ${c === o ? 'cur' : ''}" href="${href('detail.html', { id: c.id })}">${c.id} ${badge(statusOf(c))}
     <div class="small muted">${fd(c.checkIn)} 进园${c.renewOn ? '，' + fd(c.renewOn) + ' 续寄' : c.checkOut ? '，' + fd(c.checkOut.d) + ' 出园' : ''}</div></a>`).join('')}</div>
    <div class="small muted" style="margin-top:8px">续寄单以续寄日为进园日，按自己的约定取回日重新判断状态；整条链在最后一张单出园时合并结算。</div></div>` : '';

  const potsHtml = o.pots.map((p, i) => `<tr><td>盆 ${i + 1}</td><td class="num">${p.diameterCm} 厘米</td><td class="num">${p.dailyPrice.toFixed(2)}</td>
    <td>${p.diameterCm >= 40 ? '大盆，按 1.5 倍' : '—'}</td><td class="num">${money(Math.round(p.dailyPrice * 100) * (p.diameterCm >= 40 ? 15 : 10))}</td>
    <td class="num">${money(Math.round(p.dailyPrice * 100) * (p.diameterCm >= 40 ? 15 : 10) * 2)}</td></tr>`).join('');

  // 结算区
  let settleHtml = '';
  if (o.checkOut) {
    settleHtml = `<div class="card" id="settlement"><h2>结算明细</h2>${renderSettlement(settle(map, o, o.checkOut.d), {
      title: `<div>${fd(o.checkOut.d)}出园，由${o.checkOut.by}登记${chain.length > 1 ? `；含续寄链 ${chain.map((c) => c.id).join(' → ')}` : ''}</div>`,
    })}</div>`;
  } else if (o.renewedTo) {
    const last = chain[chain.length - 1];
    settleHtml = `<div class="card"><h2>结算</h2><div class="alert info">本单已于 ${fd(o.renewOn)} 续寄到
      <a href="${href('detail.html', { id: o.renewedTo })}">${o.renewedTo}</a>，不单独收费；养护日截止到 ${fd(o.renewOn)}（含当天），
      ${last.checkOut ? `已在 <a href="${href('detail.html', { id: last.id })}">${last.id}</a> 出园时合并结算。` : '客户最终从续寄单出园时合并结算，续寄前已发生的加价照收。'}</div></div>`;
  } else {
    settleHtml = `<div class="card"><h2>结算</h2><div class="muted">还没出园。客户来取时点“登记出园”，系统按出园日算出每盆的养护日数和金额。
      ${chain.length > 1 ? '本单是续寄单，出园时与之前各段合并结算。' : ''}</div></div>`;
  }

  // 通知记录
  const notices = o.notices.slice().sort((a, b) => a.d.localeCompare(b.d));
  const noticeHtml = `<div class="card" id="notices"><div style="display:flex;justify-content:space-between;align-items:center">
      <h2 style="margin:0">取回通知记录</h2>
      ${open ? `<button class="btn small" id="btn-note">＋ 记录通知</button>` : ''}</div>
    <div class="small muted" style="margin:6px 0 8px">每次打电话通知客户来取都记一条，全部保留 ${tbd('R1')} ${tbd('R3')}</div>
    ${notices.length ? `<ul class="timeline">${notices.map((n) => `<li class="${n.d < o.pickupDate ? 'nocount' : ''}"><span>${fd(n.d)}${n.d < o.pickupDate ? ' <span class="small">（早于约定取回日，转待处置时不计）</span>' : ''}</span><span class="small muted">${esc(n.by)}</span></li>`).join('')}</ul>`
      : '<div class="muted">还没有通知记录。</div>'}
    ${!open ? '<div class="small muted" style="margin-top:8px">寄养单已结束，不能再记录通知 ' + tbd('R2') + '</div>' : ''}</div>`;

  // 转待处置
  let xferHtml = '';
  if (o.transfer) {
    xferHtml = `<div class="card"><h2>转待处置</h2><div>${fd(o.transfer.d)}由主管${esc(o.transfer.by)}转为待处置 ${tbd('R10')}</div>
      <div class="small muted">待处置期间的养护日按翻倍计价；客户来取仍可登记出园。</div></div>`;
  } else if (s === '代管' || s === '待取') {
    const c = transferCheck(o);
    const isSup = ME.role === 'sup';
    xferHtml = `<div class="card" id="transfer"><h2>转待处置</h2>
      <div class="small muted" style="margin-bottom:6px">以下条件全部满足时，主管才能把单子转为待处置；转入后不能退回。</div>
      <ul class="checklist">${c.items.map((i) => `<li class="${i.ok ? 'yes' : 'no'}">${i.text}<span class="why">${i.why}</span></li>`).join('')}</ul>
      <div id="xfer-msg"></div>
      ${isSup ? `<button class="btn warn" id="btn-xfer"${s === '代管' ? '' : ' disabled'}>转为待处置</button>`
        : `<button class="btn" disabled title="只有主管能操作">转为待处置</button><div class="small muted" style="margin-top:6px">只有主管能转待处置。</div>`}
    </div>`;
  }

  document.getElementById('app').innerHTML = `
    ${flash ? `<div class="alert ok">${flash}</div>` : ''}
    <div class="small"><a href="${href('list.html')}">← 寄养单列表</a></div>
    <div class="page-head" style="margin-top:8px">
      <div><h1>${o.id} ${badge(s)}</h1><div class="muted">${statusNote(o)}${o.renewOf ? ` · 续自 <a href="${href('detail.html', { id: o.renewOf })}">${o.renewOf}</a>` : ''}${o.renewedTo ? ` · 续寄到 <a href="${href('detail.html', { id: o.renewedTo })}">${o.renewedTo}</a>` : ''}</div></div>
      <div style="display:flex;gap:8px">
        ${canRenew ? `<button class="btn" id="btn-renew">续寄</button>` : ''}
        ${open ? `<button class="btn primary" id="btn-out">登记出园</button>` : ''}
      </div>
    </div>
    ${chainHtml}
    <div class="layout">
      <div>
        <div class="card"><h2>基本信息</h2><div class="kv">
          <div><span>苗圃</span>${o.nursery}</div>
          <div><span>下单日期</span>${fd(o.orderedOn)}</div>
          <div><span>进园日</span>${fd(o.checkIn)}${o.renewOf ? '<div class="small muted">（续寄日）</div>' : ''}</div>
          <div><span>约定取回日</span>${fd(o.pickupDate)}</div>
          <div><span>待取</span>${fd(o.pickupDate)} 起</div>
          <div><span>代管</span>${fd(ds(custodyStart(o)))} 起（约定取回日后第 8 个养护日）</div>
          <div><span>出园日</span>${o.checkOut ? fd(o.checkOut.d) : o.renewedTo ? '—（已续寄）' : '—'}</div>
          <div><span>盆数</span>${o.pots.length}</div>
        </div></div>
        <div class="card"><h2>盆栽</h2>
          <table><thead><tr><th>盆</th><th class="num">盆径</th><th class="num">日单价（元）</th><th>大盆</th><th class="num">在养/待取 每日</th><th class="num">代管/待处置 每日</th></tr></thead><tbody>${potsHtml}</tbody></table>
          ${o.renewOf ? '<div class="small muted" style="margin-top:6px">续寄单的盆栽与原单相同，盆径、日单价不变。</div>' : ''}
        </div>
        ${settleHtml}
      </div>
      <div>${noticeHtml}${xferHtml}</div>
    </div>`;

  bindActions(map, o, s);
}

function bindActions(map, o, s) {
  const $ = (sel) => document.querySelector(sel);

  // 记录取回通知
  $('#btn-note')?.addEventListener('click', () => {
    const d = openDialog(`<h2>记录取回通知</h2>
      <div class="field"><label for="nd">通知日期</label><input type="date" id="nd" value="${TODAY}" min="${o.checkIn}" max="${TODAY}">
        <div class="hint">默认今天；补记以前打过的电话时改成当天的日期。不能早于进园日（${fd(o.checkIn)}），不能晚于今天。${tbd('R2')}</div>
        <div class="err" id="nd-err"></div></div>
      <div class="small muted">只记日期，不记通话内容。同一天打了几次电话可以各记一条 ${tbd('R14')}；记下后不能删除或修改 ${tbd('R1')}。</div>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn primary" id="nd-ok">记录</button></div>`);
    d.querySelector('#nd-ok').addEventListener('click', () => {
      const v = d.querySelector('#nd').value, err = d.querySelector('#nd-err');
      if (!v) { err.textContent = '请选择通知日期。'; return; }
      if (v < o.checkIn) { err.textContent = `通知日期不能早于进园日 ${fd(o.checkIn)}。`; return; }
      if (v > TODAY) { err.textContent = '通知日期不能晚于今天。'; return; }
      act({ t: 'note', id: o.id, d: v, by: ME.name }, 'detail.html', { id: o.id, ok: 'note', d: v });
    });
  });

  // 登记出园：先预览结算，再确认
  $('#btn-out')?.addEventListener('click', () => {
    const d = openDialog(`<h2>登记出园 · ${o.id}</h2>
      <div class="field"><label for="od">出园日</label><input type="date" id="od" value="${TODAY}" min="${o.checkIn}" max="${TODAY}">
        <div class="hint">不能早于进园日（${fd(o.checkIn)}），不能晚于今天。</div><div class="err" id="od-err"></div></div>
      <div id="od-preview"></div>
      <div class="alert warn small" style="margin-top:12px">确认后寄养单进入“已结束”，不能撤销；养护费由前台线下收取。</div>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn primary" id="od-ok">确认出园</button></div>`, true);
    const input = d.querySelector('#od'), err = d.querySelector('#od-err'), pv = d.querySelector('#od-preview'), btn = d.querySelector('#od-ok');
    const check = () => {
      const v = input.value;
      let e = '';
      if (!v) e = '请选择出园日。';
      else if (v < o.checkIn) e = `出园日不能早于进园日 ${fd(o.checkIn)}。`;
      else if (v > TODAY) e = '出园日不能晚于今天。';
      err.textContent = e; input.classList.toggle('invalid', !!e); btn.disabled = !!e;
      pv.innerHTML = e ? '' : `<div class="card" style="padding:14px;margin:0">${renderSettlement(settle(map, o, v), { title: '<b>结算预览</b>' })}</div>`;
      return !e;
    };
    input.addEventListener('input', check);
    check();
    btn.addEventListener('click', () => { if (check()) act({ t: 'out', id: o.id, d: input.value, by: ME.name }, 'detail.html', { id: o.id, ok: 'out' }); });
  });

  // 续寄
  $('#btn-renew')?.addEventListener('click', () => {
    const minRenew = o.transfer && o.transfer.d > o.pickupDate ? o.transfer.d : o.pickupDate;
    const d = openDialog(`<h2>续寄 · ${o.id}</h2>
      <div class="alert info small">生成一张续寄单，盆栽与原单相同（盆径、日单价不变）。原单养护日截止到续寄日（含当天）并进入“已结束”；
        续寄时不收费，客户最终出园时整条续寄链合并结算，续寄前已发生的加价照收。</div>
      <div class="field"><label for="rid">续寄单号</label><input type="text" id="rid" placeholder="例如 JY26QS0135" style="width:240px">
        <div class="hint">与新建寄养单的单号填法相同，不能与已有单号重复</div><div class="err" id="rid-err"></div></div>
      <div class="grid2">
        <div class="field"><label for="rd">续寄日</label><input type="date" id="rd" value="${TODAY}" min="${minRenew}" max="${TODAY}">
          <div class="hint">默认今天；不早于${o.transfer ? '转待处置日' : '约定取回日'}（${fd(minRenew)}），不晚于今天 ${tbd('R6')}</div><div class="err" id="rd-err"></div></div>
        <div class="field"><label for="rp">新的约定取回日</label><input type="date" id="rp">
          <div class="hint">不早于续寄日，可以同一天 ${tbd('R7')}</div><div class="err" id="rp-err"></div></div>
      </div>
      <table class="small"><tbody>
        <tr><th>苗圃、下单日期</th><td>苗圃 ${o.nursery}（同原单），下单日期取续寄日 ${tbd('R15')}</td></tr>
        <tr><th>盆栽</th><td>${o.pots.map((p) => `${p.diameterCm} 厘米 · ${p.dailyPrice.toFixed(2)} 元/日`).join('；')}</td></tr>
        <tr><th>续寄后</th><td>${o.id} 显示“已结束”和续寄单号；续寄单显示续自 ${o.id}，按新的约定取回日重新判断在养、待取、代管；转待处置只看续寄单自己的代管日和通知。</td></tr>
      </tbody></table>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn primary" id="r-ok">确认续寄</button></div>`);
    d.querySelector('#r-ok').addEventListener('click', () => {
      const rd = d.querySelector('#rd').value, rp = d.querySelector('#rp').value, newId = d.querySelector('#rid').value.trim().toUpperCase();
      const e0 = !newId ? '请填写续寄单号。' : map.has(newId) ? `寄养单 ${newId} 已存在` : '';
      d.querySelector('#rid-err').textContent = e0; d.querySelector('#rid').classList.toggle('invalid', !!e0);
      const e1 = !rd ? '请选择续寄日。' : rd < minRenew ? `续寄日不能早于 ${fd(minRenew)}。` : rd > TODAY ? '续寄日不能晚于今天。' : '';
      const e2 = !rp ? '请选择新的约定取回日。' : rd && rp < rd ? '新的约定取回日不能早于续寄日。' : '';
      d.querySelector('#rd-err').textContent = e1; d.querySelector('#rp-err').textContent = e2;
      d.querySelector('#rd').classList.toggle('invalid', !!e1); d.querySelector('#rp').classList.toggle('invalid', !!e2);
      if (e0 || e1 || e2) return;
      act({ t: 'renew', id: o.id, d: rd, pickup: rp, newId, by: ME.name }, 'detail.html', { id: newId, ok: 'renew' });
    });
  });

  // 转待处置（只有主管）
  $('#btn-xfer')?.addEventListener('click', () => {
    if (ME.role !== 'sup') return;
    const c = transferCheck(o);
    const msg = $('#xfer-msg');
    if (!c.ok) {
      msg.innerHTML = `<div class="alert err"><b>没有转：条件还不满足，单子保持“${s}”。</b>还差：
        <ul>${c.items.filter((i) => !i.ok).map((i) => `<li>${i.why}</li>`).join('')}</ul></div>`;
      return;
    }
    const d = openDialog(`<h2>转为待处置 · ${o.id}</h2>
      <p>条件已全部满足。转入后状态不能退回，之后的养护日仍按翻倍计价；客户来取仍可登记出园。</p>
      <p class="small muted">不需要填写原因，单上记录操作人（${esc(ME.name)}）和日期（${fd(TODAY)}）${tbd('R10')}</p>
      <div class="actions"><button class="btn" data-close>取消</button><button class="btn danger" id="x-ok">确认转为待处置</button></div>`);
    d.querySelector('#x-ok').addEventListener('click', () => act({ t: 'xfer', id: o.id, d: TODAY, by: ME.name }, 'detail.html', { id: o.id, ok: 'xfer' }));
  });
}
