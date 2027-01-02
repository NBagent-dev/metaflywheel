// P662 · δ 自报校准（v0）：自报 δ 与「事后是否被 ≥0.5 回溯改写」的只读对账。
//
// 已知债 #6：系统对自报 δ 做 ×0.85 折减，是一个没有依据的常数。
// 要谈校准，先得把「当时自报多少」与「后来是否被推翻」放在同一行。
// 现有数据：每个题的 frameLog（每帧 at/iteration/phi/revision）与 delta0（首帧 δ）。
//
// 口径（v0，纯只读）：
//   · 样本 = 至少两帧、至少一帧带 revision 数字、且有 delta0 的题（即被回溯过的题）；
//   · 预测 p = 首帧自报 δ0（δ 越低 = 越自信于界定已准；把它当作"以后会被大幅改写"的风险）；
//   · 结果 y = 1 若任一次回溯 revision ≥ 0.5，否则 0；
//   · Brier = mean((p − y)²)。
// 边界：未被回溯的题没有结果（删失）⇒ 本样本只说明"回溯过的题里自报 δ 与实际改写"的关系，
//   不是总体校准率。只读，不修改状态；不改 ×0.85；不改行为。
//   等有更多"回溯过 / 未回溯"的长期对照，再决定是否动这个常数。
export function calibrateDelta(state) {
  const problems = (state && state.problems && typeof state.problems === 'object') ? state.problems : {};
  const ids = Object.keys(problems);
  const rows = [];
  for (let i = 0; i < ids.length; i++) {
    const p = problems[ids[i]];
    if (!p) continue;
    const fl = Array.isArray(p.frameLog) ? p.frameLog : [];
    if (fl.length < 2) continue;
    const d0 = (typeof p.delta0 === 'number' && isFinite(p.delta0)) ? p.delta0 : null;
    if (d0 == null) continue;
    let y = 0, maxRev = 0, hasRev = false;
    for (let j = 0; j < fl.length; j++) {
      const f = fl[j];
      if (!f || typeof f.revision !== 'number' || !isFinite(f.revision)) continue;
      hasRev = true;
      if (f.revision > maxRev) maxRev = f.revision;
      if (f.revision >= 0.5) y = 1;
    }
    if (!hasRev) continue;
    rows.push({ id: ids[i], delta0: d0, y: y, maxRevision: maxRev });
  }
  const n = rows.length;
  if (!n) return { n: 0, rows: [] };
  let brier = 0, sumD = 0, revised = 0;
  for (let k = 0; k < n; k++) {
    const r = rows[k];
    brier += (r.delta0 - r.y) * (r.delta0 - r.y);
    sumD += r.delta0;
    if (r.y === 1) revised += 1;
  }
  return { n: n, rows: rows, brier: brier / n, baseRate: revised / n, meanDelta0: sumD / n, revised: revised };
}

/** 给 mpm_flywheel_state 的一行；没有可对账的题时说空串（负控：不凭空报一个数）。 */
export function deltaCalibrationLine(state) {
  const c = calibrateDelta(state);
  if (!c.n) return '';
  return '[校准·v0] δ自报 vs 之后被≥0.5回溯：n=' + c.n
    + '（只含被回溯过的题——未回溯的题无结果，有选择偏差） · 实际大改 ' + c.revised + '/' + c.n
    + ' · δ0 均值 ' + c.meanDelta0.toFixed(2)
    + ' · Brier ' + c.brier.toFixed(2) + '（把 δ0 当作"以后会被大幅改写"的风险；v0）';
}
