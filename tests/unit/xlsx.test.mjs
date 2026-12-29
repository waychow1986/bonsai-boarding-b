// 004 xlsx 写出（编码计划 10.1）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeXlsx, xmlText } from '../../src/server/xlsx.mjs';
import { readSheet, sheetText } from '../support/xlsx-read.mjs';

const HEADER = ['单号', '客户姓名', '客户电话', '苗圃', '进园日', '约定取回日', '盆数'];

test('004 AC7 六个部件齐全、内容类型声明正确、每项 CRC 正确；表头 7 列逐字相同；中文原样读回', async () => {
  const buf = await writeXlsx({ sheetName: '寄养单', header: HEADER, rows: [['JY26QS0001', '张丽华', '138****5678', 'QS', '2027-01-08', '2027-02-08', 2]] });
  const { parts, rows } = readSheet(buf);
  assert.deepEqual([...parts.keys()].sort(), [
    '[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml',
  ]);
  for (const [name, p] of parts) assert.equal(p.crcOk, true, name);
  const ct = parts.get('[Content_Types].xml').data.toString('utf8');
  assert.match(ct, /PartName="\/xl\/workbook.xml" ContentType="application\/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main\+xml"/);
  assert.match(ct, /PartName="\/xl\/worksheets\/sheet1.xml"/);
  assert.match(parts.get('xl/workbook.xml').data.toString('utf8'), /<sheet name="寄养单"/);
  assert.deepEqual(rows[0].map((c) => c.text), HEADER);
  assert.deepEqual(sheetText(buf)[1], ['JY26QS0001', '张丽华', '138****5678', 'QS', '2027-01-08', '2027-02-08', '2']);
  // 文件里的文字是 UTF-8
  assert.match(parts.get('xl/worksheets/sheet1.xml').data.toString('utf8'), /^<\?xml version="1.0" encoding="UTF-8"/);
});

test('004 AC-114 文字格为内联文字、没有公式元素；=1+1、+1、-1、@x 原样读回为文字；盆数为数字格；日期为文字', async () => {
  const buf = await writeXlsx({
    sheetName: '寄养单', header: HEADER,
    rows: [['A1', '=1+1', null, 'QS', '2027-01-08', '2027-02-08', 3], ['A2', '+1', null, 'QS', '2027-01-08', '2027-02-08', 1],
      ['A3', '-1', null, 'QS', '2027-01-08', '2027-02-08', 1], ['A4', '@x', null, 'QS', '2027-01-08', '2027-02-08', 1]],
  });
  const { rows, sheetXml } = readSheet(buf);
  assert.equal(/<f[ >]/.test(sheetXml), false);
  assert.deepEqual(rows.slice(1).map((r) => r[1].text), ['=1+1', '+1', '-1', '@x']);
  for (const r of rows.slice(1)) {
    assert.equal(r[1].type, 'inlineStr');
    assert.equal(r[4].type, 'inlineStr');
    assert.equal(r[6].type, 'n');
    assert.equal(r[1].hasFormula, false);
  }
  assert.equal(rows[1][6].text, '3');
});

test('004 AC15 空格（null）没有值，其他列照常', async () => {
  const buf = await writeXlsx({ sheetName: '寄养单', header: HEADER, rows: [['OLD-1', null, null, 'QS', '2026-11-01', '2026-11-20', 1]] });
  const { rows } = readSheet(buf);
  assert.equal(rows[1][1], undefined);
  assert.equal(rows[1][2], undefined);
  assert.deepEqual(sheetText(buf)[1], ['OLD-1', '', '', 'QS', '2026-11-01', '2026-11-20', '1']);
});

test('004 T-4 控制字符与不成对的代理项被去掉；<&>" 转义后读回原字；首尾空白保留', async () => {
  assert.equal(xmlText('a\u0000b\u0007c\u001Fd\uD800e\uDC00f😀'), 'abcdef😀');
  assert.equal(xmlText('<&>"'), '&lt;&amp;&gt;&quot;');
  const buf = await writeXlsx({ sheetName: '寄养单', header: HEADER, rows: [['X', 'a\u0001<b>&"c"', ' 前后空白 ', 'QS', '2027-01-08', '2027-02-08', 1]] });
  const r = sheetText(buf)[1];
  assert.equal(r[1], 'a<b>&"c"');
  assert.equal(r[2], ' 前后空白 ');
});

test('004 AC10 5000 行与 1000 行分段边界：行号连续、行数正确', async () => {
  const rows = Array.from({ length: 5000 }, (_, i) => [`ID${i}`, `客户${i}`, '138****5678', 'QS', '2027-01-08', '2027-02-08', (i % 5) + 1]);
  const buf = await writeXlsx({ sheetName: '寄养单', header: HEADER, rows });
  const t = sheetText(buf);
  assert.equal(t.length, 5001);
  assert.deepEqual([t[1][0], t[1000][0], t[1001][0], t[5000][0]], ['ID0', 'ID999', 'ID1000', 'ID4999']);
});
