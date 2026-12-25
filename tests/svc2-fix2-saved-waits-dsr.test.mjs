import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

/* Fix 2, DSR: "Saved" only after the shell store's flush() answered true.
   Typing (300 ms debounce) shows a quiet status line and never locks a field; explicit actions use the busy gate;
   delete-all trusts only the value bulkAsync resolves to and blocks every other page write while the bulk runs.
   Harness: the page's real inline script runs in a vm, with the parsed-DOM container style of the pilot test
   (every redraw replaces the parsed controls; a tap on a disabled or detached control does nothing). */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAIL = 'Not saved yet. Keep the app open and try again.';
const FAIL_CHG = 'Change not saved yet. Keep the app open.';
const WAIT = 'Please wait, saving…';
const SAVING = 'Saving…';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { await tick(); await tick(); await tick(); };
const DEBOUNCE = 380;

const pageHtml = name => fs.readFileSync(path.join(root, 'www/modules', name, 'index.html'), 'utf8');
const script = name => [...pageHtml(name).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n;\n');

function classList() {
  const s = new Set();
  return { add: c => s.add(c), remove: c => s.delete(c), toggle: (c, on) => { const v = on === undefined ? !s.has(c) : !!on; if (v) s.add(c); else s.delete(c); return v; }, contains: c => s.has(c) };
}
function stub(extra = {}) {
  return {
    value: '', checked: false, disabled: false, textContent: '', className: '', id: '', innerHTML: '', type: 'text',
    style: {}, dataset: {}, children: [], classList: classList(), files: [],
    setAttribute() {}, getAttribute() { return null; }, addEventListener() {}, removeEventListener() {},
    appendChild(c) { return c; }, removeChild() {}, remove() {}, focus() {}, click() {}, scrollIntoView() {},
    querySelector() { return stub(); }, querySelectorAll() { return []; }, closest() { return null; },
    ...extra
  };
}
function parseControls(html) {
  const out = [];
  for (const m of String(html).matchAll(/<(button|input|select|textarea)\b([^>]*)>([^<]*)/g)) {
    const a = m[2];
    out.push({ tag: m[1], id: (/\sid="([^"]*)"/.exec(a) || [])[1] || '', action: (/data-action="([^"]*)"/.exec(a) || [])[1] || '',
      args: (/data-saagar-args="([^"]*)"/.exec(a) || [])[1] || '', onclick: (/onclick="([^"]*)"/.exec(a) || [])[1] || '',
      label: m[3].trim(), type: (/type="([^"]*)"/.exec(a) || [])[1] || 'text', disabled: /\sdisabled(\s|>|$|=)/.test(a), attached: true });
  }
  return out;
}
function makeContainer(id) {
  const c = stub({ id });
  let html = '', parsed = null;
  Object.defineProperty(c, 'innerHTML', {
    get() { return html; },
    set(v) { if (parsed) parsed.forEach(e => { e.attached = false; }); parsed = null; html = String(v); }
  });
  c.controls = () => { if (!parsed) parsed = parseControls(html); return parsed; };
  return c;
}
function makeStorage() {
  const m = new Map();
  return {
    failWrites: false, m,
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { if (this.failWrites) throw new Error('quota'); m.set(String(k), String(v)); },
    removeItem(k) { m.delete(k); },
    key(i) { return [...m.keys()][i] ?? null; },
    get length() { return m.size; }
  };
}
function deferred() { const d = {}; d.promise = new Promise((res, rej) => { d.res = res; d.rej = rej; }); return d; }
function makeShell({ hasFS = true } = {}) {
  const calls = [], bulks = [];
  const store = {
    flush() { const d = deferred(); calls.push(d); return d.promise; },
    _status() { return { hasFS }; },
    bulkAsync(fn) { const b = deferred(); b.started = Promise.resolve().then(fn); bulks.push(b); return b.started.then(() => b.promise); }
  };
  return { calls, bulks, store };
}

const CONTAINERS = ['modal-body', 'stsec-submissions', 'stsec-audit', 'stsec-dashboard', 'stsec-settings',
  ...['daystart', 'opening', 'inout', 'sales', 'nonpurch', 'visitors', 'tasks', 'marketing', 'cleaning', 'closing'].map(t => 'tsec-' + t)];

function load({ shell = null, timeoutMs = 3000, reauth = true, gap = 0 } = {}) {
  const ls = makeStorage();
  const els = new Map();
  const listeners = {};
  const get = id => { if (!els.has(id)) els.set(id, CONTAINERS.includes(id) ? makeContainer(id) : stub({ id })); return els.get(id); };
  const fieldIds = ['staff-name-inp', 'sm-pw-inp', 'new-staff-inp'];
  const rendered = () => CONTAINERS.flatMap(c => get(c).controls());
  const all = () => [...fieldIds.map(get), ...rendered()];
  const document = {
    readyState: 'complete', body: stub(), documentElement: stub(), head: stub(), activeElement: null, visibilityState: 'visible',
    getElementById: get, createElement: () => stub(), addEventListener(t, fn) { listeners['doc:' + t] = fn; },
    querySelector() { return stub(); },
    querySelectorAll(sel) { return sel === 'button, select, textarea, input' ? all() : []; },
    title: ''
  };
  const reauthState = { calls: 0, pending: null };
  const readers = [];
  const win = {
    localStorage: ls, document, setTimeout, clearTimeout, setInterval() { return 0; }, clearInterval() {},
    addEventListener(t, fn) { listeners[t] = fn; }, removeEventListener() {}, confirm: () => true, alert() {}, prompt: () => 'wrong total',
    navigator: {}, location: { href: 'https://localhost/', search: '', hash: '' }, history: { replaceState() {} },
    Promise, Date, JSON, Math, Object, Array, Number, String, console: { log() {}, warn() {}, error() {} },
    SaagarModuleRuntime: { targetOrigin: '*', reauth: () => { reauthState.calls++; if (reauth === 'manual') { reauthState.pending = deferred(); return reauthState.pending.promise; } return Promise.resolve(reauth); } },
    SaagarRenderedComponents: { encodeArgs: a => JSON.stringify(a).replace(/"/g, '&quot;'), connect() {}, observe() {}, createPolicy: () => ({}) },
    SaagarModuleBridge: {}, DsrRenderedPolicy: {}
  };
  win.window = win; win.self = win; win.top = win;
  win.parent = shell ? { SaagarStore: shell.store } : win;
  if (timeoutMs) win.__ST_FLUSH_TIMEOUT_MS = timeoutMs;
  win.__DSR_QUIET_GAP_MS = gap;
  win.FileReader = function () { const r = this; readers.push(r); r.readAsDataURL = () => {}; };
  const ctx = vm.createContext(win);
  vm.runInContext('var localStorage = window.localStorage;', ctx);
  vm.runInContext(script('dsr'), ctx, { filename: 'dsr.html' });
  const run = code => vm.runInContext(code, ctx);
  run('var __toasts = []; toast = function (m, t) { __toasts.push({ m: String(m), t: t || "" }); };');
  run("st.staffName = 'Asha'; st.role = 'cro'; st.date = todayStr(); st.screen = 'staff'; st.tab = 'opening';");
  const h = { ctx, win, ls, get, run, rendered, all, listeners, reauthState, readers };
  h.toasts = () => JSON.parse(run('JSON.stringify(__toasts.map(function (t) { return t.m; }))'));
  h.toast = () => { const t = h.toasts(); return t.length ? t[t.length - 1] : ''; };
  h.status = () => get('dsr-save-status').textContent;
  h.key = () => run('recKey(st.date, st.staffName)');
  h.stored = () => JSON.parse(ls.getItem(h.key()) || 'null');
  h.modalOpen = () => get('modal').classList.contains('open');
  h.locked = () => all().every(e => e.disabled);
  h.noneLocked = () => all().every(e => !e.disabled);
  h.ctl = pred => rendered().find(e => e.attached && pred(e));
  h.tap = e => { if (!e || e.disabled || !e.attached) return false; run(e.onclick || ''); return true; };
  return h;
}
function fillSale(h, bill = 'B-1', amt = '500') {
  h.get('s-bill').value = bill; h.get('s-amt').value = amt; h.get('s-prod').value = 'CLASSIC'; h.get('s-cust').value = '';
  h.get('s-mobile').value = ''; h.get('s-paymode').value = '';
}
function openSale(h) { h.run('showSaleModal(null)'); }

/* ================= typing (debounced autosave) ================= */
test('typing: no write and no flush before the debounce; quiet "Saving…" then "Saved" only after flush true; nothing locked', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run('renderOpening()');
  h.run("updOpening('titan_world_classic', '5')");
  assert.equal(h.status(), SAVING);
  assert.equal(h.stored(), null, 'nothing written before the debounce');
  assert.equal(shell.calls.length, 0);
  assert.ok(h.noneLocked(), 'typing never locks a field');
  await sleep(DEBOUNCE);
  assert.equal(h.stored().opening.titan_world_classic, '5');
  assert.equal(shell.calls.length, 1);
  assert.equal(h.status(), SAVING, 'written is not saved: still "Saving…"');
  assert.ok(h.noneLocked());
  assert.deepEqual(h.toasts(), [], 'no toast for typing');
  shell.calls[0].res(true); await settle();
  assert.equal(h.status(), 'Saved');
});

for (const [label, end] of [['false', c => c.res(false)], ['reject', c => c.rej(new Error('blocked'))]]) {
  test(`typing: flush ${label} shows the failure line; the next edit retries and only then says Saved`, async () => {
    const shell = makeShell(); const h = load({ shell });
    h.run("updOpening('titan_world_classic', '5')"); await sleep(DEBOUNCE);
    end(shell.calls[0]); await settle();
    assert.equal(h.status(), FAIL);
    assert.ok(h.noneLocked());
    h.run("updOpening('titan_world_classic', '6')");
    assert.equal(h.status(), SAVING);
    await sleep(DEBOUNCE);
    assert.equal(shell.calls.length, 2);
    shell.calls[1].res(true); await settle();
    assert.equal(h.status(), 'Saved');
    assert.equal(h.stored().opening.titan_world_classic, '6');
  });
}

test('typing: timeout (hook) shows the failure line as a warning; a late true for the newest data turns it into Saved', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 80 });
  h.run("updClosing('titan_world_classic', '3')"); await sleep(DEBOUNCE + 40);
  assert.equal(h.status(), FAIL);
  assert.equal(h.get('dsr-save-status').style.color, '#b42318', 'the failure line is a visible warning (L9)');
  assert.equal(shell.calls.length, 1);
  shell.calls[0].res(true); await settle();
  assert.equal(h.status(), 'Saved');
  assert.equal(h.get('dsr-save-status').style.color, '');
});

test('typing: an answer for older data never says Saved while newer typing is unsaved', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run("updOpening('titan_world_classic', '1')"); await sleep(DEBOUNCE);
  h.run("updOpening('titan_world_classic', '12')");                       // newer typing, its debounce still pending
  shell.calls[0].res(true); await settle();
  assert.equal(h.status(), SAVING, 'the old true does not cover the new value');
  await sleep(DEBOUNCE);
  shell.calls[1].res(true); await settle();
  assert.equal(h.status(), 'Saved');
});

test('typing: a failed write shows the failure line and asks for no flush', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.ls.failWrites = true;
  h.run("updOpening('titan_world_classic', '5')"); await sleep(DEBOUNCE);
  assert.equal(h.status(), FAIL);
  assert.equal(shell.calls.length, 0);
});

test('typing: other quiet edits (task count, note, marketing, cleaning tick) use the status line, never a toast or a lock', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run("setTaskCount('cust', '3', null)");
  assert.equal(shell.calls.length, 1); assert.equal(h.status(), SAVING); assert.ok(h.noneLocked());
  shell.calls[0].res(true); await settle(); assert.equal(h.status(), 'Saved');
  h.run("adjMkt('calls', 1)"); h.run("adjMkt('calls', 1)");            // two quick taps both count
  assert.equal(h.stored().marketing.calls, 2);
  assert.equal(h.status(), SAVING);
  shell.calls[1].res(true); await settle();
  assert.equal(h.status(), SAVING, 'the first tap\'s answer does not cover the second');
  shell.calls[2].res(true); await settle(); assert.equal(h.status(), 'Saved');
  h.run("saveAdditionalTask('extra')");
  assert.equal(shell.calls.length, 3, 'the note is debounced');
  await sleep(DEBOUNCE); assert.equal(h.stored().tasks.additional, 'extra');
  shell.calls[3].res(false); await settle(); assert.equal(h.status(), FAIL);
  h.run('setCPDone(1, true)'); shell.calls[4].res(true); await settle(); assert.equal(h.status(), 'Saved');
  assert.deepEqual(h.toasts(), []);
});

test('typing: no parent store, or no file store -> Saved right after the write', async () => {
  for (const shell of [null, makeShell({ hasFS: false })]) {
    const h = load({ shell });
    h.run("updOpening('titan_world_classic', '5')"); assert.equal(h.status(), SAVING);
    await sleep(DEBOUNCE);
    assert.equal(h.status(), 'Saved');
    assert.equal(h.stored().opening.titan_world_classic, '5');
  }
});

/* ================= explicit actions ================= */
test('explicit: Save Sale writes the pending debounced typing first; message and sheet close wait for flush true; everything locked meanwhile', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run("updOpening('titan_world_classic', '7')");                         // debounce pending
  openSale(h); fillSale(h); h.run('saveSale(null)');
  const s = h.stored();
  assert.equal(s.opening.titan_world_classic, '7', 'pending typing written before the flush');
  assert.equal(s.sales.length, 1);
  assert.equal(shell.calls.length, 1, 'one flush covers both');
  assert.doesNotMatch(h.toasts().join('|'), /Sale saved/);
  assert.ok(h.modalOpen(), 'sheet stays open while waiting');
  assert.ok(h.locked(), 'every control locked while waiting');
  assert.equal(h.status(), SAVING);
  await sleep(DEBOUNCE);
  assert.equal(shell.calls.length, 1, 'the cancelled debounce does not fire later');
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Sale saved');
  assert.equal(h.modalOpen(), false);
  assert.equal(h.status(), 'Saved');
  assert.ok(h.noneLocked());
});

for (const [label, end] of [['false', c => c.res(false)], ['reject', c => c.rej(new Error('blocked'))]]) {
  test(`explicit: Save Sale flush ${label}: failure text, sheet kept as "Edit" of the same row, retry updates it (no second bill)`, async () => {
    const shell = makeShell(); const h = load({ shell });
    openSale(h); fillSale(h); h.run('saveSale(null)');
    end(shell.calls[0]); await settle();
    assert.equal(h.toast(), FAIL);
    assert.ok(h.modalOpen());
    assert.match(h.get('modal-body').innerHTML, /Edit Sale/);
    assert.ok(h.noneLocked());
    const save = h.ctl(e => e.action === 'savesale');
    assert.match(save.args, /\[0\]/, 'Save now targets row 0');
    fillSale(h, 'B-1', '600'); h.run('saveSale(0)');
    assert.equal(h.stored().sales.length, 1);
    assert.equal(h.stored().sales[0].amount, 600);
    shell.calls[1].res(true); await settle();
    assert.equal(h.toast(), 'Sale saved');
    assert.equal(h.stored().sales.length, 1);
  });
}

test('M3/N2/N3 explicit: timeout shows the failure and unlocks; the same flush answering true later confirms with a named toast, leaves the sheet alone (no second flush)', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40 });
  openSale(h); fillSale(h); h.run('saveSale(null)'); await sleep(100);
  assert.equal(h.toast(), FAIL);
  assert.equal(h.status(), FAIL);
  assert.ok(h.modalOpen()); assert.ok(h.noneLocked());
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Earlier sale (bill B-1) saved.');
  assert.ok(h.modalOpen(), 'the reopened sheet is not closed by a late answer');
  assert.equal(h.status(), 'Saved');
  assert.equal(shell.calls.length, 1);
  assert.equal(h.stored().sales.length, 1);
});

test('M3 explicit: after a timed-out Submit, "Submit Now" waits for the SAME flush (no rewrite, no new flush); its late true confirms', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40 });
  h.run('getMissingForSubmit = function () { return []; };');
  h.run('renderClosing(); showSubmitConfirm(); submitDay()'); await sleep(100);
  assert.equal(h.toast(), FAIL);
  const writes = []; const orig = h.ls.setItem.bind(h.ls); h.ls.setItem = (k, v) => { writes.push(k); return orig(k, v); };
  h.run('submitDay()');
  assert.equal(shell.calls.length, 1, 'no new flush');
  assert.equal(writes.length, 0, 'no rewrite');
  assert.ok(h.locked());
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Day report submitted successfully');
  assert.equal(h.toasts().filter(t => t === 'Saved' || /^Earlier/.test(t)).length, 0, 'the first attempt\'s late handler stays silent');
  assert.match(h.get('tsec-closing').innerHTML, /Day Report Submitted/);
});

test('M3 typing: continuous typing asks at most one flush per gap, never two in flight, and says Saved only for the newest edit', async () => {
  let inflight = 0, maxIn = 0; const calls = [];
  const shell = { store: { _status() { return { hasFS: true }; }, flush() { calls.push(1); inflight++; maxIn = Math.max(maxIn, inflight); return new Promise(r => setTimeout(() => { inflight--; r(true); }, 150)); } } };
  const h = load({ shell, gap: 1000 });
  const seen = [];
  /* a short pause after every edit, so every edit is written by its own 300 ms debounce (9 writes in about 3.2 s) */
  for (let i = 1; i <= 9; i++) { h.run(`updOpening('titan_world_classic', '${i}')`); seen.push(h.status()); await sleep(350); }
  assert.ok(calls.length <= 5, 'flushes for 9 written edits in about 3.2 s: ' + calls.length);
  assert.ok(calls.length >= 1);
  assert.equal(maxIn, 1, 'never two typing flushes in flight');
  assert.ok(!seen.includes('Saved'), 'never "Saved" while newer typing is waiting');
  await sleep(1200);
  assert.equal(h.status(), 'Saved');
  assert.equal(h.stored().opening.titan_world_classic, '9');
  assert.equal(maxIn, 1);
});

test('M3 typing: an edit written while a flush is in flight queues one follow-up instead of a second flush', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run("setTaskCount('cust', '1', null)"); assert.equal(shell.calls.length, 1);
  h.run("setTaskCount('cust', '2', null)"); h.run("setTaskCount('cust', '3', null)");
  assert.equal(shell.calls.length, 1, 'queued, not started');
  shell.calls[0].res(true); await settle();
  assert.equal(h.status(), SAVING, 'the first answer does not cover the newer edits');
  assert.equal(shell.calls.length, 2, 'exactly one follow-up');
  shell.calls[1].res(true); await settle();
  assert.equal(h.status(), 'Saved');
  assert.equal(shell.calls.length, 2);
});

test('explicit: double tap on Save gives one sale (the Save button is locked, a forced second call shows "Please wait")', async () => {
  const shell = makeShell(); const h = load({ shell });
  openSale(h); fillSale(h);
  const save = h.ctl(e => e.action === 'savesale');
  h.run('saveSale(null)');
  assert.equal(save.disabled, true, 'the Save button is locked');
  h.run('saveSale(null)');                                     // forced second call (delegated handler, keyboard ...)
  assert.equal(h.toast(), WAIT);
  assert.equal(h.stored().sales.length, 1);
  h.run("updOpening('titan_world_classic', '9')"); assert.equal(h.toast(), WAIT, 'typing is refused during an explicit wait (fields are locked anyway)');
  h.run('deleteSale(0)'); assert.equal(h.stored().sales.length, 1);
  h.run("goStaffTab('closing')"); assert.equal(h.run('st.tab'), 'opening');
  assert.equal(shell.calls.length, 1);
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Sale saved');
  assert.equal(h.stored().sales.length, 1);
});

test('explicit: no parent store / no file store -> the old immediate behaviour (message at once, nothing locked)', () => {
  for (const shell of [null, makeShell({ hasFS: false })]) {
    const h = load({ shell });
    openSale(h); fillSale(h); h.run('saveSale(null)');
    assert.equal(h.toast(), 'Sale saved');
    assert.equal(h.modalOpen(), false);
    assert.ok(h.noneLocked());
  }
});

test('explicit: a failed write keeps the sheet as Edit, asks for no flush, and a retry after the write works without a second row', async () => {
  const shell = makeShell(); const h = load({ shell });
  openSale(h); fillSale(h); h.ls.failWrites = true; h.run('saveSale(null)');
  assert.equal(h.toast(), 'Storage error — data may not be saved!');
  assert.equal(h.status(), FAIL);
  assert.equal(shell.calls.length, 0);
  assert.match(h.get('modal-body').innerHTML, /Edit Sale/);
  h.ls.failWrites = false; fillSale(h); h.run('saveSale(0)');
  shell.calls[0].res(true); await settle();
  assert.equal(h.stored().sales.length, 1);
  assert.equal(h.toast(), 'Sale saved');
});

test('explicit: visitor log, in/out, delete and the no-sales toggle wait for the answer', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run('showNPModal(null)'); h.get('np-cust').value = 'Ravi'; h.get('np-mobile').value = ''; h.get('np-reason').value = 'Just Browsing'; h.get('np-rem').value = ''; h.get('np-fudate').value = '';
  h.run('saveNP(null)');
  assert.doesNotMatch(h.toasts().join('|'), /Visitor logged/);
  shell.calls[0].res(true); await settle(); assert.equal(h.toast(), 'Visitor logged');
  h.run('logIn()'); assert.doesNotMatch(h.toasts().join('|'), /back in store/);
  shell.calls[1].res(false); await settle(); assert.equal(h.toast(), FAIL);
  h.run('showIOModal()'); h.run('logOut()'); assert.ok(h.modalOpen());
  shell.calls[2].res(true); await settle(); assert.equal(h.toast(), 'Marked out of store'); assert.equal(h.modalOpen(), false);
  h.run('deleteNP(0)'); assert.equal(h.stored().nonpurch.length, 0, 'the list changes at once');
  shell.calls[3].res(false); await settle(); assert.equal(h.toast(), FAIL_CHG);
  h.run('dsrD4ToggleNoSales()'); assert.ok(h.stored().d4NoSales);
  shell.calls[4].res(true); await settle(); assert.ok(h.noneLocked());
});

test('explicit: submit day shows "submitted" (toast, locked view, sheet close) only after flush true; a failure offers Submit again, which rewrites and waits again', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run('getMissingForSubmit = function () { return []; };');
  h.run("updClosing('titan_world_classic', '4')");                          // pending typing
  h.run('renderClosing(); showSubmitConfirm(); submitDay()');
  assert.equal(h.stored().submitted, true);
  assert.equal(h.stored().closing.titan_world_classic, '4');
  assert.doesNotMatch(h.toasts().join('|'), /submitted successfully/);
  assert.doesNotMatch(h.get('tsec-closing').innerHTML, /Day Report Submitted/);
  assert.ok(h.modalOpen()); assert.ok(h.locked());
  shell.calls[0].res(false); await settle();
  assert.equal(h.toast(), FAIL);
  assert.ok(h.modalOpen(), 'the sheet stays: Submit Now retries');
  assert.match(h.get('tsec-closing').innerHTML, /Submit not saved yet/);
  assert.ok(h.ctl(e => e.action === 'showsubmitconfirm' && !e.disabled), 'Submit is offered again');
  h.run('submitDay()');
  assert.equal(shell.calls.length, 2, 'the retry asks again');
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Day report submitted successfully');
  assert.equal(h.modalOpen(), false);
  assert.match(h.get('tsec-closing').innerHTML, /Day Report Submitted/);
  h.run('submitDay()'); assert.equal(shell.calls.length, 2, 'a submitted and saved day is not written again');
});

test('explicit: audit approve: badge and message only after flush true; a second tap while the PIN is asked does nothing; a date change during a wait is applied afterwards', async () => {
  const shell = makeShell(); const h = load({ shell, reauth: 'manual' });
  const rec = h.run("(function(){ var r = blankRecord(todayStr(), 'Asha', 'cro'); r.submitted = true; r.submitTime = '18:00:00'; return JSON.stringify(r); })()");
  h.ls.setItem(h.key(), rec);
  h.run("st.screen = 'sm'; selectAudit(todayStr(), 'Asha')");
  const p = h.run('submitAudit(true)');
  h.run('submitAudit(true)');
  assert.equal(h.reauthState.calls, 1, 'one PIN prompt for two taps');
  h.reauthState.pending.res(true); await p;
  assert.equal(h.stored().audit.approved, true, 'written');
  assert.equal(h.run('st.auditRec.audit'), null, 'the screen copy is not marked approved yet');
  assert.doesNotMatch(h.toasts().join('|'), /approved/);
  h.listeners['st-date']({ detail: '2020-01-01' });
  assert.notEqual(h.run('st.date'), '2020-01-01', 'deferred during the wait');
  h.run("selectAudit(todayStr(), 'Asha')"); assert.equal(h.toast(), WAIT);
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Report approved');
  assert.equal(h.run('st.auditRec.audit.approved'), true);
  assert.equal(h.run('st.date'), '2020-01-01', 'applied after the answer');
});

test('explicit: follow-up mark, staff add/remove wait for the answer', async () => {
  const shell = makeShell(); const h = load({ shell });
  const prev = h.run("prevDayStr(todayStr(), 1)");
  h.ls.setItem('saagar_dsr_' + prev + '_Asha', JSON.stringify({ date: prev, staffName: 'Asha', nonpurch: [{ customer: 'K', mobile: '9876543210', _fuRef: 'np1', followedUp: false }] }));
  h.run("markFollowedUp('" + prev + "', 'np1')");
  assert.doesNotMatch(h.toasts().join('|'), /Marked as contacted/);
  shell.calls[0].res(true); await settle(); assert.equal(h.toast(), 'Marked as contacted');
  h.run('renderSMSettings()'); h.get('new-staff-inp').value = 'Meena'; h.run('addStaff()');
  assert.doesNotMatch(h.toasts().join('|'), /Staff added/);
  shell.calls[1].res(false); await settle(); assert.equal(h.toast(), FAIL);
  h.run("removeStaff('Meena')"); shell.calls[2].res(true); await settle(); assert.equal(h.toast(), 'Staff removed');
});

/* ================= clear-all (bulkAsync) ================= */
function seedRecords(h, n = 3) { for (let i = 1; i <= n; i++) h.ls.setItem('saagar_dsr_2026-11-0' + i + '_Asha', '{}'); h.ls.setItem('saagar_dsr_staff', '["Asha"]'); }

test('clear-all: success only from bulkAsync\'s value (true); no flush() asked; every other page write blocked during the bulk', async () => {
  const shell = makeShell(); const h = load({ shell });
  seedRecords(h);
  h.run("st.screen = 'sm'; confirmDeleteAll()"); h.get('del-confirm-inp').value = 'DELETE';
  const p = h.run('doDeleteAll()');
  await sleep(20);
  assert.equal(shell.bulks.length, 1);
  await shell.bulks[0].started;
  assert.ok(h.locked(), 'page locked during the bulk');
  /* forced writes during the bulk */
  h.run("st.screen = 'staff'; updOpening('titan_world_classic', '5')"); assert.equal(h.toast(), WAIT);
  h.run('flushRec()');                                          // pagehide / visibility path
  h.run("_recCache = { key: recKey(st.date, st.staffName), rec: blankRecord(st.date, 'Asha', 'cro') }; flushRec()");
  assert.equal(h.stored(), null, 'no record written during the bulk');
  h.run("addStaff()"); assert.equal(h.toast(), WAIT);
  assert.doesNotMatch(h.toasts().join('|'), /records deleted/);
  shell.bulks[0].res(true); await p; await settle();
  assert.equal(h.toast(), '3 records deleted');
  assert.equal(shell.calls.length, 0, 'flush() is never asked inside or after the bulk');
  assert.ok(h.noneLocked());
  assert.equal(h.ls.getItem('saagar_dsr_staff'), '["Asha"]');
});

for (const [label, end] of [['false', b => b.res(false)], ['undefined', b => b.res(undefined)], ['reject', b => b.rej(new Error('bulk'))]]) {
  test(`clear-all: bulkAsync ${label} shows the failure and unlocks`, async () => {
    const shell = makeShell(); const h = load({ shell });
    seedRecords(h);
    h.run("st.screen = 'sm'; confirmDeleteAll()"); h.get('del-confirm-inp').value = 'DELETE';
    const p = h.run('doDeleteAll()');
    await sleep(20); await shell.bulks[0].started;
    end(shell.bulks[0]); await p; await settle();
    assert.equal(h.toast(), '3 records deleted, but saving the change to the device failed');
    assert.ok(h.noneLocked());
    assert.equal(h.run('DSR_BULK'), false);
    h.run("st.screen = 'staff'; updOpening('titan_world_classic', '5')"); await sleep(DEBOUNCE);
    assert.equal(h.stored().opening.titan_world_classic, '5', 'writes work again after the bulk');
    shell.calls[0].res(true); await settle();
  });
}

test('clear-all: a double tap on Delete All starts one bulk', async () => {
  const shell = makeShell(); const h = load({ shell });
  seedRecords(h);
  h.run("st.screen = 'sm'; confirmDeleteAll()"); h.get('del-confirm-inp').value = 'DELETE';
  const p1 = h.run('doDeleteAll()'); const p2 = h.run('doDeleteAll()');
  await sleep(20); await shell.bulks[0].started;
  h.run('doDeleteAll()'); assert.equal(h.toast(), WAIT);
  shell.bulks[0].res(true); await p1; await p2; await settle();
  assert.equal(shell.bulks.length, 1);
});

/* ================= round 2: M1, M2, L1, L5, L7 ================= */
function submittedRec(h) {
  const rec = h.run("(function(){ var r = blankRecord(todayStr(), 'Asha', 'cro'); r.submitted = true; r.submitTime = '18:00:00'; return JSON.stringify(r); })()");
  h.ls.setItem(h.key(), rec);
}
const listHtml = h => { h.run('st.smDate = todayStr(); renderSMSubmissions()'); return h.get('stsec-submissions').innerHTML; };

test('M1: after a failed Submit no screen shows the day as submitted (Day Start badge and time, meter, Opening, SM list); a later true confirms everywhere', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run('getMissingForSubmit = function () { return []; };');
  h.run('renderClosing(); showSubmitConfirm(); submitDay()');
  shell.calls[0].res(false); await settle();
  assert.equal(h.run('getRecord().submitted'), true, 'memory unchanged (no new storage field)');
  h.run('renderDayStart()');
  const ds = h.get('tsec-daystart').innerHTML;
  assert.match(ds, /Submit not saved yet/);
  assert.doesNotMatch(ds, /<\/svg> Submitted<\/span>/);
  assert.doesNotMatch(ds, /18:|Submitted At<\/span><span class="info-val" style="font-family/);
  assert.match(ds, /Not saved yet/);
  h.run('updateProgress()');
  assert.notEqual(h.get('pbar-lbl').textContent, '5 / 5', 'meter not sealed');
  assert.doesNotMatch(h.get('staff-meter-lbl').textContent, /100%/);
  h.run('renderOpening()'); assert.doesNotMatch(h.get('tsec-opening').innerHTML, />Locked</);
  assert.match(h.get('tsec-opening').innerHTML, /Submit not saved yet/);
  assert.match(listHtml(h), /Not saved yet/);
  assert.doesNotMatch(listHtml(h), /badge-navy">Submitted/);
  /* any later flush that started after the write answers true: confirmed everywhere */
  h.run("st.screen = 'staff'; st.tab = 'daystart'; dsrSaveAgain()");
  shell.calls[1].res(true); await settle();
  assert.match(h.get('tsec-daystart').innerHTML, /<\/svg> Submitted<\/span>/);
  h.run('updateProgress()'); assert.equal(h.get('pbar-lbl').textContent, '5 / 5');
  assert.match(listHtml(h), /badge-navy">Submitted/);
});

test('M1: a flush that started BEFORE the failed submit write does not confirm it', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run('getMissingForSubmit = function () { return []; };');
  h.run("setTaskCount('cust', '1', null)");                       // quiet flush #0 in flight
  h.run('renderClosing(); showSubmitConfirm(); submitDay()');        // explicit flush #1
  shell.calls[1].res(false); await settle();
  shell.calls[0].res(true); await settle();
  h.run('renderDayStart()');
  assert.match(h.get('tsec-daystart').innerHTML, /Submit not saved yet/);
});

test('M2: failed Approve: list and detail say "Not saved yet"; flush-only Save again needs no PIN; success shows Approved', async () => {
  const shell = makeShell(); const h = load({ shell });
  submittedRec(h);
  h.run("st.screen = 'sm'; selectAudit(todayStr(), 'Asha')");
  await h.run('submitAudit(true)');
  assert.equal(h.reauthState.calls, 1);
  shell.calls[0].res(false); await settle();
  assert.equal(h.toast(), FAIL);
  assert.match(listHtml(h), /Not saved yet/);
  assert.doesNotMatch(listHtml(h), /badge-green">Approved/);
  h.run('renderSMAudit()');
  const det = h.get('stsec-audit').innerHTML;
  assert.match(det, /Not saved yet\.<\/strong> The approval or rejection below is not saved/);
  assert.ok(h.ctl(e => e.action === 'dsrsaveagain'), 'Save again offered');
  h.run('dsrSaveAgain()');
  assert.equal(h.reauthState.calls, 1, 'no PIN for a flush-only retry');
  assert.equal(shell.calls.length, 2);
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Saved');
  assert.match(listHtml(h), /badge-green">Approved/);
  h.run('renderSMAudit()'); assert.doesNotMatch(h.get('stsec-audit').innerHTML, /Not saved yet/);
  /* a new decision still asks the PIN */
  h.run('resetAudit()'); shell.calls[2].res(true); await settle();
  await h.run('submitAudit(false)'); assert.equal(h.reauthState.calls, 2);
  shell.calls[3].res(true); await settle();
  assert.equal(h.toast(), 'Report rejected');
});

test('M2: failed Reset and failed Unlock are marked "Not saved yet" in list and detail', async () => {
  const shell = makeShell(); const h = load({ shell });
  submittedRec(h);
  h.run("st.screen = 'sm'; selectAudit(todayStr(), 'Asha')");
  h.run('resetAudit()'); shell.calls[0].res(false); await settle();
  assert.equal(h.toast(), FAIL_CHG);
  assert.match(listHtml(h), /Not saved yet/);
  h.run('renderSMAudit()'); assert.match(h.get('stsec-audit').innerHTML, /The audit reset is not saved/);
  h.run('dsrSaveAgain()'); shell.calls[1].res(true); await settle();
  await h.run('unlockForCorrection()');
  shell.calls[2].res(false); await settle();
  assert.equal(h.toast(), FAIL);
  assert.match(h.get('stsec-audit').innerHTML, /The unlock is not saved/);
  assert.match(listHtml(h), /Not saved yet/);
  assert.doesNotMatch(h.toasts().join('|'), /unlocked for correction/);
});

test('L5: a throwing unlock write restores the in-memory copy; a retry asks the PIN again and works', async () => {
  const shell = makeShell(); const h = load({ shell });
  submittedRec(h);
  h.run("st.screen = 'sm'; selectAudit(todayStr(), 'Asha')");
  h.ls.failWrites = true;
  await h.run('unlockForCorrection()');
  assert.equal(h.toast(), 'Storage error — unlock may not be saved!');
  assert.equal(h.run('st.auditRec.submitted'), true);
  assert.equal(h.run('st.auditRec.unlockLog.length'), 0);
  assert.equal(h.run('st.auditRec.submitRev'), 0);
  assert.equal(shell.calls.length, 0);
  h.ls.failWrites = false;
  await h.run('unlockForCorrection()');
  assert.equal(h.reauthState.calls, 2);
  shell.calls[0].res(true); await settle();
  assert.match(h.toast(), /unlocked for correction/);
  assert.equal(h.stored().submitted, false);
});

test('L1: Exit writes pending typing and leaves only after flush true; on failure it stays and says so', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run("updOpening('titan_world_classic', '8')");
  h.run('logout()');
  assert.equal(h.stored().opening.titan_world_classic, '8', 'pending typing written');
  assert.equal(h.toast(), WAIT);
  assert.equal(h.run('st.screen'), 'staff');
  assert.ok(h.locked());
  shell.calls[0].res(false); await settle();
  assert.equal(h.toast(), FAIL);
  assert.equal(h.run('st.screen'), 'staff');
  assert.equal(h.run('st.staffName'), 'Asha');
  assert.ok(h.noneLocked());
  h.run('logout()'); shell.calls[1].res(true); await settle();
  assert.equal(h.run('st.screen'), 'login');
  assert.equal(h.run('st.staffName'), '');
});

test('L7: a photo read while a save waits is queued, the user is told, and it is added after the answer', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run("handlePhoto(1, { files: [{ size: 100 }] })");
  assert.equal(h.readers.length, 1);
  openSale(h); fillSale(h); h.run('saveSale(null)');                  // a save is now waiting
  h.readers[0].onload({ target: { result: 'data:image/png;base64,AAA' } });
  assert.match(h.toast(), /Photo 1 will be added when the current save finishes/);
  assert.equal(h.stored().cleaning.cp1.photo, null);
  shell.calls[0].res(true); await settle();
  assert.equal(h.stored().cleaning.cp1.photo, 'data:image/png;base64,AAA', 'added after the answer');
  assert.equal(shell.calls.length, 2, 'the photo has its own wait');
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Checkpoint 1 photo saved');
});

/* ================= round 3: N1 to N4 (auditor probes Q2, Q3, Q5b, Q7, Q8) ================= */
test('N1 (Q5b, made exact): a flush that started while a newer edit waited in its debounce never makes the line say "Saved"', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run("updOpening('titan_world_classic', '1')"); await sleep(DEBOUNCE);           // written, flush A
  h.run("updOpening('titan_world_classic', '12')"); await sleep(DEBOUNCE);          // written, follow-up queued
  assert.equal(shell.calls.length, 1);
  h.run("updOpening('titan_world_classic', '123')");                               // inside its 300 ms debounce
  shell.calls[0].res(true); await settle();                                       // follow-up B starts now, while 123 is pending
  assert.equal(shell.calls.length, 2);
  shell.calls[1].res(true); await settle();                                       // B answers true before 123 is written
  assert.equal(h.stored().opening.titan_world_classic, '12');
  assert.equal(h.status(), SAVING, 'not "Saved" while 123 is unwritten');
  await sleep(DEBOUNCE);
  assert.equal(h.stored().opening.titan_world_classic, '123');
  assert.equal(h.status(), SAVING);
  shell.calls[2].res(true); await settle();
  assert.equal(h.status(), 'Saved');
});

test('N1 (Q5b timing, gap 1 s): the line is never "Saved" while an edit is still pending', async () => {
  const shell = makeShell(); const h = load({ shell, gap: 1000 });
  const bad = [];
  const watch = setInterval(() => { if (h.status() === 'Saved' && h.run('_recSaveTimer !== null')) bad.push(h.stored() && h.stored().opening.titan_world_classic); }, 5);
  try {
    h.run("updOpening('titan_world_classic', '1')"); await sleep(330);
    shell.calls[0].res(true); await settle();
    h.run("updOpening('titan_world_classic', '12')"); await sleep(750);
    h.run("updOpening('titan_world_classic', '123')"); await sleep(260);
    for (const c of shell.calls.slice(1)) c.res(true);
    await settle(); await sleep(DEBOUNCE);
    for (const c of shell.calls.slice(1)) c.res(true);
    await settle(); await sleep(1100);
    for (const c of shell.calls) c.res(true);
    await settle();
  } finally { clearInterval(watch); }
  assert.deepEqual(bad, []);
  assert.equal(h.stored().opening.titan_world_classic, '123');
  assert.equal(h.status(), 'Saved');
});

test('N2/N3 (Q2): a late true while the user types a new amount in the reopened sheet keeps the sheet and the typed amount', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40 });
  openSale(h); fillSale(h, 'B-1', '500'); h.run('saveSale(null)'); await sleep(100);
  assert.match(h.get('modal-body').innerHTML, /Edit Sale/);
  h.get('s-amt').value = '999';
  shell.calls[0].res(true); await settle();
  assert.ok(h.modalOpen());
  assert.equal(h.get('s-amt').value, '999');
  assert.equal(h.toast(), 'Earlier sale (bill B-1) saved.');
  assert.ok(!h.toasts().includes('Sale saved'));
  h.run('saveSale(0)'); shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Sale saved');
  assert.equal(h.stored().sales[0].amount, 999);
});

test('N2/N3 (Q3): a late true for a walk-in "Purchase" does not jump the user from Tasks to Sales', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40 });
  h.run("var r = getRecord(); r.visitors = [{ sourceRef: 'v1', customer: 'K' }]; saveRec(r);");
  h.run("visitorPurchase('v1')"); await sleep(100);
  assert.equal(h.toast(), FAIL);
  h.run("goStaffTab('tasks')");
  shell.calls[shell.calls.length - 1].res(true); await settle();
  assert.equal(h.run('st.tab'), 'tasks');
  assert.equal(h.toast(), 'Earlier walk-in marked as purchase saved.');
});

test('N2/N3 (Q7): a late true after a timed-out Exit does not log the user out; it says so', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40 });
  h.run('logout()'); await sleep(100);
  assert.equal(h.run('st.screen'), 'staff');
  shell.calls[0].res(true); await settle();
  assert.equal(h.run('st.screen'), 'staff');
  assert.equal(h.run('st.staffName'), 'Asha');
  assert.equal(h.toast(), 'Earlier changes saved. Tap Exit again to leave.');
});

test('N3: after a newer action the late toast names the earlier action, never a bare "Saved"', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40 });
  openSale(h); fillSale(h, 'B-7', '700'); h.run('saveSale(null)'); await sleep(100);
  h.run('closeModal(); logIn()');                                                  // newer action, its flush pending
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Earlier sale (bill B-7) saved.');
  assert.ok(!h.toasts().includes('Saved'));
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Marked back in store');
});

test('N4 (Q8): pagehide and hidden ask for a flush at once, even inside the 2 s gap and with a flush in flight', async () => {
  const shell = makeShell(); const h = load({ shell, gap: 2000 });
  h.run("updOpening('titan_world_classic', '1')"); await sleep(DEBOUNCE);
  assert.equal(shell.calls.length, 1);
  h.run("updOpening('titan_world_classic', '2')");
  h.listeners['pagehide']();
  assert.equal(h.stored().opening.titan_world_classic, '2');
  assert.equal(shell.calls.length, 2, 'flush asked at once');
  shell.calls[1].res(true); await settle();
  assert.equal(h.status(), 'Saved');
  h.run("updOpening('titan_world_classic', '3')");
  h.win.document.visibilityState = 'hidden'; h.listeners['doc:visibilitychange']();
  assert.equal(h.stored().opening.titan_world_classic, '3');
  assert.equal(shell.calls.length, 3);
  for (const c of shell.calls) c.res(true);
  await settle();
});

/* ================= source checks ================= */
test('the pasted helper is byte-identical to the pilot pages; the DSR block is ES5', () => {
  const grab = html => { const a = html.indexOf('/* DURABILITY (Fix 2)'); const m = '  return true;\n}\n'; const b = html.indexOf(m, html.indexOf('function stSaved')) + m.length; return html.slice(a, b); };
  const d = pageHtml('dsr');
  assert.equal(grab(d), grab(pageHtml('planning')));
  assert.equal(grab(d), grab(pageHtml('grooming')));
  const a = d.indexOf('/* DSR Fix 2:'); const b = d.indexOf('/* ── STORAGE ── */', a);
  const block = d.slice(a, b);
  assert.ok(block.length > 1500);
  assert.doesNotMatch(block, /=>|\blet\b|\bconst\b|`|innerHTML/);
});

test('every explicit write entry checks the busy flag first', () => {
  const src = pageHtml('dsr');
  const plain = ['markFollowedUp', 'dsrD4ToggleNoSales', 'logOut', 'logIn', 'deleteSale', 'deleteNP', 'setTaskCount', 'saveAdditionalTask', 'adjMkt', 'setCPDone', 'handlePhoto', 'resetAudit', 'logout', 'loginSM', 'goStaffTab', 'goSMTab'];
  const guarded = ['loginStaff', 'updOpening', 'updClosing', 'visitorPurchase', 'visitorNonPurch', 'saveSale', 'saveNP', 'submitDay', 'submitAudit', 'addStaff', 'removeStaff', 'doDeleteAll'];
  for (const f of plain) { const i = src.search(new RegExp('\\nfunction ' + f + '\\(')); assert.ok(i > 0, f); assert.match(src.slice(i, i + 200), /\)\s*\{\n  if \(stBusy\(\)\) return;/, f); }
  for (const f of guarded) { const i = src.search(new RegExp('\\n(async )?function ' + f + '\\(')); assert.ok(i > 0, f); assert.match(src.slice(i, i + 200), /\)\s*\{\n  if \(typeof stBusy === 'function' && stBusy\(\)\) return;/, f); }
  const u = src.indexOf('async function unlockForCorrection(');
  assert.match(src.slice(u, u + 120), /\{\n  if \(stBusy\(\) \|\| DSR_AUTH\) return;/);
});
