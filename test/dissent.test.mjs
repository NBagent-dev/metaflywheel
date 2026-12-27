// P611 · 异议账判据 —— 代理对用户提出有根据的反对，而不是又一本自说自话的笔记。
//
// 负控就是全部要点：
//   ① 五件必填（topic/stance/grounds/alternative/falsifier）缺一不建；
//   ② closed 不可重开、不可改 outcome/resolution；
//   ③ overridden 是合法结果（用户拥有最终否决），必须被记而不是被藏；
//   ④ 归并时 closed 压过 open（重启不能把已回应的异议变回未回应）；
//   ⑤ 空账不显示（不凭空说“我有异议”）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DISSENT_MAX, DISSENT_OUTCOMES, normalizeDissent, openDissent, closeDissent,
  mergeDissents, dissentById, openDissents, tallyDissents, dissentLine
} from '../engine/modules/dissent.mjs';

function base(extra) {
  return Object.assign({
    id: 'd1', at: 1000, topic: '愿景措辞',
    stance: '共同演化是可执行层，不是创造意识的替代',
    grounds: 'P552-M464; principal 攻关方向',
    alternative: '保留两条，分别标注工程层与远景',
    falsifier: '若用户明确确认以共同演化替换愿景，我会改口'
  }, extra || {});
}

test('① 五件必填：缺 topic/stance/grounds/alternative/falsifier 任一 ⇒ 拒绝，不建空壳', () => {
  const fields = ['topic', 'stance', 'grounds', 'alternative', 'falsifier'];
  for (const f of fields) {
    const b = base({ id: 'd-' + f });
    delete b[f];
    const r = openDissent([], b);
    assert.equal(r.entry, null, '缺 ' + f + ' 仍被建了异议');
    assert.ok(r.reason.length > 0, '拒绝必须给原因');
    assert.equal(r.list.length, 0);
  }
  for (const f of fields) {
    const b = base({ id: 'd-empty-' + f });
    b[f] = '   ';
    assert.equal(openDissent([], b).entry, null, '空白 ' + f + ' 被收');
  }
  const ok = openDissent([], base({ id: 'ok' }));
  assert.ok(ok.entry, '五件齐全必须能开');
  assert.equal(ok.entry.status, 'open');
  assert.equal(ok.entry.outcome, null);
  assert.equal(ok.entry.resolution, '');
});

test('② 重复 id 被拒；dissentById / openDissents 只认真的记录', () => {
  const a = openDissent([], base({ id: 'd1' }));
  const dup = openDissent(a.list, base({ id: 'd1', stance: '另一立场' }));
  assert.equal(dup.entry, null, '重复 id 覆盖了已有异议');
  assert.equal(dup.list.length, 1);
  assert.equal(dup.list[0].stance, base().stance);
  assert.equal(dissentById(a.list, 'd1').id, 'd1');
  assert.equal(dissentById(a.list, 'zzz'), null);
  assert.equal(openDissents(a.list).length, 1);
  assert.equal(openDissents([normalizeDissent(base({ id: 'x', status: 'closed', outcome: 'accepted', resolution: '同意' }))]).length, 0);
});

test('③ 结算：无此 id / 非法 outcome / 空 resolution 都拒绝；合法 outcome 关闭', () => {
  const o = openDissent([], base({ id: 'd1' }));
  assert.equal(closeDissent(o.list, 'nope', { outcome: 'accepted', resolution: '同意' }).entry, null);
  for (const bad of ['', 'agreed', 'accepted-by-me', null, 'ACCEPTED']) {
    const r = closeDissent(o.list, 'd1', { outcome: bad, resolution: '同意' });
    assert.equal(r.entry, null, '非法 outcome 被收：' + String(bad));
  }
  assert.equal(closeDissent(o.list, 'd1', { outcome: 'accepted', resolution: '   ' }).entry, null, '空 resolution 被收');
  for (const outcome of DISSENT_OUTCOMES) {
    const r = closeDissent(openDissent([], base({ id: 'c-' + outcome })).list, 'c-' + outcome, { outcome: outcome, resolution: '回应', at: 2000 });
    assert.ok(r.entry, outcome + ' 是合法结算却被拒');
    assert.equal(r.entry.status, 'closed');
    assert.equal(r.entry.outcome, outcome);
    assert.equal(r.entry.resolution, '回应');
    assert.equal(r.entry.closedAt, 2000);
  }
});

test('④ closed 不可重开、不可改分：再关/改 outcome 都被拒，原结果不变', () => {
  const o = openDissent([], base({ id: 'd1' }));
  const c = closeDissent(o.list, 'd1', { outcome: 'overridden', resolution: '我坚持原方案', at: 2000 });
  assert.equal(c.entry.outcome, 'overridden', 'overridden 必须可被记——用户拥有否决权');
  const again = closeDissent(c.list, 'd1', { outcome: 'accepted', resolution: '改口', at: 3000 });
  assert.equal(again.entry, null, '已关闭的异议被再次结算/改分');
  assert.equal(again.list[0].outcome, 'overridden');
  assert.equal(again.list[0].resolution, '我坚持原方案');
  assert.equal(again.list[0].closedAt, 2000);
  const reopen = openDissent(again.list, base({ id: 'd1', stance: '新立场' }));
  assert.equal(reopen.entry, null, '已关闭的异议被重开');
  assert.equal(reopen.list.length, 1);
});

test('⑤ 归并：closed 压过 open（两种顺序都测），去重、按时间排序', () => {
  const openCopy = normalizeDissent(base({ id: 'd1' }));
  const closedCopy = normalizeDissent(base({ id: 'd1', status: 'closed', outcome: 'accepted', resolution: '同意', at: 1500, closedAt: 1600 }));
  assert.equal(openCopy.status, 'open');
  assert.equal(closedCopy.status, 'closed');
  for (const pair of [[[openCopy], [closedCopy]], [[closedCopy], [openCopy]]]) {
    const m = mergeDissents(pair[0], pair[1]);
    assert.equal(m.length, 1);
    assert.equal(m[0].status, 'closed', '重启把已回应的异议变回了未回应');
    assert.equal(m[0].outcome, 'accepted');
  }
  const m2 = mergeDissents([openDissents([normalizeDissent(base({ id: 'd1', at: 1000 }))])[0]], [normalizeDissent(base({ id: 'd1', at: 1001, status: 'closed', outcome: 'overridden', resolution: '否' }))]);
  assert.equal(m2[0].closedAt, 1001);
  assert.equal(m2[0].outcome, 'overridden');
});

test('⑥ 有界：超过 DISSENT_MAX 丢最旧保留最新；open/closed 都计数', () => {
  let arr = [];
  for (let i = 0; i < DISSENT_MAX + 3; i++) {
    arr = openDissent(arr, base({ id: 'D' + i, at: i + 1 })).list;
  }
  assert.equal(arr.length, DISSENT_MAX, 'open 未按上限裁剪');
  assert.equal(arr[0].id, 'D3', '最旧的 3 条应被裁掉');
  const merged = mergeDissents([], Array.from({ length: DISSENT_MAX + 5 }, function (_, i) { return base({ id: 'M' + i, at: i + 1 }); }));
  assert.equal(merged.length, DISSENT_MAX);
  assert.equal(merged[merged.length - 1].id, 'M' + (DISSENT_MAX + 4));
});

test('⑦ tally 与 dissentLine：空账返回空串；有账时未回应/结局都可见（中英都渲染）', () => {
  assert.equal(dissentLine({ dissents: [] }, 3, 'zh'), '');
  assert.equal(dissentLine({}, 3, 'zh'), '', '没有 dissents 字段不得凭空出字');
  let arr = [];
  arr = openDissent(arr, base({ id: 'o1', at: 1000 })).list;
  arr = openDissent(arr, base({ id: 'o2', at: 1100 })).list;
  const c = closeDissent(arr, 'o1', { outcome: 'accepted', resolution: '同意', at: 1200 });
  arr = c.list;
  const tl = tallyDissents(arr);
  assert.equal(tl.total, 2);
  assert.equal(tl.open, 1);
  assert.equal(tl.closed, 1);
  assert.equal(tl.outcomes.accepted, 1);
  const zh = dissentLine({ dissents: arr }, 3, 'zh');
  assert.ok(zh.indexOf('异议账') >= 0);
  assert.ok(zh.indexOf('未回应 1') >= 0, zh);
  assert.ok(zh.indexOf('接受 1') >= 0, zh);
  const en = dissentLine({ dissents: arr }, 3, 'en');
  assert.ok(en.length > 0 && en.indexOf('Dissent ledger') >= 0, 'en 未渲染：' + en);
  assert.ok(en.indexOf('1 unanswered') >= 0, en);
  for (const s of [zh, en]) assert.ok(s.indexOf('⟨') < 0, '缺 i18n 键：' + s);
});

test('⑧ 负控：非法 outcome 的“closed”记录不得以关闭态归并/记账', () => {
  const bad = normalizeDissent(base({ id: 'bad', status: 'closed', outcome: 'agreed', resolution: 'x' }));
  assert.equal(bad.status, 'open', '非法 outcome 的 closed 记录被保留为 closed');
  assert.equal(bad.outcome, null);
  const noRes = normalizeDissent(base({ id: 'bad2', status: 'closed', outcome: 'accepted', resolution: '' }));
  assert.equal(noRes.status, 'open', '无 resolution 的 closed 记录被保留为 closed');
});
