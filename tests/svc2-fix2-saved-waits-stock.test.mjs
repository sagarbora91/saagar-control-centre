import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { inlineScript, dayRecord } from './lib/fix-S06-stock-vm.mjs';

/* Fix 2 rollout, Stock: every success message waits for the shell store's real save.
   Harness: the page's real inline script (up to its init block, as the S06 harness does) plus its 'st-date' listener run in a vm,
   with a fake shell store whose flush() / bulkAsync() answers are settled by the test. */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAIL = 'Not saved yet. Keep the app open and try again.';
const FAIL_CHG = 'Change not saved yet. Keep the app open.';
const WAIT = 'Please wait, saving…';
const retryFail = (what, h) => 'Not saved yet: ' + what + ' (' + h.run('stkWhere()') + '). Keep the app open and tap "Save again".';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { for (let i = 0; i < 4; i++) await tick(); };
const pageHtml = name => fs.readFileSync(path.join(root, 'www/modules', name, 'index.html'), 'utf8');

function dateListener(src) {
  const a = src.indexOf("window.addEventListener('st-date'");
  const b = src.indexOf('});', a) + 3;
  assert.ok(a > 0 && b > a, 'st-date listener found');
  return src.slice(a, b);
}

function makeShell({ hasFS = true } = {}) {
  const calls = [], bulks = [];
  const store = {
    bulk: false,
    flush() { if (store.bulk) { calls.push({ inBulk: true }); return Promise.resolve(false); } const d = {}; d.promise = new Promise((res, rej) => { d.res = res; d.rej = rej; }); calls.push(d); return d.promise; },
    _status() { return { hasFS }; },
    bulkAsync(fn) {
      const d = {}; bulks.push(d); store.bulk = true;
      d.promise = Promise.resolve().then(fn).then(() => new Promise((res, rej) => { d.res = v => { store.bulk = false; res(v); }; d.rej = e => { store.bulk = false; rej(e); }; d.ran = true; }));
      return d.promise;
    }
  };
  return { calls, bulks, store };
}

function load({ shell = null, timeoutMs = 0, storage = {}, reauth = true } = {}) {
  const src = pageHtml('stock');
  const mem = new Map(Object.entries(storage));
  const fail = { set: false, remove: false };
  const localStorage = {
    get length() { return mem.size; },
    key: i => [...mem.keys()][i] ?? null,
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { if (fail.set) throw new Error('quota'); mem.set(String(k), String(v)); },
    removeItem: k => { if (fail.remove) throw new Error('blocked'); mem.delete(k); }
  };
  const toasts = [];
  const els = {};
  const mkEl = id => ({
    id, style: {}, value: '', innerHTML: '', textContent: '', disabled: false, checked: false, files: [], type: 'text',
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, children: [], dataset: {},
    appendChild(c) { this.children.push(c); if (id === 'toasts') toasts.push({ text: c.textContent, cls: c.className }); return c; },
    remove() {}, addEventListener() {}, removeEventListener() {}, focus() {}, setAttribute() {}, getAttribute: () => null,
    querySelector: () => null, querySelectorAll: () => [], closest: () => null, scrollIntoView() {}
  });
  const get = id => (els[id] || (els[id] = mkEl(id)));
  /* the page's static controls that the lock must cover (buttons, inputs, the Home button that it must not touch) */
  const controls = ['btn-lock-open', 'btn-submit-mov', 'btn-lock-close', 'add-cro-btn', 'cro-inp', 'brand-inp', 'import-file', 'clear-day-btn', 'del-submit-btn', 'rop-confirm-btn', 'tbtn-opening', 'st-v5-home-fab'].map(get);
  const document = {
    getElementById: get, createElement: () => mkEl(null),
    querySelector: () => null,
    querySelectorAll: sel => (sel === 'button, select, textarea, input' ? controls : []),
    addEventListener() {}, body: mkEl('body'), documentElement: mkEl('html')
  };
  const reauthLog = [];
  const pending = [];
  class FileReader { readAsText(file) { pending.push(Promise.resolve().then(() => this.onload && this.onload({ target: { result: file.text } }))); } }
  const listeners = {};
  const win = { addEventListener(t, fn) { listeners[t] = fn; }, removeEventListener() {} };
  win.parent = shell ? { SaagarStore: shell.store } : win;
  if (timeoutMs) win.__ST_FLUSH_TIMEOUT_MS = timeoutMs;
  const sandbox = {
    localStorage, document, window: win, navigator: { userAgent: 'node' }, console: { log() {}, warn() {}, error() {} },
    confirm: () => true, alert() {}, FileReader, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {},
    SaagarModuleBridge: {},
    SaagarModuleRuntime: { reauth: async label => { reauthLog.push(label); return reauth; } },
    Blob: class {}, URL: { createObjectURL: () => '', revokeObjectURL() {} },
    Date, JSON, Math, Object, Array, String, Number, Promise, Map, Set, RegExp, Error
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(inlineScript(src) + '\n;' + dateListener(src), sandbox, { filename: 'stock-inline.js' });
  const run = code => vm.runInContext(code, sandbox);
  run("st.mode = 'sm'");
  const h = { run, mem, fail, toasts, els, get, controls, reauthLog, listeners, shell, win };
  h.texts = () => toasts.map(t => t.text);
  h.last = () => (toasts.length ? toasts[toasts.length - 1].text : '');
  h.has = t => h.texts().includes(t);
  h.key = () => run('dataKey()');
  h.day = () => JSON.parse(mem.get(h.key()) || 'null');
  h.locked = () => controls.filter(c => c.id !== 'st-v5-home-fab').every(c => c.disabled);
  h.unlocked = () => controls.every(c => !c.disabled);
  h.busy = () => run('ST_BUSY');
  h.files = async () => { for (let i = 0; i < 6; i++) { await Promise.all(pending.splice(0)); await tick(); } };
  h.pick = async text => { const input = { value: 'x', files: [{ text }] }; run('importJSON')(input); await h.files(); return input; };
  return h;
}
const todayOf = h => h.run('todayStr()');
const seedDay = (h, over = {}) => h.mem.set(h.key(), JSON.stringify(dayRecord(over)));

/* ================= ordinary writes ================= */
test('lock opening: written and redrawn at once, "locked" message only after flush true, everything locked while waiting', async () => {
  const shell = makeShell(); const h = load({ shell }); seedDay(h);
  await h.run("toggleLock('opening')");
  assert.equal(h.day().openingLocked, true, 'write happens at once');
  assert.equal(shell.calls.length, 1);
  assert.ok(!h.texts().some(t => /locked/.test(t)), 'no success message before the save answers');
  assert.ok(h.locked(), 'controls locked while waiting');
  assert.equal(h.get('st-v5-home-fab').disabled, false, 'Home button never locked');
  shell.calls[0].res(true); await settle();
  assert.equal(h.last(), 'Opening stock locked 🔒');
  assert.ok(h.unlocked(), 'unlocked after the answer');
  assert.equal(h.busy(), 0);
});

for (const [label, settleFn] of [['false', c => c.res(false)], ['reject', c => c.rej(new Error('blocked'))]]) {
  test(`flush ${label}: failure text, never the success text, controls re-enabled`, async () => {
    const shell = makeShell(); const h = load({ shell }); seedDay(h);
    h.run('submitMovements()');
    assert.equal(h.day().movementsSubmitted, true);
    settleFn(shell.calls[0]); await settle();
    assert.equal(h.last(), retryFail('Day Movements submit', h));
    assert.ok(!h.texts().some(t => /submitted/.test(t)));
    assert.ok(h.unlocked());
  });
}

test('timeout (hook): failure text, controls re-enabled, a late true does not bring the success text', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40 }); seedDay(h);
  h.run("toggleVerify('opening', bid('CLASSIC'))");
  await sleep(90);
  assert.equal(h.last(), FAIL_CHG);
  assert.ok(h.unlocked());
  shell.calls[0].res(true); await settle();
  assert.equal(h.last(), FAIL_CHG);
  assert.ok(!h.texts().some(t => /verified/.test(t)));
});

test('submit movements: success message and the move to Closing only after flush true', async () => {
  const shell = makeShell(); const h = load({ shell }); seedDay(h);
  h.run("st.tab = 'movements'");
  h.run('submitMovements()');
  await sleep(750);
  assert.equal(h.run('st.tab'), 'movements', 'no move to Closing while the save waits');
  shell.calls[0].res(true); await settle();
  assert.equal(h.last(), 'Day Movements submitted ✓ Closing Stock is now unlocked.');
  await sleep(750);
  assert.equal(h.run('st.tab'), 'closing');
});

test('no parent store, and a store without a file store: messages in the same tick, nothing locked (as before)', async () => {
  for (const shell of [null, makeShell({ hasFS: false })]) {
    const h = load({ shell }); seedDay(h);
    await h.run("toggleLock('opening')");
    assert.equal(h.last(), 'Opening stock locked 🔒');
    h.run("toggleVerify('opening', bid('CLASSIC'))");
    assert.equal(h.last(), 'CLASSIC verified ✓');
    h.get('cro-inp').value = 'Ravi'; h.run('addCRO()');
    assert.equal(h.last(), 'CRO added: Ravi');
    assert.equal(h.get('cro-inp').value, '');
    assert.ok(h.unlocked());
    if (shell) assert.equal(shell.calls.length, 0);
  }
});

test('a throwing write shows the failure text, asks for no save, shows no success', async () => {
  const shell = makeShell(); const h = load({ shell }); seedDay(h);
  h.fail.set = true;
  h.run('submitMovements()');
  assert.equal(h.last(), FAIL);
  h.run("toggleVerify('opening', bid('CLASSIC'))");
  assert.equal(h.last(), FAIL_CHG);
  h.get('cro-inp').value = 'Ravi'; h.run('addCRO()');
  assert.equal(h.last(), FAIL);
  assert.equal(h.get('cro-inp').value, 'Ravi', 'name kept');
  h.get('brand-inp').value = 'NEWB'; h.run('addBrand()');
  assert.equal(h.last(), FAIL, 'brand write failure no longer swallowed');
  assert.equal(shell.calls.length, 0);
  assert.equal(h.busy(), 0);
});

/* ================= double tap / busy gate ================= */
test('double tap on Add CRO: one CRO; the second tap only shows "Please wait"; retry after a failed save does not duplicate', async () => {
  const shell = makeShell(); const h = load({ shell });
  const cros = () => JSON.parse(h.mem.get('saagar_cros') || '[]');
  h.get('cro-inp').value = 'Ravi';
  h.run('addCRO()'); h.run('addCRO()');
  assert.deepEqual(cros(), ['Ravi']);
  assert.equal(h.last(), WAIT);
  assert.equal(shell.calls.length, 1);
  shell.calls[0].res(false); await settle();
  assert.equal(h.last(), FAIL);
  assert.equal(h.get('cro-inp').value, 'Ravi', 'box kept for the retry');
  h.run('addCRO()');
  assert.ok(!h.has('CRO name already exists.'), 'retry is not refused as a duplicate');
  assert.deepEqual(cros(), ['Ravi']);
  shell.calls[1].res(true); await settle();
  assert.equal(h.last(), 'CRO added: Ravi');
  assert.equal(h.get('cro-inp').value, '');
  h.get('cro-inp').value = 'Ravi'; h.run('addCRO()');
  assert.equal(h.last(), 'CRO name already exists.', 'after a real save the duplicate check is back');
});

test('while a save waits every write entry is refused with "Please wait" and writes nothing', async () => {
  const shell = makeShell(); const h = load({ shell }); seedDay(h);
  h.run('submitMovements()');
  const before = h.mem.get(h.key());
  const entries = ["toggleVerify('opening', bid('CLASSIC'))", "updOpen(bid('CLASSIC'),'display','9',null)", "updMov(bid('CLASSIC'),'sales','2',null)",
    "updClose(bid('CLASSIC'),'remarks','x')", "updCountDone('opening', bid('CLASSIC'), false, null)", 'addCRO()', 'removeCRO(0)', 'addBrand()', 'removeBrand(0)',
    'resetBrandsToDefault()', 'clearDay()', 'clearAll()', 'delConfirmSubmit()', 'doLockClosing()', 'doReopenConfirm()', 'doSubmitTheftRemarks()',
    "toggleLock('opening')", "setStore('helios')", "setDate('2026-01-01')"];
  for (const e of entries) {
    const n = h.toasts.length;
    await h.run(e);
    assert.equal(h.toasts.length, n + 1, e + ' shows one notice');
    assert.equal(h.last(), WAIT, e);
  }
  assert.equal(h.mem.get(h.key()), before, 'nothing written meanwhile');
  assert.equal(h.run('st.store'), 'titanworld');
  assert.equal(shell.calls.length, 1);
  shell.calls[0].res(true); await settle();
  assert.equal(h.last(), 'Day Movements submitted ✓ Closing Stock is now unlocked.');
});

test('a checkbox ticked while a save waits is put back at once', async () => {
  const shell = makeShell(); const h = load({ shell }); seedDay(h);
  h.run('submitMovements()');
  const cb = { checked: true };
  h.run('updCountDone')('opening', h.run("bid('CLASSIC')"), true, cb);
  assert.equal(cb.checked, false);
  shell.calls[0].res(true); await settle();
});

test('re-open: after a failed save a second Confirm only saves again (one log entry, no second PIN)', async () => {
  const shell = makeShell(); const h = load({ shell }); seedDay(h, { openingLocked: true });
  h.run("openReopenSheet('opening')");
  h.get('rop-reason').value = 'recount';
  await h.run('doReopenConfirm()');
  assert.equal(h.day().openingLocked, false);
  assert.equal(h.day().reopenLog.length, 1);
  assert.equal(h.get('stock-reopen-confirm').style.display, 'flex', 'sheet stays open while waiting');
  shell.calls[0].res(false); await settle();
  assert.equal(h.last(), FAIL);
  assert.equal(h.get('stock-reopen-confirm').style.display, 'flex', 'sheet kept for the retry');
  await h.run('doReopenConfirm()');
  assert.equal(h.day().reopenLog.length, 1, 'no second log entry');
  assert.equal(h.day().reopenedCount, 1);
  assert.equal(h.reauthLog.length, 1, 'no second PIN');
  shell.calls[1].res(true); await settle();
  assert.match(h.last(), /Opening stock unlocked/);
  assert.equal(h.get('stock-reopen-confirm').style.display, 'none');
});

test('lock closing: the sign-off sheet closes and the message shows only after flush true', async () => {
  const shell = makeShell(); const h = load({ shell }); seedDay(h, { movementsSubmitted: true });
  h.get('stock-lock-confirm').style.display = 'flex';
  await h.run('doLockClosing()');
  assert.equal(h.day().closingLocked, true);
  assert.equal(h.get('stock-lock-confirm').style.display, 'flex');
  shell.calls[0].res(true); await settle();
  assert.equal(h.get('stock-lock-confirm').style.display, 'none');
  assert.equal(h.last(), 'Closing locked — sign-off recorded');
});

test('brands and CRO removal: messages wait; a failed save shows the change text', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.mem.set('saagar_cros', JSON.stringify(['A', 'B']));
  h.run('removeCRO(0)');
  assert.deepEqual(JSON.parse(h.mem.get('saagar_cros')), ['B']);
  assert.ok(!h.has('Removed: A'));
  shell.calls[0].res(false); await settle();
  assert.equal(h.last(), FAIL_CHG);
  h.get('brand-inp').value = 'NEWB'; h.run('addBrand()');
  assert.ok(h.run("getBrands('titanworld')").includes('NEWB'));
  assert.ok(!h.has('Brand added: NEWB'));
  shell.calls[1].res(true); await settle();
  assert.equal(h.last(), 'Brand added: NEWB');
  assert.equal(h.get('brand-inp').value, '');
});

test('clear day: "Day data cleared." only after flush true', async () => {
  const shell = makeShell(); const h = load({ shell }); seedDay(h);
  await h.run('clearDay()');
  assert.equal(h.mem.has(h.key()), false);
  assert.ok(!h.has('Day data cleared.'));
  shell.calls[0].res(true); await settle();
  assert.equal(h.last(), 'Day data cleared.');
});

/* ================= field edits (silent auto-save) ================= */
test('field edit: saved at once with no message and no lock; one background check; a false answer shows the change text', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 300 }); seedDay(h);
  h.run("updOpen(bid('CLASSIC'),'display','7',null)");
  h.run("updOpen(bid('CLASSIC'),'storage','4',null)");
  assert.equal(h.day().opening.CLASSIC.display, 7);
  assert.equal(h.day().opening.CLASSIC.storage, 4);
  assert.ok(h.unlocked(), 'typing is never locked');
  assert.equal(h.busy(), 0);
  assert.equal(shell.calls.length, 0, 'no save asked per edit');
  await sleep(330);
  assert.equal(shell.calls.length, 1, 'one background check for both edits');
  shell.calls[0].res(false); await settle();
  assert.equal(h.last(), FAIL_CHG);
  h.run("updMov(bid('CLASSIC'),'sales','2',null)");
  await sleep(330);
  const n = h.toasts.length;
  shell.calls[1].res(true); await settle();
  assert.equal(h.toasts.length, n, 'a true answer shows nothing (no message existed before)');
});

/* ================= imports ================= */
test('import one day: "Data imported ✓" only after flush true; other writes wait meanwhile; false shows the failure', async () => {
  const shell = makeShell(); const h = load({ shell });
  const file = JSON.stringify({ store: 'titanworld', date: todayOf(h), data: dayRecord() });
  await h.pick(file);
  assert.ok(h.mem.has(h.key()));
  assert.ok(!h.has('Data imported ✓'));
  assert.ok(h.locked());
  h.get('cro-inp').value = 'X'; h.run('addCRO()');
  assert.equal(h.last(), WAIT);
  shell.calls[0].res(true); await settle();
  assert.equal(h.last(), 'Data imported ✓');
  assert.ok(h.unlocked());
  await h.pick(file);
  shell.calls[1].res(false); await settle();
  assert.equal(h.last(), FAIL);
});

test('full backup import: one save after the whole loop; the summary only after flush true', async () => {
  const shell = makeShell(); const h = load({ shell });
  const k1 = 'saagar_stock_titanworld_2026-01-01', k2 = 'saagar_stock_titanworld_2026-01-02';
  await h.pick(JSON.stringify({ [k1]: dayRecord(), [k2]: dayRecord(), saagar_cros: ['A'] }));
  assert.ok(h.mem.has(k1) && h.mem.has(k2));
  assert.equal(shell.calls.length, 1);
  assert.ok(!h.texts().some(t => /Full backup imported/.test(t)));
  shell.calls[0].res(true); await settle();
  assert.match(h.last(), /^Full backup imported: 3 records/);
});

/* ================= Clear Everything (bulkAsync) ================= */
function wipeSetup(opts = {}) {
  const shell = makeShell(); const h = load({ shell, ...opts });
  h.mem.set('saagar_stock_titanworld_2026-01-01', JSON.stringify(dayRecord()));
  h.mem.set('saagar_stock_helios_2026-01-01', JSON.stringify(dayRecord()));
  h.mem.set('saagar_cros', '["A"]');
  h.get('del-inp').value = 'DELETE';
  return { shell, h };
}
const stockKeys = h => [...h.mem.keys()].filter(k => k.startsWith('saagar_stock_'));

test('clear everything: success text only from the value bulkAsync resolves to (true); other writes refused while it runs', async () => {
  const { shell, h } = wipeSetup();
  const p = h.run('delConfirmSubmit()');
  await settle(); await sleep(5); await settle();
  assert.equal(shell.bulks.length, 1);
  assert.ok(shell.bulks[0].ran, 'the run finished, the bulk save has not answered');
  assert.deepEqual(stockKeys(h), []);
  assert.ok(h.locked(), 'page locked during the bulk');
  h.get('cro-inp').value = 'Z'; h.run('addCRO()');
  assert.equal(h.last(), WAIT, 'a page write during the bulk is refused');
  assert.deepEqual(JSON.parse(h.mem.get('saagar_cros')), ['A']);
  h.run("updOpen(bid('CLASSIC'),'display','5',null)");
  assert.equal(h.last(), WAIT);
  assert.ok(!h.has('All data permanently deleted.'));
  assert.equal(shell.calls.filter(c => !c.inBulk).length, 0, 'no separate flush asked');
  shell.bulks[0].res(true); await p; await settle();
  assert.equal(h.last(), 'All data permanently deleted.');
  assert.ok(h.unlocked());
  assert.equal(h.busy(), 0);
  const log = JSON.parse(h.mem.get('saagar_stk_clearlog_v1'));
  assert.equal(log[0].done, true); assert.equal(log[0].removed, 2);
  assert.equal(shell.calls.length, 0, 'flush never asked, inside or after the bulk');
});

for (const [label, end] of [['resolves false', b => b.res(false)], ['resolves undefined', b => b.res(undefined)], ['rejects', b => b.rej(new Error('blocked'))]]) {
  test(`clear everything: bulk ${label} -> failure text, never the success text, page unlocked`, async () => {
    const { shell, h } = wipeSetup();
    const p = h.run('delConfirmSubmit()');
    await settle(); await sleep(5); await settle();
    end(shell.bulks[0]); await p; await settle();
    assert.equal(h.last(), FAIL_CHG);
    assert.ok(!h.has('All data permanently deleted.'));
    assert.ok(h.unlocked());
    assert.equal(h.busy(), 0);
    assert.equal(h.run('_delBusy'), false);
  });
}

test('clear everything: a second tap during the bulk does nothing (one bulk, one log entry)', async () => {
  const { shell, h } = wipeSetup();
  const p = h.run('delConfirmSubmit()');
  await settle(); await sleep(5); await settle();
  await h.run('delConfirmSubmit()');
  assert.equal(shell.bulks.length, 1);
  shell.bulks[0].res(true); await p; await settle();
  assert.equal(JSON.parse(h.mem.get('saagar_stk_clearlog_v1')).length, 1);
});

/* ================= shell date change ================= */
test('a shell date change during a wait is applied right after the answer', async () => {
  const shell = makeShell(); const h = load({ shell }); seedDay(h);
  await h.run("toggleLock('opening')");
  const today = todayOf(h);
  h.listeners['st-date']({ detail: '2026-01-05' });
  assert.equal(h.run('st.date'), today, 'not switched during the wait');
  shell.calls[0].res(true); await settle();
  assert.equal(h.last(), 'Opening stock locked 🔒');
  assert.equal(h.run('st.date'), '2026-01-05');
});

/* ================= helper text ================= */
test('the helper text is identical to the pilot pages; the stock glue is ES5', () => {
  const grab = html => { const a = html.indexOf('/* DURABILITY (Fix 2)'); const m = '  return true;\n}\n'; const b = html.indexOf(m, html.indexOf('function stSaved')) + m.length; return html.slice(a, b); };
  const s = pageHtml('stock'), g = grab(pageHtml('grooming'));
  assert.ok(g.length > 2500);
  assert.equal(grab(s), g);
  const glueA = s.indexOf('/* Stock page glue for Fix 2'), glueB = s.indexOf('function stAfterUnlock()', glueA);
  const glue = s.slice(glueA, s.indexOf('\n}\n', glueB) + 3);
  assert.ok(glueA > 0 && glue.length > 1000);
  assert.doesNotMatch(glue, /=>|\blet\b|\bconst\b|`|innerHTML/);
});

/* ================= Round 2 (audit S) ================= */
test('M1: Lock Opening save fails -> button reads Unlock, a "Save again" control appears; it only saves (no PIN, no log, no unlock)', async () => {
  const shell = makeShell(); const h = load({ shell }); seedDay(h);
  await h.run("toggleLock('opening')");
  shell.calls[0].res(false); await settle();
  assert.equal(h.last(), retryFail('Opening lock', h), 'the failure text points at Save again');
  assert.match(h.get('btn-lock-open').textContent, /Unlock/, 'the lock button has become Unlock');
  const again = h.get('stk-save-again');
  assert.equal(again.style.display, '');
  assert.equal(again.textContent, 'Save again: Opening lock (' + h.run('stkWhere()') + ')');
  const stored = h.mem.get(h.key()), pins = h.reauthLog.length;
  again.onclick();
  assert.equal(shell.calls.length, 2, 'one more save asked');
  assert.equal(h.mem.get(h.key()), stored, 'nothing new recorded');
  assert.equal(h.reauthLog.length, pins, 'no PIN');
  assert.equal(h.day().openingLocked, true, 'never unlocked');
  assert.equal(h.get('stock-reopen-confirm').style.display, undefined, 're-open sheet not opened');
  shell.calls[1].res(false); await settle();
  assert.equal(h.last(), retryFail('Opening lock', h));
  assert.equal(again.style.display, '', 'still offered after a second failure');
  again.onclick(); shell.calls[2].res(true); await settle();
  assert.equal(h.last(), 'Opening stock locked 🔒 (' + h.run('stkWhere()') + ')');
  assert.equal(again.style.display, 'none', 'removed after true');
  assert.equal(h.day().reopenLog, undefined);
});

test('M1: Submit Movements and Lock Closing failures offer the same save-only retry; any later true removes it', async () => {
  const shell = makeShell(); const h = load({ shell }); seedDay(h);
  h.run('submitMovements()');
  shell.calls[0].res(false); await settle();
  assert.equal(h.get('btn-submit-mov').style.display, 'none', 'Submit is hidden now');
  assert.equal(h.get('stk-save-again').style.display, '');
  h.get('stock-lock-confirm').style.display = 'flex';
  await h.run('doLockClosing()');
  const signoff = h.day().closingSignoff.at, pins = h.reauthLog.length;
  shell.calls[1].res(false); await settle();
  assert.equal(h.last(), retryFail('Closing lock and sign-off', h));
  assert.equal(h.get('stock-lock-confirm').style.display, 'none');
  h.get('stk-save-again').onclick();
  assert.equal(h.day().closingSignoff.at, signoff, 'no second sign-off');
  assert.equal(h.reauthLog.length, pins);
  shell.calls[2].res(true); await settle();
  assert.equal(h.last(), 'Closing locked — sign-off recorded (' + h.run('stkWhere()') + ')');
  assert.equal(h.get('stk-save-again').style.display, 'none');
  /* a later unrelated true also removes it */
  h.run("toggleVerify('opening', bid('CLASSIC'))"); shell.calls[3].res(false); await settle();
  seedDay(h); await h.run("toggleLock('opening')"); shell.calls[4].res(false); await settle();
  assert.equal(h.get('stk-save-again').style.display, '');
  h.run("toggleVerify('opening', bid('CLASSIC'))"); shell.calls[5].res(true); await settle();
  assert.equal(h.get('stk-save-again').style.display, 'none');
});

test('L1: the same full-backup file again after its save failed only saves again (no second audit stamp, no second PIN)', async () => {
  const shell = makeShell(); const k1 = 'saagar_stock_titanworld_2026-01-01';
  const h = load({ shell, storage: { [k1]: JSON.stringify(dayRecord({ openingLocked: true, movementsSubmitted: true, closingLocked: true })) } });
  const incoming = dayRecord(); incoming.movements.CLASSIC.sales = 3;
  const file = JSON.stringify({ [k1]: incoming });
  await h.pick(file);
  assert.equal(h.reauthLog.length, 1);
  const log1 = JSON.parse(h.mem.get(k1)).reopenLog.length;
  shell.calls[0].res(false); await settle();
  assert.match(h.last(), /^Not saved yet/);
  await h.pick(file);
  assert.equal(h.reauthLog.length, 1, 'no second PIN');
  assert.equal(JSON.parse(h.mem.get(k1)).reopenLog.length, log1, 'no second stamp');
  assert.equal(JSON.parse(h.mem.get(k1)).reopenedCount, 3);
  assert.equal(shell.calls.length, 2, 'save asked again');
  shell.calls[1].res(true); await settle();
  assert.match(h.last(), /^Full backup imported: 1 records/);
});

test('L1: a single-day import retried after a failed save does not stamp twice', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.mem.set(h.key(), JSON.stringify(dayRecord({ openingLocked: true })));
  const incoming = dayRecord(); incoming.movements.CLASSIC.sales = 2;
  const file = JSON.stringify({ store: 'titanworld', date: todayOf(h), data: incoming });
  await h.pick(file); shell.calls[0].res(false); await settle();
  await h.pick(file);
  assert.equal(h.reauthLog.length, 1);
  assert.equal(h.day().reopenLog.length, 1);
  shell.calls[1].res(true); await settle();
  assert.equal(h.last(), 'Data imported ✓');
});

test('L2: a failed full-backup save still shows its warnings with the failure text', async () => {
  const shell = makeShell(); const h = load({ shell });
  const neg = dayRecord(); neg.movements.CLASSIC.sales = 50;
  await h.pick(JSON.stringify({ 'saagar_stock_titanworld_2026-01-01': neg, saagar_stock_bad: {} }));
  shell.calls[0].res(false); await settle();
  assert.match(h.last(), /^Not saved yet\. Keep the app open and try again\. Import notes: .*1 skipped.*negative closing balance/);
});

test('L5: a field-edit check that fails after a later save answered true shows nothing', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 2000 }); seedDay(h);
  h.run("updOpen(bid('CLASSIC'),'display','7',null)");
  await sleep(650);
  assert.equal(shell.calls.length, 1, 'background check asked');
  h.run("toggleVerify('opening', bid('CLASSIC'))");
  shell.calls[1].res(true); await settle();
  assert.equal(h.last(), 'CLASSIC verified ✓');
  shell.calls[0].res(false); await settle();
  assert.equal(h.last(), 'CLASSIC verified ✓', 'no stale "Change not saved yet"');
});

test('L6: a throwing field write keeps the typed count in the box with the failure text', async () => {
  const shell = makeShell(); const h = load({ shell }); seedDay(h);
  const before = h.mem.get(h.key());
  h.fail.set = true;
  const box = { value: '9', style: {} };
  h.run('updOpen')(h.run("bid('CLASSIC')"), 'display', '9', box);
  assert.equal(h.last(), FAIL_CHG);
  assert.equal(box.value, '9');
  assert.equal(h.mem.get(h.key()), before);
  const cb = { checked: true };
  h.run('updCountDone')('closing', h.run("bid('CLASSIC')"), false, cb);
  assert.equal(cb.checked, true, 'tick left as the user set it');
  assert.equal(shell.calls.length, 0);
});

/* ================= Round 3 (re-audit N1, N3) ================= */
test('N1: "Save again" names action, store and day; after a date and store change it still names the original day and store', async () => {
  const shell = makeShell(); const h = load({ shell }); seedDay(h);
  const where = 'Titan World (WLMHW), ' + h.run('fmtDate(st.date)');
  await h.run("toggleLock('opening')");
  shell.calls[0].res(false); await settle();
  assert.equal(h.last(), 'Not saved yet: Opening lock (' + where + '). Keep the app open and tap "Save again".');
  const again = h.get('stk-save-again');
  assert.equal(again.textContent, 'Save again: Opening lock (' + where + ')');
  h.run("setStore('helios')"); h.listeners['st-date']({ detail: '2026-01-05' });
  assert.equal(h.run('st.store'), 'helios'); assert.equal(h.run('st.date'), '2026-01-05');
  assert.equal(again.textContent, 'Save again: Opening lock (' + where + ')', 'label unchanged by the switch');
  again.onclick(); shell.calls[1].res(false); await settle();
  assert.equal(h.last(), 'Not saved yet: Opening lock (' + where + '). Keep the app open and tap "Save again".', 'retry failure names the original day');
  again.onclick(); shell.calls[2].res(true); await settle();
  assert.equal(h.last(), 'Opening stock locked 🔒 (' + where + ')', 'success names the original store and day, not the screen');
  assert.ok(!/Helios|05\/01|2026-01-05/.test(h.last()));
});

test('N3: a field-edit check that started before the lock write does not hide "Save again" when it answers true; a later flush does', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 3000 }); seedDay(h);
  h.run("updOpen(bid('CLASSIC'),'display','7',null)");
  await sleep(650);
  assert.equal(shell.calls.length, 1, 'background check in flight');
  await h.run("toggleLock('opening')");
  shell.calls[1].res(false); await settle();
  const again = h.get('stk-save-again');
  assert.equal(again.style.display, '');
  shell.calls[0].res(true); await settle();
  assert.equal(again.style.display, '', 'the older check did not include the lock: control stays');
  assert.ok(typeof again.onclick === 'function');
  /* a check that starts after the lock write may clear it */
  h.run("updMov(bid('CLASSIC'),'inward','1',null)");
  await sleep(650);
  assert.equal(shell.calls.length, 3);
  shell.calls[2].res(true); await settle();
  assert.equal(again.style.display, 'none');
});

test('N3: the same rule holds for an import retry: an older check answering true keeps the save-again-only retry', async () => {
  const shell = makeShell(); const k1 = 'saagar_stock_titanworld_2026-01-01';
  const h = load({ shell, timeoutMs: 3000, storage: { [k1]: JSON.stringify(dayRecord({ openingLocked: true })) } }); seedDay(h);
  h.run("updOpen(bid('CLASSIC'),'display','7',null)");
  await sleep(650);
  const incoming = dayRecord(); incoming.movements.CLASSIC.sales = 3;
  const file = JSON.stringify({ [k1]: incoming });
  await h.pick(file); shell.calls[1].res(false); await settle();
  shell.calls[0].res(true); await settle();
  await h.pick(file);
  assert.equal(h.reauthLog.length, 1, 'still a save-only retry: no second PIN');
  assert.equal(JSON.parse(h.mem.get(k1)).reopenLog.length, 1);
  shell.calls[2].res(true); await settle();
});
