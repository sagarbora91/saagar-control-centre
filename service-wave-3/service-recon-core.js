(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SaagarServiceReconCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Service Phase 3 core: stock-import check and CCPT reconciliation.
  // BUILT ON INVENTED FILE LAYOUTS (2026-12-05). Real CCPT exports and the ETP folder have not been seen.
  // Pure and read only: no screen, no storage, no timer, no network. It checks files and compares lists.
  // It never writes stock or bills, and never changes what it is given. A later, approved step applies a checked result.
  // Money is whole paise. Quantity is whole thousandths (milli units). Dates are YYYY-MM-DD.
  // No personal detail is copied into a result: party names are not read, only numbers, dates and amounts,
  // and no cell text is put into an error or warning message.
  //
  // Input shapes (as the billing area and Stores keep them):
  //   bills (billing area, www/service-billing-core.js): [{ no, jobId, status: 'ISSUED'|'CANCELLED', totalPaise,
  //     docDate | invoiceDate | date, ccptInvoiceNo, billedIn: 'CCPT'|'SAAGAR' or mode: 'CCPT_BILLED'|'NOT_IN_CCPT' }].
  //     Cancelled bills are left out and counted. Credit notes are NOT read: how CCPT lists them is not known yet.
  //   existing (Stores): [{ code, qty (whole units) | qtyMilli, ratePaise }].

  var SRC_MAX_CHARS = 2000000;
  var SRC_MAX_ROWS = 5000;
  var SRC_MAX_PAISE = 999999999999;
  var SRC_ROUNDOFF_PAISE = 100;
  var SRC_CODE_MAX = 40;
  var SRC_NAME_MAX = 120;
  var SRC_NO_MAX = 40;
  var SRC_HEADER_ECHO = 30;
  // Counted units are the Stores units (pc, set, pair, pack); a fraction is refused. Measure units may have a fraction.
  var SRC_COUNTED = { NOS: 'pc', PC: 'pc', PCS: 'pc', SET: 'set', PAIR: 'pair', PACK: 'pack', PKT: 'pack', BOX: 'pack' };
  var SRC_MEASURE = ['KG', 'G', 'L', 'ML', 'M', 'MM'];
  var SRC_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

  var SRC_STOCK_HEADERS = {
    code: ['code', 'part code', 'partcode', 'item code', 'itemcode', 'sku', 'part no', 'part number'],
    name: ['name', 'description', 'item', 'item name', 'part name'],
    qty: ['qty', 'quantity', 'stock', 'on hand', 'closing stock'],
    unit: ['unit', 'uom'],
    rate: ['rate', 'price', 'unit price', 'cost', 'purchase rate'],
    gst: ['gst', 'gst %', 'gst rate', 'tax %']
  };
  var SRC_CCPT_HEADERS = {
    invoiceNo: ['invoice no', 'invoice number', 'inv no', 'invoice', 'bill no', 'voucher no'],
    date: ['date', 'invoice date', 'bill date'],
    amount: ['amount', 'total', 'invoice total', 'net amount', 'grand total']
  };

  function err(code, message, extra) {
    var o = { code: code, message: message };
    if (extra) for (var k in extra) o[k] = extra[k];
    return o;
  }
  function isInt(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n; }
  function nul() { return Object.create(null); }
  // A cell that is missing (short row) is empty text, never the word "undefined".
  function cell(raw, i) { var v = i === undefined ? '' : raw[i]; return v == null ? '' : String(v); }

  // ---------- CSV ----------
  function detectDelimiter(head) {
    var best = ',', bestN = -1, cands = [',', ';', '\t'];
    for (var i = 0; i < cands.length; i++) {
      var n = head.split(cands[i]).length;
      if (n > bestN) { bestN = n; best = cands[i]; }
    }
    return best;
  }

  // Returns rows, and lines: the file line where each row starts (blank lines and two-line cells counted).
  function parseCsv(text) {
    if (typeof text !== 'string') return { ok: false, error: err('NOT_TEXT', 'The file text is missing.') };
    if (text.length > SRC_MAX_CHARS) return { ok: false, error: err('TOO_BIG', 'The file is too big.') };
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    if (text.indexOf('\u0000') >= 0) return { ok: false, error: err('NOT_TEXT', 'The file is not a text (CSV) file.') };
    var firstLine = text.split(/\r\n|\n|\r/)[0] || '';
    var d = detectDelimiter(firstLine);
    var rows = [], lines = [], row = [], cell = '', q = false, i = 0, n = text.length, c, line = 1, startLine = 1;
    var tooMany = function () { return rows.length > SRC_MAX_ROWS + 1; };
    while (i < n) {
      c = text.charAt(i);
      if (q) {
        if (c === '"') {
          if (text.charAt(i + 1) === '"') { cell += '"'; i += 2; continue; }
          q = false; i++; continue;
        }
        if (c === '\r' && text.charAt(i + 1) === '\n') { cell += c; i++; c = '\n'; }
        if (c === '\n' || c === '\r') line++;
        cell += c; i++; continue;
      }
      if (c === '"' && /^ *$/.test(cell)) { cell = ''; q = true; i++; continue; }
      if (c === d) { row.push(cell); cell = ''; i++; continue; }
      if (c === '\r' || c === '\n') {
        if (c === '\r' && text.charAt(i + 1) === '\n') i++;
        row.push(cell); cell = ''; i++;
        if (row.length > 1 || row[0] !== '') { rows.push(row); lines.push(startLine); }
        row = [];
        line++; startLine = line;
        if (tooMany()) return { ok: false, error: err('TOO_MANY_ROWS', 'The file has too many rows (limit ' + SRC_MAX_ROWS + ').') };
        continue;
      }
      cell += c; i++;
    }
    if (q) return { ok: false, error: err('BAD_QUOTE', 'A quoted cell is not closed.') };
    row.push(cell);
    if (row.length > 1 || row[0] !== '') { rows.push(row); lines.push(startLine); }
    if (tooMany()) return { ok: false, error: err('TOO_MANY_ROWS', 'The file has too many rows (limit ' + SRC_MAX_ROWS + ').') };
    return { ok: true, rows: rows, lines: lines, delimiter: d };
  }

  function normHeader(h) { return String(h == null ? '' : h).trim().toLowerCase().replace(/\s+/g, ' '); }

  function mapHeaders(headerRow, table, required) {
    var idx = nul(), seen = nul(), problems = [];
    for (var c = 0; c < headerRow.length; c++) {
      var h = normHeader(headerRow[c]);
      if (h === '') continue; // a blank header (Excel's trailing commas) is not a duplicate
      for (var f in table) {
        if (table[f].indexOf(h) >= 0) {
          if (idx[f] !== undefined) problems.push(err('DUPLICATE_COLUMN', 'Two columns look like the same field.', { field: f }));
          else idx[f] = c;
        }
      }
      if (seen[h]) problems.push(err('DUPLICATE_COLUMN', 'A column name appears twice.', { field: h.slice(0, SRC_HEADER_ECHO) }));
      seen[h] = true;
    }
    for (var r = 0; r < required.length; r++) {
      if (idx[required[r]] === undefined) problems.push(err('MISSING_COLUMN', 'A needed column was not found.', { field: required[r] }));
    }
    return { idx: idx, problems: problems };
  }

  // ---------- cell readers ----------
  var PLAIN_NUMBER = /^[+-]?\d+(\.\d+)?$/;

  // kind 'code': a leading = + - @ that is not a plain number is an error. kind 'text': it is stripped, with a warning.
  function cleanText(v, max, rowNo, field, warns, kind) {
    var s = String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
    // The Excel reader writes an apostrophe in front of formula-looking text (for a CSV opened in a spreadsheet). Here that
    // apostrophe is not part of the value: the cell is judged as if it were not there, so =A1 is BAD_CODE on both paths.
    if (/^'[=+\-@]/.test(s)) s = s.slice(1);
    if (/^[=+\-@]/.test(s) && !PLAIN_NUMBER.test(s)) {
      if (kind === 'code') return { error: err('BAD_CODE', 'A code or number may not start with = + - or @.', { row: rowNo, field: field }) };
      warns.push(err('CELL_FORMULA', 'A cell starting with = + - or @ was made plain text.', { row: rowNo, field: field }));
      s = s.replace(/^[=+\-@]+/, '').trim();
    }
    if (s.length > max) return { error: err('TOO_LONG', 'Too long (limit ' + max + ').', { row: rowNo, field: field }) };
    return { value: s };
  }

  // The whole-number part may have no comma, Indian grouping (12,34,567) or Western grouping (1,234,567). Nothing else.
  function groupedInt(s) {
    if (s.indexOf(',') < 0) return /^\d+$/.test(s);
    return /^\d{1,2}(,\d{2})*,\d{3}$/.test(s) || /^\d{1,3}(,\d{3})+$/.test(s);
  }

  // Rupee text -> paise. Accepts the rupee sign, Rs, grouping, (123.00) and -123.00. At most two decimals.
  function parsePaise(v) {
    var s = String(v == null ? '' : v).trim();
    if (s === '') return { error: 'EMPTY' };
    var neg = false;
    if (/^\(.*\)$/.test(s)) {
      s = s.slice(1, -1);
      if (/^\s*-/.test(s)) return { error: 'NOT_A_NUMBER' };
      neg = true;
    }
    s = s.replace(/^(rs\.?|inr|\u20B9)\s*/i, '').replace(/\s/g, '');
    if (s.charAt(0) === '-') { neg = !neg; s = s.slice(1); }
    var parts = s.split('.');
    if (parts.length > 2 || !groupedInt(parts[0]) || (parts[1] !== undefined && !/^\d+$/.test(parts[1]))) return { error: 'NOT_A_NUMBER' };
    if (parts[1] && parts[1].length > 2) return { error: 'TOO_MANY_DECIMALS' };
    var p = parseInt(parts[0].replace(/,/g, ''), 10) * 100 + (parts[1] ? parseInt((parts[1] + '0').slice(0, 2), 10) : 0);
    if (!isFinite(p) || p > SRC_MAX_PAISE) return { error: 'OUT_OF_RANGE' };
    return { value: neg ? -p : p };
  }

  function parseMilli(v) {
    var s = String(v == null ? '' : v).trim();
    if (s === '') return { error: 'EMPTY' };
    var neg = s.charAt(0) === '-';
    if (neg) s = s.slice(1);
    var parts = s.split('.');
    if (parts.length > 2 || !groupedInt(parts[0]) || (parts[1] !== undefined && !/^\d+$/.test(parts[1]))) return { error: 'NOT_A_NUMBER' };
    if (parts[1] && parts[1].length > 3) return { error: 'TOO_MANY_DECIMALS' };
    var m = parseInt(parts[0].replace(/,/g, ''), 10) * 1000 + (parts[1] ? parseInt((parts[1] + '00').slice(0, 3), 10) : 0);
    if (!isFinite(m) || m > 999999999999) return { error: 'OUT_OF_RANGE' };
    return { value: neg ? -m : m };
  }

  // In a semicolon file a comma in a number is a decimal comma (2,5): refuse it instead of reading 25.
  function numberText(raw, delimiter) {
    var s = String(raw == null ? '' : raw);
    if (delimiter === ';' && s.indexOf(',') >= 0) return { error: 'DECIMAL_COMMA' };
    return { text: s };
  }

  function realDate(y, m, d) {
    if (m < 1 || m > 12 || d < 1) return false;
    var dim = [31, ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
    return d <= dim && y >= 2000 && y <= 2100;
  }
  function monthNo(name) {
    var low = name.toLowerCase();
    for (var i = 0; i < 12; i++) if (SRC_MONTHS[i] === low || (low.length === 3 && SRC_MONTHS[i].slice(0, 3) === low)) return i + 1;
    return 0;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parseDate(v) {
    var s = String(v == null ? '' : v).trim(), m, y, mo, d;
    if (s === '') return { error: 'EMPTY' };
    if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(s))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else if ((m = /^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s,-]*(\d{4})$/.exec(s))) { d = +m[1]; mo = monthNo(m[2]); y = +m[3]; }
    else return { error: 'BAD_DATE' };
    if (!realDate(y, mo, d)) return { error: 'BAD_DATE' };
    return { value: y + '-' + pad(mo) + '-' + pad(d) };
  }

  function normInvoiceNo(v) {
    return String(v == null ? '' : v).toUpperCase().replace(/[\s]+/g, '');
  }
  function safeRef(v) {
    if (typeof v !== 'string') return '';
    return v.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[=+\-@]+/, '').slice(0, SRC_NO_MAX);
  }

  // Rows come back as { cells, line }. Rows wider than the header are refused (an unquoted comma shifts every cell).
  function readTable(text, table, required) {
    var p = parseCsv(text);
    if (!p.ok) return { ok: false, errors: [p.error], warnings: [], rows: [] };
    if (p.rows.length < 2) return { ok: false, errors: [err('NO_ROWS', 'The file has no data rows.')], warnings: [], rows: [] };
    var h = mapHeaders(p.rows[0], table, required);
    if (h.problems.length) return { ok: false, errors: h.problems, warnings: [], rows: [] };
    var width = p.rows[0].length, rows = [], errors = [], r, c;
    for (r = 1; r < p.rows.length; r++) {
      // The raw cell count is compared with the header's raw count: Excel pads the header and every row to the same width,
      // so a row with one more cell than the header is shifted, even when the extra cell is empty.
      var cells = p.rows[r].slice(), all = true;
      for (c = 0; c < cells.length; c++) if (String(cells[c]).trim() !== '') { all = false; break; }
      if (all) continue;
      if (cells.length > width) {
        errors.push(err('ROW_WIDTH', 'This row has more cells than the header. A comma inside a name must be in quotes.', { row: p.lines[r] }));
        continue;
      }
      rows.push({ cells: cells, line: p.lines[r] });
    }
    if (!rows.length && !errors.length) return { ok: false, errors: [err('NO_ROWS', 'The file has no data rows.')], warnings: [], rows: [] };
    return { ok: true, idx: h.idx, rows: rows, errors: errors, warnings: [], delimiter: p.delimiter };
  }

  function existingQtyMilli(e) {
    if (isInt(e.qtyMilli)) return e.qtyMilli;
    if (isInt(e.qty)) return e.qty * 1000;
    return null;
  }

  // ---------- stock import check ----------
  // existing: [{code, qty | qtyMilli, ratePaise}] already in Stores (read only).
  // When the file has any error nothing is returned as usable: rows is empty and diff is null.
  function checkStockFile(text, existing) {
    var t = readTable(text, SRC_STOCK_HEADERS, ['code', 'name', 'qty']);
    if (!t.ok) return { ok: false, errors: t.errors, warnings: [], rows: [], diff: null, applied: false };
    var errors = t.errors.slice(), warnings = [], out = [], seen = nul(), k;
    for (var r = 0; r < t.rows.length; r++) {
      var line = t.rows[r].line, raw = t.rows[r].cells, bad = false;
      var g = function (f) { return cell(raw, t.idx[f]); };
      var code = cleanText(g('code'), SRC_CODE_MAX, line, 'code', warnings, 'code');
      var name = cleanText(g('name'), SRC_NAME_MAX, line, 'name', warnings, 'text');
      if (code.error) { errors.push(code.error); bad = true; }
      else if (code.value === '') { errors.push(err('EMPTY', 'The part code is empty.', { row: line, field: 'code' })); bad = true; }
      if (name.error) { errors.push(name.error); bad = true; }
      else if (name.value === '') { errors.push(err('EMPTY', 'The name is empty.', { row: line, field: 'name' })); bad = true; }
      var unitRaw = g('unit').trim().toUpperCase() || 'NOS', unit = null, counted = false;
      if (Object.prototype.hasOwnProperty.call(SRC_COUNTED, unitRaw)) { unit = SRC_COUNTED[unitRaw]; counted = true; }
      else if (SRC_MEASURE.indexOf(unitRaw) >= 0) unit = unitRaw;
      else { errors.push(err('BAD_UNIT', 'The unit is not known. Allowed: pc, set, pair, pack, ' + SRC_MEASURE.join(', ') + '.', { row: line, field: 'unit' })); bad = true; }
      var qt = numberText(g('qty'), t.delimiter), q;
      if (qt.error) { errors.push(err('DECIMAL_COMMA', 'A number has a comma in a semicolon file. Use a point for decimals.', { row: line, field: 'qty' })); bad = true; q = { value: 0 }; }
      else {
        q = parseMilli(qt.text);
        if (q.error) { errors.push(err('BAD_QTY', 'Quantity: ' + q.error, { row: line, field: 'qty' })); bad = true; }
        else if (q.value < 0) { errors.push(err('NEGATIVE_QTY', 'Quantity is negative.', { row: line, field: 'qty' })); bad = true; }
        else if (counted && q.value % 1000 !== 0) { errors.push(err('FRACTIONAL_QTY', 'A counted unit needs a whole quantity.', { row: line, field: 'qty' })); bad = true; }
      }
      var rate = null;
      if (g('rate').trim() !== '') {
        var rt = numberText(g('rate'), t.delimiter);
        if (rt.error) { errors.push(err('DECIMAL_COMMA', 'A number has a comma in a semicolon file. Use a point for decimals.', { row: line, field: 'rate' })); bad = true; }
        else {
          var rp = parsePaise(rt.text);
          if (rp.error) { errors.push(err('BAD_RATE', 'Rate: ' + rp.error, { row: line, field: 'rate' })); bad = true; }
          else if (rp.value < 0) { errors.push(err('NEGATIVE_RATE', 'Rate is negative.', { row: line, field: 'rate' })); bad = true; }
          else rate = rp.value;
        }
      }
      var gst = null;
      if (g('gst').trim() !== '') {
        var gs = g('gst').replace('%', '').trim();
        if (!/^\d{1,2}(\.0+)?$/.test(gs) || [0, 5, 12, 18, 28].indexOf(+gs) < 0) { errors.push(err('BAD_GST', 'GST rate must be 0, 5, 12, 18 or 28.', { row: line, field: 'gst' })); bad = true; }
        else gst = +gs;
      }
      if (!bad) {
        k = code.value.toUpperCase();
        if (seen[k]) { errors.push(err('DUPLICATE_CODE', 'The part code appears twice in the file.', { row: line, field: 'code', firstRow: seen[k] })); bad = true; }
        else seen[k] = line;
      }
      if (!bad) out.push({ row: line, code: code.value, name: name.value, qtyMilli: q.value, unit: unit, ratePaise: rate, gstPercent: gst, gstRateBp: gst === null ? null : gst * 100 });
    }
    if (errors.length) return { ok: false, errors: errors, warnings: warnings, rows: [], diff: null, applied: false };
    var diff = { add: [], change: [], same: [], notInFile: [] }, ex = nul(), e, i;
    var list = Array.isArray(existing) ? existing : [];
    for (e = 0; e < list.length; e++) if (list[e] && typeof list[e].code === 'string') ex[list[e].code.toUpperCase()] = list[e];
    var inFile = nul();
    for (i = 0; i < out.length; i++) {
      var key = out[i].code.toUpperCase(), cur = ex[key];
      inFile[key] = true;
      if (!cur) { diff.add.push(out[i].code); continue; }
      var curQty = existingQtyMilli(cur);
      if (curQty === out[i].qtyMilli && (out[i].ratePaise === null || cur.ratePaise === out[i].ratePaise)) diff.same.push(out[i].code);
      else diff.change.push({ code: out[i].code, qtyFrom: curQty, qtyTo: out[i].qtyMilli, rateFrom: cur.ratePaise === undefined ? null : cur.ratePaise, rateTo: out[i].ratePaise });
    }
    for (var ek in ex) if (!inFile[ek]) diff.notInFile.push({ code: ex[ek].code, qtyFrom: existingQtyMilli(ex[ek]) });
    return { ok: true, errors: [], warnings: warnings, rows: out, diff: diff, applied: false };
  }

  // ---------- CCPT reconciliation ----------
  // opts (optional): { from, to } as YYYY-MM-DD. Without it the period is the first to last date found in the file.
  // Only bills inside the period can be reported as missing in CCPT. A file with no dates has no period (warning NO_PERIOD).
  function reconcileCcpt(text, bills, opts) {
    var t = readTable(text, SRC_CCPT_HEADERS, ['invoiceNo', 'amount']);
    if (!t.ok) return { ok: false, errors: t.errors, warnings: [], results: [], summary: null };
    var errors = t.errors.slice(), warnings = [], file = [], seen = nul(), badNos = nul(), r;
    var from = null, to = null, given = false, o = opts || {};
    if (o.from !== undefined || o.to !== undefined) {
      var pf = parseDate(o.from), pt = parseDate(o.to);
      if (pf.error || pt.error || pf.value > pt.value) errors.push(err('BAD_PERIOD', 'The period needs a real from date and a to date that is not earlier.'));
      else { from = pf.value; to = pt.value; given = true; }
    }
    for (r = 0; r < t.rows.length; r++) {
      var line = t.rows[r].line, raw = t.rows[r].cells, bad = false;
      var noT = cleanText(cell(raw, t.idx.invoiceNo), SRC_NO_MAX, line, 'invoiceNo', warnings, 'code');
      if (noT.error) { errors.push(noT.error); continue; }
      var no = normInvoiceNo(noT.value);
      if (no === '') { errors.push(err('EMPTY', 'The invoice number is empty.', { row: line, field: 'invoiceNo' })); continue; }
      var amT = numberText(cell(raw, t.idx.amount), t.delimiter), am = null;
      if (amT.error) { errors.push(err('DECIMAL_COMMA', 'A number has a comma in a semicolon file. Use a point for decimals.', { row: line, field: 'amount' })); bad = true; }
      else {
        am = parsePaise(amT.text);
        if (am.error) { errors.push(err('BAD_AMOUNT', 'Amount: ' + am.error, { row: line, field: 'amount' })); bad = true; }
      }
      var dt = null;
      if (cell(raw, t.idx.date).trim() !== '') {
        var dp = parseDate(cell(raw, t.idx.date));
        if (dp.error) { errors.push(err('BAD_DATE', 'Date: ' + dp.error, { row: line, field: 'date' })); bad = true; }
        else dt = dp.value;
      }
      if (bad) { badNos[no] = true; continue; }
      if (seen[no]) { errors.push(err('DUPLICATE_IN_FILE', 'The invoice number appears twice in the CCPT file.', { row: line, firstRow: seen[no] })); continue; }
      seen[no] = line;
      file.push({ row: line, no: no, amountPaise: am.value, date: dt });
    }
    var guessed = false;
    if (!given) {
      for (r = 0; r < file.length; r++) if (file[r].date) {
        if (from === null || file[r].date < from) from = file[r].date;
        if (to === null || file[r].date > to) to = file[r].date;
      }
      if (from === null) warnings.push(err('NO_PERIOD', 'The file has no dates, so bills of every date are compared.'));
      else {
        // A missing bill on the first or last day of the file would shrink a period taken from the file itself, so the guess is
        // widened to whole calendar months, and a run with a guessed period is never clean. Pass the month the user picked.
        var ty = +to.slice(0, 4), tm = +to.slice(5, 7);
        from = from.slice(0, 7) + '-01';
        to = to.slice(0, 7) + '-' + pad(new Date(Date.UTC(ty, tm, 0)).getUTCDate());
        guessed = true;
        warnings.push(err('PERIOD_GUESSED', 'No period was given, so whole calendar months around the file dates were used. Pass the month the file is for.'));
      }
    } else {
      for (r = 0; r < file.length; r++) if (file[r].date && (file[r].date < from || file[r].date > to)) warnings.push(err('OUTSIDE_PERIOD', 'A file row is dated outside the period.', { row: file[r].row }));
    }
    var inPeriod = function (d) { return from === null || d === null || (d >= from && d <= to); };

    var byNo = nul(), b, list = Array.isArray(bills) ? bills : [], withoutNumber = [], cancelled = 0, outside = 0;
    for (b = 0; b < list.length; b++) {
      var bill = list[b];
      if (!bill || typeof bill !== 'object') continue;
      var bi = bill.billedIn !== undefined && bill.billedIn !== null ? String(bill.billedIn).toUpperCase() : (bill.mode === 'NOT_IN_CCPT' ? 'SAAGAR' : 'CCPT');
      if (bi === 'SAAGAR') continue;
      if (bi !== 'CCPT') { warnings.push(err('BILLED_IN_UNKNOWN', 'A bill has an unknown billed-in value and was left out.')); continue; }
      if (String(bill.status).toUpperCase() === 'CANCELLED') { cancelled++; continue; }
      var bn = normInvoiceNo(bill.ccptInvoiceNo), ref = safeRef(bill.no);
      if (bn === '') { withoutNumber.push(ref); continue; }
      if (!isInt(bill.totalPaise)) { errors.push(err('BAD_APP_TOTAL', 'An app bill has no valid total in paise.', { invoiceNo: bn, appInvoiceNo: ref })); continue; }
      var rawDate = bill.date || bill.docDate || bill.invoiceDate, pd = rawDate ? parseDate(rawDate) : { error: 'EMPTY' };
      var item = { ref: ref, jobId: safeRef(bill.jobId), totalPaise: bill.totalPaise, date: pd.error ? null : pd.value };
      if (!byNo[bn]) byNo[bn] = [];
      byNo[bn].push(item);
    }
    var results = [], count = { MATCHED: 0, ROUND_OFF: 0, AMOUNT_DIFF: 0, MISSING_IN_APP: 0, MISSING_IN_CCPT: 0, DATE_DIFF: 0, DUPLICATE_IN_APP: 0, FILE_ROW_BAD: 0 };
    var used = nul();
    for (r = 0; r < file.length; r++) {
      var f = file[r], arr = byNo[f.no], st, diffPaise = null, dateDiff = false, a = null;
      if (arr && arr.length > 1) {
        st = 'DUPLICATE_IN_APP'; used[f.no] = true;
        results.push({ row: f.row, invoiceNo: f.no, status: st, ccptPaise: f.amountPaise, appPaise: null, diffPaise: null, dateDiff: false, appInvoiceNo: '', appInvoiceNos: arr.map(function (x) { return x.ref; }), jobId: '' });
        count[st]++;
        continue;
      }
      if (!arr) st = 'MISSING_IN_APP';
      else {
        a = arr[0]; used[f.no] = true;
        diffPaise = f.amountPaise - a.totalPaise;
        dateDiff = !!(f.date && a.date && f.date !== a.date);
        if (Math.abs(diffPaise) >= SRC_ROUNDOFF_PAISE) st = 'AMOUNT_DIFF';
        else if (dateDiff) st = 'DATE_DIFF';
        else st = diffPaise === 0 ? 'MATCHED' : 'ROUND_OFF';
      }
      count[st]++;
      results.push({ row: f.row, invoiceNo: f.no, status: st, ccptPaise: f.amountPaise, appPaise: a ? a.totalPaise : null, diffPaise: diffPaise, dateDiff: dateDiff, appInvoiceNo: a ? a.ref : '', jobId: a ? a.jobId : '' });
    }
    for (var n in byNo) {
      if (used[n]) continue;
      var group = byNo[n], any = false, gi;
      for (gi = 0; gi < group.length; gi++) if (inPeriod(group[gi].date)) any = true;
      if (!any) { outside++; continue; }
      var s2;
      if (badNos[n]) s2 = 'FILE_ROW_BAD';
      else if (group.length > 1) s2 = 'DUPLICATE_IN_APP';
      else s2 = 'MISSING_IN_CCPT';
      count[s2]++;
      results.push({ row: null, invoiceNo: n, status: s2, ccptPaise: null, appPaise: group.length > 1 ? null : group[0].totalPaise, diffPaise: null, dateDiff: false,
        appInvoiceNo: group.length > 1 ? '' : group[0].ref, appInvoiceNos: group.length > 1 ? group.map(function (x) { return x.ref; }) : undefined, jobId: group.length > 1 ? '' : group[0].jobId });
      if (results[results.length - 1].appInvoiceNos === undefined) delete results[results.length - 1].appInvoiceNos;
    }
    // Owner decision 2026-12-05: "Count round-off as not clean". ROUND_OFF keeps its status but is never clean.
    var notClean = count.ROUND_OFF + count.AMOUNT_DIFF + count.MISSING_IN_APP + count.MISSING_IN_CCPT + count.DATE_DIFF + count.DUPLICATE_IN_APP + count.FILE_ROW_BAD;
    return {
      ok: errors.length === 0, errors: errors, warnings: warnings, results: results,
      summary: { counts: count, fileRows: file.length, billsWithoutNumber: withoutNumber.length, billsWithoutNumberList: withoutNumber, cancelledSkipped: cancelled,
        outsidePeriodSkipped: outside, period: { from: from, to: to, given: given, guessed: guessed }, clean: errors.length === 0 && notClean === 0 && !guessed },
      applied: false
    };
  }

  return {
    parseCsv: parseCsv, parsePaise: parsePaise, parseMilli: parseMilli, parseDate: parseDate,
    checkStockFile: checkStockFile, reconcileCcpt: reconcileCcpt,
    limits: { maxRows: SRC_MAX_ROWS, maxChars: SRC_MAX_CHARS, roundOffPaise: SRC_ROUNDOFF_PAISE }
  };
});
