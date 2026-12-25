import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const K = require('./service-custody-core.js');
const places = ['TRAY_A', 'BENCH_1', 'SAFE'];
const ctx = (e) => Object.assign({ locations: places, existing: [], today: '2026-12-05' }, e || {});
const inp = (e) => Object.assign({ tag: 'T-001', jobNo: 'J1', location: 'TRAY_A', date: '2026-11-20', by: 'FD1' }, e || {});
const codes = (r) => r.errors.map((e) => e.code);
// The calls changed in the audit round: a move needs who did it, and a trip to or from the company needs the dispatch list.
// This helper supplies both, so the old tests still say what they said.
const mv = (record, to, data, extra) => {
  const d = Object.assign({ by: 'FD1' }, data || {});
  const c = Object.assign({}, extra || {});
  if (!c.dispatches && record && record.log) {
    if (to === 'WITH_COMPANY' && d.dispatchId) c.dispatches = [{ id: d.dispatchId, jobNo: record.jobNo, status: 'WITH_COMPANY' }];
    else if (record.location === 'WITH_COMPANY') { const last = record.log.filter((x) => x.dispatchId).pop(); c.dispatches = [{ id: last.dispatchId, jobNo: record.jobNo, status: 'RETURNED' }]; }
  }
  return K.moveCustody(record, to, d, ctx(c));
};
const ready = (record, date, data) => K.markReady(record, Object.assign({ date, by: 'FD1' }, data || {}), { today: '2026-12-05' });
const mk = (e, c) => K.createCustody(inp(e), ctx(c)).record;

test('createCustody: a good record has a first log line', () => {
  const r = K.createCustody(inp(), ctx());
  assert.equal(r.ok, true);
  assert.equal(r.record.location, 'TRAY_A');
  assert.deepEqual(r.record.log, [{ from: null, to: 'TRAY_A', date: '2026-11-20', by: 'FD1' }]);
});
test('createCustody: needs the shop places, a known place and real dates', () => {
  assert.deepEqual(codes(K.createCustody(inp(), ctx({ locations: [] }))), ['NO_LOCATIONS']);
  assert.deepEqual(codes(K.createCustody(inp({ location: 'WITH_COMPANY' }), ctx())), ['UNKNOWN_LOCATION']);
  assert.ok(codes(K.createCustody(inp({ date: '2026-12-06' }), ctx())).includes('FUTURE_DATE'));
  assert.ok(codes(K.createCustody(inp({ tag: '' }), ctx())).includes('BAD_TAG'));
});
test('createCustody: tag unique; one live custody per job', () => {
  const a = mk();
  assert.ok(codes(K.createCustody(inp({ jobNo: 'J2', tag: 't-001' }), ctx({ existing: [a] }))).includes('DUPLICATE_TAG'));
  assert.ok(codes(K.createCustody(inp({ tag: 'T-002' }), ctx({ existing: [a] }))).includes('JOB_ALREADY_IN_CUSTODY'));
  const del = mv(a, 'DELIVERED', { date: '2026-11-25' }, ctx()).record;
  assert.equal(K.createCustody(inp({ tag: 'T-002' }), ctx({ existing: [del] })).ok, true);
});
test('moveCustody: shop moves, log grows, original untouched', () => {
  const a = mk();
  const snap = JSON.stringify(a);
  const r = mv(a, 'BENCH_1', { date: '2026-11-21', by: 'TECH2' }, ctx());
  assert.equal(r.ok, true);
  assert.equal(r.record.log.length, 2);
  assert.equal(r.record.log[1].from, 'TRAY_A');
  assert.equal(JSON.stringify(a), snap);
  assert.deepEqual(codes(mv(a, 'TRAY_A', { date: '2026-11-21' }, ctx())), ['SAME_PLACE']);
  assert.deepEqual(codes(mv(a, 'GARAGE', { date: '2026-11-21' }, ctx())), ['UNKNOWN_LOCATION']);
  assert.deepEqual(codes(mv(a, 'BENCH_1', { date: '2026-11-19' }, ctx())), ['DATE_BEFORE_LAST_MOVE']);
  assert.deepEqual(codes(mv(a, 'BENCH_1', { date: '2026-12-09' }, ctx())), ['FUTURE_DATE']);
  assert.deepEqual(codes(mv(null, 'BENCH_1', {}, ctx())), ['BAD_RECORD']);
});
test('moveCustody: company trip needs the dispatch id; no delivery from the company; delivery is final', () => {
  const a = mk();
  assert.deepEqual(codes(mv(a, 'WITH_COMPANY', { date: '2026-11-22' }, ctx())), ['DISPATCH_NEEDED']);
  const out = mv(a, 'WITH_COMPANY', { date: '2026-11-22', dispatchId: 'D1' }, ctx()).record;
  assert.equal(out.log[1].dispatchId, 'D1');
  assert.deepEqual(codes(mv(out, 'DELIVERED', { date: '2026-11-23' }, ctx())), ['DELIVER_FROM_COMPANY']);
  const back = mv(out, 'SAFE', { date: '2026-12-01' }, ctx()).record;
  const del = mv(back, 'DELIVERED', { date: '2026-12-02' }, ctx()).record;
  assert.deepEqual(codes(mv(del, 'SAFE', { date: '2026-12-03' }, ctx())), ['ALREADY_DELIVERED']);
});
test('dailyCheck: lists exactly the watches that should be on the premises', () => {
  const a = mk({ tag: 'T-1', jobNo: 'J1' }), b = mk({ tag: 'T-2', jobNo: 'J2', location: 'SAFE' }), c0 = mk({ tag: 'T-3', jobNo: 'J3' });
  const c = mv(c0, 'WITH_COMPANY', { date: '2026-11-22', dispatchId: 'D1' }, ctx()).record;
  const d0 = mk({ tag: 'T-4', jobNo: 'J4' });
  const d = mv(d0, 'DELIVERED', { date: '2026-11-22' }, ctx()).record;
  const r = K.dailyCheck([a, b, c, d], ['t-1', 'T-3', 'T-4', 'T-99'], { dispatches: [] });
  assert.equal(r.expectedCount, 2);
  assert.deepEqual(r.found, ['T-1']);
  assert.deepEqual(r.missing, [{ tag: 'T-2', jobNo: 'J2', lastPlace: 'SAFE', backFromCompany: false }]);
  const why = r.extra.map((x) => x.why).sort();
  assert.deepEqual(why, ['SHOULD_BE_DELIVERED', 'SHOULD_BE_WITH_COMPANY', 'UNKNOWN_TAG']);
  assert.equal(r.clean, false);
  assert.equal(K.dailyCheck([a], ['T-1']).clean, true);
  assert.equal(K.dailyCheck(null, null).expectedCount, 0);
});
test('reminderStage: 30, 60, 90 by default, custom steps, never allows disposal', () => {
  assert.equal(K.reminderStage('2026-11-05', '2026-12-04').stage, 0);
  const s30 = K.reminderStage('2026-11-05', '2026-12-05');
  assert.equal(s30.days, 30); assert.equal(s30.stage, 1); assert.equal(s30.nextAtDays, 60);
  assert.equal(K.reminderStage('2026-09-01', '2026-12-05').stage, 3);
  assert.equal(K.reminderStage('2026-09-01', '2026-12-05').nextAtDays, null);
  assert.equal(K.reminderStage('2026-11-25', '2026-12-05', [7, 10]).stage, 2);
  assert.equal(K.reminderStage('bad', '2026-12-05').days, null);
  assert.equal(K.reminderStage('2026-12-06', '2026-12-05').days, null);
  assert.equal(K.reminderStage('2020-01-01', '2026-12-05').disposalAllowed, false);
});
test('markReady and uncollected: only ready watches on the premises, longest first', () => {
  const a = ready(mk({ tag: 'T-1', jobNo: 'J1', date: '2026-08-01' }), '2026-09-01').record;
  const b = ready(mk({ tag: 'T-2', jobNo: 'J2', date: '2026-08-01' }), '2026-11-10').record;
  const c = mk({ tag: 'T-3', jobNo: 'J3' });
  const d = mv(ready(mk({ tag: 'T-4', jobNo: 'J4', date: '2026-08-01' }), '2026-09-01').record, 'DELIVERED', { date: '2026-12-01' }, ctx()).record;
  const u = K.uncollected([b, c, a, d], '2026-12-05');
  assert.deepEqual(u.map((x) => x.tag), ['T-1', 'T-2']);
  assert.equal(u[0].stage, 3);
  assert.equal(u[1].stage, 0);
  assert.equal(u.every((x) => x.disposalAllowed === false), true);
  assert.equal(ready(a, '2026-12-09').errors[0].code, 'FUTURE_DATE');
  assert.equal(ready(d, '2026-12-02').errors[0].code, 'ALREADY_DELIVERED');
});
test('no personal detail is carried', () => {
  const r = K.createCustody(inp({ customerName: 'Someone', phone: '9999999999' }), ctx());
  assert.equal(JSON.stringify(r).includes('Someone'), false);
  assert.equal(JSON.stringify(r).includes('9999999999'), false);
});

// ===== Audit fixes (A2-new-cores-audit.md, custody findings 3 (see custody-dispatch.test.mjs), 9 to 11, 13 to 16, 19, 22). =====
test('custody-9: today is required and no date may be after it', () => {
  assert.ok(codes(K.createCustody(inp({ date: '2030-01-01' }), ctx({ today: undefined }))).includes('NO_TODAY'));
  const a = mk();
  assert.ok(codes(K.moveCustody(a, 'BENCH_1', { date: '2026-11-21', by: 'FD1' }, { locations: places })).includes('NO_TODAY'));
  assert.ok(codes(K.markReady(a, { date: '2026-11-25', by: 'FD1' }, {})).includes('NO_TODAY'));
});
test('custody-10: the ready day is kept; a second one needs the owner and a reason and is logged; not before intake', () => {
  const a = mk({ date: '2026-08-01' });
  const r1 = ready(a, '2026-09-01').record;
  assert.ok(codes(ready(a, '2026-07-01')).includes('READY_BEFORE_INTAKE'));
  assert.ok(codes(ready(r1, '2026-12-04')).includes('ALREADY_READY'));
  assert.ok(codes(ready(r1, '2026-12-04', { ownerReset: true, role: 'Store Manager' })).includes('REASON_NEEDED'));
  const r2 = ready(r1, '2026-12-04', { ownerReset: true, role: 'Store Manager', reason: 'customer asked to wait' }).record;
  assert.equal(r2.readyDate, '2026-12-04');
  assert.equal(r2.log[r2.log.length - 1].previousReadyDate, '2026-09-01');
  assert.equal(r1.readyDate, '2026-09-01');
});
test('custody-11: a clock behind the ready date keeps the watch in the list, flagged', () => {
  const a = ready(mk({ date: '2026-08-01' }), '2026-12-01').record;
  const u = K.uncollected([a], '2026-11-30');
  assert.equal(u.length, 1);
  assert.equal(u[0].days, null);
  assert.equal(u[0].clockBehind, true);
});
test('custody-13: job numbers and tags are compared without regard to case', () => {
  const a = mk();
  assert.ok(codes(K.createCustody(inp({ tag: 'T-002', jobNo: 'j1' }), ctx({ existing: [a] }))).includes('JOB_ALREADY_IN_CUSTODY'));
});
test('custody-14: the owner can undo a delivery with a reason; it is logged', () => {
  const del = mv(mk(), 'DELIVERED', { date: '2026-11-25' }).record;
  const base = { date: '2026-11-26', by: 'OWN', to: 'SAFE', reason: 'delivered to the wrong person' };
  assert.ok(codes(K.reverseDelivery(del, Object.assign({}, base), ctx())).includes('ROLE_NOT_ALLOWED'));
  assert.ok(codes(K.reverseDelivery(del, Object.assign({}, base, { role: 'Store Manager', reason: 'x' }), ctx())).includes('REASON_NEEDED'));
  assert.ok(codes(K.reverseDelivery(mk(), Object.assign({}, base, { role: 'Store Manager' }), ctx())).includes('NOT_DELIVERED'));
  const back = K.reverseDelivery(del, Object.assign({}, base, { role: 'Store Manager' }), ctx());
  assert.equal(back.record.location, 'SAFE');
  assert.equal(back.record.log[back.record.log.length - 1].reversal, true);
  assert.equal(del.location, 'DELIVERED');
});
test('custody-15: every move and the first line name who did it', () => {
  assert.ok(codes(K.createCustody(inp({ by: '' }), ctx())).includes('BY_NEEDED'));
  assert.ok(codes(K.moveCustody(mk(), 'BENCH_1', { date: '2026-11-21' }, ctx())).includes('BY_NEEDED'));
  assert.ok(codes(K.moveCustody(mk(), 'BENCH_1', { date: '2026-11-21', by: 'x'.repeat(21) }, ctx())).includes('BAD_BY'));
});
test('custody-16: an open job with no custody record is listed by the daily check', () => {
  const a = mk({ tag: 'T-1', jobNo: 'J1' });
  const r = K.dailyCheck([a], ['T-1'], { openJobs: ['j1', 'J7'] });
  assert.deepEqual(r.noCustodyRecord, ['J7']);
  assert.equal(r.clean, false);
  assert.equal(K.dailyCheck([a], ['T-1'], { openJobs: ['J1'] }).clean, true);
});
test('custody-19: a tag or job starting with = + - @ is refused, not changed', () => {
  assert.ok(codes(K.createCustody(inp({ tag: '-T1' }), ctx())).includes('BAD_TAG'));
  assert.ok(codes(K.createCustody(inp({ jobNo: '=J1' }), ctx())).includes('BAD_JOB'));
});
test('custody-22: reminder steps must be whole, above zero and rising', () => {
  for (const bad of [[90, 30], [30, 30], [0, 10], [1.5], [], 'x']) {
    const s = K.reminderStage('2026-11-01', '2026-12-05', bad);
    assert.equal(s.ok, false, JSON.stringify(bad));
    assert.equal(s.error, 'BAD_STEPS');
  }
  assert.equal(K.reminderStage('2026-11-01', '2026-12-05', [10, 20]).stage, 2);
  const a = ready(mk({ date: '2026-08-01' }), '2026-11-01').record;
  assert.equal(K.uncollected([a], '2026-12-05', [90, 30])[0].error, 'BAD_STEPS');
});

test('custody-14 (owner decision given in chat, 2026-12-05): exactly Owner, Super Admin and Store Manager may undo a delivery; role and reason are in the log', () => {
  const del = mv(mk(), 'DELIVERED', { date: '2026-11-25' }).record;
  const base = { date: '2026-11-26', by: 'S1', to: 'SAFE', reason: 'delivered to the wrong person' };
  for (const role of ['Owner', 'Super Admin', 'Store Manager', 'store manager']) assert.equal(K.reverseDelivery(del, Object.assign({ role }, base), ctx()).ok, true, role);
  const r = K.reverseDelivery(del, Object.assign({ role: 'super admin' }, base), ctx()).record;
  const line = r.log[r.log.length - 1];
  assert.equal(line.role, 'Super Admin');
  assert.equal(line.reason, 'delivered to the wrong person');
  for (const role of ['Staff', 'Manager', '', undefined]) assert.ok(codes(K.reverseDelivery(del, Object.assign({ role }, base), ctx())).includes('ROLE_NOT_ALLOWED'), String(role));
  assert.deepEqual(K.rolesAllowedToCorrect, ['Owner', 'Super Admin', 'Store Manager']);
});

// ===== Round 3 (A3-reaudit.md new findings 6 and 8) =====
test('R3-6: the daily check refuses when a watch is with the company and no dispatch list was given', () => {
  const out = mv(mk(), 'WITH_COMPANY', { date: '2026-11-22', dispatchId: 'D1' }).record;
  const r = K.dailyCheck([out], []);
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'NO_DISPATCH_LIST');
  assert.equal(r.clean, false);
  assert.equal(K.dailyCheck([mk()], ['T-001']).ok, true);
  assert.equal(K.dailyCheck([out], [], { dispatches: [] }).ok, true);
});
test('R3-6: crossCheck lists an open dispatch for a job with no custody record', () => {
  const x = K.crossCheck([mk({ jobNo: 'J1' })], [{ id: 'D9', jobNo: 'j7', status: 'WITH_COMPANY' }, { id: 'D8', jobNo: 'J8', status: 'RETURNED' }]);
  assert.deepEqual(x.dispatchWithoutCustody, [{ dispatchId: 'D9', jobNo: 'j7' }]);
});
test('R3-8: changing a ready date needs one of the three roles, not just ownerReset', () => {
  const r1 = ready(mk({ date: '2026-08-01' }), '2026-09-01').record;
  const base = { ownerReset: true, reason: 'customer asked to wait' };
  assert.ok(codes(ready(r1, '2026-12-04', base)).includes('ROLE_NOT_ALLOWED'));
  assert.ok(codes(ready(r1, '2026-12-04', Object.assign({ role: 'Staff' }, base))).includes('ROLE_NOT_ALLOWED'));
  const ok = ready(r1, '2026-12-04', Object.assign({ role: 'store manager' }, base));
  assert.equal(ok.ok, true);
  assert.equal(ok.record.log[ok.record.log.length - 1].role, 'Store Manager');
});
