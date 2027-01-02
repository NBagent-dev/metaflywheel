// P661 · 动作时刻的命中可留下反事实：mpm_hit dispose 带 withoutIt 时自动开一条回流事件。
// 旧代码自证：把 HEAD 版 tools.mjs 放进临时副本跑本文件时，① 必红（旧 dispose 没有 withoutIt，不会开事件）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeTools } from '../engine/modules/tools.mjs';

function tool(tools, name) {
  const x = tools.find(function (t) { return t && t.name === name; });
  assert.ok(x, 'tool not registered: ' + name);
  return x;
}

function freshState() {
  return {
    hits: [{ id: 'H1', at: 1000, key: '路径', tool: 'edit', verdict: 'hint', text: '走自己的路径', entryId: '', myAction: '', disposedAt: null, stillOpen: false, count: 1, lastAt: 1000 }],
    reentries: [], adopts: [], trials: [], problems: {}, sediments: [], valence: { events: [] }
  };
}

function mk(state) {
  const deps = { state: state || freshState(), persist: async function () { return { ok: true }; } };
  return { deps: deps, tools: makeTools(deps) };
}

test('① dispose 带 withoutIt：命中被处置，并自动开一条回流事件（t=principal:key, a=myAction, c=withoutIt, ref=命中 id）', async () => {
  const { deps, tools } = mk();
  const r = await tool(tools, 'mpm_hit').execute({ action: 'dispose', key: '路径', myAction: '先读原代码再改', withoutIt: '不读原文就会沿用旧假设改错' }, {});
  assert.equal(r.ok, true);
  assert.equal(deps.state.hits[0].disposedAt > 0, true, 'hit must be disposed');
  assert.equal(deps.state.hits[0].myAction, '先读原代码再改');
  assert.equal(deps.state.reentries.length, 1, 'one re-entry must be opened');
  const ev = deps.state.reentries[0];
  assert.equal(ev.status, 'open');
  assert.equal(ev.t, 'principal:路径');
  assert.equal(ev.a, '先读原代码再改');
  assert.equal(ev.c, '不读原文就会沿用旧假设改错');
  assert.equal(ev.ref, 'H1');
  assert.match(r.report, /已自动开一条回流事件/);
  assert.ok(r.report.indexOf(ev.id) >= 0, 'the report must name the event id');
});

test('② 不带 withoutIt：只处置，不开回流事件（旧行为不变）；空白等同没填', async () => {
  const a = mk();
  let r = await tool(a.tools, 'mpm_hit').execute({ action: 'dispose', key: '路径', myAction: '只记录处置' }, {});
  assert.equal(r.ok, true);
  assert.equal(a.deps.state.reentries.length, 0, 'no counterfactual, no event');
  assert.doesNotMatch(r.report, /已自动开一条回流事件/);

  const b = mk();
  r = await tool(b.tools, 'mpm_hit').execute({ action: 'dispose', key: '路径', myAction: '只记录处置', withoutIt: '   ' }, {});
  assert.equal(r.ok, true);
  assert.equal(b.deps.state.reentries.length, 0, 'a blank counterfactual must not open an event');
});

test('③ 缺 myAction：不处置、不开事件（旧语义）', async () => {
  const { deps, tools } = mk();
  const r = await tool(tools, 'mpm_hit').execute({ action: 'dispose', key: '路径', withoutIt: '会不同' }, {});
  assert.equal(r.ok, false);
  assert.equal(deps.state.hits[0].disposedAt, null);
  assert.equal(deps.state.reentries.length, 0);
});

test('④ 新事件只收外生结果：self 被拒、tool 关闭成功；audit 只读且完整数可见', async () => {
  const { deps, tools } = mk();
  const r = await tool(tools, 'mpm_hit').execute({ action: 'dispose', key: '路径', myAction: '先读原代码再改', withoutIt: '不读原文就会沿用旧假设改错' }, {});
  assert.equal(r.ok, true);
  const ev = deps.state.reentries[0];
  const reentry = tool(tools, 'mpm_reentry');
  let c = await reentry.execute({ action: 'close', id: ev.id, source: 'self', value: 1 }, {});
  assert.equal(c.ok, false, 'self-reported outcome must be refused');
  assert.equal(deps.state.reentries[0].status, 'open');
  c = await reentry.execute({ action: 'close', id: ev.id, source: 'tool', value: 1, note: 'rerun passed' }, {});
  assert.equal(c.ok, true);
  assert.equal(deps.state.reentries[0].status, 'closed');
  const before = JSON.stringify(deps.state);
  const a = await reentry.execute({ action: 'audit' }, {});
  assert.equal(a.ok, true);
  assert.equal(JSON.stringify(deps.state), before, 'audit must be read-only');
  assert.match(a.report, /新账本 reentries：1 条 · 其中完整 1 条/);
});
