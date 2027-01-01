# Community baseline

[简体中文](community.zh-CN.md) · **English**

This page is the dated baseline for the external signals the project can measure. The GitHub numbers below were read from the public GitHub API on 2027-01-01 with `node tools/community-snapshot.mjs`; the third-party listing section was read from the linked pages on the same day. Later readings are added as new dated snapshots rather than rewriting this one.

## Baseline, 2027-01-01

| Signal | Value |
| --- | --- |
| Repository | `NBagent-dev/metaflywheel` |
| Stars | 4 |
| Forks | 1 |
| Watchers / subscribers | 4 / 0 |
| Open issues | 2, both opened by one user outside the project (`WYX-K`) |
| Contributors (GitHub list) | 1 — `NBagent-dev` only |
| Releases (GitHub Releases objects) | 0; tags exist, the latest is `v0.5.1` |
| GitHub Actions runs recorded | 0 |
| External reproductions reported | 0 |
| External contributors | 0 |

## What the two open issues are

- **#1, "使用gemini API会报错" (2026-10-19)** — an external user reports that requests through a Gemini gateway fail with HTTP 400 because of the tool schema. The maintainer replied with three reproducible experiments showing that the plugin's schema is already standard, and the reporter said a local change made Gemini work. Gemini support is still not built; the maintainer's stated plan is to go deeper on the plugin first and add a model-adaptation layer later. The bug remains open.
- **#2, "大神，不进一步维护了吗？" (2026-11-11)** — the same user asks whether the project is still maintained. The maintainer replied on 2026-12-06 that the project was at a bottleneck. Since then `v0.5.0` has been released on 2027-01-01 (the engine separated from the author's ledger, `npm run demo`, the first public re-entry event in [docs/evidence.md](evidence.md), portable tests, contribution entry points). A patch release `v0.5.1` on the same day adds the declared DSH host range (`engines.dsh`) and fixes the npx install command. A reply draft is in `docs/issue-2-reply.md`; it has to be pasted by the maintainer.

## How external use is measured

- **External user** — a person outside the project who reports using the plugin or a release (through an issue, a discussion, or a reproduction). Stars are a symptom and are not counted as use.
- **External reproduction** — a person outside the project who runs `node --test` or `npm run demo` on a clean clone and reports the result, including failures.
- **External contribution** — a merged change from an outside contributor (a pull request, or an issue report that changes the code, docs or a judge). An issue report that leads to a change counts on both sides.

The working targets recorded in P644 are ten repeat external users and three external contributors. As of the baseline above, none of the three measures has a confirmed external report yet.

## What would move the numbers

- a reply to issue #2 saying that `v0.5.1` exists (the draft is ready);
- one external user running `npm run demo` and posting the output;
- a pull request from someone other than the maintainer (the templates are in `.github/`).

## The one fork

GitHub lists one fork, `shiyukonghui/metaflywheel`, created on 2026-10-08. Its `main` points at `a91d93f` (2026-09-26), which is a commit in the upstream history (P328); the fork has no commit of its own and no branch other than `main`, and the upstream repository has no pull requests. The fork is recorded here as a signal; it is not counted as external use, external reproduction or external contribution.

## Third-party listings, 2027-01-01

Two directories outside the project already list the repository. Neither listing is an external user, reproduction or contribution: both are automated indexes, and the version each records lags behind the published tags.

- **dshfind.com** ([page](https://dshfind.com/zh/plugins/NBagent-dev/metaflywheel)) — version `0.4.0`, derived from package metadata; the page was updated on 2026-12-27. The install line it prints is the unpinned `dsh plugin --profile web add github:NBagent-dev/metaflywheel`.
- **dsh.so** ([page](https://www.dsh.so/artifact/metaflywheel/)) — an outside registry whose automated check reports a sandbox install pass (L4) and marks L5 runtime as untested on the latest host `0.4.0-rc.2`; earlier DSH versions are listed as L5 runtime verified for `v0.3.1`. Its install command still points at `github:NBagent-dev/metaflywheel#v0.3.1`, and its compatibility line still shows no DSH version restriction, which is stale relative to the current `engines.dsh` declaration.
