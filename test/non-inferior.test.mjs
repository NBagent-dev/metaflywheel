// P618 judges for shouldAdoptNonInferior: the non-inferiority adoption gate used by
// L3-LIVE-002. What must hold:
//   · equal perfect arms pass (Adjusted Wald lower bound above -margin);
//   · the sample floor (minN=30 per arm) is a hard gate even when the bound is fine;
//   · a clearly worse challenger fails;
//   · margin is a real knob: the same data can fail at 0.10 and pass at 0.20;
//   · comparisons raise zCrit by Bonferroni and are reported;
//   · defaults are explicit: alpha=0.05, margin=0.10, minN=30, comparisons=1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldAdoptNonInferior, DEFAULT_NI_MARGIN, DEFAULT_NI_MIN_N
} from '../engine/modules/bandit.mjs';

test('① 双 30 全胜：非劣效成立（校正下界 > −0.10），默认参数明确', () => {
  const r = shouldAdoptNonInferior({ wins: 30, losses: 0 }, { wins: 30, losses: 0 });
  assert.equal(r.nonInferior, true);
  assert.equal(r.reason, 'ok');
  assert.deepEqual(r.gates, { sample: true, nonInferior: true });
  assert.equal(r.margin, 0.1);
  assert.equal(r.alpha, 0.05);
  assert.equal(r.alphaAdj, 0.05);
  assert.equal(r.comparisons, 1);
  assert.ok(Math.abs(r.zCrit - 1.6449) < 0.001);
  assert.ok(r.lower > -0.10 && r.lower < -0.05, 'lower=' + r.lower);
  assert.equal(r.adjusted.champion, 0.9688);
  assert.equal(r.adjusted.challenger, 0.9688);
  assert.equal(DEFAULT_NI_MARGIN, 0.10);
  assert.equal(DEFAULT_NI_MIN_N, 30);
});

test('② 样本门先于非劣效门：29+29 全胜即使下界允许也判 insufficient-sample', () => {
  const r = shouldAdoptNonInferior({ wins: 29, losses: 0 }, { wins: 29, losses: 0 });
  assert.equal(r.gates.sample, false);
  assert.equal(r.nonInferior, false);
  assert.equal(r.reason, 'insufficient-sample');
  assert.ok(r.lower > -0.10, 'adjusted lower bound would pass, but the sample gate must bite: ' + r.lower);
});

test('③ 明显更差 → not-noninferior（挑战者 20 胜 10 负 vs 现任 30 胜）', () => {
  const r = shouldAdoptNonInferior({ wins: 30, losses: 0 }, { wins: 20, losses: 10 });
  assert.equal(r.nonInferior, false);
  assert.equal(r.gates.nonInferior, false);
  assert.equal(r.reason, 'not-noninferior');
  assert.ok(r.lower < -0.10, 'lower=' + r.lower);
  assert.equal(r.rates.champion, 1);
  assert.ok(Math.abs(r.rates.challenger - 0.6667) < 0.001);
});

test('④ margin 是真正可调的边界（同数据：δ=0.20 过、δ=0.10 不过）', () => {
  const c = { wins: 30, losses: 0 }, ch = { wins: 28, losses: 2 };
  const narrow = shouldAdoptNonInferior(c, ch, { margin: 0.10 });
  const wide = shouldAdoptNonInferior(c, ch, { margin: 0.20 });
  assert.equal(narrow.nonInferior, false);
  assert.equal(wide.nonInferior, true);
  assert.equal(narrow.margin, 0.1);
  assert.equal(wide.margin, 0.2);
  assert.ok(narrow.lower < -0.10 && wide.lower > -0.20, 'lower=' + narrow.lower);
});

test('⑤ comparisons 按 Bonferroni 收紧 zCrit，并在返回值中如实报告', () => {
  const r = shouldAdoptNonInferior({ wins: 30, losses: 0 }, { wins: 30, losses: 0 }, { comparisons: 2 });
  assert.equal(r.comparisons, 2);
  assert.equal(r.alphaAdj, 0.025);
  assert.ok(Math.abs(r.zCrit - 1.96) < 0.001, 'zCrit=' + r.zCrit);
  assert.equal(r.nonInferior, true);
});
