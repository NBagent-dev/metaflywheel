// P648 · Portability judges: the suite must not depend on one machine.
//
// Measured 2027-01-01: on a clone where the author's paths were made invisible,
// 44 of 486 tests failed because test files and helper scripts read absolute paths
// under the author's profile. These judges keep that from coming back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO, findLedger } from '../tools/ledger-locator.mjs';

// Built by concatenation so this judge does not match itself.
const BAD = [
  'C:' + '/Users/Administrator',
  'C:' + '\\Users\\Administrator',
  'file:/' + '//' + 'C:' + '/Users/Administrator'
];

function walk(dir, out = [], depth = 0) {
  if (depth > 4) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git' || e.name === 'probes') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out, depth + 1);
    else if (/\.(mjs|js|cjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

test('① no test or tool file hard-codes the author\'s machine path', () => {
  const hits = [];
  for (const dir of ['test', 'tools']) {
    for (const f of walk(path.join(REPO, dir))) {
      const txt = fs.readFileSync(f, 'utf8');
      for (const bad of BAD) if (txt.includes(bad)) hits.push(path.relative(REPO, f).replace(/\\/g, '/'));
    }
  }
  assert.deepEqual(hits, [], '★ 这些文件仍写死作者机器的绝对路径（换机就红）：' + hits.join(', '));
});

test('② REPO comes from the module URL, not from a hard-coded path', () => {
  assert.ok(fs.existsSync(path.join(REPO, 'package.json')));
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'metaflywheel');
});

test('③ findLedger returns null or an existing flywheel.json (never a stale path)', () => {
  const l = findLedger();
  assert.ok(l === null || fs.existsSync(l), 'findLedger 返回了不存在的路径：' + l);
});
