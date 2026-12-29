// 最小的 xlsx 写出（004 编码计划 7.3、T-3）：一个工作表，文字格一律写成内联文字（t="inlineStr"），不写公式元素，
// 所以以 = + - @ 开头的文字在 Excel 中显示为文字本身（FR-027），日期文字也不会被改成本地日期格式（FR-024）。
// 6 个部件用 node:zlib 的 deflateRaw 压缩后打成 zip（不使用 ZIP64）。工作表按 1000 行一段拼接，每段之间让出事件循环。

import { deflateRaw as deflateRawCb } from 'node:zlib';
import { promisify } from 'node:util';
import { setImmediate as yieldLoop } from 'node:timers/promises';

const deflateRaw = promisify(deflateRawCb);
const CHUNK_ROWS = 1000;
const ZIP32_MAX = 0xffffffff;

/* ---------- XML ---------- */

// XML 1.0 不允许的字符（控制字符、不成对的代理项、U+FFFE/U+FFFF）去掉（T-4），再转义
const XML_INVALID = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
const XML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

export function xmlText(value) {
  return String(value).replace(XML_INVALID, '').replace(/[&<>"]/g, (c) => XML_ESCAPES[c]);
}

// 0 → A，25 → Z，26 → AA
function columnName(index) {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    name = String.fromCharCode(65 + r) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

// 数字格 { num: "十进制文字", fmt?: "oneDecimal" | "signed" }（005 编码计划 6.5）：值原样写进 <v>，不经过浮点
const NUM_TEXT = /^-?\d+(\.\d+)?$/;
export const NUM_STYLES = { oneDecimal: 2, signedFraction: 3, signedInteger: 4 };

function numStyle(num, fmt) {
  if (!fmt) return 0;
  if (fmt === 'oneDecimal') return NUM_STYLES.oneDecimal;
  if (fmt === 'signed') {
    // 去掉末尾的 0 后是否还有小数部分：有则带正负号的小数，没有则带正负号的整数（+1 而不是 +1.）
    const frac = num.split('.')[1]?.replace(/0+$/, '') ?? '';
    return frac ? NUM_STYLES.signedFraction : NUM_STYLES.signedInteger;
  }
  throw new Error('XLSX_UNKNOWN_NUMBER_FORMAT');
}

const isNumCell = (v) => v !== null && typeof v === 'object' && 'num' in v;

function cell(value, ref, style) {
  if (value === null || value === undefined || value === '') return '';
  if (isNumCell(value)) {
    if (typeof value.num !== 'string' || !NUM_TEXT.test(value.num)) throw new Error('XLSX_INVALID_NUMBER');
    const ns = numStyle(value.num, value.fmt);
    return `<c r="${ref}"${ns ? ` s="${ns}"` : ''}><v>${value.num}</v></c>`;
  }
  const s = style ? ` s="${style}"` : '';
  if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"${s}><v>${value}</v></c>`;
  const text = xmlText(value);
  // 首尾空白要保留时加 xml:space
  const space = /^\s|\s$/.test(text) ? ' xml:space="preserve"' : '';
  return `<c r="${ref}"${s} t="inlineStr"><is><t${space}>${text}</t></is></c>`;
}

function rowXml(values, rowNumber, style) {
  return `<row r="${rowNumber}">${values.map((v, i) => cell(v, `${columnName(i)}${rowNumber}`, style)).join('')}</row>`;
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

function contentTypes() {
  return `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
    + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + '</Types>';
}

function rootRels() {
  return `${XML_HEAD}<Relationships xmlns="${NS_PKG_REL}">`
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
    + '</Relationships>';
}

function workbook(sheetName) {
  return `${XML_HEAD}<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">`
    + `<sheets><sheet name="${xmlText(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
}

function workbookRels() {
  return `${XML_HEAD}<Relationships xmlns="${NS_PKG_REL}">`
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
    + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    + '</Relationships>';
}

// 三种自定义数字格式（只在文件里有带格式的数字格时写入，005 编码计划 6.5、T-15）
const NUM_FMTS = '<numFmts count="3"><numFmt numFmtId="164" formatCode="0.0"/>'
  + '<numFmt numFmtId="165" formatCode="+0.##########;-0.##########;0"/><numFmt numFmtId="166" formatCode="+0;-0;0"/></numFmts>';
const NUM_XFS = '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>';

// 最小样式表：默认字体与一个加粗的表头样式（s="1"）；withNumFmts 时另有 s="2"～"4" 三种数字格式
function styles(withNumFmts = false) {
  return `${XML_HEAD}<styleSheet xmlns="${NS_MAIN}">`
    + (withNumFmts ? NUM_FMTS : '')
    + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
    + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
    + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${withNumFmts ? 5 : 2}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`
    + `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>${withNumFmts ? NUM_XFS : ''}</cellXfs>`
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
    + '</styleSheet>';
}

// preamble：写在表头之前的行；表头在 preamble.length + 1 行，冻结到表头为止（005 编码计划 6.5）
async function sheet(header, rows, widths, preamble = []) {
  const headerRow = preamble.length + 1;
  const parts = [`${XML_HEAD}<worksheet xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">`
    + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    + '<sheetFormatPr defaultRowHeight="15"/>'
    + `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${preamble.map((r, i) => rowXml(r, i + 1, 0)).join('')}${rowXml(header, headerRow, 1)}`];
  for (let start = 0; start < rows.length; start += CHUNK_ROWS) {
    if (start > 0) await yieldLoop();
    const end = Math.min(start + CHUNK_ROWS, rows.length);
    let chunk = '';
    for (let i = start; i < end; i += 1) chunk += rowXml(rows[i], i + headerRow + 1, 0);
    parts.push(chunk);
  }
  parts.push('</sheetData></worksheet>');
  return parts.join('');
}

// 列宽：按表头与前 200 行的显示宽度估算（中文按 2 个字符宽），8～40
function columnWidths(header, rows) {
  const width = (v) => [...String(isNumCell(v) ? v.num : (v ?? ''))].reduce((n, ch) => n + (ch.codePointAt(0) > 0x2e80 ? 2 : 1), 0);
  return header.map((h, i) => {
    let w = width(h);
    for (const r of rows.slice(0, 200)) w = Math.max(w, width(r[i]));
    return Math.min(40, Math.max(8, w + 2));
  });
}

/* ---------- zip ---------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// 固定的修改时间 1980-01-01 00:00（DOS 格式）
const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1;

async function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    if (data.length > ZIP32_MAX) throw new Error('XLSX_PART_TOO_LARGE');
    const nameBuf = Buffer.from(name, 'utf8');
    const compressed = await deflateRaw(data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // 文件名为 UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, compressed);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + compressed.length;
    if (offset > ZIP32_MAX) throw new Error('XLSX_TOO_LARGE');
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, ...centrals, end]);
}

/* ---------- 入口 ---------- */

// rows：二维数组，格的值为文字、有限数字、数字格 { num, fmt? } 或 null（空格）→ Promise<Buffer>。
// preamble：表头之前的行（可省略）；widths：列宽（可省略，缺省按内容估算）
export async function writeXlsx({ sheetName, header, rows, preamble = [], widths }) {
  const sheetXml = await sheet(header, rows, widths ?? columnWidths(header, rows), preamble);
  const withNumFmts = [...preamble, ...rows].some((r) => r.some((v) => isNumCell(v) && v.fmt));
  const parts = [
    ['[Content_Types].xml', contentTypes()],
    ['_rels/.rels', rootRels()],
    ['xl/workbook.xml', workbook(sheetName)],
    ['xl/_rels/workbook.xml.rels', workbookRels()],
    ['xl/styles.xml', styles(withNumFmts)],
    ['xl/worksheets/sheet1.xml', sheetXml],
  ];
  return zip(parts.map(([name, text]) => ({ name, data: Buffer.from(text, 'utf8') })));
}
