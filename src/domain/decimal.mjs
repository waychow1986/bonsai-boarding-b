// 精确十进制：{ v: BigInt, s: 小数位数 }，表示 v / 10^s。金额全程不用浮点（编码计划 D-4）。

const PLAIN = /^(\d+)(?:\.(\d+))?$/;

export function parseDecimal(text) {
  const m = PLAIN.exec(String(text));
  if (!m) throw new Error('不是普通十进制数');
  const frac = m[2] ?? '';
  return normalize({ v: BigInt(m[1] + frac), s: frac.length });
}

export function fromInt(n) {
  return { v: BigInt(n), s: 0 };
}

function pow10(n) {
  return 10n ** BigInt(n);
}

function align(a, b) {
  const s = Math.max(a.s, b.s);
  return [a.v * pow10(s - a.s), b.v * pow10(s - b.s), s];
}

export function normalize(a) {
  let { v, s } = a;
  while (s > 0 && v % 10n === 0n) {
    v /= 10n;
    s -= 1;
  }
  return { v, s };
}

export function add(a, b) {
  const [x, y, s] = align(a, b);
  return normalize({ v: x + y, s });
}

export function sum(list) {
  return list.reduce((acc, x) => add(acc, x), fromInt(0));
}

export function mul(a, b) {
  return normalize({ v: a.v * b.v, s: a.s + b.s });
}

export function mulInt(a, n) {
  return normalize({ v: a.v * BigInt(n), s: a.s });
}

export function compare(a, b) {
  const [x, y] = align(a, b);
  return x === y ? 0 : x < y ? -1 : 1;
}

export const ONE = fromInt(1);
export const ONE_AND_HALF = parseDecimal('1.5');
export const TWO = fromInt(2);

// 去掉末尾 0 的十进制文字：67.5、45、12.45、18.675
export function format(a) {
  const { v, s } = normalize(a);
  const neg = v < 0n;
  const digits = (neg ? -v : v).toString().padStart(s + 1, '0');
  const text = s === 0 ? digits : `${digits.slice(0, -s)}.${digits.slice(-s)}`;
  return neg ? `-${text}` : text;
}

// 四舍五入到角（分位 ≥ 5 进一角），返回小数位为 1 的值；只用于非负金额
export function roundToJiao(a) {
  if (a.s <= 1) return { v: a.v * pow10(1 - a.s), s: 1 };
  const div = pow10(a.s - 1);
  let q = a.v / div;
  const r = a.v % div;
  if (r * 2n >= div) q += 1n;
  return { v: q, s: 1 };
}

// 固定一位小数：27.0
export function formatJiao(a) {
  const r = roundToJiao(a);
  const digits = r.v.toString().padStart(2, '0');
  return `${digits.slice(0, -1)}.${digits.slice(-1)}`;
}

// 有限的 JSON 数字 → 普通十进制文字（按 String(n) 的位数精确展开，1e-7 → "0.0000001"）
export function toPlainDecimal(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error('不是有限数字');
  const text = String(n);
  const neg = text.startsWith('-');
  const body = neg ? text.slice(1) : text;
  const [mant, expText] = body.split('e');
  const exp = expText ? Number(expText) : 0;
  const [intPart, fracPart = ''] = mant.split('.');
  let digits = intPart + fracPart;
  let point = intPart.length + exp; // 小数点在 digits 中的位置
  if (point <= 0) {
    digits = '0'.repeat(1 - point) + digits;
    point = 1;
  } else if (point > digits.length) {
    digits = digits + '0'.repeat(point - digits.length);
  }
  let whole = digits.slice(0, point).replace(/^0+(?=\d)/, '');
  let frac = digits.slice(point).replace(/0+$/, '');
  if (whole === '') whole = '0';
  const out = frac ? `${whole}.${frac}` : whole;
  return neg && out !== '0' ? `-${out}` : out;
}

// a − b，结果可以为负（005 对账单的“取整”一项）
export function sub(a, b) {
  return add(a, { v: -b.v, s: b.s });
}

// 十进制文字（可带负号）→ 值
export function parseSigned(text) {
  const t = String(text);
  if (t.startsWith('-')) {
    const p = parseDecimal(t.slice(1));
    return { v: -p.v, s: p.s };
  }
  return parseDecimal(t);
}
