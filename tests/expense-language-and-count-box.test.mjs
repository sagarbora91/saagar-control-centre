import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { inlineModuleScripts } from './lib/module-bundle.mjs';

/* Expense: (1) a choice made with the app in Hindi or Marathi is stored as its fixed English value (Cash was stored as Bank);
   (2) several digits can be typed in a cash count box without losing the box, while the totals follow.
   Harness: same small DOM as expense-form-survives-redraw.test.mjs, plus the real app-i18n.js. All data is invented.
   EXPENSE_PAGE may point at another copy of the page (used to prove that the tests fail on the code before the fix). */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = process.env.EXPENSE_PAGE || path.join(root, 'www/modules/expense/index.html');
const pageHtml = () => fs.readFileSync(PAGE, 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(r => setImmediate(r)); };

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
  querySelectorAll(sel) {
    const tests = sel.split(',').map(x => x.trim()).map(x => { let m; if (/^[a-z]+$/.test(x)) return e => e.tag === x; if ((m = /^#([\w-]+)$/.exec(x))) return e => e.id === m[1]; if ((m = /^\.([\w-]+)$/.exec(x))) return e => e.classList.contains(m[1]); if ((m = /^\[([\w-]+)="([^"]*)"\]$/.exec(x))) return e => e.getAttribute(m[1]) === m[2]; return () => false; });
    return this.all().filter(e => tests.some(t => t(e)));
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

function load({ storage = {}, store = 'none', session = { isOwner: true, isManager: true } } = {}) {
  const values = new Map(Object.entries({ gm_role: 'owner', ...storage }).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  const ls = { getItem: k => values.get(String(k)) ?? null, setItem: (k, v) => { values.set(String(k), String(v)); }, removeItem: k => { values.delete(String(k)); }, key: i => [...values.keys()][i] ?? null, get length() { return values.size; } };
  const doc = { readyState: 'complete', addEventListener() {}, removeEventListener() {}, createElement: t => new El(String(t).toLowerCase(), doc) };
  doc.documentElement = new El('html', doc); doc.head = new El('head', doc); doc.body = new El('body', doc);
  doc.documentElement.appendChild(doc.head); doc.documentElement.appendChild(doc.body); doc.activeElement = doc.body;
  const html = pageHtml(), from = html.indexOf('<header class="hdr">'), to = html.indexOf('<script>', from);
  doc.body.innerHTML = html.slice(from, to);
  doc.getElementById = id => doc.body.querySelectorAll('#' + id)[0] || null;
  doc.querySelector = s => doc.body.querySelector(s); doc.querySelectorAll = s => doc.body.querySelectorAll(s);
  const listeners = {}, calls = [];
  const later = (f, ms, ...a) => { const t = setTimeout(f, ms, ...a); if (ms >= 1000 && t.unref) t.unref(); return t; };
  const sandbox = {
    localStorage: ls, document: doc, navigator: {}, location: { href: 'https://offline.invalid/' },
    Blob, Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, Promise, RegExp, TextEncoder, TextDecoder,
    URL: { createObjectURL() { return 'blob:offline'; }, revokeObjectURL() {} }, alert() {}, confirm() { return true; }, prompt() { return ''; },
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); }, removeEventListener() {}, dispatchEvent() { return true; },
    setTimeout: later, clearTimeout, setInterval() { return 0; }, clearInterval() {}, console: { log() {}, warn() {}, error() {} }
  };
  sandbox.window = sandbox; sandbox.globalThis = sandbox;
  sandbox.parent = { SaagarOwnerSession: { read: () => ({ version: 1, role: 'Store Manager', ...session }), isOwnerActive: () => session.isOwner, currentRole: () => 'Store Manager' }, SaagarReauth: async () => true, postMessage() {} };
  if (store === 'fs') sandbox.parent.SaagarStore = { flush: () => new Promise(res => calls.push(res)), _status: () => ({ hasFS: true }) };
  const ctx = vm.createContext(sandbox);
  for (const f of ['module-bridge.js', 'module-runtime.js']) vm.runInContext(fs.readFileSync(path.join(root, 'www/shared', f), 'utf8'), ctx, { filename: f });
  vm.runInContext(inlineModuleScripts(html).find(s => s.includes('function computeDay')), ctx, { filename: 'expense.html' });
  vm.runInContext(fs.readFileSync(path.join(root, 'www/app-i18n.js'), 'utf8'), ctx, { filename: 'app-i18n.js' });   /* the real translation layer */
  const run = c => vm.runInContext(c, ctx);
  const h = {
    run, doc, calls, session,
    lang(l) { run(`SaagarI18n.setLanguage('${l}')`); },
    el: id => doc.getElementById(id), html: id => doc.getElementById(id).innerHTML, today: () => run('todayStr()'),
    by: (attr, v) => doc.body.querySelectorAll('input').find(e => (e.getAttribute(attr) || '').includes(v)),
    json: k => JSON.parse(ls.getItem(k)), toast: () => h.el('toast').textContent,
    type(e, v) { if (typeof e === 'string') e = h.el(e); assert.equal(e.disabled, false); e.focus(); e.value = v; return e; },
    put(k, v) { ls.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); },   /* a change made elsewhere, with no event yet */
    /* two events close together: the first redraws at once, the second through the trailing timer */
    async background() { const fire = () => (listeners.storage || []).forEach(f => f({ key: 'some_other_module' })); run('__stLast=0'); fire(); fire(); await sleep(320); },
    stDate: d => (listeners['st-date'] || []).forEach(f => f({ detail: d }))
  };
  return h;
}
const is = (a, b, m) => assert.ok(a === b, m || 'the same live node');   /* never assert.equal on nodes: printing a whole tree takes gigabytes */
const row = (h, over = {}) => ({ id: 'r' + Math.random(), type: 'expense', date: h.today(), amount: 100, category: 'Rent', mode: 'Cash', description: 'Row', vendor: '', createdAt: '2026-01-01T00:00:00.000Z', createdBy: 'test', editLog: [], ...over });
/* choose by position, as a finger does: the test never relies on the text shown */
const MODES = ['Cash', 'Bank', 'UPI', 'Card'], EXP = ['Inventory', 'Rent', 'Salary', 'Utilities', 'Marketing', 'Bank Charges', 'Transport', 'Repairs', 'Statutory', 'Miscellaneous'], INC = ['Retail Sale', 'Service Income', 'Other Income'];
const pick = (h, id, i) => { h.el(id).selectedIndex = i; };
const modalOk = async h => { await h.run("document.getElementById('mok').onclick()"); await settle(); };
const LANGS = ['en', 'hi', 'mr'], CASH = { en: 'Cash', hi: 'नकद', mr: 'रोख' };

/* ================= 1. the stored value does not depend on the language ================= */
for (const lang of LANGS) {
  test(`${lang}: every payment mode and category in the add form is stored in English`, () => {
    const h = load(); h.lang(lang);
    for (const [type, cats] of [['expense', EXP], ['income', INC]]) {
      h.run(`go('ledger'); setET('${type}')`); h.lang(lang);
      assert.equal(h.el('f_mode').options[0].text, CASH[lang], 'the label on screen is still translated');
      cats.forEach((cat, i) => {
        const m = i % MODES.length; h.type('f_amt', String(100 + i)); h.type('f_desc', type + i); pick(h, 'f_mode', m); pick(h, 'f_cat', i);
        h.run('addEntry()'); h.lang(lang);
        const e = h.json('gm_expenses').find(x => x.description === type + i);
        assert.deepEqual([e.mode, e.category], [MODES[m], cat]);
      });
    }
  });

  test(`${lang}: a Cash sale counts in the cash statement`, () => {
    const h = load(); h.run("go('ledger'); setET('income')"); h.lang(lang); h.type('f_amt', '4321'); h.type('f_desc', 'Sale'); pick(h, 'f_mode', 0); h.run('addEntry()');
    assert.equal(h.run('computeDay(todayStr()).cashIn'), 4321);
  });

  test(`${lang}: editing only the description leaves the mode and the category alone`, async () => {
    const h = load(); h.put('gm_expenses', [row(h, { id: 'e1', category: 'Salary' }), row(h, { id: 'e2', type: 'income', category: 'Other Income', mode: 'Card' })]);
    h.run("go('ledger')");
    for (const [id, want] of [['e1', ['Cash', 'Salary']], ['e2', ['Card', 'Other Income']]]) {
      h.run(`editEntry('${id}')`); h.lang(lang); h.type('m_desc', 'Reworded'); h.type('m_rsn', 'spelling'); await modalOk(h);
      const e = h.json('gm_expenses').find(x => x.id === id); assert.equal(e.description, 'Reworded'); assert.deepEqual([e.mode, e.category], want); assert.deepEqual([e.editLog[0].new.mode, e.editLog[0].new.category], want);
    }
  });

  test(`${lang}: recurring template (add, edit), petty cash and udhaar payment store English values`, async () => {
    const h = load(); h.put('gm_petty', { float: 900, history: [] });
    h.run("go('ledger')"); h.lang(lang); h.type('rt_name', 'Wages'); h.type('rt_amt', '50'); h.type('rt_day', '3'); pick(h, 'rt_cat', 2); pick(h, 'rt_mode', 3); h.run('addRecTpl()');
    let t = h.run('getRecTpls()')[0]; assert.deepEqual([t.mode, t.category], ['Card', 'Salary']);
    h.run(`editRecTpl('${t.id}')`); h.lang(lang); h.type('re_amt', '60'); await modalOk(h);
    t = h.run('getRecTpls()')[0]; assert.deepEqual([t.amount, t.mode, t.category], [60, 'Card', 'Salary']);
    h.run("go('petty')"); h.lang(lang); h.type('pt_a', '10'); pick(h, 'pt_c', 4); h.run('pettyOut()');
    assert.equal(h.json('gm_expenses').find(x => x.source === 'petty').category, 'Marketing');
    h.put('saagar_udhaar_ledger_v1', { version: 1, receivables: [{ id: 'u1', name: 'Invented Person', amount: 70, date: h.today(), settlements: [] }] });
    h.run("go('udhaar')"); h.run("payReceivable('u1')"); h.lang(lang); pick(h, 'ud_pay_mode', 0); await modalOk(h);
    assert.equal(h.json('saagar_udhaar_ledger_v1').receivables[0].settlements[0].mode, 'Cash');
  });

  test(`${lang}: the ledger filters by type and mode find their rows`, () => {
    const h = load(); h.put('gm_expenses', [row(h, { description: 'cash out' }), row(h, { description: 'card out', mode: 'Card' }), row(h, { type: 'income', category: 'Other Income', description: 'cash in' })]);
    h.run("go('ledger')"); h.lang(lang); const shown = () => ['cash out', 'card out', 'cash in'].filter(x => h.html('ledList').includes(x));
    pick(h, 'lf_mode', 1); h.run('applyLF()'); assert.deepEqual(shown(), ['cash out', 'cash in']);
    pick(h, 'lf_mode', 4); h.run('applyLF()'); assert.deepEqual(shown(), ['card out']);
    pick(h, 'lf_mode', 0); pick(h, 'lf_type', 1); h.run('applyLF()'); assert.deepEqual(shown(), ['cash in']);
    pick(h, 'lf_type', 2); h.run('applyLF()'); assert.deepEqual(shown(), ['cash out', 'card out']);
  });

  test(`${lang}: the reason for a cash mismatch, a void and a reopen is stored in English`, async () => {
    const h = load(); h.put('gm_expenses', [row(h, { id: 'v1' })]); h.run("go('ledger')"); h.run("voidEntry('v1')"); h.lang(lang); pick(h, 'v_r', 5); await modalOk(h);
    assert.match(h.json('gm_expenses')[0].voidReason, /^Other/);
    h.run("go('stmt'); setDeno('phys',500,'1'); closeDay()"); h.lang(lang); pick(h, 'mm_r', 5); await modalOk(h);
    assert.equal(h.json('tanishq_statements')[h.today()].mismatchReason, 'Other');
    h.run('reopenDay()'); h.lang(lang); pick(h, 'ro_r', 5); await modalOk(h);
    assert.equal(h.json('tanishq_statements')[h.today()].reopenReason, 'Other');
  });
}

test('no <option> in the page is written without a fixed value', () => {
  const bad = pageHtml().split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /<option(?![^>]*\bvalue=)/.test(l));
  assert.deepEqual(bad.map(([n]) => n), []);
});

test('a firm name with special characters is stored exactly as it is', () => {
  const name = 'S.T. "Bora" & Co. <1>'; const h = load({ storage: { saagar_org_master_v1: { firms: [{ name, active: true }] } } });
  h.run("go('ledger')"); assert.equal(h.el('f_firm').value, name);
});

/* ================= 2. cash count boxes ================= */
/* one key press: the browser changes the live field, then runs its oninput handler */
function key(h, box, ch) { assert.ok(h.doc.activeElement === box && box.isConnected, `the box still has the cursor before "${ch}"`); box.value = box.value + ch; h.run(box.getAttribute('oninput').replace('this.value', JSON.stringify(box.value))); }
const SCOPES = [['business day', '', "setDeno('", s => s], ['one store', 'WLMHW', "setDenoStore('WLMHW','", s => s.byStore.WLMHW]];
for (const [name, sst, call, sub] of SCOPES) {
  test(`count box, ${name}: several digits in a row, in both boxes, with totals following each digit`, () => {
    const h = load(); h.run(`SST='${sst}'; go('stmt')`); const box = (k, d) => h.by('oninput', `${call}${k}',${d},`), saved = () => sub(h.json('tanishq_statements')[h.today()]);
    const a = box('phys', 500); a.focus(); key(h, a, '1'); assert.ok(h.html('stmtC').includes('₹500 counted')); key(h, a, '2'); assert.ok(h.html('stmtC').includes('₹6,000 counted')); key(h, a, '5');
    is(box('phys', 500), a); is(h.doc.activeElement, a); assert.equal(a.value, '125'); assert.equal(saved().physDeno[500], 125);
    assert.ok(h.html('stmtC').includes('₹62,500 counted vs ₹0 expected')); assert.ok(a.parentNode.textContent.endsWith('₹62,500'), 'the amount beside the box');
    const b = box('bank', 100); b.focus(); key(h, b, '3'); key(h, b, '0'); is(h.doc.activeElement, b); assert.equal(saved().bankDeno[100], 30);
    assert.equal(box('phys', 500).value, '125'); assert.ok(h.html('stmtC').includes('<b>₹59,500</b>'), 'carry-forward');
    a.focus(); a.value = ''; h.run(a.getAttribute('oninput').replace('this.value', "''")); assert.equal(a.value, ''); assert.equal(saved().physDeno[500], 0); is(h.doc.activeElement, a);
  });

  test(`count box, ${name}: a digit that could not be stored is not left on screen`, () => {
    const h = load(); h.run(`SST='${sst}'; go('stmt'); setDeno('phys',500,'0'); exWrite=function(){ return false; }`); const get = () => h.by('oninput', `${call}phys',500,`); const a = get(); a.focus(); key(h, a, '7');
    assert.equal(get().value, ''); assert.notEqual(h.toast(), '');
  });

  test(`count box, ${name}: a changed date and a closed day still redraw the whole tab`, () => {
    const h = load(); h.run(`SST='${sst}'; go('stmt')`); const get = () => h.by('oninput', `${call}phys',500,`), a = get(); a.focus(); key(h, a, '4');
    h.run("SD='2026-01-05'; renderStmt()"); assert.ok(get() !== a); assert.equal(get().disabled, true); assert.equal(get().value, '');
    h.run('SD=todayStr(); renderStmt()'); assert.equal(get().value, '4');
    const st = h.json('tanishq_statements'), s = sub(st[h.today()]); s.closed = true; h.put('tanishq_statements', st); h.run('renderStmt()'); assert.equal(get().disabled, true);
  });
}
