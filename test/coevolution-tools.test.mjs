// P611 · 共同演化第一片的端到端判据（工具层）：
//   · mpm_dissent open/resolve/list；缺字段、空 resolution、重关都拒绝；
//   · mpm_revision add/list；from===to 拒绝、非法 side 拒绝；
//   · mpm_principal 覆盖同一 key 时自动产生一条用户侧修订（旧→新，trigger=note），同文重复不产修订；
//   · host/selfsnap 的接线：异议与修订必须进入提示快照与工具面（防“写了但没接”）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTools } from '../engine/modules/tools.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

function mkDeps() {
  return {
    state: {
      principals: [], principal: [], dissents: [], revisions: [], policy: null, trials: [],
      problems: {}, sediments: [], adopts: [], hits: [], unknowns: [], valence: { events: [] }
    },
    persist: async function () { return { ok: true }; }
  };
}
function tool(tools, name) {
  const t = tools.find(function (x) { return x && x.name === name; });
  assert.ok(t, '工具未注册：' + name);
  return t;
}
function dBase(extra) {
  return Object.assign({
    topic: '愿景措辞',
    stance: '共同演化是可执行层，不应被写成创造意识的替代',
    grounds: 'P552-M464；principal 攻关方向',
    alternative: '两条都保留：工程层写共同演化，远景写创造意识',
    falsifier: '若用户明确确认以共同演化替换愿景，我会改口'
  }, extra || {});
}

test('① mpm_dissent：缺字段拒绝；五件齐 ⇒ 建档；list 显示未回应；非法/空解除拒绝；重关拒绝', async () => {
  const deps = mkDeps();
  const tools = makeTools(deps);
  const dis = tool(tools, 'mpm_dissent');

  let r = await dis.execute({ action: 'list' }, {});
  assert.equal(r.ok, true);
  assert.ok(r.report.length > 0, '空账 list 必须有可见报告');
  r = await dis.execute({ action: 'open', ...dBase({ falsifier: '' }) }, {});
  assert.equal(r.ok, false, '缺 falsifier 被收');
  assert.equal(deps.state.dissents.length, 0);

  r = await dis.execute({ action: 'open', ...dBase() }, {});
  assert.equal(r.ok, true, r.report);
  assert.equal(deps.state.dissents.length, 1);
  const id = deps.state.dissents[0].id;
  assert.equal(deps.state.dissents[0].status, 'open');

  r = await dis.execute({ action: 'list' }, {});
  assert.equal(r.ok, true);
  assert.match(r.report, /未回应 1/);
  assert.match(r.report, /未回应（下一回合要主动说出来）/);

  r = await dis.execute({ action: 'resolve', id: id, outcome: 'agreed', resolution: '好' }, {});
  assert.equal(r.ok, false, '非法 outcome 被收');
  r = await dis.execute({ action: 'resolve', id: id, outcome: 'accepted', resolution: '' }, {});
  assert.equal(r.ok, false, '空 resolution 被收');
  r = await dis.execute({ action: 'resolve', id: id, outcome: 'overridden', resolution: '我坚持原方案' }, {});
  assert.equal(r.ok, true, r.report);
  assert.equal(deps.state.dissents[0].status, 'closed');
  assert.equal(deps.state.dissents[0].outcome, 'overridden');
  r = await dis.execute({ action: 'resolve', id: id, outcome: 'accepted', resolution: '改口' }, {});
  assert.equal(r.ok, false, '已关闭又被重关');
  r = await dis.execute({ action: 'list' }, {});
  assert.match(r.report, /已关闭 1/);
  assert.match(r.report, /被否决 1/);
});

test('② mpm_revision：缺字段/坏 side/from===to 拒绝；合法 add 后 list 计数；重复 id 不可能由工具传入', async () => {
  const deps = mkDeps();
  const rev = tool(makeTools(deps), 'mpm_revision');
  let r = await rev.execute({ action: 'list' }, {});
  assert.equal(r.ok, true);
  assert.ok(r.report.length > 0);
  r = await rev.execute({ action: 'add', side: 'user', key: '愿景', from: '创造意识', to: '共同演化', trigger: '' }, {});
  assert.equal(r.ok, false, '空 trigger 被收');
  r = await rev.execute({ action: 'add', side: 'model', key: '愿景', from: 'A', to: 'B', trigger: 'x' }, {});
  assert.equal(r.ok, false, '坏 side 被收');
  r = await rev.execute({ action: 'add', side: 'user', key: '愿景', from: '同一句', to: '同一句', trigger: 'x' }, {});
  assert.equal(r.ok, false, 'from===to 被收');
  r = await rev.execute({ action: 'add', side: 'user', key: '愿景', from: '创造意识', to: '共同演化', trigger: '这场讨论' }, {});
  assert.equal(r.ok, true, r.report);
  assert.equal(deps.state.revisions.length, 1);
  assert.equal(deps.state.revisions[0].side, 'user');
  assert.equal(deps.state.revisions[0].confirmedBy, 'user');
  r = await rev.execute({ action: 'add', side: 'agent', key: 'policy:edit-blocked', from: 'lesson', to: 'lesson-short', trigger: '四道门通过' }, {});
  assert.equal(r.ok, true);
  r = await rev.execute({ action: 'list' }, {});
  assert.match(r.report, /共 2 条/);
  assert.match(r.report, /用户 1/);
  assert.match(r.report, /代理 1/);
});

test('③ mpm_principal：同 key 覆盖自动记一条用户侧修订；同文重复不产生噪声修订', async () => {
  const deps = mkDeps();
  const tools = makeTools(deps);
  const principal = tool(tools, 'mpm_principal');
  let r = await principal.execute({ text: '我们插件的愿景是要创造意识', key: '愿景', mode: 'meaning', note: '原先的说法' }, {});
  assert.equal(r.ok, true, r.report);
  assert.equal(deps.state.revisions.length, 0, '第一次录入不是修订');
  r = await principal.execute({ text: '共同演化：可执行层，与创造意识的远景分开', key: '愿景', mode: 'direction', note: '六轮讨论后改写' }, {});
  assert.equal(r.ok, true, r.report);
  assert.equal(deps.state.principal.length, 2);
  assert.equal(deps.state.revisions.length, 1, 'principal 覆盖没有自动生成修订');
  const rev = deps.state.revisions[0];
  assert.equal(rev.side, 'user');
  assert.equal(rev.key, '愿景');
  assert.equal(rev.from, '我们插件的愿景是要创造意识');
  assert.equal(rev.to, '共同演化：可执行层，与创造意识的远景分开');
  assert.equal(rev.trigger, '六轮讨论后改写');
  assert.equal(rev.confirmedBy, 'user');
  r = await principal.execute({ text: '共同演化：可执行层，与创造意识的远景分开', key: '愿景', mode: 'direction', note: '同文再录' }, {});
  assert.equal(r.ok, true);
  assert.equal(deps.state.revisions.length, 1, '同一句话的覆盖被当成了修订（噪声）');
  // 旧条必须仍在（supersededBy），不是删除
  assert.equal(deps.state.principal.length, 3);
  assert.equal(deps.state.principal.filter(function (e) { return e.supersededBy; }).length, 2);
});

test('④ 接线判据：异议与修订进入快照与系统提示；工具在 makeTools 中存在；state 持久化键被登记', async () => {
  const host = fs.readFileSync(path.join(ROOT, 'engine', 'host.js'), 'utf8');
  const snap = fs.readFileSync(path.join(ROOT, 'engine', 'modules', 'selfsnap.mjs'), 'utf8');
  const toolsSrc = fs.readFileSync(path.join(ROOT, 'engine', 'modules', 'tools.mjs'), 'utf8');
  assert.ok(toolsSrc.indexOf("'mpm_dissent'") >= 0 && toolsSrc.indexOf("'mpm_revision'") >= 0, '工具未注册');
  assert.ok(snap.indexOf('dissentLine(state)') >= 0, '快照未接 dissentLine');
  assert.ok(snap.indexOf('revisionLine(state)') >= 0, '快照未接 revisionLine');
  assert.ok(host.indexOf('mpm_dissent') >= 0, '系统提示未提 mpm_dissent');
  assert.ok(host.indexOf('mpm_revision') >= 0, '系统提示未提 mpm_revision');
  const pk = fs.readFileSync(path.join(ROOT, 'test', 'persist-keys.test.mjs'), 'utf8');
  assert.ok(pk.indexOf("'dissents'") >= 0 && pk.indexOf("'revisions'") >= 0, '持久化 schema 未登记');
});
