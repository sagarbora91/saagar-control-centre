// Service wave 2, governance T15: the owner allowed exactly 15 changes to existing Phase 1 test checks (plan section 5, rows A-1 to A-14, and A-15 =
// svc1-ui-source U10; owner decisions of 2026-11-19). This file stops anybody from changing a Phase 1 test more widely than that.
// Reference = the committed tests of the wave start commit 031841f (read with git, read-only). It skips with a message when git or that commit is missing.
// For each of the ten amended test files: every line that disappears must be one of the lines the row names, and the number of lines removed and added
// stays inside a small limit. Every other committed test, test helper and approval record must be byte-identical to the commit.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const here = path.dirname(fileURLToPath(import.meta.url));
// GIT = the repo that holds the wave-start commit (read only). NOW = the tree whose tests are judged: the repo, or a scratch copy named by
// SVC2_GOV_ROOT (used only to prove this file fails on a too-wide amendment).
const GIT = path.resolve(here, '..');
const REPO = path.resolve(process.env.SVC2_GOV_ROOT || GIT);
const BASE = '031841f';
// Storage wave (F1/F2, owner word 2026-12-02: "Re-record hashes"): www/storage-core.js changed on purpose. Its recorded hash was re-recorded in the wave-1 and wave-2
// frozen tables, so the wave-1 frozen table is the ONE Phase 1 fixture allowed to differ from the wave-start commit; its new sha is pinned in g0-baseline.json.
const STORAGE_REBOUND_FIXTURE = 'tests/fixtures/service-wave-1/g0-frozen.json';
// Service wave 3, item 21 (owner decision given in chat, 2026-12-05: "Yes, approve both", then "Yes, amend them"): the sentence of the code JOB_CLOSED changed on purpose.
// Row A-18: the Phase 1 capability register may differ from the wave-start commit in exactly that one "meaning" line; its new sha is pinned here.
const WAVE3_REGISTER_FIXTURE = 'tests/fixtures/service-wave-1/capability-register.json';
const WAVE3_REGISTER_SHA256 = 'a5a60b3f811a2fc3538e8912795a7a81bf1bea6e2e628494f9751ced63cdbd5a';
const OLD_JOB_CLOSED = 'This job is closed. Parts cannot be issued or returned on it.';
const NEW_JOB_CLOSED = 'This job has been billed. Parts cannot be issued or returned on it. If a credit note was made, use Put back in stock.';

function git(args, opts = {}) {
  return execFileSync('git', args, { cwd: GIT, encoding: opts.buf ? 'buffer' : 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
}
let SKIP = false;
try { git(['cat-file', '-e', BASE + '^{commit}']); } catch (e) { SKIP = 'git or the wave start commit ' + BASE + ' is not available here'; }

// every name of a list, in any order, on one line
const allOf = (names) => new RegExp(names.map((n) => '(?=.*' + n.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + ')').join(''));
const TEN = ['serviceAdvancesHeld', 'serviceBillSummary', 'serviceCreditNote', 'serviceDaySummary', 'serviceReceipt', 'serviceRefundVoucher', 'serviceRevenue',
  'serviceTaxInvoiceV2', 'serviceUnbilledIssues', 'serviceWarrantySheet'].map((n) => "'" + n + "'");
const BILLING7 = ['calc', 'docs', 'money', 'migrate', 'core', 'ui', 'area-ui'].map((n) => "'www/service-billing-" + n + ".js'");
const OLD_NOTICE = 'Money for counter sales is not posted to the Expense ledger in this version. Record the cash in the usual way.';
const NEW_NOTICE = 'Counter sale money is taken as a receipt in Billing and goes to the cash book.';
const lit = (t) => t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

// the one shared save-helper line of Fix 2, and the two ETP bans exactly as they stood at the wave start
const SAVE_HELPER = 'function stStore() { try { var p = window.parent && window.parent !== window ? window.parent.SaagarStore : null; return p || null; } catch (e) { return null; } }';
const ETP_BAN_HTML = String.raw`/SaagarEtp(?:NativeStore|VerifiedReader|ImportRuntime)|readFacts\s*\(|Capacitor\.Plugins|localStorage|indexedDB|window\.parent|parent\.postMessage|navigator\.share|\.download\s*=/);`;
const ETP_BAN_ETP = String.raw`/SaagarEtp(?:NativeStore|VerifiedReader|ImportRuntime)|readFacts\s*\(|Capacitor\.Plugins|localStorage|indexedDB|window\.parent|parent\.postMessage/);`;

// the nine files and what each may lose (old lines, by pattern) and gain (a count, and the text: every added line that is not blank or a
// comment must match one of `added`). One entry per plan row.
const ROWS = [
  { rows: 'A-1, A-2', file: 'tests/svc1-store-primitives.test.mjs', removed: [/Object\.keys\(Store\.SERIES\)\.sort\(\), \[/, /Object\.keys\(Store\.STREAMS\)\.sort\(\), \[/], maxRemoved: 2, maxAdded: 2, added: [/^\s*assert\.deepEqual\(Object\.keys\(Store\.SERIES\)\.sort\(\), \['ADJ', 'CSL', 'GRN', 'ISS', 'OLD', 'OPN', 'RET', 'SAR', 'SCN', 'SCR', 'SRC', 'SRF', 'SV'\]\);\s*$/,
    /^\s*assert\.deepEqual\(Object\.keys\(Store\.STREAMS\)\.sort\(\), \['audit', 'config', 'defective', 'docs', 'invoices', 'labour', 'ledger', 'parts', 'receipts'\]\);\s*$/] },
  { rows: 'A-3', file: 'tests/svc1-gov-capability-register.test.mjs', removed: [/const streamsInStore = Object\.keys\(store\.STREAMS\)\.sort\(\);/], maxRemoved: 1, maxAdded: 3, addedMustNotMatch: [/streamsInReg\s*=/], added: [/^\s*const W2_STREAMS = \[\s*'invoices',\s*'receipts'\s*\];\s*$/, /^\s*const streamsInStore = Object\.keys\(store\.STREAMS\)\.filter\(\(\w+\) => !W2_STREAMS\.includes\(\w+\)\)\.sort\(\);\s*$/] },
  // Backup and restore repair, December 2026 (A-25, A-26): the shell page changed in the blocks of tests/fixtures/backup-fix-2026-12/index-edits.json. The two
  // checks of its size follow, and T1.1 undoes those blocks first and then compares with the G0 page exactly as before. Every line is named in full.
  { rows: 'A-4, A-25', allAdded: true, file: 'tests/svc1-gov-guards.test.mjs', removed: [/INTEGRATOR_MAY_EDIT/,
    new RegExp('^' + lit("test('T1.1 www/index.html grew by exactly 14 + 20 bytes: the service line of STORAGE_RULES and the D3 step-up guard, nothing else', () => {") + '$'),
    new RegExp('^' + lit("  assert.equal(buf.length, 579803 + 20, 'index.html must be 579,823 bytes');") + '$'),
    new RegExp('^' + lit("  const reverted = text.replace(AFTER, BEFORE).replace(D3_AFTER, D3_BEFORE);") + '$'),
    new RegExp('^' + lit("  assert.equal(Buffer.byteLength(reverted, 'utf8'), G0.indexHtml.bytes, 'undoing the one edit gives the G0 size');") + '$'),
    new RegExp('^' + lit("  assert.equal(sha256(Buffer.from(reverted, 'utf8')), G0.indexHtml.sha256, 'undoing the one edit gives the exact G0 text');") + '$')], maxRemoved: 6, maxAdded: 10, addedMustNotMatch: [/modules\/expense\/index\.html/], added: [/^const WAVE2_EDITED = Object\.freeze\(\['www\/integration-bridge\.js'\]\);\s*$/, /^\s*if \(INTEGRATOR_MAY_EDIT\.includes\(rel\) \|\| WAVE2_EDITED\.includes\(rel\)\) continue;\s*$/,
    new RegExp('^' + lit("import { undoBackupFix } from './lib/backup-fix-edits.mjs';") + '$'),
    new RegExp('^' + lit("test('T1.1 www/index.html differs from G0 by the service line of STORAGE_RULES, the D3 step-up guard and the listed backup repair, nothing else', () => {") + '$'),
    new RegExp('^' + lit("  assert.equal(buf.length, 580510, 'index.html must be 580510 bytes');") + '$'),
    new RegExp('^' + lit("  const beforeRepair = undoBackupFix(text);") + '$'),
    new RegExp('^' + lit("  assert.equal(Buffer.byteLength(beforeRepair, 'utf8'), 579803 + 20, 'without the backup repair it is 579,823 bytes');") + '$'),
    new RegExp('^' + lit("  const reverted = beforeRepair.replace(AFTER, BEFORE).replace(D3_AFTER, D3_BEFORE);") + '$'),
    new RegExp('^' + lit("  assert.equal(Buffer.byteLength(reverted, 'utf8'), G0.indexHtml.bytes, 'undoing the edits gives the G0 size');") + '$'),
    new RegExp('^' + lit("  assert.equal(sha256(Buffer.from(reverted, 'utf8')), G0.indexHtml.sha256, 'undoing the edits gives the exact G0 text');") + '$')] },
  { rows: 'A-26', allAdded: true, file: 'tests/svc1-store-backup.test.mjs', removed: [new RegExp('^' + lit("  // 579,803 after the prefix edit, plus the 20-byte step-up guard of the second pass (D3) = 579,823") + '$'),
    new RegExp('^' + lit("  assert.equal(bytes.length, 579823);") + '$')], maxRemoved: 2, maxAdded: 2,
    added: [new RegExp('^' + lit("  assert.equal(bytes.length, 580510);") + '$')] },
  { rows: 'A-5, A-15', file: 'tests/svc1-ui-source.test.mjs', removed: [/const BLOCK = CSS\.slice\(CSS\.indexOf\(MARK\)\);/, /frag\.rows\.map\(/, /ui\.phrases\(\)/], maxRemoved: 3, maxAdded: 8, added: [/^const BLOCK = CSS\.slice\(CSS\.indexOf\(MARK\), CSS\.indexOf\('\/\* SERVICE-BILLING-2026-11 \*\/'\) === -1 \? undefined : CSS\.indexOf\('\/\* SERVICE-BILLING-2026-11 \*\/'\)\);\s*$/,
    new RegExp("^\\s*const \\w+ = '" + lit(OLD_NOTICE) + "';\\s*$"), new RegExp("^\\s*const \\w+ = '" + lit(NEW_NOTICE) + "';\\s*$"),
    /^\s*assert\.deepEqual\(frag\.rows\.map\(\(r\) => \(r\[0\] === \w+ \? \w+ : r\[0\]\)\)\.sort\(\), JSON\.parse\(JSON\.stringify\(ui\.phrases\(\)\)\)\);\s*$/] },
  { rows: 'A-6', file: 'tests/svc1-gov-page-wiring.test.mjs', removed: [/const allowed = \[/, /removed\.length <= 2/], maxRemoved: 2, maxAdded: 3, added: [/^\s*const allowed = \[\/btn-back-dash'\\\)\\\.style\\\.display\/, \/if \\\(!cur \\\|\\\| svcInvoiceLocked\\\(cur\\\)\\\) return;\/, \/if \\\(!\\\(parseRupee\\\(del\\\.finalAmt\\\) > 0\\\)\\\) \\\{\/\];\s*$/,
    /^\s*assert\.ok\(removed\.length <= 3, '[^']*'\);\s*$/] },
  { rows: 'A-7, A-8, A-10, A-13', file: 'tests/svc1-gov-integration-state.test.mjs', removed: [/assert\.deepEqual\(created, SEVEN/, /\.length, 80, /, /const QUOTE_OK = /, /const allowed = \[\/\^www/], maxRemoved: 4, maxAdded: 10, added: [new RegExp('^\\s*assert\\.deepEqual\\(created, SEVEN\\.map\\(\\(f\\) => f\\.file\\)\\.concat\\(\\[' + BILLING7.map(lit).map((x) => '(?=.*' + x + ')').join('')),
    /^\s*assert\.equal\(\(text\.match\(\/\\n\/g\) \|\| \[\]\)\.length, 81, '[^']*'\);\s*$/,
    /^const QUOTE_OK = new Set\(\['owner decision given in chat, 2026-11-12', 'owner decision given in chat, 2026-11-13', 'owner decision given in chat, 2026-11-18'\]\);\s*$/,
    allOf(['/^www\\/service-billing-[a-z-]+\\.js$/', '/^tests\\/svc2-[a-z0-9-]+\\.test\\.mjs$/', '/^tests\\/lib\\/svc2-[a-z0-9-]+\\.mjs$/', '/^tests\\/fixtures\\/service-wave-2\\//', '/^verification\\/audit\\/approvals\\/SERVICE-WAVE-2-/'])] },
  { rows: 'A-9', file: 'tests/svc1-gov-new-files-rules.test.mjs', removed: [/assert\.deepEqual\(holders\.sort\(\)/], maxRemoved: 1, maxAdded: 2, added: [/^\s*assert\.deepEqual\(holders\.sort\(\), \['www\/index\.html', 'www\/integration-bridge\.js', 'www\/service-stores-store\.js'\]\);\s*$/] },
  { rows: 'A-11', file: 'tests/svc1-ui-screens.test.mjs', removed: [/Money for counter sales is not posted to the Expense ledger in this version/], maxRemoved: 1, maxAdded: 2, added: [/^\s*has\(a\.rootHtml\(\), \/Counter sale money is taken as a receipt in Billing and goes to the cash book(\\\.)?\/\);\s*$/] },
  { rows: 'A-12', file: 'tests/svc1-gov-phrases.test.mjs', removed: [/const known = new Set\(rowsOf\(path\.join\(l10n, 'PHRASES\.json'\)\)/, /for \(const f of fragmentFiles\(\)\) for \(const r of rowsOf\(f\)\) known\.add\(r\[0\]\);/, /const stale = rows\.filter\(/, /const unescaped = /], maxRemoved: 4, maxAdded: 10, added: [new RegExp("^\\s*const RETIRED = \\['" + lit(OLD_NOTICE) + "'\\];\\s*$"), /^\s*if \(RETIRED\.includes\(phrase\)\) return false;\s*$/,
    /^\s*\{?.*service-wave-2.*PHRASES.*known\.add\(r\[0\]\).*$/] },
  // Service wave 3, item 21: the JOB_CLOSED sentence became "This job has been billed. ... use Put back in stock." (A-16 and A-17; A-18 is the register, below; no phrase test needed a change: A-19 unused)
  { rows: 'A-16', file: 'tests/svc1-ui-realcore.test.mjs', removed: [/This job is closed\\\. Parts cannot be issued or returned on it\\\./], maxRemoved: 1, maxAdded: 1,
    added: [/^\s*has\(a\.jobHtml\(\), \/This job has been billed\\\. Parts cannot be issued or returned on it\\\. If a credit note was made, use Put back in stock\\\.\/\);\s*$/] },
  { rows: 'A-17', file: 'tests/svc1-ui-job.test.mjs', removed: [/\['JOB_CLOSED', \/This job is closed\\\.\/\]/], maxRemoved: 1, maxAdded: 1,
    added: [/^\s*for \(const \[code, text\] of \[.*\['JOB_CLOSED', \/This job has been billed\\\.\/\]\]\) \{\s*$/] },
  // Storage fixes 1 and 2 (approval record STORAGE-FIX2-GUARD-EDITS-OWNER-APPROVAL-2026-12-22.json): the read-stall limit, and the save-helper exception in two ETP tests
  { rows: 'A-20', allAdded: true, file: 'tests/native-storage-large-record-upgrade.test.mjs', removed: [/^  assert\.match\(core, \/NATIVE_READ_STALL_TIMEOUT_MS = 15000\/\);$/], maxRemoved: 1, maxAdded: 1,
    added: [/^  assert\.match\(core, \/NATIVE_READ_STALL_TIMEOUT_MS = 45000\/\);$/] },
  { rows: 'A-21, A-24', allAdded: true, file: 'tests/etp-module-import-ui.test.mjs', removed: [new RegExp('^' + lit(String.raw`  assert.ok((html.match(/resetImportFiles\(\);/g) || []).length >= 2);`) + '$'), new RegExp('^' + lit('  assert.doesNotMatch(html, ' + ETP_BAN_HTML) + '$')], maxRemoved: 2, maxAdded: 7,
    added: [new RegExp('^' + lit("  const SAVE_HELPER = '" + SAVE_HELPER + "';") + '$'),
      new RegExp('^' + lit("  assert.equal(html.split(SAVE_HELPER).length, 2, 'the save helper line occurs exactly once');") + '$'),
      new RegExp('^' + lit("  assert.doesNotMatch(html.replace(SAVE_HELPER, ''), " + ETP_BAN_HTML) + '$'),
      new RegExp('^' + lit(String.raw`  assert.match(html, /stSaved\(function \(\) \{ resetImportFiles\(\); setBusy\(false\); setNotice\(okText, 'success'\); \}, null, ST_RETRY\);/);`) + '$'),
      new RegExp('^' + lit(String.raw`  assert.equal((html.match(/await waitForSave\(/g) || []).length, 2, 'both success paths go through the one save wait');`) + '$')] },
  { rows: 'A-22', allAdded: true, file: 'tests/etp-module-shell.test.mjs', removed: [new RegExp('^' + lit('  assert.doesNotMatch(etp, ' + ETP_BAN_ETP) + '$')], maxRemoved: 1, maxAdded: 4,
    added: [new RegExp('^' + lit("  const SAVE_HELPER = '" + SAVE_HELPER + "';") + '$'),
      new RegExp('^' + lit("  assert.equal(etp.split(SAVE_HELPER).length, 2, 'the save helper line occurs exactly once');") + '$'),
      new RegExp('^' + lit("  assert.doesNotMatch(etp.replace(SAVE_HELPER, ''), " + ETP_BAN_ETP) + '$')] },
  // approval record STORAGE-FIX2-SOURCE-CHECKS-OWNER-APPROVAL-2026-12-22.json: the same exception in the third ETP test (A-23), and the ETP reset check (A-24, above)
  { rows: 'A-23', allAdded: true, file: 'tests/phase6h1-etp-analytics-presentation.test.mjs', removed: [new RegExp('^' + lit(String.raw`test('analytics remains behind the governed read facade with no iframe native/raw access',()=>{assert.match(gateway,/Object\.defineProperty\(readFacade, 'loadAnalytics'/);assert.match(gateway,/analyticsApi\.build/);assert.doesNotMatch(html,/SaagarEtp(?:NativeStore|VerifiedReader)|readFacts\s*\(|Capacitor\.Plugins|window\.parent|parent\.postMessage/);});`) + '$')], maxRemoved: 1, maxAdded: 2,
    added: [new RegExp('^' + lit(String.raw`const SAVE_HELPER='function stStore() { try { var p = window.parent && window.parent !== window ? window.parent.SaagarStore : null; return p || null; } catch (e) { return null; } }'; // Fix 2: this one shared line may read the parent store; the ban below holds for everything else`) + '$'),
      new RegExp('^' + lit(String.raw`test('analytics remains behind the governed read facade with no iframe native/raw access',()=>{assert.match(gateway,/Object\.defineProperty\(readFacade, 'loadAnalytics'/);assert.match(gateway,/analyticsApi\.build/);assert.equal(html.split(SAVE_HELPER).length,2);assert.doesNotMatch(html.replace(SAVE_HELPER,''),/SaagarEtp(?:NativeStore|VerifiedReader)|readFacts\s*\(|Capacitor\.Plugins|window\.parent|parent\.postMessage/);});`) + '$')] },
  { rows: 'A-14', file: 'tests/fix-s02-reports-role.test.mjs', removed: [/assert\.equal\(listed\.length, 25 \+ svc\.length\);/], maxRemoved: 1, maxAdded: 3, added: [allOf(['const svc2 = ['].concat(TEN)), /^\s*assert\.equal\(listed\.length, 25 \+ svc\.length \+ svc2\.length\);\s*$/] }
];

function lines(text) { return text.split('\n'); }
function multiset(arr) { const m = new Map(); for (const l of arr) m.set(l, (m.get(l) || 0) + 1); return m; }
function diffLines(oldText, newText) {
  const a = multiset(lines(oldText));
  const b = multiset(lines(newText));
  const removed = [];
  const added = [];
  for (const [l, n] of a) { const d = n - (b.get(l) || 0); for (let i = 0; i < d; i += 1) removed.push(l); }
  for (const [l, n] of b) { const d = n - (a.get(l) || 0); for (let i = 0; i < d; i += 1) added.push(l); }
  return { removed, added };
}
const baseText = (rel) => git(['show', BASE + ':' + rel]);
const nowText = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('T15.1 the table names the seventeen files of the approved rows (A-1 to A-15 of wave 2, A-16 and A-17 of wave 3, A-20 to A-24 of the storage fixes, A-25 and A-26 of the backup repair; A-18 is the register), each exists at the wave start and now', { skip: SKIP }, () => {
  assert.equal(ROWS.length, 17);
  const rows = ROWS.flatMap((r) => r.rows.split(', '));
  assert.deepEqual(rows.sort(), ['A-1', 'A-10', 'A-11', 'A-12', 'A-13', 'A-14', 'A-15', 'A-16', 'A-17', 'A-2', 'A-20', 'A-21', 'A-22', 'A-23', 'A-24', 'A-25', 'A-26', 'A-3', 'A-4', 'A-5', 'A-6', 'A-7', 'A-8', 'A-9']);
  for (const r of ROWS) {
    assert.ok(baseText(r.file).length > 100, r.file + ' at the wave start');
    assert.ok(fs.existsSync(path.join(REPO, r.file)), r.file + ' now');
  }
});

for (const r of ROWS) {
  test('T15.2 ' + r.rows + ': ' + r.file + ' differs from the wave-start text only in the lines the row names', { skip: SKIP }, () => {
    const d = diffLines(baseText(r.file), nowText(r.file));
    const stray = d.removed.filter((l) => !r.removed.some((re) => re.test(l)));
    assert.deepEqual(stray, [], 'a line was removed or changed that the approved row does not name');
    const strayAdded = d.added.filter((l) => l.trim() !== '' && !/^\s*\/\//.test(l) && !r.added.some((re) => re.test(l)));
    assert.deepEqual(strayAdded, [], 'an added line is not the text the approved row names (plan section 5)');
    assert.ok(d.removed.length <= r.maxRemoved, d.removed.length + ' lines removed, at most ' + r.maxRemoved + ' are approved');
    assert.ok(d.added.length <= r.maxAdded, d.added.length + ' lines added, at most ' + r.maxAdded + ' are approved');
    // a row marked allAdded replaces a check: every new line it names must really be there, so the check cannot simply be deleted or commented out
    if (r.allAdded) for (const re of r.added) assert.equal(d.added.filter((l) => re.test(l)).length, 1, 'a line the approved row names is missing: ' + re);
    for (const re of r.addedMustNotMatch || []) assert.deepEqual(d.added.filter((l) => re.test(l)), [], 'an added line does what the owner did not approve');
    // an approved edit never loosens an assertion into nothing: the number of assert calls cannot fall by more than the lines removed
    const count = (t) => (t.match(/assert\.|has\(|expect\(/g) || []).length;
    assert.ok(count(nowText(r.file)) >= count(baseText(r.file)) - r.maxRemoved, 'the number of assertions fell');
  });
}

// Committed test files the integrator must change by plan section 6, and nothing else:
// - S-6 regenerates the fix-wave undo registry with its tool (its freeze and its owner-approved anchor entry must not move: T15.3b);
// - the commit-time ledger overlay (section 6, after commit 1) replaces the two count tests with the copies measured in the workspace.
const WORKSPACE = process.env.SVC_W2_WORKSPACE || 'E:\\Projects\\Saagar Control Centre Workspace\\service-wave-2';
const INTEGRATOR_FILES = Object.freeze({
  'tests/fixtures/fix-wave/undo-registry.json': 'S-6 registry regeneration (tool)',
  'tests/modular-capability-delta.test.mjs': 'commit-time ledger overlay',
  'tests/phase1-shared-spine.test.mjs': 'commit-time ledger overlay'
});
const OVERLAY_TESTS = ['tests/modular-capability-delta.test.mjs', 'tests/phase1-shared-spine.test.mjs'];
const overlayCopy = (rel) => path.join(WORKSPACE, 'integration', 'ledger-overlay', ...rel.split('/'));

test('T15.3 every other committed test and test helper is byte-identical to the wave start (nothing outside the ten files was weakened)', { skip: SKIP }, () => {
  const amended = new Set(ROWS.map((r) => r.file));
  const listed = git(['ls-tree', '-r', BASE, 'tests', 'verification/audit/approvals']).split('\n').filter(Boolean).map((l) => {
    const m = /^(\d+) blob ([0-9a-f]{40})\t(.+)$/.exec(l);
    return m ? { sha: m[2], file: m[3] } : null;
  }).filter(Boolean);
  assert.ok(listed.length > 380, 'the wave start holds the committed tests');
  const bad = [];
  const existing = listed.filter((x) => !amended.has(x.file) && !Object.prototype.hasOwnProperty.call(INTEGRATOR_FILES, x.file) && x.file !== STORAGE_REBOUND_FIXTURE && x.file !== WAVE3_REGISTER_FIXTURE && fs.existsSync(path.join(REPO, x.file)));
  for (let i = 0; i < existing.length; i += 200) {
    const part = existing.slice(i, i + 200);
    const out = execFileSync('git', ['hash-object', '--no-filters', '--'].concat(part.map((x) => path.join(REPO, x.file))), { cwd: GIT, encoding: 'utf8' }).split('\n').filter(Boolean);
    part.forEach((x, k) => { if (out[k] !== x.sha) bad.push(x.file); });
  }
  assert.deepEqual(bad.slice(0, 20), [], bad.length + ' committed files changed that no approved row covers');
  const gone = listed.filter((x) => !fs.existsSync(path.join(REPO, x.file))).map((x) => x.file);
  assert.deepEqual(gone, [], 'a committed test or approval record was deleted');
});

test('T15.3b the files the integrator must change move only as the plan says: the registry keeps its freeze and anchor entry; an overlay test equals its measured copy', { skip: SKIP }, () => {
  const base = JSON.parse(git(['show', BASE + ':tests/fixtures/fix-wave/undo-registry.json']));
  const now = JSON.parse(fs.readFileSync(path.join(REPO, 'tests/fixtures/fix-wave/undo-registry.json'), 'utf8'));
  assert.deepEqual(now.preWaveFreeze, base.preWaveFreeze, 'the registry freeze never moves');
  assert.deepEqual(now.ownerApprovedAuditAnchorChanges, base.ownerApprovedAuditAnchorChanges, 'the owner-approved anchor entry is kept');
  for (const rel of OVERLAY_TESTS) {
    const nowBuf = fs.readFileSync(path.join(REPO, rel));
    const baseBuf = Buffer.from(git(['show', BASE + ':' + rel], { buf: true }));
    if (nowBuf.equals(baseBuf)) continue;
    assert.ok(fs.existsSync(overlayCopy(rel)), rel + ' changed but the measured overlay copy is not there');
    assert.ok(nowBuf.equals(fs.readFileSync(overlayCopy(rel))), rel + ' changed and is not the measured overlay copy');
  }
});

test('T15.4 the Phase 1 fixtures keep their wave-start bytes (the register and the frozen table are never regenerated or rewritten to fit)', { skip: SKIP }, () => {
  const listed = git(['ls-tree', '-r', BASE, 'tests/fixtures/service-wave-1']).split('\n').filter(Boolean).map((l) => /^(\d+) blob ([0-9a-f]{40})\t(.+)$/.exec(l)).filter(Boolean);
  assert.ok(listed.length >= 2);
  for (const m of listed) {
    if (m[3] === STORAGE_REBOUND_FIXTURE) {
      const pinned = JSON.parse(fs.readFileSync(path.join(REPO, 'tests/fixtures/service-wave-2/g0-baseline.json'), 'utf8')).phase1Fixtures.g0FrozenSha256;
      assert.equal(createHash('sha256').update(fs.readFileSync(path.join(REPO, m[3]))).digest('hex'), pinned, m[3] + ' (storage-wave re-record, sha pinned in g0-baseline.json)');
      continue;
    }
    if (m[3] === WAVE3_REGISTER_FIXTURE) {
      // A-18: exactly one line may differ from the wave-start text (the JOB_CLOSED meaning), and the whole file is pinned by sha256
      assert.equal(createHash('sha256').update(fs.readFileSync(path.join(REPO, m[3]))).digest('hex'), WAVE3_REGISTER_SHA256, m[3] + ' (wave 3, item 21, sha pinned here)');
      const d = diffLines(baseText(m[3]), nowText(m[3]));
      assert.deepEqual(d.removed.map((l) => l.trim()), ['"meaning": "' + OLD_JOB_CLOSED + '"'], m[3] + ': the only removed line');
      assert.deepEqual(d.added.map((l) => l.trim()), ['"meaning": "' + NEW_JOB_CLOSED + '"'], m[3] + ': the only added line');
      continue;
    }
    const out = execFileSync('git', ['hash-object', '--no-filters', '--', path.join(REPO, m[3])], { cwd: GIT, encoding: 'utf8' }).trim();
    assert.equal(out, m[2], m[3]);
  }
});

test('T15.5 only the fifteen approved rows are open: the Expense page and the analyser are not named by any amended test (option (a) of the double-income fix)', { skip: SKIP }, () => {
  for (const r of ROWS) {
    const d = diffLines(baseText(r.file), nowText(r.file));
    for (const l of d.added) assert.equal(/modules\/expense\/index\.html/.test(l), false, r.file + ': ' + l);
  }
});
