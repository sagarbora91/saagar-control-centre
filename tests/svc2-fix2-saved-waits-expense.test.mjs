import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { inlineModuleScripts } from './lib/module-bundle.mjs';

/* Fix 2, Expense: a success message, a form reset or a modal close happens only after the shell store's flush() answered true.
   Harness: the page's real main script runs in a vm (after shared/module-bridge.js and shared/module-runtime.js, as in the S07 harness).
   The fake DOM PARSES the HTML the page writes into its containers, so every redraw replaces the controls (old ones become detached)
   and input values come from the redrawn HTML, as innerHTML does in a browser. A "tap" on a disabled or detached control does nothing. */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = path.join(root, 'www/modules/expense/index.html');
const FAIL = 'Not saved yet. Keep the app open and try again.';
const FAIL_CHG = 'Change not saved yet. Keep the app open.';
const WAIT = 'Please wait, saving…';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { for (let i = 0; i < 4; i++) await tick(); };
const pageHtml = () => fs.readFileSync(PAGE, 'utf8');
const POLICY = Object.fromEntries([...pageHtml().matchAll(/'([a-z0-9-]+)':\{handler:'(\w+)',args:(\d)/g)].map(m => [m[1], m[2]]));
const CONTAINERS = ['dashC', 'ledgerC', 'udhaarC', 'stmtC', 'pettyC', 'vendorsC', 'budgetC', 'syncC', 'closeC', 'auditC', 'ledList', 'modalRoot'];
const unesc = s => String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function stub(extra = {}) {
  return {
    value: '', checked: false, disabled: false, textContent: '', className: '', id: '', type: 'text', innerHTML: '',
    style: {}, dataset: {}, options: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {}, getAttribute() { return null; }, addEventListener() {}, removeEventListener() {},
    appendChild(c) { return c; }, removeChild() {}, focus() {}, click() {}, scrollIntoView() {}, select() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; },
    ...extra
  };
}
function parseControls(html) {
  const out = [];
  for (const m of String(html).matchAll(/<(button|input|select|textarea)\b([^>]*)>/g)) {
    const tag = m[1], attrs = m[2], after = html.slice(m.index + m[0].length);
    const a = re => (re.exec(attrs) || [])[1];
    let value = unesc(a(/\svalue="([^"]*)"/) ?? '');
    if (tag === 'select') {
      const body = after.slice(0, after.indexOf('</select>'));
      const opts = [...body.matchAll(/<option\b([^>]*)>([^<]*)/g)].map(o => ({ v: unesc((/value="([^"]*)"/.exec(o[1]) || [])[1] ?? o[2]), sel: /\sselected/.test(o[1]) }));
      value = (opts.find(o => o.sel) || opts[0] || { v: '' }).v;
    }
    const pageDisabled = /\sdisabled(\s|>|$|=)/.test(attrs + '>');
    out.push(stub({ tag, tagName: tag.toUpperCase(), id: a(/\sid="([^"]*)"/) || '', type: a(/\stype="([^"]*)"/) || (tag === 'button' ? 'button' : 'text'), onclick: a(/\sonclick="([^"]*)"/) ? unesc(a(/\sonclick="([^"]*)"/)) : null,
      action: a(/\sdata-action="([^"]*)"/) || '', args: a(/\sdata-saagar-args="([^"]*)"/) || '', value, disabled: pageDisabled, pageDisabled,
      textContent: tag === 'button' ? after.slice(0, after.indexOf('<') < 0 ? undefined : after.indexOf('<')).trim() : '', attached: true }));
  }
  return out;
}
function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    failWrites: false, values,
    getItem(k) { return values.has(String(k)) ? values.get(String(k)) : null; },
    setItem(k, v) { if (this.failWrites) throw new Error('quota'); values.set(String(k), String(v)); },
    removeItem(k) { if (this.failWrites) throw new Error('quota'); values.delete(String(k)); },
    clear() { values.clear(); }, key(i) { return [...values.keys()][i] ?? null; }, get length() { return values.size; }
  };
}
function makeStore({ hasFS = true } = {}) {
  const calls = [];
  return { calls, flush() { const d = {}; d.promise = new Promise((res, rej) => { d.res = res; d.rej = rej; }); calls.push(d); return d.promise; }, _status() { return { hasFS }; } };
}

/* store: 'fs' (native store, flush waits), 'nofs' (store without file storage), 'none' (no parent store) */
function load({ store = 'fs', storage = {}, timeoutMs = 0, confirmResult = true, photoMs = 0, photo = null } = {}) {
  const ls = memoryStorage({ gm_role: 'owner', ...storage });
  const nodes = new Map();
  const listeners = {};
  const containers = new Map();
  const node = id => { id = String(id); if (!nodes.has(id)) nodes.set(id, CONTAINERS.includes(id) ? makeContainer(id) : stub({ id })); return nodes.get(id); };
  function makeContainer(id) {
    const c = stub({ id });
    let html = '', ctls = [];
    Object.defineProperty(c, 'innerHTML', {
      get() { return html; },
      set(v) {
        ctls.forEach(e => { e.attached = false; });
        html = String(v); ctls = parseControls(html);
        for (const m of html.matchAll(/\sid="([^"]*)"/g)) { const i = m[1]; if (CONTAINERS.includes(i)) { const old = containers.get(i); if (old) old.innerHTML = ''; nodes.set(i, makeContainer(i)); } else nodes.set(i, stub({ id: i })); }
        ctls.forEach(e => { if (e.id) nodes.set(e.id, e); });
      }
    });
    c.controls = () => ctls;
    c.querySelectorAll = sel => (sel === 'input, select, textarea' ? ctls.filter(e => e.tag !== 'button') : []);
    containers.set(id, c);
    return c;
  }
  CONTAINERS.forEach(node);
  const roleSel = Object.assign(node('roleSel'), { tag: 'select', attached: true });
  const created = [];   /* buttons the page builds with createElement (the "Save again" bar) */
  const controls = () => [roleSel, ...created, ...[...containers.values()].filter(c => nodes.get(c.id) === c).flatMap(c => c.controls())].filter(e => e.attached);
  const document = {
    readyState: 'complete', body: stub(), documentElement: stub(), head: stub(),
    addEventListener() {}, removeEventListener() {},
    createElement(tag) { const el = stub({ tag, tagName: String(tag).toUpperCase(), attached: true }); if (tag === 'button') created.push(el); return el; },
    getElementById: node, querySelector() { return null; },
    querySelectorAll(sel) { return sel === 'button, select, textarea, input' ? controls() : []; }
  };
  const confirms = [];
  const shellStore = store === 'none' ? null : makeStore({ hasFS: store === 'fs' });
  const later = (f, ms, ...a) => { const t = setTimeout(f, ms, ...a); if (ms >= 1000 && t.unref) t.unref(); return t; };
  const sandbox = {
    localStorage: ls, document, navigator: {}, location: { href: 'https://offline.invalid/' },
    Blob, Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, Promise, RegExp, TextEncoder, TextDecoder,
    URL: { createObjectURL() { return 'blob:offline'; }, revokeObjectURL() {} },
    alert() {}, confirm(m) { confirms.push(String(m)); return typeof confirmResult === 'function' ? confirmResult(m) : confirmResult; }, prompt() { return ''; },
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); }, removeEventListener() {}, dispatchEvent() { return true; },
    setTimeout: later, clearTimeout, setInterval() { return 0; }, clearInterval() {},
    console: { log() {}, warn() {}, error() {} }
  };
  sandbox.window = sandbox; sandbox.globalThis = sandbox;
  const parent = {
    SaagarOwnerSession: { read: () => ({ version: 1, isOwner: true, isManager: true, role: 'Store Manager' }), isOwnerActive: () => true, currentRole: () => 'Store Manager' },
    SaagarReauth: async () => true, postMessage() {}
  };
  if (shellStore) parent.SaagarStore = shellStore;
  sandbox.parent = parent;
  if (timeoutMs) sandbox.__ST_FLUSH_TIMEOUT_MS = timeoutMs;
  if (photoMs) sandbox.__EX_PHOTO_MS = photoMs;
  if (photo) sandbox.SaagarPhoto = photo;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'www/shared/module-bridge.js'), 'utf8'), ctx, { filename: 'module-bridge.js' });
  vm.runInContext(fs.readFileSync(path.join(root, 'www/shared/module-runtime.js'), 'utf8'), ctx, { filename: 'module-runtime.js' });
  const src = inlineModuleScripts(pageHtml()).find(s => s.includes('function computeDay'));
  vm.runInContext(src, ctx, { filename: 'expense.html' });
  const run = code => vm.runInContext(code, ctx);
  const h = {
    ctx, run, ls, node, confirms, listeners, controls, calls: shellStore ? shellStore.calls : [],
    get: id => node(id), set: (id, v) => { node(id).value = String(v); },
    toast: () => String(node('toast').textContent),
    json: (k, fb = null) => { const v = ls.getItem(k); return v == null ? fb : JSON.parse(v); },
    ledger: () => JSON.parse(ls.getItem('gm_expenses') || '[]'),
    today: () => run('todayStr()'),
    modalOpen: () => node('modalRoot').innerHTML !== '',
    ctl: pred => controls().find(pred),
    allLocked: () => controls().every(e => e.disabled),
    unlocked: () => controls().filter(e => !e.pageDisabled && e.id !== 'mok').every(e => !e.disabled),
    storageEvent: () => (listeners.storage || []).forEach(f => f({ key: 'x' })),
    stDate: d => (listeners['st-date'] || []).forEach(f => f({ detail: d }))
  };
  /* tap: does nothing on a disabled or detached control; runs the inline handler, the delegated handler, or the modal's Confirm */
  h.tap = async el => {
    if (!el || el.disabled || !el.attached) return false;
    if (typeof el.onclick === 'function') { await el.onclick(); return true; }
    if (el.onclick) { await run(el.onclick); return true; }
    const fn = POLICY[el.action]; assert.ok(fn, 'policy for ' + el.action);
    const args = el.args ? JSON.parse(decodeURIComponent(el.args)) : [];
    ctx.__args = args; await run(fn + '.apply(null, __args)'); return true;
  };
  h.byAction = (action, i = 0) => controls().filter(e => e.action === action)[i];
  h.mok = () => { const m = node('mok'); return m.attached ? m : null; };
  h.again = () => { const a = run('__exAgain'); return a && a.box.style.display !== 'none' ? a.btn : null; };
  return h;
}

/* ---------- helpers ---------- */
function ledgerForm(h, { amt = '250', desc = 'Tea and snacks' } = {}) {
  h.run("go('ledger')");
  h.set('f_amt', amt); h.set('f_desc', desc);
}
const saveBtn = h => h.byAction('save-ledger-entry');
const answer = async (h, i, v) => { if (v === 'reject') h.calls[i].rej(new Error('blocked')); else h.calls[i].res(v); await settle(); };
const seedEntry = (over = {}) => ({ id: 'e1', type: 'expense', date: over.date, amount: 100, category: 'Rent', mode: 'Cash', description: 'Shop rent', status: 'pending', createdAt: '2026-01-01T00:00:00.000Z', createdBy: 'owner', editLog: [], ...over });

/* ================= source checks ================= */
test('the pasted helper is byte-identical to the Grooming pilot and the Expense glue is ES5', () => {
  const grab = s => { const a = s.indexOf('/* DURABILITY (Fix 2)'); const m = '  return true;\n}\n'; const b = s.indexOf(m, s.indexOf('function stSaved')) + m.length; return s.slice(a, b); };
  const g = grab(fs.readFileSync(path.join(root, 'www/modules/grooming/index.html'), 'utf8'));
  const e = grab(pageHtml());
  assert.ok(g.length > 2500);
  assert.equal(e, g);
  const s = pageHtml(); const a = s.indexOf('/* Expense glue for Fix 2'); const b = s.indexOf('\n', s.indexOf('function stAfterUnlock()'));
  assert.ok(a > 0 && b > a);
  assert.doesNotMatch(s.slice(a, b), /=>|\blet\b|\bconst\b|`|innerHTML/);
});

test('every write entry function starts with the busy gate', () => {
  const s = pageHtml();
  const names = ['setRole', 'go', 'setET', 'addEntry', 'editEntry', 'voidEntry', 'approveEntry', 'addRecTpl', 'editRecTpl', 'toggleRecTpl', 'delRecTpl', 'postRecurring',
    'setSST', 'setDeno', 'closeDay', 'approveDay', 'reopenDay', 'setDenoStore', 'closeStoreDay', 'approveStoreDay', 'reopenStoreDay', 'setFloat', 'pettyOut',
    'addVendor', 'setVendGstin', 'delVendor', 'setBudget', 'copyBudgets', 'postSrc', 'saveGstBasis', 'saveGst', 'saveGstCat', 'genTaxFeed', 'addReceivable', 'payReceivable', 'voidReceivable'];
  for (const n of names) assert.match(s, new RegExp('function ' + n + '\\([^)]*\\)\\{\\s*if\\(stBusy\\(\\)\\) return;'), n);
});

test('every business write of a user action goes through exWrite (only definitions and the load-time migration stay outside)', () => {
  const s = pageHtml();
  const a = s.indexOf('/* ---------- migration'), b = s.indexOf('function migrateStmt');   /* load-time migration, not a user action */
  const body = s.slice(0, a) + s.slice(b);
  const outside = [];
  for (const m of body.matchAll(/\b(saveLedger|saveStmt|saveRecTpls|saveUdhaar|S|markFeedStale)\(|localStorage\.setItem\(/g)) {
    const i = m.index; if (/function\s+$/.test(body.slice(i - 9, i))) continue;
    const before = body.slice(0, i), w = before.lastIndexOf('exWrite(function(){'), f = Math.max(before.lastIndexOf('\nfunction '), before.lastIndexOf('\nasync function '));
    if (!(w > f)) outside.push(body.slice(i, i + 30));
  }
  /* allowed: S() itself, one glue comment, and the bodies of audit(), saveStmt(), markFeedStale(), saveRecTpls(), saveUdhaar()
     (saveLedger's body sits inside the cut-out migration section) */
  assert.deepEqual(outside.map(x => x.slice(0, 12)), ['localStorage', 'S() swallows', 'S(K.audit,a)', 'S(K.stmt,st)', 'S(K.tax,feed', 'S(K.rec,a.ma', 'S(K.udhaar,u']);
});

/* ================= add entry ================= */
test('no parent store, and a store without file storage: Saved in the same tick, form reset, nothing locked', () => {
  for (const store of ['none', 'nofs']) {
    const h = load({ store });
    ledgerForm(h); h.run('addEntry()');
    assert.equal(h.ledger().length, 1, store);
    assert.match(h.toast(), /^Saved — also reflected in/);
    assert.equal(h.get('f_amt').value, '');
    assert.ok(h.unlocked());
  }
});

test('add entry: the row shows at once, "Saved" and the form reset wait for flush true; everything is locked meanwhile', async () => {
  const h = load();
  ledgerForm(h);
  assert.equal(await h.tap(saveBtn(h)), true);
  assert.equal(h.ledger().length, 1);
  assert.ok(h.get('ledList').innerHTML.includes('Tea and snacks'), 'list redrawn at once');
  assert.doesNotMatch(h.toast(), /Saved/);
  assert.equal(h.get('f_amt').value, '250', 'form kept while waiting');
  assert.ok(h.allLocked(), 'every control locked while waiting');
  h.storageEvent();   /* a storage event during the wait must not redraw (and so reset) the form */
  assert.equal(h.get('f_amt').value, '250');
  assert.equal(h.calls.length, 1);
  await answer(h, 0, true);
  assert.match(h.toast(), /^Saved — also reflected in/);
  assert.equal(h.get('f_amt').value, '', 'form reset after the real save');
  assert.ok(h.unlocked());
});

for (const v of [false, 'reject']) {
  test(`add entry: flush ${v}: failure text, form kept, unlocked; Save again only flushes (one row)`, async () => {
    const h = load();
    ledgerForm(h);
    await h.tap(saveBtn(h));
    await answer(h, 0, v);
    assert.equal(h.toast(), FAIL);
    assert.equal(h.get('f_amt').value, '250');
    assert.ok(h.unlocked());
    await h.tap(saveBtn(h));
    assert.equal(h.ledger().length, 1, 'no second row');
    assert.equal(h.confirms.length, 0, 'no duplicate question');
    assert.equal(h.calls.length, 2, 'a second flush was asked');
    await answer(h, 1, true);
    assert.match(h.toast(), /^Saved/);
    assert.equal(h.ledger().length, 1);
    assert.equal(h.json('gm_audit').filter(a => a.action === 'ledger.create').length, 1);
  });
}

test('add entry: timeout (test hook) shows the failure and unlocks; a late true is ignored', async () => {
  const h = load({ timeoutMs: 40 });
  ledgerForm(h);
  await h.tap(saveBtn(h));
  await sleep(100);
  assert.equal(h.toast(), FAIL);
  assert.ok(h.unlocked());
  await answer(h, 0, true);
  assert.equal(h.toast(), FAIL);
  assert.equal(h.get('f_amt').value, '250');
});

test('add entry: a double tap during the wait writes once and asks once', async () => {
  const h = load();
  ledgerForm(h);
  const btn = saveBtn(h);
  await h.tap(btn);
  assert.equal(await h.tap(btn), false, 'the Save button is disabled');
  h.run('addEntry()');   /* even a direct second call (e.g. Enter key) */
  assert.equal(h.toast(), WAIT);
  assert.equal(h.ledger().length, 1);
  assert.equal(h.calls.length, 1);
  await answer(h, 0, true);
  assert.equal(h.ledger().length, 1);
});

test('a write that throws shows the failure text and asks for no flush', () => {
  const h = load();
  ledgerForm(h);
  h.ls.failWrites = true;
  h.run('addEntry()');
  assert.equal(h.toast(), FAIL);
  assert.equal(h.calls.length, 0);
  assert.equal(h.ledger().length, 0);
});

/* ================= edit / void / approve (modals and transitions) ================= */
test('edit entry: modal stays open until flush true; after false Confirm reads "Try saving again" and only flushes', async () => {
  const h0 = load(); const today = h0.today();
  const h = load({ storage: { gm_expenses: [seedEntry({ date: today })] } });
  h.run("go('ledger')");
  await h.tap(h.byAction('edit-ledger-entry'));
  assert.ok(h.modalOpen());
  h.set('m_amt', '150'); h.set('m_rsn', 'typo');
  await h.tap(h.mok());
  assert.equal(h.ledger()[0].amount, 150, 'written at once');
  assert.ok(h.modalOpen(), 'modal still open');
  assert.notEqual(h.toast(), 'Updated');
  assert.ok(h.allLocked());
  await answer(h, 0, false);
  assert.equal(h.toast(), FAIL);
  assert.ok(h.modalOpen());
  assert.equal(h.mok().textContent, 'Try saving again');
  assert.equal(h.mok().disabled, false);
  await h.tap(h.mok());
  assert.equal(h.calls.length, 2);
  assert.equal(h.ledger()[0].editLog.length, 1, 'no second edit');
  await answer(h, 1, true);
  assert.equal(h.toast(), 'Updated');
  assert.equal(h.modalOpen(), false);
  assert.ok(h.unlocked());
});

test('void entry (modal) and approve entry: change text on failure, message only after true', async () => {
  const today = load().today();
  const h = load({ storage: { gm_expenses: [seedEntry({ date: today }), seedEntry({ id: 'e2', date: today, description: 'Power' })] } });
  h.run("go('ledger')");
  await h.tap(h.byAction('void-ledger-entry'));
  await h.tap(h.mok());
  assert.ok(h.ledger().some(e => e.void));
  assert.ok(h.modalOpen());
  await answer(h, 0, false);
  assert.equal(h.toast(), FAIL_CHG);
  await h.tap(h.mok());
  await answer(h, 1, true);
  assert.equal(h.toast(), 'Entry voided (kept for audit)');
  assert.equal(h.modalOpen(), false);

  await h.tap(h.byAction('approve-ledger-entry'));
  assert.equal(h.ledger().find(e => !e.void).status, 'approved');
  assert.notEqual(h.toast(), 'Entry approved & locked');
  await answer(h, 2, true);
  assert.equal(h.toast(), 'Entry approved & locked');
});

/* ================= recurring templates (add / delete / post) ================= */
test('recurring: add template retry does not duplicate; delete shows the change text; post waits in its modal', async () => {
  const h = load();
  h.run("go('ledger')");
  h.set('rt_name', 'Shop rent'); h.set('rt_amt', '20000');
  await h.tap(h.byAction('add-recurring-template'));
  assert.equal(h.json('gm_recurring').length, 1);
  assert.equal(h.get('rt_name').value, 'Shop rent', 'form kept while waiting');
  await answer(h, 0, false);
  assert.equal(h.toast(), FAIL);
  await h.tap(h.byAction('add-recurring-template'));
  assert.equal(h.json('gm_recurring').length, 1, 'no second template');
  await answer(h, 1, true);
  assert.equal(h.toast(), 'Recurring template added');

  await h.tap(h.byAction('post-recurring-entry'));
  await h.tap(h.mok());
  assert.equal(h.ledger().length, 1);
  assert.ok(h.modalOpen());
  assert.doesNotMatch(h.toast(), /^Posted/);
  await answer(h, 2, true);
  assert.match(h.toast(), /^Posted Shop rent/);
  assert.equal(h.modalOpen(), false);

  await h.tap(h.byAction('delete-recurring-template'));
  assert.equal(h.json('gm_recurring').length, 0);
  assert.notEqual(h.toast(), 'Template deleted');
  await answer(h, 3, false);
  assert.equal(h.toast(), FAIL_CHG);
});

/* ================= settings ================= */
test('settings: budget cell, GST rate and role wait for the real save; failure shows the change text', async () => {
  const h = load();
  h.run("go('budget')");
  h.run("setBudget('Rent','5000')");
  assert.ok(h.allLocked());
  h.run("setBudget('Salary','100')");
  assert.equal(h.toast(), WAIT, 'busy gate');
  await answer(h, 0, false);
  assert.equal(h.toast(), FAIL_CHG);
  assert.equal(h.json('gm_budgets')[h.today().slice(0, 7)].Rent, 5000, 'value kept in memory');
  assert.equal(h.json('gm_budgets')[h.today().slice(0, 7)].Salary, undefined);

  h.run("window.__gstCats=['Retail Sale']; saveGstCat({getAttribute:function(){return '0';},value:'3'})");
  assert.equal(h.json('gm_gst_rates')['Retail Sale'], 3);
  assert.equal(h.calls.length, 2);
  assert.ok(h.allLocked(), 'a silent setting also locks until the answer');
  await answer(h, 1, true);
  assert.ok(h.unlocked());

  h.run("setRole('accounts')");
  assert.notEqual(h.toast(), 'Role: accounts');
  await answer(h, 2, true);
  assert.equal(h.toast(), 'Role: accounts');
});

test('vendor GSTIN: "saved anyway" appears only after the real save', async () => {
  const h = load({ storage: { gm_vendors: [{ name: 'ACME' }] } });
  h.run("setVendGstin(0,'BAD')");
  assert.equal(h.json('gm_vendors')[0].gstin, 'BAD');
  assert.doesNotMatch(h.toast(), /saved anyway/);
  await answer(h, 0, true);
  assert.match(h.toast(), /saved anyway/);
});

/* ================= import: cross-module posting ================= */
test('cross-module post (import): review modal waits; false -> retry only flushes, no duplicate rows; true -> posted count', async () => {
  const today = load().today();
  const h = load({ storage: { saagar_wsf_v2: [{ id: 'B', status: 'closed', closedAt: today + 'T10:00:00.000Z', estTotal: 500, custName: 'Ravi', delivery: { payMode: 'Cash' } }] } });
  h.run("go('sync')");
  await h.tap(h.byAction('post-all-source-items'));
  assert.ok(h.modalOpen());
  await h.tap(h.mok());
  assert.equal(h.ledger().length, 1);
  assert.ok(h.modalOpen());
  assert.doesNotMatch(h.toast(), /posted to ledger/);
  await answer(h, 0, false);
  assert.equal(h.toast(), FAIL);
  assert.equal(h.mok().textContent, 'Try saving again');
  await h.tap(h.mok());
  assert.equal(h.ledger().length, 1, 'no second post');
  await answer(h, 1, true);
  assert.match(h.toast(), /1 entry posted to ledger/);
  assert.equal(h.modalOpen(), false);
});

/* ================= cash statement ================= */
test('cash statement: close, approve and reopen messages wait; reopen failure keeps the modal with the change text', async () => {
  const h = load();
  h.run("go('stmt')");
  await h.tap(h.byAction('close-business-day'));   /* nothing counted: confirm() says yes; balanced at 0 */
  assert.equal(h.json('tanishq_statements')[h.today()].closed, true);
  assert.doesNotMatch(h.toast(), /closed & locked/);
  await answer(h, 0, true);
  assert.match(h.toast(), /closed & locked/);
  await h.tap(h.byAction('approve-business-day'));
  assert.notEqual(h.toast(), 'Day approved');
  await answer(h, 1, true);
  assert.equal(h.toast(), 'Day approved');
  await h.tap(h.byAction('reopen-business-day'));
  await h.tap(h.mok());
  assert.equal(h.json('tanishq_statements')[h.today()].closed, false);
  await answer(h, 2, false);
  assert.equal(h.toast(), FAIL_CHG);
  assert.ok(h.modalOpen());
});

test('cash statement: the mismatch-reason modal closes only after the real save', async () => {
  const today = load().today();
  const h = load({ storage: { gm_expenses: [seedEntry({ date: today, type: 'income', category: 'Retail Sale', amount: 700 })] } });
  h.run("go('stmt')");
  await h.tap(h.byAction('close-business-day'));
  assert.ok(h.modalOpen(), 'reason modal');
  await h.tap(h.mok());
  assert.equal(h.json('tanishq_statements')[today].closed, true);
  assert.ok(h.modalOpen());
  await answer(h, 0, true);
  assert.equal(h.modalOpen(), false);
  assert.match(h.toast(), /closed & locked/);
});

/* ================= petty cash ================= */
test('petty cash: a float top-up retried after a failure is not added twice; a disbursement posts one row', async () => {
  const h = load();
  h.run("go('petty')");
  h.set('pt_f', '5000');
  await h.tap(h.byAction('set-petty-cash-float'));
  assert.equal(h.json('gm_petty').float, 5000);
  assert.equal(h.get('pt_f').value, '5000');
  await answer(h, 0, false);
  assert.equal(h.toast(), FAIL);
  await h.tap(h.byAction('set-petty-cash-float'));
  assert.equal(h.json('gm_petty').float, 5000, 'not added twice');
  await answer(h, 1, true);
  assert.equal(h.toast(), 'Float updated');

  h.set('pt_a', '40'); h.set('pt_d', 'tea');
  await h.tap(h.byAction('record-petty-cash-disbursement'));
  assert.equal(h.ledger().length, 1);
  assert.notEqual(h.toast(), 'Posted to ledger (Cash expense)');
  await answer(h, 2, true);
  assert.equal(h.toast(), 'Posted to ledger (Cash expense)');
});

/* ================= udhaar ================= */
test('udhaar: add credit retry does not duplicate; a payment retried after a failure is recorded once', async () => {
  const h = load();
  h.run("go('udhaar')");
  h.set('ud_name', 'Ram'); h.set('ud_amt', '1000');
  await h.tap(h.byAction('add-receivable'));
  const list = () => h.json('saagar_udhaar_ledger_v1').receivables;
  assert.equal(list().length, 1);
  assert.equal(h.get('ud_name').value, 'Ram');
  await answer(h, 0, 'reject');
  assert.equal(h.toast(), FAIL);
  await h.tap(h.byAction('add-receivable'));
  assert.equal(list().length, 1);
  await answer(h, 1, true);
  assert.equal(h.toast(), 'Credit recorded');
  assert.equal(h.get('ud_name').value, '');

  await h.tap(h.byAction('pay-receivable'));
  h.set('ud_pay_amt', '400');
  await h.tap(h.mok());
  assert.equal(list()[0].settlements.length, 1);
  await answer(h, 2, false);
  assert.equal(h.toast(), FAIL);
  await h.tap(h.mok());
  assert.equal(list()[0].settlements.length, 1, 'payment recorded once');
  await answer(h, 3, true);
  assert.equal(h.toast(), 'Payment recorded');
  assert.equal(h.modalOpen(), false);
});

/* ================= month lock ================= */
test('tax feed: "generated & month locked" only after true; failure shows the change text', async () => {
  const h = load();
  h.run("go('close')");
  await h.run('genTaxFeed()');
  assert.ok(h.json('gm_tax_feed')[h.today().slice(0, 7)]);
  assert.notEqual(h.toast(), 'Tax feed generated & month locked');
  await answer(h, 0, false);
  assert.equal(h.toast(), FAIL_CHG);
  await h.run('genTaxFeed()');
  await answer(h, 1, true);
  assert.equal(h.toast(), 'Tax feed generated & month locked');
});

/* ================= the other single-step sites ================= */
test('store drawer close/approve, copy budgets (retry), vendor remove, credit write-off and template toggle wait for the answer', async () => {
  const prevMonth = (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); })();
  const h = load({ storage: {
    gm_budgets: { [prevMonth]: { Rent: 9000 } }, gm_vendors: [{ name: 'ACME' }],
    gm_recurring: [{ id: 'rt1', name: 'Rent', amount: 100, category: 'Rent', mode: 'Cash', dueDay: 1, active: true }],
    saagar_udhaar_ledger_v1: { version: 1, receivables: [{ id: 'u1', name: 'Sita', amount: 300, date: '2026-01-01', settlements: [] }] } } });
  let n = 0;
  const step = async (fn, before, after, v = true) => { await fn(); assert.doesNotMatch(h.toast(), after); assert.equal(h.calls.length, n + 1); await answer(h, n++, v); if (before) before(); if (v === true) assert.match(h.toast(), after); };

  await step(() => h.run("closeStoreDay('WLMHW')"), null, /drawer closed for/);
  assert.equal(h.json('tanishq_statements')[h.today()].byStore.WLMHW.closed, true);
  await step(() => h.run("approveStoreDay('WLMHW')"), null, /drawer approved/);

  await step(() => h.run('copyBudgets()'), () => assert.equal(h.toast(), FAIL), /^Copied 1 budget head/, false);
  await step(() => h.run('copyBudgets()'), null, /^Copied 1 budget head/);   /* the retry only flushes and keeps its message */
  assert.equal(h.json('gm_audit').filter(a => a.action === 'budget.copy').length, 1);

  await step(() => h.run("toggleRecTpl('rt1')"), null, /Rent deactivated/);

  h.run('delVendor(0)');
  assert.equal(h.json('gm_vendors').length, 0);
  await answer(h, n++, false);
  assert.equal(h.toast(), FAIL_CHG);

  h.run("voidReceivable('u1')");
  await h.tap(h.mok());
  assert.ok(h.modalOpen());
  assert.notEqual(h.toast(), 'Removed from outstanding');
  await answer(h, n++, true);
  assert.equal(h.toast(), 'Removed from outstanding');
  assert.equal(h.modalOpen(), false);
});

/* ================= shell events during a wait ================= */
test('a view date sent by the shell during a wait is applied after the answer, not before', async () => {
  const h = load();
  ledgerForm(h);
  await h.tap(saveBtn(h));
  h.stDate('2025-01-15');
  assert.equal(h.run('SD'), h.today(), 'not applied while waiting');
  assert.equal(h.get('f_amt').value, '250');
  await answer(h, 0, true);
  assert.equal(h.run('SD'), '2025-01-15');
  assert.match(h.toast(), /^Saved/);
});

/* ======================= Round 2 (audit S) ======================= */
/* H1: failed add, then ANOTHER save answers true, then the same button again: no second money record (auditor's probe sequences). */
const otherSave = async (h, i) => { h.run("setBudget('Rent', 5000)"); await settle(); await answer(h, i, true); };

test('H1 expense: failed add, other save true -> form reset with a note; tapping Save again writes nothing new', async () => {
  const today = load().today();
  const h = load({ storage: { gm_expenses: [seedEntry({ date: today })] } });
  ledgerForm(h);
  await h.tap(saveBtn(h)); await answer(h, 0, false);
  assert.equal(h.toast(), FAIL);
  const n1 = h.ledger().length;
  await otherSave(h, 1);
  assert.match(h.toast(), /Earlier ledger entry also saved\./);
  assert.equal(h.get('f_amt').value, '', 'the finished form is reset');
  await h.tap(saveBtn(h)); await settle();
  assert.equal(h.ledger().length, n1, 'no duplicate');
  assert.equal(h.calls.length, 2, 'the empty form wrote and asked nothing');
});

test('H1 expense: other save true while the form was edited -> the edited form is a new entry, the first is not touched', async () => {
  const h = load();
  ledgerForm(h);
  await h.tap(saveBtn(h)); await answer(h, 0, false);
  h.set('f_amt', '260');
  await otherSave(h, 1);
  assert.equal(h.get('f_amt').value, '260', 'an edited form is left alone');
  await h.tap(saveBtn(h)); await answer(h, 2, true);
  assert.deepEqual(h.ledger().map(e => e.amount).sort(), [250, 260]);
});

test('H1 petty disbursement: failed, other save true, tap again -> one petty row', async () => {
  const h = load();
  h.run("go('petty')");
  h.set('pt_a', '40'); h.set('pt_d', 'tea');
  h.run('pettyOut()'); await settle(); await answer(h, 0, false);
  await otherSave(h, 1);
  assert.match(h.toast(), /Earlier petty disbursement also saved\./);
  h.run('pettyOut()'); await settle();
  assert.equal(h.ledger().filter(e => e.source === 'petty').length, 1);
});

test('H1 petty float: failed top-up, other save true, tap again -> float added once', async () => {
  const h = load();
  h.run("go('petty')");
  h.set('pt_f', '500');
  h.run('setFloat()'); await settle(); await answer(h, 0, false);
  await otherSave(h, 1);
  h.run('setFloat()'); await settle();
  assert.equal(h.json('gm_petty').float, 500);
  assert.equal(h.json('gm_petty').history.length, 1);
});

test('H1 Udhaar credit: failed add, other save true, add again -> one receivable', async () => {
  const h = load();
  h.run("go('udhaar')");
  h.set('ud_name', 'Ravi'); h.set('ud_amt', '500');
  h.run('addReceivable()'); await settle(); await answer(h, 0, false);
  await otherSave(h, 1);
  assert.match(h.toast(), /Earlier Udhaar credit also saved\./);
  h.run('addReceivable()'); await settle();
  assert.equal(h.json('saagar_udhaar_ledger_v1').receivables.length, 1);
});

test('H1 one attempt id: a retry whose record is already stored never writes again, even with a different flush order', async () => {
  const h = load();
  ledgerForm(h);
  await h.tap(saveBtn(h)); await answer(h, 0, 'reject');
  const id = h.ledger()[0].id;
  assert.equal(h.run("__exAtt.add.id"), id, 'the row carries the attempt id');
  h.run('__exAddRun=0; addEntry()');   /* same form: flush only */
  assert.equal(h.ledger().length, 1);
  assert.equal(h.calls.length, 2);
  await answer(h, 1, true);
  assert.equal(h.ledger().length, 1);
});

/* Lows: deliberate identical entries are both written once the first is confirmed or the attempt is disarmed */
test('Low: identical second top-up / disbursement / expense after the first is confirmed, or after a view change, is written', async () => {
  const h = load();
  h.run("go('petty')");
  h.set('pt_f', '500'); h.run('setFloat()'); await answer(h, 0, true);
  h.set('pt_f', '500'); h.run('setFloat()'); await answer(h, 1, true);
  assert.equal(h.json('gm_petty').float, 1000);
  h.set('pt_a', '40'); h.set('pt_d', 'tea'); h.run('pettyOut()'); await answer(h, 2, true);
  h.set('pt_a', '40'); h.set('pt_d', 'tea'); h.run('pettyOut()'); await answer(h, 3, true);
  assert.equal(h.ledger().filter(e => e.source === 'petty').length, 2);
  /* a confirmed expense, then the same values again: written */
  ledgerForm(h, { desc: 'Courier' }); await h.tap(saveBtn(h)); await answer(h, 4, true);
  ledgerForm(h, { desc: 'Courier' }); await h.tap(saveBtn(h)); await answer(h, 5, true);
  assert.equal(h.ledger().filter(e => e.description === 'Courier').length, 2);
});

test('Low: a recurring post whose second write throws is not posted twice by Confirm', async () => {
  const h = load({ storage: { gm_recurring: [{ id: 'rt1', name: 'Rent', amount: 100, category: 'Rent', mode: 'Cash', dueDay: 1, active: true }] } });
  h.run("go('ledger')");
  await h.tap(h.byAction('post-recurring-entry'));
  const real = h.ls.setItem.bind(h.ls);
  h.ls.setItem = (k, v) => { if (k === 'gm_audit') throw new Error('quota'); return real(k, v); };
  await h.tap(h.mok());
  assert.equal(h.toast(), FAIL);
  assert.equal(h.ledger().length, 1, 'the row was written before the audit write threw');
  assert.ok(h.modalOpen());
  h.ls.setItem = real;
  await h.tap(h.mok());
  assert.equal(h.ledger().length, 1, 'Confirm updates the same row');
  await answer(h, 0, true);
  assert.match(h.toast(), /^Posted Rent/);
});

/* M1: "Try saving again" with changed fields applies them to the same record */
test('M1 edit: amount changed after a failed save is applied to the same record (one log line), then Updated', async () => {
  const today = load().today();
  const h = load({ storage: { gm_expenses: [seedEntry({ date: today })] } });
  h.run("go('ledger')");
  await h.tap(h.byAction('edit-ledger-entry'));
  h.set('m_amt', '150'); h.set('m_rsn', 'typo');
  await h.tap(h.mok()); await answer(h, 0, false);
  h.set('m_amt', '999');
  await h.tap(h.mok());
  assert.equal(h.ledger()[0].amount, 999);
  assert.equal(h.ledger()[0].editLog.length, 1, 'the same edit, not a second one');
  assert.equal(h.ledger()[0].editLog[0].old.amount, 100, 'old value is the value before the modal');
  assert.notEqual(h.toast(), 'Updated');
  await answer(h, 1, true);
  assert.equal(h.toast(), 'Updated');
  assert.equal(h.ledger()[0].amount, 999);
});

test('M1 recurring post and Udhaar payment: a changed amount on retry updates the same row / settlement', async () => {
  const h = load({ storage: { gm_recurring: [{ id: 'rt1', name: 'Rent', amount: 100, category: 'Rent', mode: 'Cash', dueDay: 1, active: true }],
    saagar_udhaar_ledger_v1: { version: 1, receivables: [{ id: 'u1', name: 'Sita', amount: 300, date: '2026-01-01', settlements: [] }] } } });
  h.run("go('ledger')");
  await h.tap(h.byAction('post-recurring-entry'));
  await h.tap(h.mok()); await answer(h, 0, false);
  h.set('rp_amt', '120');
  await h.tap(h.mok()); await answer(h, 1, true);
  assert.deepEqual(h.ledger().map(e => e.amount), [120]);
  assert.match(h.toast(), /^Posted Rent ₹120/);

  h.run("go('udhaar')");
  await h.tap(h.byAction('pay-receivable'));
  h.set('ud_pay_amt', '100');
  await h.tap(h.mok()); await answer(h, 2, false);
  h.set('ud_pay_amt', '150');
  await h.tap(h.mok()); await answer(h, 3, true);
  const st = h.json('saagar_udhaar_ledger_v1').receivables[0].settlements;
  assert.equal(st.length, 1);
  assert.equal(st[0].amount, 150);
  assert.equal(h.toast(), 'Payment recorded');
});

test('M1 reopen reason changed after a failed save is stored', async () => {
  const h = load();
  const today = h.today();
  h.ls.setItem('tanishq_statements', JSON.stringify({ [today]: { date: today, closed: true, physDeno: {}, bankDeno: {} } }));
  h.run("go('stmt')");
  await h.tap(h.byAction('reopen-business-day'));
  h.set('ro_n', 'first');
  await h.tap(h.mok()); await answer(h, 0, false);
  h.set('ro_n', 'second note');
  await h.tap(h.mok()); await answer(h, 1, true);
  assert.match(h.json('tanishq_statements')[today].reopenReason, /second note/);
  assert.equal(h.modalOpen(), false);
});

/* M2: the bill-photo wait has a time limit; Cancel stops a late commit; Confirm never goes dead */
test('M2 photo: a hanging photo read ends with the failure text, and later modals still confirm', async () => {
  const today = load().today();
  const h = load({ photoMs: 40, storage: { gm_expenses: [seedEntry({ date: today })] } });
  h.run("go('ledger')");
  await h.tap(h.byAction('edit-ledger-entry'));
  h.set('m_rsn', 'x'); h.get('m_photo').files = [{ size: 1 }];
  h.run('readEditPhoto=function(id,cb){}');
  await h.tap(h.mok());
  assert.equal(h.toast(), FAIL);
  assert.equal(h.run('__exModalRun'), false);
  assert.ok(h.modalOpen());
  assert.equal(h.calls.length, 0);
  h.run('closeModal()');
  h.run("modal('t','<p>x</p>',function(){ window.__ran=1; return true; })");
  await h.tap(h.mok());
  assert.equal(h.run('window.__ran'), 1);
});

test('M2 photo: Cancel during the photo wait -> the late photo commits nothing; Confirm works again', async () => {
  const today = load().today();
  const h = load({ storage: { gm_expenses: [seedEntry({ date: today })] } });
  h.run("go('ledger')");
  await h.tap(h.byAction('edit-ledger-entry'));
  h.set('m_amt', '555'); h.set('m_rsn', 'x'); h.get('m_photo').files = [{ size: 1 }];
  h.run('window.__cb=null; readEditPhoto=function(id,cb){ window.__cb=cb; }');
  const p = h.tap(h.mok());
  await settle();
  h.run('closeModal()');
  h.run('window.__cb(null)');
  await p; await settle();
  assert.equal(h.ledger()[0].amount, 100, 'no edit after Cancel');
  assert.equal(h.calls.length, 0);
  h.run("modal('t','<p>x</p>',function(){ window.__ran=2; return true; })");
  await h.tap(h.mok());
  assert.equal(h.run('window.__ran'), 2);
});

/* M3: a reachable "Save again" control after a failed change; it only flushes */
test('M3 failed close day: "Save again" names the change, only flushes, disappears after true', async () => {
  const h = load();
  h.run("go('stmt')");
  await h.tap(h.byAction('close-business-day'));
  await answer(h, 0, false);
  assert.equal(h.toast(), FAIL_CHG);
  const btn = h.again();
  assert.ok(btn, 'a Save again control is shown');
  assert.equal(btn.textContent, 'Save again: Day ' + h.today() + ' closed');
  const audits = h.json('gm_audit').length, stmt = h.ls.getItem('tanishq_statements');
  await h.tap(btn);
  assert.equal(h.calls.length, 2, 'only a flush');
  assert.ok(h.allLocked(), 'locked while waiting (the bar button too)');
  assert.equal(h.json('gm_audit').length, audits, 'nothing written');
  assert.equal(h.ls.getItem('tanishq_statements'), stmt);
  await answer(h, 1, true);
  assert.equal(h.again(), null, 'removed after true');
  assert.match(h.toast(), /^Saved: Day .* closed/);
});

test('M3 failed payment, approve and tax lock stay listed after Cancel; a later unrelated true clears them; a flush asked before a write does not', async () => {
  const today = load().today();
  const h = load({ storage: { gm_expenses: [seedEntry({ date: today })],
    saagar_udhaar_ledger_v1: { version: 1, receivables: [{ id: 'u1', name: 'Sita', amount: 300, date: '2026-01-01', settlements: [] }] } } });
  h.run("go('udhaar')");
  await h.tap(h.byAction('pay-receivable'));
  await h.tap(h.mok()); await answer(h, 0, false);
  h.run('closeModal()');
  h.run("go('ledger')");
  await h.tap(h.byAction('approve-ledger-entry')); await answer(h, 1, false);
  h.run("go('close')"); await h.run('genTaxFeed()'); await answer(h, 2, false);
  assert.match(h.again().textContent, /Udhaar payment Sita.*Approval of Shop rent.*Tax lock/);
  await h.tap(h.again()); await answer(h, 3, true);
  assert.equal(h.again(), null);
  /* seq rule: a flush asked BEFORE a write does not clear that write's item */
  h.run('exSaved(null, ST_FAIL_CHG)');
  h.run("exWrite(function(){}); exUnsaved('Probe', __exSeq)");
  await answer(h, 4, true);
  assert.match(h.again().textContent, /Probe/);
});

/* ======================= Round 3 (re-audit S, round 2) ======================= */
/* fake photo store: same refId rule as www/photo-store.js; put() waits until the test answers it */
function fakePhotos(initial = {}) {
  const files = new Map(Object.entries(initial)), puts = [];
  return { files, puts, enabled: true,
    refId(m, r, f) { return String(m) + '_' + String(r) + '_' + String(f).replace(/\./g, ''); },
    put(id, data) { const d = { id, data }; d.promise = new Promise(res => { d.res = v => { if (v) files.set(id, data); res(v); }; }); puts.push(d); return d.promise; },
    get(id) { return Promise.resolve(files.get(id) || null); } };
}
const OLD = 'expense_e1_billPhoto';
async function photoEdit(opts = {}) {
  const today = load().today();
  const photos = fakePhotos({ [OLD]: 'OLD-BYTES' });
  const h = load({ photo: photos, storage: { gm_expenses: [seedEntry({ date: today, billPhoto: '@photo:' + OLD })] }, ...opts });
  h.run("go('ledger')");
  await h.tap(h.byAction('edit-ledger-entry'));
  h.set('m_amt', '180'); h.set('m_rsn', 'new bill'); h.get('m_photo').files = [{ size: 1 }];
  h.run("readEditPhoto=function(id,cb){ cb('data:image/jpeg;base64,NEW'); }");
  return { h, photos };
}
const pointer = h => h.ledger()[0].billPhoto;

test('R2-M1 photo: timeout -> a late put writes under a NEW id; the old photo and the pointer stay', async () => {
  const { h, photos } = await photoEdit({ photoMs: 40 });
  await h.tap(h.mok()); await sleep(100);
  assert.equal(h.toast(), FAIL);
  assert.equal(photos.puts.length, 1);
  assert.notEqual(photos.puts[0].id, OLD, 'never the entry\'s existing photo id');
  photos.puts[0].res(true); await settle();
  assert.equal(photos.files.get(OLD), 'OLD-BYTES');
  assert.equal(pointer(h), '@photo:' + OLD);
  assert.equal(h.ledger()[0].amount, 100, 'nothing committed');
  assert.equal(h.calls.length, 0);
});

test('R2-M1 photo: Cancel during the put -> old photo and pointer stay, nothing committed', async () => {
  const { h, photos } = await photoEdit();
  const p = h.tap(h.mok()); await settle();
  h.run('closeModal()');
  photos.puts[0].res(true); await p; await settle();
  assert.equal(photos.files.get(OLD), 'OLD-BYTES');
  assert.equal(pointer(h), '@photo:' + OLD);
  assert.equal(h.ledger()[0].amount, 100);
  assert.equal(h.calls.length, 0);
});

test('R2-M1 photo: failed save -> edit kept in memory but the pointer is still the old photo', async () => {
  const { h, photos } = await photoEdit();
  const p = h.tap(h.mok()); await settle();
  photos.puts[0].res(true); await p; await settle();
  assert.equal(h.ledger()[0].amount, 180);
  assert.equal(pointer(h), '@photo:' + OLD, 'not pointed at the new photo before true');
  await answer(h, 0, false);
  assert.equal(h.toast(), FAIL);
  assert.equal(pointer(h), '@photo:' + OLD);
  assert.equal(photos.files.get(OLD), 'OLD-BYTES');
});

test('R2-M1 photo: after true the record points to the new photo (own save), then Updated', async () => {
  const { h, photos } = await photoEdit();
  const p = h.tap(h.mok()); await settle();
  photos.puts[0].res(true); await p; await settle();
  await answer(h, 0, true);
  assert.equal(pointer(h), '@photo:' + photos.puts[0].id, 'pointer swapped only after true');
  assert.notEqual(h.toast(), 'Updated', 'the pointer write waits for its own save');
  assert.equal(h.calls.length, 2);
  await answer(h, 1, true);
  assert.equal(h.toast(), 'Updated');
  assert.equal(photos.files.get(OLD), 'OLD-BYTES', 'old photo left in the store (not removed, see report)');
});

test('R2-L1 the "Earlier … also saved" reset clears only the finished form, not a form being typed', async () => {
  const h = load();
  h.run("go('petty')");
  h.set('pt_f', '500'); h.run('setFloat()'); await answer(h, 0, false);
  h.set('pt_a', '40'); h.set('pt_d', 'tea');
  await otherSave(h, 1);
  assert.match(h.toast(), /Earlier float top-up also saved\./);
  assert.equal(h.get('pt_f').value, '');
  assert.equal(h.get('pt_a').value, '40');
  assert.equal(h.get('pt_d').value, 'tea');
});

/* Round 4 (R3-M1): the correction is an in-page choice with three named buttons; no confirm() */
const choice = h => { const c = h.run('__exChoice'); return c && c.open ? c : null; };
async function keptTypo(h) {
  ledgerForm(h, { desc: 'Tea typo' });
  await h.tap(saveBtn(h)); await answer(h, 0, false);
  h.set('f_desc', 'Tea fixed');
  await h.tap(saveBtn(h));
}

test('R3-M1 typo fixed in the kept form: a named in-page choice opens, nothing is written, the busy gate holds', async () => {
  const h = load();
  await keptTypo(h);
  const c = choice(h);
  assert.ok(c, 'choice open');
  assert.equal(h.confirms.length, 0, 'no confirm()');
  assert.match(c.txt.textContent, /Not saved yet: Expense ₹250 Tea typo/);
  assert.deepEqual([c.fix.textContent, c.add.textContent, c.cancel.textContent], ['Correct that entry', 'Add as a new entry', 'Cancel']);
  assert.deepEqual(h.ledger().map(e => e.description), ['Tea typo'], 'nothing written yet');
  assert.equal(h.calls.length, 1);
  assert.ok(h.controls().filter(e => ![c.fix, c.add, c.cancel].includes(e)).every(e => e.disabled), 'page locked while the choice is open');
  h.run('addEntry()'); assert.equal(h.toast(), WAIT, 'busy gate');
  assert.equal(await h.tap(c.fix), true, 'choice buttons usable');
});

test('R3-M1 "Correct that entry": one row, same id, one ledger.create plus one edit line', async () => {
  const h = load();
  await keptTypo(h);
  const id = h.ledger()[0].id;
  await h.tap(choice(h).fix);
  assert.equal(choice(h), null);
  assert.deepEqual(h.ledger().map(e => [e.id, e.description]), [[id, 'Tea fixed']]);
  const acts = h.json('gm_audit').map(x => x.action);
  assert.equal(acts.filter(x => x === 'ledger.create').length, 1);
  assert.equal(acts.filter(x => x === 'ledger.edit').length, 1);
  await answer(h, 1, true);
  assert.match(h.toast(), /^Saved/);
  assert.equal(h.ledger().length, 1);
});

test('R3-M1 "Add as a new entry": a new id, both rows kept; "Cancel": nothing written, form kept, page unlocked', async () => {
  const h = load();
  await keptTypo(h);
  await h.tap(choice(h).add);
  await answer(h, 1, true);
  assert.deepEqual(h.ledger().map(e => e.description).sort(), ['Tea fixed', 'Tea typo']);
  assert.notEqual(h.ledger()[0].id, h.ledger()[1].id);

  const g = load();
  await keptTypo(g);
  const before = g.ls.getItem('gm_expenses'), audits = g.ls.getItem('gm_audit');
  await g.tap(choice(g).cancel);
  assert.equal(choice(g), null);
  assert.equal(g.ls.getItem('gm_expenses'), before);
  assert.equal(g.ls.getItem('gm_audit'), audits);
  assert.equal(g.get('f_desc').value, 'Tea fixed', 'form kept');
  assert.equal(g.calls.length, 1, 'nothing asked');
  assert.ok(g.unlocked());
});

test('R3-M1 a genuinely different entry (Tea 20 failed, then Taxi 500) never replaces: no question, both rows kept', async () => {
  const h = load();
  ledgerForm(h, { amt: '20', desc: 'Tea' });
  await h.tap(saveBtn(h)); await answer(h, 0, false);
  h.set('f_amt', '500'); h.set('f_desc', 'Taxi');
  await h.tap(saveBtn(h));
  assert.equal(choice(h), null, 'not offered: both key values changed');
  assert.equal(h.confirms.length, 0);
  await answer(h, 1, true);
  assert.deepEqual(h.ledger().map(e => e.description + ':' + e.amount).sort(), ['Taxi:500', 'Tea:20']);
});

test('R3-M1 petty, credit and float corrections through "Correct that entry" keep one record', async () => {
  const g = load();
  g.run("go('petty')");
  g.set('pt_a', '40'); g.set('pt_d', 'tea'); g.run('pettyOut()'); await answer(g, 0, false);
  g.set('pt_a', '45'); g.run('pettyOut()'); await g.tap(choice(g).fix); await answer(g, 1, true);
  assert.deepEqual(g.ledger().filter(e => e.source === 'petty').map(e => e.amount), [45]);
  g.run("go('udhaar')");
  g.set('ud_name', 'Ravi'); g.set('ud_amt', '500'); g.run('addReceivable()'); await answer(g, 2, false);
  g.set('ud_amt', '550'); g.run('addReceivable()'); await g.tap(choice(g).fix); await answer(g, 3, true);
  assert.deepEqual(g.json('saagar_udhaar_ledger_v1').receivables.map(r => r.amount), [550]);
  g.run("go('petty')");
  g.set('pt_f', '500'); g.run('setFloat()'); await answer(g, 4, false);
  g.set('pt_f', '600'); g.run('setFloat()'); await g.tap(choice(g).fix); await answer(g, 5, true);
  assert.equal(g.json('gm_petty').float, 600);
  assert.equal(g.json('gm_petty').history.length, 1);
});

test('R3-L5 the photo pointer write does not say "Updated" when the row vanished meanwhile', async () => {
  const { h, photos } = await photoEdit();
  const p = h.tap(h.mok()); await settle();
  photos.puts[0].res(true); await p; await settle();
  h.ls.setItem('gm_expenses', '[]');
  await answer(h, 0, true);
  assert.notEqual(h.toast(), 'Updated');
  assert.match(h.toast(), /no longer exists/);
  assert.equal(h.calls.length, 1, 'no second save asked');
});

test('R2-L2 a voided failed row does not swallow a re-tap of the same form: it is a new entry', async () => {
  const h = load();
  ledgerForm(h);
  await h.tap(saveBtn(h)); await answer(h, 0, false);
  const rows = h.ledger(); rows[0].void = true; h.ls.setItem('gm_expenses', JSON.stringify(rows));
  await h.tap(saveBtn(h));
  assert.equal(h.ledger().length, 2);
  assert.equal(h.ledger().filter(e => !e.void).length, 1);
  assert.notEqual(h.ledger()[1].id, h.ledger()[0].id);
});

test('R2-L5 the same unsaved entry typed again after a tab change is not written twice: it says so and offers Save again', async () => {
  const h = load();
  ledgerForm(h);
  await h.tap(saveBtn(h)); await answer(h, 0, false);
  h.run("go('dash')");
  ledgerForm(h);
  await h.tap(saveBtn(h));
  assert.match(h.toast(), /already in the list and not saved yet/);
  assert.equal(h.ledger().length, 1);
  assert.equal(h.calls.length, 1, 'nothing asked');
  assert.match(h.again().textContent, /Save again: Expense ₹250 Tea and snacks/);
  await h.tap(h.again()); await answer(h, 1, true);
  assert.equal(h.again(), null);
  assert.equal(h.ledger().length, 1);
});

/* ======================= Round 5 (R4-M1) ======================= */
test('R4-M1 a redraw (render and a deferred render) while the choice is open leaves its three buttons usable', async () => {
  for (const which of ['fix', 'add', 'cancel']) {
    const h = load();
    await keptTypo(h);
    h.run('render()');   /* a direct redraw */
    h.run('deferRender(render)'); await sleep(10);              /* a late timer redraw */
    const c = choice(h);
    assert.ok(c, which + ': choice still open');
    assert.equal(h.get('f_desc').value, 'Tea fixed', which + ': the kept form survives the redraw');
    assert.ok([c.fix, c.add, c.cancel].every(b => !b.disabled), which + ': buttons enabled after the relock');
    assert.ok(h.controls().filter(e => ![c.fix, c.add, c.cancel].includes(e)).every(e => e.disabled), which + ': the rest stays locked');
    assert.equal(await h.tap(c[which]), true, which + ': tap works');
    assert.equal(choice(h), null);
    if (which === 'cancel') { assert.equal(h.calls.length, 1); assert.ok(h.unlocked()); assert.equal(h.ledger().length, 1); }
    else {
      await answer(h, 1, true);
      assert.equal(h.ledger().length, which === 'fix' ? 1 : 2);
      assert.ok(h.ledger().some(e => e.description === 'Tea fixed'));
    }
  }
});

test('R4-M1 backstop: if the choice box is gone or hidden, the next redraw releases the busy hold and keeps the form', async () => {
  const h = load();
  await keptTypo(h);
  h.run('__exChoice.box.style.display="none"');
  h.run('render()');
  assert.equal(h.run('ST_BUSY'), 0);
  assert.equal(choice(h), null);
  assert.ok(h.unlocked());
  assert.equal(h.get('f_desc').value, 'Tea fixed');
  assert.equal(h.ledger().length, 1, 'nothing written');
});
