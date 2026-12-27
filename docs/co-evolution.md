# Co-Evolution: Development Plan for the Dissent and Revision Ledgers

**English** · [简体中文](co-evolution.zh-CN.md)

This is the development plan for the first concrete slice of the direction confirmed on 2026-12-27: a partner that remembers the user, is changed by the user, constrains the user, and is constrained in return. The slice adds two ledgers, their persistence, tool surface, snapshot visibility and judges. It does not create wanting, inner experience or consciousness, and it does not settle whether those exist.

## 1. Scope and non-goals

The confirmed direction has three gaps: the system cannot act back on the user; co-evolution must be bidirectional and recorded; and the engineering layer must not be reported as evidence for the open consciousness question (P512).

This slice covers a minimum auditable structure for the first two gaps:

- a dissent ledger: a reasoned position the individual raises toward the user, with grounds, an alternative, and a condition under which the position would change;
- a revision ledger: old-to-new positions on both sides, with the trigger and the party who confirmed the change.

Non-goals for this slice:

- automatic semantic judgement of a user's free text. The host cannot delegate a contradiction verdict to a model and call it a measurement; conflict detection remains a model decision, recorded when the model takes a stance;
- a refusal engine that overrides the user. The user keeps the final veto, and an override is a recorded outcome, not a hidden failure;
- any claim that these ledgers demonstrate wanting, experience or consciousness.

## 2. Current code audit

The existing surfaces are one-directional or scattered:

- `hits` records what the user's recorded positions surfaced before an action and how the agent disposed of the hit. It constrains the agent; it is not a position the agent raises toward the user.
- `principal` records the user's words and lets a newer entry supersede an older one (`supersededBy`), but a revision has no separate trigger or confirmation record, and the history is not counted as a two-sided ledger.
- `adopts`, `trials` and `policy` record changes on the agent side (what was adopted, what outcome a trial produced, which arm was promoted). They are not expressed as positions toward the user.
- `selfsnap` shows principal, hits, adoptions and agenda, so visibility has a place to extend; it had no line for open disagreement or for revisions.

The missing structure was therefore both a record and a visibility gap: there was no way for the agent to state an objection, its grounds, and what would change the position, and no shared view of who changed a position and why.

## 3. Dissent ledger

`engine/modules/dissent.mjs` defines an immutable record with required fields:

- `topic`: the point in dispute;
- `stance`: the position taken by the individual;
- `grounds`: sediment IDs, principal entries, evidence;
- `alternative`: a different course, not only a refusal;
- `falsifier`: what would change the position (the correctness valve);
- on closure, `outcome` in `accepted | overridden | compromised | withdrawn` and a required `resolution` (the user's answer or the new evidence).

Invariants enforced by judges: all five opening fields required; empty strings rejected; a closed dissent cannot be reopened or re-scored; `overridden` is a legal and recorded outcome because the user holds the final veto; merge is by id with closed beating open; the list is bounded at 200; an empty list renders as an empty string and never invents a stance.

The tool surface is `mpm_dissent` with `open`, `resolve` and `list`. The system-prompt methodology instructs the model to record and voice a dissent before complying when an instruction conflicts with a confirmed stance or evidence. The engine does not auto-generate a dissent: that would manufacture disagreement and destroy the value of the record. The cost of this choice is stated below: a model that silently obeys can still ignore the tool.

## 4. Bidirectional revision ledger

`engine/modules/revisions.mjs` defines an append-only record:

```
{ id, at, side: "user" | "agent", key, from, to, trigger, confirmedBy }
```

`side` is whose position changed; `key` names the object; `from` and `to` are the old and new positions; `trigger` is what caused the change, self-reported by the side that changed; `confirmedBy` defaults to `side`. `from` equal to `to` is rejected as noise.

Two automatic sources exist in this slice:

- `mpm_principal`: when a same-key entry supersedes an older entry, a user-side revision is recorded with the old and new text and `trigger` taken from the entry's occasion note. Identical text does not create a revision.
- `mpm_policy promote`: a successful promotion records an agent-side revision keyed `policy:<ctx>`, with the replaced arm as `from` and the promoted arm as `to`.

All other changes must be added with `mpm_revision add`; the absence of a record is not evidence that no change occurred. Revisions before P611 are not backfilled. This ledger is not a persuasion score: it does not infer causation and does not rank sides.

## 5. Visibility and wiring

State persistence writes `dissents` and `revisions` and restores them by merge; the judges in `test/persist-keys.test.mjs` list both keys. `selfsnap` imports `dissentLine` and `revisionLine` and appends them only when records exist, so existing golden snapshots do not change. `i18n` carries both Chinese and English keys for the two lines. `host.js` adds `mpm_dissent` and `mpm_revision` to the methodology text and initializes the two state fields. The tools are registered through the same `mkTool` path as every other tool.

The deliberate limitation is that the host layer does not read the semantic content of a user message to decide whether it contradicts a recorded position. That decision stays with the model, through the tool and the prompt instruction. A future slice can add a pre-execute prompt or a user-verdict channel, but it must distinguish a reminder from a judgement.

## 6. Acceptance criteria and negative controls

- `test/dissent.test.mjs`: eight judges, including missing-field control, immutability of closed outcomes, `overridden` acceptance, closed-over-open merge, bounded lists, and empty-line control.
- `test/revisions.test.mjs`: four judges, including required fields, invalid side, `from === to` rejection, merge and bound, bilingual empty-line control.
- `test/coevolution-tools.test.mjs`: four end-to-end judges through `makeTools`, including principal-overwrite auto revision, same-text non-revision, and static checks that the snapshot and prompt carry the new lines.
- Existing judges must stay green: the full suite stays the release gate. The new files add 16 judges; the full suite is 429 judges on the release commit (413 before this slice).
- The runtime copy must match the source, and the new tools only appear after the host restarts: HMR did not wake a pending host plugin in the P610 investigation.

## 7. Roadmap and red lines

Next slices, in order:

1. Use the ledgers in real dialogue and count only real records: open and resolved dissents, accepted or overridden outcomes, user and agent revisions. Zero dissents over a long period is a finding about this implementation, not a success.
2. Add a user-verdict channel that can close a dissent with an explicit user outcome, and a pre-execute reminder for open dissents; keep the reminder separate from a semantic verdict.
3. Link the two ledgers to the L3 trial loop: a user's disagreement should be able to become an external outcome, never a self-assigned score.
4. Run the separation tests: ledger off versus on, and the same ledger under a different model. These are tests of causal history, not of consciousness.
5. Keep A6 ("something that happens without arrangement") without a field until a new criterion exists. The absence is a fact, not a defect to paper over.

Red lines:

- No metric in these ledgers is evidence of consciousness, wanting or experience.
- The user's override is recorded, never hidden; no auto-deletion of dissent or revision records.
- No optimization target is "the user changed their mind". Trigger text is self-reported by the side that changed.
- No manufactured dissent. An empty ledger is honest; a generated objection is noise.
- A frozen model remains the ceiling. A better loop shapes context, rules and choices; it does not produce a subject.
