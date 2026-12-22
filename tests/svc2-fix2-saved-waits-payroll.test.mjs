import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

/* Fix 2, Payroll: no "Saved" text (toast or #save-status chip) before the shell store's flush() answered true.
   Typing path (450 ms autosave): quiet chip "Saving…" -> "Saved" / failure text, no lock, no toast.
   Explicit actions: busy gate, the pending debounce is written at once, the message waits for flush().
   Harness: the page's real inline script runs in a vm with a fake DOM (every id is an element; a fixed list of
   controls answers querySelectorAll so the lock can be seen), a memory localStorage and a fake shell store. */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = path.join(root, 'www/modules/payroll/index.html');
const FAIL = 'Not saved yet. Keep the app open and try again.';
const FAIL_CHG = 'Change not saved yet. Keep the app open.';
const WAIT = 'Please wait, saving…';
const LOCK_FAIL = 'Lock not saved yet. Keep the app open and press "Save lock again".';
const KEY = 'payroll_suite_v1_2026';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { await tick(); await tick(); await tick(); };

const html = fs.readFileSync(PAGE, 'utf8');
function mainScript() {
  for (const m of html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=|type\s*=/.test(m[1])) continue;
    if (m[2].includes('function calcGM')) return m[2];
  }
  throw new Error('main script not found');
}
const appData = html.match(/<script id="app-data" type="application\/json">([\s\S]*?)<\/script>/)[1];

function makeShell({ hasFS = true } = {}) {
  const calls = [];
  return { calls, store: { flush() { const d = {}; d.promise = new Promise((res, rej) => { d.res = res; d.rej = rej; }); calls.push(d); return d.promise; }, _status() { return { hasFS }; } } };
}

function load({ shell = null, timeoutMs = 0, readOnly = false, extraCtl = [] } = {}) {
  const nodes = new Map();
  const mk = id => ({
    id, value: '', textContent: '', checked: false, disabled: false, style: {}, dataset: {}, className: '', type: 'text', tagName: 'INPUT', options: [],
    innerHTML: '', classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    appendChild() {}, remove() {}, setAttribute() {}, getAttribute() { return ''; }, addEventListener() {}, focus() {}, select() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, scrollIntoView() {}
  });
  const el = id => { id = String(id); if (!nodes.has(id)) nodes.set(id, mk(id)); return nodes.get(id); };
  /* controls the lock is checked on: header Save, a few form fields, a typing field, the Home button (never locked) */
  const ctlIds = ['hdr-save', 'advAmt', 'advReason', 'setPfEE', 'apApproved', 'gm-gross-0', 'meta-month', 'st-v5-home-fab'];
  const controls = () => ctlIds.concat(extraCtl).map(el);
  const writes = [];
  const docL = {}, winL = {};
  const store = new Map();
  const ls = {
    failWrites: false,
    getItem: k => (store.has(String(k)) ? store.get(String(k)) : null),
    setItem(k, v) { if (this.failWrites) throw new Error('quota'); writes.push(String(k)); store.set(String(k), String(v)); },
    removeItem(k) { store.delete(String(k)); },
    key: i => [...store.keys()][i] ?? null,
    get length() { return store.size; }
  };
  const document = {
    readyState: 'loading', body: mk('body'), documentElement: Object.assign(mk('html'), { cloneNode() { return { querySelector: () => el('__clone'), outerHTML: '<html></html>' }; } }),
    visibilityState: 'visible',
    addEventListener(t, fn) { (docL[t] = docL[t] || []).push(fn); }, removeEventListener() {}, createElement: () => mk('new'),
    getElementById: id => (String(id) === 'app-data' ? { textContent: appData } : el(id)),
    querySelector: () => null,
    querySelectorAll: sel => (sel === 'button, select, textarea, input' ? controls() : [])
  };
  const reader = [];
  class FakeReader { readAsText(f) { this.result = f.text; reader.push(this); } }
  const log = { pdf: [], reauth: 0 };
  const sb = {
    localStorage: ls, document, navigator: {}, location: { href: 'https://localhost/' },
    Blob, Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, Promise, RegExp, Error, parseFloat, parseInt, isNaN, Infinity,
    setTimeout, clearTimeout, console: { log() {}, warn() {}, error() {}, info() {} },
    confirm: () => true, alert() {}, prompt() { return ''; }, addEventListener(t, fn) { (winL[t] = winL[t] || []).push(fn); }, removeEventListener() {}, dispatchEvent() { return true; },
    scrollTo() {}, FileReader: FakeReader, URL: { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} }
  };
  sb.window = sb; sb.globalThis = sb;
  const reauth = async () => { log.reauth++; return true; };
  sb.parent = shell ? { SaagarStore: shell.store, SaagarReauth: reauth, postMessage(m) { if (m && m.type === 'ST_REPORT') log.pdf.push(m.opts.fnf.id); } } : sb;
  if (!shell) sb.SaagarReauth = reauth;
  if (timeoutMs) sb.__ST_FLUSH_TIMEOUT_MS = timeoutMs;
  const ctx = vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(root, 'www/shared/module-bridge.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'www/shared/module-runtime.js'), 'utf8'), ctx);
  vm.runInContext(mainScript(), ctx, { filename: 'payroll.inline.js' });
  vm.runInContext(`ST_READ_ONLY=${readOnly};`, ctx);
  const run = code => vm.runInContext(code, ctx);
  const s = { meta: { month: 'November', year: 2026, holidays: 0, totalDaysOverride: '' },
    rows: [{ id: 1, firm: 'GM', empId: 'GM001', name: 'Asha', gross: 20000, salaryType: 'S', gender: 'M', pfApplicable: true, esicApplicable: true, absent: 0, halfDay: 0, late: 0, noThumb: 0, leavesApplied: 0, advance: 0 }],
    advances: [], runs: {}, nextId: 10 };
  run(`state=normalizeState(${JSON.stringify(s)});gmCalcCache=[];`);
  const h = { ctx, run, el, ls, writes, log, reader, controls, document, docL, winL,
    tap: (id, code) => { if (el(id).disabled) return false; run(code); return true; },
    toast: () => el('app-toast').textContent, chip: () => el('save-status').textContent,
    stored: () => JSON.parse(ls.getItem(KEY) || 'null'),
    locked: () => controls().filter(c => c.id !== 'st-v5-home-fab').every(c => c.disabled),
    unlocked: () => controls().every(c => !c.disabled) };
  return h;
}
const typeGross = (h, v) => h.run(`handleGMInput({target:{dataset:{row:"0",field:"gross"},tagName:"INPUT",type:"number",value:"${v}"}})`);
function advForm(h, amt = 1000) {
  const v = { advEmp: '0', advAmt: String(amt), advEmi: '0', advDate: '2026-11-05', advMode: 'Cash', advRef: 'R1', advApprovedBy: 'Owner', advReason: 'need', advMonth: 'November', advYear: '2026' };
  for (const [k, x] of Object.entries(v)) h.el(k).value = x;
}
function settingsForm(h) {
  const v = { setPtMaleExempt: 7500, setPtMaleMid: 10000, setPtMaleMidAmt: 175, setPtStd: 200, setPtFeb: 300, setPtFemaleExempt: 25000, setPfEE: 12, setPfER: 12, setPfCap: 15000, setEsEE: 0.75, setEsER: 3.25, setEsCeil: 21000 };
  for (const [k, x] of Object.entries(v)) h.el(k).value = String(x);
}

/* ================= typing path ================= */
test('typing: "Saving…" at once, nothing locked, no toast; written after the 450 ms timer; "Saved" only after flush true', async () => {
  const shell = makeShell(); const h = load({ shell });
  typeGross(h, 25000);
  assert.equal(h.chip(), 'Saving…');
  assert.equal(h.stored(), null, 'not written before the module timer');
  assert.equal(shell.calls.length, 0);
  assert.ok(h.unlocked(), 'typing never locks');
  await sleep(520);
  assert.equal(h.stored().rows[0].gross, 25000);
  assert.equal(shell.calls.length, 1);
  assert.equal(h.chip(), 'Saving…');
  assert.ok(h.unlocked());
  shell.calls[0].res(true); await settle();
  assert.equal(h.chip(), 'Saved');
  assert.equal(h.toast(), '', 'no toast on the typing path');
});

test('typing: an older flush answering true while a newer edit waits does not say "Saved"; the newest flush decides', async () => {
  const shell = makeShell(); const h = load({ shell });
  typeGross(h, 21000); await sleep(520);                 // write 1, flush 1 in flight
  typeGross(h, 22000);                                   // timer pending
  shell.calls[0].res(true); await settle();
  assert.equal(h.chip(), 'Saving…');
  await sleep(520);                                      // write 2, flush 2
  assert.equal(shell.calls.length, 2);
  shell.calls[1].res(true); await settle();
  assert.equal(h.chip(), 'Saved');
  assert.equal(h.stored().rows[0].gross, 22000);
});

test('typing: a write that lands while a flush runs is flushed again after it (coalesced)', async () => {
  const shell = makeShell(); const h = load({ shell });
  typeGross(h, 21000); await sleep(520);                 // flush 1 in flight
  typeGross(h, 22000); await sleep(520);                 // write 2 while flush 1 runs: no second parallel flush
  assert.equal(shell.calls.length, 1);
  shell.calls[0].res(true); await settle();
  assert.equal(shell.calls.length, 2, 'flushed again for write 2');
  assert.equal(h.chip(), 'Saving…');
  shell.calls[1].res(true); await settle();
  assert.equal(h.chip(), 'Saved');
});

for (const [label, fn] of [['false', c => c.res(false)], ['reject', c => c.rej(new Error('blocked'))]]) {
  test(`typing: flush ${label} -> chip shows the failure text, no toast, no lock; the next edit retries`, async () => {
    const shell = makeShell(); const h = load({ shell });
    typeGross(h, 25000); await sleep(520);
    fn(shell.calls[0]); await settle();
    assert.equal(h.chip(), FAIL);
    assert.equal(h.toast(), '');
    assert.ok(h.unlocked());
    typeGross(h, 26000);
    assert.equal(h.chip(), 'Saving…');
    await sleep(520); shell.calls[1].res(true); await settle();
    assert.equal(h.chip(), 'Saved');
  });
}

test('typing: timeout (hook) -> failure text; a late true is ignored', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40 });
  typeGross(h, 25000); await sleep(520); await sleep(80);
  assert.equal(h.chip(), FAIL);
  shell.calls[0].res(true); await settle();
  assert.equal(h.chip(), FAIL);
});

test('typing: no parent store / no file store -> "Saved" right after the timer write, as before', async () => {
  for (const shell of [null, makeShell({ hasFS: false })]) {
    const h = load({ shell });
    typeGross(h, 25000); await sleep(520);
    assert.equal(h.chip(), 'Saved');
    assert.equal(h.stored().rows[0].gross, 25000);
  }
});

/* ================= explicit actions ================= */
test('explicit: Save settings right after typing writes the pending edit at once, cancels the timer, message waits, controls locked', async () => {
  const shell = makeShell(); const h = load({ shell });
  typeGross(h, 25000); settingsForm(h);
  h.run('saveSettings()');
  assert.equal(h.stored().rows[0].gross, 25000, 'pending debounce written before the flush');
  assert.equal(shell.calls.length, 1);
  assert.doesNotMatch(h.toast(), /Settings saved/);
  assert.equal(h.chip(), 'Saving…');
  assert.ok(h.locked(), 'controls locked while the explicit save waits');
  assert.equal(h.el('st-v5-home-fab').disabled, false);
  const n = h.writes.length;
  await sleep(520);
  assert.equal(h.writes.length, n, 'the cancelled timer does not write again');
  shell.calls[0].res(true); await settle();
  assert.match(h.toast(), /Settings saved/);
  assert.equal(h.chip(), 'Saved');
  assert.ok(h.unlocked());
});

test('explicit: header Save shows "Saved ✓" only after flush true; failure shows the failure text', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run('saveState(true)');
  assert.equal(h.chip(), 'Saving…');
  shell.calls[0].res(true); await settle();
  assert.equal(h.chip(), 'Saved ✓');
  h.run('saveState(true)'); shell.calls[1].res(false); await settle();
  assert.equal(h.toast(), FAIL); assert.equal(h.chip(), FAIL);
});

const actions = [
  ['lock pay-run', h => { h.el('apApproved').value = 'Owner'; return h.run('lockRun()'); }, /Pay-run LOCKED/],
  ['close month', h => { h.run('state.runs[curKey()]={status:"locked",approvedBy:"Owner",snapshot:{},advRecovered:{}}'); return h.run('closeMonth()'); }, /Month closed/],
  ['create voucher', h => { advForm(h); return h.run('createAdvance()'); }, /Voucher .* created/],
  ['import attendance', h => { h.ls.setItem('saagar_payroll_attendance_feed', JSON.stringify({ '2026-11': { Asha: { present: 20, leave: 2, half: 1 } } })); return h.run('applyAttFeedRows([0])'); }, /Imported attendance for 1/],
  ['reset all', h => h.run('resetAll()'), /Payroll reset/]
];
for (const [label, act, okRe] of actions) {
  test(`explicit: ${label}: message only after flush true; false -> failure text and no success message`, async () => {
    for (const answer of [true, false]) {
      const shell = makeShell(); const h = load({ shell });
      await act(h); await tick();
      assert.equal(shell.calls.length, 1, 'one flush');
      assert.doesNotMatch(h.toast(), okRe);
      assert.ok(h.locked());
      shell.calls[0].res(answer); await settle();
      if (answer) assert.match(h.toast(), okRe); else { assert.equal(h.toast(), label === 'reset all' ? FAIL_CHG : label === 'lock pay-run' ? LOCK_FAIL : FAIL); assert.doesNotMatch(h.toast(), okRe); }
      assert.ok(h.unlocked());
    }
  });
}

test('explicit: silent actions (add/delete employee, approval status, unlock, reset settings) wait; deletes use the change text', async () => {
  const cases = [
    ['addEmployee()', FAIL, h => h.run('state.rows.length') === 2],
    ['delRow(0)', FAIL_CHG, h => h.run('state.rows.length') === 0],
    ['setRunStatus("review")', FAIL, h => h.run('runStatus(curKey())') === 'review'],
    ['resetSettingsDefaults()', FAIL_CHG, () => true]
  ];
  for (const [code, failText, check] of cases) {
    for (const answer of [true, false]) {
      const shell = makeShell(); const h = load({ shell });
      h.run(code);
      assert.ok(check(h), code + ': memory and list change at once');
      assert.equal(h.chip(), 'Saving…', code);
      assert.ok(h.locked(), code);
      shell.calls[0].res(answer); await settle();
      assert.equal(h.chip(), answer ? 'Saved' : FAIL, code);
      if (!answer) assert.equal(h.toast(), failText, code);
      assert.ok(h.unlocked(), code);
    }
  }
  const shell = makeShell(); const h = load({ shell });
  h.run('state.runs[curKey()]={status:"locked",approvedBy:"Owner",snapshot:{},advRecovered:{}}');
  await h.run('unlockRun()'); await tick();
  assert.equal(h.chip(), 'Saving…');
  shell.calls[0].res(true); await settle();
  assert.equal(h.chip(), 'Saved');
});

test('explicit: delete voucher waits; failure shows the change text', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run('state.advances=[normalizeAdvance({id:5,voucherNo:"V5",empId:"GM001",empName:"Asha",amount:500,deductMonth:"November",deductYear:2026})]');
  await h.run('delAdvance(5)'); await tick();
  assert.equal(h.run('state.advances.length'), 0);
  shell.calls[0].res(false); await settle();
  assert.equal(h.toast(), FAIL_CHG);
});

test('explicit: import JSON file: "Saved ✓" only after flush true', async () => {
  const shell = makeShell(); const h = load({ shell });
  const st = JSON.stringify({ meta: { month: 'December', year: 2026 }, rows: [{ id: 1, firm: 'GM', name: 'Ravi', gross: 1 }] });
  h.run(`importJSON({target:{files:[{text:${JSON.stringify(st)}}],value:'x'}})`);
  h.reader[0].onload();
  assert.equal(h.stored().rows[0].name, 'Ravi');
  assert.equal(h.chip(), 'Saving…');
  shell.calls[0].res(true); await settle();
  assert.equal(h.chip(), 'Saved ✓');
});

test('explicit (M1): F&F settlement: record written at once, PDF only after true, never after a failure; same figures again after a failure = no second record', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.el('fnfEmp').value = '0'; h.el('fnfLastDay').value = '2026-11-20';
  await h.run('fnfGenerate()'); await tick();
  assert.equal(h.run('fnfList().length'), 1);
  assert.equal(h.log.pdf.length, 0, 'PDF waits for the answer');
  shell.calls[0].res(false); await settle();
  assert.match(h.toast(), /F&F not saved yet, so the PDF was not opened/);
  assert.equal(h.log.pdf.length, 0, 'M1: no PDF after a failed save');
  await h.run('fnfGenerate()'); await tick();
  assert.equal(h.run('fnfList().length'), 1, 'retry does not issue a second F&F');
  assert.equal(h.log.pdf.length, 0);
  shell.calls[1].res(true); await settle();
  assert.equal(h.log.pdf.length, 1, 'PDF opens only after true');
  assert.equal(h.log.pdf[0], h.run('fnfList()[0].id'), 'the same record');
});

test('explicit: timeout (hook) on Create voucher: failure, form kept, unlocked, late true ignored; retry with the same form makes no second voucher', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40 });
  advForm(h); h.run('createAdvance()');
  await sleep(90);
  assert.equal(h.toast(), FAIL);
  assert.equal(h.el('advAmt').value, '1000', 'form kept');
  assert.ok(h.unlocked());
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), FAIL);
  h.run('createAdvance()');
  assert.equal(h.run('state.advances.length'), 1, 'no second voucher');
  shell.calls[1].res(true); await settle();
  assert.match(h.toast(), /Voucher .* created/);
  assert.equal(h.el('advAmt').value, '', 'form reset after success');
  advForm(h, 1200); h.run('createAdvance()');
  assert.equal(h.run('state.advances.length'), 2, 'a new voucher after success is a real new voucher');
});

test('explicit (M2): lock save fails -> the real Lock button is enabled as "Save lock again"; tapping it re-saves without a PIN; Unlock still needs the PIN', async () => {
  const shell = makeShell(); const h = load({ shell, extraCtl: ['apBtnLock', 'apBtnUnlock'] });
  h.el('apApproved').value = 'Owner'; h.el('apBtnLock').textContent = '🔒 Lock Pay-run';
  h.run('renderApproval()');
  assert.equal(h.el('apBtnLock').disabled, false);
  assert.ok(h.tap('apBtnLock', 'lockRun()')); await tick(); await tick();
  assert.equal(h.el('apBtnLock').disabled, true, 'locked while the save waits');
  assert.equal(h.el('apBtnUnlock').disabled, true, 'locked while the save waits');
  shell.calls[0].res(false); await settle();
  assert.match(h.toast(), /Lock not saved yet.*Save lock again/);
  assert.equal(h.el('apBtnLock').disabled, false, 'retry reachable through the real button');
  assert.equal(h.el('apBtnLock').textContent, '💾 Save lock again');
  assert.equal(h.el('apBtnUnlock').disabled, false);
  assert.ok(h.tap('apBtnLock', 'lockRun()')); await tick();
  assert.notEqual(h.toast(), 'Already locked.');
  assert.equal(shell.calls.length, 2);
  assert.equal(h.log.reauth, 1, 'no second PIN for a save retry');
  shell.calls[1].res(true); await settle();
  assert.match(h.toast(), /Pay-run LOCKED/);
  assert.equal(h.el('apBtnLock').disabled, true, 'back to normal after the save: locked run, Lock disabled');
  assert.equal(h.el('apBtnLock').textContent, '🔒 Lock Pay-run', 'label restored');
  assert.equal(h.run('runStatus(curKey())'), 'locked');
  /* Unlock is still PIN-protected */
  const before = h.log.reauth;
  await h.run('unlockRun()'); await tick();
  assert.equal(h.log.reauth, before + 1, 'Unlock asks the PIN');
});

test('M2: the retry button cannot be used on a run that was never locked by a PIN in this session', () => {
  const shell = makeShell(); const h = load({ shell, extraCtl: ['apBtnLock'] });
  h.run('state.runs[curKey()]={status:"locked",approvedBy:"Owner",snapshot:{},advRecovered:{}};renderApproval()');
  assert.equal(h.el('apBtnLock').disabled, true);
  h.run('lockRun()');
  assert.equal(h.toast(), 'Already locked.');
  assert.equal(shell.calls.length, 0);
});

test('L1: pagehide / visibilitychange to hidden write pending typing at once (timer cancelled); nothing pending = no write', async () => {
  for (const ev of ['pagehide', 'visibilitychange']) {
    const shell = makeShell(); const h = load({ shell });
    const fire = () => (ev === 'pagehide' ? h.winL.pagehide : h.docL.visibilitychange).forEach(f => f({}));
    fire();
    assert.equal(h.writes.length, 0, ev + ': nothing pending, nothing written');
    typeGross(h, 25000);
    assert.equal(h.stored(), null);
    if (ev === 'visibilitychange') { fire(); assert.equal(h.stored(), null, 'still visible: no write'); h.document.visibilityState = 'hidden'; }
    fire();
    assert.equal(h.stored().rows[0].gross, 25000, ev + ': written at once');
    const n = h.writes.length;
    await sleep(520);
    assert.equal(h.writes.length, n, ev + ': the cancelled timer does not write again');
    shell.calls[0].res(true); await settle();
    assert.equal(h.chip(), 'Saved');
  }
  const ro = load({ shell: makeShell(), readOnly: true });
  typeGross(ro, 25000); ro.winL.pagehide.forEach(f => f({}));
  assert.equal(ro.writes.length, 0, 'read-only view never writes on leave');
});

test('L3: the attendance-import window closes only after true; on a failure it stays open and Apply retries', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.ls.setItem('saagar_payroll_attendance_feed', JSON.stringify({ '2026-11': { Asha: { present: 20, leave: 2, half: 1 } } }));
  let closed = 0; h.run('closeAttImport=function(){__closed()}'); h.ctx.__closed = () => { closed++; };
  h.document.querySelectorAll = sel => (sel === '#att-import-body .attimp-sel:checked' ? [{ dataset: { i: '0' } }] : (sel === 'button, select, textarea, input' ? h.controls() : []));
  h.run('applyAttImportSel()');
  assert.equal(closed, 0, 'open while waiting');
  shell.calls[0].res(false); await settle();
  assert.equal(closed, 0, 'stays open after a failure');
  assert.equal(h.toast(), FAIL);
  h.run('applyAttImportSel()');
  shell.calls[1].res(true); await settle();
  assert.equal(closed, 1);
  assert.match(h.toast(), /Imported attendance for 1/);
});

test('stRelock in renderActiveTab: a control drawn during an explicit wait is locked, and freed after the answer', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run('addEmployee()');
  assert.ok(h.locked());
  h.el('gm-gross-0').disabled = false;                   // stands in for a control drawn fresh by a redraw
  h.run('renderActiveTab()');
  assert.equal(h.el('gm-gross-0').disabled, true);
  shell.calls[0].res(true); await settle();
  assert.equal(h.el('gm-gross-0').disabled, false);
  assert.ok(h.unlocked());
});

test('L5: the failure chip has a warning look; it is cleared when saving or saved', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run('saveState(true)'); shell.calls[0].res(false); await settle();
  assert.equal(h.el('save-status').style.color, 'var(--red)');
  assert.equal(h.el('save-status').style.background, 'var(--red-bg)');
  h.run('saveState(true)');
  assert.equal(h.el('save-status').style.color, '');
  shell.calls[1].res(true); await settle();
  assert.equal(h.el('save-status').style.color, '');
});

/* ================= double tap / busy gate ================= */
test('double tap: second Create voucher / Save / Add employee while waiting does nothing but "Please wait"', async () => {
  const shell = makeShell(); const h = load({ shell });
  advForm(h); h.run('createAdvance()'); h.run('createAdvance()');
  assert.equal(h.run('state.advances.length'), 1);
  assert.equal(h.toast(), WAIT);
  h.run('saveState(true)'); h.run('addEmployee()'); h.run('saveSettings()');
  assert.equal(h.run('state.rows.length'), 1);
  assert.equal(shell.calls.length, 1, 'no second flush');
  typeGross(h, 99999);
  assert.equal(h.run('state.rows[0].gross'), 20000, 'typing handler gated while an explicit save waits');
  shell.calls[0].res(true); await settle();
  assert.match(h.toast(), /Voucher .* created/);
  h.run('addEmployee()');
  assert.equal(h.run('state.rows.length'), 2);
});

/* ================= write failures / read-only / no store ================= */
test('a throwing write: explicit action shows the failure text and asks for no flush; typing shows the old message and the chip failure', async () => {
  const shell = makeShell(); const h = load({ shell });
  settingsForm(h); h.ls.failWrites = true;
  h.run('saveSettings()');
  assert.equal(h.toast(), FAIL); assert.equal(shell.calls.length, 0); assert.ok(h.unlocked());
  typeGross(h, 25000); await sleep(520);
  assert.match(h.toast(), /Could not save/); assert.equal(h.chip(), FAIL); assert.equal(shell.calls.length, 0);
});

test('read-only past view: explicit Save claims nothing and asks for no flush; typing is not saved', async () => {
  const shell = makeShell(); const h = load({ shell, readOnly: true });
  h.run('saveState(true)');
  assert.match(h.toast(), /PAST date/);
  assert.notEqual(h.chip(), 'Saved ✓'); assert.notEqual(h.chip(), 'Saving…');
  assert.equal(shell.calls.length, 0);
});

test('no parent store and no file store: explicit messages in the same tick, nothing locked', async () => {
  for (const shell of [null, makeShell({ hasFS: false })]) {
    const h = load({ shell });
    settingsForm(h); h.run('saveSettings()');
    assert.match(h.toast(), /Settings saved/);
    advForm(h); h.run('createAdvance()');
    assert.match(h.toast(), /Voucher .* created/);
    assert.equal(h.el('advAmt').value, '');
    assert.ok(h.unlocked());
  }
});

/* ================= source checks ================= */
test('helper text identical to the pilot pages; the payroll saving layer is ES5; no queueSave left on explicit actions', () => {
  const grab = s => { const a = s.indexOf('/* DURABILITY (Fix 2)'); const m = '  return true;\n}\n'; const b = s.indexOf(m, s.indexOf('function stSaved')) + m.length; return s.slice(a, b); };
  const g = grab(fs.readFileSync(path.join(root, 'www/modules/grooming/index.html'), 'utf8'));
  assert.ok(g.length > 2500);
  assert.equal(grab(html), g);
  const a = html.indexOf('/* PAYROLL SAVING STATUS (Fix 2)'), b = html.indexOf('function saveState(show){');
  assert.ok(a > 0 && b > a);
  assert.doesNotMatch(html.slice(a, b), /=>|\blet\b|\bconst\b|`|innerHTML/);
  const qs = [...html.matchAll(/queueSave\(\)/g)].length;
  assert.equal(qs, 5, 'queueSave stays only on the four typing handlers (and its definition)');
  for (const fn of ['createAdvance', 'lockRun', 'saveSettings', 'applyAttFeedRows', 'closeMonth', 'resetAll', 'addEmployee', 'delRow', 'delAdvance', 'setRunStatus', 'unlockRun', 'fnfGenerate', 'importJSON', 'resetSettingsDefaults', 'addGMEmployee', 'addMasterEmployee', 'dupLastRow']) {
    const i = html.indexOf('function ' + fn + '(');
    assert.match(html.slice(i, i + 200), /\{(\s*\/\*[^*]*\*\/)?\s*if\s*\(\s*stBusy\(\)/, fn + ' starts with the busy gate');
  }
});
