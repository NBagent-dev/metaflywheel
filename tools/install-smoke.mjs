#!/usr/bin/env node
// P653 · Install smoke: the release gate for the distribution path.
//
// It packs this checkout (or takes a published --spec), installs the package
// into a brand-new profile in a THROWAWAY DSH_HOME, asserts the profile
// manifest and the composed config, then removes the plugin and checks that
// the cleanup is complete. The user's real DSH profile is never used: every
// child process receives DSH_HOME pointing at a fresh mkdtemp directory.
//
// Usage:
//   node tools/install-smoke.mjs                 # npm pack -> install -> check -> remove
//   node tools/install-smoke.mjs --spec github:NBagent-dev/metaflywheel#v0.5.0
//   node tools/install-smoke.mjs --keep          # keep the temporary directory
// Env: DSH_BIN / NPM_BIN override the executables. A missing dsh is an explicit
// skip (exit 0, no PASS line); a failed step exits 1.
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
  console.log('  no --spec : npm pack this checkout, install the tarball, check it, then remove it');
  console.log('  --spec    : install a published source instead of packing (e.g. github:NBagent-dev/metaflywheel#v0.5.0)');
  console.log('  --keep    : keep the temporary DSH_HOME and packed tarball for inspection');
  console.log('  Env: DSH_BIN, NPM_BIN override the dsh / npm executables.');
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

const version = run(DSH, ['--version'], { timeout: 60000 });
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

  let r = run(DSH, ['plugin', ...PROFILE, 'add', target], { env });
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
  console.log('installed: ' + installed.name + '@' + installed.version);

  r = run(DSH, [...PROFILE, '--dump-config'], { env });
  if (r.error || r.status !== 0) fail('--dump-config failed: ' + tail(r, 4));
  const dump = r.stdout || '';
  if (!/^\s*-\s*id:\s*mpm-flywheel\s*$/m.test(dump)) fail('composed tree has no mpm-flywheel row');
  if (!/^\s*name:\s*['"]?metaflywheel['"]?\s*$/m.test(dump)) fail('composed tree has no name: metaflywheel');
  console.log('dump-config: mpm-flywheel row present');

  r = run(DSH, ['plugin', ...PROFILE, 'remove', 'metaflywheel'], { env, timeout: 300000 });
  if (r.error || r.status !== 0) fail('dsh plugin remove failed: ' + tail(r, 4));
  const after = readJson(manifestPath);
  const afterBundles = (after.dsh && after.dsh.profile && after.dsh.profile.bundles) || [];
  if (afterBundles.includes('metaflywheel')) fail('metaflywheel is still in bundles after remove: ' + JSON.stringify(afterBundles));
  if (after.dependencies && after.dependencies.metaflywheel) fail('metaflywheel is still a profile dependency after remove');
  r = run(DSH, [...PROFILE, '--dump-config'], { env });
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
