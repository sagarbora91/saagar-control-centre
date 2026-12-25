import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

/* A choice in a drop-down must be stored as its fixed English value, also when app-i18n.js has translated the word on screen.
   An option without a value is read as the translated word: in QMS a "Purchase" chosen in Hindi was then no purchase at all.
   LANGUAGE_WWW may point at another copy of www (used to prove that the tests fail on the code before the fix). */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WWW = process.env.LANGUAGE_WWW || path.join(root, 'www');
const read = (f) => fs.readFileSync(path.join(WWW, f), 'utf8');
const unesc = (s) => s.replace(/&amp;/g, '&');

const I18n = (() => {
  const w = { localStorage: { getItem: () => null, setItem() {} }, addEventListener() {}, setTimeout() {}, clearTimeout() {}, document: { readyState: 'loading', addEventListener() {}, querySelectorAll: () => [], documentElement: {} } };
  w.window = w; vm.runInContext(read('app-i18n.js'), vm.createContext(w)); return w.SaagarI18n;
})();

/* every option tag in the source, also inside template strings: attributes and text as written */
function options(source) {
  const out = [];
  for (const m of source.matchAll(/<option(?=[\s>$])/g)) {
    const line = source.slice(source.lastIndexOf('\n', m.index) + 1, m.index);
    if (/^\s*\/\//.test(line)) continue;   // a comment that mentions the tag
    let i = m.index + 7, depth = 0;
    for (; i < source.length; i++) {
      if (source.startsWith('${', i)) { depth++; i++; } else if (depth && source[i] === '{') depth++; else if (depth && source[i] === '}') depth--; else if (!depth && source[i] === '>') break;
    }
    const attrs = source.slice(m.index + 7, i), end = source.indexOf('</option>', i), value = /\svalue\s*=\s*"([^"]*)"/.exec(attrs);
    out.push({ at: m.index, line: source.slice(0, m.index).split('\n').length, value: value ? value[1] : null, hasValue: /\svalue\s*=/.test(attrs), text: unesc(source.slice(i + 1, end)) });
  }
  return out;
}
/* app-i18n.js leaves the rows of a table alone */
const inTableBody = (s, at) => s.lastIndexOf('<tbody', at) > s.lastIndexOf('</tbody>', at);
/* the Service page may only grow (its insert-only guards), so its two follow-up lists get their values from svcdFixChoices */
const SERVICE = 'modules/service/index.html';
const inFollowUpList = (s, at) => /id="fu-(type|outcome)"/.test(s.slice(s.lastIndexOf('<select', at), s.indexOf('>', s.lastIndexOf('<select', at))));
const files = (dir) => fs.readdirSync(path.join(WWW, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.posix.join(dir, e.name)) : /\.(html|js)$/.test(e.name) && !/\.min\.js$/.test(e.name) ? [path.posix.join(dir, e.name)] : []));

test('no choice that the app can translate is without a fixed value, on any page', () => {
  const bad = []; let seen = 0;
  for (const f of files('')) {
    const s = read(f);
    for (const o of options(s)) {
      seen++; if (o.hasValue || inTableBody(s, o.at)) continue;
      if (f === SERVICE && inFollowUpList(s, o.at)) continue;   // the page gives these their value itself, see the Service test below
      const fixedWord = !/[$'`+]/.test(o.text) && ['hi', 'mr'].every((l) => I18n.translate(o.text, l) === o.text);
      if (!fixedWord) bad.push(`${f}:${o.line} ${o.text.slice(0, 40)}`);
    }
  }
  assert.ok(seen > 200, 'the scan finds the options (' + seen + ')');
  assert.deepEqual(bad, []);
});

const QMS = 'modules/qms/index.html';
const CHOICES = [
  [QMS, 'croStatus', ['Available', 'Busy', 'Washroom', 'Tea / Lunch Break', 'Not Near Entrance', 'Manager Work', 'Half Day', 'Inactive']],
  [QMS, 'visitType', ['Purchase', 'Service', 'Complaint', 'Enquiry', 'Delivery', 'Exchange']],
  [QMS, 'customerType', ['New', 'Repeat', 'VIP']],
  [QMS, 'source', ['Walk-in', 'Referral', 'Phone enquiry', 'Repeat customer', 'WhatsApp']],
  [QMS, 'priority', ['Normal', 'VIP', 'Senior Citizen', 'Complaint', 'Urgent Service']],
  [QMS, 'skipReason', ['Washroom', 'Tea / Lunch Break', 'Half Day', 'Busy With Existing Customer', 'Not Near Entrance', 'On Phone Call', 'Service Desk Work', 'Stock / Billing Work', 'Customer Follow-up', 'Manager Assigned Work', 'Refused Turn', 'Other']],
  [QMS, 'closeOutcome', ['Purchase', 'Service', 'Non Purchase']],
  [QMS, 'fuReq', ['No', 'Yes']],
  [QMS, 'paymentMode', ['Cash', 'Card', 'UPI', 'Mixed']],
  [QMS, 'serviceType', ['Battery', 'Repair', 'Strap', 'Polishing', 'Warranty', 'Other']],
  [QMS, 'followMode', ['Phone Call', 'WhatsApp', 'In Store', 'SMS']],
  ['modules/planning/index.html', 'fnames', ['Dhanteras', 'Diwali', 'Akshaya Tritiya', 'Raksha Bandhan', 'Wedding season', 'Gudi Padwa']],
  ['legal-ui.js', 'legalIncidentSeverity', ['under-assessment', 'high', 'critical', 'low']]
];
/* what the page reads: the value, or without one the word on screen */
const stored = (o, lang) => (o.value !== null ? unesc(o.value) : I18n.translate(o.text, lang));
for (const [file, id, english] of CHOICES) test(`${file} ${id}: the same words are stored in English, Hindi and Marathi`, () => {
  const s = read(file), at = s.search(new RegExp(`<(select|datalist)[^>]* id="${id}"|<(select|datalist) id="${id}"`)); assert.ok(at > 0, 'the list is on the page');
  const part = s.slice(at, at + s.slice(at).search(/<\/(select|datalist)>/)), list = options(part);
  assert.ok(list.some((o) => I18n.translate(o.text, 'hi') !== o.text), 'the app really translates this list');
  for (const lang of ['en', 'hi', 'mr']) assert.deepEqual(list.map((o) => stored(o, lang)), english, lang);
});

test('DSR: going out, visitor and older product choices are written with their value', () => {
  const s = read('modules/dsr/index.html'), esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const list = (name) => vm.runInNewContext(new RegExp(`const ${name} = (\\[[^;]*\\]);`).exec(s)[1]);
  const template = (from, vars) => { const at = s.indexOf(from); assert.ok(at > 0, from); const code = s.slice(at, s.indexOf("join('')", at) + 8); return options(vm.runInNewContext(code, { esc, ...vars })); };
  for (const [name, vars] of [['IO_REASONS', {}], ['NP_REASONS', { n: { reason: 'Other' } }]]) {
    const words = [...list(name)], opts = template(`${name}.map(r`, { [name]: list(name), ...vars });
    for (const lang of ['hi', 'mr']) assert.deepEqual(opts.map((o) => stored(o, lang)), words, name + ' ' + lang);
  }
  const fn = /function renderProductOptions\(selected\) \{[\s\S]*?\n\}/.exec(s)[0];
  const html = vm.runInNewContext(fn + '; renderProductOptions("Other")', { esc, PROD_TYPES: ['Analog'], PROD_GROUPS: [{ label: 'Watches', items: ['Analog'] }] });
  for (const lang of ['hi', 'mr']) assert.deepEqual(options(html).map((o) => stored(o, lang)), ['Other', 'Analog'], 'an older product keeps its name, ' + lang);
});

test('Tax control desk: the reason code is written with its value, and the saved one is selected', () => {
  const s = read('c1-control-desk.js'), at = s.indexOf("['CA review'"), code = s.slice(at, s.indexOf(".join('')", at) + 9);
  const html = vm.runInNewContext(code, { saved: { reason: 'Correction' } }), words = ['CA review', 'Owner review', 'Filing evidence', 'Correction'];
  for (const lang of ['en', 'hi', 'mr']) assert.deepEqual(options(html).map((o) => stored(o, lang)), words, lang);
  assert.match(html, /<option value="Correction" selected>/);
});

test('QMS: a CRO status stored earlier as a Hindi or Marathi word opens as the same status', () => {
  const s = read(QMS), words = CHOICES[0][2], fn = /function qmsStatusWord\(w\)\{.*\}/.exec(s);
  assert.ok(fn, 'the page has the lookup');
  const word = vm.runInNewContext(fn[0] + '; qmsStatusWord', { $: () => ({ options: words.map((value) => ({ value })) }), window: { SaagarI18n: I18n }, SaagarI18n: I18n });
  for (const w of words) for (const lang of ['en', 'hi', 'mr']) assert.equal(word(I18n.translate(w, lang)), w, lang);
  assert.equal(word(undefined), 'Available'); assert.equal(word('something else'), 'Available');
  assert.match(s, /\$\('croStatus'\)\.value=qmsStatusWord\(item\?\.status\)/);
});

test('Service: the follow-up choices get their English value before the first translation', () => {
  const s = read(SERVICE), fn = /function svcdFixChoices\(\) \{.*\}/.exec(s); assert.ok(fn, 'the page has the function');
  const lists = { 'fu-type': ['', 'Incoming', 'Outgoing', 'WhatsApp', 'Email', 'Visit'], 'fu-outcome': ['', 'Pending', 'Will collect', 'Estimate approved', 'Estimate declined', 'No response', 'Resolved'] };
  let live = [];
  for (const id of Object.keys(lists)) { const at = s.indexOf(`id="${id}"`); assert.ok(at > 0, id); live = live.concat(options(s.slice(at, s.indexOf('</select>', at))).map((o) => ({ ...o, list: id, hasAttribute() { return this.value !== null; }, setAttribute(n, v) { assert.equal(n, 'value'); this.value = v; } }))); }
  let asked = '', handler = null;
  const document = { readyState: 'loading', addEventListener: (n, f) => { assert.equal(n, 'readystatechange'); handler = f; }, querySelectorAll: (q) => { asked = q; return live; } };
  const from = s.indexOf(fn[0]); vm.runInNewContext(s.slice(from, s.indexOf('\n', s.indexOf('addEventListener', from))), { document });
  assert.ok(handler, 'it runs when the page is read, before DOMContentLoaded'); handler(); assert.equal(asked, '#fu-type option, #fu-outcome option');
  for (const lang of ['en', 'hi', 'mr']) for (const id of Object.keys(lists)) assert.deepEqual(live.filter((o) => o.list === id).map((o) => stored(o, lang)), lists[id], lang);
  for (const o of live) o.text = I18n.translate(o.text, 'hi'); handler();   // "complete", after the translation: nothing is written again
  assert.deepEqual(live.map((o) => o.value), [...lists['fu-type'], ...lists['fu-outcome']]);
});
