// P663 · 生命体征卡接进引擎：
//   heartbeat.mjs 的 vitals / vitalsLine 被按需的 mpm_flywheel_state 调用；
//   .mpm/unforeseen.json 不在 state 里：读不到/损坏必须显示「缺」，不许显示成 0。
// 旧代码自证：把 HEAD 版 tools.mjs 放进临时副本，③④⑤ 红（报告里没有 [生命体征]）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vitals, vitalsLine } from '../engine/modules/heartbeat.mjs';
import { makeTools } from '../engine/modules/tools.mjs';

function tool(tools, name) {
  const t = tools.find(function (x) { return x && x.name === name; });
  assert.ok(t, 'tool not registered: ' + name);
  return t;
}

/** 工具层最小 deps：带一个内存 fs 与一个假沉积根。 */
function makeDeps(files) {
  const rootPath = 'C:/fake-root';
  const state = {
    seq: 3, problems: {}, sediments: [], hits: [], adopts: [], narrations: [],
    valence: { events: [] }
  };
  const deps = {
    state: state,
    fsSvc: {
      resolve: async function (p) { return p; },
      readText: async function (p) {
        if (!files.has(p)) { const e = new Error('ENOENT: ' + p); e.code = 'ENOENT'; throw e; }
        return files.get(p);
      }
    },
    root: { current: rootPath },
    ensureLoaded: async function () {},
    adoptRoot: async function () {},
    persist: async function () { return { ok: true }; },
    need: function (args, keys) {
      return keys.filter(function (k) { return args[k] === undefined || args[k] === null || String(args[k]).trim() === ''; });
    },
    clamp01: function (v) { const n = typeof v === 'number' ? v : Number(v); return (isFinite(n) && n >= 0 && n <= 1) ? n : null; },
    fmtProblem: function (p) { return p.id + ' @' + p.stage; },
    touch: function () {},
    valenceRecord: function () {},
    diag: { lastSource: 'test', lastRestore: null },
    getOutsideCalls: function () { return 0; },
    BOUNDARY_THRESHOLD: 6,
    valenceSummaryLine: function () { return ''; },
    retrievalHits: function () { return []; },
    directiveText: function () { return 'x'; },
    snapshot: function () {
      return {
        problems: [], sediments: [],
        stats: { active: 0, total: 0, byStage: { G: 0, F: 0, S: 0, C: 0, D: 0, E: 0 }, deposits: 0, cycles: 0, gain: 0, root: 'test', learnt: 0 }
      };
    }
  };
  return deps;
}

const UNF = 'C:/fake-root/.mpm/unforeseen.json';

test('① vitalsLine：紧凑单行，数值与未预见类型账一并在场（缺项显示「缺」）', () => {
  const st = {
    seq: 7, problems: {}, sediments: [{ id: 'S1' }, { id: 'S2' }],
    hits: [{ id: 'H1', disposedAt: 1 }, { id: 'H2' }],
    adopts: [{ id: 'A1' }], narrations: [], valence: { events: [] },
    constitution: { autonomy: true, log: [] }, principal: [], unknowns: []
  };
  const v = vitals(st, [{ at: 1, what: 'x', category: '新类', isOldType: false }]);
  assert.equal(v.ok, true, JSON.stringify(v));
  const line = vitalsLine(v);
  assert.match(line, /^\[生命体征\] /);
  for (const frag of ['题 7', '沉积 2', '真采用 1', '命中 2', '未处置 1', '叙述 0', '回环率 50%', '未预见后果 1（1 类 · 类型还在变）']) {
    assert.ok(line.includes(frag), '缺少片段「' + frag + '」：' + line);
  }
  assert.match(line, /可量指标 \d+\/\d+/);
});

test('② 负控：未预见账没有提供（非数组）⇒ 显示「—（缺）」而不是 0，并列入缺项', () => {
  const v = vitals({ sediments: [], problems: {}, hits: [], seq: 1 }, null);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.ok(v.missing.includes('未预见后果'), 'missing 应包含 未预见后果：' + JSON.stringify(v.missing));
  const line = vitalsLine(v);
  assert.match(line, /未预见后果 —（缺）/);
  assert.match(line, /缺 \d+ 项：/);
  assert.ok(line.includes('未预见后果'), line);
});

test('③ 工具层：mpm_flywheel_state 读出 .mpm/unforeseen.json 的 2 条 entries 并打 [生命体征]', async () => {
  const files = new Map();
  files.set(UNF, JSON.stringify({
    entries: [
      { at: 1, what: 'a', category: 'A', isOldType: false },
      { at: 2, what: 'b', category: 'A', isOldType: true }
    ]
  }));
  const tools = makeTools(makeDeps(files));
  const st = await tool(tools, 'mpm_flywheel_state').execute({}, {});
  assert.equal(st.ok, true, JSON.stringify(st));
  assert.match(String(st.report), /\[生命体征\]/);
  assert.ok(String(st.report).includes('未预见后果 2（1 类 · 类型还在变）'), st.report);
  assert.ok(String(st.report).includes('沉积 0'), st.report);
});

test('④ 未预见账文件不存在（ENOENT）⇒ 0 且注明「从未记录」（不是「缺」）', async () => {
  const tools = makeTools(makeDeps(new Map()));
  const st = await tool(tools, 'mpm_flywheel_state').execute({}, {});
  assert.equal(st.ok, true, JSON.stringify(st));
  assert.ok(String(st.report).includes('未预见后果 0（从未记录）'), String(st.report));
  assert.ok(!String(st.report).includes('未预见后果 —（缺）'), String(st.report));
});

test('⑤ 未预见账损坏（JSON 解析失败）⇒ 「—（缺）」与缺项，不静默显示 0', async () => {
  const files = new Map();
  files.set(UNF, '{not json');
  const tools = makeTools(makeDeps(files));
  const st = await tool(tools, 'mpm_flywheel_state').execute({}, {});
  assert.equal(st.ok, true, JSON.stringify(st));
  assert.ok(String(st.report).includes('未预见后果 —（缺）'), String(st.report));
  assert.match(String(st.report), /缺 \d+ 项：[^\n]*未预见后果/);
});
