import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('./service-recon-core.js');

test('parseCsv: quotes, CRLF, BOM, semicolon, blank lines', () => {
  const r = R.parseCsv('\uFEFFa;b\r\n"x;1";"he said ""hi"""\r\n\r\n');
  assert.equal(r.ok, true);
  assert.deepEqual(r.rows, [['a', 'b'], ['x;1', 'he said "hi"']]);
});
test('parseCsv: open quote, binary and size are refused', () => {
  assert.equal(R.parseCsv('a,b\n"x,1').error.code, 'BAD_QUOTE');
  assert.equal(R.parseCsv('a\u0000b').error.code, 'NOT_TEXT');
  assert.equal(R.parseCsv(5).error.code, 'NOT_TEXT');
  assert.equal(R.parseCsv('a'.repeat(2000001)).error.code, 'TOO_BIG');
  assert.equal(R.parseCsv('h\n' + 'x\n'.repeat(5001)).error.code, 'TOO_MANY_ROWS');
});
test('parsePaise', () => {
  assert.equal(R.parsePaise('1,23,456.50').value, 12345650);
  assert.equal(R.parsePaise('\u20B9 99').value, 9900);
  assert.equal(R.parsePaise('Rs. 0.5').value, 50);
  assert.equal(R.parsePaise('(10.00)').value, -1000);
  assert.equal(R.parsePaise('-10').value, -1000);
  assert.equal(R.parsePaise('1.234').error, 'TOO_MANY_DECIMALS');
  assert.equal(R.parsePaise('abc').error, 'NOT_A_NUMBER');
  assert.equal(R.parsePaise('1,2,3').error, 'NOT_A_NUMBER');
  assert.equal(R.parsePaise('').error, 'EMPTY');
  assert.equal(R.parsePaise('99999999999999').error, 'OUT_OF_RANGE');
});
test('parseMilli and parseDate', () => {
  assert.equal(R.parseMilli('2.5').value, 2500);
  assert.equal(R.parseMilli('1.2345').error, 'TOO_MANY_DECIMALS');
  assert.equal(R.parseDate('05/12/2026').value, '2026-12-05');
  assert.equal(R.parseDate('5-Dec-2026').value, '2026-12-05');
  assert.equal(R.parseDate('2026-12-05').value, '2026-12-05');
  assert.equal(R.parseDate('31/02/2026').error, 'BAD_DATE');
  assert.equal(R.parseDate('29/02/2028').value, '2028-02-29');
  assert.equal(R.parseDate('1999-01-01').error, 'BAD_DATE');
});

const STOCK = 'Part Code,Description,Qty,Unit,Rate,GST %\nA1,Oil filter,10,nos,"1,250.00",18\nB2,Chain,2.5,KG,300,12\n';
test('checkStockFile: good file, diff against existing', () => {
  const r = R.checkStockFile(STOCK, [{ code: 'a1', qtyMilli: 10000, ratePaise: 125000 }, { code: 'B2', qtyMilli: 1000, ratePaise: 30000 }]);
  assert.equal(r.ok, true);
  assert.equal(r.applied, false);
  assert.equal(r.rows[0].ratePaise, 125000);
  assert.deepEqual(r.diff.same, ['A1']);
  assert.equal(r.diff.change[0].qtyTo, 2500);
  assert.deepEqual(r.diff.add, []);
});
test('checkStockFile: every bad row is reported, none imported (finding 18: a refused file returns no rows and no diff)', () => {
  const bad = 'code,name,qty,unit,rate,gst\n,x,1,nos,1,18\nA,y,-1,nos,1,18\nB,z,1,furlong,1,18\nC,w,1,nos,1.999,18\nD,v,1,nos,1,7\nE,u,1,nos,1,18\nE,u,1,nos,1,18\n';
  const r = R.checkStockFile(bad, []);
  assert.equal(r.ok, false);
  const codes = r.errors.map(e => e.code).sort();
  assert.deepEqual(codes, ['BAD_GST', 'BAD_RATE', 'BAD_UNIT', 'DUPLICATE_CODE', 'EMPTY', 'NEGATIVE_QTY']);
  assert.equal(r.rows.length, 0);
  assert.equal(r.diff, null);
});
test('checkStockFile: missing column, no rows, formula cell', () => {
  assert.equal(R.checkStockFile('code,qty\nA,1\n', []).errors[0].code, 'MISSING_COLUMN');
  assert.equal(R.checkStockFile('code,name,qty\n', []).errors[0].code, 'NO_ROWS');
  const f = R.checkStockFile('code,name,qty\nA,=HYPERLINK("x"),1\n', []);
  assert.equal(f.ok, true);
  assert.equal(f.warnings[0].code, 'CELL_FORMULA');
  assert.equal(f.rows[0].name.charAt(0) === '=', false);
});

const BILLS = [
  { ccptInvoiceNo: 'INV-001', totalPaise: 100000, date: '2026-12-01', billedIn: 'CCPT' },
  { ccptInvoiceNo: 'inv-002', totalPaise: 50000, date: '2026-12-02', billedIn: 'CCPT' },
  { ccptInvoiceNo: 'INV-003', totalPaise: 70000, date: '2026-12-03', billedIn: 'CCPT' },
  { ccptInvoiceNo: 'INV-004', totalPaise: 10000, date: '2026-12-04', billedIn: 'CCPT' },
  { ccptInvoiceNo: '', totalPaise: 5000, billedIn: 'CCPT' },
  { ccptInvoiceNo: 'SV/9', totalPaise: 1, billedIn: 'SAAGAR' }
];
const CCPT = 'Invoice No,Date,Amount\nINV-001,01/12/2026,"1,000.00"\nINV-002,02/12/2026,500.40\nINV-003,03/12/2026,600.00\nINV-005,05/12/2026,90.00\n';
test('reconcileCcpt: each status', () => {
  const r = R.reconcileCcpt(CCPT, BILLS);
  assert.equal(r.ok, true);
  const by = Object.fromEntries(r.results.map(x => [x.invoiceNo, x]));
  assert.equal(by['INV-001'].status, 'MATCHED');
  assert.equal(by['INV-002'].status, 'ROUND_OFF');
  assert.equal(by['INV-002'].diffPaise, 40);
  assert.equal(by['INV-003'].status, 'AMOUNT_DIFF');
  assert.equal(by['INV-005'].status, 'MISSING_IN_APP');
  assert.equal(by['INV-004'].status, 'MISSING_IN_CCPT');
  assert.equal(by['SV/9'], undefined);
  assert.equal(r.summary.billsWithoutNumber, 1);
  assert.equal(r.summary.clean, false);
  assert.equal(r.applied, false);
});
test('reconcileCcpt: clean file, date difference, duplicates', () => {
  const ok = R.reconcileCcpt('Invoice No,Amount\nA1,10\n', [{ ccptInvoiceNo: 'a1', totalPaise: 1000, billedIn: 'CCPT' }]);
  assert.equal(ok.summary.clean, true);
  const dt = R.reconcileCcpt('Invoice No,Date,Amount\nA1,02/12/2026,10\n', [{ ccptInvoiceNo: 'A1', totalPaise: 1000, date: '2026-12-01', billedIn: 'CCPT' }]);
  assert.equal(dt.results[0].status, 'DATE_DIFF');
  const dup = R.reconcileCcpt('Invoice No,Amount\nA1,10\nA1,10\n', []);
  assert.equal(dup.errors[0].code, 'DUPLICATE_IN_FILE');
  const dupApp = R.reconcileCcpt('Invoice No,Amount\nA1,10\n', [{ ccptInvoiceNo: 'A1', totalPaise: 1000, billedIn: 'CCPT' }, { ccptInvoiceNo: 'a1', totalPaise: 1000, billedIn: 'CCPT' }]);
  assert.equal(dupApp.results[0].status, 'DUPLICATE_IN_APP');
});
test('reconcileCcpt: bad rows are reported, party names never copied', () => {
  const r = R.reconcileCcpt('Invoice No,Date,Amount,Party\nX1,99/99/2026,10,Mr Secret\nX2,01/12/2026,abc,Ms Hidden\n,01/12/2026,5,P\n', []);
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors.map(e => e.code).sort(), ['BAD_AMOUNT', 'BAD_DATE', 'EMPTY']);
  assert.equal(JSON.stringify(r).includes('Secret'), false);
  assert.equal(JSON.stringify(r).includes('Hidden'), false);
  assert.equal(R.reconcileCcpt('Date,Amount\n1,1\n', []).errors[0].code, 'MISSING_COLUMN');
});
test('module is pure: no storage, network or timer words', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('./service-recon-core.js', import.meta.url), 'utf8');
  for (const w of ['localStorage', 'fetch(', 'XMLHttpRequest', 'setTimeout', 'Date.now', 'eval(', 'new Function']) assert.equal(src.includes(w), false, w);
});

// ===== Audit fixes (A-core-audit.md, findings 1 to 20). Each test below failed on the code before the fix. =====
const codesOf = (r) => r.errors.map((e) => e.code);
const live = (no, total, extra) => Object.assign({ no: 'SV/26-27/' + no, jobId: 'job_' + no, status: 'ISSUED', totalPaise: total, docDate: '2026-12-01', mode: 'CCPT_BILLED', ccptInvoiceNo: no }, extra || {});

test('F1: app bills sharing a CCPT number are reported even when the number is not in the file', () => {
  const r = R.reconcileCcpt('Invoice No,Amount\nA1,10\n', [live('A1', 1000), live('Z9', 5000), live('z9', 7000)]);
  const z = r.results.find((x) => x.invoiceNo === 'Z9');
  assert.equal(z.status, 'DUPLICATE_IN_APP');
  assert.equal(r.summary.clean, false);
  assert.equal(z.appInvoiceNos.length, 2);
});
test('F2: an unquoted comma shifts a row: refused with ROW_WIDTH, no wrong quantity, no name in the result', () => {
  const s = R.checkStockFile('code,name,qty\nA1,Strap 18, 2,7\n', []);
  assert.equal(s.ok, false);
  assert.deepEqual(codesOf(s), ['ROW_WIDTH']);
  const r = R.reconcileCcpt('Party,Invoice No,Qty,Amount\nMehta, Ravi,INV1,2,500\n', []);
  assert.equal(r.ok, false);
  assert.equal(JSON.stringify(r).includes('RAVI'), false);
  assert.equal(JSON.stringify(r).includes('Mehta'), false);
});
test('F3: cancelled bills are left out and counted, status as the billing area writes it', () => {
  const bills = [live('C1', 9000, { status: 'CANCELLED' }), live('C1', 10000)];
  const r = R.reconcileCcpt('Invoice No,Amount\nC1,100\n', bills);
  assert.equal(r.results[0].status, 'MATCHED');
  assert.equal(r.summary.cancelledSkipped, 1);
  const r2 = R.reconcileCcpt('Invoice No,Amount\nA1,1\n', [live('A1', 100), live('C1', 9000, { status: 'CANCELLED' })]);
  assert.equal(r2.results.length, 1);
  assert.equal(r2.summary.clean, true);
});
test('F4: a monthly file does not make older bills "missing"; period given or taken from the file', () => {
  const file = 'Invoice No,Date,Amount\nM1,05/05/2026,10\n';
  const bills = [live('M1', 1000, { docDate: '2026-05-05' }), live('A1', 500, { docDate: '2026-04-05' })];
  const r = R.reconcileCcpt(file, bills);
  assert.equal(r.summary.clean, false); // the period was guessed (round 3)
  assert.deepEqual(r.summary.period, { from: '2026-05-01', to: '2026-05-31', given: false, guessed: true });
  assert.equal(r.summary.outsidePeriodSkipped, 1);
  const r2 = R.reconcileCcpt(file, bills, { from: '2026-04-01', to: '2026-05-31' });
  assert.equal(r2.results.find((x) => x.invoiceNo === 'A1').status, 'MISSING_IN_CCPT');
  const r3 = R.reconcileCcpt('Invoice No,Date,Amount\nM1,05/07/2026,10\n', bills, { from: '2026-05-01', to: '2026-05-31' });
  assert.ok(r3.warnings.some((w) => w.code === 'OUTSIDE_PERIOD'));
  assert.deepEqual(codesOf(R.reconcileCcpt(file, bills, { from: '2026-06-01', to: '2026-05-01' })), ['BAD_PERIOD']);
  const r4 = R.reconcileCcpt('Invoice No,Amount\nM1,10\n', bills);
  assert.ok(r4.warnings.some((w) => w.code === 'NO_PERIOD'));
});
test('F5: commas in numbers are checked, a decimal comma is refused', () => {
  assert.equal(R.parseMilli('2,5').error, 'NOT_A_NUMBER');
  assert.equal(R.parseMilli('1,2,3').error, 'NOT_A_NUMBER');
  assert.equal(R.parseMilli('1,234').value, 1234000);
  assert.equal(R.parsePaise('12,34').error, 'NOT_A_NUMBER');
  assert.equal(R.parsePaise('1,000,00').error, 'NOT_A_NUMBER');
  assert.equal(R.parsePaise('12,34,567.50').value, 123456750);
  assert.equal(R.parsePaise('1,234,567').value, 123456700);
  assert.equal(R.parsePaise('1,5').error, 'NOT_A_NUMBER');
  assert.deepEqual(codesOf(R.checkStockFile('code;name;qty\nA1;Filter;2,5\n', [])), ['DECIMAL_COMMA']);
  assert.deepEqual(codesOf(R.reconcileCcpt('Invoice No;Amount\nA1;10,50\n', [])), ['DECIMAL_COMMA']);
});
test('F6: no cell text and no long header text in messages', () => {
  const r = R.checkStockFile('code,name,qty,unit\nA1,x,1,98200 11111 R Mehta\n', []);
  assert.equal(r.errors[0].code, 'BAD_UNIT');
  assert.equal(JSON.stringify(r).includes('Mehta'), false);
  assert.equal(JSON.stringify(r).includes('98200'), false);
  const big = R.checkStockFile('code,name,qty,unit\nA1,x,1,' + 'z'.repeat(500000) + '\n', []);
  assert.ok(JSON.stringify(big).length < 2000);
  const h = R.checkStockFile('code,name,qty,' + 'h'.repeat(200) + ',' + 'h'.repeat(200) + '\nA1,x,1,1,1\n', []);
  assert.ok(JSON.stringify(h).length < 1000);
});
test('F7: trailing commas and comma-only lines from Excel are accepted', () => {
  assert.equal(R.checkStockFile('code,name,qty,,\nA1,Filter,1,,\n', []).ok, true);
  const b = R.checkStockFile('code,name,qty\nA1,Filter,1\n,,\n,,\n', []);
  assert.equal(b.ok, true);
  assert.equal(b.rows.length, 1);
});
test('F8: Stores parts missing from the file are listed', () => {
  const r = R.checkStockFile('code,name,qty\nA1,Filter,1\n', [{ code: 'A1', qty: 1 }, { code: 'B2', qty: 4 }]);
  assert.deepEqual(r.diff.notInFile, [{ code: 'B2', qtyFrom: 4000 }]);
  assert.deepEqual(r.diff.same, ['A1']);
});
test('F9: an app bill without a valid total is an error, not a NaN difference', () => {
  const noTotal = R.reconcileCcpt('Invoice No,Amount\nA1,10\n', [{ ccptInvoiceNo: 'A1', billedIn: 'CCPT', no: 'SV/1' }]);
  assert.equal(noTotal.ok, false);
  assert.equal(noTotal.errors[0].code, 'BAD_APP_TOTAL');
  const str = R.reconcileCcpt('Invoice No,Amount\nA1,10\n', [live('A1', '1000')]);
  assert.equal(str.errors[0].code, 'BAD_APP_TOTAL');
  assert.equal(R.reconcileCcpt('Invoice No,Amount\nA1,10\n', [live('A1', 10.5)]).ok, false);
});
test('F10: a bill and a Stores part in the exact shapes the other areas return', () => {
  // Shape of sbxNormInv in www/service-billing-core.js: no, id, jobId, status, totalPaise, creditedPaise, docDate, mode, ccptInvoiceNo, view.
  const bill = { no: 'SV/26-27/0007', id: 'inv_1', jobId: 'job_9', status: 'ISSUED', totalPaise: 123400, creditedPaise: 0, docDate: '2026-12-01', mode: 'CCPT_BILLED', ccptInvoiceNo: 'INV-77', view: { customer: { name: 'Hidden Person' } } };
  const r = R.reconcileCcpt('Invoice No,Date,Amount\nINV-77,02/12/2026,1234.00\n', [bill]);
  assert.equal(r.results[0].status, 'DATE_DIFF');
  assert.equal(r.results[0].appInvoiceNo, 'SV/26-27/0007');
  assert.equal(r.results[0].jobId, 'job_9');
  assert.equal(JSON.stringify(r).includes('Hidden'), false);
  const view = { invoiceNo: 'SV/26-27/0008', invoiceDate: '2026-12-01', status: 'ISSUED', billedIn: 'CCPT', ccptInvoiceNo: 'INV-78', jobId: 'job_8', totalPaise: 5000 };
  assert.equal(R.reconcileCcpt('Invoice No,Date,Amount\nINV-78,02/12/2026,50.00\n', [view]).results[0].dateDiff, true);
  const own = R.reconcileCcpt('Invoice No,Amount\nX,1\n', [Object.assign({}, bill, { mode: 'NOT_IN_CCPT' })]);
  assert.equal(own.summary.billsWithoutNumber, 0);
  assert.equal(own.results[0].status, 'MISSING_IN_APP');
  // Stores keeps whole qty and units pc, set, pair, pack, and gstRateBp.
  const stock = R.checkStockFile('code,name,qty,unit,gst\nA1,Strap,3,pc,18\nB2,Pin,2,pair,12\n', [{ code: 'A1', qty: 3 }, { code: 'B2', qty: 1 }]);
  assert.equal(stock.ok, true);
  assert.deepEqual(stock.diff.same, ['A1']);
  assert.equal(stock.rows[0].unit, 'pc');
  assert.equal(stock.rows[0].gstRateBp, 1800);
  assert.equal(R.checkStockFile('code,name,qty,unit\nA1,Strap,2.5,NOS\n', []).errors[0].code, 'FRACTIONAL_QTY');
  assert.equal(R.checkStockFile('code,name,qty,unit\nA1,Oil,2.5,KG\n', []).ok, true);
});
test('F11: a date difference is not hidden by a small amount difference', () => {
  const r = R.reconcileCcpt('Invoice No,Date,Amount\nA1,02/12/2026,10.50\n', [live('A1', 1000, { docDate: '2026-11-01' })]);
  assert.equal(r.results[0].status, 'DATE_DIFF');
  assert.equal(r.results[0].diffPaise, 50);
  assert.equal(r.summary.clean, false);
  const big = R.reconcileCcpt('Invoice No,Date,Amount\nA1,02/12/2026,20.00\n', [live('A1', 1000, { docDate: '2026-11-01' })]);
  assert.equal(big.results[0].status, 'AMOUNT_DIFF');
  assert.equal(big.results[0].dateDiff, true);
});
test('F12: a formula in a code is an error, signed formulas in text are stripped', () => {
  assert.deepEqual(codesOf(R.checkStockFile('code,name,qty\n=A1,Filter,1\n', [{ code: 'A1', qty: 1 }])), ['BAD_CODE']);
  assert.deepEqual(codesOf(R.reconcileCcpt('Invoice No,Amount\n=A1,10\n', [])), ['BAD_CODE']);
  const r = R.checkStockFile("code,name,qty\nA1,\"-1+cmd|' /C calc'!A0\",1\nA2,+1+HYPERLINK(\"http://x\"),1\nA3,-5,1\n", []);
  assert.equal(r.ok, true);
  assert.equal(r.rows[0].name.charAt(0), '1');
  assert.equal(r.rows[1].name.charAt(0), '1');
  assert.equal(r.warnings.length, 2);
  assert.equal(R.checkStockFile('code,name,qty\n-5,Filter,1\n', []).ok, true);
});
test('F13: a short row reads a missing optional cell as empty', () => {
  const s = R.checkStockFile('code,name,qty,rate\nA1,Filter,1\n', []);
  assert.equal(s.ok, true);
  assert.equal(s.rows[0].ratePaise, null);
  const r = R.reconcileCcpt('Invoice No,Amount,Date\nA1,10\n', [live('A1', 1000)]);
  assert.deepEqual(r.errors, []);
});
test('F14: row numbers are the file lines, after blank lines and two-line cells', () => {
  const a = R.checkStockFile('code,name,qty\n\n\nA1,x,-1\n', []);
  assert.equal(a.errors[0].row, 4);
  const b = R.checkStockFile('code,name,qty\nA1,"two\nlines",1\nA2,y,-1\n', []);
  assert.equal(b.errors[0].row, 4);
  const c = R.checkStockFile('code,name,qty\r\nA1,x,1\r\nA2,y,-1\r\n', []);
  assert.equal(c.errors[0].row, 3);
  assert.deepEqual(R.parseCsv('h\n\nx\n').lines, [1, 3]);
});
test('F15: odd header names are not called duplicates', () => {
  for (const h of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    const r = R.checkStockFile('code,name,qty,' + h + '\nA1,Filter,1,x\n', []);
    assert.equal(r.ok, true, h);
  }
  assert.equal(R.checkStockFile('code,name,qty,qty2,qty2\nA1,Filter,1,x,y\n', []).errors[0].code, 'DUPLICATE_COLUMN');
  const r = R.reconcileCcpt('Invoice No,Amount\nconstructor,1\n', [live('toString', 100)]);
  assert.equal(r.results.length, 2);
});
test('F16: small number, date, text and flag slips', () => {
  assert.equal(R.parsePaise('(-10)').error, 'NOT_A_NUMBER');
  assert.equal(R.parsePaise('(10.00)').value, -1000);
  assert.deepEqual(codesOf(R.checkStockFile('code,name,qty,gst\nA1,x,1,0x12\n', [])), ['BAD_GST']);
  assert.equal(R.checkStockFile('code,name,qty,gst\nA1,x,1,18.0%\n', []).ok, true);
  assert.equal(R.parseDate('5-Decxyz-2026').error, 'BAD_DATE');
  assert.equal(R.parseDate('5-December-2026').value, '2026-12-05');
  assert.equal(R.parseDate('5 dec 2026').value, '2026-12-05');
  const lower = R.reconcileCcpt('Invoice No,Amount\nA1,10\n', [live('A1', 1000, { billedIn: 'saagar' })]);
  assert.equal(lower.results[0].status, 'MISSING_IN_APP');
  const odd = R.reconcileCcpt('Invoice No,Amount\nA1,10\n', [live('A1', 1000, { billedIn: 'OTHER' })]);
  assert.ok(odd.warnings.some((w) => w.code === 'BILLED_IN_UNKNOWN'));
  const sp = R.checkStockFile('code,name,qty\nA1, "Oil, filter",1\n', []);
  assert.equal(sp.ok, true);
  assert.equal(sp.rows[0].name, 'Oil, filter');
});
test('F17 (owner decision 2026-12-05, "Count round-off as not clean"): 1 to 99 paise is ROUND_OFF and NOT clean; 0 clean; 100 AMOUNT_DIFF', () => {
  // CCPT amount is Rs 10.00 = 1000 paise; the app total moves by the given paise.
  const run = (appPaise) => R.reconcileCcpt('Invoice No,Amount\nA1,10.00\n', [live('A1', appPaise)]);
  assert.equal(run(1000).results[0].status, 'MATCHED');
  assert.equal(run(1000).summary.clean, true);
  assert.equal(run(999).results[0].status, 'ROUND_OFF');
  assert.equal(run(999).summary.clean, false);
  assert.equal(run(901).results[0].status, 'ROUND_OFF');
  assert.equal(run(901).results[0].diffPaise, 99);
  assert.equal(run(901).summary.clean, false);
  assert.equal(run(1099).results[0].status, 'ROUND_OFF');
  assert.equal(run(900).results[0].status, 'AMOUNT_DIFF');
  assert.equal(run(900).summary.clean, false);
});
test('F18: a refused stock file gives back no rows and no diff', () => {
  const r = R.checkStockFile('code,name,qty\nA1,x,1\nA2,y,-1\n', [{ code: 'A1', qty: 5 }]);
  assert.equal(r.ok, false);
  assert.deepEqual(r.rows, []);
  assert.equal(r.diff, null);
});
test('F19: a bad CCPT row does not turn its app bill into a plain "missing in CCPT"', () => {
  const r = R.reconcileCcpt('Invoice No,Amount\nA1,abc\n', [live('A1', 1000)]);
  assert.equal(r.ok, false);
  assert.equal(r.results[0].status, 'FILE_ROW_BAD');
});
test('F20: results and the summary say which app bill they are about', () => {
  const r = R.reconcileCcpt('Invoice No,Amount\nA1,10\nA2,5\n', [live('A1', 1000), live('A3', 500), { no: 'SV/26-27/0099', jobId: 'job_x', status: 'ISSUED', totalPaise: 100, ccptInvoiceNo: '', billedIn: 'CCPT' }]);
  const by = Object.fromEntries(r.results.map((x) => [x.invoiceNo, x]));
  assert.equal(by.A1.appInvoiceNo, 'SV/26-27/A1');
  assert.equal(by.A1.jobId, 'job_A1');
  assert.equal(by.A3.appInvoiceNo, 'SV/26-27/A3');
  assert.deepEqual(r.summary.billsWithoutNumberList, ['SV/26-27/0099']);
});
test('inputs are never changed (deep frozen)', () => {
  const deep = (o) => { Object.freeze(o); for (const k of Object.keys(o)) if (o[k] && typeof o[k] === 'object') deep(o[k]); return o; };
  const bills = deep([live('A1', 1000), live('C1', 5, { status: 'CANCELLED' })]);
  const ex = deep([{ code: 'A1', qty: 1 }]);
  R.reconcileCcpt('Invoice No,Amount\nA1,10\n', bills, deep({ from: '2026-01-01', to: '2026-12-31' }));
  R.checkStockFile('code,name,qty\nA1,x,1\n', ex);
});

// ===== Round 3 (A3-reaudit.md new findings 1, 3, 4, 8). Each failed on the code before. =====
test('R3-1: a guessed period is widened to whole months, warned, and never clean; the edge bills are found', () => {
  const file = 'Invoice No,Date,Amount\nB2,02/12/2026,10\nB3,30/12/2026,10\n';
  const bills = [live('B1', 1000, { docDate: '2026-12-01' }), live('B2', 1000, { docDate: '2026-12-02' }), live('B3', 1000, { docDate: '2026-12-30' }), live('B4', 1000, { docDate: '2026-12-31' })];
  const r = R.reconcileCcpt(file, bills);
  assert.deepEqual(r.results.filter((x) => x.status === 'MISSING_IN_CCPT').map((x) => x.invoiceNo), ['B1', 'B4']);
  assert.ok(r.warnings.some((w) => w.code === 'PERIOD_GUESSED'));
  assert.equal(r.summary.period.guessed, true);
  assert.deepEqual([r.summary.period.from, r.summary.period.to], ['2026-12-01', '2026-12-31']);
  assert.equal(r.summary.clean, false);
  const ok = R.reconcileCcpt('Invoice No,Date,Amount\nB1,01/12/2026,10\n', [live('B1', 1000, { docDate: '2026-12-01' })]);
  assert.equal(ok.summary.clean, false);
  const given = R.reconcileCcpt('Invoice No,Date,Amount\nB1,01/12/2026,10\n', [live('B1', 1000, { docDate: '2026-12-01' })], { from: '2026-12-01', to: '2026-12-31' });
  assert.equal(given.summary.clean, true);
  assert.equal(R.reconcileCcpt('Invoice No,Date,Amount\nB1,15/02/2028,10\n', [live('B1', 1000, { docDate: '2028-02-15' })]).summary.period.to, '2028-02-29');
});
test('R3-3: an unquoted comma is caught even when the row ends in an empty optional cell', () => {
  const r = R.checkStockFile('code,name,qty,rate\nA1,Strap 18, 2,7,\n', []);
  assert.equal(r.ok, false);
  assert.deepEqual(codesOf(r), ['ROW_WIDTH']);
  assert.equal(R.checkStockFile('code,name,qty,rate\nA1,Strap,2,\n', []).ok, true);
  assert.equal(R.checkStockFile('code,name,qty,,\nA1,Filter,1,,\n', []).ok, true);
});
test('R3-4: the Excel reader apostrophe is not part of the value: =A1 is BAD_CODE and names lose the apostrophe', () => {
  const r = R.checkStockFile("code,name,qty\n'=A1,Filter,1\nA2,'+ve cable,1\n", []);
  assert.deepEqual(codesOf(r), ['BAD_CODE']);
  const ok = R.checkStockFile("code,name,qty\nA2,'+ve cable,1\n", []);
  assert.equal(ok.rows[0].name, 've cable');
  assert.equal(R.checkStockFile("code,name,qty\n'-5,x,1\n", []).ok, true);
  assert.deepEqual(codesOf(R.reconcileCcpt("Invoice No,Amount\n'=A1,10\n", [])), ['BAD_CODE']);
});
test('R3-8: the rupee sign is written as an escape in the source', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('./service-recon-core.js', import.meta.url), 'utf8');
  assert.equal(src.includes(String.fromCharCode(0x20B9)), false);
  assert.equal(R.parsePaise(String.fromCharCode(0x20B9) + ' 99').value, 9900);
});
