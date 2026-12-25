import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { inlineModuleScripts } from './lib/module-bundle.mjs';

/* Payroll, four faults that moved money wrongly:
   1. locking a month wrote off the advance of an employee who was not in that month's pay;
   2. a Full & Final settlement took an advance but left it open, so monthly pay took it again;
   3. an adjustment typed for one employee was also applied to the next employee chosen;
   4. with December open, an advance to be recovered from January was taken in December.
   Harness: the small DOM of payroll-language-choices.test.mjs, plus a save the test can answer (yes, no, late, error),
   a full storage, a past date and a file reader. All data is invented.
   Asha: gross 20,000, November 2026; the settlement before any advance is 21,124. "Open" = still to recover.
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
function load({ month = 'November', year = 2026, rows = [EMP], store = null, keep = null, ro = false, wait = 0, shell = {}, ...over } = {}) {
  const h = { asked: [], yes: true };
  const values = new Map([[KEY, JSON.stringify({ meta: { month, year, holidays: 0, totalDaysOverride: '' }, rows, advances: [], runs: {}, nextId: 10, ...over })]]);
  if (keep) { values.clear(); for (const [k, v] of keep) values.set(k, v); }
  const ls = { getItem: k => values.get(String(k)) ?? null, setItem: (k, v) => { if (h.full && h.full(String(k))) throw new Error('quota'); values.set(String(k), String(v)); }, removeItem: k => { values.delete(String(k)); }, key: i => [...values.keys()][i] ?? null, get length() { return values.size; } };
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
    URL: { createObjectURL() { return 'blob:offline'; }, revokeObjectURL() {} }, alert() {}, confirm(m) { h.asked.push(m); return h.yes; }, prompt() { return ''; }, scrollTo() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    setTimeout: (f, ms, ...a) => { const t = setTimeout(f, ms, ...a); if (t.unref) t.unref(); return t; }, clearTimeout, setInterval() { return 0; }, clearInterval() {}, console: { log() {}, warn() {}, error() {} }
  };
  if (wait) sandbox.__ST_FLUSH_TIMEOUT_MS = wait;
  sandbox.FileReader = class { readAsText(f) { this.result = f; this.onload(); } };
  sandbox.window = sandbox; sandbox.globalThis = sandbox;
  sandbox.parent = Object.assign(shell, { SaagarOwnerSession: { read: () => ({ version: 1, role: 'Owner', isOwner: true, isManager: true }), isOwnerActive: () => true, currentRole: () => 'Owner' }, SaagarReauth: async () => true, ...(store ? { SaagarStore: store } : {}), postMessage(m) { sent.push(m); } });
  const ctx = vm.createContext(sandbox);
  for (const f of ['module-bridge.js', 'module-runtime.js']) vm.runInContext(fs.readFileSync(path.join(root, 'www/shared', f), 'utf8'), ctx, { filename: f });
  vm.runInContext(inlineModuleScripts(html).find(s => s.includes('function calcGM')), ctx, { filename: 'payroll.html' });
  vm.runInContext(fs.readFileSync(path.join(root, 'www/app-i18n.js'), 'utf8'), ctx, { filename: 'app-i18n.js' });   /* the real translation layer */
  const run = c => vm.runInContext(c, ctx);
  run('init()'); if (ro) run('ST_READ_ONLY=true');
  Object.assign(h, {
    run, doc, sent, values, el: id => doc.getElementById(id), text: id => doc.getElementById(id).textContent, json: k => JSON.parse(ls.getItem(k)),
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
  });
  return h;
}

const A = EMP, B = { ...EMP, id: 2, empId: 'ZT02', name: 'Bina Testwala' };
const V = (o = {}) => ({ id: 5, voucherNo: 'GM/ADV/2026/001', empId: 'ZT01', empName: 'Asha Testwala', amount: 6000, emi: 2000, date: '2026-10-01', mode: 'Cash', deductMonth: 'November', deductYear: 2026, createdAt: '2026-10-01T00:00:00.000Z', ...o });
const flush = () => { const q = []; return { q, store: { flush() { return new Promise(r => q.push(r)); }, _status: () => ({ hasFS: true }) }, async ans(v) { q.shift()(v); await settle(); } }; };
const out = h => h.run('advOutstanding(state.advances[0])');
const pay = (h, i = 0) => h.run('calcGM(state.rows[' + i + ']).advance');
const lock = async h => { h.run("switchTab('approval')"); h.el('apApproved').value = 'Owner'; await h.run('lockRun()'); await settle(); };
const gen = async h => { await h.run('fnfGenerate()'); await settle(); };
const list = h => h.run('JSON.stringify(fnfList())') && JSON.parse(h.run('JSON.stringify(fnfList())'));
const line = r => (r.recoveries.find(x => /^Advance/.test(x.label)) || { amt: 0 }).amt;
const pdfs = h => h.sent.filter(m => m.type === 'ST_REPORT' && m.reportType === 'fnfSettlement').length;
const rec = h => h.run('JSON.stringify(state.runs[curKey()].advRecovered)');
const toast = h => h.text('app-toast');
const eq = assert.equal;

test('fault 1: employee not Active, month locked, then settled: the lock recovers nothing, the settlement takes all 6,000', async () => { const h = load({ rows: [{ ...A, active: false }, B], advances: [V()] }); await lock(h); eq(rec(h), '{}'); eq(out(h), 6000);
  h.run("switchTab('hr')"); await gen(h); eq(line(list(h)[0]), 6000); eq(out(h), 0); eq(rec(h), '{}'); });
test('fault 1: the lock records exactly what the frozen pay deducted (2,000)', async () => { const h = load({ advances: [V()] }); await lock(h); eq(rec(h), '{"5":2000}'); eq(out(h), 4000); eq(h.run('Object.values(state.runs[curKey()].snapshot)[0].advance'), 2000); });
test('fault 2: settled, still Active: monthly pay and the lock take nothing more', async () => { const h = load({ advances: [V()] }); eq(pay(h), 2000);
  h.run("switchTab('hr')"); await gen(h); eq(line(list(h)[0]), 6000); eq(out(h), 0); eq(pay(h), 0); eq(h.json(KEY).rows[0].net, h.run('Math.round(calcGM(state.rows[0]).finalPay*100)/100')); await lock(h); eq(rec(h), '{}'); h.period('December', 2026); eq(pay(h), 0); });
test('fault 2: locked, then settled: 2,000 + 4,000; the locked month is unchanged; unlock and lock again', async () => { const h = load({ advances: [V()] }); await lock(h); const was = JSON.stringify(h.json(KEY).runs); h.run("switchTab('hr')"); await gen(h); eq(line(list(h)[0]), 4000); eq(out(h), 0); eq(JSON.stringify(h.json(KEY).runs), was); h.period('December', 2026); eq(pay(h), 0); h.period('November', 2026); await h.run('unlockRun()'); await settle(); eq(pay(h), 2000); await lock(h); eq(rec(h), '{"5":2000}'); eq(out(h), 0); });
test('fault 2: a corrected settlement charges the advance again on paper but counts it once, also after a lock', async () => { const h = load({ advances: [V()] }); h.run("switchTab('hr')"); await gen(h); h.adjust('Leave', 0, 500); await gen(h); let l = list(h); eq(l.length, 2); eq(line(l[0]), 6000); eq(l[0].replaces, l[1].id); eq(l[0].advances[0].now, 0); eq(out(h), 0); assert.match(h.text('fnf-history'), /REPLACED/); await lock(h); h.run("switchTab('hr')"); await gen(h); l = list(h); eq(l.length, 3); eq(line(l[0]), 6000); eq(h.run('advRecoveredTotal(state.advances[0])'), 6000); });
test('fault 2: answering No to REPLACES it? changes nothing', async () => { const h = load({ advances: [V()] }); h.run("switchTab('hr')"); await gen(h); h.yes = false; await gen(h); eq(list(h).length, 1); });
test('fault 2: locked, settled, unlocked, corrected settlement', async () => { const h = load({ advances: [V()] }); await lock(h); h.run("switchTab('hr')"); await gen(h); await h.run('unlockRun()'); await settle(); h.run("switchTab('hr')"); await gen(h); eq(line(list(h)[0]), 6000); eq(pay(h), 0); eq(out(h), 0); eq(h.run('advRecoveredTotal(state.advances[0])'), 6000); });
test('fault 2: a settlement in a later month takes only the new voucher', async () => { const h = load({ advances: [V()] }); h.run("switchTab('hr')"); await gen(h); h.run(`state.advances.push(normalizeAdvance(${JSON.stringify(V({ id: 6, voucherNo: 'GM/ADV/2026/002', amount: 900, emi: 0, deductMonth: 'December' }))}))`); h.period('December', 2026); h.run("switchTab('hr')"); assert.match(h.text('fnfWarn'), /not included here/); await gen(h); eq(line(list(h)[0]), 900); eq(list(h)[0].replaces, undefined); });
for (const mode of ['false', 'autosave']) test('fault 2: failed save (then ' + mode + '), pressed again: advance open until saved, one record, one PDF', async () => { const f = flush(), h = load({ advances: [V()], store: f.store }); h.run("switchTab('hr')"); h.adjust('X', 1, 100); h.run('fnfGenerate()'); await settle(); await f.ans(false); eq(out(h), 6000); eq(pay(h), 2000); eq(pdfs(h), 0); assert.match(h.text('fnf-history'), /NOT SAVED YET/); h.run('fnfReprint(0)'); eq(pdfs(h), 0); assert.match(toast(h), /not saved yet/);
  h.run("switchTab('approval')"); h.el('apApproved').value = 'Owner'; await h.run('lockRun()'); eq(h.run('isCurLocked()'), false); await h.run('delAdvance(5)'); eq(h.run('state.advances.length'), 1); eq(f.q.length, 0);
  h.run("switchTab('hr')");
  if (mode === 'autosave') { h.run('saveState(false)'); await f.ans(true); eq(out(h), 0); eq(h.json(KEY).rows[0].net, h.run('Math.round(calcGM(state.rows[0]).finalPay*100)/100')); }
  h.asked.length = 0; h.run('fnfGenerate()'); await settle(); eq(h.asked.length, 0); await f.ans(true); eq(list(h).length, 1); eq(pdfs(h), 1); eq(out(h), 0); eq(h.json(KEY).advances[0].settled.length, 1); });
test('fault 2: failed save, then other figures: one record only', async () => { const f = flush(), h = load({ advances: [V()], store: f.store }); h.run("switchTab('hr')"); h.run('fnfGenerate()'); await settle(); await f.ans(false); h.adjust('X', 1, 100); await new Promise(r => setTimeout(r, 3)); h.run('fnfGenerate()'); await settle(); await f.ans(true); eq(list(h).length, 1); eq(list(h)[0].replaces, undefined); eq(h.json(KEY).advances[0].settled.length, 1); eq(out(h), 0); });
test('fault 2: failed save, then another employee: refused', async () => { const f = flush(), h = load({ rows: [A, B], advances: [V()], store: f.store }); h.run("switchTab('hr')"); h.run('fnfGenerate()'); await settle(); await f.ans(false); h.pick('fnfEmp', 1); await gen(h); eq(list(h).length, 1); assert.match(toast(h), /Asha Testwala is not saved/); });
for (const k of [FNF, KEY]) test('fault 2: storage full on ' + k + ': no record, advance open, no PDF', async () => { const h = load({ advances: [V()] }); h.run("switchTab('hr')"); h.full = x => x === k; await gen(h); h.full = null; eq(list(h).length, 0); eq(out(h), 6000); eq(pdfs(h), 0); await gen(h); eq(list(h).length, 1); eq(out(h), 0); eq(pdfs(h), 1); });
test('fault 2: read-only past date stores nothing and closes nothing', async () => { const h = load({ advances: [V()], ro: true }); h.run("switchTab('hr')"); const w = JSON.stringify([...h.values]); await gen(h); eq(JSON.stringify([...h.values]), w); eq(out(h), 6000); eq(pdfs(h), 1); });
test('fault 2: restore without the settlement list; older vouchers beside newer settlements; a new voucher with a reused number', async () => { const h = load({ advances: [V()] }); const old = h.values.get(KEY); h.run("switchTab('hr')"); await gen(h); eq(h.report('fnfSettlement').fnf.advances, undefined);
  const a = load({ keep: new Map([[KEY, h.values.get(KEY)]]) }); eq(out(a), 0); eq(pay(a), 0);
  const b = load({ keep: new Map([[KEY, old], [FNF, h.values.get(FNF)]]) }); eq(out(b), 0);
  const c = load({ keep: new Map([[KEY, JSON.stringify({ ...JSON.parse(old), advances: [V({ createdAt: '2026-11-09T00:00:00.000Z' })] })], [FNF, h.values.get(FNF)]]) }); eq(out(c), 6000); });
test('fault 2: an old settlement that names no voucher is not repaired, only a note is shown', async () => { const h = load({ advances: [V()] }); h.values.set(FNF, JSON.stringify([{ id: 'FNF1', empId: 'ZT01', name: 'Asha Testwala', period: 'October 2026', recoveries: [{ label: 'Advance outstanding (all vouchers, full recovery)', amt: 6000 }], earnings: [], net: 1 }])); h.run('loadState()'); h.run("switchTab('hr')"); eq(out(h), 6000); eq(pay(h), 2000); assert.match(h.text('fnfWarn'), /did not note which/); });
test('fault 2: two people with the same name: the advance is taken from one settlement only', async () => { const h = load({ rows: [A, { ...B, name: A.name }], advances: [V({ empId: '', emi: 0, amount: 1000 })] }); h.run("switchTab('hr')"); assert.match(h.text('fnfWarn'), /more than one employee/); await gen(h); eq(line(list(h)[0]), 1000); h.pick('fnfEmp', 1); await gen(h); eq(line(list(h)[0]), 0); eq(h.run('state.advances[0].settled.length'), 1); });
test('fault 1: two people with the same name, both in the pay: the lock records what the pay really took', async () => { const h = load({ rows: [A, { ...B, name: A.name }], advances: [V({ empId: '', emi: 1000, amount: 4000 })] }); await lock(h); eq(rec(h), '{"5":2000}'); });
test('fault 3: adjustment rows stay for the same employee and go when another is chosen', async () => { const h = load({ rows: [A, B] }); h.run("switchTab('hr')"); h.adjust('X', 1, 1775); eq(h.run('fnfCompose(0).net'), 21124 - 1775);
  h.run("switchTab('adv')"); h.run("switchTab('hr')"); eq(h.doc.querySelectorAll('.fnf-mrow').length, 1); h.pick('fnfEmp', 1); eq(h.run('fnfCompose(1).net'), 21124); eq(h.doc.querySelectorAll('.fnf-mrow').length, 0); assert.match(toast(h), /cleared/); });
test('fault 3: the list moved under the choice: Generate stops first and never uses the old rows', async () => { const h = load({ rows: [A, B, { ...B, id: 3, empId: 'ZT03', name: 'Chitra' }] }); h.run("switchTab('hr')"); h.pick('fnfEmp', 1); h.adjust('X', 1, 1775); h.run('state.rows.splice(0,1)'); await gen(h); eq(list(h).length, 0); await gen(h); eq(list(h)[0].name, 'Chitra'); eq(list(h)[0].net, 21124); });
for (const lang of ['en','hi','mr']) test('fault 4: December open, January chosen: January 2027 (' + lang + ')', async () => { const h = load({ month: 'December' }); h.open('adv', lang); h.pick('advMonth', 0); eq(h.el('advYear').value, '2027'); h.pick('advMonth', 11); eq(h.el('advYear').value, '2026'); h.pick('advMonth', 0); h.type('advAmt', 4750); h.run('createAdvance()'); const v = h.json(KEY).advances[0]; eq(v.deductMonth + v.deductYear, 'January2027'); eq(pay(h), 0); eq(h.el('advYear').value, '2026'); eq(h.el('advMonth').value, 'December'); h.period('January', 2027); eq(pay(h), 4750); });
test('fault 4: a typed year is kept; a month before the open one is refused', async () => { const h = load({ month: 'December' }); h.run("switchTab('adv')"); h.type('advYear', 2026); h.pick('advMonth', 0); h.type('advAmt', 100); h.run('createAdvance()'); eq(h.json(KEY).advances.length, 0); assert.match(toast(h), /before the open pay month/); h.type('advYear', 2028); h.pick('advMonth', 2); eq(h.el('advYear').value, '2028'); h.run('createAdvance()'); eq(h.json(KEY).advances[0].deductYear, 2028); });
for (const auto of [false, true]) test('fault 4: failed voucher save, pressed again: one voucher for the right person (autosave between: ' + auto + ')', async () => { const f = flush(), h = load({ month: 'December', rows: [A, B], store: f.store }); h.run("switchTab('adv')"); h.pick('advEmp', 1); h.pick('advMonth', 0); h.type('advAmt', 4750); h.run('createAdvance()'); await f.ans(false); eq(h.el('advEmp').value, '1'); eq(h.el('advMonth').value, 'January'); if (auto) { h.run('saveState(false)'); await f.ans(true); h.run("switchTab('adv')"); } h.run('createAdvance()'); await f.ans(true); eq(h.json(KEY).advances.length, 1); eq(h.json(KEY).advances[0].empId, 'ZT02'); eq(h.el('advAmt').value, ''); eq(h.el('advEmp').value, '1'); });
test('fault 4: after Close Month the form shows the new month and year', async () => { const h = load({ month: 'December' }); h.run("switchTab('adv')"); await lock(h); await h.run('closeMonth()'); await settle(); h.run("switchTab('adv')"); eq(h.el('advYear').value, '2027'); eq(h.el('advMonth').value, 'January'); });
test('fault 1: Active again next month: the advance is still there to recover', async () => { const h = load({ rows: [{ ...A, active: false }, B], advances: [V()] }); await lock(h); h.period('December', 2026); h.run('state.rows[0].active=true'); eq(pay(h), 2000); });
test('fault 2: advance larger than the dues: only the part the dues cover is closed', async () => { const h = load({ rows: [{ ...A }], advances: [V({ amount: 30000 })] }); h.run("switchTab('hr')"); assert.match(h.text('fnfWarn'), /8,876 of the advance is more than the dues/); await gen(h); eq(list(h)[0].net, 21124 - 30000); eq(line(list(h)[0]), 30000); eq(out(h), 8876); eq(h.run('advRecoveredTotal(state.advances[0])'), 21124); });
test('fault 1: the unlock question names people who left after the lock', async () => { const h = load({ rows: [A, B], advances: [V()] }); await lock(h); h.run('state.rows[0].active=false'); h.asked.length = 0; await h.run('unlockRun()'); await settle(); assert.match(h.asked[0], /Not Active now: Asha/); });
test('fault 1: the old manual advance figure is not recorded as a voucher recovery', async () => { const h = load({ rows: [{ ...A, active: false, advance: 700 }, { ...B, advance: 300 }] }); await lock(h); eq(rec(h), '{}'); eq(h.run('payTotals().T.adv'), 300); });
test('fault 2: an advance with paise closes exactly', async () => { const h = load({ advances: [V({ amount: 999.5, emi: 0 })] }); h.run("switchTab('hr')"); await gen(h); eq(line(list(h)[0]), 1000); eq(out(h), 0); });

/* ---------- more ways a save can end, import, reset ---------- */
for (const how of ['no answer in time', 'an error']) test('fault 2: the save ends with ' + how + ': nothing closed, then one record', async () => {
  let mode = how; const h = load({ advances: [V()], wait: 40, store: { flush: () => (mode === 'an error' ? Promise.reject(new Error('disk')) : mode ? new Promise(() => {}) : Promise.resolve(true)), _status: () => ({ hasFS: true }) } });
  h.run("switchTab('hr')"); h.run('fnfGenerate()'); await new Promise(r => setTimeout(r, 90)); await settle();
  eq(pdfs(h), 0); eq(out(h), 6000); eq(pay(h), 2000); mode = ''; await gen(h); eq(list(h).length, 1); eq(pdfs(h), 1); eq(out(h), 0);
});
const file = (h, text) => { h.run('__f=' + JSON.stringify(text)); h.run('importJSON({target:{files:[__f],value:""}})'); };
test('fault 2: importing an older Payroll file closes the advance again and keeps it closed after a restart', async () => {
  const h = load({ advances: [V()] }), old = h.values.get(KEY); h.run("switchTab('hr')"); await gen(h); file(h, old);
  eq(out(h), 0); eq(pay(h), 0); eq(h.json(KEY).advances[0].settled.length, 1); eq(out(load({ keep: h.values })), 0);
});
test('fault 2: import and Reset all wait while a settlement is not saved', async () => {
  const f = flush(), h = load({ advances: [V()], store: f.store }), old = h.values.get(KEY); h.run("switchTab('hr')"); h.run('fnfGenerate()'); await settle(); await f.ans(false);
  const was = JSON.stringify([...h.values]); file(h, old); assert.match(toast(h), /not saved yet/); await h.run('resetAll()'); await settle();
  eq(JSON.stringify([...h.values]), was); eq(f.q.length, 0); eq(out(h), 6000);
});
test('fault 2: Reset all, a new voucher with the same number, and undo of the reset', async () => {
  const h = load({ advances: [V()] }); h.run("switchTab('hr')"); await gen(h); await h.run('resetAll()'); await settle(); eq(h.run('state.advances.length'), 0);
  const copy = JSON.parse(h.values.get([...h.values.keys()].find(k => k.includes('module_reset_payroll')))).keys[KEY];
  const again = load({ keep: new Map([...h.values, [KEY, JSON.stringify({ ...JSON.parse(copy), advances: [V({ createdAt: '2026-12-01T00:00:00.000Z' })] })]]) }); eq(out(again), 6000);
  const undone = load({ keep: new Map([...h.values, [KEY, copy]]) }); eq(out(undone), 0); eq(pay(undone), 0);
});
test('fault 1: a voucher whose employee was deleted is not marked recovered', async () => { const h = load({ rows: [B], advances: [V()] }); await lock(h); eq(rec(h), '{}'); eq(out(h), 6000); });
test('faults 1 and 2: a month locked before this fix keeps its recorded recoveries', () => {
  const runs = { 'October-2026': { status: 'locked', snapshot: {}, advRecovered: { 5: 6000 } } }, h = load({ rows: [{ ...A, active: false }], advances: [V({ deductMonth: 'October' })], runs });
  eq(out(h), 0); h.run('saveState(false)'); assert.deepEqual(h.json(KEY).runs['October-2026'], runs['October-2026']); eq(h.json(KEY).advances[0].settled, undefined);
});
test('fault 3: a new settlement after the first one does not carry the rows to the next employee', async () => {
  const h = load({ rows: [A, B] }); h.run("switchTab('hr')"); h.adjust('Uniform', 1, 1775); await gen(h); h.pick('fnfEmp', 1); await gen(h);
  assert.deepEqual(list(h).map(r => [r.name, r.net]), [['Bina Testwala', 21124], ['Asha Testwala', 19349]]);
});

/* ---------- after the audits ---------- */
const settled = h => h.run('advSettled(state.advances[0])');
test('audit: the open rest of a large advance: corrected papers, cash received, smaller dues, restart', async () => {
  const h = load({ advances: [V({ amount: 30000 })] }); h.run("switchTab('hr')"); await gen(h); eq(out(h), 8876);
  await gen(h); eq(line(list(h)[0]), 30000); eq(out(h), 8876);
  const cash = h.adjust('Cash received', 0, 8876); await gen(h); eq(list(h)[0].net, 0); eq(out(h), 0);
  h.type(cash.querySelector('.fnf-mamt'), 876); await gen(h); eq(out(h), 8000); eq(settled(h), 22000);
  const again = load({ keep: h.values }); eq(out(again), 8000); eq(settled(again), 22000);
  eq(out(load({ keep: new Map([[KEY, h.values.get(KEY)]]) })), 8000);
  const old = JSON.parse(h.values.get(KEY)); delete old.advances[0].settled; eq(out(load({ keep: new Map([...h.values, [KEY, JSON.stringify(old)]]) })), 8000);
});
test('audit: a large advance and a deduction: the deduction comes first; two vouchers: the older one first', async () => {
  const h = load({ advances: [V({ amount: 15000 }), V({ id: 6, voucherNo: 'GM/ADV/2026/002', amount: 10000 })] }); h.run("switchTab('hr')"); h.adjust('Uniform', 1, 1124); await gen(h);
  eq(out(h), 0); eq(h.run('advOutstanding(state.advances[1])'), 5000);
});
test('audit: a corrected large settlement whose save fails leaves the first one in force', async () => {
  const f = flush(), h = load({ advances: [V({ amount: 30000 })], store: f.store }); h.run("switchTab('hr')"); h.run('fnfGenerate()'); await settle(); await f.ans(true); eq(out(h), 8876);
  h.adjust('Less', 1, 1000); h.run('fnfGenerate()'); await settle(); await f.ans(false); eq(out(h), 8876); h.run('fnfGenerate()'); await settle(); await f.ans(true); eq(out(h), 9876); eq(list(h).length, 2);
});
test('audit: employee deleted and added again with the same ID: the corrected settlement takes over the advance', async () => {
  const h = load({ advances: [V()] }); h.run("switchTab('hr')"); await gen(h); h.run('state.rows=[normalizeRow({...state.rows[0],id:11})]'); h.run("switchTab('hr')"); assert.doesNotMatch(h.text('fnfWarn'), /not included here/);
  h.asked.length = 0; await gen(h); assert.match(h.asked[0], /REPLACES/); eq(line(list(h)[0]), 6000); eq(list(h)[0].net, 15124); eq(out(h), 0); eq(settled(h), 6000);
});
for (const [what, from, to] of [['added', { empId: '' }, { empId: 'ZT01' }], ['changed', {}, { empId: 'ZT01-X' }], ['blank and name corrected', { empId: '' }, { name: 'Asha Testvala' }]]) test('audit: Employee ID ' + what + ' between two settlements: asked, and the advance is on the second paper', async () => {
  const h = load({ rows: [{ ...A, ...from }], advances: [V(from)] }); h.run("switchTab('hr')"); await gen(h); h.run('Object.assign(state.rows[0],' + JSON.stringify(to) + ')'); h.run("switchTab('hr')"); assert.match(h.text('fnfWarn'), /already saved/);
  h.asked.length = 0; await gen(h); assert.match(h.asked[0], /REPLACES/); eq(line(list(h)[0]), 6000); eq(list(h)[0].replaces, list(h)[1].id); eq(out(h), 0); eq(settled(h), 6000);
});
test('audit: another person on a row number used before is not taken for the settled one', async () => {
  const h = load({ advances: [V()] }); h.run("switchTab('hr')"); await gen(h); h.run('state.rows=[normalizeRow(' + JSON.stringify({ ...B, id: 1 }) + ')]'); h.run("switchTab('hr')"); h.asked.length = 0; await gen(h); eq(h.asked.length, 0); eq(list(h)[0].replaces, undefined); eq(line(list(h)[0]), 0);
});
test('audit: a settlement in the next month without the advance asks first; No makes no paper', async () => {
  const h = load({ advances: [V()] }); h.run("switchTab('hr')"); await gen(h); await lock(h); await h.run('closeMonth()'); await settle(); h.run("switchTab('hr')"); h.asked.length = 0; h.yes = false; await gen(h);
  eq(h.asked.length, 1); assert.match(h.asked[0], /6,000.*November 2026[\s\S]*December 2026/); eq(list(h).length, 1); h.yes = true; await gen(h); eq(list(h).length, 2); eq(line(list(h)[0]), 0);
});
for (const k of [FNF, KEY]) test('audit: save not confirmed, then other figures with the storage full on ' + k + ': stored data stays consistent', async () => {
  const f = flush(), h = load({ advances: [V()], store: f.store }); h.run("switchTab('hr')"); h.run('fnfGenerate()'); await settle(); await f.ans(false); h.adjust('X', 1, 100); h.full = x => x === k; await gen(h); h.full = null;
  assert.match(toast(h), /not saved yet/); eq(out(h), 6000); eq(pdfs(h), 0); const n = load({ keep: h.values }); eq(settled(n), list(n).length ? 6000 : 0);
  await new Promise(r => setTimeout(r, 3)); h.run('fnfGenerate()'); await settle(); await f.ans(true); eq(list(h).length, 1); eq(list(h)[0].net, 15024); eq(out(h), 0); eq(pdfs(h), 1);
});
test('audit: not saved, Payroll left and opened again: still NOT SAVED YET, advance open; a good save clears it', async () => {
  const f = flush(), shell = {}, a = load({ advances: [V()], store: f.store, shell }); a.run("switchTab('hr')"); a.run('fnfGenerate()'); await settle(); await f.ans(false);
  const h = load({ keep: a.values, store: f.store, shell }); h.run("switchTab('hr')"); assert.match(h.text('fnf-history'), /NOT SAVED YET/); eq(out(h), 6000); eq(pay(h), 2000);
  h.run('fnfGenerate()'); await settle(); await f.ans(true); eq(list(h).length, 1); eq(pdfs(h), 1); eq(out(h), 0);
  const c = load({ keep: h.values, store: f.store, shell }); c.run("switchTab('hr')"); assert.doesNotMatch(c.text('fnf-history'), /NOT SAVED YET/); eq(out(c), 0);
});
for (const redraw of [false, true]) test('audit: the Year box is emptied: the year follows the month again (tab left between: ' + redraw + ')', async () => {
  const h = load({ month: 'December' }); h.run("switchTab('adv')"); h.type('advYear', ''); if (redraw) h.run("switchTab('gm');switchTab('adv')"); h.pick('advMonth', 0); eq(h.el('advYear').value, '2027'); h.pick('advMonth', 11); eq(h.el('advYear').value, '2026'); h.type('advAmt', 4750); h.run('createAdvance()'); eq(pay(h), 4750);
});
test('audit: a start more than two months ahead is asked before the voucher is made', async () => {
  const h = load(); h.run("switchTab('adv')"); h.type('advAmt', 4750); h.pick('advMonth', 9); h.yes = false; h.run('createAdvance()'); assert.match(h.asked[0], /October 2027/); eq(h.run('state.advances.length'), 0); eq(h.el('advAmt').value, '4750');
  h.yes = true; h.run('createAdvance()'); eq(h.json(KEY).advances[0].deductYear, 2027); h.asked.length = 0; h.type('advAmt', 100); h.pick('advMonth', 0); h.run('createAdvance()'); eq(h.asked.length, 0); eq(h.json(KEY).advances.length, 2);
});
for (const [what, label, amount] of [['label', 'Leave encashment', ''], ['amount', '', 500]]) test('audit: a row with only a ' + what + ' is not removed silently', () => {
  const h = load({ rows: [A, B] }); h.run("switchTab('hr')"); h.adjust(label, 0, amount); h.pick('fnfEmp', 1); eq(h.doc.querySelectorAll('.fnf-mrow').length, 0); assert.match(toast(h), /cleared/);
});
test('audit: other figures could not be stored, then the first figures again: that settlement is saved and closes the advance', async () => {
  const f = flush(), h = load({ advances: [V()], store: f.store }); h.run("switchTab('hr')"); h.run('fnfGenerate()'); await settle(); await f.ans(false); const r = h.adjust('X', 1, 100); h.full = x => x === KEY; await gen(h); h.full = null; assert.match(h.text('fnf-history'), /NOT SAVED YET/);
  h.type(r.querySelector('.fnf-mamt'), ''); h.run('fnfGenerate()'); await settle(); await f.ans(true); eq(list(h).length, 1); eq(out(h), 0); eq(h.json(KEY).advances[0].settled.length, 1);
});
/* guards and figures on screen that nothing checked before */
test('audit: unlock and Close Month wait while a settlement is not saved', async () => {
  const f = flush(), h = load({ advances: [V()], runs: { 'November-2026': { status: 'locked', snapshot: {}, advRecovered: {} } }, store: f.store });
  h.run(`state.runs['November-2026'].snapshot={zt01:calcGM(state.rows[0])}`); h.run("switchTab('hr')"); h.run('fnfGenerate()'); await settle(); await f.ans(false); h.asked.length = 0;
  await h.run('unlockRun()'); eq(h.run('isCurLocked()'), true); assert.match(toast(h), /not saved yet/); await h.run('closeMonth()'); eq(h.run('state.meta.month'), 'November'); eq(h.asked.length, 0); eq(f.q.length, 0);
});
test('audit: advances of a person not in the pay are not counted as taken; the F&F amount and the delete warning are shown', async () => {
  const h = load({ rows: [{ ...A, active: false }, B], advances: [V()] }); h.run('updateBadges()'); h.run("switchTab('adv')"); eq(h.text('badge-adv'), '0'); eq(h.text('adv-hs-amt'), '₹0');
  h.run("switchTab('hr')"); await gen(h); h.run("switchTab('adv')"); assert.match(h.text('adv-body'), /F&F 6,000/); h.asked.length = 0; h.yes = false; await h.run('delAdvance(5)'); assert.match(h.asked[0], /recovered in a Full & Final settlement/);
});
test('audit: a typed year is forgotten when another pay month is opened', () => {
  const h = load(); h.run("switchTab('adv')"); h.type('advYear', 2029); h.period('December', 2026); h.run("switchTab('gm');switchTab('adv')"); eq(h.el('advYear').value, '2026'); h.pick('advMonth', 0); eq(h.el('advYear').value, '2027');
});

/* ---------- repair round 2: whose settlement is it, cash in parts, an unsaved settlement after leaving Payroll ---------- */
const NOID = { ...A, empId: '' }, VN = (o = {}) => V({ empId: '', ...o });
const settledNoId = async (o = {}) => { const h = load({ rows: [NOID], advances: [VN()], ...o }); h.run("switchTab('hr')"); await gen(h); h.asked.length = 0; return h; };
const change = (h, o) => { h.run('Object.assign(state.rows[0],' + JSON.stringify(o) + ')'); h.run("switchTab('hr')"); };
const names = h => list(h).map(r => [r.name, r.net, !!r.replaces]);
const waitMs = () => new Promise(r => setTimeout(r, 3));

for (const id of ['', 'ZT02']) test('round 2: row of a person without ID reused for another person (ID now "' + id + '"): asked by name; No: own settlement, the first one is untouched', async () => {
  const h = await settledNoId(), was = JSON.stringify(list(h)[0]); change(h, { name: 'Bina Testwala', empId: id });
  assert.match(h.text('fnfNet'), /21,124/); assert.match(h.text('fnfWarn'), /Bina Testwala[\s\S]*same person as Asha Testwala[\s\S]*15,124/);
  h.yes = false; await waitMs(); await gen(h); eq(h.asked.length, 1); assert.match(h.asked[0], /Is Bina Testwala[\s\S]*same person as Asha Testwala[\s\S]*15,124[\s\S]*21,124/);
  assert.deepEqual(names(h), [['Bina Testwala', 21124, false], ['Asha Testwala', 15124, false]]); eq(JSON.stringify(list(h)[1]), was); eq(settled(h), 6000); assert.doesNotMatch(h.text('fnf-history'), /REPLACED/);
  /* her own correction later: no question about Asha any more */
  h.asked.length = 0; h.yes = true; await waitMs(); await gen(h); eq(h.asked.length, 1); assert.doesNotMatch(h.asked[0], /Asha/); eq(list(h)[0].net, 21124); eq(list(h)[0].replaces, list(h)[1].id); eq(settled(h), 6000);
});
test('round 2: the new person has an own advance: only that one is taken on No, both on Yes', async () => {
  for (const yes of [false, true]) { const h = await settledNoId({ advances: [VN(), VN({ id: 6, voucherNo: 'GM/ADV/2026/002', empName: 'Bina Testwala', amount: 1000 })] }); eq(line(list(h)[0]), 6000); change(h, { name: 'Bina Testwala' }); h.yes = yes; await waitMs(); await gen(h); eq(line(list(h)[0]), yes ? 7000 : 1000); eq(settled(h), 6000); eq(h.run('advOutstanding(state.advances[1])'), 0); }
});
test('round 2: name corrected, Yes: the advance is on the new paper once, with a voucher made later under the old name', async () => {
  const h = await settledNoId(); h.run(`state.advances.push(normalizeAdvance(${JSON.stringify(VN({ id: 6, voucherNo: 'GM/ADV/2026/002', amount: 900, emi: 0 }))}))`); change(h, { name: 'Asha Testvala' });
  await waitMs(); await gen(h); eq(h.asked.length, 1); assert.match(h.asked[0], /REPLACES/); eq(line(list(h)[0]), 6900); eq(settled(h), 6000); eq(h.run('advOutstanding(state.advances[1])'), 0);
  /* the old spelling again: the newest paper is replaced, not the first */
  change(h, { name: 'Asha Testwala' }); await waitMs(); await gen(h); eq(list(h)[0].replaces, list(h)[1].id); eq(line(list(h)[0]), 6900); eq(settled(h), 6000);
});
test('round 2: ID added and name corrected together: asked, not lost silently', async () => { const h = await settledNoId(); change(h, { empId: 'ZT01', name: 'Asha Testvala' }); await waitMs(); await gen(h); eq(h.asked.length, 1); eq(line(list(h)[0]), 6000); eq(settled(h), 6000); });
test('round 2: PIN refused after Yes: nothing stored, and the next Generate asks again', async () => {
  const h = await settledNoId(); change(h, { name: 'Bina Testwala' }); h.run('var __re=window.parent.SaagarReauth;window.parent.SaagarReauth=async()=>false'); await gen(h); eq(list(h).length, 1); h.run('renderFnfPreview()'); assert.match(h.text('fnfNet'), /21,124/);
  h.run('window.parent.SaagarReauth=__re'); h.yes = false; await waitMs(); await gen(h); eq(h.asked.length, 2); eq(list(h)[0].net, 21124);
});
for (const yes of [true, false]) test('round 2: same person ' + yes + ', save fails, pressed again: same record, no second question', async () => {
  const f = flush(), h = load({ rows: [NOID], advances: [VN()], store: f.store }); h.run("switchTab('hr')"); h.run('fnfGenerate()'); await settle(); await f.ans(true); change(h, { name: 'Bina Testwala' }); h.asked.length = 0; h.yes = yes; await waitMs();
  h.run('fnfGenerate()'); await settle(); await f.ans(false); h.run("switchTab('hr')"); h.run('fnfGenerate()'); await settle(); await f.ans(true); eq(h.asked.length, 1); eq(list(h).length, 2); eq(list(h)[0].net, yes ? 15124 : 21124); eq(settled(h), 6000);
});
test('round 2: same ID, other name: both are named; No makes no paper and says what to do', async () => {
  const h = load({ advances: [V()] }); h.run("switchTab('hr')"); await gen(h); change(h, { name: 'Bina Testwala' }); assert.match(h.text('fnfWarn'), /given to Asha Testwala/); h.asked.length = 0; h.yes = false; await gen(h);
  assert.match(h.asked[0], /Bina Testwala[\s\S]*Asha Testwala/); eq(list(h).length, 1); assert.match(toast(h), /own Employee ID/);
});
test('round 2: ID changed, but it is another person of the same name: No leaves the first settlement alone', async () => {
  const h = load({ advances: [V()] }); h.run("switchTab('hr')"); await gen(h); change(h, { empId: 'ZT09' }); h.asked.length = 0; h.yes = false; await waitMs(); await gen(h); assert.match(h.asked[0], /ZT09[\s\S]*ZT01/); assert.deepEqual(names(h), [['Asha Testwala', 21124, false], ['Asha Testwala', 15124, false]]);
});
test('round 2: a second person of the same name, first one got an ID: the first keeps the settlement', async () => {
  const h = await settledNoId(); change(h, { empId: 'ZT01' }); await waitMs(); await gen(h); eq(list(h).length, 2); h.run('state.rows.push(normalizeRow(' + JSON.stringify({ ...NOID, id: 12 }) + '))'); h.run("switchTab('hr')"); h.pick('fnfEmp', 1); await waitMs(); await gen(h); eq(list(h)[0].replaces, undefined); eq(line(list(h)[0]), 0); eq(settled(h), 6000);
});
test('round 2: the row is reused and the first person is entered again on a new row: both are asked, neither is guessed', async () => {
  const h = await settledNoId(); change(h, { name: 'Bina Testwala' }); h.run('state.rows.push(normalizeRow(' + JSON.stringify({ ...NOID, id: 12 }) + '))'); h.run("switchTab('hr')"); h.yes = false; await waitMs(); await gen(h); eq(list(h)[0].net, 21124);
  h.pick('fnfEmp', 1); h.yes = true; h.asked.length = 0; await waitMs(); await gen(h); assert.match(h.asked[0], /same person/); eq(line(list(h)[0]), 6000); eq(list(h)[0].replaces, list(h)[2].id); eq(settled(h), 6000);
});
test('round 2: cash in parts: the note asks for the total received so far', async () => {
  const h = load({ advances: [V({ amount: 30000 })] }); h.run("switchTab('hr')"); assert.match(h.text('fnfWarn'), /TOTAL received so far/); await gen(h);
  const c = h.adjust('Cash received', 0, 4000); await waitMs(); await gen(h); eq(out(h), 4876); h.type(c.querySelector('.fnf-mamt'), 4876); assert.match(h.text('fnfWarn'), /4,000 of the advance[\s\S]*TOTAL received so far/); h.type(c.querySelector('.fnf-mamt'), 8876); assert.doesNotMatch(h.text('fnfWarn'), /TOTAL/); await waitMs(); await gen(h); eq(out(h), 0);
});
const unsaved = async (rows = [A], first = 0) => { const f = flush(), shell = {}, a = load({ rows, advances: [V()], store: f.store, shell }); a.run("switchTab('hr')"); a.pick('fnfEmp', first); a.type('fnfLastDay', '2026-11-20'); a.adjust('Uniform', 1, 900); a.run('fnfGenerate()'); await settle(); await f.ans(false); return { f, a, shell, back: () => { const h = load({ keep: a.values, store: f.store, shell }); h.run("switchTab('hr')"); return h; } }; };
for (const rows of [[A], [B, A]]) test('round 2: not saved, Payroll left and opened again: the form shows the stored figures and Generate saves that record (' + rows.length + ' employees)', async () => {
  const u = await unsaved(rows, rows.length - 1), was = list(u.a)[0], h = u.back(); eq(was.net, 14224);
  assert.match(h.text('fnfNet'), /14,224/); assert.match(h.text('fnfWarn'), /14,224[\s\S]*NOT SAVED YET/); eq(h.el('fnfLastDay').value, '2026-11-20'); eq(h.doc.querySelectorAll('.fnf-mrow').length, 1);
  await waitMs(); h.run('fnfGenerate()'); await settle(); eq(h.asked.length, 0); await u.f.ans(true); assert.deepEqual(list(h), [was]); eq(h.report('fnfSettlement').fnf.net, 14224); eq(out(h), 0);
});
test('round 2: not saved, reopened, figures changed: asked with both amounts; No keeps the stored one', async () => {
  const u = await unsaved(), h = u.back(), was = list(h); h.type(h.doc.querySelector('.fnf-mamt'), 100); h.yes = false; await gen(h); assert.match(h.asked[0], /14,224[\s\S]*15,024/); assert.deepEqual(list(h), was);
  h.yes = true; await waitMs(); h.run('fnfGenerate()'); await settle(); await u.f.ans(true); eq(list(h).length, 1); eq(list(h)[0].net, 15024); eq(list(h)[0].lastDay, '2026-11-20'); eq(out(h), 0);
});
test('round 2: not saved, another employee chosen and back: the typed deduction is there again', async () => {
  const u = await unsaved([A, B]), h = u.a; h.pick('fnfEmp', 1); eq(h.doc.querySelectorAll('.fnf-mrow').length, 0); h.pick('fnfEmp', 0); assert.match(h.text('fnfNet'), /14,224/); h.asked.length = 0; h.run('fnfGenerate()'); await settle(); await u.f.ans(true); eq(h.asked.length, 0); eq(list(h).length, 1); eq(list(h)[0].net, 14224);
});
test('round 2: not saved, then another pay month: the waiting settlement is not dropped without a question', async () => {
  const u = await unsaved(), h = u.a; h.period('December', 2026); h.run("switchTab('hr')"); h.asked.length = 0; h.yes = false; await gen(h); assert.match(h.asked[0], /November 2026/); eq(list(h).length, 1); eq(list(h)[0].period, 'November 2026');
});
test('round 2: a name changed before the first settlement: the open advance that fits nobody is named on screen', async () => {
  const h = load({ rows: [NOID], advances: [VN()] }); h.run("switchTab('hr')"); assert.doesNotMatch(h.text('fnfWarn'), /fits no employee/); change(h, { name: 'Asha Testvala' }); assert.match(h.text('fnfWarn'), /fits no employee now: GM\/ADV\/2026\/001, Asha Testwala, ₹6,000/);
});
test('round 2: past date: the question is asked too, and nothing is stored', async () => {
  const s = await settledNoId(), h = load({ keep: s.values, ro: true }); h.run("state.rows[0].name='Bina Testwala'"); h.run("switchTab('hr')"); const w = JSON.stringify([...h.values]); h.yes = false; await gen(h); assert.match(h.asked[0], /same person/); eq(h.report('fnfSettlement').fnf.net, 21124); eq(JSON.stringify([...h.values]), w);
});
test('round 2: a settlement that was already replaced is never offered again to another row', async () => {
  const h = await settledNoId(); change(h, { empId: 'ZT01' }); await waitMs(); await gen(h); eq(list(h).length, 2); change(h, { name: 'Bina Testwala' }); h.run('state.rows.push(normalizeRow(' + JSON.stringify({ ...NOID, id: 12 }) + '))'); h.run("switchTab('hr')"); h.pick('fnfEmp', 1); eq(h.run('fnfFound(state.rows[1])'), null);
});
test('round 2: Yes, save fails, Payroll left and opened again: the Yes is remembered and the same record is saved', async () => {
  const f = flush(), shell = {}, a = load({ rows: [NOID], advances: [VN()], store: f.store, shell }); a.run("switchTab('hr')"); a.run('fnfGenerate()'); await settle(); await f.ans(true); change(a, { name: 'Asha Testvala' }); await waitMs(); a.run('fnfGenerate()'); await settle(); await f.ans(false); const was = list(a);
  const h = load({ keep: a.values, store: f.store, shell }); h.run("switchTab('hr')"); assert.match(h.text('fnfNet'), /15,124/); h.run('fnfGenerate()'); await settle(); await f.ans(true); eq(h.asked.length, 0); assert.deepEqual(list(h), was); eq(settled(h), 6000);
});
test('round 2: not saved for November: its typed rows do not come back in December', async () => {
  const u = await unsaved([A, B]), h = u.a; h.period('December', 2026); h.pick('fnfEmp', 1); h.pick('fnfEmp', 0); eq(h.doc.querySelectorAll('.fnf-mrow').length, 0);
});

/* ---------- repair round 3: a settlement of this month that no employee has by name and ID any more ---------- */
const again = /already saved: net ₹15,124, with an advance of ₹6,000 on it\. No employee has that name and ID now/;
const restaff = (h, rows, i = 0) => { h.run('state.rows=' + JSON.stringify(rows) + '.map(normalizeRow)'); h.run("switchTab('hr')"); h.pick('fnfEmp', i); h.asked.length = 0; };
const paid = async (o = {}) => { const h = load({ advances: [V()], ...o }); h.run("switchTab('hr')"); await gen(h); assert.doesNotMatch(h.text('fnfWarn'), /No employee has/); return h; };
for (const [what, from, to, back] of [
  ['ID and name changed on the row', {}, { empId: 'ZT11', name: 'Asha Testvala' }, { empId: 'ZT01' }],
  ['deleted and added again with a new ID and spelling', {}, { id: 11, empId: 'ZT11', name: 'Asha Testvala' }, { empId: 'ZT01' }],
  ['no ID, deleted and added again with a corrected spelling', { empId: '' }, { id: 11, empId: '', name: 'Asha Testvala' }, { name: 'Asha Testwala' }],
  ['no ID, deleted and added again with an ID and a corrected spelling', { empId: '' }, { id: 11, empId: 'ZT11', name: 'Asha Testvala' }, { empId: '', name: 'Asha Testwala' }],
  ['no ID, deleted and added again with an ID, same name', { empId: '' }, { id: 11, empId: 'ZT11' }, { empId: '' }]
]) for (const late of [false, true]) test('round 3: ' + what + ': the screen names the first paper, and its advice works' + (late ? ', also after a second paper was made' : ''), async () => {
  const h = await paid({ rows: [{ ...A, ...from }], advances: [V(from)] }), first = list(h)[0].id, now = { ...A, ...from, ...to }; restaff(h, [now]);
  assert.match(h.text('fnfNet'), /21,124/); assert.match(h.text('fnfWarn'), again); assert.match(h.text('fnfWarn'), from.empId === '' ? /put back the name Asha Testwala, with no Employee ID,/ : /put back the Employee ID ZT01/);
  if (late) { await waitMs(); await gen(h); eq(list(h)[0].net, 21124); assert.match(h.text('fnfWarn'), again); }
  restaff(h, [{ ...now, ...back }]); await waitMs(); await gen(h); assert.match(h.asked[0], /REPLACES/); eq(list(h)[0].replaces, first); eq(list(h)[0].net, 15124); eq(settled(h), 6000); eq(out(h), 0);
});
test('round 3: a paper without an advance is named too: the salary could be paid twice', async () => {
  const h = load(); h.run("switchTab('hr')"); await gen(h); restaff(h, [{ ...A, empId: 'ZT11', name: 'Asha Testvala' }]); assert.match(h.text('fnfWarn'), /already saved: net ₹21,124\. No employee has that name and ID now/);
});
test('round 3: the old ID was given to another person: the first person, now with a new ID, is warned', async () => {
  const h = await paid(); restaff(h, [{ ...B, id: 1, empId: 'ZT01' }, { ...A, id: 11, empId: 'ZT11' }], 1); assert.match(h.text('fnfNet'), /21,124/); assert.match(h.text('fnfWarn'), again);
});
test('round 3: the row without ID was reused and the first person is on a new row with a new ID and spelling: warned there', async () => {
  const h = await paid({ rows: [NOID], advances: [VN()] }); restaff(h, [{ ...NOID, name: 'Bina Testwala' }, { ...A, id: 11, empId: 'ZT11', name: 'Asha Testvala' }], 1); assert.match(h.text('fnfWarn'), again);
});
test('round 3: no such note while the settled person is still there, or when the page already asks about that paper', async () => {
  const none = h => assert.doesNotMatch(h.text('fnfWarn'), /No employee has/), h = await paid({ rows: [A, B] }); h.pick('fnfEmp', 1); none(h);
  restaff(h, [A, { ...A, id: 11, empId: 'ZT05' }], 1); none(h);                       /* two people of the same name, each with an own ID */
  restaff(h, [{ ...A, name: 'Asha Testvala' }, B], 1); none(h); h.pick('fnfEmp', 0); none(h);   /* spelling corrected, same ID */
  restaff(h, [{ ...A, empId: 'ZT11' }]); none(h); assert.match(h.text('fnfWarn'), /same person as/);
  h.yes = true; await waitMs(); await gen(h); none(h); eq(list(h)[0].net, 15124);      /* the first paper is replaced: finished */
  h.period('December', 2026); restaff(h, [B]); none(h);
});
/* Payroll opened again: the app adds everybody of the central Employee Master who is missing by ID and by name, so the old Asha is back on a new row */
test('round 3: ID and name changed, and the app added the old name and ID again on a new row: the changed row is still warned; the advice works', async () => {
  const h = await paid(), first = list(h)[0].id; restaff(h, [{ ...A, empId: 'ZT11', name: 'Asha Testvala' }, B, { ...A, id: 11 }]);
  assert.match(h.text('fnfNet'), /21,124/); assert.match(h.text('fnfWarn'), /Asha Testwala \(ID ZT01\)[^.]*net ₹15,124, with an advance of ₹6,000 on it\. It was made on this row, before the name and ID were changed\.[\s\S]*choose Asha Testwala \(ID ZT01\) in the list instead/);
  h.pick('fnfEmp', 1); assert.doesNotMatch(h.text('fnfWarn'), /is already saved/);
  h.pick('fnfEmp', 2); await waitMs(); await gen(h); assert.match(h.asked[0], /REPLACES/); eq(list(h)[0].replaces, first); eq(list(h)[0].net, 15124); eq(settled(h), 6000);
  h.pick('fnfEmp', 0); assert.match(h.text('fnfWarn'), /made on this row/);   /* still 21,124 here, and she has a paper: the note stays */
});

/* ---------- repair round 4: a corrected settlement whose salary is computed from other attendance than the saved one ---------- */
const absent = (n, o = {}) => ({ ...A, absent: n, ...o });
const settledAbsent = async (row, amount = 6000) => { const h = load({ rows: [row], advances: [V({ amount })] }); h.run("switchTab('hr')"); await gen(h); h.asked.length = 0; await waitMs(); return h; };
const sal = r => r.earnings[0].amt, inr = n => Math.abs(n).toLocaleString('en-IN').replace(/[.]/g, '\\.');
for (const days of [5, 10]) test('round 4: "choose the other row", ' + days + ' absent days are not on it: the note compares the salaries, the question both nets; No keeps the saved paper', async () => {
  const h = await settledAbsent(absent(days)), old = list(h)[0], was = JSON.stringify(list(h)); eq(old.net, days === 5 ? 11835 : 6238);
  restaff(h, [absent(days, { empId: 'ZT11', name: 'Asha Testvala' }), { ...A, id: 11 }]);
  assert.match(h.text('fnfWarn'), new RegExp('choose Asha Testwala \\(ID ZT01\\) in the list instead[\\s\\S]*own attendance[\\s\\S]*' + inr(sal(old)) + '[\\s\\S]*20,000'));
  h.pick('fnfEmp', 1); assert.match(h.text('fnfWarn'), new RegExp(inr(old.net) + '[\\s\\S]*15,124[\\s\\S]*' + inr(sal(old)) + '[\\s\\S]*20,000'));
  h.yes = false; await gen(h); eq(h.asked.length, 1); assert.match(h.asked[0], new RegExp('REPLACES[\\s\\S]*' + inr(old.net) + '[\\s\\S]*15,124[\\s\\S]*' + inr(sal(old)) + '[\\s\\S]*20,000')); eq(JSON.stringify(list(h)), was);
  /* the same absences entered on that row: the paper is right and nothing is said about a change */
  h.run('state.rows[1].absent=' + days); h.run("switchTab('hr')"); h.pick('fnfEmp', 1); assert.doesNotMatch(h.text('fnfWarn'), /The (net|salary)/); h.yes = true; h.asked.length = 0; await gen(h);
  eq(h.asked.length, 1); assert.doesNotMatch(h.asked[0], /The (net|salary)/); eq(list(h)[0].net, old.net); eq(list(h)[0].replaces, old.id); eq(settled(h), 6000);
});
test('round 4: after Close Month the attendance is gone: the question shows both nets; No changes nothing, the rest of the advance stays open', async () => {
  const h = load({ rows: [absent(20, { active: false }), B], advances: [V({ amount: 15000 })] }); h.run("switchTab('hr')"); await gen(h); const old = list(h)[0]; eq(old.net, -8781); eq(out(h), 8781);
  await lock(h); await h.run('closeMonth()'); await settle(); h.period('November', 2026); h.run("switchTab('hr')"); h.pick('fnfEmp', 0);
  assert.match(h.text('fnfWarn'), /8,781 to recover from the employee[\s\S]*6,124/); h.asked.length = 0; h.yes = false; await waitMs(); await gen(h);
  eq(h.asked.length, 1); assert.match(h.asked[0], /REPLACES[\s\S]*8,781 to recover from the employee[\s\S]*6,124[\s\S]*Close Month/); eq(list(h).length, 1); eq(out(h), 8781);
  h.yes = true; await gen(h); eq(list(h).length, 2); eq(list(h)[0].net, 6124); eq(out(h), 0);
});
test('round 4: only the ID or only the name was changed: the salary change is asked there too, and No stops', async () => {
  for (const [from, to] of [[{}, { empId: 'ZT09' }], [{ empId: '' }, { name: 'Asha Testvala' }], [{}, { name: 'Asha Testvala' }]]) {
    const h = load({ rows: [absent(10, from)], advances: [V(from)] }); h.run("switchTab('hr')"); await gen(h); const was = JSON.stringify(list(h)); change(h, { ...to, absent: 0 }); h.asked.length = 0; await waitMs();
    const sure = to.name && !('empId' in from); assert.match(h.text('fnfWarn'), /6,238[\s\S]*15,124/);
    h.run('var __n=0,__c=confirm;confirm=function(m){__c(m);return ' + (sure ? 'false' : '++__n===1') + ';}'); await gen(h);
    eq(h.asked.length, sure ? 1 : 2); assert.match(h.asked.at(-1), /REPLACES[\s\S]*6,238[\s\S]*15,124/); eq(JSON.stringify(list(h)), was); eq(h.run('fnfYes'), ''); eq(settled(h), 6000);
    h.run('confirm=__c'); await gen(h); eq(list(h).length, 2); eq(list(h)[0].replaces, list(h)[1].id); eq(list(h)[0].net, 15124); eq(settled(h), 6000);
  }
});
test('round 4: an adjustment row or overtime: both nets are shown; the salary text only when the pay itself changed', async () => {
  const h = await settledAbsent(A); h.adjust('Leave', 0, 500); await gen(h); assert.match(h.asked[0], /15,124[\s\S]*15,624/); assert.doesNotMatch(h.asked[0], /The salary/);
  /* one absent day less: the salary is the same, only the overtime is more */
  const o = await settledAbsent(absent(1)); eq(sal(list(o)[0]), 20000); o.run('state.rows[0].absent=0'); await gen(o); assert.match(o.asked[0], /The salary or overtime[\s\S]*3 OT day[\s\S]*4 OT day/);
  /* the same net by chance, but another salary */
  const g = await settledAbsent(absent(10)); g.run('state.rows[0].absent=0'); g.run("switchTab('hr')"); g.adjust('X', 1, 15124 - 6238); g.asked.length = 0; await gen(g); eq(list(g)[0].net, 6238); assert.match(g.asked[0], /The salary[\s\S]*20,000/);
});
