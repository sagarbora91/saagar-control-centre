(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SaagarServiceCustodyCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Service Phase 3: custody of the customer's watch. STANDALONE (2026-12-05), not wired into the app.
  // Pure: no screen, no storage, no timer, no network. Every move returns a new record; inputs are never changed.
  // Dates are YYYY-MM-DD; "today" is always passed in and always required (India date). Days are calendar days.
  // No name, phone number or address is read or copied. The places in the shop are passed in (an owner question).
  // Two places are fixed by the design: WITH_COMPANY (off the premises) and DELIVERED (the end).
  // The core NEVER disposes of a watch: reminders only say which stage a waiting watch has reached.
  // Custody and the dispatch record are tied together: a watch goes WITH_COMPANY only against an open dispatch of the same
  // job, and comes back only when that dispatch is received back or cancelled (the dispatch list is passed in as ctx.dispatches).
  // Every move names who did it (a staff code or role, never a name). References are kept exactly: a leading = + - @ is refused.
  // Old-part states are owned by Phase 1 (service-stores-core.js); nothing here changes them.
  // Built-in rules the design does not give (owner questions, see the report): a delivery is undone and a ready date is changed
  // only by an allowed role (Owner, Super Admin, Store Manager) with a reason of 5 to 120 characters; reminder steps default to 30, 60, 90 days.

  var CU_REF_MAX = 40;
  var CU_BY_MAX = 20;
  var CU_WITH_COMPANY = 'WITH_COMPANY';
  var CU_DELIVERED = 'DELIVERED';
  var CU_REMINDER_DEFAULT = [30, 60, 90];

  function err(code, message, extra) {
    var o = { code: code, message: message };
    if (extra) for (var k in extra) o[k] = extra[k];
    return o;
  }
  function isInt(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n; }
  function dayNo(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '');
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3], t = Date.UTC(y, mo - 1, d), x = new Date(t);
    if (y < 2000 || y > 2100 || x.getUTCFullYear() !== y || x.getUTCMonth() !== mo - 1 || x.getUTCDate() !== d) return null;
    return Math.round(t / 86400000);
  }
  // A reference: '' when empty, null when too long or starting with = + - @.
  function ref(v, max) {
    var s = String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^[=+\-@]/.test(s) || s.length > max) return null;
    return s;
  }
  function reasonText(v) {
    var s = String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[=+\-@]+/, '').trim();
    return s.length >= 5 && s.length <= 120 ? s : null;
  }
  // Owner decision given in chat, 2026-12-05: Owner, Super Admin and Store Manager may do this; every other role is refused.
  // NOTE: the app has no 'Super Admin' role today (its tiers are owner, manager, staff; 'Store Manager' is the label of the manager
  // tier). The list below is a named constant so the owner can decide at wiring time how the three names map to app roles.
  var ROLES_ALLOWED_TO_CORRECT = ['Owner', 'Super Admin', 'Store Manager'];
  function roleAllowed(role) {
    var r = String(role == null ? '' : role).trim().toLowerCase().replace(/[\s_-]+/g, ' ');
    for (var n = 0; n < ROLES_ALLOWED_TO_CORRECT.length; n++) if (ROLES_ALLOWED_TO_CORRECT[n].toLowerCase() === r) return ROLES_ALLOWED_TO_CORRECT[n];
    return null;
  }
  function key(s) { return String(s).toUpperCase().replace(/\s+/g, ''); }
  function copy(o) { var c = {}; for (var k in o) c[k] = o[k]; return c; }
  function shopPlace(ctx, code) { return Array.isArray(ctx.locations) && ctx.locations.indexOf(code) >= 0; }
  function offPremises(loc) { return loc === CU_WITH_COMPANY || loc === CU_DELIVERED; }
  function validRecord(r) { return r && r.tag && Array.isArray(r.log) && r.log.length > 0 && r.log[r.log.length - 1] && typeof r.location === 'string'; }
  function findDispatch(list, id) {
    if (!Array.isArray(list) || !id) return null;
    for (var n = 0; n < list.length; n++) if (list[n] && list[n].id && key(list[n].id) === key(id)) return list[n];
    return null;
  }
  // The dispatch id the watch left with: the last log line that moved it to WITH_COMPANY.
  function lastDispatchId(record) {
    for (var n = record.log.length - 1; n >= 0; n--) if (record.log[n] && record.log[n].to === CU_WITH_COMPANY && record.log[n].dispatchId) return record.log[n].dispatchId;
    return '';
  }

  // input: {tag, jobNo, location, date, by}  ctx: {locations:[shop places], existing:[records], today}
  function createCustody(input, ctx) {
    var errors = [], i = input || {}, c = ctx || {};
    var tag = ref(i.tag, 20), job = ref(i.jobNo, CU_REF_MAX), by = ref(i.by, CU_BY_MAX);
    if (!tag) errors.push(err('BAD_TAG', 'The custody tag number is missing, too long or starts with = + - or @.'));
    if (!job) errors.push(err('BAD_JOB', 'The job number is missing, too long or starts with = + - or @.'));
    if (by === null) errors.push(err('BAD_BY', 'The staff code is too long or starts with = + - or @.'));
    else if (by === '') errors.push(err('BY_NEEDED', 'The log needs the staff code of the person who did this.'));
    if (!Array.isArray(c.locations) || !c.locations.length) errors.push(err('NO_LOCATIONS', 'The list of places in the shop has not been given.'));
    else if (!shopPlace(c, i.location)) errors.push(err('UNKNOWN_LOCATION', 'A new watch must be put in one of the places in the shop list.'));
    var d = dayNo(i.date), t = dayNo(c.today);
    if (t === null) errors.push(err('NO_TODAY', 'Today\'s date was not given.'));
    if (d === null) errors.push(err('BAD_DATE', 'The date is not a real date.'));
    else if (t !== null && d > t) errors.push(err('FUTURE_DATE', 'The date is after today.'));
    var ex = Array.isArray(c.existing) ? c.existing : [];
    for (var n = 0; n < ex.length; n++) {
      if (!ex[n]) continue;
      if (tag && ex[n].tag && key(ex[n].tag) === key(tag)) errors.push(err('DUPLICATE_TAG', 'This custody tag number is already used.'));
      if (job && ex[n].jobNo && key(ex[n].jobNo) === key(job) && ex[n].location !== CU_DELIVERED) errors.push(err('JOB_ALREADY_IN_CUSTODY', 'This job already has a watch in custody.'));
    }
    if (errors.length) return { ok: false, errors: errors, record: null };
    return { ok: true, errors: [], record: { tag: tag, jobNo: job, location: i.location, readyDate: null, log: [{ from: null, to: i.location, date: i.date, by: by }] } };
  }

  // to: a shop place, WITH_COMPANY or DELIVERED. data: {date, by, dispatchId? (needed for WITH_COMPANY)}
  // ctx: {locations, today, dispatches (needed when the watch goes to or comes back from the company)}
  function moveCustody(record, to, data, ctx) {
    var errors = [], d = data || {}, c = ctx || {};
    if (!validRecord(record)) return { ok: false, errors: [err('BAD_RECORD', 'The custody record is not valid.')], record: null };
    if (record.location === CU_DELIVERED) return { ok: false, errors: [err('ALREADY_DELIVERED', 'A delivered watch cannot be moved.')], record: null };
    if (to === record.location) errors.push(err('SAME_PLACE', 'The watch is already there.'));
    if (to !== CU_WITH_COMPANY && to !== CU_DELIVERED && !shopPlace(c, to)) errors.push(err('UNKNOWN_LOCATION', 'The place is not in the shop list.'));
    var dispatchId = '';
    if (to === CU_WITH_COMPANY) {
      dispatchId = ref(d.dispatchId, CU_REF_MAX);
      if (!dispatchId) errors.push(err('DISPATCH_NEEDED', 'Sending a watch to the company needs the dispatch id.'));
      else if (!Array.isArray(c.dispatches)) errors.push(err('NO_DISPATCH_LIST', 'The list of dispatches was not given.'));
      else {
        var dp = findDispatch(c.dispatches, dispatchId);
        if (!dp || dp.status !== 'WITH_COMPANY' || !dp.jobNo || key(dp.jobNo) !== key(record.jobNo)) errors.push(err('DISPATCH_NOT_OPEN', 'There is no open dispatch with that id for this job.'));
      }
    }
    if (to === CU_DELIVERED && record.location === CU_WITH_COMPANY) errors.push(err('DELIVER_FROM_COMPANY', 'A watch with the company must be received back before it is delivered.'));
    if (record.location === CU_WITH_COMPANY && to !== CU_DELIVERED && to !== CU_WITH_COMPANY) {
      if (!Array.isArray(c.dispatches)) errors.push(err('NO_DISPATCH_LIST', 'The list of dispatches was not given.'));
      else {
        var out1 = findDispatch(c.dispatches, lastDispatchId(record));
        if (!out1 || out1.status === 'WITH_COMPANY') errors.push(err('DISPATCH_STILL_OUT', 'The dispatch of this watch is not received back or cancelled yet.'));
      }
    }
    var by = ref(d.by, CU_BY_MAX);
    if (by === null) errors.push(err('BAD_BY', 'The staff code is too long or starts with = + - or @.'));
    else if (by === '') errors.push(err('BY_NEEDED', 'The log needs the staff code of the person who did this.'));
    var dn = dayNo(d.date), t = dayNo(c.today), last = dayNo(record.log[record.log.length - 1].date);
    if (t === null) errors.push(err('NO_TODAY', 'Today\'s date was not given.'));
    if (dn === null) errors.push(err('BAD_DATE', 'The date is not a real date.'));
    else {
      if (t !== null && dn > t) errors.push(err('FUTURE_DATE', 'The date is after today.'));
      if (last !== null && dn < last) errors.push(err('DATE_BEFORE_LAST_MOVE', 'The date is before the last move.'));
    }
    if (errors.length) return { ok: false, errors: errors, record: null };
    var out = copy(record), entry = { from: record.location, to: to, date: d.date, by: by };
    if (to === CU_WITH_COMPANY) entry.dispatchId = dispatchId;
    out.location = to; out.log = record.log.concat([entry]);
    return { ok: true, errors: [], record: out };
  }

  // Undo a delivery made by mistake. Only the allowed roles (owner decision given in chat, 2026-12-05), with a reason; the watch goes to a shop place and the log keeps both lines.
  // data: {date, by, reason, role, to}. ctx: {locations, today}
  function reverseDelivery(record, data, ctx) {
    var errors = [], d = data || {}, c = ctx || {};
    if (!validRecord(record)) return { ok: false, errors: [err('BAD_RECORD', 'The custody record is not valid.')], record: null };
    if (record.location !== CU_DELIVERED) return { ok: false, errors: [err('NOT_DELIVERED', 'Only a delivered watch can be taken back this way.')], record: null };
    var role = roleAllowed(d.role);
    if (!role) errors.push(err('ROLE_NOT_ALLOWED', 'Only the Owner, a Super Admin or a Store Manager can undo a delivery.'));
    var why = reasonText(d.reason);
    if (!why) errors.push(err('REASON_NEEDED', 'Undoing a delivery needs a reason of 5 to 120 characters.'));
    if (!shopPlace(c, d.to)) errors.push(err('UNKNOWN_LOCATION', 'The place is not in the shop list.'));
    var by = ref(d.by, CU_BY_MAX);
    if (!by) errors.push(err('BY_NEEDED', 'The log needs the staff code of the person who did this.'));
    var dn = dayNo(d.date), t = dayNo(c.today), last = dayNo(record.log[record.log.length - 1].date);
    if (t === null) errors.push(err('NO_TODAY', 'Today\'s date was not given.'));
    if (dn === null) errors.push(err('BAD_DATE', 'The date is not a real date.'));
    else {
      if (t !== null && dn > t) errors.push(err('FUTURE_DATE', 'The date is after today.'));
      if (last !== null && dn < last) errors.push(err('DATE_BEFORE_LAST_MOVE', 'The date is before the last move.'));
    }
    if (errors.length) return { ok: false, errors: errors, record: null };
    var out = copy(record);
    out.location = d.to; out.log = record.log.concat([{ from: CU_DELIVERED, to: d.to, date: d.date, by: by, reversal: true, reason: why, role: role }]);
    return { ok: true, errors: [], record: out };
  }

  // Mark the day the repair was finished and the customer was told. Uncollected days count from here.
  // data: {date, by, ownerReset?, role?, reason?}. A second change needs ownerReset === true, an allowed role (the same three roles as
  // for cancelling a dispatch) and a reason, and is written to the log.
  // ctx: {today}
  function markReady(record, data, ctx) {
    var errors = [], d = data || {}, c = ctx || {};
    if (!validRecord(record)) return { ok: false, errors: [err('BAD_RECORD', 'The custody record is not valid.')], record: null };
    if (record.location === CU_DELIVERED) return { ok: false, errors: [err('ALREADY_DELIVERED', 'A delivered watch cannot be marked ready.')], record: null };
    var dn = dayNo(d.date), t = dayNo(c.today), first = dayNo(record.log[0].date), last = dayNo(record.log[record.log.length - 1].date);
    if (t === null) errors.push(err('NO_TODAY', 'Today\'s date was not given.'));
    if (dn === null) errors.push(err('BAD_DATE', 'The date is not a real date.'));
    else {
      if (t !== null && dn > t) errors.push(err('FUTURE_DATE', 'The date is after today.'));
      if (first !== null && dn < first) errors.push(err('READY_BEFORE_INTAKE', 'The ready date is before the watch came in.'));
      if (last !== null && dn < last && !record.readyDate) errors.push(err('DATE_BEFORE_LAST_MOVE', 'The date is before the last move.'));
    }
    var by = ref(d.by, CU_BY_MAX);
    if (!by) errors.push(err('BY_NEEDED', 'The log needs the staff code of the person who did this.'));
    var why = null;
    if (record.readyDate) {
      if (d.ownerReset !== true) errors.push(err('ALREADY_READY', 'This watch already has a ready date. Only the Owner, a Super Admin or a Store Manager can change it, with a reason.'));
      else if (!roleAllowed(d.role)) errors.push(err('ROLE_NOT_ALLOWED', 'Only the Owner, a Super Admin or a Store Manager can change a ready date.'));
      why = reasonText(d.reason);
      if (!why) errors.push(err('REASON_NEEDED', 'Changing the ready date needs a reason of 5 to 120 characters.'));
    }
    if (errors.length) return { ok: false, errors: errors, record: null };
    var out = copy(record), entry = { event: 'READY', from: record.location, to: record.location, date: d.date, by: by };
    if (record.readyDate) { entry.previousReadyDate = record.readyDate; entry.reason = why; entry.role = roleAllowed(d.role); }
    out.readyDate = d.date; out.log = record.log.concat([entry]);
    return { ok: true, errors: [], record: out };
  }

  // Does custody agree with the dispatch list? Tags and job numbers only.
  function crossCheck(records, dispatches) {
    var list = Array.isArray(records) ? records : [], dl = Array.isArray(dispatches) ? dispatches : [], n, k;
    var r = { outButNoOpenDispatch: [], backButStillWithCompany: [], openDispatchButInShop: [], dispatchWithoutCustody: [] };
    for (n = 0; n < list.length; n++) {
      var rec = list[n];
      if (!validRecord(rec)) continue;
      if (rec.location === CU_WITH_COMPANY) {
        var dp = findDispatch(dl, lastDispatchId(rec));
        if (!dp) r.outButNoOpenDispatch.push({ tag: rec.tag, jobNo: rec.jobNo });
        else if (dp.status !== 'WITH_COMPANY') r.backButStillWithCompany.push({ tag: rec.tag, jobNo: rec.jobNo, dispatchStatus: dp.status });
      } else if (rec.location !== CU_DELIVERED) {
        for (k = 0; k < dl.length; k++) if (dl[k] && dl[k].status === 'WITH_COMPANY' && dl[k].jobNo && key(dl[k].jobNo) === key(rec.jobNo)) { r.openDispatchButInShop.push({ tag: rec.tag, jobNo: rec.jobNo }); break; }
      }
    }
    for (k = 0; k < dl.length; k++) {
      var x = dl[k];
      if (!x || x.status !== 'WITH_COMPANY' || !x.jobNo) continue;
      var has = false;
      for (n = 0; n < list.length; n++) if (validRecord(list[n]) && list[n].jobNo && key(list[n].jobNo) === key(x.jobNo)) { has = true; break; }
      if (!has) r.dispatchWithoutCustody.push({ dispatchId: x.id, jobNo: x.jobNo });
    }
    return r;
  }

  // The daily check. Expected = watches that should be on the premises. foundTags = tag numbers ticked.
  // opts (optional): {dispatches: the dispatch list, openJobs: job numbers of all open jobs}.
  // A watch marked WITH_COMPANY whose dispatch is already received back or cancelled is expected on the premises.
  // An open job with no live custody record is listed in noCustodyRecord.
  function dailyCheck(records, foundTags, opts) {
    var o = opts || {}, list = Array.isArray(records) ? records : [], n;
    // Without the dispatch list a watch that came back from the company can not be told from one still out, so the check refuses.
    if (!Array.isArray(o.dispatches)) for (n = 0; n < list.length; n++) if (validRecord(list[n]) && list[n].location === CU_WITH_COMPANY) {
      return { ok: false, errors: [err('NO_DISPATCH_LIST', 'A watch is with the company and the list of dispatches was not given.')], expectedCount: 0, found: [], missing: [], extra: [], noCustodyRecord: [], clean: false };
    }
    var found = {}, ft = Array.isArray(foundTags) ? foundTags : [];
    for (n = 0; n < ft.length; n++) if (typeof ft[n] === 'string') found[key(ft[n])] = true;
    var known = {}, missing = [], present = [], extra = [], expected = 0, liveJobs = {};
    for (n = 0; n < list.length; n++) {
      var r = list[n];
      if (!validRecord(r)) continue;
      var k = key(r.tag); known[k] = r;
      if (r.location !== CU_DELIVERED && r.jobNo) liveJobs[key(r.jobNo)] = true;
      var here = !offPremises(r.location), backFromCompany = false;
      if (r.location === CU_WITH_COMPANY && Array.isArray(o.dispatches)) {
        var dp = findDispatch(o.dispatches, lastDispatchId(r));
        if (dp && dp.status !== 'WITH_COMPANY') { here = true; backFromCompany = true; }
      }
      if (!here) continue;
      expected++;
      if (found[k]) present.push(r.tag); else missing.push({ tag: r.tag, jobNo: r.jobNo, lastPlace: r.location, backFromCompany: backFromCompany });
    }
    for (var f in found) {
      var rec = known[f];
      if (!rec) extra.push({ tag: f, why: 'UNKNOWN_TAG' });
      else if (offPremises(rec.location)) {
        var back = false;
        if (rec.location === CU_WITH_COMPANY && Array.isArray(o.dispatches)) { var d2 = findDispatch(o.dispatches, lastDispatchId(rec)); back = !!(d2 && d2.status !== 'WITH_COMPANY'); }
        if (!back) extra.push({ tag: rec.tag, why: rec.location === CU_WITH_COMPANY ? 'SHOULD_BE_WITH_COMPANY' : 'SHOULD_BE_DELIVERED' });
      }
    }
    var noRecord = [], oj = Array.isArray(o.openJobs) ? o.openJobs : [];
    for (n = 0; n < oj.length; n++) if (typeof oj[n] === 'string' && !liveJobs[key(oj[n])]) noRecord.push(oj[n]);
    return { ok: true, errors: [], expectedCount: expected, found: present, missing: missing, extra: extra, noCustodyRecord: noRecord, clean: missing.length === 0 && extra.length === 0 && noRecord.length === 0 };
  }

  function stepsOk(th) {
    if (!Array.isArray(th) || !th.length) return false;
    for (var n = 0; n < th.length; n++) if (!isInt(th[n]) || th[n] <= 0 || (n > 0 && th[n] <= th[n - 1])) return false;
    return true;
  }
  // Which reminder stage a waiting watch has reached. Steps default to 30, 60, 90 (the recommendation the owner accepted).
  // Steps must be whole numbers, above zero and strictly rising. A clock behind the ready date is flagged, not hidden.
  function reminderStage(readyDate, today, thresholds) {
    var a = dayNo(readyDate), b = dayNo(today), th = thresholds === undefined ? CU_REMINDER_DEFAULT : thresholds;
    if (!stepsOk(th)) return { ok: false, error: 'BAD_STEPS', days: null, stage: null, nextAtDays: null, clockBehind: false, disposalAllowed: false };
    if (a === null || b === null) return { ok: true, days: null, stage: 0, nextAtDays: th[0], clockBehind: false, disposalAllowed: false };
    if (b < a) return { ok: true, days: null, stage: 0, nextAtDays: th[0], clockBehind: true, disposalAllowed: false };
    var days = b - a, stage = 0;
    for (var n = 0; n < th.length; n++) if (days >= th[n]) stage = n + 1;
    return { ok: true, days: days, stage: stage, nextAtDays: stage < th.length ? th[stage] : null, clockBehind: false, disposalAllowed: false };
  }

  // Watches ready but not delivered and not with the company, with their reminder stage. Longest waiting first.
  // A watch is never dropped: with a clock behind the ready date it stays in the list with days null and clockBehind true.
  function uncollected(records, today, thresholds) {
    var list = Array.isArray(records) ? records : [], out = [];
    for (var n = 0; n < list.length; n++) {
      var r = list[n];
      if (!r || !r.readyDate || offPremises(r.location) || dayNo(r.readyDate) === null) continue;
      var s = reminderStage(r.readyDate, today, thresholds);
      var row = { tag: r.tag, jobNo: r.jobNo, location: r.location, days: s.days, stage: s.stage, nextAtDays: s.nextAtDays, clockBehind: s.clockBehind, disposalAllowed: false };
      if (!s.ok) row.error = s.error;
      out.push(row);
    }
    out.sort(function (a, b) { return (b.days === null ? -1 : b.days) - (a.days === null ? -1 : a.days); });
    return out;
  }

  return { createCustody: createCustody, moveCustody: moveCustody, reverseDelivery: reverseDelivery, rolesAllowedToCorrect: ROLES_ALLOWED_TO_CORRECT.slice(), markReady: markReady, crossCheck: crossCheck, dailyCheck: dailyCheck, reminderStage: reminderStage, uncollected: uncollected, fixedPlaces: { withCompany: CU_WITH_COMPANY, delivered: CU_DELIVERED }, reminderDefaults: CU_REMINDER_DEFAULT.slice() };
});
