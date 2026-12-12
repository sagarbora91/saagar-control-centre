import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const X = require('./service-xlsx-core.js');
const R = require('./service-recon-core.js');
const JSZip = require('../www/jszip.min.js');

const WB = (extra, sheets) => '<?xml version="1.0"?><workbook xmlns="x" xmlns:r="r">' + (extra || '') + '<sheets>' + (sheets || '<sheet name="Stock" sheetId="1" r:id="rId1"/>') + '</sheets></workbook>';
const RELS = '<Relationships><Relationship Id="rId1" Type="t" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="t" Target="worksheets/sheet2.xml"/></Relationships>';
const SS = '<sst><si><t>code</t></si><si><t>item</t></si><si><t>qty</t></si><si><t>rate</t></si><si><t>P-1</t></si><si><t>Strap &amp; buckle</t></si><si><r><t>Bat</t></r><r><t>tery</t></r></si><si><t>P-2</t></si></sst>';
const STYLES = '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="dd/mm/yyyy"/><numFmt numFmtId="171" formatCode="0.00&quot;d&quot;"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="170"/><xf numFmtId="171"/></cellXfs></styleSheet>';
const SHEET = '<worksheet><sheetData>'
  + '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>0</v></c></row>'
  + '<row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="s"><v>5</v></c><c r="C2"><v>12</v></c><c r="D2" s="3"><v>99.5</v></c></row>'
  + '<row r="4"><c r="A4" t="s"><v>7</v></c><c r="B4" t="inlineStr"><is><t>Inline &lt;x&gt;</t></is></c><c r="C4"><f>5+1</f><v>6</v></c><c r="D4"><v>1.5E1</v></c></row>'
  + '<row r="5"/><row r="6"><c r="A6" s="1"><v>46000</v></c><c r="B6" s="2"><v>46001.5</v></c><c r="C6" t="b"><v>1</v></c><c r="D6" t="e"><v>#DIV/0!</v></c></row>'
  + '</sheetData></worksheet>';

async function make(over) {
  const o = Object.assign({ wb: WB(), rels: RELS, ss: SS, st: STYLES, sheet: SHEET, extraFiles: {} }, over || {});
  const z = new JSZip();
  z.file('[Content_Types].xml', '<Types/>');
  z.file('xl/workbook.xml', o.wb);
  z.file('xl/_rels/workbook.xml.rels', o.rels);
  if (o.ss) z.file('xl/sharedStrings.xml', o.ss);
  if (o.st) z.file('xl/styles.xml', o.st);
  z.file('xl/worksheets/sheet1.xml', o.sheet);
  z.file('xl/worksheets/sheet2.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>second</t></is></c></row></sheetData></worksheet>');
  for (const k of Object.keys(o.extraFiles)) z.file(k, o.extraFiles[k]);
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
const codes = (r) => r.errors.map((e) => e.code);

test('reads the first sheet: shared, rich, inline text, numbers, entities, blank rows and columns', async () => {
  const r = await X.readXlsx(await make(), JSZip);
  assert.equal(r.ok, true);
  assert.equal(r.sheetName, 'Stock');
  assert.deepEqual(r.rows[0], ['code', 'item', 'qty', 'rate', 'code']);
  assert.deepEqual(r.rows[1], ['P-1', 'Strap & buckle', '12', '99.5', '']);
  assert.deepEqual(r.rows[2], ['P-2', 'Inline <x>', '6', '15', '']);
  assert.equal(r.rows.length, 4);
});
test('dates, booleans and errors; formulas counted but never run', async () => {
  const r = await X.readXlsx(await make(), JSZip);
  assert.equal(r.rows[3][0], '2025-12-09');
  assert.equal(r.rows[3][1], '2025-12-10');
  assert.equal(r.rows[3][2], 'TRUE');
  assert.equal(r.rows[3][3], '');
  const w = r.warnings.map((x) => x.code).sort();
  assert.deepEqual(w, ['CELL_ERROR', 'FORMULA_RESULTS', 'TIME_DROPPED']);
});
test('1904 date system', async () => {
  const wb = WB('<workbookPr date1904="1"/>');
  const r = await X.readXlsx(await make({ wb }), JSZip);
  assert.equal(r.rows[3][0], '2029-12-10');
});
test('named sheet, hidden sheet skipped, missing sheet refused', async () => {
  const two = '<sheet name="Hide" sheetId="2" state="hidden" r:id="rId2"/><sheet name="Stock" sheetId="1" r:id="rId1"/>';
  const r1 = await X.readXlsx(await make({ wb: WB('', two) }), JSZip);
  assert.equal(r1.sheetName, 'Stock');
  const r2 = await X.readXlsx(await make({ wb: WB('', two) }), JSZip, { sheetName: 'Hide' });
  assert.equal(r2.rows[0][0], 'second');
  const r3 = await X.readXlsx(await make(), JSZip, { sheetName: 'Nope' });
  assert.deepEqual(codes(r3), ['NO_SHEET']);
});
test('the csv text feeds the existing stock check unchanged', async () => {
  const sheet = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Part Code</t></is></c><c r="B1" t="inlineStr"><is><t>Description</t></is></c><c r="C1" t="inlineStr"><is><t>Qty</t></is></c><c r="D1" t="inlineStr"><is><t>Rate</t></is></c></row>'
    + '<row r="2"><c r="A2" t="inlineStr"><is><t>P-1</t></is></c><c r="B2" t="inlineStr"><is><t>Strap, black</t></is></c><c r="C2"><v>3</v></c><c r="D2"><v>150.25</v></c></row></sheetData></worksheet>';
  const r = await X.readXlsx(await make({ sheet, ss: null }), JSZip);
  assert.equal(r.ok, true);
  const chk = R.checkStockFile(r.csv, [{ code: 'P-1', qtyMilli: 1000, ratePaise: 15025 }]);
  assert.equal(chk.ok, true);
  assert.deepEqual(chk.rows[0].qtyMilli, 3000);
  assert.deepEqual(chk.rows[0].ratePaise, 15025);
  assert.equal(chk.diff.change.length, 1);
});
test('toCsv quotes commas, quotes and new lines', () => {
  assert.equal(X.toCsv([['a,b', 'c"d', 'e\nf', 'g']]), '"a,b","c""d","e\nf",g\n');
  assert.equal(X.toCsv([]), '');
});
test('refused: not bytes, no library, not a zip, old xls, too big', async () => {
  assert.deepEqual(codes(await X.readXlsx('text', JSZip)), ['NOT_BYTES']);
  assert.deepEqual(codes(await X.readXlsx(null, JSZip)), ['NOT_BYTES']);
  assert.deepEqual(codes(await X.readXlsx(new Uint8Array([1, 2, 3]), null)), ['NO_ZIP_LIBRARY']);
  assert.deepEqual(codes(await X.readXlsx(new Uint8Array([0xD0, 0xCF, 0x11, 0xE0]), JSZip)), ['NOT_XLSX']);
  assert.deepEqual(codes(await X.readXlsx(new Uint8Array([0x50, 0x4B, 1, 2, 3]), JSZip)), ['NOT_XLSX']);
  assert.deepEqual(codes(await X.readXlsx({ length: 8 * 1024 * 1024 + 1 }, JSZip)), ['TOO_BIG']);
});
test('refused: macros, external links, odd paths, missing workbook parts', async () => {
  assert.deepEqual(codes(await X.readXlsx(await make({ extraFiles: { 'xl/vbaProject.bin': 'x' } }), JSZip)), ['HAS_MACROS']);
  assert.deepEqual(codes(await X.readXlsx(await make({ extraFiles: { 'xl/externalLinks/externalLink1.xml': '<x/>' } }), JSZip)), ['HAS_EXTERNAL_LINKS']);
  const z = new JSZip(); z.file('hello.txt', 'hi');
  assert.deepEqual(codes(await X.readXlsx(await z.generateAsync({ type: 'uint8array' }), JSZip)), ['NOT_XLSX']);
});
test('refused: XML with DOCTYPE or ENTITY in workbook, text list or sheet', async () => {
  const bomb = '<!DOCTYPE x [<!ENTITY a "aaaa">]><sst/>';
  assert.deepEqual(codes(await X.readXlsx(await make({ ss: bomb }), JSZip)), ['UNSAFE_XML']);
  assert.deepEqual(codes(await X.readXlsx(await make({ sheet: '<!DOCTYPE x><worksheet/>' }), JSZip)), ['UNSAFE_XML']);
  assert.deepEqual(codes(await X.readXlsx(await make({ wb: '<!DOCTYPE x>' + WB() }), JSZip)), ['UNSAFE_XML']);
});
test('refused: declared unpacked size too big (zip bomb), checked before unpacking', async () => {
  const big = 'a'.repeat(13 * 1024 * 1024);
  const r = await X.readXlsx(await make({ extraFiles: { 'xl/media/x.xml': big } }), JSZip);
  assert.deepEqual(codes(r), ['PART_TOO_BIG']);
});
test('refused: too many rows, too many columns, bad shared string index', async () => {
  const row = '<row r="5002"><c r="A5002"><v>1</v></c></row>';
  assert.deepEqual(codes(await X.readXlsx(await make({ sheet: '<worksheet><sheetData>' + row + '</sheetData></worksheet>' }), JSZip)), ['TOO_MANY_ROWS']);
  const wide = '<row r="1"><c r="BZ1"><v>1</v></c></row>';
  assert.deepEqual(codes(await X.readXlsx(await make({ sheet: '<worksheet><sheetData>' + wide + '</sheetData></worksheet>' }), JSZip)), ['TOO_MANY_COLUMNS']);
  const bad = '<row r="1"><c r="A1" t="s"><v>999</v></c></row>';
  assert.deepEqual(codes(await X.readXlsx(await make({ sheet: '<worksheet><sheetData>' + bad + '</sheetData></worksheet>' }), JSZip)), ['BAD_SHARED_STRING']);
});
test('refused: empty sheet; sheet path that climbs out of the folder', async () => {
  assert.deepEqual(codes(await X.readXlsx(await make({ sheet: '<worksheet><sheetData/></worksheet>' }), JSZip)), ['NO_ROWS']);
  const rels = '<Relationships><Relationship Id="rId1" Type="t" Target="../../etc/x.xml"/></Relationships>';
  assert.deepEqual(codes(X.readParts({ workbook: WB(), rels: rels, sheets: {} })), ['BAD_PATH']);
});
test('no cell text is put into an error message', async () => {
  const bad = '<row r="1"><c r="A1" t="inlineStr"><is><t>SECRETVALUE</t></is></c></row><row r="9999"><c r="A9999"><v>1</v></c></row>';
  const r = await X.readXlsx(await make({ sheet: '<worksheet><sheetData>' + bad + '</sheetData></worksheet>' }), JSZip);
  assert.equal(JSON.stringify(r).includes('SECRETVALUE'), false);
});

// ===== Audit fixes (A2-new-cores-audit.md, xlsx findings 1, 2, 5, 6, 7, 8, 23). Each failed on the old code. =====
import zlib from 'node:zlib';
function zipOf(files) { // files: [{name, data(Buffer), fakeSize?, rawComp?}]
  const locals = [], cents = []; let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name), comp = f.rawComp || zlib.deflateRawSync(f.data), size = f.fakeSize !== undefined ? f.fakeSize : f.data.length, c = f.data ? zlib.crc32(f.data) >>> 0 : 0;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(c, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(size, 22); lh.writeUInt16LE(name.length, 26);
    locals.push(lh, name, comp);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(c, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(size, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    cents.push(ch, name);
    off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(cents), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat(locals.concat([cd, e])));
}
const sheetOf = (rows) => '<worksheet><sheetData>' + rows + '</sheetData></worksheet>';
const inl = (ref, v) => '<c r="' + ref + '" t="inlineStr"><is><t>' + v + '</t></is></c>';

test('X1: a zip that lies about its size is stopped at the limit, not unpacked in full', async () => {
  const bomb = Buffer.alloc(150 * 1024 * 1024, 0x20);
  const bytes = zipOf([
    { name: 'xl/workbook.xml', data: Buffer.from(WB()) }, { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(RELS) },
    { name: 'xl/worksheets/sheet1.xml', data: bomb, fakeSize: 1000 }]);
  assert.ok(bytes.length < 8 * 1024 * 1024);
  const before = process.memoryUsage().rss, t0 = Date.now();
  const r = await X.readXlsx(bytes, JSZip);
  assert.deepEqual(codes(r), ['PART_TOO_BIG']);
  assert.ok(process.memoryUsage().rss - before < 120 * 1024 * 1024, 'memory grew by ' + (process.memoryUsage().rss - before));
  assert.ok(Date.now() - t0 < 5000);
});
test('X2: a broken deflate stream is a result, never a rejected promise', async () => {
  const bytes = zipOf([
    { name: 'xl/workbook.xml', data: Buffer.from(WB()) }, { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(RELS) },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from('abcdefgh'), rawComp: Buffer.from([0xff, 0xff, 0xff, 0xff, 0x01, 0x02]) }]);
  const r = await X.readXlsx(bytes, JSZip);
  assert.equal(r.ok, false);
  assert.ok(['NOT_XLSX'].includes(r.errors[0].code));
});
test('X5: customer columns are refused (header only named), the part-name column is allowed', async () => {
  const sheet = sheetOf('<row r="1">' + inl('A1', 'Invoice No') + inl('B1', 'Customer Name') + inl('C1', 'Mobile') + inl('D1', 'Amount') + '</row><row r="2">' + inl('A2', 'I1') + inl('B2', 'Ravi Mehta') + inl('C2', '9820011111') + '<c r="D2"><v>5</v></c></row>');
  const r = await X.readXlsx(await make({ sheet, ss: null }), JSZip);
  assert.deepEqual(codes(r), ['CUSTOMER_COLUMN']);
  assert.equal(JSON.stringify(r).includes('Ravi'), false);
  assert.equal(JSON.stringify(r).includes('9820011111'), false);
  assert.equal(r.csv, '');
  const ok = await X.readXlsx(await make({ sheet: sheetOf('<row r="1">' + inl('A1', 'Code') + inl('B1', 'Description') + inl('C1', 'Qty') + '</row><row r="2">' + inl('A2', 'P1') + inl('B2', 'Strap') + '<c r="C2"><v>1</v></c></row>'), ss: null }), JSZip);
  assert.equal(ok.ok, true);
  const allow = await X.readXlsx(await make({ sheet, ss: null }), JSZip, { allowHeaders: ['Customer Name', 'Mobile'] });
  assert.equal(allow.ok, true);
});
test('X6: a sheet of unclosed tags is refused fast (no slow pattern)', async () => {
  const t0 = Date.now();
  const sheet = '<worksheet><sheetData>' + '<row r="1">'.repeat(30000) + '</sheetData></worksheet>';
  const r = await X.readXlsx(await make({ sheet }), JSZip);
  assert.deepEqual(codes(r), ['MALFORMED_XML']);
  const si = await X.readXlsx(await make({ ss: '<sst>' + '<si><t>x</t>'.repeat(30000) + '</sst>' }), JSZip);
  assert.deepEqual(codes(si), ['MALFORMED_XML']);
  const cells = await X.readXlsx(await make({ sheet: sheetOf('<row r="1">' + '<c r="A1">'.repeat(30000) + '</row>') }), JSZip);
  assert.deepEqual(codes(cells), ['MALFORMED_XML']);
  assert.ok(Date.now() - t0 < 2500, 'took ' + (Date.now() - t0));
});
test('X7: float noise and percent cells come out as Excel shows them, and feed the stock check', async () => {
  const st = '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="9"/><xf numFmtId="10"/></cellXfs></styleSheet>';
  const sheet = sheetOf('<row r="1">' + inl('A1', 'Code') + inl('B1', 'Description') + inl('C1', 'Qty') + inl('D1', 'Rate') + inl('E1', 'GST') + '</row>'
    + '<row r="2">' + inl('A2', 'P1') + inl('B2', 'Strap') + '<c r="C2"><v>3.0000000000000004</v></c><c r="D2"><v>1234.5600000000001</v></c><c r="E2" s="1"><v>0.18</v></c></row>');
  const r = await X.readXlsx(await make({ sheet, ss: null, st }), JSZip);
  assert.deepEqual(r.rows[1], ['P1', 'Strap', '3', '1234.56', '18']);
  const chk = R.checkStockFile(r.csv, []);
  assert.equal(chk.ok, true, JSON.stringify(chk.errors));
  assert.equal(chk.rows[0].ratePaise, 123456);
  assert.equal(chk.rows[0].gstPercent, 18);
});
test('X8: formatted but empty rows and columns do not make a good file fail', async () => {
  const sheet = sheetOf('<row r="1">' + inl('A1', 'code') + inl('B1', 'item') + '<c r="BZ1" s="1"/></row><row r="2">' + inl('A2', 'P1') + inl('B2', 'x') + '</row><row r="9000"><c r="A9000" s="1"/></row>');
  const r = await X.readXlsx(await make({ sheet, ss: null }), JSZip);
  assert.equal(r.ok, true);
  assert.deepEqual(r.rows, [['code', 'item'], ['P1', 'x']]);
});
test('X23a: single-quoted attributes and a tag prefix are read', async () => {
  const sheet = "<x:worksheet><x:sheetData><x:row r='1'><x:c r='A1' t='inlineStr'><x:is><x:t>code</x:t></x:is></x:c></x:row><x:row r='2'><x:c r='A2'><x:v>7</x:v></x:c></x:row></x:sheetData></x:worksheet>";
  const r = await X.readXlsx(await make({ sheet, ss: null }), JSZip);
  assert.deepEqual(r.rows, [['code'], ['7']]);
});
test('X23b: a code stored as a long number gets a warning', async () => {
  const sheet = sheetOf('<row r="1">' + inl('A1', 'code') + '</row><row r="2"><c r="A2"><v>1.2345678901234568E+17</v></c></row>');
  const r = await X.readXlsx(await make({ sheet, ss: null }), JSZip);
  assert.ok(r.warnings.some((w) => w.code === 'LONG_NUMBER'));
  const small = await X.readXlsx(await make({ sheet: sheetOf('<row r="1">' + inl('A1', 'code') + '</row><row r="2"><c r="A2"><v>1234567</v></c></row>'), ss: null }), JSZip);
  assert.equal(small.warnings.some((w) => w.code === 'LONG_NUMBER'), false);
});
test('X23c: hidden rows, merged cells, empty rich-text part, Excel row numbers, trailing empty column', async () => {
  const ss = '<sst><si><r><t>Bat</t></r><r><t/></r><r><t>tery</t></r></si></sst>';
  const sheet = '<worksheet><sheetData><row r="1">' + inl('A1', 'code') + inl('B1', 'item') + '<c r="F1" s="2"/></row><row r="5" hidden="1"><c r="A5" t="s"><v>0</v></c>' + inl('B5', 'y') + '</row></sheetData><mergeCells><mergeCell ref="A9:B9"/></mergeCells></worksheet>';
  const r = await X.readXlsx(await make({ sheet, ss }), JSZip);
  assert.deepEqual(r.rows, [['code', 'item'], ['Battery', 'y']]);
  assert.deepEqual(r.rowNumbers, [1, 5]);
  const w = r.warnings.map((x) => x.code).sort();
  assert.deepEqual(w, ['HIDDEN_ROWS', 'MERGED_CELLS']);
});
test('X23d: toCsv puts an apostrophe in front of formula-looking text, not plain numbers', () => {
  assert.equal(X.toCsv([['=A1', '+1+HYPERLINK("x")', '-5', '@x', 'ok']]), '\'=A1,"\'+1+HYPERLINK(""x"")",-5,\'@x,ok\n');
});

// ===== Round 3 (A3-reaudit.md new finding 5) =====
test('R3-5: customer columns are found in the first 10 rows and in common short forms; a bare Name is refused unless allowed', async () => {
  const rd = async (cells, opts) => X.readXlsx(await make({ sheet: sheetOf('<row r="1">' + inl('A1', 'Revenue report December') + '</row><row r="2">' + cells.map((h, i) => inl(String.fromCharCode(65 + i) + '2', h)).join('') + '</row><row r="3">' + cells.map((h, i) => inl(String.fromCharCode(65 + i) + '3', 'x')).join('') + '</row>'), ss: null }), JSZip, opts);
  assert.deepEqual(codes(await rd(['Invoice No', 'Customer Name', 'Amount'])), ['CUSTOMER_COLUMN']);
  for (const h of ['Mob No', 'Cust Name', 'Client Name', 'Ph. No.', 'Cell No', 'Name', 'Mobile', 'E-mail', 'Address', 'Party']) assert.deepEqual(codes(await rd(['Invoice No', h, 'Amount'])), ['CUSTOMER_COLUMN'], h);
  assert.equal((await rd(['Invoice No', 'Description', 'Amount'])).ok, true);
  assert.equal((await rd(['Invoice No', 'Name', 'Amount'], { allowHeaders: ['Name'] })).ok, true);
  const r = await rd(['Invoice No', 'Customer Name', 'Amount']);
  assert.equal(JSON.stringify(r).includes('Revenue'), false);
});

test('R3-4: an Excel sheet with code =A1 and a name starting + goes through the stock check like the CSV path', async () => {
  const sheet = sheetOf('<row r="1">' + inl('A1', 'code') + inl('B1', 'Description') + inl('C1', 'qty') + '</row><row r="2">' + inl('A2', '=A1') + inl('B2', 'cable') + '<c r="C2"><v>1</v></c></row>');
  const r = await X.readXlsx(await make({ sheet, ss: null }), JSZip);
  assert.equal(r.ok, true);
  assert.deepEqual(R.checkStockFile(r.csv, []).errors.map((e) => e.code), ['BAD_CODE']);
  const sheet2 = sheetOf('<row r="1">' + inl('A1', 'code') + inl('B1', 'Description') + inl('C1', 'qty') + '</row><row r="2">' + inl('A2', 'P9') + inl('B2', '+ve cable') + '<c r="C2"><v>1</v></c></row>');
  const r2 = await X.readXlsx(await make({ sheet: sheet2, ss: null }), JSZip);
  assert.equal(R.checkStockFile(r2.csv, []).rows[0].name, 've cable');
});

// ===== Round 4 (A3-reaudit.md R4-1, R4-2) =====
test('R4-1: the customer error carries the cell position only, never cell text', async () => {
  const sheet = sheetOf('<row r="1">' + inl('A1', 'Revenue report December') + '</row><row r="2">' + inl('A2', 'Invoice No') + inl('B2', 'Customer Name') + inl('C2', 'Amount') + '</row><row r="3">' + inl('A3', 'I1') + inl('B3', 'Ravi Mehta') + '<c r="C3"><v>5</v></c></row>');
  const r = await X.readXlsx(await make({ sheet, ss: null }), JSZip);
  assert.deepEqual(codes(r), ['CUSTOMER_COLUMN']);
  assert.equal(r.errors[0].cell, 'B2');
  assert.equal(JSON.stringify(r).includes('Customer Name'), false);
  assert.equal(JSON.stringify(r).includes('Ravi'), false);
  assert.equal(JSON.stringify(r).includes('Revenue'), false);
});
test('R4-2: a part called "Phone case" is accepted; a remark with a mobile number in a data row gives no cell text in any error', async () => {
  const sheet = sheetOf('<row r="1">' + inl('A1', 'Code') + inl('B1', 'Description') + inl('C1', 'Remark') + inl('D1', 'Qty') + '</row><row r="2">' + inl('A2', 'P1') + inl('B2', 'Phone case') + inl('C2', 'R Mehta Mob 9820011111') + '<c r="D2"><v>2</v></c></row>');
  const r = await X.readXlsx(await make({ sheet, ss: null }), JSZip);
  assert.equal(r.ok, true);
  const chk = R.checkStockFile(r.csv, []);
  assert.equal(chk.ok, true);
  assert.equal(JSON.stringify(chk.errors).includes('9820011111'), false);
  assert.equal(chk.rows[0].name, 'Phone case');
  // known limit: the remark is in the csv, the stock check never reads it
  assert.equal(JSON.stringify(chk.rows).includes('Mehta'), false);
  const bad = sheetOf('<row r="1">' + inl('A1', 'Code') + inl('B1', 'Description') + inl('C1', 'Remark') + inl('D1', 'Qty') + '</row><row r="2">' + inl('A2', 'P1') + inl('B2', 'x') + inl('C2', 'R Mehta Mob 9820011111') + '<c r="D2"><v>-2</v></c></row>');
  const r2 = await X.readXlsx(await make({ sheet: bad, ss: null }), JSZip);
  assert.equal(JSON.stringify(R.checkStockFile(r2.csv, [])).includes('9820011111'), false);
});
test('R4-2: a title row above the header does not hide a customer header below it', async () => {
  const sheet = sheetOf('<row r="1">' + inl('A1', 'Customer sales report') + inl('B1', 'December') + '</row><row r="2">' + inl('A2', 'Invoice No') + inl('B2', 'Mobile') + inl('C2', 'Amount') + '</row><row r="3">' + inl('A3', 'I1') + inl('B3', '9820011111') + '<c r="C3"><v>5</v></c></row>');
  const r = await X.readXlsx(await make({ sheet, ss: null }), JSZip);
  assert.deepEqual(codes(r), ['CUSTOMER_COLUMN']);
  assert.equal(r.errors[0].cell, 'B2');
  assert.equal(JSON.stringify(r).includes('9820011111'), false);
});
