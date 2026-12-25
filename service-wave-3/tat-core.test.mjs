import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = require('./service-tat-core.js');
const targets = { QUICK: 1, MINOR: 7, MAJOR: 30 };
const codes = (r) => r.errors.map((e) => e.code);

test('dueDate: adds calendar days, across month and year ends and leap day', () => {
  assert.equal(T.dueDate('2026-12-05', 'MINOR', targets).dueDate, '2026-12-12');
  assert.equal(T.dueDate('2026-12-30', 'MAJOR', targets).dueDate, '2027-01-29');
  assert.equal(T.dueDate('2028-02-28', 'MINOR', targets).dueDate, '2028-03-06');
  assert.equal(T.dueDate('2026-12-05', 'QUICK', { QUICK: 0 }).dueDate, '2026-12-05');
});
test('dueDate: nothing is built in; bad input is refused', () => {
  assert.deepEqual(codes(T.dueDate('2026-12-05', 'MINOR', null)), ['NO_TARGETS']);
  assert.deepEqual(codes(T.dueDate('2026-12-05', 'MINOR', {})), ['NO_TARGETS']);
  assert.deepEqual(codes(T.dueDate('2026-12-05', 'MINOR', { MINOR: -1 })), ['BAD_TARGET']);
  assert.deepEqual(codes(T.dueDate('2026-12-05', 'MINOR', { MINOR: 2.5 })), ['BAD_TARGET']);
  assert.deepEqual(codes(T.dueDate('2026-12-05', 'MINOR', { MINOR: 400 })), ['BAD_TARGET']);
  assert.deepEqual(codes(T.dueDate('2026-12-05', 'OTHER', targets)), ['UNKNOWN_JOB_TYPE']);
  assert.deepEqual(codes(T.dueDate('2026-02-31', 'MINOR', targets)), ['BAD_DATE']);
  assert.deepEqual(codes(T.dueDate('2026-12-05', 'toString', targets)), ['UNKNOWN_JOB_TYPE']);
});
test('judge: open job on time, due today, overdue', () => {
  const j = (rec) => ({ jobNo: 'J1', jobType: 'MINOR', receivedDate: rec });
  assert.equal(T.judge(j('2026-12-01'), targets, '2026-12-05').overdue, false);
  const due = T.judge(j('2026-11-28'), targets, '2026-12-05');
  assert.equal(due.dueToday, true); assert.equal(due.overdue, false);
  const late = T.judge(j('2026-11-20'), targets, '2026-12-05');
  assert.equal(late.overdue, true); assert.equal(late.daysLate, 8); assert.equal(late.tatDays, 15);
});
test('judge: delivered job is judged on the delivery day, not today', () => {
  const r = T.judge({ jobNo: 'J2', jobType: 'MINOR', receivedDate: '2026-11-01', deliveredDate: '2026-11-07' }, targets, '2026-12-05');
  assert.equal(r.delivered, true); assert.equal(r.overdue, false); assert.equal(r.tatDays, 6);
  const l = T.judge({ jobNo: 'J2', jobType: 'MINOR', receivedDate: '2026-11-01', deliveredDate: '2026-11-12' }, targets, '2026-12-05');
  assert.equal(l.overdue, true); assert.equal(l.daysLate, 4);
  assert.deepEqual(codes(T.judge({ jobNo: 'J', jobType: 'MINOR', receivedDate: '2026-11-10', deliveredDate: '2026-11-09' }, targets, '2026-12-05')), ['DELIVERED_BEFORE_RECEIVED']);
  assert.deepEqual(codes(T.judge({ jobNo: 'J', jobType: 'MINOR', receivedDate: '2026-11-10', deliveredDate: 'x' }, targets, '2026-12-05')), ['BAD_DELIVERED']);
  assert.deepEqual(codes(T.judge({ jobNo: 'J', jobType: 'MINOR', receivedDate: '2026-11-10' }, targets, null)), ['NO_TODAY']);
});
test('report: per type counts, average, open overdue sorted, problems listed without detail', () => {
  const jobs = [
    { jobNo: 'A', jobType: 'MINOR', receivedDate: '2026-11-01', deliveredDate: '2026-11-05' },
    { jobNo: 'B', jobType: 'MINOR', receivedDate: '2026-11-01', deliveredDate: '2026-11-13' },
    { jobNo: 'C', jobType: 'MINOR', receivedDate: '2026-11-10' },
    { jobNo: 'D', jobType: 'MAJOR', receivedDate: '2026-12-01' },
    { jobNo: 'E', jobType: 'QUICK', receivedDate: '2026-12-01' },
    { jobNo: 'F', jobType: 'ODD', receivedDate: '2026-12-01' },
    null
  ];
  const r = T.report(jobs, targets, '2026-12-05');
  assert.deepEqual(r.byType.MINOR, { open: 1, openOverdue: 1, delivered: 2, onTime: 1, late: 1, tatTotal: 16, tatMax: 12, avgTatTenths: 80 });
  assert.equal(r.byType.MAJOR.openOverdue, 0);
  assert.deepEqual(r.openOverdue.map((x) => x.jobNo), ['C', 'E']);
  assert.equal(r.openOverdue[0].daysLate, 18);
  assert.deepEqual(r.problems, [{ jobNo: 'F', code: 'UNKNOWN_JOB_TYPE' }, { jobNo: null, code: 'BAD_DATE' }]);
});
test('findComebacks: same watch within the window, linked to the latest earlier delivery', () => {
  const jobs = [
    { jobNo: 'J1', watchKey: 'SN-1', receivedDate: '2026-09-01', deliveredDate: '2026-09-05' },
    { jobNo: 'J2', watchKey: 'sn-1', receivedDate: '2026-10-01', deliveredDate: '2026-10-04' },
    { jobNo: 'J3', watchKey: 'SN-1', receivedDate: '2026-10-20' },
    { jobNo: 'J4', watchKey: 'SN-2', receivedDate: '2026-10-21' },
    { jobNo: 'J5', watchKey: '', receivedDate: '2026-10-21' }
  ];
  const r = T.findComebacks(jobs, 30);
  assert.equal(r.ok, true);
  assert.deepEqual(r.links, [{ jobNo: 'J2', previousJobNo: 'J1', daysAfterDelivery: 26 }, { jobNo: 'J3', previousJobNo: 'J2', daysAfterDelivery: 16 }]);
  assert.equal(r.skipped, 1);
  assert.deepEqual(T.findComebacks(jobs, 20).links.map((x) => x.jobNo), ['J3']);
});
test('findComebacks: window must be given; a job still open or received before delivery is never a source', () => {
  assert.deepEqual(codes(T.findComebacks([], 0)), ['BAD_WINDOW']);
  assert.deepEqual(codes(T.findComebacks([], undefined)), ['BAD_WINDOW']);
  const jobs = [{ jobNo: 'A', watchKey: 'X', receivedDate: '2026-10-01' }, { jobNo: 'B', watchKey: 'X', receivedDate: '2026-10-05' }];
  assert.deepEqual(T.findComebacks(jobs, 30).links, []);
  const same = [{ jobNo: 'A', watchKey: 'X', receivedDate: '2026-10-01', deliveredDate: '2026-10-10' }, { jobNo: 'B', watchKey: 'X', receivedDate: '2026-10-05', deliveredDate: '2026-10-12' }];
  assert.deepEqual(T.findComebacks(same, 30).links, []);
});
test('no personal detail is carried', () => {
  const r = T.report([{ jobNo: 'A', jobType: 'MINOR', receivedDate: '2026-11-01', customerName: 'Someone', phone: '9999999999' }], targets, '2026-12-05');
  assert.equal(JSON.stringify(r).includes('Someone'), false);
  assert.equal(JSON.stringify(r).includes('9999999999'), false);
});

// ===== Audit fixes (A2-new-cores-audit.md, TAT findings 11, 20, 21). Each failed on the old code. =====
test('tat-11: a clock behind the received date is refused, not a negative turnaround', () => {
  const r = T.judge({ jobNo: 'J1', jobType: 'MINOR', receivedDate: '2026-12-05' }, targets, '2026-12-01');
  assert.deepEqual(codes(r), ['CLOCK_BEHIND']);
  const rep = T.report([{ jobNo: 'J1', jobType: 'MINOR', receivedDate: '2026-12-05' }], targets, '2026-12-01');
  assert.deepEqual(rep.problems, [{ jobNo: 'J1', code: 'CLOCK_BEHIND' }]);
  assert.equal(T.judge({ jobNo: 'J1', jobType: 'MINOR', receivedDate: '2026-11-01', deliveredDate: '2026-11-03' }, targets, '2026-11-01').ok, true);
});
test('tat-20: a job type named like a built-in word is counted, not lost', () => {
  const r = T.report([{ jobNo: 'A', jobType: 'constructor', receivedDate: '2026-12-01' }, { jobNo: 'B', jobType: '__proto__', receivedDate: '2026-12-01' }], { constructor: 3, __proto__x: 1 }, '2026-12-05');
  assert.equal(r.byType.constructor.open, 1);
  assert.equal(r.openOverdue.length, 1);
  assert.deepEqual(r.problems, [{ jobNo: 'B', code: 'UNKNOWN_JOB_TYPE' }]);
});
test('tat-21: placeholder watch keys never link different watches; the search groups by key', () => {
  const mkj = (jobNo, key, rec, del) => ({ jobNo, watchKey: key, receivedDate: rec, deliveredDate: del });
  const jobs = [mkj('A', 'NA', '2026-09-01', '2026-09-05'), mkj('B', 'N A', '2026-10-01'), mkj('C', '0000', '2026-09-01', '2026-09-05'), mkj('D', '0000', '2026-10-01'), mkj('E', 'N/A', '2026-09-01', '2026-09-05'), mkj('F', 'N/A', '2026-10-01')];
  const r = T.findComebacks(jobs, 60);
  assert.deepEqual(r.links, []);
  assert.equal(r.skipped, 6);
  const good = T.findComebacks([mkj('A', 'SN-100', '2026-09-01', '2026-09-05'), mkj('B', 'sn-100', '2026-10-01')], 60);
  assert.equal(good.links.length, 1);
  const t0 = Date.now(), many = [];
  for (let i = 0; i < 20000; i++) many.push(mkj('J' + i, 'SN-' + i, '2026-09-01', '2026-09-05'));
  assert.equal(T.findComebacks(many, 30).links.length, 0);
  assert.ok(Date.now() - t0 < 1000);
});

// ===== Round 3 (A3-reaudit.md new finding 7) =====
test('R3-7: repeated-character keys and filler words never link different watches', () => {
  const mkj = (jobNo, key, rec, del) => ({ jobNo, watchKey: key, receivedDate: rec, deliveredDate: del });
  const keys = ['XXXX', 'zzzzzz', 'NONE', 'unknown', 'No Serial', 'NOT AVAILABLE', '1111'];
  for (const k of keys) {
    const r = T.findComebacks([mkj('A', k, '2026-09-01', '2026-09-05'), mkj('B', k, '2026-10-01')], 60);
    assert.deepEqual(r.links, [], k);
    assert.equal(r.skipped, 2, k);
  }
  assert.equal(T.findComebacks([mkj('A', 'CS-1234', '2026-09-01', '2026-09-05'), mkj('B', 'cs-1234', '2026-10-01')], 60).links.length, 1);
});
