#!/usr/bin/env node
// L3-LIVE-001 read-only report for the pre-registered live effect test (P617).
//
// Contract:
//   · reads a trial ledger (flywheel.json) and the protocol JSON; never writes either;
//   · counts only eligible trials: kind=auto-lesson, provenance=test, the protocol's
//     primaryContext, the two registered arms, opened between registeredAt and
//     maxWindowEnd, automatically settled with a tool/recurrence source;
//   · while collecting, prints counts only: no by-arm win/loss split and no gate;
//   · once both arms reach minPerArm settled trials, prints the by-arm outcomes and
//     runs the existing shouldPromote gate with the registered alpha and comparisons;
//   · when the window expires before the sample floor, reports
//     window-expired-inconclusive (a small sample is not a failed challenger);
//   · test-provenance trials never enter mpm_policy promotion statistics; a passed
//     gate here is a test verdict only and does not change the stored policy arms.
//
// Usage:
//   node tools/live-test-report.mjs --ledger <path to flywheel.json> [--protocol <path>] [--json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shouldPromote } from '../engine/modules/bandit.mjs';

const SELF_PATH = fileURLToPath(import.meta.url);
const HERE = path.dirname(SELF_PATH);
export const DEFAULT_PROTOCOL_PATH = path.join(HERE, 'live-tests', 'L3-LIVE-001.json');

export function summarizeLiveTest(trials, protocol, now) {
  const at = (typeof now === 'number' && isFinite(now)) ? now : Date.now();
  const registeredAt = Date.parse(protocol.registeredAt);
  const maxWindowEnd = Date.parse(protocol.window.maxWindowEnd);
  const champion = protocol.arms.champion;
  const challenger = protocol.arms.challenger;
  const armIds = [champion, challenger];
  const acc = {};
  for (let i = 0; i < armIds.length; i++) acc[armIds[i]] = { wins: 0, losses: 0, open: 0 };
  const wantKind = protocol.outcome.kind;
  const wantProv = protocol.outcome.provenance;
  const wantCtx = protocol.primaryContext;
  const wantSources = Array.isArray(protocol.outcome.sources) ? protocol.outcome.sources : [];
  const list = Array.isArray(trials) ? trials : [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (!t || typeof t !== 'object') continue;
    if (t.kind !== wantKind) continue;
    if (t.provenance !== wantProv) continue;
    if (t.ctx !== wantCtx) continue;
    if (armIds.indexOf(t.arm) < 0) continue;
    if (typeof t.at !== 'number' || !isFinite(t.at)) continue;
    if (!(t.at >= registeredAt) || !(t.at <= maxWindowEnd)) continue;
    if (t.status === 'closed' && t.outcome && (t.outcome.value === 0 || t.outcome.value === 1)) {
      if (wantSources.length && wantSources.indexOf(t.outcome.source) < 0) continue;
      if (t.outcome.value === 1) acc[t.arm].wins += 1; else acc[t.arm].losses += 1;
    } else {
      acc[t.arm].open += 1;
    }
  }
  const settled = function (id) { return acc[id].wins + acc[id].losses; };
  const minPerArm = Number(protocol.analysis && protocol.analysis.minPerArm) || 15;
  const ready = settled(champion) >= minPerArm && settled(challenger) >= minPerArm;
  const expired = at >= maxWindowEnd;
  const summary = {
    id: protocol.id,
    primaryContext: wantCtx,
    champion: champion,
    challenger: challenger,
    minPerArm: minPerArm,
    windowExpired: expired,
    arms: {}
  };
  for (let i = 0; i < armIds.length; i++) {
    const id = armIds[i];
    summary.arms[id] = { settled: settled(id), open: acc[id].open };
  }
  if (!ready) {
    // No by-arm wins/losses are exposed before the pre-registered sample floor.
    summary.status = expired ? 'window-expired-inconclusive' : 'collecting';
    summary.gate = null;
    return summary;
  }
  const champArm = summary.arms[champion];
  const chalArm = summary.arms[challenger];
  champArm.wins = acc[champion].wins;
  champArm.losses = acc[champion].losses;
  chalArm.wins = acc[challenger].wins;
  chalArm.losses = acc[challenger].losses;
  const gate = shouldPromote(
    { wins: acc[champion].wins, losses: acc[champion].losses },
    { wins: acc[challenger].wins, losses: acc[challenger].losses },
    { alpha: protocol.analysis.alpha, comparisons: protocol.analysis.comparisons }
  );
  summary.status = gate.promote ? 'ready-gate-passed' : 'ready-gate-failed';
  summary.gate = gate;
  return summary;
}

export function formatReport(summary, protocol, context) {
  const c = context || {};
  const lines = [];
  if (protocol.status === 'superseded') {
    lines.push('⚠ 已废止（superseded by ' + (protocol.supersededBy || '?') + '）：' + (protocol.supersededReason || ''));
  }
  lines.push(protocol.id + ' · 隔离 test 窗口的预注册活体效果测试');
  lines.push('主上下文：' + protocol.primaryContext + ' ｜ 现任 ' + protocol.arms.champion + ' vs 挑战者 ' + protocol.arms.challenger);
  lines.push('窗口模式 trialProvenance=' + (c.trialProvenance || '?') + ' ｜ 注册 ' + protocol.registeredAt + ' ｜ 最晚到 ' + protocol.window.maxWindowEnd);
  if (c.policyArmsMatch === false) {
    lines.push('⚠ 当前 policy.arms 与协议不一致（' + JSON.stringify(c.policyArms || []) + '）：该窗口的臂分配已偏离预注册。');
  }
  const champ = summary.arms[protocol.arms.champion];
  const chal = summary.arms[protocol.arms.challenger];
  lines.push('进度（已结算 / 目标 ' + summary.minPerArm + '）:');
  lines.push('  ' + protocol.arms.champion + '（现任）: ' + champ.settled + ' 已结算 · ' + champ.open + ' 未结算');
  lines.push('  ' + protocol.arms.challenger + '（挑战者）: ' + chal.settled + ' 已结算 · ' + chal.open + ' 未结算');
  if (summary.status === 'collecting') {
    lines.push('状态：collecting — 收集中；只读计数，不显示分臂胜负，不计算门。');
    if (c.trialProvenance !== 'test') lines.push('⚠ 窗口当前不在 test 模式：不再有新的 test 试次进入本测试。');
  } else if (summary.status === 'window-expired-inconclusive') {
    lines.push('状态：window-expired-inconclusive — 窗口到期但两臂未各达 ' + summary.minPerArm + ' 已结算；结论：样本不足，不确定（不推断挑战者无效）。');
  } else {
    const g = summary.gate;
    lines.push('状态：' + summary.status + ' — 样本门已达到，单次判定如下：');
    lines.push('  ' + protocol.arms.champion + ': ' + champ.wins + ' 胜 / ' + champ.losses + ' 负（n=' + (champ.wins + champ.losses) + '）· 后验均值 ' + g.means.champion);
    lines.push('  ' + protocol.arms.challenger + ': ' + chal.wins + ' 胜 / ' + chal.losses + ' 负（n=' + (chal.wins + chal.losses) + '）· 后验均值 ' + g.means.challenger);
    lines.push('  门槛判定：' + (g.promote ? '过门（隔离测试证据）' : '未过门（' + g.reason + '）')
      + ' ｜ 四门[样本' + (g.gates.sample ? '✓' : '✗') + ' 更好' + (g.gates.better ? '✓' : '✗')
      + ' z' + (g.gates.z ? '✓' : '✗') + ' 后验' + (g.gates.prob ? '✓' : '✗') + ']');
    lines.push('  z=' + (g.z === null ? '—' : g.z) + ' · P(优)=' + (g.prob === null ? '—' : g.prob)
      + ' · α=' + g.alpha + ' · m=' + g.comparisons + ' → α\'=' + g.alphaAdj
      + ' · z≥' + g.zCrit + ' · P(优)≥' + g.minProb);
  }
  lines.push('说明：test 来源不计入 mpm_policy 晋升统计；本报告只读、不改策略臂。任何晋升仍须 natural 数据通过 mpm_policy promote。');
  return lines.join('\n');
}

export function main(argv) {
  const args = Array.isArray(argv) ? argv : process.argv.slice(2);
  let ledgerPath = '';
  let protocolPath = DEFAULT_PROTOCOL_PATH;
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--ledger') { ledgerPath = args[i + 1] || ''; i++; }
    else if (a === '--protocol') { protocolPath = args[i + 1] || ''; i++; }
    else if (a === '--json') json = true;
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node tools/live-test-report.mjs --ledger <path to flywheel.json> [--protocol <path>] [--json]');
      return 0;
    } else { console.error('unknown argument: ' + a); return 2; }
  }
  if (!ledgerPath) { console.error('--ledger <path to flywheel.json> is required'); return 2; }
  const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
  const protocol = JSON.parse(fs.readFileSync(protocolPath, 'utf8'));
  const summary = summarizeLiveTest(ledger.trials, protocol, Date.now());
  const pol = (ledger.policy && Array.isArray(ledger.policy.arms)) ? ledger.policy.arms : [];
  const context = {
    trialProvenance: ledger.trialProvenance === 'test' ? 'test' : 'natural',
    policyArmsMatch: pol[0] === protocol.arms.champion && pol[1] === protocol.arms.challenger,
    policyArms: pol
  };
  if (json) { console.log(JSON.stringify({ summary: summary, context: context }, null, 2)); return 0; }
  console.log(formatReport(summary, protocol, context));
  return 0;
}

const invoked = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invoked && invoked.toLowerCase() === path.resolve(SELF_PATH).toLowerCase()) {
  process.exitCode = main(process.argv.slice(2));
}
