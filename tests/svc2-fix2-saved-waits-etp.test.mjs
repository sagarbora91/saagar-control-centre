import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

/* Fix 2, ETP module: "published" / "already current" only after the shell store's flush() answered true.
   The ETP page never writes storage itself, but its two gateway calls do: the shell runtime (etp-import-runtime.js) writes the
   control receipt (saagar_etp_control_registry_v1) and an import-history event (saagar_etp_import_history_v1) through the shell's
   localStorage, which storage-core.js routes into SaagarStore with a debounced save. So the gateway answers ACCEPTED before
   those records are durable. Harness: the page's real inline script runs in a vm with a small fake DOM and fake gateways. */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAIL = 'Not saved yet. Keep the app open and try again.';
const RETRY = FAIL + ' To retry, tap "Validate reports" again with the same files.';
const WAIT = 'Please wait, saving…';
const PUBLISHED = 'Verified reports published successfully. The active generation is ready for approved views.';
const CURRENT = 'This exact report set is already current. No duplicate publication was created.';
const VALIDATED = 'Validation and reconciliation passed. Review the scope, then confirm publication with Owner approval.';
const REPORTS = ['R003', 'R013', 'R022', 'R025'];
const TOKEN = 'confirm_' + 'a'.repeat(32) + '_1';
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { for (let i = 0; i < 6; i++) await tick(); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const html = fs.readFileSync(path.join(root, 'www/modules/etp/index.html'), 'utf8');
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);

function el(id, extra = {}) {
  const listeners = {};
  return {
    id, value: '', checked: false, disabled: false, hidden: false, textContent: '', className: '', type: 'button', files: [], style: {}, tabIndex: 0,
    listeners,
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    fire(type, event) { return Promise.all((listeners[type] || []).map(fn => fn(event || { preventDefault() {} }))); },
    setAttribute() {}, getAttribute(name) { return this.attrs && name in this.attrs ? this.attrs[name] : null; },
    appendChild(c) { return c; }, replaceChildren() {}, removeChild() {}, focus() {}, querySelector() { return null; },
    ...extra
  };
}

function load({ store = 'real', gateway = {} } = {}) {
  const els = new Map();
  const get = id => { if (!els.has(id)) els.set(id, el(id)); return els.get(id); };
  const fileInputs = REPORTS.map(id => Object.assign(get('file_' + id), { type: 'file', attrs: { 'data-etp-file': id } }));
  const fileNames = REPORTS.map(id => get('name_' + id));
  const scopeValues = { storeCode: 'WLMHW', financialYear: '2025-26', periodStart: '2025-04-01', periodEnd: '2025-04-30' };
  const scopeFields = Object.keys(scopeValues).map(k => Object.assign(get('scope_' + k), { value: scopeValues[k], attrs: { 'data-etp-scope': k } }));
  get('etpCoverageConfirmed').type = 'checkbox';
  get('etpConfirm').disabled = true;
  const drawn = [];   /* controls that shared panel code draws later (E3-E6 / E7 / scope rows) */
  const controls = () => [get('etpValidate'), get('etpConfirm'), get('etpCoverageConfirmed'), get('etpHistoryRefresh'), get('etpE7Refresh'), ...fileInputs, ...scopeFields, ...drawn];
  const observers = [];
  const document = {
    body: el('body'),
    getElementById: get,
    createElement: () => el(''),
    querySelector(sel) {
      let m = /^\[data-etp-file="(R\d+)"\]$/.exec(sel); if (m) return fileInputs[REPORTS.indexOf(m[1])];
      m = /^\[data-etp-file-name="(R\d+)"\]$/.exec(sel); if (m) return fileNames[REPORTS.indexOf(m[1])];
      return null;
    },
    querySelectorAll(sel) {
      if (sel === 'button, select, textarea, input') return controls();
      if (sel === '[data-etp-file]') return fileInputs;
      if (sel === '[data-etp-scope]') return scopeFields;
      if (sel === '[data-etp-file],[data-etp-scope]') return [...fileInputs, ...scopeFields];
      return [];
    }
  };
  const flushes = [];
  const shellStore = { flush() { const d = {}; d.promise = new Promise(r => { d.res = r; }); flushes.push(d); return d.promise; }, _status() { return { hasFS: store === 'real' }; } };
  const calls = { run: 0, confirm: 0, list: 0 };
  const importGateway = {
    run: async () => { calls.run++; return gateway.run ? gateway.run() : { ok: true, state: 'AWAITING_CONFIRMATION', changed: false, confirmationToken: TOKEN }; },
    confirm: async () => { calls.confirm++; return gateway.confirm ? gateway.confirm() : { ok: true, state: 'ACCEPTED', changed: true }; }
  };
  const readGateway = { listScopes: async () => { calls.list++; if (gateway.list) return gateway.list(); return { ok: true, scopes: [] }; }, loadSummary: async () => ({ ok: false }), inspectScope: async () => ({ ok: false }) };
  const bridge = { etpImportGateway: importGateway };
  let readThrows = false;
  Object.defineProperty(bridge, 'etpReadGateway', { get() { if (readThrows) throw new Error('read gateway broke'); return readGateway; } });
  const ctx = {
    document, console, setTimeout, clearTimeout, Promise, Date, Number, String, Object, Array, JSON,
    SaagarModuleBridge: bridge,
    MutationObserver: function (cb) { this.observe = (node, opts) => observers.push({ cb, node, opts }); },
    parent: store === 'none' ? null : { SaagarStore: shellStore },
    __ST_FLUSH_TIMEOUT_MS: gateway.timeoutMs || 0
  };
  vm.createContext(ctx);
  ctx.window = ctx;
  if (store === 'none') ctx.parent = ctx;   /* top-level page: window.parent === window */
  vm.runInContext(inline.join('\n;\n'), ctx, { filename: 'etp-inline.js' });
  const notice = () => get('etpImportNotice').textContent;
  async function chooseFiles() {
    for (const input of fileInputs) { input.files = [{ name: input.attrs['data-etp-file'] + '.xlsx' }]; await input.fire('change'); }
    get('etpCoverageConfirmed').checked = true;
  }
  const validate = () => get('etpImportForm').fire('submit', { preventDefault() {} });
  const confirm = () => get('etpConfirm').fire('click');
  const draw = ctl => { drawn.push(ctl); observers.forEach(o => o.cb([])); return ctl; };
  return { get, notice, flushes, calls, chooseFiles, validate, confirm, fileNames, fileInputs, observers, draw, breakRead: v => { readThrows = v; } };
}

async function readyToConfirm(page) {
  await settle();
  await page.chooseFiles();
  await page.validate();
  assert.equal(page.notice(), VALIDATED);
  assert.equal(page.get('etpConfirm').disabled, false);
}

test('exactly one inline script, and the claim "no storage writes of its own" holds for the page code', () => {
  assert.equal(inline.length, 1);
  const page = inline[0];
  /* no direct storage or native access in the page; the helper only reads window.parent.SaagarStore to call flush() */
  for (const re of [/localStorage/, /sessionStorage/, /indexedDB/, /\.setItem\s*\(/, /\.removeItem\s*\(/, /bulkAsync/, /\.bulk\s*\(/, /Capacitor/, /postMessage/]) assert.doesNotMatch(html, re, String(re));
  assert.equal((html.match(/window\.parent/g) || []).length, 3, 'only the helper stStore() touches window.parent');
  assert.match(page, /function stStore\(\) \{ try \{ var p = window\.parent && window\.parent !== window \? window\.parent\.SaagarStore : null;/);
  /* the only write-capable calls: one gateway run (validate) and one gateway confirm (publish). A new one must be reviewed here. */
  assert.equal((page.match(/api\.run\(/g) || []).length, 1);
  assert.equal((page.match(/api\.confirm\(/g) || []).length, 1);
  const own = page.slice(page.indexOf('  return true;\n}\n', page.indexOf('function stSaved')));   /* page code after the helper */
  assert.equal((own.match(/\bstSaved\(/g) || []).length, 1, 'one page call site of stSaved, inside waitForSave');
  assert.match(own, /stSaved\(function \(\) \{ resetImportFiles\(\); setBusy\(false\); setNotice\(okText, 'success'\); \}, null, ST_RETRY\);/);
  /* both success messages are only ever shown through waitForSave */
  for (const msg of [PUBLISHED, CURRENT]) {
    assert.equal(page.split(msg).length, 2, msg);
    assert.ok(page.indexOf('await waitForSave(') < page.indexOf(msg) && page.lastIndexOf('await waitForSave(', page.indexOf(msg)) > page.indexOf(msg) - 120, msg);
  }
  assert.match(page, /async function confirmImport\(\) \{\n\s+if \(stBusy\(\)\) return;/);
  assert.match(page, /async function validateImport\(event\) \{\n\s+if \(stBusy\(\)\) \{ event\.preventDefault\(\); return; \}/);
});

test('the helper text is identical to the pilot (grooming) and ES5', () => {
  const grab = h => { const a = h.indexOf('/* DURABILITY (Fix 2)'); const m = '  return true;\n}\n'; const b = h.indexOf(m, h.indexOf('function stSaved')) + m.length; return h.slice(a, b); };
  const g = grab(fs.readFileSync(path.join(root, 'www/modules/grooming/index.html'), 'utf8')), e = grab(html);
  assert.ok(e.length > 2500);
  assert.equal(e, g);
  assert.doesNotMatch(e, /=>|\blet\b|\bconst\b|`/);
});

test('publish: success text and form reset wait for flush() === true; controls are locked meanwhile', async () => {
  const page = load();
  await readyToConfirm(page);
  const p = page.confirm();
  await settle();
  assert.equal(page.calls.confirm, 1);
  assert.equal(page.flushes.length, 1);
  assert.equal(page.notice(), WAIT);
  assert.notEqual(page.notice(), PUBLISHED);
  assert.equal(page.fileNames[0].textContent, '1 export selected', 'form not reset yet');
  assert.equal(page.get('etpValidate').disabled, true);
  assert.equal(page.get('etpConfirm').disabled, true);
  assert.equal(page.fileInputs[0].disabled, true);
  assert.ok(page.calls.list >= 2, 'scope list redrew at once');
  /* a tap on Validate while the save waits does nothing but say "please wait" */
  await page.validate();
  assert.equal(page.calls.run, 1);
  assert.equal(page.notice(), WAIT);
  page.flushes[0].res(true);
  await p; await settle();
  assert.equal(page.notice(), PUBLISHED);
  assert.equal(page.fileNames[0].textContent, 'Choose one or more R003 XLSX exports');
  assert.equal(page.get('etpCoverageConfirmed').checked, false);
  assert.equal(page.get('etpValidate').disabled, false);
  assert.equal(page.get('etpConfirm').disabled, true, 'no token after publish: Confirm stays off after unlock');
  assert.equal(page.fileInputs[0].disabled, false);
});

test('publish: flush() false shows the failure text and keeps the files so Validate is the retry', async () => {
  const page = load();
  await readyToConfirm(page);
  const p = page.confirm();
  await settle();
  page.flushes[0].res(false);
  await p; await settle();
  assert.equal(page.notice(), RETRY, 'failure text tells the user how to retry');
  assert.notEqual(page.notice(), PUBLISHED);
  assert.equal(page.fileNames[0].textContent, '1 export selected');
  assert.equal(page.get('etpCoverageConfirmed').checked, true);
  assert.equal(page.get('etpValidate').disabled, false);
  assert.equal(page.get('etpConfirm').disabled, true);
});

test('publish: a flush() that never answers ends in the failure text after the timeout', async () => {
  const page = load({ gateway: { timeoutMs: 30 } });
  await readyToConfirm(page);
  await page.confirm();
  await settle();
  assert.equal(page.notice(), WAIT);
  await sleep(60); await settle();
  assert.equal(page.notice(), RETRY);
  assert.equal(page.get('etpValidate').disabled, false);
});

test('publish refused by the gateway: no flush, error text, unlocked', async () => {
  const page = load({ gateway: { confirm: () => ({ ok: false, code: 'ETP_PUBLISH_FAILED' }) } });
  await readyToConfirm(page);
  await page.confirm();
  await settle();
  assert.equal(page.flushes.length, 0);
  assert.equal(page.notice(), 'Publication stopped safely (ETP_PUBLISH_FAILED).');
  assert.equal(page.get('etpValidate').disabled, false);
});

test('"already current" (duplicate) waits for flush() too; "validation passed" needs no flush', async () => {
  const page = load({ gateway: { run: () => ({ ok: true, state: 'DUPLICATE_NOOP', changed: false }) } });
  await settle();
  await page.chooseFiles();
  const p = page.validate();
  await settle();
  assert.equal(page.flushes.length, 1);
  assert.equal(page.notice(), WAIT);
  assert.equal(page.fileNames[0].textContent, '1 export selected');
  page.flushes[0].res(true);
  await p; await settle();
  assert.equal(page.notice(), CURRENT);
  assert.equal(page.fileNames[0].textContent, 'Choose one or more R003 XLSX exports');

  const plain = load();
  await readyToConfirm(plain);
  assert.equal(plain.flushes.length, 0);
});

test('no durable shell store (browser preview / hasFS false): messages show at once as before', async () => {
  for (const store of ['none', 'memory']) {
    const page = load({ store });
    await readyToConfirm(page);
    await page.confirm();
    await settle();
    assert.equal(page.flushes.length, 0, store);
    assert.equal(page.notice(), PUBLISHED, store);
    assert.equal(page.fileNames[0].textContent, 'Choose one or more R003 XLSX exports', store);
    assert.equal(page.get('etpValidate').disabled, false, store);
  }
});

test('round 2: the lock starts before the scope list redraw (no window during refreshScopes)', async () => {
  let release; let holding = false;
  const page = load({ gateway: { list: () => holding ? new Promise(r => { release = () => r({ ok: true, scopes: [] }); }) : { ok: true, scopes: [] } } });
  await readyToConfirm(page);
  holding = true;
  const p = page.confirm();
  await settle();
  assert.equal(typeof release, 'function', 'refreshScopes is still waiting');
  assert.equal(page.flushes.length, 1, 'the save wait already started');
  assert.equal(page.get('etpHistoryRefresh').disabled, true, 'controls outside the import form are locked already');
  assert.equal(page.get('etpValidate').disabled, true);
  assert.equal(page.notice(), WAIT);
  release(); await p; await settle();
  page.flushes[0].res(true); await settle();
  assert.equal(page.notice(), PUBLISHED);
  assert.equal(page.get('etpHistoryRefresh').disabled, false);
});

test('round 2: controls drawn by shared panels during the wait are re-locked, then released', async () => {
  const page = load();
  await readyToConfirm(page);
  assert.equal(page.observers.length, 1);
  assert.equal(page.observers[0].opts.subtree, true);
  await page.confirm(); await settle();
  const late = page.draw(el('e4-action'));
  assert.equal(late.disabled, true, 'E3-E6 control drawn during the wait is locked');
  page.flushes[0].res(true); await settle();
  assert.equal(late.disabled, false);
  const after = page.draw(el('e5-action'));
  assert.equal(after.disabled, false, 'no lock once the wait ended');
});

test('round 2: a double tap on Confirm while the save waits does nothing', async () => {
  const page = load();
  await readyToConfirm(page);
  await page.confirm(); await settle();
  await page.confirm(); await page.confirm(); await settle();
  assert.equal(page.calls.confirm, 1);
  assert.equal(page.flushes.length, 1);
  assert.equal(page.notice(), WAIT);
  page.flushes[0].res(true); await settle();
  assert.equal(page.notice(), PUBLISHED);
});

test('round 2: a late true after the timeout does not turn the failure into success', async () => {
  const page = load({ gateway: { timeoutMs: 30 } });
  await readyToConfirm(page);
  await page.confirm(); await settle();
  await sleep(60); await settle();
  assert.equal(page.notice(), RETRY);
  page.flushes[0].res(true); await settle();
  assert.equal(page.notice(), RETRY);
  assert.equal(page.fileNames[0].textContent, '1 export selected');
  assert.equal(page.get('etpValidate').disabled, false);
});

test('round 2: refreshScopes throwing does not break the save wait or show a false error', async () => {
  const page = load();
  await readyToConfirm(page);
  page.breakRead(true);
  const p = page.confirm();
  await p; await settle();
  assert.equal(page.flushes.length, 1);
  assert.equal(page.notice(), WAIT);
  page.flushes[0].res(true); await settle();
  assert.equal(page.notice(), PUBLISHED);
  assert.equal(page.get('etpValidate').disabled, false);
});
