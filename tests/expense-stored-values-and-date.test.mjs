import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { inlineModuleScripts } from './lib/module-bundle.mjs';

/* Expense: (1) editing an entry or a recurring template whose stored category is not in the list (an old Hindi or Marathi word, or an unknown one)
   keeps that category unless the user picks another; (2) what a form left open past midnight does while the shell still sends yesterday as the view date.
   Harness: same small DOM as expense-language-and-count-box.test.mjs, the real app-i18n.js, and a clock the test can move. All data is invented.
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

function load({ storage = {}, store = 'none', session = { isOwner: true, isManager: true }, clock = null } = {}) {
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
    Blob, Date: clock ? class extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } } : Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, Promise, RegExp, TextEncoder, TextDecoder,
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
const modalOk = async h => { await h.run("document.getElementById('mok').onclick()"); await settle(); };
const entry = (h, id) => h.json('gm_expenses').find(x => x.id === id);

/* ================= 1. a stored category that is not in the list ================= */
const ODD = { en: 'Petrol & "Oil" <x>', hi: 'वेतन', mr: 'विपणन' };
for (const lang of ['en', 'hi', 'mr']) {
  test(`${lang}: editing only the description keeps a stored category that is not in the list, and the mode`, async () => {
    const h = load(); h.put('gm_expenses', [row(h, { id: 'e1', category: ODD[lang], mode: 'Cash' }), row(h, { id: 'e2', type: 'income', category: 'अन्य आय', mode: 'Card' })]);
    h.run("go('ledger')");
    for (const [id, cat, mode] of [['e1', ODD[lang], 'Cash'], ['e2', 'अन्य आय', 'Card']]) {
      h.run(`editEntry('${id}')`); h.lang(lang);
      const box = h.el('m_cat'); assert.equal(box.value, cat, 'the box opens on the stored category'); assert.match(box.options[box.selectedIndex].text, /\(as saved\)$/);
      h.type('m_desc', 'Reworded'); h.type('m_rsn', 'spelling'); await modalOk(h);
      const e = entry(h, id); assert.deepEqual([e.description, e.category, e.mode], ['Reworded', cat, mode]);
      assert.deepEqual([e.editLog[0].old.category, e.editLog[0].new.category], [cat, cat], 'the edit history shows no category change');
    }
  });

  test(`${lang}: the user can still replace such a category with one from the list`, async () => {
    const h = load(); h.put('gm_expenses', [row(h, { id: 'e1', category: ODD[lang] })]); h.run("go('ledger'); editEntry('e1')"); h.lang(lang);
    h.el('m_cat').value = 'Salary'; h.type('m_rsn', 'right category'); await modalOk(h);
    assert.equal(entry(h, 'e1').category, 'Salary');
    h.run("editEntry('e1')"); assert.equal(h.el('m_cat').options.length, 10, 'no extra choice for a normal category');
  });

  test(`${lang}: a recurring template keeps such a category through an edit, a save of another template, and a post`, async () => {
    const h = load(), tpl = (id, over) => ({ id, name: id, amount: 10, category: 'Rent', mode: 'Card', vendor: '', firm: 'Gold Mart', dueDay: 1, active: true, createdAt: '2026-01-01T00:00:00.000Z', createdBy: 'test', ...over });
    h.put('gm_recurring', [tpl('t1', { category: ODD[lang] }), tpl('t2')]); h.run("go('ledger')");
    h.run("editRecTpl('t2')"); h.lang(lang); assert.equal(h.el('re_cat').options.length, 10); h.type('re_amt', '11'); await modalOk(h);
    assert.equal(h.json('gm_recurring')[0].category, ODD[lang]);
    h.run("editRecTpl('t1')"); h.lang(lang); assert.equal(h.el('re_cat').value, ODD[lang]); h.type('re_name', 'New name'); await modalOk(h);
    const t = h.json('gm_recurring')[0]; assert.deepEqual([t.name, t.category, t.mode], ['New name', ODD[lang], 'Card']);
    h.run("postRecurring('t1')"); await modalOk(h);
    const e = h.json('gm_expenses').find(x => x.source === 'recurring'); assert.deepEqual([e.category, e.mode], [ODD[lang], 'Card']);
  });
}

test('a template with no usable category still falls back to Miscellaneous', () => {
  const h = load(); h.put('gm_recurring', [{ id: 'a' }, { id: 'b', category: '' }, { id: 'c', category: { x: 1 } }, { id: 'd', category: 'Rent' }]);
  assert.equal(h.run("getRecTpls().map(function(t){ return t.category; }).join()"), 'Miscellaneous,Miscellaneous,Miscellaneous,Rent');
});

test('dashboard: a kept category is shown as text and never as page code', () => {
  const h = load(); h.put('gm_expenses', [row(h, { id: 'e1', category: '<img id="planted" src="x">' })]); h.run("go('dash')");
  assert.ok(h.doc.body.textContent.includes('Top expense head')); assert.ok(!h.el('planted'), 'no element was made from the category'); assert.ok(h.doc.body.textContent.includes('<img id="planted" src="x">'), 'the words are shown as they are');
});

for (const [name, sst, key, read] of [['business day', '', "setDeno('phys',500,", s => s.physDeno], ['one store', 'WLMHW', "setDenoStore('WLMHW','phys',500,", s => s.byStore.WLMHW.physDeno]]) {
  test(`count box, ${name}: only whole numbers are counted; a minus or a power is dropped from the box and never stored`, () => {
    const h = load(); h.run(`SST='${sst}'; go('stmt')`); const box = () => h.by('oninput', key), put = v => h.run(`${key}${JSON.stringify(v)})`), saved = () => read(h.json('tanishq_statements')[h.today()])[500];
    h.type(box(), '0'); put('0');
    for (const bad of ['-5', '12e3', '2.5']) { h.type(box(), bad); put(bad); assert.ok(!(saved() || 0), bad + ' was not stored'); assert.equal(box().value, '', bad + ' does not stay on screen'); }
    h.type(box(), '12'); put('12'); assert.equal(saved(), 12); put('-3'); assert.equal(saved(), 12, 'the last good count stays'); assert.match(h.toast(), /Whole numbers only/);
    h.run(`${key}'',{validity:{badInput:true}})`); assert.equal(saved(), 12, 'half-way ("12e", "-") the browser sends an empty value: not stored as none');
    put(''); assert.equal(saved(), 0, 'an emptied box still counts as none');
  });
}

/* ================= 2. a form left open past midnight (the shell keeps sending the day the app was opened) ================= */
test('past midnight, with the shell still on yesterday: Save and Add credit write nothing, and the typed text stays until a redraw', async () => {
  const clock = { now: new Date(2026, 11, 22, 23, 59, 50).getTime() }, h = load({ clock }); h.stDate('2026-12-22'); h.run("go('ledger')");
  h.type('f_amt', '12'); h.type('f_desc', 'Late entry'); clock.now += 60000; assert.equal(h.today(), '2026-12-23');
  h.run('addEntry()'); assert.equal(h.run('getLedger().length'), 0); assert.match(h.toast(), /read-only/); assert.equal(h.el('f_desc').value, 'Late entry');
  await h.background(); is(h.el('f_amt'), null, 'the form is gone in a past view');
  h.stDate('2026-12-23'); assert.equal(h.el('f_date').value, '2026-12-23', 'after choosing today the form is back with the right date');
  h.run("go('udhaar')"); h.type('ud_name', 'Test Person'); h.type('ud_amt', '5'); clock.now += 86400000; h.run('addReceivable()'); assert.equal(h.run('getUdhaar().receivables.length'), 0);
});
