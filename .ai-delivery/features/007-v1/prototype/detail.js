// 寄养单详情（只画与本次有关的部分）：页头的“生成交接凭条”入口，以及凭条所取数据所在的客户信息、基本信息、盆栽三节。
'use strict';
(function () {
  const id = Q.get('id') || 'JY26QS0012';
  const { order: o, byOldId } = findOrder(id);
  document.title = `${o ? o.id : id} · 寄养单详情 · 盆栽寄养（原型）`;
  if (!o) {
    mount(`<a href="${esc(url('index.html'))}">← 返回列表</a><div class="card mt12"><div class="empty"><div class="icon">🔍</div>没有找到寄养单 ${esc(id)}</div></div>`);
    return;
  }
  const fin = ME.role === 'finance';
  const block = receiptBlock(o, ME);
  const closedOrVoid = o.status === 'closed' || o.status === 'voided';

  // 现有的办理按钮（只做样子，原型里不可点）
  const existing = [];
  if (!closedOrVoid) {
    existing.push('<button class="btn" type="button" disabled title="现有按钮，本原型里不可点">转苗圃</button>');
    existing.push(`<button class="btn" type="button" disabled title="${ME.role === 'supervisor' ? '现有按钮，本原型里不可点' : '只有主管能作废'}">作废</button>`);
    if (o.status !== 'pending_disposal') existing.push('<button class="btn" type="button" disabled title="现有按钮，本原型里不可点">续寄</button>');
    existing.push('<button class="btn" type="button" disabled title="现有按钮，本原型里不可点">登记出园</button>');
  }
  let entry = '';
  if (!fin) {
    entry = block
      ? `<span class="changed"><button class="btn" type="button" disabled aria-describedby="rc-why">生成交接凭条</button></span>${tbd('R1')}`
      : `<span class="changed"><a class="btn primary" href="${esc(url('receipt.html', { id: o.id }))}">生成交接凭条</a></span>${tbd('R1')}${tbd('R2')}`;
  }
  const actions = fin ? '' : `<div class="head-actions">${entry}${existing.join('')}</div>`;
  const headNote = fin
    ? '<div class="head-note small muted">财务账号只能查看，不能办理寄养单的操作</div>'
    : block ? `<div class="head-note small muted"><span class="changed" id="rc-why">${o.status === 'closed' ? '已结束的寄养单不能生成交接凭条' : '已作废的寄养单不能生成交接凭条'}</span></div>` : '';

  const oldNote = byOldId ? `<div class="alert info"><b class="mono">${esc(id)}</b> 是转苗圃前的原单号，已停用；现在的单号是 <b class="mono">${esc(o.id)}</b>。</div>` : '';
  const voidBanner = o.voided ? `<div class="void-banner"><b>这张寄养单已作废</b><div class="small">${fd(o.voided.date)} · 主管 ${esc(o.voided.by)}</div><div class="reason">${esc(o.voided.reason)}</div><div class="small">客户信息照常可以补填、修改。</div></div>` : '';
  const rel = [o.renewedFrom ? `续自 <a href="${esc(url('detail.html', { id: o.renewedFrom }))}" class="mono">${o.renewedFrom}</a>` : '',
    o.renewedTo ? `续寄到 <a href="${esc(url('detail.html', { id: o.renewedTo }))}" class="mono">${o.renewedTo}</a>` : '',
    o.oldId ? `原单号 <span class="mono">${o.oldId}</span>` : ''].filter(Boolean).join(' · ');

  const cust = o.customer
    ? `<div class="cust-box"><div><span class="k">客户姓名</span><span class="v">${esc(o.customer.name)}</span></div><div><span class="k">客户电话</span><span class="v phone-txt">${phone344(o.customer.phone)}</span></div></div>`
    : `<div class="cust-empty"><span>这张单还没有客户信息，按电话查不到；导出时客户姓名、客户电话两列为空。</span>${fin ? '' : '<button class="btn small" type="button" disabled>补填客户信息</button>'}</div>`;
  const kv = (k, v) => `<div><span class="k">${k}</span>${v}</div>`;
  const basic = `<div class="kv">
    ${kv('单号', `<span class="mono">${esc(o.id)}</span>${o.formalId ? '' : ' <span class="tag old">旧单号</span>'}`)}
    ${kv('苗圃', `${o.nursery}${o.fromNursery ? `<div class="small muted">原苗圃 ${o.fromNursery}</div>` : ''}`)}
    ${kv('下单日期', fd(o.orderDate))}
    ${kv('进园日', fd(o.inDate))}
    ${kv('约定取回日', fd(o.due))}
    ${kv('出园日', o.outDate ? fd(o.outDate) : '<span class="muted">—</span>')}
    ${kv('盆数', `${o.pots.length} 盆`)}
    ${o.oldId ? kv('原单号', `<span class="mono">${o.oldId}</span>`) : ''}
  </div>`;
  const pots = `<div class="table-wrap"><table><thead><tr><th>#</th><th class="num">盆径（厘米）</th><th class="num">日单价（元）</th></tr></thead><tbody>
    ${o.pots.map((x, i) => `<tr><td>${i + 1}</td><td class="num">${x.cm}</td><td class="num">${x.cm >= 40 ? '6.00' : '4.00'}</td></tr>`).join('')}</tbody></table></div>`;

  mount(`
    <a href="${esc(url('index.html'))}">← 返回列表</a>
    ${oldNote}
    <div class="page-head mt12">
      <div><div class="title-row"><h1 class="mono">${esc(o.id)}</h1>${badge(o.status)}</div>
        <div class="small muted">${esc(o.statusNote)}${rel ? ` · ${rel}` : ''}</div></div>
      ${actions}
    </div>
    ${headNote}
    ${voidBanner}
    <div class="layout"><div>
      <div class="card"><div class="card-head"><h2>客户信息</h2>${o.customer && !fin ? '<button class="btn small" type="button" disabled>修改</button>' : ''}</div><div class="mt12">${cust}</div></div>
      <div class="card"><h2>基本信息</h2>${basic}</div>
      <div class="card"><h2>盆栽</h2>${pots}</div>
    </div><div>
      <div class="omitted">续寄链、参展暂停、结算、取回通知记录、转待处置、转苗圃记录等各节与现在相同，本原型从略。</div>
    </div></div>`);
})();
