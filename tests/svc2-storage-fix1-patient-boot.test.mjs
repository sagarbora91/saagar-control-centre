import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { deferred, waitFor } from './helpers/storage-core-harness.mjs';

/* Fix 1 (2026-12-13): a native-authoritative start waits patiently for plugin.status.
   Soft limit (BOOT_TIMEOUT_MS): show a notice only. Hard limit (BOOT_HARD_TIMEOUT_MS, 30 s by default): STORE_TIMEOUT.
   Limits are shortened here with the test overrides. */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = fs.readFileSync(path.join(root, 'www/storage-core.js'), 'utf8');
const NATIVE_MARKER = 'saagar_native_store_migrated_v1';
const STALE_KEY = 'st_v2_admin_pin_hash';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function zeroRowStatus() {
  return {
    contractVersion: 1, available: true, schemaVersion: 2, rows: 0, stagedRows: 0, migrated: true, integrity: 'ok',
    storage: { totalBytes: 100000, availableBytes: 75000, freeBytes: 80000, databaseBytes: 16384, walBytes: 0, shmBytes: 0, journalBytes: 0, nativeStoreBytes: 16384 }
  };
}
function plugin(statusPromise, readPage) {
  return {
    status() { return statusPromise; },
    readPage: readPage || (async () => ({ rows: [], afterKeyId: '', done: true, bytes: 0 })),
    async applyBatch() { return { ok: true, changed: 0, rows: 0 }; },
    async reset() { return { cleared: true }; }
  };
}
const TEST_DEK_B64 = Buffer.alloc(32, 7).toString('base64');
const keyPlugins = {
  Filesystem: { async readFile(r) { if (r.path === 'bcc.dek') return { data: 'wrapped-test-dek' }; throw new Error('not found'); } },
  SaagarKeystore: { async unwrapKey() { return { data: TEST_DEK_B64 }; } }
};
/* own small context (the shared harness cannot pass __BOOT_HARD_TIMEOUT_MS) */
class FakeElement {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.parentNode = null; this.children = []; this.style = { cssText: '' }; this.id = ''; this.attrs = new Map(); this._t = ''; }
  get textContent() { return this._t + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this._t = String(v); this.children = []; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  addEventListener() {}
}
const all = e => [e, ...e.children.flatMap(all)];
function make(statusDeferred, { marker = true, soft = 100, hard = 600, noBody = false, readPage, stall = 5000, DateImpl = Date } = {}) {
  class FakeStorage {
    constructor(init) { this.values = new Map(Object.entries(init).map(([k, v]) => [k, String(v)])); }
    getItem(k) { k = String(k); return this.values.has(k) ? this.values.get(k) : null; }
    setItem(k, v) { this.values.set(String(k), String(v)); }
    removeItem(k) { this.values.delete(String(k)); }
    clear() { this.values.clear(); }
    key(i) { return [...this.values.keys()][i] ?? null; }
    get length() { return this.values.size; }
  }
  const localStorage = new FakeStorage(marker ? { [NATIVE_MARKER]: '1', [STALE_KEY]: 'stale' } : {});
  const document = {
    readyState: 'interactive', visibilityState: 'visible', body: noBody ? null : new FakeElement('body'),
    createElement: t => new FakeElement(t), addEventListener() {},
    getElementById(id) { return document.body ? all(document.body).find(e => e.id === id) || null : null; }
  };
  const win = {
    Storage: FakeStorage, localStorage, document, crypto: webcrypto,
    Capacitor: { Plugins: { ...keyPlugins, SaagarNativeStore: plugin(statusDeferred.promise, readPage) } },
    __BOOT_TIMEOUT_MS: soft, __BOOT_HARD_TIMEOUT_MS: hard, __NATIVE_READ_TIMEOUT_MS: 5000, __NATIVE_READ_STALL_TIMEOUT_MS: stall,
    addEventListener() {}, dispatchEvent() {}, requestAnimationFrame(cb) { return setTimeout(() => cb(performance.now()), 0); },
    location: { href: 'https://localhost/', reload() {} }, navigator: {}, performance, TextEncoder, TextDecoder, StorageEvent: class {}, Event: class {},
    Uint8Array, Map, Set, Promise, Date: DateImpl, JSON, Math, Object, Array, String, Number, Error, RegExp, setTimeout, clearTimeout,
    btoa: v => Buffer.from(v, 'binary').toString('base64'), atob: v => Buffer.from(v, 'base64').toString('binary'), console: { log() {} }
  };
  win.window = win;
  const context = vm.createContext(win);
  for (const f of ['storage-recovery-policy.js', 'storage-capacity-policy.js', 'storage-core.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'www', f), 'utf8'), context, { filename: f });
  }
  return { window: win, document, localStorage };
}
const notice = h => h.document.getElementById('saagar-storage-waiting');
const status = h => h.window.SaagarStore.recoveryStatus();

test('status answers after the soft limit: notice shown, then opens normally and the notice goes', async () => {
  const d = deferred();
  const h = make(d);
  await waitFor(() => notice(h), { timeoutMs: 400, message: 'notice did not appear' });
  assert.equal(notice(h).textContent, 'Opening secure storage, please wait');
  assert.notEqual(status(h).state, 'blocked');
  assert.equal(h.document.getElementById('saagar-storage-blocked'), null);
  d.resolve(zeroRowStatus());
  await waitFor(() => h.window.SaagarStore.ready(), { timeoutMs: 1500, message: 'did not open after late status' });
  assert.equal(notice(h), null);
  assert.notEqual(status(h).state, 'blocked');
  assert.equal(h.localStorage.getItem(STALE_KEY), null);
});

test('status answers just before the hard limit: still opens', async () => {
  const d = deferred();
  const h = make(d, { hard: 1500 });
  await sleep(1000);
  assert.notEqual(status(h).state, 'blocked');
  assert.ok(notice(h));
  d.resolve(zeroRowStatus());
  await waitFor(() => h.window.SaagarStore.ready(), { timeoutMs: 1500, message: 'did not open' });
  assert.notEqual(status(h).state, 'blocked');
  assert.equal(notice(h), null);
});

test('no answer: blocked with STORE_TIMEOUT at the hard limit, not before', async () => {
  const d = deferred();
  const h = make(d);
  const t0 = Date.now();
  await sleep(350);
  assert.notEqual(status(h).state, 'blocked', 'blocked before the hard limit');
  await waitFor(() => status(h).state === 'blocked', { timeoutMs: 1500, message: 'never blocked' });
  assert.ok(Date.now() - t0 >= 550, 'blocked too early: ' + (Date.now() - t0));
  const r = status(h);
  assert.equal(r.code, 'STORE_TIMEOUT');
  assert.equal(r.stage, 'native-status');
  assert.equal(h.window.SaagarStore.ready(), false);
  assert.equal(notice(h), null);
  assert.match(h.document.getElementById('saagar-storage-blocked').textContent, /Recovery code: STORE_TIMEOUT/);
  assert.equal(h.localStorage.getItem(STALE_KEY), null);
});

test('status answer after the block is ignored', async () => {
  const d = deferred();
  const h = make(d, { hard: 250 });
  await waitFor(() => status(h).state === 'blocked', { timeoutMs: 1500, message: 'never blocked' });
  d.resolve(zeroRowStatus());
  await sleep(150);
  assert.equal(status(h).state, 'blocked');
  assert.equal(status(h).code, 'STORE_TIMEOUT');
  assert.equal(h.window.SaagarStore.ready(), false);
});

test('without the native marker the soft limit still falls back to legacy', async () => {
  const d = deferred();
  const h = make(d, { marker: false, soft: 100, hard: 5000 });
  await waitFor(() => h.window.SaagarStore.ready(), { timeoutMs: 1000, message: 'no legacy fallback' });
  assert.notEqual(status(h).state, 'blocked');
  assert.equal(notice(h), null);
});

test('soft limit alone (test hook) still blocks at the soft limit, and a missing document.body is safe', async () => {
  const d = deferred();
  const h = make(d, { soft: 100, hard: 0, noBody: true });
  await sleep(300);
  assert.equal(status(h).state, 'blocked');
  assert.equal(status(h).code, 'STORE_TIMEOUT');
  const d2 = deferred();
  const h2 = make(d2, { soft: 100, hard: 600, noBody: true });
  await sleep(250);
  assert.notEqual(status(h2).state, 'blocked');
  assert.equal(h2.document.body, null);
  d2.resolve(zeroRowStatus());
  await waitFor(() => h2.window.SaagarStore.ready(), { timeoutMs: 1500, message: 'no-body boot did not open' });
});

test('status rejects after the soft limit: blocked with the reject code, notice removed', async () => {
  const d = deferred();
  const h = make(d);
  await waitFor(() => notice(h), { timeoutMs: 400, message: 'notice did not appear' });
  d.reject(Object.assign(new Error('boom'), { code: 'DB_OPEN_FAILED' }));
  await waitFor(() => status(h).state === 'blocked', { timeoutMs: 1000, message: 'never blocked' });
  assert.ok(status(h).code && status(h).code !== '');
  assert.equal(status(h).stage, 'native-status');
  assert.equal(notice(h), null);
  assert.ok(h.document.getElementById('saagar-storage-blocked'));
});

test('late status then a stalled first read: STORE_TIMEOUT from the read stall, notice removed', async () => {
  const d = deferred();
  const never = deferred();
  const h = make(d, { readPage: () => never.promise, stall: 150 });
  await waitFor(() => notice(h), { timeoutMs: 400, message: 'notice did not appear' });
  d.resolve({ ...zeroRowStatus(), rows: 1 });
  await waitFor(() => status(h).state === 'blocked', { timeoutMs: 2000, message: 'never blocked' });
  assert.equal(status(h).code, 'STORE_TIMEOUT');
  assert.equal(status(h).stage, 'native-read');
  assert.equal(notice(h), null);
});

test('late status that is unusable: blocked, notice removed', async () => {
  const d = deferred();
  const h = make(d);
  await waitFor(() => notice(h), { timeoutMs: 400, message: 'notice did not appear' });
  d.resolve({ ...zeroRowStatus(), available: false, integrity: 'failed' });
  await waitFor(() => status(h).state === 'blocked', { timeoutMs: 1000, message: 'never blocked' });
  assert.equal(h.window.SaagarStore.ready(), false);
  assert.equal(notice(h), null);
  assert.equal(h.localStorage.getItem(STALE_KEY), null);
});

test('wall clock set back during the wait: still blocks at the hard limit', async () => {
  let offset = 0;
  class JumpDate extends Date { static now() { return Date.now() + offset; } }
  const d = deferred();
  const h = make(d, { soft: 100, hard: 500, DateImpl: JumpDate });
  const t0 = Date.now();
  await sleep(50);
  offset = -3600 * 1000;
  await waitFor(() => status(h).state === 'blocked', { timeoutMs: 1500, message: 'clock jump delayed the block' });
  assert.ok(Date.now() - t0 < 1200);
  assert.equal(status(h).code, 'STORE_TIMEOUT');
});

test('hard limit defaults, read stall is 45 s, and the whole-read limit is unchanged', () => {
  assert.match(core, /NATIVE_READ_STALL_TIMEOUT_MS = 45000/);
  assert.match(core, /BOOT_HARD_TIMEOUT_MS = 30000/);
  assert.match(core, /BOOT_TIMEOUT_MS = 6000/);
  assert.match(core, /NATIVE_READ_MIN_TIMEOUT_MS = 120000/);
  assert.match(core, /window\.__BOOT_HARD_TIMEOUT_MS/);
});
