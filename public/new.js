'use strict';
// 新建寄养单（FR-030～FR-032、LF-012）。字段和校验与现有登记规则相同，以服务端校验为准。
// 004：单号之下新增“客户”一组（客户姓名、客户电话，必填，LF-013、LF-014）。

(async function () {
  const app = document.getElementById('app');
  await loadMe();
  shell('new');
  // 005 T-12：财务直接打开新建页时不显示表单（服务端同样拒绝保存）
  if (isFinance()) {
    clear(app).appendChild(h('div', { class: 'card denied' }, h('div', { class: 'icon', 'aria-hidden': 'true' }, '🔒'),
      h('h1', {}, '财务账号只能查看，不能办理寄养单的操作'), h('p', { class: 'muted' }, '新建寄养单由前台或主管办理。'),
      h('p', {}, h('a', { class: 'btn', href: '/orders' }, '← 返回列表'))));
    return;
  }
  const today = ME.today;
  const list = await api('GET', '/api/orders');
  const nurseries = list.ok ? list.data.nurseries : [];
  clear(app);

  const NAMES = { nursery: '苗圃', orderedOn: '下单日期', checkIn: '进园日', pickupDate: '约定取回日' };
  const CUSTOMER_NAMES = { customerName: '客户姓名', customerPhone: '客户电话' };
  const errBox = {};
  const inputs = {};
  const field = (key, input, hint, required) => {
    input.id = key;
    inputs[key] = input;
    errBox[key] = h('div', { class: 'err', id: `${key}-err` });
    input.setAttribute('aria-describedby', `${key}-err`);
    const label = NAMES[key] || CUSTOMER_NAMES[key];
    return h('div', { class: 'field' },
      h('label', { for: key }, label, required ? h('span', { class: 'req', 'aria-hidden': 'true' }, '*') : null),
      input, hint ? h('div', { class: 'hint' }, hint) : null, errBox[key]);
  };
  const dateInput = (value) => { const el = h('input', { type: 'date' }); if (value) el.value = value; return el; };

  const errors = h('div', { id: 'errors' });
  const tbody = h('tbody', {});
  errBox.pots = h('div', { class: 'err', id: 'pots-err' });

  // 大盆提示按今天适用的口径（003 FR-060）；新口径生效前 35～39.9 厘米提示 3 月 1 日起按大盆计（FR-062）。
  // 界线由 /api/me 给出，这里只比较盆径（只为提示，保存规则不变）
  const RULES = ME.rules;
  const NEXT = ME.nextRules;
  function bigHint(value) {
    const d = Number(value);
    if (value === '' || !(d > 0)) return [];
    if (d >= Number(RULES.largePotCm)) return [h('span', { class: 'big-hint' }, '大盆，日单价按 1.5 倍计')];
    if (NEXT && d >= Number(NEXT.largePotCm)) return [h('span', { class: 'big-hint pre' }, '2027年3月1日（含）以后出园按大盆计')];
    return [];
  }

  function renumber() {
    [...tbody.rows].forEach((tr, i) => {
      const n = i + 1;
      tr.querySelector('.no').textContent = `盆 ${n}`;
      tr.querySelector('.dia').setAttribute('aria-label', `第 ${n} 盆盆径（厘米）`);
      tr.querySelector('.price').setAttribute('aria-label', `第 ${n} 盆日单价（元）`);
      tr.querySelector('.del').setAttribute('aria-label', `删除第 ${n} 盆`);
      tr.querySelector('.big').replaceChildren(...bigHint(tr.querySelector('.dia').value));
    });
  }
  function addRow() {
    const dia = h('input', { type: 'number', min: '0', step: '1', class: 'dia w120', inputmode: 'numeric' });
    const price = h('input', { type: 'number', min: '0', step: '0.01', class: 'price w120', inputmode: 'decimal' });
    const tr = h('tr', {},
      h('td', { class: 'no nowrap' }), h('td', { class: 'c-dia', 'data-label': '盆径（厘米）' }, dia),
      h('td', { class: 'c-price', 'data-label': '日单价（元）' }, price), h('td', { class: 'small muted big' }),
      h('td', { class: 'c-del' }, h('button', { type: 'button', class: 'btn small del', onclick: () => { tr.remove(); renumber(); } }, '删除')));
    dia.addEventListener('input', renumber);
    tbody.appendChild(tr);
    renumber();
    return tr;
  }

  // 单号由系统在保存时给出（002 FR-033、LF-001）：这里只显示随苗圃、下单日期变化的前缀
  const prefix = h('span', { class: 'prefix' });
  const idBox = h('div', { class: 'field' }, h('div', { class: 'label', id: 'id-label' }, '单号'),
    h('div', { class: 'idbox', role: 'group', 'aria-label': '单号（自动生成）' }, prefix,
      h('span', { class: 'small muted' }, '保存后自动生成，不能手改')),
    h('div', { class: 'hint' }, '正式单号：JY + 下单年份两位 + 苗圃代码 + 四位流水号'));
  const form = h('form', { class: 'card', novalidate: true },
    h('div', { class: 'grid2' }, idBox),
    h('h3', { class: 'mt8' }, '客户'),
    h('div', { class: 'grid2' },
      field('customerName', h('input', { type: 'text', class: 'full', autocomplete: 'off' }), '1～50 个字', true),
      field('customerPhone', h('input', { type: 'text', class: 'full', inputmode: 'tel', autocomplete: 'off', placeholder: '11 位手机号' }),
        '1 开头的 11 位手机号，可用于按电话查单', true)),
    h('h3', {}, '寄养'),
    h('div', { class: 'grid2' },
      field('nursery', h('input', { type: 'text', list: 'nurseries', placeholder: '苗圃代码，例如 QS', autocomplete: 'off' }), '苗圃代码，与已有单子的写法一致；就是单号里的苗圃代码'),
      field('orderedOn', dateInput(today), '单号的年份取下单日期的年份'),
      field('checkIn', dateInput(today), '进园当天不计养护日'),
      field('pickupDate', dateInput(''), `不能早于进园日，可以同一天；从这天起为“待取”，之后第 ${RULES.custodyNthDay} 个养护日起为“代管”`)),
    h('datalist', { id: 'nurseries' }, nurseries.map((n) => h('option', { value: n }))),
    h('h3', {}, '盆栽'),
    h('div', { class: 'small muted', 'aria-label': '大盆说明' }, '大盆按 ', ruleTag(RULES),
      `：盆径 ${RULES.largePotCm} 厘米及以上（含 ${RULES.largePotCm} 厘米整），日单价按 1.5 倍计。`,
      NEXT ? `2027年3月1日起改为 ${NEXT.largePotCm} 厘米及以上。` : ''),
    h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '盆栽', class: 'pots' },
      h('thead', {}, h('tr', {}, h('th', {}, '盆'), h('th', {}, '盆径（厘米）'), h('th', {}, '日单价（元）'), h('th', {}, '说明'), h('th', {}, h('span', { class: 'sr-only' }, '操作')))),
      tbody)),
    errBox.pots,
    h('button', { type: 'button', class: 'btn small mt8', onclick: () => addRow().querySelector('.dia').focus() }, '＋ 再加一盆'),
    h('div', { class: 'form-actions' }, h('a', { class: 'btn', href: '/orders' }, '取消'), h('button', { class: 'btn primary', type: 'submit' }, '保存')));
  addRow();
  const refreshPrefix = () => clear(prefix).append(...idPreview(inputs.nursery.value.trim(), inputs.orderedOn.value));
  inputs.nursery.addEventListener('input', refreshPrefix);
  inputs.orderedOn.addEventListener('input', refreshPrefix);
  inputs.orderedOn.addEventListener('change', refreshPrefix);
  refreshPrefix();

  append(app, [
    h('div', { class: 'small' }, h('a', { href: '/orders' }, '← 寄养单列表')),
    h('div', { class: 'page-head mt8' }, h('div', {}, h('h1', {}, '新建寄养单'),
      h('div', { class: 'muted' }, '单号不用填，保存时系统自动给号；保存后状态按日期自动判断'))),
    errors, form]);

  function showProblems(problems) {
    for (const el of Object.values(errBox)) el.textContent = '';
    for (const el of Object.values(inputs)) el.classList.remove('invalid');
    tbody.querySelectorAll('input').forEach((el) => el.classList.remove('invalid'));
    for (const p of problems) {
      const m = /^pots\[(\d+)\]$/.exec(p.field);
      const key = m || p.field === 'pots' ? 'pots' : p.field;
      if (errBox[key] && !errBox[key].textContent) errBox[key].textContent = p.message;
      if (inputs[key]) inputs[key].classList.add('invalid');
      if (m && tbody.rows[Number(m[1])]) tbody.rows[Number(m[1])].querySelectorAll('input').forEach((el) => el.classList.add('invalid'));
    }
    clear(errors);
    if (problems.length) {
      // 客户两项以“客户姓名：…”“客户电话：…”列出（LF-014）
      errors.appendChild(h('div', { class: 'alert err', role: 'alert' }, h('b', {}, '没有保存'), '，请修改以下问题：',
        h('ul', {}, problems.map((p) => h('li', {}, CUSTOMER_NAMES[p.field] ? `${CUSTOMER_NAMES[p.field]}：${p.message}` : p.message)))));
      window.scrollTo(0, 0);
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = (k) => inputs[k].value.trim();
    // 客户姓名、电话按输入原文提交，由服务端去掉空白、空格和短横线
    const body = {
      customerName: inputs.customerName.value, customerPhone: inputs.customerPhone.value,
      nursery: v('nursery'), orderedOn: v('orderedOn'), checkIn: v('checkIn'), pickupDate: v('pickupDate'),
      pots: [...tbody.rows].map((tr) => ({ diameterCm: tr.querySelector('.dia').value.trim(), dailyPrice: tr.querySelector('.price').value.trim() })),
    };
    // 先在页面上按现有登记规则检查一遍（只为提示）；保存时以服务端校验为准
    const local = [];
    const nameErr = checkName(body.customerName);
    if (nameErr) local.push({ field: 'customerName', message: nameErr });
    const phoneErr = checkPhone(body.customerPhone);
    if (phoneErr) local.push({ field: 'customerPhone', message: phoneErr });
    local.push(...Object.keys(NAMES).filter((k) => !body[k]).map((k) => ({ field: k, message: `请填写${NAMES[k]}` })));
    if (body.checkIn && body.pickupDate && body.pickupDate < body.checkIn) local.push({ field: 'pickupDate', message: '约定取回日不能早于进园日' });
    if (!body.pots.length) local.push({ field: 'pots', message: '至少要有一盆' });
    body.pots.forEach((p, i) => {
      if (!(Number(p.diameterCm) > 0) || !(Number(p.dailyPrice) > 0)) local.push({ field: `pots[${i}]`, message: `第 ${i + 1} 盆：每盆要有大于 0 的盆径和日单价` });
    });
    if (local.length) { showProblems(local); return; }
    const submit = form.querySelector('button[type=submit]');
    submit.disabled = true;
    const r = await api('POST', '/api/orders', body);
    submit.disabled = false;
    if (r.ok) {
      setFlash(`寄养单已保存，系统给的单号是 ${r.data.id}，状态为“${r.data.statusLabel}”。`, { highlight: r.data.id, newId: r.data.id, statusLabel: r.data.statusLabel });
      location.assign('/orders');
      return;
    }
    showProblems(r.error.problems || [{ field: 'form', message: r.error.message }]);
  });
})();
