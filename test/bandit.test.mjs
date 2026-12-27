// L3 P608 · Selection judges — deterministic assignment, replayable sampling, hard promotion gates.
//
// Negative controls are the point: samples too small must never promote; a tiny apparent gain must
// not promote; a default arm must not move by luck. Without these, the "loop" only produces noise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ARMS, DEFAULT_EXPLORE, hash32, validateArms, assignArm, posterior, sampleBeta,
  pickThompson, twoProportionZ, probGreater, shouldPromote, normalCdf, normalInv, DEFAULT_ALPHA
} from '../engine/modules/bandit.mjs';

function mkRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('① validateArms：空 / 重复 / 超过 4 臂都拒；合法臂保留顺序（第一个是现任）', () => {
  assert.equal(validateArms([]).ok, false);
  assert.equal(validateArms(['A', 'A']).ok, false);
  assert.equal(validateArms(['A', 'B', 'C', 'D', 'E']).ok, false);
  assert.equal(MAX_ARMS, 4);
  const v = validateArms(['A', { id: 'B' }, ' C ']);
  assert.equal(v.ok, true);
  assert.deepEqual(v.ids, ['A', 'B', 'C']);
});

test('② 分臂可复现：同一 seed 永远同一臂；explore=0 恒现任；explore=1 恒挑战者；单臂不变', () => {
  const arms = ['champion', 'challenger'];
  for (let i = 0; i < 200; i++) {
    const seed = 'event-' + i;
    assert.equal(assignArm(seed, arms), assignArm(seed, arms), '同一 seed 分到了不同的臂');
  }
  for (let i = 0; i < 100; i++) {
    assert.equal(assignArm('e' + i, arms, 0), 'champion');
    assert.equal(assignArm('e' + i, arms, 1), 'challenger');
  }
  assert.equal(assignArm('x', ['solo'], 1), 'solo', '单臂没有挑战者可分');
  assert.equal(assignArm('x', [], 0.2), '', '非法臂表返回空而不是猜');
  assert.equal(assignArm('x', ['a', 'a'], 0.2), '');
});

test('③ 探索比例与分布：20% 默认 + 25% 实测落在合理区间；所有挑战者都能被抽到', () => {
  const N = 20000;
  let challenger = 0;
  for (let i = 0; i < N; i++) if (assignArm('s' + i, ['A', 'B']) === 'B') challenger += 1;
  const rate = challenger / N;
  assert.ok(Math.abs(rate - DEFAULT_EXPLORE) < 0.02, '默认探索比例偏离 20%：' + rate.toFixed(3));
  const arms = ['A', 'B', 'C', 'D'];
  const seen = { B: 0, C: 0, D: 0 };
  let ex = 0;
  for (let i = 0; i < N; i++) {
    const a = assignArm('q' + i, arms, 0.25);
    if (a !== 'A') { ex += 1; seen[a] += 1; }
  }
  assert.ok(Math.abs(ex / N - 0.25) < 0.02, 'explorePct=0.25 实测：' + (ex / N).toFixed(3));
  assert.ok(seen.B > 500 && seen.C > 500 && seen.D > 500, '有挑战者臂从未被抽到：' + JSON.stringify(seen));
  assert.equal(hash32('abc'), hash32('abc'));
  assert.notEqual(hash32('abc'), hash32('abd'));
});

test('④ 后验：Beta(1,1) 均匀先验；均值 (w+1)/(w+l+2)；垃圾输入按 0 处理', () => {
  assert.equal(posterior(0, 0).mean, 0.5);
  const p = posterior(3, 1);
  assert.equal(p.alpha, 4);
  assert.equal(p.beta, 2);
  assert.equal(p.mean, 4 / 6);
  assert.equal(p.n, 4);
  assert.equal(posterior(-5, 'x').n, 0);
});

test('⑤ Thompson 抽样：可注入 rng 复现；强优势臂稳定胜出；采样值在 [0,1]', () => {
  const arms = ['A', 'B'];
  const counts = { A: { wins: 60, losses: 1 }, B: { wins: 1, losses: 60 } };
  for (let seed = 1; seed <= 12; seed++) {
    const r = pickThompson(counts, arms, mkRng(seed));
    assert.equal(r.arm, 'A', '60 胜的臂在 seed=' + seed + ' 输给了 1 胜的臂');
    assert.equal(pickThompson(counts, arms, mkRng(seed)).arm, r.arm, '同一 rng 两次结果必须一致');
    for (const k of arms) assert.ok(r.samples[k] >= 0 && r.samples[k] <= 1, '采样越界');
  }
  // Beta(1,1) = 均匀：均值约为 0.5（宽松区间，防实现退化成常量）
  const rng = mkRng(12345);
  let sum = 0;
  for (let i = 0; i < 3000; i++) sum += sampleBeta(1, 1, rng);
  const mean = sum / 3000;
  assert.ok(mean > 0.46 && mean < 0.54, 'Beta(1,1) 均值异常：' + mean.toFixed(3));
  assert.equal(pickThompson({}, [], mkRng(1)).arm, '', '空臂表必须返回空');
});

test('⑥ 晋升门槛负控：样本不足绝不晋升（哪怕全胜）', () => {
  const r1 = shouldPromote({ wins: 5, losses: 0 }, { wins: 15, losses: 0 });
  assert.equal(r1.promote, false);
  assert.equal(r1.reason, 'insufficient-sample');
  assert.equal(r1.gates.sample, false);
  const r2 = shouldPromote({ wins: 10, losses: 5 }, { wins: 14, losses: 0 });
  assert.equal(r2.promote, false);
  assert.equal(r2.reason, 'insufficient-sample');
});

test('⑦ 晋升门槛负控：小差异不显著不晋升；挑战者更差更不晋升；相等不晋升', () => {
  const tiny = shouldPromote({ wins: 100, losses: 100 }, { wins: 103, losses: 97 });
  assert.equal(tiny.gates.sample, true);
  assert.equal(tiny.gates.better, true);
  assert.equal(tiny.promote, false, '3% 的表面优势不该晋升');
  assert.ok(tiny.reason === 'not-significant' || tiny.reason === 'low-probability');
  const worse = shouldPromote({ wins: 50, losses: 50 }, { wins: 30, losses: 70 });
  assert.equal(worse.promote, false);
  assert.ok(worse.z < 0);
  const equal = shouldPromote({ wins: 40, losses: 40 }, { wins: 40, losses: 40 });
  assert.equal(equal.promote, false);
  assert.equal(equal.gates.better, false);
});

test('⑧ 晋升门槛正控：样本足且显著更优才晋升（四道门都亮）', () => {
  const r = shouldPromote({ wins: 30, losses: 70 }, { wins: 50, losses: 50 });
  assert.equal(r.promote, true, JSON.stringify(r));
  assert.equal(r.reason, 'ok');
  assert.deepEqual(r.gates, { sample: true, better: true, z: true, prob: true });
  assert.ok(r.z > 2.5 && r.prob > 0.9);
  const n = shouldPromote({ wins: 29, losses: 0 }, { wins: 50, losses: 50 }, { minN: 30 });
  assert.equal(n.promote, false, 'minN 选项必须生效（现任 n=29 < 30）');
  assert.equal(n.reason, 'insufficient-sample');
  const m = shouldPromote({ wins: 30, losses: 70 }, { wins: 50, losses: 50 }, { margin: 0.4 });
  assert.equal(m.promote, false, 'margin 选项必须生效');
});

test('⑨ z / prob / normalCdf：方向正确、空样本为 null、CDF 末端正确', () => {
  assert.equal(twoProportionZ({ wins: 0, losses: 0 }, { wins: 5, losses: 5 }), null);
  assert.ok(twoProportionZ({ wins: 30, losses: 70 }, { wins: 50, losses: 50 }) > 0);
  assert.ok(twoProportionZ({ wins: 50, losses: 50 }, { wins: 30, losses: 70 }) < 0);
  assert.ok(Math.abs(normalCdf(0) - 0.5) < 1e-9);
  assert.ok(Math.abs(normalCdf(1.6449) - 0.95) < 1e-3, 'normalCdf(1.6449)=' + normalCdf(1.6449));
  assert.ok(probGreater({ wins: 30, losses: 70 }, { wins: 50, losses: 50 }) > 0.5);
  assert.ok(probGreater({ wins: 50, losses: 50 }, { wins: 30, losses: 70 }) < 0.5);
  assert.ok(Math.abs(probGreater({ wins: 0, losses: 0 }, { wins: 0, losses: 0 }) - 0.5) < 1e-9);
});

test('⑩ P614 显式 α 与多重比较：zCrit=Φ⁻¹(1-α/m)，旧宽松门槛会放过的边界被新门拦住', () => {
  assert.ok(Math.abs(normalInv(0.95) - 1.6449) < 1e-3, 'normalInv(0.95)=' + normalInv(0.95));
  assert.ok(Math.abs(normalInv(0.975) - 1.96) < 1e-3, 'normalInv(0.975)=' + normalInv(0.975));
  assert.equal(normalInv(0.5), 0);
  assert.equal(DEFAULT_ALPHA, 0.05);
  const d = shouldPromote({ wins: 30, losses: 70 }, { wins: 50, losses: 50 });
  assert.equal(d.promote, true);
  assert.equal(d.alpha, 0.05);
  assert.equal(d.comparisons, 1);
  assert.equal(d.alphaAdj, 0.05);
  assert.ok(Math.abs(d.zCrit - 1.6449) < 0.001);
  assert.equal(d.minProb, 0.95);
  const m2 = shouldPromote({ wins: 30, losses: 70 }, { wins: 50, losses: 50 }, { comparisons: 2 });
  assert.equal(m2.comparisons, 2);
  assert.equal(m2.alphaAdj, 0.025, 'm=2 时 α 必须减半');
  assert.ok(Math.abs(m2.zCrit - 1.96) < 0.001, 'm=2 时 zCrit 应为 Φ⁻¹(0.975)');
  assert.equal(m2.minProb, 0.975);
  // 边界：z=1.4213、P(优)=0.9223 —— 旧默认(1.2816/0.9)会晋升，显式 α=0.05 的新默认必须拒绝
  const c = { wins: 40, losses: 60 };
  const t = { wins: 50, losses: 50 };
  const legacy = shouldPromote(c, t, { minZ: 1.2816, minProb: 0.9 });
  const strict = shouldPromote(c, t);
  assert.equal(legacy.promote, true, '旧门槛本应通过（复现历史行为）');
  assert.equal(strict.promote, false, 'α=0.05 新门把 z=1.42 的边界放过了');
  assert.equal(strict.gates.z, false);
  assert.equal(strict.reason, 'not-significant');
});
