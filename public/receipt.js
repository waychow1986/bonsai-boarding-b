'use strict';
// 交接凭条页（007 编码计划 5.2、5.3）：/orders/{单号或原单号}/receipt。
// 凭条内容取自 GET /api/orders/{id}/receipt（电话已在服务端脱敏）；能否生成由服务端判断。
// 下载是指向下载接口的普通链接（D2）：不能给文件时服务端转回本页，本页按此刻的状态显示原因。

// 凭条画面：与下载文件（src/server/receipt-api.mjs 的 receiptFileHtml）同一结构，数据一律以文本写入
function receiptNode(v) {
  const none = () => h('span', { class: 'none' }, '未登记');
  const pots = () => h('div', { class: 'pots' }, v.pots.map((p) => h('span', {}, `${p.position}号 ${p.diameterCm}`)));
  const potRows = () => [h('dt', {}, '盆数'), h('dd', {}, `${v.potCount} 盆`), h('dt', {}, '盆径', h('br'), '（厘米）'), h('dd', {}, pots())];
  const head = (sub) => [h('p', { class: 't' }, '寄养交接单'), h('p', { class: 'sub' }, sub), h('p', { class: 'no' }, v.id)];
  return h('div', { class: 'rcpt', 'aria-label': '交接凭条' },
    h('section', { class: 'part keep', 'aria-label': '留存联' }, head('留存联 · 苗圃留存'), h('dl', {}, potRows())),
    h('div', { class: 'cut', role: 'separator' }, h('span', {}, '✂ 沿虚线撕开 · 上联苗圃留存，下联交客户')),
    h('section', { class: 'part give', 'aria-label': '客户联' }, head('客户联'),
      h('div', { class: 'due' }, h('span', { class: 'k' }, '约定取回日'), h('span', { class: 'v' }, fd(v.pickupDate))),
      h('dl', {},
        h('dt', {}, '苗圃'), h('dd', {}, v.nursery),
        h('dt', {}, '客户姓名'), h('dd', {}, v.customer ? v.customer.name : none()),
        h('dt', {}, '客户电话'), h('dd', {}, v.customer ? v.customer.phone : none()),
        h('dt', {}, '进园日'), h('dd', {}, fd(v.checkIn)),
        potRows()),
      h('dl', { class: 'foot' },
        h('dt', {}, '开凭条日期'), h('dd', {}, fd(v.issuedOn)),
        h('dt', {}, '办理人'), h('dd', {}, v.issuedBy.name))));
}

(async function () {
  const app = document.getElementById('app');
  await loadMe();
  shell('list');
  const raw = location.pathname.slice('/orders/'.length, -'/receipt'.length);
  let id;
  try { id = decodeURIComponent(raw); } catch { id = raw; }
  const r = await api('GET', `/api/orders/${encodeURIComponent(id)}/receipt`);
  clear(app);

  if (!r.ok) {
    document.title = '不能生成交接凭条 · 盆栽寄养';
    const e = r.error;
    if (r.status === 404) {
      document.title = '没有找到寄养单 · 盆栽寄养';
      app.appendChild(h('div', { class: 'card' }, h('div', { class: 'denied' }, h('div', { class: 'icon' }, '🔍'),
        h('h1', {}, `没有找到寄养单 ${id}`), h('p', { class: 'muted' }, '请核对单号。'),
        h('a', { class: 'btn', href: listUrl() }, '← 返回列表'))));
    } else if (r.status === 403 || r.status === 409) {
      // FR-026、R8：原因、说明与返回链接，没有凭条、没有打印与下载
      app.appendChild(h('div', { class: 'card' }, h('div', { class: 'denied' }, h('div', { class: 'icon' }, '🧾'),
        h('h1', {}, e.message),
        h('p', { class: 'muted' }, r.status === 403 ? '财务账号只能查看寄养单。' : '在养、待取、代管、待处置的寄养单才能生成交接凭条。'),
        h('a', { class: 'btn', href: `/orders/${encodeURIComponent(e.id || id)}` }, `← 返回 ${e.id || id}`))));
    } else showFatal(app, e.message || '系统出错，请稍后再试');
    return;
  }

  const d = r.data;
  document.title = `交接凭条 ${d.id} · 盆栽寄养`;
  const viaFormer = d.openedByFormerId && d.openedByFormerId !== d.id;
  append(app, [
    h('div', { class: 'small no-print' }, h('a', { href: `/orders/${encodeURIComponent(d.id)}` }, `← 返回 ${d.id}`)),
    viaFormer ? h('div', { class: 'alert info no-print mt8', role: 'status' }, h('b', { class: 'mono' }, d.openedByFormerId),
      ' 是转苗圃前的原单号，已停用；凭条按现在的单号 ', h('b', { class: 'mono' }, d.id), ' 生成，下载的文件名也用现在的单号。') : null,
    h('div', { class: 'page-head mt8 no-print' },
      h('div', {},
        h('div', { class: 'title-row' }, h('h1', {}, '交接凭条'), h('span', { class: 'mono' }, d.id), badge(d.status, d.statusLabel, { 'aria-label': '状态' })),
        h('div', { class: 'small muted' }, '按寄养单现在的数据生成，系统不另存凭条；可以重复打印、下载。')),
      h('div', { class: 'head-actions' },
        h('button', { class: 'btn primary', type: 'button', onclick: () => window.print() }, '打印'),
        h('a', { class: 'btn', href: d.downloadUrl }, '下载'))),
    h('div', { class: 'receipt-stage' },
      h('div', { class: 'paper-frame' }, h('div', { class: 'ruler no-print', 'aria-hidden': 'true' }, '← 76 毫米 →'), receiptNode(d.receipt)),
      h('div', { class: 'receipt-side no-print' },
        h('div', { class: 'card' }, h('h2', {}, '打印'),
          h('p', { class: 'small' }, '点“打印”打开浏览器的打印对话框，只打印凭条：纸宽 76 毫米，页边距 3 毫米。上半部分为留存联（苗圃留存），下半部分交给客户。')),
        h('div', { class: 'card' }, h('h2', {}, '下载留底'),
          h('p', { class: 'small' }, '点“下载”得到文件 ', h('b', { class: 'mono' }, d.fileName), '，用浏览器打开就是这张凭条，内容与左边一致。')),
        h('div', { class: 'alert info small' }, '客户电话在凭条、打印出的纸和下载的文件上都只显示前 3 位和后 4 位。'))),
  ]);
})();
