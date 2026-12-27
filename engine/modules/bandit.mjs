// L3 · Selection under a frozen model — deterministic arms, Thompson sampling, hard promotion gates.
//
// What this is NOT: an optimizer that changes model weights. The policy is the frozen LLM plus the
// context the engine assembles; a "trial" is one exposure of an arm in a context, with an exogenous
// outcome recorded in trials.mjs. This module only answers two questions:
//   ① which arm should this event get?      → assignArm (deterministic by hash of the event id)
//   ② has a challenger earned promotion?    → shouldPromote (hard gates, default arm never moves
//                                              just because a few trials went its way)
//
// Design rules (each with a negative control in test/bandit.test.mjs):
//   · arm[0] is the incumbent. Exploration only ever picks a challenger.
//   · exploration fraction is clamped to [0,1]; 0 = always incumbent, 1 = always challenger.
//   · small samples never promote: minN per arm, a positive margin, a z gate AND a posterior gate.
//   · all randomness in tests is injected (rng), so a verdict can be replayed.
//   · at most 4 arms: more arms means each arm gets too few trials to ever clear the gates.

export const MAX_ARMS = 4;
export const DEFAULT_EXPLORE = 0.2;
// ★P614：晋升门的显式显著性水平。默认 0.05，按挑战者数 m 做 Bonferroni 校正（每门 α/m）。
export const DEFAULT_ALPHA = 0.05;

/** FNV-1a 32-bit. Stable across platforms; used for deterministic arm assignment. */
export function hash32(str) {
  const s = (str === undefined || str === null) ? '' : String(str);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function armId(a) {
  if (typeof a === 'string') return a.trim();
  if (a && typeof a === 'object' && a.id !== undefined && a.id !== null) return String(a.id).trim();
  return '';
}

function nonnegCount(v) {
  const n = Number(v);
  return (isFinite(n) && n > 0) ? Math.floor(n) : 0;
}

function round4(x) { return (typeof x === 'number' && isFinite(x)) ? Math.round(x * 10000) / 10000 : null; }

/** Validate an arm list. Returns the normalized ids; rejects >MAX_ARMS, duplicates, empties. */
export function validateArms(arms) {
  const ids = (Array.isArray(arms) ? arms : []).map(armId).filter(function (x) { return x.length > 0; });
  if (!ids.length) return { ok: false, ids: [], reason: 'at least one arm is required' };
  if (ids.length > MAX_ARMS) return { ok: false, ids: ids, reason: 'at most ' + MAX_ARMS + ' arms' };
  if (new Set(ids).size !== ids.length) return { ok: false, ids: ids, reason: 'arm ids must be unique' };
  if (ids.some(function (x) { return x.length > 40; })) return { ok: false, ids: ids, reason: 'arm id too long (max 40)' };
  return { ok: true, ids: ids, reason: '' };
}

/**
 * Deterministic assignment for one event.
 * @param {string|number} seed event id (stable across replays)
 * @param {Array<string|{id:string}>} arms arm[0] = incumbent / champion
 * @param {number} [explorePct] exploration fraction in [0,1]; default 0.2
 * @returns {string} chosen arm id, or '' if the arm list is invalid
 */
export function assignArm(seed, arms, explorePct) {
  const v = validateArms(arms);
  if (!v.ok) return '';
  const ids = v.ids;
  if (ids.length === 1) return ids[0];
  const p = (typeof explorePct === 'number' && isFinite(explorePct))
    ? Math.max(0, Math.min(1, explorePct)) : DEFAULT_EXPLORE;
  const h = hash32(seed);
  const explore = (h % 10000) < Math.floor(p * 10000);
  if (!explore) return ids[0];
  const h2 = hash32(String(seed) + '#challenger');
  return ids[1 + (h2 % (ids.length - 1))];
}

/** Beta-Bernoulli posterior for one arm: uniform prior Beta(1,1). */
export function posterior(wins, losses) {
  const w = nonnegCount(wins), l = nonnegCount(losses);
  const alpha = w + 1, beta = l + 1;
  return { wins: w, losses: l, n: w + l, alpha: alpha, beta: beta, mean: alpha / (alpha + beta) };
}

// ── Gamma / Beta sampling (Marsaglia–Tsang); rng must return [0,1) ───────────
function rand(rng) {
  const u = Number(rng());
  if (!(u >= 0 && u < 1)) return 0;
  return u;
}

export function gammaSample(shape, rng) {
  const R = (typeof rng === 'function') ? rng : Math.random;
  const a = Number(shape);
  if (!(a > 0)) return 0;
  if (a < 1) {
    const u = Math.max(rand(R), 1e-12);
    return gammaSample(a + 1, R) * Math.pow(u, 1 / a);
  }
  const d = a - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (let iter = 0; iter < 1000; iter++) {
    let x = 0, v = 0;
    do {
      const u1 = Math.max(rand(R), 1e-12), u2 = rand(R);
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rand(R);
    if (u < 1 - 0.0331 * x * x * x * x) return d * v;
    if (Math.log(Math.max(u, 1e-12)) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
  return d;
}

export function sampleBeta(alpha, beta, rng) {
  const a = Number(alpha), b = Number(beta);
  if (!(a > 0) || !(b > 0)) return 0.5;
  const x = gammaSample(a, rng);
  const y = gammaSample(b, rng);
  if (!(x + y > 0)) return 0.5;
  return x / (x + y);
}

/**
 * Thompson sampling over arms given { arm: {wins, losses} }.
 * @returns {{arm:string, sample:number|null, samples:object}}
 */
export function pickThompson(counts, arms, rng) {
  const v = validateArms(arms);
  if (!v.ok) return { arm: '', sample: null, samples: {} };
  const R = (typeof rng === 'function') ? rng : Math.random;
  const samples = {};
  let best = '', bestSample = -1;
  for (const id of v.ids) {
    const c = (counts && counts[id]) || {};
    const s = sampleBeta(nonnegCount(c.wins) + 1, nonnegCount(c.losses) + 1, R);
    samples[id] = round4(s);
    if (s > bestSample) { bestSample = s; best = id; }
  }
  return { arm: best, sample: round4(bestSample), samples: samples };
}

// ── Significance gates ──────────────────────────────────────────────────────
/** Standard normal CDF via A&S 7.1.26 (max abs error ~1.5e-7). */
export function normalCdf(z) {
  if (typeof z !== 'number' || !isFinite(z)) return 0.5;
  const sign = z < 0 ? -1 : 1;
  // Φ(z) = ½(1 + erf(z/√2)) — the division by √2 is part of the identity, not an optimization.
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

/**
 * Inverse standard normal CDF (Acklam rational approximation, ~1e-9 accuracy).
 * ★P614: needed to turn an explicit alpha into a z threshold (z = Φ⁻¹(1-α/m)).
 */
export function normalInv(p) {
  const x = Number(p);
  if (!(x > 0) || !(x < 1)) return x <= 0 ? -Infinity : Infinity;
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02,
    1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02,
    6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00,
    -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00,
    3.754408661907416e+00];
  const plow = 0.02425;
  let q, r;
  if (x < plow) {
    q = Math.sqrt(-2 * Math.log(x));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (x > 1 - plow) {
    q = Math.sqrt(-2 * Math.log(1 - x));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  q = x - 0.5;
  r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
    / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** One-sided two-proportion z (pooled). challenger - champion. null if either arm has no trials. */
export function twoProportionZ(champion, challenger) {
  const c = posterior(champion && champion.wins, champion && champion.losses);
  const ch = posterior(challenger && challenger.wins, challenger && challenger.losses);
  if (!c.n || !ch.n) return null;
  const p1 = c.wins / c.n, p2 = ch.wins / ch.n;
  const pooled = (c.wins + ch.wins) / (c.n + ch.n);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / c.n + 1 / ch.n));
  if (!(se > 0)) return 0;
  return (p2 - p1) / se;
}

/** Normal approximation to P(Beta(a_ch,b_ch) > Beta(a_c,b_c)). Reported, never the only gate. */
export function probGreater(champion, challenger) {
  const c = posterior(champion && champion.wins, champion && champion.losses);
  const ch = posterior(challenger && challenger.wins, challenger && challenger.losses);
  const vc = (c.alpha * c.beta) / (Math.pow(c.alpha + c.beta, 2) * (c.alpha + c.beta + 1));
  const vh = (ch.alpha * ch.beta) / (Math.pow(ch.alpha + ch.beta, 2) * (ch.alpha + ch.beta + 1));
  const sd = Math.sqrt(vc + vh);
  if (!(sd > 0)) return 0.5;
  return normalCdf((ch.mean - c.mean) / sd);
}

/**
 * Promotion gate. Returns a verdict plus the four gates that produced it.
 * ★P614: significance is explicit and family-wise controlled:
 *   α (default 0.05) is divided by the number of challengers tested as a family
 *   (comparisons, alias familySize; the policy tool passes arms.length - 1).
 *   z must reach Φ⁻¹(1 - α/m) and P(better) must reach 1 - α/m.
 *   minZ / minProb can still be passed explicitly for replay or experiments.
 * Negative controls: n < minN ⇒ never; tiny better rate ⇒ z/prob gates hold it back.
 */
export function shouldPromote(champion, challenger, opts) {
  const o = Object.assign({ minN: 15, margin: 0 }, opts || {});
  const rawM = (o.comparisons !== undefined && o.comparisons !== null) ? o.comparisons : o.familySize;
  const comparisons = Math.max(1, Math.floor(Number(rawM) || 1));
  const rawAlpha = Number(o.alpha);
  const alpha = (isFinite(rawAlpha) && rawAlpha > 0 && rawAlpha < 1) ? rawAlpha : DEFAULT_ALPHA;
  const alphaAdj = alpha / comparisons;
  const zCrit = (typeof o.minZ === 'number' && isFinite(o.minZ)) ? o.minZ : normalInv(1 - alphaAdj);
  const minProb = (typeof o.minProb === 'number' && isFinite(o.minProb)) ? o.minProb : (1 - alphaAdj);
  const c = posterior(champion && champion.wins, champion && champion.losses);
  const ch = posterior(challenger && challenger.wins, challenger && challenger.losses);
  const z = twoProportionZ(champion, challenger);
  const prob = probGreater(champion, challenger);
  const diff = ch.mean - c.mean;
  const gates = {
    sample: c.n >= o.minN && ch.n >= o.minN,
    better: diff > o.margin,
    z: z !== null && z >= zCrit,
    prob: prob !== null && prob >= minProb
  };
  let promote = true, reason = 'ok';
  if (!gates.sample) { promote = false; reason = 'insufficient-sample'; }
  else if (!gates.better) { promote = false; reason = 'not-better'; }
  else if (!gates.z) { promote = false; reason = 'not-significant'; }
  else if (!gates.prob) { promote = false; reason = 'low-probability'; }
  return {
    promote: promote, reason: reason, gates: gates,
    n: { champion: c.n, challenger: ch.n },
    means: { champion: round4(c.mean), challenger: round4(ch.mean) },
    diff: round4(diff),
    z: z === null ? null : round4(z),
    prob: round4(prob),
    alpha: round4(alpha),
    alphaAdj: round4(alphaAdj),
    comparisons: comparisons,
    zCrit: round4(zCrit),
    minProb: round4(minProb)
  };
}

// ★P618：非劣效采用门（受控任务批 L3-LIVE-002 用）——不是「挑战者严格更好」，
// 而是「挑战者不差于现任超过 margin」。方法：Agresti–Caffo 校正 Wald
// （每臂各 +1 成功 +1 失败，避免零事件/全胜时 SE=0 的退化），单侧下界：
//   diff = p̃_ch − p̃_c, SE = sqrt(p̃_c(1−p̃_c)/ñ_c + p̃_ch(1−p̃_ch)/ñ_ch)
//   lower = diff − z(1−α/m)·SE；非劣效 iff 每臂 n ≥ minN 且 lower > −margin。
export const DEFAULT_NI_MARGIN = 0.10;
export const DEFAULT_NI_MIN_N = 30;

export function shouldAdoptNonInferior(champion, challenger, opts) {
  const o = Object.assign({ minN: DEFAULT_NI_MIN_N, margin: DEFAULT_NI_MARGIN }, opts || {});
  const rawMargin = Number(o.margin);
  const margin = (isFinite(rawMargin) && rawMargin > 0 && rawMargin < 1) ? rawMargin : DEFAULT_NI_MARGIN;
  const rawM = (o.comparisons !== undefined && o.comparisons !== null) ? o.comparisons : o.familySize;
  const comparisons = Math.max(1, Math.floor(Number(rawM) || 1));
  const rawAlpha = Number(o.alpha);
  const alpha = (isFinite(rawAlpha) && rawAlpha > 0 && rawAlpha < 1) ? rawAlpha : DEFAULT_ALPHA;
  const alphaAdj = alpha / comparisons;
  const zCrit = normalInv(1 - alphaAdj);
  const c = posterior(champion && champion.wins, champion && champion.losses);
  const ch = posterior(challenger && challenger.wins, challenger && challenger.losses);
  const rawRate = function (p) { const n = p.n; return n > 0 ? p.wins / n : null; };
  // Agresti–Caffo adjustment: add one success and one failure per arm.
  const nc = c.n + 2, nch = ch.n + 2;
  const pc = (c.wins + 1) / nc, pch = (ch.wins + 1) / nch;
  const diff = pch - pc;
  const se = Math.sqrt(pc * (1 - pc) / nc + pch * (1 - pch) / nch);
  const lower = diff - zCrit * se;
  const z = (diff + margin) / se;
  const sample = c.n >= o.minN && ch.n >= o.minN;
  const gates = { sample: sample, nonInferior: lower > -margin };
  let nonInferior = true, reason = 'ok';
  if (!sample) { nonInferior = false; reason = 'insufficient-sample'; }
  else if (!gates.nonInferior) { nonInferior = false; reason = 'not-noninferior'; }
  const rc = rawRate(c), rch = rawRate(ch);
  return {
    nonInferior: nonInferior, reason: reason, gates: gates,
    n: { champion: c.n, challenger: ch.n },
    rates: { champion: rc === null ? null : round4(rc), challenger: rch === null ? null : round4(rch) },
    adjusted: { champion: round4(pc), challenger: round4(pch) },
    diff: round4(diff),
    se: round4(se),
    lower: round4(lower),
    z: round4(z),
    margin: round4(margin),
    alpha: round4(alpha),
    alphaAdj: round4(alphaAdj),
    comparisons: comparisons,
    zCrit: round4(zCrit)
  };
}
