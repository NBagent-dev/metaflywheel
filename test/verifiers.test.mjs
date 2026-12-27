// L3 P608 · Frozen-verifier judges — a scorer fixed before the trial, tamper-evident afterwards.
//
// The negative controls: a verifier with a malformed record is never accepted; file order must not
// change the digest; changing id / command / any file hash must change the digest; a missing or
// modified file must be reported (not silently skipped).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sha256Hex, normalizeVerifier, verifierDigest, checkFrozen } from '../engine/modules/verifiers.mjs';

const H1 = sha256Hex('alpha');
const H2 = sha256Hex('beta');

function sample(extra) {
  return Object.assign({
    id: 'v-acceptance-1',
    command: 'node --test test/acceptance.test.mjs',
    description: 'frozen acceptance suite',
    files: [
      { path: 'test/acceptance.test.mjs', sha256: H1 },
      { path: 'test/fixtures/a.json', sha256: H2 }
    ]
  }, extra || {});
}

test('① sha256 已知向量（防自写哈希与标准脱节）', () => {
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
});

test('② 规范化：缺 id / 缺文件 / 坏哈希 / 重复路径 一律拒绝；合法记录文件按路径排序、哈希小写', () => {
  assert.equal(normalizeVerifier(null), null);
  assert.equal(normalizeVerifier({ files: [{ path: 'a', sha256: H1 }] }), null, '缺 id 被收');
  assert.equal(normalizeVerifier({ id: 'v', files: [] }), null, '空文件表被收');
  assert.equal(normalizeVerifier({ id: 'v' }), null);
  assert.equal(normalizeVerifier({ id: 'v', files: [{ path: 'a', sha256: 'xyz' }] }), null, '坏哈希被收');
  assert.equal(normalizeVerifier({ id: 'v', files: [{ path: '', sha256: H1 }] }), null);
  assert.equal(normalizeVerifier({
    id: 'v', files: [{ path: 'a', sha256: H1 }, { path: 'a', sha256: H2 }]
  }), null, '同一路径两个哈希被收（歧义验证器）');
  const v = normalizeVerifier({
    id: 'v', files: [{ path: 'z.mjs', sha256: H2.toUpperCase() }, { path: 'a.mjs', sha256: H1 }]
  });
  assert.ok(v);
  assert.deepEqual(v.files.map(function (f) { return f.path; }), ['a.mjs', 'z.mjs'], '文件未按路径规范化排序');
  assert.equal(v.files[0].sha256, H1);
  assert.equal(v.files[1].sha256, H2.toLowerCase());
});

test('③ digest：顺序无关、内容相关、非法记录为空串', () => {
  const a = sample();
  const b = sample({ files: [a.files[1], a.files[0]] });
  const da = verifierDigest(a);
  assert.match(da, /^[0-9a-f]{64}$/);
  assert.equal(da, verifierDigest(b), '文件顺序改变了 digest（顺序无关性失效）');
  assert.notEqual(da, verifierDigest(sample({ id: 'v-acceptance-2' })), '改 id 未改变 digest');
  assert.notEqual(da, verifierDigest(sample({ command: 'node --test other.mjs' })), '改 command 未改变 digest');
  assert.notEqual(da, verifierDigest(sample({
    files: [{ path: 'test/acceptance.test.mjs', sha256: H2 }, { path: 'test/fixtures/a.json', sha256: H2 }]
  })), '改文件哈希未改变 digest');
  assert.equal(verifierDigest({ id: 'v', files: [] }), '', '非法验证器的 digest 必须是空串');
  // description / createdAt 不冻结，改了不应改变 digest
  assert.equal(da, verifierDigest(sample({ description: 'other note', createdAt: 123 })));
});

test('④ checkFrozen：全匹配才 ok；缺文件、被改文件都必须逐条报出', () => {
  const v = sample();
  const actual = {
    'test/acceptance.test.mjs': H1,
    'test/fixtures/a.json': H2
  };
  const ok = checkFrozen(v, actual);
  assert.equal(ok.ok, true);
  assert.equal(ok.checked, 2);
  assert.deepEqual(ok.missing, []);
  assert.deepEqual(ok.mismatched, []);

  const miss = checkFrozen(v, { 'test/acceptance.test.mjs': H1 });
  assert.equal(miss.ok, false);
  assert.deepEqual(miss.missing, ['test/fixtures/a.json'], '缺失文件没被列为 missing');
  assert.deepEqual(miss.mismatched, []);

  const changed = checkFrozen(v, {
    'test/acceptance.test.mjs': sha256Hex('alpha-tampered'),
    'test/fixtures/a.json': H2
  });
  assert.equal(changed.ok, false);
  assert.equal(changed.mismatched.length, 1);
  assert.equal(changed.mismatched[0].path, 'test/acceptance.test.mjs');
  assert.equal(changed.mismatched[0].expected, H1);
  assert.equal(changed.mismatched[0].actual, sha256Hex('alpha-tampered'));

  const both = checkFrozen(v, { 'test/fixtures/a.json': H1 });
  assert.equal(both.ok, false);
  assert.deepEqual(both.missing, ['test/acceptance.test.mjs']);
  assert.equal(both.mismatched[0].path, 'test/fixtures/a.json');

  // 负控：非法验证器不能"默认通过"
  assert.equal(checkFrozen({ id: 'v', files: [] }, actual).ok, false);
  // 空哈希视作缺失，不是"空串等于空串"
  const empty = checkFrozen(v, { 'test/acceptance.test.mjs': H1, 'test/fixtures/a.json': '' });
  assert.equal(empty.ok, false);
  assert.deepEqual(empty.missing, ['test/fixtures/a.json']);
});
