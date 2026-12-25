// tests/backup-button-saves-file.test.mjs
// "Create encrypted backup" and "Export migration bundle" must save a real file in the installed app, and must
// never record or announce a backup that is not there. The real shell functions run in a vm against a fake
// Filesystem plugin that behaves like @capacitor/filesystem 6 on Android. All data and passphrases are invented.
// S01_INDEX may point at another copy of index.html (used to prove that these tests fail before the fix).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { shellBox, shell, fn } from './lib/svc1-store-shell.mjs';

const Portable = createRequire(import.meta.url)('../www/portable-backup.js');
const PASS = 'invented test phrase 123';
const FOLDER = 'SaagarBCC-Backups/';
const LAST_BACKUP_KEY = /const LAST_BACKUP_KEY\s*=\s*["']([^"']+)["']/.exec(shell)[1];

// The Android plugin: a missing file rejects, sizes are bytes on disk, and rename deletes the target FIRST, so a
// rename that then fails has already destroyed an older file of the same name (Filesystem.java, copy()).
function fakeFs({ fail = {}, truncate = false } = {}) {
  const files = new Map(), calls = [];
  const step = (name, o) => {
    calls.push({ name, path: o.path || o.from, chars: (o.data || '').length });
    assert.equal(o.directory, 'DOCUMENTS', name + ' uses the Documents folder');
    const f = fail[name];
    if (f && (typeof f !== 'function' || f(o, calls))) throw new Error(name + ' refused');
  };
  const bytes = (o) => { assert.equal(o.encoding, 'utf8'); const b = Buffer.from(o.data, 'utf8'); return truncate ? b.subarray(0, b.length - 1) : b; };
  const need = (p) => { if (!files.has(p)) throw new Error('File does not exist'); return files.get(p); };
  return {
    files, calls,
    async writeFile(o) {
      // a real failed write can leave a partial file behind
      try { step('writeFile', o); } catch (e) { files.set(o.path, Buffer.from('{"for')); throw e; }
      assert.equal(o.recursive, true); files.set(o.path, bytes(o)); return { uri: 'file:///' + o.path };
    },
    async appendFile(o) { step('appendFile', o); files.set(o.path, Buffer.concat([need(o.path), bytes(o)])); },
    async readFile(o) { step('readFile', o); return { data: need(o.path).toString('utf8') }; },
    async stat(o) { step('stat', o); return { type: 'file', size: need(o.path).length }; },
    async rename(o) { files.delete(o.to); step('rename', o); const b = need(o.from); files.delete(o.from); files.set(o.to, b); },
    async deleteFile(o) { step('deleteFile', o); need(o.path); files.delete(o.path); }
  };
}

function app({ lang = null, at = null, fs = null, native = !!fs, prompts = [PASS, PASS], approve = true, seal = null, auditThrows = false } = {}) {
  const data = new Map([['saagar_wsf_v2', '[{"id":"J-1"},{"id":"J-2"}]'], ['saagar_wsf_settings_v1', '{"idHigh":2}']]);
  const box = shellBox(data);
  const { ctx, calls } = box;
  const log = { outcomes: [], approvals: [], downloads: [], order: [] };
  let state = '';
  Object.assign(ctx, {
    Blob, setTimeout: () => 0,
    URL: { createObjectURL: (b) => { log.blob = b; return 'blob:test'; }, revokeObjectURL() {} },
    document: { createElement: () => ({ click() { log.downloads.push(this.download); }, remove() {} }), body: { appendChild() {} } },
    prompt: () => prompts.shift() ?? null,
    closeModal() { log.closed = (log.closed || 0) + 1; }, renderHome() {},
    qmsReadArchiveForBackup: async () => [],
    SaagarEvidence: { snapshotAll: async () => [] },
    SaagarPortableBackup: { seal: seal || ((p, pass) => Portable.seal(p, pass, { iterations: 100000 })) },
    SaagarExportControl: {
      async authorize(o) { log.approvals.push(o); if (!approve) return false; state = 'approved'; return 'token-1'; },
      beginDelivery(t) { if (t !== 'token-1' || state !== 'approved') return false; state = 'delivering'; return true; },
      recordOutcome(t, o) { if (state !== 'delivering') return false; state = o; log.outcomes.push(o); log.order.push('outcome'); return true; }
    }
  });
  if (at) ctx.Date = class extends Date { constructor(...a) { super(...(a.length ? a : [at])); } };
  if (lang) { data.set('saagar_lang', lang); ctx.SaagarI18n = { translate: (s, l) => `[${l}] ${s}` }; }
  if (native || fs) ctx.Capacitor = { isNativePlatform: () => native, Plugins: fs ? { Filesystem: fs } : {} };
  ctx.auditLog = (a, b) => { calls.audit.push([a, b]); log.order.push('audit'); if (auditThrows) throw new Error('audit log full'); };
  const names = ['getLang', 'localIso', 'todayIso', 'downloadText', 'setLastBackup', 'requestBackupPassphrase', 'portableContainerText',
    'migrationManifest', 'fsPluginShell', 'exportMigration', 'exportBackupConfirmed'];
  for (const n of ['saveBackupToDocuments', 'trMsg', 'tooBig']) if (shell.includes('function ' + n + '(')) names.push(n);
  for (const n of names) vm.runInContext(fn(n), ctx);
  const settle = async () => {
    for (let i = 0; i < 1500; i++) {
      if (log.closed && (!log.outcomes.length || calls.toasts.length + calls.alerts.length > log.said)) break;
      await new Promise((r) => setImmediate(r)); await new Promise((r) => setTimeout(r, 2));
    }
    for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  };
  return {
    data, calls, log, fs,
    async tap(src = 'exportBackupConfirmed()') { log.said = 0; box.run(src); await settle(); },
    said: () => calls.toasts.concat(calls.alerts).join('\n'),
    dated: () => data.has(LAST_BACKUP_KEY),
    audited: (a) => calls.audit.filter((x) => x[0] === a)
  };
}

function assertNotClaimed(a) {
  assert.equal(a.dated(), false, 'no backup date');
  assert.equal(a.audited('backup.export').length, 0, 'no backup audit entry');
  assert.equal(a.audited('migration.export').length, 0, 'no migration audit entry');
  assert.doesNotMatch(a.said(), /backup (downloaded|saved)/i);
}
function assertFailed(a) {
  assertNotClaimed(a);
  assert.deepEqual(a.log.outcomes, ['failed']);
  assert.match(a.said(), /NOT saved/);
  assert.deepEqual(a.log.downloads, [], 'no browser download is tried in the installed app');
}

for (const [label, tap, name, scope] of [
  ['backup', 'exportBackupConfirmed()', /^Saagar_Traders_Backup_\d{4}-\d\d-\d\d_\d{6}\.sccbak$/, 'whitelisted-app-keys-only'],
  ['migration bundle', 'exportMigration()', /^SaagarCC_migration_\d{4}-\d\d-\d\d_\d{6}\.sccbak$/, 'full-migration-export']
]) {
  test(`installed app: the ${label} is a real file that opens again, and the user is told where it is`, async () => {
    const a = app({ fs: fakeFs() });
    await a.tap(tap);
    assert.equal(a.fs.files.size, 1, 'exactly one file is on the device');
    const [path, bytes] = [...a.fs.files][0];
    assert.ok(path.startsWith(FOLDER));
    const file = path.slice(FOLDER.length);
    assert.match(file, name);
    assert.equal(a.log.approvals[0].fileName, file, 'the approved name is the saved name');
    const opened = await Portable.open(bytes.toString('utf8'), PASS);
    assert.equal(opened.payload.scope, scope);
    assert.equal(opened.payload.localStorage.saagar_wsf_v2, a.data.get('saagar_wsf_v2'));
    assert.ok(a.said().includes('Documents/' + path));
    assert.equal(a.dated(), true);
    assert.deepEqual(a.log.outcomes, ['downloaded']);
    assert.equal(a.audited('backup.export').length, 1);
    assert.equal(a.audited('backup.export')[0][1].file, path);
    assert.equal(a.audited('migration.export').length, label === 'backup' ? 0 : 1);
    assert.deepEqual(a.log.downloads, []);
    assert.doesNotMatch(file, /^(backup-.*\.json|latest\.json)/, 'the clean-up of old daily backups does not match it');
  });

  test(`installed app: a refused write of the ${label} is reported, not claimed, and leaves nothing behind`, async () => {
    const a = app({ fs: fakeFs({ fail: { writeFile: true } }) });
    await a.tap(tap);
    assertFailed(a);
    assert.equal(a.fs.files.size, 0);
  });
}

test('installed app: a file of the wrong size, a missing file and a failed rename are failures', async () => {
  for (const opts of [{ truncate: true }, { fail: { stat: true } }, { fail: { rename: true } }]) {
    const a = app({ fs: fakeFs(opts) });
    await a.tap();
    assertFailed(a);
    assert.equal(a.fs.files.size, 0, JSON.stringify(opts));
  }
});

test('installed app: a bad final size is a failure, and a file that cannot be removed is named', async () => {
  const badFinal = { stat: (o) => !o.path.endsWith('.part') };
  const a = app({ fs: fakeFs({ fail: badFinal }) });
  await a.tap();
  assertFailed(a);
  assert.equal(a.fs.files.size, 0);
  const b = app({ fs: fakeFs({ fail: { ...badFinal, deleteFile: true } }) });
  await b.tap();
  assertFailed(b);
  assert.ok(b.said().includes([...b.fs.files.keys()][0].slice(FOLDER.length)));
});

test('installed app: until the size is checked the file does not carry a backup name, and a failure keeps an older good file', async () => {
  const a = app({ fs: fakeFs({ fail: { stat: true, deleteFile: true } }) });
  await a.tap();
  assertFailed(a);
  for (const p of a.fs.files.keys()) assert.doesNotMatch(p, /\.(sccbak|json)$/);
  const fs = fakeFs();
  await app({ fs }).tap('exportMigration()');
  const [path, good] = [...fs.files][0];
  for (const fail of [{ writeFile: true }, { rename: true }, { stat: (o) => !o.path.endsWith('.part') }]) {
    const again = fakeFs({ fail });
    again.files.set(path, good);
    // the second export of the same day, some time after the first
    const b = app({ fs: again, at: Date.now() + 5000 });
    await b.tap('exportMigration()');
    assertFailed(b);
    assert.deepEqual([...again.files.keys()], [path]);
    assert.equal(again.files.get(path), good);
  }
});

test('installed app: two exports on one day give two files, and both open', async () => {
  const fs = fakeFs(), noon = new Date(2026, 5, 15, 12, 0, 0).getTime();
  for (const at of [noon, noon + 1000]) await app({ fs, at }).tap('exportMigration()');
  assert.deepEqual([...fs.files.keys()].map((p) => p.slice(FOLDER.length)),
    ['SaagarCC_migration_2026-06-15_120000.sccbak', 'SaagarCC_migration_2026-06-15_120001.sccbak']);
  for (const b of fs.files.values()) assert.equal((await Portable.open(b.toString('utf8'), PASS)).payload.scope, 'full-migration-export');
});

test('installed app: the success box uses a sentence the app can already show in Hindi and Marathi', async () => {
  for (const lang of ['hi', 'mr']) {
    const a = app({ fs: fakeFs(), lang });
    await a.tap();
    assert.ok(a.calls.alerts[0].startsWith(`[${lang}] Encrypted backup downloaded. Keep its recovery passphrase safe.`));
    assert.ok(a.calls.alerts[0].includes('Documents/' + FOLDER));
  }
  const words = readFileSync(new URL('../www/app-i18n.js', import.meta.url), 'utf8');
  assert.ok(words.includes('["Encrypted backup downloaded. Keep its recovery passphrase safe.",'));
});

test('installed app: a backup too large for Restore gets a warning and no backup date, a smaller one neither', async () => {
  const limit = 64 * 1024 * 1024;
  assert.ok(fn('handleRestoreFile').includes('file.size > 64*1024*1024'), 'the limit of Restore');
  for (const [chars, warns] of [[limit + 10, true], [1000, false]]) {
    const a = app({ fs: fakeFs(), seal: async () => ({ ciphertext: 'a'.repeat(chars) }) });
    await a.tap();
    assert.deepEqual(a.log.outcomes, ['downloaded']);
    assert.equal(/WARNING: over 64 MB/.test(a.said()), warns);
    assert.equal(a.dated(), !warns);
  }
});

test('Restore from file: the picker does not filter by type, because Android does not know .sccbak', () => {
  const input = /<input id="restoreFile"[^>]*>/.exec(shell)[0];
  assert.doesNotMatch(input, /accept=/);
  assert.match(input, /handleRestoreFile\(/);
});

test('restore brings back Payroll settlements and still refuses damaged Payroll data', async () => {
  const slips = JSON.stringify([{ id: 'F-1', name: 'Invented Person', net: 1234, settled: [{ fnf: 'F-1', amt: 500 }] }]);
  const suite = JSON.stringify({ rows: [{ id: 'E-1' }], meta: {} });
  const fs = fakeFs(), a = app({ fs });
  a.data.set('payroll_fnf_v1', slips); a.data.set('payroll_suite_v1_2026', suite);
  await a.tap();
  const saved = (await Portable.open([...fs.files.values()][0].toString('utf8'), PASS)).payload.localStorage;
  const box = shellBox(new Map());
  box.ctx.saved = saved;
  const review = box.run('validateRestoreData(saved)');
  assert.deepEqual([...review.invalid], []);
  await box.run('restoreStorageValues(validateRestoreData(saved).valid)');
  box.run('verifyStorageValues(validateRestoreData(saved).valid)');
  assert.equal(box.ls.getItem('payroll_fnf_v1'), slips);
  assert.equal(box.ls.getItem('payroll_suite_v1_2026'), suite);
  const ok = (k, v) => { box.ctx.k = k; box.ctx.v = v; return !!box.run('validateRestoreKeyValue(k, v)').ok; };
  assert.equal(ok('payroll_fnf_v1', '[]'), true);
  for (const bad of ['{"rows":[]}', '{}', '5', 'not json']) assert.equal(ok('payroll_fnf_v1', bad), false, bad);
  assert.equal(ok('payroll_suite_v1_2026', '[]'), false);
  assert.equal(ok('payroll_suite_v1_2026', '{"meta":{}}'), false);
});

test('installed app: a large backup goes over in pieces, is never read back whole, and is complete', async () => {
  const big = { format: 'x', ciphertext: 'abcdefghij'.repeat(1_000_000) };
  const a = app({ fs: fakeFs(), seal: async () => big });
  await a.tap();
  assert.deepEqual(a.log.outcomes, ['downloaded']);
  assert.equal([...a.fs.files.values()][0].toString('utf8'), JSON.stringify(big, null, 2));
  assert.ok(Math.max(...a.fs.calls.map((c) => c.chars)) <= 4 * 1024 * 1024);
  assert.equal(a.fs.calls.some((c) => c.name === 'readFile'), false);
  const cut = app({ fs: fakeFs({ fail: { appendFile: true } }), seal: async () => big });
  await cut.tap();
  assertFailed(cut);
  assert.equal(cut.fs.files.size, 0);
});

test('installed app without the file plugin: a failure, not a silent browser download', async () => {
  const a = app({ native: true });
  await a.tap();
  assertFailed(a);
});

test('installed app: an audit log error after a good save does not turn it into a failure', async () => {
  const a = app({ fs: fakeFs(), auditThrows: true });
  await a.tap();
  assert.equal(a.fs.files.size, 1);
  assert.equal(a.dated(), true);
  assert.deepEqual(a.log.outcomes, ['downloaded']);
  assert.doesNotMatch(a.said(), /NOT saved|failed/);
});

test('nothing is saved or recorded without the passphrase, the approval or the encryption', async () => {
  for (const opts of [{ prompts: [null] }, { prompts: ['short'] }, { prompts: [PASS, 'another phrase 456'] }, { approve: false },
    { seal: async () => { throw new Error('no crypto'); } }]) {
    const a = app({ fs: fakeFs(), ...opts });
    await a.tap();
    assertNotClaimed(a);
    assert.equal(a.fs.files.size, 0);
    assert.deepEqual(a.log.outcomes, []);
    if (opts.seal) assert.match(a.said(), /Backup encryption failed: no crypto/);
  }
});

test('plain browser: the download works as before', async () => {
  const a = app();
  await a.tap();
  assert.equal(a.log.downloads.length, 1);
  assert.equal(a.log.downloads[0], a.log.approvals[0].fileName);
  assert.ok((await Portable.open(await a.log.blob.text(), PASS)).payload.localStorage.saagar_wsf_v2);
  assert.equal(a.dated(), true);
  assert.deepEqual(a.log.outcomes, ['downloaded']);
  assert.ok(a.calls.toasts.includes('Encrypted backup downloaded. Keep its recovery passphrase safe.'));
});
