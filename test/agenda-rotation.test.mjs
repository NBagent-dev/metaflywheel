// P668 · 内生议程的「零引用」由【被新题引用】清零：不是永久重复，也没有 ack 债。
// 本判据钉住的是既有机制（无行为变更）：newProblem 用 citeSediments 把文本里提到的旧沉积
// 记入 appliedSediments 并 cites++（id 或标题 bigram≥0.6）；mpm_evoke 同样 cites++。
// 零引用沉积（≥14 天）在 innerAgenda 中因此退出，议程自动轮转。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { innerAgenda } from '../engine/modules/agenda.mjs';

const ROOT = 'C:/fake-ws';
const LEDGER = ROOT + '/.mpm/flywheel.json';
const DAY = 24 * 3600 * 1000;

/** 与 rule-hits.test.mjs 同型的 mock 宿主；文件在内存 Map 里。 */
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

/** 三条零引用、≥14 天的沉积；标题两两不共享 bigram（防标题 bigram 路径误匹配）。 */
function seedLedger(now) {
  const mk = function (id, title, days) {
    return { id: id, title: title, problemId: 'P900', depositedAt: now - days * DAY, cites: 0, tags: [] };
  };
  return {
    seq: 900,
    problems: {},
    sediments: [mk('P900-M1', '苹果', 30), mk('P900-M2', '轮船', 29), mk('P900-M3', '山峰', 28)]
  };
}

async function boot(files) {
  const mk = makeCtx(files);
  const mod = await import('../engine/host.js');
  mod.apply(mk.ctx);
  await tool(mk.registered, 'mpm_flywheel_state').execute({}, {});   // ensureLoaded（恢复账本）
  return mk;
}

function readLedger(files) {
  return JSON.parse(files.get(LEDGER));
}

function staleRefs(ledger) {
  return innerAgenda(ledger, Date.now()).filter(function (i) { return i.kind === 'sediment-stale'; })
    .map(function (i) { return i.ref; });
}

test('① 宿主级：新题观察点名一条零引用旧沉积 ⇒ appliedSediments 记它、cites 0→1、该条退出议程；再点名一次 cites=2', async () => {
  const now = Date.now();
  const files = new Map();
  files.set(LEDGER, JSON.stringify(seedLedger(now)));
  const mk = await boot(files);
  const gen = tool(mk.registered, 'mpm_generate');

  const r1 = await gen.execute({
    title: '引用轮转的宿主级判据',
    observation: '这条观察显式提到 P900-M1 ——模拟一道新题引用一条旧沉积。'
  }, {});
  assert.equal(r1.ok, true, JSON.stringify(r1));
  let L = readLedger(files);

  const s1 = L.sediments.find(function (x) { return x.id === 'P900-M1'; });
  assert.equal(s1.cites, 1, '被新题文本点名的沉积必须 cites+1：' + JSON.stringify(s1));
  assert.equal(typeof s1.lastCitedAt, 'number', 'lastCitedAt 必须被记下');
  assert.deepEqual(L.problems[r1.id].appliedSediments, ['P900-M1'], 'appliedSediments 只应记被点名的这一条');
  const s2 = L.sediments.find(function (x) { return x.id === 'P900-M2'; });
  const s3 = L.sediments.find(function (x) { return x.id === 'P900-M3'; });
  assert.equal(s2.cites, 0, '未出现的旧沉积不许被误引用（标题 bigram 负控）');
  assert.equal(s3.cites, 0, '未出现的旧沉积不许被误引用（标题 bigram 负控）');

  assert.deepEqual(staleRefs(L), ['P900-M2', 'P900-M3'],
    '被引用的那条必须退出零引用议程，另两条仍列（议程自动轮转）');

  // 第二道新题再次点名同一条 ⇒ cites 累计为 2；appliedSediments 各自记录
  const r2 = await gen.execute({
    title: '再一次点名同一条旧沉积',
    observation: '观察再次提到 P900-M1。'
  }, {});
  assert.equal(r2.ok, true, JSON.stringify(r2));
  L = readLedger(files);
  assert.equal(L.sediments.find(function (x) { return x.id === 'P900-M1'; }).cites, 2, '引用次数应累计');
  assert.deepEqual(L.problems[r2.id].appliedSediments, ['P900-M1']);
  assert.deepEqual(staleRefs(L), ['P900-M2', 'P900-M3'], '已 non-zero 引用者不回到议程');
});

test('② 负控：新题完全不提旧沉积 ⇒ 三条 cites 仍为 0、appliedSediments 为空、议程仍列三条', async () => {
  const now = Date.now();
  const files = new Map();
  files.set(LEDGER, JSON.stringify(seedLedger(now)));
  const mk = await boot(files);
  const gen = tool(mk.registered, 'mpm_generate');
  const r = await gen.execute({ title: '一个与旧沉积无关的新题', observation: '完全新的主题，没有点名任何旧记录。' }, {});
  assert.equal(r.ok, true, JSON.stringify(r));
  const L = readLedger(files);
  for (const id of ['P900-M1', 'P900-M2', 'P900-M3']) {
    assert.equal(L.sediments.find(function (x) { return x.id === id; }).cites, 0, id + ' 不该被引用');
  }
  assert.deepEqual(L.problems[r.id].appliedSediments, [], '无关新题不应记 appliedSediments');
  assert.deepEqual(staleRefs(L), ['P900-M1', 'P900-M2', 'P900-M3'], '未被引用时议程仍是这三条');
});

test('③ 只提标题（不写 id）也计一次引用（bigram≥0.6 路径）', async () => {
  const now = Date.now();
  const files = new Map();
  files.set(LEDGER, JSON.stringify(seedLedger(now)));
  const mk = await boot(files);
  const gen = tool(mk.registered, 'mpm_generate');
  const r = await gen.execute({ title: '只提标题的引用', observation: '观察里只出现标题 轮船，没有写 ID。' }, {});
  assert.equal(r.ok, true, JSON.stringify(r));
  const L = readLedger(files);
  assert.equal(L.sediments.find(function (x) { return x.id === 'P900-M2'; }).cites, 1,
    '标题 bigram≥0.6 也应被记作引用');
  assert.equal(L.sediments.find(function (x) { return x.id === 'P900-M1'; }).cites, 0);
  assert.equal(L.sediments.find(function (x) { return x.id === 'P900-M3'; }).cites, 0);
  assert.deepEqual(staleRefs(L), ['P900-M1', 'P900-M3']);
});
