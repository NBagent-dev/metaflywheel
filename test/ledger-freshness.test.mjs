// P582 · 生成物不许过期 —— 已提交的样例索引必须与样例账本同步
//
// P646：新鲜度判据不再依赖作者的个人账本。
//   docs/ledger.sample.md 由 examples/sample-ledger.json（随仓库提交）生成，
//   所以这条判据在每一个克隆、在 CI 上都真的运行，没有 skip 路径。
//   个人索引生成在用户自己的账本旁（.mpm/ledger.md，被 .gitignore 忽略），
//   它不进仓库，也就没有"仓库里的生成物会过期"的问题。
//
// 设计约束（沿用 P582）：
//   ① 比对必须比【生成结果】，不能比"文件存在"（存在不等于新）。
//   ② 红的时候必须给出【怎么办】——只说"过期了"等于没说。
//   ③ 判定不能顺手重写检查对象（先写到临时文件，再比对）。
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOC = path.join(ROOT, 'docs', 'ledger.sample.md');
const GEN = path.join(ROOT, 'tools', 'gen-ledger-doc.mjs');
const SAMPLE = path.join(ROOT, 'examples', 'sample-ledger.json');

test('⑩ ★ docs/ledger.sample.md 必须与样例账本同步（生成物不许过期，外部克隆也运行）', () => {
  assert.ok(fs.existsSync(DOC), '★ docs/ledger.sample.md 不存在 —— 跑 node tools/gen-ledger-doc.mjs docs/ledger.sample.md examples/sample-ledger.json');
  assert.ok(fs.existsSync(GEN), '★ 生成器不存在：' + GEN);
  assert.ok(fs.existsSync(SAMPLE), '★ 样例账本不存在：' + SAMPLE);

  const sample = JSON.parse(fs.readFileSync(SAMPLE, 'utf8'));
  assert.equal(sample.sample, true, '★ examples/sample-ledger.json 必须带 "sample": true —— 这样生成的索引会被明确标为样例');

  // 生成到临时文件，再与仓库里的那份比对
  const tmp = path.join(os.tmpdir(), 'ledger-freshness-' + process.pid + '.md');
  try {
    execFileSync(process.execPath, [GEN, tmp, SAMPLE], {
      cwd: ROOT,
      stdio: 'pipe',
      timeout: 60000,
    });
    assert.ok(fs.existsSync(tmp), '★ 生成器没有产出文件 —— 它可能改了输出参数约定');

    const fresh = fs.readFileSync(tmp, 'utf8').replace(/\r\n/g, '\n');
    const disk = fs.readFileSync(DOC, 'utf8').replace(/\r\n/g, '\n');

    if (fresh === disk) return;   // 同步，通过

    // 不同：报出**第一处**差异所在的行，让修的人有落点
    const a = fresh.split('\n'), b = disk.split('\n');
    let firstDiff = -1;
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] !== b[i]) { firstDiff = i; break; }
    }
    const show = (arr, i) => (i >= 0 && i < arr.length) ? JSON.stringify(arr[i].slice(0, 80)) : '（超出该文件末尾）';

    assert.fail(
      '★ docs/ledger.sample.md 已过期（样例账本变了，而它没重生成）\n' +
      '  第一处差异在第 ' + (firstDiff + 1) + ' 行\n' +
      '    应该是: ' + show(a, firstDiff) + '\n' +
      '    现在是: ' + show(b, firstDiff) + '\n' +
      '  ⇒ 修法：node tools/gen-ledger-doc.mjs docs/ledger.sample.md examples/sample-ledger.json'
    );
  } finally {
    try { fs.unlinkSync(tmp); } catch (e) { /* 临时文件清不掉不影响结论 */ }
  }
});
