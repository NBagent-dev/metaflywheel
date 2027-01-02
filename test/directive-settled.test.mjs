// P667 · 指令流漏掉了 settled：已结账（P047 终态）的题还占着指令位、重复问「判定复用价值」。
// 旧代码自证：临时副本换回 HEAD 版 engine/modules/core.mjs，①③④ 红（旧代码不跳过 settled）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directiveText } from '../engine/modules/core.mjs';

const NOW = Date.now();
const QUIET = '静息——纯问答直接回答；实质工作先 mpm_generate/mpm_micro 建账';
const OWED = '先入账再工作：mpm_micro 一息入账或 mpm_generate 建题（纯问答可直接回答）';
const SETTLED = { at: NOW - 1000, via: 'micro-none' };

/** 与真实注入同形的依赖对象。 */
function makeD(problems, opts) {
  return {
    state: { problems: problems },
    isParked: function (p) { return !!(p && (p.parked || p.parked === true)); },
    isOpen: function (p) { return !!(p && p.openEnded); },
    outsideCalls: 0,
    BOUNDARY_THRESHOLD: 6,
    ...(opts || {})
  };
}

function prob(extra) {
  return Object.assign({ stage: 'C', updatedAt: NOW, cost: 1, delta: 0.1, epsilon: 0.05 }, extra || {});
}

test('① settled C（无 deposit、updatedAt 刚刚）不占指令位：已判定过的题不再被问「判定复用价值」', () => {
  const d = makeD({ P900: prob({ id: 'P900', settled: SETTLED }) });
  const out = directiveText(d);
  assert.equal(out, QUIET, 'settled 的 C 题必须退出指令流，实得：' + out);
});

test('② 负控：同样的 C 但不 settled 仍然被选（未结账的 C 还在等「判定复用价值」）', () => {
  const d = makeD({ P900: prob({ id: 'P900' }) });
  const out = directiveText(d);
  assert.equal(out, '【P900】已收敛：判定复用价值——mpm_deposit 或记 none', '不许把未结账的 C 也跳过：' + out);
});

test('③ settled C 更新 + 未结账 C 更旧 ⇒ 指向未结账的那道（旧代码会选已结账的更新闻题）', () => {
  const d = makeD({
    P900: prob({ id: 'P900', settled: SETTLED, updatedAt: NOW }),
    P901: prob({ id: 'P901', updatedAt: NOW - 10 * 60000 })
  });
  const out = directiveText(d);
  assert.equal(out, '【P901】已收敛：判定复用价值——mpm_deposit 或记 none', '应指向未结账的旧 C：' + out);
});

test('④ settled 的 S 也不占指令位（终态跳过是通用的，不只对 C）', () => {
  const d = makeD({ P902: prob({ id: 'P902', stage: 'S', epsilon: 0.4, settled: SETTLED }) });
  const out = directiveText(d);
  assert.equal(out, QUIET, 'settled 的 S 题必须退出指令流（旧代码会选它）：' + out);
});

test('⑤ 既有规则未变：未结账 C 超 24h / 有 deposit 都跳过；活跃题照常被选', () => {
  const stale = makeD({
    P910: prob({ id: 'P910', updatedAt: NOW - 25 * 3600 * 1000 }),
    P911: prob({ id: 'P911', stage: 'S', epsilon: 0.4, updatedAt: NOW - 60000 })
  });
  assert.equal(directiveText(stale), '【P911】继续求解；ε≤0.25 且 δ≤0.35 且证据充分时 mpm_converge');

  const deposited = makeD({
    P912: prob({ id: 'P912', deposit: { id: 'P912-M1' }, updatedAt: NOW }),
    P913: prob({ id: 'P913', stage: 'S', epsilon: 0.4, updatedAt: NOW - 60000 })
  });
  assert.equal(directiveText(deposited), '【P913】继续求解；ε≤0.25 且 δ≤0.35 且证据充分时 mpm_converge');

  const onlyStale = makeD({ P914: prob({ id: 'P914', updatedAt: NOW - 25 * 3600 * 1000 }) });
  assert.equal(directiveText(onlyStale), QUIET, '超 24h 的旧 C 题（原规则）不应被选');
});

test('⑥ 只有 settled 题时：无越界 ⇒ 静息；outsideCalls 达到门槛 ⇒ 先入账再工作', () => {
  const calm = makeD({ P920: prob({ id: 'P920', settled: SETTLED }) });
  assert.equal(directiveText(calm), QUIET);
  const owed = makeD({ P921: prob({ id: 'P921', settled: SETTLED }) }, { outsideCalls: 6 });
  assert.equal(directiveText(owed), OWED, '没有可推进的题且账外调用越界时必须提示先入账：' + directiveText(owed));
});

test('⑦ 搁置 / 开放题规则未变：它们与 settled 一样不进指令流', () => {
  const parked = makeD({
    P930: prob({ id: 'P930', stage: 'S', parked: { at: NOW, awakenWhen: 'x' } }),
    P931: prob({ id: 'P931', stage: 'G' })
  });
  assert.equal(directiveText(parked), '【P931】立即 mpm_frame：五要素陈述+δ，未界定不得求解');
  const open = makeD({ P932: prob({ id: 'P932', stage: 'S', openEnded: { kind: 'permanently-open' } }) });
  assert.equal(directiveText(open), QUIET);
});
