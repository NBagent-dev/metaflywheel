// P614 · Offline mechanism-scale judge — deterministic synthetic events, no ledger I/O.
//
// Scope: this tests the MECHANISM at scale (arm assignment ratio, null false-promotion
// rate under explicit alpha, Bonferroni family control, power). It is not a live trial and
// never writes flywheel.json; no synthetic outcome is ever added to the online ledger.
//
// Scales (all deterministic, seeded):
//   · 100,000 arm-assignment events through the real chooseLessonArm.
//   · 100,000 Monte-Carlo replicates per scenario (each replicate = n binomial outcomes
//     per arm) through the real shouldPromote. That is >10^7 synthetic outcomes in total.
//   · The tail probabilities of the gate under the null are checked against alpha=0.05
//     (with a Monte-Carlo tolerance); the Bonferroni m=2 scenario against alpha/2=0.025.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseLessonArm } from '../engine/modules/triggers.mjs';
import { shouldPromote, DEFAULT_ALPHA, normalInv } from '../engine/modules/bandit.mjs';

const REPS = 100000;
const ALPHA = DEFAULT_ALPHA;

/** Deterministic mulberry32. */
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function binom(n, p, R) {
  let w = 0;
  for (let i = 0; i < n; i++) if (R() < p) w++;
  return w;
}

/** Empirical probability that shouldPromote promotes under true success rates pC / pT. */
function promotionRate(n, pC, pT, comparisons, seed) {
  const R = rng(seed);
  let pass = 0;
  for (let r = 0; r < REPS; r++) {
    const cw = binom(n, pC, R);
    const tw = binom(n, pT, R);
    const v = shouldPromote({ wins: cw, losses: n - cw }, { wins: tw, losses: n - tw }, { alpha: ALPHA, comparisons: comparisons });
    if (v.promote) pass++;
  }
  return pass / REPS;
}

function pct(x) { return (x * 100).toFixed(2) + '%'; }

test('① 分臂比例（100,000 个种子）：full≈80%、compact≈20%，无 legacy；同种子可复跑', () => {
  const N = 100000;
  const state = { policy: { arms: ['lesson-full', 'lesson-compact'] } };
  let full = 0, compact = 0, legacy = 0;
  for (let i = 0; i < N; i++) {
    const a = chooseLessonArm(state, 'pwsh-inline-fail|pwsh|' + i);
    if (a === 'lesson-full') full++;
    else if (a === 'lesson-compact') compact++;
    else if (a === 'lesson-shown') legacy++;
    else assert.fail('分到未登记臂：' + a);
  }
  assert.equal(full + compact + legacy, N);
  assert.equal(legacy, 0, '登记两臂后不应回退 legacy：' + legacy);
  assert.ok(Math.abs(full / N - 0.8) < 0.01, 'full 比例偏离 80%：' + pct(full / N));
  assert.ok(Math.abs(compact / N - 0.2) < 0.01, 'compact 比例偏离 20%：' + pct(compact / N));
  assert.equal(chooseLessonArm(state, 'repeat|1'), chooseLessonArm(state, 'repeat|1'), '同种子分臂不可复现');
  assert.equal(chooseLessonArm({}, 'repeat|1'), 'lesson-shown', '无策略时 legacy 回退失效');
});

test('② 零假设误晋升率（100,000 次/情景）：显式 α=0.05 下各样本量均 ≤ α+容差', () => {
  for (const n of [15, 30, 100, 300]) {
    const rate = promotionRate(n, 0.90, 0.90, 1, 1000 + n);
    assert.ok(rate <= ALPHA + 0.005, 'n=' + n + ' 的误晋升率 ' + pct(rate) + ' 超过 α+容差');
  }
  // 对照：旧默认 minZ=1.2816/minProb=0.9 在 n=300 的零假设误晋升率应显著高于 α（历史问题）
  const R = rng(4242);
  let legacyPass = 0;
  for (let r = 0; r < 20000; r++) {
    const cw = binom(300, 0.90, R);
    const tw = binom(300, 0.90, R);
    const v = shouldPromote({ wins: cw, losses: 300 - cw }, { wins: tw, losses: 300 - tw }, { minZ: 1.2816, minProb: 0.9 });
    if (v.promote) legacyPass++;
  }
  assert.ok(legacyPass / 20000 > 0.075, '旧口径的 10% 误报没有被复现：' + pct(legacyPass / 20000));
});

test('③ Bonferroni 多重比较：m=2 的阈值来自 α/2、零假设误晋升率 ≤ α/2+容差且比 m=1 更严', () => {
  const rOne = promotionRate(300, 0.90, 0.90, 1, 1300);
  const rTwo = promotionRate(300, 0.90, 0.90, 2, 2300);
  assert.ok(rTwo <= ALPHA / 2 + 0.008, 'm=2 误晋升率 ' + pct(rTwo) + ' 超过 α/2+容差');
  assert.ok(rTwo < rOne, 'm=2 的误晋升率没有低于 m=1：' + pct(rTwo) + ' vs ' + pct(rOne));
  const v = shouldPromote({ wins: 15, losses: 15 }, { wins: 15, losses: 15 }, { comparisons: 2 });
  assert.equal(v.alphaAdj, 0.025);
  assert.ok(Math.abs(v.zCrit - normalInv(1 - ALPHA / 2)) < 0.001);
  assert.ok(Math.abs(v.minProb - (1 - ALPHA / 2)) < 1e-9);
});

test('④ 功效（100,000 次/情景）：随 n 上升；n=300 时 +5pp ≥ 0.68、+10pp ≥ 0.95', () => {
  const p5_15 = promotionRate(15, 0.90, 0.95, 1, 3015);
  const p5_300 = promotionRate(300, 0.90, 0.95, 1, 3300);
  const p10_15 = promotionRate(15, 0.85, 0.95, 1, 4015);
  const p10_300 = promotionRate(300, 0.85, 0.95, 1, 4300);
  assert.ok(p5_300 > p5_15 + 0.5, '+5pp 功效没有随 n 显著上升：' + pct(p5_15) + ' → ' + pct(p5_300));
  assert.ok(p5_300 >= 0.68, 'n=300/+5pp 功效过低：' + pct(p5_300));
  assert.ok(p10_300 >= 0.95, 'n=300/+10pp 功效过低：' + pct(p10_300));
  assert.ok(p10_300 > p10_15 + 0.5, '+10pp 功效没有随 n 显著上升：' + pct(p10_15) + ' → ' + pct(p10_300));
});

test('⑤ 可复跑：固定种子的 2,000 次子模拟两次调用产生完全相同结果', () => {
  const N = 2000;
  function small(seed) {
    const R = rng(seed);
    let pass = 0;
    for (let r = 0; r < N; r++) {
      const cw = binom(30, 0.90, R);
      const tw = binom(30, 0.95, R);
      if (shouldPromote({ wins: cw, losses: 30 - cw }, { wins: tw, losses: 30 - tw }).promote) pass++;
    }
    return pass;
  }
  assert.equal(small(777), small(777));
});
