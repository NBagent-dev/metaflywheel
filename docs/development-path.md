# Development path · MetaFlywheel

**English** · [简体中文](development-path.zh-CN.md)

> This document answers one question: **where the work goes next, why that way, and what is let in.**
> How to change the plugin without breaking it is in [DEVELOPMENT.md](DEVELOPMENT.md); why the plugin exists is in [theory.md](theory.md); IDs and provenance are in [ledger.sample.md](ledger.sample.md) (a sample index) and, for the author's instance, on the `ledger-evidence` branch.

**Position**: a bridge between the user and the assistant. Tokens and data are the sediment of thought; connection lets past sediment take part in present thought and change the future.

---

## 1. The single axis

The plugin serves one thing: **a past thought comes back at the second it should take effect, and makes this action different.**

The testable unit is the **re-entry event**:

| Letter | Meaning | Where it is recorded now |
| --- | --- | --- |
| `t` | which old thought (deposit / principal quote / lesson / dissent / revision) | `adopts.sedimentId`, `principal`, `hits` |
| `m` | which moment | `adopts.at`, `hits.at`, `trials.openedAt` |
| `a` | which action it entered | `adopts.forWhat`, tool call, `trials.ctx` |
| `c` | counterfactual: would this have been different without it | `adopts.withoutIt` (required) |
| `o` | external outcome | `trials.outcome` (`source: tool`) |

The criterion is `c`: **if the sentence "without it this would have been different" cannot be written, it has not taken effect.** Citations, links, hits and dispositions are clues, not effects.

Stock at P640 (it changes; the command to read it is below): `adopts` 19, all 19 with `withoutIt`; `hits` 114, all disposed; `trials` 12, all closed and all with source `tool` (11 succeeded, 1 failed); `revisions` 4; adoption loop rate 3.6% (19/522). **These numbers only show that records exist, not that any action changed.** Evidence tiers:

1. external outcomes in `trials` (the tool decides) — hardest;
2. `adopts.withoutIt` counterfactuals (self-reported) — half hard;
3. disposition text in `hits` (self-reported) — soft.

Read the current values (read-only, does not change the ledger):

```bash
node -e "const s=require(process.env.MPM_LEDGER||'.mpm/flywheel.json');const a=s.adopts||[];const t=s.trials||[];console.log({adopts:a.length,withWithoutIt:a.filter(x=>x.withoutIt&&String(x.withoutIt).trim()).length,trials:t.length,closed:t.filter(x=>x.status==='closed').length,deposits:(s.sediments||[]).length})"
```

## 2. Non-goals

Deliberately not done; the reason is in the right column:

| Not done | Reason |
| --- | --- |
| making "recall" stronger (a larger store, more edges, stronger retrieval) | that is the community's home ground (P639-M521); on that axis this plugin is bound to be the weaker copy |
| treating deposit count, citation edges or the loop rate as goals | they are symptoms, not effects; they can rise while no action changes |
| using long-history question answering benchmarks as the yardstick | LongMemEval and the like measure answer accuracy; the yardstick here is the `withoutIt` re-entry event |
| fine-tuning a model | individuality is carried by the device, not by weights |
| claiming or measuring consciousness | undecidable in principle (P512) |
| one-way user-profile memory | the bridge has two ends: the user can bind the assistant, and the assistant can object with grounds (`dissent`, `revision`) |
| refusing every external idea for the sake of originality | every system borrows (bigram, timestamps, CAS). What differs is who sets the purpose |

## 3. Admission of external mechanisms

There is one gate before anything enters:

> **Which action, at which moment, because of which old thought, would be different with it? If that sentence cannot be written, it does not enter.**

This gate is not "against borrowing"; it is "only a system with an axis may borrow". P640 re-judged the five "borrowable" items from P639:

| Item | Verdict | Reason |
| --- | --- | --- |
| JIT retrieval + slimmer snapshot | **accepted** | turns the always-on wallpaper into arrival on demand, serving re-entry rather than the attention budget itself |
| bi-temporality (validity windows) | **minimal core only** | lessons state applicability and expiry conditions, old ones closed not deleted; the graph and service form are not taken |
| memory evolution / dynamic linking | **not yet** | serves retrieval richness; no proof that any action changes |
| background consolidation (sleep-time agent) | **not the form** | the patrol looks for cases "corrected but never re-entered"; that is this project's own agenda |
| the five LongMemEval abilities | **not the yardstick** | it measures answering; this project measures a change of course |

## 4. Gaps on the six stages

From P635-M519. The bottleneck is not stock but the **S→C evidence chain**: nowhere is `t / m / a / c / o` recorded as one line.

| Stage | What this stage thinks about | Present | Missing |
| --- | --- | --- | --- |
| G generate | a present action or new evidence disagreeing with an old judgement | `mpm_generate`, `mpm_evoke`, failure triggers, version conflict | automatic generation of "old judgement disagrees with this action" |
| F frame | hidden premises into five elements; does the old judgement still hold | `mpm_frame` delta, re-entry, delta distortion guard | cross-problem comparison: applicability of an old deposit against the new condition |
| S solve | bring the old thought back at the action moment and use it | pre-execute principal/unknowns/preaction; post-execute lessons; automatic trials; retrieval; `mpm_adopt` | an observable re-entry event; triggers mostly failures; retrieval mostly literal |
| C converge | when to stop thinking: evidence is enough | epsilon/delta double criterion, evidence gate, mis-framing guard | a meta-level stopping criterion; `withoutIt` not yet routine acceptance |
| D deposit | leave a rewritten judgement, not another self-reflection | deposits, supersede/refuted, revision, dissent | deposits carry no applicability boundary or expiry condition; rewrite history scattered |
| E evoke | friction between an old judgement and a drifted reality yields a new problem | `mpm_evoke` | manual; staleness by time, not by evidence drift |

## 5. Next step: the offline re-entry audit (pre-registered)

**Until it is known whether re-entry exists, the engine is not changed, no field is added, no part is borrowed.** The first step rebuilds re-entry events from the existing ledger offline, as a read-only audit.

**Recorded run (2027-01-01)**: the read-only audit over the existing ledger found `adopts` 19 with `t/m/a/c` filled but `o` empty; `trials` 13 with an exogenous `o` but no `t` and no `c`; `hits` 118 with `t/m/a` but no `c/o`. No legacy record had all of `t/m/a/c/o`; this falls into the third row of the table above. The branch has been implemented as `mpm_reentry` (P642): `mpm_adopt` automatically opens one re-entry event, `o` can only be closed by an exogenous source, and `audit` rebuilds the legacy gaps read-only.

- Sources: `adopts` (`forWhat` / `withoutIt` / `at`), `hits` (hit and `myAction`), `trials` (`ctx` / `arm` / `outcome`), `revisions`, S/D entries in `problems[].history`, and the post-execute lesson to next-action records.
- Each candidate is filled as `t / m / a / c / o`; `t` must point to a specific deposit or principal entry, `a` to a specific action, `c` must say what would have happened without it, and `o` takes an external outcome where available.
- Output: a read-only report (counts plus complete cases).

Branch criteria:

| Audit result | Conclusion | Next |
| --- | --- | --- |
| enough complete counterfactuals (e.g. ≥10 with `t/m/a/c/o` filled) | only visibility is missing | build the read-only re-entry audit report; no schema change, no write path change |
| near zero | the bottleneck is real: past thoughts rarely return | only then consider narrow action-time retrieval or recording re-entry events; one knob at a time; write the judge that goes red first; new persistent fields follow the P057-M35 two-sided contract |
| self-report only, no external outcome | evidence is too weak | connect external settlement first (tool results / frozen acceptance), not another layer of self-report |

Falsifier: if the old ledger contains no evidence of "without it this would have been different", then "connection lets past sediment change the future" is still a held proposition, not a measured fact.

## 6. Development rules

Any new feature (wherever it comes from) answers two questions before work starts:

1. Which action, at which moment, because of which old thought, becomes different?
2. Which line of the judge goes red on the old code?

Everything else follows the invariants and flow in [DEVELOPMENT.md](DEVELOPMENT.md):

- Any new top-level state field: modify and verify the `persist()` whitelist and the `restore()` backfill as a pair (P057-M35).
- Ledger writes carry the version guard (P625); a conflict is refused, not merged; `persist()` calls `ensureLoaded()` first.
- The judge trio: positive control, negative control, and red on the old code.
- Hooks fail open; a gate does not "let things through quietly".
- After a change: `node --test` → sync the runtime copy → restart the host → verify → commit → push both remotes (origin + gitee) and confirm the refs agree.
- After each deposit, regenerate the index next to the ledger: `node tools/gen-ledger-doc.mjs` writes `.mpm/ledger.md` inside the ignored `.mpm/` directory, so a personal index is not committed. Regenerate the committed sample only when the sample ledger or the generator changes: `node tools/gen-ledger-doc.mjs docs/ledger.sample.md examples/sample-ledger.json`.

## 7. Measures and defences against self-deception

| Question | Answer |
| --- | --- |
| What is the primary yardstick | the number and quality of complete re-entry events (with `c` filled and `o` external) |
| Which are symptom measures | deposit count, citation edges, loop rate, hit count — they can rise while no action changes |
| Does a link count as adoption | no. `links` is added after the fact; only `mpm_adopt` (with its required `withoutIt`) counts toward the loop rate |
| Does a self-report count as an outcome | no. `trials.close` accepts only external sources: `user | verifier | tool | recurrence` |
| How is the zero-citation review kept off the main line | it is patrol and maintenance; development is led by the re-entry audit and its branches |
| How is a patchwork prevented | the one gate in section 3; everything new has to pass it |

## 8. Open questions

- Is the phenomenon rare, or only unrecorded? — answered by the audit in section 5.
- Do the self-reported counterfactuals in `adopts.withoutIt` hold up? — an external review or independent source is needed.
- How should applicability boundary and expiry condition of a deposit enter the data without a "moving house" migration? — to be decided after the audit.
- Does the length of the self-snapshot crowd out current thinking? — partly measured (P660): on 2027-01-02 the in-flight line held 25 entries and 1585 characters; parked non-open problems now collapse to a count, leaving 16 entries and 901 characters. The narration list and the wish line are not measured.
- What follows from the first delta calibration readout (whether to change ×0.85), `status` not written back to markdown front matter, literal retrieval, and so on: see the known debts in DEVELOPMENT.

## 9. Relation to other documents

| Document | Question it answers |
| --- | --- |
| [theory.md](theory.md) | why the plugin should exist |
| [architecture.md](architecture.md) | how structure constrains behaviour |
| [DEVELOPMENT.md](DEVELOPMENT.md) | how to change it without breaking it |
| [engine-structure.md](engine-structure.md) | a measured snapshot of engine modules |
| [l3-external-loop.md](l3-external-loop.md) | how external outcomes enter policy |
| [co-evolution.md](co-evolution.md) | how user and assistant constrain and revise each other |
| [ledger.sample.md](ledger.sample.md) | what a generated ledger index looks like (sample) |

**Provenance**: P635-M519 (six stages and the bottleneck), P638 (audit first), P639-M521 (community comparison), P640-M522 (path and admission), P641 (this document).
