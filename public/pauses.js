'use strict';
// 寄养单详情的“参展暂停”一节（002 LF-006、LF-007；FR-001～FR-013）：暂停记录，以及登记、修改回园日期、撤销三个对话框。
// 能否登记、每条能否修改以接口返回的 actions.canPause、pauses[].editable 为准；规矩在服务端判断，不受理时列出全部原因。
// ctx：{ path（本单接口路径）, done(detail, flash)（成功后重画）, reload()（409 后重新读取） }

const PAUSE_STATE_LABELS = { upcoming: '未开始', active: '暂停中', returned: '已回园', cancelled: '已撤销' };

function pauseSection(o, ctx) {
  const a = o.actions;
  const yearCount = {};
  for (const p of o.pauses) if (!p.cancelled) yearCount[p.start.slice(0, 4)] = (yearCount[p.start.slice(0, 4)] || 0) + 1;
  const counts = Object.entries(yearCount).map(([y, n]) => `${y} 年已 ${n} 次`).join('，');

  const items = o.pauses.map((p) => {
    const trail = [`${p.createdBy ? p.createdBy.name : ''} ${fd(p.createdOn)} 登记`];
    for (const e of p.edits) trail.push(`${e.by ? e.by.name : ''} ${fd(e.date)} 把回园日期从 ${fmd(e.fromEnd)} 改为 ${fmd(e.toEnd)}`);
    if (p.cancelled) trail.push(`${p.cancelled.by ? p.cancelled.by.name : ''} ${fd(p.cancelled.date)} 撤销，不计次数、不扣养护日`);
    const nth = p.yearIndex ? `${p.start.slice(0, 4)} 年第 ${p.yearIndex} 次 · ` : '';
    const isOpen = o.status !== 'closed' && o.status !== 'voided';
    return h('li', { class: p.cancelled ? 'cancelled' : null },
      h('div', { class: 'row' },
        h('span', {}, h('span', { class: 'range' }, frange(p.start, p.end)), ' ', h('span', { class: `pstate ${p.state}` }, PAUSE_STATE_LABELS[p.state])),
        h('span', { class: 'small muted' }, `${nth}共 ${p.days} 天${p.cancelled ? '' : '，不计养护日'}`)),
      h('div', { class: 'small muted' }, `开始日期 ${fd(p.start)} · 回园日期 ${fd(p.end)}`),
      h('div', { class: 'small muted' }, trail.join('；')),
      // 005 FR-050：财务不显示办理按钮
      p.editable && !isFinance()
        ? h('div', { class: 'ops' },
          h('button', { class: 'btn small', type: 'button', onclick: () => editDialog(o, p, ctx) }, '修改回园日期'),
          h('button', { class: 'btn small ghost-danger', type: 'button', onclick: () => cancelDialog(o, p, ctx) }, '撤销暂停'),
          h('span', { class: 'small muted' }, `回园日（${fmd(p.end)}）当天之后不能再改`))
        : (!p.cancelled && isOpen && p.lockedReason && !isFinance() ? h('div', { class: 'small muted mt8' }, p.lockedReason) : null));
  });

  return h('section', { class: 'card', 'aria-label': '参展暂停', id: 'pauses' },
    h('div', { class: 'card-head' }, h('h2', {}, '参展暂停'),
      isFinance() ? null : h('button', { class: 'btn small', type: 'button', disabled: !a.canPause, onclick: () => registerDialog(o, ctx) }, '＋ 登记参展暂停')),
    h('div', { class: 'small muted mt8' },
      `客户把盆栽拿去参展、之后送回时登记。暂停期间（开始当天到回园当天）不计养护日，不收养护费也不加价；单子状态照常，约定取回日不顺延。单次最多 14 天（首尾都算），同一自然年最多 2 次${counts ? `（本单 ${counts}）` : ''}。`),
    a.canPause || isFinance() ? null : h('div', { class: 'alert warn small mt8' }, `${a.pauseDisabledReason}。`),
    o.pauses.length
      ? h('ul', { class: 'pause-list', 'aria-label': '暂停记录' }, items)
      : h('div', { class: 'muted mt8' }, '没有参展暂停记录。'));
}

function pauseProblemBox(box, inputs, problems) {
  clear(box);
  for (const el of Object.values(inputs)) el.classList.remove('invalid');
  if (!problems.length) return;
  box.appendChild(h('div', { class: 'alert err', role: 'alert' }, h('b', {}, '没有保存，不受理的原因：'),
    h('ul', {}, problems.map((p) => h('li', {}, p.message)))));
  for (const p of problems) if (inputs[p.field]) inputs[p.field].classList.add('invalid');
}

async function submitPause(ctx, method, url, body, box, inputs, okFlash, button) {
  button.disabled = true;
  const res = await api(method, url, body);
  button.disabled = false;
  if (res.ok) { closeDialog(); ctx.done(res.data, okFlash); return; }
  if (res.status === 400 && res.error.problems) { pauseProblemBox(box, inputs, res.error.problems); return; }
  pauseProblemBox(box, inputs, [{ message: res.error.message }]);
  if (res.status === 409 || res.status === 404) ctx.reload();
}

function pauseDateField(id, label, hint, value) {
  const input = h('input', { type: 'date', id });
  if (value) input.value = value;
  return { input, el: h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('div', { class: 'hint' }, hint) : null) };
}

function registerDialog(o, ctx) {
  const box = h('div', {});
  const start = pauseDateField('pause-start', '开始日期', `不早于进园日（${fd(o.checkIn)}）；可以提前登记，也可以补登`);
  const end = pauseDateField('pause-end', '回园日期', '盆栽送回苗圃的日期，晚于开始日期');
  const len = h('div', { class: 'small', 'aria-live': 'polite', style: 'min-height:20px' });
  const save = h('button', { class: 'btn primary', type: 'button' }, '保存');
  openDialog('登记参展暂停', [h('h2', {}, '登记参展暂停 · ', h('span', { class: 'mono' }, o.id)),
    h('div', { class: 'alert info small' }, '暂停期间（开始当天到回园当天）不计养护日，不收养护费也不加价；单子状态照常变化，约定取回日不顺延，代管起始日、最早可转待处置日相应推后。'),
    box, h('div', { class: 'grid2' }, start.el, end.el), len,
    h('div', { class: 'small muted' }, '规矩：单次从开始日到回园日最多 14 天（首尾都算）；同一张单同一自然年最多 2 次，按开始日期所在年份计；与本单已有的暂停不能重叠（首尾紧挨着不算重叠）。'),
    h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: closeDialog }, '取消'), save)]);
  const showLen = () => {
    const s = start.input.value;
    const e = end.input.value;
    len.textContent = s && e && e > s ? `共 ${dn(e) - dn(s) + 1} 天（首尾都算），这些天不计养护日` : '';
  };
  for (const el of [start.input, end.input]) { el.addEventListener('input', showLen); el.addEventListener('change', showLen); }
  save.addEventListener('click', () => submitPause(ctx, 'POST', `${ctx.path}/pauses`, { start: start.input.value, end: end.input.value },
    box, { start: start.input, end: end.input }, '参展暂停已登记。暂停期间不计养护日；单子状态不变。', save));
}

function editDialog(o, p, ctx) {
  const box = h('div', {});
  const end = pauseDateField('pause-new-end', '新的回园日期', `原回园日期 ${fd(p.end)}；修改后同样要符合 14 天、同年 2 次、不重叠等规矩`, p.end);
  const save = h('button', { class: 'btn primary', type: 'button' }, '保存');
  openDialog('修改回园日期', [h('h2', {}, '修改回园日期 · ', h('span', { class: 'mono' }, o.id)), box,
    h('p', {}, '这次暂停从 ', h('b', {}, fd(p.start)), ' 开始（开始日期不能改；要改开始日期请撤销后重新登记）。'),
    end.el,
    h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: closeDialog }, '取消'), save)]);
  save.addEventListener('click', () => submitPause(ctx, 'POST', `${ctx.path}/pauses/${p.id}/end`, { end: end.input.value },
    box, { end: end.input }, '回园日期已修改。', save));
}

function cancelDialog(o, p, ctx) {
  const box = h('div', {});
  const ok = h('button', { class: 'btn danger', type: 'button' }, '撤销暂停');
  openDialog('撤销参展暂停', [h('h2', {}, '撤销参展暂停 · ', h('span', { class: 'mono' }, o.id)), box,
    h('p', {}, `撤销 ${frange(p.start, p.end)} 这次暂停？撤销后这些日子恢复计养护日，代管起始日等按不含这次暂停重新推算。`),
    h('p', { class: 'small muted' }, '盆栽参展后不再回园的，先撤销这次暂停，再按开始日期登记出园。撤销的记录保留，标“已撤销”，不计入同一年的次数。'),
    h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: closeDialog }, '取消'), ok)]);
  ok.addEventListener('click', () => submitPause(ctx, 'POST', `${ctx.path}/pauses/${p.id}/cancel`, {}, box, {},
    '这次参展暂停已撤销，暂停期间的日子恢复计费。', ok));
}
