import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { deferred, waitFor } from './helpers/storage-core-harness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = fs.readFileSync(path.join(root, 'www/storage-core.js'), 'utf8');

/* own small context (the shared harness is pinned and runs with WebAssembly, which takes the sql.js path; F2 needs the native-first copy) */
function makeHarness({ nativeStore, initialStorage = {}, hideWebAssembly = false }) {
  class FakeStorage {
    constructor(init) { this.values = new Map(Object.entries(init).map(([k, v]) => [k, String(v)])); }
    getItem(k) { k = String(k); return this.values.has(k) ? this.values.get(k) : null; }
    setItem(k, v) { this.values.set(String(k), String(v)); }
    removeItem(k) { this.values.delete(String(k)); }
    clear() { this.values.clear(); }
    key(i) { return [...this.values.keys()][i] ?? null; }
    get length() { return this.values.size; }
  }
  const localStorage = new FakeStorage(initialStorage);
  const document = { readyState: 'interactive', visibilityState: 'visible', addEventListener() {}, getElementById() { return null; }, createElement() { return { style: {}, appendChild() {}, setAttribute() {} }; }, body: { appendChild() {} }, head: { appendChild() {} } };
  const win = {
    Storage: FakeStorage, localStorage, document, crypto: webcrypto,
    Capacitor: { Plugins: { ...plugins, SaagarNativeStore: nativeStore } },
    __BOOT_TIMEOUT_MS: 10000, __NATIVE_READ_TIMEOUT_MS: 10000, __NATIVE_READ_STALL_TIMEOUT_MS: 10000,
    addEventListener() {}, dispatchEvent() {}, requestAnimationFrame(cb) { return setTimeout(() => cb(performance.now()), 0); },
    location: { href: 'https://localhost/', reload() {} }, navigator: {}, performance, TextEncoder, TextDecoder, StorageEvent: class {}, Event: class {},
    Uint8Array, Map, Set, Promise, Date, JSON, Math, Object, Array, String, Number, Error, RegExp, setTimeout, clearTimeout,
    btoa: v => Buffer.from(v, 'binary').toString('base64'), atob: v => Buffer.from(v, 'base64').toString('binary'), console: { log() {} }
  };
  if (hideWebAssembly) win.WebAssembly = undefined;
  win.window = win;
  const context = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(root, 'www/storage-recovery-policy.js'), 'utf8'), context, { filename: 'storage-recovery-policy.js' });
  vm.runInContext(fs.readFileSync(path.join(root, 'www/storage-capacity-policy.js'), 'utf8'), context, { filename: 'storage-capacity-policy.js' });
  vm.runInContext(core, context, { filename: 'storage-core.js' });
  return { window: win, localStorage };
}

/* F1 / F2 of Service wave 2 (emulator report G-emulator.md section 5):
   F1: a small write rode a 6 s timer in the native store, and a big value's "prompt" save ran BEFORE the key was marked dirty.
   F2: a write made while the first-load copy into the native store ran was dropped from the dirty set when the copy finished. */

const keyId = key => createHash('sha256').update(String(key)).digest('hex');
const dek = Buffer.alloc(32, 7).toString('base64');
const plugins = {
  Filesystem: {
    async readFile(r) { if (r.path === 'bcc.dek') return { data: 'test-wrapped-key' }; throw new Error('not found'); },
    async writeFile() {}, async rename() {}, async copy() {}, async deleteFile() {}
  },
  SaagarKeystore: { async unwrapKey() { return { data: dek }; }, async wrapKey() { return { wrapped: 'test-wrapped-key', backing: 'test' }; } }
};

function makeNativeStore({ migrated, gate }) {
  const log = [];
  const stageStarted = deferred();
  const store = {
    log, stageStarted,
    async status() { return { available: true, migrated, integrity: 'ok', rows: 0 }; },
    async readPage() { return { rows: [], afterKeyId: '', done: true, bytes: 0 }; },
    async beginMigration() { return { ready: true }; },
    async finishMigration(r) { return { migrated: true, rows: r.expectedRows }; },
    async applyBatch(request) {
      if (request.stage === true && gate) { stageStarted.resolve(); await gate.promise; }
      log.push(structuredClone(request));
      return { ok: true, changed: request.ops.length, rows: -1 };
    },
    async reset() { return { cleared: true }; }
  };
  return store;
}
const wrote = (store, key, afterIndex = 0) => store.log.slice(afterIndex).some(b => b.stage !== true && b.ops.some(o => o.keyId === keyId(key)));


test('F1: a small write reaches the native store without an explicit flush, well before 6 s', async () => {
  const nativeStore = makeNativeStore({ migrated: true });
  const h = makeHarness({ nativeStore });
  await waitFor(() => h.window.SaagarStore && h.window.SaagarStore.ready(), { timeoutMs: 3000 });
  const before = nativeStore.log.length;
  h.localStorage.setItem('f1-small', '{"receipt":1}');
  await waitFor(() => wrote(nativeStore, 'f1-small', before), { timeoutMs: 2500, message: 'small write was not saved within 2.5 s' });
  await h.window.SaagarStore._reset();
});

test('F1: a big value is saved promptly and the first save already contains it', async () => {
  const nativeStore = makeNativeStore({ migrated: true });
  const h = makeHarness({ nativeStore });
  await waitFor(() => h.window.SaagarStore && h.window.SaagarStore.ready(), { timeoutMs: 3000 });
  const before = nativeStore.log.length;
  h.localStorage.setItem('f1-big', 'x'.repeat(120000));
  await waitFor(() => nativeStore.log.length > before, { timeoutMs: 1000, message: 'no save started for the big value' });
  /* the very first batch after the write must carry the key (before the fix it was empty and the key waited for the 6 s timer) */
  assert.ok(wrote(nativeStore, 'f1-big', before), 'the first save after a big write did not contain it');
  await h.window.SaagarStore._reset();
});

test('F1: a steady stream of writes can not push the save back for ever', async () => {
  const nativeStore = makeNativeStore({ migrated: true });
  const h = makeHarness({ nativeStore });
  await waitFor(() => h.window.SaagarStore && h.window.SaagarStore.ready(), { timeoutMs: 3000 });
  const before = nativeStore.log.length;
  const started = Date.now();
  let i = 0;
  while (Date.now() - started < 2200 && !wrote(nativeStore, 'stream-0', before)) {
    h.localStorage.setItem('stream-' + (i++), 'v');
    await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(wrote(nativeStore, 'stream-0', before), 'no save happened during 2.2 s of steady writes');
  await h.window.SaagarStore._reset();
});

test('F2: a write made while the first-load copy runs is saved after the copy, not lost', async () => {
  const gate = deferred();
  const nativeStore = makeNativeStore({ migrated: false, gate });
  const h = makeHarness({ nativeStore, hideWebAssembly: true, initialStorage: { old1: 'a', old2: 'b' } });
  /* the copy has taken its snapshot and is blocked inside applyBatch (stage) */
  await nativeStore.stageStarted.promise;
  assert.equal(h.window.SaagarStore.ready(), false);
  h.localStorage.setItem('late-write', '{"job":"WS-1"}');
  h.localStorage.removeItem('old2');
  gate.resolve();
  await waitFor(() => h.window.SaagarStore.ready(), { timeoutMs: 3000, message: 'store never became ready' });
  await waitFor(() => wrote(nativeStore, 'late-write'), { timeoutMs: 2500, message: 'the write made during the copy was never saved to the native store' });
  const removed = nativeStore.log.some(b => b.stage !== true && b.ops.some(o => o.keyId === keyId('old2') && o.type === 'remove'));
  assert.ok(removed, 'the delete made during the copy was never saved');
  await h.window.SaagarStore._reset();
});
