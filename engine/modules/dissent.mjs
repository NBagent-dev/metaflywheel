// ★P611 · 异议账（dissent ledger）—— 代理对用户的有根据的反对。
//
// 为什么需要它：现有的 hits 是"用户说过什么 → 引擎用它约束代理"，方向只有一个：
// 用户 → 代理。principal 只记录用户单方面的表态。没有任何结构让**代理对用户**
// 提出一个可追溯的立场。于是"伙伴"只剩"服从 + 记得"。
//
// 一条异议不是欠账，也不是"命中"：
//   · topic      争点（一句话）
//   · stance     代理的立场
//   · grounds    依据（沉积 ID / principal / 证据）
//   · alternative 替代方案（不是只说"不"，还要给路）
//   · falsifier  什么能改变它的想法（可修正性，防止把它变成固执）
//   · outcome    用户回应后的结算：accepted | overridden | compromised | withdrawn
//
// 硬约束（每条都有负控，见 test/dissent.test.mjs）：
//   ① 五件必填，缺一不建；空话不是立场。
//   ② 只有 open / closed；closed 不可重开、不可改 outcome / resolution（审计不可篡改）。
//   ③ 用户拥有最终否决：`overridden` 是合法结果——它必须被记，不是被隐藏。
//   ④ 这不是意识、想要或内在体验的证据（红线；docs/co-evolution.*）。
//   ⑤ 有界（DISSENT_MAX）、归并、排序稳定；空账返回空串（快照负控：不凭空说"我有异议"）。

import { t } from './i18n.mjs';

export const DISSENT_MAX = 200;
export const DISSENT_OUTCOMES = Object.freeze(['accepted', 'overridden', 'compromised', 'withdrawn']);

function s(v) { return (v === undefined || v === null) ? '' : String(v).trim(); }
function clip(v, n) { const x = s(v); return x.length > n ? x.slice(0, n) : x; }
function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }

/** 严格规范化：五件必填缺一返回 null；未带合法关闭信息的一律保持 open。 */
export function normalizeDissent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const topic = clip(raw.topic, 120);
  const stance = clip(raw.stance, 400);
  const grounds = clip(raw.grounds, 1000);
  const alternative = clip(raw.alternative, 500);
  const falsifier = clip(raw.falsifier, 500);
  if (!topic || !stance || !grounds || !alternative || !falsifier) return null;
  const at = num(raw.at, Date.now());
  const outcome = s(raw.outcome);
  const resolution = clip(raw.resolution, 800);
  const closed = raw.status === 'closed'
    && DISSENT_OUTCOMES.indexOf(outcome) >= 0 && resolution.length > 0;
  return {
    id: s(raw.id) || ('D' + at.toString(36) + '-' + Math.random().toString(36).slice(2, 6)),
    at: at,
    topic: topic,
    stance: stance,
    grounds: grounds,
    alternative: alternative,
    falsifier: falsifier,
    status: closed ? 'closed' : 'open',
    closedAt: closed ? num(raw.closedAt, at) : null,
    outcome: closed ? outcome : null,
    resolution: closed ? resolution : ''
  };
}

/** 开一条异议；重复 id 拒绝。 */
export function openDissent(list, entry) {
  const arr = Array.isArray(list) ? list.slice() : [];
  const rec = normalizeDissent(Object.assign({}, entry, { status: 'open', outcome: null, resolution: '', closedAt: null }));
  if (!rec) return { list: arr, entry: null, reason: 'topic / stance / grounds / alternative / falsifier are all required' };
  if (arr.some(function (x) { return x && x.id === rec.id; })) return { list: arr, entry: null, reason: 'duplicate dissent id' };
  arr.push(rec);
  return { list: arr.length > DISSENT_MAX ? arr.slice(-DISSENT_MAX) : arr, entry: rec, reason: '' };
}

/** 结算一条异议。outcome 与 resolution 都必填；已关闭不可再改。 */
export function closeDissent(list, id, closure) {
  const arr = Array.isArray(list) ? list.slice() : [];
  const key = s(id);
  const i = arr.findIndex(function (x) { return x && x.id === key; });
  if (i < 0) return { list: arr, entry: null, reason: 'dissent not found: ' + key };
  if (arr[i].status === 'closed') return { list: arr, entry: null, reason: 'dissent is already closed (outcome is immutable)' };
  const outcome = s(closure && closure.outcome);
  const resolution = clip(closure && closure.resolution, 800);
  if (DISSENT_OUTCOMES.indexOf(outcome) < 0) {
    return { list: arr, entry: null, reason: 'outcome must be one of: ' + DISSENT_OUTCOMES.join(' | ') };
  }
  if (!resolution) return { list: arr, entry: null, reason: 'resolution is required (the user response or the new evidence)' };
  const at = num(closure && closure.at, Date.now());
  const rec = normalizeDissent(Object.assign({}, arr[i], { status: 'closed', outcome: outcome, resolution: resolution, closedAt: at }));
  if (!rec || rec.status !== 'closed') return { list: arr, entry: null, reason: 'could not close dissent' };
  const out = arr.slice();
  out[i] = rec;
  return { list: out, entry: rec, reason: '' };
}

/** 按 id 归并；closed 永远压过 open（重启不得把已回应的异议变回未回应）。 */
export function mergeDissents(a, b) {
  const map = new Map();
  const take = function (x) {
    const rec = normalizeDissent(x);
    if (!rec) return;
    const prev = map.get(rec.id);
    if (!prev) { map.set(rec.id, rec); return; }
    if (prev.status !== 'closed' && rec.status === 'closed') map.set(rec.id, rec);
  };
  for (const x of (Array.isArray(a) ? a : [])) take(x);
  for (const x of (Array.isArray(b) ? b : [])) take(x);
  const out = Array.from(map.values());
  out.sort(function (x, y) { return (x.at || 0) - (y.at || 0) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0); });
  return out.length > DISSENT_MAX ? out.slice(-DISSENT_MAX) : out;
}

export function dissentById(list, id) {
  const key = s(id);
  return (Array.isArray(list) ? list : []).find(function (x) { return x && x.id === key; }) || null;
}

export function openDissents(list) {
  return (Array.isArray(list) ? list : []).filter(function (x) { return x && x.status === 'open'; });
}

/** { total, open, closed, outcomes: { accepted, overridden, compromised, withdrawn } } */
export function tallyDissents(list) {
  const out = { total: 0, open: 0, closed: 0, outcomes: { accepted: 0, overridden: 0, compromised: 0, withdrawn: 0 } };
  for (const raw of (Array.isArray(list) ? list : [])) {
    const e = normalizeDissent(raw);
    if (!e) continue;
    out.total += 1;
    if (e.status === 'closed') {
      out.closed += 1;
      out.outcomes[e.outcome] = (out.outcomes[e.outcome] || 0) + 1;
    } else {
      out.open += 1;
    }
  }
  return out;
}

/** 快照里那一行；空账返回 ''（负控：不凭空说"我有异议"）。 */
export function dissentLine(state, limit, locale) {
  const all = (state && Array.isArray(state.dissents)) ? state.dissents : [];
  if (!all.length) return '';
  const tl = tallyDissents(all);
  const n = (typeof limit === 'number' && limit > 0) ? limit : 3;
  const open = openDissents(all);
  let out = t('ds.head', {
    open: tl.open, closed: tl.closed,
    accepted: tl.outcomes.accepted, overridden: tl.outcomes.overridden,
    compromised: tl.outcomes.compromised, withdrawn: tl.outcomes.withdrawn
  }, locale);
  if (open.length) {
    out += t('ds.open', {
      items: open.slice(-n).map(function (e) {
        return t('ds.item', { stance: String(e.stance).slice(0, 36), topic: String(e.topic).slice(0, 26) }, locale);
      }).join(' · ')
    }, locale);
  }
  return out;
}
