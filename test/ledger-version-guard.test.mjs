// P625：账本版本守卫——后写者不得覆盖先写者。
// 运行：node --test test/ledger-version-guard.test.mjs
//
// 为什么立这条判据：
//   `flywheel.json` 是**整份覆盖写**。两个写者（第二个宿主进程 / 外部脚本 / 并发 persist）
//   从同一版本出发时，旧 persist 无条件覆盖 ⇒ 先写者的改动被静默吞掉。
//   宿主 fs 契约提供 expected 守卫：`replaceIfVersion` / `createIfAbsent`，
//   在同一目标的串行锁下，过期者得到 `FS_STALE_VERSION`（或并发创建者 `FS_NOT_OBSERVED`）。
//   本文件的桩严格照契约实现这两条守卫（不是"随便失败一下"），因此：
//     ① 守卫生效时后写者被拒，同时先写者的内容仍在磁盘上；
//     ② 两个并发写者中恰好一个成功；
//     ③ 不支持 stat 的老服务桩保持无条件写（不误伤无版本能力的后端）；
//     ④ 没调用 ensureLoaded 的实例要落盘时，先载入磁盘账本，而不是用空状态覆盖它。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeStateMachine } from '../engine/modules/state.mjs';

const ROOT = 'C:/mf-version-ws';
const STATE = '/.mpm/flywheel.json';
const keyOf = (p) => 'ws://root' + p;

/** 与 dsh-fs 契约同形的版本化桩：stat 给 version，writeText 第三参数守版本。 */
function makeVersionedFs(opts = {}) {
  const store = new Map();     // targetKey -> { content, version }
  const dirs = new Map();
  let seq = 0;
  const T = (p) => ({ targetKey: 'ws://root' + p, displayPath: p });
  const stale = (code) => { const e = new Error(code); e.code = code; return e; };
  const fsSvc = {
    resolve: async (p) => T(String(p).replace(/^.*?(?=\/\.mpm)/, '')),
    readText: async (t) => {
      const e = store.get(t.targetKey);
      if (!e) throw new Error('FS_NOT_FOUND');
      return e.content;
    },
    writeText: async (t, content, expected) => {
      const prev = store.get(t.targetKey);
      if (expected) {
        if (expected.kind === 'createIfAbsent') {
          if (prev) throw stale('FS_NOT_OBSERVED');
        } else if (expected.kind === 'replaceIfVersion') {
          if (!prev || prev.version !== expected.version) throw stale('FS_STALE_VERSION');
        } else {
          throw new Error('unknown write intent: ' + expected.kind);
        }
      }
      seq += 1;
      const version = 'v' + seq;
      store.set(t.targetKey, { content: String(content), version });
      return {
        operation: prev ? 'update' : 'create', version,
        before: prev ? prev.content : null, after: String(content)
      };
    },
    listDir: async (t) => dirs.get(t.targetKey) || []
  };
  if (!opts.noStat) {
    fsSvc.stat = async (t) => {
      const e = store.get(t.targetKey);
      return e ? { version: e.version, type: 'file', size: e.content.length } : undefined;
    };
  }
  return {
    store, fsSvc,
    content: (p) => { const e = store.get(keyOf(p)); return e ? e.content : undefined; }
  };
}

function deps(fs) {
  return {
    fsSvc: fs.fsSvc, root: { current: ROOT }, policy: { workspaceRoot: ROOT },
    state: {
      seq: 0, problems: {}, sediments: [],
      patrol: { rounds: 0, lastAt: 0, lastReport: '' },
      measure: { samples: [], driftSignals: [] },
      constitution: { autonomy: true, grantedAt: 0, log: [], lastFireAt: 0 },
      valence: { events: [] }, narrations: []
    },
    bumpSnapRev: () => {}, gainOf: () => 0, adopted: {}, diag: {},
    ctx: { get: () => undefined, on: () => () => {}, timeout: () => {}, interval: () => {} }
  };
}
function machine(fs) {
  const e = deps(fs);
  return { e, sm: makeStateMachine(e) };
}

test('两个实例从同一版本出发：后写者被拒绝，先写者的改动不丢', async () => {
  const fs = makeVersionedFs();
  const A = machine(fs);
  A.e.state.problems.P001 = { id: 'P001', updatedAt: 1 };
  const a1 = await A.sm.persist();
  assert.equal(a1.ok, true, '首写应成功：' + JSON.stringify(a1));
  assert.equal(a1.operation, 'create', '首写必须是 create（createIfAbsent）');

  // B 在 A 第二次写之前载入：它记住的是 v1
  const B = machine(fs);
  await B.sm.ensureLoaded();
  assert.ok(B.e.state.problems.P001, 'B 必须载入 A 的账本');

  A.e.state.problems.P002 = { id: 'P002', updatedAt: 2 };
  const a2 = await A.sm.persist();
  assert.equal(a2.ok, true, '同一实例连续写必须成功：' + JSON.stringify(a2));

  B.e.state.problems.P003 = { id: 'P003', updatedAt: 3 };
  const b1 = await B.sm.persist();
  assert.equal(b1.ok, false, 'B 的版本已过期，必须拒绝而不是覆盖');
  assert.equal(b1.mode, 'conflict', '拒绝必须标成 conflict，而不是笼统的 failed');
  assert.ok(typeof b1.reason === 'string' && b1.reason.length > 0, '必须带可读原因');

  const disk = JSON.parse(fs.content(STATE));
  assert.ok(disk.problems.P002, '先写者 A 的改动必须保留');
  assert.ok(!disk.problems.P003, '后写者 B 的过期改动不得进入磁盘');
});

test('并发写：同一版本出发的两个写者恰好一个成功', async () => {
  const fs = makeVersionedFs();
  const A = machine(fs);
  A.e.state.problems.P001 = { id: 'P001', updatedAt: 1 };
  await A.sm.persist();

  const B = machine(fs);
  await B.sm.ensureLoaded();

  A.e.state.problems.P002 = { id: 'P002', updatedAt: 2 };
  B.e.state.problems.P003 = { id: 'P003', updatedAt: 3 };
  const [ra, rb] = await Promise.all([A.sm.persist(), B.sm.persist()]);

  assert.equal([ra, rb].filter((x) => x.ok).length, 1, '恰好一个写者成功：' + JSON.stringify([ra, rb]));
  assert.equal([ra, rb].filter((x) => x.mode === 'conflict').length, 1, '落败者必须是 conflict');
  const disk = JSON.parse(fs.content(STATE));
  const kept = (disk.problems.P002 ? 1 : 0) + (disk.problems.P003 ? 1 : 0);
  assert.equal(kept, 1, '磁盘上只能有赢家的那一个改动（不是两人都写进去，也不是谁都没写）');
});

test('首写：并发创建者只有一个能建账（createIfAbsent）', async () => {
  const fs = makeVersionedFs();
  const A = machine(fs);
  const B = machine(fs);
  A.e.state.problems.P001 = { id: 'P001', updatedAt: 1 };
  B.e.state.problems.P002 = { id: 'P002', updatedAt: 2 };
  const [ra, rb] = await Promise.all([A.sm.persist(), B.sm.persist()]);

  assert.equal([ra, rb].filter((x) => x.ok).length, 1, '一个建账成功，另一个被拒：' + JSON.stringify([ra, rb]));
  assert.equal([ra, rb].filter((x) => x.mode === 'conflict').length, 1, '并发创建失败者必须是 conflict');
  const disk = JSON.parse(fs.content(STATE));
  assert.equal(Object.keys(disk.problems).length, 1, '不得出现两个首写者先后建账、后者覆盖前者');
});

test('负控：无 stat 的老服务桩保持无条件写（不误伤无版本能力的后端）', async () => {
  const fs = makeVersionedFs({ noStat: true });
  const A = machine(fs);
  A.e.state.problems.P001 = { id: 'P001', updatedAt: 1 };
  const pr = await A.sm.persist();
  assert.equal(pr.ok, true, JSON.stringify(pr));
  assert.ok(String(fs.content(STATE)).includes('P001'));
});

test('未载入的实例要落盘：先载入磁盘账本，而不是用空状态覆盖它', async () => {
  const fs = makeVersionedFs();
  const A = machine(fs);
  A.e.state.problems.P001 = { id: 'P001', updatedAt: 1 };
  await A.sm.persist();

  // C 从未调用 ensureLoaded，直接 persist（模拟自动试次等早于首次工具调用的路径）
  const C = machine(fs);
  const pr = await C.sm.persist();
  assert.equal(pr.ok, true, '落盘应成功（自动先载入）：' + JSON.stringify(pr));
  assert.ok(C.e.state.problems.P001, 'C 的内存态必须已载入磁盘账本');
  const disk = JSON.parse(fs.content(STATE));
  assert.ok(disk.problems.P001, '磁盘账本 P001 不得被空状态覆盖');
});
