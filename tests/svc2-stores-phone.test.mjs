// Service wave 3, small fix for owner item 19: Stores notes refuse a phone number with the SAME rule and the SAME message as the Billing notes.
// Owner decision given in chat, 2026-12-05. One rule: the Stores layer asks the billing port (`textCheck`), which runs Billing's own check.
// Real store, FIFO, masters, Stores core and Billing core (tests/lib/svc2-core-kit.mjs). Invented data only (the phone-like numbers below are made up).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { realEnv, ref, OWNER, MANAGER } from './lib/svc2-core-kit.mjs';
import { Store, Fifo, Masters, Docs, makeClock, makeAdapter, partInput, expectFail, expectOk } from './lib/svc1-docs-env.mjs';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const WWW = path.resolve(here, '..', 'www');
const BILLING_MSG = 'A phone number must not be typed here. Customer details stay on the job.';
const PHONE = 'call me on 98765 43210 please';

const snap = (e) => JSON.stringify(Array.from(e.adapter.data.entries()).sort((a, b) => (a[0] < b[0] ? -1 : 1)));

test('S3-1 the billing port answers Billing\'s own refusal (same code, same message) and never throws', () => {
  const e = realEnv();
  // the same text is refused by Billing notes with this exact message
  e.cases.add('J-1');
  const bill = e.core.saveEstimate({ jobId: 'J-1', note: PHONE, lines: [{ kind: 'PART', code: 'P1', qty: 1 }] }, e.ctx({ clientRef: ref('b') }));
  assert.equal(bill.ok, false);
  assert.equal(bill.code, 'TEXT_HAS_PHONE');
  assert.equal(bill.message, BILLING_MSG);
});

test('S3-2 a Stores job issue with a phone number in the note is refused with the Billing message and writes nothing', () => {
  const e = realEnv();
  e.cases.add('J-1');
  const before = snap(e);
  const r = e.stores.issueToJob({ jobId: 'J-1', lines: [{ partCode: 'P1', qty: 1 }], note: PHONE }, { session: MANAGER, clientRef: ref('i1') });
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal(r.message, BILLING_MSG);
  assert.equal(r.code, 'INPUT_INVALID');
  assert.equal(r.detail.code, 'TEXT_HAS_PHONE');
  assert.equal(r.detail.field, 'note');
  assert.equal(snap(e), before, 'storage is untouched');
});

test('S3-3 counter sale and stock adjustment notes refuse a phone number; the same notes without one are accepted', () => {
  const e = realEnv();
  const before = snap(e);
  const sale = e.stores.counterSale({ payMode: 'CASH', lines: [{ partCode: 'P2', qty: 1, unitPricePaise: 5900 }], note: 'sold, 09876543210' }, { session: MANAGER, clientRef: ref('c1') });
  assert.equal(sale.ok, false, JSON.stringify(sale));
  assert.equal(sale.message, BILLING_MSG);
  assert.equal(sale.detail.code, 'TEXT_HAS_PHONE');
  const adj = e.stores.proposeAdjustment({ reason: 'COUNT', lines: [{ partCode: 'P2', deltaQty: -1 }], note: 'recount, +91 98765 43210 told me' }, { session: MANAGER, clientRef: ref('a1') });
  assert.equal(adj.ok, false, JSON.stringify(adj));
  assert.equal(adj.message, BILLING_MSG);
  assert.equal(adj.detail.code, 'TEXT_HAS_PHONE');
  assert.equal(snap(e), before, 'storage is untouched by both refusals');
  const ok = e.stores.counterSale({ payMode: 'CASH', lines: [{ partCode: 'P2', qty: 1, unitPricePaise: 5900 }], note: 'sold over the counter, bill 4521' }, { session: MANAGER, clientRef: ref('c2') });
  assert.equal(ok.ok, true, JSON.stringify(ok));
});

test('S3-4 old part register notes refuse a phone number', () => {
  const e = realEnv();
  const before = snap(e);
  const r = e.stores.registerOldPart({ partCode: 'P1', qty: 1, state: 'WITH_SHOP', note: 'customer 9876543210 took it' }, { session: MANAGER, clientRef: ref('o1') });
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal(r.message, BILLING_MSG);
  assert.equal(r.detail.code, 'TEXT_HAS_PHONE');
  assert.equal(snap(e), before);
});

function bareKit(port) {
  const clock = makeClock('2026-12-05T05:00:00.000Z');
  const created = Store.createStore(makeAdapter(), { now: clock.now });
  assert.equal(created.ok, true);
  const cases = { get: (id) => (id === 'J-1' ? { id, status: 'open', invoiceNo: '', paymentStatus: 'pending', stub: false } : null) };
  const deps = { store: created.store, fifo: Fifo, masters: Masters, now: clock.now, cases };
  if (port !== undefined) deps.billingPort = port;
  const docs = Docs.create(deps);
  assert.equal(docs.ok, true, JSON.stringify(docs));
  const mk = Masters.createRow(created.store, { session: MANAGER, now: clock.now, clientRef: 'bk-m' }, 'part', partInput('P-1'));
  assert.equal(mk.ok, true, JSON.stringify(mk));
  docs.open();
  clock.advance(1000);
  expectOk(docs.receiveGoods({ supplierInvoiceNo: 'S-1', supplierInvoiceDate: '2026-12-01', lines: [{ partCode: 'P-1', qtyInvoiced: 5, qtyReceived: 5, unitCostPaise: 1000 }] }, { session: MANAGER, stepUp: undefined, clientRef: 'bk-g' }));
  return docs;
}
const issueWith = (docs, note, n) => docs.issueToJob({ jobId: 'J-1', lines: [{ partCode: 'P-1', qty: 1 }], note }, { session: MANAGER, stepUp: undefined, clientRef: 'bk-i' + n });
const okPort = { creditReturn: () => ({ ok: true }), saleReversible: () => ({ ok: true }) };

test('S3-5 Billing absent: no port, or a port with no textCheck, or a throwing textCheck: the note is accepted, nothing crashes', () => {
  expectOk(issueWith(bareKit(undefined), PHONE, 1));
  expectOk(issueWith(bareKit(okPort), PHONE, 2));
  expectOk(issueWith(bareKit({ ...okPort, textCheck: () => { throw new Error('boom'); } }), PHONE, 3));
  expectOk(issueWith(bareKit({ ...okPort, textCheck: () => null }), PHONE, 4));
});

test('S3-6 a port that refuses decides the answer; a port that says ok lets the note through', () => {
  const refusal = { ok: false, code: 'TEXT_HAS_PHONE', message: 'No phone numbers here.' };
  const r = expectFail(issueWith(bareKit({ ...okPort, textCheck: () => refusal }), 'hello', 5), 'INPUT_INVALID');
  assert.equal(r.message, 'No phone numbers here.');
  expectOk(issueWith(bareKit({ ...okPort, textCheck: () => ({ ok: true }) }), 'hello', 6));
});

test('S3-7 one rule: the Stores files hold no phone-number check of their own, and Billing keeps its single check', () => {
  const stores = ['core', 'docs', 'ui', 'store', 'masters', 'fifo'].map((n) => fs.readFileSync(path.join(WWW, 'service-stores-' + n + '.js'), 'utf8')).join('\n');
  assert.equal(/\\d\[\\d -\]|hasPhone|sbxHasPhone|\[6-9\]/.test(stores), false, 'no second phone rule in Stores');
  const billing = fs.readFileSync(path.join(WWW, 'service-billing-core.js'), 'utf8');
  assert.equal((billing.match(/function sbxHasPhone/g) || []).length, 1);
  assert.match(billing, /textCheck: function \(text\)/);
});
