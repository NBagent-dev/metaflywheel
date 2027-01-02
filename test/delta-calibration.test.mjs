// P662 · δ 自报校准（v0，只读）：把"当时自报的 δ"与"后来是否被 ≥0.5 回溯"放进同一行。
// 旧代码自证：把 HEAD 版 tools.mjs 放进临时副本跑本文件时，④ 必红（state 报告没有 [校准·v0]，frameLog 没有 deltaBefore）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calibrateDelta, deltaCalibrationLine } from '../engine/modules/delta-calibration.mjs';
import { makeTools } from '../engine/modules/tools.mjs';

test('① calibrateDelta：p=首帧 δ0，y=曾被 ≥0.5 回溯；Brier / 均值 / 样本按口径算', () => {
  const state = {
    problems: {
      P1: { delta0: 0.1, frameLog: [{ at: 1, revision: null }, { at: 2, revision: 0.6 }] },
      P2: { delta0: 0.1, frameLog: [{ at: 1, revision: null }, { at: 2, revision: 0.2 }] },
      P3: { delta0: 0.2, frameLog: [{ at: 1, revision: null }] },
      P4: { delta0: 0.3, frameLog: [{ at: 1, revision: null }, { at: 2, revision: 0.5 }] }
    }
  };
  const c = calibrateDelta(state);
  assert.equal(c.n, 3, 'single-frame and no-delta0 problems must be excluded');
  assert.equal(c.revised, 2);
  assert.ok(Math.abs(c.baseRate - 2 / 3) < 1e-12);
  assert.ok(Math.abs(c.meanDelta0 - (0.1 + 0.1 + 0.3) / 3) < 1e-12);
  const want = ((0.1 - 1) ** 2 + (0.1 - 0) ** 2 + (0.3 - 1) ** 2) / 3;
  assert.ok(Math.abs(c.brier - want) < 1e-12, 'Brier mismatch: ' + c.brier + ' vs ' + want);
  assert.deepEqual(c.rows.map((r) => r.id + ':' + r.y), ['P1:1', 'P2:0', 'P4:1']);
});

test('② 负控：没有可对账的题 ⇒ n=0，校准行不出现（不凭空报数）', () => {
  assert.equal(calibrateDelta({ problems: { P1: { delta0: 0.1, frameLog: [{ revision: null }] } } }).n, 0);
  assert.equal(calibrateDelta({ problems: { P1: { delta0: 0.2 } } }).n, 0);
  assert.equal(deltaCalibrationLine({ problems: {} }), '');
  assert.equal(deltaCalibrationLine(null), '');
});

test('③ 行文案带样本量、实际大改、δ0 均值、Brier，并写明样本选择偏差', () => {
  const line = deltaCalibrationLine({
    problems: {
      P1: { delta0: 0.1, frameLog: [{ revision: null }, { revision: 0.6 }] },
      P2: { delta0: 0.1, frameLog: [{ revision: null }, { revision: 0.2 }] }
    }
  });
  assert.match(line, /\[校准·v0\]/);
  assert.match(line, /n=2/);
  assert.match(line, /实际大改 1\/2/);
  assert.match(line, /δ0 均值 0\.10/);
  assert.match(line, /Brier 0\.41/);
  assert.match(line, /选择偏差/);
});

function tool(tools, name) {
  const t = tools.find(function (x) { return x && x.name === name; });
  assert.ok(t, 'tool not registered: ' + name);
  return t;
}

test('④ 端到端（工具层）：二次 frame 的 frameLog 留下 deltaBefore/deltaAfter；mpm_flywheel_state 打印 [校准·v0]', async () => {
  const state = {
    problems: {
      P1: {
        id: 'P1', title: '校准端到端', observation: 'x', stage: 'G', framing: '',
        delta: null, epsilon: null, delta0: null, iteration: 0, reentries: 0, cost: 0, gain: 0,
        phi: null, lastRevision: null, frameLog: [], history: [], updatedAt: Date.now()
      }
    },
    sediments: [],
    valence: { events: [] }
  };
  const deps = {
    state: state,
    ensureLoaded: async function () {},
    adoptRoot: async function () {},
    persist: async function () { return { ok: true }; },
    need: function (args, keys) {
      return keys.filter(function (k) { return args[k] === undefined || args[k] === null || String(args[k]).trim() === ''; });
    },
    clamp01: function (v) { const n = typeof v === 'number' ? v : Number(v); return (isFinite(n) && n >= 0 && n <= 1) ? n : null; },
    fmtProblem: function (p) { return p.id + ' @' + p.stage; },
    touch: function (p, event, note) { p.history.push({ at: Date.now(), event: event, note: note || '' }); p.updatedAt = Date.now(); },
    valenceRecord: function () {},
    diag: { lastSource: 'test', lastRestore: null },
    getOutsideCalls: function () { return 0; },
    BOUNDARY_THRESHOLD: 6,
    valenceSummaryLine: function () { return ''; },
    retrievalHits: function () { return []; },
    directiveText: function () { return 'x'; },
    snapshot: function () {
      return {
        problems: [{ id: 'P1' }], sediments: [],
        stats: { active: 0, total: 1, byStage: { G: 0, F: 1, S: 0, C: 0, D: 0, E: 0 }, deposits: 0, cycles: 0, gain: 0, root: 'test', learnt: 0 }
      };
    }
  };
  const tools = makeTools(deps);
  const frame = tool(tools, 'mpm_frame');
  const a = '【初始状态】a；【目标状态】b；【约束】c；【可用算子】d；【成功判据】e';
  const b = '【初始状态】完全不同的 a2；【目标状态】换过的 b2；【约束】新的 c2；【可用算子】d2；【成功判据】e2';
  let r = await frame.execute({ problemId: 'P1', delta: 0.1, statement: a }, {});
  assert.equal(r.ok, true, JSON.stringify(r));
  r = await frame.execute({ problemId: 'P1', delta: 0.2, statement: b, reasoning: '新证据' }, {});
  assert.equal(r.ok, true, JSON.stringify(r));
  const fl = state.problems.P1.frameLog;
  assert.ok(fl.length >= 2, JSON.stringify(fl));
  const last = fl[fl.length - 1];
  assert.equal(last.deltaBefore, 0.1, 'deltaBefore must carry the δ that was in force before this re-frame');
  assert.equal(last.deltaAfter, 0.2);
  const st = await tool(tools, 'mpm_flywheel_state').execute({}, {});
  assert.equal(st.ok, true, JSON.stringify(st));
  assert.match(String(st.report), /\[校准·v0\]/, 'state report must carry the calibration line: ' + st.report);
});
