// P651 · First-mile install path judges: the documented commands must be the
// ones actually run against the public repository, and the limits stated.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from '../tools/ledger-locator.mjs';

const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
const EN_README = read('README.md');
const ZH_README = read('README.zh-CN.md');
const EN_INSTALL = read('docs/install.md');
const ZH_INSTALL = read('docs/install.zh-CN.md');
const EN_COMMUNITY = read('docs/community.md');
const ZH_COMMUNITY = read('docs/community.zh-CN.md');

test('① the documented clone command is the public URL, not a placeholder', () => {
  const pages = [
    ['README.md', EN_README],
    ['README.zh-CN.md', ZH_README],
    ['docs/install.md', EN_INSTALL],
    ['docs/install.zh-CN.md', ZH_INSTALL]
  ];
  for (const [name, text] of pages) {
    assert.ok(text.includes('git clone https://github.com/NBagent-dev/metaflywheel.git'), name + ' must give the real clone URL');
    assert.ok(!text.includes('<this-repo>'), name + ' must not keep the clone placeholder');
  }
});

test('② the install docs carry the measured bundle commands, the date and the limits', () => {
  for (const [name, text] of [['docs/install.md', EN_INSTALL], ['docs/install.zh-CN.md', ZH_INSTALL]]) {
    assert.ok(text.includes('dsh plugin --profile <name> add github:NBagent-dev/metaflywheel#v0.5.1'), name + ' must give the pinned install spec');
    assert.ok(text.includes('dsh --profile <name> --dump-config'), name + ' must give the config check');
    assert.ok(text.includes('mpm-flywheel'), name + ' must name the composed row');
    assert.ok(text.includes('0.2.0-rc.2'), name + ' must state the dsh CLI version measured');
    assert.ok(text.includes('2027-01-01'), name + ' must state the measurement date');
  }
  assert.ok(/isolated `DSH_HOME`|隔离的 `DSH_HOME`/.test(EN_INSTALL + ZH_INSTALL), 'the measurement must name the isolated DSH_HOME');
  assert.match(EN_INSTALL, /do not exercise a model/, 'the English page must state the model limit');
  assert.match(ZH_INSTALL, /不经过模型/, 'the Chinese page must state the model limit');
});

test('③ the community baseline records the one fork without counting it as use', () => {
  for (const [name, text] of [['docs/community.md', EN_COMMUNITY], ['docs/community.zh-CN.md', ZH_COMMUNITY]]) {
    assert.ok(text.includes('shiyukonghui/metaflywheel'), name + ' must name the fork');
    assert.ok(text.includes('a91d93f'), name + ' must name the fork head');
    assert.ok(/not counted as external use|不计为外部使用/.test(text), name + ' must state that the fork is not counted as use');
  }
});

test('④ the install docs and READMEs state the host requirement: std:timer since 0.4.0-alpha.2, old CLI leaves it pending', () => {
  for (const [name, text] of [['docs/install.md', EN_INSTALL], ['docs/install.zh-CN.md', ZH_INSTALL]]) {
    assert.ok(text.includes('std:timer'), name + ' must name the required service');
    assert.ok(text.includes('0.4.0-alpha.2'), name + ' must state the minimum host version');
    assert.ok(/pending/.test(text), name + ' must state that the old CLI leaves the plugin pending');
    assert.ok(/headless/.test(text), name + ' must state how activation was measured');
    assert.ok(text.includes('@deepseek-ai/dsh@0.4.0-rc.2'), name + ' must name the CLI used for the activation run');
  }
  for (const [name, text] of [['README.md', EN_README], ['README.zh-CN.md', ZH_README]]) {
    assert.ok(text.includes('std:timer'), name + ' must name the required service');
    assert.ok(text.includes('0.4.0-alpha.2'), name + ' must state the minimum host version');
    assert.ok(text.includes('headless'), name + ' must state how activation was measured');
  }
});

test('⑤ package.json declares engines.dsh and every install surface pins a resolvable npx version', () => {
  const PKG_SRC = read('package.json');
  assert.equal(PKG_SRC.charCodeAt(0), 0x7b, 'package.json must start with { — a UTF-8 BOM makes the manifest unreadable to DSH');
  const PKG = JSON.parse(PKG_SRC);
  assert.equal(PKG.engines && PKG.engines.dsh, '^0.4.0-rc.2', 'engines.dsh must declare the verified range');
  assert.equal(PKG.version, '0.5.1', 'package.json version must be the v0.5.1 release');
  const surfaces = [
    ['README.md', EN_README],
    ['README.zh-CN.md', ZH_README],
    ['docs/install.md', EN_INSTALL],
    ['docs/install.zh-CN.md', ZH_INSTALL]
  ];
  for (const [name, text] of surfaces) {
    assert.ok(text.includes('engines.dsh'), name + ' must name the engines.dsh declaration');
    assert.ok(text.includes('^0.4.0-rc.2'), name + ' must state the declared range');
    assert.ok(text.includes('@deepseek-ai/dsh@0.4.0-rc.2'), name + ' must pin the npx CLI version');
    assert.ok(text.includes('github:NBagent-dev/metaflywheel#v0.5.1'), name + ' must point the current install at the v0.5.1 tag');
    assert.ok(!text.includes('github:NBagent-dev/metaflywheel#v0.5.0'), name + ' must not keep the v0.5.0 tag as a current install target');
  }
  for (const [name, text] of [['docs/install.md', EN_INSTALL], ['docs/install.zh-CN.md', ZH_INSTALL]]) {
    assert.ok(text.includes('ETARGET'), name + ' must record why the bare npx spec fails');
  }
  assert.match(EN_INSTALL, /`v0\.5\.0` tag predates it/, 'EN install page must state that the v0.5.0 tag predates the declaration');
  assert.ok(ZH_INSTALL.includes('更早的 `v0.5.0` tag 早于这项声明'), 'ZH install page must state that the v0.5.0 tag predates the declaration');
  const COLLECTION = read('install/dsh-plugin-collection.pr.md');
  assert.ok(COLLECTION.includes('engines.dsh') && COLLECTION.includes('^0.4.0-rc.2'), 'collection material must state the declared range');
  assert.ok(COLLECTION.includes('@deepseek-ai/dsh@0.4.0-rc.2'), 'collection material must pin the npx CLI version');
  assert.ok(COLLECTION.includes('github:NBagent-dev/metaflywheel#v0.5.1'), 'collection material must lock the v0.5.1 tag');
  assert.ok(!COLLECTION.includes('#v0.5.0'), 'collection material must not keep the v0.5.0 tag as a lock');
  for (const dev of ['docs/DEVELOPMENT.md', 'docs/DEVELOPMENT.zh-CN.md']) {
    assert.ok(read(dev).includes('`0.5.1`'), dev + ' must state the current version');
  }
  for (const script of ['install/install.sh', 'install/install.ps1']) {
    const text = read(script);
    assert.equal(text.split('@deepseek-ai/dsh@0.4.0-rc.2').length - 1, 2, script + ' must pin the CLI in both npx calls');
    assert.ok(!text.includes('-p @deepseek-ai/dsh dsh'), script + ' must not keep the bare npx spec that fails with ETARGET');
  }
});
