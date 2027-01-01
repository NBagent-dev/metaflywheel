// P653 · Judges for the install smoke tool: it must exercise the real lifecycle
// in an isolated DSH_HOME, and a missing dsh must be an explicit skip (exit 0,
// no PASS line), never a silent pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO } from '../tools/ledger-locator.mjs';

const SCRIPT = path.join(REPO, 'tools', 'install-smoke.mjs');
const SRC = fs.readFileSync(SCRIPT, 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));

test('① package.json has a smoke:install script pointing at the tool', () => {
  assert.equal(PKG.scripts && PKG.scripts['smoke:install'], 'node tools/install-smoke.mjs');
  assert.ok(fs.existsSync(SCRIPT), 'tools/install-smoke.mjs must exist');
});

test('② the tool uses a throwaway DSH_HOME and covers add / dump-config / remove', () => {
  assert.ok(SRC.includes('mkdtempSync'), 'must create a temporary directory');
  assert.ok(SRC.includes('os.tmpdir()'), 'the temporary directory must be under os.tmpdir()');
  assert.ok(SRC.includes('DSH_HOME'), 'must pass DSH_HOME to the child processes');
  assert.ok(SRC.includes("'--dump-config'"), 'must check the composed config');
  assert.ok(SRC.includes("'plugin'") && SRC.includes("'add'") && SRC.includes("'remove'"), 'must add and remove the plugin');
  assert.ok(SRC.includes('mpm-flywheel'), 'must check the composed mpm-flywheel row');
  assert.ok(!SRC.includes('homedir('), 'must not derive DSH_HOME from the user home');
  assert.ok(!/DSH_HOME:\s*process\.env\.DSH_HOME/.test(SRC), 'must not reuse an inherited DSH_HOME');
  assert.ok(SRC.includes("'--from-default-profile'") && SRC.includes('headless'), 'must initialise a headless profile for the activation probe');
  assert.ok(SRC.includes("'--json'"), 'must boot the profile for a one-shot task');
  assert.ok(SRC.includes('[mpm][engine]'), 'must require the engine mount line');
  assert.ok(SRC.includes('did not activate') && SRC.includes('pending \\(waiting for service'), 'must fail on a pending entry');
  assert.ok(SRC.includes('DEEPSEEK_API_KEY'), 'must run the probe without a model credential');
  assert.ok(SRC.includes('runDsh'), 'dsh calls must support a .js entry point');
  assert.ok(SRC.includes('engines.dsh') && SRC.includes('^0.4.0-rc.2'), 'must state the declared host range and the old-CLI exception');
  assert.ok(SRC.includes('installed.engines') && SRC.includes('installedRange !== PKG.engines.dsh'), 'must check the installed package carries the declared host range');
});

test('③ a missing dsh is an explicit skip (exit 0, no PASS line)', () => {
  const r = spawnSync(process.execPath, [SCRIPT], {
    encoding: 'utf8',
    env: { ...process.env, DSH_BIN: 'mf-no-such-dsh-binary-xyz' },
    timeout: 60000
  });
  assert.equal(r.status, 0, 'a missing dsh must not fail the run: ' + (r.stdout || '') + (r.stderr || ''));
  assert.match(r.stdout || '', /skip: dsh CLI not available/);
  assert.equal(/PASS:/.test(r.stdout || ''), false, 'a skip must not print PASS');
});
