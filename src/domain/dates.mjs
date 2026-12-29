// 日期工具：日期一律是 YYYY-MM-DD 字符串（苗圃所在地的日历日），计算时换成“日序号”（1970-01-01 起的天数）。

const DAY_MS = 86_400_000;
const SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isCalendarDate(s) {
  if (typeof s !== 'string') return false;
  const m = SHAPE.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

export function toDayNumber(s) {
  const m = SHAPE.exec(s);
  if (!m) throw new Error(`不是日期：${s}`);
  const t = new Date(0);
  t.setUTCFullYear(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Math.round(t.getTime() / DAY_MS);
}

export function fromDayNumber(n) {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(s, n) {
  return fromDayNumber(toDayNumber(s) + n);
}

// b − a 的天数
export function daysBetween(a, b) {
  return toDayNumber(b) - toDayNumber(a);
}

// 某一时刻在指定时区的日历日
export function todayIn(timeZone, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

const FULL = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
const MONTH_DAY = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', month: 'long', day: 'numeric' });

// “2027年1月17日”
export function formatFull(s) {
  return FULL.format(new Date(toDayNumber(s) * DAY_MS));
}

// “12月10日”
export function formatMonthDay(s) {
  return MONTH_DAY.format(new Date(toDayNumber(s) * DAY_MS));
}

// 日期范围：“2027年3月3日至3月6日”；跨年时两头都写年份
export function formatRange(a, b) {
  if (a === b) return formatFull(a);
  return a.slice(0, 4) === b.slice(0, 4) ? `${formatFull(a)}至${formatMonthDay(b)}` : `${formatFull(a)}至${formatFull(b)}`;
}
