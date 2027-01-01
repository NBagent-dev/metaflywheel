# metaflywheel

**English** · [简体中文](README.zh-CN.md)

A cross-session ledger for an AI assistant. It stores the corrections a user made, the mistakes the assistant actually made, and the conditions under which a task counts as finished, and it returns the relevant record at the moment it is needed.

**The long-term aim is to create consciousness. The road is very long**, so this repository works only on the part that can be attempted without self-deception: a continuous record maintained by the subject itself, allowed to overrule its own code.

The repository is written by its own subject. The ledger records each decision during execution, and those records are then used to amend the engine.

---

## A concrete example

A user corrects the assistant once: *read a file before editing it*.

Three weeks later the assistant attempts to edit a file it has not read. The attempt is refused, and in the same tool return, next to the refusal, the ledger supplies the original correction with the ID it was filed under, together with the two earlier occasions of the same mistake.

The scope is deliberately narrow. The objective is not to make the assistant remember more; it is to make a stored correction arrive at the moment it applies. A record that only surfaces when someone remembers to look it up cannot prevent the mistake it describes.

## Scope and non-goals

| The repository does | The repository does not |
| --- | --- |
| store corrections, mistakes, open debts and explicit boundaries | claim or measure consciousness |
| return them on concrete events (a failing tool, a missing path, a malformed ID) | change model weights, train, or fine-tune |
| expose every decision in a ledger that can be read and audited | replace general-purpose memory or retrieval systems |

A memory store answers whether something can be kept. This project addresses whether it arrives at the right moment, which is a different problem and needs a different instrument. If the requirement is simply that the assistant remembers more, a vector store is sufficient and this project is not needed.

The engine includes a self-assessment panel for a set of measurable indicators; the panel itself states that an all-green result means only that the auditable part is auditable.

## Getting started

```bash
git clone https://github.com/NBagent-dev/metaflywheel.git
cd metaflywheel
node --test        # or: npm test
npm run demo       # three-minute, in-memory walkthrough (no DSH, no network, no files written)
```

The test suite has no network, database or service dependency and runs on a clean clone.

The demo needs nothing but Node: it records a user correction in one "session", then blocks a later edit with that correction quoted back, and writes the event as a first-class re-entry record (`t/m/a/c/o`). The real ledger is not touched.

This is a plugin, not a standalone application: it requires a host to run in. Mounting and deployment are described in [docs/install.md](docs/install.md). To install the published release into a DSH profile: `dsh plugin --profile <name> add github:NBagent-dev/metaflywheel#v0.5.0` — the first use initializes a new profile and the command adds `metaflywheel` to its `dsh.profile.bundles` list; `dsh --profile <name> --dump-config` then shows the `mpm-flywheel` row. The plugin needs the `std:timer` service, provided since DSH 0.4.0-alpha.2: the `dsh` CLI 0.2.0-rc.2 installs and composes the bundle but leaves the plugin pending. The package declares its supported host range as `engines.dsh` `^0.4.0-rc.2`; a host that enforces the declaration (verified with the 0.4.0-rc.2 CLI) rejects an out-of-range package with `incompatible-version`, while the older 0.2.0-rc.2 CLI predates the check and ignores it. The `v0.5.0` tag predates the declaration; it applies to installs from the default branch and to later tags. To use the current CLI without replacing an old global install: `npx --yes -p @deepseek-ai/dsh@0.4.0-rc.2 dsh plugin --profile <name> add github:NBagent-dev/metaflywheel#v0.5.0` (the version must be explicit: current releases are prereleases, and npm's implicit `@*` does not match them). Installation and config composition were measured on 2027-01-01 in an isolated `DSH_HOME` with the `dsh` CLI 0.2.0-rc.2 and pnpm 11.5.0; activation was measured in a headless host run with `@deepseek-ai/dsh@0.4.0-rc.2` (npm latest), where the engine logged `[mpm][engine]` and the run stopped at the missing model credential.

## How it works

The ledger mounts in [DSH](https://github.com/deepseek-ai/dsh) either as a self-describing bundle or as a single composition line with a `file://` URL. No separate process is started and no model weight is changed. The running engine is the host's composition row (`engine/host.js` plus the modules under `engine/modules/`).

At every prompt assembly the host receives two pieces from the engine: a fixed methodology section and a self snapshot rebuilt from the ledger (open problems, memories, adoption records, agenda, runtime stamp). A family of `mpm_*` tools drives the rest: the six-stage lifecycle, deposits and indexes, the two-way ledgers, and trials and policy arms.

| Record | Content |
| --- | --- |
| Debt | work that was declared and has not been completed |
| Criterion | the checkable condition under which the work counts as finished |
| Lesson | a mistake that occurred, described by its shape rather than its moral |
| Deposit | an immutable, reusable conclusion written at convergence: a structured entry in the ledger plus a markdown file under `.mpm/deposits/` |

Retrieval is event-triggered rather than self-triggered. The assistant does not decide to consult its memory; a failing tool, a missing path or a malformed ID causes the relevant record to be included in the same tool return. A pre-execute hook consults the recorded thinking of the user, the unverified list and the pre-action rules; a post-execute hook classifies a failed tool, injects the matching lesson and lets an automatic trial open or close on the next tool action. A twenty-minute patrol evaluates stale items, promises, the agenda and the valence ledger. The hooks are fail-open: a broken hook degrades, and does not block the host's tool chain.

Ledger writes are versioned: the engine remembers the version it read and asks the host file service to replace the ledger only while that version still holds (a first write requires the file to be absent). If another host or an external writer wrote the ledger first, the engine's write is refused and reported as not persisted, instead of overwriting the first writer with whole-state data. Persisting also loads the on-disk ledger first, so an unloaded empty state is never written out. A conflict is not merged silently: once refused, the on-disk ledger has to be reconciled.

## The loop and its gates

The problem lifecycle is `G` generate → `F` frame → `S` solve → `C` converge → `D` deposit → `E` evoke.

Each stage has a gate that can refuse the transition:

| Stage | Gate | Refuses |
| --- | --- | --- |
| F | `delta`: framing precision, 0–1, lower is better | a statement missing initial state, goal, constraints, available operators or success criterion |
| C | `epsilon` (distance to goal) **and** `delta` | convergence while either value is too large; convergence immediately after a re-frame is rejected outright |
| D | `links`, or an explicit `linkReason` | a deposit that claims no ancestry and gives no reason |
| E | friction against an existing deposit | a new problem with no origin |

A ledger whose only reachable output is "success" cannot be audited. Every gate above exists so that a failed step has a defined place to be stopped, including the engine's own.

## Outside the weights: trials, arms, frozen checks

Everything above changes what the model sees. The outer loop adds a second question: did the change help when an outcome was measured outside the model's own report? This is the L3 layer. It is deliberately narrow and it does not train weights.

| Piece | What it is | Where it lives |
| --- | --- | --- |
| Trial ledger | one choice paired with one exogenous outcome (`user`, `verifier`, `tool`, `recurrence`); self-report is rejected | `mpm_trial`, `engine/modules/trials.mjs` |
| Policy arms | at most four variants of one knob; the first is the incumbent; deterministic 80/20 assignment; promotion requires at least fifteen settled trials per arm, a higher posterior mean, a one-sided z gate at α = 0.05 Bonferroni-corrected over challengers, and P(better) above the adjusted level | `mpm_policy`, `engine/modules/bandit.mjs` |
| Automatic exposure and settlement | a classified failure with a shown lesson opens a trial; the next action of the same tool closes it (success 1, failure 0, recurrence if the same failure repeats) | the post-execute hook, `engine/modules/auto-trials.mjs` |
| Frozen verifier | SHA-256 of expected files is fixed before a task starts; later tampering is detectable | `engine/modules/verifiers.mjs` |
| Test provenance | `mpm_trial action=mode provenance=test` marks automatic trials as test; they remain auditable and are excluded from policy statistics | `mpm_trial` |

The arms that exist today change one surface only: the length of the lesson injected after a failure. On the `edit-blocked` trigger the full form is 188 characters and the compact form is 82 characters. A controlled, pre-registered task batch (the L3-LIVE-002 protocol under `tools/live-tests/`; sixty edit tasks, thirty per arm, frozen SHA-256 checks) finished with every task successful in both arms. The Agresti–Caffo adjusted lower bound was −0.0715 against a non-inferiority margin of −0.10, and the compact arm used 56% fewer characters per lesson. The report status is `ready-non-inferior`.

Adoption is not automatic: the policy arms remain `["lesson-full", "lesson-compact"]` until an explicit step changes them. The limits are part of the claim: the batch is controlled editing, both arms sit at the ceiling, the same agent is worker and keeper of the verifier, and the test is not blind. It is evidence about this task family, not about natural failure streams. The design and its boundaries are in [docs/l3-external-loop.md](docs/l3-external-loop.md).

## The ledger runs both ways

The record is not only about the assistant. Some entries describe the other side and the movement between the two sides: what the user said and how it changed, what the agent has not verified, and where the agent disagreed with the user.

| Record | Content | Entry point |
| --- | --- | --- |
| Principal | the user's recorded way of thinking: original words, the occasion and what they constrain; stored only after explicit confirmation; a newer entry on the same object overrides an older one | `mpm_principal` |
| Unknowns | items marked as not verified: they surface before related work, never block it, and closing one requires evidence | `mpm_unknown` |
| Dissent | a grounded objection from the agent (stance, grounds, alternative, falsifier) with a user decision: accepted, overridden, compromised or withdrawn | `mpm_dissent` |
| Revision | old and new positions on both sides with the trigger; a principal override and an arm promotion are written here automatically | `mpm_revision` |
| Adoption | a deposit was actually used before a decision changed; the use and the counterfactual `withoutIt` are required, and only adoptions count for the loop rate | `mpm_adopt` |
| Re-entry | the past thought `t`, the moment `m`, the action `a`, the counterfactual `c`, and an exogenous outcome `o`; the outcome can only be closed by user, verifier, tool or recurrence - self-report is rejected | `mpm_reentry` |
| Promise | an `awakenWhen` condition that can be evaluated by machine (`after:`, `cites:`, `epsilon:`, `exists:`, `user:reply`); a wish that cannot be evaluated never wakes the system | patrol, `engine/modules/promise.mjs` |

None of these silently overrides the user. A principal entry produces a hint or an ask, not a deny. A belief that looks obsolete can be challenged, and the challenge is recorded rather than obeyed. The full description is in [docs/co-evolution.md](docs/co-evolution.md).

## What can be verified

Three checking layers are in place, each able to detect what the previous layer cannot. The judges are plain Node files with no network, database or service dependency. A GitHub Actions workflow (`.github/workflows/ci.yml`) is defined to run the bundle-contract checks and the full `node --test` suite on Node 20 and Node 22 for every push and pull request; whether that workflow has actually run is a separate fact from whether the file exists. Before counting CI as a guard, check the repository's Actions page or the workflow-runs API (`GET /repos/NBagent-dev/metaflywheel/actions/runs`): on 2027-01-01 that API reported no workflow runs for this repository, so the third layer below rests on running the suite in a clean local clone until a run is recorded.

| Layer | Checker | Trigger |
| --- | --- | --- |
| Documentation agrees with the filesystem | `test/audit-consistency.mjs` and the documentation judges | every `node --test` |
| The filesystem agrees with the repository | `tools/pre-commit` | every `git commit` |
| The repository agrees with a fresh checkout | `node --test` on a clean clone; `.github/workflows/ci.yml` defines the same check for Node 20 and Node 22 | locally at any time; every push once Actions runs are recorded |

CI is a claim with a receipt. Check the Actions tab or the workflow-runs API before treating it as a guard. If pushes do not produce runs, enable Actions for the repository and verify the account's email; the workflow also accepts a manual `workflow_dispatch`, so the first run can be started from the Actions tab without another commit. A workflow file in the repository is not evidence that a workflow ran.

The claim specific to this repository is also checkable without trusting the author. Commit messages name the problem they serve (for example `P618`); a converged problem has one or more deposits; each deposit is a file written by the engine at runtime, containing a timestamp, the problem it solved and any correction it received later.

Two records are public. [docs/evidence.md](docs/evidence.md) records the first complete re-entry event the live ledger has observed — one tool-closed event in one instance — and states what it does not show. [docs/ledger.sample.md](docs/ledger.sample.md) shows the generated index format for a small sample ledger.

The repository does not carry one person's ledger. A fresh clone starts with an empty ledger (created on first run under `.mpm/`), and [docs/ledger.sample.md](docs/ledger.sample.md) is the index generated from the small sample ledger at `examples/sample-ledger.json`. The generated index of the author's long-running instance is archived on the isolated [`ledger-evidence` branch](https://github.com/NBagent-dev/metaflywheel/tree/ledger-evidence); it is evidence of continuous use, not a prerequisite.

## Current position

The roadmap separates the objective into four faults. The order is fixed: continuous observation first, measurement second.

| Fault | Description | State |
| --- | --- | --- |
| ① Measurement | `delta`, `epsilon`, `S`, `A_k` without objective proxies | partial: `delta` and `epsilon` are self-reported; the proxy count changes and is read from the engine snapshot rather than restated here |
| ② Continuity | from running-on-call to running-continuously | crossed: patrol runs, with rhythm, throttle and quiet hours implemented |
| ③ Autonomy | given continuity, originating problems without a request | partial: a rule-driven endogenous agenda can fire a turn without a user message (L2), under guards for recent activity, throttle and quiet hours, with every firing logged and revocable; there is no preference-level wanting (L3) |
| ④ Multi-subject | long term | not started |

On item ③ the distinction matters. The engine does not wake only when asked: a patrol round or an event-time review can surface a stale record, an open debt or a crossing with an old deposit, and the engine may send itself a work instruction through the host. What is implemented is L2, an agenda derived from ledger state by rules. What is not implemented is L3, a level where the system wants something in its own right. No claim about that level is made.

The completion condition for ③ is stated operationally: on a day with no user messages, the ledger still grows, and the growth is not the routine patrol record. Rule-driven firings make that possible; the condition is not claimed as met here.

## Open gaps

Each item is read out of the ledger rather than listed as a wish.

| Gap | State |
| --- | --- |
| Retrieval ranking | lexical overlap remains the site; a three-factor weighting (relevance, recency, importance) was measured against the adoption record and did not improve ordering, so it stays outside |
| Bare IDs inside source comments | not linked yet |
| The paper is marked awaiting author sign-off | requires the author; the repository cannot do this itself |
| The installed Git hook | local and untracked by design; the template `tools/pre-commit` is tracked and copied into place once after cloning |
| A recorded end-to-end run | the example above is prose; the closest recorded run is the controlled L3-LIVE-002 task batch, not a natural failure stream |
| `heartbeat.mjs` is not wired into the host | the module exists and is exercised by its own runner and tests, but no host path reads it; the development notes list it as a known gap |
| Historical probes after the P616 move | five probes under `tools/probes/` still import sibling modules from the old directory and do not resolve where they now live; they are outside the host bundle and the test suite |

## Known issue: Gemini through a gateway returns 400

The error does not originate in this plugin. Three facts, reproducible in `test/tool-schema.test.mjs`:

| Approach | Result |
| --- | --- |
| What this plugin emits (`required: true` inside the property) | accepted by `defineTool`; the output is standard JSON Schema |
| Standard JSON Schema submitted directly | rejected: `unsupported JSON schema: parameters.type must be a value schema object` |
| A flat property dictionary | accepted, but `required` is silently dropped |

The `required: true` in the error appears inside a property, which `defineTool` never emits, so the payload that reached the gateway was not produced by this plugin. The apparent fix of switching to standard JSON Schema makes the plugin fail to load and should not be applied.

Workaround: use DeepSeek or another OpenAI-compatible model. If the plugin has run through Gemini in a given deployment, the host version and gateway type recorded in [issue #1](https://github.com/NBagent-dev/metaflywheel/issues/1) would move the diagnosis from an inference to a located fault.

## Language and data

The interface is available in Chinese and English, and the locale can be changed without restarting the host:

```bash
echo en > .mpm/locale          # or: MPM_LOCALE=en
```

Precedence, in order: explicit argument, environment variable, `.mpm/locale`, in-process override, default. An environment variable outranks the file because it represents an operator decision.

The data layer is a separate decision: the ledger is written in the language of its user and is never translated. It records what happened rather than presenting an interface, and translating it would destroy the artefact.

| Layer | Policy |
| --- | --- |
| Engine text: snapshot lines, tool descriptions, reports | localised through `t(key)` and `TOOL_EN` |
| Deposits, narrations, `myAction` | written once in the user's language, never translated |
| Judges | assert structure (keys, counts, booleans), never substrings of one language |

A missing translation falls back to the source language at runtime and turns CI red. An unknown locale falls back to the source language, not to English.

To add a documentation language, copy `README.md` to `README.<tag>.md`, translate it in full, add it to every language bar and keep the section count identical. A judge checks the section count, which is how a section added in only one language is detected. Automatic translation is deliberately not used: machine output looks complete while remaining unchecked, and unverified claims are not released.

## Contributing

The requirement for a change is not code style. It is whether the change leaves a record that can be checked. A change should answer three questions:

1. Which concrete problem does it solve? Not "improves the architecture", but "judge X misfires under condition Y".
2. How is the fix demonstrated? Either a new judge failed before the change and passes after it, or a meter's value improved.
3. Where could it be wrong? Verify that against the data before review does.

The following rules follow from that requirement, and each of them was violated in this repository first:

- a judge must be able to fail on the old code; a check that cannot fail is worse than no check
- negative controls are required: if silence also passes, a passing result demonstrates nothing
- a meter that only reports numbers does not belong in the test suite, because mixing them makes "all green" meaningless
- an assertion must not claim more than its fixture controls
- a cache key must cover every input that shapes the output; this has been a defect three times
- retirement is not deletion: an obsolete deposit leaves retrieval and remains reachable by ID
- when a summary is used, the components are printed alongside it, otherwise the summary hides what it summarises
- before measuring a new capability, the measuring instrument is validated first, otherwise "no change" and "never measured" are indistinguishable

Before submitting:

```bash
node --test                                  # must be all green
cp tools/pre-commit .git/hooks/pre-commit    # once; checks every commit after
```

Commit messages state why rather than what. When a change follows from a recorded decision, the ID is carried in the message: `fix: judge ⑦ misreads dates (P571)`.

Reading the paper is not a prerequisite. Understanding internal IDs is not required either: `P019-M14` is bookkeeping, and an ID never has to be read in order to understand what the project does. Agreement with the project's objective is not required; a change that makes the tests faster or the judges sharper is valuable regardless.

More detail, including privacy rules and where to start, is in [CONTRIBUTING.md](CONTRIBUTING.md); issue templates are in `.github/ISSUE_TEMPLATE/`.

## Reference

```
engine/            the engine (host plugin, no separate process)
  modules/         one module per file
test/              judges (run by node --test), meters and one-off scripts
docs/              paper (draft), implementation notes, L3 and co-evolution designs, sample ledger index
tools/             pre-commit gate, probes, controlled task-batch harness, meters
install/           mounting and deployment
view/              optional visualisation
```

| Kind of file in `test/` | Naming | Runs under `node --test` | Purpose |
| --- | --- | --- | --- |
| Judge | `*.test.mjs` | yes | fails when a requirement is not met |
| Meter | `audit-*.mjs` | no | prints numbers, asserts nothing |
| One-off script | `check-*`, `read-*`, `run-*` | no | retained because it was useful once |

The ledger index generator is `tools/gen-ledger-doc.mjs`, not a judge, so `node --test` never runs it. `docs/ledger.sample.md` is generated from `examples/sample-ledger.json` and must not be edited by hand; regenerate it with `node tools/gen-ledger-doc.mjs docs/ledger.sample.md examples/sample-ledger.json`. A personal index is never committed: by default the generator writes `.mpm/ledger.md` next to the ledger, inside the ignored `.mpm/` directory. The author's long-running index lives on the `ledger-evidence` branch.

Two complementary development notes live under `docs/`: [DEVELOPMENT.md](docs/DEVELOPMENT.md) answers how to change the plugin without breaking it; [development-path.md](docs/development-path.md) answers where the work goes, why, and which external mechanisms are let in.

Some judges are environment-aware. The ledger-dependent judges read a local ledger — `.mpm/flywheel.json` inside the repository, one level up, or at `MPM_LEDGER` — and when none exists they are reported as skipped with the reason, never as silent passes. Set `MPM_LEDGER=<workspace>/.mpm/flywheel.json` to have them check your own ledger. The source-to-runtime copy check and the `defineTool` contract check also skip themselves with a printed reason. Those skips are why "runs on a clean clone" holds rather than being assumed.

The paper, [docs/theory.md](docs/theory.md), is marked awaiting author sign-off. It is not published literature and should not be cited as external authority.

## Maintenance status

Maintained. The latest release is `v0.5.0` (2027-01-01). Public signals, open issues and how external use is measured are recorded in [docs/community.md](docs/community.md). Issue replies may be slow; the plan and non-goals are in [docs/development-path.md](docs/development-path.md).

## License

MIT
