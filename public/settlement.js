'use strict';
// 结算明细（FR-077、LF-009；002 LF-011）：整单合计、逐盆相加、每盆小计、按日期的明细（分段、加价、参展暂停、保底补足）。
// st 为接口返回的 Settlement；金额都是服务端算好的十进制文字。上线前保存的结算没有暂停字段，按没有暂停显示。
// 003：st.rules 为这份结算的口径与判断依据，顶部标出“计费口径”（出园预览、已出园详情、作废预览、原单详情都经这里）。

function renderSettlement(st, title) {
  const potCount = st.pots.length;
  const cols = 4 + potCount;
  const potHead = st.pots.map((p) => h('th', { class: 'num', scope: 'col' }, `盆 ${p.position}`,
    h('span', { class: 'sub small muted' }, `${p.diameterCm} 厘米 · ${price2(p.dailyPrice)} 元/日`)));

  const pausedDays = st.pausedDays || 0;
  const rows = [];
  st.segments.forEach((seg, i) => {
    const isLast = i === st.segments.length - 1;
    if (st.merged) {
      const kind = i === 0 ? '原单' : '续寄单';
      const end = seg.endReason === 'checkout' ? `${fd(seg.endDate)}出园` : `${fd(seg.endDate)}续寄（养护日截止到续寄日，含当天）`;
      const segPauses = seg.pauses && seg.pauses.length ? `；本单参展暂停 ${seg.pauses.map((p) => frange(p.start, p.end)).join('、')}` : '';
      rows.push(h('tr', { class: 'seg-head' }, h('td', { colspan: cols }, `${kind} ${seg.orderId}：${fd(seg.checkIn)}进园，${end}，${seg.careDays} 个养护日${segPauses}`)));
    }
    if (!seg.rows.length) {
      rows.push(h('tr', {}, h('td', { colspan: cols, class: 'muted' }, `本段没有养护日（进园当天就${isLast ? '出园' : '续寄'}，进园当天不计）`)));
    }
    for (const r of seg.rows) {
      if (r.paused) {
        const whole = r.from === r.pause.start && r.to === r.pause.end;
        rows.push(h('tr', { class: 'pause' },
          h('td', { class: 'nowrap' }, frange(r.from, r.to)),
          h('td', {}, badge(r.status, r.statusLabel)),
          h('td', { class: 'num' }, '0', h('div', { class: 'small' }, `暂停 ${r.days} 天`)),
          h('td', {}, h('span', { class: 'tag pause' }, '参展暂停期间'),
            h('div', { class: 'small' }, `暂停 ${frange(r.pause.start, r.pause.end)}${whole ? '' : '（部分）'}，不收养护费，不加价`)),
          r.potAmounts.map((a) => h('td', { class: 'num' }, a))));
        continue;
      }
      rows.push(h('tr', { class: r.surcharged ? 'sur' : null },
        h('td', { class: 'nowrap' }, frange(r.from, r.to)),
        h('td', {}, badge(r.status, r.statusLabel)),
        h('td', { class: 'num' }, String(r.days)),
        h('td', {}, r.surcharged ? h('span', { class: 'tag surcharge' }, '加价 ×2') : '原价'),
        r.potAmounts.map((a) => h('td', { class: 'num' }, a))));
    }
  });
  if (st.minimum.applied) {
    rows.push(h('tr', {},
      h('td', {}, '保底补足'),
      h('td', { class: 'small muted' }, `全${st.merged ? '链' : '单'}${pausedDays ? '扣掉暂停日后' : ''}只有 ${st.totalCareDays} 个养护日，按 3 个计`),
      h('td', { class: 'num' }, String(st.minimum.topUpDays)),
      h('td', {}, '原价（不翻倍）'),
      st.minimum.potAmounts.map((a) => h('td', { class: 'num' }, a))));
  }
  rows.push(h('tr', { class: 'total-row' },
    h('td', { colspan: 2 }, '逐盆金额（不取整）'),
    h('td', { class: 'num' }, String(st.totalCareDays + st.minimum.topUpDays)),
    h('td', {}),
    st.pots.map((p) => h('td', { class: 'num' }, p.amount))));

  const potRows = st.pots.map((p) => h('tr', {},
    h('td', {}, `盆 ${p.position}`),
    h('td', { class: 'num' }, `${p.diameterCm} 厘米`),
    h('td', { class: 'num' }, price2(p.dailyPrice)),
    h('td', {}, p.multiplier === '1.5' ? '大盆 ×1.5' : '—'),
    h('td', { class: 'num' }, String(p.baseDays)),
    h('td', { class: 'num' }, String(p.surchargedDays)),
    h('td', { class: 'num' }, h('b', {}, p.amount))));

  // 计费口径（003 FR-020～FR-022、LF-001）：大盆界线与代管时点按这份结算的口径
  const rules = st.rules || null;
  const largeCm = rules ? rules.largePotCm : '40';
  const custodyText = rules ? `；约定取回日后第 ${rules.custodyNthDay} 个养护日起代管` : '';
  return h('div', {},
    rules ? h('div', { class: 'ver-line' },
      h('span', { class: 'small muted' }, '计费口径'), ruleTag(rules),
      h('span', { class: 'small muted', 'aria-label': '口径判断依据' }, ruleBasisText(rules))) : null,
    h('div', { class: 'settle-head' },
      h('div', {}, title || null,
        h('div', { class: 'muted small' }, `养护日：进园当天不计，出园当天计；整单不足 3 个养护日按 3 个计；盆径 ${largeCm} 厘米及以上按 1.5 倍${custodyText}；代管、待处置的养护日翻倍；节假日照常计`,
          pausedDays ? '；参展暂停期间（开始当天到回园当天）不计养护日，不收养护费也不加价' : '')),
      h('div', { class: 'settle-total' },
        h('div', { class: 'muted small' }, '整单合计（四舍五入到角）'),
        h('div', { class: 'big-total', 'aria-label': '整单合计' }, `${st.total} 元`),
        h('div', { class: 'muted small', 'aria-label': '逐盆相加' }, `逐盆相加 ${st.unroundedTotal} 元`),
        pausedDays ? h('div', { class: 'small paused-total', 'aria-label': '已扣参展暂停' }, `已扣参展暂停 ${pausedDays} 天`) : null)),
    h('h3', {}, '每盆小计'),
    h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '每盆小计' },
      h('thead', {}, h('tr', {}, ['盆', '盆径', '日单价（元）', '倍率', '原价养护日', '加价养护日', '金额（元）'].map((t, i) => h('th', { scope: 'col', class: [1, 2, 4, 5, 6].includes(i) ? 'num' : null }, t)))),
      h('tbody', {}, potRows))),
    h('h3', {}, '按日期的明细', st.merged ? `（续寄链合并结算，共 ${st.segments.length} 段，只收这一次）` : ''),
    h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '按日期的明细' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '日期'), h('th', { scope: 'col' }, '当时状态'), h('th', { scope: 'col', class: 'num' }, '养护日'), h('th', { scope: 'col' }, '计价'), potHead)),
      h('tbody', {}, rows))));
}
