// P664 · 沉积退役要写在纸上：mpm_supersede 把 status 写回 markdown front matter。
// 只动四个元数据键（status/supersededBy/statusReason/statusAt），正文逐字节不动。
// 旧代码自证：把 HEAD 版 tools.mjs 放进临时副本，④⑤⑥ 红（旧工具不碰文件、报告没有「已同步 front matter」）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyStatusToMarkdown } from '../engine/modules/sediment-status.mjs';
import { makeTools } from '../engine/modules/tools.mjs';

function tool(tools, name) {
  const t = tools.find(function (x) { return x && x.name === name; });
  assert.ok(t, 'tool not registered: ' + name);
  return t;
}

/** front matter 收尾 --- 之后的全部内容（含空行与换行）。 */
function bodyAfterFrontMatter(md) {
  const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(md);
  assert.ok(m, 'sample must have front matter: ' + md.slice(0, 40));
  return md.slice(m[0].length);
}

const MD1 = [
  '---',
  'id: P1-M1',
  'title: First deposit',
  'problem: demo one',
  'tags: [a]',
  'depositedAt: 2026-01-01T00:00:00.000Z',
  '---',
  '',
  'BODY line 1',
  'BODY line 2',
  ''
].join('\n');

const MD2 = [
  '---',
  'id: P2-M2',
  'title: Second deposit',
  'problem: demo two',
  'tags: []',
  'depositedAt: 2026-01-02T00:00:00.000Z',
  '---',
  '',
  'SECOND BODY',
  ''
].join('\n');

const AT = Date.parse('2026-01-02T03:04:05.000Z');
const META = { status: 'superseded', supersededBy: 'P2-M2', reason: '新证据推翻旧结论', at: AT };

test('① 纯函数：只追加四个状态键；其余 front matter 行与正文逐字节不动', () => {
  const out = applyStatusToMarkdown(MD1, META);
  assert.ok(out.includes('status: superseded\nsupersededBy: P2-M2\nstatusReason: 新证据推翻旧结论\nstatusAt: 2026-01-02T03:04:05.000Z\n---\n'), out);
  for (const line of ['id: P1-M1', 'title: First deposit', 'problem: demo one', 'tags: [a]', 'depositedAt: 2026-01-01T00:00:00.000Z']) {
    assert.ok(out.includes(line), '原有 front matter 行丢失：' + line);
  }
  assert.equal(bodyAfterFrontMatter(out), bodyAfterFrontMatter(MD1), 'body must be byte-identical');
});

test('② 幂等：同一 meta 应用两次结果相同；active 清掉 supersededBy；refuted 不带 supersededBy', () => {
  const once = applyStatusToMarkdown(MD1, META);
  assert.equal(applyStatusToMarkdown(once, META), once, 'second application must be identical');

  const active = applyStatusToMarkdown(once, { status: 'active', reason: '恢复现役', at: AT + 1000 });
  assert.ok(active.includes('status: active'), active);
  assert.ok(!/^supersededBy:/m.test(active), 'active must drop supersededBy');
  assert.equal(bodyAfterFrontMatter(active), bodyAfterFrontMatter(MD1));

  const refuted = applyStatusToMarkdown(MD1, { status: 'refuted', supersededBy: 'P9-M9', reason: '被证据否证', at: AT });
  assert.ok(refuted.includes('status: refuted'));
  assert.ok(!/^supersededBy:/m.test(refuted), 'refuted must not carry supersededBy');
});

test('③ 无 front matter 的旧文件：前置元数据块，原文逐字节保留；CRLF 正文保持 CRLF', () => {
  const plain = 'line one\nline two\n';
  const pre = applyStatusToMarkdown(plain, { status: 'refuted', reason: 'legacy', at: '2026-01-03T00:00:00.000Z' });
  assert.ok(pre.startsWith('---\nstatus: refuted\nstatusReason: legacy\nstatusAt: 2026-01-03T00:00:00.000Z\n---\n\n'));
  assert.ok(pre.endsWith('\n---\n\n' + plain), 'original text must be preserved verbatim as body');

  const crlf = MD1.replace(/\n/g, '\r\n');
  const outCrlf = applyStatusToMarkdown(crlf, { status: 'superseded', supersededBy: 'P2-M2', reason: 'crlf' });
  assert.ok(outCrlf.includes('\r\nstatus: superseded\r\n'));
  assert.equal(bodyAfterFrontMatter(outCrlf), bodyAfterFrontMatter(crlf), 'CRLF body must be untouched');
  assert.ok(!/[^\r]\n/.test(outCrlf), 'no bare LF may appear in a CRLF document');
});

function makeDeps(files, opts) {
  const o = opts || {};
  const state = {
    sediments: [
      { id: 'P1-M1', title: 'First deposit', path: 'C:/fake-root/.mpm/deposits/P1.md', status: 'active', depositedAt: 1 },
      { id: 'P2-M2', title: 'Second deposit', path: 'C:/fake-root/.mpm/deposits/P2.md', status: 'active', depositedAt: 2 }
    ]
  };
  const deps = {
    state: state,
    persist: async function () { return o.persistFail ? { ok: false, reason: 'conflict' } : { ok: true }; },
    fsSvc: {
      resolve: async function (p) { return p; },
      readText: async function (p) {
        if (!files.has(p)) { const e = new Error('ENOENT: ' + p); e.code = 'ENOENT'; throw e; }
        return files.get(p);
      },
      writeText: async function (p, c) {
        if (o.writeFail) throw new Error('disk full');
        files.set(p, c);
        return true;
      }
    }
  };
  return { state: state, deps: deps };
}

const P1 = 'C:/fake-root/.mpm/deposits/P1.md';
const P2 = 'C:/fake-root/.mpm/deposits/P2.md';

test('④ 工具层：mpm_supersede 同时改账本与该文件的 front matter；另一份文件不动；可恢复 active', async () => {
  const files = new Map([[P1, MD1], [P2, MD2]]);
  const mk = makeDeps(files);
  const tools = makeTools(mk.deps);
  const sup = tool(tools, 'mpm_supersede');

  let r = await sup.execute({ sedimentId: 'P1-M1', status: 'superseded', bySedimentId: 'P2-M2', reason: '被 P2-M2 取代：新证据' }, {});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(String(r.report), /已同步 front matter/, String(r.report));
  assert.equal(mk.state.sediments[0].status, 'superseded');
  assert.equal(mk.state.sediments[0].supersededBy, 'P2-M2');
  const f1 = files.get(P1);
  assert.ok(f1.includes('status: superseded'), f1.slice(0, 200));
  assert.ok(f1.includes('supersededBy: P2-M2'), f1.slice(0, 200));
  assert.ok(f1.includes('statusReason: 被 P2-M2 取代：新证据'), f1.slice(0, 300));
  assert.equal(bodyAfterFrontMatter(f1), bodyAfterFrontMatter(MD1), 'body must be byte-identical after tool write');
  assert.equal(files.get(P2), MD2, 'the other deposit file must be untouched');

  r = await sup.execute({ sedimentId: 'P1-M1', status: 'active', reason: '恢复现役' }, {});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(String(r.report), /已同步 front matter/);
  assert.ok(files.get(P1).includes('status: active'));
  assert.ok(!/^supersededBy:/m.test(files.get(P1)), 'restored file must drop supersededBy');
  assert.equal(mk.state.sediments[0].supersededBy, undefined);
  assert.equal(bodyAfterFrontMatter(files.get(P1)), bodyAfterFrontMatter(MD1));
});

test('⑤ 写文件失败：账本仍是新状态，文件不动，报告如实写「⚠ markdown 状态未写入」', async () => {
  const files = new Map([[P1, MD1], [P2, MD2]]);
  const mk = makeDeps(files, { writeFail: true });
  const tools = makeTools(mk.deps);
  const sup = tool(tools, 'mpm_supersede');
  const r = await sup.execute({ sedimentId: 'P1-M1', status: 'superseded', bySedimentId: 'P2-M2', reason: '写盘失败用' }, {});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(mk.state.sediments[0].status, 'superseded', 'ledger must stay updated');
  assert.equal(files.get(P1), MD1, 'file must be unchanged on write failure');
  assert.ok(String(r.report).includes('⚠ markdown 状态未写入：'), String(r.report));
  assert.ok(String(r.report).includes('disk full'), String(r.report));
});

test('⑥ 账本落盘未确认：不写文件（不让文件跑在账本前面），报告同时说明两件事', async () => {
  const files = new Map([[P1, MD1], [P2, MD2]]);
  const mk = makeDeps(files, { persistFail: true });
  const tools = makeTools(mk.deps);
  const sup = tool(tools, 'mpm_supersede');
  const r = await sup.execute({ sedimentId: 'P1-M1', status: 'superseded', bySedimentId: 'P2-M2', reason: '落盘失败用' }, {});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(files.get(P1), MD1, 'file must not be written when the ledger was not persisted');
  assert.ok(String(r.report).includes('⚠ markdown 状态未写入：账本落盘未确认'), String(r.report));
});
