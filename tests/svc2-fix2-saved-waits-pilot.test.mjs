import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

/* Fix 2 pilot (grooming + planning): "Saved" only after the shell store's flush() answered true.
   Harness: the page's real inline script runs in a vm. The fake DOM PARSES the HTML the page writes into its list containers,
   so every redraw really replaces the buttons (old ones become detached, new ones are separate objects), as innerHTML does in a browser.
   A "tap" on a disabled or detached control does nothing. */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAIL = 'Not saved yet. Keep the app open and try again.';
const FAIL_CHG = 'Change not saved yet. Keep the app open.';
const WAIT = 'Please wait, saving…';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { await tick(); await tick(); };

function pageHtml(name) { return fs.readFileSync(path.join(root, 'www/modules', name, 'index.html'), 'utf8'); }
function script(name) { return [...pageHtml(name).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n;\n'); }

function stub(extra = {}) {
  return {
    value: '', checked: false, disabled: false, textContent: '', className: '', id: '', innerHTML: '', type: 'text',
    style: {}, dataset: {}, children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {}, getAttribute() { return null; }, addEventListener() {}, removeEventListener() {},
    appendChild(c) { return c; }, removeChild() {}, focus() {}, click() {}, scrollIntoView() {},
    querySelector() { return stub(); }, querySelectorAll() { return []; }, closest() { return null; },
    ...extra
  };
}
function parseControls(html) {
  const out = [];
  for (const m of String(html).matchAll(/<(button|input)\b([^>]*)>([^<]*)/g)) {
    const attrs = m[2];
    const oc = /onclick="([^"]*)"/.exec(attrs);
    const cls = /class="([^"]*)"/.exec(attrs);
    out.push({ tag: m[1], type: (/type="([^"]*)"/.exec(attrs) || [])[1] || 'text', id: (/\sid="([^"]*)"/.exec(attrs) || [])[1] || '',
      onclick: oc ? oc[1].replace(/&quot;/g, '"') : null, cls: cls ? cls[1] : '', label: m[3].trim(), disabled: /\sdisabled(\s|>|$)/.test(attrs), attached: true });
  }
  return out;
}
function makeContainer(id, onReset) {
  const c = stub({ id });
  let html = '', kids = [], parsed = null;
  const invalidate = () => { if (parsed) parsed.forEach(e => { e.attached = false; }); parsed = null; };
  Object.defineProperty(c, 'innerHTML', {
    get() { return html + kids.map(k => k.innerHTML).join(''); },
    set(v) { invalidate(); html = String(v); kids = []; if (onReset) onReset(); }
  });
  c.appendChild = k => { invalidate(); kids.push(k); return k; };
  c.controls = () => { if (!parsed) parsed = parseControls(c.innerHTML); return parsed; };
  return c;
}
function makeStorage() {
  const m = new Map();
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

function load(name, { shell = null, timeoutMs = 0 } = {}) {
  const src = script(name);
  const ls = makeStorage();
  const els = new Map();
  const listeners = {};
  const containers = name === 'planning' ? ['list'] : ['daily-cards', 'daily-pending'];
  const staticKeys = name === 'planning'
    ? [['save', 'saveFestival()'], ['clear', 'resetForm()']]
    : [['startbtn', 'startCL()'], ['change-cro', 'changeCRO()'], ['save', 'saveCRO()'], ['clear-day', 'clearDay()'], ['grm-float-save', 'saveCRO()']];
  const get = id => {
    if (!els.has(id)) {
      if (containers.includes(id)) els.set(id, makeContainer(id, id === 'list' ? () => { for (const k of [...els.keys()]) if (k.startsWith('ck_')) els.delete(k); } : null));
      else els.set(id, stub({ id }));
    }
    return els.get(id);
  };
  const staticCtl = staticKeys.map(([k, oc]) => (k === 'startbtn' ? Object.assign(get('startbtn'), { key: k, onclick: oc, attached: true }) : { tag: 'button', type: 'button', id: '', key: k, onclick: oc, disabled: false, attached: true }));
  /* text inputs the page also has: they are locked while a save waits */
  const inputs = name === 'planning' ? ['f_name', 'f_start'].map(i => get(i)) : ['cro-inp', 'day-picker'].map(i => get(i));
  const rendered = () => containers.flatMap(c => get(c).controls());
  const document = {
    readyState: 'complete', body: stub(), documentElement: stub(), head: stub(),
    getElementById: get, createElement: () => stub(), addEventListener() {},
    querySelector(sel) { if (!els.has(sel)) els.set(sel, stub()); return els.get(sel); },
    querySelectorAll(sel) { return sel === 'button, select, textarea, input' ? [...staticCtl, ...inputs, ...rendered()] : []; },
    title: ''
  };
  /* every new Date() is 5 ms later than the last, so two saves never share one checkedAt (the page matches records by name + checkedAt) */
  const __t0 = Date.now(); let __tick = 0;
  class TickDate extends Date { constructor(...a) { if (a.length) super(...a); else super(__t0 + (__tick += 5)); } static now() { return __t0 + (__tick += 5); } }
  const win = {
    localStorage: ls, document, setTimeout, clearTimeout, setInterval() { return 0; }, clearInterval() {},
    scrollTo() {}, addEventListener(t, fn) { listeners[t] = fn; }, removeEventListener() {}, confirm: () => true, alert() {}, prompt: () => '',
    navigator: {}, location: { href: 'https://localhost/', search: '', hash: '' }, history: { replaceState() {} },
    Promise, Date: TickDate, JSON, Math, console: { log() {}, warn() {}, error() {} }, requestAnimationFrame(cb) { return setTimeout(cb, 0); }
  };
  win.window = win; win.self = win; win.top = win;
  win.parent = shell ? { SaagarStore: shell.store } : win;
  if (timeoutMs) win.__ST_FLUSH_TIMEOUT_MS = timeoutMs;
  const ctx = vm.createContext(win);
  vm.runInContext('var localStorage = window.localStorage;', ctx);
  vm.runInContext(src, ctx, { filename: name + '.html' });
  const run = code => vm.runInContext(code, ctx);
  const h = { ctx, win, ls, get, run, staticCtl, inputs, rendered, listeners, toast: () => get('toast').textContent };
  h.st = key => staticCtl.find(c => c.key === key);
  h.all = () => [...staticCtl, ...inputs, ...rendered()];
  h.tap = el => { if (!el || el.disabled || !el.attached) return false; run(el.onclick); return true; };
  return h;
}

/* ---------- planning helpers ---------- */
const PKEY = 'saagar_festival_calendar_v1';
const fests = h => JSON.parse(h.ls.getItem(PKEY) || '{"festivals":[]}').festivals;
function fill(h, name = 'Diwali') {
  h.get('f_name').value = name; h.get('f_start').value = '2026-11-01'; h.get('f_end').value = '2026-11-10';
  h.get('f_tt').value = '1000'; h.get('f_th').value = '500'; h.get('f_note').value = 'n'; h.get('f_black').checked = false; h.get('f_id').value = '';
}
const ctl = (h, pred) => h.rendered().find(pred);

/* ---------- grooming helpers ---------- */
function groom(opts) {
  const h = load('grooming', opts);
  h.ticks = [true, true, false];
  const items = [0, 1, 2].map(i => ({ textContent: 'Item ' + i, getAttribute() { return null; },
    querySelector(sel) { return sel === '.clcb' ? { classList: { contains: () => h.ticks[i] } } : stub({ textContent: 'Item ' + i }); } }));
  h.get('cl-m').querySelectorAll = () => items;
  h.get('cl-nm').textContent = 'Asha';
  h.get('cro-inp').value = 'Asha';
  h.run("curGender='m'");
  h.day = h.run('todayKey()');
  h.get('day-picker').value = h.day;
  return h;
}
const recs = h => JSON.parse(h.ls.getItem('saagar_grooming_' + h.day) || '[]');
const seed = (h, list) => h.ls.setItem('saagar_grooming_' + h.day, JSON.stringify(list.map((n, i) => ({ name: n, gender: 'm', pct: 10 * (i + 1), checked: 1, total: 3, items: [{ label: 'x', passed: false }], time: '', attempt: 1, checkedAt: '2026-01-01T00:00:0' + i + '.000Z' }))));
const xFor = (h, name) => { const i = recs(h).findIndex(r => r.name === name); return ctl(h, e => e.onclick === `delDay('${h.day}',${i})`); };
const allLocked = h => h.all().filter(e => e.id !== 'st-v5-home-fab').every(e => e.disabled);
const noneLockedByUs = h => h.rendered().concat(h.staticCtl.filter(e => e.key !== 'startbtn')).every(e => !e.disabled);

/* ================= planning ================= */
test('planning: success message and form reset only after flush true; everything locked while waiting; unlocked after', async () => {
  const shell = makeShell(); const h = load('planning', { shell });
  fill(h); h.run('saveFestival()');
  assert.equal(fests(h).length, 1);
  assert.notEqual(h.toast(), 'Saved');
  assert.equal(h.get('f_name').value, 'Diwali');
  assert.ok(allLocked(h), 'every control locked while waiting');
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Saved');
  assert.equal(h.get('f_name').value, '');
  assert.ok(h.all().every(e => !e.disabled));
});

for (const [label, settleFn] of [['false', c => c.res(false)], ['reject', c => c.rej(new Error('blocked'))]]) {
  test(`planning: flush ${label}: failure text, no Saved, form kept, retry does not duplicate`, async () => {
    const shell = makeShell(); const h = load('planning', { shell });
    fill(h); h.run('saveFestival()'); settleFn(shell.calls[0]); await settle();
    assert.equal(h.toast(), FAIL);
    assert.equal(h.get('f_name').value, 'Diwali');
    assert.ok(h.all().every(e => !e.disabled));
    h.run('saveFestival()');
    assert.equal(fests(h).length, 1);
    shell.calls[1].res(true); await settle();
    assert.equal(h.toast(), 'Saved');
    assert.equal(fests(h).length, 1);
  });
}

test('planning: timeout (hook) shows the failure, keeps the form, unlocks; a late true is ignored', async () => {
  const shell = makeShell(); const h = load('planning', { shell, timeoutMs: 40 });
  fill(h); h.run('saveFestival()'); await sleep(100);
  assert.equal(h.toast(), FAIL);
  assert.ok(h.all().every(e => !e.disabled));
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), FAIL);
  assert.equal(h.get('f_name').value, 'Diwali');
});

test('planning: no parent store, and no file store -> Saved in the same tick, nothing locked', () => {
  for (const shell of [null, makeShell({ hasFS: false })]) {
    const h = load('planning', { shell });
    fill(h); h.run('saveFestival()');
    assert.equal(h.toast(), 'Saved');
    assert.equal(h.get('f_name').value, '');
    assert.ok(h.all().every(e => !e.disabled));
  }
});

test('planning: a throwing write (was swallowed) shows the failure and keeps the form; delete/checklist writes show the change text', () => {
  const h = load('planning');
  fill(h); h.ls.failWrites = true; h.run('saveFestival()');
  assert.equal(h.toast(), FAIL);
  assert.equal(h.get('f_name').value, 'Diwali');
  h.ls.failWrites = false; h.run('saveFestival()');
  assert.equal(h.toast(), 'Saved');
  const id = fests(h)[0].id;
  h.ls.failWrites = true;
  h.run(`delFestival('${id}')`); assert.equal(h.toast(), FAIL_CHG);
  h.get('ck_' + id).value = 'x'; h.run(`addChkItem('${id}')`); assert.equal(h.toast(), FAIL_CHG);
});

test('planning: two taps on Add give one item (redraw empties the input, the new Add is locked, a forced call shows "Please wait")', async () => {
  const shell = makeShell(); const h = load('planning', { shell });
  fill(h); h.run('saveFestival()'); shell.calls[0].res(true); await settle();
  const id = fests(h)[0].id;
  h.get('ck_' + id).value = 'Top up stock';
  const add = () => ctl(h, e => e.onclick === `addChkItem('${id}')`);
  assert.ok(h.tap(add()));
  assert.equal(h.tap(add()), false);
  h.get('ck_' + id).value = 'again';                 // even if text were typed, the function itself refuses
  h.run(`addChkItem('${id}')`);
  assert.equal(h.toast(), WAIT);
  assert.equal(fests(h)[0].checklist.length, 1);
  shell.calls[1].res(true); await settle();
});

test('planning: delete/toggle redraw at once; fresh rows are locked; afterwards y\'s fresh X deletes y (not z)', async () => {
  const shell = makeShell(); const h = load('planning', { shell });
  fill(h); h.run('saveFestival()'); shell.calls[0].res(true); await settle();
  const c = JSON.parse(h.ls.getItem(PKEY)); const id = c.festivals[0].id;
  c.festivals[0].checklist = ['x', 'y', 'z'].map(t => ({ text: t, done: false })); h.ls.setItem(PKEY, JSON.stringify(c));
  h.run('render()');
  const delX = i => ctl(h, e => e.onclick === `delChk('${id}',${i})`);
  const oldY = delX(1);
  assert.ok(h.tap(delX(0)));
  assert.equal(oldY.attached, false);
  assert.ok(h.rendered().every(e => e.disabled), 'rows drawn by the redraw are locked');
  h.run(`delChk('${id}',1)`);                          // forced call during the wait: refused
  assert.equal(h.toast(), WAIT);
  assert.deepEqual(fests(h)[0].checklist.map(x => x.text), ['y', 'z']);
  shell.calls[1].res(true); await settle();
  assert.ok(h.tap(delX(0)));
  assert.deepEqual(fests(h)[0].checklist.map(x => x.text), ['z']);
  shell.calls[2].res(true); await settle();
});

test('planning: edits after a failed save update the same entry; Edit/Clear/Delete are refused while a save waits', async () => {
  const shell = makeShell(); const h = load('planning', { shell });
  fill(h); h.run('saveFestival()'); shell.calls[0].res(false); await settle();
  h.get('f_name').value = 'Diwali 2026'; h.run('saveFestival()');
  assert.equal(fests(h).length, 1); assert.equal(fests(h)[0].name, 'Diwali 2026');
  const id = fests(h)[0].id;
  h.run(`editFestival('${id}')`); assert.equal(h.toast(), WAIT);
  h.run('resetForm()'); assert.equal(h.toast(), WAIT);
  assert.equal(h.get('f_name').value, 'Diwali 2026');
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Saved');
});

test('planning: a throw in the success step is no unhandled rejection and still unlocks', async () => {
  const seen = []; const on = e => seen.push(e); process.on('unhandledRejection', on);
  try {
    const shell = makeShell(); const h = load('planning', { shell });
    fill(h); h.run("resetForm = function () { throw new Error('boom'); }");
    h.run('saveFestival()'); shell.calls[0].res(true); await settle(); await sleep(20);
    assert.deepEqual(seen, []); assert.ok(h.all().every(e => !e.disabled));
  } finally { process.off('unhandledRejection', on); }
});

test('helper: sync throw from flush and non-promise returns', async () => {
  for (const [ret, saved] of [['throw', false], [true, true], [undefined, false], ['true-string', false]]) {
    const shell = { store: { flush() { if (ret === 'throw') throw new Error('x'); return ret === 'true-string' ? 'true' : ret; }, _status() { return { hasFS: true }; } } };
    const h = load('planning', { shell });
    fill(h); h.run('saveFestival()'); await settle();
    assert.equal(h.toast(), saved ? 'Saved' : FAIL, String(ret));
    assert.ok(h.all().every(e => !e.disabled));
  }
});

/* ================= grooming ================= */
test('grooming: Saved and reset only after flush true; everything locked while waiting', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('saveCRO()');
  assert.equal(recs(h).length, 1);
  assert.doesNotMatch(h.toast(), /Saved/);
  assert.equal(h.get('cro-inp').value, 'Asha', 'form kept while waiting');
  assert.ok(h.get('cro-inp').disabled && h.st('save').disabled && h.st('grm-float-save').disabled && h.st('change-cro').disabled);
  shell.calls[0].res(true); await settle();
  assert.match(h.toast(), /✓ Saved — Asha/);
  assert.equal(h.get('cro-inp').value, '');
});

for (const [label, settleFn] of [['false', c => c.res(false)], ['reject', c => c.rej(new Error('blocked'))]]) {
  test(`grooming: flush ${label}: failure text, form kept, retry only flushes (no second record)`, async () => {
    const shell = makeShell(); const h = groom({ shell });
    h.run('saveCRO()'); settleFn(shell.calls[0]); await settle();
    assert.equal(h.toast(), FAIL);
    assert.equal(h.get('cro-inp').value, 'Asha');
    h.run('saveCRO()');
    assert.equal(recs(h).length, 1);
    shell.calls[1].res(true); await settle();
    assert.match(h.toast(), /✓ Saved — Asha/);
    assert.equal(recs(h).length, 1);
  });
}

test('grooming: timeout / no store / no file store / failed write', async () => {
  const s1 = makeShell(); const a = groom({ shell: s1, timeoutMs: 40 });
  a.run('saveCRO()'); await sleep(100); assert.equal(a.toast(), FAIL); assert.equal(a.get('cro-inp').value, 'Asha');
  for (const shell of [null, makeShell({ hasFS: false })]) {
    const h = groom({ shell }); h.run('saveCRO()');
    assert.match(h.toast(), /✓ Saved — Asha/); assert.equal(recs(h).length, 1);
  }
  const w = groom(); w.ls.failWrites = true; w.run('saveCRO()');
  assert.equal(w.toast(), FAIL); assert.equal(w.get('cro-inp').value, 'Asha');
});

test('grooming: the re-check toast shows only after the flush', async () => {
  const shell = makeShell(); const h = groom({ shell });
  seed(h, ['Asha']);
  h.run('saveCRO()');
  assert.equal(recs(h)[1].attempt, 2);
  assert.doesNotMatch(h.toast(), /Re-check/);
  shell.calls[0].res(true); await settle();
  assert.match(h.toast(), /✓ Re-check saved — Asha \(67%\) — floor gate will clear/);
});

test('grooming delete: redrawn at once, fresh rows locked, forced taps refused, then the right record goes', async () => {
  const shell = makeShell(); const h = groom({ shell });
  seed(h, ['A', 'B', 'C']); h.run('renderDaily()');
  const oldB = xFor(h, 'B');
  assert.ok(h.tap(xFor(h, 'A')));
  assert.deepEqual(recs(h).map(r => r.name), ['B', 'C']);
  assert.equal(oldB.attached, false);
  assert.ok(h.rendered().filter(e => /delDay/.test(e.onclick || '')).every(e => e.disabled));
  h.run(`delDay('${h.day}',1)`);
  assert.equal(h.toast(), WAIT);
  assert.deepEqual(recs(h).map(r => r.name), ['B', 'C']);
  shell.calls[0].res(true); await settle();
  assert.ok(h.tap(xFor(h, 'B')));
  assert.deepEqual(recs(h).map(r => r.name), ['C']);
  shell.calls[1].res(true); await settle();
});

test('grooming delete/clear: a throwing write shows the change text and asks for no flush', () => {
  const shell = makeShell(); const h = groom({ shell });
  seed(h, ['A']); h.run('renderDaily()'); h.ls.failWrites = true;
  assert.doesNotThrow(() => h.run(`delDay('${h.day}',0)`)); assert.equal(h.toast(), FAIL_CHG);
  assert.doesNotThrow(() => h.run('clearDay()')); assert.equal(h.toast(), FAIL_CHG);
  assert.equal(shell.calls.length, 0);
});

test('grooming: a throw in the success step is no unhandled rejection and still unlocks', async () => {
  const seen = []; const on = e => seen.push(e); process.on('unhandledRejection', on);
  try {
    const shell = makeShell(); const h = groom({ shell });
    h.run("fillEmpList = function () { throw new Error('boom'); }");
    h.run('saveCRO()'); shell.calls[0].res(true); await settle(); await sleep(20);
    assert.deepEqual(seen, []); assert.ok(noneLockedByUs(h));
  } finally { process.off('unhandledRejection', on); }
});

/* ---- N1 ---- */
test('N1: replace-after-failure runs the 0 % question BEFORE removing the old record; Cancel keeps it and the retry link', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('saveCRO()'); shell.calls[0].res(false); await settle();
  h.ticks = [false, false, false]; h.win.confirm = () => false;
  h.run('saveCRO()');
  assert.equal(recs(h).length, 1, 'the earlier record is intact');
  assert.equal(shell.calls.length, 1);
  h.ticks = [true, true, false]; h.win.confirm = () => true;
  h.run('saveCRO()');                                     // same ticks as the pending record: flush only
  assert.equal(recs(h).length, 1); assert.equal(shell.calls.length, 2);
  shell.calls[1].res(true); await settle();
});

test('N1: replace-after-failure: changed ticks replace the unsaved record (one record, new %, attempt stays 1)', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('saveCRO()'); shell.calls[0].res(false); await settle();
  h.ticks[2] = true; h.run('saveCRO()');
  assert.equal(recs(h).length, 1); assert.equal(recs(h)[0].pct, 100); assert.equal(recs(h)[0].attempt, 1);
  shell.calls[1].res(true); await settle();
  assert.match(h.toast(), /Asha \(100%\)/);
});

/* ---- N2 ---- */
test('N2: while Save waits, rows drawn during the wait are locked and a second write does nothing but show "Please wait"', async () => {
  const shell = makeShell(); const h = groom({ shell });
  seed(h, ['A', 'B']);
  h.run('saveCRO()');
  h.run('renderDaily()');                                 // a redraw during the wait
  assert.ok(xFor(h, 'A').disabled, 'fresh X is locked (stRelock)');
  assert.equal(h.tap(xFor(h, 'A')), false);
  h.run(`delDay('${h.day}',0)`);                          // a forced call (addEventListener, keyboard ...) is refused
  assert.equal(h.toast(), WAIT);
  assert.equal(shell.calls.length, 1);
  assert.deepEqual(recs(h).map(r => r.name), ['A', 'B', 'Asha']);
  h.run('clearDay()'); assert.equal(h.toast(), WAIT);
  h.run("startRecheck('A','m')"); assert.equal(h.toast(), WAIT);
  shell.calls[0].res(true); await settle();
  assert.ok(noneLockedByUs(h));
});

test('N2: a shell date change during the wait is applied right after the answer', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('var __ad=0; var __ao=applyViewedDate; applyViewedDate=function(){ __ad++; return __ao.apply(this, arguments); };');
  h.run('saveCRO()');
  h.listeners['st-date']({ detail: '2026-01-01' });
  assert.equal(h.run('__ad'), 0);
  shell.calls[0].res(true); await settle();
  assert.equal(h.run('__ad'), 1);
  assert.equal(h.get('day-picker').value, '2026-01-01', 'the day picker shows the new date');
});

/* ---- N3 / N5 ---- */
test('N3/N5: while Save waits, starting a check, Change CRO, the tab switch and ticking are refused (the late success cannot wipe newer work)', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('saveCRO()');
  h.get('cro-inp').value = 'Ravi';
  h.run('startCL()'); assert.equal(h.toast(), WAIT);
  assert.notEqual(h.get('cl-nm').textContent, 'Ravi');
  h.run("go('daily')"); assert.equal(h.toast(), WAIT);
  h.run('changeCRO()'); assert.equal(h.toast(), WAIT);
  h.run('tick({ querySelector: () => stub })'.replace('stub', '({classList:{toggle:()=>true}})'));
  assert.equal(h.toast(), WAIT);
  shell.calls[0].res(true); await settle();
  assert.match(h.toast(), /Saved — Asha/);
});

/* ---- N4 ---- */
test('N4: after a failed save for Asha, saving Ravi says Asha is saved too (and only because her record exists)', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('saveCRO()'); shell.calls[0].res(false); await settle();
  h.get('cl-nm').textContent = 'Ravi'; h.run('saveCRO()');
  assert.deepEqual(recs(h).map(r => r.name), ['Asha', 'Ravi']);
  shell.calls[1].res(true); await settle();
  assert.match(h.toast(), /✓ Saved — Ravi/);
  assert.match(h.toast(), /Earlier check also saved: Asha/);
  assert.equal(h.run('Object.keys(__grmPends).length'), 0, 'every pending entry is gone once a flush succeeded');
});

/* ---- O1 / O2 / O3 / O4 (audit 3) ---- */
test('O1: a pending record that was deleted is dropped and never named in "Earlier check also saved"', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('saveCRO()'); shell.calls[0].res(false); await settle();
  h.run('renderDaily()'); assert.ok(h.tap(xFor(h, 'Asha')));           // user deletes the unsaved record
  assert.equal(h.run('Object.keys(__grmPends).length'), 0, 'entry removed with its record');
  shell.calls[1].res(true); await settle();
  h.get('cl-nm').textContent = 'Ravi'; h.run("curGender='m'"); h.run('saveCRO()'); shell.calls[2].res(true); await settle();
  assert.match(h.toast(), /✓ Saved — Ravi/);
  assert.doesNotMatch(h.toast(), /Earlier check/);
});

test('O1: clearing the day also drops pending entries', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('saveCRO()'); shell.calls[0].res(false); await settle();
  h.get('day-picker').value = h.day; h.run('clearDay()'); shell.calls[1].res(true); await settle();
  assert.equal(h.run('Object.keys(__grmPends).length'), 0);
  h.get('cl-nm').textContent = 'Ravi'; h.run("curGender='m'"); h.run('saveCRO()'); shell.calls[2].res(true); await settle();
  assert.doesNotMatch(h.toast(), /Earlier check/);
});

test('O2: once another save made Asha durable, the same ticks later are a real re-check: a new record is written (attempt 2)', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('saveCRO()'); shell.calls[0].res(false); await settle();
  h.get('cl-nm').textContent = 'Ravi'; h.run('saveCRO()'); shell.calls[1].res(true); await settle();
  h.get('cl-nm').textContent = 'Asha'; h.run("curGender='m'"); h.run('saveCRO()');
  const a = recs(h).filter(r => r.name === 'Asha');
  assert.equal(a.length, 2, 'a second record is written, as at HEAD');
  assert.equal(a[1].attempt, 2);
  shell.calls[2].res(true); await settle();
  assert.match(h.toast(), /Asha/);
});

test('O3: a date switch during the wait leaves the screen in the past-date view (entry form hidden), not the form under a past-date note', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('saveCRO()');
  h.listeners['st-date']({ detail: '2020-01-01' });
  shell.calls[0].res(true); await settle();
  assert.equal(h.run('isPastView()'), true);
  assert.equal(h.get('form-card').style.display, 'none', 'the entry form is hidden in the past view');
  assert.equal(h.get('cl-area').style.display, 'none');
});

test('O4: the replace path writes the new record first; if the old one cannot be removed nobody is left with neither', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('saveCRO()'); shell.calls[0].res(false); await settle();
  h.ticks[2] = true;
  const orig = h.ls.setItem.bind(h.ls); let n = 0;
  h.ls.setItem = (k, v) => { n++; if (n === 2) throw new Error('quota'); return orig(k, v); };   // 1st write (new record) ok, 2nd (remove old) throws
  h.run('saveCRO()');
  assert.equal(h.toast(), FAIL);
  assert.ok(recs(h).some(r => r.pct === 100), 'the new record exists');
  assert.ok(recs(h).some(r => r.pct === 67), 'the old record still exists');
  h.ls.setItem = orig;
});

/* ---- P1-P3 (audit 4) ---- */
test('P1: replace where the old record cannot be removed: the next Save finishes the removal, no third record, exactly one record at the end', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('saveCRO()'); shell.calls[0].res(false); await settle();
  h.ticks[2] = true;
  const orig = h.ls.setItem.bind(h.ls); let n = 0;
  h.ls.setItem = (k, v) => { n++; if (n === 2) throw new Error('quota'); return orig(k, v); };
  h.run('saveCRO()');
  assert.equal(h.toast(), FAIL);
  assert.equal(recs(h).length, 2, 'new record written, old one still there');
  assert.equal(shell.calls.length, 1, 'no flush was asked for yet');
  h.ls.setItem = orig;
  h.run('saveCRO()');                                   // next Save: finish the removal, then flush
  assert.equal(recs(h).length, 1, 'exactly one record for the check');
  assert.equal(recs(h)[0].pct, 100);
  assert.equal(shell.calls.length, 2);
  shell.calls[1].res(true); await settle();
  assert.match(h.toast(), /Saved — Asha \(100%\)/);
  assert.equal(recs(h).length, 1);
});

test('P2: a 0 % question left open across midnight stops with the failure text and writes nothing into the wrong day', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.ticks = [false, false, false];
  h.run("var __day = todayKey(); var __tk = todayKey; todayKey = function () { return __day; };");
  h.win.confirm = () => { h.run("__day = '2099-01-02'"); return true; };
  h.run('saveCRO()');
  assert.equal(h.toast(), FAIL);
  assert.equal(recs(h).length, 0);
  assert.equal(h.ls.getItem('saagar_grooming_2099-01-02'), null);
  assert.equal(shell.calls.length, 0);
});

test('P2: without a day change the whole save uses the day read at the start', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('saveCRO()'); shell.calls[0].res(true); await settle();
  assert.equal(recs(h)[0].date, h.day);
});

test('P3: two records with the same save time but different employees are not confused (prune and replace match name AND time)', async () => {
  const shell = makeShell(); const h = groom({ shell });
  const same = '2026-01-01T00:00:00.000Z';
  h.ls.setItem('saagar_grooming_' + h.day, JSON.stringify([{ name: 'Asha', gender: 'm', pct: 50, checked: 1, total: 2, items: [], time: '', attempt: 1, checkedAt: same }]));
  h.run("__grmPends['ravi|" + h.day + "'] = { name: 'Ravi', sig: 'x', checkedAt: '" + same + "', done: function(){}, fail: function(){} }");
  h.run('__grmPrune()');
  assert.equal(h.run('Object.keys(__grmPends).length'), 0, 'Ravi has no record of his own, so his entry is dropped although Asha has the same time');
  h.run("__grmPends['asha|" + h.day + "'] = { name: 'Asha', sig: 'x', checkedAt: '" + same + "', done: function(){}, fail: function(){} }");
  h.run('__grmPrune()');
  assert.equal(h.run('Object.keys(__grmPends).length'), 1, 'Asha\'s own entry stays');
});

test('O5: saveCRO checks the busy flag before anything else', () => {
  const src = pageHtml('grooming');
  const i = src.indexOf('function saveCRO() {');
  assert.match(src.slice(i, i + 80), /function saveCRO\(\) \{\n  if \(stBusy\(\)\) return;/);
});

test('N4: if Asha was saved meanwhile and the ticks changed, a new check is a genuine re-check (appended)', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('saveCRO()'); shell.calls[0].res(false); await settle();
  h.get('cl-nm').textContent = 'Ravi'; h.run('saveCRO()'); shell.calls[1].res(true); await settle();
  h.get('cl-nm').textContent = 'Asha'; h.run("curGender='m'"); h.ticks[2] = true; h.run('saveCRO()');
  const a = recs(h).filter(r => r.name === 'Asha');
  assert.equal(a.length, 2); assert.equal(a[1].attempt, 2);
  shell.calls[2].res(true); await settle();
});

/* ---- N6 ---- */
test('N6: unlock re-enables only what the helper disabled; Start stays off with an empty name; a nameless record cannot be saved', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.run('vf()');
  assert.equal(h.get('startbtn').disabled, false);
  seed(h, ['A']); h.run('renderDaily()');
  h.tap(xFor(h, 'A'));                                    // waiting: Start is held
  assert.equal(h.get('startbtn').disabled, true);
  h.get('cro-inp').value = ''; h.run('vf()');             // page disables Start itself during the wait
  shell.calls[0].res(true); await settle();
  assert.equal(h.get('startbtn').disabled, true, 'Start stays disabled for the page\'s own reason');
  h.get('cl-nm').textContent = '   '; h.run('saveCRO()');
  assert.equal(recs(h).filter(r => !String(r.name).trim()).length, 0);
  assert.equal(shell.calls.length, 1);
});

test('N6: a control disabled by the page BEFORE the wait is not touched by the unlock', async () => {
  const shell = makeShell(); const h = groom({ shell });
  h.get('day-picker').disabled = true;
  h.run('saveCRO()'); shell.calls[0].res(true); await settle();
  assert.equal(h.get('day-picker').disabled, true);
});

/* ---- helper text ---- */
test('the helper text is identical in both pages and ES5', () => {
  const grab = html => { const a = html.indexOf('/* DURABILITY (Fix 2)'); const m = '  return true;\n}\n'; const b = html.indexOf(m, html.indexOf('function stSaved')) + m.length; return html.slice(a, b); };
  const g = grab(pageHtml('grooming')), p = grab(pageHtml('planning'));
  assert.ok(g.length > 2500);
  assert.equal(g, p);
  assert.doesNotMatch(g, /=>|\blet\b|\bconst\b|`|innerHTML/);
});
