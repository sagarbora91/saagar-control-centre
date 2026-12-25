import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { inlineModuleScripts } from './lib/module-bundle.mjs';

/* Expense: a half-typed form survives a background redraw (any 'storage' event), while lists, totals and choices still refresh.
   Harness: the page's real main script runs in a vm on a small real DOM tree (below): innerHTML really replaces nodes, a removed field
   loses focus, and typed values live on the node only, as in a browser. All data is invented.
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
class Txt { constructor(v) { this.nodeType = 3; this.nodeValue = v; this.parentNode = null; } get nextSibling() { return sib(this); } get textContent() { return this.nodeValue; } }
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
  closest() { return null; } click() {} scrollIntoView() {} select() {}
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
  const run = c => vm.runInContext(c, ctx);
  const h = {
    run, doc, calls, session,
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
const row = (h, over = {}) => ({ id: 'bg' + Math.random(), type: 'expense', date: h.today(), amount: 777, category: 'Rent', mode: 'Cash', description: 'Background row', vendor: '', createdAt: '2026-01-01T00:00:00.000Z', createdBy: 'sync', editLog: [], ...over });
const org = (firms, branches = [{ code: 'WLMHW', name: 'Titan World' }, { code: 'HEMW', name: 'Helios' }]) => ({ firms: firms.map(name => ({ name, active: true })), branches });
/* nodes are compared with ===, never with assert.equal: printing a whole tree on failure takes gigabytes */
const is = (a, b, m) => assert.ok(a === b, m || "the same live node");
function same(h, id, node, value) { is(h.el(id), node, id + ' is the same live field'); assert.equal(node.value, value, id + ' keeps its value'); }

/* ================= ledger ================= */
test('ledger: typed text, choices, bill photo, focus and the live fields survive background redraws; the list and the counters refresh', async () => {
  const h = load(); h.run("go('ledger')");
  const amt = h.type('f_amt', '12.5'), mode = h.el('f_mode'), cat = h.el('f_cat'), store = h.el('f_store'), photo = h.el('f_photo'), date = h.el('f_date'), gst = h.type('f_gstr', '18');
  mode.value = 'UPI'; cat.value = 'Transport'; store.value = 'HEMW'; date.value = '2026-01-05'; const file = { name: 'bill.jpg', size: 10 }; photo.files = [file];
  const desc = h.type('f_desc', 'Half typed'); desc.selectionStart = 4;
  h.put('gm_expenses', [row(h)]);
  h.put('saagar_udhaar_ledger_v1', { version: 1, receivables: [{ id: 'u1', name: 'A', amount: 5, date: h.today(), settlements: [] }] });
  await h.background(); await h.background();
  same(h, 'f_amt', amt, '12.5'); same(h, 'f_desc', desc, 'Half typed'); same(h, 'f_mode', mode, 'UPI'); same(h, 'f_cat', cat, 'Transport'); same(h, 'f_store', store, 'HEMW'); same(h, 'f_date', date, '2026-01-05'); same(h, 'f_gstr', gst, '18');
  is(h.el('f_photo'), photo); assert.equal(photo.files[0], file, 'the chosen photo is still there');
  is(h.doc.activeElement, desc, 'focus stays'); assert.equal(desc.selectionStart, 4);
  assert.ok(h.html('ledList').includes('Background row'), 'the list shows the new row');
  assert.equal(h.el('udhaarPill').textContent, '1');
  for (const id of ['f_date', 'f_amt', 'f_mode', 'f_cat', 'f_firm', 'f_store', 'f_vendor', 'f_photo', 'f_gstr', 'f_gstamt', 'f_desc', 'f_notes', 'ledList', 'lf_q', 'rt_name']) assert.equal(h.doc.body.querySelectorAll('#' + id).length, 1, id + ' is there once');
});

test('ledger: the kept form is saved with what the user typed', async () => {
  const h = load(); h.run("go('ledger')");
  h.type('f_amt', '40'); h.el('f_mode').value = 'Card'; h.type('f_desc', 'Courier'); h.put('gm_expenses', [row(h)]);
  await h.background(); h.run('addEntry()');
  const l = h.json('gm_expenses'); assert.equal(l.length, 2, 'the background row is not lost');
  assert.deepEqual([l[1].amount, l[1].mode, l[1].description], [40, 'Card', 'Courier']);
  assert.equal(h.el('f_amt').value, '', 'a real save clears the form'); assert.equal(h.el('f_mode').value, 'Cash');
  await h.background(); assert.equal(h.el('f_amt').value, '');
});

test('ledger: choices refresh around the kept values (vendor list, vendor GSTIN hint, firms, stores)', async () => {
  const h = load({ storage: { saagar_org_master_v1: org(['Firm A', 'Firm B']) } }); h.run("go('ledger')");
  h.type('f_vendor', 'Neha Traders'); const firm = h.el('f_firm'), store = h.el('f_store'); firm.value = 'Firm B'; store.value = 'HEMW';
  h.put('gm_vendors', [{ name: 'Neha Traders', gstin: '27ABCDE1234F1Z5' }]);
  h.put('saagar_org_master_v1', org(['Firm C', 'Firm A', 'Firm B'], [{ code: 'NEW1', name: 'New store' }, { code: 'HEMW', name: 'Helios Latur' }]));
  await h.background();
  same(h, 'f_firm', firm, 'Firm B'); same(h, 'f_store', store, 'HEMW');
  assert.deepEqual(firm.options.map(o => o.value), ['Firm C', 'Firm A', 'Firm B']);
  assert.deepEqual(store.options.map(o => o.text), ['— Unassigned —', 'New store', 'Helios Latur']);
  assert.equal(h.el('vlist').options.length, 1); assert.ok(h.html('f_vgst').includes('27ABCDE1234F1Z5'));
});

test('ledger: an untouched choice in a half-filled form does not change by itself; a chosen option that is gone is reported', async () => {
  const h = load({ storage: { saagar_org_master_v1: org(['Firm A', 'Firm B']) } }); h.run("go('ledger')");
  h.type('f_amt', '9'); h.put('saagar_org_master_v1', org(['Firm C', 'Firm A', 'Firm B']));
  await h.background(); assert.equal(h.el('f_firm').value, 'Firm A');
  h.put('saagar_org_master_v1', org(['Firm C', 'Firm B']));
  await h.background(); assert.equal(h.el('f_firm').value, 'Firm C'); assert.match(h.toast(), /no longer in the list/); assert.equal(h.el('f_amt').value, '9');
});

test('ledger: a choice whose text was translated by app-i18n is recognised and kept', async () => {
  const h = load(); h.run("go('ledger')"); const mode = h.el('f_mode');
  mode.options.forEach(o => { const t = o.firstChild; t.__saagarI18nState = { en: t.nodeValue, rendered: 'x' + t.nodeValue }; t.nodeValue = 'x' + t.nodeValue; });
  mode.selectedIndex = 2; h.type('f_amt', '3');
  await h.background(); is(h.el('f_mode'), mode); assert.equal(mode.selectedIndex, 2); assert.equal(mode.value, 'UPI', 'the option nodes were left alone');
});

test('ledger filters: the search, type and month stay, and the refreshed list still obeys them', async () => {
  const h = load(); h.run("go('ledger')");
  const q = h.type('lf_q', 'needle'), ty = h.el('lf_type'); ty.value = 'income'; h.run('applyLF()');
  h.put('gm_expenses', [row(h, { type: 'income', category: 'Other Income', description: 'needle one' }), row(h, { description: 'needle expense' }), row(h, { type: 'income', description: 'other' })]);
  await h.background(); same(h, 'lf_q', q, 'needle'); same(h, 'lf_type', ty, 'income');
  const t = h.html('ledList'); assert.ok(t.includes('needle one')); assert.ok(!t.includes('needle expense')); assert.ok(!t.includes('>other'));
});

test('ledger: the recurring-template form is kept and the template list refreshes', async () => {
  const h = load(); h.run("go('ledger')"); const n = h.type('rt_name', 'Shop re'), d = h.el('rt_day'); d.value = '7'; h.el('rt_cat').value = 'Salary';
  h.put('gm_recurring', [{ id: 'r1', name: 'Electricity', amount: 10, category: 'Utilities', mode: 'Cash', dueDay: 1, active: true }]);
  await h.background(); same(h, 'rt_name', n, 'Shop re'); same(h, 'rt_day', d, '7'); assert.equal(h.el('rt_cat').value, 'Salary'); assert.ok(h.html('ledgerC').includes('Electricity'));
});

test('ledger: a failed save keeps the text through later background redraws; the real save then clears it', async () => {
  const h = load({ store: 'fs' }); h.run("go('ledger')"); h.type('f_amt', '60'); h.type('f_desc', 'Kept after failure');
  h.run('addEntry()'); h.calls[0](false); await settle(); assert.equal(h.toast(), 'Not saved yet. Keep the app open and try again.');
  await h.background(); assert.equal(h.el('f_amt').value, '60'); assert.equal(h.el('f_desc').value, 'Kept after failure');
  h.run('addEntry()'); assert.equal(h.json('gm_expenses').length, 1, 'no second row'); h.calls[1](true); await settle();
  assert.equal(h.el('f_amt').value, ''); await h.background(); assert.equal(h.el('f_desc').value, '');
});

/* ================= what must still redraw ================= */
test('a tab change, an entry-type change and a view-date change still start a clean form', async () => {
  const h = load(); h.run("go('ledger')"); h.type('f_amt', '1'); h.run("setET('income')"); assert.equal(h.el('f_amt').value, ''); is(h.el('f_gstr'), null);
  h.type('f_amt', '2'); h.run("go('petty')"); h.run("go('ledger')"); assert.equal(h.el('f_amt').value, '');
  h.type('f_amt', '3'); h.stDate(h.today()); assert.equal(h.el('f_amt').value, '');
  h.type('f_amt', '4'); h.stDate('2026-01-05'); is(h.el('f_amt'), null, 'no form in a past view');
});

test('a background redraw still takes the form away in a past view or after the role is lowered', async () => {
  let h = load(); h.run("go('ledger')"); h.type('f_amt', '5'); h.type('rt_name', 'X'); h.run("window.__stAsOf='2026-01-05'");
  await h.background(); is(h.el('f_amt'), null); is(h.el('rt_name'), null);
  h = load(); h.run("go('petty')"); h.type('pt_a', '5'); h.run("window.__stAsOf='2026-01-05'"); await h.background(); assert.equal(h.el('pt_a').disabled, true); assert.equal(h.el('pt_a').value, '');
  h = load(); h.run("go('ledger')"); h.type('f_amt', '5'); h.type('rt_name', 'X'); h.session.isOwner = h.session.isManager = false;
  await h.background(); is(h.el('rt_name'), null, 'a cashier has no template form'); assert.equal(h.el('f_amt').value, '5', 'but keeps the entry form');
  h = load(); h.run("go('close')"); h.type('gstr', '5'); h.session.isOwner = false; await h.background(); assert.equal(h.el('gstr').disabled, true);
});

test('cash statement: the count box in use stays; a day that becomes locked disables every box', async () => {
  const h = load(); h.run("go('stmt')"); const box = () => h.by('oninput', "setDeno('phys',500,"); const b = box(); b.focus();
  h.put('gm_expenses', [row(h, { type: 'income', amount: 4321 })]); await h.background();
  is(box(), b); is(h.doc.activeElement, b); assert.ok(h.html('stmtC').includes('4,321'));
  h.put('tanishq_statements', { [h.today()]: { date: h.today(), physDeno: { 500: 3 }, bankDeno: {}, closed: true } }); await h.background();
  assert.ok(box() !== b); assert.equal(box().disabled, true); assert.equal(box().value, '3');
});

test('an untouched form is redrawn whole, as before; a field that only has focus follows the stored value', async () => {
  const h = load(); h.run("go('ledger')"); const a = h.el('f_amt'); await h.background(); assert.ok(h.el('f_amt') !== a);
  h.run("go('budget')"); const rent = () => h.by('onchange', "setBudget('Rent'"); const r = rent(); r.focus(); h.put('gm_budgets', { [h.today().slice(0, 7)]: { Rent: 900 } });
  await h.background(); is(rent(), r); assert.equal(r.value, '900'); is(h.doc.activeElement, r);
});

/* ================= the other tabs ================= */
test('petty cash: float and disbursement fields are kept and the balance refreshes', async () => {
  const h = load(); h.run("go('petty')"); const f = h.type('pt_f', '500'), a = h.type('pt_a', '30'), d = h.type('pt_d', 'tea'); h.el('pt_c').value = 'Transport';
  h.put('gm_petty', { float: 6543, history: [] }); await h.background();
  same(h, 'pt_f', f, '500'); same(h, 'pt_a', a, '30'); same(h, 'pt_d', d, 'tea'); assert.equal(h.el('pt_c').value, 'Transport'); assert.ok(h.html('pettyC').includes('6,543'));
});

test('udhaar: the credit form is kept and the outstanding list refreshes', async () => {
  const h = load(); h.run("go('udhaar')"); const n = h.type('ud_name', 'Test Cust'), a = h.type('ud_amt', '250'); h.type('ud_due', '2027-02-03');
  h.put('saagar_udhaar_ledger_v1', { version: 1, receivables: [{ id: 'u1', name: 'Other Person', amount: 1234, date: h.today(), settlements: [] }] }); await h.background();
  same(h, 'ud_name', n, 'Test Cust'); same(h, 'ud_amt', a, '250'); assert.equal(h.el('ud_due').value, '2027-02-03'); assert.ok(h.html('udhaarC').includes('Other Person')); assert.ok(h.html('udhaarC').includes('1,234'));
});

test('vendors: the add fields are kept; a half-typed GSTIN stays with its own vendor when the rows move', async () => {
  const h = load({ storage: { gm_vendors: [{ name: 'Alpha' }, { name: 'Beta' }] } }); h.run("go('vendors')");
  const vn = h.type('vn', 'Gam'), g = h.type(h.by('onchange', 'setVendGstin(1,'), '27AB');
  h.put('gm_vendors', [{ name: 'Beta' }, { name: 'Delta' }]); await h.background();
  same(h, 'vn', vn, 'Gam'); assert.ok(g.isConnected); assert.equal(g.value, '27AB'); assert.equal(g.getAttribute('onchange'), 'setVendGstin(0,this.value)');
  assert.ok(g.parentNode.parentNode.textContent.startsWith('Beta')); assert.ok(h.html('vendorsC').includes('Delta')); assert.ok(!h.html('vendorsC').includes('Alpha'));
});

test('vendors: a half-typed GSTIN of a vendor that is gone is not given to another vendor', async () => {
  const h = load({ storage: { gm_vendors: [{ name: 'Alpha' }, { name: 'Beta' }] } }); h.run("go('vendors')"); h.type(h.by('onchange', 'setVendGstin(1,'), '27AB');
  h.put('gm_vendors', [{ name: 'Alpha' }, { name: 'Delta' }]); await h.background(); assert.equal(h.by('onchange', 'setVendGstin(1,').value, ''); assert.equal(h.by('onchange', 'setVendGstin(0,').value, '');
});

test('budgets and Month & Tax: a half-typed cap and a half-typed rate are kept while the figures refresh', async () => {
  const h = load(); h.run("go('budget')"); const b = h.type(h.by('onchange', "setBudget('Rent'"), '45'); h.put('gm_expenses', [row(h, { amount: 8765 })]); await h.background();
  is(h.by('onchange', "setBudget('Rent'"), b); assert.equal(b.value, '45'); assert.ok(h.html('budgetC').includes('8,765'));
  h.run("go('close')"); const d = h.type('gstr', '1'), c = h.type(h.by('data-i', '1'), '2'); h.put('gm_expenses', [row(h, { amount: 9876 })]); await h.background();
  same(h, 'gstr', d, '1'); is(h.by('data-i', '1'), c); assert.equal(c.value, '2'); assert.ok(h.html('closeC').includes('9,876'));
});

test('an open modal is not touched by a background redraw', async () => {
  const h = load(); h.put('gm_expenses', [row(h, { id: 'e1' })]); h.run("go('ledger')"); h.run("editEntry('e1')"); const d = h.type('m_desc', 'New wording'); await h.background(); same(h, 'm_desc', d, 'New wording');
});
