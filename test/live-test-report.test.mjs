// L3-LIVE-001 judges (P617): the read-only live-test report must be usable as the
// single pre-registered analysis path. What must hold:
//   · only auto-lesson, test-provenance, primary-context, registered-arm trials
//     opened inside the registered window are counted;
//   · while collecting, the report exposes counts only (no win/loss, no gate) —
//     the no-peeking rule of the pre-registration is structural;
//   · at the sample floor the gate is the real shouldPromote with the registered
//     alpha and comparisons; a pass and a tie fail differently;
//   · expiry before the floor is inconclusive, not a failed challenger;
//   · the protocol constants are fixed (alpha 0.05, m=1, minPerArm 15, primary
//     context, arm order).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { summarizeLiveTest, DEFAULT_PROTOCOL_PATH } from '../tools/live-test-report.mjs';

const protocol = JSON.parse(fs.readFileSync(DEFAULT_PROTOCOL_PATH, 'utf8'));
const T0 = Date.parse(protocol.registeredAt);
const TEND = Date.parse(protocol.window.maxWindowEnd);
let seq = 0;

function mk(arm, value, opts) {
  const o = opts || {};
  const t = {
    id: 'T' + (++seq),
    at: (o.at !== undefined) ? o.at : T0 + 60000,
    kind: (o.kind !== undefined) ? o.kind : 'auto-lesson',
    ctx: (o.ctx !== undefined) ? o.ctx : protocol.primaryContext,
    arm: arm,
    provenance: (o.prov !== undefined) ? o.prov : protocol.outcome.provenance,
    status: (value === null || value === undefined) ? 'open' : 'closed'
  };
  if (t.status === 'closed') t.outcome = { value: value, source: o.source || 'tool' };
  return t;
}

test('① 只计窗口内/test/auto-lesson/主上下文/登记臂；收集期不暴露分臂胜负', () => {
  const trials = [
    mk('lesson-full', 1),
    mk('lesson-compact', 1),
    mk('lesson-full', 1, { prov: 'natural' }),
    mk('lesson-full', 1, { ctx: 'edit-blocked' }),
    mk('lesson-full', 1, { kind: 'manual' }),
    mk('lesson-shown', 1),
    mk('lesson-full', null),
    mk('lesson-full', 1, { at: T0 - 1 }),
    mk('lesson-full', 1, { at: TEND + 1 })
  ];
  const r = summarizeLiveTest(trials, protocol, T0 + 3600000);
  assert.equal(r.status, 'collecting');
  assert.equal(r.gate, null);
  assert.equal(r.arms['lesson-full'].settled, 1);
  assert.equal(r.arms['lesson-full'].open, 1);
  assert.equal(r.arms['lesson-compact'].settled, 1);
  assert.equal(r.arms['lesson-full'].wins, undefined, '收集期泄露了分臂胜数');
  assert.equal(r.arms['lesson-compact'].losses, undefined, '收集期泄露了分臂负数');
});

test('② 两臂各 ≥15 已结算：过样本门且过全部四门 → ready-gate-passed', () => {
  const trials = [];
  for (let i = 0; i < 5; i++) trials.push(mk('lesson-full', 1));
  for (let i = 0; i < 10; i++) trials.push(mk('lesson-full', 0));
  for (let i = 0; i < 15; i++) trials.push(mk('lesson-compact', 1));
  const r = summarizeLiveTest(trials, protocol, T0 + 3600000);
  assert.equal(r.status, 'ready-gate-passed');
  assert.equal(r.gate.promote, true);
  assert.equal(r.gate.alpha, 0.05);
  assert.equal(r.gate.comparisons, 1);
  assert.equal(r.gate.alphaAdj, 0.05);
  assert.ok(Math.abs(r.gate.zCrit - 1.6449) < 0.001, 'zCrit=' + r.gate.zCrit);
  assert.equal(r.gate.minProb, 0.95);
  assert.equal(r.gate.gates.sample, true);
  assert.equal(r.arms['lesson-full'].wins, 5);
  assert.equal(r.arms['lesson-full'].losses, 10);
  assert.equal(r.arms['lesson-compact'].wins, 15);
});

test('③ 过样本门但两臂相同 → ready-gate-failed（not-better），并暴露分臂胜负', () => {
  const trials = [];
  for (let i = 0; i < 13; i++) trials.push(mk('lesson-full', 1));
  for (let i = 0; i < 2; i++) trials.push(mk('lesson-full', 0));
  for (let i = 0; i < 13; i++) trials.push(mk('lesson-compact', 1));
  for (let i = 0; i < 2; i++) trials.push(mk('lesson-compact', 0));
  const r = summarizeLiveTest(trials, protocol, T0 + 3600000);
  assert.equal(r.status, 'ready-gate-failed');
  assert.equal(r.gate.promote, false);
  assert.equal(r.gate.reason, 'not-better');
  assert.equal(r.gate.gates.better, false);
  assert.equal(r.arms['lesson-full'].wins, 13);
  assert.equal(r.arms['lesson-compact'].losses, 2);
});

test('④ 未达样本门而窗口到期 → window-expired-inconclusive；窗口后的试次不计', () => {
  const trials = [];
  for (let i = 0; i < 14; i++) trials.push(mk('lesson-full', 1));
  for (let i = 0; i < 14; i++) trials.push(mk('lesson-compact', 1));
  trials.push(mk('lesson-full', 1, { at: TEND + 5 }));
  const r = summarizeLiveTest(trials, protocol, TEND + 1000);
  assert.equal(r.status, 'window-expired-inconclusive');
  assert.equal(r.windowExpired, true);
  assert.equal(r.gate, null);
  assert.equal(r.arms['lesson-full'].settled, 14, '窗口外试次被错误计入');
  assert.equal(r.arms['lesson-compact'].settled, 14);
  assert.equal(r.arms['lesson-full'].wins, undefined, '未达样本门却泄露了胜负');
});

test('⑤ 样本门在窗口内已达到：即使 now 在到期后仍判 ready，而不是 inconclusive', () => {
  const trials = [];
  for (let i = 0; i < 10; i++) trials.push(mk('lesson-full', 1, { at: TEND - 1000 }));
  for (let i = 0; i < 5; i++) trials.push(mk('lesson-full', 0, { at: TEND - 1000 }));
  for (let i = 0; i < 15; i++) trials.push(mk('lesson-compact', 1, { at: TEND - 1000 }));
  const r = summarizeLiveTest(trials, protocol, TEND + 1000);
  assert.equal(r.status, 'ready-gate-passed');
  assert.equal(r.windowExpired, true);
});

test('⑥ 预注册常量固定：α=0.05、m=1、minPerArm=15、主上下文、臂顺序与来源口径', () => {
  assert.equal(protocol.analysis.alpha, 0.05);
  assert.equal(protocol.analysis.comparisons, 1);
  assert.equal(protocol.analysis.minPerArm, 15);
  assert.equal(protocol.analysis.singleLook, true);
  assert.equal(protocol.primaryContext, 'pwsh-inline-fail');
  assert.equal(protocol.arms.champion, 'lesson-full');
  assert.equal(protocol.arms.challenger, 'lesson-compact');
  assert.equal(protocol.outcome.kind, 'auto-lesson');
  assert.equal(protocol.outcome.provenance, 'test');
  assert.deepEqual(protocol.outcome.sources, ['tool', 'recurrence']);
  assert.ok(T0 < TEND, 'registeredAt 必须早于窗口截止');
});
