import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('./service-dispatch-core.js');
const ctx = (e) => Object.assign({ existing: [], today: '2026-12-05' }, e || {});
const inp = (e) => Object.assign({ id: 'D1', jobNo: 'J1', srnNo: 'SRN-1', courier: 'Test Courier', docketNo: 'DK1', dateSent: '2026-11-25', expectedReturn: '2026-12-02' }, e || {});
// receiveBack now needs today (ctx), so the old tests go through this helper.
const rb = (d, data, extra) => D.receiveBack(d, data, Object.assign({ today: '2026-12-05' }, extra || {}));
const codes = (r) => r.errors.map((e) => e.code);

test('createDispatch: a good record is WITH_COMPANY', () => {
  const r = D.createDispatch(inp(), ctx());
  assert.equal(r.ok, true);
  assert.equal(r.dispatch.status, 'WITH_COMPANY');
  assert.equal(r.dispatch.chargePaise, 0);
});
test('createDispatch: needed fields and dates', () => {
  assert.deepEqual(codes(D.createDispatch(inp({ srnNo: '' }), ctx())), ['BAD_SRN']);
  assert.ok(codes(D.createDispatch(inp({ dateSent: '2026-13-01' }), ctx())).includes('BAD_DATE'));
  assert.ok(codes(D.createDispatch(inp({ dateSent: '2026-12-06' }), ctx())).includes('FUTURE_DATE'));
  assert.ok(codes(D.createDispatch(inp({ expectedReturn: '2026-11-01' }), ctx())).includes('EXPECTED_BEFORE_SENT'));
  assert.ok(codes(D.createDispatch(inp({ expectedReturn: 'soon' }), ctx())).includes('BAD_EXPECTED'));
  assert.equal(D.createDispatch(inp({ expectedReturn: undefined }), ctx()).ok, true);
});
test('createDispatch: one watch out per job, no repeated id or SRN', () => {
  const d1 = D.createDispatch(inp(), ctx()).dispatch;
  assert.ok(codes(D.createDispatch(inp({ id: 'D2', srnNo: 'SRN-2' }), ctx({ existing: [d1] }))).includes('ALREADY_WITH_COMPANY'));
  assert.ok(codes(D.createDispatch(inp({ id: 'D1', jobNo: 'J9', srnNo: 'SRN-9' }), ctx({ existing: [d1] }))).includes('DUPLICATE_ID'));
  assert.ok(codes(D.createDispatch(inp({ id: 'D2', jobNo: 'J9', srnNo: 'srn-1' }), ctx({ existing: [d1] }))).includes('DUPLICATE_SRN'));
  const back = rb(d1, { dateReceived: '2026-12-01', condition: 'REPAIRED' }).dispatch;
  assert.equal(D.createDispatch(inp({ id: 'D2', srnNo: 'SRN-2' }), ctx({ existing: [back] })).ok, true);
});
test('receiveBack: date, condition, charge; once only; input unchanged', () => {
  const d1 = D.createDispatch(inp(), ctx()).dispatch;
  const snap = JSON.stringify(d1);
  assert.ok(codes(rb(d1, { dateReceived: '2026-11-20', condition: 'REPAIRED' })).includes('RECEIVED_BEFORE_SENT'));
  assert.ok(codes(rb(d1, { dateReceived: '2026-12-01', condition: 'FINE' })).includes('BAD_CONDITION'));
  assert.ok(codes(rb(d1, { dateReceived: '2026-12-01', condition: 'REPAIRED', chargePaise: -1 })).includes('BAD_CHARGE'));
  assert.ok(codes(rb(d1, { dateReceived: '2026-12-01', condition: 'REPAIRED', chargePaise: 1.5 })).includes('BAD_CHARGE'));
  const ok = rb(d1, { dateReceived: '2026-12-01', condition: 'REPAIRED', chargePaise: 25000 });
  assert.equal(ok.dispatch.status, 'RETURNED');
  assert.equal(ok.dispatch.chargePaise, 25000);
  assert.equal(JSON.stringify(d1), snap);
  assert.deepEqual(codes(rb(ok.dispatch, { dateReceived: '2026-12-02', condition: 'REPAIRED' })), ['ALREADY_RETURNED']);
  assert.deepEqual(codes(rb(null, {})), ['BAD_DISPATCH']);
});
test('withCompany: days out, overdue, oldest first', () => {
  const a = D.createDispatch(inp({ id: 'A', jobNo: 'JA', srnNo: 'SA', dateSent: '2026-11-01', expectedReturn: '2026-11-10' }), ctx()).dispatch;
  const b = D.createDispatch(inp({ id: 'B', jobNo: 'JB', srnNo: 'SB', dateSent: '2026-12-01', expectedReturn: '2026-12-10' }), ctx()).dispatch;
  const c = D.createDispatch(inp({ id: 'C', jobNo: 'JC', srnNo: 'SC', dateSent: '2026-11-20', expectedReturn: null }), ctx()).dispatch;
  const done = rb(D.createDispatch(inp({ id: 'E', jobNo: 'JE', srnNo: 'SE' }), ctx()).dispatch, { dateReceived: '2026-12-01', condition: 'REPAIRED' }).dispatch;
  const board = D.withCompany([b, a, c, done], '2026-12-05');
  assert.deepEqual(board.map((x) => x.id), ['A', 'C', 'B']);
  assert.equal(board[0].daysOut, 34);
  assert.equal(board[0].overdue, true);
  assert.equal(board[0].daysOverdue, 25);
  assert.equal(board[1].overdue, false);
  assert.equal(board[1].daysOverdue, null);
  assert.equal(board[2].overdue, false);
});
test('summarize: counts, charges, turnaround', () => {
  const a = D.createDispatch(inp({ id: 'A', jobNo: 'JA', srnNo: 'SA', dateSent: '2026-11-01', expectedReturn: '2026-11-10' }), ctx()).dispatch;
  const r1 = rb(D.createDispatch(inp({ id: 'R1', jobNo: 'J1', srnNo: 'S1', dateSent: '2026-11-01' }), ctx()).dispatch, { dateReceived: '2026-11-11', condition: 'REPAIRED', chargePaise: 1000 }).dispatch;
  const r2 = rb(D.createDispatch(inp({ id: 'R2', jobNo: 'J2', srnNo: 'S2', dateSent: '2026-11-05' }), ctx()).dispatch, { dateReceived: '2026-11-25', condition: 'REPLACED', chargePaise: 2000 }).dispatch;
  const s = D.summarize([a, r1, r2], '2026-12-05');
  assert.equal(s.withCompany, 1);
  assert.equal(s.overdue, 1);
  assert.equal(s.oldestDaysOut, 34);
  assert.equal(s.returned, 2);
  assert.equal(s.chargesPaise, 3000);
  assert.deepEqual(s.turnaroundDays, { count: 2, total: 30, max: 20 });
});
test('no personal detail is carried', () => {
  const r = D.createDispatch(inp({ customerName: 'Someone', address: 'Some Road' }), ctx());
  assert.equal(JSON.stringify(r).includes('Someone'), false);
  assert.equal(JSON.stringify(r).includes('Some Road'), false);
});

// ===== Audit fixes (A2-new-cores-audit.md, dispatch findings 9, 13, 14, 17, 19). Each failed on the old code. =====
const out1 = () => D.createDispatch(inp(), ctx()).dispatch;

test('dispatch-9: today is required and no date may be after it', () => {
  assert.ok(codes(D.createDispatch(inp({ dateSent: '2030-01-01' }), ctx({ today: undefined }))).includes('NO_TODAY'));
  assert.ok(codes(D.receiveBack(out1(), { dateReceived: '2026-12-01', condition: 'REPAIRED' }, {})).includes('NO_TODAY'));
  assert.ok(codes(rb(out1(), { dateReceived: '2031-01-01', condition: 'REPAIRED' })).includes('FUTURE_DATE'));
});
test('dispatch-13: job numbers, ids and SRN are compared without regard to case', () => {
  const d1 = out1();
  assert.ok(codes(D.createDispatch(inp({ id: 'D2', jobNo: 'j1', srnNo: 'S2' }), ctx({ existing: [d1] }))).includes('ALREADY_WITH_COMPANY'));
  assert.ok(codes(D.createDispatch(inp({ id: 'd1', jobNo: 'J9', srnNo: 'S9' }), ctx({ existing: [d1] }))).includes('DUPLICATE_ID'));
});
test('dispatch-14: the owner can cancel a mistaken dispatch with a reason, nobody else', () => {
  const d1 = out1();
  const cx = { today: '2026-12-05' };
  assert.ok(codes(D.cancelDispatch(d1, { date: '2026-11-26', by: 'S1', reason: 'sent by mistake' }, cx)).includes('ROLE_NOT_ALLOWED'));
  assert.ok(codes(D.cancelDispatch(d1, { date: '2026-11-26', by: 'S1', reason: 'x', role: 'Store Manager' }, cx)).includes('REASON_NEEDED'));
  assert.ok(codes(D.cancelDispatch(d1, { date: '2026-11-20', by: 'S1', reason: 'sent by mistake', role: 'Store Manager' }, cx)).includes('DATE_BEFORE_SENT'));
  assert.ok(codes(D.cancelDispatch(d1, { date: '2026-11-26', by: 'S1', reason: 'sent by mistake', role: 'Store Manager' }, {})).includes('NO_TODAY'));
  const c = D.cancelDispatch(d1, { date: '2026-11-26', by: 'S1', reason: 'sent by mistake', role: 'Store Manager' }, cx);
  assert.equal(c.dispatch.status, 'CANCELLED');
  assert.equal(d1.status, 'WITH_COMPANY');
  assert.deepEqual(D.withCompany([c.dispatch], '2026-12-05'), []);
  assert.equal(D.createDispatch(inp({ id: 'D2', srnNo: 'S2' }), ctx({ existing: [c.dispatch] })).ok, true);
  assert.deepEqual(codes(rb(c.dispatch, { dateReceived: '2026-12-01', condition: 'REPAIRED' })), ['ALREADY_CANCELLED']);
  assert.deepEqual(codes(D.cancelDispatch(c.dispatch, { date: '2026-11-27', by: 'S1', reason: 'again again', role: 'Store Manager' }, cx)), ['NOT_WITH_COMPANY']);
  assert.equal(D.summarize([c.dispatch], '2026-12-05').cancelled, 1);
});
test('dispatch-17: a charge that is not a whole number is skipped and counted', () => {
  const back = rb(out1(), { dateReceived: '2026-12-01', condition: 'REPAIRED', chargePaise: 1000 }).dispatch;
  const s = D.summarize([back, Object.assign({}, back, { chargePaise: '5000' })], '2026-12-05');
  assert.equal(s.badRecords, 1);
  assert.equal(s.chargesPaise, 1000);
});
test('dispatch-19: a reference starting with = + - @ is refused, not changed', () => {
  assert.ok(codes(D.createDispatch(inp({ srnNo: '-SRN1' }), ctx())).includes('BAD_SRN'));
  assert.ok(codes(D.createDispatch(inp({ jobNo: '=J1' }), ctx())).includes('BAD_JOB'));
  assert.ok(codes(D.createDispatch(inp({ docketNo: '@D' }), ctx())).includes('BAD_DOCKET'));
});

test('dispatch-14 (owner decision given in chat, 2026-12-05): exactly Owner, Super Admin and Store Manager may cancel; role and reason are kept', () => {
  const cx = { today: '2026-12-05' }, base = { date: '2026-11-26', reason: 'sent by mistake', by: 'S1' };
  for (const role of ['Owner', 'Super Admin', 'Store Manager', 'store_manager', ' SUPER  ADMIN ']) {
    const r = D.cancelDispatch(out1(), Object.assign({ role }, base), cx);
    assert.equal(r.ok, true, role);
  }
  const kept = D.cancelDispatch(out1(), Object.assign({ role: 'owner' }, base), cx).dispatch;
  assert.equal(kept.cancelRole, 'Owner');
  assert.equal(kept.cancelReason, 'sent by mistake');
  for (const role of ['Staff', 'Manager', 'Admin', '', undefined, 'Owner of nothing']) assert.ok(codes(D.cancelDispatch(out1(), Object.assign({ role }, base), cx)).includes('ROLE_NOT_ALLOWED'), String(role));
  assert.ok(codes(D.cancelDispatch(out1(), Object.assign({ owner: true }, base), cx)).includes('ROLE_NOT_ALLOWED'));
  assert.deepEqual(D.rolesAllowedToCorrect, ['Owner', 'Super Admin', 'Store Manager']);
});

// ===== Round 3 (A3-reaudit.md new finding 8) =====
test('R3-8: cancelling a dispatch needs the staff code, and the record keeps it', () => {
  const cx = { today: '2026-12-05' }, base = { date: '2026-11-26', reason: 'sent by mistake', role: 'Owner' };
  assert.ok(codes(D.cancelDispatch(out1(), base, cx)).includes('BY_NEEDED'));
  assert.ok(codes(D.cancelDispatch(out1(), Object.assign({ by: 'x'.repeat(21) }, base), cx)).includes('BAD_BY'));
  const ok = D.cancelDispatch(out1(), Object.assign({ by: 'S1' }, base), cx);
  assert.equal(ok.dispatch.cancelBy, 'S1');
});
