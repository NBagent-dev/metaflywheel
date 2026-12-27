// L3 · Trial ledger — one choice → one outcome.
//
// Why this exists:
//   The ledger so far records *state* (problems, sediments, hits, adopts), never *trials*.
//   A decision (which arm was active, what was shown, what happened afterwards) had no id
//   that tied the decision to its outcome. Without trials there is no credit assignment
//   and therefore no outer reinforcement-learning loop — only bookkeeping.
//
// Hard rules (each one has a negative control in test/trials.test.mjs):
//   ① outcome.source must be exogenous: user | verifier | tool | recurrence.
//     Self-report is not a reward; "self" (or any other word) is rejected.
//   ② outcome.value is binary (0 or 1) in this version.
//   ③ a closed trial never reopens and never changes its outcome.
//   ④ bounded list; merged by id on restore; no silent loss of closed entries.

export const TRIALS_MAX = 600;
export const OUTCOME_SOURCES = Object.freeze(['user', 'verifier', 'tool', 'recurrence']);
// ★P614：试次来源。natural = 真实使用中发生；test = 验收/受控测试诱发，默认不计入晋升统计。
export const TRIAL_PROVENANCES = Object.freeze(['natural', 'test']);

function s(v) { return (v === undefined || v === null) ? '' : String(v).trim(); }
function clip(v, n) { const x = s(v); return x.length > n ? x.slice(0, n) : x; }

/** Normalize an outcome. Returns null unless the source is exogenous and the value is binary. */
export function normalizeOutcome(e) {
  if (!e || typeof e !== 'object') return null;
  const source = s(e.source);
  if (OUTCOME_SOURCES.indexOf(source) < 0) return null;
  const value = e.value;
  if (value !== 0 && value !== 1) return null;
  const at = (typeof e.at === 'number' && isFinite(e.at)) ? e.at : Date.now();
  return { value: value, source: source, at: at, note: clip(e.note, 300) };
}

/** Normalize a trial. Required: kind / ctx / arm. */
export function normalizeTrial(e) {
  if (!e || typeof e !== 'object') return null;
  const kind = clip(e.kind, 40);
  const ctx = clip(e.ctx, 80);
  const arm = clip(e.arm, 40);
  if (!kind || !ctx || !arm) return null;
  const rawProv = (e.provenance === undefined || e.provenance === null) ? '' : String(e.provenance).trim();
  const provenance = rawProv || 'natural';   // 旧记录（无字段）视为 natural
  if (TRIAL_PROVENANCES.indexOf(provenance) < 0) return null;
  const at = (typeof e.at === 'number' && isFinite(e.at)) ? e.at : Date.now();
  const outcome = normalizeOutcome(e.outcome);
  const status = (outcome && e.status === 'closed') ? 'closed' : 'open';
  return {
    id: s(e.id) || ('T' + at.toString(36) + '-' + Math.random().toString(36).slice(2, 6)),
    at: at,
    kind: kind,
    ctx: ctx,
    arm: arm,
    provenance: provenance,
    episode: clip(e.episode, 80),
    claim: clip(e.claim, 300),
    metric: clip(e.metric, 80),
    status: status,
    closedAt: status === 'closed' ? ((typeof e.closedAt === 'number' && isFinite(e.closedAt)) ? e.closedAt : outcome.at) : null,
    outcome: status === 'closed' ? outcome : null
  };
}

/** Open a trial. Rejects missing kind/ctx/arm and duplicate ids. */
export function openTrial(list, entry) {
  const arr = Array.isArray(list) ? list.slice() : [];
  const rec = normalizeTrial(Object.assign({}, entry, { status: 'open', outcome: null }));
  if (!rec) return { list: arr, entry: null, reason: 'kind / ctx / arm are all required' };
  if (arr.some(function (x) { return x && x.id === rec.id; })) {
    return { list: arr, entry: null, reason: 'duplicate trial id' };
  }
  arr.push(rec);
  return { list: arr.length > TRIALS_MAX ? arr.slice(-TRIALS_MAX) : arr, entry: rec, reason: '' };
}

/** Close one trial with an exogenous outcome. No reopening, no overwriting an outcome. */
export function closeTrial(list, id, outcome) {
  const arr = Array.isArray(list) ? list.slice() : [];
  const o = normalizeOutcome(outcome);
  if (!o) return { list: arr, entry: null, reason: 'outcome must have source in user|verifier|tool|recurrence and binary value' };
  const key = s(id);
  const i = arr.findIndex(function (x) { return x && x.id === key; });
  if (i < 0) return { list: arr, entry: null, reason: 'trial not found: ' + key };
  if (arr[i].status === 'closed') return { list: arr, entry: null, reason: 'trial is already closed (an outcome is immutable)' };
  arr[i] = Object.assign({}, arr[i], { status: 'closed', closedAt: o.at, outcome: o });
  return { list: arr, entry: arr[i], reason: '' };
}

/** Merge two ledgers by id. If one copy is closed and the other is open, the closed copy wins. */
export function mergeTrials(a, b) {
  const map = new Map();
  const take = function (x) {
    const rec = normalizeTrial(x);
    if (!rec) return;
    const prev = map.get(rec.id);
    if (!prev) { map.set(rec.id, rec); return; }
    if (prev.status !== 'closed' && rec.status === 'closed') map.set(rec.id, rec);
  };
  for (const x of (Array.isArray(a) ? a : [])) take(x);
  for (const x of (Array.isArray(b) ? b : [])) take(x);
  const out = Array.from(map.values());
  out.sort(function (x, y) { return (x.at || 0) - (y.at || 0) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0); });
  return out.length > TRIALS_MAX ? out.slice(-TRIALS_MAX) : out;
}

/**
 * Tally closed outcomes by (ctx, arm). Open trials are reported but never counted as wins/losses.
 * opts.provenance: undefined/'all' = every trial; 'natural' | 'test' = only that provenance.
 */
export function tallyTrials(list, opts) {
  const map = new Map();
  const arr = Array.isArray(list) ? list : [];
  const want = (opts && (opts.provenance === 'natural' || opts.provenance === 'test')) ? opts.provenance : 'all';
  for (const raw of arr) {
    const t = normalizeTrial(raw);
    if (!t) continue;
    if (want !== 'all' && t.provenance !== want) continue;
    const key = t.ctx + '\u0000' + t.arm;
    let row = map.get(key);
    if (!row) {
      row = { ctx: t.ctx, arm: t.arm, total: 0, open: 0, wins: 0, losses: 0, testCount: 0, bySource: {} };
      map.set(key, row);
    }
    row.total += 1;
    if (t.provenance === 'test') row.testCount += 1;
    if (t.status === 'closed' && t.outcome) {
      if (t.outcome.value === 1) row.wins += 1; else row.losses += 1;
      row.bySource[t.outcome.source] = (row.bySource[t.outcome.source] || 0) + 1;
    } else {
      row.open += 1;
    }
  }
  return Array.from(map.values()).sort(function (x, y) {
    return (y.wins + y.losses) - (x.wins + x.losses) || (x.ctx < y.ctx ? -1 : x.ctx > y.ctx ? 1 : 0) || (x.arm < y.arm ? -1 : 1);
  });
}

export function trialById(list, id) {
  const key = s(id);
  return (Array.isArray(list) ? list : []).find(function (x) { return x && x.id === key; }) || null;
}

/**
 * Counts object for the bandit: { arm: { wins, losses } } for one ctx.
 * ★P614: test-provenance trials are excluded by default (pass { includeTest: true } to audit).
 */
export function countsByArm(list, ctx, opts) {
  const includeTest = !!(opts && opts.includeTest);
  const out = {};
  for (const r of tallyTrials(list, { provenance: includeTest ? 'all' : 'natural' })) {
    if (ctx !== undefined && r.ctx !== ctx) continue;
    out[r.arm] = { wins: r.wins, losses: r.losses };
  }
  return out;
}
