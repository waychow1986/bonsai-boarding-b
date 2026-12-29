// 月度对账单的查看与导出（005 编码计划第 6 节）。守卫在路由层、先于查询参数检查（app.mjs）；
// 苗圃是否存在、月份是否在可选范围内在这里对照数据判断。页面与导出用同一个 buildStatement 结果（FR-032）。

import { readFileSync } from 'node:fs';
import { formatYearMonth, isYearMonth, monthOf, monthStart, nextMonth, prevMonth } from '../domain/dates.mjs';
import { buildStatement, gapCandidates, gapText, groupTitle, legacyTitle, rowNoteLines } from '../domain/statement.mjs';
import { currentStatus, STATUS_LABELS } from '../domain/status.mjs';
import { withSnapshot } from './db.mjs';
import { HttpError, invalidQuery } from './http.mjs';
import * as repo from './repo.mjs';
import { xmlText, writeXlsx } from './xlsx.mjs';

/* ---------- 守卫（6.1） ---------- */

const DENIED = {
  role: { message: '只有财务和主管能查看对账单', desc: '对账单由财务和主管查看，前台账号没有这个入口。' },
  no_nursery: { message: '你的账号还没有设置所属苗圃，暂时看不到对账单', desc: '请联系管理员在账号配置里为你设置所属苗圃。' },
  other_nursery: { message: null, desc: '其他苗圃的单子和金额不显示。' },
};

const ownMessage = (p) => `你只能查看所属苗圃 ${p} 的对账单`;

// 按当前账号与地址里原始的 nursery 取值判断；放行时返回 null
export function statementGuard(account, searchParams) {
  if (account.role === 'finance') return null;
  if (account.role !== 'supervisor') return new HttpError(403, 'STATEMENT_FORBIDDEN', DENIED.role.message, { reason: 'role' });
  const own = account.nursery;
  if (!own) return new HttpError(403, 'STATEMENT_FORBIDDEN', DENIED.no_nursery.message, { reason: 'no_nursery' });
  if (searchParams.getAll('nursery').some((v) => v !== own)) {
    return new HttpError(403, 'STATEMENT_FORBIDDEN', ownMessage(own), { reason: 'other_nursery', ownNursery: own });
  }
  return null;
}

const DENIED_TEMPLATE = readFileSync(new URL('../../public/statement-denied.html', import.meta.url), 'utf8');

// 浏览器直接打开导出地址被拒时的页面（文字一律转义，页面不含脚本，T-8）
export function statementDeniedHtml(err) {
  const { reason, ownNursery } = err.extra;
  const values = reason === 'other_nursery'
    ? {
      title: ownMessage(ownNursery), desc: DENIED.other_nursery.desc, href: `/statements?nursery=${encodeURIComponent(ownNursery)}`,
      link: `查看 ${ownNursery} 的对账单`, btnClass: ' primary',
    }
    : { title: DENIED[reason].message, desc: DENIED[reason].desc, href: '/orders', link: '← 返回寄养单列表', btnClass: '' };
  return DENIED_TEMPLATE.replace(/\{\{(\w+)\}\}/g, (_, k) => xmlText(values[k] ?? ''));
}

/* ---------- 查询参数（6.2） ---------- */

export const STATEMENT_QUERY = [
  { name: 'nursery', parse: (v) => (v === '' ? { reason: '不能为空' } : { value: v }), missing: () => ({ value: null }) },
  {
    name: 'month',
    parse: (v) => {
      if (v === '') return { reason: '不能为空' };
      return isYearMonth(v) ? { value: v } : { reason: '必须是 YYYY-MM 格式的年月' };
    },
    missing: () => ({ value: null }),
  },
];

// 生成时刻：苗圃所在地的 ISO 8601（带时区偏移）与 “YYYY-MM-DD HH:mm”
function localTime(now, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    timeZoneName: 'longOffset',
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const offsetRaw = get('timeZoneName').replace('GMT', '');
  const offset = offsetRaw === '' ? '+00:00' : offsetRaw;
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  return { iso: `${date}T${get('hour')}:${get('minute')}:${get('second')}${offset}`, text: `${date} ${get('hour')}:${get('minute')}` };
}

// 断号候选号的事实 → Map(单号 → fact)（第 4.2 节分类所需）
async function gapFacts(db, ids, today) {
  const { orders, moved, after } = await repo.findGapOrders(db, ids);
  const facts = new Map();
  for (const id of ids) facts.set(id, { order: null, moved: moved.get(id) ?? null });
  for (const o of orders) {
    const status = currentStatus(o, today);
    facts.get(o.id).order = {
      id: o.id,
      voidedOn: o.voidedOn,
      voidedByName: o.voidedByName,
      renewedFrom: o.renewedFrom,
      checkedOutOn: o.checkedOutOn,
      renewedTo: o.renewedTo,
      status,
      statusLabel: STATUS_LABELS[status],
      after: after.get(o.id) ?? [],
    };
  }
  return facts;
}

// 条件的缺省与范围，然后在同一个只读快照里生成（6.2、6.3）
async function loadStatement(ctx) {
  const account = ctx.account;
  const thisMonth = monthOf(ctx.today);
  return withSnapshot(ctx.pool, async (db) => {
    const all = await repo.listNurseries(db);
    const supervisor = account.role === 'supervisor';
    const choicesNurseries = supervisor ? [account.nursery] : all;
    let nursery = ctx.query.nursery;
    if (nursery === null) nursery = supervisor ? account.nursery : (all[0] ?? null);
    else if (!supervisor && !all.includes(nursery)) throw invalidQuery('nursery', '不是系统里已有的苗圃代码');
    const earliest = await repo.earliestCheckoutDate(db);
    let from = earliest ? monthOf(earliest) : thisMonth;
    if (from > thisMonth) from = thisMonth;
    const fallback = prevMonth(thisMonth) >= from ? prevMonth(thisMonth) : thisMonth;
    const month = ctx.query.month ?? fallback;
    if (month < from || month > thisMonth) {
      throw invalidQuery('month', `不在可选范围内（${formatYearMonth(from)} 至 ${formatYearMonth(thisMonth)}）`);
    }
    let built = buildStatement({ month, rows: [] });
    if (nursery !== null) {
      const rows = await repo.findSettledInMonth(db, nursery, monthStart(month), monthStart(nextMonth(month)));
      const jointMembers = await repo.findJointMembers(db, [...new Set(rows.map((r) => r.jointId).filter(Boolean))]);
      const candidates = gapCandidates(rows);
      built = buildStatement({ month, rows, jointMembers, gapFacts: await gapFacts(db, candidates, ctx.today) });
    }
    const time = localTime(ctx.now, ctx.timeZone);
    return {
      nursery,
      month,
      currentMonth: month === thisMonth,
      generatedAt: time.iso,
      generatedOn: ctx.today,
      generatedText: time.text,
      choices: { nurseries: choicesNurseries, nurseryFixed: supervisor, months: { from, to: thisMonth } },
      ...built,
    };
  });
}

export async function getStatementHandler(ctx) {
  const { generatedText: _, ...body } = await loadStatement(ctx);
  return { status: 200, body };
}

/* ---------- 导出（6.4） ---------- */

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const EXPORT_HEADER = ['单号', '出园日', '一起结账', '普通养护费', '大盆多出', '代管和待处置加价', '保底补足', '取整', '应收', '参展暂停扣掉的天数', '断号', '说明'];
const EXPORT_WIDTHS = [14, 12, 12, 12, 10, 16, 10, 10, 10, 18, 11, 60];

const money = (num) => ({ num });
const signed = (num) => ({ num, fmt: 'signed' });
const oneDecimal = (num) => ({ num, fmt: 'oneDecimal' });

export function statementSheetRows(st) {
  const rows = [];
  for (const g of st.groups) {
    rows.push([g.kind === 'legacy' ? legacyTitle(g) : groupTitle(g)]);
    for (const it of g.items) {
      if (it.type === 'row') {
        const note = rowNoteLines(it).join('；');
        rows.push([
          it.id, it.checkOutDate, it.jointId, money(it.care), money(it.large), money(it.surcharge), money(it.minimum), signed(it.rounding),
          oneDecimal(it.total), it.pausedDays, null, note || null,
        ]);
      } else {
        rows.push([it.id, null, null, null, null, null, null, null, null, null, it.kind === 'voided' ? '断号·作废' : '断号', gapText(it)]);
      }
    }
  }
  const t = st.totals;
  rows.push([
    `合计（${st.summary.count} 张）`, null, null, money(t.care), money(t.large), money(t.surcharge), money(t.minimum), signed(t.rounding),
    oneDecimal(t.total), t.pausedDays, null, null,
  ]);
  return rows;
}

export async function exportStatementHandler(ctx) {
  const st = await loadStatement(ctx);
  const nursery = st.nursery ?? '';
  const raw = await writeXlsx({
    sheetName: '对账单',
    preamble: [['苗圃', nursery], ['月份（按出园日）', formatYearMonth(st.month)], ['生成时间', st.generatedText]],
    header: EXPORT_HEADER,
    rows: statementSheetRows(st),
    widths: EXPORT_WIDTHS,
  });
  const [y, m] = st.month.split('-');
  const name = `对账单-${nursery}-${y}年${Number(m)}月.xlsx`;
  return {
    status: 200,
    raw,
    headers: {
      'Content-Type': XLSX_TYPE,
      'Content-Disposition': `attachment; filename="statement-${y}-${m}.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Content-Length': String(raw.length),
    },
  };
}
