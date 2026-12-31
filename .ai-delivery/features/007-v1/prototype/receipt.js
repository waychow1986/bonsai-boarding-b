// 交接凭条页（/orders/{单号}/receipt）。
// 网址参数：id 单号或原单号；pv=1 模拟浏览器打印预览；dl=1 表示“在浏览器里直接打开下载地址”。
'use strict';
(function () {
  const id = Q.get('id') || 'JY26QS0012';
  const { order: o, byOldId } = findOrder(id);
  const pv = Q.get('pv') === '1';
  const dl = Q.get('dl') === '1';

  if (!o) {
    document.title = '没有找到寄养单 · 盆栽寄养（原型）';
    mount(`<div class="card"><div class="denied"><div class="icon">🔍</div><h1>没有找到寄养单 ${esc(id)}</h1><p class="muted">请核对单号。</p><a class="btn" href="${esc(url('index.html'))}">← 返回列表</a></div></div>`);
    return;
  }
  const block = receiptBlock(o, ME);
  const fname = `${o.id}_hx.html`;
  const dlHref = `dl/${AS}/${fname}`;

  // 不能生成：凭条地址、下载地址都只给出原因
  if (block) {
    document.title = '不能生成交接凭条 · 盆栽寄养（原型）';
    const what = dl ? `你打开的是 ${o.id} 凭条的下载地址，没有生成文件。` : '';
    mount(`<div class="card"><div class="denied"><div class="icon">🧾</div>
      <h1>${esc(block)}</h1>${tbd('R8')}
      <p class="muted">${esc(what)}${ME.role === 'finance' ? '财务账号只能查看寄养单。' : '在养、待取、代管、待处置的寄养单才能生成交接凭条。'}</p>
      <a class="btn" href="${esc(url('detail.html', { id: o.id }))}">← 返回 ${esc(o.id)}</a></div></div>`);
    return;
  }

  // 直接打开下载地址：真实系统直接下载文件；原型里给出文件链接
  if (dl) {
    document.title = `${fname}（原型）`;
    mount(`<div class="card"><h2>下载地址</h2><p>真实系统里打开这个地址，浏览器直接下载 <b class="mono">${esc(fname)}</b>，页面不变。</p>
      <p><a class="btn primary" href="${esc(dlHref)}" download="${esc(fname)}">下载 ${esc(fname)}</a> <a href="${esc(dlHref)}">在浏览器中打开这个文件（原型）</a></p>
      <a href="${esc(url('receipt.html', { id: o.id }))}">← 返回凭条</a></div>`);
    return;
  }

  document.title = `交接凭条 ${o.id} · 盆栽寄养（原型）`;
  const paper = receiptHtml(o, ME, true);

  // 模拟打印预览：只有凭条，纸宽 76 毫米、页边距 3 毫米（浅蓝虚线为页边距内的可印区域）
  if (pv) {
    document.body.insertAdjacentHTML('afterbegin', `<div class="pv-wrap"><div class="pv-head no-print"><span><b>模拟的浏览器打印预览</b> · 纸宽 76 毫米 · 页边距 3 毫米（浅蓝虚线以内为可印区域）· 顶部栏、导航和详情页其他内容都不打印</span><a href="${esc(url('receipt.html', { id: o.id }))}">← 回到凭条页</a></div><div class="pv-sheet">${paper}</div></div>`);
    document.getElementById('app').remove();
    return;
  }

  const oldNote = byOldId ? `<div class="alert info"><b class="mono">${esc(id)}</b> 是转苗圃前的原单号，已停用；凭条按现在的单号 <b class="mono">${esc(o.id)}</b> 生成，下载的文件名也用现在的单号。</div>` : '';
  mount(`
    <a class="no-print" href="${esc(url('detail.html', { id: o.id }))}">← 返回 ${esc(o.id)}</a>
    ${oldNote}
    <div class="page-head mt12">
      <div><div class="title-row"><h1>交接凭条</h1><span class="mono">${esc(o.id)}</span>${badge(o.status)}${tbd('R2')}</div>
        <div class="small muted">按寄养单现在的数据生成，系统不另存凭条；可以重复打印、下载。</div></div>
      <div class="head-actions">
        <button class="btn primary" type="button" id="btn-print">打印</button>
        <a class="btn" href="${esc(dlHref)}" download="${esc(fname)}">下载</a>
      </div>
    </div>
    <div class="receipt-stage">
      <div class="paper-frame"><div class="ruler">← 76 毫米 →</div>${paper}</div>
      <div class="receipt-side">
        <div class="card">
          <h2>打印</h2>
          <p class="small">点“打印”打开浏览器的打印对话框，只打印凭条：纸宽 76 毫米，页边距 3 毫米。上半部分为留存联（苗圃留存），下半部分交给客户。</p>
          <p class="small"><a href="${esc(url('receipt.html', { id: o.id, pv: 1 }))}">看打印出来的样子（模拟打印预览）</a></p>
          <p class="small muted">原型在预览窗口里可能打不开打印对话框；可以按 Ctrl+P（Mac 为 ⌘P）看浏览器真实的打印预览。</p>
        </div>
        <div class="card">
          <h2>下载留底</h2>
          <p class="small">点“下载”得到文件 <b class="mono">${esc(fname)}</b>，用浏览器打开就是这张凭条，内容与左边一致。</p>
          <p class="small"><a href="${esc(dlHref)}">在浏览器中打开下载的文件（原型）</a></p>
        </div>
        <div class="alert info small">客户电话在凭条、打印出的纸和下载的文件上都只显示前 3 位和后 4 位。</div>
      </div>
    </div>`);
  document.getElementById('btn-print').addEventListener('click', () => { try { window.print(); } catch (e) { /* 预览窗口可能不允许打印 */ } });
})();
