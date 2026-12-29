// 测试用的 xlsx 读取（004 编码计划 9.6）：只用 node:zlib 解 zip，取出各部件与工作表各格的类型和文字。
// 单元、集成、端到端用例共用。只认本项目写出的最小结构（内联文字、数字格）。

import { inflateRawSync } from 'node:zlib';
import { crc32 } from '../../src/server/xlsx.mjs';

// → Map(部件名 → { data: Buffer, crc, crcOk })
export function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是 zip 文件：找不到目录结束记录');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const parts = new Map();
  for (let n = 0; n < count; n += 1) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('中央目录记录损坏');
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error('本地文件头损坏');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + csize);
    const data = method === 8 ? inflateRawSync(raw) : Buffer.from(raw);
    parts.set(name, { data, crc, crcOk: crc32(data) === crc });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return parts;
}

const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// 列名 → 序号（A → 0）
function colIndex(ref) {
  const letters = ref.match(/^[A-Z]+/)[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// → { sheetXml, rows: [[{ type: 'inlineStr' | 'n', text, hasFormula } | null]] }（rows[0] 为表头）
export function readSheet(buf) {
  const parts = readZip(buf);
  const sheet = parts.get('xl/worksheets/sheet1.xml');
  if (!sheet) throw new Error('没有 xl/worksheets/sheet1.xml');
  const xml = sheet.data.toString('utf8');
  const rows = [];
  for (const m of xml.matchAll(/<row r="(\d+)"[^>]*>(.*?)<\/row>|<row r="(\d+)"[^>]*\/>/gs)) {
    const r = Number(m[1] ?? m[3]) - 1;
    const cells = [];
    for (const c of (m[2] ?? '').matchAll(/<c r="([A-Z]+\d+)"([^>]*)>(.*?)<\/c>/gs)) {
      const attrs = c[2];
      const inner = c[3];
      const t = (attrs.match(/ t="([^"]+)"/) || [])[1] ?? 'n';
      let text;
      if (t === 'inlineStr') text = unescape((inner.match(/<t(?: [^>]*)?>(.*?)<\/t>/s) || [])[1] ?? '');
      else text = unescape((inner.match(/<v>(.*?)<\/v>/s) || [])[1] ?? '');
      cells[colIndex(c[1])] = { type: t, text, hasFormula: /<f[ >]/.test(inner) };
    }
    rows[r] = cells;
  }
  return { parts, sheetXml: xml, rows };
}

// 每行各格的文字（空格为 ''），便于比较；cols 为列数
export function sheetText(buf, cols = 7) {
  return readSheet(buf).rows.map((cells) => Array.from({ length: cols }, (_, i) => (cells && cells[i] ? cells[i].text : '')));
}
