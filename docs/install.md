# Installation

**English** · [简体中文](install.zh-CN.md)

MetaFlywheel is a host plugin for [DSH (DeepSeek Harness)](https://github.com/deepseek-ai/dsh), not a standalone application. It supports two mounting forms: a self-describing DSH bundle (the package root `cordis.patch.yml` declared in `package.json` under `dsh.bundle.patch`) and a direct `file://` composition line. The steps below cover the `file://` form; the bundle form is described under "Installing as a DSH bundle".

## Prerequisites

| Required | Notes |
| --- | --- |
| A DSH host | the `dsh` command must be available. The plugin injects `std:timer`, which DSH provides from `0.4.0-alpha.2` on: the `dsh` CLI `0.2.0-rc.2` installs the bundle but leaves the plugin pending. The package declares its supported range as `engines.dsh` `^0.4.0-rc.2`. Installation and config composition below were measured with that CLI on 2027-01-01; activation was measured in a headless host run with `@deepseek-ai/dsh@0.4.0-rc.2` (npm latest). The running `file://` host reports `0.4.0-rc.2`. Other versions may differ in the tool contract, see Troubleshooting |
| Node.js 18+ | used only to run the test suite; the engine runs inside the host process |
| A writable `~/.dsh/mpm/` | where the composition-line patch file lives |

No network service, database or model API key is required: the model is provided by the host and this plugin never touches it.

## Step 1: clone and run the tests (no host needed)

```bash
git clone https://github.com/NBagent-dev/metaflywheel.git
cd metaflywheel
node --test
```

Expect all tests to pass. **The number of tests is not written here** — hand-written numbers go stale; use the local output. A CI workflow is defined in `.github/workflows/ci.yml`; whether it has run is shown on the repository's Actions page.

The reason to do this first: confirm the code runs on the target machine before mounting it. If this step fails, every later step rests on a false premise.

## Step 2: add one entry to the composition-line patch

Edit (or create) `~/.dsh/mpm/cordis.patch.user.yml` and add:

```yaml
- insert:
  - id: mpm-flywheel
    name: file:///C:/path/to/metaflywheel/engine/host.js
```

Rules:

- `name` must be `file://` plus an **absolute path** plus `engine/host.js`. On Windows this is `file:///C:/...` (three slashes); on POSIX it is `file:///home/...`
- spaces in the path are written as `%20`
- the file may already contain other entries (for example `agent-loop`). **Append; do not overwrite**
- the indentation must match the other entries in that file; if it is wrong the host silently ignores the entry

## Step 3: restart the host

A restart is required. The engine is loaded as a static `file://` import, so code changes do not take effect at runtime.

## Verify the mount

After the restart, the **runtime line** appears in the assembled prompt:

```
- Runtime: PID <pid> started at <time> (dsh <version>) · disk unchanged, running the latest copy
```

| What you see | Meaning | Action |
| --- | --- | --- |
| The line, saying "disk unchanged" | mounted, running the on-disk version | none |
| The line, but saying "⚠ stale runtime" | the on-disk engine is newer than the running one | restart once more |
| No such line | the engine was not loaded | check the path and indentation from step 2 |
| The line, but no self-snapshot block | loaded, but prompt assembly failed | check the host log for output prefixed `[mpm]` |

## Installing as a DSH bundle

The repository is also a self-describing DSH bundle (since v0.1.1). `package.json` declares `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }`, exports `./cordis.patch.yml` and `./package.json`, and `cordis.patch.yml` inserts the `mpm-flywheel` row whose `name` is the package name `metaflywheel`. A host composing bundles resolves that name through the package main `engine/host.js` — the same module loaded by a `file://` mount. The same package therefore supports both forms.

The host's plugin manager installs the package into a profile and forwards the remaining arguments to pnpm in that profile directory. The current release is `v0.5.1`. The commands below were verified on 2027-01-01 against the public tag in an isolated `DSH_HOME` (a temporary directory; the author's own profile was not touched) with the `@deepseek-ai/dsh@0.4.0-rc.2` CLI and the shipped `headless` template; the release gate also boots a no-credential headless task before removing the plugin:

```bash
dsh plugin --profile <name> add github:NBagent-dev/metaflywheel#v0.5.1
dsh --profile <name> --dump-config
```

- on first use the command initializes a new profile (`initialized profile <name> at ...`) and exits 0;
- it adds `metaflywheel` to the profile manifest's ordered `dsh.profile.bundles` list (on a fresh headless profile the list was `@deepseek-ai/dsh-base`, `@deepseek-ai/dsh-headless`, then `metaflywheel`), with the dependency recorded as `github:NBagent-dev/metaflywheel#v0.5.1`; the installed package version was `0.5.1` and its manifest declares `engines.dsh` `^0.4.0-rc.2`;
- `--dump-config` exited 0 and printed the section `# == metaflywheel` with the `mpm-flywheel` row and `name: metaflywheel`.

Omitting `#v0.5.1` installs from the default branch, which follows the latest main. The earlier `v0.5.0` tag was measured with the `dsh` CLI `0.2.0-rc.2` and pnpm `11.5.0`: add exited 0, the profile listed `@deepseek-ai/dsh-base` and `metaflywheel`, pnpm printed a peer-dependency warning, `--dump-config` printed the same row, and the installed `0.5.0` manifest had no `engines.dsh`.

**Host requirement.** The engine injects `std:timer`; DSH provides that service from `0.4.0-alpha.2` on. The `dsh` CLI `0.2.0-rc.2` still names its timer service `timer`, so it installs and composes the bundle but the plugin stays pending in that host. With `@deepseek-ai/dsh@0.4.0-rc.2` (npm latest on 2027-01-01), the headless run printed `[mpm][engine] ...` and then stopped at the missing model credential, so no model turn was completed.

**Declared range.** `package.json` declares the supported host range in `engines.dsh` as `^0.4.0-rc.2`. A host that enforces that declaration rejects a package outside the range at `plugin add` with `incompatible-version` and lists the unmet requirements: on 2027-01-01 the 0.4.0-rc.2 CLI refused a temporary build declaring `^0.5.0` (exit 1), while the build declaring `^0.4.0-rc.2` installed and activated. The older `0.2.0-rc.2` CLI predates that check and ignores `engines.dsh`: it installs, composes and leaves the plugin pending. The `v0.5.1` tag carries the declaration (the installed manifest has `engines.dsh` `^0.4.0-rc.2`); the older `v0.5.0` tag predates it — an install pinned to `#v0.5.0` receives a manifest without `engines.dsh`, so the old CLI still installs it and leaves it pending. To run the install with the current CLI without replacing an old global install: `npx --yes -p @deepseek-ai/dsh@0.4.0-rc.2 dsh plugin --profile <name> add github:NBagent-dev/metaflywheel#v0.5.1`. The version must be explicit: the current releases are prereleases, and the bare `-p @deepseek-ai/dsh` form failed with `ETARGET` because npm's implicit `@*` does not match a prerelease. With the pinned npx form and the `web` profile, a fresh isolated `DSH_HOME` was initialized on 2027-01-01 to `@deepseek-ai/dsh-base`, `@deepseek-ai/dsh-web-app` and `metaflywheel`, and `plugin add` exited 0.

The add and `--dump-config` commands verify installation and config composition only; they do not exercise a model. The release gate additionally boots a one-shot headless task with an empty credential to check activation, stopping at the missing model credential. Confirm that the package name is present in the profile manifest's ordered `dsh.profile.bundles` list, then restart the host. The `file://` method above remains supported and is useful when the host plugin manager is not available.

Before a release, `npm run smoke:install` runs this path automatically: it creates a fresh profile from the shipped `headless` template in a throwaway `DSH_HOME`, packs the checkout with `npm pack`, installs the tarball, checks the profile's bundle list and the `--dump-config` output, boots the profile once for a one-shot headless task with an empty model credential to check that the engine activates (no `pending (waiting for service: std:timer)` and the `[mpm][engine]` mount line appears), then removes the plugin and deletes the temporary home. The user's own DSH profile is not touched. Pass `--spec github:NBagent-dev/metaflywheel#v0.5.1` to check the published tag instead of the working tree, or `--keep` to inspect the temporary home. The tool needs a DSH CLI that provides `std:timer` (`0.4.0-alpha.2` or later); set `DSH_BIN` to its executable or to its `lib/bin.js`. With the older `0.2.0-rc.2` CLI the activation check fails by design. The packed tarball carries `engines.dsh` `^0.4.0-rc.2`, so a CLI that enforces the range also rejects the smoke install when the running DSH is outside it. When the installed version equals the repository version, the gate also checks that the installed manifest carries the same `engines.dsh` range. When no dsh is found it prints `skip` and exits 0.

The profile manifest is the profile's own `package.json`: the bundle list lives at `dsh.profile.bundles` in that file. The profile overlay `cordis.patch.yml` must be a top-level YAML array; write an empty overlay as `[]`, because a file containing only comments parses as null and is rejected by the host. To inspect the composed tree without starting the host, run `dsh --profile <name> --dump-config` and check for the `mpm-flywheel` row. On Windows, if the `dsh.ps1` shim is blocked by the PowerShell execution policy, call `dsh.cmd`; a local package can be linked into a test profile with a directory junction (`New-Item -ItemType Junction`).

Discovery status at the time of writing: the repository carries the GitHub topic `dsh-plugin` (the index used by DSH community listings), and the `metaflywheel` name is not published on the npm registry. Install from the public git source above or a local checkout. Host versions differ in their plugin manager; the exact forwarding arguments follow the host's CLI reference.

## Updating

A host restart is required after `git pull`. The exception is data-level settings: `.mpm/locale` is read on every resolution, so changing it needs no restart.

## Language

The interface switches between Chinese and English:

```bash
echo en > .mpm/locale          # or: MPM_LOCALE=en
```

The layering and precedence rules are in the README's "Language and data" section. Ledger content is written in the language of its user and is never translated.

## Uninstalling, and the data

Delete the block added in step 2 from the composition-line patch and restart the host; the engine will no longer load.

Runtime data lives in `<workspace>/.mpm/`:

| Path | Content |
| --- | --- |
| `.mpm/flywheel.json` | the ledger (whole state) |
| `.mpm/deposits/` | deposits, one markdown file each |
| `.mpm/locale` | language setting, may be empty |

Deleting that directory does not affect the rest of the host, but it destroys every record irreversibly. Back it up before deleting.

## Troubleshooting

| Symptom | Likely cause | Action |
| --- | --- | --- |
| Host reports a schema or parameter error on boot | host version does not match the tool contract | see the three facts in `test/tool-schema.test.mjs`; do not switch to standard JSON Schema, that makes the plugin fail to load |
| No `mpm_*` tools in the tool list | composition entry not in effect, wrong path, or wrong indentation | check each row of "Verify the mount"; the path must point to `engine/host.js` |
| Runtime line present but no self-snapshot | loaded, assembly failed | check the host log for output prefixed `[mpm]` |
| Gemini through a gateway returns 400 | not a problem in this plugin | see the README's "Known issue" section and [issue #1](https://github.com/NBagent-dev/metaflywheel/issues/1) |
