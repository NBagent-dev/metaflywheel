// ★P611 · 修订账（revision ledger）—— 双方立场变化的旧→新留痕。
//
// 为什么需要它：principal 会保留 supersededBy 的旧条，却没有"为什么改"的独立记录；
// 系统的变化散在 adopt / trials / policy 各处，没有一个可对照的"双边修订"视图。
// "共同演化"若不能被记下来，它就只剩修辞。
//
// 一条修订 = 谁（side=user|agent）· 哪个对象（key）· 旧→新（from→to）·
//            触发它的那句话/那件事（trigger）· 由谁确认（confirmedBy）。
// 不是"说服记分牌"：trigger 由改主意的一方自报；本模块不推断因果、不计分、不排榜。
//
// 硬约束（负控见 test/revisions.test.mjs）：
//   ① side 只能是 user / agent；key / from / to / trigger 必填；from === to 不算修订。
//   ② 只追加；没有关闭/改分；归并按 id，有界（REVISIONS_MAX）。
//   ③ 空账返回空串（快照负控：不凭空说"我改过"）。
//   ④ 自动捕获目前只有两处：principal 覆盖（用户侧，触发=该条 note）、
//      策略臂晋升（代理侧）；其余变化必须显式 mpm_revision add。
//   ⑤ 修订账不是意识/想要/体验的证据（红线）。

import { t } from './i18n.mjs';

export const REVISIONS_MAX = 300;
export const REVISION_SIDES = Object.freeze(['user', 'agent']);

function s(v) { return (v === undefined || v === null) ? '' : String(v).trim(); }
function clip(v, n) { const x = s(v); return x.length > n ? x.slice(0, n) : x; }
function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }

export function normalizeRevision(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const side = s(raw.side);
  if (REVISION_SIDES.indexOf(side) < 0) return null;
  const key = clip(raw.key, 120);
  const from = clip(raw.from, 600);
  const to = clip(raw.to, 600);
  const trigger = clip(raw.trigger, 600);
  if (!key || !from || !to || !trigger) return null;
  if (from === to) return null;   // 没变就不算修订（噪声=假证据）
  const confirmedBy = s(raw.confirmedBy) || side;
  if (REVISION_SIDES.indexOf(confirmedBy) < 0) return null;
  const at = num(raw.at, Date.now());
  return {
    id: s(raw.id) || ('R' + at.toString(36) + '-' + Math.random().toString(36).slice(2, 6)),
    at: at,
    side: side,
    key: key,
    from: from,
    to: to,
    trigger: trigger,
    confirmedBy: confirmedBy
  };
}

/** 追加一条修订；重复 id 拒绝。 */
export function recordRevision(list, entry) {
  const arr = Array.isArray(list) ? list.slice() : [];
  const rec = normalizeRevision(entry);
  if (!rec) return { list: arr, entry: null, reason: 'side / key / from / to / trigger required, side must be user|agent, from must differ from to' };
  if (arr.some(function (x) { return x && x.id === rec.id; })) return { list: arr, entry: null, reason: 'duplicate revision id' };
  arr.push(rec);
  arr.sort(function (x, y) { return (x.at || 0) - (y.at || 0) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0); });
  return { list: arr.length > REVISIONS_MAX ? arr.slice(-REVISIONS_MAX) : arr, entry: rec, reason: '' };
}

/** 按 id 归并、按时间排序、有界。 */
export function mergeRevisions(a, b) {
  const map = new Map();
  const take = function (x) {
    const rec = normalizeRevision(x);
    if (!rec) return;
    if (!map.has(rec.id)) map.set(rec.id, rec);
  };
  for (const x of (Array.isArray(a) ? a : [])) take(x);
  for (const x of (Array.isArray(b) ? b : [])) take(x);
  const out = Array.from(map.values());
  out.sort(function (x, y) { return (x.at || 0) - (y.at || 0) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0); });
  return out.length > REVISIONS_MAX ? out.slice(-REVISIONS_MAX) : out;
}

export function revisionById(list, id) {
  const key = s(id);
  return (Array.isArray(list) ? list : []).find(function (x) { return x && x.id === key; }) || null;
}

/** { total, user, agent } */
export function tallyRevisions(list) {
  const out = { total: 0, user: 0, agent: 0 };
  for (const raw of (Array.isArray(list) ? list : [])) {
    const e = normalizeRevision(raw);
    if (!e) continue;
    out.total += 1;
    out[e.side] = (out[e.side] || 0) + 1;
  }
  return out;
}

/** 快照里那一行；空账返回 ''。 */
export function revisionLine(state, limit, locale) {
  const all = (state && Array.isArray(state.revisions)) ? state.revisions : [];
  if (!all.length) return '';
  const tl = tallyRevisions(all);
  const n = (typeof limit === 'number' && limit > 0) ? limit : 2;
  const items = all.slice(-n).map(function (e) {
    return t('rv.item', {
      side: t('rv.side.' + e.side, null, locale),
      key: String(e.key).slice(0, 24),
      from: String(e.from).slice(0, 24),
      to: String(e.to).slice(0, 24)
    }, locale);
  }).join(' · ');
  return t('rv.head', { total: tl.total, user: tl.user, agent: tl.agent }, locale)
    + (items ? t('rv.tail', { items: items }, locale) : '');
}
