import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

/* Fix 2 rollout, CRO Audit: "Audit saved", "Audit updated", "Targets saved!" and "Deleted" only after the shell store's flush() answered true.
   Harness (pilot style): the page's real main inline script runs in a vm. The fake DOM PARSES the HTML the page writes into
   #hist-list and #m-body, so every redraw really replaces those buttons (old ones become detached). A "tap" on a disabled or
   detached control does nothing. */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAIL = 'Not saved yet. Keep the app open and try again.';
const FAIL_CHG = 'Change not saved yet. Keep the app open.';
const WAIT = 'Please wait, saving…';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { await tick(); await tick(); };
const pageHtml = name => fs.readFileSync(path.join(root, 'www/modules', name, 'index.html'), 'utf8');
const HTML = pageHtml('cro_audit');
function mainScript() {
  for (const m of HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)) if (m[1].includes('const DEF =')) return m[1];
  throw new Error('main script not found');
}
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

function classList() {
  const s = new Set();
  return { add: c => s.add(c), remove: c => s.delete(c), toggle: (c, on) => { if (on === undefined ? !s.has(c) : on) s.add(c); else s.delete(c); }, contains: c => s.has(c) };
}
function el(id, extra = {}) {
  return {
    id, value: '', textContent: '', style: {}, dataset: {}, className: '', checked: false, disabled: false, readOnly: false, type: 'text', attrs: {},
    innerHTML: '', classList: classList(),
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, hasAttribute(k) { return k in this.attrs; },
    appendChild(c) { return c; }, insertBefore(c) { return c; }, remove() {}, scrollIntoView() {}, focus() {}, addEventListener() {}, removeEventListener() {},
    querySelector() { return el('q'); }, querySelectorAll() { return []; }, closest() { return null; }, getBoundingClientRect() { return {}; },
    ...extra
  };
}
function parseButtons(html) {
  const out = [];
  for (const m of String(html).matchAll(/<button\b([^>]*)>/g)) {
    const a = m[1];
    const act = (/data-action="([^"]*)"/.exec(a) || [])[1] || '';
    const args = (/data-saagar-args="([^"]*)"/.exec(a) || [])[1];
    out.push({ tag: 'button', type: 'button', id: '', action: act, args: args ? JSON.parse(decodeURIComponent(args)) : [], cls: (/class="([^"]*)"/.exec(a) || [])[1] || '', disabled: false, attached: true, style: {} });
  }
  return out;
}
function container(id) {
  const c = el(id);
  let html = '', parsed = null;
  Object.defineProperty(c, 'innerHTML', {
    get() { return html; },
    set(v) { if (parsed) parsed.forEach(b => { b.attached = false; }); parsed = null; html = String(v); }
  });
  c.controls = () => { if (!parsed) parsed = parseButtons(html); return parsed; };
  return c;
}
function makeStorage(seed = {}) {
  const m = new Map(Object.entries(seed).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    failWrites: false, m,
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { if (this.failWrites) throw new Error('quota'); m.set(String(k), String(v)); },
    removeItem(k) { if (this.failWrites) throw new Error('quota'); m.delete(k); },
    key(i) { return [...m.keys()][i] ?? null; },
    get length() { return m.size; }
  };
}
function makeShell({ hasFS = true } = {}) {
  const calls = [];
  return { calls, store: { flush() { const d = {}; d.promise = new Promise((res, rej) => { d.res = res; d.rej = rej; }); calls.push(d); return d.promise; }, _status() { return { hasFS }; } } };
}

const HANDLERS = { 'submit-audit': 'croSubmitAudit()', 'save-targets': 'croSaveTargets()', 'delete-audit-record': a => `croDeleteAudit(${JSON.stringify(a[0])})`,
  'edit-audit-record': a => `loadAuditForEdit(${JSON.stringify(a[0])})`, 'print-audit-record': a => `printAudit(${JSON.stringify(a[0])})` };

function load({ shell = null, timeoutMs = 0, storage = {}, asOf } = {}) {
  const ls = makeStorage(storage);
  const els = new Map();
  const containers = ['hist-list', 'm-body'];
  const get = id => { if (!els.has(id)) els.set(id, containers.includes(id) ? container(id) : el(id)); return els.get(id); };
  const submitBtn = { tag: 'button', type: 'button', id: '', action: 'submit-audit', args: [], disabled: false, attached: true, style: {} };
  const targetsBtn = { tag: 'button', type: 'button', id: '', action: 'save-targets', args: [], disabled: false, attached: true, style: {} };
  const home = { tag: 'button', type: 'button', id: 'st-v5-home-fab', disabled: false, attached: true, style: {} };
  get('submit-dk').querySelector = sel => (sel === '.sbtn' ? submitBtn : el('q'));
  const inputs = ['f-cro', 'f-sm', 'f-date', 's-surveys'].map(get);
  const rendered = () => containers.flatMap(c => get(c).controls());
  const confirms = [];
  const document = {
    readyState: 'complete', body: el('body'), documentElement: el('html'), head: el('head'),
    getElementById: get, createElement: () => el('new'), addEventListener() {}, removeEventListener() {}, getElementsByClassName: () => [],
    querySelector(sel) { return sel.includes('croSaveTargets') ? targetsBtn : el('q'); },
    querySelectorAll(sel) {
      if (sel === 'button, select, textarea, input') return [submitBtn, targetsBtn, home, ...inputs, ...rendered()];
      if (sel === '#hist-list .hi-del') return get('hist-list').controls().filter(b => b.cls.includes('hi-del'));
      return [];
    }
  };
  const listeners = {};
  const win = {
    localStorage: ls, document, console: { log() {}, warn() {}, error() {} },
    setTimeout, clearTimeout, Date, JSON, Math, Number, String, Array, Object, Promise, isFinite, parseInt, parseFloat,
    confirm: q => { confirms.push(q); return true; }, alert() {}, requestAnimationFrame: f => setTimeout(f, 0),
    SaagarRenderedComponents: { createPolicy: p => p, connect() {}, observe() {}, encodeArgs: a => encodeURIComponent(JSON.stringify(a)) },
    SaagarModuleBridge: {}, SaagarModuleRuntime: { targetOrigin: '*', accepts: () => true, run() {} }, SaagarUiFoundation: { configure() {} },
    CroAuditRenderedPolicy: {}, MutationObserver: class { observe() {} disconnect() {} }, navigator: { userAgent: 'node' },
    addEventListener(t, fn) { listeners[t] = fn; }, removeEventListener() {}, scrollTo() {}, getComputedStyle: () => ({})
  };
  win.window = win; win.self = win;
  win.parent = shell ? { SaagarStore: shell.store, postMessage() {} } : win;
  if (timeoutMs) win.__ST_FLUSH_TIMEOUT_MS = timeoutMs;
  if (asOf) win.__stAsOf = asOf;
  const ctx = vm.createContext(win);
  vm.runInContext(mainScript(), ctx, { filename: 'cro_audit.inline.js' });
  const toasts = [];
  ctx.showToast = m => { toasts.push(String(m)); };
  const run = code => vm.runInContext(code, ctx);
  const h = { ctx, ls, get, run, toasts, confirms, listeners, submitBtn, targetsBtn, home, inputs, rendered };
  h.toast = () => toasts[toasts.length - 1];
  h.all = () => [submitBtn, targetsBtn, ...inputs, ...rendered()];
  h.tap = b => { if (!b || b.disabled || !b.attached) return false; const hd = HANDLERS[b.action]; run(typeof hd === 'function' ? hd(b.args) : hd); return true; };
  h.audits = () => JSON.parse(ls.getItem('cro_audits_v3') || '[]');
  h.settings = () => JSON.parse(ls.getItem('cro_s_v3') || '{}');
  h.modalOpen = () => get('mo').classList.contains('show');
  h.dels = () => get('hist-list').controls().filter(b => b.action === 'delete-audit-record');
  h.fill = (cro = 'Ravi') => {
    run("initTData(); TASKS.forEach(function(t){ if(t.type==='qual') tData[t.id]={pts:7,remarks:''}; })");
    get('f-cro').value = cro; get('f-sm').value = 'Meena'; get('f-date').value = ymd(new Date()); get('f-store').value = 'Titan World, Latur';
  };
  h.locked = () => h.all().every(e => e.disabled);
  h.free = () => h.all().every(e => !e.disabled) && !home.disabled;
  return h;
}
const audit = (id, cro, date = ymd(new Date())) => ({ id, date, store: 'Titan World, Latur', cro, sm: 'Meena', total: 50, grade: 'Below Exp.', tasks: {}, submittedAt: '2026-11-04T10:00:00.000Z' });

/* ================= submit audit ================= */
test('submit: record written and list redrawn at once; message, result modal and form reset only after flush true; locked while waiting', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.fill(); h.run('croSubmitAudit()');
  assert.equal(h.audits().length, 1);
  assert.match(h.get('hist-list').innerHTML, /Ravi/, 'history list redrawn at once');
  assert.ok(!h.toasts.includes('Audit saved successfully!'));
  assert.equal(h.modalOpen(), false, 'no result modal (print / edit) before the save answers');
  assert.equal(h.get('f-cro').value, 'Ravi', 'form kept while waiting');
  assert.ok(h.locked(), 'every control locked while waiting');
  assert.equal(h.home.disabled, false, 'Home button never locked');
  assert.equal(shell.calls.length, 1);
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Audit saved successfully!');
  assert.equal(h.modalOpen(), true);
  assert.equal(h.get('f-cro').value, '', 'form reset after the save answered');
  assert.ok(h.free(), 'unlocked after the answer');
});

for (const [label, settleFn] of [['false', c => c.res(false)], ['reject', c => c.rej(new Error('blocked'))]]) {
  test(`submit: flush ${label}: failure text, no success, no modal, form kept; retry replaces the same record without a question`, async () => {
    const shell = makeShell(); const h = load({ shell });
    h.fill(); h.run('croSubmitAudit()'); settleFn(shell.calls[0]); await settle();
    assert.equal(h.toast(), FAIL);
    assert.ok(!h.toasts.includes('Audit saved successfully!'));
    assert.equal(h.modalOpen(), false);
    assert.equal(h.get('f-cro').value, 'Ravi');
    assert.ok(h.free());
    const id = h.audits()[0].id;
    h.run('croSubmitAudit()');
    assert.equal(h.confirms.length, 0, 'no "replace?" question for its own unsaved record');
    assert.equal(h.audits().length, 1, 'no duplicate');
    assert.equal(h.audits()[0].id, id, 'same id');
    assert.equal(h.audits()[0].editedAt, undefined, 'a retried new audit is not marked edited');
    shell.calls[1].res(true); await settle();
    assert.equal(h.toast(), 'Audit saved successfully!');
    assert.equal(h.modalOpen(), true);
    assert.equal(h.get('f-cro').value, '');
  });
}

test('submit: timeout (hook) shows the failure, keeps the form, unlocks; a late true is ignored', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40 });
  h.fill(); h.run('croSubmitAudit()'); await sleep(100);
  assert.equal(h.toast(), FAIL);
  assert.ok(h.free());
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), FAIL);
  assert.equal(h.modalOpen(), false);
  assert.equal(h.get('f-cro').value, 'Ravi');
});

test('submit: double tap gives one record and one flush; the locked button does nothing and a forced call shows "Please wait"', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.fill();
  assert.ok(h.tap(h.submitBtn));
  assert.equal(h.tap(h.submitBtn), false, 'button disabled while waiting');
  h.run('croSubmitAudit()'); assert.equal(h.toast(), WAIT);
  h.run('submitAudit()'); assert.equal(h.toast(), WAIT);
  assert.equal(h.audits().length, 1);
  assert.equal(shell.calls.length, 1);
  shell.calls[0].res(true); await settle();
  assert.equal(h.audits().length, 1);
  assert.equal(h.toast(), 'Audit saved successfully!');
});

test('submit: a throwing write shows the failure, asks for no flush and keeps the form', () => {
  const shell = makeShell(); const h = load({ shell });
  h.fill(); h.ls.failWrites = true; h.run('croSubmitAudit()');
  assert.equal(h.toast(), FAIL);
  assert.equal(shell.calls.length, 0);
  assert.equal(h.get('f-cro').value, 'Ravi');
  assert.ok(h.free());
});

test('submit edit: "Audit updated" only after true; on failure the edit stays open and a retry updates the same record', async () => {
  const shell = makeShell(); const h = load({ shell, storage: { cro_audits_v3: [audit('a1', 'Ravi')] } });
  h.run("initTData(); loadAuditForEdit('a1')");
  h.run("TASKS.forEach(function(t){ if(t.type==='qual') tData[t.id]={pts:10,remarks:''}; })");
  h.run('croSubmitAudit()');
  assert.ok(!h.toasts.includes('Audit updated'));
  shell.calls[0].res(false); await settle();
  assert.equal(h.toast(), FAIL);
  assert.equal(h.run('editingId'), 'a1');
  h.run('croSubmitAudit()');
  assert.equal(h.audits().length, 1);
  assert.equal(h.audits()[0].id, 'a1');
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Audit updated');
  assert.equal(h.run('editingId'), null);
});

test('submit after a failure with a DIFFERENT CRO never overwrites the unsaved record of the first CRO', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.fill('Ravi'); h.run('croSubmitAudit()'); shell.calls[0].res(false); await settle();
  h.get('f-cro').value = 'Sunil'; h.run('croSubmitAudit()');
  assert.deepEqual(h.audits().map(a => a.cro).sort(), ['Ravi', 'Sunil']);
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Audit saved successfully!');
});

test('submit on a past view writes nothing and shows no saved message', () => {
  const shell = makeShell(); const h = load({ shell, asOf: '2020-01-01' });
  h.fill(); h.get('f-date').value = '2020-01-01'; h.run('croSubmitAudit()');
  assert.equal(h.audits().length, 0);
  assert.equal(shell.calls.length, 0);
  assert.ok(!h.toasts.some(t => /saved|updated/i.test(t)));
});

/* ================= targets ================= */
test('targets: written at once; "Targets saved!" only after true; false/reject/timeout show the failure', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40 });
  h.get('s-surveys').value = '90';
  assert.ok(h.tap(h.targetsBtn));
  assert.equal(h.settings().surveys, 90);
  assert.ok(!h.toasts.includes('Targets saved!'));
  assert.ok(h.locked());
  assert.equal(h.tap(h.targetsBtn), false);
  h.run('croSaveTargets()'); assert.equal(h.toast(), WAIT);
  assert.equal(shell.calls.length, 1);
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Targets saved!');
  assert.ok(h.free());
  h.run('croSaveTargets()'); shell.calls[1].res(false); await settle();
  assert.equal(h.toast(), FAIL);
  h.run('croSaveTargets()'); shell.calls[2].rej(new Error('blocked')); await settle();
  assert.equal(h.toast(), FAIL);
  h.run('croSaveTargets()'); await sleep(100);
  assert.equal(h.toast(), FAIL);
  shell.calls[3].res(true); await settle();
  assert.equal(h.toast(), FAIL, 'late true ignored');
  assert.ok(h.free());
});

test('targets: a throwing write shows the failure and asks for no flush', () => {
  const shell = makeShell(); const h = load({ shell });
  h.get('s-surveys').value = '90'; h.ls.failWrites = true; h.run('croSaveTargets()');
  assert.equal(h.toast(), FAIL);
  assert.equal(shell.calls.length, 0);
  assert.ok(!h.toasts.includes('Targets saved!'));
});

/* ================= delete ================= */
test('delete: list redrawn at once; "Deleted" only after true; rows drawn during the wait are locked; second delete refused', async () => {
  const shell = makeShell(); const h = load({ shell, storage: { cro_audits_v3: [audit('a1', 'Ravi'), audit('a2', 'Sunil')] } });
  h.run('renderHistory()');
  const x1 = h.dels().find(b => b.args[0] === 'a1');
  assert.ok(h.tap(x1));
  assert.deepEqual(h.audits().map(a => a.id), ['a2']);
  assert.equal(x1.attached, false, 'old row replaced by the redraw');
  assert.doesNotMatch(h.get('hist-list').innerHTML, /Ravi/);
  assert.ok(!h.toasts.includes('Deleted'));
  const x2 = h.dels().find(b => b.args[0] === 'a2');
  assert.equal(x2.disabled, true);
  assert.equal(h.tap(x2), false);
  h.run("croDeleteAudit('a2')"); assert.equal(h.toast(), WAIT);
  h.run('renderHistory()');
  assert.ok(h.dels().every(b => b.disabled), 'a redraw during the wait stays locked');
  assert.equal(h.audits().length, 1);
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Deleted');
  assert.ok(h.dels().every(b => !b.disabled));
});

for (const [label, settleFn] of [['false', c => c.res(false)], ['reject', c => c.rej(new Error('blocked'))]]) {
  test(`delete: flush ${label}: change-failure text, no "Deleted"`, async () => {
    const shell = makeShell(); const h = load({ shell, storage: { cro_audits_v3: [audit('a1', 'Ravi')] } });
    h.run("croDeleteAudit('a1')"); settleFn(shell.calls[0]); await settle();
    assert.equal(h.toast(), FAIL_CHG);
    assert.ok(!h.toasts.includes('Deleted'));
    assert.ok(h.free());
  });
}

test('delete: timeout shows the change-failure text; a throwing write keeps the record and asks for no flush', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40, storage: { cro_audits_v3: [audit('a1', 'Ravi'), audit('a2', 'Sunil')] } });
  h.run("croDeleteAudit('a1')"); await sleep(100);
  assert.equal(h.toast(), FAIL_CHG);
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), FAIL_CHG);
  h.ls.failWrites = true; h.run("croDeleteAudit('a2')");
  assert.equal(h.toast(), FAIL_CHG);
  assert.equal(shell.calls.length, 1);
  assert.deepEqual(h.audits().map(a => a.id), ['a2']);
});

/* ================= other entries during a wait ================= */
test('during a wait: tabs, rating chips, "Edit audit" and the modal buttons do nothing but say "Please wait"', async () => {
  const shell = makeShell(); const h = load({ shell, storage: { cro_audits_v3: [audit('a9', 'Old')] } });
  h.fill(); h.run('croSubmitAudit()');
  const before = JSON.stringify(h.run('tData'));
  h.toasts.length = 0;
  h.run("go('history')"); h.run("setQual('t1',0)"); h.run("loadAuditForEdit('a9')");
  assert.deepEqual(h.toasts, [WAIT, WAIT, WAIT]);
  assert.equal(JSON.stringify(h.run('tData')), before);
  assert.equal(h.run('editingId'), null);
  h.run('showModal(getAudits()[1])');
  assert.ok(h.get('m-body').controls().every(b => b.disabled), 'modal buttons drawn during the wait are locked');
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Audit saved successfully!');
});

test('a shell day change during a wait is applied after the answer (past view wins over the form reset)', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.fill(); h.run('croSubmitAudit()');
  h.listeners['st-date']({ detail: '2020-01-01' });
  assert.notEqual(h.run('window.__stAsOf'), '2020-01-01', 'not applied while waiting');
  shell.calls[0].res(true); await settle();
  assert.equal(h.run('window.__stAsOf'), '2020-01-01');
  assert.equal(h.run('stIsPast()'), true);
  assert.equal(h.submitBtn.disabled, true, 'submit disabled on the past view after the unlock');
  assert.equal(h.get('f-date').value, '2020-01-01');
});

test('no parent store, and no file store -> messages and reset in the same tick, nothing locked', () => {
  for (const shell of [null, makeShell({ hasFS: false })]) {
    const h = load({ shell });
    h.fill(); h.run('croSubmitAudit()');
    assert.equal(h.toast(), 'Audit saved successfully!');
    assert.equal(h.get('f-cro').value, '');
    assert.equal(h.modalOpen(), true);
    h.run('croSaveTargets()'); assert.equal(h.toast(), 'Targets saved!');
    h.run(`croDeleteAudit(${JSON.stringify(h.audits()[0].id)})`); assert.equal(h.toast(), 'Deleted');
    assert.ok(h.free());
    if (shell) assert.equal(shell.calls.length, 0);
  }
});

/* ================= round 2: failure-path state ================= */
const TODAY = ymd(new Date());
const tagged = h => /Not saved yet/.test(h.get('hist-list').innerHTML);

test('R2: a day change AFTER a failed save keeps the form and its date; it is applied once the retry saves', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.fill(); h.run('croSubmitAudit()'); shell.calls[0].res(false); await settle();
  h.listeners['st-date']({ detail: '2020-01-01' });
  assert.match(h.toast(), /not saved yet/i);
  assert.notEqual(h.run('window.__stAsOf'), '2020-01-01');
  assert.equal(h.get('f-cro').value, 'Ravi');
  assert.equal(h.get('f-date').value, TODAY);
  assert.equal(h.submitBtn.disabled, false, 'the user can still retry');
  h.run('croSubmitAudit()');
  assert.equal(h.audits().length, 1);
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Audit saved successfully!');
  assert.equal(h.run('window.__stAsOf'), '2020-01-01', 'applied after the good save');
  assert.equal(h.run('stIsPast()'), true);
  assert.equal(h.audits().length, 1);
});

test('R2: a day change DURING a wait that then fails is not applied; the form and date are kept', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.fill(); h.run('croSubmitAudit()');
  h.listeners['st-date']({ detail: '2020-01-01' });
  shell.calls[0].res(false); await settle();
  assert.equal(h.toast(), FAIL);
  assert.notEqual(h.run('window.__stAsOf'), '2020-01-01');
  assert.equal(h.get('f-cro').value, 'Ravi');
  assert.equal(h.get('f-date').value, TODAY);
  assert.equal(h.run('stIsPast()'), false);
  h.run('croSubmitAudit()'); assert.equal(h.audits().length, 1);
  shell.calls[1].res(true); await settle();
  assert.equal(h.run('window.__stAsOf'), '2020-01-01');
});

test('R2: History tags an unsaved audit "Not saved yet"; the tag goes after a good save (also of another kind)', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.fill(); h.run('croSubmitAudit()');
  shell.calls[0].res(false); await settle();
  assert.ok(tagged(h), 'tagged after the failure');
  h.run('croSaveTargets()'); shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Targets saved!');
  assert.ok(!tagged(h), 'that flush made it durable');
});

test('R2: delete of the unsaved audit during the failed state: record gone, tag gone, held day change applied, retry is a plain new audit', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.fill(); h.run('croSubmitAudit()'); shell.calls[0].res(false); await settle();
  h.listeners['st-date']({ detail: TODAY });   /* same day: applying it must not disturb anything visible */
  const x = h.dels()[0];
  assert.ok(h.tap(x));
  assert.equal(h.audits().length, 0);
  assert.ok(!tagged(h));
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Deleted');
  assert.equal(h.run('__croDateWait'), null, 'held day change applied after the delete');
  h.fill('Ravi'); h.run('croSubmitAudit()');
  assert.equal(h.confirms.length, 1, 'only the delete question; no replace question');
  assert.equal(h.audits().length, 1);
  shell.calls[2].res(true); await settle();
  assert.equal(h.toast(), 'Audit saved successfully!');
});

test('R2: delete during the failed state whose own save fails still clears the hold and shows the change text', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.fill(); h.run('croSubmitAudit()'); shell.calls[0].res(false); await settle();
  h.listeners['st-date']({ detail: '2020-01-01' });
  h.run(`croDeleteAudit(${JSON.stringify(h.audits()[0].id)})`);
  shell.calls[1].res(false); await settle();
  assert.equal(h.toast(), FAIL_CHG);
  assert.equal(h.audits().length, 0);
  assert.equal(h.run('window.__stAsOf'), '2020-01-01', 'nothing is held any more');
});

test('R2: failed edit, then the edited record is deleted, then Save: no "Audit updated", edit state dropped', async () => {
  const shell = makeShell(); const h = load({ shell, storage: { cro_audits_v3: [audit('a1', 'Ravi')] } });
  h.run("initTData(); loadAuditForEdit('a1')");
  h.run("TASKS.forEach(function(t){ if(t.type==='qual') tData[t.id]={pts:10,remarks:''}; })");
  h.run('croSubmitAudit()'); shell.calls[0].res(false); await settle();
  assert.equal(h.run('editingId'), 'a1');
  assert.ok(tagged(h));
  h.run("croDeleteAudit('a1')");
  assert.equal(h.run('editingId'), null);
  shell.calls[1].res(true); await settle();
  h.run('croSubmitAudit()');
  assert.equal(h.audits().length, 1);
  assert.notEqual(h.audits()[0].id, 'a1', 'not the deleted record recreated');
  shell.calls[2].res(true); await settle();
  assert.equal(h.toast(), 'Audit saved successfully!');
  assert.ok(!h.toasts.includes('Audit updated'));
});

test('R2: a failed replace (after the "replace?" question): retry asks no second question, keeps the original id, one record', async () => {
  const shell = makeShell(); const h = load({ shell, storage: { cro_audits_v3: [audit('a1', 'Ravi')] } });
  h.fill('Ravi'); h.run('croSubmitAudit()');
  assert.equal(h.confirms.length, 1);
  shell.calls[0].res(false); await settle();
  assert.equal(h.toast(), FAIL);
  assert.ok(tagged(h));
  h.run('croSubmitAudit()');
  assert.equal(h.confirms.length, 1, 'no second question');
  assert.equal(h.audits().length, 1);
  assert.equal(h.audits()[0].id, 'a1');
  assert.ok(h.audits()[0].editedAt);
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Audit saved successfully!');
  assert.ok(!tagged(h));
});

/* ================= source checks ================= */
test('every write entry starts with the busy check; every page write goes through stWrite', () => {
  for (const fn of ['croSaveTargets', 'croSubmitAudit', 'saveSettings', 'submitAudit', 'delAudit', 'croDeleteAudit', 'loadAuditForEdit', 'go', 'setQual']) {
    const i = HTML.indexOf(`function ${fn}(`);
    assert.ok(i >= 0, fn);
    const body = HTML.slice(HTML.indexOf('{', i) + 1, HTML.indexOf('{', i) + 80).trimStart();
    assert.ok(body.startsWith('if (stBusy()) return;'), fn);
  }
  const sets = [...mainScript().matchAll(/localStorage\.setItem\(/g)].length;
  const wrapped = [...mainScript().matchAll(/stWrite\(function ?\(\) ?\{ ?localStorage\.setItem\(/g)].length;
  assert.equal(sets, 3);
  assert.equal(wrapped, 3);
  assert.doesNotMatch(mainScript(), /localStorage\.removeItem|localStorage\.clear/);
});

test('the helper text is identical to the pilot (grooming) and ES5', () => {
  const grab = html => { const a = html.indexOf('/* DURABILITY (Fix 2)'); const m = '  return true;\n}\n'; const b = html.indexOf(m, html.indexOf('function stSaved')) + m.length; return html.slice(a, b); };
  const c = grab(HTML), g = grab(pageHtml('grooming'));
  assert.ok(c.length > 2500);
  assert.equal(c, g);
  assert.doesNotMatch(c, /=>|\blet\b|\bconst\b|`|innerHTML/);
  const own = HTML.slice(HTML.indexOf('/* Fix 2 (CRO Audit): page parts'), HTML.indexOf('/* ──', HTML.indexOf('/* Fix 2 (CRO Audit): page parts')));
  assert.ok(own.length > 200);
  assert.doesNotMatch(own, /=>|\blet\b|\bconst\b|`/);
});
