import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { inlineModuleScripts } from './lib/module-bundle.mjs';

/* Payroll: a choice made with the app in Hindi or Marathi is stored and calculated as its fixed English value.
   Before the fix a settlement "Deduction" was ADDED to the payment, and an advance to be recovered from April was recovered from another month.
   Harness: the small DOM of expense-language-and-count-box.test.mjs plus the real app-i18n.js. All data is invented.
   PAYROLL_PAGE may point at another copy of the page (used to prove that the tests fail on the code before the fix). */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = process.env.PAYROLL_PAGE || path.join(root, 'www/modules/payroll/index.html');
const KEY = 'payroll_suite_v1_2026', FNF = 'payroll_fnf_v1';
const pageHtml = () => fs.readFileSync(PAGE, 'utf8');
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };

/* ---------- a small DOM ---------- */
const VOID = new Set(['input', 'br', 'img', 'hr', 'link', 'meta']);
const unesc = s => String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
class Txt { constructor(v) { this.nodeType = 3; this.nodeValue = v; this.parentNode = null; } get parentElement() { return this.parentNode; } get nextSibling() { return sib(this); } get textContent() { return this.nodeValue; } }
const sib = n => { const k = n.parentNode && n.parentNode.childNodes; return (k && k[k.indexOf(n) + 1]) || null; };
class El {
  constructor(tag, doc) { Object.assign(this, { nodeType: 1, tag, tagName: tag.toUpperCase(), doc, attrs: new Map(), childNodes: [], parentNode: null, style: {}, files: [], typed: null, on: {}, picked: null }); }
  getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null; }
  setAttribute(n, v) { this.attrs.set(n, String(v)); }
  removeAttribute(n) { this.attrs.delete(n); }
  hasAttribute(n) { return this.attrs.has(n); }
  get id() { return this.getAttribute('id') || ''; } set id(v) { this.setAttribute('id', v); }
  get className() { return this.getAttribute('class') || ''; } set className(v) { this.setAttribute('class', v); }
  get type() { return this.getAttribute('type') || (this.tag === 'input' ? 'text' : this.tag); } set type(v) { this.setAttribute('type', v); }
  get disabled() { return this.attrs.has('disabled'); } set disabled(v) { if (v) this.attrs.set('disabled', ''); else this.attrs.delete('disabled'); }
  get dataset() { const o = {}; for (const [k, v] of this.attrs) if (k.startsWith('data-')) o[k.slice(5)] = v; return o; }
  get classList() { const e = this, l = () => e.className.split(/\s+/).filter(Boolean); return { add(c) { if (!l().includes(c)) e.className = [...l(), c].join(' '); }, remove(c) { e.className = l().filter(x => x !== c).join(' '); }, toggle(c, on) { if (on ?? !l().includes(c)) this.add(c); else this.remove(c); }, contains: c => l().includes(c) }; }
  get firstChild() { return this.childNodes[0] || null; } get nextSibling() { return sib(this); }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.doc.documentElement; }
  removeChild(n) { const i = this.childNodes.indexOf(n); assert.ok(i >= 0, 'removeChild of a stranger'); const act = this.doc.activeElement; if (act && n.nodeType === 1 && (n === act || n.contains(act))) this.doc.activeElement = this.doc.body; this.childNodes.splice(i, 1); n.parentNode = null; return n; }
  insertBefore(n, ref) { if (n.parentNode) n.parentNode.removeChild(n); const i = ref ? this.childNodes.indexOf(ref) : this.childNodes.length; assert.ok(i >= 0, 'insertBefore a stranger'); this.childNodes.splice(i, 0, n); n.parentNode = this; return n; }
  appendChild(n) { return this.insertBefore(n, null); }
  contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
  all() { return this.childNodes.flatMap(n => (n.nodeType === 1 ? [n, ...n.all()] : [])); }
  is(x) { let m; if (/^[a-z]+$/.test(x)) return this.tag === x; if ((m = /^#([\w-]+)$/.exec(x))) return this.id === m[1]; if ((m = /^\.([\w-]+)$/.exec(x))) return this.classList.contains(m[1]); if ((m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(x))) return this.hasAttribute(m[1]) && (m[2] === undefined || this.getAttribute(m[1]) === m[2]); return false; }
  querySelectorAll(sel) {   /* also "A B": B anywhere inside A */
    const want = sel.split(',').map(x => x.trim().split(/\s+/));
    return this.all().filter(e => want.some(p => { if (!e.is(p[p.length - 1])) return false; let n = e.parentNode; for (let i = p.length - 2; i >= 0; i--) { while (n && !n.is(p[i])) n = n.parentNode; if (!n) return false; n = n.parentNode; } return true; }));
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  get textContent() { return this.childNodes.map(n => n.textContent).join(''); }
  set textContent(v) { this.innerHTML = ''; this.appendChild(new Txt(String(v))); }
  get innerHTML() { return this.childNodes.map(n => (n.nodeType === 3 ? esc(n.nodeValue) : `<${n.tag}${[...n.attrs].map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}>${VOID.has(n.tag) ? '' : n.innerHTML + `</${n.tag}>`}`)).join(''); }
  set innerHTML(html) {
    while (this.childNodes.length) this.removeChild(this.childNodes[0]);
    let cur = this;
    for (const m of String(html).matchAll(/<\/([a-z0-9]+)>|<([a-z0-9]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/gi)) {
      if (m[1]) { const t = m[1].toLowerCase(); let n = cur; while (n !== this && n.tag !== t) n = n.parentNode; if (n !== this) cur = n.parentNode; } else if (m[2]) {
        const e = new El(m[2].toLowerCase(), this.doc);
        for (const a of m[3].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) e.attrs.set(a[1], unesc(a[2] ?? ''));
        cur.appendChild(e); if (!VOID.has(e.tag)) cur = e;
      } else cur.appendChild(new Txt(unesc(m[4])));
    }
  }
  /* form fields */
  get options() { return this.querySelectorAll('option'); }
  get defaultSelected() { return this.attrs.has('selected'); } set defaultSelected(v) { if (v) this.attrs.set('selected', ''); else this.attrs.delete('selected'); }
  get text() { return this.textContent.trim(); }
  get selectedIndex() { const o = this.options; if (this.picked === -1) return -1; const p = o.indexOf(this.picked); if (p >= 0) return p; const d = o.findLastIndex(x => x.defaultSelected); return d >= 0 ? d : (o.length ? 0 : -1); }
  set selectedIndex(i) { this.picked = this.options[i] || -1; }
  get defaultValue() { return this.getAttribute('value') || ''; }
  get value() { if (this.tag === 'select') { const o = this.options[this.selectedIndex]; return o ? o.value : ''; } if (this.tag === 'option') return this.getAttribute('value') ?? this.text; return this.typed ?? this.defaultValue; }
  set value(v) { if (this.tag === 'select') this.selectedIndex = this.options.findIndex(o => o.value === String(v)); else if (this.type === 'file') { assert.equal(v, '', 'a script cannot fill a file field'); this.files = []; } else this.typed = String(v); }
  focus() { this.doc.activeElement = this; }
  addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); } removeEventListener() {}
  closest(sel) { const t = sel.split(',').map(x => x.trim()); for (let n = this; n; n = n.parentNode) if (t.some(x => { const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(x); return m ? n.hasAttribute(m[1]) && (m[2] === undefined || n.getAttribute(m[1]) === m[2]) : n.tag === x.toLowerCase(); })) return n; return null; } click() {} scrollIntoView() {} select() {}
}

const EMP = { id: 1, firm: 'GM', empId: 'ZT01', name: 'Asha Testwala', gross: 20000, salaryType: 'S', gender: 'M', pfApplicable: true, esicApplicable: true };
function load({ month = 'November', year = 2026, rows = [EMP], ...over } = {}) {
  const values = new Map([[KEY, JSON.stringify({ meta: { month, year, holidays: 0, totalDaysOverride: '' }, rows, advances: [], runs: {}, nextId: 10, ...over })]]);
  const ls = { getItem: k => values.get(String(k)) ?? null, setItem: (k, v) => { values.set(String(k), String(v)); }, removeItem: k => { values.delete(String(k)); }, key: i => [...values.keys()][i] ?? null, get length() { return values.size; } };
  const html = pageHtml(), from = html.indexOf('<header class="hd">'), to = html.indexOf('<script>', html.indexOf('id="slipProgClose"')), appData = /<script id="app-data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)[1];
  const doc = { readyState: 'complete', visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, createElement: t => new El(String(t).toLowerCase(), doc) };
  doc.documentElement = new El('html', doc); doc.head = new El('head', doc); doc.body = new El('body', doc);
  doc.documentElement.appendChild(doc.head); doc.documentElement.appendChild(doc.body); doc.activeElement = doc.body;
  doc.body.innerHTML = html.slice(from, to).replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>/g, '') + '<nav id="bottom-nav"></nav>';
  doc.getElementById = id => (id === 'app-data' ? { textContent: appData } : doc.body.querySelectorAll('#' + id)[0] || null);
  doc.querySelector = s => doc.body.querySelector(s); doc.querySelectorAll = s => doc.body.querySelectorAll(s);
  const sent = [], sandbox = {
    localStorage: ls, document: doc, navigator: {}, location: { href: 'https://offline.invalid/', origin: 'https://offline.invalid' },
    Blob, Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, Promise, RegExp, TextEncoder, TextDecoder,
    URL: { createObjectURL() { return 'blob:offline'; }, revokeObjectURL() {} }, alert() {}, confirm() { return true; }, prompt() { return ''; }, scrollTo() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    setTimeout: (f, ms, ...a) => { const t = setTimeout(f, ms, ...a); if (t.unref) t.unref(); return t; }, clearTimeout, setInterval() { return 0; }, clearInterval() {}, console: { log() {}, warn() {}, error() {} }
  };
  sandbox.window = sandbox; sandbox.globalThis = sandbox;
  sandbox.parent = { SaagarOwnerSession: { read: () => ({ version: 1, role: 'Owner', isOwner: true, isManager: true }), isOwnerActive: () => true, currentRole: () => 'Owner' }, SaagarReauth: async () => true, postMessage(m) { sent.push(m); } };
  const ctx = vm.createContext(sandbox);
  for (const f of ['module-bridge.js', 'module-runtime.js']) vm.runInContext(fs.readFileSync(path.join(root, 'www/shared', f), 'utf8'), ctx, { filename: f });
  vm.runInContext(inlineModuleScripts(html).find(s => s.includes('function calcGM')), ctx, { filename: 'payroll.html' });
  vm.runInContext(fs.readFileSync(path.join(root, 'www/app-i18n.js'), 'utf8'), ctx, { filename: 'app-i18n.js' });   /* the real translation layer */
  const run = c => vm.runInContext(c, ctx);
  run('init()');
  const h = {
    run, doc, sent, el: id => doc.getElementById(id), text: id => doc.getElementById(id).textContent, json: k => JSON.parse(ls.getItem(k)),
    lang(l) { run(`SaagarI18n.setLanguage('${l}')`); },
    open(tab, l) { run(`switchTab('${tab}')`); h.lang(l); },
    report: type => sent.filter(m => m.type === 'ST_REPORT' && m.reportType === type).at(-1)?.opts,
    /* choose by position, as a finger does: the test never relies on the text shown */
    pick(e, i) { if (typeof e === 'string') e = h.el(e); e.selectedIndex = i; const on = e.getAttribute('onchange'); if (on) run(on); (e.on.change || []).forEach(f => f({ target: e })); },
    type(e, v) { if (typeof e === 'string') e = h.el(e); e.value = String(v); const on = e.getAttribute('oninput'); if (on) run(on); },
    adjust(label, kind, amount) { run('fnfAddManual()'); h.lang(run('SaagarI18n.getLanguage()')); const r = doc.querySelectorAll('.fnf-mrow').at(-1); h.type(r.querySelector('.fnf-mlabel'), label); h.pick(r.querySelector('.fnf-mkind'), kind); h.type(r.querySelector('.fnf-mamt'), amount); return r; },
    advance({ amount, month, year, mode = 0, emi = '' }) { h.type('advAmt', amount); h.type('advEmi', emi); h.type('advYear', year); h.pick('advMonth', month); h.pick('advMode', mode); run('createAdvance()'); return (h.json(KEY).advances || []).at(-1); },
    period(m, y) { run(`state.meta.month='${m}';state.meta.year=${y}`); },
    recovered: () => run('calcGM(state.rows[0]).advance'), finalPay: () => Math.round(run('calcGM(state.rows[0]).finalPay'))
  };
  return h;
}
const plain = x => JSON.parse(JSON.stringify(x));
const LANGS = ['en', 'hi', 'mr'], APRIL = 3, ADDITION = 0, DEDUCTION = 1;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MODES = ['Cash', 'Bank Transfer / NEFT', 'UPI', 'Cheque', 'Other'];
const LETTERS = ['Appointment Letter', 'Confirmation Letter', 'Salary Certificate', 'Experience / Relieving Letter', 'Increment Letter', 'Warning Letter', 'Employment Verification Letter', 'No Objection Certificate (NOC)', 'Termination Letter'];
const SHOWN = { en: ['Deduction', 'Cash', 'April'], hi: ['कटौती', 'नकद', 'अप्रैल'], mr: ['कपात', 'रोख', 'एप्रिल'] };
/* The invented employee: monthly gross 20,000, November 2026. What the page pays before any adjustment: */
const BASE_NET = 21124;

for (const lang of LANGS) {
  test(`${lang}: settlement, a Deduction of 5,000 lowers the payment by 5,000 (screen, record, PDF, re-print)`, async () => {
    const h = load(); h.open('hr', lang);
    const base = h.run('fnfCompose(0).net'); assert.equal(base, BASE_NET, 'the settlement before any adjustment');
    const r = h.adjust('Uniform recovery', DEDUCTION, 5000);
    assert.equal(r.querySelector('.fnf-mkind').options[DEDUCTION].text, SHOWN[lang][0], 'the word on screen is still translated');
    assert.ok(h.text('fnfNet').includes('₹ ' + (BASE_NET - 5000).toLocaleString('en-IN')), h.text('fnfNet'));
    await h.run('fnfGenerate()'); await settle();
    const rec = h.json(FNF)[0];
    assert.equal(rec.net, BASE_NET - 5000);
    assert.deepEqual(rec.recoveries.at(-1), { label: 'Uniform recovery', amt: 5000 }); assert.ok(!rec.earnings.some(x => x.label === 'Uniform recovery'));
    assert.equal(rec.totEarn - rec.totRec, rec.net);
    assert.deepEqual(plain(h.report('fnfSettlement').fnf), rec); h.run('fnfReprint(0)'); assert.deepEqual(plain(h.report('fnfSettlement').fnf), rec);
  });

  test(`${lang}: settlement, an Addition raises the payment, and both kinds together net correctly`, () => {
    const h = load(); h.open('hr', lang); h.adjust('Leave encashment', ADDITION, 3000);
    assert.equal(h.run('fnfCompose(0).net'), BASE_NET + 3000);
    h.adjust('Uniform recovery', DEDUCTION, 1200); assert.equal(h.run('fnfCompose(0).net'), BASE_NET + 1800);
  });

  test(`${lang}: settlement, a Deduction larger than the dues shows an amount to recover, not a payment`, () => {
    const h = load(); h.open('hr', lang); h.adjust('Shortage', DEDUCTION, 30000);
    assert.equal(h.run('fnfCompose(0).net'), BASE_NET - 30000); assert.match(h.text('fnfNet'), /recoverable from employee/);
  });

  test(`${lang}: advance to recover from April, made in March, is recovered in April and not in March`, () => {
    const h = load({ month: 'March' }); const march = h.finalPay(); h.open('adv', lang);
    assert.equal(h.el('advMonth').options[APRIL].text, SHOWN[lang][2], 'the word on screen is still translated');
    const v = h.advance({ amount: 6000, month: APRIL, year: 2026 });
    assert.deepEqual([v.deductMonth, v.deductYear], ['April', 2026]);
    assert.equal(h.recovered(), 0); assert.equal(h.finalPay(), march);
    h.period('April', 2026); assert.equal(h.recovered(), 6000);
    h.run(`advVoucherPdf(${v.id})`); assert.equal(h.report('advanceVoucher').voucher.deductMonth, 'April');
  });

  test(`${lang}: advance to recover from next April, made in November, is not pushed to the following November`, () => {
    const h = load(); h.open('adv', lang); const v = h.advance({ amount: 6000, month: APRIL, year: 2027, emi: 2000 });
    assert.deepEqual([v.deductMonth, v.deductYear], ['April', 2027]);
    h.period('March', 2027); assert.equal(h.recovered(), 0); h.period('April', 2027); assert.equal(h.recovered(), 2000);
  });

  test(`${lang}: advance in April from April pay is limited by the pay after deductions, not by the gross`, () => {
    const h = load({ month: 'April', rows: [{ ...EMP, absent: 10 }] }); h.open('adv', lang); const cap = h.run('Math.floor(calcGM(state.rows[0]).netPayable+calcGM(state.rows[0]).otAmount)');
    assert.ok(cap < 20000); assert.equal(h.advance({ amount: cap + 1, month: APRIL, year: 2026 }), undefined, 'one rupee too much is refused');
    assert.equal(h.advance({ amount: cap, month: APRIL, year: 2026 }).amount, cap);
  });

  test(`${lang}: every recovery month and every payment mode is stored in English`, async () => {
    const h = load({ month: 'January' }); h.open('adv', lang);
    assert.equal(h.el('advMode').options[0].text, SHOWN[lang][1]);
    for (let i = 0; i < 12; i++) { const m = i % MODES.length, v = h.advance({ amount: 100, month: i, year: 2027, mode: m }); assert.deepEqual([v.deductMonth, v.mode], [MONTHS[i], MODES[m]]); h.lang(lang); }
    h.run(`advVoucherPdf(${h.json(KEY).advances[0].id})`); assert.equal(h.report('advanceVoucher').voucher.mode, 'Cash');
    h.run('downloadJSON()'); const out = JSON.parse(await h.sent.filter(m => m.type === 'ST_SHARE').at(-1).file.text());
    assert.deepEqual(out.advances.map(a => a.mode), h.json(KEY).advances.map(a => a.mode)); assert.ok(!/[\u0900-\u097F]/.test(JSON.stringify(out.advances)));
  });

  test(`${lang}: each HR letter type prints its own letter`, () => {
    const h = load(); h.open('hr', lang); const seen = new Set();
    LETTERS.forEach((t, i) => { h.pick('hrType', i); h.run('hrExportPdf()'); const L = h.report('hrLetter').letter; assert.equal(L.type, t); assert.ok(!L.paras.join(' ').includes('This letter is issued by Saagar Traders'), 'not the empty standard letter'); seen.add(L.paras.join('|')); });
    assert.equal(seen.size, LETTERS.length);
  });

  test(`${lang}: gender chosen in Employee Master and in the salary sheet is stored as M or F`, () => {
    const h = load(); for (const [tab, body, i, want] of [['master', 'ms-body', 1, 'F'], ['gm', 'gm-body', 0, 'M']]) {
      h.open(tab, lang); const s = h.el(body).querySelectorAll('select').find(e => e.getAttribute('data-field') === 'gender'); h.pick(s, i); assert.equal(h.run('state.rows[0].gender'), want);
    }
  });
}

test('changing the language after choosing Deduction keeps the deduction', () => {
  const h = load(); h.open('hr', 'en'); h.adjust('Uniform recovery', DEDUCTION, 5000);
  for (const l of ['hi', 'mr', 'en']) { h.lang(l); assert.equal(h.run('fnfCompose(0).net'), BASE_NET - 5000, l); }
});

test('an old voucher with a translated payment mode, and an old wrong settlement, are shown as saved and are not changed', () => {
  const old = { id: 5, voucherNo: 'GM/ADV/2026/001', empId: 'ZT01', empName: 'Asha Testwala', amount: 900, emi: 0, date: '2026-10-01', mode: 'नकद', deductMonth: 'December', deductYear: 2026, createdAt: '2026-10-01T00:00:00.000Z' };
  const h = load({ advances: [old] }); h.open('adv', 'hi'); h.advance({ amount: 100, month: 11, year: 2026, mode: 2 });
  const a = h.json(KEY).advances.find(x => x.id === 5); for (const k of Object.keys(old)) assert.deepEqual(a[k], old[k], k);
  h.run(`localStorage.setItem('${FNF}',JSON.stringify([{id:'FNF1',name:'Asha Testwala',earnings:[{label:'Uniform recovery',amt:5000}],recoveries:[],net:5000}]))`);
  const before = h.json(FNF); h.open('hr', 'hi'); h.run('fnfReprint(0)'); assert.deepEqual(plain(h.report('fnfSettlement').fnf), before[0]); assert.deepEqual(h.json(FNF), before);
});

test('no <option> in the page is written without a fixed value', () => {
  const bad = pageHtml().split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /<option(?![^>]*\bvalue=)/.test(l));
  assert.deepEqual(bad.map(([n]) => n), []);
});
