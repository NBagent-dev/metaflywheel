// P610 · DSH 0.4.0-alpha.2 迁移判据：计时服务键从 timer 改为 std:timer。
//
// 为什么立这条判据（2026-12-27 实机）：重启后 mpm_* 工具全部消失，账本 6 小时不再落盘。
// 查证：插件条目 enabled=true 但 fiberPhase 永远 pending；宿主服务目录里只有 std:timer，
// 而 host.js 的 inject 还写着旧键 timer。升级指南 v0.4.0-alpha.2/cordis-std-timer 明确：
//   「timer 服务键现在是 std:timer；注入 timer 的插件不再激活」
//   「ctx.timeout()/ctx.interval() 仍混入 ctx，但调用插件必须注入 std:timer」
// 这类故障不会让任何现有判据变红：模块照常可 import、apply 也照常导出——只有运行中的
// Loader 会让它停在 pending。所以判据必须直接钉住源码里的注入键。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const HOST_FILE = path.join(ROOT, 'engine', 'host.js');
const HOST = fs.readFileSync(HOST_FILE, 'utf8');
const MODULES = path.join(ROOT, 'engine', 'modules');

function parseInject(src) {
  const m = src.match(/export const inject\s*=\s*(\[[^\]]*\]);/);
  assert.ok(m, '找不到 inject 数组——判据锚点失效');
  return JSON.parse(m[1]);
}

function checkInject(keys) {
  const problems = [];
  if (!Array.isArray(keys)) return ['inject 不是数组'];
  if (keys.indexOf('std:timer') < 0) problems.push('缺少 std:timer（DSH 0.4.0-alpha.2 起的计时服务键）');
  if (keys.indexOf('timer') >= 0) problems.push('仍含旧键 timer：插件会停在 pending，mpm_* 工具全部不注册');
  return problems;
}

test('① host.js 的 inject 用 std:timer，且仍声明其余四个服务', () => {
  const keys = parseInject(HOST);
  assert.deepEqual(checkInject(keys), []);
  for (const s of ['systemPrompt', 'tools', 'fs', 'sandboxPolicy']) {
    assert.ok(keys.indexOf(s) >= 0, '缺少必要注入：' + s);
  }
});

test('② 负控：把 std:timer 换回 timer ⇒ 判据必须检出（不是恒真）', () => {
  assert.ok(HOST.indexOf('"std:timer"') >= 0, '替换锚点失效：host.js 里没有 std:timer');
  const old = HOST.replace('"std:timer"', '"timer"');
  assert.notEqual(old, HOST);
  const problems = checkInject(parseInject(old));
  assert.ok(problems.length >= 1, '旧键 timer 未被检出');
  assert.ok(problems.some(function (p) { return p.indexOf('pending') >= 0; }));
});

test('③ 引擎不直接读 ctx.timer（0.4.0-alpha.2 已移除；混入的 ctx.timeout/ctx.interval 可用）', () => {
  const files = [HOST_FILE].concat(
    fs.readdirSync(MODULES).filter(function (f) { return f.endsWith('.mjs'); }).map(function (f) { return path.join(MODULES, f); })
  );
  const hits = [];
  for (const f of files) {
    const txt = fs.readFileSync(f, 'utf8');
    if (/\bctx\.timer\b/.test(txt)) hits.push(path.relative(ROOT, f));
  }
  assert.deepEqual(hits, [], '这些文件直接读 ctx.timer：' + hits.join('、'));
  assert.ok(fs.readFileSync(path.join(MODULES, 'events.mjs'), 'utf8').indexOf('ctx.interval(') >= 0,
    '计时混入方法的使用点消失——巡检定时器可能被误删');
});
