// P652 · Judge for the dsh-plugin-collection submission material.
// Upstream checked on 2027-01-01: main fc832e6a, plugins.json catalogVersion
// 1.59.8 (updatedAt 2026-11-17), plugins.schema.json, and scripts/verify.ps1
// (fields id/name/version/description/source/install/update; source = repo URL;
// directory row "| `name` | version |"; update row "| `name` | `<update>` |").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from '../tools/ledger-locator.mjs';

const DOC = fs.readFileSync(path.join(REPO, 'install', 'dsh-plugin-collection.pr.md'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
const UPDATE = 'dsh plugin --profile web add github:NBagent-dev/metaflywheel';

function entry() {
  const m = DOC.match(/```json\n([\s\S]*?)```/);
  assert.ok(m, 'the material must contain one JSON block for plugins.json');
  return JSON.parse(m[1]);
}

test('① the plugins.json entry has the schema and verify.ps1 fields and matches the package', () => {
  const e = entry();
  for (const k of ['id', 'name', 'version', 'description', 'source', 'install', 'update']) {
    assert.equal(typeof e[k], 'string', k + ' must be a string');
    assert.ok(e[k].length > 0, k + ' must not be empty');
  }
  const allowed = ['id', 'name', 'version', 'description', 'source', 'install', 'update'];
  for (const k of Object.keys(e)) assert.ok(allowed.includes(k), 'unexpected key in the entry: ' + k);
  assert.equal(e.id, 'metaflywheel');
  assert.equal(e.name, 'metaflywheel');
  assert.equal(e.version, PKG.version);
  assert.equal(e.source, 'https://github.com/NBagent-dev/metaflywheel');
  assert.match(e.source, /^https:\/\/github\.com\/[^/]+\/[^/]+$/);
  assert.equal(e.install, 'github:NBagent-dev/metaflywheel');
  assert.equal(e.update, UPDATE);
});

test('② a github: source updates by re-running add with the explicit spec, never a bare name', () => {
  assert.ok(!DOC.includes('dsh plugin --profile web update metaflywheel'), 'the bare-name update command must be gone');
  assert.ok(!DOC.includes('@latest'), 'no @latest: it would resolve through the npm registry');
  assert.ok(DOC.includes('重跑同一条 `add`'), 'the material must state the update-by-add convention');
  const e = entry();
  assert.ok(e.update.includes('add github:NBagent-dev/metaflywheel'), 'update must re-run add with the github: spec');
});

test('③ README two rows, CHANGELOG entry and the catalog snapshot are provided for parity', () => {
  const e = entry();
  assert.ok(DOC.includes('| `' + e.name + '` | ' + e.version + ' |'), 'README directory row must match the entry version');
  assert.ok(DOC.includes('| `' + e.name + '` | `' + e.update + '` |'), 'README update row must match the update command exactly');
  assert.ok(DOC.includes('github:NBagent-dev/metaflywheel#v' + e.version), 'the lock-version line must point at the entry version');
  assert.ok(DOC.includes('## 3. CHANGELOG.md'), 'the material must provide a CHANGELOG entry');
  assert.ok(DOC.includes('scripts/verify.ps1'), 'the material must name the upstream parity script');
  assert.ok(DOC.includes('catalogVersion') && DOC.includes('1.59.8') && DOC.includes('2026-11-17'), 'the material must record the upstream catalog it was checked against');
  assert.ok(DOC.includes('fc832e6a'), 'the material must record the upstream main commit it was checked against');
  assert.ok(DOC.includes('plugins.schema.json'), 'the material must name the upstream schema file');
  assert.ok(!DOC.includes('"version": "0.4.0"') && !DOC.includes('metaflywheel v0.4.0'), 'no stale metaflywheel version may remain in the submission material');
});

test('④ the material separates the bundle contract from curation and states the limits', () => {
  assert.ok(DOC.includes('DSH bundle 契约'), 'the bundle contract must be named as such');
  assert.ok(DOC.includes('不是本目录的收录标准'), 'the bundle contract must not be called the collection standard');
  assert.ok(DOC.includes('未完成模型回合'), 'the material must state that no model turn was completed');
  assert.ok(DOC.includes('std:timer') && DOC.includes('0.4.0-alpha.2'), 'the material must state the host requirement');
  assert.ok(DOC.includes('Gemini'), 'the known Gemini limitation must be kept');
  assert.ok(DOC.includes('不是外部复现'), 'the material must state what the public evidence is not');
});
