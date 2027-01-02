// P665 · 规则表的命中也要留痕：preaction 的 hint/ask 进 hits（同键合并、登记类豁免）。
// 旧代码自证：临时副本换回 HEAD 版 host.js，②④ 红（旧宿主只涨计数，不写 hits）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, normalizeRules, ruleKey } from '../engine/modules/preaction.mjs';

test('① ruleKey：id 优先；没有 id 时 tool+contains；无 id 的旧规则形状不变', () => {
  const rules = normalizeRules([
    { tool: 'edit', contains: 'engine', action: 'hint', text: '改引擎文件', id: 'edit-engine' },
    { tool: 'pwsh', contains: 'git push', action: 'hint', text: '两个远端都要推' },
    { tool: 'write', action: 'hint', text: '纯 write 提示' }
  ]);
  assert.equal(rules.length, 3);
  assert.equal(rules[0].id, 'edit-engine');
  assert.equal(rules[1].id, undefined, 'rules without id must not gain an id property');
  assert.deepEqual(rules[2], { tool: 'write', contains: '', action: 'hint', text: '纯 write 提示' });
  assert.equal(ruleKey(rules[0]), '规则:edit-engine');
  assert.equal(ruleKey(rules[1]), '规则:pwsh:git push');
  assert.equal(ruleKey(rules[2]), '规则:write:');
  const d = decide(rules, { tool: 'edit', args: { file_path: 'C:/x/engine/a.mjs' } });
  assert.equal(d.hint, '改引擎文件');
  assert.equal(d.rule.id, 'edit-engine');
});

const ROOT = 'C:/fake-ws';

/** 与 smoke.test.mjs 同型的 mock 宿主；workspaceRoot 固定，文件在内存 Map 里。 */
function makeCtx(files) {
  const registered = [];
  const events = [];
  const fsSvc = {
    resolve: async function (p) { return p; },
    readText: async function (p) {
      if (!files.has(p)) { const e = new Error('ENOENT: ' + p); e.code = 'ENOENT'; throw e; }
      return files.get(p);
    },
    writeText: async function (p, c) { files.set(p, String(c)); return true; }
  };
  const ctx = {
    systemPrompt: { context: function () {}, section: function () {} },
    tools: { register: function (t) { registered.push(t); }, guard: function (fn) { return fn; } },
    fs: fsSvc,
    sandboxPolicy: { mode: 'test', workspaceRoot: ROOT },
    timer: {},
    get: function (name) {
      if (name === 'fs') return fsSvc;
      if (name === 'tools') return ctx.tools;
      if (name === 'agents') return { list: async function () { return []; } };
      if (name === 'workspaceRegistry') return { list: function () { return []; } };
      if (name === 'sandboxPolicy') return ctx.sandboxPolicy;
      return undefined;
    },
    on: function (name, handler) { events.push([name, handler]); return function () {}; },
    effect: function (fn) { try { return fn(); } catch (e) { return function () {}; } },
    provide: function () {},
    timeout: function () { return function () {}; },
    interval: function () { return function () {}; }
  };
  return { ctx: ctx, registered: registered, events: events };
}

function preHookOf(events) {
  const row = events.find(function (x) { return x[0] === 'tools/pre-execute'; });
  assert.ok(row && typeof row[1] === 'function', 'tools/pre-execute hook must be registered');
  return row[1];
}

function tool(registered, name) {
  const t = registered.find(function (x) { return x && x.name === name; });
  assert.ok(t, 'tool not registered: ' + name);
  return t;
}

const allowNext = async function () { return { kind: 'allow' }; };

test('② 宿主级：规则 hint 命中 ⇒ 写进 hits；同键合并；处置后再触发才新开一条', async () => {
  const files = new Map();
  files.set(ROOT + '/.mpm/preaction.rules.json', JSON.stringify({ rules: [
    { tool: 'edit', contains: 'engine', action: 'hint', text: '改引擎文件：先跑判据', id: 'edit-engine' },
    { tool: 'pwsh', contains: 'git push', action: 'hint', text: '两个远端都要推' }
  ] }));
  const mk = makeCtx(files);
  const mod = await import('../engine/host.js');
  mod.apply(mk.ctx);
  const pre = preHookOf(mk.events);
  // 事先载入状态（无账本 ⇒ 空状态），避免之后的 ensureLoaded 重置内存里的 hits。
  await tool(mk.registered, 'mpm_flywheel_state').execute({}, {});
  const hitTool = tool(mk.registered, 'mpm_hit');

  let r = await pre({ name: 'edit', arguments: { file_path: 'C:/x/engine/a.mjs' } }, allowNext);
  assert.equal(r.kind, 'allow');
  let report = String((await hitTool.execute({ action: 'list' }, {})).report);
  assert.match(report, /命中 1 次/);
  assert.match(report, /未处置 1 次/);
  assert.ok(report.includes('规则:edit-engine'), report);
  assert.ok(report.includes('改引擎文件：先跑判据'), report);

  // 同一条规则再次命中 ⇒ 同键合并（未处置仍 1 条）
  r = await pre({ name: 'edit', arguments: { file_path: 'C:/x/engine/b.mjs' } }, allowNext);
  assert.equal(r.kind, 'allow');
  report = String((await hitTool.execute({ action: 'list' }, {})).report);
  assert.match(report, /命中 1 次/);
  assert.match(report, /未处置 1 次/);

  // 不匹配的规则 ⇒ 不记
  r = await pre({ name: 'pwsh', arguments: { command: 'git log -1' } }, allowNext);
  assert.equal(r.kind, 'allow');
  report = String((await hitTool.execute({ action: 'list' }, {})).report);
  assert.match(report, /命中 1 次/);

  // 处置后未处置 0；再触发才新开一条
  await hitTool.execute({ action: 'dispose', key: '规则:edit-engine', myAction: '判据已跑（测试）' }, {});
  report = String((await hitTool.execute({ action: 'list' }, {})).report);
  assert.match(report, /未处置 0 次/);
  r = await pre({ name: 'edit', arguments: { file_path: 'C:/x/engine/c.mjs' } }, allowNext);
  assert.equal(r.kind, 'allow');
  report = String((await hitTool.execute({ action: 'list' }, {})).report);
  assert.match(report, /命中 2 次/);
  assert.match(report, /未处置 1 次/);
});

test('③ 登记类工具（mpm_*）命中规则也不记 hits（P546 豁免）', async () => {
  const files = new Map();
  files.set(ROOT + '/.mpm/preaction.rules.json', JSON.stringify({ rules: [
    { tool: 'mpm_narrate', contains: '', action: 'hint', text: '规则不该给登记类工具记账', id: 'ledger-tool-rule' }
  ] }));
  const mk = makeCtx(files);
  const mod = await import('../engine/host.js');
  mod.apply(mk.ctx);
  const pre = preHookOf(mk.events);
  await tool(mk.registered, 'mpm_flywheel_state').execute({}, {});
  const hitTool = tool(mk.registered, 'mpm_hit');
  const r = await pre({ name: 'mpm_narrate', arguments: { text: 'x' } }, allowNext);
  assert.equal(r.kind, 'allow');
  const report = String((await hitTool.execute({ action: 'list' }, {})).report);
  assert.ok(report.includes('还没有命中记录'), report);
  assert.ok(!report.includes('规则:ledger-tool-rule'));
});

test('④ ask 规则命中 ⇒ 返回 ask，并记一条 verdict=ask 的命中（落到账本）', async () => {
  const files = new Map();
  files.set(ROOT + '/.mpm/preaction.rules.json', JSON.stringify({ rules: [
    { tool: 'edit', contains: 'DANGER', action: 'ask', text: '确认改动 DANGER 区域' }
  ] }));
  const mk = makeCtx(files);
  const mod = await import('../engine/host.js');
  mod.apply(mk.ctx);
  const pre = preHookOf(mk.events);
  await tool(mk.registered, 'mpm_flywheel_state').execute({}, {});
  const hitTool = tool(mk.registered, 'mpm_hit');
  const r = await pre({ name: 'edit', arguments: { file_path: 'C:/x/DANGER.txt' } }, allowNext);
  assert.equal(r.kind, 'ask');
  const report = String((await hitTool.execute({ action: 'list' }, {})).report);
  assert.ok(report.includes('规则:edit:DANGER'), report);
  assert.ok(report.includes('确认改动 DANGER 区域'), report);

  // 落盘后核对 verdict：走一个会 persist 的登记类工具（直接调用 execute，绕过 pre 钩子）。
  await tool(mk.registered, 'mpm_narrate').execute({ text: '测试叙述' }, {});
  const ledger = JSON.parse(files.get(ROOT + '/.mpm/flywheel.json'));
  const row = (ledger.hits || []).find(function (e) { return e.key === '规则:edit:DANGER'; });
  assert.ok(row, 'ask hit must be persisted in ledger.hits');
  assert.equal(row.verdict, 'ask');
  assert.equal(row.tool, 'edit');
});

test('⑤ 无规则表：pre-execute 照常放行，不记任何命中、不抛', async () => {
  const files = new Map();
  const mk = makeCtx(files);
  const mod = await import('../engine/host.js');
  mod.apply(mk.ctx);
  const pre = preHookOf(mk.events);
  await tool(mk.registered, 'mpm_flywheel_state').execute({}, {});
  const hitTool = tool(mk.registered, 'mpm_hit');
  const r = await pre({ name: 'edit', arguments: { file_path: 'C:/x/engine/a.mjs' } }, allowNext);
  assert.equal(r.kind, 'allow');
  const report = String((await hitTool.execute({ action: 'list' }, {})).report);
  assert.ok(report.includes('还没有命中记录'), report);
});
