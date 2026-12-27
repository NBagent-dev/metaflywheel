// P618 judges for the L3-LIVE-002 controlled task-batch harness. What must hold:
//   · the committed protocol is pre-registered: 60 tasks, 30/30 balanced in randomized pairs,
//     alpha=0.05, margin=0.10, minPerArm=30, single look, fixed hashes matching targets;
//   · before every task is verified the summary exposes progress only (no arm outcomes, no gate);
//   · with all 60 verified, a perfect tie is non-inferior and a worse challenger is not;
//   · duplicate / unknown result rows cannot inflate the count;
//   · the CLI round-trip works (init → next renders both lesson forms → verify all → report);
//   · results block re-init and a tampered frozen verifier record is rejected;
//   · the superseded L3-LIVE-001 protocol is kept intact apart from its supersession fields.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  evaluateBatch, pendingTasks, hashNormalizedText, DEFAULT_PROTOCOL_PATH
} from '../tools/live-test-batch.mjs';
import { formatReport } from '../tools/live-test-report.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BATCH = path.join(ROOT, 'tools', 'live-test-batch.mjs');
const OLD_PROTOCOL_PATH = path.join(ROOT, 'tools', 'live-tests', 'L3-LIVE-001.json');
const protocol = JSON.parse(fs.readFileSync(DEFAULT_PROTOCOL_PATH, 'utf8'));
const TASKS = protocol.taskBatch.tasks;
const TEND = Date.parse(protocol.window.maxWindowEnd);
const T0 = Date.parse(protocol.registeredAt);

function allResults(okFor) {
  return TASKS.map(function (t, i) {
    const ok = okFor ? !!okFor(t, i) : true;
    return { taskId: t.id, arm: t.arm, ok: ok, at: T0 + 1000 + i };
  });
}

test('① 预注册协议固定：60 任务、30/30 块随机平衡、δ=0.10、α=0.05、minN=30、目标哈希一致', () => {
  assert.equal(protocol.id, 'L3-LIVE-002');
  assert.equal(protocol.supersedes, 'L3-LIVE-001');
  assert.equal(TASKS.length, 60);
  const perArm = {};
  for (const t of TASKS) perArm[t.arm] = (perArm[t.arm] || 0) + 1;
  assert.deepEqual(perArm, { 'lesson-full': 30, 'lesson-compact': 30 });
  for (let b = 0; b < 30; b++) {
    assert.notEqual(TASKS[2 * b].arm, TASKS[2 * b + 1].arm, '每一对（块）必须一 full 一 compact');
  }
  assert.equal(protocol.analysis.alpha, 0.05);
  assert.equal(protocol.analysis.comparisons, 1);
  assert.equal(protocol.analysis.margin, 0.10);
  assert.equal(protocol.analysis.minPerArm, 30);
  assert.equal(protocol.analysis.singleLook, true);
  assert.ok(protocol.cost.compactChars < protocol.cost.fullChars);
  assert.equal(protocol.cost.fullChars - protocol.cost.compactChars, protocol.cost.savingChars);
  assert.equal(protocol.cost.savingCharsPerArm, protocol.cost.savingChars * 30);
  const ids = new Set();
  for (const t of TASKS) {
    assert.ok(!ids.has(t.id), '重复 task id ' + t.id);
    ids.add(t.id);
    assert.match(t.expectedSha256, /^[0-9a-f]{64}$/);
    assert.equal(t.expectedSha256, hashNormalizedText(t.target), '哈希与 target 不一致：' + t.id);
    assert.notEqual(t.initial, t.target);
    assert.ok(t.instruction && t.file);
  }
});

test('② 未完成：只报进度，不泄露分臂结果、不算判定；到期未完成 = inconclusive', () => {
  const partial = allResults().slice(0, 10);
  const r = evaluateBatch(protocol, partial, T0 + 5000);
  assert.equal(r.status, 'collecting');
  assert.equal(r.done, 10);
  assert.equal(r.total, 60);
  assert.equal(r.gate, null);
  assert.equal(r.outcomes, null);
  assert.ok(!('costAdvantage' in r));
  const late = evaluateBatch(protocol, partial, TEND + 1000);
  assert.equal(late.status, 'window-expired-incomplete');
  assert.equal(late.gate, null);
  assert.equal(late.outcomes, null);
  assert.equal(pendingTasks(protocol, partial).length, 50);
  assert.equal(pendingTasks(protocol, partial)[0].id, 'T11');
});

test('③ 60 条全部成功（30/30）：非劣效成立且成本占优 → ready-non-inferior', () => {
  const r = evaluateBatch(protocol, allResults(), T0 + 5000);
  assert.equal(r.status, 'ready-non-inferior');
  assert.equal(r.done, 60);
  assert.equal(r.gate.nonInferior, true);
  assert.equal(r.gate.gates.sample, true);
  assert.equal(r.gate.gates.nonInferior, true);
  assert.ok(r.gate.lower > -protocol.analysis.margin, 'lower=' + r.gate.lower);
  assert.equal(r.outcomes['lesson-full'].wins, 30);
  assert.equal(r.outcomes['lesson-full'].losses, 0);
  assert.equal(r.outcomes['lesson-compact'].wins, 30);
  assert.equal(r.costAdvantage, true);
  assert.equal(r.gate.margin, 0.1);
  assert.equal(r.gate.alpha, 0.05);
});

test('④ 挑战者 20 胜 10 负、现任 30 胜：非劣效不成立 → ready-not-non-inferior', () => {
  let seenCompact = 0;
  const results = allResults(function (t) {
    if (t.arm !== 'lesson-compact') return true;
    seenCompact += 1;
    return seenCompact <= 20;
  });
  const r = evaluateBatch(protocol, results, T0 + 5000);
  assert.equal(r.status, 'ready-not-non-inferior');
  assert.equal(r.gate.nonInferior, false);
  assert.equal(r.gate.reason, 'not-noninferior');
  assert.equal(r.outcomes['lesson-compact'].wins, 20);
  assert.equal(r.outcomes['lesson-compact'].losses, 10);
  assert.equal(r.outcomes['lesson-full'].wins, 30);
});

test('⑤ 重复 taskId 与未知 taskId 不能灌大已完成数', () => {
  const base = allResults();
  const padded = base.concat([base[0], base[1], { taskId: 'T99', arm: 'lesson-full', ok: false, at: T0 }]);
  const r = evaluateBatch(protocol, padded, T0 + 5000);
  assert.equal(r.done, 60);
  assert.equal(r.status, 'ready-non-inferior');
  assert.equal(r.outcomes['lesson-full'].wins, 30);
});

test('⑥ CLI 端到端：init → next（两种教训都渲染）→ 完成 60 个任务 → verify → report；重 init 被拒、篡改 frozen 被拒', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l3-live2-'));
  try {
    const triggers = path.join(tmp, 'triggers.json');
    fs.writeFileSync(triggers, JSON.stringify({
      triggers: [{
        trigger: 'edit-blocked', lesson: 'read before edit', evidence: 'history of failures',
        sedimentId: 'P000-M0'
      }]
    }), 'utf8');
    const run = function (args) {
      return spawnSync(process.execPath, [BATCH].concat(args), { encoding: 'utf8' });
    };
    let r = run(['init', '--protocol', DEFAULT_PROTOCOL_PATH, '--workdir', tmp]);
    assert.equal(r.status, 0, 'init failed: ' + r.stderr);
    assert.ok(fs.existsSync(path.join(tmp, 'frozen-verifiers.json')));
    assert.equal(fs.readdirSync(path.join(tmp, 'tasks')).length, 60);

    let n = run(['next', '--protocol', DEFAULT_PROTOCOL_PATH, '--workdir', tmp, '--count', '2', '--triggers', triggers]);
    assert.equal(n.status, 0, 'next failed: ' + n.stderr);
    assert.match(n.stdout, /失败纪律「edit-blocked」/);
    assert.match(n.stdout, /上次犯的时候/);

    for (const t of TASKS) fs.writeFileSync(path.join(tmp, t.file), t.target, 'utf8');
    let v = run(['verify', '--protocol', DEFAULT_PROTOCOL_PATH, '--workdir', tmp, '--count', '60']);
    assert.equal(v.status, 0, 'verify failed: ' + v.stderr);
    assert.match(v.stdout, /累计 60\/60/);
    const rows = fs.readFileSync(path.join(tmp, 'results.jsonl'), 'utf8').trim().split(/\r?\n/).map(JSON.parse);
    assert.equal(rows.length, 60);
    assert.ok(rows.every(function (x) { return x.ok === true; }));

    let rep = run(['report', '--protocol', DEFAULT_PROTOCOL_PATH, '--workdir', tmp, '--json']);
    assert.equal(rep.status, 0, 'report failed: ' + rep.stderr);
    const summary = JSON.parse(rep.stdout);
    assert.equal(summary.status, 'ready-non-inferior');
    assert.equal(summary.gate.nonInferior, true);

    let again = run(['init', '--protocol', DEFAULT_PROTOCOL_PATH, '--workdir', tmp]);
    assert.notEqual(again.status, 0, 'results 已存在时 init 必须拒绝');

    const fp = path.join(tmp, 'frozen-verifiers.json');
    const fr = JSON.parse(fs.readFileSync(fp, 'utf8'));
    fr.verifiers[0].expectedSha256 = '0'.repeat(64);
    fs.writeFileSync(fp, JSON.stringify(fr), 'utf8');
    let tampered = run(['verify', '--protocol', DEFAULT_PROTOCOL_PATH, '--workdir', tmp, '--count', '1']);
    assert.notEqual(tampered.status, 0, '被篡改的 frozen verifier 必须被拒绝');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('⑦ L3-LIVE-001 保留作记录并标注 superseded；旧报告给出废止提示', () => {
  const old = JSON.parse(fs.readFileSync(OLD_PROTOCOL_PATH, 'utf8'));
  assert.equal(old.status, 'superseded');
  assert.equal(old.supersededBy, 'L3-LIVE-002');
  assert.ok(old.supersededReason && old.supersededReason.length > 20);
  // original pre-registered terms are unchanged
  assert.equal(old.id, 'L3-LIVE-001');
  assert.equal(old.analysis.alpha, 0.05);
  assert.equal(old.analysis.minPerArm, 15);
  assert.equal(old.primaryContext, 'pwsh-inline-fail');
  assert.equal(old.arms.champion, 'lesson-full');
  const text = formatReport({
    minPerArm: 15,
    status: 'collecting',
    arms: { 'lesson-full': { settled: 0, open: 0 }, 'lesson-compact': { settled: 0, open: 0 } }
  }, old, { trialProvenance: 'natural' });
  assert.match(text, /superseded/i);
  assert.match(text, /已废止/);
});
