# SAAGAR Control Centre — Safe Android Audit Handoff

**Updated:** 2026-11-12 (Asia/Kolkata)
**Purpose:** authoritative resume point for the Phase-5 carryover and Phase-6 build programme.

## RESUME HERE — Restored on new PC; Wave 1 engineering baseline — 2026-11-11

### CURRENT STATE (2026-11-12): read this first; it supersedes every "uncommitted" statement in the Wave sub-sections below

Waves 1 to 6 are committed as `5553124` and `d6eab0b` on `agent/modular-phase1-shared-spine-v2` and pushed to the `github` remote; `main` is untouched (`9bf9653`). Audit check A2-04 (duplicate `VERSION`/`STORE` in the bridge files) was fixed before the commit. The wording "uncommitted", "HEAD 605002f", "nothing is committed" and "not commit-ready" below is the history of each wave and is no longer true. Untracked on purpose: `AGENTS.md`, `CLAUDE.md`, `.tmp-etp-synthetic-fixtures-device/` and the PHASE-5-FIREBASE physical-catalog exception document (it holds a personal e-mail address; the owner decides); `graphify-out/` is ignored. Still open: `test:mah3` (2 red) and `whole-app-audit-runner` (3 red, product-anchor fingerprint); A10-01 not passed; new signing key and bridge key not created; GATE-ETP-BRIDGE-TRUST closed; nothing run on the Tab S7. The debug APKs in `Saagar Control Centre Workspace\builds\2026-11\` (wave 6) were built BEFORE the A2-04 rename, so they do not match the committed bytes; rebuild before any device test. CI result for `d6eab0b`: not verified. Wave 7 (release tooling, owner documents) is uncommitted work on top of `d6eab0b`.

**Update 2026-11-21.** Service wave 2 (Phase 2 billing) is COMMITTED and PUSHED on the owner's word: `c9292a7` (the wave, 138 paths) and `b179901` (the capability ledger) on `agent/modular-phase1-shared-spine-v2`; `main` is untouched (`9bf9653`). It includes the durability fix found on the Android emulator: in the Service page every money, stock and job save waits for the real save before a number, "Saved" or printing is allowed, and Service is held behind "Preparing storage for first use" during the first load (`storage-core.js` and the shell `index.html` unchanged). Emulator (Android 15, invented data): nothing the app called saved was lost; nothing has run on the Tab S7. Latest APKs: `Saagar Control Centre Workspace\builds\2026-11\*-service2-durability2-2026-11-20.apk`. The same 6-second save timer still applies to the other eleven modules (a possible storage wave, owner to decide). Owner's open items: `Saagar Control Centre Workspace\service-wave-2\OWNER-OPEN-ITEMS.md`. The wording "uncommitted" in the sub-section below is its history and no longer true.

**Update 2026-12-02.** Storage findings F1 and F2 are fixed in `www/storage-core.js` on the owner's word and committed as `5756a2a` and pushed (`main` still `9bf9653`); the owner approved the frozen-file change in chat the same day, recorded in `verification/audit/approvals/STORAGE-CORE-F1-F2-OWNER-APPROVAL-2026-12-02.json` (not yet committed). Native saves run after 250 ms with a 1.5 s cap, a forced flush follows the dirty mark, and writes made during the first-load copy are carried over. Pinned hashes were re-recorded in the wave fixtures, the undo registry and the capability ledger. On the emulator a write force-stopped about 300 ms later is kept; the old build lost it. F2 is proven by unit test only. Open: one unexplained blocked start after a 300 ms kill on the plain APK, nothing run on the Tab S7, and the other eleven modules now use the faster timer without an emulator re-check.

**Update 2026-12-05.** Service Phase 3 has a standalone core, NOT committed and NOT audited: `service-wave-3/service-recon-core.js` with `service-wave-3/recon-core.test.mjs` (11 tests, all pass). It checks a CSV stock file (every bad row reported, nothing partly imported, diff against existing stock) and reconciles a CCPT export against the billing list (matched, round-off, amount differs, date differs, missing on either side, duplicate). It is read only and copies no party name. It is built on INVENTED file layouts; real CCPT exports and the ETP folder have not been seen, and Excel and the ETP bridge are not built. It is not wired into the app: guard T1.6 allows no new file in `www`, and on the owner's word it stays standalone until a guard amendment is approved. Suites on 2026-12-05 under the memory cap: the Service Phase 2 suite had no failure; the Service Phase 1 suite had two reds, a load-timing test that passes alone and the I8 new-files guard, which is red only because the storage approval record above is still uncommitted. Nothing was committed or pushed on 2026-12-05 (owner: "Not now").

**Update 2026-12-05, evening (wave 3; it replaces the paragraph above where they differ).** Nothing is committed or pushed; the branch head is still `5756a2a`. State file and the owner's decisions in his words: `Saagar Control Centre Workspace\service-wave-3\WAVE-STATE.md`; reports in `service-wave-3\reports\`. Three pieces of work were done by sub-sessions (Sonnet built and fixed, Opus audited).
(1) Phase 3 standalone logic, repo folder `service-wave-3/`, six files: the reconcile core above (rewritten after audit), claims, dispatch, custody, turnaround time and an Excel reader that uses the JSZip copy already in `www`. Seven test files, all green when the orchestrator re-ran them one at a time. Opus audited in four rounds (reports A, A2, A3): the first two rounds failed the files, the fixes followed, and the last round passes five files; the last two points of the Excel reader were fixed after that round and are checked by its tests only. All of it is read only, built on invented CCPT layouts and not wired into the app. Owner decisions of the day: a round-off of 1 to 99 paise is not clean; one Titan credit note may cover several claims while it has a positive balance; only the Owner, a Super Admin and the Store Manager may cancel a dispatch or undo a delivery (the app has no Super Admin role today); the watch key for repeat repairs is the case number (no job field has that name today). Before wiring: real CCPT exports, the role and field mapping, the month of each comparison, the owner's word on guard T1.6, and a run in the app and on the Tab S7.
(2) Two small fixes in the app, approved by the owner in chat (`service-wave-3\OWNER-DECISIONS-wave-3.md`): notes in the Stores area now refuse a phone number with Billing's own rule and message (Billing hands the check over through a new `textCheck` entry on its port; without Billing the notes work as before), and the Return message on a billed job now reads "This job has been billed. Parts cannot be issued or returned on it. If a credit note was made, use Put back in stock." Phase 1 tests were amended for the new sentence (rows A-16 to A-18 of the amendment guard). ONE RED IS OURS AND OPEN: `svc2-gov-guards` T1.4 still pins the old fingerprint of the Phase 1 capability register in `tests/fixtures/service-wave-2/g0-baseline.json`; the re-pin was refused by the permission system in the sub-session and waits for the owner's word, or the new sentence must be undone. The other suites were as expected by the sub-session's run (the orchestrator did not re-run them): the Planning canary, timing test T74 and guard I8 are the known reds. The APKs do not contain these two fixes.
(3) Emulator re-check of the storage fix (`reports\E-emulator-recheck.md`; it writes a small key through each module's page, so it proves the shared store path and not each module's own Add button). Plain APK: all eleven other modules kept a write that was force-stopped about 300 ms later. Dummy-data APK: Expense lost it in three of five tries and Leave in one of five; both kept it when the kill came 1 s or 3 s later. Plain APK with 120 KB writes, 33 restarts: 24 kept, 6 lost, 3 blocked starts (STORE_TIMEOUT, fail-closed, normal again on the next restart, each after a lost write or another blocked start). The cause is not diagnosed and nothing was changed. A power failure at about 17:30 cut the trials at 33 of 40; afterwards the LodgeTablet emulator did not boot in three tries and was not wiped (owner to decide). Nothing has run on the Tab S7.
Uncommitted at the end of 2026-12-05: this file, the storage approval record, `service-wave-3/`, four `www/service-*.js` files, five test and fixture files, `package.json`, the capability ledger and the new test `tests/svc2-stores-phone.test.mjs`.

**Update 2026-12-22 (newest; overrides the paragraphs below where they differ).** On the owner's word ("Yes approved, start V1 wave 1") the four guard edits listed as waiting on 2026-12-13 were made (approval record `verification/audit/approvals/STORAGE-FIX2-GUARD-EDITS-OWNER-APPROVAL-2026-12-22.json`), the capability ledger was rebuilt, and Fix 1, Fix 2 and this file were committed and pushed to the working branch; `main` was not pushed. That commit is `8317416`. It left three source checks red because of Fix 2. On the owner's second word that day three narrow test edits were made (approval record `verification/audit/approvals/STORAGE-FIX2-SOURCE-CHECKS-OWNER-APPROVAL-2026-12-22.json`): audit check A2-01 in `tests/phase1-shared-spine.test.mjs` accepts the six pinned bodies of the shared save helper, in module pages only; `tests/phase6h1-etp-analytics-presentation.test.mjs` excepts the one exact helper line from its `window.parent` ban; `tests/etp-module-import-ui.test.mjs` checks the one shared reset call. Suites after these edits: manifest 8 of 8, fix-wave 573 of 573, `test:svc2` no failure (1672 tests, 1 skipped), `test:svc1` one failure (I8, old), `test:modular` one failure (the Planning canary, old). Outside the suites five old reds remain: the DSR and QMS canaries and three `whole-app-audit-runner` checks. Two debug APKs built from `8317416` contain both fixes (workspace `builds\2026-12\`, names ending `v1wave1-2026-12-22`). Fix 1 has a first emulator run: start-up freezes of 8 and 17 seconds opened, freezes of 40 seconds blocked and opened on the next start. Fix 2 is not yet proven on the emulator, and nothing has run on the Tab S7; later results are in the workspace under `v1-wave-1\`.

**Update 2026-12-13.** Scope decision by the owner: Version 1 is the main app, the eleven modules and Service up to and including Phase 2, to be made production ready and used daily by store staff; Version 2 is everything else and is planned for 2028, after six to nine months of Version 1 use. Storage: the lost writes and blocked starts seen on the emulator were diagnosed (a kill inside the save window; a blocked start is the app's main thread frozen for more than six seconds at start). On the owner's word ("Yes approved") two fixes were built. Fix 1 changes the frozen file `www/storage-core.js`: a waiting notice at six seconds, a late answer is accepted, the hard limit is thirty seconds, and the read stall limit is forty-five seconds; approval record `verification/audit/approvals/STORAGE-CORE-FIX1-OWNER-APPROVAL-2026-12-13.json`; new test `tests/svc2-storage-fix1-patient-boot.test.mjs`. Fix 2 makes every one of the eleven module pages (grooming, planning, payroll, dsr, expense, stock, leave, qms, tax, cro_audit, etp) show a success message only after `SaagarStore.flush()` answers true, or after `bulkAsync` resolves true for a bulk job; each page carries the same pasted ES5 helper; one new test per module, `tests/svc2-fix2-saved-waits-*.test.mjs`, registered in `test:svc2`. Each module was built by an Opus agent and audited by a Sonnet agent until it passed; reports are in the workspace under `service-wave-3\reports\` (G, H diagnosis; I to Q Fix 1 and the pilot; R and S per module; T re-pin). Pins refreshed: module manifest, golden hashes, fix-wave undo registry, both frozen tables and the workspace copies. NOT refreshed: the capability ledger, because its analyser hard-codes sixty changed capabilities and now sees sixty-seven (no unclassified change in a read-only run). Suites run by the orchestrator after the re-pin: manifest all pass; fix-wave all pass; `test:svc2` 1668 tests with three failures (D16, T1.2b, T15.3); `test:svc1` one failure (I8); `test:modular` four failures (the Planning canary and three stale-ledger tests). Outside the suites, also red: the two ETP guard tests that forbid `window.parent` in the ETP page, and two runtime canaries (DSR, QMS). D16 clears on commit; the others need guard edits or an evidence refresh, which need the owner's word. NOTHING of this is committed or pushed: the branch head is still `fa39dcf`. No APK contains Fix 1 or Fix 2, and nothing from this day has run on the emulator or the Tab S7. Known and not fixed: three rare cases where `flush()` answers true while a key is not durable; the shell bridge can emit the DSR submitted event before the save is real; ETP owner-panel completion messages do not wait for a save; unused Expense bill photos are never deleted. Owner documents written this day, in the workspace: `INVENTORY.md` (pending work and the next wave plan), `00Resume.md`, and under `v1-release\` the Version 1 pending inventory, the Version 2 roadmap and the real-data collection spreadsheet. State file: `service-wave-3\WAVE-STATE.md`, sections dated 2026-12-13.

**Update 2026-12-12 (newest).** On the owner's word ("lets do it", to the four steps put to him that day) the red guard T1.4 was cleared by two edits: the new fingerprint of the reworded Phase 1 capability register in `tests/fixtures/service-wave-2/g0-baseline.json`, and that register allowed to differ in the one T1.4 check of `tests/svc2-gov-guards.test.mjs`. The orchestrator then ran the five big suites itself, one at a time under the memory guard: the Phase 2 suite, the fix-wave suite and the manifest suite had no failure; the Phase 1 suite had one red, guard I8; the modular suite had one red, the Planning canary. Both are old. Correction to the two paragraphs above: I8 does not clear when the storage approval record is committed. It compares the files on disk with a saved workspace snapshot and an allowed list, and the record's name is not on that list; clearing it needs one more allowed pattern in that guard, which waits for the owner's word. The wave 3 work, the storage approval record and this file were then committed and pushed on the same word; the commit ids are in `Saagar Control Centre Workspace\00Resume.md` and in the repo's `CLAUDE.md` (a file cannot name its own commit).

**Update 2026-11-13 (supersedes the paragraph above where they differ).** Everything is now committed and pushed on the same branch: Wave 7 and the fix wave as `f76570c`, Service Phase 1 as `1a5bc48` plus the capability-ledger overlay `3c52879` (branch head). `main` is still untouched. The words "uncommitted" in the Wave 7, fix wave and Service Phase 1 sub-sections below are history. Known red now: `test:mah3` 3 (DSR, QMS, Planning screen evidence; Planning also makes `test:modular` 87 of 88) and `whole-app-audit-runner` 3. Newest debug APKs: `*-service1-2026-11-13.apk` in the workspace `builds\2026-11\`. CI for these pushes: not verified. Nothing has run on the Tab S7. Planned next, not started: the real-data wave (`Saagar Control Centre Workspace\real-data\REAL-DATA-WAVE-PLAN.md`; waits for the owner's consolidated ETP files; real data never enters this repo) and Service Phases 2 to 5 (wait for owner facts listed in `service-wave-1\SERVICE-PHASE-1-SUMMARY.md`).

**Restore.** The repo was restored from the old-PC backup to `E:\Projects\saagar-control-centre`.
The old `C:\Codex\...` and `V:\Co work\...` paths no longer exist. Workspace and reports:
`E:\Projects\Saagar Control Centre Workspace` (wave reports in `wave-1\`, inventory in
`PENDING_WORK_INVENTORY.md`). HEAD `605002f`, branch `agent/modular-phase1-shared-spine-v2`.
The unpushed branch tips were backed up to GitHub as tags `backup/old-pc-2026-11-11/<branch>`;
the tags are not present locally, but the final audit (A5) confirmed via `git ls-remote github`
that 13 such tags exist, each pointing at the matching local branch tip. The second remote `origin` is a dead old-PC `V:/` path; the live remote is `github`.

**Test baseline on this PC (Node 25.9.0; Node 24.22.2 gives identical failing sets for phase0, security and modular, the only suites run on it).**
Node version is not a factor; every cause is repo content.

| Suite | tests | pass | fail |
|---|---|---|---|
| `test:phase0` | 70 | 66 | 4 |
| `test:security` | 101 | 100 | 1 |
| `test:modular` | 76 | 69 | 7 |
| `test:etp` | 229 | 228 | 1 |
| `test:phase6i` / `test:v6-etp-final-uat` / `test:reports` | 3 / 24 / 9 | all | 0 |

Audited causes (no source, test or hash was changed):
- Commit `605002f` (synthetic demo) added a `demoService` block to `www/modules/etp/index.html` and a
  `document.write` loader to `www/index.html` without extending the reconstruction helpers or the MAH-4
  allow-count. This explains all 4 phase0 failures and several modular failures. A scratch-copy fix made
  phase0 72/72 with no expected hash changed; the MAH-4 count 2 to 3 is an owner security-policy decision.
- A3 capability drift 704 to 735 (mostly older than `605002f`; ledger is pending-owner-approval).
- A hidden older cause: the historical-manifest reconstruction error "sharedAssets must contain exactly
  ten entries" (since about `d080a0e`); fixing the 605002f helpers alone leaves mah3/mah4 red.
- `test:security`: stale assertion at `tests/d3-service-integration.test.mjs:129` (720px, now 899px per `a2db88d`).
- `test:etp`: `605002f` made the module-bridge `etpReadGateway` prefer the synthetic demo gateway; this is
  a narrow-gateway security assertion and needs a policy decision before the test is updated.
- `test:offline` and `test:phase6h` stop at that etp failure; their later links were run directly.
  The phase6h1 remainder gave 81 tests, 78 pass, 3 fail (ETP identity annotations, the phase6g
  shell-responsive reconstruction test and the Phase 6C frozen-profile test, all the `605002f` cause);
  6h2 to 6h5 plus integration gave 31/31.

**Debug APK.** `npm.cmd run build:apk` succeeded (Gradle BUILD SUCCESSFUL). 7,270,849 bytes,
`com.saagartraders.bcc`, versionCode 600, versionName 6, minSdk 23, debug-signed (CN=Android Debug),
copy at `Saagar Control Centre Workspace\wave-1\SaagarCC-debug-wave1.apk`. Not run on a device.

**Local branches and rescued patches.** `etp-synthetic-fixtures` (re-landed as `4fcda83`) and
`etp-verified-presentation` (re-landed as `05fdd9f`) are superseded. `p4c1-lazy-freeze-blockers`
(`8d62d42`) and `p4c-a10-shell-performance` (`c7dfcbd`) are documented rejected candidates.
`p4c-a10-module-perf-v2` (`bcfc7ca`, narrow app-i18n preload) is unique and has no recorded verdict.
All 11 rescued patches are already present in HEAD in equal or stronger form (for the a7-a8-tests
patch only test names and opening lines were matched); discarding is supported.
`github/main` (`9bf9653`) is a strict ancestor of HEAD (262 behind) and its workflow can overwrite
the `latest` release on any branch push. Nothing was deleted, merged or pushed.

**Open owner decisions.** (1) Approve the `605002f` reversal rules in `tests/lib/phase6g-shell-source.mjs`
and `tests/lib/phase6h1-etp-source.mjs`, and the MAH-4 policy for the demo `document.write` sink.
(2) Re-baseline the capability ledger 704 to 735 and review the 31 new ETP capabilities.
(3) Approve the one-line 720 to 899 test edit. (4) Decide the etp-module-shell bridge assertion.
(5) `bcfc7ca` stays archived or not. (6) Lockfile-only update of `@capacitor/android` to 6.2.3 (the only
production-dependency vulnerability) and whether to plan Capacitor 8. (7) How to update `github/main`.
(8) Production-signing environment: clean worktree at `a2db88d`, signing material, local-maven.
(9) Confirm discarding the 11 rescued patches and decide on the 13 unmerged `github` branches.

**Release identity and signing.** The production keystore was not in the backup. The 24 Aug approval
(versionName 2.9 / versionCode 209) and the 25 Aug V6 build (versionName 6 / versionCode 600) disagree;
the owner must choose the release identity.

**Not done in this wave:** nothing was committed, pushed, signed or published. The pre-existing
uncommitted work was left untouched. Frozen identities were not re-bound.

Reports: `E:\Projects\Saagar Control Centre Workspace\wave-1\`.

### Service wave 2, Phase 2 billing (finished, audited, uncommitted) - 2026-11-20

Sits on top of Service Phase 1 (below), uncommitted and unpushed on top of `031841f`. Version stays V 1.601. Plan, specs, owner decisions and every writer, tester, auditor and integration report are in `Saagar Control Centre Workspace\service-wave-2\` (`PLAN-service-wave-2.md`, `OWNER-DECISIONS-service-wave-2.md`, `WAVE-STATE.md`, `reports\`, `integration\`). Owner summary: `service-wave-2\SERVICE-PHASE-2-SUMMARY.md`; one row per function with its proof: `service-wave-2\FUNCTION-TABLE.md`; the final audit: `service-wave-2\FA-final-audit.md`.

**What changed.** The Service module got Phase 2 of the system of record: estimates and approvals, the bill (tax invoice) with discounts, GST and round-off, the CCPT link and the "Service bill summary (not a tax invoice)" print, advance, balance and counter receipts, refunds and reversals, cancel and re-bill, credit notes with "Put back in stock", job void, the no-charge sheet, billing settings (discount limit and the two role lists, Owner with the PIN), the Billing area beside Stores (day summary, advances held, parts issued but not billed, bills and receipts, old items), the bring-in of old invoices and advances, and ten new papers and lists in `saagar-report.js`. Seven new `www` files (`service-billing-calc.js`, `-docs.js`, `-money.js`, `-migrate.js`, `-core.js`, `-ui.js`, `-area-ui.js`) are loaded by the Service page only; the shell loads none of them. Edited files: `www/modules/service/index.html` (insert-only wave lines, every hook guarded), its stylesheet, `www/saagar-report.js`, `www/integration-bridge.js` (Service receipts and refunds become Expense rows; one void marker row per receipt-paid job; the Expense page itself is not edited), `www/shared/shell-search.js`, `www/shared/module-mobile-common.css` (owner decision D10, the side-panel fix), and `www/service-stores-*.js` (small changes for the billing hand-over). Storage: two new streams under the existing prefix `saagar_svcs_`, `invoices` and `receipts` (per financial year, so every key is already in the backup and restore rules); bill and receipt numbers look like `SV/2026-27/0001` and restart on 1 April; the device keeps the highest number given per series and year, so putting back an older backup on the same tablet cannot make a number repeat (`SCHEMA.md`, block "Service Billing (Phase 2)"). No shell edit: `www/index.html` is unchanged at 579,823 bytes (limit 580,636), and `app-i18n.js` and `storage-core.js` are unchanged. Fifteen Phase 1 and fix-wave checks were amended (rows A-1 to A-15, in the pinned wording) by owner decision given in chat, 2026-11-19; the guard test `svc2-gov-phase1-amendments` pins them. Nothing in Phase 3 to 5 was built (Excel and bridge imports, reconciliation, claims, e-invoice). Hindi and Marathi stay on hold: the new phrases are collected in `service-wave-2\l10n\PHRASES.json`.

**How history tests stay valid.** The fix-wave undo registry was regenerated by its tool: it still undoes every changed file to the pre-fix-wave bytes, lists the fourteen Service files of both waves as created, and the frozen pre-wave identity and the audit-anchor entry did not move. No frozen expected value was edited. Current identities were refreshed by the project scripts for the Service page, its stylesheet and the shared mobile sheet (module manifest and golden file).

**Capability ledger.** The ledger in the repo holds the working-tree state. The seven new files are untracked, and the ledger scanner only reads files that git tracks, so their rows appear only after they are committed. The tracked-state analyser, the two count tests and the ledger are saved in `service-wave-2\integration\ledger-overlay\` (`OVERLAY.md`) and must be copied over the repo right after the commit that adds the seven files; the tracked state adds seven failure-posture rows and nothing else. New capabilities are recorded as pending owner reconfirmation in `verification\audit\approvals\SERVICE-WAVE-2-PHASE-2-BILLING-CAPABILITY-RECORD-2026-11-19.json`.

**Proof.** New group `test:svc2` (78 files, 1,225 tests, all pass in the real tree). Browser testers ran the billing screens in desktop Edge on a copy of the app with invented data (flows, abuse, roles, backup, old-data bring-in, tablet layout and speed, regression of Phase 1 and the fix wave), seven testers and re-tests in all; hand-worked examples were checked to the paisa. A second pass of five rounds (`service-wave-2\reports\S-second-pass.md`) fixed what they found, including a critical number fault (a number could be reused after an older backup or a module reset), the slow and then failing open of the Service module with thousands of bills, and the Bill dialog; each fix was re-checked. A fresh final audit (`FA-final-audit.md`, 2026-11-19) gave PASS WITH ISSUES: no Critical or High product defect; it re-ran the gate, matched eleven hand-worked jobs, and found both APKs equal to the frozen product. Ready for a tablet trial with invented data and for the commit on the owner's word; not for the shop floor.

**Gate.** Red: only the six that were red before this wave: `test:mah3` three (DSR, QMS and Planning canary evidence), the Planning canary check in `test:modular` (one), and `whole-app-audit-runner` three (product anchor fingerprint); the npm `test:offline` pretest chain also stops at the Planning canary, so its body is run with `--ignore-scripts`. Everything else is green, including `test:svc1` (847 tests; its timing test T74 can fail in a busy group run and passes alone), `test:fix-wave`, `test:phase6h`, `test:etp`, `test:etp-bridge`, `test:mah4`, `test:manifest`, `test:v6-gate0` and `test:reports`. Details: `service-wave-2\reports\I-remeasure.md` and `G-gate-and-builds.md`.

**APKs** (debug-signed, no INTERNET, versionCode 601, in `builds\2026-11\`): `SaagarCC-V1.601-debug-service2-2026-11-19.apk` (12,322,542 bytes) and `SaagarCC-V1.601-DummyData-2Y-service2-2026-11-19.apk` (12,508,236 bytes). The Stores and Billing lists start empty in the dummy build because the seed is deferred. The APK holds only `www`: this file and the approval record are not inside it. Emulator run (2026-11-20, service-wave-2\reports\G-emulator.md; LodgeTablet, Android 15, not the Tab S7): the billing money flow matched the hand figures and billing data survived a force-stop and restart there. Two storage weaknesses were seen in the app general storage layer, not in the Phase 2 code: a receipt saved less than about one second before the force-stop was lost and its number was given again, and writes made during the first load after the very first start were lost on a force-stop. Not verified on the emulator: the cash-book rows (the dummy data has every day closed, so the bridge held the receipts) and data after an emulator reboot. Nothing has run on the Tab S7 or on Android 13.

**Go-live condition.** Before the shop uses billing, run the six-step data check on the tablet with the dummy-data APK and invented data only (in `SERVICE-PHASE-2-SUMMARY.md`, "What to try first on the tablet"): an advance kept after the app is closed and opened, a bill of 30 lines and 20 receipts kept, a restore through the app's own screen without a flush error, and the module reset with undo. In the desktop test browser most billing records were lost after a reload, so the real device store must be proven first. The accountant must also confirm the CCPT arrangement, the HSN, SAC and GST list and the other tax questions.

**Commit-time cautions.** (1) Two commits, not one: commit 1 adds the files of `service-wave-2\integration\modified-paths.txt` and `untracked-paths.txt` by explicit path; commit 2 copies the four overlay files over the repo, checks the analyser output byte for byte against the overlay ledger and commits those four files only. Never `git add -A`. (2) Never include `AGENTS.md`, `CLAUDE.md`, `.tmp-etp-synthetic-fixtures-device/` or the PHASE-5 note. (3) `www/shared/module-mobile-common.css` is `-text`: after adding it, `git ls-files --eol` must still show `i/mixed`. (4) Commit from the project folder itself: with `core.autocrlf=true` a fresh clone fails the line-ending tests (most are older than the wave) and the tests that compare real working-tree line endings and hashes cannot pass there; `git diff` also warns that this file, `package.json` and the undo registry would be CRLF-converted. (5) If any product byte changes before the commit, repeat the re-measure first (`service-wave-2\reports\I-remeasure.md`, tools in `integration\`).

**Open for the owner.** The list is in `service-wave-2\OWNER-OPEN-ITEMS.md` (most important first) and in `FA-final-audit.md`, section 4: the tablet data check, the accountant's confirmations, a replaced or reset tablet (only the newest backup keeps numbers safe there), when to commit, reconfirming the new capabilities, the Store Manager discount limit, the shell items for a later wave (Android Back, the default role, the Module Reset warning, the Owner auto-lock time), and whether the emulator may run once above the memory limit.

**Durability fix, 2026-11-20 (builder, not yet audited).** After the emulator run, the Service page was changed so that every billing and Stores write is flushed to the native store and awaited before the screen shows the number or lets staff print; a failed or silent save shows a plain warning with a retry; and a notice holds the Service module while the first load into the native store is unfinished. Only `www/modules/service/index.html` changed (plus a new test file in `test:svc2`); the storage layer and the shell are untouched, so the weakness still applies to the other modules. The manifest and golden hash records for the Service page are stale until they are regenerated. It has not been run on any Android device.

### Service Stores, Phase 1 (uncommitted) - 2026-11-13

Sits on top of the fix wave, uncommitted and unpushed. Version stays V 1.601. Plan, specs, owner decisions and every writer, auditor and integration report are in `Saagar Control Centre Workspace\service-wave-1\` (`PLAN-service-wave-1.md`, `reports\`, `integration\`); the design is in `service-design\`.

**What changed.** The Service module got Phase 1 of the system of record: parts and labour masters, opening stock (propose, Owner approves with the PIN), goods receipt, issue and return to a job, counter sale as a stock movement, adjustments with approval, the old and defective part register with a monthly Owner sign-off, stock list, ledger per part, reorder list, and six report types opened from Stores. Valuation is FIFO (cost layers). Seven new `www` files (`service-stores-*.js`) are loaded by the Service page only; the shell loads none of them. The shell has two edits: the `STORAGE_RULES.service` prefix `saagar_svcs_` (14 bytes), so every Stores key is in the backup and restore rules, and (second pass) a one-line guard so the late launch-lock check no longer hides a waiting Owner PIN keypad (20 bytes). Nothing in Phase 2 to 5 was built (estimate and invoice money trail, GST tables, imports, reconciliation, claims). The Hindi and Marathi pinned table stays on hold: new screens are English only and the new phrases are collected in `service-wave-1\l10n\PHRASES.json`.

**How history tests stay valid.** The fix-wave undo registry was regenerated: it still undoes every changed file to the pre-fix-wave bytes and now also lists the seven new files as created. No frozen expected value was edited. Current identities were refreshed for the Service page, its stylesheet and `shell-search.js`.

**Capability ledger.** The ledger holds the working-tree state. The seven new files are untracked, and the ledger scanner only reads files that git tracks, so their rows appear only after they are committed. The tracked-state analyser, count tests and ledger are saved in `service-wave-1\integration\ledger-overlay\` and must be copied over the repo right after the commit that adds the seven files. New capabilities are recorded as pending owner reconfirmation in `verification\audit\approvals\SERVICE-WAVE-1-PHASE-1-STORES-CAPABILITY-RECORD-2026-11-13.json`.

**Proof (closing, 2026-11-13).** New group `test:svc1` (51 files, 847 tests, all pass in the real tree). Functional testers ran the Stores screens in desktop Edge on a copy of the app with invented data (flows, abuse, roles, backup, regression of the fix-wave Service flows, tablet layout, speed at 3,000 parts); FIFO figures were checked against hand arithmetic. The second pass (`service-wave-1\reports\S-second-pass.md`) fixed what they found and re-checked each fix in a browser. The red set is unchanged: `test:mah3` three (DSR, QMS, Planning canary evidence; the Planning one also keeps `test:modular` at 87 of 88 and the npm `test:offline` pretest stopped) and `whole-app-audit-runner` three (product anchor). `www/index.html` is 579,823 bytes (limit 580,636): 14 bytes for the storage prefix and 20 for the launch-lock guard. Owner summary: `service-wave-1\SERVICE-PHASE-1-SUMMARY.md`; one row per function with its proof: `service-wave-1\FUNCTION-TABLE.md`; closer report: `service-wave-1\reports\C-closing.md`.

**Commit-time cautions.** (1) The two-step ledger overlay in `service-wave-1\integration\ledger-overlay\OVERLAY.md` must follow the commit that adds the seven files; a fresh clone otherwise shows `test:modular`, `phase1-shared-spine` and `modular-capability-delta` red (760 capabilities against 752). (2) Three `test:svc1` tests compare real working-tree line endings and hashes (frozen hashes, `package.json` CR count, SCHEMA.md and this file); they pass here and cannot pass in a fresh clone. (3) `git diff` warns that this file, `package.json` and the undo registry would be CRLF-converted; check `core.autocrlf` first. Do not use `git add -A`.

**APKs** (debug-signed, no INTERNET, versionCode 601, in `builds\2026-11\`): `SaagarCC-V1.601-debug-service1-2026-11-13.apk` (12,152,667 bytes) and `SaagarCC-V1.601-DummyData-2Y-service1-2026-11-13.apk` (12,338,361 bytes). The Stores list starts empty in the dummy build because the seed is deferred. Emulator smoke on the API 35 LodgeTablet only (`service-wave-1\reports\G-emulator.md`): app starts, 12 modules open, Stores opens with 8 tabs, one invented part added and kept across a restart, no overflow in portrait, landscape and large font, automatic backup not empty. Not run on any device: opening stock, receipts, issue and return, counter sale, adjustments, every Owner PIN step, print, and the two Stores keys inside the sealed backup. Nothing has run on the Tab S7 or Android 13.

**Open.** (a) Tablet portrait around 800 CSS px: the sticky case-form sidebar covers the Issue part and Return buttons; the fix is in the shared `module-mobile-common.css`, outside this wave. (b) A 100-line receipt is about 54 KB; its survival across a restart on the device store is not measured. (c) Opening Stores takes 1 to 2 s on a desktop at 3,000 parts; tablet not measured. (d) A Store Manager with no "Acting as" name cannot approve or withdraw (kept on purpose, owner to reconfirm). (e) Module Reset also wipes the Stores keys (undo works). (f) The core trusts the page for the session and PIN time. (g) Owner facts still missing: accountant confirmation of FIFO, the real Store Manager adjustment limit, sample CCPT exports, the HSN and SAC list. (h) Hindi and Marathi for the new screens stay on hold (OD-5); phrases are in `service-wave-1\l10n\PHRASES.json`. (i) Two older Service bugs seen and left alone: the always-created 18-month warranty reminder and a double tap on Add Follow-up. Phases 2 to 5 are not built. Details: `service-wave-1\reports\I-integration.md`, `S-second-pass.md`, `G-gate-and-builds.md`.

### Fix wave (uncommitted) - 2026-11-12

Sits on top of Wave 7, uncommitted and unpushed. Plan, owner decisions and every writer, auditor and integration report are in `Saagar Control Centre Workspace\fix-wave\` (`PLAN-fix-wave.md`, `OWNER-DECISIONS-fix-wave.md`, `reports\`). Version stays V 1.601. Nothing was signed or published.

**What changed.** Audited defects in the shell, Reports, backup, bridge and the module screens were fixed, each with a new `tests/fix-*.test.mjs` file; all of them run through the one script `test:fix-wave`. The Hindi and Marathi wording package is on hold (the language test is not re-pinned).

**How history tests stay valid.** `tests/lib/fix-wave-undo.mjs` plus `tests/fixtures/fix-wave/undo-registry.json` give the historical rebuild helpers the exact pre-wave bytes of every changed `www` file, so no frozen expected value was edited. The registry is generated by a workspace tool, never by hand: after any later `www` edit, refresh the module manifest and golden file, regenerate the registry, then rebuild the capability ledger, in that order.

**Current identities refreshed.** Module manifest and golden file (12 modules), capability ledger and the fix-wave approval record (status pending owner reconfirmation; it quotes the owner only as "owner decision given in chat, 2026-11-12"). Shell asset manifest and gate-0 receipt needed no change. The two automatic-backup marker keys were removed by the B4 audit (their figures now live in the existing backup log key), so the ledger holds only the plan's declared new capabilities plus one exact-id removal of the old Service invoice counter key (needs the owner's reconfirmation).

**Closure (stage B7, 2026-11-13).** The closure table `fix-wave\CLOSURE-TABLE.md` has one row per defect of the 170 confirmed: 157 closed, 11 open by owner decision, 2 still open (severity: 9 critical and 17 high, all closed). Plain-English summary for the owner: `fix-wave\FIX-WAVE-SUMMARY.md`. Proof is a desktop re-test (headless Edge, localhost, dummy data) plus the writer's `fix-*` tests; only X2-F02, the Evidence ZIP build and the X2-F04, F05, F06 checks touched an Android device, and that was the API 35 emulator, never the Tab S7.

**Open by owner decision (11).** Nine Hindi and Marathi wording items (OD-5 on hold; draft package ready in `fix-wave\l10n\`), Queue 8.5 MB save (OD-12, reduced fix only: median save about 233 ms against about 680 ms), Payroll id GM001 versus EMP001 (OD-14). **Still open (2).** X2-F05 (tablet large-font layout: the fix sits inside a phone-width media rule, so it does nothing on the tablet; the real fix is a desktop rule in a locked shell style file and needs a decision) and the "Line 445 Msg: undefined" half of X2-F06 (5 lines per start, cause not found). Rejected by the plan and unchanged: U01-F2, U03-F03, U10-F-08 (policy question OD-25), X2-F03, X2-F04 (5 clean cold starts on the emulator, no trace).

**Gate (stage B6).** Suites run one at a time on Node 25.9: phase0 112, security 101, modular 87 of 88, etp 229, etp-bridge 186, mah4 46, phase6h 341, `test:fix-wave` 573 (89 files, all pass), whole-app-audit-runner 77 of 80. Red set, exactly: `test:mah3` DSR, QMS and Planning canary evidence (3; the Planning one is new and listed in the plan as OD-24, needs a human re-record, and it also keeps `test:modular` and the npm `test:offline` pretest red) and `whole-app-audit-runner` product-anchor fingerprint (3). A clean clone outside the repo gave the same results. `www/index.html` is 579,789 bytes (limit 580,636). Desktop lab (not the governed A10-01 capture): the fixed tree is level with the Wave 7 tree and about 2 percent faster than the August baseline on domInteractive; A10-01 is NOT passed and NOT closed.

**APKs** (debug-signed, no INTERNET, versionCode 601; in `builds\2026-11\`): plain `SaagarCC-V1.601-debug-fixwave-2026-11-12.apk`, 11,968,557 bytes, sha-256 d719f4fa...1905b; dummy-data `SaagarCC-V1.601-DummyData-2Y-fixwave-2026-11-12.apk`, 12,154,241 bytes, sha-256 37be70a2...72fa39. Both ran on the API 35 emulator only. The Wave 7 APKs predate the fixes. Nothing has run on the Tab S7.

**Emulator results.** X2-F02 passed (dummy build backup of 6,560 keys, `latest.json` 19 MB, never 169 bytes; the too-small-backup branch exercised on the device; the zero-key branch only by unit test). Settings hub still says "No backup recorded" while Data and backup shows the date (it reads another stamp; owner to confirm wording). Evidence ZIP built inside the WebView; saving or sharing it was not run. FLAG_SECURE blanks Tax and Payroll screenshots by design.

**Open, needs a decision.** (1) Reconfirm the capability ledger and the fix-wave approval record, including the Service counter-key removal. (2) `storage-core.js` no longer matches the audit mutation allow-list; the audit tooling needs a re-freeze before the next audit run. (3) The MAH-3 evidence for Planning, DSR and QMS needs a human re-record or reclassification. (4) OD-5, OD-12, OD-14, OD-25 and the X2-F05 style change above; the accountant must confirm the Service invoice money rule (OD-6). (5) When to commit, using the Wave 7 commit-time commands. Details: `fix-wave\reports\B4-audit.md`, `B5a-second-pass-audit.md`, `B6-emulator.md`.

**Reported, not fixed (plan rule G2).** Sync Reconciliation card sums retired payroll staff; Tax Evidence ZIP `index.csv` has no formula guard; a forced backup can overwrite that day's good daily file; Stock brand list falls back to factory brands; in `storage-core.js` `bootLegacy`, a boot timeout that fires first skips the late-heal replay (not observed in any run).

### Wave 2 — owner-approved fixes applied (uncommitted) — 2026-11-11

**Owner approvals (given in chat, 2026-11-11):** the three test fixes (helpers undo the `605002f` demo loader and accept the `document.write` loader in the MAH-4 policy; capability inventory re-baselined 704 to 735; stale 720px assertion changed to 899px); `@capacitor/android` 6.2.1 to 6.2.3; new version scheme "V 1.601 and so on"; discard of the 11 rescued patches; the production keystore is lost, so a new signing key will be created later by the owner.

**What each step changed (all uncommitted, no hash constant changed):**
- Test fixes: `tests/lib/phase6g-shell-source.mjs`, `tests/lib/phase6h1-etp-source.mjs`, `scripts/lib/mah4-contract-source.mjs` (www/index.html allow-count 2 to 3), `tests/d3-service-integration.test.mjs`. Historical blobs still reconstruct to the same frozen hashes.
- Historical manifest: `tests/lib/phase6c-historical-root.mjs` extra reversals for post-`8423905` commits.
- Capability re-baseline: analyzer now 735 (visible-action 490, permission 29, failure-posture 117, added 430); ledger and new `verification/audit/approvals/ETP-CAPABILITY-DELTA-APPROVAL-2026-11-11.json` (31 new ids, status stays pending-owner-approval).
- Capacitor: `package-lock.json` only (3 lines); `@capacitor/android` 6.2.3, core 6.2.1, cli 6.2.1. `npm audit` still shows 7 (all via the `@capacitor/cli` devDependency).
- Version identity: display "V 1.601", versionName "1.601", versionCode 601 (`www/build-identity.js`, 3 labels in `www/index.html`, related tests, `verification/audit/RELEASE-IDENTITY-APPROVAL-2026-11-11.json`). Next build is V 1.602 / 602. The expected signer certificate was NOT changed.

**Gate counts now (Node 25.9, one suite at a time):** phase0 72/72; security 101/101; modular 81 tests, 79 pass, 2 fail; reports 9/9; etp 229, 228 pass, 1 fail; phase6h chain 341, 340 pass, 1 fail; phase6i 3/3; v6-etp-final-uat 24/24; v6-gate0 5, 4 pass, 1 fail; offline main command 275/275 (npm chain stops at the etp link).

**Still failing and why:** (1) etp-module-shell bridge assertion (`605002f` demo gateway in the module bridge; policy decision). (2) `mah4-message-lifecycle-baseline`: live policy needs 3 sinks, the historical tree has 2 (Option A accept 2 or 3, B pass expected count, C leave). (3) "Phase 1 audit exit ..." AssertionError A2-01 (duplicate `date`/`canonical` helpers across `www/etp-*.js`, or an audit exception). (4) v6-gate0 receipt for `etp-operational-shell-composer.js` stale since `605002f`.

**Debug builds (debug-signed, com.saagartraders.bcc.debug, versionCode 601, 1.601-debug, not run on a device), in `Saagar Control Centre Workspace\builds\2026-11\`:**
- `SaagarCC-V1.601-debug-2026-11-11.apk`: 7,271,117 bytes, SHA-256 `0f48015bb1682216303662f81d3798da366a4f8847ee9d43ba70f76a917c2857`
- `SaagarCC-V1.601-DummyData-2Y-2026-11-11.apk`: 7,455,590 bytes, SHA-256 `dfc3414b8c3773058749a7ddbc419e2b20608748b792b1d0e9b50b93386efe75`

**State (at that time):** uncommitted, HEAD `605002f`; since committed (see CURRENT STATE). Patch: `wave-2\FA-final.patch` (`G-final-tree.patch` is the gate-tested tree, without this sub-section).

**Remaining owner decisions:** new signing key creation and then the expected signer certificate; commit approval; ETP bridge demo-gateway policy; MAH-4 option A/B/C; A2-01 resolution and capability-ledger approval (incl. 6 re-measured entries); v6-gate0 receipt re-recording; undecided branch `bcfc7ca`; updating `github/main`; Capacitor cli 8.x; confirm the "V 1.601" reading.

### Waves 3 and 4 — startup speed, demo route, dedupe, Android 13 (uncommitted) — 2026-11-11

**Owner decisions (Sagar, given in chat, 2026-11-11):**
- D-A ETP: a bridge to the ETP report engine; for now the demo gateway lives only in the dummy-data build. D-B: production keeps 2 `document.write` loaders in `www/index.html`; the demo loader is injected only by the seeded build; MAH-4 not loosened (count back to 2).
- D-C remove the duplicate helpers now. D-D re-record the stale ETP gate-0 receipt. D-E fix the swallowed catch (do not accept it).
- D-F compare with the audit tool's baseline (9e3d938); trim comments in the main screen file (no line moved) below 580,636 bytes; update the 3 script-ordering tests to state the new rule; apply the deferred-script fix; report audited number and time-to-usable.
- D-G the app runs only on Samsung Tab S7 (SM-T875), Android 13: minSdk 33, no Android 6 image, Android-6 code NOT removed. D-H everything stays uncommitted until all waves are done; then rebuild APK, commit, push. D-I search like HCC/ETP: design only.

**What each step changed (all uncommitted; no frozen historical hash changed):**
- Demo route: the synthetic ETP demo gateway and its loader left production (`www/index.html`, `modules/etp`, `shared/module-bridge.js`, `etp-demo-operational.js` moved to `build-overrides/demo`); `scripts/build-seeded-apk.mjs` injects them only into the generated seeded build, then restores (loader anchored outside any try).
- Dedupe: `date`/`canonical` now come from `www/etp-operational-foundation.js` (6 and 4 files); `modules/etp/index.html` shows an error notice when destroy fails (no empty catch). Differential check: 0 mismatches.
- Startup: 27 `defer` tags and 21 comment-only trims; `www/index.html` 581,801 to 580,298 bytes (338 under 580,636); 2 loaders. Ordering test rewritten, plus one extra assertion that sync scripts name no deferred global.
- Android 13: `minSdk 33` (targetSdk 34). Identity regenerated with the project scripts: module manifest, golden hashes, gate-0 receipt, capability ledger (734; 1 removed, 7 outcome changes; approval JSON says owner re-confirmation of the 734 binding is pending).

**Gate (one suite at a time, Node 25.9):** phase0 72/72; security 101/101; modular 88/88; reports 9/9; etp 229/229; phase6h chain 229+81+31; phase6i 3/3; v6-gate0 5/5; v6-etp-final-uat 25/25; mah4 46/46; offline main 276/276; all other v6 waves pass except wave5 22/23, wave6 16/19. **Still failing:** `test:mah3` 17/19 (DSR/QMS canary evidence pins stale hashes; module files equal HEAD, so it also fails at HEAD); wave5 (1) and wave6 (3): tests mount with roots e3/e4 only; the same tests fail on a clean `git archive` copy of HEAD (wave5 22/23, wave6 14/17 there; checked by A-W2 and the final audit). Outside the gate suites, the audit's combined run of phase1-shared-spine, mh1-modular-inventory and whole-app-audit-runner gave 84/88, all 4 in whole-app-audit-runner: 1 registry test (3 tracked test files in no package script; its inputs equal HEAD) and 3 anchor-fingerprint tests (not verified on clean HEAD).

**APKs** (debug-signed, `com.saagartraders.bcc.debug`, versionCode 601, 1.601-debug, minSdk 33, targetSdk 34), in `Saagar Control Centre Workspace\builds\2026-11\`:
- `SaagarCC-V1.601-debug-wave4-2026-11-11.apk`: 11,665,008 bytes, SHA-256 `e5562e25f6ca68399fd38cd9c7d3d5d0e2b6cef8c567db5f2faec069ac3ae9a7`
- `SaagarCC-V1.601-DummyData-2Y-wave4-2026-11-11.apk`: 11,849,596 bytes, SHA-256 `0ef256d4518ecaeb829069f1ee5888066f8d64ea91a8e52a952ffb573dbe8d6d`
- About 4.4 MB larger than Wave 2 (7.27 MB); cause not confirmed (classes.dex stored uncompressed).
- Final audit re-hashed both files (same sizes and SHA-256) and re-ran aapt2 badging (minSdk 33, targetSdk 34). Plain APK: 2 `document.write` loaders, no demo file, no demoService, no demo gateway. Dummy-data APK: 3 loaders, demo file, demoService and demo gateway present.

**Emulator smoke** (dummy-data APK, LodgeTablet API 35, not Android 13; supporting evidence only): 8 of 8 checks passed (install, launch, seeded Home, Modules 12 tiles, ETP, rotation), 0 app crashes or ANRs. Not a test on the SM-T875.

**Startup lab numbers** (headless Edge on this PC, 960 loads; not a governed capture, not the tablet): audited metric domInteractive median 211.8 ms before (the uncommitted tree at the start of Wave 4, after Wave 2) to 203.5 ms now (paired ratio 0.939); audit-baseline 9e3d938 is 181.7 ms, so now/baseline = 1.087 (CI 1.036 to 1.118; geometric mean 1.066). Time-to-usable 271.1 ms before, 261.0 ms now, baseline 247.8 ms (+12.7 ms, ratio 1.054). **A10-01 is NOT passed and NOT closed:** the byte rule passes (580,298 < 580,636); the median domInteractive is probably more than 5% above the baseline (chance of 5% or less about 8-9%); the real rule (p95 of 30 loads) is only modelled, with about a 0.6 chance of passing; no real audit run was made, and formal closure needs committed code plus a signed governed capture and audit run. Three Hindi/Marathi shell strings stay English for about 12 to 30 ms before the deferred i18n runs (A-W3, 2 desktop runs on the W3 tree, not re-run on the final tree; visibility on the device not verified).

**Carried gates:** GATE-ETP-PHYSICAL, GATE-UPDATE-API23 and the API-23 part of GATE-ETP-INTERRUPTION are now "not applicable by owner scope decision" (SUPPORTED-DEVICES-DECISION, isPass false). This is NOT a pass: no Android 6 / API-23 evidence was produced, and `OPEN_GATES` is unchanged.

**Designs (documents only, nothing built), in `wave-4\`:** `DESIGN-search.md` (HCC/ETP-style places search, new `www/shared/shell-search.js`, 10 owner questions O1-O10) and `DESIGN-etp-report-engine-bridge.md` (signed read-only export pack from the engine, compare-only first, 12 owner questions; the APK declares INTERNET, to be raised separately).

**State (at that time):** HEAD `605002f`, 57 status entries; since committed and pushed (see CURRENT STATE). Reports: `Saagar Control Centre Workspace\wave-4\` (`C-closing.md` summary, `FA-final-audit.md` final audit; cumulative patch `FA.patch`).

**Remaining owner inputs:** create the NEW signing key first (then the expected signer certificate); re-confirm the 734 capability inventory; decide mah3 canary evidence, wave5/wave6 test fix, the 3 unregistered tests; accept or trim the startup timing gap; answer the search and bridge questions; branch `bcfc7ca`; `github/main`; Capacitor cli 8.x; stop idle Gradle 8.2.1 daemon (PID 26720; still running at the final audit).

### Wave 5 - tests, ETP on demand, search v1, permission (uncommitted) - 2026-11-12

**Owner decisions (Sagar, owner decision given in chat, 2026-11-12):** E-A fix the six failing tests; E-B load ETP scripts only when needed (A10-01 startup); E-C check INTERNET and remove only if proven unneeded; E-D tidy the 3 unlisted tests and the Wave 1 path fixes; E-E search v1 only (places only, top-bar button, English/Hindi/Marathi/romanised, PIN-locked modules, nothing saved, O1-O10 "approve all"); E-F everything uncommitted.

**What each step did (all uncommitted; no historical frozen hash changed):**
- W1 (E-A, E-D): ETP wave5/wave6 tests fixed (roots e5/e6 added; wave5 now 39/39, wave6 19/19). 3 unlisted tests wired into package scripts. Wave 1 path hunks 2-22 applied to 8 files (hunk 1, `release\run-phase6-production-signing.ps1`, deliberately skipped). `package.json` keeps mixed line endings (48 CR).
- W2 (E-B): 25 `etp-*` files now load on demand through new `www/etp-chain-loader.js`, only after a verified ETP scope is selected; `etp-operational-i18n.js` stays with the ETP module. MAH-4 inventory honestly extended (new loader group; literal count 12 + 25). New export `window.__SaagarPdfLibs.injectEtp` (same-origin, flat `etp-*.js` names only) is security-relevant. `www/index.html` 580,298 to 579,028 bytes.
- W3 (E-E): search v1 in new `www/shared/shell-search.js` (29,583 bytes; test size cap 32,768), top-bar button, Modules-box leak fix; `www/index.html` 579,370 bytes (below 580,636). Search file is a deferred script, parsed at startup.
- W4 (E-C): `build-overrides/apply-overrides.js` removes `android.permission.INTERNET` at build time (tools:node="remove"). Two builds ran on the LodgeTablet emulator without INTERNET: W4's plain debug build (made before the W5 manifest regeneration; logcat had no net::ERR) and the final dummy-data APK (G2). The final plain APK was not run on a device.
- W5: module manifest, gate-0 receipt and capability ledger (734 to 735) regenerated with the project scripts; frame-bridge failure-posture row changed (catch blocks 2 to 4). New approval record `SHELL-SEARCH-AND-ETP-LOADER-CAPABILITY-APPROVAL-2026-11-12.json`: owner reconfirmation NOT given (signature fields null).
- P2 (mah3 evidence) NOT applied: needs a human reviewer.

**Gate (Node 25.9, one suite at a time):** phase0 73/73, security 101/101, modular 88/88, reports 9/9, etp 229/229, phase6h 341/341, phase6i 3/3, v6-gate0 5/5, v6-etp-wave5 39/39, wave6 19/19, final-uat 36/36, mobile 8/8, settings 8/8, language 11/11, manifest 8/8, mah4 46/46, phase6g 257/257, offline chain passes (main 277). **Still failing:** `test:mah3` 17/19 (DSR/QMS canary evidence binds pre-Phase-6C bytes; no MAH-3 visual record of the current DSR/QMS; also fails at HEAD) and whole-app-audit-runner 77/80 (3 product-anchor fingerprint tests, expected 448 files vs actual 528; the Wave 4 final audit already listed these 3 fingerprint failures; owner re-anchor decision after commit; not verified on clean HEAD).

**APKs** (debug-signed, `com.saagartraders.bcc.debug`, 601, 1.601-debug, minSdk 33, targetSdk 34, no INTERNET; in `Saagar Control Centre Workspace\builds\2026-11\`):
- `SaagarCC-V1.601-debug-wave5-2026-11-12.apk`: 11,849,575 bytes, SHA-256 `3e9394f7cad364ac52d9d2245e3290acadf8ce03e70d38059f9063468a02e4dd`
- `SaagarCC-V1.601-DummyData-2Y-wave5-2026-11-12.apk`: 11,849,649 bytes, SHA-256 `baaf43c7b9779a5bda4316ff41e6a8d5d643fcebf3a283fa5daa94d5d593e954`
- Plain APK is 184,567 bytes larger than the Wave 4 plain APK; cause not determined. Permissions: RECEIVE_BOOT_COMPLETED, WAKE_LOCK, POST_NOTIFICATIONS (plus the app's own DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION).

**Emulator** (dummy-data APK, LodgeTablet API 35, not Android 13, not the tablet): 12 checks passed, 0 crashes, 0 ANRs, 0 JS errors; Home, Modules (12), ETP Verified Reports, search open/romanised "vetan"/open Payroll, rotation. NOT verified: the PIN lock and prompt from search (seeded build has no owner PIN), ETP Coverage and Reconciliation tabs. Side finding: as Cashier, search hides Stock/Service/Compliance/Payroll but the Modules grid still shows all 12 tiles (cause not determined).

**Startup lab** (headless Edge on this PC, not the tablet, not a governed capture): decision session `g-decision-1` on the W2 tree (G, before search was added): domInteractive median 204.6 ms vs 211.3 ms for the A10 audit baseline 9e3d938 (variant N; paired ratio 0.962, CI 0.945 to 1.000; pooled p95 275.5 vs 286.4 ms, ratio 0.962) and vs 216.7 ms for the Wave 4 tree (F; ratio 0.939). Time until usable (`__stReadyAtMs`) 268.8 vs 270.9 ms for N (ratio 0.985). Model chance that the real 30-load p95 timing rule passes, G vs N: about 0.8 (identical code gets only about 0.7 on this PC). The 1.075 / 1.126 figures in that session compare with the original August baseline 8f96480 (variant A), not with the A10 baseline. First ETP open 64 ms median on a fast PC. The final-tree session `f2-decision-1` (with search) ended at 06:42 with 16/16 blocks, after these notes were drafted, but it has NOT been analysed (no G3 report), so there is no number for the final tree yet. Its block 6 overlapped a CPU-heavy check run by the final audit (06:19 to 06:21); whoever analyses it must report that. **A10-01 is NOT passed and NOT closed** (desktop lab only; final-tree session not analysed; needs committed code plus a signed governed capture and audit run, and the tablet).

**Remaining for the owner:** create the NEW signing key first (then the expected signer certificate); test on the Tab S7 (Android 13); ETP bridge questions Q1-Q12; reconfirm the approval record and the 735 inventory (737 once the two new JS files are tracked); mah3 option (a) human re-record or (b) reclassify as historical; search choices (29,583-byte file, owner-level reports listed for every role, O3 wording incl. Marathi/Hindi "report" ranking ETP first); PIN-prompt proof with a test PIN; Cashier grid mismatch. The two wave-5 APKs were built from the final tree (G1); rebuild only if source changes again (the earlier W4 APK predates the W5 manifest regeneration). Commit and push were done afterwards (`5553124`, `d6eab0b`). Reports: `Saagar Control Centre Workspace\wave-5\`.

### Wave 6 - ETP report-engine bridge, tablet side (uncommitted) - 2026-11-12

**Owner decisions (Sagar, owner decision given in chat, 2026-11-12), Q1-Q12 of `wave-4\DESIGN-etp-report-engine-bridge.md`, recorded in `wave-6\OWNER-DECISIONS-wave-6.md`:** Q1 own bridge key, made by the owner (Wave 6 uses a throwaway test key); Q2 engine becomes an approved source only after one full matching month of WLMHW (not granted); Q3 owner's words "When the engine and the tablet differ because of a business rule, which figure counts - ETP counts. Rest all recommendations accepted as yes." (the "row totals must match exactly or the pack is refused" reading is the orchestrator's; incentives and payroll NOT confirmed); Q4 XLSX import stays, one source per store and period; Q5 HEMW blocked; Q6 four reports R003/R013/R022/R025 plus totals; Q7 import by Owner or Store Manager with Owner reauthentication; Q8 GATE-ETP-PRODUCTION carried, new GATE-ETP-BRIDGE-TRUST; Q9 USB/OTG/synced folder, never online; Q10 INTERNET removed; Q11 later dummy-data pack; Q12 engine-side exporter later. Scope B-1 to B-7: tablet side only, nothing published, no calculation changes, no key in the tree, HEMW and AW330 refused, nothing committed.

**What was built (all uncommitted):**
- W1: `.scc-etp` pack format (ECDSA P-256 / SHA-256, authenticated before parsing), `www/etp-bridge-trust.js` (empty frozen anchor), `www/etp-bridge-pack-verifier.js`, synthetic pack generator `scripts/generate-etp-bridge-packs.mjs` (in-memory non-extractable test key; output outside the repo), `docs/ETP-BRIDGE-PACK-FORMAT-V1.md`.
- W2: `www/etp-bridge-compare.js`, `www/etp-bridge-facade.js`, four synchronous tags in `www/index.html` (579,557 bytes, limit strictly below 580,636), read-only `etpBridgeGateway` getter in `module-bridge.js`. Pack held in memory only; no storage, native, registry or history write.
- W3: "Engine pack" tab in `www/modules/etp/index.html` (file input without `accept`, mr/hi text TEST_ONLY_UNAPPROVED).
- W4: module manifest, golden etp entry (no test enforces it), capability ledger 735 to 740 (748 once the six untracked JS files are tracked), approval record `ETP-ENGINE-BRIDGE-TABLET-SIDE-CAPABILITY-APPROVAL-2026-11-12.json` (reconfirmation not given). Commit-time overlay in `wave-6\W4-commit-time-overlay\`.
- Nothing from a pack is published; the trust gate is closed (in the tests every pack gives ETP_BRIDGE_TRUST_GATE_CLOSED before any file read or PIN prompt, or ETP_BRIDGE_UNAVAILABLE first if a bridge part is missing; on the emulator the picker is disabled, so no per-pack refusal was seen); in today's app no pack can be checked or compared; no key or trust anchor is in the tree (scans by W1, W2, W4, red team and G1 found none). GATE-ETP-BRIDGE-TRUST is declared in code only, not registered in `scripts/audit/config.mjs` (owner step after the commit plus audit-tooling re-freeze). GATE-ETP-PRODUCTION still carried.

**Gate (G1, Node 25.9, one at a time):** etp-bridge 167/167 (new), phase0 73, security 101, modular 88, reports 9, etp 229, phase6h 341, phase6g 257, mah4 46, offline chain all pass. Still failing, known cause only: mah3 17/19 (DSR/QMS evidence) and whole-app-audit-runner 77/80 (3 product-anchor fingerprint tests). Must fix before commit 1: audit check A2-04 (duplicate `VERSION = 1` in five files, `STORE = 'WLMHW'` in two); rename trial in `wave-6\w4-work\a2-04-rename-trial.mjs`, then re-run `W4-make-approval-record.mjs`. The final audit confirmed this in the tracked-state scratch copy: `phase1-shared-spine` 5/6 (A2-04 fail), so `test:modular`, `test:phase6g` and the offline chain would go red after commit; with the trial renames it is 6/6 and phase0 73, modular 88, etp-bridge 167 pass, audit-runner stays 77/80. The rename was NOT applied; the four bridge files are inside both wave6 APKs, so after the rename the APKs no longer match those committed bytes unless rebuilt. **Final audit verdict at that time: not commit-ready (A2-04, since fixed)** (`wave-6\FA-final-audit.md`). Also leave the untracked Phase 5 Firebase API-23 physical-catalog exception document (under verification/audit) out of the commit until the owner decides: it holds a personal e-mail address that is in no commit yet.

**APKs** (debug-signed, `com.saagartraders.bcc.debug`, 601 / 1.601-debug, minSdk 33, targetSdk 34, no INTERNET; permissions RECEIVE_BOOT_COMPLETED, WAKE_LOCK, POST_NOTIFICATIONS; in `Saagar Control Centre Workspace\builds\2026-11\`):
- `SaagarCC-V1.601-debug-wave6-2026-11-12.apk`: 11,849,931 bytes, SHA-256 `d1fd731d1cebd7ed28209b6a6a0ab0981ce092713803f4969bf15ca99d7adbca`
- `SaagarCC-V1.601-DummyData-2Y-wave6-2026-11-12.apk`: 11,850,007 bytes, SHA-256 `5687d0f61a01fa6e1eab8d133ad16d38a4e7a7ea664737d743acabe879ced136`

**Emulator** (LodgeTablet API 35, not Android 13, not the tablet): no crash, ANR or JS error; Engine pack tab shows "Engine packs are switched off" with the picker disabled, so no per-pack refusal was seen on the device.

**Startup lab** (desktop only, not the tablet, not a governed capture). Wave 5 final tree (L1, 14 blocks after the 40% CPU rule excluded blocks 3 and 6): domInteractive F2/N paired median ratio 0.985 (CI 0.971-1.001). Wave 6 tree (G3, 576/576 valid loads): H vs F2 1.033 (CI 1.027-1.042), H vs N 1.022 (CI 1.006-1.039); predicted pass chance of the real rule about 0.62-0.64. **A10-01 is NOT passed and NOT closed.** Likely cause of the extra cost: four synchronous bridge tags (not isolated). Owner may move them on demand later.

**Deferred / not verified:** Worker-realm verification (in the APK-transformed tree Babel async helpers are writable window globals; fix before the gate opens); same-origin replacement of `SaagarOwnerSession`/`SaagarReauth`/`roleCanOpen` (same exposure as the XLSX gateway); persisted Q2 compare evidence, replay/rollback memory, `sourceKind`. Not verified: ECDSA P-256 on the SM-T875 WebView, the file chooser with no `accept` from USB/OTG/cloud, 32 MiB verify time, Chrome 44 transpile in a running WebView. The red team finished only part of its plan: runtime pack forgery and replay, role/reauthentication bypass (including a never-resolving reauth leaving the busy flag set), staged-data reach into Home, reports, incentives, payroll, backup/restore and search, restore of a backup with a planted anchor, memory exhaustion and markup injection were not exercised.

**Owner points:** Store Manager `roleCanOpen('etp')` is stricter than the XLSX IMPORT path; weak compare grain (no item number) and Q2; `R022.INVOICE_COUNT` derivation against ETP decision 41; unreviewed mr/hi wording; incentives and payroll under Q3 still open.

**Remaining:** owner's bridge key and key ceremony (then the anchor and gate registration); engine-side exporter after engine 1.15.0; one full matching month of compare before authority (Q2); Tab S7 test; new signing key. Reports: `Saagar Control Centre Workspace\wave-6\` (`C-closing.md`, final audit `FA-final-audit.md`, cumulative patch `FA.patch`).

### Wave 7 - release work (uncommitted) - 2026-11-12

Everything below sits on top of `d6eab0b`, uncommitted and unpushed (owner: Wave 7 stays uncommitted until he says so). Scope: `Saagar Control Centre Workspace\wave-7\OWNER-DECISIONS-wave-7.md`. Reports: `wave-7\` (`C-closing.md` is the index); owner documents: `Saagar Control Centre Workspace\release\` (start with `00-README.md`).

**Done.** R-1 fresh-clone CSS fix: `.gitattributes` gets the rule `www/shared/module-mobile-common.css -text` so the file keeps its 3 CRs (26,137 bytes in the working copy, 26,134 in the old blob). Edits to that CSS must keep the CRs. R-2 the four `etp-bridge-*.js` files now load on demand through `www/etp-chain-loader.js`; `www/index.html` is 579,370 bytes (was 579,557); MAH-4 inventory 7/39/41; the APK build wraps the four files so no Babel helper global leaks. R-3 release tooling: `scripts/release-owner.ps1` (owner-run only, key location is a parameter, password only by secure prompt, refuses a key inside any git work tree), `scripts/verify-release-apk.mjs`, `scripts/lib/apk-tools.mjs`, `scripts/lib/release-asset-checks.mjs`, a fail-closed INTERNET check, and a `release-register` path fix. No key exists and `config/production-signing-policy.json` still holds the old, lost key's fingerprint. R-4 five owner documents plus the A10 and gate specs `wave-7\P4-a10-capture-spec.md`, `P5-gates-paperwork-spec.md`, `P6-ci-and-docs-spec.md`. R-5 red team runtime pass: every attack defended; two same-origin residuals remain (the injection race covers all four bridge globals, not only the facade); measure the 50,000-row pack heap on the Tab S7 before the gate is ever opened.

**Skipped / reduced.** Nothing was signed, no AAB, no keytool run, no CI check (gh not installed; CI for `d6eab0b` not verified), nothing run on the Tab S7. P3 was go-reduced: no password-file fallback, no workflow or policy edit. The August anchor 9e3d938... was neither kept nor replaced (owner choice, see P4 and P5).

**Gate (final tree).** Suites green: phase0 112, security 101, modular 88, etp 229, phase6g 257, phase6h 341, etp-bridge 186, mah4 46, manifest 8, offline 639. Still red, unchanged: `test:mah3` (2: DSR and QMS evidence) and `whole-app-audit-runner` (3: product-anchor fingerprint). Capability counts unchanged; only `current.inventorySha256` and the module-bridge manifest record moved. One new addendum record `verification/audit/approvals/WAVE-7-RELEASE-READINESS-ADDENDUM-2026-11-12.json` (reconfirmation not yet given, signatures null); older records untouched.

**Fresh clone.** Commit-time commands, in the same commit as the rest: `git add -- .gitattributes`, then `git add --renormalize -- www/shared/module-mobile-common.css`; check the blob is d7bbd414... at 26,137 bytes with attr `-text`. A plain `git add` may keep the old LF blob. Proved on a local clone outside the repo (autocrlf off). On this PC `git archive` writes CRLF; use `git -c core.autocrlf=false archive` or a clone for clean copies.

**APKs** (debug-signed, no INTERNET, minSdk 33, versionCode 601; in `builds\2026-11\`): plain `SaagarCC-V1.601-debug-wave7-2026-11-12.apk`, 11,849,902 bytes, sha-256 950f4266...5f07d; dummy-data `SaagarCC-V1.601-DummyData-2Y-wave7-2026-11-12.apk`, 11,849,976 bytes, sha-256 2df9c4a9...bed6. The Wave 6 APKs predate the A2-04 rename and are stale.

**Lab (desktop, not governed).** Session j-decision-1, 768 valid loads: domInteractive current tree vs N 0.984, vs the Wave 6 tree 0.974; the Wave 6 slowdown is gone in the lab. Modelled pass chance of the real rule about 0.7 (it moves a lot between sessions). A10-01 NOT passed and NOT closed: it needs the governed desktop capture (signed records, tooling commit, baseline carrier). A10-03 (shipped bytes +5%) fails by arithmetic (+7.34%). First on-demand load cost and the Tab S7 WebView were not measured.

**Gates in brief.** 10 open gates in `scripts/audit/config.mjs` plus `GATE-ETP-BRIDGE-TRUST`, registered as open; the runtime trust gate stays closed (empty key list). All closures on record are bound to old 2.9 builds; none covers a 1.60x build. Three API-23 items are not applicable by owner scope decision.

**Only the owner can, in order:** (1) say when to commit Wave 7, using the commit-time commands above; (2) create the APK signing key and give its certificate fingerprint, then approve the policy change; (3) back up the Tab S7 data (a new key means uninstalling the debug or old app); (4) choose between keeping the old August anchor and re-anchoring, and decide the A10 capture and signer key; (5) decide mah3 re-record or reclassify; (6) reconfirm the approval records; (7) device smoke and staff UAT on the exact signed APK (include DSR and QMS); (8) create the bridge key only after the exporter exists (owner decision Q12) and the loader is moved back to eager tags or a Worker before opening the gate.

## Prior resume point — Phase 6I source frozen; begin Phase 6J release gates — 2026-08-24

Phase 6I freezes twelve external iframe routes and the ETP parent-gateway/sealed-store
hybrid. The temporary Phase 6C mobile legacy asset has zero production consumers and was
removed after consolidation into `shared/module-mobile-common.css`; its exact bytes remain
test-only historical evidence. The machine receipt is
`verification/audit/PHASE-6I-SOURCE-FREEZE-2026-08-24.json`.

Resume with Phase 6J.0: verify the clean commit and WWW hash, obtain owner-approved version
and versionCode, and keep formal approval, signing and release closed until their explicit
gates are satisfied. E7 remains deferred.

## Prior handoff — Phase 6H engineering closure

### Phase 6H engineering closure

The complete E2 → E3 → E4 → E6 → E5 engineering sequence is implemented. Verified analytics,
invoice-grain CRO reconciliation, immutable target/Leave planning, durable exception monitoring,
and golden-tested incentive/Payroll controls now share the same fail-closed ETP boundary.
Declarations never become verified achievement or payment basis. E6 restatements feed explicit E5
clawbacks, and the Payroll earning line is controlled and non-editable.

E4 and E5 correctly remain inactive until the owner supplies and approves the authoritative target
source and incentive scheme version. Synthetic fixtures prove behavior but carry no business authority.

The integrated Phase 6H aggregate is **334/334**. Exact boundaries and gates are recorded in:

`verification/audit/PHASE-6H-ENGINEERING-CLOSURE-2026-08-24.md`

Begin Phase 6I integration cleanup, documentation and source freeze. No owner target/scheme
approval, rendered-browser, emulator, physical-device, staff-UAT, APK/build/sign, Firebase,
upload, publication, release or billing acceptance is claimed.

## Historical resume point — Phase 6H.1 ETP E2 engineering complete; begin Phase 6H.2 E3 — 2026-08-24

### Phase 6H.1 engineering closure

ETP now exposes deeply immutable DAY, MTD, YTD and isolated same-store LY analytics only through
the governed sanitized read facade. Verified-through and partial/missing coverage stay explicit;
REC-002, ambiguous scopes and cross-store results fail closed. Brand, CRO and tender mixes,
returns/manual-discount/PAYMENTTYPE25 exceptions, and the permanent store-net reconciliation
identity are covered. Reports-owned ETP, Home and DSR consume the projection read-only using
text-only DOM sinks and receive no raw, native, persistence or export authority.

The Phase 6H.1 aggregate is **304/304**. Exact boundaries and gates are recorded in:

`verification/audit/PHASE-6H1-ENGINEERING-CLOSURE-2026-08-24.md`

Begin Phase 6H.2 E3 CRO reconciliation. No rendered-browser, emulator, physical-device,
staff-UAT, APK/build/sign, Firebase, upload, publication, release or billing acceptance is claimed.

## Historical resume point — Phase 6G engineering complete; begin Phase 6H ETP E2 analytics — 2026-08-24

### Phase 6G engineering closure

Family-B responsive adoption is complete for Expense, Leave, CRO Audit, Tax, DSR and QMS.
Expense freezes the safe rendered-component helper; DSR close-day and QMS allocation/persistence
gates remain green. The responsive shell adds full Auto preference and four physical layout tiers
without widening the canonical module protocol. All twelve routes restore, actions remain
reachable, and Reports continues to own ETP while Settings excludes it.

The integrated Phase 6G aggregate is **234/234**. Final broad gates are Phase 0 **72/72**,
security **101/101**, modular **88/88** and complete offline **275/275**. Exact details and the
regenerated fail-closed capability ledger are recorded in:

`verification/audit/PHASE-6G-ENGINEERING-CLOSURE-2026-08-24.md`

Begin Phase 6H.1 with ETP E2 verified analytics, then E3, E4, E6 and E5. Preserve honest missing
coverage, store isolation, reconciliation identity, the shell/module security boundary and
Reports ownership of ETP.

No rendered-browser, emulator, physical-device, staff-UAT, APK/build/sign, Firebase, upload,
publication, release or billing acceptance is claimed.

## Historical resume point — Phase 6F engineering complete; begin Phase 6G — 2026-08-24

### Phase 6F engineering closure

The bounded ETP report path now provides parent-owned allowlisted, page-local filtering and
ordering with opaque scope/generation/query-bound cursors. The pure-DOM iframe presentation
renders paged R022 Revenue/Tender, R025 Sales Detail, R013 CRO Attribution and R003 Discount views
without raw/native access or export. REC-002 failure suppresses values; no totals are claimed;
R003/R013 remain non-revenue; coverage, readiness, reconciliation and PAYMENTTYPE25 quarantine
remain explicit.

Payroll, Grooming and Service now adopt the frozen shared UI foundation in the controlling order,
with integrity-bound module stylesheets, reviewed table strategies and explicit API-23 fallbacks.
Payroll financial source and goldens, Grooming scoring/storage identities, and Service
photo/evidence/custody workflows remain unchanged. Historical identities continue to validate
against reconstructed authority rather than being silently repinned.

Known pre-checkpoint evidence is ETP **242/242**, the ETP adversarial slice **23/23**, Family-A
focused **17/17**, and the selected Service D3 regression slice **18/18**. The Lead Integrator must
append the exact final integrated broad-gate and capability-ledger results to the controlling
receipt before starting Phase 6G:

`verification/audit/PHASE-6F-ENGINEERING-CLOSURE-2026-08-24.md`

Phase 6G begins with Expense as the JS-rendered helper proof, then integrates Leave, CRO Audit,
Tax, DSR and QMS in the controlling serial order. Shell responsiveness follows only after every
module freezes. Preserve calculations, persistence, DSR close-day behavior, QMS allocation, the
shell/module message protocol and Reports ownership of ETP.

No rendered-browser, emulator, physical-device, staff-UAT, APK/build/sign, Firebase, upload,
publication, release or billing acceptance is claimed.

## Historical resume point — Phase 6E Stock pilot complete; begin Phase 6F bounded ETP reports and Family A — 2026-08-24

### Phase 6E engineering closure

Stock is the sole adopter of the frozen Phase 6D UI foundation. Its six governed tables now have
explicit strategies: opening, closing and theft-log workflows use cards; daily and monthly
summaries use priority columns; movement reconciliation alone retains a true horizontally
scrollable grid. Stock-only CSS is extracted and integrity-bound, mobile data entry no longer
requires general sideways scrolling, and explicit Chrome-44/API-23 flex fallbacks remain present.

The pilot preserved calculations, storage schema, business actions, access context, generated
reports and historical source evidence. Independent review also closed two pre-existing Stock P1
defects: imported opening/closing timestamps are escaped before HTML rendering, and deterministic
Unicode code-point row keys prevent punctuation-collision edits. Focused Phase 6E verification is
**48/48**; the broad final gates are recorded in the controlling receipt:

`verification/audit/PHASE-6E-STOCK-PILOT-CLOSURE-2026-08-24.md`

The component API is frozen at this boundary. Begin Phase 6F with bounded ETP reports and Family-A
migration; shared API changes must reopen the Stock pilot. No rendered/emulator/device/UAT,
APK/build/sign, Firebase, upload, publication, billing or release acceptance is claimed.

## Historical resume point — Phase 6D engineering complete; begin Phase 6E Stock pilot — 2026-08-24

### Phase 6D engineering closure

The opt-in shared UI foundation is complete. The frozen token and responsive-tier assets are now
joined by gated table/card, priority-column, true-grid and general component contracts. The table
runtime exposes only closed, fixed builders for its two audited button controls; ordinary values
remain opaque text, forged control tokens fail closed, and no HTML/navigation/event-handler sink
is exposed. No module has adopted any Phase 6D asset.

The twelve-module access-context matrix is frozen without blanket enablement: Stock, Service, DSR
and Expense remain enabled; QMS, Grooming, CRO Audit, Payroll, Leave, Tax, Planning and ETP remain
disabled. ETP remains 34,473 bytes, SHA-256
`b2973563b988779468471950bb777c6323580e90ac6011c9038581845b9cfa12`,
`accessContext:false`, and outside the shared UI rollout.

Focused Phase 6D verification is **48/48**. Phase 0, security, modular and complete-offline gates
are recorded in the controlling closure receipt. Resume at Phase 6E with Stock as the first and
only pilot; adoption, rendered/device/UAT acceptance and release activity remain future work.

`verification/audit/PHASE-6D-ENGINEERING-CLOSURE-2026-08-24.md`

No APK/build/sign, Firebase/device action, upload, publication, push, billing, module business-logic
or module access-context change occurred.

## Historical resume point — Phase 6D Part 1 complete; begin opt-in table/grid foundation — 2026-08-24

### Phase 6D Part 1 crash checkpoint

The shared token and width-tier contract is frozen without adopting it into any module screen.
Existing brand token values are unchanged; spacing, typography, type-floor and component metrics
are additive. The new responsive asset is fully gated by explicit `data-saagar-ui` opt-in and
publishes mobile `<640`, compact `640-899`, tablet `900-1199`, desktop `>=1200`, plus explicit
`auto`. The separate frozen runtime does not autoboot and uses an API-23-safe resize fallback.

Both new assets and the expanded token asset are manifest-bound. Focused Phase 6D checks are
**29/29**, Phase 0 is **72/72**, and modular is **88/88**. Historical MAH3/MAH4 evidence remains
bound to reconstructed pre-Phase6C authority, and the Phase 6C current profile is verified against
its reconstructed boundary rather than silently repinned. ETP remains 34,473 bytes, SHA-256
`b2973563b988779468471950bb777c6323580e90ac6011c9038581845b9cfa12`, `accessContext:false`,
and unadopted.

The read-only access review retains the current allowlist: Stock, Service, DSR and Expense stay
enabled; QMS, Grooming, CRO Audit, Payroll, Leave, Tax, Planning and ETP stay disabled. Resume with
the opt-in table/card, priority-column and true-grid components plus safe static/generated-markup
helpers. Do not adopt them into Stock or another module before Phase 6E. Controlling checkpoint:

`verification/audit/PHASE-6D-PART-1-TOKEN-TIER-CONTRACT-2026-08-24.md`

No APK, device/Firebase action, publication, push, billing, module business-logic or access-context
change occurred.

## Historical resume point — Phase 6C engineering closed; begin Phase 6D foundation — 2026-08-24

### Phase 6C closure checkpoint

All eleven allowlisted legacy modules now import the single canonical legacy mobile asset. The
eight canonical modules have no residual delta; Service, QMS and Payroll retain only their exact
bounded post-link deltas. Every module reconstructs its pre-extraction source byte-for-byte. ETP
remains 34,473 bytes, SHA-256 `b2973563b988779468471950bb777c6323580e90ac6011c9038581845b9cfa12`,
unlinked and byte-identical.

Phase 0 is **72/72**, modular is **88/88**, focused rollout/manifest/API-23/capability tests are
green, and the complete offline gate passes, including its final **275/275** group. Historical
MAH3/MAH4 evidence remains unchanged: its validators reject the current tree and pass only against
reconstructed pre-Phase6C authority. The separate current source and Planning visual receipts bind
the extracted tree without relabeling history. Resume at Phase 6D's opt-in shared UI foundation.
Controlling rollout record:

`verification/audit/PHASE-6C-LEGACY-ROLLOUT-2026-08-24.md`

No APK, Firebase/device action, publication or push occurred.

## Historical resume point — Phase 6C.2 Planning proof accepted; roll remaining ten — 2026-08-24

### Phase 6C.2 visual checkpoint

The independent visible-browser comparison is complete. The extracted Planning build and its
byte-exact reconstructed inline baseline produced identical viewport PNG bytes and identical
layout dimensions at 360x800, 412x915, 800x600 and 1365x768. Boundary comparisons at 639/640,
899/900 and 1199/1200 also matched exactly. The temporary comparison server is tracked at
`scripts/phase6c-planning-visual-server.mjs` so the proof can be repeated.

Planning is therefore accepted as the Phase 6C canary. Resume by mechanically migrating only
the remaining ten allowlisted legacy modules, preserving Service, QMS and Payroll deltas after
the legacy import and keeping ETP unlinked and byte-identical.

## Historical resume point — Phase 6C.2 Planning source proof built; visual gate pending — 2026-08-24

### Phase 6C.2 crash checkpoint

The Planning-only extraction is implemented and source-proven. The exact 24,977-byte canonical
authority now lives at `www/shared/module-mobile-legacy.css`; Planning imports it after the
existing common asset. Exact reconstruction restores Planning's pre-extraction bytes and SHA.
The other ten legacy modules remain inline, and ETP remains byte-identical and unlinked.

Focused source/manifest/API-23/MAH3/modular verification is **49/49** and Phase 0 is **69/69**.
Historical MAH3 evidence remains bound to the reconstructed pre-extraction source; it was not
relabeled as evidence for this build. Resume by completing the independent visible-browser
Planning comparison at the governed widths. Do not roll the other ten modules until that visual
gate passes. The controlling implementation receipt is:

`verification/audit/PHASE-6C-PLANNING-SOURCE-PROOF-2026-08-24.md`

No APK, device/Firebase action, publication or push occurred.

## Historical resume point — Phase 6C.1 contract frozen; begin Planning proof — 2026-08-24

### Phase 6C.1 crash checkpoint

The read-only Shared CSS, Planning and Source/Visual comparator audits are complete. They found
that the plan's 189-rule description had drifted: the current canonical legacy mobile authority
is 191 rules, 24,977 bytes, SHA-256
`acc970dbe54fb99b0dfa25a2807fb3626ba11130fcd87969ca336d8000efa443`. Planning, Stock, DSR,
Expense, Grooming, CRO Audit, Leave and Tax match it byte-for-byte. Service, QMS and Payroll
contain bounded local deltas which must remain after the shared import.

Resume with the Planning-only proof. Create `www/shared/module-mobile-legacy.css` from the exact
Planning style body, preserve the existing common asset first in cascade order, and keep the
`st-v5-mobile-css` identity on the new legacy link. Do not reuse
`scripts/migrate-phase1-mobile-common-css.mjs`: it extracts only six selectors and enumerates ETP.
The Phase 6C extractor must use the explicit eleven-module allowlist; ETP must have zero imports
of the new asset and unchanged source/manifest identity. The controlling contract is:

`verification/audit/PHASE-6C-EXTRACTION-CONTRACT-2026-08-24.md`

No module source, APK, Firebase project or external publication was changed at this checkpoint.

## Historical resume point — Phase 6B engineering complete; begin Phase 6C — 2026-08-24

### Phase 6B closure checkpoint

Phase 6B engineering is complete locally. All module, generated-action and resolved shared-shell
identity families are frozen; ETP readiness/query/history/tender/profile-authority contracts are
integrated through the production runtime boundary. HEMW remains evidence-pending and is denied
before file reads or native staging. Current validation is Phase 0 63/63, ETP 223/223, manifest
8/8, modular 86/86 and the complete offline command green. The controlling closure record is:

`verification/audit/PHASE-6B-ENGINEERING-CLOSURE-2026-08-24.md`

Resume with Phase 6C. The refreshed capability ledger remains explicitly pending owner approval,
as intended by the build-first plan; engineering closure does not authorize APK building,
production signing, device/Firebase testing, publication or final Phase 6 approval.

Phase 6A repository work has been implemented and validated locally. The isolated CI
containment commit is `08c156f` (`fix(ci): contain debug artifacts to read-only runs`). It has
not been pushed. Normal CI is now read-only, cannot create a GitHub Release, and publishes only
an immutable debug/test workflow artifact. The controlling evidence is:

`verification/audit/PHASE-6-CI-RELEASE-CONTAINMENT-2026-08-24.md`

The working tree also contains the tracked secret-free clean production recipe, exact signer
policy, generated Android verifier, API-23 Chrome-44 compatibility correction, scoped multi-FY
staging correction, focused tests, and governed shell/module identity updates. Relevant results:
Phase 0 23/23, ETP 183/183, API-23/mobile/shell 19/19, release/API-23 16/16, and manifest/MH1
16/16. The whole-app audit runner is 77/80; its remaining three failures are the deliberately
fail-closed historical product-anchor identity, which is not to be rebound mid-build and remains
scheduled for Phase 6I.

No production APK was built, no external artifact was uploaded or published, and no Firebase,
billing or GitHub Release action occurred. Preserve `.tmp-etp-synthetic-fixtures-device/`. Finish
the Phase 6A local commits and Graphify update, then begin Phase 6B. Do not push without treating
live post-push CI behavior as still-unverified external evidence.

## Historical resume point — Phase 6 consolidated plan ready — 2026-08-24

The owner confirmed the Stock mobile/desktop direction and directed that Phase 6
be executed as a **build-first programme**, with formal testing, named UAT,
approvals, production signing and external publication consolidated in the final
phase. The controlling plan is:

`docs/audit/PHASE-6-CONSOLIDATED-BUILD-PLAN-2026-08-24.md`

At that checkpoint, Phase 6 implementation had **not** started. The plan was created but remained
uncommitted at this checkpoint. It supersedes older resume instructions only as
the current running order; the dated Phase-4/Phase-5 sections below remain the
evidence trail and must not be rewritten as if their then-current facts were
wrong.

### Current source and worktree checkpoint

| Item | Current fact |
|---|---|
| Branch | `agent/modular-phase1-shared-spine-v2` |
| HEAD | `59d36e768b1ef72050dfc678052a80a53a3df381` |
| Phase-6 plan | Created at the path above; not committed or pushed |
| Phase-6 product work | Not started; only the pending Phase-5 API-23 layout and multi-FY import corrections are present in the working tree |
| Protected fixture directory | `.tmp-etp-synthetic-fixtures-device/` — preserve exactly and do not commit |
| Graphify | Refreshed after plan creation; the Phase-6 plan and 6A-6J nodes are indexed |
| External actions in this checkpoint | No APK build/upload, Firebase run, billing change, GitHub Release or production publication |

The current tracked changes include the bounded API-23/multi-FY correction in
`scripts/prepare-api23-assets.mjs`, its focused tests,
`www/etp-import-runtime.js`, `www/modules/etp/index.html` and
`www/shell-core.css`, plus existing user/evidence changes in this handoff and the
Phase-5 inventory/UAT files. Preserve unrelated changes; do not sweep the dirty
tree into one Phase-6 commit.

### Critical first action — contain automatic debug publication

`.github/workflows/build-apk.yml` currently:

- runs on a push to any branch;
- grants `contents: write`;
- builds `app-debug.apk`; and
- publishes it as the mutable GitHub `latest` release with stale version labels.

This is a Phase-6 **STOP condition**. Do not push Phase-6 commits while the
unsafe workflow would be the active pushed workflow. Phase 6A must first:

1. make normal CI read-only;
2. permit only clearly named debug/test artifacts, never a Release action;
3. remove push-triggered `latest` publication;
4. add a workflow-policy test that fails on this unsafe shape; and
5. add a tracked, secret-free canonical clean release recipe.

The containment change must be isolated from the dirty product/evidence changes
and verified before the rest of Phase 6 is pushed. Production signing remains a
local custodian operation unless a separately authorized protected manual
workflow is designed later.

### Phase-5 gates carried into final Phase-6 acceptance

Phase 5 is **not** relabelled closed by creating the Phase-6 plan. Its banked
evidence remains valid against the exact Phase-5 identity, while the unresolved
external gates move forward as explicit inputs to Phase 6J:

| Gate/evidence | Current Phase-5 truth | Phase-6 treatment |
|---|---|---|
| Akash/Shadul/Sagar staff UAT | Completed for the exact Phase-5 APK | Banked history only; repeat final-identity UAT in 6J because Phase 6 materially changes UI and ETP |
| SM-T875/API 33 signed install and synthetic ETP publication | Passed and must not be repeated unnecessarily | Use one exact Phase-6 signed-candidate update/readback and changed-surface smoke in 6J |
| API-23 emulator | Passed | Engineering evidence only; never substitute for physical OEM |
| Physical API-23/OEM | Firebase catalog had no API-23 entry | Keep as evidence-backed carried exception unless qualifying hardware later exists; never claim pass |
| Low-storage/interruption residue | Still open outside banked subsets | Run only the uncovered safe cases in 6J or carry with explicit risk/acceptance |
| Authorized WLMHW/HEMW production publication | Not passed | Requires untouched authorized sources and explicit custodian/owner authority in 6J |
| Final approval rebind/audit/release | Not complete | Bind once to the final Phase-6 source/APK identity in 6J |

The Phase-5 production APK
`V:\Co work\Projects\Retail\SaagarCC-v2.9-production-dfa4ddb.apk`
(`BC4EA8C17A5688B293E26C3AB18253069555B1744CB87E545878A64996A58BAC`)
is a verified historical baseline. It is not the future Phase-6 release artifact.

### Phase-6 execution order

Resume in this order:

1. **6A:** contain the release workflow; add the canonical build recipe; isolate,
   validate and freeze the pending API-23/multi-FY foundation correction.
2. **6B:** stabilize control identities and freeze bounded ETP domain/query
   contracts.
3. **6C-6E:** prove Planning extraction, publish the API-23-safe shared UI
   foundation, then complete the Stock pilot and freeze the component API.
4. **6F-6G:** build real ETP paged reports; migrate Family A, Family B and the
   shell in the controlling plan's serial order.
5. **6H:** build ETP E2 → E3 → E4 → E6 → E5. Incentive/Payroll remains the last
   build because it is the money path.
6. **6I:** stop feature writes; clean up compatibility debt; update architecture,
   identities and Graphify; freeze one clean source candidate.
7. **6J only:** production-sign one candidate, run full automated/rendered/device
   acceptance, resolve or carry physical API-23 and low-storage gates, run
   authorized production publication, obtain named UAT/approvals, perform the
   final controlled audit and request release/publication confirmation.

Focused developer tests remain mandatory in build phases, but they are merge
safeguards, not formal acceptance. No agent may claim Phase-6 closure before 6J.

### Agent deployment rule

Use at most four active agents: the Lead Integrator plus no more than three
specialists. Simultaneous writers require isolated Git worktrees and disjoint
file ownership. Only the Lead Integrator owns shell/shared wiring, manifests,
golden/MAH identities, integration merges and final Graphify refresh. Cross-module
ETP wiring waits until each consumer module's responsive migration is frozen.

The controlling plan contains the per-phase deploy/stand-down matrix and the
full stop rules. Do not improvise concurrent shared-CSS, shell, manifest,
Payroll-money or release/signing writes outside that matrix.

### Authority and non-claims

- Do not create another Firebase project, enable billing or use paid services.
- Ask immediately before any Firebase upload, GitHub Release, store upload or
  other external publication.
- Do not map PAYMENTTYPE25 without a separately approved versioned contract.
- Do not place production workbooks, rows, filenames, PII, passwords or key
  material in Git/evidence.
- Do not reuse Phase-5 UAT, visual approval or release approval as if it names a
  changed Phase-6 identity.
- A carried exception is not a passed gate. Phase 6 closes only when every
  required gate passes or is formally documented and accepted with its risk and
  reopen condition.

## Firebase API-23 physical-provider checkpoint — 2026-08-24

The existing free Firebase project `saagar-phase-5-test-lab` (Saagar Phase 5
Test Lab, Spark/no-cost plan) was resumed under Sagar's signed-in account. The
live Android device catalog was opened and filtered with the exact query
`API 23`; Firebase returned **No matching devices**. The current catalog
therefore has no Android 6.0/API-23 entry and no qualifying physical OEM device.

This is an evidence-backed **carried exception, not a gate pass**. The banked
API-23 emulator result is not substituted. The exact production APK
`SaagarCC-v2.9-production-dfa4ddb.apk` was locally re-hashed successfully but
was not uploaded and no Firebase test was run. API-23/OEM physical-provider
coverage and the separate safe-low-storage/interruption evidence remain open.
Evidence:
`verification/audit/PHASE-5-FIREBASE-API23-PHYSICAL-CATALOG-EXCEPTION-2026-08-24.md`.

## Named staff and owner UAT checkpoint — 2026-08-24

Akash's cashier/maker rows remain PASS. Sagar subsequently reported that Shadul
completed the manager/checker review and that Sagar completed the owner/admin
review. Both remaining named decisions are recorded as PASS, closing the staff
UAT portion of `GATE-UAT` for the exact production APK
`bc4ea8c17a5688b293e26c3ab18253069555b1744cb87e545878a64996a58bac`.
Evidence: `verification/audit/PHASE-5-STAFF-UAT-2026-08-23.md`.

This does not close authorized production publication. The connected device was
rechecked and contained only the synthetic W003/W013/W022/W025 files under
`Saagar-ETP-Synthetic-20260823`; no authorized WLMHW/HEMW production report set
was present.

## Production-signed checkpoint — 2026-08-23

Commit `dfa4ddb288bdfefb2dca9b249fef430dea370afb` fixes a release-only visual
identity defect: the normal shipped SQLite-primary runtime no longer makes the
production build display a `TEST` badge. The bounded correction, permanent
regression coverage, governed profile regeneration and 681/zero-conflict
capability reconciliation are pushed. The full offline aggregate is green.

Corrected production-signed artifact:
`V:\Co work\Projects\Retail\SaagarCC-v2.9-production-dfa4ddb.apk`, 5,696,008
bytes, SHA-256
`bc4ea8c17a5688b293e26c3ab18253069555b1744cb87e545878a64996a58bac`.
Certificate SHA-256:
`df7877f01d2956a7c9134aca06bf91ff03a953afebc561bf520b2b4d55f98519`;
one RSA-4096 signer; v1/v2 verification passes; the APK and installed package
are non-debug.

The corrected hash installed update-in-place over the first production-signed
candidate on SM-T875, preserved first-install time, launched MainActivity, read
back byte-identically and rendered with no `TEST` badge. The first signed hash
`aa4f5ff9...` is rejected and must not ship. Evidence:
`verification/audit/PHASE-5-PRODUCTION-SIGNED-SM-T875-INSTALL-2026-08-23.md`.

Production signing and SM-T875 exact-hash installation are now complete. Phase 5
remains open on the carried API-23/OEM exception, authorized production reports,
final identity rebind, release decision and the final controlled audit.

## Resume reconciliation checkpoint — 2026-08-23

The live repository was reconciled before further work. Branch
`agent/modular-phase1-shared-spine-v2` is at pushed checkpoint
`e0cbe910391cfa4bf4b053121a26bc430fc12281`, tracking
`github/agent/modular-phase1-shared-spine-v2` with zero commits ahead and zero
behind after fetch. The working tree has no tracked changes; the intentionally
preserved untracked `.tmp-etp-synthetic-fixtures-device/` directory remains.

The root debug candidate still has SHA-256
`5cea95d2461810b1e318efaa359f2c6a169edee8a26ed43164b1c87eaf3f5fed`.
The existing 6,158-node Graphify graph answered the Phase 5 status query and
`graphify check-update .` reported no update required.

No additional repository-controlled closure work is currently executable
without external input. The smallest inputs remain: an API-23-class OEM device
or accepted real-device cloud equivalent, the authorized four-report production
set and custodian, two named staff UAT participants, and locally configured
production-signing credentials plus the release decision. Do not start the final
controlled audit or final identity rebind until those inputs have converged on
the frozen shipping artifact.

## Current Phase 5 resume checkpoint — 2026-08-23 ETP defect closure

This section is the authoritative resume point and supersedes the older Phase 5
checkpoint immediately below. Current branch
`agent/modular-phase1-shared-spine-v2` contains the fixed product commit
`d5a96dbf6f938249d1cff5ca4a79968b0c299c22` and device-acceptance evidence
checkpoint `816fab29493823ef6cb253378663083c9177c543`. The fixed product fingerprint
SHA-256 is `51694c67facf756c4d6a735403a7d4b7b2c1c5db30987f9e0a67e05f1a013161`;
the WWW tree SHA-256 is
`aa964dc6b40df928bde411c4551795e7fb9d3c0ab92c681baeb9c194f3cbd550`.

### What changed after `a104f5f`

Two physical-device defects were found and fixed without reopening completed
modular-migration work:

1. ETP now uses bounded asynchronous authorization. Import can recover through
   in-module reauthentication after Android DocumentsUI backgrounds the WebView,
   and publication always requests fresh action-bound Owner approval.
2. The worker no longer mutates the frozen XLSX loader result. It constructs and
   freezes a new report object containing the source and header-signature hashes.

Permanent regression coverage was added. The focused set passed 32/32 and the
complete ETP test selection passed **173/173**. Other previously green suites
were not rerun because the owner directed that only final ETP validation,
publication and readback be repeated.

### Current APK and completed SM-T875 ETP session

| Field | Current fact |
|---|---|
| APK | `V:\Co work\Projects\Retail\SaagarCC-C1-DemoData-2Years-v2.9.apk` |
| SHA-256 | `5cea95d2461810b1e318efaa359f2c6a169edee8a26ed43164b1c87eaf3f5fed` |
| Bytes | 7,218,076 |
| Package/version | `com.saagartraders.bcc`, version 2.9, code 209, minSdk 23, targetSdk 34 |
| Signing | debug-signed seeded test candidate; not a production release |
| Device | Samsung SM-T875, Android 13 / API 33, serial `R52N807PTTE` |

The updated APK installed successfully through `adb install -r`. Using the exact
deterministic synthetic-only WLMHW R003/R013/R022/R025 fixtures for 2026-08-21,
the real device completed provider selection, worker validation, fresh
action-bound publication approval, native `finishStage`/`publishStage`, immediate
verified readback and force-stop/cold-launch persistence readback.

The result is **PASS for this SM-T875 synthetic ETP engineering session**:

- one verified scope `WLMHW | 2026-27 | 2026-08-21..2026-08-21`;
- R022 and R025 each show one row, signed net INR 100.00 and quantity 1;
- coverage history shows publication on 2026-08-23;
- `rec_002_v1`, R003 and R013 checks pass;
- PAYMENTTYPE25 remains explicitly quarantined with zero unresolved rows; and
- final logs contain no application ANR, fatal exception, `ETP_WORKER_FAILED` or
  `ETP_ACCESS_DENIED` event.

Evidence:
`verification/audit/PHASE-5-ETP-SM-T875-SYNTHETIC-DEVICE-ACCEPTANCE-2026-08-23.md`.
No Owner PIN or other secret is recorded. Screenshots and logs remain outside the
repository at `V:\Co work\Projects\Retail\.audit-drafts` with hashes recorded in
the evidence document. The temporary fixture workspace remains untracked.

### Exact remaining boundary

The connected SM-T875 work requested for the final ETP rerun is complete and
must not be repeated. Phase 5 production/release closure is still not complete:

1. Run only the uncovered API-23-class OEM document-provider/interruption and
   safe-low-storage cases against the eventual shipping artifact.
2. Run the authorized real WLMHW/HEMW four-report publication; the synthetic
   session is not production-data acceptance.
3. Complete identity-bound staff UAT with named cashier/maker and
   manager/checker testers. Sagar remains the owner/admin reviewer and the named
   privacy/legal owner self-reviewer.
4. Produce the production-signed APK, verify its certificate and non-debug
   posture, install/launch its exact hash, and issue the release decision. Sagar
   is both custodian and approver, so the independence control remains a recorded
   exception rather than a pass.
5. Rebind the applicable historical `a104f5f` approvals to the final fixed
   shipping identity. `www/etp-module-gateway.js` changed after the prior rebind,
   so those approval records must not be represented as already bound to
   `d5a96db`.
6. Run one final controlled audit only after the production artifact and external
   decisions exist; then reconcile the closure register, handoff and final push.

Current remaining-work authority:
`verification/audit/PHASE-5-CURRENT-REMAINING-INVENTORY-2026-08-23.md`.

## Repository knowledge graph — tooling, not an audit gate — 2026-08-23

This section is **navigation tooling only**. It closes no gate, carries no
approval, and changes no product or evidence. It is recorded here because it is
the fastest way for a resuming agent to orient.

A Graphify knowledge graph covers the Retail root at
`V:\Co work\Projects\Retail\graphify-out\` — **7,889 nodes, 14,140 edges,
560 communities**. Query it before grepping:

```
graphify query "<question>"          # scoped subgraph
graphify explain "A10-01"            # one concept and its neighbours
graphify path "<A>" "<B>"            # relationship between two nodes
graphify god-nodes                   # architectural hubs
```

**Every layer was built deterministically. No LLM, no API key, and no part of
this corpus was sent to any external service.** That matters here: the graph
indexes `verification/`, `docs/audit/` and the approval registers, so a
cloud-model pass over it would have exported audit evidence and named approvals.
Repeated local-model attempts (qwen2.5-coder:7b, qwen2.5:14b) produced zero nodes
and were abandoned.

Four layers, each with a re-runnable extractor under `docs/organisation/`:

| Layer | Nodes | Source |
|---|---|---|
| Code + markdown | 6,856 | `graphify update .` (AST) |
| CSS + shell/module HTML | 959 | `css-graph-extractor.py` |
| Shared identifiers | 74 | `entity-graph-extractor.py` |
| Doc citations, test→subject | 618 edges | `xref-graph-extractor.py` |

The identifier layer is the useful one for closure work: gate IDs, ETP report
codes and wave markers are first-class nodes, so `graphify explain "A10-01"`
returns every document *and* every source file that touches it — for A10-01 that
is 22 files spanning `HANDOFF.md`, the 4C.2 closure pack, `a10.mjs` and
`comparison.mjs`.

`.docx/.xlsx/.pdf` reports are indexed via markdown sidecars in `docs/converted/`
(generated by `convert-docs.py` from graphify's own python-docx/openpyxl/pypdf
readers). The 10 ETP synthetic fixtures and the evidence `.json` files are
deliberately excluded as generated test data and records rather than architecture.

**Rebuild order after any code change** — `graphify update .` does not know about
the last three layers and they must be re-applied, then re-clustered:

```
graphify update .
python docs/organisation/css-graph-extractor.py
python docs/organisation/entity-graph-extractor.py
python docs/organisation/xref-graph-extractor.py
graphify cluster-only . --no-label
```

Nothing in `verification/audit/` was read for write, modified, or re-derived.

## Historical Phase 5 resume checkpoint — 2026-08-22

Current remaining-work inventory after the 2026-08-23 crash recovery:
`verification/audit/PHASE-5-CURRENT-REMAINING-INVENTORY-2026-08-23.md`.

This section supersedes older resume instructions below; the older sections are
retained as historical evidence. Current branch `agent/modular-phase1-shared-spine-v2`
has a new bounded product correction at
`a104f5f40bd2b475f9ab45fb407f99149fafb8d9`. The current WWW tree SHA-256 is
`03a766bc9204ef956477a2f0177a636cf874165487fea381964e0bec789a20a5`.
The correction changes DAT-02 timing instrumentation only; it does not change
storage semantics or UI wording. MAH-3/MAH-4 governed profiles were regenerated
and the focused, modular and security sweeps are green. The earlier owner
approvals remain valid historical evidence for `c809d04` and were explicitly
rebound by Sagar to corrected commit `a104f5f` on 2026-08-22; see the rebind
record below.

### Completed repository-controlled Phase 5 work

- ETP checkbox target is 44 x 44 CSS pixels. Enabled primary-button contrast is
  6.38:1 and disabled contrast is 4.97:1. Focused ETP UI validation passed 16/16.
- Governed identity regeneration passed `test:manifest` 8/8 and `test:modular`
  86/86. The current WWW tree SHA-256 is
  `03a766bc9204ef956477a2f0177a636cf874165487fea381964e0bec789a20a5`.
- Fresh MAH-3 ETP cases 169-180 were visibly captured for the current identity.
  External manifest SHA-256:
  `d1a47b0b920d239c4b36d7a82fd9307525db41076ba0a0d05d7f971a5c026d94`.
  Sagar approved them and explicitly rebound the approval to `a104f5f`; the
  MAH-3 baseline is complete at 180/180.
- The signed rendered-language matrix covers 78/78 cells, 2,463 target
  measurements and 6,303 contrast measurements with zero violations. A6-02,
  A6-04 and A6-05 pass and the signature validates. Evidence SHA-256:
  `f086db579c2fa4bbefaeee40ecdfbdb6f3377de5964382a3dc53b2d9a5ee8cc7`.
  Sagar's fluent Marathi/Hindi approval is complete and explicitly rebound to
  `a104f5f`; `GATE-NATIVE-LANGUAGE` is closed.
- The R003/R013 presentation package is rebound to the corrected ETP identity;
  focused tests pass 24/24 and owner approval is complete;
  `GATE-ETP-EXCEPTIONS` is closed.
- PAYMENTTYPE25 is closed on the owner's approved continued-quarantine
  disposition until an authoritative Helios mapping becomes available.

### Current seeded APK and SM-T875 session

| Field | Current fact |
|---|---|
| APK | `V:\Co work\Projects\Retail\SaagarCC-C1-DemoData-2Years-v2.9.apk` |
| SHA-256 | `90DDA701C2B9D44B89B6D7E6ACADB80A22CB67D5885616781C82DEC4F349D2DD` |
| Bytes | 7,218,076 |
| Package/version | `com.saagartraders.bcc`, version 2.9, code 209, minSdk 23, targetSdk 34 |
| Signing | debug-signed seeded test candidate; not a production release |
| Device | Samsung SM-T875, Android 13 / API 33 |
| Installed identity | device-side `base.apk` SHA-256 matches the corrected candidate exactly |

The 2026-08-22 physical session proved a successful cold launch, background and
resume, native encrypted-store initialization with 6,558 records, and successful
opening of Retail ETP Import, Verified Reports, Coverage & History, and
Reconciliation & Exceptions. No crash, ANR or fatal Android/WebView/Capacitor
error was observed. Empty verified views correctly fail closed with
`ETP_VIEW_SCOPE_REQUIRED` because no report set is published. That first session was a fresh install (`firstInstallTime` equalled
`lastUpdateTime`) and could not prove update preservation. **A second session at
20:18 the same day did** — see below. `GATE-UPDATE-PHYSICAL` is now closed.

The owner directed the real four-report session to be skipped for now. Therefore
no R003/R013/R022/R025 validation, publication, verified read, publication
history or production-data exception result is claimed. `GATE-ETP-PRODUCTION`
is explicitly **deferred, not passed**.

### DAT-02 physical diagnostic and bounded correction — 2026-08-22

The first SM-T875 DAT-02 attempt exposed a measurement defect, not slow storage:
it reported a 10,291.2 ms frame p95 beside a 9.1 ms total p95. The rAF callback
timestamp and `performance.now()` were being compared across different WebView
clock domains during a window/surface replacement. Commit `a104f5f` now measures
both frame endpoints and total time with one monotonic clock, with a permanent
source regression test.

The corrected APK was installed update-in-place and the exact installed APK hash
matches `90dda701...`. Two controlled five-save runs, including the required A5
stability repeat, passed on SM-T875 with no fatal exception or ANR:

| Run | Export p95 | Frame p95 | Total p95 | Result |
|---|---:|---:|---:|---|
| Post-correction | 0.2 ms | 9.8 ms | 9.9 ms | **Accepted** |
| A5 stability repeat | 9.3 ms | 10.6 ms | 10.7 ms | **Accepted** |

Evidence: `verification/audit/PHASE-5-DAT02-SM-T875-2026-08-22.json`.

This is a real physical-device pass for this SM-T875 and its two-year synthetic
data profile. It does **not** close governed A10-04: the audit runner still has
no qualifying device-runtime producer, rejects seeded-APK binding, and the
controlled script also requires a second accepted/API-23-class device plus
representative-real-volume justification. A10-05 remains unmeasured. No further
DAT-02 repetition is pending on this SM-T875.

The same session completed two Expense open/close PSS cycles as an external ADB
diagnostic. PSS returned from 210,791 KB before opening Expense to 194,751 KB
after the second close: -16,040 KB (-7.61%), with no fatal exception or ANR.
That is healthy against the +10% diagnostic limit. Evidence:
`verification/audit/PHASE-5-EXPENSE-MEMORY-DIAGNOSTIC-SM-T875-2026-08-22.json`.
A10-05 remains formally `unmeasured`: `dumpsys meminfo` is not the compatible,
signed, source-bound producer required by the audit runner. No further external
ADB memory repetition is pending on this SM-T875.

### Approval rebind to corrected identity — complete

Sagar explicitly directed: `lets Rebind approvals to corrected commit a104f5f`.
The bounded delta was verified before applying that direction. The only changed
shipped WWW file is `www/storage-core.js`, whose change is confined to DAT-02
clock instrumentation. The approved wording, ETP markup, presentation logic and
layout/style inputs are byte-identical. The corrected APK was also installed and
tested update-in-place on the same named physical device.

Approval record:
`verification/audit/approvals/PHASE-5-A104F5F-IDENTITY-REBIND-APPROVAL-2026-08-22.json`.

| Approval/gate | Corrected result |
|---|---|
| MAH-3 ETP visual cases 169-180 | **Rebound approved** to `a104f5f`; regenerated profile SHA-256 `905b6f93...` |
| `GATE-NATIVE-LANGUAGE` | **Rebound closed**; prior signed capture retained as historical evidence, not relabeled as a new signature |
| `GATE-ETP-EXCEPTIONS` | **Rebound closed**; all three approved presentation inputs remain byte-identical |
| `GATE-UPDATE-PHYSICAL` | **Rebound closed** to corrected APK `90dda701...` and the SM-T875 update/diagnostic evidence |

Corrected identity: product fingerprint SHA-256
`4e42cf230b9650a7e0f8ad30633dbf639d2158215d99232dfe14f0ab90716667`,
WWW tree SHA-256 `03a766bc...`, APK SHA-256 `90dda701...`.
`GATE-UPDATE-API23` is not part of this rebind and still needs the eventual
shipping artifact. A10-04/A10-05 remain carried audit checks despite healthy
external diagnostics.

### Original owner approvals and device acceptance — `c809d04` identity

All three outstanding owner-review packages were approved, and physical update
preservation was proved and accepted. Every hash cited by every package was
independently recomputed before its approval was recorded.

| Item | Result |
|---|---|
| MAH-3 ETP cases 169-180 | **Approved.** Baseline complete at **180/180**. All 12 screenshot hashes and the manifest hash `d1a47b0b...` re-verified |
| 78-cell rendered-language matrix | **Approved.** `GATE-NATIVE-LANGUAGE` rebound to the current identity; Ed25519 signature verified valid and authorized |
| R003/R013 exception presentation | **Approved.** `GATE-ETP-EXCEPTIONS` moved from carried exception to **closed** |
| PAYMENTTYPE25 | Reconciled into the register as **closed** on the 2026-08-21 continued-quarantine disposition |
| Physical update-in-place | **Accepted.** `GATE-UPDATE-PHYSICAL` **closed** |

Approval records are in `verification/audit/approvals/`:
`MAH3-ETP-VISUAL-APPROVAL-2026-08-22.json`,
`PHASE-5C-NATIVE-LANGUAGE-APPROVAL-2026-08-22.json`,
`ETP-EXCEPTIONS-APPROVAL-2026-08-22.json`,
`GATE-UPDATE-PHYSICAL-APPROVAL-2026-08-22.json`.

**Transcription note.** The MAH-3 package states the visible harness is the
authority for marking each case. The twelve results were transcribed from the
identity-bound owner approval rather than marked case-by-case in the harness.
Each case therefore carries an `evidenceRef` naming the external capture manifest
and its own screenshot hash, and the approval record says so plainly.

#### Install-replace evidence — the gap the earlier session left

`adb install -r` on SM-T875, Android 13 / API 33, serial `R52N807PTTE`:

| Check | Result |
|---|---|
| `firstInstallTime` | held at 18:02:33 — proves update, not fresh install |
| `lastUpdateTime` | advanced to 20:18:08 — proves the replace occurred |
| `userId` | 10257 unchanged |
| `files/bcc.dek` | hash unchanged — the Keystore-wrapped DEK survived |
| `saagar_qms_archive.json` (7.9 MB) | hash unchanged before, after, and post-relaunch |
| WebView storage | 386 KB unchanged |
| Relaunch | MainActivity focused, 0 fatals, 0 ANRs, 0 WebView/Capacitor errors |
| Installed `base.apk` | equals the built artifact exactly |

Evidence: `verification/audit/PHASE-5-UPDATE-PHYSICAL-EVIDENCE-2026-08-22.json`.

#### Build reproducibility and a host-environment build fix

The seeded APK was rebuilt from a clean tree at `a4612db` and came out
**byte-identical** to the installed artifact and to the hash recorded above:
`30922dad...`, 7,218,076 bytes. The seeded build is reproducible.

Getting there required fixing a build bug that is host configuration, not project
code. This machine sets `NoDefaultCurrentDirectoryInExePath=1`, so `cmd.exe` will not
resolve a bare `gradlew.bat` from the working directory. `scripts/build-seeded-apk.mjs`,
`build:apk` and `build:release` all used the bare name and all failed with
`'gradlew.bat' is not recognized`. All three now use the current-directory-relative
form, matching the convention already documented and used in
`scripts/audit/runner-support.mjs` and `scripts/audit/controlled-probes.mjs`.

**`build:release` was verified end to end.** It now reaches Gradle and stops at the
intended fail-closed guard, `Signed release blocked: set SAAGAR_KEYSTORE_FILE...`,
because no signing credentials are set. No release artifact was produced and the
tree stayed clean. Without this fix that script would have failed on a host quirk
at the exact moment the signing custodian ran it.

#### Current register standing after the `a104f5f` rebind

The reconciled register remains **5 closed / 2 pending / 3 carried gates / 3
carried checks**. Its four applicable approvals are now explicitly bound to
`a104f5f`; only `GATE-UPDATE-API23` retains `rebindingRequired` for the eventual
shipping artifact.

| State | Gates |
|---|---|
| Closed | UPDATE-API23, NATIVE-LANGUAGE, PAYMENTTYPE25, ETP-EXCEPTIONS, UPDATE-PHYSICAL |
| Pending | UAT, RELEASE |
| Carried | ETP-PHYSICAL, ETP-INTERRUPTION, ETP-PRODUCTION |

`GATE-UPDATE-API23` is closed but carries `rebindingRequired`: it is bound to the
superseded APK `f7f18ea3`, not the artifact that will ship.

Focused sweep: **439 tests, zero failures** — modular 86, MAH-4 46, MAH-3 19,
ETP 155, security 101, manifest 8, language 10, mobile 6, settings 8.

### Release roles and the independence exception — 2026-08-22

Record: `verification/audit/approvals/PHASE-5-ROLE-ASSIGNMENT-2026-08-22.json`.

| Role | Holder | Status |
|---|---|---|
| Privacy and legal reviewer | Sagar (sagarbora91) | **Owner self-review, not independent counsel** |
| Production key custodian | Sagar (sagarbora91) | Assigned |
| Independent release approver | Sagar (sagarbora91) | **NOT INDEPENDENT — same person as custodian** |
| Representative staff testers | — | **UNFILLED** |

#### The independence control is NOT satisfied

`GATE-RELEASE` requires a named production-key custodian **and an independent
release approver, who must not be the same person**. The owner directed on
2026-08-22 that he hold both, after the requirement and its consequence were
raised and explained. This is a single-owner business and no second authority is
available.

**This is recorded as an accepted exception, never as a satisfied control.** The
gap appears in the `GATE-RELEASE` row, in that row's `requiredEvidence` line, and
in a top-level `roleAssignments` block, so no part of the register can be read as
claiming independence. **When `GATE-RELEASE` closes it closes carrying this
exception, not as a clean pass.**

Risk accepted, as written in the record: no second person will verify that the
signed artifact matches what was reviewed, that prerequisite gates were genuinely
closed, or that the carried exceptions were understood before release. The
separation-of-duties control that normally catches a custodian signing the wrong
artifact, or waving through an unmet gate, is absent. Any later reviewer,
auditor, acquirer or regulator will see a self-approved release.

Reopen condition: if a second person becomes available before release, they
should perform the release approval and this exception can be withdrawn.

Two mitigations are recorded and remain available. Neither restores independence,
but both leave a better trail: have a non-custodian countersign the artifact hash
even without being a formal approver, and keep the signing receipt and the release
decision as separate dated records rather than one combined statement.

#### Still unfilled

`GATE-UAT` now has named representative staff testers: **Akash** for the
cashier/maker rows and **Shadul** for the manager/checker rows. Their workflows
and identity-bound decisions are still pending in
`verification/audit/PHASE-5-STAFF-UAT-2026-08-23.md`. The owner can only fill the
owner/admin row and cannot substitute for either staff decision.

### Exact remaining Phase 5 closure work

1. ~~Owner approvals for MAH-3 169-180, the rendered-language matrix and
   R003/R013.~~ **DONE 2026-08-22.**
2. ~~Physical install-replace/update preservation.~~ **DONE and accepted
   2026-08-22;** `GATE-UPDATE-PHYSICAL` closed.
3. ~~Run the SM-T875 DAT-02 screen measurement.~~ **DONE twice and stable** for
   the two-year synthetic profile. To close A10-04 rather than carry it, still
   add a qualifying governed producer/build binding and satisfy the second-device
   and representative-volume conditions. The two-cycle Expense ADB diagnostic
   is also **DONE and healthy** (-7.61%), but A10-05 still needs its governed
   producer/binding to close, or remains a carried exception.
4. Run the API-23/OEM document-provider interruption and safe-low-storage ETP
   session. The Android-13 SM-T875 smoke does not prove an API-23-class device.
5. When authorized files are available, run the real WLMHW/HEMW four-report ETP
   publication. Until then keep `GATE-ETP-PRODUCTION` deferred.
6. Run the staff UAT workflows with Akash (cashier/maker) and Shadul
   (manager/checker), and obtain each tester's identity-bound decision. The
   privacy/legal reviewer is already named (owner self-review, 2026-08-22).
7. ~~Reconcile the earlier identity-bound visual/language/exception approvals and
   physical-update acceptance to corrected product commit `a104f5f`.~~ **DONE
   2026-08-22** through the explicit bounded rebind approval; no recapture or
   device-test repetition remains for these four approvals.
8. Build the production-signed artifact using custodian-held credentials, record
   the named signing custodian, and install/launch the exact signed APK. The
   release approval will be made by the custodian himself: the independence
   control is **not satisfied** and closes as a recorded exception, not a pass.
   `build:release` is verified working and fail-closes without credentials.
9. Run the final controlled audit, reconcile the closure register, update this
   handoff, commit and push the final closure checkpoint.

Do not rebuild or recapture the current candidate merely to repeat a successful
measurement. Rebuild only for a tracked product change, production signing, or a
documented invalid capture. Do not relabel debug, synthetic, fresh-install or
empty-state evidence as production publication, update preservation, UAT, legal,
production signing or independent release acceptance.

## Phase 4 program completion checkpoint - 2026-08-21

**Owner direction:** Phase 4 and every named Phase 4 subphase are complete:
Phase 4A, Phase 4B, Phase 4C.1 and Phase 4C.2. Do not reopen or extend the
Modular HTML migration program to absorb later ETP product work or release
administration.

This is a program-boundary decision, not a claim that every audit check or
external release gate passed. The Phase 4C.2 closure register remains the
authoritative risk register and remains `draft-open`: C-08/A10-01, A10-04 and
A10-05 are carried open, four ETP gates are carried open, and external
PAYMENTTYPE25, UAT/legal and production-signing/release decisions remain outside
the completed Phase 4 implementation program.

The Retail ETP feature is now a separate post-Phase-4 completion workstream.
Physical inspection on 2026-08-21 used the exact seeded debug-UAT APK SHA-256
`F7F18EA3E3A0BD1B42B7B390E567993AD46160E0AA844A126509C28A33754287`
on Samsung SM-T875, Android 13 / API 33. Package `com.saagartraders.bcc`, version
2.9 / code 209, was installed, running and focused, and its installed APK hash
matched. The owner reported all non-ETP application checks passed and ETP was
incomplete. Live ETP inspection proved that Reports routing, the import screen,
native date picker and Android document-provider launch work without a crash or
fatal log. No four-report XLSX set was present, so no validation, publication or
verified read was performed.

The exact remaining ETP boundary is documented in
`docs/audit/POST-PHASE-4-ETP-COMPLETION-2026-08-21.md`. ETP is not a twelfth
modular module in the frozen APK, no product screen consumes `readVerified`,
PAYMENTTYPE25 remains quarantined, and production/physical ETP acceptance remains
open. These facts do not change the owner-directed Phase 4 completion state.

## Mandatory execution guardrails - owner direction 2026-08-17

These rules override any earlier preference to "finish in one go" or deploy many
agents. They exist to prevent repeated work, uncontrolled evidence invalidation,
and avoidable usage consumption.

1. Treat the Modular HTML implementation and all Phase 4 subphases as complete.
   Do not reopen migration implementation unless a reproducible product defect
   requires it. ETP completion is a separate post-Phase-4 workstream.
2. Preserve every valid output by exact commit, file SHA and run identity. Never
   repeat an expensive test, browser capture, APK build or audit merely to seek a
   more favorable result.
3. Before any expensive operation, perform the cheapest static/schema/identity
   preflight. Do not capture timing or rendered evidence for an unreviewed or
   uncommitted candidate.
4. Only one agent may own a given artifact or measurement. Parallel agents may
   review, prepare independent inputs or work on disjoint tasks, but must not run
   overlapping suites or captures.
5. Freeze product and tooling identities before generating evidence. Any proposed
   change after freeze must first list exactly which APKs, attestations, baselines,
   comparisons and approvals it invalidates.
6. For Phase 4C.1 timing, run at most two consecutive formal measurements. If
   either fails, preserve the failure and stop for an owner decision. Do not start
   a third candidate or select a favorable rerun automatically.
7. Run the complete product suite once per frozen candidate. Rerun it only when
   tracked product/test inputs changed or the prior run was technically invalid,
   with the reason recorded first.
8. Keep physical-device, OEM, production ETP, UAT/legal, signing and release
   acceptance in the external closure register outside the completed Phase 4
   program. Never block or reopen completed migration work merely because those
   external authorities are unavailable.
9. Prioritize a functioning ETP Reports module and user-visible product behavior
   over additional audit refinement. Do not expand scope without explicit owner
   authorization.
10. Report the expected expensive commands, reuse boundary and stop condition
    before execution. If the stop condition is reached, stop rather than iterate.

Current resume authority is
`verification/audit/PHASE-4C2-FINAL-CLOSURE-REGISTER-2026-08-19.json`, with
`verification/audit/PHASE-4C2-EXTERNAL-CLOSURE-PACK-2026-08-19.md` as its
operational companion. The 2026-08-17 crash checkpoint remains valid history for
Phase 4C.1 execution.

## Historical Phase 4C.2 external acceptance checkpoint - 2026-08-21

At this historical checkpoint Phase 4A, 4B and 4C.1 were complete and 4C.2 was
the only pending subphase. The 2026-08-21 owner direction above supersedes that
program-state statement and marks 4C.2 complete with its open risks carried into
the external closure register. Nothing in the 2026-08-21 session changed product
code; the frozen identity below was unchanged and re-verified byte-for-byte.

### Live records - use these, not the 08-17 drafts

| Record | Path |
|---|---|
| Closure register | `verification/audit/PHASE-4C2-FINAL-CLOSURE-REGISTER-2026-08-19.json` |
| External closure pack | `verification/audit/PHASE-4C2-EXTERNAL-CLOSURE-PACK-2026-08-19.md` |

Commits `192c43c`, `2a96a67`, `881c252` on `agent/modular-phase1-shared-spine-v2`,
pushed to both `github` and the local `origin` mirror.

**Both 2026-08-17 drafts are bound to the superseded identity** (product
`3f8a37ce`, fingerprint `47c1e9c0`, APK `F4DDBC1D`, tooling `29a09475`) and close
nothing. They were written before that evening's 4C.1 refreeze. They are retained
unmodified as history and named by hash in the replacements. The old register also
had no row for A10-05 at all, and cited the superseded Phase 4B language approval
rather than the current 4C1 one.

### Verified at re-entry

- Frozen identity intact: product `ad2d643`, fingerprint `08734dfb`, target
  `cc9a117c`, tooling `667ab0d`.
- Comparison manifest recomputed: `f2741ee7...` exact match.
- APK recomputed from disk: `f7f18ea3...`, 7,010,364 bytes, exact match.
- A10-01 untouched: `fail`, P2, `+7.559%`, C-08 failing solely for it.

### Gate standing: 2 closed, 4 pending, 4 carried

| State | Gates |
|---|---|
| **Closed** | `GATE-UPDATE-API23`, `GATE-NATIVE-LANGUAGE` - both now cite current-identity evidence |
| **Carried as owner-accepted exception** | `GATE-ETP-PHYSICAL`, `GATE-ETP-INTERRUPTION`, `GATE-ETP-PRODUCTION`, `GATE-ETP-EXCEPTIONS` |
| **Pending external authority** | `GATE-UPDATE-PHYSICAL`, `GATE-PAYMENTTYPE25`, `GATE-UAT`, `GATE-RELEASE` |

Plus three carried audit checks: `A10-01`, `A10-04`, `A10-05`.

Gate rows resolve to exactly one of three decisions and never to a blank. A
carried exception is never a pass: the register enforces
`carriedExceptionCountsAsClosedAllowed: false`.

### A10-04 / A10-05 - carried, and structurally unclosable

Owner direction 2026-08-21: carry them open rather than build a device harness.
Accepted risk, stated in the register: **backup save latency and Expense memory
growth are unverified on physical hardware at ship time.**

Two structural blockers were found by reading the validator. Neither is in any
earlier planning document, and no device fixes either:

1. **APK binding.** `validBuildBinding` in `scripts/audit/audits/a10.mjs` accepts
   only an `apkSha256` matching a reproducible-build capture in
   `A9-BUILD-COMPARISON.json`. Both captures are **`d79eb925...`**. The frozen
   seeded APK `f7f18ea3...` is not among them, because it comes from
   `scripts/build-seeded-apk.mjs` rather than the audited `npm run build:apk`.
   Any device record naming the seeded APK returns
   `DEVICE_RUNTIME_APK_BINDING_INVALID` **on any hardware**.
2. **No producer.** Nothing emits `SAAGAR_A10_DEVICE_RUNTIME_ACCEPTANCE`; the
   record prefix `verification/audit/accepted/device-runtime/` does not exist. A
   valid record also needs an Ed25519 signature from trusted signer
   `phase4a-renderer-ed25519-9ec3b61b...` and a `SAAGAR_A10_DEVICE_HARNESS`
   artifact.

**Consequence: "4C.2 has no engineering left" is not accurate.** It holds for the
achievable gates, not for A10-04/A10-05.

**Two artifacts, different jobs.** `f7f18ea3` is for human-judgment gates
(install, smoke, UI review, UAT). `d79eb925` is the only artifact the A10 device
validator will accept. Do not conflate them.

### Retail ETP - four gates carried, but the feature ships

Owner direction 2026-08-21: the ETP module completes after its own modular
migration, so its four gates are carried rather than closed.

**ETP was never migrated** - the eleven migrated modules are under `www/modules/`;
ETP is eighteen files at `www/` root. **But it ships reachable:** seventeen
`etp-*.js` script tags, `etp-import-worker.js` as a Web Worker, a live
`Open ETP import` button at `www/index.html` line 329, and **no feature flag**.

So the release puts a reachable financial-import feature in users' hands without
physical/OEM acceptance, without any real production publication, and without
owner review of its exception screens. The release-approver template now requires
written acknowledgement of exactly that.

The option not taken: flagging ETP off would remove the gates from release scope
honestly, but a flag is a product change that supersedes the fingerprint, APK,
comparison, capability approval and language approval - restarting 4C.1.

Real mitigation, not to be overstated:
`verification/ETP-CORE-REAL-CONFORMANCE-2026-08-09.json` shows both stores parsing
clean with zero PII canaries and REC-002 reconciling `PASS`, `differenceCount: 0`,
across 4,658 WLMHW and 708 HEMW groups. That is conformance, not publication.

### Device routing - "no tablet" is not "emulator"

`a10.mjs` requires `device.type === 'physical-android'` and API at least 23. There
is **no model check**; SM-T875 is project naming, not an audit requirement. The
adjacent identity fields are unverifiable hashes, so an emulator entry *would*
pass the validator - which is precisely why it must never be written.

**Cloud device farms are genuine physical hardware** operated remotely (Samsung
Remote Test Lab, BrowserStack App Live, AWS Device Farm) and satisfy
`physical-android` honestly with no purchase. With A10-04 carried, the
representative-volume rule no longer gates any session, so remaining physical work
runs on seeded data only - never put real shop data on borrowed or cloud hardware.

Acceptance-device re-designation away from SM-T875 is **still unrecorded** and is
required before a substitute device closes `GATE-UPDATE-PHYSICAL`.

### Prepared but undecided

- **`GATE-PAYMENTTYPE25`.** Facts gathered: WLMHW 2,802 of 4,658 R022 rows
  (**60.2%**), HEMW 18 of 708 (2.5%). Quarantine excludes the **tender
  attribution, not the row and not the money** - REC-002 reconciles `netValue`
  against `netAmount` and passed with zero differences. The deciding fact is what
  PAYMENTTYPE25 maps to in Helios, which is owner knowledge. Not carried as an ETP
  exception: it needs only a decision.
- **`GATE-ETP-EXCEPTIONS`.** A review surface was rendered on 2026-08-21 by
  extracting `exceptionPresentation()` and `exceptionHtml()` verbatim from
  `www/etp-import-ui.js` and evaluating them, in four states. Not signed, so the
  gate stays carried. It is the cheapest of the four to reverse: an owner review
  with the surface named closes it, no device and no production data.

### What actually remains

`GATE-PAYMENTTYPE25` needs one owner decision. `GATE-UPDATE-PHYSICAL` needs one
cloud real-device session plus the re-designation record. `GATE-UAT` and
`GATE-RELEASE` are blocked on **naming people**: a privacy/legal reviewer, a
signing custodian, and an independent release approver who is not the custodian.

**The critical path is naming those three people, not hardware.**

### Honest status sentence

> Modular HTML migration and Phase 4C.1 engineering and evidence execution are
> complete. Phase 4C.2 external release acceptance is pending, with C-08 failed,
> A10-01, A10-04 and A10-05 carried open as owner-accepted exceptions, and the
> four Retail ETP gates carried open pending that module's separate modular
> migration while the feature nonetheless ships reachable.

## Phase 4C.1 final controlled checkpoint - 2026-08-17

Phase 4C.1 controlled execution is complete with one explicitly accepted open
performance exception. This does not mean release acceptance is complete.

| Authority | Identity |
|---|---|
| Product implementation commit | `ad2d643dfa371c05779aafc52e0c2ecf618c1a42` |
| Product fingerprint SHA-256 | `08734dfbb1d82f69849a4d8857cf1c311c0c0054f5a1b46bca41d42d2c15969e` |
| Audited comparison target | `cc9a117c5245f352922da5c9f699daa16226bbf3` |
| Governed tooling | `667ab0d2bc83f8f6347976548f30f5a1ccf6b12a` |
| Baseline target | `537539f76aa333f760431acb9cb21cf3bedeab7d` |
| Baseline manifest SHA-256 | `3a863511a04d5a7a9f16c4042d6ec7e42b1d92356ad52c8efbaec1ea6c57f23f` |
| Approved comparison | `verification/audit/2026-08-17-220000-cc9a117c5245` |
| Approved manifest SHA-256 | `f2741ee762fe39caa0ba8d99b6842611ca6cd98d573ebf70fa874399337bfd5a` |

- The complete product suite passes 510/510.
- C-01 through C-07 and C-09 pass. The exact 107 capability deltas are owner-approved and identity-bound with zero invalid, stale or unapproved rows.
- C-08 remains failed solely because A10-01 is a measured P2 performance exception: shell parse p95 increased `1070.2 -> 1151.1 ms` (`+7.559%`) against the `+5%` limit. Sagar directed the project to proceed with A10-01 remaining open. Do not rerun or silently convert it to pass.
- A10-02 passes at `+3.146%` against the `+10%` limit. A10-04/A10-05 remain unmeasured physical-device gates.
- Signed 72-cell rendered evidence passes A6-04/A6-05 with zero target, contrast or browser-error findings. Sagar's new exact approval closes `GATE-NATIVE-LANGUAGE` for this identity only.
- Final seeded debug-UAT APK: `V:\Co work\Projects\Retail\SaagarCC-Phase4C1-Seeded-2Y-v2.9-ad2d643-F7F18EA3.apk`, 7,010,364 bytes, SHA-256 `F7F18EA3E3A0BD1B42B7B390E567993AD46160E0AA844A126509C28A33754287`. API-23 install-replace, installed-hash equality, launch/focus and zero-fatal engineering checks pass.
- Phase 4C.2 remains external: SM-T875 A10-04/A10-05 and physical update checks, physical/OEM and production ETP acceptance, staff UAT/legal, production signing and release approval. These items must not reopen the completed Modular HTML implementation or Phase 4C.1 execution.

## Historical Phase 4B checkpoint - 2026-08-12

This checkpoint is the current authority. The detailed execution and exit plan
is `docs/audit/CONSOLIDATED-PHASE-4-CLOSURE-PLAN.md`. The connectivity-safe,
commit-by-commit execution order is
`docs/audit/PHASE-4-MICRO-CHECKPOINTS-2026-08-12.md`.

| Authority | Identity |
|---|---|
| Product anchor | `8f96480ec6ddfc99016af43a7369f57a06cb9fd6` |
| Working branch | `agent/modular-phase1-shared-spine-v2` |
| Frozen Phase 4B comparison target | `3f8a37cebf998cf6dd006e3a33de95600d3808f3` |
| Governed tooling | `29a094757fbc5386d379ee73e71a30228b348308` |

- Modular HTML implementation is complete. Phase 4 audit and release closure is
  not complete.
- Current internal diagnostics pass A2, A7, and A8. The A5 mutation cleanup and
  C-04 storage inventory/comparator defects are corrected.
- A6-03 passes with zero localization bypasses after Sagar's exact 854-row
  approval and import. A6-04/A6-05 now pass with committed, signature-valid
  72-cell rendered evidence. Sagar's separate identity-bound fluent visual
  approval is recorded and `GATE-NATIVE-LANGUAGE` is closed for repaired product
  `5fc59e1cf09898e4e5fc030a8097f74736387ec6` using the replacement signed
  evidence. The earlier approval remains historical and is not reused.
- Retail ETP import is owned only by Reports. Bounded R003/R013 exception counts
  are presented as reconciliation information that does not alter revenue or
  sales totals.
- API-23 emulator install-replace, preserved seeded state, restart, recreation,
  and rotation checks are engineering evidence only; they do not close physical
  OEM, owner-device, production-signing, or release acceptance.
- The earlier capability approval and Samsung SM-T875 acceptance are bound to
  older identities. They cannot be reused for the final target or final APK.
- The final controlled comparison and exact identity-bound capability approval
  are complete. Keep PR #5 in draft until the remaining physical/performance,
  production, UAT, legal, signing, and release authorities are complete.

### Crash-resume checkpoint

- The first Phase 4B unapproved comparison was a diagnostic run against
  `065e2e55ad3658ffaef52ce5b0ef9a1f72cdee42`. Its 18 files and hashes validate;
  C-01 and C-04 through C-09 pass, while C-02/C-03 are deliberately unapproved.
  It also exposed one new P1 A5-03 finding: the three-case
  `tests/a6-analyzer-noise-source-regression.test.mjs` was committed but absent
  from every package test command. That diagnostic output is not final evidence
  and must not be approved or committed as the Phase 4B comparison.
- The minimum honest repair registers that file in `test:language`, increasing
  the complete product pipeline from 507 to 510 tests. A registry exclusion or
  finding waiver is invalid for this ordinary executable test. Frozen tooling
  `29a094757fbc5386d379ee73e71a30228b348308` and baseline manifest SHA-256
  `b878f01cf7c54f1cad935ae092c6ac042ce88bed8aad6f23c5e2d12051b78468`
  remain valid. Because `package.json` contributes to product identity, repeat
  the signed 72-cell capture and exact-identity fluent approval before refreezing
  and rerunning the comparison.
- The repair is committed and pushed at
  `5fc59e1cf09898e4e5fc030a8097f74736387ec6`; A5-03 passes and the complete
  product pipeline passes 510/510. Its product fingerprint SHA-256 is
  `47c1e9c04bd94829f8a1987bd49b8466032e12ca6a9248aef9a19dd826a12a06`.
  Replacement signed evidence is tracked at
  `verification/audit/attested/rendered-ui/phase4b-a6-rendered-5fc59e1cf098-20260816.json`
  by commit `997c71a03122071a900b164be737680afa11384d`. It measures 72 cells,
  2,394 targets and 6,105 contrast samples with zero violations; A6-04/A6-05
  pass. Rendered evidence SHA-256 is
  `aaabdcaf21f0448f10ac2fa0eb2309664ee3fed5546d27f08e09ddfda0941715`,
  matrix SHA-256 remains
  `db8872543dbe55ce461835bc4288946822dd21c8406adab86d75e046558431ff`,
  and all 72 measured cell identities exactly match the prior approved capture.
  Sagar's renewed exact-identity approval is preserved at
  `verification/audit/approvals/PHASE-4B-NATIVE-LANGUAGE-APPROVAL-2026-08-16.json`;
  `GATE-NATIVE-LANGUAGE` is closed for the repaired identity.
- The final unapproved Phase 4B comparison is preserved at
  `verification/audit/2026-08-16-050100-3f8a37cebf99`. Its evidence manifest
  SHA-256 is
  `1a1a827bbeb27444a1ccb0b95b2f1f66fd8448e02e4e3b5ac4190c5cab8bbe5a`.
  All 18 files and declared hashes validate; the product suite passes 510/510,
  there are zero audit findings, A5-03 and A6-04/A6-05 pass, and C-01 plus C-03
  through C-09 pass. C-02 alone fails because all exact 107 capability deltas
  remain unapproved. A10-04/A10-05 remain mandatory physical measurements and
  are not comparison measurement losses.
- Sagar approved the exact 107-row capability delta set for the same frozen
  target. The machine-readable envelope is preserved at
  `verification/audit/approvals/2026-08-16-3f8a37cebf99.json`; its raw SHA-256
  is `4f92d42a696de732aad2d108e59c5ebebd0f2c996634b90b39c1a2c0c772c858`
  and its canonical envelope SHA-256 is
  `719ea606107443a8d9c7375b6231b6f090ecc0ca3431a419ac08839edc391884`.
  The approved controlled comparison is preserved at
  `verification/audit/2026-08-16-051618-3f8a37cebf99`, manifest SHA-256
  `428667ceb47551ea2190a2a69e4fa04203fab285af4363b2fac34489f16beb6c`.
  Its exact 18-file evidence set validates, findings are zero, all C-01 through
  C-09 pass, C-02 records 107 approved and zero unapproved/invalid/stale rows,
  and C-03 is identity-bound. A10-04/A10-05 remain the only mandatory
  unmeasured audit checks; they are Phase 4C physical-device measurements.
- Phase 4C now has an exact debug-UAT seeded candidate built directly from the
  audited product target: `SaagarCC-Phase4C-Seeded-2Y-v2.9-3f8a37ce-F4DDBC1D.apk`,
  7,010,282 bytes, SHA-256
  `F4DDBC1D210AC0FB722333741085FF81B4D20C5B2523DB72ED6ACF2F1B510AED`.
  Package `com.saagartraders.bcc` is version 2.9/code 209, minSdk 23/targetSdk
  34, signed with the Android debug certificate using v1+v2 schemes. Exact
  metadata and API-23 install-replace evidence are in
  `verification/audit/PHASE-4C-FINAL-SEEDED-APK-2026-08-17.json`.
- The exact candidate also passes API-23 rotation, force-stop/relaunch,
  background process death, incomplete ETP-stage recreation, authenticated
  chunk-corruption refusal and secure cleanup, with zero fatal-log matches.
  Supporting evidence is
  `verification/audit/PHASE-4C-API23-RUNTIME-INTERRUPTION-2026-08-17.json`.
  These emulator results close the final-hash install-replace engineering row,
  but not physical/OEM, production or owner acceptance.
- The identity-bound Phase 4C closure-register draft is
  `verification/audit/PHASE-4C-FINAL-CLOSURE-REGISTER-DRAFT-2026-08-17.json`:
  two gates are currently closed (`GATE-UPDATE-API23` and
  `GATE-NATIVE-LANGUAGE`) and eight remain open. The companion external
  worksheet and exact approval templates are in
  `verification/audit/PHASE-4C-EXTERNAL-CLOSURE-PACK-DRAFT-2026-08-17.md`.
- Strict comparable browser diagnostics measure A10-02 module-open p95 as an
  11.789% improvement, but A10-01 shell p95 as a 10.842% regression, exceeding
  the written +5% limit. Do not call A10-01 closed. The frozen audit code also
  fails to enforce that parse-time limit; both the tooling defect and the real
  shell-tail regression require governed remediation before a new evidence
  cycle.

- The exact pre-import product checkpoint was
  `832c9b612af4739908ad04c4521e9999bd86e5e6`; it and its corrected governed
  tooling ancestry are committed and pushed. Governed tooling
  `29a094757fbc5386d379ee73e71a30228b348308` passes all 75 self-tests from its
  frozen tooling lineage. Quote-aware tag scanning and line-level textarea
  placeholder measurement are now fail-closed rather than suppressing real UI
  strings.
- The pre-import A6-03 universe was exactly 854 occurrences / 854 unique phrases
  at a 1,150-phrase governed dictionary. Its extraction SHA-256 is
  `bb642bbb20f283e0c56fe761484b94b675ea76a71958e5629b76165d5cd736f8`.
  The consolidated 854-row review CSV is
  `verification/audit/PHASE-4A-A6-LOCALIZATION-FINAL-REVIEW-DRAFT-2026-08-15.csv`,
  SHA-256
  `06215985a5001b71c06358cda1d1ef02c10e51df9534433fd5171f024bdfdcf7`.
  Sagar approved this exact package and it was imported at
  `2f69a9a0d32d989b0c9be88168bd2d38eda20851`. The post-import CSV SHA-256 is
  `7bf300588c9f084739d481bfb65d2d60c32823f6e6121fe65b64401e7116a277`;
  all rows are `translate` with reviewer `sagarbora91`. Its 100-row attention
  aid has SHA-256
  `afe375f8dd30f0540feeca9edcdc5506fab025b6c80dc16c371a5ef952d24011`.
- The runtime dictionaries now contain 2,009 exact keys per language; the
  governed A6 normalized dictionary measures 2,004 phrases. A6-03 passes with
  zero bypasses across 12 surfaces and 53 first-party JavaScript files. The
  complete product pipeline passes 510/510; MAH-3 passes 19/19, MAH-4 46/46,
  and modular 86/86.
- The first post-import signed Edge diagnostic bound all 72 matrix cells to
  target `e9795999bcbdd1e8ccc3c56716755f133f1e5984`, product fingerprint
  SHA-256 `1cc6a91dbfa2c632436db3c475abd64a5354bc0e733942cf3cfc5e526c577126`
  and matrix SHA-256
  `db8872543dbe55ce461835bc4288946822dd21c8406adab86d75e046558431ff`.
  It measured 163 target-size and 1,695 contrast violations, so it is diagnostic
  evidence only and does not close A6-04/A6-05.
- The bounded rendered remediation is committed and pushed at
  `06b9d74380e2cc1c939ed70f8286b616f76ab86f`. It applies 44px target floors,
  deterministic solid text-bearing backgrounds, darker muted/gold text and
  readable dark-surface text across the shell and affected modules. Profile,
  manifest and shell-asset identities were regenerated. Modular tests pass
  86/86, MAH-3 passes 19/19, and focused mobile/settings/source suites pass.
  Independent same-algorithm checks report zero violations in all six shell
  cells and all 48 assigned non-CRO/payroll/tax module cells; CRO/payroll/tax
  fixes passed their focused source/report/mobile suites but still require the
  next complete 72-cell recapture.
- Crash resume target is the clean pushed commit
  `06b9d74380e2cc1c939ed70f8286b616f76ab86f`. The next action is one complete
  signed recapture using corrected tooling `29a094757...`; do not claim rendered
  closure from the partial lane checks. The external capture runner now binds
  tooling `29a094757...` and has SHA-256
  `6845082ea55c90c884d11f06a4d5a48849b6df415a88ae6776d039a08d8f9b01`;
  validator SHA-256 is
  `a07f3ffbb78dafed1c113684a368471295b3bd7fc1df63212d221c87d93f3937`.
- The final rendered product is `833941efec4daebc47fc6a75007578168ac6b6aa`,
  product fingerprint SHA-256
  `68eef06d732509c29f278feb626f7feaf67b5030a70eb5994780bf7e681b6936`.
  Its signed Edge capture measures all 72 cells, 2,394 interactive targets and
  6,105 contrast samples with zero violations and zero browser errors. Matrix
  SHA-256 is
  `db8872543dbe55ce461835bc4288946822dd21c8406adab86d75e046558431ff`;
  rendered evidence SHA-256 is
  `66fde8537b9ff15e78d77d35ee92403df795c67ee7f4f26c5d43b8cc809ff6a0`.
  The exact attestation file SHA-256 is
  `e4b3cdffe345966a0686a2c031359aa03eeb544b7f9a1421b57172dc48297d83`
  and it is preserved by evidence commit
  `68f5bc94e944f70fef3d41f9140af33bdfc86fab`. Signature verification passes;
  governed A6-04 and A6-05 both pass. This does not itself establish fluent
  Marathi/Hindi acceptance.
- Sagar (`sagarbora91`) reviewed all 72 rendered cells, including all 48
  Marathi/Hindi cells, and approved the exact wording/rendering identity above.
  The verbatim approval is preserved at
  `verification/audit/approvals/PHASE-4A-NATIVE-LANGUAGE-APPROVAL-2026-08-16.json`.
  It closes `GATE-NATIVE-LANGUAGE` only; physical-device acceptance, staff UAT,
  legal approval, production signing and release approval remain open.
- The frozen audit-v1 `OPEN_GATES` registry remains unchanged because it is part
  of governed tooling identity `29a094757fbc5386d379ee73e71a30228b348308`.
  The approval record above is the authoritative Phase 4 external closure
  evidence for this gate; changing the registry would require new tooling,
  baseline and identity-bound rendered evidence.
- The source/analyzer cleanup and governed profiles remain at exactly 107
  capability deltas with comparison delta SHA-256
  `6179252efa5110d96c46be8544f275c46dfb5f14f8d46f4b46a194fc6f2a6420`.
  The corrected-tooling baseline is preserved at
  `verification/audit/2026-08-15-203000-29a094757fbc` by evidence commit
  `bed4c629d8f0835f93c64328c4ab2f3bfbf4dc40`. Its manifest SHA-256 is
  `b878f01cf7c54f1cad935ae092c6ac042ce88bed8aad6f23c5e2d12051b78468`;
  exactly 18 files and every declared byte/hash identity validated. The older
  `18dcb9e5...` baseline below is historical and superseded.
- The current-tooling controlled baseline is preserved at
  `verification/audit/2026-08-15-102206-18dcb9e5db5d` by evidence commit
  `976547823520601538b943ae38fb1c89ee94eba4`. Its manifest SHA-256 is
  `5153d6dee330cf2fb16b6fc4d6a0d11df77aa4544b47a10d5909ad7453c7771f`;
  exactly 18 files and every declared byte/hash identity validated.
- Governed tooling `18dcb9e5db5d33ac23433c54e36e10b9b2d571c7`
  passes all 73 self-tests from its frozen tooling lineage. It is an ancestor of
  the product branch and every governed tooling byte is identical.
- A9-02 engineering remediation is committed and pushed at
  `fa1120c1a026d1525c2eb555a6aa8e29ce7e5b38`. API-23 preparation preserves the
  already-compatible root `build-identity.js` byte-for-byte while continuing to
  transform other JavaScript. Canonical, generated and APK-contained identity
  SHA-256 values all equal
  `7e3165b486c7ce0ee6e8f1c16acd00745acb5047aa7988e7df059abafc84b557`.
  Formal A9-02 comparison evidence still requires the frozen target run.
- The complete product suite passes 510/510, including 129 ETP and 86 modular
  tests. The modular suite confirms the ledger remains exactly 107 rows with
  comparison delta SHA-256
  `6179252efa5110d96c46be8544f275c46dfb5f14f8d46f4b46a194fc6f2a6420`.
- Prefreeze seeded diagnostic APK: 7,269,978 bytes, SHA-256
  `D4C76C5D567899E1D29FD7AFA9007D0A255CCDEEF161CA1AA1B62E6937AEDEDF`.
  API-23 install-replace and launch pass in 1.532 seconds with MainActivity live
  and zero fatal-log matches. This is engineering evidence, not the final APK.
- Consolidated Phase 4A is complete: A6-03, A6-04 and A6-05 pass, and Sagar's
  exact-identity fluent visual approval closes `GATE-NATIVE-LANGUAGE`.
  These mandatory P1 items cannot be waived as retained P2 debt. Do not freeze
  the final target or begin the comparison until the language/UI path is closed.
- On 2026-08-14 Sagar (`sagarbora91`) accepted the fluent Marathi/Hindi reviewer
  role for Phase 4A and authorized creation of a dedicated local audit-evidence
  signing key. Only the public verification key may be committed; the private
  key remains outside the repository with a user-only Windows ACL. The frozen
  public signer is `phase4a-renderer-ed25519-9ec3b61bbbdb245f`, public PEM
  SHA-256 `9ec3b61bbbdb245ff1582941bc699a30c116645ee82814f1d0f5d46e2162faa0`.
  Exact Ed25519 verification passes; unknown-key, changed-hash and changed-format
  evidence fails closed.
- Localization batch 01 was explicitly reviewed by Sagar and imported at
  `fca6924963d75563a6fe82585f876869a13ccc4c`. Its 24 phrases reduced A6-03
  from 1,226 to 1,145 occurrences and increased the shared dictionary from 926
  to 950 phrases; language tests pass 4/4 and source-integrity tests pass 8/8.
- Localization batch 02 was explicitly reviewed by Sagar and imported at
  `38e44001e93b8ce801be70b2d03310cc8f6c77c9`. Its 100 phrases cover 165
  direct source occurrences, reduce A6-03 from 1,145 to 969, and increase the
  shared dictionary from 950 to 1,050 phrases. The approved CSV SHA-256 is
  `1714079428cafa681d1ab51a2f947c8f473a84b790e59a3cd23349a8e0ae788a`;
  language tests pass 4/4 and source-integrity tests pass 8/8.
- Localization batch 03 was explicitly reviewed by Sagar and imported at
  `12292ef`. Its 100 phrases cover 100 direct source occurrences, reduce A6-03
  from 969 to 862, and increase the shared dictionary from 1,050 to 1,150
  phrases. The approved CSV SHA-256 is
  `9732d776cff4f38c5c17767552097d09c425dc272bed3f6dfa7c08ea8fc5ed2d`;
  language tests pass 4/4 and source-integrity tests pass 8/8.
- The earlier batch 04 draft is superseded by the approved and imported
  consolidated 854-row final review package above.

### Phase 4 progress and remaining-time estimate

- Consolidated Phase 4A has completed tooling/baseline integration, A9-02 code
  remediation, A6-03 localization, complete product verification, diagnostic
  APK build and API-23 smoke. The trusted A6-04/05 capture and measured UI
  remediation and fluent visual review are complete.
- Consolidated Phase 4B is complete: the frozen-target comparison, exact
  capability approval and approved rerun are preserved and all C-01 through
  C-09 pass. Consolidated Phase 4C remains exact-APK physical/performance,
  production ETP, UAT, legal, signing and release authority.
- Immediate next action: finish the governed A10-01 enforcement and shell-tail
  remediation, then rebuild the affected baseline/current evidence identities.
  In parallel, use the exact APK hash above for the SM-T875 A10-04/A10-05 and
  remaining physical/production/owner acceptance evidence.

Received exact approval sentence:

> I, Sagar (sagarbora91), approve the exact 107 capability deltas in
> MODULAR-CAPABILITY-DELTA-LEDGER-2026-08-12.json, comparison delta SHA-256
> 6179252efa5110d96c46be8544f275c46dfb5f14f8d46f4b46a194fc6f2a6420,
> for migration scope A3-02, bound to target commit
> 3f8a37cebf998cf6dd006e3a33de95600d3808f3, audit tooling
> 29a094757fbc5386d379ee73e71a30228b348308, baseline manifest SHA-256
> b878f01cf7c54f1cad935ae092c6ac042ce88bed8aad6f23c5e2d12051b78468,
> baseline target 29a094757fbc5386d379ee73e71a30228b348308, product baseline
> 8f96480ec6ddfc99016af43a7369f57a06cb9fd6, and audit program
> saagar-whole-app-audit-v1.0.0.

## Open acceptance gates

**Superseded 2026-08-21.** This list predates the 4C.2 checkpoint above and no
longer describes current state: A10-01, A10-04, A10-05 and the four Retail ETP
gates are now carried owner-accepted exceptions, and A10-02 passes in the approved
comparison. Read the Phase 4C.2 section and
`verification/audit/PHASE-4C2-FINAL-CLOSURE-REGISTER-2026-08-19.json` instead. The
list is retained as history.

- A10-01 governed shell-parse remediation and comparable attestation. A10-02
  currently passes only in the diagnostic comparable capture and must be
  recaptured under the final governed tooling identity.
- A10-04 five-save physical-device latency measurement and A10-05 two-cycle
  physical-device memory measurement against the final exact APK.
- Final exact-hash physical-device and OEM/document-provider evidence.
- Production ETP, mapping, UAT, legal, signing, and release decisions.

## Historical record

## Approval-aware comparison and consolidated closure checkpoint - 2026-08-12

This checkpoint supersedes the older comparison and approval resume statements
below.

- Sagar (`sagarbora91`) approved the exact 106 capability deltas, delta SHA-256
  `0c2a1b2aabdf56b56b55b90fe466d1065def73a0b9233d26ec4aa4572ef1146a`,
  for A3-02 target `9b54d5bd003672434a7dac8be81efadd6b67f947`, tooling
  `937542f8b81099eed48ba8c4d21d1cd6382f5ad3` and baseline manifest SHA-256
  `8837522e88d04ff060205886cc3ec131b0bf7248e6b0af6e3151224612782bc1`.
- The approval-aware comparison is committed under
  `verification/audit/2026-08-12-160000-9b54d5b`; all **506/506** registered
  product tests pass.
- C-01, C-02 and C-03 now pass. C-02 records 106 approved, zero unapproved,
  invalid, stale or envelope errors. C-03 records zero new P0/P1 findings and
  zero regressions.
- C-04 and C-07 are the only failed comparison gates. C-04 has 61 storage
  contract deltas and 59 current unclassified artifacts. C-07 has 15 message
  contract deltas and zero coupling regressions. No comparison gate is
  unmeasured.
- The sole remaining phase is documented in
  `docs/audit/CONSOLIDATED-REMAINING-CLOSURE-PHASE-2026-08-12.md`. It combines
  comparison remediation, broader A1-A11 audit closure, reproducible build and
  performance evidence, final APK/device checks, and the ten external owner and
  release gates.
- Keep PR #5 in draft. The correct status is: Modular HTML implementation is
  complete; audit and release closure are not complete.

## Comparison measurement restoration checkpoint - 2026-08-12

This checkpoint supersedes the older comparison resume/status statements below.

- Governed audit tooling is frozen at
  `937542f8b81099eed48ba8c4d21d1cd6382f5ad3`; its regression suite passes
  **58/58**.
- The refreshed Gate 0 baseline is committed at
  `verification/audit/2026-08-12-143000-937542f`, bound to the same tooling
  identity and frozen product anchor `8f96480ec6ddfc99016af43a7369f57a06cb9fd6`.
- The exact comparison target is
  `9b54d5bd003672434a7dac8be81efadd6b67f947`; its provisional comparison is
  preserved at `verification/audit/2026-08-12-150000-9b54d5b` and all **506/506**
  registered tests pass.
- **C-01 is resolved and passes** with zero lost measurements. A7-04 passes with
  zero binding mismatches, A11-03 passes with zero count mismatches, and A8-05
  remains a measured fail-closed finding rather than becoming unmeasured.
- **C-04 measurement is restored:** 187 baseline artifacts and 172 current
  artifacts are compared exactly. The measured gate fails with 61 contract
  deltas and 59 current unclassified artifacts; this is no longer an evidence
  availability failure.
- **C-07 measurement is restored:** 54 baseline and 47 current message-contract
  rows are compared exactly. The measured gate fails with 15 contract deltas and
  zero coupling regressions; this is no longer an evidence availability failure.
- C-03 has zero new P0/P1 findings and zero finding regressions. Its provisional
  result is `fail` only because no approval envelope is yet bound to the new
  target/tooling/baseline identity. The capability delta set is unchanged at
  exactly 106 rows with SHA-256
  `0c2a1b2aabdf56b56b55b90fe466d1065def73a0b9233d26ec4aa4572ef1146a`.
- Do not reuse the approval envelope bound to target `11bb84a`. Obtain the
  owner's explicit identity-bound approval for target `9b54d5b`, tooling
  `937542f`, and baseline manifest SHA-256
  `8837522e88d04ff060205886cc3ec131b0bf7248e6b0af6e3151224612782bc1`, then
  rerun the comparison with that envelope. Keep PR #5 in draft: C-04 and C-07
  are now measured failures and require separate disposition after the approval
  gate is closed.

## Corrective physical-test checkpoint - 2026-08-12

This checkpoint supersedes the older APK and candidate values below.

- Physical-device testing of APK SHA-256
  `1C61CEED674B648CC46464B6F3F17211B51FA7936679E7352B8CC85019F5A92B`
  is **FAIL**: Expense Manager rendered a blank body, and Retail ETP import was
  mapped under Settings instead of Reports. Do not approve or redistribute that
  artifact.
- Expense root cause: the API-23 asset transform resolved a quote-bearing CSS
  custom property inside an inline JavaScript string. The generated Chrome 44
  script was invalid even though the source page worked in a modern browser.
  The transform now keeps all script bytes opaque while resolving CSS variables
  in HTML/CSS, with a parser regression test.
- Retail ETP import is now owned by the Reports view and is absent from Settings.
- Replacement seeded APK:
  `V:\Co work\Projects\Retail\SaagarCC-C1-DemoData-2Years-v2.9.apk`,
  7,053,364 bytes, SHA-256
  `E6B26939D7AB0C3F64E79025B5E62F689DE93DCDF3EEEE5D6346F98B93963757`;
  debug-signed with APK signature schemes v1 and v2.
- Replacement emulator result: **PASS** on Android 6.0 / API 23. Verified clean
  install and seed, Expense dashboard render with no syntax/console error, ETP
  card visible in Reports, ETP absent from Settings, package
  `com.saagartraders.bcc` version 2.9 (209), minimum SDK 23.
- Replacement physical-device result: **PASS** on Samsung SM-T875 / Android 13,
  explicitly reported by the owner after checking the corrected Expense and ETP
  routing. Exact evidence is recorded in
  `verification/PHYSICAL-DEVICE-ACCEPTANCE-2026-08-12.md`.
- Regression result: focused corrective suite 22/22; canonical modular aggregate
  86/86; main offline suite 262/262; `git diff --check` pass.
- Corrective publication branch: `agent/modular-phase1-shared-spine-v2`. Resolve
  its exact final candidate identity with `git rev-parse HEAD`; capability
  approval must bind that identity rather than any earlier SHA.

Resume in this order:

1. Commit and push the corrective source/evidence and update the candidate
   target SHA.
2. Rebind any capability approval envelope to that final committed target;
   approval against an earlier candidate identity is not reusable.
3. Run the identity-bound post-migration comparison against the final committed
   target.
4. Keep PR #5 in draft until the comparison closes. Physical-device acceptance
   of the corrective seeded APK is complete; separate external release gates in
   this handoff remain open.

## Capability approval checkpoint - 2026-08-12

Owner approval is now recorded and comparison gate **C-02 passes** for target
`11bb84abc74c5dd3073df6074b45f67b3fbb9597`: 106 exact deltas, 106 approved,
0 unapproved, 0 invalid, 0 stale and 0 envelope errors. The identity-bound
approval and immutable comparison run are preserved under
`verification/audit/approvals/2026-08-12-11bb84abc74c.json` and
`verification/audit/2026-08-12-053558-11bb84abc74c`.

This closes the capability approval gate only. The overall comparison remains
`comparison-failed-or-unmeasured`: C-01 and C-03 fail; C-04 and C-07 are
unmeasured. See
`verification/MODULAR-CAPABILITY-APPROVAL-CLOSURE-2026-08-12.md` for exact
identity, metrics and remaining evidence. This checkpoint supersedes older
statements below that describe C-02 as pending.
**Status:** Modular HTML Phases 1–3 are implemented and published as a draft candidate. Corrective physical-device acceptance passed. A2-04, aggregate migration-test coverage and the exact 106-row capability approval gate C-02 are resolved. **The overall post-migration comparison is not closed: C-01 and C-03 fail, while C-04 and C-07 remain unmeasured; do not merge PR #5 yet.**

> ## ⚑ RESUME HERE — reconcile the post-migration audit candidate
>
> **Plan:** `docs/MODULAR-MIGRATION-ROADMAP-2026-08-10.md` — Gate 0 plus three implementation phases.
> Do not restart the migration. Review the committed candidate, reconcile the exact
> audit deltas below, rerun the controlled comparison, and only then consider merge.
>
> | Tripwire | Current fact |
> |---|---|
> | Branch / HEAD | `agent/modular-phase1-shared-spine-v2` / `3b2c6b08f5fe70a1d4e8e3747dd54fe138acf66a` |
> | Upstream | `github/agent/modular-phase1-shared-spine-v2`; local and upstream SHAs match |
> | Draft PR | [#5 Complete modular HTML migration and API 23 support](https://github.com/sagarbora91/saagar-control-centre/pull/5), targeting `main` |
> | Gate 0 product anchor | `8f96480ec6ddfc99016af43a7369f57a06cb9fd6` (frozen pre-migration authority) |
> | Gate 0 baseline evidence | `verification/audit/2026-08-11-113428-b9f04b5` |
> | Gate 0 capability oracle | **655 capabilities / 0 conflicts** |
> | Current direct A3-02 measurement | **660 capabilities / 0 conflicts**, `pass` uniqueness but **+5 versus Gate 0** using the restored frozen analyser semantics |
> | Current direct A2 measurement | A2-01 pass; A2-03 pass; **A2-04 pass (0 duplicated constants)**; A2-05 pass |
> | Product regression | `npm run test:offline` passes; canonical modular aggregate is **86/86**, including all migration contracts and the exact capability ledger |
> | Capability review ledger | `verification/MODULAR-CAPABILITY-DELTA-LEDGER-2026-08-12.json`: **106 exact deltas**, deterministic delta SHA-256 `0c2a1b2aabdf56b56b55b90fe466d1065def73a0b9233d26ec4aa4572ef1146a`; exact external approval passes C-02 for target `11bb84a` |
> | Aggregate coverage | resolved: Phase 1 shared spine, shell frame controller and capability-ledger tests are declared by `test:modular` and therefore `test:offline` |
> | Audit self-test on candidate | **55/58**: tracked-test registry passes. The three remaining failures are the frozen tooling-commit/product-anchor isolation assertions; the migration candidate correctly has a different product fingerprint from Gate 0. |
> | API 23 emulator | clean install, dashboard, 11-module grid, Stock Register, restart persistence and logcat smoke passed |
> | Seeded APK | `SaagarCC-C1-DemoData-2Years-v2.9.apk`, 6,981,352 bytes, SHA-256 `24D96B698FC66D50D5C5FB5077BB07D5ED9AB35769F9AD1BBF76448E1ADF8894`; debug-signed v1/v2 |
>
> **The migration rule remains the frozen Gate 0 rule:** the capability inventory
> must be exactly **655 / 0 conflicts** unless an approved comparison proves each
> intentional delta. The earlier 659/+4 result used a candidate-only analyser
> suppression and was invalid. With the frozen analyser restored the product-only
> result is 660/+5; see `verification/MODULAR-CAPABILITY-DELTA-RECONCILIATION-2026-08-12.md`.

### Exact resume order

1. Keep PR #5 in draft; do not merge or relabel emulator evidence as physical-device acceptance.
2. Preserve C-02 as closed for target `11bb84abc74c5dd3073df6074b45f67b3fbb9597`; do not reuse its approval for a changed product target.
3. Resolve C-01 (`A8-05` measurement continuity) and C-03 (new `A7-04` P1 plus `A11-03` regressions).
4. Restore measurable storage and messaging inventories for C-04 and C-07 without changing the frozen Gate 0 evidence in place.
5. If remediation changes the product target, regenerate the exact delta ledger and obtain a newly identity-bound approval before rerunning comparison.
6. Update the draft PR with the preserved comparison evidence. Production signing and the remaining external release gates stay separate.

### Handoff-update validation

- `git diff --check`: pass (Windows LF/CRLF conversion warning only).
- `npm run test:offline`: pass after the A2-04 fix, identity refresh, and aggregate coverage update.
- `npm run test:modular`: 86/86 pass.
- `node --test tests/phase1-shared-spine.test.mjs`: 6/6 pass; it enforces current 660/0 plus the exact 106-row comparison ledger. Owner approval remains external and identity-bound rather than mutating the ledger snapshot.
- Direct current audit measurement: A3-02 660 capabilities / 0 conflicts with frozen analyser semantics; A2-04 pass with 0 duplicates; A8-05 0 unapproved calls / 42 unresolved dynamic targets.
- `node --test tests/whole-app-audit-runner.test.mjs`: 55/58 pass. The registry issue is closed; three frozen tooling/product-anchor isolation assertions reject using the changed migration product as the pre-migration tooling anchor. No result is represented as a complete comparison pass.

## Gate 0 baseline — the frozen "before"

Run from a clean detached linked worktree at `b9f04b5`; the dirty primary worktree
was never the audit target.

| Field | Value |
|---|---|
| Result | `complete-with-findings-or-gaps` |
| Checks | **24 pass / 19 fail / 15 unmeasured / 0 n/a** (58 total) |
| Findings | 19 |
| Mandatory unmeasured | 13 |
| Open external gates | 10 |
| Product fingerprint | `f9b7dee47a7be2f6536c40e40393325392516f01584e1b613ccc26f60866d1c7` |

Per-audit: A1 5/2/0 · A2 0/5/0 · **A3 4/0/1** · A4 4/2/0 · A5 4/0/1 · A6 1/2/2 ·
A7 1/2/2 · A8 0/3/2 · A9 2/0/3 · A10 1/0/4 · A11 2/3/0.

This is engineering audit evidence. It is **not** device, UAT, legal, signing or
release acceptance, and 19 fails plus 15 unmeasured remain open gates.

## Runner closure — complete

| Slice | State |
|---|---|
| **U0** Gradle launcher CWD independence | done |
| **U1** Conservative A7/A8/C-07 semantics | done — heuristic-clean is `unmeasured`, never `pass` |
| **U2** Controlled-build receipt v2 | done — per-worktree `npm ci`, bounded dependency/Gradle closure identities, isolated `GRADLE_USER_HOME`, schema v2, two-build agreement |
| **U3** Addendum into tooling identity | done — and its freeze blocker fixed |
| **U4** Base-program reconciliation | done |
| **U5** Verification, freeze, baseline | done — freeze `7871e57`, then re-frozen through `b9f04b5` |

## Current repository authority

| Item | Current fact |
|---|---|
| Candidate branch | `agent/modular-phase1-shared-spine-v2`, pushed to GitHub |
| Candidate commit | `3b2c6b08f5fe70a1d4e8e3747dd54fe138acf66a` |
| Draft review | PR [#5](https://github.com/sagarbora91/saagar-control-centre/pull/5); **do not merge until audit reconciliation closes** |
| Frozen Gate 0 product anchor | `8f96480ec6ddfc99016af43a7369f57a06cb9fd6` |
| Audit tooling SHA | `b9f04b5e33d045ad0ca6b7cc9acd25e2d5a186cb` |
| Comparison baseline | `verification/audit/2026-08-11-113428-b9f04b5` |
| Superseded baselines | `2026-08-10-115208-7871e57` (anchor `88ba118`), `2026-08-10-130643-57507ef` (anchor `f4da822`) — valid history, not comparison inputs |
| Post-migration comparison | C-02 **pass** for target `11bb84a`: 106 approved / 0 unapproved / 0 stale / 0 invalid. Whole comparison remains open on C-01, C-03, C-04 and C-07. |
| PHP/platform work | excluded until fresh owner authorization |
| Modular HTML | Phases 1–3 implemented; engineering candidate committed/pushed; audit/merge/physical acceptance still open |
| API 23 | emulator engineering acceptance recorded in `verification/API23-EMULATOR-ACCEPTANCE-2026-08-11.md`; not physical-device acceptance |

## Open P0s and their dispositions

Full reasoning in `docs/audit/P0-DECISIONS-2026-08-10.md`.

| Finding | State |
|---|---|
| A4-03 storage classification contradiction | **fixed**, passes |
| A4-02 artifact classification | 98 → 73; remainder is runtime-computed filenames, an analyser limit |
| A8-02 export policy bypass | 9 → 2; both remaining are guard shapes the analyser cannot prove |
| A8-03 fail-open authentication | Phase 3 moved reauthentication onto the Slice D DOM keypad. Current aggregate static result still fails with 10 fail-open-shaped and 237 unresolved paths; this needs comparison/classification and is not claimed closed. |
| A8-05 unapproved remote runtime | Phase 1 removed the 47 owned wildcard shell↔module calls. Current direct metric is 0 unapproved calls and 42 unresolved dynamic targets, so the conservative verdict remains `unmeasured`. |

A real security defect was found and fixed while working these: in the
evidence-file export path an empty `catch` swallowed a throwing `authorize()`,
the `!token` rejection sat inside the same `try`, and execution fell through to
`window.open` — any failure in the approval control silently became an approved
export (`fccd115`).

## Carried, not blocking migration

- **A9-01/02/05** two-build reproducibility — `services.gradle.org` fails the TLS
  handshake here with schannel `CRYPT_E_NO_REVOCATION_CHECK`. A networked host is
  **not** sufficient on its own; the proxy/TLS-inspection path must be fixed first.
- **A5-05** — the storage mutation is detected correctly but the mutated run takes
  ~150 s against a 120 s capture timeout.
- **A2 (all five)** — this is what the migration is *for*; the before/after delta
  is the evidence it worked.

## Audit identity model

1. **Product baseline SHA** — the frozen pre-migration snapshot. Tooling and
   baseline runs require its exact product fingerprint. The four historical
   pre-migration re-anchors and their reasons are in `AUDIT-PROGRAM-v1.md`
   §1.3; after Gate 0, migration product changes are evaluated by comparison
   and do not silently move this anchor.
2. **Audit tooling SHA** — the commit containing the reviewed program and complete
   tested runner. Its product fingerprint must equal the anchor's.

Audit output is produced from an isolated clean worktree. Build and mutation
probes write only inside disposable worktrees. The live source tree is never the
audit target.

## Per-change discipline

Every product change repeats this loop. Each step exists because skipping it has
broken something here before:

1. Regenerate module manifest, golden hashes, MAH-3 and MAH-4 profiles.
2. Bump the MAH-4 frozen `www` byte total deliberately — that guard exists to
   force acknowledgement of a `www` change.
3. Run `npm run test:offline`; it includes every migration-specific contract,
   including the shared-spine, frame-controller and capability-ledger tests.
4. Compare A3-02 against the frozen inventory by identity, not only its `pass`
   verdict. A unique but changed inventory is still a migration blocker.
5. During migration, keep the approved Gate 0 anchor frozen and run the
   identity-bound comparison from a clean committed target. A changed product
   must not be substituted for the pre-migration baseline.
6. Device-test the candidate without relabeling emulator evidence as physical
   acceptance.

Note: `docs/audit/` is audit control **except** `*-CHANGE-CONTRACT-*.md`, which are
approved product specifications and stay inside the product fingerprint.

## Open acceptance gates

Engineering/audit gates now open before merge: resolve C-01 and C-03, restore
measurable C-04 and C-07 comparison inventories, and rerun the identity-bound
comparison. The exact 106-row capability approval (C-02), aggregate
migration-test coverage and the A2-04 duplicate-authority finding are closed for
target `11bb84a`.

External release gates remain human- or device-owned and are never inferred from
source tests or emulator evidence: owner physical update-in-place smoke; physical
API-23/OEM import and document-provider evidence; ETP process-death/disk-full/
corruption/rotation/low-storage evidence; real production native ETP publication;
user-facing R003/R013 exception treatment; approved PAYMENTTYPE25 mapping; fluent
native-language review; staff UAT; legal review; production signing and release.

## Authority rule

Code is authoritative for what the current app does. Approved contracts,
dictionaries and source evidence are authoritative for what it must do. Any
disagreement is an audit finding. **`unmeasured` never means `pass`.**

## Historical record

Earlier branch positions, APK hashes, dirty-tree checkpoints and test totals are
preserved by Git history and the dated documents under `verification/`. They are
immutable historical evidence, not current resume instructions.

The Phase 1–3 closure documents were written before publication and therefore
contain then-accurate statements that commit/push had not occurred. Publication
later occurred at `3b2c6b0`; this handoff supersedes those statements for current
resume status without rewriting their historical context.
