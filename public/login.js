'use strict';
// 登录页（FR-001～FR-003、LF-001）

(function () {
  const params = new URLSearchParams(location.search);
  const msg = document.getElementById('msg');
  const form = document.getElementById('login');
  const user = document.getElementById('u');
  const pass = document.getElementById('p');
  const submit = document.getElementById('submit');

  // 只接受站内路径：以单个 / 开头，第二个字符不是 / 或 \（编码计划第四节）
  function safeNext(v) {
    if (typeof v !== 'string' || !v.startsWith('/') || v[1] === '/' || v[1] === '\\') return '/orders';
    return v;
  }
  function show(kind, text) {
    clear(msg).appendChild(h('div', { class: `alert ${kind}`, role: 'alert' }, text));
  }

  if (params.get('reason') === 'expired') show('info', '登录已过期，请重新登录。');
  else if (params.has('next')) show('info', '请先登录，登录后回到刚才的页面。');
  user.focus();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const login = user.value.trim();
    const password = pass.value;
    if (!login || !password) {
      show('err', '请输入账号和密码。');
      (login ? pass : user).focus();
      return;
    }
    clear(msg);
    submit.disabled = true;
    const r = await api('POST', '/api/session', { login, password });
    submit.disabled = false;
    if (r.ok) {
      location.assign(safeNext(params.get('next')));
      return;
    }
    if (r.status === 401) {
      show('err', '账号或密码不对，请重新输入。');
      pass.value = '';
      pass.focus();
    } else {
      show('err', r.error.message);
    }
  });
})();
