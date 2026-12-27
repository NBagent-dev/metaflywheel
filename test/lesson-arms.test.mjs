// P612 · L3 执行器判据 —— 外部结果经策略臂接回下一次失败时注入的教训形态。
//
// 这是"记录半边"往"执行半边"的接线。判据要点：
//   ① 无识别臂（无 policy / 空 arms / 只有未识别臂）⇒ lesson-shown，渲染逐字沿用旧版；
//   ② 只认 lesson-full / lesson-compact，顺序 = policy.arms 顺序（第一个是现任）；
//   ③ 同一 seed 结果确定；explorePct=0 恒现任，=1 恒挑战者；默认 0.2 两臂都出现且现任更多；
//   ④ 顺序反转 ⇒ 现任反转（晋升改变下一次呈现的机制）；
//   ⑤ compact 保留纪律正文与出处、省略证据；full/legacy/未知 arm 逐字相同；
//   ⑥ 自动试次记录调用方实际分到的 arm；未传仍为 lesson-shown；
//   ⑦ host.js 静态接线：chooseLessonArm → 试次 arm 与 renderTrigger 是同一个变量。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  chooseLessonArm, lessonArmsOf, renderTrigger, lookUp,
  LESSON_ARM_FULL, LESSON_ARM_COMPACT, LESSON_ARM_LEGACY
} from '../engine/modules/triggers.mjs';
import { recordToolOutcome, AUTO_ARM } from '../engine/modules/auto-trials.mjs';

const TRIGGERS = [
  { trigger: 'edit-blocked', sedimentId: 'P027-M17', lesson: 'lesson-x', evidence: 'evidence-x' },
  { trigger: 'path-guess', sedimentId: 'P001-M1', lesson: 'lesson-y', evidence: 'evidence-y' }
];

const FULL_ONE = '⚠ 动作「edit-blocked」失败时该想起的纪律（来自 P027-M17）：\n'
  + '   · lesson-x\n'
  + '   · 上次犯的时候：evidence-x';

test('① 无识别臂 ⇒ legacy：无 policy / policy null / arms 空 / 只有未识别臂 / 非数组', () => {
  const states = [
    {}, { policy: null }, { policy: {} }, { policy: { arms: [] } },
    { policy: { arms: ['lesson', 'lesson-short'] } },
    { policy: { arms: 'lesson-compact' } },
    { policy: { arms: [null, '', 42] } }
  ];
  for (const st of states) {
    assert.equal(lessonArmsOf(st).length, 0, '过滤后不应有识别臂：' + JSON.stringify(st));
    assert.equal(chooseLessonArm(st, 'edit-blocked|edit|1'), LESSON_ARM_LEGACY, '无识别臂必须落回 legacy');
  }
  assert.equal(chooseLessonArm(null, 'seed'), LESSON_ARM_LEGACY);
  assert.equal(LESSON_ARM_LEGACY, 'lesson-shown');
});

test('② 识别臂过滤、去重、保持登记顺序；同一 seed 两次相同', () => {
  const st = { policy: { arms: ['other', 'lesson-compact', 'lesson-full', 'lesson-compact', ' lesson-full '] } };
  assert.deepEqual(lessonArmsOf(st), [LESSON_ARM_COMPACT, LESSON_ARM_FULL]);
  assert.equal(lessonArmsOf(st).length, 2, '重复与未识别臂必须被过滤');
  assert.equal(chooseLessonArm(st, 'seed-1', 0), LESSON_ARM_COMPACT, '第一个识别臂是现任');
  assert.equal(chooseLessonArm(st, 'seed-1', 1), LESSON_ARM_FULL, '唯一挑战者');
  assert.equal(chooseLessonArm(st, 'seed-1'), chooseLessonArm(st, 'seed-1'), '同一 seed 必须确定');
  assert.equal(chooseLessonArm(st, 'seed-2', 1), LESSON_ARM_FULL);
});

test('③ 顺序反转 = 现任反转；默认 80/20 两臂都出现且现任更多', () => {
  const a = { policy: { arms: ['lesson-full', 'lesson-compact'] } };
  const b = { policy: { arms: ['lesson-compact', 'lesson-full'] } };
  assert.equal(chooseLessonArm(a, 's', 0), LESSON_ARM_FULL);
  assert.equal(chooseLessonArm(b, 's', 0), LESSON_ARM_COMPACT);
  assert.equal(chooseLessonArm(a, 's', 1), LESSON_ARM_COMPACT);
  assert.equal(chooseLessonArm(b, 's', 1), LESSON_ARM_FULL);

  let full = 0, compact = 0;
  for (let i = 0; i < 1000; i++) {
    const got = chooseLessonArm(a, 'edit-blocked|edit|' + i);
    assert.ok(got === LESSON_ARM_FULL || got === LESSON_ARM_COMPACT, '分到未登记臂：' + got);
    if (got === LESSON_ARM_FULL) full++; else compact++;
  }
  assert.ok(compact > 50, '默认探索几乎没有出现挑战者：' + compact);
  assert.ok(full > compact, '现任不是多数：full=' + full + ' compact=' + compact);
  assert.ok(full + compact === 1000);
});

test('④ 渲染：未传 / lesson-full / lesson-shown / 未知 arm 与旧版逐字相同', () => {
  const r = lookUp(TRIGGERS, 'edit-blocked');
  assert.equal(r.found, true);
  for (const arm of [undefined, LESSON_ARM_FULL, LESSON_ARM_LEGACY, 'some-other-arm']) {
    assert.equal(renderTrigger('edit-blocked', r, arm), FULL_ONE, 'arm=' + String(arm) + ' 改变了旧版渲染');
  }
});

test('⑤ 紧凑臂：一行一条，保留纪律与出处、省略证据，且更短', () => {
  const r = lookUp(TRIGGERS, 'edit-blocked');
  const full = renderTrigger('edit-blocked', r, LESSON_ARM_FULL);
  const compact = renderTrigger('edit-blocked', r, LESSON_ARM_COMPACT);
  assert.equal(compact, '⚠ 失败纪律「edit-blocked」（P027-M17）：lesson-x');
  assert.ok(compact.includes('lesson-x'), '紧凑版隐藏了教训正文');
  assert.ok(compact.includes('P027-M17'), '紧凑版丢失了出处');
  assert.ok(!compact.includes('上次犯的时候'), '紧凑版仍含证据行');
  assert.ok(!compact.includes('evidence-x'), '紧凑版仍含 evidence');
  assert.ok(compact.length < full.length, '紧凑版没有更短');
  assert.equal(compact.split('\n').length, 1);

  const both = { found: true, list: TRIGGERS };
  assert.equal(renderTrigger('edit-blocked', both, LESSON_ARM_COMPACT).split('\n').length, 2, '每条触发器一行');
});

test('⑥ found=false ⇒ 任何 arm 下都沉默（空串）', () => {
  const empty = lookUp(TRIGGERS, '没有这个动作');
  assert.equal(empty.found, false);
  for (const arm of [undefined, LESSON_ARM_FULL, LESSON_ARM_COMPACT, LESSON_ARM_LEGACY]) {
    assert.equal(renderTrigger('没有这个动作', empty, arm), '');
  }
  assert.equal(renderTrigger('x', null, LESSON_ARM_COMPACT), '');
});

test('⑦ 自动试次记录实际 arm；未传或空白仍保持 lesson-shown 旧行为', () => {
  const a = recordToolOutcome([], {
    tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, arm: LESSON_ARM_COMPACT, at: 1000
  });
  assert.equal(a.opened.arm, LESSON_ARM_COMPACT);
  assert.equal(a.list[0].arm, LESSON_ARM_COMPACT);
  const b = recordToolOutcome([], {
    tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, at: 1000
  });
  assert.equal(b.opened.arm, AUTO_ARM);
  assert.equal(AUTO_ARM, LESSON_ARM_LEGACY);
  const c = recordToolOutcome([], {
    tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, arm: '   ', at: 1000
  });
  assert.equal(c.opened.arm, AUTO_ARM, '空白 arm 不得写进试次');
});

test('⑧ host.js 静态接线：chooseLessonArm 来自 triggers，同一 lessonArm 传给试次与渲染，且 fail-open', () => {
  const host = fs.readFileSync(new URL('../engine/host.js', import.meta.url), 'utf8');
  assert.ok(/import\s*\{[^}]*chooseLessonArm[^}]*\}\s*from\s*["']\.\/modules\/triggers\.mjs["']/.test(host), 'host 缺少 chooseLessonArm 的 import');
  const iArm = host.indexOf('chooseLessonArm(state,');
  assert.ok(iArm >= 0, 'host 没有调用 chooseLessonArm');
  assert.ok(host.indexOf("String(tf) + '|' + tnArm + '|' + autoAt") >= 0, '分臂种子应含失败类别、工具与时刻');
  const before = host.slice(Math.max(0, iArm - 400), iArm);
  assert.ok(before.lastIndexOf('try {') > before.lastIndexOf('} catch'), '分臂不在 try 块内（坏掉会阻断工具链）');
  assert.ok(host.indexOf('arm: lessonArm || undefined, at: autoAt') >= 0, '自动试次未记录实际渲染臂');
  assert.ok(host.indexOf('renderTrigger(tf, trig, lessonArm || undefined)') >= 0, 'renderTrigger 未使用同一臂');
});

test('⑨ 闭环（纯函数层）：分臂 → 渲染 → 试次记录同臂 → 下一次同工具成功结算为外生 1', () => {
  const state = { policy: { arms: ['lesson-full', 'lesson-compact'] } };
  const seed = 'edit-blocked|edit|12345';
  const arm = chooseLessonArm(state, seed, 1);
  assert.equal(arm, LESSON_ARM_COMPACT, '探索臂应为挑战者 compact');
  const shown = renderTrigger('edit-blocked', lookUp(TRIGGERS, 'edit-blocked'), arm);
  assert.ok(shown.startsWith('⚠ 失败纪律'), '渲染没有按分到的臂走');
  const a = recordToolOutcome([], {
    tool: 'edit', failed: true, actionType: 'edit-blocked', lessonShown: true, arm: arm, at: 1000
  });
  assert.equal(a.opened.arm, arm, '试次记录的臂与渲染臂不一致');
  assert.equal(a.opened.ctx, 'edit-blocked');
  const b = recordToolOutcome(a.list, { tool: 'edit', failed: false, actionType: '', lessonShown: false, at: 2000 });
  assert.equal(b.closed.id, a.opened.id);
  assert.equal(b.closed.outcome.value, 1);
  assert.equal(b.closed.outcome.source, 'tool');
  assert.equal(b.closed.arm, arm, '结算后应仍可追溯当次渲染臂');
});
