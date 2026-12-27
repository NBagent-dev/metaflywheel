// L3 · Automatic trials on the failure → lesson → next-action path (P609).
//
// The trial ledger (trials.mjs) only becomes an RL signal when exposure and outcome are recorded
// without asking the model for a self-report. This module contains the pure decision:
//
//   on every real tool result for a tool T:
//     ① if an open auto-lesson trial exists for T, close it:
//          next action succeeded  → value 1, source tool
//          next action failed     → value 0, source recurrence if it is the same classified
//                                   failure as the trial's ctx, else tool
//     ② if this action failed AND a trigger lesson was shown AND the failure was classified,
//        open the next trial in the chain for T, with ctx = failure class.
//
// Rules:
//   · Ledger tools (`mpm_*`) are never recorded; otherwise clearing a trial would create trials.
//   · Only kind 'auto-lesson' trials are touched. Manually opened trials (mpm_trial) are untouched.
//   · Newest open auto trial per tool is settled; older open trials are left visible.
//   · The outcome sources used here are only 'tool' and 'recurrence' (both exogenous).
//   · No trial is opened when no lesson was shown or the failure class is unknown — silence is
//     preferable to inventing a context.
import { openTrial, closeTrial } from './trials.mjs';

export const AUTO_KIND = 'auto-lesson';
export const AUTO_ARM = 'lesson-shown';

function toolOf(v) { return (v === undefined || v === null) ? '' : String(v); }

/** The newest open auto-lesson trial for one tool/episode, or null. */
export function newestOpenAuto(list, tool) {
  const tn = toolOf(tool);
  const arr = Array.isArray(list) ? list : [];
  for (let i = arr.length - 1; i >= 0; i--) {
    const t = arr[i];
    if (t && t.kind === AUTO_KIND && t.status === 'open' && t.episode === tn) return t;
  }
  return null;
}

/**
 * Record one tool result as an outcome for the open auto trial of that tool, and open the next
 * trial when a lesson was shown after a classified failure.
 * @param {Array} list
 * @param {{tool:string, failed:boolean, actionType?:string|null, lessonShown?:boolean, arm?:string, provenance?:string, at?:number}} obs
 * @returns {{list:Array, closed:object|null, opened:object|null}}
 */
export function recordToolOutcome(list, obs) {
  const arr = Array.isArray(list) ? list : [];
  const tool = toolOf(obs && obs.tool);
  if (!tool || tool.indexOf('mpm_') === 0) return { list: arr, closed: null, opened: null };

  const at = (obs && typeof obs.at === 'number' && isFinite(obs.at)) ? obs.at : Date.now();
  const failed = !!(obs && obs.failed);
  const actionType = (obs && obs.actionType) ? String(obs.actionType) : '';
  let out = arr, closed = null, opened = null;

  const prev = newestOpenAuto(out, tool);
  if (prev) {
    const sameClass = !!(failed && actionType && actionType === prev.ctx);
    const source = sameClass ? 'recurrence' : 'tool';
    const note = failed
      ? (sameClass ? 'same failure recurs: ' + actionType : 'next action still failed')
      : 'next action succeeded';
    const r = closeTrial(out, prev.id, { source: source, value: failed ? 0 : 1, at: at, note: note });
    if (r.entry) { out = r.list; closed = r.entry; }
  }

  if (failed && actionType && obs && obs.lessonShown) {
    // ★P612：arm 来自调用方实际分到的渲染臂；未传时保持 P609 的旧臂名（默认行为不变）。
    const arm = (obs && typeof obs.arm === 'string' && obs.arm.trim()) ? obs.arm.trim() : AUTO_ARM;
    // ★P614：测试来源（test）与自然试次隔离；未传/未知值一律 natural。
    const provenance = (obs && obs.provenance === 'test') ? 'test' : 'natural';
    const r2 = openTrial(out, {
      kind: AUTO_KIND, ctx: actionType, arm: arm, episode: tool, provenance: provenance,
      claim: 'lesson shown after ' + actionType + '; next same-tool action succeeds',
      metric: 'next-action-success', at: at
    });
    if (r2.entry) { out = r2.list; opened = r2.entry; }
  }

  return { list: out, closed: closed, opened: opened };
}
