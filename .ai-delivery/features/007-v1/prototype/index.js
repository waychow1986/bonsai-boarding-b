// 原型导览：按验收标准列出要看的画面，以及待定规则清单。
'use strict';
(function () {
  const L = (page, extra, text, as) => {
    const ps = new URLSearchParams({ as: as || 'front', ...(extra || {}) });
    return `<a href="${page}?${esc(ps.toString())}">${text}</a>`;
  };
  const scenes = [
    ['AC1', '前台、主管在在养、待取、代管、待处置的单子详情页看到“生成交接凭条”，点后出现标题为“寄养交接单”的凭条',
      `${L('detail.html', { id: 'JY26QS0012' }, 'JY26QS0012 在养')} · ${L('detail.html', { id: 'JY26QS0008' }, 'JY26QS0008 待取')} · ${L('detail.html', { id: 'JY26HQ0005' }, 'JY26HQ0005 代管', 'sup')} · ${L('detail.html', { id: 'JY26QS0003' }, 'JY26QS0003 待处置', 'sup')}`],
    ['AC2', '客户联印单号、约定取回日、苗圃、客户姓名、客户电话、进园日、盆数与每盆盆径、开凭条日期（今天）和办理人（当前账号）',
      `${L('receipt.html', { id: 'JY26QS0012' }, '前台林晓开的凭条')} · ${L('receipt.html', { id: 'JY26QS0012' }, '主管周敏开的同一张', 'sup')}（办理人不同）· 对照 ${L('detail.html', { id: 'JY26QS0012' }, '详情页')}`],
    ['AC3', '上半部分为留存联（单号、盆数、盆径），与下半部分在纸上分开',
      `${L('receipt.html', { id: 'JY26QS0003' }, 'JY26QS0003 凭条（4 盆）')} · ${L('receipt.html', { id: 'JY26QS0003', pv: 1 }, '打印出来的样子')}`],
    ['AC4', '打印预览只有凭条，纸宽 76 毫米、页边距 3 毫米',
      `${L('receipt.html', { id: 'JY26QS0012', pv: 1 }, '模拟打印预览')} · 在 ${L('receipt.html', { id: 'JY26QS0012' }, '凭条页')} 按 Ctrl+P 看浏览器真实的打印预览`],
    ['AC5', '下载得到“{单号}_hx.html”，用浏览器打开与屏幕上的凭条一致',
      `${L('receipt.html', { id: 'JY26QS0012' }, '凭条页点“下载”')} · 直接看文件：<a href="dl/front/JY26QS0012_hx.html">JY26QS0012_hx.html</a> · 转过苗圃、${L('receipt.html', { id: 'JY26QS0010' }, '用原单号 JY26QS0010 打开')}，文件为 <a href="dl/front/JY26HQ0011_hx.html">JY26HQ0011_hx.html</a>`],
    ['AC6', '财务看不到入口；直接打开凭条地址、下载地址拿不到凭条',
      `${L('detail.html', { id: 'JY26QS0012' }, '财务看详情', 'fin')} · ${L('receipt.html', { id: 'JY26QS0012' }, '财务打开凭条地址', 'fin')} · ${L('receipt.html', { id: 'JY26QS0012', dl: 1 }, '财务打开下载地址', 'fin')}`],
    ['AC7', '屏幕、打印、下载文件上的客户电话都是 138****5678 这样',
      `${L('receipt.html', { id: 'JY26QS0012' }, '屏幕上')} · ${L('receipt.html', { id: 'JY26QS0012', pv: 1 }, '打印')} · <a href="dl/front/JY26QS0012_hx.html">下载的文件</a>（详情页照常显示完整号码 138 1234 5678）`],
    ['AC8', '已结束（已出园、已续寄）、已作废的单子入口不可用；直接打开凭条地址、下载地址看到原因',
      `${L('detail.html', { id: 'JY26QS0001' }, 'JY26QS0001 已出园')} → ${L('receipt.html', { id: 'JY26QS0001' }, '凭条地址')} · ${L('receipt.html', { id: 'JY26QS0001', dl: 1 }, '下载地址')} · ${L('detail.html', { id: 'JY26QS0006' }, 'JY26QS0006 已续寄')} → ${L('receipt.html', { id: 'JY26QS0006' }, '凭条地址')} · ${L('detail.html', { id: 'JY26HQ0009' }, 'JY26HQ0009 已作废', 'sup')} → ${L('receipt.html', { id: 'JY26HQ0009' }, '凭条地址', 'sup')} · ${L('receipt.html', { id: 'JY26HQ0009', dl: 1 }, '下载地址', 'sup')}`],
    ['AC9', '生成、打印、下载后寄养单不变', '凭条页没有任何改动寄养单的按钮；回到详情页，状态、日期、盆栽、客户信息与之前相同'],
    ['数据很多', '18 盆、客户姓名很长（50 个字以内）', `${L('detail.html', { id: 'JY26QS0014' }, 'JY26QS0014 详情')} · ${L('receipt.html', { id: 'JY26QS0014' }, '凭条')} · ${L('receipt.html', { id: 'JY26QS0014', pv: 1 }, '打印出来的样子')}`],
    ['没有客户信息', '正式上线客户信息之前的旧单，客户姓名、客户电话印“未登记”', `${L('detail.html', { id: 'QS-1107' }, 'QS-1107 详情')} · ${L('receipt.html', { id: 'QS-1107' }, '凭条')}`],
    ['续寄单', '续寄单印它自己的单号、进园日与约定取回日', `${L('detail.html', { id: 'JY26QS0015' }, 'JY26QS0015（续自 JY26QS0006）')} · ${L('receipt.html', { id: 'JY26QS0015' }, '凭条')}`],
    ['出错', '单号不存在', `${L('receipt.html', { id: 'JY26QS9999' }, '打开不存在的单号的凭条地址')}`],
  ];
  const ruleIds = Object.keys(RULES);
  document.getElementById('app').innerHTML = `
    <h1>原型导览 · 寄养单交接凭条</h1>
    <p class="muted">盆栽寄养系统第 007 次交付的界面原型（第 1 轮）。新增的是寄养单详情页上的“生成交接凭条”入口和一张单独的凭条页（打印、下载）。</p>
    <div class="card"><h2>怎么看</h2><ul>
      <li>数据写死在页面里，不连系统；“今天”固定为 ${fd(TODAY)}。页面顶部深色条可以切换<b>账号</b>（林晓·前台、周敏·主管、王静·财务）。</li>
      <li>详情页只画与本次有关的部分（页头、客户信息、基本信息、盆栽），其余各节与现在相同，从略；现有的办理按钮只是样子，不可点。</li>
      <li>浅黄框是本次新增的地方。紫色虚线框“待定 R…”是原型里出现、意图没有写的规则，等你决定；鼠标停在上面能看到内容，完整清单在本页最下面。下载的文件里没有这些标记。</li>
      <li>预览窗口可能不允许弹出打印对话框或下载文件，所以另外提供了“模拟打印预览”和“在浏览器中打开下载的文件”。</li>
    </ul><p>从这里开始：<a href="detail.html?as=front&amp;id=JY26QS0012">JY26QS0012 详情（前台）</a></p></div>
    <div class="card"><h2>按验收标准看</h2><div class="table-wrap"><table><thead><tr><th>编号</th><th>要看的结果</th><th>在原型里哪里看</th></tr></thead><tbody>
      ${scenes.map(([k, t, l]) => `<tr><td class="nowrap"><b>${k}</b></td><td>${t}</td><td>${l}</td></tr>`).join('')}
    </tbody></table></div></div>
    <div class="card"><h2>样例寄养单</h2><div class="table-wrap"><table><thead><tr><th>单号</th><th>状态</th><th>客户</th><th>盆数</th><th></th></tr></thead><tbody>
      ${ORDERS.map((o) => `<tr><td class="mono">${o.id}${o.oldId ? ` <span class="small muted">原单号 ${o.oldId}</span>` : ''}</td><td>${badge(o.status)}${o.closedHow ? ` <span class="small muted">${o.closedHow}</span>` : ''}</td><td>${o.customer ? esc(o.customer.name) : '<span class="none">未登记</span>'}</td><td>${o.pots.length}</td><td>${L('detail.html', { id: o.id }, '详情')}</td></tr>`).join('')}
    </tbody></table></div></div>
    <div class="card"><h2>待定规则（第 1 轮）</h2><div class="table-wrap"><table><thead><tr><th>编号</th><th>原型里的做法（推荐）</th><th>状态</th></tr></thead><tbody>
      ${ruleIds.map((k) => `<tr><td class="nowrap"><b>${k}</b></td><td>${esc(RULES[k])}</td><td class="nowrap"><span class="tbd" style="margin:0">待定</span></td></tr>`).join('')}
    </tbody></table></div></div>`;
})();
