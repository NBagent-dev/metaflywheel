# L3 External Loop: Everything Outside the Frozen Model

**English** · [简体中文](l3-external-loop.zh-CN.md)

This document is the design and the current implementation state of an outer reinforcement-learning loop that operates while model weights stay frozen. It defines the loop, lists the invariants enforced by judges, and states plainly what is not implemented. Nothing here is a claim about consciousness: the object of study is a system whose future behavior is changed by externally measured consequences.

## 1. What L3 means in this repository

Three levels were used in the design discussion, and they are a roadmap, not an achievement badge.

| Level | Content | Required parts |
|---|---|---|
| L1 | Smallest closed loop | paired trial ledger, explicit exogenous outcomes, a bounded arm list, hard promotion gates, persistence |
| L2 | Full outer loop | L1 plus automatic exposure and outcome hooks, live arm consumption, frozen verifier custody, automatic fallback |
| L3 | Everything outside the frozen model | L2 running continuously against an environment that cannot be edited by the agent being shaped, with independent verification and real consequences |

The repository is at the start of L3 in this narrow sense. The data structures and the selection arithmetic are written and judged. Since P609 one automatic segment of the loop runs without self-report: a failed action with a displayed lesson opens a trial, and the next action of the same tool settles it. What remains absent is a real challenger arm and any live code that reads arm order; the loop therefore collects single-arm data today and runs no randomized comparison. That gap is stated in sections 6 and 7 instead of being hidden behind the label.

The RL mapping used here:

| RL part | Where it lives | Status after this slice |
|---|---|---|
| Replay buffer | `flywheel.json` plus the new `trials` list | paired trials exist; old state records were unpaired |
| Policy | frozen model plus the context assembled by the host | arms are context variants, never weight updates |
| Reward | `outcome` with source `user` / `verifier` / `tool` / `recurrence` | exogenous sources only; self-report rejected |
| Updater | arm order in `policy`, rules and data files | promotion is gated and recorded; no live hook consumes arms yet |
| Exploration | deterministic `assignArm` (default 80/20) | tested; not wired to a live intervention point yet |

The constraint that shapes every decision below: the only trainable object is the context and the rules around the model. Any learning that happens must be visible as a change in a file, a record, or an order that can be audited and reverted.

## 2. Why self-reported valence is not a reward

The existing valence ledger maps `converge` to +2, `cite` to +1, and `incident` / `misframe` / `reject` to -1, with a 48-hour decay and a 200-event window. The ledger on 2026-12-27 contained 165 `converge`, 33 `cite` and 2 `incident` events in that window, and no negative event. `converge` is emitted from the model's own report (a `solve` registration plus a self-assessed delta and epsilon are enough), and `cite` is emitted when an answer contains a sediment id or a title overlap of at least 0.6. Those are internal signals about wording and self-assessment, not measurements of whether the work succeeded.

Adoption is also self-reported. The ledger has 11 adoptions across 503 sediments (2.2%), and the `withoutIt` counterfactual is checked only for being non-empty. A reward built from these signals would train the system to mention ids, report convergence, and claim adoption, which is the opposite of the intended direction.

Consequently every trial outcome in this design must name one of four exogenous sources:

- `tool`: a tool result, such as a failing edit or a failing shell command.
- `recurrence`: the same classified failure occurs again in a later action.
- `verifier`: a frozen acceptance check, with file hashes fixed before the trial.
- `user`: an explicit verdict from the user, which is the strongest and sparsest source.

`self`, `llm`, `model` and any other value are rejected by the normalizer, not merely discouraged.

## 3. The trial ledger

A trial is one choice paired with one outcome. The pure module `engine/modules/trials.mjs` defines the record and the invariants; `mpm_trial` is the write and read entry point.

```
{ id, at, kind, ctx, arm, episode, claim, metric,
  status: "open" | "closed", closedAt,
  outcome: { value: 0 | 1, source, at, note } }
```

Required fields on open are `kind`, `ctx` and `arm`. `claim` is the pre-registration: what was expected before the outcome was known. `episode` groups the trials that belong to one episode or tool. The invariants below are each covered by a negative control in `test/trials.test.mjs`:

1. Outcome source must be one of the four exogenous values. Unknown spellings, including `self`, are rejected.
2. Outcome value must be exactly 0 or 1. Strings, booleans, other integers and fractions are rejected.
3. A closed trial cannot be reopened, re-closed, or re-scored.
4. Merge is by id, and a closed copy always beats an open copy regardless of order. A restart cannot reopen a settled trial.
5. Open trials appear in the tally but never count as wins or losses.
6. The list is bounded at 600 entries; the oldest entries are dropped first.
7. Duplicate ids are rejected on open.

Persistence is wired in both directions: `state.mjs` merges `trials` on restore and writes it in `plain`, and the schema judge `test/persist-keys.test.mjs` lists it. The same change fixes `agendaWeights`, which was previously written by `mpm_weights set` but neither persisted nor restored, and adds `policy`, so a pre-registered arm list survives a restart.

## 4. Arms, assignment and promotion

An arm is a candidate practice that changes one knob. The pure module `engine/modules/bandit.mjs` holds the arithmetic; `mpm_policy` registers arms and reports or applies promotion.

- At most four arms. The first arm is the incumbent; the others are challengers. `validateArms` rejects empty lists, duplicates, more than four arms, and oversized ids.
- `assignArm(seed, arms, explorePct)` is deterministic by a hash of the event id. With the default exploration fraction of 0.2, about one event in five goes to a uniformly chosen challenger and the rest go to the incumbent. The same seed always yields the same arm.
- `posterior(wins, losses)` is Beta-Bernoulli with a uniform prior. `pickThompson(counts, arms, rng)` samples each arm and returns the winner; randomness is injectable so a verdict can be replayed. Both are implemented and tested, and neither is called by a live hook yet.
- `shouldPromote(champion, challenger)` has four hard gates: at least 15 settled trials per arm, a strictly higher posterior mean (with an optional margin), a one-sided pooled z of at least 1.2816, and an approximate posterior probability of at least 0.9 that the challenger is better. A failure is reported with the failed gate's name.
- `mpm_policy promote` requires a `ctx` and refuses unless all four gates pass, even when the challenger has a perfect record on a small sample. On success it swaps the challenger into position 0 and appends an entry to the policy history.

The constants are v0 values, not measured optima. The z gate is applied per challenger and no multiple-comparison correction has been implemented yet; with three challengers this is a known source of optimism and should be fixed before any large sweep. Promotion changes only the stored arm order. No prompt-assembly code reads that order in this slice, so a promotion cannot alter live behavior yet. The automatic trials added in P609 all carry the single arm `lesson-shown`.

## 5. Frozen acceptance verifiers

`engine/modules/verifiers.mjs` makes a scorer fixed before the trial and tamper-evident afterwards.

- `normalizeVerifier` requires an id and at least one file. Every file needs a path and a 64-hex SHA-256. Duplicate paths, missing ids and malformed hashes return null.
- Files are sorted by path for canonical form. `verifierDigest` hashes the canonical form of id, command and files, so file order does not matter but changing any of those does. Description and creation time are outside the frozen part.
- `checkFrozen(verifier, actualHashes)` returns every missing path and every mismatched file. It never returns a partial success.
- `sha256Hex` is checked against the standard SHA-256 vector for `abc` in the judge.

The limits are important. A hash freeze detects silent edits; it does not stop an agent that controls both the verifier and its expected hash. Meaningful independence requires the digest or the acceptance suite to be held outside the agent's write scope, for example in a commit made before the trial, a user-owned file, or a separate service. The module currently has no tool or store: hashes must be produced by an external script. This is deliberate; wiring is the next slice.

## 6. What the first slice changes

New modules: `trials.mjs`, `bandit.mjs`, `verifiers.mjs` (P608) and `auto-trials.mjs` (P609). New tools: `mpm_trial` with actions open, close and list; `mpm_policy` with actions show, set, promote and reset. New judges: `test/trials.test.mjs` (7), `test/bandit.test.mjs` (9), `test/verifiers.test.mjs` (4), `test/l3-tools.test.mjs` (5), which calls the real tool handlers against a fake ledger, and `test/auto-trials.test.mjs` (10), which covers the automatic chain and statically checks that the host still calls it inside a try block. The full suite grows from 375 to 410 judges.

Modified points: `state.mjs` restores and persists `trials`, `policy` and `agendaWeights`; `host.js` initializes the two new fields and calls `recordToolOutcome` in the `tools/post-execute` hook, persisting only when a trial opens or closes, inside its own fail-open try block; `tools.mjs` registers the two tools and their imports; `i18n.mjs` gains English descriptions for both tools and all 16 parameters; `test/persist-keys.test.mjs` registers the three persisted keys and comments on their guardians; `test/stability.test.mjs` registers both tools as query-default read entries.

The English i18n judge requires every tool name and every parameter name to have an English entry. Both tools default to a read-only action on empty arguments, so they are classified with the query entries in the stability judge. The trial tool rejects an outcome whose source is not exogenous, and the end-to-end judge exercises that rejection through the real handler.

## 7. The first experiment: failure, lesson, recurrence

The first experiment is deliberately small and tied to the most frequent immediate failure in this repository: a tool action fails, a trigger lesson is shown for that failure class, and the next action either succeeds or repeats the same class of failure.

- Contexts come from the existing failure classifier in `triggers.mjs`: `edit-blocked`, `pwsh-inline-fail`, `path-guess`, `id-guess`, and similar action names.
- The incumbent arm is a full trigger lesson. A challenger should differ in exactly one knob, for example a compact one-line lesson that is still shown. Hiding a safety lesson is not an acceptable challenger.
- The outcome is binary: the next action in the same context succeeds (1) or the classified failure recurs (0). The source is `tool` or `recurrence`.
- The arm list is registered with `mpm_policy set` before any data is collected, and the context string is fixed at the same time. A pre-registration written after the outcomes are known is not a pre-registration.
- Promotion requires 15 settled trials per arm and the other gates in section 4. Until then the incumbent stays in place.

Status: since P609 the recording half of this experiment runs automatically. In the `tools/post-execute` hook, `recordToolOutcome` opens an `auto-lesson` trial (arm `lesson-shown`, context equal to the failure class, episode equal to the tool name) when a classified failure was accompanied by a displayed trigger lesson. The next action of the same tool settles the newest open auto trial: success is value 1 with source `tool`; a failure is value 0 with source `tool`, or source `recurrence` when the same failure class recurs. Ledger tools are ignored, manual trials are never touched, a failure without a shown lesson or without a known class opens nothing, and the whole block is fail-open. The outcome is only as good as the failure classifier: a failure shape that `failureToAction` does not recognise can be counted as a success unless the result itself carries an error flag.

The comparison half is still absent. Every automatic trial has the same arm, no challenger is rendered, and no live code reads the arm order. The next slice is to render a challenger lesson variant for one knob behind a deterministic 80/20 assignment, with the incumbent unchanged by default.

## 8. Limits and next steps

1. Self-report is excluded from outcomes, but the classifier and the trial recorder are still written by the same agent. Independence has to come from custody: an external verifier, a user verdict, or a commit made before the trial. The same agent can otherwise learn to game the classifier. The automatic hook inherits this weakness: failure classification is inferred from tool text and can misjudge; ambiguous shapes should be excluded rather than guessed.
2. Sample sizes are small. A difference between a 10% and a 5% failure rate requires hundreds of settled trials per arm. The gates protect against noise at the cost of slow promotion, and they do not create information that the data does not contain.
3. The frozen model is a ceiling. This loop can make the context, the rules and the ordering better at using existing capabilities. It cannot produce a new capability, and it does not produce desire. The awareness panel item that would represent "something that happens without arrangement" remains without a field, and this design does not change that.
4. Non-stationarity is expected. Host updates, model swaps and ledger growth change the environment. A promoted arm can be wrong after such a change; the policy history exists so that a fallback is possible, but automatic re-evaluation is not implemented.
5. The paper has not recorded this layer. `docs/theory.md` and `docs/theory.zh-CN.md` read as 0 for the terms `outer loop` / `trial ledger` and `外循环` / `试次账本`. The paper-coverage judge carries this as a pending-author entry; the paper text is owned by its author and is not edited by code.

Next steps, in order: (1) a second lesson-rendering arm for one knob, with deterministic 80/20 assignment and the incumbent as default; (2) a verifier tool with pinned digests and an explicit user-verdict input; (3) live consumption of arm order in the trigger or preaction rendering path; (4) data collection until the gates can be evaluated, followed by promotion only through the gate; (5) a paper update authored by the same owner as the rest of the theory text. The first item of the earlier list (automatic exposure and outcome on the failure path) landed in P609. Each step needs a negative control that fails when the step is removed, because a loop that cannot fail visibly is indistinguishable from decoration.
