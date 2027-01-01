// P642 · Re-entry event — the first-class record of t / m / a / c / o.
//
// Why this exists (offline audit, 2027-01-01):
//   adopts    19: t/m/a/c filled, o = 0
//   hits     116: t/m/a filled, c = 0, o = 0
//   trials    13: o is exogenous, but t = 0 and c = 0
//   => not one record in the old ledger had t/m/a/c/o together.
//   The evidence chain was split across three ledgers by construction.
//
// This module makes the re-entry event its own record:
//   t  which old thought (sediment id / principal key / lesson)
//   m  the moment          -> at
//   a  which action / decision it entered  -> a
//   c  the counterfactual: what would have happened without it  -> c
//   o  the exogenous outcome  -> outcome { value, source, at, note }
//
// Hard rules (mirroring trials.mjs; each has a negative control in test/reentry.test.mjs):
//   ① open requires t, a and c — no counterfactual, no event.
//   ② close accepts only an exogenous source (user | verifier | tool | recurrence)
//     and a binary value. Self-report is not an outcome.
//   ③ a closed re-entry never reopens and never changes its outcome.
//   ④ bounded list (600); merged by id on restore; the closed copy wins over the open copy.
//
// Relation to adopt: adopt answers "was it really used before acting?" (and feeds the
// loop rate); a re-entry adds "what happened afterwards?". mpm_adopt auto-opens one
// re-entry (ref = adopt id) so the same t/a/c do not have to be typed twice.
import { normalizeOutcome } from './trials.mjs';

export const REENTRY_MAX = 600;

function s(v) { return (v === undefined || v === null) ? '' : String(v).trim(); }
function clip(v, n) { const x = s(v); return x.length > n ? x.slice(0, n) : x; }
function finite(v) { return (typeof v === 'number' && isFinite(v)); }

/** Normalize a re-entry. Required: t / a / c. An outcome is kept only if it is exogenous. */
export function normalizeReentry(e) {
  if (!e || typeof e !== 'object') return null;
  const t = clip(e.t, 300);
  const a = clip(e.a, 600);
  const c = clip(e.c, 1200);
  if (!t || !a || !c) return null;
  const at = finite(e.at) ? e.at : Date.now();
  const outcome = normalizeOutcome(e.outcome);
  const status = (outcome && e.status === 'closed') ? 'closed' : 'open';
  return {
    id: s(e.id) || ('R' + at.toString(36) + '-' + Math.random().toString(36).slice(2, 6)),
    at: at,
    t: t,
    a: a,
    c: c,
    ref: clip(e.ref, 120),
    claim: clip(e.claim, 300),
    status: status,
    closedAt: status === 'closed' ? (finite(e.closedAt) ? e.closedAt : outcome.at) : null,
    outcome: status === 'closed' ? outcome : null
  };
}

/** Open a re-entry. Rejects missing t/a/c and duplicate ids. */
export function openReentry(list, entry) {
  const arr = Array.isArray(list) ? list.slice() : [];
  const rec = normalizeReentry(Object.assign({}, entry, { status: 'open', outcome: null }));
  if (!rec) return { list: arr, entry: null, reason: 't / a / c are all required' };
  if (arr.some(function (x) { return x && x.id === rec.id; })) {
    return { list: arr, entry: null, reason: 'duplicate re-entry id' };
  }
  arr.push(rec);
  return { list: arr.length > REENTRY_MAX ? arr.slice(-REENTRY_MAX) : arr, entry: rec, reason: '' };
}

/** Close one re-entry with an exogenous outcome. No reopening, no overwriting an outcome. */
export function closeReentry(list, id, outcome) {
  const arr = Array.isArray(list) ? list.slice() : [];
  const o = normalizeOutcome(outcome);
  if (!o) return { list: arr, entry: null, reason: 'outcome must have source in user|verifier|tool|recurrence and binary value' };
  const key = s(id);
  const i = arr.findIndex(function (x) { return x && x.id === key; });
  if (i < 0) return { list: arr, entry: null, reason: 're-entry not found: ' + key };
  if (arr[i].status === 'closed') return { list: arr, entry: null, reason: 're-entry is already closed (an outcome is immutable)' };
  arr[i] = Object.assign({}, arr[i], { status: 'closed', closedAt: o.at, outcome: o });
  return { list: arr, entry: arr[i], reason: '' };
}

/** Merge two ledgers by id. If one copy is closed and the other is open, the closed copy wins. */
export function mergeReentries(a, b) {
  const map = new Map();
  const take = function (x) {
    const rec = normalizeReentry(x);
    if (!rec) return;
    const prev = map.get(rec.id);
    if (!prev) { map.set(rec.id, rec); return; }
    if (prev.status !== 'closed' && rec.status === 'closed') map.set(rec.id, rec);
  };
  for (const x of (Array.isArray(a) ? a : [])) take(x);
  for (const x of (Array.isArray(b) ? b : [])) take(x);
  const out = Array.from(map.values());
  out.sort(function (x, y) { return (x.at || 0) - (y.at || 0) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0); });
  return out.length > REENTRY_MAX ? out.slice(-REENTRY_MAX) : out;
}

/** Count re-entries by status and exogenous source. */
export function tallyReentries(list) {
  const arr = Array.isArray(list) ? list : [];
  const bySource = {};
  let open = 0, closed = 0;
  for (const raw of arr) {
    const r = normalizeReentry(raw);
    if (!r) continue;
    if (r.status === 'closed' && r.outcome) {
      closed += 1;
      bySource[r.outcome.source] = (bySource[r.outcome.source] || 0) + 1;
    } else {
      open += 1;
    }
  }
  return { total: open + closed, open: open, closed: closed, complete: closed, bySource: bySource };
}

function present(v) {
  if (typeof v === 'string') return v.trim().length > 0;
  if (typeof v === 'number') return finite(v) && v > 0;
  return !!(v && typeof v === 'object');
}

function coverage(name, list, pick) {
  const row = { name: name, n: 0, t: 0, m: 0, a: 0, c: 0, o: 0, tmac: 0, complete: 0 };
  for (const x of (Array.isArray(list) ? list : [])) {
    if (!x || typeof x !== 'object') continue;
    row.n += 1;
    const f = pick(x);
    for (const k of ['t', 'm', 'a', 'c', 'o']) if (present(f[k])) row[k] += 1;
    if (present(f.t) && present(f.m) && present(f.a) && present(f.c)) row.tmac += 1;
    if (present(f.t) && present(f.m) && present(f.a) && present(f.c) && present(f.o)) row.complete += 1;
  }
  return row;
}

/**
 * Read-only audit over existing ledgers. It never mutates the state.
 * The three legacy channels are reconstructed, not rewritten:
 *   adopts  -> t=sedimentId, m=at, a=forWhat, c=withoutIt, o=outcome (absent in the old ledger)
 *   hits    -> t=key, m=at, a=tool; myAction is a disposition, NOT a counterfactual
 *   trials  -> m=at, a=ctx/arm, o=outcome; no t and no c by construction
 *   reentries -> the native t/m/a/c/o record
 */
export function auditReentry(state) {
  const st = state || {};
  const channels = [
    coverage('adopts', st.adopts, function (x) {
      return { t: x.sedimentId, m: x.at, a: x.forWhat, c: x.withoutIt, o: x.outcome };
    }),
    coverage('hits', st.hits, function (x) {
      return { t: x.key, m: x.at, a: x.tool, c: '', o: x.outcome };
    }),
    coverage('trials', st.trials, function (x) {
      return { t: x.t, m: x.at, a: (x.ctx ? String(x.ctx) + '/' + String(x.arm || '') : ''), c: x.c, o: x.outcome };
    }),
    coverage('reentries', st.reentries, function (x) {
      return { t: x.t, m: x.at, a: x.a, c: x.c, o: x.outcome };
    })
  ];
  const legacyComplete = channels.slice(0, 3).reduce(function (n, r) { return n + r.complete; }, 0);
  const complete = channels.reduce(function (n, r) { return n + r.complete; }, 0);
  return { channels: channels, legacyComplete: legacyComplete, complete: complete };
}
