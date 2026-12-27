// L3 P609 · Automatic trial judges — exposure and outcome must be recorded without self-report.
//
// Negative controls: ledger tools never record (no self-amplification); manual trials are never
// touched; a failure without a shown lesson opens nothing; a success closes the newest open auto
// trial of the same tool only; outcome sources stay in the exogenous whitelist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordToolOutcome, newestOpenAuto, AUTO_KIND, AUTO_ARM } from '../engine/modules/auto-trials.mjs';
import { openTrial } from '../engine/modules/trials.mjs';

test('① mpm_* 与空工具名不记试次（否则清账/查询动作会自己生试次）', () => {
  for (const tool of ['mpm_trial', 'mpm_policy', '', null, undefined]) {
    const r = recordToolOutcome([], { tool: tool, failed: true, actionType: 'edit-blocked', lessonShown: true, at: 1000 });
    assert.equal(r.list.length, 0, '记账工具被记成试次：' + String(tool));
    assert.equal(r.closed, null);
    assert.equal(r.opened, null);
  }
});

test('② 失败且展示了教训 ⇒ 自动开试次；字段来自引擎观测而非模型自报', () => {
  const r = recordToolOutcome([], { tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, at: 1000 });
  assert.equal(r.list.length, 1);
  const t = r.list[0];
  assert.equal(t.kind, AUTO_KIND);
  assert.equal(t.ctx, 'edit-blocked');
  assert.equal(t.arm, AUTO_ARM);
  assert.equal(t.episode, 'edit');
  assert.equal(t.status, 'open');
  assert.equal(t.metric, 'next-action-success');
  assert.ok(t.id && t.id.length > 0);
  assert.equal(r.opened && r.opened.id, t.id);
  assert.equal(newestOpenAuto(r.list, 'edit').id, t.id);
  assert.equal(newestOpenAuto(r.list, 'read'), null, '别的工具不该拿到这个未结算试次');
});

test('③ 下一次同一工具成功 ⇒ 关闭为 1、来源 tool；不会再开新试次', () => {
  const a = recordToolOutcome([], { tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, at: 1000 });
  const b = recordToolOutcome(a.list, { tool: 'edit', failed: false, actionType: '', lessonShown: false, at: 2000 });
  assert.equal(b.closed && b.closed.id, a.opened.id);
  assert.equal(b.closed.status, 'closed');
  assert.equal(b.closed.outcome.value, 1);
  assert.equal(b.closed.outcome.source, 'tool');
  assert.equal(b.opened, null);
  assert.equal(b.list.length, 1);
  assert.equal(newestOpenAuto(b.list, 'edit'), null);
});

test('④ 下一次同一工具、同类失败 ⇒ 关闭为 0、来源 recurrence，并开下一条链', () => {
  const a = recordToolOutcome([], { tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, at: 1000 });
  const b = recordToolOutcome(a.list, { tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, at: 2000 });
  assert.equal(b.closed.outcome.value, 0);
  assert.equal(b.closed.outcome.source, 'recurrence');
  assert.match(b.closed.outcome.note, /same failure recurs/);
  assert.equal(b.list.length, 2);
  assert.equal(b.list[0].status, 'closed');
  assert.equal(b.list[1].status, 'open');
  assert.equal(b.list[1].ctx, 'edit-blocked');
  assert.notEqual(b.list[0].id, b.list[1].id, '同毫秒连锁产生重复 id');
});

test('⑤ 下一次失败但换了类别 ⇒ 旧试次记 0（来源 tool），新试次用新上下文', () => {
  const a = recordToolOutcome([], { tool: 'pwsh', failed: true, actionType: 'pwsh-inline-fail', lessonShown: true, at: 1000 });
  const b = recordToolOutcome(a.list, { tool: 'pwsh', failed: true, actionType: 'id-guess', lessonShown: true, at: 2000 });
  assert.equal(b.closed.outcome.value, 0);
  assert.equal(b.closed.outcome.source, 'tool', '换了类别不是同错重犯');
  assert.equal(b.list.length, 2);
  assert.equal(b.list[1].ctx, 'id-guess');
});

test('⑥ 失败但没展示教训 ⇒ 关闭旧试次为 0，但不凭空开新试次；类别未知也不开', () => {
  const a = recordToolOutcome([], { tool: 'read', failed: true, actionType: 'path-guess', lessonShown: true, at: 1000 });
  const b = recordToolOutcome(a.list, { tool: 'read', failed: true, actionType: 'path-guess', lessonShown: false, at: 2000 });
  assert.equal(b.closed.outcome.value, 0);
  assert.equal(b.opened, null);
  assert.equal(b.list.length, 1);
  const c = recordToolOutcome([], { tool: 'read', failed: true, actionType: '', lessonShown: true, at: 3000 });
  assert.equal(c.list.length, 0, '没有失败类别就不建试次（不编造上下文）');
  const d = recordToolOutcome([], { tool: 'read', failed: false, actionType: 'path-guess', lessonShown: true, at: 3000 });
  assert.equal(d.list.length, 0, '成功不该开试次');
});

test('⑦ 不同工具互不结算；同一工具只结算最新一条未关闭的自测试次', () => {
  let list = [];
  const a = recordToolOutcome(list, { tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, at: 1000 });
  list = a.list;
  const b = recordToolOutcome(list, { tool: 'pwsh', failed: true, actionType: 'pwsh-inline-fail', lessonShown: true, at: 1100 });
  list = b.list;
  const c = recordToolOutcome(list, { tool: 'edit', failed: false, actionType: '', lessonShown: false, at: 1200 });
  assert.equal(c.closed.id, a.opened.id, 'edit 的成功关掉了 edit 的试次');
  assert.equal(c.list.find(function (x) { return x.id === b.opened.id; }).status, 'open', 'pwsh 的试次被别的工具关掉了');
  // 构造两条未结算的自动试次（模拟旧记录残留）：只结算最新的，较旧的保留可见
  let l2 = [];
  const o1 = openTrial(l2, { id: 'auto-old', kind: AUTO_KIND, ctx: 'path-guess', arm: AUTO_ARM, episode: 'read', at: 1500 });
  l2 = o1.list;
  const o2 = openTrial(l2, { id: 'auto-new', kind: AUTO_KIND, ctx: 'path-guess', arm: AUTO_ARM, episode: 'read', at: 1900 });
  l2 = o2.list;
  assert.equal(l2.length, 2);
  const closed = recordToolOutcome(l2, { tool: 'read', failed: false, at: 3000 });
  assert.equal(closed.closed.id, 'auto-new', '结算的不是最新一条自测试次');
  assert.equal(closed.list[0].status, 'open', '较旧的未结算试次要保留可见');
  assert.equal(closed.list[1].status, 'closed');
});

test('⑧ 人工开的试次不被自动钩子碰（kind 不同）', () => {
  const manual = openTrial([], { id: 'manual-1', kind: 'failure-lesson', ctx: 'edit-blocked', arm: 'lesson', episode: 'edit', at: 500 });
  const r = recordToolOutcome(manual.list, { tool: 'edit', failed: false, actionType: '', lessonShown: false, at: 1000 });
  assert.equal(r.closed, null, '自动钩子关闭了人工试次');
  assert.equal(r.list.length, 1);
  assert.equal(r.list[0].status, 'open');
  const r2 = recordToolOutcome(manual.list, { tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, at: 1000 });
  assert.equal(r2.closed, null, '自动钩子给人工试次记了分');
  assert.equal(r2.list.length, 2);
  assert.equal(r2.list[0].status, 'open');
  assert.equal(r2.list[1].kind, AUTO_KIND);
});

test('⑨ 来源白名单：自动钩子只会写出 tool / recurrence（外生），从不写 self', () => {
  const a = recordToolOutcome([], { tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, at: 1000 });
  const ok = recordToolOutcome(a.list, { tool: 'edit', failed: false, at: 2000 });
  const rec = recordToolOutcome(a.list, { tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, at: 2000 });
  const other = recordToolOutcome(a.list, { tool: 'edit', failed: true, actionType: 'path-guess', lessonShown: true, at: 2000 });
  for (const r of [ok, rec, other]) {
    assert.ok(['tool', 'recurrence'].includes(r.closed.outcome.source), '出现了非外生来源：' + r.closed.outcome.source);
    assert.ok(r.closed.outcome.value === 0 || r.closed.outcome.value === 1);
  }
});

test('⑩ 接线判据：host.js 的 post-execute 调用 recordToolOutcome，且包裹在 try 内（fail-open）', async () => {
  const fs = await import('node:fs');
  const host = fs.readFileSync(new URL('../engine/host.js', import.meta.url), 'utf8');
  assert.ok(host.indexOf('recordToolOutcome(state.trials,') >= 0, 'host 没接自动试次（判据锚点失效或接线缺失）');
  assert.ok(/import\s*\{[^}]*recordToolOutcome[^}]*\}\s*from\s*["']\.\/modules\/auto-trials\.mjs["']/.test(host), 'host 缺少 auto-trials.mjs 的 import');
  const i = host.indexOf('recordToolOutcome(state.trials,');
  const before = host.slice(Math.max(0, i - 400), i);
  assert.ok(before.lastIndexOf('try {') > before.lastIndexOf('} catch'), '自动试次调用不在 try 块内（坏掉会阻断工具链）');
});

test('⑪ P614 来源：自动试次记录 provenance；缺省/未知为 natural，仅明确 test 才隔离', () => {
  const a = recordToolOutcome([], { tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, at: 1000 });
  assert.equal(a.opened.provenance, 'natural', '缺省 provenance 应为 natural');
  const b = recordToolOutcome([], { tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, provenance: 'test', at: 2000 });
  assert.equal(b.opened.provenance, 'test');
  const c = recordToolOutcome([], { tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, provenance: 'bogus', at: 3000 });
  assert.equal(c.opened.provenance, 'natural', '未知来源不得被当 test（否则可躲过统计）');
});
