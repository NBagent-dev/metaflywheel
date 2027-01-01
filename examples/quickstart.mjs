#!/usr/bin/env node
// MetaFlywheel — quickstart demo
//
//   node examples/quickstart.mjs        (or: npm run demo)
//
// What this is: a two-session story, executed against the real engine hooks and tool
// handlers on an IN-MEMORY host. No DSH, no network, no files on your disk: the real
// ledger (`.mpm/`) is never read or written.
//
//   Session 1  the user says: do not edit src/config.js without reading it first.
//   Session 2  the assistant tries to patch src/config.js. The pre-execute hook returns
//              ASK, quoting the user's original words, instead of letting it through.
//   Record     the event is written as a re-entry event t/m/a/c/o, and closed with the
//              hook's own verdict as the exogenous outcome (source=tool, value=1).
//
// If any of these three steps does not happen, the script exits non-zero.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEMO_ROOT = '/demo-workspace';
const USER_SAID = '不要在没有先读 src/config.js 的情况下修改它。';

function makeMockHost() {
  const files = new Map();
  const tools = [];
  const events = [];
  const fsSvc = {
    resolve: async (p) => p,
    readText: async (p) => {
      if (!files.has(p)) { const e = new Error('ENOENT: ' + p); e.code = 'ENOENT'; throw e; }
      return files.get(p);
    },
    writeText: async (p, c) => {
      const had = files.has(p);
      const before = had ? files.get(p) : null;
      files.set(p, String(c));
      return { before: before, after: String(c), operation: had ? 'update' : 'create' };
    }
  };
  const ctx = {
    systemPrompt: { context: () => {}, section: () => {} },
    tools: { register: (t) => tools.push(t), guard: (fn) => fn },
    fs: fsSvc,
    sandboxPolicy: { mode: 'demo', workspaceRoot: DEMO_ROOT },
    timer: {},
    get: (name) => {
      if (name === 'fs') return fsSvc;
      if (name === 'tools') return ctx.tools;
      if (name === 'agents') return { list: async () => [], followup: async () => {} };
      if (name === 'workspaceRegistry') return { list: () => [{ path: DEMO_ROOT }] };
      return undefined;
    },
    on: (name, handler) => { events.push([name, handler]); return () => {}; },
    effect: (fn) => { try { return fn(); } catch (e) { return () => {}; } },
    provide: () => {},
    timeout: () => () => {},
    interval: () => () => {}
  };
  return { ctx, tools, events, files };
}

function check(cond, msg) {
  if (cond) return;
  console.error('\nDEMO FAILED: ' + msg);
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const { ctx, tools, events } = makeMockHost();
const mod = await import(pathToFileURL(path.resolve(here, '..', 'engine', 'host.js')).href);
mod.apply(ctx);

async function call(name, args) {
  const t = tools.find((x) => x && x.name === name);
  check(t, 'tool not registered: ' + name);
  return t.execute(args, { agentId: 'demo' });
}
const preEntry = events.find((x) => x[0] === 'tools/pre-execute');
check(preEntry, 'pre-execute hook was not registered');
const pre = preEntry[1];

console.log('\nMetaFlywheel in three minutes');
console.log('──────────────────────────────');
console.log('In-memory host: no DSH, no network, no files on your disk.\n');

console.log('[1] PREVIOUS SESSION — the user said:');
console.log('    "' + USER_SAID + '"');
const p = await call('mpm_principal', {
  text: USER_SAID, key: 'src/config.js',
  note: 'Demo: the user said this in session 1, after an edit made without reading the file.'
});
check(p.ok, 'principal was not recorded: ' + p.report);
console.log("    stored as the principal's constraint on src/config.js (mode: veto)\n");

console.log('[2] NEXT SESSION — the assistant tries to patch src/config.js without reading it:');
const verdict = await pre(
  { name: 'apply_patch', arguments: { path: 'src/config.js', patch: '--- a/src/config.js\n+++ b/src/config.js' } },
  async () => ({ kind: 'allow' })
);
check(verdict && verdict.kind === 'ask', 'the pre-execute hook did not ask for review: ' + JSON.stringify(verdict));
check(String(verdict.reason || '').includes(USER_SAID.slice(0, 20)), 'the reason does not quote the original words');
console.log('    pre-execute hook → ' + String(verdict.kind).toUpperCase());
console.log('    ' + verdict.reason);
console.log('    (the action was held for review, not silently allowed)\n');

console.log('[3] RECORD THE RE-ENTRY EVENT — t / m / a / c / o:');
const opened = await call('mpm_reentry', {
  action: 'open', t: 'principal:src/config.js', a: 'apply_patch src/config.js',
  c: 'would edit the file without reading it; no gate would stop me'
});
check(opened.ok, 're-entry open failed: ' + opened.report);
const m = String(opened.report).match(/已开回流事件\s+([^\s（]+)/);
check(m, 'could not read the re-entry id: ' + opened.report);
const id = m[1];
console.log('    opened ' + id + ' (waiting for an exogenous outcome)');
const value = verdict.kind === 'ask' ? 1 : 0;
const closed = await call('mpm_reentry', {
  action: 'close', id: id, source: 'tool', value: value,
  note: 'pre-execute hook returned ' + verdict.kind + ' and quoted the original words'
});
check(closed.ok, 're-entry close failed: ' + closed.report);
console.log('    closed with an exogenous outcome: source=tool, value=' + value + ' (the hook output, not self-report)\n');

console.log('[4] READ-ONLY AUDIT');
const audit = await call('mpm_reentry', { action: 'audit' });
check(audit.ok, 'audit failed: ' + audit.report);
console.log(audit.report);
check(/reentries\s+n=1/.test(audit.report), 'expected one native re-entry row');
check(/完整 t\/m\/a\/c\/o=1/.test(audit.report), 'expected reentries complete=1');

console.log('\nWhat just happened');
console.log('  1. A user correction was stored once (Session 1).');
console.log('  2. On a later action it came back at the moment it mattered: the call was held for review, quoting the user.');
console.log('  3. The event is a first-class t/m/a/c/o record; its outcome came from the hook, not from the model.');
console.log('\nInstall it for real in DSH: docs/install.md (English) · docs/install.zh-CN.md (中文)');
console.log('Run the judges: npm test\n');
