// P648 · Test helper: locate the local ledger without a hard-coded machine path.
//
// Why this exists: 44 of 486 tests failed on any machine that was not the author's
// (measured 2027-01-01: 442 pass / 44 fail), because test files and helper scripts
// read absolute paths under the author's Windows profile — paths that exist only here.
//
// Rules (the same ones the product uses for its own ledger):
//   1. MPM_LEDGER=<path to flywheel.json> if it exists
//   2. otherwise <repo>/.mpm/flywheel.json, or <repo>/../.mpm/flywheel.json
//      (the layout used in development: workspace/.mpm plus workspace/metaflywheel)
// No general upward search: a stray ~/.mpm/flywheel.json was found to hide the fact
// that a copy has no workspace of its own. If none of the three exists, tests that
// need real data must call t.skip(reason): a missing ledger is a missing input,
// not a passing assertion.
//
// REPO is computed from this module's own URL, never from an absolute string.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function findLedger() {
  const env = process.env.MPM_LEDGER;
  if (env && fs.existsSync(env)) return path.resolve(env);
  const candidates = [
    path.join(REPO, '.mpm', 'flywheel.json'),
    path.join(path.dirname(REPO), '.mpm', 'flywheel.json')
  ];
  for (const p of candidates) if (fs.existsSync(p)) return p;
  return null;
}

/** A file that lives next to the ledger (triggers.json, unforeseen.json, ...), or null. */
export function ledgerFile(name) {
  const ledger = findLedger();
  return ledger ? path.join(path.dirname(ledger), name) : null;
}

/** The message used when a test or a helper script has no local ledger to read. */
export function needsLedger(what) {
  return 'needs a local MPM ledger for ' + what
    + ' — set MPM_LEDGER=<workspace>/.mpm/flywheel.json, or put the repository in a workspace that has .mpm/flywheel.json';
}
