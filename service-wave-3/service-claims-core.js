(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SaagarServiceClaimsCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Service Phase 3: warranty claims on the company. STANDALONE (2026-12-05), not wired into the app.
  // Pure: no screen, no storage, no timer, no network. Never changes its inputs; every move returns a new record.
  // Money is whole paise. Dates are YYYY-MM-DD and "today" is always passed in and always required (India date).
  // No name, phone number or address is read or copied. The allowed claim types are passed in:
  // what each type means is an owner question, so none is built in.
  // Reference fields (id, job, part, references) are never "cleaned": a leading = + - @ is refused (BAD_REF), so a
  // reference can not silently turn into another one. Free text (a rejection reason) is cleaned.
  // Built-in rules the design does not give (owner questions, see the report): ageing buckets 30/60/90 days; a RAISED claim
  // may go straight to CREDITED; REJECTED and CREDITED are final; a part credit closes the claim with shortPaise;
  // a rejection needs a reason up to 120 characters; a claim amount is above zero; one credit note may cover several claims while its balance is positive (owner decision given in chat, 2026-12-05).

  var CL_REF_MAX = 40;
  var CL_PAISE_MAX = 999999999999;
  var CL_STATUSES = ['RAISED', 'ACCEPTED', 'REJECTED', 'CREDITED'];
  var CL_MOVES = { RAISED: ['ACCEPTED', 'REJECTED', 'CREDITED'], ACCEPTED: ['CREDITED'], REJECTED: [], CREDITED: [] };
  var CL_AGE_BUCKETS = [30, 60, 90];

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
  // Free text: control characters out, leading formula characters stripped. Returns null when too long.
  function text(v, max) {
    var s = String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^[=+\-@]/.test(s)) s = s.replace(/^[=+\-@]+/, '').trim();
    return s.length > max ? null : s;
  }
  // A reference: kept exactly (spaces tidied). Returns '' when empty, null when too long or when it starts with = + - @.
  function ref(v, max) {
    var s = String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^[=+\-@]/.test(s) || s.length > max) return null;
    return s;
  }
  function refKey(s) { return String(s).toUpperCase().replace(/\s+/g, ''); }
  function copy(o) { var c = {}; for (var k in o) c[k] = o[k]; return c; }

  // input: {id, jobNo, issueId?, partCode, defectiveRef?, claimType, dateRaised, serviceRef, amountPaise}
  // ctx: {claimTypes:[...], existing:[claims], today}
  function createClaim(input, ctx) {
    var errors = [], i = input || {}, c = ctx || {};
    var id = ref(i.id, CL_REF_MAX), jobNo = ref(i.jobNo, CL_REF_MAX), part = ref(i.partCode, CL_REF_MAX);
    var sref = ref(i.serviceRef, CL_REF_MAX), type = ref(i.claimType, CL_REF_MAX);
    var defRef = i.defectiveRef == null || i.defectiveRef === '' ? '' : ref(i.defectiveRef, CL_REF_MAX);
    var issueId = i.issueId == null || i.issueId === '' ? '' : ref(i.issueId, CL_REF_MAX);
    if (!id) errors.push(err('BAD_ID', 'The claim id is missing, too long or starts with = + - or @.'));
    if (!jobNo) errors.push(err('BAD_JOB', 'The job number is missing, too long or starts with = + - or @.'));
    if (!part) errors.push(err('BAD_PART', 'The part code is missing, too long or starts with = + - or @.'));
    if (!sref) errors.push(err('BAD_REF', 'The reference in the service software is missing, too long or starts with = + - or @.'));
    if (defRef === null) errors.push(err('BAD_DEFECTIVE_REF', 'The defective part reference is too long or starts with = + - or @.'));
    if (issueId === null) errors.push(err('BAD_ISSUE', 'The issue id is too long or starts with = + - or @.'));
    if (!Array.isArray(c.claimTypes) || !c.claimTypes.length) errors.push(err('NO_CLAIM_TYPES', 'The list of allowed claim types has not been given.'));
    else if (!type || c.claimTypes.indexOf(type) < 0) errors.push(err('UNKNOWN_CLAIM_TYPE', 'The claim type is not in the allowed list.'));
    var d = dayNo(i.dateRaised), t = dayNo(c.today);
    if (t === null) errors.push(err('NO_TODAY', 'Today\'s date was not given.'));
    if (d === null) errors.push(err('BAD_DATE', 'The date raised is not a real date.'));
    else if (t !== null && d > t) errors.push(err('FUTURE_DATE', 'The date raised is after today.'));
    if (!isInt(i.amountPaise) || i.amountPaise <= 0 || i.amountPaise > CL_PAISE_MAX) errors.push(err('BAD_AMOUNT', 'The amount claimed must be a whole number of paise above zero.'));
    var ex = Array.isArray(c.existing) ? c.existing : [];
    for (var n = 0; n < ex.length; n++) {
      var o = ex[n];
      if (!o) continue;
      if (id && o.id && refKey(o.id) === refKey(id)) errors.push(err('DUPLICATE_ID', 'A claim with this id already exists.'));
      if (sref && o.serviceRef && refKey(o.serviceRef) === refKey(sref)) errors.push(err('DUPLICATE_REF', 'This service software reference is already on another claim.'));
      if (issueId && o.issueId && refKey(o.issueId) === refKey(issueId) && o.status !== 'REJECTED') errors.push(err('ISSUE_ALREADY_CLAIMED', 'This stock issue is already on an open or credited claim.'));
      if (!issueId && jobNo && part && o.status !== 'REJECTED' && o.jobNo && o.partCode && refKey(o.jobNo) === refKey(jobNo) && refKey(o.partCode) === refKey(part)) errors.push(err('JOB_PART_ALREADY_CLAIMED', 'This job and part already have a live claim. Give the stock issue id to claim it again.'));
    }
    if (errors.length) return { ok: false, errors: errors, claim: null };
    return { ok: true, errors: [], claim: {
      id: id, jobNo: jobNo, issueId: issueId, partCode: part, defectiveRef: defRef, claimType: type,
      dateRaised: i.dateRaised, serviceRef: sref, amountPaise: i.amountPaise, status: 'RAISED',
      creditedPaise: 0, creditNoteRef: '', dateClosed: null, rejectReason: '', history: [{ status: 'RAISED', date: i.dateRaised }]
    } };
  }

  // action: 'ACCEPT' | 'REJECT' | 'CREDIT'. data: {date, reason?, creditedPaise?, creditNoteRef?}
  // ctx: {today (required), existing: [all claims, to check that a credit note is not used twice]}
  function moveClaim(claim, action, data, ctx) {
    var d = data || {}, c = ctx || {}, errors = [];
    if (!claim || CL_STATUSES.indexOf(claim.status) < 0 || !Array.isArray(claim.history) || !claim.history.length) return { ok: false, errors: [err('BAD_CLAIM', 'The claim record is not valid.')], claim: null };
    var to = action === 'ACCEPT' ? 'ACCEPTED' : action === 'REJECT' ? 'REJECTED' : action === 'CREDIT' ? 'CREDITED' : null;
    if (!to) return { ok: false, errors: [err('BAD_ACTION', 'The action is not known.')], claim: null };
    if (CL_MOVES[claim.status].indexOf(to) < 0) return { ok: false, errors: [err('NOT_ALLOWED', 'A claim that is ' + claim.status + ' cannot move to ' + to + '.')], claim: null };
    var dn = dayNo(d.date), t = dayNo(c.today), last = dayNo(claim.history[claim.history.length - 1].date);
    if (t === null) errors.push(err('NO_TODAY', 'Today\'s date was not given.'));
    if (dn === null) errors.push(err('BAD_DATE', 'The date is not a real date.'));
    else {
      if (t !== null && dn > t) errors.push(err('FUTURE_DATE', 'The date is after today.'));
      if (last !== null && dn < last) errors.push(err('DATE_BEFORE_LAST_STEP', 'The date is before the last step of this claim.'));
    }
    var out = copy(claim);
    out.history = claim.history.concat([{ status: to, date: d.date }]);
    out.status = to;
    if (to === 'REJECTED') {
      var why = text(d.reason, 120);
      if (!why) errors.push(err('REASON_NEEDED', 'A rejection needs a short reason (up to 120 characters).'));
      out.rejectReason = why || ''; out.dateClosed = d.date;
    }
    if (to === 'CREDITED') {
      var cref = ref(d.creditNoteRef, CL_REF_MAX);
      if (!cref) errors.push(err('CREDIT_REF_NEEDED', 'A credit needs the credit-note reference (up to 40 characters, not starting with = + - or @).'));
      var noteTotal = d.creditNoteTotalPaise;
      // The balance of a credit note can only be checked against the other claims, so the list of claims is required.
      if (!Array.isArray(c.existing)) errors.push(err('NO_CLAIM_LIST', 'The list of claims is needed to check the credit note balance.'));
      if (!isInt(d.creditedPaise) || d.creditedPaise <= 0) errors.push(err('BAD_CREDIT', 'The credited amount must be a whole number of paise above zero.'));
      else if (d.creditedPaise > claim.amountPaise) errors.push(err('CREDIT_ABOVE_CLAIM', 'The credited amount is more than the amount claimed.'));
      if (cref) {
        // Owner decision given in chat, 2026-12-05: one credit note may cover several claims while it has a positive balance.
        var ex = Array.isArray(c.existing) ? c.existing : [], used = 0, stated = null, n;
        for (n = 0; n < ex.length; n++) {
          var o = ex[n];
          if (!o || !o.creditNoteRef || refKey(o.creditNoteRef) !== refKey(cref)) continue;
          if (o.id && claim.id && refKey(o.id) === refKey(claim.id)) continue;
          if (o.status === 'CREDITED' && isInt(o.creditedPaise)) used += o.creditedPaise;
          if (stated === null && isInt(o.creditNoteTotalPaise)) stated = o.creditNoteTotalPaise;
        }
        if (!isInt(noteTotal) || noteTotal <= 0 || noteTotal > CL_PAISE_MAX) errors.push(err('CREDIT_NOTE_TOTAL_NEEDED', 'The credit note needs its total amount in whole paise, above zero.'));
        else if (stated !== null && stated !== noteTotal) errors.push(err('CREDIT_NOTE_TOTAL_MISMATCH', 'This credit note was used before with a different total.'));
        else if (isInt(d.creditedPaise) && d.creditedPaise > 0 && d.creditedPaise > noteTotal - used) errors.push(err('CREDIT_NOTE_BALANCE_SHORT', 'The credit note does not have enough balance left.', { balancePaise: Math.max(0, noteTotal - used) }));
      }
      out.creditedPaise = isInt(d.creditedPaise) ? d.creditedPaise : 0; out.creditNoteRef = cref || ''; out.creditNoteTotalPaise = isInt(noteTotal) ? noteTotal : 0; out.dateClosed = d.date;
      out.shortPaise = claim.amountPaise - out.creditedPaise;
    }
    if (errors.length) return { ok: false, errors: errors, claim: null };
    return { ok: true, errors: [], claim: out };
  }

  // issues: [{issueId, jobNo, partCode, warranty:true}] stock issued as warranty. A rejected claim does not cover its issue.
  function findUnclaimed(issues, claims) {
    var covered = {}, list = Array.isArray(claims) ? claims : [], out = [], n;
    for (n = 0; n < list.length; n++) if (list[n] && list[n].issueId && list[n].status !== 'REJECTED') covered[refKey(list[n].issueId)] = true;
    var iss = Array.isArray(issues) ? issues : [];
    for (n = 0; n < iss.length; n++) {
      var x = iss[n];
      if (x && x.warranty === true && !covered[refKey(x.issueId)]) out.push({ issueId: x.issueId, jobNo: x.jobNo, partCode: x.partCode });
    }
    return out;
  }

  // oldParts: rows of the Phase 1 old-part register ({oldNo, state, claimRef} or {claimId}).
  // A part on a claim not yet settled (RAISED or ACCEPTED) must not be scrapped: claimable parts wait until the claim settles.
  // A row is matched to a claim by claimId = claim id, or by claimRef = the claim's service-software reference.
  function scrapBlocked(oldParts, claims) {
    var open = [], list = Array.isArray(claims) ? claims : [], n, out = [];
    for (n = 0; n < list.length; n++) if (list[n] && (list[n].status === 'RAISED' || list[n].status === 'ACCEPTED')) open.push(list[n]);
    var parts = Array.isArray(oldParts) ? oldParts : [];
    for (n = 0; n < parts.length; n++) {
      var p = parts[n];
      if (!p || (p.state !== 'SCRAP_PENDING' && p.state !== 'SCRAPPED')) continue;
      for (var k = 0; k < open.length; k++) {
        var byId = p.claimId && open[k].id && refKey(p.claimId) === refKey(open[k].id);
        var byRef = p.claimRef && open[k].serviceRef && refKey(p.claimRef) === refKey(open[k].serviceRef);
        if (byId || byRef) { out.push({ oldNo: p.oldNo, claimId: open[k].id, state: p.state }); break; }
      }
    }
    return out;
  }

  // Records whose money is not a whole number are skipped and counted in badRecords.
  function summarize(claims, today) {
    var t = dayNo(today), list = Array.isArray(claims) ? claims : [];
    var s = { counts: { RAISED: 0, ACCEPTED: 0, REJECTED: 0, CREDITED: 0 }, claimedPaise: 0, creditedPaise: 0, duePaise: 0, shortPaise: 0, openAge: { upTo30: 0, upTo60: 0, upTo90: 0, over90: 0 }, oldestOpenDays: null, badRecords: 0, creditNoteExcessPaise: 0, noToday: t === null };
    var noteUsed = Object.create(null);
    for (var n = 0; n < list.length; n++) {
      var c = list[n];
      if (!c || !Object.prototype.hasOwnProperty.call(s.counts, c.status)) { if (c) s.badRecords++; continue; }
      if (!isInt(c.amountPaise) || c.amountPaise <= 0 || (c.status === 'CREDITED' && (!isInt(c.creditedPaise) || c.creditedPaise < 0 || c.creditedPaise > c.amountPaise))) { s.badRecords++; continue; }
      s.counts[c.status]++;
      s.claimedPaise += c.amountPaise;
      if (c.status === 'CREDITED') {
        // A credit note is counted once: credits against one note never add up to more than the note's total.
        var counted = c.creditedPaise;
        if (c.creditNoteRef && isInt(c.creditNoteTotalPaise) && c.creditNoteTotalPaise > 0) {
          var nk = refKey(c.creditNoteRef), left = c.creditNoteTotalPaise - (noteUsed[nk] || 0);
          counted = Math.max(0, Math.min(c.creditedPaise, left));
          noteUsed[nk] = (noteUsed[nk] || 0) + counted;
          s.creditNoteExcessPaise += c.creditedPaise - counted;
        }
        s.creditedPaise += counted; s.shortPaise += c.amountPaise - counted;
      }
      if (c.status === 'RAISED' || c.status === 'ACCEPTED') {
        s.duePaise += c.amountPaise;
        var r = dayNo(c.dateRaised);
        if (t !== null && r !== null) {
          var age = t - r;
          if (s.oldestOpenDays === null || age > s.oldestOpenDays) s.oldestOpenDays = age;
          if (age <= CL_AGE_BUCKETS[0]) s.openAge.upTo30++; else if (age <= CL_AGE_BUCKETS[1]) s.openAge.upTo60++; else if (age <= CL_AGE_BUCKETS[2]) s.openAge.upTo90++; else s.openAge.over90++;
        }
      }
    }
    return s;
  }

  return { createClaim: createClaim, moveClaim: moveClaim, findUnclaimed: findUnclaimed, scrapBlocked: scrapBlocked, summarize: summarize, statuses: CL_STATUSES.slice() };
});
