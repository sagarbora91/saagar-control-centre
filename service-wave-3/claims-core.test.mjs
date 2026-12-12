import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('./service-claims-core.js');
const ctx = (extra) => Object.assign({ claimTypes: ['TYPE_A', 'TYPE_B'], existing: [], today: '2026-12-05' }, extra || {});
const inp = (extra) => Object.assign({ id: 'CL1', jobNo: 'J100', issueId: 'IS1', partCode: 'P-1', claimType: 'TYPE_A', dateRaised: '2026-11-20', serviceRef: 'REF-001', amountPaise: 50000 }, extra || {});
// moveClaim now needs today (ctx), so the old tests go through this helper.
const move = (c, a, d, extra) => C.moveClaim(c, a, Object.assign({}, d && d.creditNoteRef && d.creditNoteTotalPaise === undefined ? { creditNoteTotalPaise: 1000000000 } : {}, d), Object.assign({ today: '2026-12-05', existing: [] }, extra || {}));
const codes = (r) => r.errors.map((e) => e.code);

test('createClaim: a good claim starts RAISED with nothing credited', () => {
  const r = C.createClaim(inp(), ctx());
  assert.equal(r.ok, true);
  assert.equal(r.claim.status, 'RAISED');
  assert.equal(r.claim.creditedPaise, 0);
  assert.deepEqual(r.claim.history, [{ status: 'RAISED', date: '2026-11-20' }]);
});
test('createClaim: no claim types given is refused, unknown type is refused', () => {
  assert.deepEqual(codes(C.createClaim(inp(), ctx({ claimTypes: [] }))), ['NO_CLAIM_TYPES']);
  assert.deepEqual(codes(C.createClaim(inp({ claimType: 'OTHER' }), ctx())), ['UNKNOWN_CLAIM_TYPE']);
});
test('createClaim: amounts and dates', () => {
  assert.ok(codes(C.createClaim(inp({ amountPaise: 0 }), ctx())).includes('BAD_AMOUNT'));
  assert.ok(codes(C.createClaim(inp({ amountPaise: 10.5 }), ctx())).includes('BAD_AMOUNT'));
  assert.ok(codes(C.createClaim(inp({ amountPaise: '500' }), ctx())).includes('BAD_AMOUNT'));
  assert.ok(codes(C.createClaim(inp({ dateRaised: '2026-02-30' }), ctx())).includes('BAD_DATE'));
  assert.ok(codes(C.createClaim(inp({ dateRaised: '2026-12-06' }), ctx())).includes('FUTURE_DATE'));
});
test('createClaim: duplicates by id, reference and issue; a rejected claim frees its issue', () => {
  const first = C.createClaim(inp(), ctx()).claim;
  assert.ok(codes(C.createClaim(inp(), ctx({ existing: [first] }))).includes('DUPLICATE_ID'));
  assert.ok(codes(C.createClaim(inp({ id: 'CL2', serviceRef: 'ref-001' }), ctx({ existing: [first] }))).includes('DUPLICATE_REF'));
  assert.ok(codes(C.createClaim(inp({ id: 'CL2', serviceRef: 'R2' }), ctx({ existing: [first] }))).includes('ISSUE_ALREADY_CLAIMED'));
  const rej = move(first, 'REJECT', { date: '2026-11-25', reason: 'wrong part' }).claim;
  assert.equal(C.createClaim(inp({ id: 'CL2', serviceRef: 'R2' }), ctx({ existing: [rej] })).ok, true);
});
test('createClaim: references are tidied (a leading = + - @ is now refused, see X-claims-19); input is not changed', () => {
  const i = inp({ jobNo: 'J 100' });
  const snap = JSON.stringify(i);
  assert.equal(C.createClaim(i, ctx()).claim.jobNo, 'J 100');
  assert.equal(JSON.stringify(i), snap);
  assert.ok(codes(C.createClaim(inp({ serviceRef: 'x'.repeat(41) }), ctx())).includes('BAD_REF'));
});
test('moveClaim: raised to accepted to credited, with money checks', () => {
  const c0 = C.createClaim(inp(), ctx()).claim;
  const a = move(c0, 'ACCEPT', { date: '2026-11-22' });
  assert.equal(a.claim.status, 'ACCEPTED');
  assert.equal(c0.status, 'RAISED');
  assert.ok(move(a.claim, 'CREDIT', { date: '2026-12-01', creditedPaise: 60000, creditNoteRef: 'CN1' }).errors.some((e) => e.code === 'CREDIT_ABOVE_CLAIM'));
  assert.ok(move(a.claim, 'CREDIT', { date: '2026-12-01', creditedPaise: 100, creditNoteRef: '' }).errors.some((e) => e.code === 'CREDIT_REF_NEEDED'));
  const cr = move(a.claim, 'CREDIT', { date: '2026-12-01', creditedPaise: 45000, creditNoteRef: 'CN1' });
  assert.equal(cr.claim.status, 'CREDITED');
  assert.equal(cr.claim.shortPaise, 5000);
  assert.equal(cr.claim.history.length, 3);
});
test('moveClaim: closed claims are final; raised may be credited straight; date order', () => {
  const c0 = C.createClaim(inp(), ctx()).claim;
  const rej = move(c0, 'REJECT', { date: '2026-11-21', reason: 'out of period' }).claim;
  assert.equal(move(rej, 'ACCEPT', { date: '2026-11-22' }).errors[0].code, 'NOT_ALLOWED');
  assert.equal(move(c0, 'REJECT', { date: '2026-11-21' }).errors[0].code, 'REASON_NEEDED');
  assert.equal(move(c0, 'ACCEPT', { date: '2026-11-19' }).errors[0].code, 'DATE_BEFORE_LAST_STEP');
  assert.equal(move(c0, 'ACCEPT', { date: 'x' }).errors[0].code, 'BAD_DATE');
  assert.equal(move(c0, 'DELETE', {}).errors[0].code, 'BAD_ACTION');
  assert.equal(move(null, 'ACCEPT', {}).errors[0].code, 'BAD_CLAIM');
  assert.equal(move(c0, 'CREDIT', { date: '2026-11-30', creditedPaise: 50000, creditNoteRef: 'CN2' }).ok, true);
});
test('findUnclaimed: warranty issues with no live claim', () => {
  const claim = C.createClaim(inp(), ctx()).claim;
  const issues = [{ issueId: 'IS1', jobNo: 'J100', partCode: 'P-1', warranty: true }, { issueId: 'IS2', jobNo: 'J101', partCode: 'P-2', warranty: true }, { issueId: 'IS3', jobNo: 'J102', partCode: 'P-3', warranty: false }];
  assert.deepEqual(C.findUnclaimed(issues, [claim]).map((x) => x.issueId), ['IS2']);
  const rej = move(claim, 'REJECT', { date: '2026-11-21', reason: 'no' }).claim;
  assert.deepEqual(C.findUnclaimed(issues, [rej]).map((x) => x.issueId), ['IS1', 'IS2']);
  assert.deepEqual(C.findUnclaimed(null, null), []);
});
test('summarize: money due, short credits and ageing', () => {
  const mk = (id, ref, date, amt) => C.createClaim(inp({ id, issueId: id, serviceRef: ref, dateRaised: date, amountPaise: amt }), ctx()).claim;
  const a = mk('A', 'R1', '2026-12-01', 1000), b = mk('B', 'R2', '2026-10-01', 2000), c = mk('C', 'R3', '2026-11-15', 3000), d = mk('D', 'R4', '2026-08-01', 4000);
  const bAcc = move(b, 'ACCEPT', { date: '2026-10-05' }).claim;
  const cCr = move(c, 'CREDIT', { date: '2026-11-20', creditedPaise: 2500, creditNoteRef: 'X' }).claim;
  const s = C.summarize([a, bAcc, cCr, d], '2026-12-05');
  assert.deepEqual(s.counts, { RAISED: 2, ACCEPTED: 1, REJECTED: 0, CREDITED: 1 });
  assert.equal(s.claimedPaise, 10000);
  assert.equal(s.creditedPaise, 2500);
  assert.equal(s.shortPaise, 500);
  assert.equal(s.duePaise, 7000);
  assert.deepEqual(s.openAge, { upTo30: 1, upTo60: 0, upTo90: 1, over90: 1 });
  assert.equal(s.oldestOpenDays, 126);
});
test('results hold no personal detail fields', () => {
  const r = C.createClaim(inp({ customerName: 'Someone', phone: '9999999999' }), ctx());
  assert.equal(JSON.stringify(r).includes('Someone'), false);
  assert.equal(JSON.stringify(r).includes('9999999999'), false);
});
test('scrapBlocked: a part on an unsettled claim must not be scrapped', () => {
  const c1 = C.createClaim(inp(), ctx()).claim;
  const c2 = move(C.createClaim(inp({ id: 'CL2', issueId: 'IS2', serviceRef: 'R2' }), ctx()).claim, 'CREDIT', { date: '2026-11-30', creditedPaise: 100, creditNoteRef: 'X' }).claim;
  const parts = [{ oldNo: 'O1', state: 'SCRAP_PENDING', claimId: 'CL1' }, { oldNo: 'O2', state: 'SCRAP_PENDING', claimId: 'CL2' }, { oldNo: 'O3', state: 'HELD_FOR_CLAIM', claimId: 'CL1' }, { oldNo: 'O4', state: 'SCRAPPED', claimId: 'CL1' }, { oldNo: 'O5', state: 'SCRAP_PENDING' }];
  assert.deepEqual(C.scrapBlocked(parts, [c1, c2]).map((x) => x.oldNo), ['O1', 'O4']);
  assert.deepEqual(C.scrapBlocked(null, null), []);
});
test('summarize ignores records with an odd status', () => {
  const s = C.summarize([{ status: 'toString', amountPaise: 5 }], '2026-12-05');
  assert.equal(s.claimedPaise, 0);
});

// ===== Audit fixes (A2-new-cores-audit.md, claims findings 4, 9, 10, 12, 13, 17, 18, 19). Each failed on the old code. =====
const raise = (id, extra) => C.createClaim(inp(Object.assign({ id, issueId: 'IS-' + id, serviceRef: 'R-' + id }, extra || {})), ctx()).claim;

test('claims-4 (owner decision given in chat, 2026-12-05): one credit note covers several claims while its balance is positive', () => {
  const a = raise('CL1'), b = raise('CL2'), c3 = raise('CL3');
  const NOTE = { creditNoteRef: 'TCN-9', creditNoteTotalPaise: 80000 };
  const credA = move(a, 'CREDIT', Object.assign({ date: '2026-12-01', creditedPaise: 50000 }, NOTE));
  assert.equal(credA.ok, true);
  // second claim inside the balance (30000 left), note number compared without regard to case
  const inside = move(b, 'CREDIT', { date: '2026-12-01', creditedPaise: 30000, creditNoteRef: 'tcn-9', creditNoteTotalPaise: 80000 }, { existing: [credA.claim, b] });
  assert.equal(inside.ok, true);
  // one paisa over the balance is refused, with the balance and nothing else
  const over = move(b, 'CREDIT', { date: '2026-12-01', creditedPaise: 30001, creditNoteRef: 'TCN-9', creditNoteTotalPaise: 80000 }, { existing: [credA.claim, b] });
  assert.deepEqual(codes(over), ['CREDIT_NOTE_BALANCE_SHORT']);
  assert.equal(over.errors[0].balancePaise, 30000);
  // balance exactly used up, then a further claim is refused with a balance of 0
  const used = move(c3, 'CREDIT', { date: '2026-12-02', creditedPaise: 1, creditNoteRef: 'TCN-9', creditNoteTotalPaise: 80000 }, { existing: [credA.claim, inside.claim, c3] });
  assert.deepEqual(codes(used), ['CREDIT_NOTE_BALANCE_SHORT']);
  assert.equal(used.errors[0].balancePaise, 0);
  // a different stated total for the same note is refused; the total is needed on first use
  assert.deepEqual(codes(move(b, 'CREDIT', { date: '2026-12-01', creditedPaise: 100, creditNoteRef: 'TCN-9', creditNoteTotalPaise: 90000 }, { existing: [credA.claim, b] })), ['CREDIT_NOTE_TOTAL_MISMATCH']);
  assert.deepEqual(codes(C.moveClaim(a, 'CREDIT', { date: '2026-12-01', creditedPaise: 100, creditNoteRef: 'N' }, { today: '2026-12-05', existing: [] })), ['CREDIT_NOTE_TOTAL_NEEDED']);
  assert.deepEqual(codes(move(a, 'CREDIT', { date: '2026-12-01', creditedPaise: 500, creditNoteRef: 'N', creditNoteTotalPaise: 400 })), ['CREDIT_NOTE_BALANCE_SHORT']);
  // the same claim being credited again is not counted against itself
  assert.equal(move(a, 'CREDIT', Object.assign({ date: '2026-12-01', creditedPaise: 50000 }, NOTE), { existing: [credA.claim] }).ok, true);
  const first = C.createClaim(inp({ issueId: '' }), ctx()).claim;
  const second = C.createClaim(inp({ id: 'CL2', issueId: '', serviceRef: 'R2' }), ctx({ existing: [first] }));
  assert.ok(codes(second).includes('JOB_PART_ALREADY_CLAIMED'));
});
test('claims-4: summarize counts no paisa of a credit note twice', () => {
  const a = raise('CL1'), b = raise('CL2');
  const n = { creditNoteRef: 'TCN-9', creditNoteTotalPaise: 60000 };
  const ca = Object.assign({}, move(a, 'CREDIT', Object.assign({ date: '2026-12-01', creditedPaise: 50000 }, n)).claim);
  const cb = Object.assign({}, b, { status: 'CREDITED', creditedPaise: 50000, creditNoteRef: 'tcn-9', creditNoteTotalPaise: 60000 }); // old record that overdraws the note
  const s = C.summarize([ca, cb], '2026-12-05');
  assert.equal(s.creditedPaise, 60000);
  assert.equal(s.creditNoteExcessPaise, 40000);
  assert.equal(s.shortPaise, 40000);
});
test('claims-9: today is required everywhere and no date may be after it', () => {
  assert.ok(codes(C.createClaim(inp({ dateRaised: '2030-01-01' }), ctx({ today: undefined }))).includes('NO_TODAY'));
  const a = raise('CL1');
  assert.ok(codes(C.moveClaim(a, 'ACCEPT', { date: '2026-11-21' }, {})).includes('NO_TODAY'));
  assert.ok(codes(move(a, 'ACCEPT', { date: '2030-01-01' })).includes('FUTURE_DATE'));
});
test('claims-10: a step can not be dated before the last step', () => {
  const a = move(raise('CL1'), 'ACCEPT', { date: '2026-11-30' }).claim;
  assert.ok(codes(move(a, 'CREDIT', { date: '2026-11-25', creditedPaise: 100, creditNoteRef: 'X' })).includes('DATE_BEFORE_LAST_STEP'));
  assert.equal(move(a, 'CREDIT', { date: '2026-11-30', creditedPaise: 100, creditNoteRef: 'X' }).ok, true);
});
test('claims-12: scrapBlocked reads the Phase 1 old-part row shape (claimRef)', () => {
  const claim = raise('CL1', { serviceRef: 'R1' });
  const phase1 = { oldNo: 'O1', state: 'SCRAP_PENDING', claimRef: 'r1', jobId: 'job_1', partCode: 'P-1' };
  assert.deepEqual(C.scrapBlocked([phase1], [claim]).map((x) => x.oldNo), ['O1']);
  const done = move(claim, 'CREDIT', { date: '2026-12-01', creditedPaise: 100, creditNoteRef: 'N1' }).claim;
  assert.deepEqual(C.scrapBlocked([phase1], [done]), []);
});
test('claims-13: ids and references are compared without regard to case', () => {
  const a = raise('CL1');
  assert.ok(codes(C.createClaim(inp({ id: 'cl1', issueId: 'IS-9', serviceRef: 'R-9' }), ctx({ existing: [a] }))).includes('DUPLICATE_ID'));
  assert.ok(codes(C.createClaim(inp({ id: 'CL3', issueId: 'is-cl1', serviceRef: 'R-9' }), ctx({ existing: [a] }))).includes('ISSUE_ALREADY_CLAIMED'));
  assert.deepEqual(C.findUnclaimed([{ issueId: 'is-cl1', warranty: true }], [a]), []);
});
test('claims-17: summaries skip and count records with money that is not whole', () => {
  const a = raise('CL1');
  const s = C.summarize([a, Object.assign({}, a, { amountPaise: '50000' }), Object.assign({}, a, { status: 'CREDITED', creditedPaise: '10' })], '2026-12-05');
  assert.equal(s.badRecords, 2);
  assert.equal(s.claimedPaise, 50000);
  assert.equal(typeof s.claimedPaise, 'number');
});
test('claims-18: a record without history gives BAD_CLAIM, not a crash', () => {
  const a = raise('CL1');
  const broken = Object.assign({}, a); delete broken.history;
  assert.deepEqual(codes(move(broken, 'ACCEPT', { date: '2026-11-21' })), ['BAD_CLAIM']);
});
test('claims-19: a reference starting with = + - @ is refused, not changed', () => {
  assert.ok(codes(C.createClaim(inp({ serviceRef: '-R1' }), ctx())).includes('BAD_REF'));
  assert.ok(codes(C.createClaim(inp({ jobNo: '=J100' }), ctx())).includes('BAD_JOB'));
  assert.ok(codes(C.createClaim(inp({ id: '@CL1' }), ctx())).includes('BAD_ID'));
  assert.ok(codes(move(raise('CL1'), 'CREDIT', { date: '2026-12-01', creditedPaise: 1, creditNoteRef: '+N1' })).includes('CREDIT_REF_NEEDED'));
});

// ===== Round 3 (A3-reaudit.md new finding 2) =====
test('R3-2: a credit without the list of claims is refused, so the note balance can not be skipped', () => {
  const a = raise('CL1'), b = raise('CL2');
  const d = { date: '2026-12-01', creditedPaise: 50000, creditNoteRef: 'TCN-9', creditNoteTotalPaise: 50000 };
  assert.deepEqual(codes(C.moveClaim(a, 'CREDIT', d, { today: '2026-12-05' })), ['NO_CLAIM_LIST']);
  assert.deepEqual(codes(C.moveClaim(b, 'CREDIT', d, { today: '2026-12-05', existing: 'x' })), ['NO_CLAIM_LIST']);
  assert.equal(C.moveClaim(a, 'ACCEPT', { date: '2026-12-01' }, { today: '2026-12-05' }).ok, true);
});
