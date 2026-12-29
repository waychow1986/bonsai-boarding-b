// xlsx 写出的扩展（005 编码计划 6.5、10.1）：表头前的行、数字格式、冻结；守护现有寄养单清单导出不变
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { writeXlsx } from '../../src/server/xlsx.mjs';
import { readSheet, readZip } from '../support/xlsx-read.mjs';
import { SAMPLE } from './fixtures/orders-export-sample.mjs';

const BASELINE = JSON.parse(readFileSync(new URL('./fixtures/orders-export-parts.json', import.meta.url), 'utf8'));

test('005 E-4 现有寄养单清单导出：解压后各部件的名称、顺序与内容与改动前逐字节相同，CRC 正确', async () => {
  const parts = readZip(await writeXlsx(SAMPLE));
  assert.deepEqual([...parts.keys()], BASELINE.map((p) => p.name));
  for (const { name, text } of BASELINE) {
    const part = parts.get(name);
    assert.ok(Buffer.from(text, 'utf8').equals(part.data), name);
    assert.equal(part.crcOk, true, name);
  }
  const styles = parts.get('xl/styles.xml').data.toString('utf8');
  assert.equal(styles.includes('numFmts'), false);
  assert.match(styles, /<cellXfs count="2">/);
});

const sheetXml = (buf) => readZip(buf).get('xl/worksheets/sheet1.xml').data.toString('utf8');
const stylesXml = (buf) => readZip(buf).get('xl/styles.xml').data.toString('utf8');

test('005 AC9 preamble 在表头前，表头加粗、冻结在表头行', async () => {
  const buf = await writeXlsx({
    sheetName: '对账单', preamble: [['苗圃', 'QS'], ['月份（按出园日）', '2026年12月'], ['生成时间', '2026-12-29 10:00']],
    header: ['单号', '应收'], rows: [['JY26QS0001', { num: '12.0', fmt: 'oneDecimal' }]],
  });
  const xml = sheetXml(buf);
  assert.match(xml, /<pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"\/>/);
  assert.match(xml, /<row r="4"><c r="A4" s="1" t="inlineStr"><is><t>单号<\/t><\/is><\/c>/);
  assert.match(xml, /<row r="1"><c r="A1" t="inlineStr"><is><t>苗圃<\/t>/);
  const { rows } = readSheet(buf);
  assert.equal(rows[4][0].text, 'JY26QS0001');
});

test('005 AC9 数字格：样式表有 164、165、166 三种格式，cellXfs 0、1 不变；按十进制文字选样式', async () => {
  const signed = ['0.025', '-0.04', '0.1', '1', '-1', '1.0', '-2.00', '0', '0.000'];
  const buf = await writeXlsx({
    sheetName: '对账单', header: ['应收', '取整', '普通'],
    rows: [[{ num: '12.4', fmt: 'oneDecimal' }, { num: '0.025', fmt: 'signed' }, { num: '12.375' }],
      ...signed.map((n) => [null, { num: n, fmt: 'signed' }, null])],
  });
  const styles = stylesXml(buf);
  assert.match(styles, /<numFmts count="3"><numFmt numFmtId="164" formatCode="0.0"\/><numFmt numFmtId="165" formatCode="\+0.##########;-0.##########;0"\/><numFmt numFmtId="166" formatCode="\+0;-0;0"\/><\/numFmts>/);
  assert.match(styles, /<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"\/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"\/><xf numFmtId="164"[^>]*\/><xf numFmtId="165"[^>]*\/><xf numFmtId="166"[^>]*\/><\/cellXfs>/);
  const xml = sheetXml(buf);
  assert.match(xml, /<c r="A2" s="2"><v>12.4<\/v><\/c>/);
  assert.match(xml, /<c r="C2"><v>12.375<\/v><\/c>/);
  const expect = { '0.025': 3, '-0.04': 3, '0.1': 3, 1: 4, '-1': 4, '1.0': 4, '-2.00': 4, 0: 4, '0.000': 4 };
  signed.forEach((n, i) => {
    const ref = `B${i + 3}`;
    assert.match(xml, new RegExp(`<c r="${ref}" s="${expect[n]}"><v>${n.replace('.', '\\.')}</v></c>`), n);
  });
});

test('005 AC9 不是十进制文字的数字格抛错，不写出坏文件', async () => {
  for (const num of ['1e3', '12.', '.5', 'abc', '1,0', ' 1', 12]) {
    await assert.rejects(() => writeXlsx({ sheetName: 'x', header: ['a'], rows: [[{ num }]] }), /XLSX_INVALID_NUMBER/, String(num));
  }
});
