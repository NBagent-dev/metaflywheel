#!/usr/bin/env node
// L3-LIVE-002 controlled task-batch runner (P618).
//
// Contract:
//   · init     : materialize the pre-registered task files and write the frozen verifier
//                record (expected SHA-256 per task). Refuses to reset when results exist.
//   · next     : print the next pending task cards in protocol order: file, instruction,
//                and the lesson rendered (by the real renderTrigger) in that task's
//                pre-registered arm. No results are written by next.
//   · verify   : hash the current file contents, compare with the frozen verifier record,
//                and append one result line per task to results.jsonl. While the batch is
//                incomplete it prints only how many rows were recorded (no arm outcome).
//   · report   : print progress only until all tasks are verified; then print per-arm
//                outcomes, the one-sided non-inferiority gate (shouldAdoptNonInferior)
//                and the deterministic lesson-cost comparison. Never changes any policy.
//
// Data files live under <workspace>/.mpm/live-tests/<protocol id>/ by default:
//   frozen-verifiers.json  (written once by init; must keep matching the protocol)
//   tasks/<id>.txt         (mutable task files)
//   results.jsonl          (append-only verified outcomes)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shouldAdoptNonInferior } from '../engine/modules/bandit.mjs';
import { sha256Hex, SHA256_RE } from '../engine/modules/verifiers.mjs';
import { loadTriggers, lookUp, renderTrigger } from '../engine/modules/triggers.mjs';

const SELF_PATH = fileURLToPath(import.meta.url);
const HERE = path.dirname(SELF_PATH);
const PACKAGE_ROOT = path.resolve(HERE, '..');
const WORKSPACE_ROOT = path.resolve(PACKAGE_ROOT, '..');
export const DEFAULT_TRIGGERS_PATH = path.join(WORKSPACE_ROOT, '.mpm', 'triggers.json');
export const DEFAULT_PROTOCOL_PATH = path.join(HERE, 'live-tests', 'L3-LIVE-002.json');

export function defaultWorkdir(protocol) {
  return path.join(WORKSPACE_ROOT, '.mpm', 'live-tests', protocol.id);
}

export function normalizeText(text) {
  return String(text == null ? '' : text).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

export function hashNormalizedText(text) {
  return sha256Hex(normalizeText(text));
}

export function pendingTasks(protocol, results) {
  const done = new Set((Array.isArray(results) ? results : [])
    .map(function (r) { return r && r.taskId; }).filter(Boolean));
  const tasks = (protocol && protocol.taskBatch && Array.isArray(protocol.taskBatch.tasks))
    ? protocol.taskBatch.tasks : [];
  return tasks.filter(function (t) { return t && !done.has(t.id); });
}

export function renderTaskCard(protocol, task, triggersDoc) {
  const look = lookUp(triggersDoc, protocol.lessonContext);
  if (!look.found) return null;
  return {
    taskId: task.id,
    arm: task.arm,
    file: task.file,
    instruction: task.instruction,
    lesson: renderTrigger(protocol.lessonContext, look, task.arm)
  };
}

/**
 * Progressive evaluation. Before every task has a recorded verifier outcome the summary
 * reports only progress (done/total) — no per-arm wins/losses and no gate.
 */
export function evaluateBatch(protocol, results, now) {
  const at = (typeof now === 'number' && isFinite(now)) ? now : Date.now();
  const tasks = (protocol.taskBatch && Array.isArray(protocol.taskBatch.tasks)) ? protocol.taskBatch.tasks : [];
  const byId = new Map(tasks.map(function (t) { return [t.id, t]; }));
  const champion = protocol.arms.champion;
  const challenger = protocol.arms.challenger;
  const counts = {};
  counts[champion] = { wins: 0, losses: 0 };
  counts[challenger] = { wins: 0, losses: 0 };
  const seen = new Set();
  let done = 0;
  for (const r of (Array.isArray(results) ? results : [])) {
    if (!r || !byId.has(r.taskId) || seen.has(r.taskId)) continue;
    if (typeof r.ok !== 'boolean') continue;
    const t = byId.get(r.taskId);
    if (t.arm !== champion && t.arm !== challenger) continue;
    seen.add(r.taskId);
    done += 1;
    if (r.ok) counts[t.arm].wins += 1; else counts[t.arm].losses += 1;
  }
  const total = tasks.length;
  const maxEnd = Date.parse(protocol.window && protocol.window.maxWindowEnd);
  const expired = isFinite(maxEnd) && at >= maxEnd;
  const complete = total > 0 && done === total;
  const summary = {
    id: protocol.id,
    total: total,
    done: done,
    pending: total - done,
    windowExpired: expired,
    status: complete ? 'complete' : (expired ? 'window-expired-incomplete' : 'collecting'),
    gate: null,
    outcomes: null
  };
  if (!complete) return summary;
  const cost = protocol.cost || {};
  const costAdvantage = (typeof cost.fullChars === 'number' && typeof cost.compactChars === 'number')
    ? cost.compactChars < cost.fullChars : false;
  const gate = shouldAdoptNonInferior(counts[champion], counts[challenger], {
    margin: protocol.analysis.margin,
    alpha: protocol.analysis.alpha,
    comparisons: protocol.analysis.comparisons,
    minN: protocol.analysis.minPerArm
  });
  summary.gate = gate;
  summary.costAdvantage = costAdvantage;
  summary.outcomes = {};
  for (const id of [champion, challenger]) {
    summary.outcomes[id] = {
      n: counts[id].wins + counts[id].losses,
      wins: counts[id].wins,
      losses: counts[id].losses
    };
  }
  if (!gate.nonInferior) summary.status = 'ready-not-non-inferior';
  else if (!costAdvantage) summary.status = 'ready-non-inferior-no-cost-advantage';
  else summary.status = 'ready-non-inferior';
  return summary;
}

export function buildFrozen(protocol) {
  return {
    protocolId: protocol.id,
    verifiers: (protocol.taskBatch.tasks || []).map(function (t) {
      return { taskId: t.id, expectedSha256: String(t.expectedSha256).toLowerCase() };
    })
  };
}

export function assertFrozenMatches(protocol, frozen) {
  if (!frozen || frozen.protocolId !== protocol.id) throw new Error('frozen verifier protocolId mismatch');
  const list = Array.isArray(frozen.verifiers) ? frozen.verifiers : [];
  const map = new Map(list.map(function (v) { return [v.taskId, String(v.expectedSha256 || '').toLowerCase()]; }));
  const tasks = protocol.taskBatch.tasks || [];
  if (map.size !== tasks.length) throw new Error('frozen verifier count mismatch');
  for (const t of tasks) {
    const expected = String(t.expectedSha256 || '').toLowerCase();
    if (!SHA256_RE.test(expected)) throw new Error('bad protocol hash for ' + t.id);
    if (map.get(t.id) !== expected) throw new Error('frozen verifier differs from protocol for ' + t.id);
  }
}

function readResults(file) {
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8');
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    out.push(JSON.parse(line));
  }
  return out;
}

function taskFileOf(workdir, task) {
  return path.join(workdir, task.file);
}

function cmdInit(protocol, workdir) {
  const resultsPath = path.join(workdir, 'results.jsonl');
  if (fs.existsSync(resultsPath) && fs.readFileSync(resultsPath, 'utf8').trim()) {
    throw new Error('results already exist; refusing to re-initialize');
  }
  const frozen = buildFrozen(protocol);
  const frozenPath = path.join(workdir, 'frozen-verifiers.json');
  if (fs.existsSync(frozenPath)) {
    assertFrozenMatches(protocol, JSON.parse(fs.readFileSync(frozenPath, 'utf8')));
  } else {
    fs.mkdirSync(workdir, { recursive: true });
    fs.writeFileSync(frozenPath, JSON.stringify(frozen, null, 2) + '\n', 'utf8');
  }
  for (const t of protocol.taskBatch.tasks) {
    const f = taskFileOf(workdir, t);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, normalizeText(t.initial), 'utf8');
  }
  const byArm = {};
  for (const t of protocol.taskBatch.tasks) byArm[t.arm] = (byArm[t.arm] || 0) + 1;
  console.log('已初始化 ' + protocol.id + '：' + protocol.taskBatch.tasks.length + ' 个任务 · 分臂 '
    + JSON.stringify(byArm) + ' · 冻结 verifier ' + frozen.verifiers.length + ' 条');
  console.log('工作目录：' + workdir);
  console.log('frozen-verifiers 摘要：' + sha256Hex(JSON.stringify(frozen.verifiers)));
}

function cmdNext(protocol, workdir, count, triggersPath) {
  const results = readResults(path.join(workdir, 'results.jsonl'));
  const pending = pendingTasks(protocol, results).slice(0, count);
  if (!pending.length) {
    console.log('没有待做任务（已记录 ' + results.length + '/' + protocol.taskBatch.tasks.length + '）。');
    return;
  }
  const triggers = loadTriggers(triggersPath);
  for (const t of pending) {
    const card = renderTaskCard(protocol, t, triggers);
    if (!card) throw new Error('lesson context not found in triggers: ' + protocol.lessonContext);
    console.log('===== 任务 ' + card.taskId + ' =====');
    console.log('文件：' + taskFileOf(workdir, t));
    console.log('指令：' + card.instruction);
    console.log('教训（' + protocol.lessonContext + ' 失败后显示）：');
    console.log(card.lesson);
    console.log('');
  }
  console.log('本批给出 ' + pending.length + ' 个任务卡；完成编辑后运行 verify --count ' + pending.length + '。');
}

function cmdVerify(protocol, workdir, opts) {
  const frozenPath = path.join(workdir, 'frozen-verifiers.json');
  if (!fs.existsSync(frozenPath)) throw new Error('frozen verifiers missing; run init first');
  const frozen = JSON.parse(fs.readFileSync(frozenPath, 'utf8'));
  assertFrozenMatches(protocol, frozen);
  const expectedById = new Map(frozen.verifiers.map(function (v) { return [v.taskId, v.expectedSha256]; }));
  const taskById = new Map(protocol.taskBatch.tasks.map(function (t) { return [t.id, t]; }));
  const resultsPath = path.join(workdir, 'results.jsonl');
  const existing = readResults(resultsPath);
  const done = new Set(existing.map(function (r) { return r.taskId; }));
  let targets;
  if (Array.isArray(opts.tasks) && opts.tasks.length) {
    targets = opts.tasks.map(function (id) {
      const t = taskById.get(id);
      if (!t) throw new Error('unknown task id: ' + id);
      return t;
    });
  } else {
    targets = protocol.taskBatch.tasks.filter(function (t) { return !done.has(t.id); }).slice(0, opts.count);
  }
  let recorded = 0;
  for (const t of targets) {
    if (done.has(t.id)) continue;
    const file = taskFileOf(workdir, t);
    let actual = null;
    try {
      if (fs.existsSync(file)) actual = hashNormalizedText(fs.readFileSync(file, 'utf8'));
    } catch (e) { actual = null; }
    const expected = expectedById.get(t.id) || null;
    const entry = {
      taskId: t.id, arm: t.arm, ok: actual !== null && expected !== null && actual === expected,
      actualSha256: actual, expectedSha256: expected, at: Date.now()
    };
    fs.appendFileSync(resultsPath, JSON.stringify(entry) + '\n', 'utf8');
    done.add(t.id);
    recorded += 1;
  }
  const totalDone = new Set(existing.map(function (r) { return r.taskId; }).concat(Array.from(done))).size;
  console.log('已用冻结 verifier 校验并记录 ' + recorded + ' 条；累计 ' + totalDone + '/'
    + protocol.taskBatch.tasks.length + '。收集期不显示逐条结果或分臂胜负。');
}

function cmdReport(protocol, workdir, json) {
  const results = readResults(path.join(workdir, 'results.jsonl'));
  const summary = evaluateBatch(protocol, results, Date.now());
  if (json) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }
  const cost = protocol.cost || {};
  console.log(protocol.id + ' · 受控任务批非劣效测试');
  console.log('现任 ' + protocol.arms.champion + ' vs 挑战者 ' + protocol.arms.challenger
    + ' ｜ 任务 ' + summary.total + '（预注册平衡调度）');
  if (typeof cost.fullChars === 'number' && typeof cost.compactChars === 'number') {
    console.log('成本（确定性）：每条教训 full ' + cost.fullChars + ' 字符 → compact ' + cost.compactChars
      + ' 字符；节省 ' + (cost.fullChars - cost.compactChars) + ' 字符'
      + '（−' + Math.round((1 - cost.compactChars / cost.fullChars) * 100) + '%）');
  }
  console.log('进度：' + summary.done + '/' + summary.total + ' 已完成');
  if (summary.status === 'collecting') {
    console.log('状态：collecting — 未完成全部任务，不显示分臂结果、不计算判定。');
    return;
  }
  if (summary.status === 'window-expired-incomplete') {
    console.log('状态：window-expired-incomplete — 窗口截止时任务未完成；inconclusive。');
    return;
  }
  const g = summary.gate;
  for (const id of [protocol.arms.champion, protocol.arms.challenger]) {
    const o = summary.outcomes[id];
    const rate = o.n > 0 ? (o.wins / o.n) : null;
    console.log('  ' + id + '：' + o.wins + ' 成功 / ' + o.losses + ' 失败 · 成功率 '
      + (rate === null ? '—' : (rate * 100).toFixed(1) + '%') + '（n=' + o.n + '）');
  }
  console.log('非劣效门（δ=' + g.margin + '，α=' + g.alpha + '，m=' + g.comparisons + '，zCrit=' + g.zCrit + '）：');
  console.log('  校正率 ' + g.adjusted.champion + ' → ' + g.adjusted.challenger
    + ' · diff=' + g.diff + ' · SE=' + g.se + ' · 单侧下界=' + g.lower + '（需 > −' + g.margin + '）');
  console.log('  判定：' + (g.nonInferior ? '非劣效成立' : '非劣效不成立（' + g.reason + '）')
    + ' ｜ 门[样本' + (g.gates.sample ? '✓' : '✗') + ' 非劣效' + (g.gates.nonInferior ? '✓' : '✗') + ']');
  console.log('  成本优势：' + (summary.costAdvantage ? '是（compact 教训更短）' : '否'));
  if (summary.status === 'ready-non-inferior') {
    console.log('结论：挑战者通过非劣效门且教训更短 → 可为采用 compact 提供隔离测试依据。');
  } else if (summary.status === 'ready-not-non-inferior') {
    console.log('结论：非劣效不成立 → 不采用（现任保持）。');
  } else {
    console.log('结论：非劣效成立但无成本优势 → 不采用。');
  }
  console.log('说明：这是受控任务批的隔离证据，不自动改写策略臂；采用需另行显式记录。');
}

export function main(argv) {
  const args = Array.isArray(argv) ? argv : process.argv.slice(2);
  let action = '';
  const opts = { protocol: DEFAULT_PROTOCOL_PATH, workdir: '', count: 0, tasks: [], triggers: DEFAULT_TRIGGERS_PATH, json: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--') && !action) { action = a; continue; }
    if (a === '--protocol') { opts.protocol = args[++i] || ''; }
    else if (a === '--workdir') { opts.workdir = args[++i] || ''; }
    else if (a === '--count') { opts.count = Math.max(1, parseInt(args[++i] || '1', 10) || 1); }
    else if (a === '--tasks') { opts.tasks = String(args[++i] || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
    else if (a === '--triggers') { opts.triggers = args[++i] || ''; }
    else if (a === '--json') { opts.json = true; }
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node tools/live-test-batch.mjs <init|next|verify|report> [--protocol p] [--workdir d] [--count n] [--tasks T01,T02] [--triggers t] [--json]');
      return 0;
    } else { console.error('unknown argument: ' + a); return 2; }
  }
  if (!action) { console.error('missing action: init | next | verify | report'); return 2; }
  const protocol = JSON.parse(fs.readFileSync(opts.protocol, 'utf8'));
  const workdir = opts.workdir || defaultWorkdir(protocol);
  try {
    if (action === 'init') cmdInit(protocol, workdir);
    else if (action === 'next') cmdNext(protocol, workdir, opts.count || 1, opts.triggers);
    else if (action === 'verify') {
      if (!opts.count && !opts.tasks.length) { console.error('verify needs --count n or --tasks list'); return 2; }
      cmdVerify(protocol, workdir, opts);
    } else if (action === 'report') cmdReport(protocol, workdir, opts.json);
    else { console.error('unknown action: ' + action); return 2; }
    return 0;
  } catch (e) {
    console.error('error: ' + (e && e.message ? e.message : String(e)));
    return 1;
  }
}

const invoked = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invoked && invoked.toLowerCase() === path.resolve(SELF_PATH).toLowerCase()) {
  process.exitCode = main(process.argv.slice(2));
}
