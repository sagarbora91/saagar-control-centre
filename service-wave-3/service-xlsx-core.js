(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SaagarServiceXlsxCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Service Phase 3: read the first sheet of an .xlsx file into rows, so the CSV stock check can use it.
  // STANDALONE (2026-12-05), not wired into the app. BUILT ON NO REAL FILE: the real CCPT layout has not been seen.
  // The zip library is PASSED IN by the caller (the repo already ships www/jszip.min.js, JSZip 3.10.1); this file adds no
  // dependency, uses no Node-only API, writes nothing, and makes no network call.
  // An .xlsx file is untrusted. It is refused if it is too big, has too many parts, holds macros or external links, carries
  // an XML DOCTYPE or ENTITY, or UNPACKS to more than the limit. The unpacked size is counted as the bytes really come out
  // (the size a file declares about itself is not trusted), and unpacking stops at the limit.
  // The XML is scanned with indexOf, never with a backtracking pattern over the whole file, so a broken file cannot freeze the app.
  // Columns that look like customer data (name, mobile, e-mail, address) are refused: the output must not hold personal data.
  // The check reads the header row only (known limit: a remark in a data row holding a name or mobile is not caught; the recon core
  // never reads such columns). The error gives the cell position, never cell text.
  // Formula cells are read as their saved result and counted in a warning; a formula is never run.
  // Result: {ok, errors, warnings, sheetName, rows, rowNumbers, csv}. rows are arrays of text. No cell content is put in an error text.
  // The promise from readXlsx never rejects: every failure is a result with ok:false.

  var XL_MAX_BYTES = 8 * 1024 * 1024;
  var XL_MAX_PARTS = 200;
  var XL_MAX_PART_BYTES = 12 * 1024 * 1024;
  var XL_MAX_TOTAL_BYTES = 30 * 1024 * 1024;
  var XL_MAX_ROWS = 5001;
  var XL_MAX_COLS = 60;
  var XL_MAX_STRINGS = 100000;
  var XL_BUILTIN_DATE = [14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58];
  var XL_CUSTOMER_HEADER = /customer|cust\b|client|party|name of|^name$|mobile|\bmob\b|phone|\bph\b|cell ?no|contact|e-?mail|address|buyer/i;
  var XL_HEADER_ROWS = 10;

  function err(code, message, extra) {
    var o = { code: code, message: message };
    if (extra) for (var k in extra) o[k] = extra[k];
    return o;
  }
  function fail(code, message, extra) { return { ok: false, errors: [err(code, message, extra)], warnings: [], sheetName: null, rows: [], rowNumbers: [], csv: '' }; }
  function malformed() { var e = new Error('malformed'); e.malformed = true; return e; }

  function attrs(s) {
    var o = {}, re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, m;
    while ((m = re.exec(s)) !== null) o[m[1]] = m[2] !== undefined ? m[2] : m[3];
    return o;
  }
  function decode(s) {
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, function (all, e) {
      if (e === 'amp') return '&'; if (e === 'lt') return '<'; if (e === 'gt') return '>'; if (e === 'quot') return '"'; if (e === 'apos') return "'";
      var n = e.charAt(1) === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!isFinite(n) || n < 0 || n > 0x10FFFF || (n >= 0xD800 && n <= 0xDFFF)) return '';
      return String.fromCodePoint(n);
    });
  }
  function unsafeXml(x) { return /<!DOCTYPE|<!ENTITY/i.test(x); }

  // The namespace prefix (like "x:") the file puts before a tag name; '' when none.
  function prefixOf(xml, name) {
    var m = new RegExp('<([A-Za-z_][\\w.-]*:)?' + name + '[\\s>/]').exec(xml);
    return m && m[1] ? m[1] : '';
  }
  // Calls fn(attributeText, innerText) for each <prefix+name ...> element, left to right, in one pass. Throws if one is never closed.
  function eachEl(xml, prefix, name, fn) {
    var open = '<' + prefix + name, close = '</' + prefix + name + '>', pos = 0, at, after, gt, ch, selfClosed, end;
    for (;;) {
      at = xml.indexOf(open, pos);
      if (at < 0) return;
      after = at + open.length; ch = xml.charAt(after);
      if (!(ch === ' ' || ch === '>' || ch === '/' || ch === '\t' || ch === '\r' || ch === '\n')) { pos = after; continue; }
      gt = xml.indexOf('>', after);
      if (gt < 0) throw malformed();
      selfClosed = xml.charAt(gt - 1) === '/';
      if (selfClosed) { fn(xml.slice(after, gt - 1), ''); pos = gt + 1; continue; }
      end = xml.indexOf(close, gt + 1);
      if (end < 0) throw malformed();
      fn(xml.slice(after, gt), xml.slice(gt + 1, end));
      pos = end + close.length;
    }
  }
  // The text inside the <t> parts of a string item. Phonetic parts are skipped. A self-closed <t/> is empty.
  function textOf(xml, prefix) {
    var out = '', pos = 0, t = '<' + prefix + 't', rph = '<' + prefix + 'rPh', at, ch, gt, end, s;
    for (;;) {
      at = xml.indexOf('<', pos);
      if (at < 0) return out;
      if (xml.substr(at, rph.length) === rph && /[\s>\/]/.test(xml.charAt(at + rph.length))) {
        end = xml.indexOf('</' + prefix + 'rPh>', at);
        if (end < 0) throw malformed();
        pos = end + rph.length + 3; continue;
      }
      if (xml.substr(at, t.length) === t) {
        ch = xml.charAt(at + t.length);
        if (ch === '>' || ch === ' ' || ch === '/') {
          gt = xml.indexOf('>', at);
          if (gt < 0) throw malformed();
          if (xml.charAt(gt - 1) === '/') { pos = gt + 1; continue; }
          end = xml.indexOf('</' + prefix + 't>', gt);
          if (end < 0) throw malformed();
          s = xml.slice(gt + 1, end); out += decode(s); pos = end + t.length + 3; continue;
        }
      }
      pos = at + 1;
    }
  }

  function colIndex(ref) {
    var m = /^([A-Z]{1,3})(\d+)$/.exec(ref || '');
    if (!m) return null;
    var c = 0, i;
    for (i = 0; i < m[1].length; i++) c = c * 26 + (m[1].charCodeAt(i) - 64);
    return { col: c - 1, row: parseInt(m[2], 10) - 1 };
  }

  function sharedStrings(xml) {
    if (!xml) return { list: [] };
    if (unsafeXml(xml)) return { error: 'UNSAFE_XML' };
    var p = prefixOf(xml, 'si'), list = [], tooMany = false;
    eachEl(xml, p, 'si', function (a, inner) {
      if (tooMany) return;
      list.push(inner ? textOf(inner, p) : '');
      if (list.length > XL_MAX_STRINGS) tooMany = true;
    });
    return tooMany ? { error: 'TOO_MANY_STRINGS' } : { list: list };
  }

  // kind[i]: 'date', 'pct' or '' for each cell style i.
  function styleKinds(xml) {
    var res = { kind: [], date1904: false };
    if (!xml) return res;
    var p = prefixOf(xml, 'numFmt'), custom = {};
    eachEl(xml, p, 'numFmt', function (a) { var o = attrs(a); custom[o.numFmtId] = decode(o.formatCode || ''); });
    var px = prefixOf(xml, 'cellXfs'), block = null;
    eachEl(xml, px, 'cellXfs', function (a, inner) { if (block === null) block = inner; });
    if (block === null) return res;
    var pxf = prefixOf(block, 'xf');
    eachEl(block, pxf, 'xf', function (a) {
      var id = parseInt(attrs(a).numFmtId, 10), k = '';
      if (XL_BUILTIN_DATE.indexOf(id) >= 0) k = 'date';
      else if (id === 9 || id === 10) k = 'pct';
      else if (custom[id] !== undefined) {
        var code = custom[id].replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
        if (/[dy]/i.test(code)) k = 'date'; else if (code.indexOf('%') >= 0) k = 'pct';
      }
      res.kind.push(k);
    });
    return res;
  }

  function serialToDate(n, date1904) {
    var whole = Math.floor(n), base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
    if (!isFinite(whole) || whole < 1 || whole > 80000) return null;
    var x = new Date(base + whole * 86400000), y = x.getUTCFullYear();
    if (y < 2000 || y > 2100) return null;
    return y + '-' + (x.getUTCMonth() + 1 < 10 ? '0' : '') + (x.getUTCMonth() + 1) + '-' + (x.getUTCDate() < 10 ? '0' : '') + x.getUTCDate();
  }
  // Excel shows at most 15 significant digits: 1234.5600000000001 is 1234.56.
  function fifteen(n) {
    var s = n.toPrecision(15);
    if (s.indexOf('e') >= 0) s = Math.abs(n) < 1 ? n.toFixed(12) : n.toFixed(0);
    if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s === '-0' ? '0' : s;
  }
  // Returns {text, long}. long: more than 15 digits in the whole part, or a big exponent (a code stored as a number).
  function plainNumber(v) {
    if (!/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v)) return { text: v, long: false };
    var n = Number(v);
    if (!isFinite(n)) return { text: v, long: false };
    var intPart = v.split(/[eE.]/)[0].replace('-', '');
    var big = intPart.length > 15 || /[eE]\+?\d{2,}/.test(v) && Math.abs(n) >= 1e15;
    return { text: fifteen(n), long: big };
  }

  // sheetXml -> {rows, rowNumbers, warnings} or {error}
  function sheetRows(xml, strings, styles, sstPrefix) {
    if (unsafeXml(xml)) return { error: err('UNSAFE_XML', 'The sheet holds an XML DOCTYPE or ENTITY and was refused.') };
    var warnings = [], formulas = 0, dropTime = false, longNums = 0, hidden = false, rows = [], maxRow = -1, seq = -1, problem = null;
    var p = prefixOf(xml, 'row'), pc = prefixOf(xml, 'c');
    eachEl(xml, p, 'row', function (rowAttr, rowInner) {
      if (problem) return;
      var ra = attrs(rowAttr);
      seq = ra.r ? parseInt(ra.r, 10) - 1 : seq + 1;
      if (!(seq >= 0)) { problem = err('TOO_MANY_ROWS', 'The sheet has a bad row number.'); return; }
      if (ra.hidden === '1' || ra.hidden === 'true') hidden = true;
      if (!rowInner) return;
      var nextCol = 0, row = rows[seq] || [], rowNo = seq;
      eachEl(rowInner, pc, 'c', function (cAttr, inner) {
        if (problem) return;
        var ca = attrs(cAttr), pos = ca.r ? colIndex(ca.r) : null, col = pos ? pos.col : nextCol;
        nextCol = col + 1;
        var t = ca.t || 'n', val = '', pi = prefixOf(inner, 'v'), vm = null, vv;
        if (/<(?:[A-Za-z_][\w.-]*:)?f[\s>\/]/.test(inner)) formulas++;
        eachEl(inner, pi, 'v', function (a, x) { if (vm === null) vm = x; });
        if (t === 's') {
          if (vm === null) return;
          var si = parseInt(vm, 10);
          if (!(si >= 0 && si < strings.length)) { problem = err('BAD_SHARED_STRING', 'A cell points to a text that does not exist.'); return; }
          val = strings[si];
        } else if (t === 'inlineStr') {
          var pis = prefixOf(inner, 'is'), isInner = null;
          eachEl(inner, pis, 'is', function (a, x) { if (isInner === null) isInner = x; });
          val = isInner ? textOf(isInner, pis) : '';
        } else if (vm === null) { return; }
        else if (t === 'str') { val = decode(vm); }
        else if (t === 'b') { val = vm.trim() === '1' ? 'TRUE' : 'FALSE'; }
        else if (t === 'e') { warnings.push(err('CELL_ERROR', 'A cell holds a spreadsheet error and was read as empty.', { row: rowNo + 1 })); return; }
        else if (t === 'd') { val = decode(vm).slice(0, 10); }
        else {
          var raw = decode(vm).trim(), sIdx = ca.s === undefined ? -1 : parseInt(ca.s, 10), kind = styles.kind[sIdx] || '';
          if (kind === 'date' && /^-?\d+(\.\d+)?$/.test(raw)) {
            var dt = serialToDate(parseFloat(raw), styles.date1904);
            if (dt) { val = dt; if (parseFloat(raw) % 1 !== 0) dropTime = true; }
            else { val = raw; warnings.push(err('DATE_OUT_OF_RANGE', 'A date cell is outside 2000 to 2100 and was kept as a number.', { row: rowNo + 1 })); }
          } else if (kind === 'pct' && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(raw)) {
            val = fifteen(Number(raw) * 100);
          } else {
            var pn = plainNumber(raw); val = pn.text; if (pn.long) longNums++;
          }
        }
        if (val === '') return; // an empty or only-formatted cell takes no place
        if (col >= XL_MAX_COLS) { problem = err('TOO_MANY_COLUMNS', 'The sheet has too many columns (limit ' + XL_MAX_COLS + ').'); return; }
        if (rowNo >= XL_MAX_ROWS) { problem = err('TOO_MANY_ROWS', 'The sheet has too many rows (limit ' + (XL_MAX_ROWS - 1) + ').'); return; }
        row[col] = val;
        rows[rowNo] = row;
        if (rowNo > maxRow) maxRow = rowNo;
      });
    });
    if (problem) return { error: problem };
    var width = 0, r, c, out = [], nums = [];
    for (r = 0; r <= maxRow; r++) if (rows[r] && rows[r].length > width) width = rows[r].length;
    for (r = 0; r <= maxRow; r++) {
      if (!rows[r]) continue;
      var dense = [];
      for (c = 0; c < width; c++) dense.push(rows[r][c] === undefined ? '' : rows[r][c]);
      out.push(dense); nums.push(r + 1);
    }
    if (formulas) warnings.push(err('FORMULA_RESULTS', formulas + ' formula cell(s) were read as their saved result. No formula was run.', { count: formulas }));
    if (dropTime) warnings.push(err('TIME_DROPPED', 'A date cell had a time of day; only the date was kept.'));
    if (longNums) warnings.push(err('LONG_NUMBER', longNums + ' number cell(s) have more than 15 digits and may have lost digits. Format code columns as text in Excel.', { count: longNums }));
    if (hidden) warnings.push(err('HIDDEN_ROWS', 'The sheet has hidden rows. They were read like the others.'));
    if (xml.indexOf('<' + prefixOf(xml, 'mergeCell') + 'mergeCell') >= 0) warnings.push(err('MERGED_CELLS', 'The sheet has merged cells. Only the first cell of a merge holds the value.'));
    return { rows: out, rowNumbers: nums, warnings: warnings };
  }

  function plainNumberText(v) { return /^[+-]?\d+(\.\d+)?$/.test(v); }
  // A cell that starts with = + - @ and is not a plain number gets a leading apostrophe so a spreadsheet will not run it.
  function toCsv(rows) {
    var lines = [];
    for (var r = 0; r < rows.length; r++) {
      var cells = [];
      for (var c = 0; c < rows[r].length; c++) {
        var v = String(rows[r][c] == null ? '' : rows[r][c]);
        if (/^[=+\-@]/.test(v) && !plainNumberText(v)) v = "'" + v;
        cells.push(/[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
      }
      lines.push(cells.join(','));
    }
    return lines.join('\n') + (lines.length ? '\n' : '');
  }

  function pickSheet(wb, o) {
    var sheets = [], p = prefixOf(wb, 'sheet');
    eachEl(wb, p, 'sheet', function (a) { var x = attrs(a); sheets.push({ name: decode(x.name || ''), rid: x['r:id'] || x.id, hidden: x.state === 'hidden' || x.state === 'veryHidden' }); });
    for (var i = 0; i < sheets.length; i++) if (o.sheetName !== undefined ? sheets[i].name === o.sheetName : !sheets[i].hidden) return sheets[i];
    return null;
  }
  function sheetTarget(rels, rid) {
    var target = null, p = prefixOf(rels, 'Relationship');
    eachEl(rels, p, 'Relationship', function (a) { var x = attrs(a); if (x.Id === rid) target = x.Target; });
    return target;
  }
  function targetPath(target) {
    if (!target) return { error: 'NOT_XLSX' };
    if (/^[a-z]+:/i.test(target) || /(^|\/)\.\.(\/|$)/.test(target)) return { error: 'BAD_PATH' };
    return { path: target.charAt(0) === '/' ? target.slice(1) : 'xl/' + target };
  }

  // Title rows can sit above the header, so the first 10 rows are checked, every text cell of them. Long cells and plain numbers are
  // not headers and are skipped. A bare "Name" header is refused too (opts.allowHeaders lets a known part-name header through).
  // The customer words are matched against the HEADER ROW only: the first of the first 10 rows that has two or more text cells and
  // a known stock or CCPT header (code, invoice no, qty, amount and so on). Title rows above it are skipped, and data rows are never
  // matched, so a part called "Phone case" is fine. KNOWN LIMIT: a remark cell in a data row that holds a name or a mobile number is
  // not caught here; the recon core does not read such columns. If no header row is found, the first 10 rows are all checked.
  // The error carries the cell position only (like B2), never any cell text.
  var XL_KNOWN_HEADERS = ['code', 'part code', 'partcode', 'item code', 'itemcode', 'sku', 'part no', 'part number', 'invoice no', 'invoice number', 'inv no', 'invoice', 'bill no', 'voucher no',
    'qty', 'quantity', 'stock', 'on hand', 'closing stock', 'amount', 'total', 'invoice total', 'net amount', 'grand total', 'unit', 'uom', 'rate', 'price', 'unit price', 'cost', 'purchase rate', 'gst', 'gst %', 'gst rate', 'tax %', 'date', 'invoice date', 'bill date', 'description', 'item name', 'part name'];
  function colLetters(c) { var s = ''; c++; while (c > 0) { var m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; }
  function isHeaderText(h) { return h !== '' && h.length <= 40 && !/^[+-]?[0-9.,]+$/.test(h); }
  function customerHeader(rows, rowNumbers, o) {
    var allow = Array.isArray(o.allowHeaders) ? o.allowHeaders.map(function (h) { return String(h).trim().toLowerCase(); }) : [];
    var limit = Math.min(rows.length, XL_HEADER_ROWS), headerRow = -1, r, c;
    for (r = 0; r < limit && headerRow < 0; r++) {
      var texts = 0, known = false;
      for (c = 0; c < rows[r].length; c++) {
        var t = String(rows[r][c]).trim();
        if (!isHeaderText(t)) continue;
        texts++;
        if (XL_KNOWN_HEADERS.indexOf(t.toLowerCase().replace(/\s+/g, ' ')) >= 0) known = true;
      }
      if (texts >= 2 && known) headerRow = r;
    }
    for (r = headerRow >= 0 ? headerRow : 0; r < (headerRow >= 0 ? headerRow + 1 : limit); r++) {
      for (c = 0; c < rows[r].length; c++) {
        var h = String(rows[r][c]).trim();
        if (isHeaderText(h) && XL_CUSTOMER_HEADER.test(h) && allow.indexOf(h.toLowerCase()) < 0) return colLetters(c) + (rowNumbers && rowNumbers[r] ? rowNumbers[r] : r + 1);
      }
    }
    return null;
  }

  // parts: {workbook, rels, sharedStrings?, styles?, sheets:{path:xml}}. Sync and pure. opts: {sheetName, allowHeaders}
  function readParts(parts, opts) {
    var o = opts || {}, wb = parts && parts.workbook;
    if (typeof wb !== 'string' || typeof parts.rels !== 'string') return fail('NOT_XLSX', 'The file is not a normal .xlsx workbook.');
    if (unsafeXml(wb) || unsafeXml(parts.rels)) return fail('UNSAFE_XML', 'The workbook holds an XML DOCTYPE or ENTITY and was refused.');
    try {
      var pick = pickSheet(wb, o);
      if (!pick) return fail('NO_SHEET', o.sheetName !== undefined ? 'The named sheet was not found.' : 'The workbook has no visible sheet.');
      var tp = targetPath(sheetTarget(parts.rels, pick.rid));
      if (tp.error === 'BAD_PATH') return fail('BAD_PATH', 'A sheet path in the workbook is not allowed.');
      if (tp.error) return fail('NOT_XLSX', 'The sheet has no file in the workbook.');
      var sheetXml = parts.sheets && parts.sheets[tp.path];
      if (typeof sheetXml !== 'string') return fail('NOT_XLSX', 'The sheet file is missing from the workbook.');
      var ss = sharedStrings(parts.sharedStrings);
      if (ss.error) return fail(ss.error, ss.error === 'UNSAFE_XML' ? 'The text list holds an XML DOCTYPE or ENTITY and was refused.' : 'The workbook has too many texts.');
      var st = styleKinds(typeof parts.styles === 'string' && !unsafeXml(parts.styles) ? parts.styles : '');
      var wp = /<(?:[A-Za-z_][\w.-]*:)?workbookPr\b([^>]*?)\/?>/.exec(wb);
      if (wp && /date1904\s*=\s*["'](1|true)["']/.test(wp[1])) st.date1904 = true;
      var sr = sheetRows(sheetXml, ss.list, st);
      if (sr.error) return { ok: false, errors: [sr.error], warnings: [], sheetName: pick.name, rows: [], rowNumbers: [], csv: '' };
      if (!sr.rows.length) return { ok: false, errors: [err('NO_ROWS', 'The sheet has no data.')], warnings: sr.warnings, sheetName: pick.name, rows: [], rowNumbers: [], csv: '' };
      var cust = customerHeader(sr.rows, sr.rowNumbers, o);
      if (cust !== null) return { ok: false, errors: [err('CUSTOMER_COLUMN', 'A column looks like customer data and the file was refused. Remove it and try again.', { cell: cust })], warnings: [], sheetName: pick.name, rows: [], rowNumbers: [], csv: '' };
      return { ok: true, errors: [], warnings: sr.warnings, sheetName: pick.name, rows: sr.rows, rowNumbers: sr.rowNumbers, csv: toCsv(sr.rows) };
    } catch (e) {
      return fail('MALFORMED_XML', 'The workbook XML is broken and the file was refused.');
    }
  }

  // Unpack one part and stop as soon as the bytes that really come out pass the limit.
  // Resolves {text} or {tooBig:true} or {bad:true}; never rejects.
  function readPart(zipObj, limit) {
    return new Promise(function (resolve) {
      var chunks = [], total = 0, done = false, h;
      try { h = zipObj.internalStream('uint8array'); } catch (e) { resolve({ bad: true }); return; }
      h.on('data', function (chunk) {
        if (done) return;
        total += chunk.length;
        if (total > limit) { done = true; try { h.pause(); } catch (e) { /* stopped anyway */ } resolve({ tooBig: true }); return; }
        chunks.push(chunk);
      });
      h.on('error', function () { if (!done) { done = true; resolve({ bad: true }); } });
      h.on('end', function () {
        if (done) return;
        done = true;
        try {
          var all = new Uint8Array(total), at = 0, i;
          for (i = 0; i < chunks.length; i++) { all.set(chunks[i], at); at += chunks[i].length; }
          resolve({ text: new TextDecoder('utf-8').decode(all), size: total });
        } catch (e) { resolve({ bad: true }); }
      });
      h.resume();
    });
  }

  // bytes: Uint8Array. JSZip: the library constructor passed in by the caller. Returns a Promise of the result; it never rejects.
  function readXlsx(bytes, JSZip, opts) {
    var o = opts || {};
    if (!bytes || typeof bytes === 'string' || typeof bytes.length !== 'number') return Promise.resolve(fail('NOT_BYTES', 'The file bytes are missing.'));
    if (bytes.length > XL_MAX_BYTES) return Promise.resolve(fail('TOO_BIG', 'The file is too big (limit ' + (XL_MAX_BYTES / 1048576) + ' MB).'));
    if (!JSZip || typeof JSZip.loadAsync !== 'function') return Promise.resolve(fail('NO_ZIP_LIBRARY', 'The zip library was not given.'));
    if (typeof TextDecoder === 'undefined') return Promise.resolve(fail('NO_TEXT_DECODER', 'This device cannot read the file text.'));
    if (!(bytes[0] === 0x50 && bytes[1] === 0x4B)) return Promise.resolve(fail('NOT_XLSX', 'The file is not an .xlsx file (it may be an old .xls file or an encrypted one).'));
    var budget = XL_MAX_TOTAL_BYTES;
    function load(zip, name) {
      if (!zip.files[name]) return Promise.resolve({ missing: true });
      return readPart(zip.files[name], Math.min(XL_MAX_PART_BYTES, budget)).then(function (r) {
        if (r.text !== undefined) budget -= r.size;
        return r;
      });
    }
    function refusal(r, what) {
      if (r.tooBig) return fail('PART_TOO_BIG', 'A part of the file is too big when unpacked.');
      return fail('NOT_XLSX', 'The ' + what + ' of the file could not be read.');
    }
    return JSZip.loadAsync(bytes).then(function (zip) {
      var names = Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir; }), total = 0, i;
      if (names.length > XL_MAX_PARTS) return fail('TOO_MANY_PARTS', 'The file has too many parts.');
      for (i = 0; i < names.length; i++) {
        var n = names[i], low = n.toLowerCase();
        if (/^\//.test(n) || /(^|\/)\.\.(\/|$)/.test(n) || n.indexOf('\\') >= 0) return fail('BAD_PATH', 'A part of the file has a path that is not allowed.');
        if (low.indexOf('vbaproject') >= 0) return fail('HAS_MACROS', 'The file holds macros and was refused.');
        if (low.indexOf('externallinks/') >= 0) return fail('HAS_EXTERNAL_LINKS', 'The file links to other files and was refused.');
        // First gate only: the size a file declares about itself. The real check is the counted bytes in readPart.
        var d = zip.files[n]._data, size = d && typeof d.uncompressedSize === 'number' ? d.uncompressedSize : null;
        if (size === null) return fail('UNKNOWN_SIZE', 'The unpacked size of a part could not be checked.');
        if (size > XL_MAX_PART_BYTES) return fail('PART_TOO_BIG', 'A part of the file is too big when unpacked.');
        total += size;
        if (total > XL_MAX_TOTAL_BYTES) return fail('UNPACKED_TOO_BIG', 'The file is too big when unpacked.');
      }
      if (!zip.files['xl/workbook.xml'] || !zip.files['xl/_rels/workbook.xml.rels']) return fail('NOT_XLSX', 'The file is not a normal .xlsx workbook.');
      var parts = { workbook: null, rels: null, sharedStrings: null, styles: null, sheets: {} };
      return load(zip, 'xl/workbook.xml').then(function (r) {
        if (r.text === undefined) return refusal(r, 'workbook');
        parts.workbook = r.text;
        return load(zip, 'xl/_rels/workbook.xml.rels').then(function (r2) {
          if (r2.text === undefined) return refusal(r2, 'workbook');
          parts.rels = r2.text;
          return load(zip, 'xl/sharedStrings.xml').then(function (r3) {
            if (r3.text === undefined && !r3.missing) return refusal(r3, 'text list');
            parts.sharedStrings = r3.text || null;
            return load(zip, 'xl/styles.xml').then(function (r4) {
              if (r4.text === undefined && !r4.missing) return refusal(r4, 'styles');
              parts.styles = r4.text || null;
              if (unsafeXml(parts.workbook) || unsafeXml(parts.rels)) return readParts(parts, o);
              var want = null, tp = null;
              try { want = pickSheet(parts.workbook, o); if (want) tp = targetPath(sheetTarget(parts.rels, want.rid)); } catch (e) { return readParts(parts, o); }
              if (!tp || tp.error || !zip.files[tp.path]) return readParts(parts, o);
              return load(zip, tp.path).then(function (r5) {
                if (r5.text === undefined) return refusal(r5, 'sheet');
                parts.sheets[tp.path] = r5.text;
                return readParts(parts, o);
              });
            });
          });
        });
      });
    }, function () {
      return fail('NOT_XLSX', 'The file could not be opened as an .xlsx file.');
    }).catch(function () {
      return fail('NOT_XLSX', 'The file could not be read as an .xlsx file.');
    });
  }

  return { readXlsx: readXlsx, readParts: readParts, toCsv: toCsv, limits: { maxBytes: XL_MAX_BYTES, maxRows: XL_MAX_ROWS - 1, maxCols: XL_MAX_COLS, maxParts: XL_MAX_PARTS } };
});
