// P649 · Evidence page judges: the public record must match the event it claims.
//
// What must hold:
//   · both language pages exist, link each other, and describe the first complete
//     re-entry event with its t / m / a / c / o fields
//   · the pages state their limits (one instance, a tool verdict, no external reproduction)
//   · if a local ledger contains the event, the published fields must match it
//     (with no local ledger this judge calls t.skip with the reason)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO, findLedger, needsLedger } from '../tools/ledger-locator.mjs';

const EV_ID = 'Rmyd0vhhl-kz0o';
const EN = fs.readFileSync(path.join(REPO, 'docs', 'evidence.md'), 'utf8');
const ZH = fs.readFileSync(path.join(REPO, 'docs', 'evidence.zh-CN.md'), 'utf8');

test('① both evidence pages link each other and name the event with t/m/a/c/o', () => {
  assert.ok(EN.includes('[简体中文](evidence.zh-CN.md)'), 'English page must link its Chinese counterpart');
  assert.ok(ZH.includes('[English](evidence.md)'), 'Chinese page must link its English counterpart');
  for (const [name, text] of [['EN', EN], ['ZH', ZH]]) {
    assert.ok(text.includes(EV_ID), name + ' must name the event id');
    assert.ok(text.includes('P327-M271'), name + ' must name t');
    assert.ok(/README/.test(text), name + ' must describe the action');
    assert.ok(/source\s*=\s*tool/.test(text), name + ' must state the outcome source');
    assert.ok(/value\s*=\s*1/.test(text), name + ' must state the outcome value');
  }
  const h2 = (t) => t.split('\n').filter(function (l) { return /^##\s+\S/.test(l); }).length;
  assert.equal(h2(EN), h2(ZH), 'bilingual pages must have the same number of H2 sections');
});

test('② the pages state their limits: one instance, a tool verdict, no external reproduction', () => {
  assert.match(EN, /one event in one instance/i);
  assert.match(EN, /not external reproduction/i);
  assert.match(EN, /not a user or an independent verifier/i);
  assert.match(ZH, /一个实例里的一条事件/);
  assert.match(ZH, /不是外部复现/);
  assert.match(ZH, /不是用户或独立验证器/);
});

test('③ if a local ledger has this event, the published fields must match it (otherwise explicit skip)', (t) => {
  const ledger = findLedger();
  if (!ledger) return t.skip(needsLedger('evidence freshness'));
  const st = JSON.parse(fs.readFileSync(ledger, 'utf8'));
  const ev = (st.reentries || []).find(function (x) { return x && x.id === EV_ID; });
  if (!ev) return t.skip('local ledger has no event ' + EV_ID);
  assert.equal(ev.t, 'P327-M271');
  assert.equal(ev.status, 'closed');
  assert.ok(ev.outcome, 'event must carry an outcome');
  assert.equal(ev.outcome.source, 'tool');
  assert.equal(ev.outcome.value, 1);
  assert.ok(String(ev.a).includes('README'), 'a must match the published action');
  assert.ok(String(ev.c).length > 20, 'c must carry the published counterfactual');
});
