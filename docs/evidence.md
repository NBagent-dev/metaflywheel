# Evidence: what the ledger has observed

[简体中文](evidence.zh-CN.md) · **English**

This page records what the re-entry ledger has actually observed so far, with the limits stated next to each entry. It is not a claim about other users, other machines, or future runs.

## The first complete re-entry event

On 2027-01-01 the first record with all five fields of a re-entry event was closed in the author's long-running instance. It is reproduced here with the fields that matter; the rest of that ledger stays private.

| Field | Value |
| --- | --- |
| t (old thought) | `P327-M271` — "reporting success instead of succeeding": treating "the service exists" as "the write succeeded" |
| m (moment) | 2027-01-01, when `mpm_adopt` recorded the adoption |
| a (action) | Rewriting the CI claims in both READMEs: treating "the workflow file exists and is active" as a precondition, not as evidence that CI has run |
| c (counterfactual) | Without that deposit the README would have said "CI is configured" and never checked `/actions/runs`; the CI section would not have explained how to verify that the workflow actually ran |
| o (exogenous outcome) | `source = tool`, `value = 1`. The tool verdict: the full `node --test` suite passed; the old CI claim strings were gone from both READMEs; `ci.yml` contained `workflow_dispatch`; the GitHub API still reported zero workflow runs, and the README said so |

The event was opened automatically by `mpm_adopt` (id `Rmyd0vhhl-kz0o`) and closed by `mpm_reentry action=close` with `source=tool`. `mpm_reentry action=audit` then reported: reentries 1, complete t/m/a/c/o 1, settled 1. The older channels (adopts, hits, trials) still had no complete record.

## What this does and does not show

- It shows that the loop can close in a live ledger: an earlier thought was selected before acting, it changed what was written, and the outcome came from a tool rather than from self-report.
- It is one event in one instance, produced by the same person who maintains the plugin. It is not external reproduction.
- `source=tool` is an automated verdict, not a user or an independent verifier. Events closed by `user` or `verifier` are still zero.
- A fresh clone has no ledger, so it has zero re-entry events. The plugin does not ship the author's ledger.

## How to check or reproduce it

- In the author's instance, `mpm_reentry action=list` and `mpm_reentry action=audit` show the event and the audit totals.
- On another machine the same tools work against a local ledger: record a constraint with `mpm_principal`, adopt a deposit with `mpm_adopt`, then close the auto-opened event with `mpm_reentry action=close` using an exogenous source.
- `examples/quickstart.mjs` (`npm run demo`) shows the whole loop in memory in a few seconds, with an in-memory event closed by the pre-execute hook's own output.

## Status of the other channels

| Channel | What is missing |
| --- | --- |
| adopts | has t/m/a/c, no exogenous outcome |
| hits | has t/m/a, no counterfactual and no outcome |
| trials | has an exogenous outcome, no old thought and no counterfactual |
| reentries | one complete event, closed by a tool verdict |

These are point-in-time observations, not a live dashboard; run `mpm_reentry action=audit` on the instance to see the current state.
