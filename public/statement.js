// 005 月度对账单页面（编码计划 8.1）：条件原样转给 GET /api/statements，按返回的 Statement 排版；
// 说明文字与导出文件同一写法（src/domain/statement.mjs），日期用 Intl.DateTimeFormat。
'use strict';

const app = document.getElementById('app');
const PARAM_LABELS = { nursery: '苗圃', month: '月份' };
const orderHref = (id) => `/orders/${encodeURIComponent(id)}`;
const idLink = (id) => h('a', { class: 'mono', href: orderHref(id) }, id);
const yuan = (s) => `¥${s}`;

// 拒绝卡片（FR-004、LF-012）：文字与导出地址的拒绝页相同
function deniedCard(err) {
  let title = err.message;
  let desc;
  let action;
  if (err.reason === 'other_nursery') {
    desc = '其他苗圃的单子和金额不显示。';
    action = h('a', { class: 'btn primary', href: `/statements?nursery=${encodeURIComponent(err.ownNursery)}` }, `查看 ${err.ownNursery} 的对账单`);
  } else {
    if (err.reason === 'no_nursery') desc = '请联系管理员在账号配置里为你设置所属苗圃。';
    else { desc = '对账单由财务和主管查看，前台账号没有这个入口。'; title = title || '只有财务和主管能查看对账单'; }
    action = h('a', { class: 'btn', href: '/orders' }, '← 返回寄养单列表');
  }
  return h('div', { class: 'card denied' }, h('div', { class: 'icon', 'aria-hidden': 'true' }, '🔒'), h('h1', {}, title),
    h('p', { class: 'muted' }, desc), h('p', {}, action));
}

function pageHead() {
  return h('div', { class: 'page-head' }, h('div', {},
    h('h1', {}, '对账单'),
    h('div', { class: 'muted small' }, '按苗圃、按月份列出出园日在这个月的已结算寄养单与应收合计。金额取各单保存的结算，不重算。')));
}

function monthList(from, to) {
  const out = [];
  let ym = to;
  while (ym >= from) {
    out.push(ym);
    const [y, m] = ym.split('-').map(Number);
    ym = m === 1 ? `${String(y - 1).padStart(4, '0')}-12` : `${String(y).padStart(4, '0')}-${String(m - 1).padStart(2, '0')}`;
  }
  return out;
}

function go(params) {
  const q = new URLSearchParams(params);
  location.assign(`/statements?${q.toString()}`);
}

function filtersCard(st) {
  const { choices } = st;
  const fixed = choices.nurseryFixed;
  let nur;
  if (fixed) nur = h('div', { class: 'fixed' }, st.nursery, h('span', { class: 'muted small' }, '（所属苗圃）'));
  else if (!choices.nurseries.length) nur = h('div', { class: 'fixed muted' }, '系统里还没有寄养单');
  else {
    nur = h('select', { id: 'f-nur', 'aria-label': '苗圃' }, choices.nurseries.map((n) => h('option', { value: n, selected: n === st.nursery }, n)));
    nur.addEventListener('change', () => go({ nursery: nur.value, month: st.month }));
  }
  const mon = h('select', { id: 'f-mon', 'aria-label': '月份' }, monthList(choices.months.from, choices.months.to).map((m) => h('option', {
    value: m, selected: m === st.month,
  }, `${fym(m)}${m === choices.months.to ? '（本月）' : ''}`)));
  mon.addEventListener('change', () => go(fixed || !st.nursery ? { month: mon.value } : { nursery: st.nursery, month: mon.value }));
  const q = new URLSearchParams(st.nursery ? { nursery: st.nursery, month: st.month } : { month: st.month });
  const s = st.summary;
  const has = s.count > 0;
  return h('div', { class: 'card' },
    h('div', { class: 'filters' },
      h('div', {}, h('label', { for: fixed ? null : 'f-nur' }, '苗圃'), nur),
      h('div', {}, h('label', { for: 'f-mon' }, '月份（按出园日）'), mon),
      h('div', { class: 'grow' }),
      h('div', { class: 'head-actions' }, h('a', { class: 'btn primary', href: `/api/statements/export?${q.toString()}`, download: '' }, '导出 Excel'))),
    st.currentMonth ? h('div', { class: 'alert warn small mt12 flush', role: 'note' }, '本月还没结束，之后出园的单子会继续加进来。') : null,
    has ? h('section', { class: 'tiles', 'aria-label': '对账单汇总' },
      tile(`${st.nursery} · ${fym(st.month)} 应收合计`, yuan(s.total), '各单应收相加', 'main'),
      tile('结算的寄养单', `${s.count} 张`, s.legacyCount ? `其中旧单号 ${s.legacyCount} 张` : '全部为正式单号'),
      tile('断号', s.gapCount ? `${s.gapCount} 个` : '无', s.gapCount ? `其中作废 ${s.voidGapCount} 个` : '单号连续，没有断号'),
      tile('一起结账', s.jointCount ? `${s.jointCount} 次` : '无', s.jointCount ? `共 ${s.jointOrderCount} 张单` : '本月没有一起结账')) : null,
    h('p', { class: 'small muted gen-note' }, `按 ${fd(st.generatedOn)} 的数据生成；之后补登过去的出园日，这个月的对账单会跟着变。`));
}

function tile(label, value, sub, extra) {
  return h('div', { class: `tile${extra ? ` ${extra}` : ''}` }, h('div', { class: 'label' }, label), h('div', { class: 'value' }, value), h('div', { class: 'sub' }, sub));
}

/* ---------- 表格 ---------- */

const num = (v, cls = '') => h('td', { class: `num${v === '0' ? ' zero' : ''}${cls}` }, v);

function noteCell(r) {
  const lines = [];
  if (r.chain) {
    const parts = ['续寄链 '];
    r.chain.forEach((id, i) => { if (i) parts.push(' → '); parts.push(idLink(id)); });
    parts.push('，整条链合并结算一次');
    lines.push(parts);
  }
  if (r.renewalVoided) lines.push(['续寄单 ', idLink(r.renewalVoided.id), ` 已作废，按续寄日 ${fmd(r.renewalVoided.date)}出园结算`]);
  if (r.joint) {
    const parts = ['与 '];
    r.joint.others.forEach((id, i) => { if (i) parts.push('、'); parts.push(idLink(id)); });
    parts.push(` 一起结账，${r.joint.count} 张合计 ${yuan(r.joint.total)}`);
    lines.push(parts);
  }
  if (r.backfill) lines.push([h('span', { class: 'tag late' }, `补登 · ${fmd(r.backfill.recordedOn)}办理`)]);
  return h('td', { class: 'note' }, lines.map((l, i) => h('div', {}, l)));
}

function rowTr(r) {
  return h('tr', { 'data-hj': r.jointId || null },
    h('td', { class: 'nowrap' }, idLink(r.id), r.formalId ? null : [' ', h('span', { class: 'tag old' }, '旧单号')]),
    h('td', { class: 'nowrap' }, fmd(r.checkOutDate)),
    h('td', { class: 'nowrap' }, r.jointId ? h('button', {
      type: 'button', class: 'hj', 'data-hj': r.jointId, 'aria-pressed': 'false', title: '点一下突出同一次一起结账的单子',
    }, `一起结账 ${r.jointId}`) : null),
    num(r.care), num(r.large), num(r.surcharge), num(r.minimum), num(fsign(r.rounding)),
    h('td', { class: 'num due' }, r.total),
    h('td', { class: `num${r.pausedDays ? '' : ' zero'}` }, r.pausedDays ? `${r.pausedDays} 天` : '0'),
    noteCell(r));
}

// 断号说明（FR-022）：与导出同一写法，单号处加链接
function gapContent(g) {
  switch (g.kind) {
    case 'voided':
      return [`${fmd(g.voided.date)} ${g.voided.by.name}作废`, g.voided.renewalOf ? ['；这是 ', idLink(g.voided.renewalOf), ' 的续寄单，原单按续寄日结算'] : null];
    case 'other_month':
      return [`在 ${fym(g.otherMonth.month)}结算（出园日 ${fmd(g.otherMonth.checkOutDate)}）`];
    case 'merged':
      return ['续寄后并入 ', idLink(g.merged.into), ` 结算${g.merged.month ? `（${fym(g.merged.month)}）` : ''}`];
    case 'unsettled':
      return g.unsettled.renewedTo ? ['已续寄到 ', idLink(g.unsettled.renewedTo), '，整条续寄链还没结算'] : [`还没结算 · 当前状态：${g.unsettled.statusLabel}`];
    case 'moved':
      return ['转苗圃，已换成新号 ', idLink(g.moved.newId), `（${g.moved.nursery}）`];
    default:
      return ['号已用掉，没有对应的寄养单'];
  }
}

function gapTr(g, foldKey) {
  const void_ = g.kind === 'voided';
  // 有单子的断号：单号可点开详情（AC-109）；号已用掉的没有链接
  const idCell = g.orderId ? h('a', { class: 'mono', href: orderHref(g.orderId) }, g.id) : h('span', { class: 'mono' }, g.id);
  return h('tr', { class: `gap${void_ ? ' void' : ''}`, 'data-fold': foldKey || null, hidden: Boolean(foldKey) },
    h('td', { class: 'id nowrap' }, idCell),
    h('td', { colspan: '10' }, h('span', { class: 'gtag gap' }, '断号'), void_ ? h('span', { class: 'gtag void' }, '作废') : null, gapContent(g)));
}

let foldSeq = 0;
function itemRows(items) {
  const out = [];
  let i = 0;
  while (i < items.length) {
    const it = items[i];
    if (it.type === 'gap' && it.kind === 'other_month') {
      let j = i;
      while (j + 1 < items.length && items[j + 1].type === 'gap' && items[j + 1].kind === 'other_month'
        && items[j + 1].otherMonth.month === it.otherMonth.month) j += 1;
      const run = items.slice(i, j + 1);
      // FR-024：连续 3 个及以上在同一个其他月份结算的断号合成一行，可逐个展开
      if (run.length >= 3) {
        foldSeq += 1;
        const key = String(foldSeq);
        const btn = h('button', { type: 'button', class: 'linkish', 'aria-expanded': 'false' }, '逐个展开');
        btn.addEventListener('click', () => {
          const rows = app.querySelectorAll(`tr[data-fold="${key}"]`);
          const open = btn.getAttribute('aria-expanded') !== 'true';
          rows.forEach((r) => { r.hidden = !open; });
          btn.setAttribute('aria-expanded', String(open));
          btn.textContent = open ? '收起' : '逐个展开';
        });
        out.push(h('tr', { class: 'fold' },
          h('td', { class: 'nowrap mono' }, `${run[0].id}～${run[run.length - 1].id}`),
          h('td', { colspan: '10' }, h('span', { class: 'gtag gap' }, '断号'), `共 ${run.length} 个号，都在 ${fym(it.otherMonth.month)}结算 · `, btn)));
        run.forEach((g) => out.push(gapTr(g, key)));
        i = j + 1;
        continue;
      }
    }
    out.push(it.type === 'row' ? rowTr(it) : gapTr(it));
    i += 1;
  }
  return out;
}

function groupTitleRow(g) {
  const tail = g.kind === 'legacy'
    ? `· 正式单号启用前的单子，不参与断号判断 · ${g.count} 张`
    : `· ${g.first}～${g.last} · 结算 ${g.count} 张 · ${g.gapCount ? `断号 ${g.gapCount} 个（作废 ${g.voidGapCount} 个）` : '单号连续，没有断号'}`;
  return h('tr', { class: 'grp' }, h('th', { scope: 'row', colspan: '11' }, g.kind === 'legacy' ? '旧单号 ' : `${g.prefix} 组 `, h('span', { class: 'muted' }, tail)));
}

function tableCard(st) {
  const t = st.totals;
  const cols = ['单号', '出园日', '一起结账', ['普通养护费'], ['大盆多出'], ['代管和待处置加价'], ['保底补足'], ['取整'], ['应收（元）'], ['参展暂停扣掉'], '说明'];
  const table = h('table', { class: 'stmt', 'aria-label': '对账单' },
    h('thead', {}, h('tr', {}, cols.map((c) => (Array.isArray(c) ? h('th', { class: 'num', scope: 'col' }, c[0]) : h('th', { scope: 'col' }, c))))),
    h('tbody', {}, st.groups.map((g) => [groupTitleRow(g), itemRows(g.items)])),
    h('tfoot', {}, h('tr', {},
      h('td', { colspan: '3' }, `合计（${st.summary.count} 张）`),
      h('td', { class: 'num' }, t.care), h('td', { class: 'num' }, t.large), h('td', { class: 'num' }, t.surcharge), h('td', { class: 'num' }, t.minimum),
      h('td', { class: 'num' }, fsign(t.rounding)), h('td', { class: 'num' }, yuan(t.total)), h('td', { class: 'num' }, `${t.pausedDays} 天`), h('td', {}))));
  table.addEventListener('click', (e) => {
    const b = e.target.closest('button.hj');
    if (!b) return;
    const on = b.getAttribute('aria-pressed') !== 'true';
    table.querySelectorAll('tr.hjhl').forEach((r) => r.classList.remove('hjhl'));
    table.querySelectorAll('button.hj').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    if (on) {
      table.querySelectorAll(`tr[data-hj="${CSS.escape(b.dataset.hj)}"]`).forEach((r) => r.classList.add('hjhl'));
      table.querySelectorAll(`button.hj[data-hj="${CSS.escape(b.dataset.hj)}"]`).forEach((x) => x.setAttribute('aria-pressed', 'true'));
    }
  });
  return h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, `${st.nursery} 苗圃 · ${fym(st.month)} · 按单号从小到大`)),
    h('div', { class: 'legend mt8' },
      h('span', {}, h('span', { class: 'gtag gap' }, '断号'), '本月最小号与最大号之间、没有出现在本月对账单上的号'),
      h('span', {}, h('span', { class: 'gtag void' }, '作废'), '断的号是作废的单子'),
      h('span', {}, h('span', { class: 'hj' }, '一起结账 HJ…'), ' 同一编号的是同一次结的账，点一下突出显示')),
    h('div', { class: 'table-wrap' }, table),
    h('div', { class: 'split-help' }, '每张单：', h('b', {}, '普通养护费 + 大盆多出 + 代管和待处置加价 + 保底补足 + 取整 = 应收'),
      '，等于这张单详情页结算明细里的整单合计。拆分各项按实际值显示，不取整；应收保留一位小数。'));
}

function emptyCard(st) {
  const text = st.nursery ? `${st.nursery} 苗圃 ${fym(st.month)}没有出园日在这个月的结算寄养单` : '系统里还没有寄养单';
  return h('div', { class: 'card' }, h('div', { class: 'empty', role: 'status' },
    h('div', { class: 'icon', 'aria-hidden': 'true' }, '📄'), h('p', {}, h('b', {}, text)), h('p', {}, '应收合计 ', h('b', {}, '¥0.0'))));
}

async function main() {
  try {
    await loadMe();
  } catch (e) {
    showFatal(app, e.message);
    return;
  }
  shell('statement');
  document.title = '对账单 · 盆栽寄养';
  const r = await api('GET', `/api/statements${location.search}`);
  clear(app);
  if (!r.ok) {
    if (r.status === 403 && r.error.code === 'STATEMENT_FORBIDDEN') {
      append(app, [deniedCard(r.error)]);
      return;
    }
    if (r.status === 400 && r.error.code === 'INVALID_QUERY') {
      // FR-008：提示是哪一项条件与原因，不回显所填的值
      const label = PARAM_LABELS[r.error.param] || `条件 ${r.error.param}`;
      append(app, [pageHead(), h('div', { class: 'card' },
        h('div', { class: 'alert err', role: 'alert' }, `没有显示对账单：${label}：${r.error.reason}`),
        h('p', {}, h('a', { class: 'btn', href: '/statements' }, '查看默认的对账单')))]);
      return;
    }
    showFatal(app, r.error.message);
    return;
  }
  const st = r.data;
  append(app, [pageHead(), filtersCard(st), st.summary.count ? tableCard(st) : emptyCard(st)]);
}

main();
