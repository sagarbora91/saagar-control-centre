import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

/* Fix 2 rollout, QMS: a success message, form reset or modal close appears only after the shell store's flush() answered true.
   Harness (same style as the pilot test): the page's real inline script runs in a vm with a fake DOM that PARSES the HTML the
   page writes into its views and modal, so every redraw really replaces the controls (old ones become detached, typed values are
   lost as in a browser). A "tap" on a disabled or detached control does nothing. qms-policy.js and qms-persistence.js are the real files. */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAIL = 'Not saved yet. Keep the app open and try again.';
const FAIL_CHG = 'Change not saved yet. Keep the app open.';
const WAIT = 'Please wait, saving…';
const EOD_FAIL = 'Day close not saved yet. Keep the app open and tap "Save EOD again" on CRO Rotation.';
const KEY = 'retail_queue_management_v1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { await tick(); await tick(); };

const pageHtml = name => fs.readFileSync(path.join(root, 'www/modules', name, 'index.html'), 'utf8');
const HTML = pageHtml('qms');
const SRC = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n;\n');
const POLICY = fs.readFileSync(path.join(root, 'www/qms-policy.js'), 'utf8');
const PERSIST = fs.readFileSync(path.join(root, 'www/qms-persistence.js'), 'utf8');
const BODY_STATIC = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('<script>\n'));

function classList(init = []) {
  const s = new Set(init);
  return { add: (...c) => c.forEach(x => s.add(x)), remove: (...c) => c.forEach(x => s.delete(x)), toggle: (c, f) => ((f ?? !s.has(c)) ? s.add(c) : s.delete(c)), contains: c => s.has(c) };
}
function stub(id = '', extra = {}) {
  return {
    id, value: '', checked: false, disabled: false, textContent: '', className: '', innerHTML: '', type: 'text', placeholder: '',
    style: {}, dataset: {}, children: [], classList: classList(),
    setAttribute() {}, getAttribute() { return null; }, hasAttribute() { return false; }, addEventListener() {}, removeEventListener() {},
    appendChild(c) { return c; }, insertBefore(c) { return c; }, insertAdjacentHTML() {}, removeChild() {}, focus() {}, click() {}, scrollIntoView() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; },
    ...extra
  };
}
function parseControls(html) {
  const out = [];
  for (const m of String(html).matchAll(/<(button|input|select|textarea)\b([^>]*)>([^<]*)/g)) {
    const a = m[2];
    out.push({
      tag: m[1], type: (/\stype="([^"]*)"/.exec(a) || [])[1] || 'text', id: (/\sid="([^"]*)"/.exec(a) || [])[1] || '',
      onclick: (/onclick="([^"]*)"/.exec(a) || [])[1] || null, cro: (/data-cro="([^"]*)"/.exec(a) || [])[1] || null,
      checkedAttr: /\schecked(\s|>|$)/.test(a), label: m[3].trim(), disabled: /\sdisabled(\s|>|=|$)/.test(a), attached: true
    });
    out[out.length - 1].tpl = out[out.length - 1].disabled;
  }
  return out;
}
function makeStorage() {
  const m = new Map();
  return {
    failWrites: false, m,
    getItem(k) { return m.has(String(k)) ? m.get(String(k)) : null; },
    setItem(k, v) { if (this.failWrites) throw new Error('quota'); m.set(String(k), String(v)); },
    removeItem(k) { if (this.failWrites) throw new Error('quota'); m.delete(String(k)); },
    key(i) { return [...m.keys()][i] ?? null; },
    get length() { return m.size; }
  };
}
function makeShell({ hasFS = true } = {}) {
  const calls = [], posts = [];
  return {
    calls, posts,
    store: { flush() { const d = {}; d.promise = new Promise((res, rej) => { d.res = res; d.rej = rej; }); calls.push(d); return d.promise; }, _status() { return { hasFS }; } }
  };
}

const CONTAINERS = ['view-dashboard', 'view-rotation', 'view-entry', 'view-preclaim', 'view-live', 'view-followups', 'view-reports', 'view-settings', 'modalBody', 'modalFoot', 'historyBox'];
const LOCK_SEL = 'button, select, textarea, input';

function load({ shell = null, timeoutMs = 3000 } = {}) {
  const ls = makeStorage();
  const els = new Map();
  const listeners = {};
  const parsed = new Map();
  const staticCtl = parseControls(BODY_STATIC);
  const get = id => {
    if (!els.has(id)) {
      if (CONTAINERS.includes(id)) {
        const c = stub(id); let html = '';
        Object.defineProperty(c, 'innerHTML', {
          get() { return html; },
          set(v) {
            (parsed.get(id) || []).forEach(e => { e.attached = false; });
            parsed.delete(id); html = String(v);
            for (const m of html.matchAll(/\sid="([^"]+)"/g)) if (m[1] !== id) els.delete(m[1]);   /* a redraw replaces the fields: typed values are lost */
          }
        });
        els.set(id, c);
      } else els.set(id, stub(id, id === 'modalBackdrop' ? { classList: classList(['hidden']) } : {}));
    }
    return els.get(id);
  };
  const rendered = () => CONTAINERS.flatMap(cid => {
    if (!els.has(cid)) return [];
    if (!parsed.has(cid)) parsed.set(cid, parseControls(get(cid).innerHTML));
    return parsed.get(cid);
  });
  const document = {
    readyState: 'complete', hidden: false, body: stub('body'), documentElement: stub('html'), head: stub('head'), activeElement: null,
    getElementById: get, createElement: () => stub(), addEventListener() {},
    querySelector() { return stub(); },
    querySelectorAll(sel) {
      if (sel === LOCK_SEL) return [...staticCtl, ...rendered()];
      if (sel === '#orderEditor input:checked') return rendered().filter(e => e.cro && e.checkedAttr).map(e => ({ dataset: { cro: e.cro } }));
      return [];
    },
    title: ''
  };
  const win = {
    localStorage: ls, document, setTimeout, clearTimeout, setInterval() { return 0; }, clearInterval() {},
    addEventListener(t, fn) { listeners[t] = fn; }, removeEventListener() {}, confirm: () => true, alert() {}, prompt: () => '',
    navigator: {}, location: { href: 'https://localhost/', search: '', hash: '' }, history: { replaceState() {} },
    Promise, Blob, console: { log() {}, warn() {}, error() {} }, requestAnimationFrame(cb) { return setTimeout(cb, 0); },
    SaagarQmsView: { decorate() {} },
    SaagarModuleRuntime: { session: () => ({ ok: true, isOwner: true, isManager: true, role: 'Owner' }), targetOrigin: '*', printDocument() {} }
  };
  win.window = win; win.self = win; win.top = win;
  win.parent = shell ? { SaagarStore: shell.store, postMessage(m) { shell.posts.push(m); } } : win;
  if (timeoutMs) win.__ST_FLUSH_TIMEOUT_MS = timeoutMs;
  const ctx = vm.createContext(win);
  vm.runInContext(POLICY, ctx); vm.runInContext(PERSIST, ctx);
  win.SaagarModuleBridge = { qmsPolicy: win.SaagarQmsPolicy, qmsPersistence: win.SaagarQmsPersistence, legal: { captureIntake: () => ({ ok: true }), noticeText: () => '' } };
  vm.runInContext('var localStorage = window.localStorage;', ctx);
  vm.runInContext(SRC, ctx, { filename: 'qms.html' });
  const run = code => vm.runInContext(code, ctx);
  const h = { ctx, win, ls, get, run, listeners, staticCtl, rendered, shell };
  h.toast = () => get('toast').textContent;
  h.all = () => [...staticCtl, ...rendered()].filter(e => e.id !== 'st-v5-home-fab' && e.type !== 'hidden');
  h.tap = el => { if (!el || el.disabled || !el.attached || !el.onclick) return false; run(el.onclick.replace(/&#39;/g, "'")); return true; };
  h.find = pred => h.rendered().find(pred);
  h.stored = () => JSON.parse(ls.getItem(KEY) || 'null');
  h.modalOpen = () => !get('modalBackdrop').classList.contains('hidden');
  h.audits = action => run('state.audit').filter(a => a.action === action).length;
  h.set = vals => { for (const [k, v] of Object.entries(vals)) { if (typeof v === 'boolean') get(k).checked = v; else get(k).value = v; } };
  return h;
}

/* A day already in progress: rotation, one open lead, a follow-up and a pre-claim (seeded in memory, written by the first save). */
function seeded(opts) {
  const h = load(opts);
  h.run(`state.cros=[{id:'c1',name:'Asha',code:'C1',active:true},{id:'c2',name:'Ravi',code:'C2',active:true},{id:'c3',name:'Meera',code:'C3',active:true}];
    state.rotations.push({id:'r1',date:todayISO(),status:'Active',currentCroId:'c1',priorityCroId:null,turnEvents:[],
      items:[{croId:'c1',order:1,status:'Available',active:true},{croId:'c2',order:2,status:'Available',active:true}]});
    state.customers.push({id:'cust_seed01',queueNo:'Q-001',entryTime:new Date().toISOString(),businessDate:todayISO(),name:'Seed',mobile:'9876543210',
      visitType:'Purchase',status:'Allocated',assignedCroId:'c1',expectedCroId:'c1',attendStart:null,exitTime:null,outcome:null,notes:''});
    state.queueSeq[todayISO()]=1;
    state.followups.push({id:'fu_1',customerId:'cust_seed01',queueNo:'Q-001',customerName:'Seed',mobile:'9876543210',croId:'c1',dueDate:todayISO(),
      expectedValue:0,lastContactAt:null,contactCount:0,mode:'Phone Call',notes:'',status:'Pending',createdAt:new Date().toISOString()});
    state.preclaims.push({id:'pc_1',croId:'c2',customerName:'X',mobile:'9000000001',note:'',date:todayISO(),status:'Active',createdAt:new Date().toISOString()});
    renderAll();`);
  return h;
}
function walkin(h, vals = {}) {
  h.run("switchView('entry')");
  h.set({ noMobileChk: true, custName: 'Priya', ...vals });
}
const allLocked = h => h.all().every(e => e.disabled);
/* unlocked = the helper holds nothing and every control is back to what the page itself drew (e.g. Start stays disabled once attended) */
const noneLocked = h => h.run('ST_HELD.length') === 0 && h.all().every(e => !e.attached || e.disabled === e.tpl);

/* ===================== walk-in (the queue order) ===================== */
test('walk-in: "added" and the form reset wait for flush true; queue redrawn at once; everything locked while waiting', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  walkin(h);
  h.run('addCustomer()');
  assert.equal(h.stored().customers.length, 2, 'written at once');
  assert.equal(h.get('navBadgeLive').textContent, 2, 'queue badge redrawn at once');
  assert.equal(shell.calls.length, 1);
  assert.doesNotMatch(h.toast(), /added/);
  assert.equal(h.get('custName').value, 'Priya', 'typed walk-in stays on screen while waiting');
  assert.ok(allLocked(h), 'every control locked while waiting');
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Q-002 added.');
  assert.equal(h.get('custName').value, '', 'form reset after the real save');
  assert.equal(h.run('activeView'), 'live');
  assert.ok(noneLocked(h));
});

for (const [label, finish] of [['false', c => c.res(false)], ['reject', c => c.rej(new Error('blocked'))]]) {
  test(`walk-in: flush ${label} -> failure text, form kept, unlocked; same tap again only flushes (one visit, one queue number)`, async () => {
    const shell = makeShell(); const h = seeded({ shell });
    walkin(h);
    h.run('addCustomer()'); finish(shell.calls[0]); await settle();
    assert.equal(h.toast(), FAIL);
    assert.equal(h.get('custName').value, 'Priya');
    assert.ok(noneLocked(h));
    const seq = h.run('state.queueSeq[todayISO()]');
    h.run('addCustomer()');
    assert.equal(shell.calls.length, 2, 'second flush asked');
    assert.equal(h.run('state.customers.length'), 2, 'no second visit');
    assert.equal(h.run('state.queueSeq[todayISO()]'), seq, 'no second queue number');
    assert.equal(h.audits('customer.create'), 1);
    shell.calls[1].res(true); await settle();
    assert.equal(h.toast(), 'Q-002 added.');
    assert.equal(h.get('custName').value, '');
  });
}

test('walk-in: timeout (hook) -> failure text, unlocked; a late true is ignored', async () => {
  const shell = makeShell(); const h = seeded({ shell, timeoutMs: 40 });
  walkin(h);
  h.run('addCustomer()'); await sleep(100);
  assert.equal(h.toast(), FAIL);
  assert.ok(noneLocked(h));
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), FAIL);
  assert.equal(h.get('custName').value, 'Priya');
});

test('walk-in: double tap -> the Save button is locked, a forced second call says "Please wait" and adds nothing', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  walkin(h);
  const save = h.find(e => e.onclick === 'addCustomer()');
  assert.ok(h.tap(save));
  assert.equal(h.tap(h.find(e => e.onclick === 'addCustomer()')), false, 'button locked');
  h.run('addCustomer()');
  assert.equal(h.toast(), WAIT);
  assert.equal(h.run('state.customers.length'), 2);
  assert.equal(shell.calls.length, 1);
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Q-002 added.');
});

test('walk-in: a changed form after a failed save is a new walk-in, not a retry', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  walkin(h);
  h.run('addCustomer()'); shell.calls[0].res(false); await settle();
  h.set({ custName: 'Kiran' });
  h.run('addCustomer()');
  assert.equal(h.run('state.customers.length'), 3);
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Q-003 added.');
});

test('walk-in "Save, start & open outcome": the outcome modal opens only after the real save', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  walkin(h);
  h.run("addCustomer('outcome')");
  assert.equal(h.modalOpen(), false);
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Q-002 added — complete the outcome.');
  assert.equal(h.modalOpen(), true);
});

test('no parent store, and no file store -> messages in the same tick, nothing locked (old behaviour)', () => {
  for (const shell of [null, makeShell({ hasFS: false })]) {
    const h = seeded({ shell });
    walkin(h);
    h.run('addCustomer()');
    assert.equal(h.toast(), 'Q-002 added.');
    assert.ok(noneLocked(h));
    h.run("startAttend('cust_seed01')");
    assert.equal(h.toast(), 'Attendance started.');
    if (shell) assert.equal(shell.calls.length, 0);
  }
});

test('a failed write (storage throws) shows the existing save-failed text, asks no flush, shows no success', () => {
  const shell = makeShell(); const h = seeded({ shell });
  h.run("save('seed')");                       // write the seeded day to the fake storage (save() itself asks no flush)
  h.ls.failWrites = true;
  h.run("startAttend('cust_seed01')");
  assert.match(h.toast(), /Save failed/);
  assert.equal(shell.calls.length, 0);
  assert.equal(h.run("customerById('cust_seed01').attendStart"), null, 'memory reloaded from the stored state');
});

/* ===================== row / list actions (no retry: "Change not saved yet") ===================== */
const LIST = [
  ['start attend', "startAttend('cust_seed01')", 'Attendance started.'],
  ['exit', "markExit('cust_seed01')", 'Exit recorded.'],
  ['cancel pre-claim', "cancelPreclaim('pc_1')", 'Pre-claim cancelled.'],
  ['deactivate CRO', "toggleCro('c3')", 'Meera deactivated.'],
  ['move CRO', "moveCro('c2',-1)", null],
  ['remove CRO from today', "removeCroToday('c2')", null],
  ['follow-up contacted', "markFollowupContacted('fu_1')", 'Contact logged.'],
  ['follow-up done', "updateFollowup('fu_1','Done')", 'Follow-up updated.'],
  ['close EOD', 'closeEOD()', 'EOD closed.', EOD_FAIL],
  ['setting', "updateSetting('waitAlertMins','15')", null]
];
for (const [label, call, okText, failText = FAIL_CHG] of LIST) {
  test(`list action "${label}": message only after flush true; false -> "${failText}"`, async () => {
    for (const ok of [true, false]) {
      const shell = makeShell(); const h = seeded({ shell });
      h.get('toast').textContent = '';
      h.run(call);
      assert.equal(shell.calls.length, 1, 'one flush asked');
      assert.equal(h.toast(), '', 'nothing said before the real save');
      assert.ok(allLocked(h));
      shell.calls[0].res(ok); await settle();
      assert.ok(noneLocked(h));
      if (ok) assert.equal(h.toast(), okText || '');
      else assert.equal(h.toast(), failText);
    }
  });
}

test('EOD close: the share-summary question opens only after the real save', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  h.run('closeEOD()');
  assert.equal(h.modalOpen(), false);
  shell.calls[0].res(true); await settle();
  assert.equal(h.modalOpen(), true);
});

test('settings: updateSetting still returns the write result; reject -> change text', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  assert.equal(h.run("updateSetting('waitAlertMins','15')"), true);
  shell.calls[0].rej(new Error('blocked')); await settle();
  assert.equal(h.toast(), FAIL_CHG);
  assert.equal(h.run('state.settings.waitAlertMins'), 15, 'the change stays in memory and on screen');
});

/* ===================== modal / form actions (retry = flush only) ===================== */
const MODAL = [
  ['close lead (lost + follow-up)', h => { h.run("openCloseLead('cust_seed01')"); h.set({ closeOutcome: 'Non Purchase', fuReq: 'Yes' }); h.run('renderOutcomeFields()');
    h.set({ lostReasonCode: 'PRICE_ISSUE', lostReasonDetail: '', lostValue: '100', followDate: '2026-12-31', followExpectedValue: '', followMode: 'Phone Call', followNotes: '', closeNotes: '' }); },
    "confirmCloseLead('cust_seed01')", 'Lead closed.', h => h.audits('lead.close') * 100 + h.run('state.followups.length')],
  ['reassign', h => { h.run("manualReassign('cust_seed01')"); h.set({ reassignCro: 'c2', reassignReason: 'busy' }); },
    "confirmReassign('cust_seed01')", 'CRO reassigned.', h => h.audits('customer.reassign')],
  ['CRO status', h => { h.run("setCroStatus('c2')"); h.set({ croStatus: 'Washroom', croStatusNote: '' }); },
    "confirmCroStatus('c2')", 'Status updated.', h => h.audits('cro.status.update')],
  ['add CRO master', h => { h.run('addCroToMaster()'); h.set({ newCroName: 'Neha', newCroCode: '' }); },
    'saveNewCro()', 'CRO added.', h => h.run('state.cros.length')],
  ['edit CRO', h => { h.run("editCro('c2')"); h.set({ editCroName: 'Ravi K', editCroCode: 'C9' }); },
    "confirmEditCro('c2')", 'CRO updated.', h => h.audits('cro.edit')],
  ['add CRO to today', h => { h.run('openAddCroToRotation()'); h.set({ addTodayCro: 'c3' }); },
    'confirmAddCroToday()', 'CRO added to today.', h => h.run('currentRotation().items.length')],
  ['create rotation', h => { h.run('createRotation()'); },
    'confirmCreateRotation()', 'Rotation created.', h => h.run('state.rotations.length')],
  ['follow-up lost', h => { h.run("updateFollowup('fu_1','Lost')"); h.set({ fuLostReasonCode: 'PRICE_ISSUE', fuLostReasonDetail: '', fuLostValue: '0' }); },
    'confirmLostFollowupModal()', 'Follow-up marked lost.', h => h.audits('followup.lost')],
  ['follow-up converted', h => { h.run("updateFollowup('fu_1','Converted')"); h.set({ fuRecoveredValue: '500', fuRecoveredBill: '', fuConversionReasonCode: 'CUSTOMER_NEED_MET', fuConversionReasonDetail: '' }); },
    'confirmConvertFollowupModal()', 'Follow-up converted · ₹500', h => h.audits('followup.convert')]
];
for (const [label, open, call, okText, count] of MODAL) {
  test(`modal "${label}": modal closes and "${okText}" shows only after true; false keeps the modal; the same tap only flushes`, async () => {
    const shell = makeShell(); const h = seeded({ shell });
    open(h);
    assert.ok(h.modalOpen());
    const before = count(h);
    h.run(call);
    const after = count(h);
    assert.notEqual(after, before, 'written at once');
    assert.equal(shell.calls.length, 1);
    assert.ok(h.modalOpen(), 'modal stays open while waiting');
    assert.notEqual(h.toast(), okText);
    assert.ok(allLocked(h));
    shell.calls[0].res(false); await settle();
    assert.equal(h.toast(), FAIL);
    assert.ok(h.modalOpen(), 'modal kept after a failed save');
    assert.ok(noneLocked(h));
    h.run(call);
    assert.equal(count(h), after, 'retry wrote nothing new');
    assert.equal(shell.calls.length, 2, 'retry flushed again');
    shell.calls[1].res(true); await settle();
    assert.equal(h.toast(), okText);
    assert.equal(h.modalOpen(), false);
  });
}

test('skip turn: one turn event and one pointer move, even with a retry after a failed save', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  h.run("rotationItem(currentRotation(),'c1').status='Washroom'; state.customers[0].assignedCroId=null; state.customers[0].status='Waiting'");
  walkin(h);
  h.run('addCustomer()');                                   // c1 is off the floor -> the skip modal opens during the add
  assert.ok(h.modalOpen());
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Q-002 added.');
  h.set({ actualCro: '1', skipReason: 'Washroom', skipNote: '', nextOpp: false });
  h.run('confirmSkip()');
  const pointer = h.run('currentRotation().currentCroId');
  assert.equal(h.run('currentRotation().turnEvents.length'), 1);
  assert.notEqual(h.toast(), 'Skip recorded.');
  shell.calls[1].res(false); await settle();
  assert.equal(h.toast(), FAIL);
  assert.ok(h.modalOpen());
  h.run('confirmSkip()');
  assert.equal(h.run('currentRotation().turnEvents.length'), 1, 'no second turn event');
  assert.equal(h.run('currentRotation().currentCroId'), pointer, 'pointer not advanced twice');
  shell.calls[2].res(true); await settle();
  assert.equal(h.toast(), 'Skip recorded.');
  assert.equal(h.modalOpen(), false);
});

test('pre-claim: form kept while waiting and after a failure; cleared and "added" only after true; retry adds no second pre-claim', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  h.run("switchView('preclaim')");
  h.set({ pcCro: 'c1', pcName: 'Neha', pcMobile: '9000000002', pcNote: 'evening' });
  h.run('savePreclaim()');
  assert.equal(h.run('state.preclaims.length'), 2);
  assert.equal(h.get('pcName').value, 'Neha');
  shell.calls[0].res(false); await settle();
  assert.equal(h.toast(), FAIL);
  assert.equal(h.get('pcMobile').value, '9000000002');
  h.run('savePreclaim()');
  assert.equal(h.run('state.preclaims.length'), 2);
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Pre-claim added for Asha.');
  assert.equal(h.get('pcName').value, '');
});

/* ===================== busy gate ===================== */
test('busy gate: while a save waits every write entry says "Please wait" and changes nothing', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  h.run("startAttend('cust_seed01')");
  const snap = JSON.stringify(h.run('state'));
  for (const call of ["markExit('cust_seed01')", "openCloseLead('cust_seed01')", 'closeEOD()', 'addCustomer()', "toggleCro('c2')",
    "updateSetting('waitAlertMins','20')", 'createRotation()', 'resetDemo()', 'backupData()', "cancelPreclaim('pc_1')", "markFollowupContacted('fu_1')"]) {
    h.get('toast').textContent = '';
    h.run(call);
    assert.equal(h.toast(), WAIT, call);
  }
  assert.equal(JSON.stringify(h.run('state')), snap);
  assert.equal(h.modalOpen(), false);
  assert.equal(shell.calls.length, 1);
  assert.equal(h.tap(h.staticCtl.find(e => e.onclick === "switchView('live')")), false, 'nav buttons locked too');
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'Attendance started.');
});

test('busy gate: controls drawn during the wait (45 s refresh, a date change) are locked too', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  h.run("switchView('live')");
  h.run("startAttend('cust_seed01')");
  h.run('renderAll()');                                     // what the idle refresh and the st-date event do
  assert.ok(h.rendered().filter(e => e.attached).every(e => e.disabled));
  shell.calls[0].res(true); await settle();
  assert.ok(noneLocked(h));
});

/* ===================== data actions ===================== */
test('reset: "System reset." only after true; a failed write keeps the stored data and says the change was not saved', async () => {
  let shell = makeShell(); let h = seeded({ shell });
  h.run("save('seed')");
  h.run('resetDemo()');
  assert.equal(h.stored().customers.length, 0);
  assert.notEqual(h.toast(), 'System reset.');
  shell.calls[0].res(true); await settle();
  assert.equal(h.toast(), 'System reset.');

  shell = makeShell(); h = seeded({ shell });
  h.run("save('seed')");
  h.ls.failWrites = true;
  h.run('resetDemo()');
  assert.equal(h.toast(), FAIL_CHG);
  assert.equal(h.run('state.customers.length'), 1, 'memory reloaded from the stored data');
  assert.equal(shell.calls.length, 0, 'no flush for a failed write');
});

test('restore: "Backup restored." only after true; false -> failure text', async () => {
  for (const ok of [true, false]) {
    const shell = makeShell(); const h = seeded({ shell });
    const backup = JSON.stringify({ settings: { storeName: 'B' }, customers: [], rotations: [], followups: [], audit: [] });
    h.win.FileReader = function () { this.readAsText = () => { this.result = backup; this.onload(); }; };
    h.run('restoreData({})');
    assert.equal(h.stored().settings.storeName, 'B');
    assert.notEqual(h.toast(), 'Backup restored.');
    shell.calls[0].res(ok); await settle();
    assert.equal(h.toast(), ok ? 'Backup restored.' : FAIL);
  }
});

test('backup: the share goes out at once (the backup is the safety net); a failed marker save says so', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  h.run('backupData()');
  assert.equal(shell.posts.filter(p => p.type === 'ST_SHARE').length, 1);
  shell.calls[0].res(false); await settle();
  assert.equal(h.toast(), FAIL_CHG);
});

/* ===================== source checks ===================== */
test('the Fix 2 helper text is byte-identical to the grooming and planning pilot pages and ES5', () => {
  const grab = html => { const a = html.indexOf('/* DURABILITY (Fix 2)'); const m = '  return true;\n}\n'; const b = html.indexOf(m, html.indexOf('function stSaved')) + m.length; return html.slice(a, b); };
  const q = grab(HTML);
  assert.ok(q.length > 2500);
  assert.equal(q, grab(pageHtml('grooming')));
  assert.equal(q, grab(pageHtml('planning')));
  assert.doesNotMatch(q, /=>|\blet\b|\bconst\b|`|innerHTML/);
});

test('every save() call site in the page waits for the real save (none shows a message straight after save)', () => {
  const sites = [...SRC.matchAll(/save\('([a-z.]+)'/g)].map(m => m[1]);
  assert.equal(sites.length, 22);
  for (const action of sites) {
    const at = SRC.indexOf(`save('${action}'`);
    const tail = SRC.slice(at, SRC.indexOf('\nfunction ', at));
    assert.match(tail, /qmsSaved\(/, action + ' must go through qmsSaved');
  }
  assert.equal((SRC.match(/localStorage\.setItem\(/g) || []).length, 4, 'no new direct setItem call');
});

/* The existing D2/S04 tests run single page functions without the helper: the call sites must fall back to the old same-tick behaviour. */
function functionSource(name) {
  const start = SRC.indexOf(`function ${name}(`);
  return SRC.slice(start, SRC.indexOf('\nfunction ', start + 9));
}
test('single functions run without the helper keep their old same-tick behaviour (existing tests run them this way)', () => {
  const toasts = [];
  const g = vm.createContext({ qmsSyncRole() {}, isPast: () => false, toast: (m, t) => toasts.push(m) });
  vm.runInContext(functionSource('guardPast') + ';this.go=guardPast;', g);
  assert.equal(g.go(), true);

  const s = vm.createContext({ state: { settings: {} }, guardPast: () => true, requireSM: () => true, qmsCleanSetting: (k, v) => ({ ok: true, value: v }), save: () => true });
  vm.runInContext(functionSource('updateSetting') + ';this.go=updateSetting;', s);
  assert.equal(s.go('waitAlertMins', 15), true);

  let closes = 0;
  const c = { id: 'k1', queueNo: 'Q-001', mobile: '' };
  const vals = { closeOutcome: 'Service', fuReq: 'No', jobCardNo: 'J1', serviceType: 'Repair', deliveryDate: '', advance: '', closeNotes: '' };
  const l = vm.createContext({ state: { settings: { requireJobForService: true }, followups: [] }, role: 'SM', $: id => ({ value: vals[id] ?? '' }),
    guardWrite: () => true, customerById: () => c, tryFillFromWaiting() {}, save: () => true, closeModal: () => { closes++; }, toast: m => toasts.push(m) });
  vm.runInContext(functionSource('confirmCloseLead') + ';this.go=confirmCloseLead;', l);
  l.go('k1');
  assert.equal(closes, 1);
  assert.equal(toasts.at(-1), 'Lead closed.');
});

/* ===================== Round 2 (audit S) ===================== */
/* M1: an edit made after a failed save is applied to the SAME record (no second record, event or audit line) and saved; never dropped. */
const M1 = [
  ['close lead', h => { h.run("openCloseLead('cust_seed01')"); h.set({ closeOutcome: 'Non Purchase', fuReq: 'Yes' }); h.run('renderOutcomeFields()');
    h.set({ lostReasonCode: 'PRICE_ISSUE', lostReasonDetail: '', lostValue: '100', followDate: '2026-12-31', followExpectedValue: '', followMode: 'Phone Call', followNotes: '', closeNotes: '' }); },
    "confirmCloseLead('cust_seed01')", h => h.set({ lostValue: '500' }), 'Lead closed.',
    h => { assert.equal(h.stored().customers.find(c => c.id === 'cust_seed01').lostValue, 500);
      assert.equal(h.stored().followups.length, 2, 'one new follow-up, not two'); assert.equal(h.stored().followups[1].expectedValue, 500);
      assert.equal(h.stored().audit.filter(a => a.action === 'lead.close').length, 1); }],
  ['skip', h => { h.run("rotationItem(currentRotation(),'c1').status='Washroom'; state.customers[0].assignedCroId=null; state.customers[0].status='Waiting'");
    h.run("openSkipTurn('cust_seed01','c1')"); h.set({ actualCro: '1', skipReason: 'Washroom', skipNote: '', nextOpp: false }); },
    'confirmSkip()', h => h.set({ skipReason: 'Other', skipNote: 'stock count' }), 'Skip recorded.',
    h => { const rot = h.stored().rotations[0]; assert.equal(rot.turnEvents.length, 1, 'one turn event');
      assert.equal(rot.turnEvents[0].reason, 'Other'); assert.equal(rot.turnEvents[0].note, 'stock count');
      assert.equal(rot.currentCroId, 'c1', 'pointer moved once (c2 -> c1), not twice');
      assert.equal(h.stored().audit.filter(a => a.action === 'turn.skip').length, 1); }],
  ['follow-up lost', h => { h.run("updateFollowup('fu_1','Lost')"); h.set({ fuLostReasonCode: 'PRICE_ISSUE', fuLostReasonDetail: '', fuLostValue: '0' }); },
    'confirmLostFollowupModal()', h => h.set({ fuLostValue: '250' }), 'Follow-up marked lost.',
    h => { assert.equal(h.stored().followups[0].lostValue, 250); assert.equal(h.stored().audit.filter(a => a.action === 'followup.lost').length, 1); }],
  ['follow-up converted', h => { h.run("updateFollowup('fu_1','Converted')"); h.set({ fuRecoveredValue: '500', fuRecoveredBill: '', fuConversionReasonCode: 'CUSTOMER_NEED_MET', fuConversionReasonDetail: '' }); },
    'confirmConvertFollowupModal()', h => h.set({ fuRecoveredValue: '700' }), 'Follow-up converted · ₹700',
    h => { assert.equal(h.stored().followups[0].recoveredValue, 700); assert.equal(h.stored().audit.filter(a => a.action === 'followup.convert').length, 1); }],
  ['reassign (reason edited)', h => { h.run("manualReassign('cust_seed01')"); h.set({ reassignCro: 'c2', reassignReason: 'busy' }); },
    "confirmReassign('cust_seed01')", h => h.set({ reassignReason: 'on leave' }), 'CRO reassigned.',
    h => { const a = h.stored().audit.filter(x => x.action === 'customer.reassign'); assert.equal(a.length, 1); assert.equal(a[0].details.reason, 'on leave'); }]
];
for (const [label, open, call, edit, okText, check] of M1) {
  test(`M1 ${label}: edit after a failed save is written to the same record and saved, not dropped`, async () => {
    const shell = makeShell(); const h = seeded({ shell });
    open(h);
    h.run(call);
    shell.calls[0].res(false); await settle();
    assert.equal(h.toast(), FAIL);
    assert.ok(h.modalOpen());
    edit(h);
    h.run(call);
    assert.equal(shell.calls.length, 2);
    shell.calls[1].res(true); await settle();
    assert.equal(h.toast(), okText);
    assert.equal(h.modalOpen(), false);
    check(h);
  });
}

test('M2: after a failed walk-in, leaving the form forgets the retry; the same details typed again are a NEW visit with its own queue number', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  walkin(h);
  h.run('addCustomer()'); shell.calls[0].res(false); await settle();
  assert.equal(h.run('__qmsPend.length'), 1);
  h.run("switchView('live')"); h.run("switchView('entry')");
  assert.equal(h.run('__qmsPend.length'), 0, 'left the form: nothing pending');
  walkin(h);
  h.run('addCustomer()');
  assert.equal(h.run('state.customers.length'), 3, 'second walk-in written');
  assert.equal(h.run('state.customers[2].queueNo'), 'Q-003');
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Q-003 added.');
  assert.equal(h.stored().customers.length, 3, 'the first visit is carried by this save');
});

test('M2: a rebuilt entry form (date change, redraw) and a cancelled modal also forget the retry', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  walkin(h);
  h.run('addCustomer()'); shell.calls[0].res(false); await settle();
  h.run('renderAll()');
  assert.equal(h.run('__qmsPend.length'), 0);
  h.run("setCroStatus('c2')"); h.set({ croStatus: 'Washroom', croStatusNote: '' });
  h.run("confirmCroStatus('c2')"); shell.calls[1].res(false); await settle();
  assert.equal(h.run('__qmsPend.length'), 1);
  h.run('closeModal()');
  assert.equal(h.run('__qmsPend.length'), 0);
});

test('L2: a second keyed failure keeps the first; retrying the first still only flushes', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  h.run("markFollowupContacted('fu_1')"); shell.calls[0].res(false); await settle();
  h.run("moveCro('c2',-1)"); shell.calls[1].res(false); await settle();
  assert.equal(h.run('__qmsPend.length'), 2);
  h.run("markFollowupContacted('fu_1')");
  assert.equal(h.run("state.followups[0].contactCount"), 1);
  assert.equal(shell.calls.length, 3);
  shell.calls[2].res(true); await settle();
  assert.equal(h.toast(), 'Contact logged.');
  assert.equal(h.run('__qmsPend.length'), 0, 'a true save makes everything durable');
});

test('L3: contacted / move / toggle tapped again after a failed save do not count twice, move again or revert', async () => {
  for (const [call, read, want] of [
    ["markFollowupContacted('fu_1')", 'state.followups[0].contactCount', 1],
    ["moveCro('c2',-1)", "rotationItem(currentRotation(),'c2').order", 1],
    ["toggleCro('c3')", "state.cros.find(c=>c.id==='c3').active", false]]) {
    const shell = makeShell(); const h = seeded({ shell });
    h.run(call); shell.calls[0].res(false); await settle();
    assert.equal(h.toast(), FAIL_CHG);
    h.run(call);
    assert.equal(h.run(read), want, call);
    assert.equal(h.audits(h.run('state.audit[0].action')), 1, call + ': one audit line');
    shell.calls[1].res(true); await settle();
    assert.equal(h.run(read), want, call);
  }
});

test('L4: a failed EOD close says how to retry and shows a reachable "Save EOD again" that only flushes', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  h.run("switchView('rotation')");
  h.run('closeEOD()'); shell.calls[0].res(false); await settle();
  assert.equal(h.toast(), EOD_FAIL);
  const again = h.find(e => e.attached && e.onclick === 'closeEOD()');
  assert.equal(again.label, 'Save EOD again');
  assert.equal(again.disabled, false);
  h.run("switchView('live')"); h.run("switchView('rotation')");
  assert.equal(h.find(e => e.attached && e.onclick === 'closeEOD()').label, 'Save EOD again', 'still reachable after leaving the screen');
  assert.ok(h.tap(h.find(e => e.attached && e.onclick === 'closeEOD()')));
  assert.equal(shell.calls.length, 2, 'flush asked again');
  assert.equal(h.audits('eod.close'), 1, 'no second write');
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'EOD closed.');
  assert.ok(h.modalOpen(), 'share question after the real save');
  const btn = h.find(e => e.attached && e.onclick === 'closeEOD()');
  assert.equal(btn.label, 'Close EOD'); assert.equal(btn.disabled, true);
});

/* ===================== Round 3 (re-audit: N1, N2, L8) ===================== */
function closeForm(h, lostValue, fu) {
  h.run("openCloseLead('cust_seed01')"); h.set({ closeOutcome: 'Non Purchase', fuReq: fu ? 'Yes' : 'No' }); h.run('renderOutcomeFields()');
  h.set({ lostReasonCode: 'PRICE_ISSUE', lostReasonDetail: '', lostValue: String(lostValue), closeNotes: '', followDate: '2026-12-31', followExpectedValue: '', followMode: 'Phone Call', followNotes: '' });
}
const memStatus = h => h.run("customerById('cust_seed01').status");
const storedStatus = h => h.stored().customers.find(c => c.id === 'cust_seed01').status;

test('N1 (auditor probe A): the edited retry\'s write throws -> memory = storage, the entry is kept, the next tap is still an edit of the same record', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  h.run("save('seed')");
  closeForm(h, 100, true);
  h.run("confirmCloseLead('cust_seed01')"); shell.calls[0].res(false); await settle();
  h.set({ lostValue: '500' });
  h.ls.failWrites = true; h.run("confirmCloseLead('cust_seed01')"); h.ls.failWrites = false;
  assert.match(h.toast(), /Save failed/);
  assert.equal(h.run('state.followups.length'), 2, 'memory holds the first attempt (as storage does)');
  assert.equal(JSON.stringify(h.run('state')), JSON.stringify(h.stored()), 'memory equals storage');
  assert.equal(h.run('JSON.stringify(__qmsPend.map(p=>p.key))'), '["close:cust_seed01"]', 'entry kept');
  assert.ok(h.modalOpen());
  h.run("confirmCloseLead('cust_seed01')");
  assert.equal(shell.calls.length, 2);
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Lead closed.');
  assert.equal(h.stored().followups.length, 2, 'one follow-up for this close, not two');
  assert.equal(h.stored().audit.filter(a => a.action === 'lead.close').length, 1);
  assert.equal(h.stored().customers.find(c => c.id === 'cust_seed01').lostValue, 500);
});

test('N2 (auditor probe D): a validation stop on the edited retry changes nothing in memory and keeps the entry', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  closeForm(h, 100);
  h.run("confirmCloseLead('cust_seed01')"); shell.calls[0].res(false); await settle();
  h.set({ lostReasonCode: '' });
  h.run("confirmCloseLead('cust_seed01')");
  assert.equal(h.toast(), 'Select why the opportunity was lost.');
  assert.equal(memStatus(h), 'Closed');
  assert.equal(storedStatus(h), 'Closed');
  assert.equal(JSON.stringify(h.run('state')), JSON.stringify(h.stored()), 'memory equals storage');
  assert.equal(h.run('__qmsPend.length'), 1, 'entry kept');
  assert.equal(shell.calls.length, 1, 'nothing written, nothing flushed');
  h.set({ lostReasonCode: 'PRICE_ISSUE', lostValue: '300' });          // corrected edit: same record
  h.run("confirmCloseLead('cust_seed01')");
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Lead closed.');
  assert.equal(h.stored().customers.find(c => c.id === 'cust_seed01').lostValue, 300);
  assert.equal(h.stored().audit.filter(a => a.action === 'lead.close').length, 1);
});

test('N2: a validation stop, then the ORIGINAL form again, is a flush-only retry', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  closeForm(h, 100);
  h.run("confirmCloseLead('cust_seed01')"); shell.calls[0].res(false); await settle();
  h.set({ lostReasonCode: '' }); h.run("confirmCloseLead('cust_seed01')");
  h.set({ lostReasonCode: 'PRICE_ISSUE' }); h.run("confirmCloseLead('cust_seed01')");
  assert.equal(h.audits('lead.close'), 1);
  assert.equal(shell.calls.length, 2);
  shell.calls[1].res(true); await settle();
  assert.equal(h.toast(), 'Lead closed.');
});

test('L8 (auditor probe C): a fresh list withdraws "Save EOD again"; a later Close EOD really closes the new list', async () => {
  const shell = makeShell(); const h = seeded({ shell });
  h.run("switchView('rotation')");
  h.run('closeEOD()'); shell.calls[0].res(false); await settle();
  assert.equal(h.find(e => e.attached && e.onclick === 'closeEOD()').label, 'Save EOD again');
  h.run('createRotation()'); h.run('confirmCreateRotation()'); shell.calls[1].res(false); await settle();
  assert.equal(h.run("state.rotations.filter(r=>r.status==='Active').length"), 1);
  assert.equal(h.run("qmsPendAt('eod')"), -1, 'EOD retry withdrawn');
  const btn = h.find(e => e.attached && e.onclick === 'closeEOD()');
  assert.equal(btn.label, 'Close EOD');
  h.run('closeEOD()');
  assert.equal(h.audits('eod.close'), 2, 'a real second close (of the fresh list), not a flush of the old one');
  shell.calls[2].res(true); await settle();
  assert.equal(h.toast(), 'EOD closed.');
  assert.equal(h.run("state.rotations.filter(r=>r.status==='Active').length"), 0, 'the message is true: no active list remains');
});

test('every page function that calls qmsTry is wrapped so its attempt settles on every exit', () => {
  const names = new Set();
  for (const m of SRC.matchAll(/\nfunction (\w+)\([^]*?(?=\nfunction |$)/g)) if (/qmsTry\(/.test(m[0]) && !/^(qmsTry|stSaved)$/.test(m[1])) names.add(m[1]);
  const wrapped = JSON.parse(/\[('confirmCreateRotation'[^\]]*)\]\.forEach\(function\(n\)\{window\[n\]=qmsGuardExit/.exec(SRC)[0].replace(/\]\.forEach[\s\S]*/, ']').replace(/'/g, '"'));
  assert.deepEqual([...names].sort(), [...wrapped].sort());
});
