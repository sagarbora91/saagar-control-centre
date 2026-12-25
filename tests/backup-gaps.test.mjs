// tests/backup-gaps.test.mjs
// Control desk notes are in every backup, a file that Restore refuses (over 64 MB) never counts as a backup on any path,
// a factory reset stops when its safety backup is such a file, and the warnings exist in Hindi and Marathi.
// The real shell functions run in a vm. All data and passphrases are invented. S01_INDEX may point at another index.html.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { shellBox, shell, fn } from './lib/svc1-store-shell.mjs';

const Portable = createRequire(import.meta.url)('../www/portable-backup.js');
const PASS = 'invented test phrase 123', NOTES = 'saagar_c1_controls_v1', LIMIT = 64 * 1024 * 1024;
const notes = JSON.stringify({ payroll: { note: 'Invented note', priorNet: 10, currentNet: 20 }, tax: { reason: 'CA review', shareHistory: [{ at: '2026-01-02T00:00:00.000Z', by: 'Invented', period: '2026-01', reason: 'CA review' }] } });
const key = (n) => new RegExp('const ' + n + '\\s*=\\s*["\']([^"\']+)["\']').exec(shell)[1];
const LAST = key('LAST_BACKUP_KEY'), OFF = key('OFFDEVICE_BACKUP_KEY');
const BIG = 'WARNING: over 64 MB. Restore cannot open it.';
const NOT_SAVED = 'Backup was NOT saved. Older backups are unchanged. Check the free space and try again.';

// the four sentences, read back from the page; app-i18n.js stays untouched (OD-5 on hold)
const tr = (m, lang) => vm.runInNewContext('var window = {};' + fn('trMsg') + 'function getLang(){ return lang; } trMsg(m)', { m, lang });

function app({ chars = 0, lang = null, native = true, confirmed = true, refuse = false, readBack = (t) => t } = {}) {
  const data = new Map([['saagar_wsf_v2', '[{"id":"J-1"}]'], [NOTES, notes]]);
  const box = shellBox(data), { ctx, calls } = box;
  const log = { outcomes: [], shared: 0, files: new Map(), downloads: 0, asked: [] };
  const Filesystem = {
    async writeFile(o) { if (refuse) throw new Error('refused'); log.big = Math.max(log.big || 0, o.data.length); log.files.set(o.path, o.data); return {}; },
    async appendFile(o) { log.big = Math.max(log.big, o.data.length); log.files.set(o.path, log.files.get(o.path) + o.data); },
    async readFile(o) { log.read = Math.max(log.read || 0, log.files.get(o.path).length); return { data: log.files.get(o.path) }; },
    async stat(o) { return { size: log.files.get(o.path).length }; },
    async rename(o) { log.files.set(o.to, log.files.get(o.from)); log.files.delete(o.from); },
    async deleteFile(o) { log.files.delete(o.path); },
    async getUri(o) { return { uri: 'file:///' + o.path }; }
  };
  Object.assign(ctx, {
    Blob, btoa, unescape, setTimeout: () => 0,
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    document: { createElement: () => ({ click() { log.downloads += 1; }, remove() {} }), body: { appendChild() {} } },
    prompt: () => PASS, confirm: (m) => { log.asked.push(m); return confirmed; }, closeModal() {}, renderHome() {},
    qmsReadArchiveForBackup: async () => [], SaagarEvidence: { snapshotAll: async () => [] },
    SaagarPortableBackup: { open: Portable.open, seal: chars ? async () => ({ c: 'a'.repeat(chars) }) : (p, w) => Portable.seal(p, w, { iterations: 100000 }) },
    SaagarExportControl: { authorize: async () => 'token', beginDelivery: () => true, recordOutcome: (t, o) => { log.outcomes.push(o); return true; } },
    fetch: async (u) => ({ ok: true, text: async () => readBack(log.files.get(u.replace('web:file:///', ''))) }),
    Capacitor: { isNativePlatform: () => native, convertFileSrc: (u) => 'web:' + u, Plugins: native ? { Filesystem, Share: { async share(o) { log.shared += 1; log.uris = o.files; return {}; } } } : {} }
  });
  if (lang) { data.set('saagar_lang', lang); ctx.SaagarI18n = { translate: (m, l) => `[${l}] ${m}` }; }
  for (const n of ['getLang', 'localIso', 'todayIso', 'downloadText', 'setLastBackup', 'setOffDeviceBackup', 'requestBackupPassphrase', 'portableContainerText',
    'fsPluginShell', 'capsShare', 'migrationManifest', 'exportMigration', 'saveBackupToDocuments', 'trMsg', 'tooBig', 'exportBackupConfirmed', 'freshPortableBackupPayload', 'shareBackup', 'factoryResetSafetyBackup'])
    if (shell.includes('function ' + n + '(')) vm.runInContext(fn(n), ctx);
  return {
    data, box, calls, log,
    said: () => calls.toasts.concat(calls.alerts).join('\n'),
    dates: () => [data.has(LAST), data.has(OFF)],
    async tap(src) {
      box.run(src);
      for (let i = 0; i < 3000 && !log.outcomes.length; i++) await new Promise((r) => setTimeout(r, 2));
      for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 1));
    }
  };
}

test('control desk notes and the share history are in the backup, the shared copy and the migration payload, and come back', async () => {
  const a = app();
  assert.equal(a.box.run('backupPayload()').localStorage[NOTES], notes);
  await a.tap('shareBackup()');
  const file = [...a.log.files.values()][0];
  const saved = (await Portable.open(file, PASS)).payload.localStorage;
  assert.equal(saved[NOTES], notes);
  const b = shellBox(new Map());
  b.ctx.saved = saved;
  const review = b.run('validateRestoreData(saved)');
  assert.deepEqual([[...review.invalid], [...review.rejected]], [[], []]);
  await b.run('restoreStorageValues(validateRestoreData(saved).valid)');
  assert.equal(b.ls.getItem(NOTES), notes);
});

test('a backup from before this change leaves the notes on the device alone', async () => {
  const b = shellBox(new Map([[NOTES, notes]]));
  await b.run('restoreStorageValues(validateRestoreData({saagar_wsf_v2:"[]"}).valid)');
  assert.equal(b.ls.getItem(NOTES), notes);
});

test('damaged control desk notes are refused by Restore', () => {
  const b = shellBox(new Map());
  for (const [v, ok] of [['{}', true], [notes, true], ['[]', false], ['null', false], ['5', false], ['{"tax":"x"}', false], ['{"tax":[]}', false], ['"x"', false], ['not json', false], ['', false]]) {
    b.ctx.v = v;
    assert.equal(b.run(`validateRestoreKeyValue('${NOTES}', v)`).ok, ok, v);
  }
});

test('resetting one module does not take the shared notes with it', () => {
  const b = shellBox(new Map([[NOTES, notes]]));
  for (const id of b.run('Object.keys(STORAGE_RULES)')) assert.equal(b.run(`keysForModule('${id}')`).length, 0, id);
});

test('the limit is the limit of Restore, to the byte', () => {
  assert.ok(fn('handleRestoreFile').includes('file.size > 64*1024*1024'));
  const b = app().box;
  b.ctx.n = LIMIT;
  assert.equal(b.run('tooBig({length:n})'), '');
  assert.equal(b.run('tooBig({length:n+1})'), BIG);
});

test('Share to Drive: over 64 MB it warns before and after, and records no backup date', async () => {
  const a = app({ chars: LIMIT });
  await a.tap('shareBackup()');
  assert.equal(a.log.shared, 1, 'the file can still be shared');
  assert.ok(a.log.big <= 4 * 1024 * 1024, 'Android gets it in pieces: one 80 MB write crashed the app on the emulator');
  const [name, text] = [...a.log.files][0];
  assert.match(name, /^Saagar_Traders_Backup_[\d-]+_\d{6}\.sccbak$/);
  assert.deepEqual([...a.log.uris], ['file:///' + name]);
  assert.ok(text.length > LIMIT);
  assert.deepEqual(a.calls.alerts, [BIG]);
  assert.equal(a.calls.toasts.at(-1), BIG);
  assert.deepEqual(a.dates(), [false, false]);
  assert.deepEqual(a.log.outcomes, ['shared']);
  assert.equal(a.calls.audit.some((x) => x[0] === 'backup.share.completed'), false);
  assert.doesNotMatch(a.said(), /confirmed/);
  assert.equal(a.calls.audit.filter((x) => x[0] === 'backup.share.tooBig').length, 1);
});

test('Share to Drive: a refused write shares nothing and records nothing', async () => {
  const a = app({ refuse: true });
  await a.tap('shareBackup()');
  assert.equal(a.log.shared, 0);
  assert.equal(a.log.files.size, 0);
  assert.deepEqual(a.dates(), [false, false]);
  assert.deepEqual(a.log.outcomes, ['failed']);
  assert.match(a.calls.toasts.at(-1), /^Share failed: refused/);
});

test('Share to Drive: a normal backup works as before, and an unfinished one records nothing', async () => {
  const a = app();
  await a.tap('shareBackup()');
  assert.deepEqual(a.dates(), [true, true]);
  assert.deepEqual(a.calls.alerts, []);
  assert.equal(a.calls.toasts.at(-1), 'Encrypted off-device backup confirmed');
  for (const chars of [0, LIMIT]) {
    const b = app({ chars, confirmed: false });
    await b.tap('shareBackup()');
    assert.deepEqual(b.dates(), [false, false]);
    assert.deepEqual(b.log.outcomes, ['cancelled']);
  }
});

test('plain browser: a file over 64 MB is downloaded with the warning and without a date', async () => {
  for (const src of ['shareBackup()', 'exportBackupConfirmed()']) for (const chars of [0, LIMIT]) {
    const a = app({ chars, native: false });
    await a.tap(src);
    assert.equal(a.log.downloads, 1);
    assert.deepEqual(a.dates(), [!chars, false], src);
    assert.equal(a.calls.toasts.at(-1) === BIG, !!chars, src);
  }
});

test('installed app: a backup or migration bundle over 64 MB is named with the warning only, never as a success', async () => {
  for (const src of ['exportBackupConfirmed()', 'exportMigration()']) {
    const a = app({ chars: LIMIT });
    await a.tap(src);
    assert.equal(a.calls.alerts.length, 1);
    assert.ok(a.calls.alerts[0].startsWith(BIG + '\n\nDocuments/'), src);
    assert.doesNotMatch(a.said(), /downloaded|saved/i);
    assert.deepEqual(a.dates(), [false, false]);
    assert.equal(a.calls.audit.find((x) => x[0] === 'backup.export')[1].tooBig, true);
  }
});

test('factory reset: over 64 MB it stops before anything is written or deleted', async () => {
  const a = app({ chars: LIMIT }), before = JSON.stringify([...a.data]);
  const r = await a.box.run(`factoryResetSafetyBackup(['saagar_wsf_v2','${NOTES}'])`);
  assert.equal(r.ok, false);
  assert.equal(r.error, BIG);
  assert.equal(a.log.files.size, 0);
  assert.equal(JSON.stringify([...a.data]), before);
  const src = fn('factoryReset');
  assert.ok(/if\(!res \|\| !res\.ok\)\{[\s\S]*?return;\s*\}[\s\S]*factoryResetWipe\(keys\)/.test(src), 'no wipe without a good safety backup');
});

test('factory reset: a normal safety backup is still written, opened again and dated', async () => {
  const a = app();
  const r = await a.box.run(`factoryResetSafetyBackup(['saagar_wsf_v2','${NOTES}'])`);
  assert.equal(r.ok, true, r.error);
  assert.equal(a.log.files.size, 1);
  assert.equal((await Portable.open([...a.log.files.values()][0], PASS)).payload.localStorage[NOTES], notes);
  assert.equal(a.dates()[0], true);
});

test('factory reset: a big safety backup goes to the phone in pieces and never comes back in one call', async () => {
  const a = app({ chars: 53 * 1024 * 1024 });
  a.box.ctx.SaagarPortableBackup.open = async (text) => { a.log.opened = text.length; return { payload: JSON.parse(JSON.stringify(a.box.run('backupPayload()'))) }; };
  const r = await a.box.run(`factoryResetSafetyBackup(['saagar_wsf_v2','${NOTES}'])`);
  assert.equal(r.ok, true, r.error);
  assert.ok(a.log.big <= 4 * 1024 * 1024, 'largest write ' + a.log.big);
  assert.equal(a.log.read, undefined, 'the file is not read through one plugin call');
  assert.ok(a.log.opened > 53 * 1024 * 1024, 'the whole file was read back and opened');
  assert.match([...a.log.files.keys()].join(), /^SaagarBCC-Backups\/pre-reset-[\d-]+\.sccbak$/, 'one finished file, no .part');
  assert.equal(r.file, 'Documents/' + [...a.log.files.keys()][0]);
});

test('factory reset: a file that reads back differently, or cannot be written or read, stops the reset', async () => {
  const flip = (t) => t.slice(0, 200) + (t[200] === 'A' ? 'B' : 'A') + t.slice(201);
  for (const over of [{ readBack: flip }, { readBack: (t) => t.slice(0, -1) }, { readBack: () => 'Not Found' }, { readBack: () => { throw new Error('no answer'); } }, { refuse: true }]) {
    const a = app(over), before = JSON.stringify([...a.data]);
    const r = await a.box.run(`factoryResetSafetyBackup(['saagar_wsf_v2','${NOTES}'])`);
    assert.equal(r.ok, false); assert.ok(r.error);
    assert.deepEqual(a.dates(), [false, false]); assert.deepEqual(a.log.outcomes, ['failed']);
    assert.equal(JSON.stringify([...a.data]), before);
  }
});

test('factory reset: another good backup with the same number of records is not taken for this one', async () => {
  const a = app();   // the same content sealed again: same length, it opens, but it is not the file that was written
  a.box.ctx.fetch = async () => ({ ok: true, text: async () => { const now = [...a.log.files.values()][0], text = await a.box.ctx.portableContainerText((await Portable.open(now, PASS)).payload, PASS); a.log.same = text.length === now.length && text !== now; return text; } });
  const r = await a.box.run(`factoryResetSafetyBackup(['saagar_wsf_v2','${NOTES}'])`);
  assert.equal(a.log.same, true, 'same length, other file'); assert.equal(r.ok, false); assert.match(r.error, /^read-back verification failed for Documents\//); assert.deepEqual(a.dates(), [false, false]);
});

test('the two warnings are shown in Hindi and Marathi', async () => {
  for (const lang of ['hi', 'mr']) {
    for (const s of [BIG, NOT_SAVED]) assert.match(tr(s, lang), /^[^A-Za-z]*[\u0900-\u097F]/, lang + ' ' + s);
    const a = app({ lang, refuse: true });
    await a.tap('exportBackupConfirmed()');
    assert.ok(a.calls.alerts[0].startsWith(tr(NOT_SAVED, lang)));
    assert.match(a.calls.alerts[0], /\.sccbak\nrefused$/);
    assert.deepEqual(a.dates(), [false, false]);
    const b = app({ lang, chars: LIMIT });
    await b.tap('exportBackupConfirmed()');
    assert.ok(b.calls.alerts[0].startsWith(tr(BIG, lang) + '\n\nDocuments/'));
    assert.deepEqual(b.dates(), [false, false]);
  }
  const ok = app({ lang: 'hi' });
  await ok.tap('exportBackupConfirmed()');
  assert.ok(ok.calls.alerts[0].startsWith('[hi] Encrypted backup downloaded.'), 'other sentences still go through the shared phrases');
  const en = app({ refuse: true });
  await en.tap('exportBackupConfirmed()');
  assert.ok(en.calls.alerts[0].startsWith(NOT_SAVED));
});
