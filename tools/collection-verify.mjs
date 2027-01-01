#!/usr/bin/env node
// P658 · Pre-submission dry run for the dsh-plugin-collection listing.
//
// The listing repo requires plugins.json, two README tables and the local
// profile's installed dependencies to agree; scripts/verify.ps1 checks that.
// This tool stages our submission material onto a temporary copy of the
// upstream repo (fetched through the GitHub contents API), creates an isolated
// HOME whose web profile depends only on metaflywheel, marks the other catalog
// entries as intentionally not installed through the upstream-supported
// verify.ignore.json, and runs the upstream verify.ps1 against that copy.
//
// Nothing is written to the real profile or to the upstream repository. The
// dry run cannot create a fork or open a PR; it only proves the material
// passes the upstream script in an isolated environment.
//
// Usage:
//   node tools/collection-verify.mjs
//   node tools/collection-verify.mjs --ref fc832e6a
//   node tools/collection-verify.mjs --keep
// A network failure to api.github.com is an explicit skip (exit 0, no PASS
// line); a validation failure exits 1.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MATERIAL = path.join(REPO, 'install', 'dsh-plugin-collection.pr.md');
const PKG = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
const UPSTREAM = 'daha1216/dsh-plugin-collection';
const WIN = process.platform === 'win32';

class Fail extends Error {}
class UpstreamUnavailable extends Error {}
function fail(message) { throw new Fail(message); }
function mark(message) { throw new UpstreamUnavailable(message); }

function usage() {
  console.log('Usage: node tools/collection-verify.mjs [--ref <sha-or-branch>] [--keep]');
  console.log('  Fetches the upstream repo via api.github.com, applies this repository\'s');
  console.log('  submission material to a temporary copy, then runs the upstream');
  console.log('  scripts/verify.ps1 -Profile web against an isolated HOME profile.');
  console.log('  --ref  : upstream commit/branch to verify against (default: main)');
  console.log('  --keep : keep the temporary repository and isolated HOME');
  console.log('  Network failure is a skip (exit 0, no PASS); a failed check exits 1.');
}

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  usage();
  process.exit(0);
}
const keep = argv.includes('--keep');
let ref = 'main';
const refAt = argv.indexOf('--ref');
if (refAt >= 0) {
  ref = argv[refAt + 1];
  if (!ref || ref.startsWith('--')) {
    console.error('FAIL: --ref needs a value');
    process.exit(1);
  }
}

async function fetchJson(url) {
  let res;
  try {
    res = await fetch(url, {
      headers: { 'user-agent': 'metaflywheel-collection-verify', accept: 'application/vnd.github+json' }
    });
  } catch (error) {
    mark('fetch ' + url + ': ' + error.message);
  }
  if (!res.ok) {
    const message = 'HTTP ' + res.status + ' ' + url;
    if (res.status >= 500 || res.status === 429) mark(message);
    fail(message);
  }
  return res.json();
}

async function fetchFile(sha, file) {
  const payload = await fetchJson('https://api.github.com/repos/' + UPSTREAM + '/contents/' + file + '?ref=' + encodeURIComponent(sha));
  if (!payload || payload.type !== 'file' || typeof payload.content !== 'string') {
    fail('unexpected contents payload for ' + file);
  }
  return Buffer.from(payload.content, 'base64').toString('utf8');
}

function parseMaterial(text) {
  const block = text.match(/```json\r?\n([\s\S]*?)```/);
  if (!block) fail('submission material has no ```json plugins.json entry block');
  let entry;
  try {
    entry = JSON.parse(block[1]);
  } catch (error) {
    fail('submission entry is not valid JSON: ' + error.message);
  }
  if (entry.id !== 'metaflywheel' || entry.name !== 'metaflywheel') fail('submission entry must be metaflywheel');
  if (entry.version !== PKG.version) {
    fail('submission entry version ' + entry.version + ' != package.json version ' + PKG.version);
  }
  const lines = text.split(/\r?\n/);
  const dirRow = lines.find((line) => line.startsWith('| `metaflywheel` | ') && !line.includes('`dsh plugin'));
  const updRow = lines.find((line) => line.startsWith('| `metaflywheel` | `dsh plugin') && line.endsWith(' |'));
  if (!dirRow) fail('submission material has no README directory row for metaflywheel');
  if (!updRow) fail('submission material has no README update row for metaflywheel');
  return { entry, dirRow, updRow };
}

function bumpCatalogVersion(version) {
  const parts = String(version).split('.');
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    if (/^\d+$/.test(parts[i])) {
      parts[i] = String(Number(parts[i]) + 1);
      return parts.join('.');
    }
  }
  fail('cannot bump catalogVersion: ' + version);
}

function today() {
  const now = new Date();
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
}

function insertTableRow(text, startPattern, endPattern, row, label) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => startPattern.test(line));
  if (start < 0) fail('README section not found: ' + startPattern);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (endPattern.test(lines[i])) { end = i; break; }
  }
  let lastRow = -1;
  for (let i = start; i < end; i += 1) {
    if (/^\|/.test(lines[i])) lastRow = i;
  }
  if (lastRow < 0) fail('README section has no table: ' + label);
  lines.splice(lastRow + 1, 0, row);
  return lines.join('\n');
}

function runVerify(verifyPath, home) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  if (WIN) {
    const quoted = verifyPath.replace(/'/g, "''");
    const command = "& { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; & '" + quoted + "' -Profile web; if ($null -ne $LASTEXITCODE) { exit $LASTEXITCODE }; if ($?) { exit 0 } else { exit 1 } }";
    return spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command], {
      encoding: 'utf8', env, timeout: 180000
    });
  }
  return spawnSync('pwsh', ['-NoProfile', '-File', verifyPath, '-Profile', 'web'], {
    encoding: 'utf8', env, timeout: 180000
  });
}

async function main() {
  const material = parseMaterial(fs.readFileSync(MATERIAL, 'utf8'));

  let commit;
  let pluginsText;
  let readmeText;
  let verifyText;
  try {
    commit = await fetchJson('https://api.github.com/repos/' + UPSTREAM + '/commits/' + encodeURIComponent(ref));
    if (!commit || typeof commit.sha !== 'string') fail('could not resolve upstream ref ' + ref);
    const sha = commit.sha;
    [pluginsText, readmeText, verifyText] = await Promise.all([
      fetchFile(sha, 'plugins.json'),
      fetchFile(sha, 'README.md'),
      fetchFile(sha, 'scripts/verify.ps1')
    ]);

    let catalog;
    try {
      catalog = JSON.parse(pluginsText);
    } catch (error) {
      fail('upstream plugins.json is not valid JSON: ' + error.message);
    }
    if (!Array.isArray(catalog.plugins)) fail('upstream plugins.json has no plugins array');
    if (catalog.plugins.some((item) => item.id === material.entry.id)) fail('upstream already lists ' + material.entry.id);

    const oldCatalog = catalog.catalogVersion;
    const newCatalog = bumpCatalogVersion(oldCatalog);
    const oldCount = catalog.plugins.length;
    const newCount = oldCount + 1;
    catalog.catalogVersion = newCatalog;
    catalog.updatedAt = today();
    catalog.plugins.push(material.entry);

    let readme = insertTableRow(readmeText, /^###\s.*会话管理与效率工具/, /^###\s/, material.dirRow, 'directory');
    readme = insertTableRow(readme, /^##\s+更新插件\s*$/, /^---\s*$/, material.updRow, 'update');
    const oldBadgeVersion = 'catalog-v' + oldCatalog;
    if (readme.includes(oldBadgeVersion)) {
      readme = readme.split(oldBadgeVersion).join('catalog-v' + newCatalog);
    } else {
      console.log('warning: README has no catalog version badge ' + oldBadgeVersion);
    }
    const oldBadgeCount = 'plugins-' + oldCount + '%20curated';
    if (readme.includes(oldBadgeCount)) {
      readme = readme.split(oldBadgeCount).join('plugins-' + newCount + '%20curated');
    } else {
      console.log('warning: README has no plugin count badge ' + oldBadgeCount);
    }

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-collection-verify-'));
    try {
      const repoDir = path.join(tmp, 'dsh-plugin-collection');
      fs.mkdirSync(path.join(repoDir, 'scripts'), { recursive: true });
      fs.writeFileSync(path.join(repoDir, 'plugins.json'), JSON.stringify(catalog, null, 2) + '\n', 'utf8');
      fs.writeFileSync(path.join(repoDir, 'README.md'), readme, 'utf8');
      fs.writeFileSync(path.join(repoDir, 'scripts', 'verify.ps1'), verifyText, 'utf8');

      // The upstream script explicitly supports intentionally uninstalled
      // entries through verify.ignore.json; only metaflywheel is "installed"
      // in this isolated profile, so every upstream entry is marked.
      const ignore = {
        notInstalled: catalog.plugins
          .filter((item) => item.id !== material.entry.id)
          .map((item) => ({
            name: item.name,
            reason: 'not installed in the isolated dry-run profile (upstream entry)'
          }))
      };
      fs.writeFileSync(path.join(repoDir, 'verify.ignore.json'), JSON.stringify(ignore, null, 2) + '\n', 'utf8');

      const home = path.join(tmp, 'home');
      const profileDir = path.join(home, '.dsh', 'profiles', 'web');
      fs.mkdirSync(profileDir, { recursive: true });
      fs.writeFileSync(path.join(profileDir, 'package.json'), JSON.stringify({
        name: 'web',
        dependencies: { metaflywheel: 'github:NBagent-dev/metaflywheel#v' + PKG.version }
      }, null, 2) + '\n', 'utf8');

      const verifyPath = path.join(repoDir, 'scripts', 'verify.ps1');
      const run = runVerify(verifyPath, home);
      const output = String(run.stdout || '') + String(run.stderr || '');
      if (run.error) fail('could not run upstream verify.ps1: ' + run.error.message);
      if (run.status !== 0) fail('upstream verify.ps1 exited ' + run.status + ':\n' + output.trim());
      if (!/校验通过/.test(output)) fail('upstream verify.ps1 exited 0 without printing 校验通过:\n' + output.trim());

      const subject = String(commit.commit && commit.commit.message || '').split(/\r?\n/)[0];
      console.log('upstream: ' + UPSTREAM + '@' + commit.sha + (subject ? ' — ' + subject : ''));
      console.log('staged: catalogVersion ' + oldCatalog + ' -> ' + newCatalog + '; entries ' + oldCount + ' -> ' + newCount + '; updatedAt ' + catalog.updatedAt);
      console.log('profile: isolated HOME, web dependencies only metaflywheel = github:NBagent-dev/metaflywheel#v' + PKG.version);
      console.log('verify.ignore.json: ' + ignore.notInstalled.length + ' upstream entries marked not installed');
      const passLine = output.split(/\r?\n/).find((line) => line.includes('校验通过'));
      if (passLine) console.log('verify: ' + passLine.trim());
      console.log('PASS: collection material passes upstream verify.ps1 in an isolated dry run');
      if (keep) console.log('kept: ' + tmp);
    } finally {
      if (!keep) {
        try {
          fs.rmSync(tmp, { recursive: true, force: true });
        } catch (error) {
          console.log('warning: could not remove ' + tmp + ': ' + error.message);
        }
      }
    }
  } catch (error) {
    if (error instanceof UpstreamUnavailable) {
      console.log('skip: upstream unavailable (' + error.message + '). Nothing was checked.');
      return;
    }
    throw error;
  }
}

main().catch((error) => {
  console.error('FAIL: ' + (error instanceof Fail ? error.message : String(error && error.stack || error)));
  process.exitCode = 1;
});
