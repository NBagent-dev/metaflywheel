#!/usr/bin/env node
// P653/P654 · Install smoke: the release gate for the distribution path.
//
// 1. initialise a fresh profile from the shipped headless template in a THROWAWAY DSH_HOME
// 2. pack this checkout (or take a published --spec) and add it to the profile
// 3. assert the profile manifest, the installed version and the composed config
// 4. boot the profile once with a one-shot headless task and NO model credential:
//    the plugin must activate (no "did not activate" / "pending (waiting for service")
//    and the engine must log its "[mpm][engine]" mount line
// 5. remove the plugin and check that bundles, dependencies and --dump-config are clean
//
// The user's real DSH profile is never used: DSH_HOME points at a fresh mkdtemp
// directory. The model credential is deliberately empty, so the headless run is
// expected to stop at the missing credential after the plugins have activated.
//
// The plugin injects std:timer (DSH >= 0.4.0-alpha.2). An older CLI installs the
// bundle but leaves the plugin pending; this gate fails in that case by design.
// package.json declares the supported host range in engines.dsh (^0.4.0-rc.2):
// a CLI that enforces it rejects an out-of-range install, while the old CLI
// predates the check and ignores engines.dsh.
//
// Usage:
//   node tools/install-smoke.mjs
//   node tools/install-smoke.mjs --spec github:NBagent-dev/metaflywheel#v0.5.1
//   node tools/install-smoke.mjs --keep
// Env: DSH_BIN — the dsh executable, or a .js/.mjs/.cjs entry such as the
//      lib/bin.js of a compatible @deepseek-ai/dsh (e.g. a cached npx install).
//      NPM_BIN overrides npm.
// A missing dsh is an explicit skip (exit 0, no PASS line); a failed step exits 1.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
const WIN = process.platform === 'win32';
const DSH = process.env.DSH_BIN || (WIN ? 'dsh.cmd' : 'dsh');
const NPM = process.env.NPM_BIN || (WIN ? 'npm.cmd' : 'npm');
const PROFILE = ['--profile', 'smoke'];

class Fail extends Error {}
function fail(message) { throw new Fail(message); }

function usage() {
  console.log('Usage: node tools/install-smoke.mjs [--spec <spec>] [--keep]');
  console.log('  no --spec : npm pack this checkout, install the tarball, activate it in a headless run, then remove it');
  console.log('  --spec    : install a published source instead of packing (e.g. github:NBagent-dev/metaflywheel#v0.5.1)');
  console.log('  --keep    : keep the temporary DSH_HOME and packed tarball for inspection');
  console.log('  Env: DSH_BIN (executable or .js entry), NPM_BIN override the dsh / npm executables.');
  console.log('  Requires a DSH that provides std:timer (0.4.0-alpha.2 or later) and satisfies engines.dsh; the old 0.2.0-rc.2 CLI ignores engines.dsh and fails the activation check.');
}

function quote(arg) {
  return WIN && /[\s"]/.test(arg) ? '"' + arg.replace(/"/g, '\\"') + '"' : arg;
}

function run(bin, args, opts = {}) {
  const common = {
    encoding: 'utf8',
    cwd: opts.cwd,
    env: { ...process.env, ...(opts.env || {}) },
    timeout: opts.timeout || 600000
  };
  if (WIN) {
    // One command line instead of shell:true plus an args array: the latter
    // is deprecated (DEP0190) because the shell cannot escape separate args.
    return spawnSync([bin, ...args].map(quote).join(' '), { ...common, shell: true });
  }
  return spawnSync(bin, args, common);
}

// DSH_BIN may be the CLI executable or its JS entry point (lib/bin.js). The JS
// form is how a specific CLI version is selected without touching the global one.
function runDsh(args, opts = {}) {
  if (/\.(?:m?js|cjs)$/i.test(DSH)) {
    return spawnSync(process.execPath, [DSH, ...args], {
      encoding: 'utf8',
      cwd: opts.cwd,
      env: { ...process.env, ...(opts.env || {}) },
      timeout: opts.timeout || 600000
    });
  }
  return run(DSH, args, opts);
}

function tail(r, n = 4) {
  return String((r.stdout || '') + (r.stderr || '')).trim().split(/\r?\n/).slice(-n).join(' | ');
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  usage();
  process.exit(0);
}
const keep = argv.includes('--keep');
let spec = null;
const specAt = argv.indexOf('--spec');
if (specAt >= 0) {
  spec = argv[specAt + 1];
  if (!spec || spec.startsWith('--')) {
    console.error('FAIL: --spec needs a value');
    process.exit(1);
  }
  if (/[&|<>^"%\r\n]/.test(spec)) {
    console.error('FAIL: --spec contains characters a shell would interpret');
    process.exit(1);
  }
}

const version = runDsh(['--version'], { timeout: 60000 });
if (version.error || version.status !== 0) {
  console.log('skip: dsh CLI not available (' + DSH + '). Nothing was changed.');
  console.log('detail: ' + (version.error ? version.error.message : tail(version, 2)));
  process.exit(0);
}
console.log('dsh: ' + String(version.stdout || '').trim().split(/\r?\n/)[0]);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-install-smoke-'));
const dshHome = path.join(tmp, 'dsh-home');
fs.mkdirSync(dshHome, { recursive: true });
const env = { DSH_HOME: dshHome };

try {
  // A profile initialised by `plugin add` alone has only the base bundles and
  // no app, so it cannot be booted for the activation probe. Initialise it from
  // the shipped headless template first (a throwaway profile in a throwaway home).
  let r = runDsh([...PROFILE, '--from-default-profile', 'headless', '--dump-config'], { env });
  if (r.error || r.status !== 0) fail('could not initialise a headless profile: ' + tail(r, 4));
  console.log('profile: initialised from the headless template');

  let target = spec;
  if (!target) {
    const packDir = path.join(tmp, 'pack');
    fs.mkdirSync(packDir, { recursive: true });
    const pack = run(NPM, ['pack', '--pack-destination', packDir], { cwd: REPO, env });
    if (pack.error || pack.status !== 0) fail('npm pack failed: ' + tail(pack, 3));
    const tgz = fs.readdirSync(packDir).find((name) => name.endsWith('.tgz'));
    if (!tgz) fail('npm pack produced no .tgz');
    target = path.join(packDir, tgz);
    console.log('packed: ' + tgz + ' (' + fs.statSync(target).size + ' bytes)');
  } else {
    console.log('install source: ' + target);
  }

  r = runDsh(['plugin', ...PROFILE, 'add', target], { env });
  if (r.error || r.status !== 0) fail('dsh plugin add failed: ' + tail(r, 4));
  console.log('add: exit 0');

  const manifestPath = path.join(dshHome, 'profiles', 'smoke', 'package.json');
  if (!fs.existsSync(manifestPath)) fail('profile manifest was not created at ' + manifestPath);
  const manifest = readJson(manifestPath);
  const bundles = (manifest.dsh && manifest.dsh.profile && manifest.dsh.profile.bundles) || [];
  if (!bundles.includes('metaflywheel')) fail('metaflywheel is not in dsh.profile.bundles: ' + JSON.stringify(bundles));
  if (!manifest.dependencies || !manifest.dependencies.metaflywheel) fail('metaflywheel is missing from the profile dependencies');
  console.log('profile bundles: ' + bundles.join(', '));

  const installedPath = path.join(dshHome, 'profiles', 'smoke', 'node_modules', 'metaflywheel', 'package.json');
  if (!fs.existsSync(installedPath)) fail('installed package not found at node_modules/metaflywheel/package.json');
  const installed = readJson(installedPath);
  if (installed.name !== 'metaflywheel') fail('unexpected installed package name: ' + installed.name);
  if (!spec && installed.version !== PKG.version) fail('installed version ' + installed.version + ' != repository version ' + PKG.version);
  if (installed.version === PKG.version && PKG.engines && PKG.engines.dsh) {
    const installedRange = installed.engines && installed.engines.dsh;
    if (installedRange !== PKG.engines.dsh) {
      fail('installed package engines.dsh ' + JSON.stringify(installedRange) + ' != repository engines.dsh ' + JSON.stringify(PKG.engines.dsh));
    }
  }
  console.log('installed: ' + installed.name + '@' + installed.version + ((installed.engines && installed.engines.dsh) ? ' (engines.dsh ' + installed.engines.dsh + ')' : ''));

  r = runDsh([...PROFILE, '--dump-config'], { env });
  if (r.error || r.status !== 0) fail('--dump-config failed: ' + tail(r, 4));
  const dump = r.stdout || '';
  if (!/^\s*-\s*id:\s*mpm-flywheel\s*$/m.test(dump)) fail('composed tree has no mpm-flywheel row');
  if (!/^\s*name:\s*['"]?metaflywheel['"]?\s*$/m.test(dump)) fail('composed tree has no name: metaflywheel');
  console.log('dump-config: mpm-flywheel row present');

  // Activation probe: one headless task, no model credential. The run is
  // expected to end with MISSING_CREDENTIAL; what matters is that the plugin
  // activated instead of staying pending, and that the engine logged its mount.
  const scratch = path.join(tmp, 'workspace');
  fs.mkdirSync(scratch, { recursive: true });
  const probe = runDsh([...PROFILE, '--json', 'say ok'], {
    env: { ...env, DEEPSEEK_API_KEY: '' },
    cwd: scratch,
    timeout: 180000
  });
  const probeOut = String(probe.stdout || '') + String(probe.stderr || '');
  if (/did not activate|pending \(waiting for service/.test(probeOut)) {
    fail('metaflywheel did not activate in the host (old DSH or missing std:timer): ' + tail(probe, 4));
  }
  if (!/\[mpm\]\[engine\]/.test(probeOut)) {
    fail('no engine mount line ([mpm][engine]) in the headless run: ' + tail(probe, 4));
  }
  console.log('activation: engine mounted in a headless host run (no pending warning; stops at the missing model credential as expected)');

  r = runDsh(['plugin', ...PROFILE, 'remove', 'metaflywheel'], { env, timeout: 300000 });
  if (r.error || r.status !== 0) fail('dsh plugin remove failed: ' + tail(r, 4));
  const after = readJson(manifestPath);
  const afterBundles = (after.dsh && after.dsh.profile && after.dsh.profile.bundles) || [];
  if (afterBundles.includes('metaflywheel')) fail('metaflywheel is still in bundles after remove: ' + JSON.stringify(afterBundles));
  if (after.dependencies && after.dependencies.metaflywheel) fail('metaflywheel is still a profile dependency after remove');
  r = runDsh([...PROFILE, '--dump-config'], { env });
  if (r.error || r.status !== 0) fail('--dump-config after remove failed: ' + tail(r, 4));
  if (/mpm-flywheel/.test(r.stdout || '')) fail('dump-config still mentions mpm-flywheel after remove');
  console.log('remove: bundles cleaned, dump-config clean');

  console.log('PASS: metaflywheel install smoke (' + (spec || 'tarball ' + PKG.version) + ')');
} catch (error) {
  console.error('FAIL: ' + (error instanceof Fail ? error.message : String(error && error.stack || error)));
  process.exitCode = 1;
} finally {
  if (keep) {
    console.log('kept: ' + tmp + ' (DSH_HOME=' + dshHome + ')');
  } else {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch (error) {
      console.log('warning: could not remove ' + tmp + ': ' + error.message);
    }
  }
}
