// Finding 3 (A2-new-cores-audit.md): custody and dispatch must agree. These tests run both cores together.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const K = require('./service-custody-core.js');
const D = require('./service-dispatch-core.js');
const places = ['TRAY_A', 'SAFE'];
const TODAY = '2026-12-05';
const kctx = (extra) => Object.assign({ locations: places, existing: [], today: TODAY }, extra || {});
const codes = (r) => r.errors.map((e) => e.code);
const watch = () => K.createCustody({ tag: 'T-1', jobNo: 'J1', location: 'TRAY_A', date: '2026-11-20', by: 'FD1' }, kctx()).record;
const sent = () => D.createDispatch({ id: 'D1', jobNo: 'J1', srnNo: 'SRN-1', dateSent: '2026-11-22', expectedReturn: '2026-12-01' }, { existing: [], today: TODAY }).dispatch;
const goOut = (w, ds) => K.moveCustody(w, 'WITH_COMPANY', { date: '2026-11-22', by: 'FD1', dispatchId: 'D1' }, kctx({ dispatches: ds }));

test('K01: a watch can only go to the company against an open dispatch of the same job', () => {
  assert.ok(codes(goOut(watch(), [])).includes('DISPATCH_NOT_OPEN'));
  assert.ok(codes(K.moveCustody(watch(), 'WITH_COMPANY', { date: '2026-11-22', by: 'FD1', dispatchId: 'NO-SUCH' }, kctx({ dispatches: [sent()] }))).includes('DISPATCH_NOT_OPEN'));
  assert.ok(codes(K.moveCustody(watch(), 'WITH_COMPANY', { date: '2026-11-22', by: 'FD1', dispatchId: 'D1' }, kctx())).includes('NO_DISPATCH_LIST'));
  const other = Object.assign({}, sent(), { jobNo: 'J2' });
  assert.ok(codes(goOut(watch(), [other])).includes('DISPATCH_NOT_OPEN'));
  assert.equal(goOut(watch(), [sent()]).ok, true);
});
test('K02: a watch can not come back to the shop while its dispatch is still out', () => {
  const d = sent(), out = goOut(watch(), [d]).record;
  assert.ok(codes(K.moveCustody(out, 'SAFE', { date: '2026-12-02', by: 'FD1' }, kctx({ dispatches: [d] }))).includes('DISPATCH_STILL_OUT'));
  assert.ok(codes(K.moveCustody(out, 'SAFE', { date: '2026-12-02', by: 'FD1' }, kctx())).includes('NO_DISPATCH_LIST'));
  const back = D.receiveBack(d, { dateReceived: '2026-12-02', condition: 'REPAIRED' }, { today: TODAY }).dispatch;
  assert.equal(K.moveCustody(out, 'SAFE', { date: '2026-12-02', by: 'FD1' }, kctx({ dispatches: [back] })).ok, true);
});
test('K03: a returned dispatch with custody still "with company" is expected on the premises and cross-checked', () => {
  const d = sent(), out = goOut(watch(), [d]).record;
  const back = D.receiveBack(d, { dateReceived: '2026-12-02', condition: 'REPAIRED' }, { today: TODAY }).dispatch;
  const plain = K.dailyCheck([out], []);
  assert.equal(plain.ok, false);
  assert.equal(plain.errors[0].code, 'NO_DISPATCH_LIST');
  assert.equal(plain.clean, false);
  const r = K.dailyCheck([out], [], { dispatches: [back] });
  assert.equal(r.expectedCount, 1);
  assert.equal(r.missing[0].backFromCompany, true);
  assert.equal(r.clean, false);
  assert.equal(K.dailyCheck([out], ['T-1'], { dispatches: [back] }).clean, true);
  const x = K.crossCheck([out], [back]);
  assert.deepEqual(x.backButStillWithCompany, [{ tag: 'T-1', jobNo: 'J1', dispatchStatus: 'RETURNED' }]);
});
test('crossCheck: out with no dispatch, and a dispatch still out while the watch sits in the shop', () => {
  const d = sent(), out = goOut(watch(), [d]).record;
  assert.deepEqual(K.crossCheck([out], []).outButNoOpenDispatch, [{ tag: 'T-1', jobNo: 'J1' }]);
  assert.deepEqual(K.crossCheck([watch()], [d]).openDispatchButInShop, [{ tag: 'T-1', jobNo: 'J1' }]);
  assert.deepEqual(K.crossCheck([out], [d]), { outButNoOpenDispatch: [], backButStillWithCompany: [], openDispatchButInShop: [], dispatchWithoutCustody: [] });
});
test('a cancelled dispatch lets the watch come back', () => {
  const d = sent(), out = goOut(watch(), [d]).record;
  const c = D.cancelDispatch(d, { date: '2026-11-23', by: 'S1', reason: 'sent by mistake', role: 'Store Manager' }, { today: TODAY }).dispatch;
  assert.equal(K.moveCustody(out, 'SAFE', { date: '2026-11-23', by: 'OWN' }, kctx({ dispatches: [c] })).ok, true);
});
