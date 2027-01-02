// P666 · 行动前检索的计数与停用开关要跨重启：preAction 进 persist/restore。
// 旧代码自证：临时副本换回 HEAD 版 engine/modules/state.mjs，①/② 红（旧代码不写也不读 preAction）。
import { test } from 'node:test';
import assert from 'node:assert/strict';

const ROOT = 'C:/fake-ws';
const LEDGER = ROOT + '/.mpm/flywheel.json';
const RULES = ROOT + '/.mpm/preaction.rules.json';

function writeRules(files) {
  files.set(RULES, JSON.stringify({ rules: [
    { tool: 'edit', contains: 'engine', action: 'hint', text: '改引擎文件：先跑判据', id: 'edit-engine' }
  ] }));
}

function readLedger(files) {
  return JSON.parse(files.get(LEDGER));
}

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

function tool(registered, name) {
  const t = registered.find(function (x) { return x && x.name === name; });
  assert.ok(t, 'tool not registered: ' + name);
  return t;
}

const allowNext = async function () { return { kind: 'allow' }; };

/** 一次「启动」：新 ctx + apply，并先载入磁盘账本（有则恢复，无则空）。 */
async function boot(files) {
  const mk = makeCtx(files);
  const mod = await import('../engine/host.js');
  mod.apply(mk.ctx);
  const row = mk.events.find(function (x) { return x[0] === 'tools/pre-execute'; });
  assert.ok(row && typeof row[1] === 'function', 'pre-execute hook missing');
  const stateTool = tool(mk.registered, 'mpm_flywheel_state');
  await stateTool.execute({}, {});
  return {
    pre: row[1],
    hit: tool(mk.registered, 'mpm_hit'),
    persist: async function () { return await tool(mk.registered, 'mpm_narrate').execute({ text: 'persist probe' }, {}); }
  };
}

function fireEdit(pre) {
  return pre({ name: 'edit', arguments: { file_path: 'C:/x/engine/a.mjs' } }, allowNext);
}

test('① 首启：规则 hint 命中一次 → 持久化后 ledger.preAction 有完整计数且 hint=1', async () => {
  const files = new Map();
  writeRules(files);
  const a = await boot(files);
  const r = await fireEdit(a.pre);
  assert.equal(r.kind, 'allow');
  await a.persist();
  const L = readLedger(files);
  assert.ok(L.preAction && typeof L.preAction === 'object', 'ledger must now contain preAction');
  assert.equal(L.preAction.hint, 1);
  assert.equal(L.preAction.off, false);
  for (const k of ['ask', 'deny', 'injectFail', 'failOpen']) assert.equal(L.preAction[k], 0, k + ' must be 0');
});

test('② 模拟重启（同一磁盘、新实例）：计数接续 1 → 2，而不是归零', async () => {
  const files = new Map();
  writeRules(files);
  const a = await boot(files);
  await fireEdit(a.pre);
  await a.persist();
  assert.equal(readLedger(files).preAction.hint, 1);

  const b = await boot(files);   // 重启
  await fireEdit(b.pre);
  await b.persist();
  assert.equal(readLedger(files).preAction.hint, 2, 'counter must continue across restart');
});

test('③ off 停用开关是粘性的：加载后 pre-hook 直接放行，不再计数，off 仍为 true', async () => {
  const files = new Map();
  writeRules(files);
  const a = await boot(files);
  await fireEdit(a.pre);
  await a.persist();
  const L = readLedger(files);
  assert.equal(L.preAction.hint, 1);
  // 清掉刚才那条命中（否则重启后史册里仍有一条未处置，分不清是否新记）。
  await a.hit.execute({ action: 'dispose', key: '规则:edit-engine', myAction: '测试用清账' }, {});
  await a.persist();
  files.set(LEDGER, JSON.stringify(Object.assign(readLedger(files), {
    preAction: Object.assign({}, readLedger(files).preAction, { off: true })   // kill switch 的落盘形态
  }), null, 2));

  const b = await boot(files);
  const r = await fireEdit(b.pre);
  assert.equal(r.kind, 'allow');
  await b.persist();
  const L2 = readLedger(files);
  assert.equal(L2.preAction.off, true, 'off must survive restart');
  assert.equal(L2.preAction.hint, 1, 'off must stop counting');
  const report = String((await b.hit.execute({ action: 'list' }, {})).report);
  assert.match(report, /未处置 0 次/, 'rule hint must not be recorded while off: ' + report);
});

test('④ 旧账本没有 preAction：首启不崩；命中一次并持久化后字段补上（从 0 起）', async () => {
  const files = new Map();
  writeRules(files);
  const a = await boot(files);
  await a.persist();                              // 先产生一份合法账本
  const L = readLedger(files);
  delete L.preAction;                             // 模拟旧宿主写出的账本
  files.set(LEDGER, JSON.stringify(L, null, 2));

  const b = await boot(files);                    // 旧账本
  const r = await fireEdit(b.pre);
  assert.equal(r.kind, 'allow');
  await b.persist();
  const L2 = readLedger(files);
  assert.ok(L2.preAction && typeof L2.preAction === 'object', 'schema upgrade on next persist');
  assert.equal(L2.preAction.hint, 1);
  assert.equal(L2.preAction.off, false);
});
