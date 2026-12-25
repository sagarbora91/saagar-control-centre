import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

/* Fix 2 rollout, Leave: every "saved"-type message waits until the shell store's flush() answered true.
   Harness: the page's real inline script runs in a vm with a small fake DOM (same style as the pilot test).
   Elements made by createElement are tracked; a redraw (innerHTML = '') detaches the old ones, so
   querySelectorAll('button, select, textarea, input') returns the static page controls plus the controls drawn now. */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = path.join(root, 'www/modules/leave/index.html');
const FAIL = 'Not saved yet. Keep the app open and try again.';
const FAIL_CHG = 'Change not saved yet. Keep the app open.';
const WAIT = 'Please wait, saving…';
const FAIL_DEC = 'Change not saved yet. Keep the app open and tap ✔ Approvals to save again.';
const DAY = '2027-03-03';          // a Wednesday, in the future (not read-only, not weekly-off)
const KEY = 'leavedesk_v3';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { await tick(); await tick(); };

const html = fs.readFileSync(PAGE, 'utf8');
const mainScript = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n;\n');
const CONTROL_TAGS = new Set(['BUTTON', 'SELECT', 'TEXTAREA', 'INPUT']);

function todayLocal() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function makeStorage(initial = {}) {
  const m = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    failWrites: false, m,
    getItem(k) { return m.has(String(k)) ? m.get(String(k)) : null; },
    setItem(k, v) { if (this.failWrites) throw new Error('quota'); m.set(String(k), String(v)); },
    removeItem(k) { if (this.failWrites) throw new Error('quota'); m.delete(String(k)); },
    clear() { m.clear(); },
    key(i) { return [...m.keys()][i] ?? null; },
    get length() { return m.size; }
  };
}
function makeShell({ hasFS = true } = {}) {
  const calls = [];
  return { calls, store: { flush() { const d = {}; d.promise = new Promise((res, rej) => { d.res = res; d.rej = rej; }); calls.push(d); return d.promise; }, _status() { return { hasFS }; } } };
}

function makeElement(created, extra = {}) {
  const classes = new Set();
  let html = '';
  const el = {
    tagName: 'DIV', id: '', type: '', value: '', textContent: '', checked: false, disabled: false, selected: false,
    style: {}, dataset: {}, className: '', title: '', placeholder: '', children: [], attached: true, parent: null,
    options: [], selectedIndex: 0,
    classList: {
      add(c) { classes.add(c); }, remove(c) { classes.delete(c); },
      toggle(c, on) { if (on === undefined ? !classes.has(c) : on) classes.add(c); else classes.delete(c); },
      contains(c) { return classes.has(c); }
    },
    get innerHTML() { return html; },
    set innerHTML(v) { html = String(v); detachAll(el.children); el.children = []; },
    appendChild(c) { if (c && typeof c === 'object') { c.parent = el; c.attached = true; } el.children.push(c); return c; },
    insertBefore(c) { return el.appendChild(c); },
    replaceChild(n, o) { if (o) o.attached = false; return el.appendChild(n); },
    remove() { el.attached = false; }, setAttribute() {}, getAttribute() { return ''; }, removeAttribute() {},
    addEventListener() {}, removeEventListener() {}, focus() {}, select() {}, click() {}, scrollIntoView() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; },
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; }
  };
  Object.assign(el, extra);
  if (created) created.push(el);
  return el;
}
function detachAll(list) { for (const k of list) if (k && typeof k === 'object') { k.attached = false; detachAll(k.children || []); } }

const OWNER = { isOwner: true, isManager: true, role: 'Owner', actorName: 'Owner' };
function seed(extra = {}) {
  return Object.assign({
    leaves: {}, agendas: {},
    employees: [{ id: 'e1', name: 'Karan Mehta', empId: 'E1', department: 'Sales' }, { id: 'e2', name: 'Asha Rao', empId: 'E2', department: 'Sales' }]
  }, extra);
}

function load({ shell = null, timeoutMs = 0, storage = { [KEY]: seed() }, confirmAnswer = true } = {}) {
  const created = [], toasts = [], confirms = [];
  const ls = makeStorage(storage);
  const nodes = new Map();
  const getNode = id => { id = String(id); if (!nodes.has(id)) nodes.set(id, makeElement(null, { id })); return nodes.get(id); };
  /* static page controls (header buttons, form fields, modal buttons): real ids where the page has them */
  const statics = [];
  for (const m of html.matchAll(/<(button|input|select|textarea)\b([^>]*)>/g)) {
    const attrs = m[2];
    const id = (/\sid="([^"]*)"/.exec(attrs) || [])[1] || '';
    const type = (/\stype="([^"]*)"/.exec(attrs) || [])[1] || '';
    const action = (/data-action="([^"]*)"/.exec(attrs) || [])[1] || '';
    const el = id ? getNode(id) : makeElement(null, {});
    Object.assign(el, { tagName: m[1].toUpperCase(), type: el.type || type, action });
    statics.push(el);
  }
  const docListeners = {};
  const document = {
    readyState: 'complete', body: makeElement(null), documentElement: makeElement(null), head: makeElement(null),
    addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); }, removeEventListener() {},
    createElement(tag) { return makeElement(created, { tagName: String(tag).toUpperCase(), attached: false }); },
    createTextNode(t) { return { text: String(t), children: [] }; },
    getElementById: getNode,
    querySelector() { return null; },
    querySelectorAll(sel) {
      if (sel !== 'button, select, textarea, input') return [];
      return [...statics, ...created.filter(e => CONTROL_TAGS.has(e.tagName) && e.attached)];
    }
  };
  const listeners = {};
  const sandbox = {
    localStorage: ls, document, navigator: {}, location: { href: 'https://localhost/', search: '', hash: '' },
    Blob, Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, Promise, RegExp, Error,
    setTimeout, clearTimeout, setInterval() { return 0; }, clearInterval() {},
    alert() {}, prompt() { return ''; },
    confirm(msg) { confirms.push(String(msg)); return confirmAnswer; },
    FileReader: class { readAsText(file) { this.onload({ target: { result: file.text } }); } },
    addEventListener(t, fn) { listeners[t] = fn; }, removeEventListener() {}, dispatchEvent() { return true; },
    console: { log() {}, warn() {}, error() {} }
  };
  sandbox.SaagarRenderedComponents = { encodeArgs: a => JSON.stringify(a), observe() {}, connect() {}, createPolicy() { return {}; } };
  sandbox.LeaveRenderedPolicy = {};
  sandbox.SaagarModuleRuntime = { session: () => OWNER, targetOrigin: '*', run() {} };
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox;
  sandbox.parent = shell ? { SaagarStore: shell.store, postMessage() {} } : sandbox;
  sandbox.__stAsOf = todayLocal();
  if (timeoutMs) sandbox.__ST_FLUSH_TIMEOUT_MS = timeoutMs;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(mainScript, ctx, { filename: 'leave.html' });
  ctx.showToast = (msg, type) => { toasts.push({ msg: String(msg), type: type || 'info' }); };
  const run = code => vm.runInContext(code, ctx);
  const h = { ctx, run, ls, getNode, statics, created, toasts, confirms, listeners, docListeners };
  /* a user edit: sets the value and fires the document input listeners, as typing does */
  h.edit = (id, value) => { const el = getNode(id); el.value = value; (docListeners.input || []).forEach(fn => fn({ target: el, type: 'input' })); };
  h.last = () => (toasts.length ? toasts[toasts.length - 1].msg : '');
  h.msgs = () => toasts.map(t => t.msg);
  h.stored = () => JSON.parse(ls.getItem(KEY) || 'null');
  h.mem = () => JSON.parse(run('JSON.stringify(data)'));
  h.controls = () => document.querySelectorAll('button, select, textarea, input').filter(e => e.id !== 'st-v5-home-fab' && e.type !== 'hidden');
  h.allLocked = () => h.controls().every(e => e.disabled);
  h.open = id => getNode(id).classList.contains('active');
  return h;
}

function fillLeave(h, { emp = 'e1', from = DAY, to = DAY, reason = 'family' } = {}) {
  h.getNode('leaveName').value = emp;
  h.getNode('leaveApprover').value = 'Owner';
  h.getNode('leaveFrom').value = from;
  h.getNode('leaveTo').value = to;
  h.getNode('leaveType').value = 'full_day';
  h.getNode('leaveCategory').value = 'Casual Leave';
  h.getNode('leaveReason').value = reason;
  h.getNode('addLeaveOverlay').classList.add('active');
}
const rows = (d, day = DAY) => ((d && d.leaves && d.leaves[day]) || []);
const SUBMITTED = '1 day(s) submitted — pending approval';

/* ================= applications (add leave) ================= */
test('leave add: rows written and calendar redrawn at once; message and modal close only after flush true; everything locked meanwhile', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillLeave(h); h.run('submitLeave()');
  assert.equal(rows(h.stored()).length, 1, 'written to the store at once');
  assert.equal(rows(h.mem()).length, 1, 'in memory at once');
  assert.ok(!h.msgs().includes(SUBMITTED), 'no success message before the save answers');
  assert.ok(h.open('addLeaveOverlay'), 'modal still open while waiting');
  assert.equal(shell.calls.length, 1);
  assert.ok(h.allLocked(), 'every control locked while waiting');
  shell.calls[0].res(true); await settle();
  assert.equal(h.last(), SUBMITTED);
  assert.equal(h.toasts.at(-1).type, 'success');
  assert.ok(!h.open('addLeaveOverlay'), 'modal closed after the save answered');
  assert.ok(h.controls().every(e => !e.disabled), 'unlocked');
});

for (const [label, settleFn] of [['false', c => c.res(false)], ['reject', c => c.rej(new Error('blocked'))]]) {
  test(`leave add: flush ${label} -> failure text, modal kept, unlocked; a second tap is a flush-only retry (no duplicate, first message)`, async () => {
    const shell = makeShell(); const h = load({ shell });
    fillLeave(h); h.run('submitLeave()'); settleFn(shell.calls[0]); await settle();
    assert.equal(h.last(), FAIL);
    assert.ok(!h.msgs().includes(SUBMITTED));
    assert.ok(h.open('addLeaveOverlay'));
    assert.ok(h.controls().every(e => !e.disabled));
    const asked = h.confirms.length;
    h.run('submitLeave()');
    assert.equal(rows(h.mem()).length, 1, 'no second row');
    assert.equal(rows(h.stored()).length, 1);
    assert.equal(h.confirms.length, asked, 'no question asked again on a retry');
    assert.equal(shell.calls.length, 2, 'the retry only flushed again');
    shell.calls[1].res(true); await settle();
    assert.equal(h.last(), SUBMITTED);
    assert.ok(!h.open('addLeaveOverlay'));
  });
}

test('leave add: timeout (test hook) -> failure text, unlocked; a late true is ignored', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40 });
  fillLeave(h); h.run('submitLeave()'); await sleep(100);
  assert.equal(h.last(), FAIL);
  assert.ok(h.controls().every(e => !e.disabled));
  shell.calls[0].res(true); await settle();
  assert.equal(h.last(), FAIL);
  assert.ok(h.open('addLeaveOverlay'));
});

test('leave add: double tap while waiting -> "Please wait, saving…", no second row, no second flush', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillLeave(h); h.run('submitLeave()');
  h.run('submitLeave()');
  assert.equal(h.last(), WAIT);
  fillLeave(h, { emp: 'e2' }); h.run('submitLeave()');   // even another person: refused while waiting
  assert.equal(h.last(), WAIT);
  assert.equal(rows(h.mem()).length, 1);
  assert.equal(shell.calls.length, 1);
  shell.calls[0].res(true); await settle();
  assert.equal(h.last(), SUBMITTED);
});

test('leave add: no parent store, and a store without a file store -> message and close in the same tick, nothing locked', () => {
  for (const shell of [null, makeShell({ hasFS: false })]) {
    const h = load({ shell });
    fillLeave(h); h.run('submitLeave()');
    assert.equal(h.last(), SUBMITTED);
    assert.ok(!h.open('addLeaveOverlay'));
    assert.ok(h.controls().every(e => !e.disabled));
    if (shell) assert.equal(shell.calls.length, 0);
  }
});

test('leave add: a throwing write shows the failure, undoes the rows in memory, keeps the modal, asks for no flush', () => {
  const shell = makeShell(); const h = load({ shell });
  fillLeave(h); h.ls.failWrites = true; h.run('submitLeave()');
  assert.equal(h.last(), FAIL);
  assert.equal(rows(h.mem()).length, 0, 'memory matches the store again');
  assert.ok(h.open('addLeaveOverlay'));
  assert.equal(shell.calls.length, 0);
  h.ls.failWrites = false; h.run('submitLeave()');
  assert.equal(rows(h.mem()).length, 1, 'a fresh tap saves normally');
});

test('leave add: changed form after a failed save is a normal new save; retry after the row was removed is a normal save too', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillLeave(h); h.run('submitLeave()'); shell.calls[0].res(false); await settle();
  fillLeave(h, { emp: 'e2' }); h.run('submitLeave()');
  assert.equal(rows(h.mem()).length, 2, 'Asha is a new row');
  shell.calls[1].res(true); await settle();
  assert.ok(h.msgs().includes(SUBMITTED));
  assert.equal(h.last(), 'Earlier leave request also saved.', 'N4: the earlier failed request is still reported');
  // Karan's row was made durable by that flush; same Karan request again is a normal save (duplicate check applies)
  fillLeave(h); h.run('submitLeave()');
  assert.match(h.last(), /duplicate/);
  assert.equal(rows(h.mem()).length, 2);
});

test('leave add: retry after the unsaved row was removed is a normal save (a new row), not a flush-only retry', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillLeave(h); h.run('submitLeave()'); shell.calls[0].res(false); await settle();
  h.run(`removeLeave('${DAY}',0)`); shell.calls[1].res(false); await settle();   // the pending entry survives; its row is gone
  assert.equal(h.last(), FAIL_CHG);
  assert.equal(rows(h.mem()).length, 0);
  fillLeave(h); h.run('submitLeave()');
  assert.equal(rows(h.mem()).length, 1, 'written again');
  assert.equal(rows(h.stored()).length, 1);
  shell.calls[2].res(true); await settle();
  assert.equal(h.last(), SUBMITTED);
});

test('leave add: nothing added (duplicate) -> error text at once, no wait, no "submitted" claim', () => {
  const shell = makeShell();
  const h = load({ shell, storage: { [KEY]: seed({ leaves: { [DAY]: [{ id: 'x1', name: 'Karan Mehta', type: 'full_day', category: 'Casual Leave', approvedBy: 'Owner', status: 'pending' }] } }) } });
  fillLeave(h); h.run('submitLeave()');
  assert.match(h.last(), /duplicate/);
  assert.equal(shell.calls.length, 0);
});

/* ================= approvals ================= */
function withPending(opts = {}) {
  return load(Object.assign({ storage: { [KEY]: seed({ leaves: { [DAY]: [{ id: 'p1', name: 'Asha Rao', type: 'full_day', category: 'Casual Leave', approvedBy: 'Owner', status: 'pending' }] } }) } }, opts));
}
for (const [decision, text] of [['approved', 'Leave approved — now live for floor gate & payroll'], ['rejected', 'Leave rejected — kept for audit']]) {
  test(`approval (${decision}): status written and lists redrawn at once; message only after flush true`, async () => {
    const shell = makeShell(); const h = withPending({ shell });
    h.getNode('approvalsOverlay').classList.add('active');
    h.run(`decideLeave('${DAY}','p1','${decision}')`);
    assert.equal(rows(h.stored())[0].status, decision);
    assert.ok(!h.msgs().some(m => m.startsWith(text)));
    assert.ok(h.allLocked());
    h.run(`decideLeave('${DAY}','p1','${decision}')`);
    assert.equal(h.last(), WAIT, 'double tap refused');
    shell.calls[0].res(true); await settle();
    assert.ok(h.last().startsWith(text));
    assert.equal(shell.calls.length, 1);
  });
}

test('approval: flush false -> change text pointing to Approvals, no approved message; timeout likewise', async () => {
  let shell = makeShell(); let h = withPending({ shell });
  h.run(`decideLeave('${DAY}','p1','approved')`); shell.calls[0].res(false); await settle();
  assert.equal(h.last(), FAIL_DEC);
  assert.ok(!h.msgs().some(m => m.startsWith('Leave approved')));
  assert.ok(h.controls().every(e => !e.disabled));
  shell = makeShell(); h = withPending({ shell, timeoutMs: 40 });
  h.run(`decideLeave('${DAY}','p1','approved')`); await sleep(100);
  assert.equal(h.last(), FAIL_DEC);
});

test('approval: a throwing write shows the change text and the leave is pending again in memory', () => {
  const shell = makeShell(); const h = withPending({ shell });
  h.ls.failWrites = true; h.run(`decideLeave('${DAY}','p1','approved')`);
  assert.equal(h.last(), FAIL_CHG);
  assert.equal(rows(h.mem())[0].status, 'pending');
  assert.equal(shell.calls.length, 0);
});

/* ================= balances and settings ================= */
const SETTINGS = [
  ['entitlement defaults', 'saveEntDefaults()', 'Entitlement defaults saved', h => { h.getNode('entDef0').value = '10'; }, h => JSON.parse(h.ls.getItem('leavedesk_entitlements_v1')).defaults['Casual Leave'] === 10],
  ['weekly-off', 'saveWeekOffFromUI()', 'Weekly-off saved', h => { h.getNode('wo0').checked = true; }, h => JSON.parse(h.ls.getItem('leavedesk_weekoff_v1')).days.includes(0)],
  ['store caps', 'saveStoreCapsFromUI()', 'Store caps saved', h => { h.getNode('capWLMHW').value = '2'; h.getNode('capHEMW').value = '1'; }, h => JSON.parse(h.ls.getItem('leavedesk_caps_v1')).WLMHW === 2],
  ['entitlement override (balance)', 'saveEntOverride(0)', 'Entitlement override saved for Karan Mehta', h => { h.run('entEditorOpenFor = 0'); h.getNode('entOv0').value = '5'; }, h => JSON.parse(h.ls.getItem('leavedesk_entitlements_v1')).perEmployee['karan mehta']['Casual Leave'] === 5]
];
for (const [label, call, okText, prep, wrote] of SETTINGS) {
  test(`settings/balances (${label}): written at once, message only after true; false -> failure text; throwing write -> failure, no flush`, async () => {
    let shell = makeShell(); let h = load({ shell });
    prep(h); h.run(call);
    assert.ok(wrote(h), 'written to the store at once');
    assert.ok(!h.msgs().includes(okText));
    assert.ok(h.allLocked());
    h.run(call); assert.equal(h.last(), WAIT);
    shell.calls[0].res(true); await settle();
    assert.equal(h.last(), okText);
    assert.equal(shell.calls.length, 1);

    shell = makeShell(); h = load({ shell });
    prep(h); h.run(call); shell.calls[0].res(false); await settle();
    assert.equal(h.last(), FAIL);
    assert.ok(!h.msgs().includes(okText));
    assert.ok(h.controls().every(e => !e.disabled));

    shell = makeShell(); h = load({ shell });
    prep(h); h.ls.failWrites = true; h.run(call);
    assert.equal(h.last(), FAIL);
    assert.equal(shell.calls.length, 0);
  });
}

test('balance override: the editor closes only after the real save', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.run('entEditorOpenFor = 0'); h.getNode('entOv0').value = '5'; h.run('saveEntOverride(0)');
  assert.equal(h.run('entEditorOpenFor'), 0);
  h.run('toggleEntEditor(1)'); assert.equal(h.last(), WAIT);
  assert.equal(h.run('entEditorOpenFor'), 0);
  shell.calls[0].res(true); await settle();
  assert.equal(h.run('entEditorOpenFor'), null);
});

test('blackout add: label reset and message after true; retry after false adds no second blackout; remove waits too', async () => {
  const shell = makeShell(); const h = load({ shell });
  const fill = () => { h.getNode('bkFrom').value = DAY; h.getNode('bkTo').value = DAY; h.getNode('bkStore').value = ''; h.getNode('bkKind').value = 'blackout'; h.getNode('bkHard').checked = false; h.getNode('bkLabel').value = 'Diwali'; };
  const bks = () => JSON.parse(h.ls.getItem('leavedesk_blackouts_v1') || '{"entries":[]}').entries;
  fill(); h.run('addBlackout()');
  assert.equal(bks().length, 1);
  shell.calls[0].res(false); await settle();
  assert.equal(h.last(), FAIL);
  assert.equal(h.getNode('bkLabel').value, 'Diwali', 'label kept');
  h.run('addBlackout()');
  assert.equal(bks().length, 1, 'retry: no second blackout');
  shell.calls[1].res(true); await settle();
  assert.equal(h.last(), 'Blackout saved');
  assert.equal(h.getNode('bkLabel').value, '');
  h.run(`removeBlackout('${bks()[0].id}')`);
  assert.equal(bks().length, 0, 'removed at once');
  assert.notEqual(h.last(), 'Blackout removed');
  shell.calls[2].res(false); await settle();
  assert.equal(h.last(), FAIL_CHG);
});

/* ================= agenda, removals, staff ================= */
test('agenda add: message and close after true; retry after false gives one item', async () => {
  const shell = makeShell(); const h = load({ shell });
  const fill = () => { h.getNode('agendaDate').value = DAY; h.getNode('agendaTitle').value = 'Stock count'; h.getNode('agendaTime').value = '10:00'; h.getNode('agendaType').value = 'meeting'; h.getNode('agendaDesc').value = ''; h.getNode('addAgendaOverlay').classList.add('active'); };
  fill(); h.run('submitAgenda()');
  assert.equal(h.stored().agendas[DAY].length, 1);
  assert.ok(h.open('addAgendaOverlay'));
  shell.calls[0].rej(new Error('blocked')); await settle();
  assert.equal(h.last(), FAIL);
  h.run('submitAgenda()');
  assert.equal(h.mem().agendas[DAY].length, 1);
  shell.calls[1].res(true); await settle();
  assert.equal(h.last(), 'Agenda item added');
  assert.ok(!h.open('addAgendaOverlay'));
});

test('remove leave / remove agenda: day view redrawn at once, message after true, change text on false, throwing write restores the row', async () => {
  const st = seed({ leaves: { [DAY]: [{ id: 'r1', name: 'Asha Rao', type: 'full_day', category: 'Casual Leave', approvedBy: 'Owner', status: 'approved' }] }, agendas: { [DAY]: [{ id: 'a1', title: 'T', time: '', type: 'meeting', description: '' }] } });
  let shell = makeShell(); let h = load({ shell, storage: { [KEY]: st } });
  h.run(`removeLeave('${DAY}',0)`);
  assert.equal(rows(h.mem()).length, 0);
  assert.equal(h.run('currentDayKey'), DAY, 'day view redrawn at once');
  assert.ok(!h.msgs().includes('Leave removed'));
  h.run(`removeAgenda('${DAY}',0)`); assert.equal(h.last(), WAIT, 'second removal refused while waiting');
  shell.calls[0].res(true); await settle();
  assert.equal(h.last(), 'Leave removed');
  h.run(`removeAgenda('${DAY}',0)`); shell.calls[1].res(false); await settle();
  assert.equal(h.last(), FAIL_CHG);
  assert.ok(!h.msgs().includes('Agenda removed'));

  shell = makeShell(); h = load({ shell, storage: { [KEY]: st } });
  h.ls.failWrites = true; h.run(`removeLeave('${DAY}',0)`);
  assert.equal(h.last(), FAIL_CHG);
  assert.equal(rows(h.mem()).length, 1, 'row back in memory');
  assert.equal(shell.calls.length, 0);
});

test('staff add: fields cleared and message after true; retry after false is not "already exists"; remove waits', async () => {
  const shell = makeShell(); const h = load({ shell });
  const fill = () => { h.getNode('empName').value = 'Ravi Kumar'; h.getNode('empId').value = 'E9'; h.getNode('empDept').value = 'Sales'; };
  fill(); h.run('addEmployee()');
  assert.equal(h.stored().employees.length, 3);
  shell.calls[0].res(false); await settle();
  assert.equal(h.last(), FAIL);
  assert.equal(h.getNode('empName').value, 'Ravi Kumar');
  h.run('addEmployee()');
  assert.ok(!h.msgs().includes('Employee already exists'));
  assert.equal(h.mem().employees.length, 3);
  shell.calls[1].res(true); await settle();
  assert.equal(h.last(), 'Ravi Kumar added to staff master');
  assert.equal(h.getNode('empName').value, '');
  h.run('removeEmployee(2)');
  assert.equal(h.mem().employees.length, 2);
  assert.ok(!h.msgs().includes('Employee removed'));
  shell.calls[2].res(true); await settle();
  assert.equal(h.last(), 'Employee removed');
});

/* ================= import, clear all ================= */
const IMPORT = JSON.stringify({ leaves: { [DAY]: [{ id: 'imp1', name: 'Asha Rao', approvedBy: 'Owner', type: 'full_day', category: 'Casual Leave', status: 'approved' }] }, agendas: {} });
const pick = text => ({ target: { files: [{ text }], value: 'f.json' } });

test('import: merged and written at once, message after true; retry of the same file after false only flushes (no second preview)', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.ctx.__ev = pick(IMPORT); h.run('importJSON(__ev)');
  assert.equal(rows(h.stored()).length, 1);
  assert.ok(!h.msgs().some(m => m.startsWith('Imported:')));
  shell.calls[0].res(false); await settle();
  assert.equal(h.last(), FAIL);
  const asked = h.confirms.length;
  h.ctx.__ev = pick(IMPORT); h.run('importJSON(__ev)');
  assert.equal(h.confirms.length, asked, 'no second preview');
  assert.equal(shell.calls.length, 2);
  shell.calls[1].res(true); await settle();
  assert.match(h.last(), /^Imported: 1 leaves/);
});

test('import: a throwing write shows the failure and memory goes back to the store', () => {
  const shell = makeShell(); const h = load({ shell });
  h.ls.failWrites = true;
  h.ctx.__ev = pick(IMPORT); h.run('importJSON(__ev)');
  assert.equal(h.last(), FAIL);
  assert.equal(rows(h.mem()).length, 0);
  assert.equal(shell.calls.length, 0);
});

test('clear all: memory and store cleared at once, dialog closes and message only after true; removal failure -> change text', async () => {
  let shell = makeShell(); let h = load({ shell, storage: { [KEY]: seed(), leavedesk_caps_v1: { WLMHW: 2, HEMW: 2 } } });
  h.getNode('clearConfirmInput').value = 'DELETE'; h.getNode('clearOverlay').classList.add('active');
  h.run('executeClearData()');
  assert.equal(h.stored().employees.length, 0);
  assert.equal(h.ls.getItem('leavedesk_caps_v1'), null);
  assert.ok(h.open('clearOverlay'));
  assert.ok(!h.msgs().includes('All data cleared'));
  shell.calls[0].res(true); await settle();
  assert.equal(h.last(), 'All data cleared');
  assert.ok(!h.open('clearOverlay'));

  shell = makeShell(); h = load({ shell });
  h.getNode('clearConfirmInput').value = 'DELETE'; h.ls.failWrites = true;
  h.run('executeClearData()');
  assert.equal(h.last(), FAIL_CHG);
  assert.equal(h.mem().employees.length, 2, 'memory shows what the store still holds');
  assert.equal(shell.calls.length, 0);
});

/* ================= shell date, gates, helper identity ================= */
test('a shell date change during a wait is applied right after the save answers', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillLeave(h); h.run('submitLeave()');
  const before = h.run('window.__stAsOf');
  h.listeners['st-date']({ detail: '2026-06-01' });
  assert.equal(h.run('window.__stAsOf'), before, 'deferred while waiting');
  shell.calls[0].res(true); await settle();
  assert.equal(h.last(), SUBMITTED);
  assert.equal(h.run('window.__stAsOf'), '2026-06-01');
  assert.equal(h.run('isPastView()'), true);
  assert.equal(h.getNode('hdrAddLeave').disabled, true, 'read-only rules re-applied after unlock');
});

test('every write entry function starts with the busy gate', () => {
  for (const fn of ['decideLeave', 'saveEntDefaults', 'saveWeekOffFromUI', 'saveStoreCapsFromUI', 'addBlackout', 'removeBlackout', 'toggleEntEditor',
    'saveEntOverride', 'openAddLeaveModal', 'submitLeave', 'openAddAgendaModal', 'submitAgenda', 'removeLeave', 'removeAgenda', 'openEmployeeMaster',
    'addEmployee', 'removeEmployee', 'importJSON', 'openClearConfirm', 'executeClearData']) {
    const m = new RegExp('function ' + fn + '\\([^)]*\\) \\{\\n  if \\(stBusy\\(\\)\\)').exec(html);
    assert.ok(m, fn + ' starts with stBusy()');
  }
  assert.ok(!/saveData\(\);\s*\n?\s*showToast/.test(html), 'no message straight after a write');
});

test('helper text is identical to the pilot (grooming)', () => {
  const grab = s => { const a = s.indexOf('/* DURABILITY (Fix 2)'); const b = s.indexOf('  return true;\n}\n', s.indexOf('function stSaved(onOk', a)); assert.ok(a >= 0 && b > a); return s.slice(a, b); };
  const groom = fs.readFileSync(path.join(root, 'www/modules/grooming/index.html'), 'utf8');
  assert.equal(grab(html), grab(groom));
});

/* ================= Round 2 (audit S): M1, L1, L4 ================= */
const bkList = h => JSON.parse(h.ls.getItem('leavedesk_blackouts_v1') || '{"entries":[]}').entries;
const fillBk = (h, label) => { h.getNode('bkFrom').value = DAY; h.getNode('bkTo').value = DAY; h.getNode('bkStore').value = ''; h.getNode('bkKind').value = 'blackout'; h.getNode('bkHard').checked = false; h.getNode('bkLabel').value = label; };
const fillEmp = h => { h.getNode('empName').value = 'Ravi Kumar'; h.getNode('empId').value = 'E9'; h.getNode('empDept').value = 'Sales'; };
const fillAg = h => { h.getNode('agendaDate').value = DAY; h.getNode('agendaTitle').value = 'Stock count'; h.getNode('agendaTime').value = '10:00'; h.getNode('agendaType').value = 'meeting'; h.getNode('agendaDesc').value = ''; h.getNode('addAgendaOverlay').classList.add('active'); };

test('M1 blackout (audit probe P1): failed add, then a staff add succeeds -> blackout form reset, "also saved" note; Add again stores no second blackout', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillBk(h, 'Diwali'); h.run('addBlackout()'); shell.calls[0].res(false); await settle();
  fillEmp(h); h.run('addEmployee()'); shell.calls[1].res(true); await settle();
  assert.ok(h.msgs().includes('Ravi Kumar added to staff master'));
  assert.ok(h.msgs().includes('Earlier blackout also saved.'));
  assert.equal(h.getNode('bkLabel').value, '', 'blackout form reset');
  fillBk(h, 'Diwali'); h.run('addBlackout()');     // the same values back WITHOUT a user edit event (a typed edit disarms the marker: see N2)
  assert.equal(bkList(h).length, 1, 'no second blackout');
  assert.equal(h.last(), 'Already saved: blackout.');
  assert.equal(shell.calls.length, 2, 'nothing written, no flush');
});

test('M1 blackout with an empty label (the reset leaves the form unchanged): Add again is "Already saved", not a duplicate', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillBk(h, ''); h.run('addBlackout()'); shell.calls[0].res(false); await settle();
  fillEmp(h); h.run('addEmployee()'); shell.calls[1].res(true); await settle();
  h.run('addBlackout()');
  assert.equal(bkList(h).length, 1);
  assert.equal(h.last(), 'Already saved: blackout.');
  h.run('addBlackout()');                           // a further deliberate tap is a normal add, as before Fix 2
  assert.equal(bkList(h).length, 2);
});

test('M1 staff: failed add, then a blackout add succeeds -> staff fields cleared; same staff again is "Already saved", not "already exists"', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillEmp(h); h.run('addEmployee()'); shell.calls[0].res(false); await settle();
  fillBk(h, 'Diwali'); h.run('addBlackout()'); shell.calls[1].res(true); await settle();
  assert.ok(h.msgs().includes('Earlier staff member Ravi Kumar also saved.'));
  assert.equal(h.getNode('empName').value, '');
  fillEmp(h); h.run('addEmployee()');
  assert.equal(h.last(), 'Already saved: staff member Ravi Kumar.');
  assert.ok(!h.msgs().includes('Employee already exists'));
  assert.equal(h.mem().employees.length, 3);
});

test('M1 leave: failed add, then an agenda save succeeds -> add-leave modal closed; the same request again stores no second row', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillLeave(h); h.run('submitLeave()'); shell.calls[0].res(false); await settle();
  fillAg(h); h.run('submitAgenda()'); shell.calls[1].res(true); await settle();
  assert.ok(h.msgs().includes('Earlier leave request also saved.'));
  assert.ok(!h.open('addLeaveOverlay'));
  fillLeave(h); h.run('submitLeave()');
  assert.equal(rows(h.mem()).length, 1);
  assert.equal(h.last(), 'Already saved: leave request.');
  assert.equal(shell.calls.length, 2);
});

test('M1 agenda: failed add, then a weekly-off save succeeds -> agenda modal closed; the same item again stores no second item', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillAg(h); h.run('submitAgenda()'); shell.calls[0].res(false); await settle();
  h.getNode('wo0').checked = true; h.run('saveWeekOffFromUI()'); shell.calls[1].res(true); await settle();
  assert.ok(h.msgs().includes('Weekly-off saved'));
  assert.ok(h.msgs().includes('Earlier agenda item also saved.'));
  assert.ok(!h.open('addAgendaOverlay'));
  fillAg(h); h.run('submitAgenda()');
  assert.equal(h.mem().agendas[DAY].length, 1);
  assert.equal(h.last(), 'Already saved: agenda item.');
});

test('M1 import: failed import, then another save succeeds; the same file again neither merges nor asks again', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.ctx.__ev = pick(IMPORT); h.run('importJSON(__ev)'); shell.calls[0].res(false); await settle();
  h.getNode('capWLMHW').value = '2'; h.run('saveStoreCapsFromUI()'); shell.calls[1].res(true); await settle();
  assert.ok(h.msgs().includes('Earlier import also saved.'));
  const asked = h.confirms.length;
  h.ctx.__ev = pick(IMPORT); h.run('importJSON(__ev)');
  assert.equal(h.confirms.length, asked);
  assert.equal(h.last(), 'Already saved: import.');
  assert.equal(rows(h.mem()).length, 1);
  assert.equal(shell.calls.length, 2);
});

test('M1: a form changed after the failure is not reset by the other save, and its new content saves normally', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillBk(h, 'Diwali'); h.run('addBlackout()'); shell.calls[0].res(false); await settle();
  h.getNode('bkLabel').value = 'Holi';
  fillEmp(h); h.run('addEmployee()'); shell.calls[1].res(true); await settle();
  assert.equal(h.getNode('bkLabel').value, 'Holi', 'what the user typed is kept');
  h.run('addBlackout()');
  assert.equal(bkList(h).length, 2, 'a different blackout is a normal add');
});

test('L1: add fails, the row is decided (its save also fails), the retry of the add says "saved", not "pending approval"', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillLeave(h); h.run('submitLeave()'); shell.calls[0].res(false); await settle();
  const id = rows(h.mem())[0].id;
  h.run(`decideLeave('${DAY}','${id}','approved')`); shell.calls[1].res(false); await settle();
  assert.equal(h.last(), FAIL_DEC);
  h.run('submitLeave()');                           // unchanged form: flush-only retry
  assert.equal(shell.calls.length, 3);
  shell.calls[2].res(true); await settle();
  assert.ok(h.msgs().includes('1 day(s) saved (already decided)'));
  assert.ok(!h.msgs().includes(SUBMITTED));
  assert.ok(h.msgs().includes('Earlier approval/rejection also saved.'));
  assert.equal(rows(h.mem()).length, 1);
  assert.equal(rows(h.mem())[0].status, 'approved');
});

test('L1 (audit probe P4): add fails, the row is approved and that save succeeds -> the add is finished; Submit again is "Already saved", never "pending approval"', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillLeave(h); h.run('submitLeave()'); shell.calls[0].res(false); await settle();
  const id = rows(h.mem())[0].id;
  h.run(`decideLeave('${DAY}','${id}','approved')`); shell.calls[1].res(true); await settle();
  fillLeave(h); h.run('submitLeave()');
  assert.equal(h.last(), 'Already saved: leave request.');
  assert.ok(!h.msgs().includes(SUBMITTED));
  assert.equal(rows(h.mem()).length, 1);
});

test('L4: failed approve -> tapping Approvals saves again (flush only, no second decision); success shows the approve message', async () => {
  const shell = makeShell(); const h = withPending({ shell });
  h.run(`decideLeave('${DAY}','p1','approved')`); shell.calls[0].res(false); await settle();
  assert.equal(h.last(), FAIL_DEC);
  const before = JSON.stringify(h.stored());
  h.run('openApprovals()');
  assert.equal(shell.calls.length, 2, 'flush asked again');
  assert.equal(JSON.stringify(h.stored()), before, 'nothing written again');
  assert.ok(h.open('approvalsOverlay'));
  assert.ok(h.allLocked());
  shell.calls[1].res(false); await settle();
  assert.equal(h.last(), FAIL_DEC, 'still failing: the retry stays available');
  h.run('openApprovals()'); shell.calls[2].res(true); await settle();
  assert.ok(h.last().startsWith('Leave approved'));
  h.run('openApprovals()');
  assert.equal(shell.calls.length, 3, 'nothing left to retry: Approvals just opens');
});

test('L4: two failed decisions are both reported by one successful retry; a reject after a failure finishes the earlier one', async () => {
  const st = seed({ leaves: { [DAY]: [
    { id: 'p1', name: 'Asha Rao', type: 'half_day_am', category: 'Casual Leave', approvedBy: 'Owner', status: 'pending' },
    { id: 'p2', name: 'Karan Mehta', type: 'half_day_pm', category: 'Casual Leave', approvedBy: 'Owner', status: 'pending' }] } });
  let shell = makeShell(); let h = load({ shell, storage: { [KEY]: st } });
  h.run(`decideLeave('${DAY}','p1','approved')`); shell.calls[0].res(false); await settle();
  h.run(`decideLeave('${DAY}','p2','rejected')`); shell.calls[1].res(false); await settle();
  h.run('openApprovals()'); shell.calls[2].res(true); await settle();
  assert.ok(h.msgs().some(m => m.startsWith('Leave approved')));
  assert.ok(h.msgs().some(m => m.startsWith('Leave rejected')));
  shell = makeShell(); h = load({ shell, storage: { [KEY]: st } });
  h.run(`decideLeave('${DAY}','p1','approved')`); shell.calls[0].res(false); await settle();
  h.run(`decideLeave('${DAY}','p2','rejected')`); shell.calls[1].res(true); await settle();
  assert.ok(h.msgs().includes('Earlier approval/rejection also saved.'));
  h.run('openApprovals()');
  assert.equal(shell.calls.length, 2, 'no retry left');
});

/* ================= Round 3 (re-audit: N1-N4) ================= */
async function armBlackout(h, shell, label = '') {   // failed empty-label blackout, finished by a staff save -> "Already saved" marker armed
  fillBk(h, label); h.run('addBlackout()'); shell.calls.at(-1).res(false); await settle();
  fillEmp(h); h.run('addEmployee()'); shell.calls.at(-1).res(true); await settle();
  assert.ok(h.msgs().includes('Earlier blackout also saved.'));
}
async function clearAll(h, shell) {
  h.getNode('clearConfirmInput').value = 'DELETE'; h.run('executeClearData()'); shell.calls.at(-1).res(true); await settle();
  assert.equal(h.last(), 'All data cleared');
}

test('N1 (probe R4): import finished by another save, then Clear all -> the same file imports again (no "Already saved")', async () => {
  const shell = makeShell(); const h = load({ shell });
  h.ctx.__ev = pick(IMPORT); h.run('importJSON(__ev)'); shell.calls[0].res(false); await settle();
  fillEmp(h); h.run('addEmployee()'); shell.calls[1].res(true); await settle();
  assert.ok(h.msgs().includes('Earlier import also saved.'));
  await clearAll(h, shell);
  h.ctx.__ev = pick(IMPORT); h.run('importJSON(__ev)');
  assert.ok(!h.msgs().includes('Already saved: import.'));
  assert.equal(rows(h.mem()).length, 1, 'restored');
  shell.calls.at(-1).res(true); await settle();
  assert.match(h.last(), /^Imported: 1 leaves/);
});

test('N1: a failed import whose records were cleared is neither reported saved nor retried flush-only (clear saved, and clear failed)', async () => {
  for (const clearOk of [true, false]) {
    const shell = makeShell(); const h = load({ shell });
    h.ctx.__ev = pick(IMPORT); h.run('importJSON(__ev)'); shell.calls[0].res(false); await settle();
    h.getNode('clearConfirmInput').value = 'DELETE'; h.run('executeClearData()'); shell.calls[1].res(clearOk); await settle();
    assert.ok(!h.msgs().includes('Earlier import also saved.'));
    const asked = h.confirms.length;
    h.ctx.__ev = pick(IMPORT); h.run('importJSON(__ev)');
    assert.equal(h.confirms.length, asked + 1, 'a real import again (preview asked)');
    assert.equal(rows(h.mem()).length, 1);
  }
});

test('N1: an armed marker is disarmed by a removal (the same blackout can be added again)', async () => {
  const shell = makeShell(); const h = load({ shell });
  await armBlackout(h, shell);
  h.run(`removeEmployee(2)`); shell.calls.at(-1).res(true); await settle();
  h.run('addBlackout()');
  assert.equal(bkList(h).length, 2, 'not swallowed');
});

for (const [label, disarm] of [
  ['an edit of a form field', h => h.edit('bkFrom', DAY)],
  ['closing a window', h => h.run("closeOverlay('empOverlay')")],
  ['reopening a window', h => h.run("openOverlay('empOverlay')")],
  ['a month change', h => h.run('nextMonth()')],
  ['a shell day change', h => h.listeners['st-date']({ detail: todayLocal() })],
  ['30 seconds passing', h => h.run('for (var k in __lvFin) __lvFin[k].at -= 31000')]
]) {
  test(`N2: "Already saved" is disarmed by ${label}; the deliberate repeat is stored`, async () => {
    const shell = makeShell(); const h = load({ shell });
    await armBlackout(h, shell);
    disarm(h);
    h.run('addBlackout()');
    assert.ok(!h.msgs().includes('Already saved: blackout.'));
    assert.equal(bkList(h).length, 2);
  });
}

test('N2: without any of those, the unchanged form is still answered "Already saved" (M1 kept)', async () => {
  const shell = makeShell(); const h = load({ shell });
  await armBlackout(h, shell);
  h.run('addBlackout()');
  assert.equal(h.last(), 'Already saved: blackout.');
  assert.equal(bkList(h).length, 1);
});

test('N3: a failed approval whose row was then removed is not reported (neither "also saved" nor on an Approvals retry)', async () => {
  let shell = makeShell(); let h = withPending({ shell });
  h.run(`decideLeave('${DAY}','p1','approved')`); shell.calls[0].res(false); await settle();
  h.run(`removeLeave('${DAY}',0)`); shell.calls[1].res(true); await settle();
  assert.equal(h.last(), 'Leave removed');
  assert.ok(!h.msgs().some(m => /approval\/rejection also saved|Leave approved/.test(m)));

  shell = makeShell(); h = withPending({ shell });
  h.run(`decideLeave('${DAY}','p1','approved')`); shell.calls[0].res(false); await settle();
  h.run(`removeLeave('${DAY}',0)`); shell.calls[1].res(false); await settle();
  h.run('openApprovals()');
  assert.equal(shell.calls.length, 2, 'nothing left to retry: no flush');
  assert.ok(h.open('approvalsOverlay'));
  assert.ok(!h.msgs().some(m => m.startsWith('Leave approved')));
});

test('N4: two failed adds of the same kind are both kept: retry of the first is flush-only, and a later true flush names them', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillBk(h, 'Diwali'); h.run('addBlackout()'); shell.calls[0].res(false); await settle();
  fillBk(h, 'Holi'); h.run('addBlackout()'); shell.calls[1].res(false); await settle();
  assert.equal(bkList(h).length, 2);
  fillBk(h, 'Diwali'); h.run('addBlackout()');    // the first entry is still known: flush only
  assert.equal(bkList(h).length, 2, 'no duplicate of the first');
  shell.calls[2].res(false); await settle();
  fillEmp(h); h.run('addEmployee()'); shell.calls[3].res(true); await settle();
  assert.ok(h.msgs().includes('Earlier blackout also saved.'));

  const shell2 = makeShell(); const h2 = load({ shell: shell2 });
  fillLeave(h2); h2.run('submitLeave()'); shell2.calls[0].res(false); await settle();
  fillLeave(h2, { emp: 'e2' }); h2.run('submitLeave()'); shell2.calls[1].res(false); await settle();
  fillAg(h2); h2.run('submitAgenda()'); shell2.calls[2].res(true); await settle();
  assert.ok(h2.msgs().includes('Earlier leave request also saved.'), 'the first request is not forgotten');
  assert.equal(rows(h2.mem()).length, 2);
});
