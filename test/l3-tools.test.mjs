// L3 P608 · End-to-end judges for the two new tools (not just the pure modules).
//
// These call the real tool handlers returned by makeTools(deps) against a small fake ledger.
// What must hold:
//   · mpm_trial open/close/list round-trips through state.trials and rejects self-reported outcomes
//   · a closed trial cannot be re-scored through the tool either
//   · mpm_policy set validates arm lists; promote requires ctx and refuses on insufficient sample
//     even when the challenger is perfect; with enough evidence it swaps arms[0] and records history
//   · reset keeps history and clears arms
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeTools } from '../engine/modules/tools.mjs';
import { openTrial, closeTrial } from '../engine/modules/trials.mjs';

function mkDeps() {
  return {
    state: { trials: [], policy: null, problems: {}, sediments: [], adopts: [], hits: [], valence: { events: [] } },
    persist: async function () { return { ok: true }; }
  };
}
function tool(tools, name) {
  const t = tools.find(function (x) { return x && x.name === name; });
  assert.ok(t, '工具未注册：' + name);
  return t;
}
function addClosed(deps, id, ctx, arm, value, source, provenance) {
  const o = openTrial(deps.state.trials, { id: id, kind: 'k', ctx: ctx, arm: arm, at: 1000, provenance: provenance });
  const c = closeTrial(o.list, id, { source: source || 'tool', value: value, at: 1001 });
  assert.ok(c.entry, '测试夹具建试次失败：' + c.reason);
  deps.state.trials = c.list;
}
function bulk(deps, ctx, arm, wins, losses, prefix, provenance) {
  for (let i = 0; i < wins; i++) addClosed(deps, prefix + '-w' + i, ctx, arm, 1, 'tool', provenance);
  for (let i = 0; i < losses; i++) addClosed(deps, prefix + '-l' + i, ctx, arm, 0, 'tool', provenance);
}

test('① 工具已注册且保留原有 mpm_* 工具（加工具不是替换）', () => {
  const tools = makeTools(mkDeps());
  const names = tools.map(function (t) { return t.name; });
  assert.ok(names.includes('mpm_trial'));
  assert.ok(names.includes('mpm_policy'));
  assert.ok(names.includes('mpm_converge'), '原有工具被弄丢了');
  assert.ok(names.includes('mpm_adopt'), '原有工具被弄丢了');
});

test('② mpm_trial：open→close 往返；self 来源、非法分值、重关、重复都拒绝', async () => {
  const deps = mkDeps();
  const trial = tool(makeTools(deps), 'mpm_trial');

  let r = await trial.execute({ action: 'open', kind: 'failure', ctx: 'edit-blocked', arm: 'lesson', claim: 'lesson shown → next edit succeeds' }, {});
  assert.equal(r.ok, true);
  assert.equal(deps.state.trials.length, 1);
  const id = deps.state.trials[0].id;
  assert.ok(id && id.length > 0);
  assert.equal(deps.state.trials[0].status, 'open');

  r = await trial.execute({ action: 'open', ctx: 'c', arm: 'A' }, {});
  assert.equal(r.ok, false, '缺 kind 必须拒绝');
  r = await trial.execute({ action: 'open', kind: 'k', ctx: 'c', arm: 'A' }, {});
  assert.equal(r.ok, true);
  assert.equal(deps.state.trials.length, 2);
  r = await trial.execute({ action: 'open', id: id, kind: 'other', ctx: 'c', arm: 'B' }, {});
  assert.equal(r.ok, false, '重复 id 必须拒绝');

  r = await trial.execute({ action: 'close', id: id, value: 1, source: 'self' }, {});
  assert.equal(r.ok, false, 'self 自报来源被收');
  assert.equal(deps.state.trials[0].status, 'open');
  r = await trial.execute({ action: 'close', id: id, value: 2, source: 'tool' }, {});
  assert.equal(r.ok, false, '二元以外的分值被收');
  r = await trial.execute({ action: 'close', id: id, value: 1, source: 'tool', note: '复跑通过' }, {});
  assert.equal(r.ok, true);
  assert.equal(deps.state.trials[0].status, 'closed');
  assert.equal(deps.state.trials[0].outcome.source, 'tool');
  r = await trial.execute({ action: 'close', id: id, value: 0, source: 'user' }, {});
  assert.equal(r.ok, false, '已关闭试次被重关/改分');
  assert.equal(deps.state.trials[0].outcome.value, 1);

  r = await trial.execute({ action: 'list' }, {});
  assert.equal(r.ok, true);
  assert.match(r.report, /试次账本：2 条/);
  assert.match(r.report, /已结算 1/);
  r = await trial.execute({ action: 'bogus' }, {});
  assert.equal(r.ok, false);
});

test('③ mpm_policy：臂表校验、promote 必须有 ctx、无数据不晋升', async () => {
  const deps = mkDeps();
  const policy = tool(makeTools(deps), 'mpm_policy');

  let r = await policy.execute({ action: 'set', arms: '["lesson","lesson-short"]' }, {});
  assert.equal(r.ok, true);
  assert.deepEqual(deps.state.policy.arms, ['lesson', 'lesson-short']);
  r = await policy.execute({ action: 'set', arms: '["a","b","c","d","e"]' }, {});
  assert.equal(r.ok, false, '超过 4 臂被收');
  assert.deepEqual(deps.state.policy.arms, ['lesson', 'lesson-short'], '非法 set 改掉了已有臂表');
  r = await policy.execute({ action: 'set', arms: 'not json' }, {});
  assert.equal(r.ok, false);
  r = await policy.execute({ action: 'set', arms: '["a","a"]' }, {});
  assert.equal(r.ok, false, '重复臂 id 被收');

  r = await policy.execute({ action: 'show' }, {});
  assert.equal(r.ok, true);
  assert.match(r.report, /不晋升/);
  assert.match(r.report, /后验均值/);

  r = await policy.execute({ action: 'promote', challenger: 'lesson-short' }, {});
  assert.equal(r.ok, false, 'promote 缺 ctx 被收');
  r = await policy.execute({ action: 'promote', ctx: 'c', challenger: 'lesson' }, {});
  assert.equal(r.ok, false, 'promote 把现任当挑战者');
  r = await policy.execute({ action: 'promote', ctx: 'c', challenger: 'lesson-short' }, {});
  assert.equal(r.ok, false, '无数据却晋升');
  assert.deepEqual(deps.state.policy.arms, ['lesson', 'lesson-short']);
  assert.equal((deps.state.policy.history || []).length, 0);
});

test('④ 晋升硬门槛端到端：小样本全胜挑战者仍拒绝；大样本显著更优才换臂并留历史', async () => {
  const deps = mkDeps();
  const policy = tool(makeTools(deps), 'mpm_policy');
  await policy.execute({ action: 'set', arms: '["lesson","lesson-short"]' }, {});

  // 小样本：挑战者 10/10，现任 0/10 —— 看起来完美，但 n<15，必须拒绝
  bulk(deps, 'edit-blocked', 'lesson', 0, 10, 's-a');
  bulk(deps, 'edit-blocked', 'lesson-short', 10, 0, 's-b');
  let r = await policy.execute({ action: 'promote', ctx: 'edit-blocked', challenger: 'lesson-short' }, {});
  assert.equal(r.ok, false);
  assert.match(r.report, /insufficient-sample/);
  assert.deepEqual(deps.state.policy.arms, ['lesson', 'lesson-short']);

  // 大样本：现任 30W/70L，挑战者 50W/50L —— 显著更优，四道门全过
  deps.state.trials = [];
  bulk(deps, 'edit-blocked', 'lesson', 30, 70, 'b-a');
  bulk(deps, 'edit-blocked', 'lesson-short', 50, 50, 'b-b');
  r = await policy.execute({ action: 'promote', ctx: 'edit-blocked', challenger: 'lesson-short' }, {});
  assert.equal(r.ok, true, r.report);
  assert.deepEqual(deps.state.policy.arms, ['lesson-short', 'lesson']);
  assert.equal(deps.state.policy.history.length, 1);
  assert.equal(deps.state.policy.history[0].from, 'lesson');
  assert.equal(deps.state.policy.history[0].to, 'lesson-short');
    assert.equal(deps.state.policy.history[0].ctx, 'edit-blocked');
    assert.equal(deps.state.policy.history[0].stats.promote, true);
    // ★P611：晋升自动进入代理侧修订账（旧臂→新臂；确认方=agent）
    assert.equal(deps.state.revisions.length, 1, '晋升未自动记代理侧修订');
    assert.equal(deps.state.revisions[0].side, 'agent');
    assert.equal(deps.state.revisions[0].key, 'policy:edit-blocked');
    assert.equal(deps.state.revisions[0].from, 'lesson');
    assert.equal(deps.state.revisions[0].to, 'lesson-short');
    assert.equal(deps.state.revisions[0].confirmedBy, 'agent');

  // 晋升后：挑战者成了现任，再 promote 原现任需再过门（不能白回退）
  r = await policy.execute({ action: 'promote', ctx: 'edit-blocked', challenger: 'lesson' }, {});
  assert.equal(r.ok, false, '逆势回退也被门拦住');
  assert.deepEqual(deps.state.policy.arms, ['lesson-short', 'lesson']);

  // reset：清空臂表但保留历史（审计线索不丢）
  r = await policy.execute({ action: 'reset' }, {});
  assert.equal(r.ok, true);
  assert.deepEqual(deps.state.policy.arms, []);
  assert.equal(deps.state.policy.history.length, 1, 'reset 把历史也擦掉了');
  r = await policy.execute({ action: 'show' }, {});
  assert.equal(r.ok, true);
  assert.match(r.report, /还没有登记策略臂/);
});

test('⑤ 晋升只看指定 ctx：其它上下文的胜负不能进同一个门', async () => {
  const deps = mkDeps();
  const policy = tool(makeTools(deps), 'mpm_policy');
  await policy.execute({ action: 'set', arms: '["A","B"]' }, {});
  // B 在 ctx=other 很优，在 ctx=target 很差
  bulk(deps, 'other', 'A', 0, 100, 'o-a');
  bulk(deps, 'other', 'B', 100, 0, 'o-b');
  bulk(deps, 'target', 'A', 40, 60, 't-a');
  bulk(deps, 'target', 'B', 10, 90, 't-b');
  let r = await policy.execute({ action: 'promote', ctx: 'target', challenger: 'B' }, {});
  assert.equal(r.ok, false, '别的上下文的优势被拿来晋升了');
  assert.deepEqual(deps.state.policy.arms, ['A', 'B']);
  r = await policy.execute({ action: 'show', ctx: 'target' }, {});
  assert.equal(r.ok, true);
  assert.match(r.report, /ctx=target/);
});

test('⑥ P614 来源隔离：test 试次不计入 policy 统计；mode 切换自动试次来源；错误值被拒', async () => {
  const deps = mkDeps();
  const tools = makeTools(deps);
  const trial = tool(tools, 'mpm_trial');
  const policy = tool(tools, 'mpm_policy');
  let r = await trial.execute({ action: 'mode' }, {});
  assert.equal(r.ok, false, 'mode 缺 provenance 被收');
  r = await trial.execute({ action: 'mode', provenance: 'test' }, {});
  assert.equal(r.ok, true);
  assert.equal(deps.state.trialProvenance, 'test');
  r = await trial.execute({ action: 'mode', provenance: 'bogus' }, {});
  assert.equal(r.ok, false);
  assert.equal(deps.state.trialProvenance, 'test', '非法 mode 改掉了来源');
  r = await trial.execute({ action: 'mode', provenance: 'natural' }, {});
  assert.equal(deps.state.trialProvenance, 'natural');

  r = await trial.execute({ action: 'open', kind: 'failure', ctx: 'c', arm: 'lesson', provenance: 'test' }, {});
  assert.equal(r.ok, true);
  assert.match(r.report, /来源=test/);
  r = await trial.execute({ action: 'open', kind: 'failure', ctx: 'c', arm: 'lesson', provenance: 'bogus' }, {});
  assert.equal(r.ok, false, 'open 接受非法 provenance');
  deps.state.trials = [];

  await policy.execute({ action: 'set', arms: '["lesson","lesson-short"]' }, {});
  bulk(deps, 'c', 'lesson', 0, 30, 'pt-a', 'test');
  bulk(deps, 'c', 'lesson-short', 30, 0, 'pt-b', 'test');
  r = await policy.execute({ action: 'show' }, {});
  assert.equal(r.ok, true);
  assert.match(r.report, /lesson：胜 0 · 负 0 · n=0/, 'test 试次进入了现任统计');
  assert.match(r.report, /测试来源试次 60 条已排除/);
  assert.match(r.report, /α=0.05/, '新统计口径未显示');
  r = await policy.execute({ action: 'promote', ctx: 'c', challenger: 'lesson-short' }, {});
  assert.equal(r.ok, false, '只有 test 试次也够格晋升');
  assert.match(r.report, /insufficient-sample/);
  assert.deepEqual(deps.state.policy.arms, ['lesson', 'lesson-short']);
  r = await trial.execute({ action: 'list' }, {});
  assert.match(r.report, /其中测试来源 60 条/);
});
