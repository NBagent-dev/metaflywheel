// L3 P608 · Trial ledger judges — the unit of credit assignment, and its hard boundaries.
//
// Why this file exists: a trial is the first object in this repo that ties a *choice* to an
// *outcome*. If the boundaries below are soft, the outer RL loop is cosmetic:
//   ① self-reported reward must be rejected (source whitelist)
//   ② outcomes must be binary — no invented scores
//   ③ a closed trial is immutable (no re-scoring a loss into a win)
//   ④ merge must keep the closed copy (a restart must not reopen a closed trial)
//   ⑤ open trials never count as wins/losses
//   ⑥ bounded list, newest kept
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TRIALS_MAX, OUTCOME_SOURCES, TRIAL_PROVENANCES, normalizeOutcome, normalizeTrial, openTrial, closeTrial,
  mergeTrials, tallyTrials, trialById, countsByArm
} from '../engine/modules/trials.mjs';

test('① openTrial：kind / ctx / arm 缺一不可，重复 id 被拒', () => {
  for (const bad of [
    { ctx: 'c', arm: 'a' }, { kind: 'k', arm: 'a' }, { kind: 'k', ctx: 'c' }, {}
  ]) {
    const r = openTrial([], bad);
    assert.equal(r.entry, null, JSON.stringify(bad) + ' 缺必填却建档了');
    assert.ok(r.reason.length > 0, '拒绝必须给出原因');
  }
  const ok = openTrial([], { id: 't1', kind: 'failure', ctx: 'edit-blocked', arm: 'lesson', at: 1000 });
  assert.ok(ok.entry, '完整的试次必须能建档');
  assert.equal(ok.entry.status, 'open');
  assert.equal(ok.entry.outcome, null);
  const dup = openTrial(ok.list, { id: 't1', kind: 'x', ctx: 'y', arm: 'z' });
  assert.equal(dup.entry, null, '重复 id 不许覆盖已有试次');
  assert.equal(dup.list.length, 1);
});

test('② 外生来源白名单：user|verifier|tool|recurrence 才收，self/llm/空 一律拒', () => {
  for (const source of OUTCOME_SOURCES) {
    const o = normalizeOutcome({ source: source, value: 1, at: 5 });
    assert.ok(o, source + ' 是白名单来源却被拒');
    assert.equal(o.source, source);
  }
  for (const source of ['self', 'llm', 'model', 'user-reported', '', undefined, null, 'USER']) {
    assert.equal(normalizeOutcome({ source: source, value: 1 }), null, '非外生来源被收：' + String(source));
  }
  // 负控：白名单确实只有四个，不是"只要不是 self 就放行"
  assert.deepEqual(Array.from(OUTCOME_SOURCES), ['user', 'verifier', 'tool', 'recurrence']);
});

test('③ outcome.value 只能是 0 或 1（2 / true / "1" / 0.5 皆拒）', () => {
  for (const value of [2, -1, true, '1', '0', 0.5, null, undefined, NaN]) {
    assert.equal(normalizeOutcome({ source: 'user', value: value }), null, '非法分值被收：' + String(value));
  }
  assert.equal(normalizeOutcome({ source: 'user', value: 0 }).value, 0);
  assert.equal(normalizeOutcome({ source: 'user', value: 1 }).value, 1);
});

test('④ 关闭不可逆：closed 不能重关、不能改分、不能重新 open', () => {
  const opened = openTrial([], { id: 't1', kind: 'failure', ctx: 'edit-blocked', arm: 'lesson', at: 1000 });
  const closed = closeTrial(opened.list, 't1', { source: 'tool', value: 0, at: 2000, note: '同错重犯' });
  assert.ok(closed.entry);
  assert.equal(closed.entry.status, 'closed');
  assert.equal(closed.entry.outcome.value, 0);
  assert.equal(closed.entry.closedAt, 2000);
  const again = closeTrial(closed.list, 't1', { source: 'user', value: 1, at: 3000 });
  assert.equal(again.entry, null, '已关闭的试次被再次关闭/改分');
  assert.equal(again.list[0].outcome.value, 0, '第二次 close 改掉了原来的结果');
  assert.equal(again.list[0].closedAt, 2000);
  const reopen = openTrial(again.list, { id: 't1', kind: 'x', ctx: 'y', arm: 'z' });
  assert.equal(reopen.entry, null, '已关闭的试次被重新打开');
  assert.equal(reopen.list.length, 1);
  assert.equal(closeTrial(again.list, 'no-such-id', { source: 'tool', value: 1 }).entry, null, '不存在的 id 必须拒');
});

test('⑤ merge：按 id 去重，closed 永远压过 open（两种合并顺序都测）', () => {
  const openCopy = normalizeTrial({ id: 't1', kind: 'failure', ctx: 'c', arm: 'a', at: 1000 });
  const closedCopy = normalizeTrial({
    id: 't1', kind: 'failure', ctx: 'c', arm: 'a', at: 1000, status: 'closed',
    outcome: { source: 'tool', value: 1, at: 1500 }
  });
  assert.equal(openCopy.status, 'open');
  assert.equal(closedCopy.status, 'closed');
  for (const pair of [[[openCopy], [closedCopy]], [[closedCopy], [openCopy]]]) {
    const m = mergeTrials(pair[0], pair[1]);
    assert.equal(m.length, 1, '同一 id 被合并成多条');
    assert.equal(m[0].status, 'closed', '重启把已关闭的试次变回 open');
    assert.equal(m[0].outcome.value, 1);
  }
  const m2 = mergeTrials([openCopy, closedCopy], []);
  assert.equal(m2.length, 1);
  assert.equal(m2[0].status, 'closed');
});

test('⑥ tally：open 不计分；按 ctx+arm 聚合；bySource 记来源', () => {
  const list = [
    normalizeTrial({ id: 'a', kind: 'k', ctx: 'c1', arm: 'A', at: 1, status: 'closed', outcome: { source: 'tool', value: 1, at: 2 } }),
    normalizeTrial({ id: 'b', kind: 'k', ctx: 'c1', arm: 'A', at: 3, status: 'closed', outcome: { source: 'user', value: 0, at: 4 } }),
    normalizeTrial({ id: 'c', kind: 'k', ctx: 'c1', arm: 'B', at: 5 }),
    normalizeTrial({ id: 'd', kind: 'k', ctx: 'c2', arm: 'A', at: 6, status: 'closed', outcome: { source: 'recurrence', value: 0, at: 7 } })
  ];
  const rows = tallyTrials(list);
  const get = function (ctx, arm) { return rows.find(function (r) { return r.ctx === ctx && r.arm === arm; }); };
  const c1A = get('c1', 'A');
  assert.equal(c1A.total, 2);
  assert.equal(c1A.wins, 1);
  assert.equal(c1A.losses, 1);
  assert.equal(c1A.open, 0);
  assert.deepEqual(c1A.bySource, { tool: 1, user: 1 });
  const c1B = get('c1', 'B');
  assert.equal(c1B.total, 1);
  assert.equal(c1B.open, 1, 'open 必须计入 open');
  assert.equal(c1B.wins + c1B.losses, 0, 'open 不许算进胜负');
  const c2A = get('c2', 'A');
  assert.equal(c2A.losses, 1);
  assert.deepEqual(c2A.bySource, { recurrence: 1 });
  assert.deepEqual(countsByArm(list, 'c1'), { A: { wins: 1, losses: 1 }, B: { wins: 0, losses: 0 } });
  assert.equal(trialById(list, 'c').id, 'c');
  assert.equal(trialById(list, 'zzz'), null);
});

test('⑦ 有界：超过上限时丢弃最旧、保留最新（不允许静默无限增长）', () => {
  const many = [];
  for (let i = 0; i < TRIALS_MAX + 5; i++) many.push({ id: 'T' + i, at: i + 1, kind: 'k', ctx: 'c', arm: 'a' });
  const merged = mergeTrials([], many);
  assert.equal(merged.length, TRIALS_MAX);
  assert.equal(merged[0].id, 'T5', '最旧的 5 条应被裁掉');
  assert.equal(merged[merged.length - 1].id, 'T' + (TRIALS_MAX + 4), '最新一条必须保留');
  // openTrial 也必须有界
  let list = [];
  for (let i = 0; i < TRIALS_MAX + 3; i++) list = openTrial(list, { id: 'O' + i, kind: 'k', ctx: 'c', arm: 'a', at: i + 1 }).list;
  assert.equal(list.length, TRIALS_MAX);
  assert.equal(list[list.length - 1].id, 'O' + (TRIALS_MAX + 2));
});

test('⑧ P614 来源隔离：默认 natural、test 可标、非法 provenance 拒；policy 统计默认排除 test', () => {
  assert.deepEqual(Array.from(TRIAL_PROVENANCES), ['natural', 'test']);
  const n0 = normalizeTrial({ id: 'n0', kind: 'k', ctx: 'c', arm: 'a', at: 1 });
  assert.equal(n0.provenance, 'natural', '缺 provenance 的旧记录必须默认 natural');
  const t1 = normalizeTrial({ id: 't1', kind: 'k', ctx: 'c', arm: 'a', at: 2, provenance: 'test' });
  assert.equal(t1.provenance, 'test');
  assert.equal(normalizeTrial({ id: 'bad', kind: 'k', ctx: 'c', arm: 'a', provenance: 'prod' }), null, '非法 provenance 必须拒');
  const list = [
    normalizeTrial({ id: 'n1', kind: 'k', ctx: 'c', arm: 'a', at: 10, status: 'closed', outcome: { source: 'tool', value: 1, at: 11 } }),
    normalizeTrial({ id: 'n2', kind: 'k', ctx: 'c', arm: 'a', at: 12, status: 'closed', outcome: { source: 'tool', value: 0, at: 13 } }),
    normalizeTrial({ id: 't1', kind: 'k', ctx: 'c', arm: 'a', at: 14, provenance: 'test', status: 'closed', outcome: { source: 'tool', value: 1, at: 15 } }),
    normalizeTrial({ id: 't2', kind: 'k', ctx: 'c', arm: 'a', at: 16, provenance: 'test', status: 'closed', outcome: { source: 'tool', value: 0, at: 17 } }),
    normalizeTrial({ id: 't3', kind: 'k', ctx: 'c', arm: 'a', at: 18, provenance: 'test', status: 'closed', outcome: { source: 'tool', value: 1, at: 19 } })
  ];
  assert.deepEqual(countsByArm(list, 'c'), { a: { wins: 1, losses: 1 } }, 'countsByArm 默认必须排除 test');
  assert.deepEqual(countsByArm(list, 'c', { includeTest: true }), { a: { wins: 3, losses: 2 } }, '审计模式可包含 test');
  const rowAll = tallyTrials(list)[0];
  assert.equal(rowAll.total, 5);
  assert.equal(rowAll.testCount, 3);
  const rowTest = tallyTrials(list, { provenance: 'test' })[0];
  assert.equal(rowTest.total, 3);
  assert.equal(rowTest.wins, 2);
  const merged = mergeTrials([], list);
  assert.equal(merged.find(function (x) { return x.id === 't1'; }).provenance, 'test', '归并后 provenance 丢失');
});
