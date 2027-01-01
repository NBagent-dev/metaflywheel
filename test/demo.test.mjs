// P645 judge: the community demo must really show the promise, not a mock-up of it.
//
// ① the entry point exists and package.json points at it
// ② running it produces ASK, quotes the user's original words, and reports one complete
//   t/m/a/c/o event closed by the hook output (source=tool, value=1)
// ③ negative control: with no recorded constraint the same call has no verdict — the
//   hook is not rigged to always ask.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { recordPrincipal, consultPrincipal } from '../engine/modules/principal.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEMO = path.join(ROOT, 'examples', 'quickstart.mjs');
const USER_SAID = '不要在没有先读 src/config.js 的情况下修改它。';

test('① demo entry point exists and npm run demo points at it', () => {
  assert.ok(fs.existsSync(DEMO), 'examples/quickstart.mjs is missing');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.demo, 'node examples/quickstart.mjs');
  assert.ok(Array.isArray(pkg.files) && pkg.files.includes('examples/'), 'examples/ must be published');
});

test("② demo output shows ASK + the user's words + one complete re-entry closed by the hook", () => {
  const r = spawnSync(process.execPath, [DEMO], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, 'demo exited non-zero: ' + (r.stderr || r.stdout || ''));
  const out = r.stdout || '';
  assert.match(out, /pre-execute hook → ASK/, 'the hook verdict is missing');
  assert.ok(out.includes(USER_SAID.slice(0, 20)), 'the output does not quote the original words');
  assert.match(out, /reentries\s+n=1\b/, 'expected one native re-entry row');
  assert.match(out, /完整 t\/m\/a\/c\/o=1/, 'expected the native re-entry to be complete');
  assert.match(out, /source=tool, value=1/, 'expected an exogenous close by the hook output');
});

test('③ negative control: without a recorded constraint the same call gets no verdict', () => {
  const subject = 'apply_patch {"path":"src/config.js","patch":"@@"}';
  const none = consultPrincipal([], subject);
  assert.equal(none.verdict, null, 'an empty principal list must not ask');
  const rec = recordPrincipal([], { at: 1, key: 'src/config.js', text: USER_SAID });
  assert.equal(rec.entry.mode, 'veto', 'the wording should classify as veto');
  const hit = consultPrincipal(rec.list, subject);
  assert.equal(hit.verdict, 'ask', 'a recorded veto must ask for review');
  assert.ok(String(hit.why).includes('不要在没有先读'), 'the verdict must quote the original words');
});
