// 007 交接凭条的两个接口（编码计划 4.2、4.3）与下载文件的 HTML（5.4）。
// 判断顺序：登录（路由层）→ 单号是否存在 → 角色 → 查询参数 → 此刻的状态（D1）。不写数据，不写日志（4.7）。

import { readFileSync } from 'node:fs';
import { formatFull } from '../domain/dates.mjs';
import { receiptBlock, receiptFileName, receiptView } from '../domain/receipt.mjs';
import { currentStatus, STATUS_LABELS } from '../domain/status.mjs';
import { withSnapshot } from './db.mjs';
import { HttpError, parseQuery } from './http.mjs';
import * as repo from './repo.mjs';

const RECEIPT_CSS = readFileSync(new URL('../../public/receipt.css', import.meta.url), 'utf8');

export const RECEIPT_VERSION_HEADER = { 'X-Receipt-Ver': '1' };

// 在一个只读快照里取单与盆栽，按顺序判断，返回 { order, status, view }
async function loadReceipt(ctx) {
  return withSnapshot(ctx.pool, async (db) => {
    const order = await repo.findOrder(db, ctx.params.id);
    if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', '找不到该寄养单');
    const status = currentStatus(order, ctx.today);
    const block = receiptBlock(ctx.account.role, status, order);
    if (block && block.kind === 'role') throw new HttpError(403, 'FORBIDDEN_ROLE', block.message, { id: order.id });
    parseQuery(ctx.searchParams, []);
    if (block) throw new HttpError(409, 'ORDER_STATE_CONFLICT', block.message, { status, id: order.id });
    const pots = await repo.findPots(db, order.id);
    return { order, status, view: receiptView(order, pots, ctx.account, ctx.today) };
  });
}

const downloadUrl = (id) => `/api/orders/${encodeURIComponent(id)}/receipt/file`;

// GET /api/orders/{id}/receipt
export async function getReceiptHandler(ctx) {
  const { order, status, view } = await loadReceipt(ctx);
  return {
    status: 200,
    headers: RECEIPT_VERSION_HEADER,
    body: {
      id: order.id,
      openedByFormerId: order.openedByFormerId ?? null,
      status,
      statusLabel: STATUS_LABELS[status],
      fileName: receiptFileName(order.id),
      downloadUrl: downloadUrl(order.id),
      receipt: view,
    },
  };
}

// GET /api/orders/{id}/receipt/file
export async function getReceiptFileHandler(ctx) {
  const { order, view } = await loadReceipt(ctx);
  const html = Buffer.from(receiptFileHtml(view), 'utf8');
  const name = receiptFileName(order.id);
  const ascii = receiptFileName(order.id.replace(/[^A-Za-z0-9._-]/g, '_'));
  return {
    status: 200,
    raw: html,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Content-Length': String(html.length),
      ...RECEIPT_VERSION_HEADER,
    },
  };
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

// 凭条画面（与 public/receipt.js 的 receiptNode 同一结构）
function receiptBody(v) {
  const none = '<span class="none">未登记</span>';
  const pots = `<div class="pots">${v.pots.map((p) => `<span>${esc(`${p.position}号 ${p.diameterCm}`)}</span>`).join('')}</div>`;
  const potRows = `<dt>盆数</dt><dd>${esc(`${v.potCount} 盆`)}</dd><dt>盆径<br>（厘米）</dt><dd>${pots}</dd>`;
  const head = (sub) => `<p class="t">寄养交接单</p><p class="sub">${sub}</p><p class="no">${esc(v.id)}</p>`;
  return [
    '<div class="rcpt" aria-label="交接凭条">',
    `<section class="part keep" aria-label="留存联">${head('留存联 · 苗圃留存')}<dl>${potRows}</dl></section>`,
    '<div class="cut" role="separator"><span>✂ 沿虚线撕开 · 上联苗圃留存，下联交客户</span></div>',
    `<section class="part give" aria-label="客户联">${head('客户联')}`,
    `<div class="due"><span class="k">约定取回日</span><span class="v">${esc(formatFull(v.pickupDate))}</span></div>`,
    `<dl><dt>苗圃</dt><dd>${esc(v.nursery)}</dd>`,
    `<dt>客户姓名</dt><dd>${v.customer ? esc(v.customer.name) : none}</dd>`,
    `<dt>客户电话</dt><dd>${v.customer ? esc(v.customer.phone) : none}</dd>`,
    `<dt>进园日</dt><dd>${esc(formatFull(v.checkIn))}</dd>`,
    `${potRows}</dl>`,
    `<dl class="foot"><dt>开凭条日期</dt><dd>${esc(formatFull(v.issuedOn))}</dd><dt>办理人</dt><dd>${esc(v.issuedBy.name)}</dd></dl>`,
    '</section>',
    '</div>',
  ].join('\n');
}

// 下载文件：完整的 HTML，没有脚本与外部引用，离线用浏览器打开即显示凭条（A-2、D7）
export function receiptFileHtml(view) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>寄养交接单 ${esc(view.id)}</title>
<style>
body { margin: 0; background: #fff; }
.wrap { padding: 3mm; width: 76mm; box-sizing: border-box; }
@media print { .wrap { padding: 0; width: auto; } }
${RECEIPT_CSS}
</style>
</head>
<body><div class="wrap">
${receiptBody(view)}
</div></body>
</html>
`;
}
