import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { buildContext, run as runIn } from './lib/fix-s11-extract.mjs';

/* Fix 2 rollout, Tax (Compliance Operating System). Tax shows no "Saved" message (owner decision open), so the signs of
   success that must wait for flush() === true are: the firm form clearing, the obligation form clearing, and the filing
   form ("Filed on / Notes / Evidence / Reviewer / Files") closing with the card turning "✓ Filed" plus the file upload.
   Harness in the style of tests/svc2-fix2-saved-waits-pilot.test.mjs: the page's real inline script runs in a vm; the fake
   DOM PARSES the HTML the page writes into its list containers, so a redraw really replaces the controls; a "tap" on a
   disabled or detached control does nothing. */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAIL = 'Not saved yet. Keep the app open and try again.';
const FAIL_CHG = 'Change not saved yet. Keep the app open.';
const WAIT = 'Please wait, saving…';
const KEY = 'taxcal_v2';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { await tick(); await tick(); };

const PAGE = fs.readFileSync(path.join(root, 'www/modules/tax/index.html'), 'utf8');
const SCRIPT = [...PAGE.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n;\n');
const BODY_STATIC = PAGE.slice(PAGE.indexOf('<body'), PAGE.indexOf('<script>'));

function stub(extra = {}) {
  return {
    value: '', checked: false, disabled: false, textContent: '', className: '', id: '', innerHTML: '', type: 'text',
    style: {}, dataset: {}, children: [], files: null,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {}, getAttribute() { return null; }, addEventListener() {}, removeEventListener() {},
    appendChild(c) { return c; }, removeChild() {}, focus() {}, click() {}, scrollIntoView() {},
    querySelector() { return stub(); }, querySelectorAll() { return []; }, closest() { return null; },
    ...extra
  };
}
const unq = s => String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function parseControls(html) {
  const out = [];
  for (const m of String(html).matchAll(/<(button|input|select)\b([^>]*)>([^<]*)/g)) {
    const a = m[2];
    const at = n => { const r = new RegExp('\\s' + n + '="([^"]*)"').exec(a); return r ? unq(r[1]) : null; };
    out.push({ tag: m[1], type: at('type') || 'text', id: at('id') || '', onclick: at('onclick'), action: at('data-action'),
      args: at('data-saagar-args'), cls: at('class') || '', label: m[3].trim(), disabled: /\sdisabled(\s|>|$)/.test(a), attached: true });
  }
  return out;
}
function makeContainer(id, onReset) {
  const c = stub({ id });
  let html = '', parsed = null;
  c.sets = 0;
  Object.defineProperty(c, 'innerHTML', {
    get() { return html; },
    set(v) { if (parsed) parsed.forEach(e => { e.attached = false; }); parsed = null; html = String(v); c.sets++; if (onReset) onReset(); }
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
    removeItem(k) { if (this.failWrites) throw new Error('quota'); m.delete(k); },
    key(i) { return [...m.keys()][i] ?? null; },
    get length() { return m.size; }
  };
}
function makeShell({ hasFS = true } = {}) {
  const calls = [];
  return { calls, store: { flush() { const d = {}; d.promise = new Promise((res, rej) => { d.res = res; d.rej = rej; }); calls.push(d); return d.promise; }, _status() { return { hasFS }; } } };
}
const MONTHS = ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'January', 'February', 'March'];
const CAPTURE = ['ddate-', 'dnotes-', 'devidence-', 'dreview-', 'evfiles-'];

function load({ shell = null, timeoutMs = 0, seed = null } = {}) {
  const ls = makeStorage();
  if (seed) ls.setItem(KEY, JSON.stringify(seed));
  const els = new Map();
  const evAdds = [], purges = [], docL = {};
  let policy = {};
  const containers = ['content', 'dash-content', 'firm-list', 'master-list', 'ac-body'];
  const get = id => {
    if (!els.has(id)) {
      if (containers.includes(id)) els.set(id, makeContainer(id, id === 'content' ? () => { for (const k of [...els.keys()]) if (CAPTURE.some(p => k.startsWith(p))) els.delete(k); } : null));
      else els.set(id, stub({ id }));
    }
    return els.get(id);
  };
  /* static controls of the page (header pickers and buttons, firm and obligation forms) */
  const staticCtl = parseControls(BODY_STATIC).map(c => (c.id ? Object.assign(get(c.id), { tag: c.tag, type: c.type, onclick: c.onclick, action: c.action, attached: true }) : c));
  const monthBoxes = MONTHS.map(m => stub({ value: m, type: 'checkbox', className: 'mf-month-cb', attached: true }));
  const rendered = () => containers.flatMap(c => get(c).controls());
  const document = {
    readyState: 'complete', body: stub(), documentElement: stub(), head: stub(),
    getElementById: get, createElement: () => stub(), addEventListener(t, fn) { docL[t] = fn; },
    querySelector(sel) { if (!els.has(sel)) els.set(sel, stub()); return els.get(sel); },
    querySelectorAll(sel) {
      if (sel === 'button, select, textarea, input') return [...staticCtl, ...monthBoxes, ...rendered()];
      if (sel === '.mf-month-cb') return monthBoxes;
      return [];
    },
    title: ''
  };
  const evidence = {
    add(k, files) { evAdds.push({ k, n: files.length }); return Promise.resolve(files.length); },
    list() { return Promise.resolve([]); }, count() { return Promise.resolve(0); },
    del() { return Promise.resolve(); }, delByMatch(p) { purges.push(p); }, open() {}
  };
  const win = {
    localStorage: ls, document, setTimeout, clearTimeout, setInterval() { return 0; }, clearInterval() {},
    scrollTo() {}, addEventListener() {}, removeEventListener() {}, confirm: () => true, alert() {}, prompt: () => '',
    navigator: {}, location: { href: 'https://localhost/', search: '', hash: '' }, history: { replaceState() {} },
    console: { log() {}, warn() {}, error() {} }, requestAnimationFrame(cb) { return setTimeout(cb, 0); },
    SaagarRenderedComponents: {
      encodeArgs: v => JSON.stringify(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;'),
      createPolicy(map) { policy = map; return {}; }, observe() {}, connect() {}
    },
    SaagarModuleBridge: { evidence },
    SaagarModuleRuntime: { printDocument() {}, targetOrigin: '*' }
  };
  win.window = win; win.self = win; win.top = win;
  win.parent = shell ? { SaagarStore: shell.store } : win;
  if (timeoutMs) win.__ST_FLUSH_TIMEOUT_MS = timeoutMs;
  const ctx = vm.createContext(win);
  vm.runInContext('var localStorage = window.localStorage;', ctx);
  vm.runInContext(SCRIPT, ctx, { filename: 'tax.html' });
  const run = code => vm.runInContext(code, ctx);
  const h = { ctx, win, ls, get, run, staticCtl, monthBoxes, rendered, evAdds, purges, docL, toast: () => get('tax-st-toast').textContent };
  h.state = () => JSON.parse(ls.getItem(KEY) || '{}');
  h.st = oc => staticCtl.find(c => c.onclick === oc);
  h.all = () => [...staticCtl, ...rendered()];
  h.tap = el => {
    if (!el || el.disabled || !el.attached) return false;
    if (el.onclick) run(el.onclick);
    else { const p = policy[el.action]; run(p.handler + '.apply(null,' + (el.args || '[]') + ')'); }
    return true;
  };
  h.find = pred => h.rendered().find(pred);
  return h;
}
const allLocked = h => h.all().filter(e => e.id !== 'st-v5-home-fab' && e.type !== 'hidden' && !e.wasDisabled).every(e => e.disabled);
const noneLocked = h => h.all().filter(e => !(e.tag === 'button' && e.cls && /done-btn/.test(e.cls) && e.disabled)).every(e => !e.disabled);

function fillFirm(h, name = 'Saagar Traders') {
  h.get('ff-name').value = name; h.get('ff-pan').value = ''; h.get('ff-gstin').value = '';
  h.get('ff-entity').value = 'proprietorship'; h.get('ff-type').value = 'regular'; h.get('ff-emp').value = 'yes';
  h.get('ff-qrmp').checked = false; h.get('ff-notes').value = 'note';
}
const SEED = { firms: [{ id: 'firm_1', name: 'Alpha', type: 'regular', entity: 'proprietorship' }, { id: 'firm_2', name: 'Beta', type: 'regular', entity: 'proprietorship' }], activeFirmId: 'firm_1', fyStartYear: 2026, compliance: {}, custom: [], archived: [] };
const seedCopy = () => JSON.parse(JSON.stringify(SEED));
/* load with two firms; the page's own render-time write (due dates) needs no wait, so no flush is pending at the start */
function withFirms(opts = {}) { return load({ ...opts, seed: seedCopy() }); }
function firstItem(h) { return h.run('getVisibleItems(getMonthItems(curMonth)).filter(i=>!isItemNA(i.id)&&!isItemDone(i.id))[0].id'); }
function fillFiling(h, id) {
  h.get('dnotes-' + id).value = 'ACK-123'; h.get('devidence-' + id).value = 'challan.pdf'; h.get('dreview-' + id).value = 'CA';
  h.get('evfiles-' + id).files = [{ name: 'a.pdf', size: 3 }];
}
const rec = (h, id) => ((h.state().compliance || {}).firm_1 || {})['2026']?.[id];
const memRec = (h, id) => h.run(`getItemRecord(${JSON.stringify(id)})`);

/* ================= the page itself ================= */
test('tax: helper text is identical to the pilot pages; Tax still has no "Saved" message of its own', () => {
  const ex = s => { const a = s.indexOf('/* DURABILITY (Fix 2)'); const e = s.indexOf('return true;\n}', a) + 'return true;\n}'.length; return s.slice(a, e); };
  const planning = fs.readFileSync(path.join(root, 'www/modules/planning/index.html'), 'utf8');
  assert.ok(ex(PAGE).length > 3000);
  assert.equal(ex(PAGE), ex(planning));
  assert.doesNotMatch(SCRIPT, /\btoast\(\s*['"`]/, 'no direct toast("…") call: only the helper speaks');
  assert.doesNotMatch(SCRIPT.replace(/\/\*[\s\S]*?\*\//g, ''), /['"`]Saved/, 'no "Saved" text in code (comments ignored)');
  assert.match(SCRIPT, /function saveState\(\)\{\s*try \{ localStorage\.setItem\('taxcal_v2', JSON\.stringify\(STATE\)\); return true; \} catch\(e\)\{ return false; \}/);
});

/* ================= firm form ================= */
test('firm: list shows the firm at once; form clears only after flush true; everything locked meanwhile', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillFirm(h);
  assert.ok(h.tap(h.st('saveFirm()')));
  assert.equal(h.state().firms.length, 1);
  assert.match(h.get('firm-list').innerHTML, /Saagar Traders/);
  assert.equal(h.get('ff-name').value, 'Saagar Traders', 'form kept while waiting');
  assert.equal(shell.calls.length, 1, 'one wait for the firm and the first-firm switch together');
  assert.ok(allLocked(h), 'every control locked while waiting');
  assert.equal(h.toast(), '');
  shell.calls[0].res(true); await settle();
  assert.equal(h.get('ff-name').value, '', 'form cleared after the real save');
  assert.equal(h.get('ff-title').textContent, '+ Add New Firm');
  assert.equal(h.toast(), '', 'no new success message');
  assert.ok(noneLocked(h));
});

for (const [label, settleFn] of [['false', c => c.res(false)], ['reject', c => c.rej(new Error('blocked'))]]) {
  test(`firm: flush ${label}: failure text, form kept, retry updates the same firm (no duplicate)`, async () => {
    const shell = makeShell(); const h = load({ shell });
    fillFirm(h); h.run('saveFirm()'); settleFn(shell.calls[0]); await settle();
    assert.equal(h.toast(), FAIL);
    assert.equal(h.get('ff-name').value, 'Saagar Traders');
    assert.equal(h.get('ff-notes').value, 'note');
    assert.ok(noneLocked(h));
    h.run('saveFirm()');
    assert.equal(h.state().firms.length, 1, 'retry is an update, not a second firm');
    shell.calls[1].res(true); await settle();
    assert.equal(h.get('ff-name').value, '');
    assert.equal(h.state().firms.length, 1);
  });
}

test('firm: timeout (hook) shows the failure, keeps the form, unlocks; a late true is ignored', async () => {
  const shell = makeShell(); const h = load({ shell, timeoutMs: 40 });
  fillFirm(h); h.run('saveFirm()'); await sleep(100);
  assert.equal(h.toast(), FAIL);
  assert.ok(noneLocked(h));
  shell.calls[0].res(true); await settle();
  assert.equal(h.get('ff-name').value, 'Saagar Traders');
  assert.equal(h.toast(), FAIL);
});

test('firm: double tap gives one firm and one wait; Cancel/close/edit are refused while waiting', async () => {
  const shell = makeShell(); const h = load({ shell });
  fillFirm(h);
  const save = h.st('saveFirm()');
  assert.ok(h.tap(save));
  assert.equal(h.tap(save), false, 'the Save button is locked');
  h.run('saveFirm()');                                   // forced second call
  assert.equal(h.toast(), WAIT);
  for (const c of ['resetFirmForm()', 'closeFirmModal()', "editFirm(STATE.firms[0].id)"]) { h.get('tax-st-toast').textContent = ''; h.run(c); assert.equal(h.toast(), WAIT, c); }
  assert.equal(h.get('ff-name').value, 'Saagar Traders');
  assert.equal(h.state().firms.length, 1);
  assert.equal(shell.calls.length, 1);
  shell.calls[0].res(true); await settle();
  assert.equal(h.get('ff-name').value, '');
});

test('firm: a throwing write (was swallowed) shows the failure at once, asks no flush, keeps the form', () => {
  const shell = makeShell(); const h = load({ shell });
  fillFirm(h); h.ls.failWrites = true; h.run('saveFirm()');
  assert.equal(h.toast(), FAIL);
  assert.equal(shell.calls.length, 0);
  assert.equal(h.get('ff-name').value, 'Saagar Traders');
  assert.ok(noneLocked(h));
});

test('no parent store, and no file store -> forms clear in the same tick, nothing locked (behaviour as before)', () => {
  for (const shell of [null, makeShell({ hasFS: false })]) {
    const h = load({ shell });
    fillFirm(h); h.run('saveFirm()');
    assert.equal(h.get('ff-name').value, '');
    assert.equal(h.toast(), '');
    assert.ok(noneLocked(h));
    const id = firstItem(h); fillFiling(h, id);
    const before = h.get('content').sets;
    h.run(`confirmDone(${JSON.stringify(id)})`);
    assert.ok(h.get('content').sets > before, 'card redrawn at once');
    assert.equal(h.evAdds.length, 1);
  }
});

/* ================= filing form (mark done) ================= */
test('filing: the form stays open (no "✓ Filed", no upload) until flush true; then it closes and the files go up', async () => {
  const shell = makeShell(); const h = withFirms({ shell });
  const id = firstItem(h); fillFiling(h, id);
  const confirm = h.find(e => e.action === 'confirmdone' && e.args === JSON.stringify([id]));
  const before = h.get('content').sets;
  assert.ok(h.tap(confirm));
  assert.equal(rec(h, id).done, true, 'written at once');
  assert.equal(rec(h, id).notes, 'ACK-123');
  assert.equal(h.get('content').sets, before, 'no redraw: the filing form is still open');
  assert.doesNotMatch(h.get('content').innerHTML, /cc-filed/);
  assert.equal(h.evAdds.length, 0, 'files not sent yet');
  assert.ok(allLocked(h));
  shell.calls[0].res(true); await settle();
  assert.ok(h.get('content').sets > before);
  assert.match(h.get('content').innerHTML, /✓ Filed:/);
  assert.deepEqual(h.evAdds.map(a => a.n), [1]);
  assert.ok(noneLocked(h));
});

for (const [label, settleFn] of [['false', c => c.res(false)], ['reject', c => c.rej(new Error('blocked'))]]) {
  test(`filing: flush ${label}: failure text, the form keeps every value and the files, retry writes the same record`, async () => {
    const shell = makeShell(); const h = withFirms({ shell });
    const id = firstItem(h); fillFiling(h, id);
    const before = h.get('content').sets;
    h.run(`confirmDone(${JSON.stringify(id)})`); settleFn(shell.calls[0]); await settle();
    assert.equal(h.toast(), FAIL);
    assert.equal(h.get('content').sets, before, 'form not closed');
    assert.equal(h.get('dnotes-' + id).value, 'ACK-123');
    assert.equal(h.get('devidence-' + id).value, 'challan.pdf');
    assert.equal(h.get('evfiles-' + id).files.length, 1);
    assert.equal(h.evAdds.length, 0);
    assert.ok(noneLocked(h));
    h.run(`confirmDone(${JSON.stringify(id)})`);
    shell.calls[1].res(true); await settle();
    assert.equal(rec(h, id).done, true);
    assert.equal(h.evAdds.length, 1, 'files sent once');
  });
}

test('filing: timeout keeps the form open; double tap gives one record and one wait; month/view/cancel refused while waiting', async () => {
  const shell = makeShell(); const h = withFirms({ shell, timeoutMs: 40 });
  const id = firstItem(h); fillFiling(h, id);
  const confirm = h.find(e => e.action === 'confirmdone' && e.args === JSON.stringify([id]));
  assert.ok(h.tap(confirm));
  assert.equal(h.tap(confirm), false, 'Confirm is locked');
  h.run(`confirmDone(${JSON.stringify(id)})`); assert.equal(h.toast(), WAIT);
  const month = h.run('curMonth'), other = MONTHS.find(m => m !== month);
  for (const c of [`setMonth('${other}')`, "showView('dashboard')", `cancelDone(${JSON.stringify(id)})`, `toggleNA(${JSON.stringify(id)})`, "setCatFilter('gst')", "switchFirm('firm_2')", "switchFY('2027')"]) {
    h.get('tax-st-toast').textContent = ''; h.run(c); assert.equal(h.toast(), WAIT, c);
  }
  assert.equal(h.run('curMonth'), month);
  assert.equal(h.run('curView'), 'calendar');
  assert.equal(h.run('STATE.activeFirmId'), 'firm_1');
  assert.equal(h.run('STATE.fyStartYear'), 2026);
  assert.equal(shell.calls.length, 1);
  await sleep(100);
  assert.equal(h.toast(), FAIL);
  assert.equal(h.get('dnotes-' + id).value, 'ACK-123');
  assert.equal(h.evAdds.length, 0);
  shell.calls[0].res(true); await settle();
  assert.equal(h.evAdds.length, 0, 'a late true does not upload');
});

test('filing: a throwing write shows the failure at once and keeps the form open', () => {
  const shell = makeShell(); const h = withFirms({ shell });
  const id = firstItem(h); fillFiling(h, id);
  const before = h.get('content').sets;
  h.ls.failWrites = true; h.run(`confirmDone(${JSON.stringify(id)})`);
  assert.equal(h.toast(), FAIL);
  assert.equal(shell.calls.length, 0);
  assert.equal(h.get('content').sets, before);
  assert.equal(h.get('dnotes-' + id).value, 'ACK-123');
});

/* ================= obligation form ================= */
function fillObligation(h, name = 'Shop licence renewal') {
  h.get('mf-dueday').options = [{ value: '1' }];   // the due-day list is already built
  h.run('openMasterModal()');
  h.get('mf-name').value = name; h.get('mf-cat').value = 'comp'; h.get('mf-freq').value = 'Annual'; h.get('mf-dueday').value = '15';
  h.monthBoxes.forEach((b, i) => { b.checked = i === 2; });
}
test('obligation: master list shows it at once; form clears only after true; failure keeps it and retry updates the same one', async () => {
  const shell = makeShell(); const h = withFirms({ shell });
  fillObligation(h);
  h.run('saveCustomObligation()');
  assert.match(h.get('master-list').innerHTML, /Shop licence renewal/);
  assert.equal(h.get('mf-name').value, 'Shop licence renewal');
  assert.ok(allLocked(h));
  shell.calls[0].res(false); await settle();
  assert.equal(h.toast(), FAIL);
  assert.equal(h.get('mf-name').value, 'Shop licence renewal');
  h.run('saveCustomObligation()');
  assert.equal(h.state().custom.length, 1, 'retry updates, no second obligation');
  h.get('tax-st-toast').textContent = '';
  h.run('resetMasterForm()'); assert.equal(h.toast(), WAIT);
  h.run('closeMasterModal()'); assert.equal(h.toast(), WAIT);
  assert.equal(h.get('mf-name').value, 'Shop licence renewal');
  shell.calls[1].res(true); await settle();
  assert.equal(h.get('mf-name').value, '');
  assert.equal(h.state().custom.length, 1);
});

/* ================= change writes (no form): redraw at once, failure shows the change text ================= */
const CHANGES = [
  ['mark NA', h => { const id = firstItem(h); h.run(`toggleNA(${JSON.stringify(id)})`); return () => assert.equal(memRec(h, id).na, true); }],
  ['undo filing', h => { const id = firstItem(h); h.run(`getFirmCompliance('firm_1')[${JSON.stringify(id)}]={done:true,filedOn:'2026-04-01'}`); h.run(`clickDone(${JSON.stringify(id)})`); return () => assert.equal(rec(h, id).done, false); }],
  ['archive obligation', h => { h.run("toggleArchive('GSTR-3B')"); return () => assert.ok(h.state().archived.includes('GSTR-3B')); }],
  ['archive category', h => { h.run("toggleCatArchive('lab')"); return () => assert.ok(h.state().archivedCats.includes('lab')); }],
  ['delete firm', h => { h.run("deleteFirm('firm_2')"); return () => assert.equal(h.state().firms.length, 1); }],
  ['delete obligation', h => { h.run("STATE.custom.push({id:'cust-1',name:'X',months:['April'],dueDay:1})"); h.run("deleteCustomObligation('cust-1')"); return () => assert.equal(h.state().custom.length, 0); }],
  ['switch firm', h => { h.run("switchFirm('firm_2')"); return () => assert.equal(h.state().activeFirmId, 'firm_2'); }],
  ['switch FY', h => { h.run("switchFY('2027')"); return () => assert.equal(h.state().fyStartYear, 2027); }]
];
for (const [label, act] of CHANGES) {
  test(`change "${label}": written and redrawn at once, locked while waiting, change text on false, nothing on true`, async () => {
    for (const ok of [false, true]) {
      const shell = makeShell(); const h = withFirms({ shell });
      const check = act(h);
      check();
      assert.equal(shell.calls.length, 1, 'one wait');
      assert.ok(allLocked(h));
      h.get('tax-st-toast').textContent = '';
      shell.calls[0].res(ok); await settle();
      assert.equal(h.toast(), ok ? '' : FAIL_CHG);
      assert.ok(noneLocked(h));
    }
  });
}

test('change: double tap on a card button during the wait is refused (fresh cards are locked, a forced call says "Please wait")', async () => {
  const shell = makeShell(); const h = withFirms({ shell });
  const id = firstItem(h);
  const na = () => h.find(e => e.action === 'togglena' && e.args === JSON.stringify([id]));
  const first = na();
  assert.ok(h.tap(first));
  assert.equal(first.attached, false, 'the redraw replaced the button');
  assert.equal(h.tap(na()), false, 'the fresh button is locked');
  h.run(`toggleNA(${JSON.stringify(id)})`); assert.equal(h.toast(), WAIT);
  assert.equal(memRec(h, id).na, true, 'still marked NA (second call did nothing)');
  shell.calls[0].res(true); await settle();
  assert.ok(h.tap(na()), 'unlocked afterwards');
  assert.equal(memRec(h, id)?.na, undefined);
  shell.calls[1].res(true); await settle();
});

test('change: a throwing write shows the change text at once and asks no flush', () => {
  const shell = makeShell(); const h = withFirms({ shell });
  h.ls.failWrites = true; h.run("toggleArchive('GSTR-3B')");
  assert.equal(h.toast(), FAIL_CHG);
  assert.equal(shell.calls.length, 0);
});

test('Action Center "open item" on another firm: navigates first, then waits; a forced second open is refused', async () => {
  const shell = makeShell(); const h = withFirms({ shell });
  const month = MONTHS.find(m => m !== h.run('curMonth'));
  h.run(`acOpen('firm_2', '${month}', '')`);
  assert.equal(h.run('curMonth'), month, 'navigation happened');
  assert.equal(h.run('STATE.activeFirmId'), 'firm_2');
  assert.equal(shell.calls.length, 1);
  h.run(`acOpen('firm_1', 'April', '')`); assert.equal(h.toast(), WAIT);
  assert.equal(h.run('STATE.activeFirmId'), 'firm_2');
  shell.calls[0].res(false); await settle();
  assert.equal(h.toast(), FAIL_CHG);
});

/* ================= existing single-function sandboxes (fix-s11-*) still run without the helper ================= */
test('existing sandbox style: saveFirm / confirmDone / clickDone / delete run without the helper and finish in the same tick', () => {
  const log = { resets: 0, renders: 0, saves: 0 };
  const firms = [];
  const els = {};
  const g = id => els[id] || (els[id] = { value: '', checked: false });
  let ctx = buildContext(['saveFirm'], { String, Date, Object, STATE: { firms, activeFirmId: null }, editingFirmId: null, alert() {},
    saveState: () => { log.saves++; }, populateFirmSelector() {}, switchFirm() {}, renderFirmList() {}, resetFirmForm: () => { log.resets++; },
    document: { getElementById: g } });
  g('ff-name').value = 'X'; g('ff-type').value = 'regular';
  runIn(ctx, 'saveFirm()');
  assert.equal(firms.length, 1); assert.equal(log.resets, 1);
  const comp = {};
  ctx = buildContext(['confirmDone'], { String, Date, isPastAsOf: () => false, isItemNA: () => false, getActiveFirm: () => ({ id: 'f1' }),
    getFirmCompliance: () => comp, findItemMonth: () => null, getMonthItems: () => [], dueDateIso: () => null, todayStr: () => '2026-12-13',
    saveState() {}, renderMonth: () => { log.renders++; }, curMonth: 'December', evAdd: () => Promise.resolve(), hydrateEvidence() {}, alert() {},
    document: { getElementById: () => null } });
  runIn(ctx, "confirmDone('i1')");
  assert.equal(comp.i1.done, true); assert.equal(log.renders, 1);
  const c2 = { i2: { done: true, dueDate: '2026-12-20' } };
  ctx = buildContext(['clickDone'], { isPastAsOf: () => false, isItemNA: () => false, isItemDone: id => !!c2[id]?.done, getActiveFirm: () => ({ id: 'f1' }),
    getFirmCompliance: () => c2, saveState() {}, renderMonth: () => { log.renders++; }, curMonth: 'December', confirm: () => true, alert() {}, document: { getElementById: () => null } });
  runIn(ctx, "clickDone('i2')");
  assert.equal(c2.i2.done, false); assert.equal(log.renders, 2);
});

/* ================= round 2 (audit S) ================= */
const filedOnScreen = h => /✓ Filed:/.test(h.get('content').innerHTML);
for (const [label, settleFn, opts] of [['false', c => c.res(false), {}], ['reject', c => c.rej(new Error('blocked')), {}], ['timeout', () => {}, { timeoutMs: 40 }]]) {
  test(`M1 filing ${label}: old record restored in memory and storage, a later redraw shows it NOT filed, no upload`, async () => {
    const shell = makeShell(); const h = withFirms({ shell, ...opts });
    const id = firstItem(h); const old = JSON.stringify(memRec(h, id));
    fillFiling(h, id);
    h.run(`confirmDone(${JSON.stringify(id)})`); settleFn(shell.calls[0]); await sleep(opts.timeoutMs ? 100 : 0); await settle();
    assert.equal(h.toast(), FAIL);
    assert.equal(JSON.stringify(memRec(h, id)), old, 'memory back to the record before the filing');
    assert.notEqual(rec(h, id)?.done, true, 'storage written back: not filed');
    assert.equal(h.get('dnotes-' + id).value, 'ACK-123', 'form still open with the input');
    h.run("setCatFilter('all')");                      // any later redraw
    assert.equal(filedOnScreen(h), false, 'no "✓ Filed" after the failure');
    assert.equal(h.run(`isItemDone(${JSON.stringify(id)})`), false);
    assert.equal(h.evAdds.length, 0);
    if (opts.timeoutMs) { shell.calls[0].res(true); await settle(); assert.equal(h.evAdds.length, 0); assert.equal(filedOnScreen(h), false); }
  });
}

test('M1 filing: after a failure a retry files it once and uploads the picked files once', async () => {
  const shell = makeShell(); const h = withFirms({ shell });
  const id = firstItem(h); fillFiling(h, id);
  h.run(`confirmDone(${JSON.stringify(id)})`); shell.calls[0].res(false); await settle();
  assert.equal(h.get('evfiles-' + id).files.length, 1, 'picked files kept');
  h.run(`confirmDone(${JSON.stringify(id)})`);
  assert.equal(h.evAdds.length, 0);
  shell.calls[1].res(true); await settle();
  assert.equal(rec(h, id).done, true);
  assert.equal(rec(h, id).notes, 'ACK-123');
  assert.ok(filedOnScreen(h));
  assert.deepEqual(h.evAdds.map(a => a.n), [1], 'files uploaded once');
});

test('M2 delete firm: failure keeps the firm, its records and its files; success purges the files only after true', async () => {
  for (const ok of [false, true]) {
    const seed = seedCopy(); seed.compliance = { firm_2: { 2026: { x1: { done: true, filedOn: '2026-04-02' } } } };
    const shell = makeShell(); const h = load({ shell, seed });
    h.run("deleteFirm('firm_2')");
    assert.equal(h.state().firms.length, 1, 'removed from the list at once');
    assert.deepEqual(h.purges, [], 'no file purge before the save answered');
    shell.calls[0].res(ok); await settle();
    if (ok) {
      assert.deepEqual(h.purges, ['firm_2|']);
      assert.equal(h.state().firms.length, 1);
    } else {
      assert.equal(h.toast(), FAIL_CHG);
      assert.deepEqual(h.purges, [], 'files kept');
      assert.deepEqual(h.state().firms.map(f => f.id), ['firm_1', 'firm_2'], 'firm back in storage');
      assert.equal(h.run('STATE.firms.length'), 2, 'and in memory');
      assert.equal(h.state().compliance.firm_2['2026'].x1.filedOn, '2026-04-02', 'records back');
      assert.match(h.get('firm-list').innerHTML, /Beta/, 'list redrawn with the firm');
    }
  }
});

test('M2 delete obligation: failure keeps the obligation and its files; success purges the files after true', async () => {
  for (const ok of [false, true]) {
    const seed = seedCopy(); seed.custom = [{ id: 'cust-1', name: 'Shop licence', cat: 'comp', months: ['April'], dueDay: 1 }];
    const shell = makeShell(); const h = load({ shell, seed });
    h.run("deleteCustomObligation('cust-1')");
    assert.equal(h.state().custom.length, 0);
    assert.deepEqual(h.purges, []);
    shell.calls[0].res(ok); await settle();
    if (ok) assert.deepEqual(h.purges, ['|cust-1-']);
    else {
      assert.deepEqual(h.purges, []);
      assert.deepEqual(h.state().custom.map(c => c.id), ['cust-1']);
      assert.match(h.get('master-list').innerHTML, /Shop licence/);
    }
  }
});

test('M2 a throwing delete write purges nothing and keeps the firm', () => {
  const shell = makeShell(); const h = withFirms({ shell });
  h.ls.failWrites = true; h.run("deleteFirm('firm_2')");
  assert.equal(h.toast(), FAIL_CHG);
  assert.deepEqual(h.purges, []);
  assert.equal(h.run('STATE.firms.length'), 2);
});

test('low: after a failed save the firm / obligation title says Edit (what a retry does)', async () => {
  const shell = makeShell(); const h = withFirms({ shell });
  fillFirm(h, 'Gamma'); h.run('saveFirm()'); shell.calls[0].res(false); await settle();
  assert.equal(h.get('ff-title').textContent, '✏ Edit Firm');
  h.run('saveFirm()'); shell.calls[1].res(true); await settle();
  assert.equal(h.state().firms.filter(f => f.name === 'Gamma').length, 1);
  assert.equal(h.get('ff-title').textContent, '+ Add New Firm');
  fillObligation(h); h.run('saveCustomObligation()'); shell.calls[2].res(false); await settle();
  assert.equal(h.get('mf-title').textContent, '✏ Edit Obligation');
});

test('low: the failure text stays until the next tap or key (not hidden after 4 s); "Please wait" still hides', async () => {
  const shell = makeShell(); const h = withFirms({ shell });
  h.run("toggleArchive('GSTR-3B')"); shell.calls[0].res(false); await settle();
  const t = h.get('tax-st-toast');
  assert.equal(t.textContent, FAIL_CHG);
  await sleep(4300);
  assert.equal(t.style.display, 'block', 'still visible after 4 s');
  assert.equal(typeof h.docL.mousedown, 'function');
  h.docL.mousedown(); assert.equal(t.style.display, 'none', 'hidden by the next tap');
  h.run("toggleArchive('GSTR-3B')"); h.run("toggleArchive('GSTR-1')");
  assert.equal(t.textContent, WAIT);
  h.docL.touchstart(); assert.equal(t.style.display, 'block', 'a tap does not hide "Please wait"');
  shell.calls[1].res(true); await settle();
});

test('low: a file picked while a save waits is not cleared; it is attached once after the wait', async () => {
  const shell = makeShell(); const h = withFirms({ shell });
  const id = firstItem(h);
  const input = { value: 'C:\\fakepath\\a.pdf', files: [{ name: 'a.pdf', size: 3 }] };
  h.ctx.__inp = input;
  h.run("toggleArchive('GSTR-3B')");
  h.run(`evAttachHere(${JSON.stringify(id)}, __inp)`);
  assert.equal(h.toast(), WAIT);
  assert.equal(input.value, 'C:\\fakepath\\a.pdf', 'picked file kept');
  assert.equal(h.evAdds.length, 0);
  shell.calls[0].res(true); await settle();
  assert.equal(h.evAdds.length, 1, 'attached after the wait');
  assert.equal(input.value, '', 'cleared only after the attach');
});
