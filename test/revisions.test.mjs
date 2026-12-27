// P611 · 双向修订账判据 —— 谁改了立场、从什么到什么、被什么触发。
//
// 负控：缺 side/key/from/to/trigger 不记；from===to 不算修订；非法 side 不记；
// 不修改传入列表；归并按 id、排序、有界；空账不显示（不凭空说“谁改过”）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  REVISIONS_MAX, REVISION_SIDES, normalizeRevision, recordRevision,
  mergeRevisions, revisionById, tallyRevisions, revisionLine
} from '../engine/modules/revisions.mjs';

function base(extra) {
  return Object.assign({
    id: 'r1', at: 1000, side: 'user', key: '愿景',
    from: '创造意识', to: '共同演化',
    trigger: '六轮讨论后的重新表述', confirmedBy: 'user'
  }, extra || {});
}

test('① 必填与白名单：缺 key/from/to/trigger、坏 side、from===to 都拒绝', () => {
  for (const f of ['key', 'from', 'to', 'trigger']) {
    const b = base({ id: 'r-' + f });
    delete b[f];
    assert.equal(recordRevision([], b).entry, null, '缺 ' + f + ' 仍被记');
  }
  for (const bad of ['', 'model', 'both', null]) {
    assert.equal(recordRevision([], base({ side: bad })).entry, null, '非法 side 被收：' + String(bad));
  }
  assert.equal(recordRevision([], base({ from: '同一句', to: '同一句' })).entry, null, 'from===to 的噪声被当修订');
  assert.equal(recordRevision([], base({ confirmedBy: 'nobody' })).entry, null, '非法 confirmedBy 被收');
  assert.deepEqual(Array.from(REVISION_SIDES), ['user', 'agent']);
  const rec = normalizeRevision(base());
  assert.ok(rec);
  assert.equal(rec.side, 'user');
  assert.equal(rec.confirmedBy, 'user');
  assert.equal(rec.from, '创造意识');
  assert.equal(rec.to, '共同演化');
  const agent = normalizeRevision(base({ id: 'r-agent', side: 'agent', confirmedBy: undefined }));
  assert.equal(agent.confirmedBy, 'agent', 'confirmedBy 默认应跟随 side');
});

test('② 追加不改旧列表；重复 id 拒绝；recordRevision 返回新列表', () => {
  const original = [];
  const a = recordRevision(original, base());
  assert.equal(original.length, 0, 'recordRevision 修改了传入列表');
  assert.equal(a.list.length, 1);
  const dup = recordRevision(a.list, base({ to: '别的词' }));
  assert.equal(dup.entry, null, '重复 id 覆盖了修订');
  assert.equal(dup.list.length, 1);
  assert.equal(dup.list[0].to, '共同演化');
  assert.equal(revisionById(a.list, 'r1').id, 'r1');
  assert.equal(revisionById(a.list, 'nope'), null);
});

test('③ 归并：按 id 去重、按时间排序、有界；不同 id 都保留', () => {
  let arr = [];
  for (let i = 0; i < REVISIONS_MAX + 5; i++) {
    arr.push(base({ id: 'R' + i, at: i + 1, key: 'K' + i }));
  }
  const m = mergeRevisions([], arr);
  assert.equal(m.length, REVISIONS_MAX, '未按上限裁剪');
  assert.equal(m[0].id, 'R5');
  assert.equal(m[m.length - 1].id, 'R' + (REVISIONS_MAX + 4));
  const x = normalizeRevision(base({ id: 'x', at: 100 }));
  const y = normalizeRevision(base({ id: 'y', at: 50 }));
  const sorted = mergeRevisions([x], [y, x]);
  assert.deepEqual(sorted.map(function (e) { return e.id; }), ['y', 'x']);
  assert.equal(tallyRevisions([x, y, base({ id: 'z', side: 'agent', at: 60 })]).total, 3);
});

test('④ revisionLine 与 tally：用户/代理分开计数；中英渲染；空账为空串', () => {
  assert.equal(revisionLine({ revisions: [] }, 2, 'zh'), '');
  assert.equal(revisionLine({}, 2, 'zh'), '', '没有 revisions 字段不得凭空出字');
  let arr = [];
  arr = recordRevision(arr, base({ id: 'u1', at: 1000 })).list;
  arr = recordRevision(arr, base({ id: 'a1', at: 2000, side: 'agent', key: 'policy:edit-blocked', from: 'lesson', to: 'lesson-short', trigger: '四道门通过', confirmedBy: 'agent' })).list;
  const tl = tallyRevisions(arr);
  assert.deepEqual(tl, { total: 2, user: 1, agent: 1 });
  const zh = revisionLine({ revisions: arr }, 2, 'zh');
  assert.ok(zh.indexOf('修订账') >= 0, zh);
  assert.ok(zh.indexOf('共 2 条') >= 0, zh);
  assert.ok(zh.indexOf('用户 1') >= 0 && zh.indexOf('代理 1') >= 0, zh);
  const en = revisionLine({ revisions: arr }, 2, 'en');
  assert.ok(en.indexOf('Revision ledger') >= 0, en);
  assert.ok(en.indexOf('2 total') >= 0, en);
  for (const s of [zh, en]) assert.ok(s.indexOf('⟨') < 0, '缺 i18n 键：' + s);
  assert.equal(revisionLine({ revisions: arr }, 2, 'zh').indexOf('创造意识') >= 0, true, '旧值必须可见');
});
