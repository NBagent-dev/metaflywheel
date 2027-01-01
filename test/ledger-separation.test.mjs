// P646 判据：引擎与某个人的账本必须分开
//
// 为什么立它：main 曾经提交 docs/ledger.md —— 由作者的个人账本（526 条沉积，
// 含量化研究、生活、健康）生成的 80KB 索引。新人克隆后看到的是某个人的脑子，
// 分不清「引擎」与「实例」。个人索引现在归档在独立的 `ledger-evidence` 分支；
// main 只发引擎、空账本（首次运行自己建）与一个小样例。
//
// 必须成立：
//   ① main 不再有 docs/ledger.md；已提交的索引是 docs/ledger.sample.md，且明说 SAMPLE
//   ② .gitignore 忽略 .mpm/ —— 用户自己的账本或索引不会被误提交
//   ③ 生成器源码里没有任何一台机器的绝对路径
//   ④ 没有账本时生成器清晰失败、不写任何文件，并且找的是 <cwd>/.mpm/flywheel.json
//   ⑤ 默认输出写在账本旁边（.mpm/ledger.md），不写进仓库 docs/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const GEN = path.join(ROOT, 'tools', 'gen-ledger-doc.mjs');
const SAMPLE = path.join(ROOT, 'examples', 'sample-ledger.json');
const DOC = path.join(ROOT, 'docs', 'ledger.sample.md');

function tempDir(tag) {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mf-sep-' + tag + '-'));
}
function runGen(args, cwd) {
  return spawnSync(process.execPath, [GEN, ...args], { cwd, encoding: 'utf8', timeout: 60000 });
}

test('① main ships the sample index only; the personal ledger index is not in the repository', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'docs', 'ledger.md')),
    '★ docs/ledger.md 又回到了仓库 —— 个人账本索引必须留在证据分支 ledger-evidence，主仓库只发样例');
  assert.ok(fs.existsSync(DOC), '★ docs/ledger.sample.md 不存在');
  const text = fs.readFileSync(DOC, 'utf8');
  assert.match(text, /SAMPLE/);
  assert.match(text, /不是真实运行的记录|not a record of a real run/);
  assert.match(text, /\*\*5 条沉积 · 3 道题\*\*/, '样例索引应只列出样例账本的 5 条沉积、3 道题');
  const sample = JSON.parse(fs.readFileSync(SAMPLE, 'utf8'));
  assert.equal(sample.sample, true);
  assert.equal(sample.sediments.length, 5);
  assert.ok(sample.sediments.every(function (s) { return /^Sample: /.test(s.title); }), '样例条目必须自报 Sample');
});

test('② .gitignore ignores .mpm/ so a personal ledger or index is never committed by accident', () => {
  const lines = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').split(/\r?\n/).map(function (l) { return l.trim(); });
  assert.ok(lines.includes('.mpm/'), '★ .gitignore 缺少 .mpm/ 一行');
});

test('③ generator carries no absolute path from one machine', () => {
  const src = fs.readFileSync(GEN, 'utf8');
  assert.ok(!/Administrator/.test(src), '★ 生成器源码里出现 Administrator 绝对路径');
  assert.ok(!/[A-Za-z]:[\\/]+Users[\\/]/.test(src), '★ 生成器源码里出现 Windows 用户目录绝对路径');
  assert.ok(!/Desktop[\\/]/.test(src), '★ 生成器源码里出现 Desktop 绝对路径');
});

test('④ no ledger: the generator fails clearly, writes nothing, and looks under the current directory', () => {
  const dir = tempDir('empty');
  try {
    const r = runGen([], dir);
    assert.notEqual(r.status, 0, '★ 没有账本时生成器必须失败（退出码非 0）');
    const all = (r.stderr || '') + (r.stdout || '');
    assert.match(all, /ledger not found|账本不存在/);
    assert.match(all, /usage|用法/);
    assert.ok(all.includes(path.join(dir, '.mpm', 'flywheel.json')),
      '★ 报错应指向 <cwd>/.mpm/flywheel.json（默认账本），而不是作者的机器');
    assert.ok(!fs.existsSync(path.join(dir, '.mpm', 'ledger.md')));
    assert.ok(!fs.existsSync(path.join(ROOT, 'docs', 'ledger.md')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('⑤ default output goes next to the ledger, inside .mpm/ — never into the repository docs', () => {
  const dir = tempDir('default');
  try {
    fs.mkdirSync(path.join(dir, '.mpm'), { recursive: true });
    fs.copyFileSync(SAMPLE, path.join(dir, '.mpm', 'flywheel.json'));
    const r = runGen([], dir);
    assert.equal(r.status, 0, '生成器默认调用应成功：' + (r.stderr || ''));
    const out = path.join(dir, '.mpm', 'ledger.md');
    assert.ok(fs.existsSync(out), '★ 默认输出不在 <cwd>/.mpm/ledger.md');
    const text = fs.readFileSync(out, 'utf8').replace(/\r\n/g, '\n');
    assert.equal(text, fs.readFileSync(DOC, 'utf8').replace(/\r\n/g, '\n'),
      '默认设置下由样例生成的结果应与仓库样例索引逐字一致');
    assert.ok(!fs.existsSync(path.join(ROOT, 'docs', 'ledger.md')), '默认调用不应在仓库 docs/ 里产生个人索引');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
