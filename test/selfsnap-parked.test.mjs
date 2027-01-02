// P660 · 在轮身份瘦身：已搁置（非开放）的题不再逐条常驻，只留计数；开放题按理论文档保留。
// 旧代码自证：把 HEAD 版 selfsnap.mjs 放进临时副本跑本文件时，①/② 必红
//   （STASHED-ONE / STASHED-TWO 出现在在轮身份行、且没有「题已搁置」计数）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderSelfSnapshot } from '../engine/modules/selfsnap.mjs';
import { setLocaleOverride } from '../engine/modules/i18n.mjs';

function render(locale, overrides) {
  const now = Date.now();
  setLocaleOverride(locale);
  try {
    return renderSelfSnapshot({
      state: {
        seq: 1,
        problems: {
          PA: { id: 'PA', title: 'ACTIVE-ONE', stage: 'S', updatedAt: now, cost: 1 },
          PB: { id: 'PB', title: 'STASHED-ONE', stage: 'S', updatedAt: now, cost: 1, parked: { at: now, awakenWhen: 'cites:P108-M64' } },
          PC: { id: 'PC', title: 'STASHED-TWO', stage: 'F', updatedAt: now, cost: 1, parked: { at: now, awakenWhen: 'user:reply' } },
          PD: { id: 'PD', title: 'PARKED-OPEN', stage: 'S', updatedAt: now, cost: 1, parked: { at: now, awakenWhen: 'exists:new-evidence' }, openEnded: true },
          PE: { id: 'PE', title: 'FRESH-C', stage: 'C', updatedAt: now, cost: 1 }
        },
        sediments: [],
        patrol: { rounds: 1, lastAt: now },
        measure: {},
        constitution: { autonomy: true, log: [] },
        valence: { events: [] },
        narrations: []
      },
      perception: { lastInboxAt: now - 60000, inboxCount: 1, sessionStarts: 1 },
      outsideCalls: 0, drift: { active: false, reason: '' }, retrievalHits: () => [],
      valenceSummaryLine: () => '', directiveText: () => 'x',
      isParked: (p) => !!(p && p.parked), isOpen: (p) => !!(p && p.openEnded),
      BOUNDARY_THRESHOLD: 5, runStampLine: () => '',
      ...(overrides || {})
    });
  } finally {
    setLocaleOverride(null);
  }
}

function identityOf(text) {
  return text.split('\n').find(function (l) {
    return l.indexOf('在轮身份') >= 0 || l.indexOf('In flight') >= 0;
  }) || '';
}

test('① zh：非开放搁置题标题不进在轮身份，计数可见；在轮题、开放题、新课 C 仍在', () => {
  const line = identityOf(render('zh'));
  assert.ok(line.includes('ACTIVE-ONE'), '在轮题必须仍在：' + line);
  assert.ok(line.includes('FRESH-C'), '新课 C 必须仍在：' + line);
  assert.ok(line.includes('PARKED-OPEN'), '搁置的开放题必须继续显示：' + line);
  assert.ok(!line.includes('STASHED-ONE') && !line.includes('STASHED-TWO'), '非开放搁置题不得逐条出现：' + line);
  assert.ok(line.includes('2 题已搁置，不在轮'), '搁置数必须可见：' + line);
});

test('② en：同一行为走英文词条，且不夹中文', () => {
  const line = identityOf(render('en'));
  assert.ok(line.includes('ACTIVE-ONE') && line.includes('PARKED-OPEN'), line);
  assert.ok(!line.includes('STASHED-ONE') && !line.includes('STASHED-TWO'), line);
  assert.ok(line.includes('2 parked, not in flight'), '英文计数不可少：' + line);
  assert.doesNotMatch(line, /[\u4e00-\u9fff]/, '英文在轮身份行不得夹中文：' + line);
});

test('③ 负控：判定读的是 isParked——关掉它后搁置题标题回来、计数消失', () => {
  const line = identityOf(render('zh', { isParked: () => false }));
  assert.ok(line.includes('STASHED-ONE') && line.includes('STASHED-TWO'), '判据必须能被失败：' + line);
  assert.ok(!line.includes('题已搁置'), '没有搁置时不应出现计数：' + line);
});
