// P658 · Judges for the collection dry-run gate: it must stage the submission
// material in a temporary copy, keep HOME isolated, use the upstream-supported
// verify.ignore.json for entries not installed there, run the upstream
// scripts/verify.ps1, and be explicit when the upstream cannot be reached.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO } from '../tools/ledger-locator.mjs';

const SCRIPT = path.join(REPO, 'tools', 'collection-verify.mjs');
const SRC = fs.readFileSync(SCRIPT, 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));

test('① package.json has a verify:collection script pointing at the tool', () => {
  assert.equal(PKG.scripts && PKG.scripts['verify:collection'], 'node tools/collection-verify.mjs');
  assert.ok(fs.existsSync(SCRIPT), 'tools/collection-verify.mjs must exist');
});

test('② the dry run is isolated, reads the upstream script through the API and fails loudly', () => {
  assert.ok(SRC.includes('api.github.com'), 'must use the GitHub API');
  assert.ok(SRC.includes('mkdtempSync') && SRC.includes('os.tmpdir()'), 'must stage in a temporary directory');
  assert.ok(SRC.includes('verify.ignore.json'), 'must use the upstream-supported ignore file');
  assert.ok(SRC.includes('HOME: home') && SRC.includes('USERPROFILE: home'), 'must run verify.ps1 with an isolated HOME');
  assert.ok(SRC.includes('scripts/verify.ps1'), 'must run the upstream verify.ps1');
  assert.ok(SRC.includes('校验通过'), 'must require the upstream success line');
  assert.ok(SRC.includes('skip: upstream unavailable'), 'must turn a network failure into an explicit skip');
  assert.ok(SRC.includes("github:NBagent-dev/metaflywheel#v' + PKG.version"), 'the profile dependency must use the current version');
  assert.ok(SRC.includes('--ref') && SRC.includes('--keep'), 'must support pinning the upstream ref and keeping the stage');
  assert.ok(!/writeFileSync\([^)]*MATERIAL/.test(SRC), 'must not write into the repository material');
  assert.ok(SRC.includes('scripts/verify.ps1') && SRC.includes('verifyPath'), 'must run the staged verify.ps1 by path');
});

test('③ --help exits 0 and explains what is checked', () => {
  const r = spawnSync(process.execPath, [SCRIPT, '--help'], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, 'help must exit 0');
  const out = r.stdout || '';
  assert.match(out, /verify\.ps1/, 'help must name the upstream script');
  assert.match(out, /isolated HOME/, 'help must describe the isolated HOME');
  assert.match(out, /--keep/, 'help must list --keep');
});
