(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SaagarServiceDispatchCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Service Phase 3: watches sent to the company service centre and back. STANDALONE (2026-12-05), not wired in.
  // Pure: no screen, no storage, no timer, no network. Every move returns a new record; inputs are never changed.
  // Money is whole paise. Dates are YYYY-MM-DD; "today" is always passed in and always required (India date).
  // Days are calendar days. No name, phone number or address is read or copied.
  // The expected-return date is whatever the desk writes on the record: no default number of days is built in.
  // References (id, job, SRN, docket) are kept exactly: a leading = + - @ is refused (BAD_REF), never stripped.
  // Built-in rules the design does not give (owner questions, see the report): the condition-on-return list below;
  // a dispatch is cancelled with a reason, only while the watch is still out (who may do it: owner decision given in chat, 2026-12-05).

  var DP_REF_MAX = 40;
  var DP_PAISE_MAX = 999999999999;
  var DP_CONDITIONS = ['REPAIRED', 'NOT_REPAIRED', 'REPLACED', 'DAMAGED', 'OTHER'];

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
  // Free text (courier, reason): control characters out, leading formula characters stripped. Null when too long.
  function text(v, max) {
    var s = String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^[=+\-@]/.test(s)) s = s.replace(/^[=+\-@]+/, '').trim();
    return s.length > max ? null : s;
  }
  // A reference: '' when empty, null when too long or starting with = + - @.
  function ref(v, max) {
    var s = String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^[=+\-@]/.test(s) || s.length > max) return null;
    return s;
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

  // input: {id, jobNo, srnNo, courier?, docketNo?, dateSent, expectedReturn?}
  // ctx: {existing:[dispatches], today}
  function createDispatch(input, ctx) {
    var errors = [], i = input || {}, c = ctx || {};
    var id = ref(i.id, DP_REF_MAX), job = ref(i.jobNo, DP_REF_MAX), srn = ref(i.srnNo, DP_REF_MAX);
    var courier = i.courier == null || i.courier === '' ? '' : text(i.courier, 60);
    var docket = i.docketNo == null || i.docketNo === '' ? '' : ref(i.docketNo, DP_REF_MAX);
    if (!id) errors.push(err('BAD_ID', 'The dispatch id is missing, too long or starts with = + - or @.'));
    if (!job) errors.push(err('BAD_JOB', 'The job number is missing, too long or starts with = + - or @.'));
    if (!srn) errors.push(err('BAD_SRN', 'The SRN or DC number is missing, too long or starts with = + - or @.'));
    if (courier === null) errors.push(err('BAD_COURIER', 'The courier is too long.'));
    if (docket === null) errors.push(err('BAD_DOCKET', 'The docket number is too long or starts with = + - or @.'));
    var sent = dayNo(i.dateSent), t = dayNo(c.today), exp = null;
    if (t === null) errors.push(err('NO_TODAY', 'Today\'s date was not given.'));
    if (sent === null) errors.push(err('BAD_DATE', 'The date sent is not a real date.'));
    else if (t !== null && sent > t) errors.push(err('FUTURE_DATE', 'The date sent is after today.'));
    if (i.expectedReturn !== undefined && i.expectedReturn !== null && i.expectedReturn !== '') {
      exp = dayNo(i.expectedReturn);
      if (exp === null) errors.push(err('BAD_EXPECTED', 'The expected return is not a real date.'));
      else if (sent !== null && exp < sent) errors.push(err('EXPECTED_BEFORE_SENT', 'The expected return is before the date sent.'));
    }
    var ex = Array.isArray(c.existing) ? c.existing : [];
    for (var n = 0; n < ex.length; n++) {
      if (!ex[n]) continue;
      if (id && ex[n].id && key(ex[n].id) === key(id)) errors.push(err('DUPLICATE_ID', 'A dispatch with this id already exists.'));
      if (job && ex[n].jobNo && key(ex[n].jobNo) === key(job) && ex[n].status === 'WITH_COMPANY') errors.push(err('ALREADY_WITH_COMPANY', 'This job already has a watch with the company.'));
      if (srn && ex[n].srnNo && key(ex[n].srnNo) === key(srn)) errors.push(err('DUPLICATE_SRN', 'This SRN or DC number is already on another dispatch.'));
    }
    if (errors.length) return { ok: false, errors: errors, dispatch: null };
    return { ok: true, errors: [], dispatch: {
      id: id, jobNo: job, srnNo: srn, courier: courier, docketNo: docket, dateSent: i.dateSent,
      expectedReturn: i.expectedReturn || null, status: 'WITH_COMPANY', dateReceived: null, condition: null, chargePaise: 0
    } };
  }

  function usable(dispatch) {
    return dispatch && typeof dispatch === 'object' && (dispatch.status === 'WITH_COMPANY' || dispatch.status === 'RETURNED' || dispatch.status === 'CANCELLED') && dayNo(dispatch.dateSent) !== null;
  }

  // data: {dateReceived, condition, chargePaise?}. ctx: {today} (required)
  function receiveBack(dispatch, data, ctx) {
    var d = data || {}, c = ctx || {}, errors = [];
    if (!usable(dispatch)) return { ok: false, errors: [err('BAD_DISPATCH', 'The dispatch record is not valid.')], dispatch: null };
    if (dispatch.status === 'RETURNED') return { ok: false, errors: [err('ALREADY_RETURNED', 'This watch is already marked as received back.')], dispatch: null };
    if (dispatch.status === 'CANCELLED') return { ok: false, errors: [err('ALREADY_CANCELLED', 'This dispatch was cancelled.')], dispatch: null };
    var rec = dayNo(d.dateReceived), sent = dayNo(dispatch.dateSent), t = dayNo(c.today);
    if (t === null) errors.push(err('NO_TODAY', 'Today\'s date was not given.'));
    if (rec === null) errors.push(err('BAD_DATE', 'The date received is not a real date.'));
    else {
      if (sent !== null && rec < sent) errors.push(err('RECEIVED_BEFORE_SENT', 'The date received is before the date sent.'));
      if (t !== null && rec > t) errors.push(err('FUTURE_DATE', 'The date received is after today.'));
    }
    if (DP_CONDITIONS.indexOf(d.condition) < 0) errors.push(err('BAD_CONDITION', 'The condition on return is not one of the allowed values.'));
    var charge = d.chargePaise === undefined || d.chargePaise === null ? 0 : d.chargePaise;
    if (!isInt(charge) || charge < 0 || charge > DP_PAISE_MAX) errors.push(err('BAD_CHARGE', 'The company charge must be a whole number of paise, zero or more.'));
    if (errors.length) return { ok: false, errors: errors, dispatch: null };
    var out = copy(dispatch);
    out.status = 'RETURNED'; out.dateReceived = d.dateReceived; out.condition = d.condition; out.chargePaise = charge;
    return { ok: true, errors: [], dispatch: out };
  }

  // A mistaken dispatch is corrected by a cancelling record, never by deleting. Only the allowed roles, with a reason, while the watch is out. The role and the reason are kept on the record.
  // data: {date, reason, role, by}. ctx: {today} (required)
  function cancelDispatch(dispatch, data, ctx) {
    var d = data || {}, c = ctx || {}, errors = [];
    if (!usable(dispatch)) return { ok: false, errors: [err('BAD_DISPATCH', 'The dispatch record is not valid.')], dispatch: null };
    if (dispatch.status !== 'WITH_COMPANY') return { ok: false, errors: [err('NOT_WITH_COMPANY', 'Only a dispatch that is still out can be cancelled.')], dispatch: null };
    var role = roleAllowed(d.role);
    if (!role) errors.push(err('ROLE_NOT_ALLOWED', 'Only the Owner, a Super Admin or a Store Manager can cancel a dispatch.'));
    var why = text(d.reason, 120);
    if (!why || why.length < 5) errors.push(err('REASON_NEEDED', 'A cancellation needs a reason of 5 to 120 characters.'));
    var by = ref(d.by, 20);
    if (by === null) errors.push(err('BAD_BY', 'The staff code is too long or starts with = + - or @.'));
    else if (by === '') errors.push(err('BY_NEEDED', 'The record needs the staff code of the person who cancelled.'));
    var dn = dayNo(d.date), sent = dayNo(dispatch.dateSent), t = dayNo(c.today);
    if (t === null) errors.push(err('NO_TODAY', 'Today\'s date was not given.'));
    if (dn === null) errors.push(err('BAD_DATE', 'The date is not a real date.'));
    else {
      if (sent !== null && dn < sent) errors.push(err('DATE_BEFORE_SENT', 'The date is before the date sent.'));
      if (t !== null && dn > t) errors.push(err('FUTURE_DATE', 'The date is after today.'));
    }
    if (errors.length) return { ok: false, errors: errors, dispatch: null };
    var out = copy(dispatch);
    out.status = 'CANCELLED'; out.cancelDate = d.date; out.cancelReason = why; out.cancelRole = role; out.cancelBy = by;
    return { ok: true, errors: [], dispatch: out };
  }

  // The "With company" board: days out, and overdue against the date written on the record.
  function withCompany(dispatches, today) {
    var t = dayNo(today), list = Array.isArray(dispatches) ? dispatches : [], out = [];
    for (var n = 0; n < list.length; n++) {
      var x = list[n];
      if (!x || x.status !== 'WITH_COMPANY') continue;
      var s = dayNo(x.dateSent), e = x.expectedReturn ? dayNo(x.expectedReturn) : null;
      var days = t !== null && s !== null ? t - s : null;
      var late = t !== null && e !== null ? Math.max(0, t - e) : null;
      out.push({ id: x.id, jobNo: x.jobNo, srnNo: x.srnNo, daysOut: days, overdue: late !== null && late > 0, daysOverdue: late });
    }
    out.sort(function (a, b) { return (b.daysOut === null ? -1 : b.daysOut) - (a.daysOut === null ? -1 : a.daysOut); });
    return out;
  }

  // Records whose charge is not a whole number of paise are skipped and counted in badRecords.
  function summarize(dispatches, today) {
    var list = Array.isArray(dispatches) ? dispatches : [], board = withCompany(list, today);
    var s = { withCompany: board.length, overdue: 0, oldestDaysOut: null, returned: 0, cancelled: 0, chargesPaise: 0, badRecords: 0, turnaroundDays: { count: 0, total: 0, max: null } };
    for (var n = 0; n < board.length; n++) {
      if (board[n].overdue) s.overdue++;
      if (board[n].daysOut !== null && (s.oldestDaysOut === null || board[n].daysOut > s.oldestDaysOut)) s.oldestDaysOut = board[n].daysOut;
    }
    for (n = 0; n < list.length; n++) {
      var x = list[n];
      if (!x) continue;
      if (x.status === 'CANCELLED') { s.cancelled++; continue; }
      if (x.status !== 'RETURNED') continue;
      if (!isInt(x.chargePaise) || x.chargePaise < 0) { s.badRecords++; continue; }
      s.returned++; s.chargesPaise += x.chargePaise;
      var a = dayNo(x.dateSent), b = dayNo(x.dateReceived);
      if (a !== null && b !== null) { var d = b - a; s.turnaroundDays.count++; s.turnaroundDays.total += d; if (s.turnaroundDays.max === null || d > s.turnaroundDays.max) s.turnaroundDays.max = d; }
    }
    return s;
  }

  return { createDispatch: createDispatch, receiveBack: receiveBack, cancelDispatch: cancelDispatch, withCompany: withCompany, summarize: summarize, rolesAllowedToCorrect: ROLES_ALLOWED_TO_CORRECT.slice(), conditions: DP_CONDITIONS.slice() };
});
