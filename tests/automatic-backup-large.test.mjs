// Automatic backups with large data: written and read in pieces, never over 64 MB, never a date for an unusable file.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const read = (f) => fs.readFileSync(new URL('../www/' + f, import.meta.url), 'utf8');
const AUTO = read('auto-backup.js'), OFF = read('offdevice-backup.js');
const MB = 1048576, PIECE_B64 = 4 * MB, DIR = 'SaagarBCC-Backups/', TODAY = '2026-12-24';
const HEAD = Uint8Array.from([83, 66, 67, 67, 49, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

// A stand-in for the Android file plugin. It fails like the real app does when one call carries too much.
function disk(options = {}) {
  const files = new Map(), calls = [];
  const carry = (n) => { if (n > PIECE_B64) throw new Error('APP CLOSED: one call carried ' + n + ' characters'); };
  const has = (p) => { if (!files.has(p)) throw new Error('File does not exist'); return files.get(p); };
  const api = {
    async readdir() { return { files: [...files.keys()].filter((p) => p.startsWith(DIR)).map((p) => ({ name: p.slice(DIR.length) })) }; },
    async writeFile(r) { calls.push(['write', r.path]); carry(r.data.length); files.set(r.path, Buffer.from(r.data, 'base64')); },
    async appendFile(r) {
      if (options.hold) await options.hold(r.path);
      calls.push(['append', r.path]); carry(r.data.length);
      if (options.failAppend) throw new Error('No space left on device');
      files.set(r.path, Buffer.concat([has(r.path), Buffer.from(r.data, 'base64')]));
    },
    async readFile(r) { calls.push(['read', r.path]); const b = has(r.path); carry(b.length * 4 / 3); return { data: b.toString('base64') }; },
    async stat(r) { return { size: has(r.path).length - (options.short && /part$|sccbak$/.test(r.path) ? 1 : 0) }; },
    async rename(r) { calls.push(['rename', r.from, r.to]); if (options.failRename) throw new Error('Unable to rename, unknown reason'); const b = has(r.from); files.delete(r.to); files.set(r.to, b); files.delete(r.from); },
    async deleteFile(r) { calls.push(['delete', r.path]); has(r.path); files.delete(r.path); },
    async getUri(r) { return { uri: 'file:///data/' + r.path }; }
  };
  return { files, calls, api };
}
function auto(storageMb, options = {}) {
  const d = disk(options), values = new Map(Object.entries(options.storage || {}));
  for (let i = 0; i < storageMb; i++) values.set('big_' + i, String.fromCharCode(97 + i % 26).repeat(MB));
  values.set('note', '"शॉप"');
  const fetched = [], whole = [];
  const NativeDate = Date;
  class FixedDate extends NativeDate { constructor(...a) { super(...(a.length ? a : [TODAY + 'T06:00:00.000Z'])); } static now() { return NativeDate.parse(TODAY + 'T06:00:00.000Z'); } }
  const ctx = {
    localStorage: { getItem: (k) => values.has(k) ? values.get(k) : null, setItem: (k, v) => values.set(k, String(v)), removeItem: (k) => values.delete(k), key: (i) => [...values.keys()][i] ?? null, get length() { return values.size; } },
    document: { readyState: 'loading', addEventListener() {} }, console: { log() {}, warn() {} }, TextEncoder, TextDecoder, Uint8Array, Event, Date: FixedDate,
    btoa: (v) => Buffer.from(v, 'binary').toString('base64'), atob: (v) => Buffer.from(v, 'base64').toString('binary'),
    setTimeout() {}, setInterval() {}, dispatchEvent() {},
    fetch: async (url, how) => { fetched.push([url, how && how.cache]); const b = d.files.get(url.replace('https://localhost/_capacitor_file_/data/', '')); const body = options.longRead ? Buffer.concat([b, Buffer.from(' ')]) : b;
      return { ok: !options.badStatus, status: options.badStatus || 200, arrayBuffer: async () => { whole.push(url); return Uint8Array.from(body).buffer; }, body: { getReader: () => ({ read: async () => ({ value: Uint8Array.from(body.subarray(0, 65536)) }), cancel: async () => {} }) } }; },
    Capacitor: { isNativePlatform: () => true, convertFileSrc: (u) => u.replace('file://', 'https://localhost/_capacitor_file_'), Plugins: { Filesystem: d.api } },
    SaagarStore: { ready: () => true, seal: async (b) => { const o = new Uint8Array(HEAD.length + b.length); o.set(HEAD); o.set(b, HEAD.length); return o; }, unseal: async (b) => b.slice(HEAD.length) }
  };
  ctx.window = ctx; vm.createContext(ctx); vm.runInContext(AUTO, ctx);
  return { ...d, ctx, values, fetched, whole, api: ctx.SaagarBackup, names: () => [...d.files.keys()].map((n) => n.replace(DIR, '')).sort() };
}
const FOUR = ['backup-2026-12-24.json', 'latest.json', 'monthly-2026-12.json', 'weekly-2026-W52.json'];

test('daily backup of 40 MB: no call carries more than one piece, and it reads back identical', async () => {
  const t = auto(40);
  const r = await t.api.now();
  assert.equal(r.ok, true, String(r.error)); assert.equal(r.sealed, true);
  assert.deepEqual(t.names(), FOUR);
  assert.equal(t.values.get('bcc_autobackup_last'), TODAY);
  const back = JSON.parse(await t.api.readLatest()).localStorage;
  for (let i = 0; i < 40; i++) assert.equal(back['big_' + i] === t.values.get('big_' + i), true);
  assert.equal(back.note, '"शॉप"');
  assert.ok(t.fetched.length && t.fetched.every((f) => f[1] === 'no-store'), 'a big file is never taken from a cache');
});

test('the next start reads the big files it finds without closing the app', async () => {
  const t = auto(30);
  await t.api.now(); t.calls.length = 0; t.fetched.length = 0;
  const r = await t.api.now();
  assert.equal(r.ok, true, String(r.error));
  assert.equal(t.calls.some((c) => c[0] === 'read'), false);
  assert.equal(t.fetched.length, 4); assert.equal(t.whole.length, 0, 'an encrypted big file is looked at, not opened again');
  assert.deepEqual(t.names(), FOUR);
});

test('a big file replaces the old one only when it is complete: a full disk keeps every older backup', async () => {
  for (const options of [{ failAppend: true }, { short: true }, { failRename: true }]) {
    const t = auto(10, options), old = Buffer.from([...HEAD, ...Buffer.from('{"localStorage":{"k":"1"}}')]);
    for (const n of FOUR) t.files.set(DIR + n, old);
    const r = await t.api.now();
    assert.equal(r.ok, false);
    assert.deepEqual(t.names(), FOUR, 'no unfinished file is left');
    for (const n of FOUR) assert.equal(t.files.get(DIR + n), old);
    assert.equal(t.values.has('bcc_autobackup_last'), false);
  }
});

test('a small backup is written exactly as before: one call a file, no .part', async () => {
  const t = auto(1);
  assert.equal((await t.api.now()).ok, true);
  assert.equal(t.calls.some((c) => c[0] === 'append' || c[0] === 'rename'), false);
  assert.equal(t.fetched.length, 0);
});

test('an unfinished file left by a closed app is removed by the next good backup; other files stay', async () => {
  const t = auto(1);
  t.files.set(DIR + 'backup-2026-12-20.json.1766200000000-1.part', Buffer.from('x')); t.files.set(DIR + 'notes.part', Buffer.from('x'));
  await t.api.now();
  assert.deepEqual(t.names(), [...FOUR, 'notes.part'].sort());
});

test('a backup that finishes first does not remove the unfinished file of one still being written', async () => {
  let free; const wait = new Promise((r) => { free = r; });
  const t = auto(8, { hold: (p) => /-2\.part$/.test(p) ? wait : null });
  const runs = [t.api.now(), t.api.now()];
  const first = await Promise.race(runs);
  assert.equal(first.ok, true, String(first.error)); assert.equal(t.names().filter((n) => /-2\.part$/.test(n)).length, 1);
  free();
  const both = await Promise.all(runs);
  assert.equal(both.every((r) => r.ok), true, String(both.map((r) => r.error)));
  assert.deepEqual(t.names(), FOUR);
  assert.equal(JSON.parse(await t.api.readLatest()).localStorage.big_7.length, MB);
});

test('the limit is exact: the largest file written is one that Restore still opens', async () => {
  const size = async (pad) => { const t = auto(1); t.values.set('pad', 'x'.repeat(pad)); const r = await t.api.now(); const f = t.files.get(DIR + 'latest.json'); return { r, plain: f ? f.length - HEAD.length : 0, t }; };
  const base = (await size(1)).plain - 1, max = 64 * MB - 64;
  const fits = await size(max - base);
  assert.equal(fits.plain, max); assert.equal(fits.r.ok, true);
  assert.equal(JSON.parse(await fits.t.api.readLatest()).localStorage.pad.length, max - base);
  assert.equal((await size(max - base + 1)).r.refused, 'too-large');
});

test('an old readable backup of 10 MB is encrypted without closing the app and without losing it', async () => {
  const t = auto(1), old = JSON.stringify({ localStorage: { old: 'o'.repeat(10 * MB) } });
  t.files.set(DIR + 'monthly-2026-11.json', Buffer.from(old));
  assert.equal((await t.api.now()).ok, true);
  const now = t.files.get(DIR + 'monthly-2026-11.json');
  assert.equal(now.subarray(0, 5).toString(), 'SBCC1'); assert.equal(now.subarray(HEAD.length).equals(Buffer.from(old)), true);
  assert.deepEqual(t.names(), [...FOUR, 'monthly-2026-11.json'].sort(), 'the readable copy is gone');
});

test('a big encrypted backup with a readable copy beside it is still opened, checked and the readable copy removed', async () => {
  const t = auto(10); await t.api.now();
  t.files.set(DIR + 'latest.json.plaintext', Buffer.from('{"localStorage":{"a":"1"}}')); t.whole.length = 0;
  await t.api.now();
  assert.ok(t.whole.some((u) => u.endsWith('/latest.json'))); assert.deepEqual(t.names(), FOUR);
});

test('a refused daily backup does not stop the off-device backup; an empty or suspect one still does', async () => {
  const big = auto(64); let runs = 0; big.ctx.SaagarOffDeviceBackup = { run: async () => { runs++; } };
  assert.equal((await big.api.now()).refused, 'too-large'); assert.equal(runs, 1);
  const none = auto(0, { storage: { bcc_autobackup_log: JSON.stringify([{ ok: true, good: { keys: 40, bytes: 9, date: '2026-12-23' } }]) } }); none.values.delete('note');
  none.ctx.SaagarOffDeviceBackup = { run: async () => { runs++; } };
  assert.equal((await none.api.now()).refused, 'empty'); assert.equal(runs, 1);
  const few = auto(64, { storage: { bcc_autobackup_log: JSON.stringify([{ ok: true, good: { keys: 400, bytes: 9, date: '2026-12-23' } }]) } });
  few.ctx.SaagarOffDeviceBackup = { run: async () => { runs++; } };
  assert.equal((await few.api.now()).refused, 'too-large'); assert.equal(runs, 1, 'too large and suspect: not sent');
});

test('data over 64 MB: refused and told, nothing is written, older backups and the date stay', async () => {
  const t = auto(64), old = Buffer.from([...HEAD, ...Buffer.from('{"localStorage":{"k":"1"}}')]);
  t.files.set(DIR + 'latest.json', old);
  const r = await t.api.now();
  assert.equal(r.ok, false); assert.equal(r.refused, 'too-large');
  assert.deepEqual(t.names(), ['latest.json']); assert.equal(t.files.get(DIR + 'latest.json'), old);
  const s = t.api.status();
  assert.match(s.notice, /over 64 MB/); assert.equal(s.failureEscalated, true); assert.equal(s.lastBackup, 'never');
});

test('a big file that comes back with the wrong length or an error is never restored', async () => {
  const t = auto(10); await t.api.now();
  for (const options of [{ longRead: true }, { badStatus: 404 }]) {
    const bad = auto(0, options); for (const [k, v] of t.files) bad.files.set(k, v);
    assert.equal(await bad.api.readLatest(), null);
  }
});

function off(evidenceMb, options = {}) {
  const d = disk(options), values = new Map(), said = [], sent = [], id = 'a'.repeat(64); let marked = 0;
  const root = {
    crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, safeGet: (k) => values.get(k) ?? null, safeSet: (k, v) => (values.set(k, String(v)), true), safeRemove: (k) => values.delete(k),
    SaagarExportControl: { policy: () => ({ enabled: true }), approveScheduled: () => ({}), authorizeScheduled: () => 'token', beginDelivery: () => true, recordOutcome: (t, o) => (said.push(o), true), revokeScheduled: () => true },
    SaagarPortableBackup: { createRecoveryProfile: async () => ({ keyBase64: 'k', profile: {} }), sealWithKey: async (p) => ({ ciphertext: p.evidence }) },
    freshPortableBackupPayload: async () => ({ localStorage: { a: '1' }, evidence: 'QUJD'.repeat(evidenceMb * MB / 4) }),
    setOffDeviceBackup: () => { marked++; return true; }, auditLog() {}, toast() {},
    Capacitor: { isNativePlatform: () => true, Plugins: { Filesystem: d.api, SaagarKeystore: { wrapKey: async () => ({ wrapped: 'w' }), unwrapKey: async () => ({ data: 'k' }) },
      SaagarOffDevice: { chooseFolder: async () => ({ configured: true, destinationId: id, label: 'Drive' }), status: async () => ({ configured: true, destinationId: id }), copyFromCache: async (r) => { const b = d.files.get(r.path); sent.push(b); return { verified: true, destinationId: id, sha256: 'c'.repeat(64), size: b.length, dailyFile: 'x' }; } } } }
  };
  vm.runInNewContext(OFF, { window: root, TextEncoder, btoa });
  return { ...d, api: root.SaagarOffDeviceBackup, said, sent, marked: () => marked };
}

test('off-device backup of 50 MB: sent whole, in pieces, with a date and nothing left in the cache', async () => {
  const t = off(50);
  const r = await t.api.configure('correct horse battery staple');
  assert.equal(r.verified, true); assert.equal(t.marked(), 1);
  assert.equal(JSON.parse(t.sent[0].toString('utf8')).ciphertext, 'QUJD'.repeat(50 * MB / 4));
  assert.equal(t.files.size, 0);
});

test('off-device backup over 64 MB: nothing is sent, no date, and the status says why', async () => {
  const t = off(64);
  await assert.rejects(t.api.configure('correct horse battery staple'), /over 64 MB/);
  assert.equal(t.sent.length, 0); assert.equal(t.marked(), 0); assert.equal(t.calls.length, 0);
  assert.match(t.api.status().lastError, /over 64 MB/); assert.equal(t.api.status().lastSuccessAt, ''); assert.deepEqual(t.said, ['failed']);
});

test('off-device backup that is not written completely is not sent and leaves no file', async () => {
  for (const options of [{ short: true }, { failAppend: true }]) {
    const t = off(10, options);
    await assert.rejects(t.api.configure('correct horse battery staple'));
    assert.equal(t.sent.length, 0); assert.equal(t.marked(), 0); assert.equal(t.files.size, 0);
  }
});
