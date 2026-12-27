// L3 · Frozen acceptance verifiers — the scorer is fixed before the trial, and tampering is detectable.
//
// Why: every existing check in this repo was written by the same agent whose work it checks, and the
// judge files themselves are editable. An RL loop over self-written rewards learns to satisfy the
// author of the reward. A verifier is a pre-registration: a set of acceptance files with fixed
// SHA-256, frozen before the trial starts. Later only their hashes are compared.
//
// Contract (tested in test/verifiers.test.mjs):
//   · normalizeVerifier requires id + ≥1 file; every sha256 must be 64 hex; duplicate paths rejected.
//   · verifierDigest is order-independent (files sorted) and changes when id / command / any hash changes.
//   · checkFrozen(verifier, actual) reports every missing and every mismatched file; never "mostly ok".
//   · This module does not run commands and does not write files — it only compares hashes.

import crypto from 'node:crypto';

export const SHA256_RE = /^[0-9a-f]{64}$/i;

function s(v) { return (v === undefined || v === null) ? '' : String(v).trim(); }
function clip(v, n) { const x = s(v); return x.length > n ? x.slice(0, n) : x; }

export function sha256Hex(text) {
  return crypto.createHash('sha256').update(String(text === undefined || text === null ? '' : text), 'utf8').digest('hex');
}

/**
 * Normalize a verifier record. Files are sorted by path (canonical order).
 * @returns {object|null} null when id/files are invalid — strict on purpose: a bad record is not a verifier.
 */
export function normalizeVerifier(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = clip(raw.id, 80);
  if (!id) return null;
  const src = Array.isArray(raw.files) ? raw.files : [];
  if (!src.length) return null;
  const files = [];
  const seen = new Set();
  for (const f of src) {
    if (!f || typeof f !== 'object') return null;
    const path = clip(f.path, 300);
    const hash = s(f.sha256).toLowerCase();
    if (!path || !SHA256_RE.test(hash)) return null;
    if (seen.has(path)) return null;
    seen.add(path);
    files.push({ path: path, sha256: hash });
  }
  files.sort(function (a, b) { return a.path < b.path ? -1 : a.path > b.path ? 1 : 0; });
  return {
    id: id,
    files: files,
    command: clip(raw.command, 500),
    description: clip(raw.description, 300),
    createdAt: (typeof raw.createdAt === 'number' && isFinite(raw.createdAt)) ? raw.createdAt : Date.now()
  };
}

/** SHA-256 over the canonical form of (id, command, files). Description / createdAt are not frozen. */
export function verifierDigest(raw) {
  const v = normalizeVerifier(raw);
  if (!v) return '';
  const canonical = JSON.stringify({ id: v.id, command: v.command, files: v.files });
  return sha256Hex(canonical);
}

/**
 * Compare a frozen verifier against currently observed hashes.
 * @param {object} raw frozen verifier
 * @param {object} actualHashes { [path]: '64-hex' } or { [path]: null } for unreadable files
 * @returns {{ok:boolean, checked:number, missing:string[], mismatched:Array<{path,expected,actual}>}}
 */
export function checkFrozen(raw, actualHashes) {
  const v = normalizeVerifier(raw);
  if (!v) return { ok: false, checked: 0, missing: [], mismatched: [], reason: 'invalid verifier' };
  const actual = (actualHashes && typeof actualHashes === 'object') ? actualHashes : {};
  const missing = [];
  const mismatched = [];
  for (const f of v.files) {
    const got = actual[f.path];
    if (got === undefined || got === null || s(got) === '') { missing.push(f.path); continue; }
    const g = s(got).toLowerCase();
    if (g !== f.sha256) mismatched.push({ path: f.path, expected: f.sha256, actual: g });
  }
  return {
    ok: missing.length === 0 && mismatched.length === 0,
    checked: v.files.length,
    missing: missing,
    mismatched: mismatched
  };
}
