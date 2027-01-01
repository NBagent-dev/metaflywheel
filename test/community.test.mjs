// P650 · Community baseline judges: the public baseline and the issue-2 draft exist
// and agree on the facts. The baseline is a dated snapshot; updating it must also
// update these judges, so a number cannot quietly drift away from its page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from '../tools/ledger-locator.mjs';

const EN = fs.readFileSync(path.join(REPO, 'docs', 'community.md'), 'utf8');
const ZH = fs.readFileSync(path.join(REPO, 'docs', 'community.zh-CN.md'), 'utf8');
const REPLY = fs.readFileSync(path.join(REPO, 'docs', 'issue-2-reply.md'), 'utf8');
const SNAP = fs.readFileSync(path.join(REPO, 'tools', 'community-snapshot.mjs'), 'utf8');

test('① the community baseline pages are bilingual, dated and name the external signals', () => {
  assert.ok(EN.includes('[简体中文](community.zh-CN.md)'));
  assert.ok(ZH.includes('[English](community.md)'));
  for (const [name, text] of [['EN', EN], ['ZH', ZH]]) {
    assert.ok(text.includes('2027-01-01'), name + ' must carry the measurement date');
    assert.ok(text.includes('WYX-K'), name + ' must name the external issue author');
    assert.ok(/#1/.test(text) && /#2/.test(text), name + ' must mention both open issues');
    assert.ok(/v0\.5\.1/.test(text), name + ' must name the latest tag');
    assert.ok(/外部复现|External reproduction/.test(text), name + ' must define external reproduction');
    assert.ok(/外部贡献|External contribution/.test(text), name + ' must define external contribution');
  }
  const h2 = (t) => t.split('\n').filter(function (l) { return /^##\s+\S/.test(l); }).length;
  assert.equal(h2(EN), h2(ZH), 'bilingual baseline pages must have equal H2 counts');
});

test('② the issue #2 reply draft points at v0.5.1 and stays a draft', () => {
  assert.ok(REPLY.includes('还在维护'));
  assert.ok(REPLY.includes('v0.5.1'));
  assert.ok(REPLY.includes('草稿'), 'the reply must say it is a draft for the maintainer');
  assert.ok(REPLY.includes('npm run demo'));
});

test('③ the snapshot tool reads the public GitHub API without a token', () => {
  assert.ok(SNAP.includes('https://api.github.com'));
  assert.ok(SNAP.includes('stargazers_count'));
  assert.ok(SNAP.includes('actions/runs'));
  assert.ok(!/Authorization/i.test(SNAP), 'the public snapshot tool must not need a token');
});

test('④ third-party directory listings are recorded as signals, not as external use', () => {
  for (const [name, text] of [['EN', EN], ['ZH', ZH]]) {
    assert.ok(/dshfind\.com/.test(text), name + ' must name the dshfind listing');
    assert.ok(/dsh\.so/.test(text), name + ' must name the dsh.so listing');
    assert.ok(text.includes('0.4.0') && text.includes('v0.3.1'), name + ' must record the versions the directories still show');
    assert.ok(text.includes('0.4.0-rc.2'), name + ' must record the host the registry check leaves untested');
    assert.ok(/L4/.test(text) && /L5/.test(text), name + ' must keep the install-check levels');
  }
  assert.match(EN, /Neither listing is an external user/, 'EN must say the listings do not count as external use');
  assert.ok(ZH.includes('两者都不是外部使用者'), 'ZH must say the listings do not count as external use');
});
