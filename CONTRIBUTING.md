# Contributing to metaflywheel

**English** · [简体中文](CONTRIBUTING.zh-CN.md)

The plugin is small; the rules below are the ones that make a change reviewable here. The project's own path matters more than code style: a change should show which action at which moment becomes different because of it.

## What a change must answer

1. Which concrete problem does it solve? Not "improves the architecture", but "judge X misfires under condition Y".
2. How is the fix demonstrated? A new judge that fails on the old code and passes after, or a meter whose value improved.
3. Where could it be wrong? Check that against the data before review does.

## Before submitting

```bash
node --test                                  # must be all green
cp tools/pre-commit .git/hooks/pre-commit    # once; checks every commit after
```

- The suite has no network, database or service dependency. On a machine with no ledger, ledger-dependent judges are reported as skipped with the reason; set `MPM_LEDGER=<workspace>/.mpm/flywheel.json` to have them check your own ledger. A skipped test is not an assertion that passed.
- `node --test` also executes the helper scripts under `test/`. They print a skip message and exit 0 when no ledger exists.
- Do not commit `.mpm/` or any real ledger. The repository ships only the sample ledger (`examples/sample-ledger.json`).
- Do not add a fixed path from your machine. Tests locate the repository with `import.meta.url` and the ledger with `tools/ledger-locator.mjs`.

## Rules that follow from the project

- a judge must be able to fail on the old code; a check that cannot fail is worse than no check
- negative controls are required: if silence also passes, a passing result demonstrates nothing
- a meter that only reports numbers does not belong in the test suite
- an assertion must not claim more than its fixture controls
- retirement is not deletion: an obsolete deposit leaves retrieval and remains reachable by ID
- when a summary is used, the components are printed alongside it
- before measuring a new capability, validate the instrument first
- external mechanisms enter only if they answer: which action at which moment differs because of which old thought?

## Commit messages

Commit messages state why rather than what. When a change follows from a recorded decision, carry its ID: `fix: judge 7 misreads dates (P571)`.

## Where to start

- Run `npm run demo` and read `examples/quickstart.mjs`; then `node --test`.
- Good first changes: a sharper judge with a negative control, a meter with a reproducible number, a docs sentence that was false, a portable replacement of a machine-specific assumption.
- Issue templates: `.github/ISSUE_TEMPLATE/bug_report.md` and `feature_request.md`.

## Privacy and data

A ledger can contain personal material. Any public contribution must not include a real ledger or deposit bodies. Using ledger data for training is only possible with explicit consent and de-identification; anonymous re-entry statistics are the intended form, never raw ledgers.

## Reporting bugs

Use the bug report template. Include the command and its output, the Node version, and whether `npm run demo` reproduces it; never paste a full ledger.
