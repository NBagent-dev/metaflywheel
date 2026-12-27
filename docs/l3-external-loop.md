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

The repository is at the start of L3 in this narrow sense. The data structures and the selection arithmetic are written and judged. Since P609 one automatic segment of the loop runs without self-report: a failed action with a displayed lesson opens a trial, and the next action of the same tool settles it. Since P612 the record is consumed by a live intervention point: when a lesson is shown, a deterministic seed of failure class, tool and time assigns one of the registered lesson arms (80/20 exploration, the first registered arm is the incumbent), the lesson is rendered in that arm's form, and the automatic trial records the same arm. With no recognised lesson arm registered, the legacy `lesson-shown` arm and the full rendering are used unchanged, so the loop collects single-arm data until the two arms are pre-registered. Promotion can then change the arm order and therefore the form injected at the next failure of that class. The loop is still narrow: it controls one knob, and the outcome remains the next same-tool action.

The RL mapping used here:

| RL part | Where it lives | Status after this slice |
|---|---|---|
| Replay buffer | `flywheel.json` plus the new `trials` list | paired trials exist; old state records were unpaired |
| Policy | frozen model plus the context assembled by the host | arms are context variants, never weight updates |
| Reward | `outcome` with source `user` / `verifier` / `tool` / `recurrence` | exogenous sources only; self-report rejected |
| Updater | arm order in `policy`, rules and data files | promotion is gated, recorded, and consumed by the P612 trigger lesson renderer |
| Exploration | deterministic `assignArm` (default 80/20) | tested and wired into the trigger lesson renderer for registered lesson arms |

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
{ id, at, kind, ctx, arm, provenance: "natural" | "test", episode, claim, metric,
  status: "open" | "closed", closedAt,
  outcome: { value: 0 | 1, source, at, note } }
```

Required fields on open are `kind`, `ctx` and `arm`. `claim` is the pre-registration: what was expected before the outcome was known. `episode` groups the trials that belong to one episode or tool. `provenance` is `natural` by default (also for old records without the field) and may be `test`; any other value is rejected. Policy statistics exclude test-provenance trials by default (P614). The invariants below are each covered by a negative control in `test/trials.test.mjs`:

1. Outcome source must be one of the four exogenous values. Unknown spellings, including `self`, are rejected.
2. Outcome value must be exactly 0 or 1. Strings, booleans, other integers and fractions are rejected.
3. A closed trial cannot be reopened, re-closed, or re-scored.
4. Merge is by id, and a closed copy always beats an open copy regardless of order. A restart cannot reopen a settled trial.
5. Open trials appear in the tally but never count as wins or losses.
6. The list is bounded at 600 entries; the oldest entries are dropped first.
7. Duplicate ids are rejected on open.
8. `provenance` is `natural | test`; missing means natural, any other value is rejected; promotion counts exclude test provenance by default and `mpm_policy show` reports how many were excluded.

Persistence is wired in both directions: `state.mjs` merges `trials` on restore and writes it in `plain`, and the schema judge `test/persist-keys.test.mjs` lists it. The same change fixes `agendaWeights`, which was previously written by `mpm_weights set` but neither persisted nor restored, and adds `policy`, so a pre-registered arm list survives a restart. P614 also persists `trialProvenance`, the current automatic-trial provenance: `mpm_trial action=mode provenance=test` arms a live test window in which automatic trials are tagged test, and switching back to `natural` restores normal accounting. Test trials remain in the ledger for audit but never enter the policy counts.

## 4. Arms, assignment and promotion

An arm is a candidate practice that changes one knob. The pure module `engine/modules/bandit.mjs` holds the arithmetic; `mpm_policy` registers arms and reports or applies promotion.

- At most four arms. The first arm is the incumbent; the others are challengers. `validateArms` rejects empty lists, duplicates, more than four arms, and oversized ids.
- `assignArm(seed, arms, explorePct)` is deterministic by a hash of the event id. With the default exploration fraction of 0.2, about one event in five goes to a uniformly chosen challenger and the rest go to the incumbent. The same seed always yields the same arm.
- `posterior(wins, losses)` is Beta-Bernoulli with a uniform prior. `pickThompson(counts, arms, rng)` samples each arm and returns the winner; randomness is injectable so a verdict can be replayed. `posterior` is used by `mpm_policy show`; `pickThompson` is implemented and tested but remains offline.
- `shouldPromote(champion, challenger)` has four hard gates: at least 15 settled trials per arm, a strictly higher posterior mean (with an optional margin), a one-sided pooled z of at least `normalInv(1 - alpha/m)`, and an approximate posterior probability of at least `1 - alpha/m` that the challenger is better. Since P614 the significance level is explicit: `alpha = 0.05` by default, divided by the number of challengers `m` tested as a family (Bonferroni; `comparisons = arms.length - 1` in `mpm_policy`). A failure is reported with the failed gate's name and the corrected thresholds.
- `mpm_policy promote` requires a `ctx` and refuses unless all four gates pass, even when the challenger has a perfect record on a small sample. On success it swaps the challenger into position 0 and appends an entry to the policy history.

The constants are v0 values, not measured optima. Since P614 the family-wise error of the z gate is controlled by Bonferroni over the challengers; `mpm_policy show` and `promote` use the same m and print alpha, the corrected alpha and the resulting thresholds. The sample gate of 15 per arm is a floor, not a promise of power: with 80/20 assignment the challenger arm collects about one fifth of failures, and reaching 15 settled challenger trials needs roughly 75 settled failures overall. `test/scale-sim.test.mjs` freezes the offline calibration behind these statements. Promotion changes the stored arm order, and since P612 the trigger lesson renderer reads that order: the first recognised arm is the incumbent and a promoted challenger becomes the default form at the next classified failure with a shown lesson. Automatic trials record the arm actually rendered (`lesson-shown` when no lesson arm is registered, `lesson-full` or `lesson-compact` otherwise) and its provenance (`natural` unless the host is in test mode).

## 5. Frozen acceptance verifiers

`engine/modules/verifiers.mjs` makes a scorer fixed before the trial and tamper-evident afterwards.

- `normalizeVerifier` requires an id and at least one file. Every file needs a path and a 64-hex SHA-256. Duplicate paths, missing ids and malformed hashes return null.
- Files are sorted by path for canonical form. `verifierDigest` hashes the canonical form of id, command and files, so file order does not matter but changing any of those does. Description and creation time are outside the frozen part.
- `checkFrozen(verifier, actualHashes)` returns every missing path and every mismatched file. It never returns a partial success.
- `sha256Hex` is checked against the standard SHA-256 vector for `abc` in the judge.

The limits are important. A hash freeze detects silent edits; it does not stop an agent that controls both the verifier and its expected hash. Meaningful independence requires the digest or the acceptance suite to be held outside the agent's write scope, for example in a commit made before the trial, a user-owned file, or a separate service. The module currently has no tool or store: hashes must be produced by an external script. This is deliberate; wiring is the next slice.

## 6. What the first slice changes

New modules: `trials.mjs`, `bandit.mjs`, `verifiers.mjs` (P608) and `auto-trials.mjs` (P609). New tools: `mpm_trial` with actions open, close, list and mode; `mpm_policy` with actions show, set, promote and reset. New judges: `test/trials.test.mjs` (8), `test/bandit.test.mjs` (10), `test/verifiers.test.mjs` (4), `test/l3-tools.test.mjs` (6), which calls the real tool handlers against a fake ledger, `test/auto-trials.test.mjs` (11), which covers the automatic chain and statically checks that the host still calls it inside a try block, `test/lesson-arms.test.mjs` (9, P612), which covers the legacy fallback, lesson arm filtering and order, deterministic 80/20 assignment, both renderings, actual-arm trial recording, host wiring and a pure closed loop, 4 negative controls added to `test/failure-map.test.mjs` (P613) so a successful command printing source that contains an error phrase no longer opens a trial, and `test/scale-sim.test.mjs` (5, P614), a deterministic offline simulation of 100,000 arm assignments and 100,000 replicates per gate scenario for null false-promotion rate, Bonferroni control and power. The full suite is 451 judges after this slice.

Modified points: `state.mjs` restores and persists `trials`, `policy`, `trialProvenance` and `agendaWeights`; `host.js` initializes the two new fields and calls `recordToolOutcome` in the `tools/post-execute` hook, passing the current provenance (natural unless in test mode), persisting only when a trial opens or closes, inside its own fail-open try block; `tools.mjs` registers the two tools and their imports; `i18n.mjs` gains English descriptions for both tools and all 17 parameters; `test/persist-keys.test.mjs` registers the persisted keys and comments on their guardians; `test/stability.test.mjs` registers both tools as query-default read entries. P612 adds `chooseLessonArm` and the arm parameter of `renderTrigger` in `triggers.mjs`, lets `recordToolOutcome` in `auto-trials.mjs` accept the rendered arm, and makes `host.js` assign the arm from the seed `failure class|tool|time` and pass the same arm to both the trial and the renderer, with arm selection itself fail-open. P613 tightens `failureToAction` in `triggers.mjs`: edit-blocked is accepted only for edit tools and only from the first five lines, id-guess only for `mpm_*` ledger tools and only from the first five lines, path-guess only for file tools and only from the first five lines, and pwsh-inline-fail only from the last three lines. P614 adds `provenance` to trial records, excludes test trials from policy counts, adds `normalInv` plus explicit alpha/Bonferroni to `shouldPromote` and `mpm_policy`, and adds the offline scale simulation judge.

The English i18n judge requires every tool name and every parameter name to have an English entry. Both tools default to a read-only action on empty arguments, so they are classified with the query entries in the stability judge. The trial tool rejects an outcome whose source is not exogenous, and the end-to-end judge exercises that rejection through the real handler.

## 7. The first experiment: failure, lesson, recurrence

The first experiment is deliberately small and tied to the most frequent immediate failure in this repository: a tool action fails, a trigger lesson is shown for that failure class, and the next action either succeeds or repeats the same class of failure.

- Contexts come from the existing failure classifier in `triggers.mjs`: `edit-blocked`, `pwsh-inline-fail`, `path-guess`, `id-guess`, and similar action names.
- The incumbent arm is a full trigger lesson. A challenger should differ in exactly one knob, for example a compact one-line lesson that is still shown. Hiding a safety lesson is not an acceptable challenger.
- The outcome is binary: the next action in the same context succeeds (1) or the classified failure recurs (0). The source is `tool` or `recurrence`.
- The arm list is registered with `mpm_policy set` before any data is collected, and the context string is fixed at the same time. A pre-registration written after the outcomes are known is not a pre-registration.
- Promotion requires 15 settled trials per arm and the other gates in section 4. Until then the incumbent stays in place.

Status: since P609 the recording half of this experiment runs automatically. In the `tools/post-execute` hook, `recordToolOutcome` opens an `auto-lesson` trial (context equal to the failure class, episode equal to the tool name, arm equal to the arm actually rendered, or `lesson-shown` when no lesson arm is registered) when a classified failure was accompanied by a displayed trigger lesson. The next action of the same tool settles the newest open auto trial: success is value 1 with source `tool`; a failure is value 0 with source `tool`, or source `recurrence` when the same failure class recurs. Ledger tools are ignored, manual trials are never touched, a failure without a shown lesson or without a known class opens nothing, and the whole block is fail-open. Since P612 the hook first assigns a lesson arm from the seed `failure class|tool|time` and renders the lesson in that arm, then records the same arm in the trial. Since P614 each automatic trial also records `provenance` (natural unless `mpm_trial action=mode provenance=test` is active); test-provenance trials are excluded from policy counts, so a test window cannot contaminate promotion statistics. The outcome is only as good as the failure classifier: a failure shape that `failureToAction` does not recognise can be counted as a success unless the result itself carries an error flag. P613 narrows the classifier after a live false positive in which a successful command printing source code opened trials: error phrases are now tool-gated and read only from the head, the shell exit-code marker only from the tail, and the new negative controls show that printing an error phrase from a successful command opens no trial.

The comparison half is now live for one knob. Once the two lesson arms are registered in `policy.arms`, `chooseLessonArm` filters that list to the recognised lesson arms (`lesson-full`, `lesson-compact`), treats the first as the incumbent and assigns by the deterministic seed; `renderTrigger` renders the compact arm as one line per trigger, keeping the lesson text and the sediment id and omitting only the evidence line. The automatic trial records the same arm. The limits remain explicit: unrecognised arm ids are ignored and fall back to the full rendering; the only outcome is still whether the next same-tool action succeeds; the incumbent/challenger order is global across failure contexts even though promotion is evaluated per `ctx`; exploration is a fixed 20%; and no user verdict or externally held verifier has been wired into this loop.

## 8. Limits and next steps

1. Self-report is excluded from outcomes, but the classifier and the trial recorder are still written by the same agent. Independence has to come from custody: an external verifier, a user verdict, or a commit made before the trial. The same agent can otherwise learn to game the classifier. The automatic hook inherits this weakness: failure classification is inferred from tool text and can misjudge; ambiguous shapes should be excluded rather than guessed. P613 removed one measured false-positive class (a successful command printing source), but a classifier reading tool output can still be fooled by other output shapes.
2. Sample sizes are small. A difference between a 10% and a 5% failure rate requires hundreds of settled trials per arm. The gates protect against noise at the cost of slow promotion, and they do not create information that the data does not contain.
3. The frozen model is a ceiling. This loop can make the context, the rules and the ordering better at using existing capabilities. It cannot produce a new capability, and it does not produce desire. The awareness panel item that would represent "something that happens without arrangement" remains without a field, and this design does not change that.
4. Non-stationarity is expected. Host updates, model swaps and ledger growth change the environment. A promoted arm can be wrong after such a change; the policy history exists so that a fallback is possible, but automatic re-evaluation is not implemented.
5. The paper has not recorded this layer. `docs/theory.md` and `docs/theory.zh-CN.md` read as 0 for the terms `outer loop` / `trial ledger` and `外循环` / `试次账本`. The paper-coverage judge carries this as a pending-author entry; the paper text is owned by its author and is not edited by code.

Next steps, in order: (1) run a pre-registered live effect test in an isolated test-provenance window (or a sandbox ledger): use tasks whose outcome is plausibly sensitive to the lesson form, keep the current alpha with Bonferroni, and promote only through the gates; (2) a verifier tool with pinned digests and an explicit user-verdict input; (3) automatic re-evaluation and fallback after host, model or ledger changes; (4) a paper update authored by the same owner as the rest of the theory text. The P612 slice landed the earlier items: automatic exposure and outcome on the failure path (P609), and a second lesson-rendering arm with deterministic 80/20 assignment consumed at the live trigger renderer (P612). P614 landed the prerequisites: offline scale calibration (`test/scale-sim.test.mjs`), explicit alpha with Bonferroni control, and trial provenance isolation. Each step needs a negative control that fails when the step is removed, because a loop that cannot fail visibly is indistinguishable from decoration.
