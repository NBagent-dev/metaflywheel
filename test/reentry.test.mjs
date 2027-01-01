// P642 · judges for re-entry events (t / m / a / c / o), module and tool level.
//
// What must hold:
//   · open requires t, a and c; a valid open has status=open and m = at
//   · close accepts only exogenous sources and binary values; closed is immutable
//   · merge keeps the closed copy over the open copy, dedupes by id and stays bounded
//   · audit reconstructs legacy fields, does NOT count a hit disposition as a counterfactual,
//     and reports zero complete t/m/a/c/o before any native closed event exists
//   · mpm_adopt auto-opens one re-entry (ref = adopt id); mpm_reentry closes it only with
//     an exogenous source and reports the audit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  openReentry, closeReentry, normalizeReentry, mergeReentries, tallyReentries, auditReentry, REENTRY_MAX
} from '../engine/modules/reentry.mjs';
import { makeTools } from '../engine/modules/tools.mjs';

const VALID = { t: 'P1-M1', a: 'edit state.mjs', c: 'would overwrite the ledger with a stale version' };

function tool(tools, name) {
  const t = tools.find(function (x) { return x && x.name === name; });
  assert.ok(t, 'tool not registered: ' + name);
  return t;
}

test('① open: t/a/c are all required; a valid event is open and gets m = at', () => {
  for (const bad of [{}, { t: 'P1-M1' }, { t: 'P1-M1', a: 'x' }, { t: 'P1-M1', c: 'x' }, { a: 'x', c: 'x' }, { t: '  ', a: 'x', c: 'y' }]) {
    const r = openReentry([], bad);
    assert.equal(r.entry, null, 'missing field was accepted: ' + JSON.stringify(bad));
    assert.ok(r.reason.length > 0);
  }
  const r = openReentry([], Object.assign({ at: 1000 }, VALID));
  assert.ok(r.entry);
  assert.equal(r.entry.status, 'open');
  assert.equal(r.entry.at, 1000);
  assert.equal(r.entry.m, undefined);
  assert.equal(r.entry.outcome, null);
  assert.equal(r.entry.ref, '');
  assert.match(r.entry.id, /^R/);
  const dup = openReentry(r.list, Object.assign({ id: r.entry.id, at: 1001 }, VALID));
  assert.equal(dup.entry, null, 'duplicate id was accepted');
});

test('② close: self-report and non-binary values are rejected; closed never reopens or changes', () => {
  const o = openReentry([], Object.assign({ id: 'R1', at: 1000 }, VALID));
  assert.ok(o.entry);
  for (const bad of [
    { source: 'self', value: 1 },
    { source: 'model', value: 1 },
    { source: 'tool', value: 2 },
    { source: 'tool', value: null },
    { value: 1 }
  ]) {
    const r = closeReentry(o.list, 'R1', bad);
    assert.equal(r.entry, null, 'bad outcome was accepted: ' + JSON.stringify(bad));
  }
  let r = closeReentry(o.list, 'R1', { source: 'tool', value: 1, note: 'rerun passed', at: 2000 });
  assert.ok(r.entry);
  assert.equal(r.entry.status, 'closed');
  assert.equal(r.entry.outcome.value, 1);
  assert.equal(r.entry.outcome.source, 'tool');
  assert.equal(r.entry.closedAt, 2000);
  const again = closeReentry(r.list, 'R1', { source: 'user', value: 0, at: 3000 });
  assert.equal(again.entry, null, 'a closed event was re-scored');
  assert.equal(again.list[0].outcome.value, 1, 'the stored outcome changed after a refused close');
  const missing = closeReentry(r.list, 'NO-SUCH-ID', { source: 'tool', value: 1 });
  assert.equal(missing.entry, null);
});

test('③ normalize/merge: an exogenous outcome makes it closed; closed beats open; order and bounds hold', () => {
  const forged = normalizeReentry(Object.assign({ status: 'closed' }, VALID, { outcome: { value: 1, source: 'self' } }));
  assert.equal(forged.status, 'open', 'self-reported outcome must not close an event');
  assert.equal(forged.outcome, null);

  const o = openReentry([], Object.assign({ id: 'R1', at: 1000 }, VALID)).entry;
  const c = closeReentry([o], 'R1', { source: 'verifier', value: 0, at: 2000 }).entry;
  assert.equal(mergeReentries([o], [])[0].status, 'open');
  assert.equal(mergeReentries([c], [])[0].status, 'closed');
  for (const merged of [mergeReentries([o], [c]), mergeReentries([c], [o])]) {
    assert.equal(merged.length, 1);
    assert.equal(merged[0].status, 'closed', 'the closed copy must win in both orders');
  }
  const a = openReentry([], Object.assign({ id: 'R-a', at: 10 }, VALID)).entry;
  const b = openReentry([], Object.assign({ id: 'R-b', at: 5 }, VALID)).entry;
  const ordered = mergeReentries([a], [b]);
  assert.deepEqual(ordered.map(function (x) { return x.id; }), ['R-b', 'R-a']);

  let list = [];
  for (let i = 0; i < REENTRY_MAX + 5; i++) {
    list = openReentry(list, Object.assign({ id: 'R-' + i, at: i + 1 }, VALID)).list;
  }
  assert.equal(list.length, REENTRY_MAX);
  assert.equal(list[0].id, 'R-5');
  const t = tallyReentries(list);
  assert.equal(t.total, REENTRY_MAX);
  assert.equal(t.open, REENTRY_MAX);
  assert.equal(t.closed, 0);
});

test('④ audit: the legacy channels have no complete t/m/a/c/o; hit disposition is not a counterfactual', () => {
  const state = {
    adopts: [{ sedimentId: 'P1-M1', at: 1, forWhat: 'x', withoutIt: 'y' }],
    hits: [{ key: 'k', at: 2, tool: 'read', myAction: 'I did something', disposedAt: 3 }],
    trials: [{ at: 3, ctx: 'edit-blocked', arm: 'lesson', outcome: { value: 1, source: 'tool', at: 4 } }],
    reentries: []
  };
  const a = auditReentry(state);
  const by = Object.fromEntries(a.channels.map(function (r) { return [r.name, r]; }));
  assert.equal(by.adopts.tmac, 1, 'adopt has t/m/a/c');
  assert.equal(by.adopts.o, 0);
  assert.equal(by.adopts.complete, 0);
  assert.equal(by.hits.c, 0, 'myAction is a disposition, not a counterfactual');
  assert.equal(by.hits.o, 0);
  assert.equal(by.trials.o, 1, 'trial outcome is exogenous and must be counted as o');
  assert.equal(by.trials.t, 0);
  assert.equal(by.trials.c, 0);
  assert.equal(by.trials.complete, 0);
  assert.equal(a.legacyComplete, 0, 'legacy ledgers contain no complete t/m/a/c/o');
  assert.equal(a.complete, 0);

  const r = openReentry([], Object.assign({ id: 'R1', at: 5 }, VALID));
  const closed = closeReentry(r.list, 'R1', { source: 'tool', value: 1, at: 6 });
  const a2 = auditReentry(Object.assign({}, state, { reentries: closed.list }));
  assert.equal(a2.legacyComplete, 0, 'new native events do not make legacy records complete');
  assert.equal(a2.complete, 1);
  assert.equal(a2.channels[3].tmac, 1);
  assert.equal(a2.channels[3].complete, 1);
});

test('⑤ tools: mpm_adopt auto-opens a re-entry (ref = adopt id); close is exogenous-only; audit is read-only', async () => {
  const deps = {
    state: { adopts: [], reentries: [], trials: [], hits: [], problems: {}, sediments: [], valence: { events: [] } },
    persist: async function () { return { ok: true }; }
  };
  const tools = makeTools(deps);
  const adopt = tool(tools, 'mpm_adopt');
  const reentry = tool(tools, 'mpm_reentry');
  assert.ok(tool(tools, 'mpm_trial'), 'existing tools must remain registered');

  let r = await adopt.execute({ action: 'add', sedimentId: 'P1-M1', forWhat: 'choose X', withoutIt: 'would choose Y' }, {});
  assert.equal(r.ok, true);
  assert.equal(deps.state.adopts.length, 1);
  assert.equal(deps.state.reentries.length, 1, 'adopt did not auto-open a re-entry');
  const ev = deps.state.reentries[0];
  assert.equal(ev.status, 'open');
  assert.equal(ev.t, 'P1-M1');
  assert.equal(ev.a, 'choose X');
  assert.equal(ev.c, 'would choose Y');
  assert.equal(ev.ref, deps.state.adopts[0].id);
  assert.match(r.report, /已自动开一条回流事件/);

  r = await reentry.execute({ action: 'close', id: ev.id, source: 'self', value: 1 }, {});
  assert.equal(r.ok, false, 'self-reported outcome was accepted');
  assert.equal(deps.state.reentries[0].status, 'open');
  r = await reentry.execute({ action: 'close', id: ev.id, source: 'tool', value: '1', note: 'verified by rerun' }, {});
  assert.equal(r.ok, true);
  assert.equal(deps.state.reentries[0].status, 'closed');
  assert.equal(deps.state.reentries[0].outcome.value, 1);
  assert.equal(deps.state.reentries[0].outcome.source, 'tool');
  r = await reentry.execute({ action: 'close', id: ev.id, source: 'user', value: 0 }, {});
  assert.equal(r.ok, false, 'closed re-entry was re-scored');
  assert.equal(deps.state.reentries[0].outcome.value, 1);

  r = await reentry.execute({ action: 'open', t: 'principal:路径', a: 'decide direction', c: 'would borrow five community items' }, {});
  assert.equal(r.ok, true);
  assert.equal(deps.state.reentries.length, 2);
  r = await reentry.execute({ action: 'open', t: 'only-t' }, {});
  assert.equal(r.ok, false);
  r = await reentry.execute({ action: 'bogus' }, {});
  assert.equal(r.ok, false);

  const before = JSON.stringify(deps.state);
  r = await reentry.execute({ action: 'audit' }, {});
  assert.equal(r.ok, true);
  assert.equal(JSON.stringify(deps.state), before, 'audit must be read-only');
  assert.match(r.report, /回流审计（只读，不改账本）/);
  assert.match(r.report, /结论：历史账本（adopts\/hits\/trials）里没有一条同时具备 t\/m\/a\/c\/o/);
  assert.match(r.report, /新账本 reentries：2 条 · 其中完整 1 条/);

  r = await reentry.execute({ action: 'list' }, {});
  assert.equal(r.ok, true);
  assert.match(r.report, /回流事件：2 条/);
  assert.match(r.report, /待外生结果 1/);
  assert.match(r.report, /已关闭 1/);
});
