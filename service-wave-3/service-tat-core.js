(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SaagarServiceTatCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Service Phase 3: turnaround time against a target, and comeback linking. STANDALONE (2026-12-05), not wired in.
  // Pure: no screen, no storage, no timer, no network. Inputs are never changed.
  // The target days per job type and the comeback window are PASSED IN: the owner has not given them (questions 15 and
  // the comeback window), so none is built in. Days are CALENDAR days: Sundays and holidays count, until the owner says otherwise.
  // Dates are YYYY-MM-DD; "today" is always passed in. No name, phone number or address is read or copied;
  // a watch is matched by its serial or reference text only.

  var TA_REF_MAX = 40;
  var TA_DAYS_MAX = 365;

  function err(code, message, extra) {
    var o = { code: code, message: message };
    if (extra) for (var k in extra) o[k] = extra[k];
    return o;
  }
  function isInt(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayNo(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '');
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3], t = Date.UTC(y, mo - 1, d), x = new Date(t);
    if (y < 2000 || y > 2100 || x.getUTCFullYear() !== y || x.getUTCMonth() !== mo - 1 || x.getUTCDate() !== d) return null;
    return Math.round(t / 86400000);
  }
  function dayText(n) {
    var x = new Date(n * 86400000);
    return x.getUTCFullYear() + '-' + pad(x.getUTCMonth() + 1) + '-' + pad(x.getUTCDate());
  }
  function ownTargets(targets) {
    if (!targets || typeof targets !== 'object') return null;
    var out = Object.create(null), n = 0;
    for (var k in targets) {
      if (!Object.prototype.hasOwnProperty.call(targets, k)) continue;
      if (!isInt(targets[k]) || targets[k] < 0 || targets[k] > TA_DAYS_MAX) return { error: k };
      out[k] = targets[k]; n++;
    }
    return n ? out : null;
  }

  // targets: {JOB_TYPE: days}. Returns {ok, dueDate, targetDays} or the reason.
  function dueDate(receivedDate, jobType, targets) {
    var t = ownTargets(targets);
    if (!t) return { ok: false, errors: [err('NO_TARGETS', 'The target days per job type have not been given.')] };
    if (t.error !== undefined) return { ok: false, errors: [err('BAD_TARGET', 'A target must be a whole number of days from 0 to ' + TA_DAYS_MAX + '.', { jobType: t.error })] };
    var r = dayNo(receivedDate);
    if (r === null) return { ok: false, errors: [err('BAD_DATE', 'The received date is not a real date.')] };
    if (typeof jobType !== 'string' || !Object.prototype.hasOwnProperty.call(t, jobType)) return { ok: false, errors: [err('UNKNOWN_JOB_TYPE', 'The job type has no target.')] };
    return { ok: true, errors: [], targetDays: t[jobType], dueDate: dayText(r + t[jobType]) };
  }

  // job: {jobNo, jobType, receivedDate, deliveredDate?}
  function judge(job, targets, today) {
    var j = job || {};
    var d = dueDate(j.receivedDate, j.jobType, targets);
    if (!d.ok) return { ok: false, errors: d.errors, jobNo: j.jobNo };
    var rec = dayNo(j.receivedDate), t = dayNo(today), del = null;
    if (j.deliveredDate !== undefined && j.deliveredDate !== null && j.deliveredDate !== '') {
      del = dayNo(j.deliveredDate);
      if (del === null) return { ok: false, errors: [err('BAD_DELIVERED', 'The delivered date is not a real date.')], jobNo: j.jobNo };
      if (del < rec) return { ok: false, errors: [err('DELIVERED_BEFORE_RECEIVED', 'The delivered date is before the received date.')], jobNo: j.jobNo };
    }
    var due = dayNo(d.dueDate), end = del !== null ? del : t;
    if (end === null) return { ok: false, errors: [err('NO_TODAY', 'Today was not given.')], jobNo: j.jobNo };
    if (end < rec) return { ok: false, errors: [err('CLOCK_BEHIND', 'The end date is before the received date. Check the date on the device.')], jobNo: j.jobNo };
    var late = Math.max(0, end - due);
    return { ok: true, errors: [], jobNo: j.jobNo, jobType: j.jobType, targetDays: d.targetDays, dueDate: d.dueDate, delivered: del !== null,
      tatDays: end - rec, overdue: late > 0, daysLate: late, dueToday: del === null && end === due };
  }

  function report(jobs, targets, today) {
    var list = Array.isArray(jobs) ? jobs : [], byType = Object.create(null), problems = [], openOverdue = [], n;
    for (n = 0; n < list.length; n++) {
      var r = judge(list[n], targets, today);
      if (!r.ok) { problems.push({ jobNo: r.jobNo === undefined ? null : r.jobNo, code: r.errors[0].code }); continue; }
      var b = byType[r.jobType] || (byType[r.jobType] = { open: 0, openOverdue: 0, delivered: 0, onTime: 0, late: 0, tatTotal: 0, tatMax: 0 });
      if (r.delivered) {
        b.delivered++; b.tatTotal += r.tatDays; if (r.tatDays > b.tatMax) b.tatMax = r.tatDays;
        if (r.overdue) b.late++; else b.onTime++;
      } else {
        b.open++;
        if (r.overdue) { b.openOverdue++; openOverdue.push({ jobNo: r.jobNo, jobType: r.jobType, dueDate: r.dueDate, daysLate: r.daysLate }); }
      }
    }
    for (var k in byType) byType[k].avgTatTenths = byType[k].delivered ? Math.round(byType[k].tatTotal * 10 / byType[k].delivered) : null;
    openOverdue.sort(function (a, b) { return b.daysLate - a.daysLate; });
    return { byType: byType, openOverdue: openOverdue, problems: problems };
  }

  // A watch key that is too short or only filler (0, -, N, A, I, L, / and .) is not a watch: it would link strangers. Owner decision given in chat, 2026-12-05: the watch key is the CASE NUMBER (case serial). The movement number is not used.
  // The Service job record has no field called case number today; its watch fields are serialNo, refNo and movement, so the caller must
  // pass the field the owner means as watchKey (serialNo is the nearest). Placeholder keys are skipped and counted.
  // Also refused: one repeated character (XXXX) and the words NONE, UNKNOWN, NOSERIAL, NOTAVAILABLE.
  function goodKey(k) { return k.length >= 4 && !/^[0\-\/NAIL.]+$/.test(k) && !/^(.)\1+$/.test(k) && !/^(NONE|UNKNOWN|NOSERIAL|NOTAVAILABLE)$/.test(k); }

  // jobs: [{jobNo, watchKey, receivedDate, deliveredDate?}]. A job is a comeback when the same watch was delivered
  // earlier and this job came in within windowDays after that delivery. It links to the latest such earlier job.
  function findComebacks(jobs, windowDays) {
    if (!isInt(windowDays) || windowDays < 1 || windowDays > TA_DAYS_MAX) return { ok: false, errors: [err('BAD_WINDOW', 'The comeback window must be a whole number of days from 1 to ' + TA_DAYS_MAX + '.')], links: [] };
    var list = Array.isArray(jobs) ? jobs : [], links = [], skipped = 0, i, k, groups = Object.create(null);
    for (i = 0; i < list.length; i++) {
      var x = list[i];
      if (!x || typeof x.watchKey !== 'string' || x.watchKey.length > TA_REF_MAX || dayNo(x.receivedDate) === null) { skipped++; continue; }
      var key = x.watchKey.toUpperCase().replace(/\s+/g, '');
      if (!goodKey(key)) { skipped++; continue; }
      (groups[key] || (groups[key] = [])).push({ jobNo: x.jobNo, rec: dayNo(x.receivedDate), del: x.deliveredDate ? dayNo(x.deliveredDate) : null });
    }
    for (var g in groups) {
      var rows = groups[g];
      for (i = 0; i < rows.length; i++) {
        var best = null;
        for (k = 0; k < rows.length; k++) {
          if (k === i || rows[k].del === null) continue;
          if (rows[k].del > rows[i].rec || rows[k].rec >= rows[i].rec) continue;
          if (rows[i].rec - rows[k].del > windowDays) continue;
          if (best === null || rows[k].del > rows[best].del) best = k;
        }
        if (best !== null) links.push({ jobNo: rows[i].jobNo, previousJobNo: rows[best].jobNo, daysAfterDelivery: rows[i].rec - rows[best].del });
      }
    }
    return { ok: true, errors: [], links: links, skipped: skipped };
  }

  return { dueDate: dueDate, judge: judge, report: report, findComebacks: findComebacks };
});
