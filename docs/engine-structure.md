# 引擎模块结构（2026-12-27 实测）

> 状态：当前快照，取自 `b00f646` 之后的工作树；2027-01-01（P625）更新 `state.mjs` / `i18n.mjs` 行数与版本守卫说明。行数按文件物理行计（含空行）。
> 旧版（2026-09-06「P079 重构 · 十轮达成态」）已过时，其原文要点保留在文末「历史快照」。

## 入口与挂载

- 包入口 `engine/host.js`（487 行），导出 `name = "mpm-flywheel"`、`inject`、`apply(ctx)`。
- `inject = ["systemPrompt", "tools", "fs", "sandboxPolicy", "std:timer"]`；缺任一服务会在启动时报错或永久 pending，宿主升级时服务改名（如 `timer` → `std:timer`）须同步。
- 两种挂载形态共用同一个模块：DSH bundle（`package.json` → `dsh.bundle.patch` → `cordis.patch.yml` 插入 `mpm-flywheel` 行，行 `name` 为包名 `metaflywheel`，经包 main 解析）或 `file://` 行直接指向 `engine/host.js`。安装细节见 [install.zh-CN.md](install.zh-CN.md)。
- 引擎是**宿主编排行**而非独立进程：模块在宿主启动时加载一次，改磁盘文件不会影响正在运行的进程；生效需要重启宿主。运行副本（如 `~/.dsh/mpm/engine/`）由 `engine-sync` 判据看守，必须与仓库 `engine/` 一致。

## `apply(ctx)` 的装配顺序

1. 建立内存 `state`（`seq`、`problems`、`sediments`、`patrol`、`measure`、`constitution`、`valence`、`narrations`、`trials`、`reentries`、`policy`、`dissents`、`revisions` 及恢复字段）。
2. 取宿主服务 `fs`、`sandboxPolicy`；在状态机之前先声明 `root`、`adopted`、`perception`、`lastActive`（恢复代码依赖它们，声明顺序曾是静默失效的根因）。
3. `makeStateMachine(...)`：返回 `ensureLoaded`、`persist`、`adoptRoot`、`remapForeignSediments`、`norm`，并解析初始沉积根。状态以原子方式写盘，保留上一版 `.bak`；`persist()` 先 `ensureLoaded()`，写入带宿主 fs 的版本守卫（`replaceIfVersion` / `createIfAbsent`，P625），过期写返回 `conflict` 而不覆盖。
4. 宿主闭包工具：`newProblem`、`touch`、`citeSediments`（沉积引用自动计数）、`gainOf`（增益 A_k）、`snapshot`（按 `snapRev` 记忆化）。
5. 边界守卫：`toolsSvc.guard(makeBoundaryGuard(...))`，账外调用达到 `BLOCK_THRESHOLD = 12` 时硬阻断，自 6 起在快照中警告；`tools` 服务缺失时降级为仅快照警告。
6. `makeTools(deps)` 构建 26 个 `mpm_*` 工具并逐个 `ctx.tools.register`；处理器由依赖注入拿到宿主闭包。
7. `ctx.provide('mpmFlywheel', { snapshot })`：可选客户端视图的动态只读数据面。
8. 运行期自陈：`discoverEngineFiles(...)` 发现引擎文件清单，`makeRunStamp` 记录启动时刻，`evaluateRunStamp` 检测「陈旧运行」并打印告警。
9. 系统提示两段：`systemPrompt.section('mpm:methodology', order 150)` 为静态协议；`systemPrompt.context('mpm:self', order 151)` 每次装配实时渲染动态自我快照。
10. `deliberate(sigList, nowMs)`：自主发动审议——`constitution.autonomy` 开启、2 小时内活跃会话（温热）、45 分钟节流、全量入账；通过 `agents.followup` 以 `source.kind = "plugin:mpm-flywheel"` 向自己投递消息。
11. 钩子 `ctx.on('tools/pre-execute')`：读 `.mpm/preaction.rules.json`，叠加委托人的思考方式与未核清单 → `deny / ask / hint`；规则表的 hint/ask 命中与 principal 命中同账记入 `hits`（规则键 `规则:<id>`，无 id 时 `规则:<tool>:<contains>`；同一键在处置前合并）；`deny` 的 verdict 不在 hits 值域（只有 hint/ask）⇒ 只计数并返回理由，不入 hits；登记类工具（`mpm_*` 前缀）豁免；全程 fail-open。计数（hint/ask/deny/injectFail/failOpen）与 `off` 停用开关经 `preAction` 顶层字段随账本持久化并恢复（P666；旧账本缺字段则从 0 起，`off` 为粘性）。判据：`test/rule-hits.test.mjs`、`test/hits.test.mjs`、`test/preaction-persist.test.mjs`。
12. 钩子 `ctx.on('tools/post-execute')`：`failureToAction` 分类失败 → `triggers.json` 查教训 → `chooseLessonArm` 选渲染臂（`lesson-full` / `lesson-compact`）→ `renderTrigger` 注入结果；同一调用链上由 `recordToolOutcome` 自动开/关试次；整段 fail-open。
13. `makePatrol(...)` + `attachEventFaces(...)`：20 分钟巡检（陈旧题、陈旧沉积、增益、落盘）、`tools/result` 计代谢代价与漂移检测、`inbox` / `agent/created` 感知、巡检定时器调度。

## 模块清单（39 个 `.mjs`）

`engine/modules/` 下另有若干 `*.bak*` 历史备份，不被任何模块 import，不计入结构。

### 内核、工具与事件

| 模块 | 行数 | 职责 |
|---|---:|---|
| `state.mjs` | 518 | 状态生命周期：`persist`（版本守卫与冲突拒绝）、`ensureLoaded`、沉积根解析与迁移、旧字段回填（含 settled 迁移）、`reentries` 归并 |
| `core.mjs` | 90 | 纯逻辑：`buildSnapshot`、`directiveText`、`fmtProblem`；`directiveText` 选下一题时跳过 `parked` / `open` / `settled`（P667，P047 终态），C 题另有「有沉积或超 24h」的退出条件 |
| `util.mjs` | 44 | 常量与纯工具：阶段名、`phiOf`、`bigrams`、`revisionOf`、`relAgo` |
| `tools.mjs` | 1714 | `makeTools(deps)`：`mkTool` 工厂 + 26 个 `mpm_*` 工具处理器（含 `mpm_reentry`）与参数校验 |
| `i18n.mjs` | 897 | 输出层语言切换：工具名与参数的英文词条；认知遗体不翻译 |
| `events.mjs` | 195 | 事件面：`tools/result` 监听、`inbox` 与会话启动感知（`agent/created`）、巡检定时器调度 |
| `events-log.mjs` | 110 | 事件日志：增量、可回放的 `events.jsonl` |

### 提示、检索与行动知识

| 模块 | 行数 | 职责 |
|---|---:|---|
| `selfsnap.mjs` | 299 | 动态自我快照渲染：在轮身份、记忆、因材施教、检索、效价、议程、采用回流、运行期自陈 |
| `retrieval.mjs` | 134 | 检索小脑：bigram 相似度双通道（沉积索引缓存 + 已结题语料现算） |
| `retrieval-weights.mjs` | 103 | 检索三项加权：相关性、新近度、重要性（可复跑度量在 `rank-eval`） |
| `rank-eval.mjs` | 123 | 以 adopt 为真值的排序度量，判断加权是否把有用沉积排上来 |
| `sediment-index.mjs` | 87 | 离线词面索引的构建与校验（`.mpm/index/sediments.json`） |
| `sediment-status.mjs` | 87 | 沉积状态：`active / superseded / refuted`（纯函数） |
| `sediment-enrich.mjs` | 91 | 富化侧车：给旧沉积追加检索关键词与别名，不改原文 |
| `triggers.mjs` | 219 | 动作级失败教训：`failureToAction`、`lookUp`、`renderTrigger`（完整/紧凑）、`chooseLessonArm` |
| `preaction.mjs` | 89 | 行动前检索规则表的规范化与判定（`allow / hint / ask / deny`） |

### 治理、节律与度量

| 模块 | 行数 | 职责 |
|---|---:|---|
| `guard.mjs` | 21 | 边界硬门禁：账外调用阈值阻断（M2 总账原则） |
| `hits.mjs` | 281 | 命中回流：记录命中与判决、`dispose` 清账、未处置统计 |
| `agenda.mjs` | 179 | 内生议程（L2）：由账本状态生成工作建议——零引用沉积、未清命中、未核等。零引用 = 沉积 ≥14 天且 `cites===0`；被新题引用（`newProblem` 的 `citeSediments` 记入 `appliedSediments`，`mpm_evoke` 同样）即 `cites++` 并退出议程 ⇒ **自动轮转**（P668 取证：407→403，议程换下一批）；它不是待办债，没有 ack/TTL。判据：`test/agenda-rotation.test.mjs` |
| `agenda-weights.mjs` | 109 | 议程权重的唯一真源与贡献占比诊断 |
| `patrol.mjs` | 264 | 巡检主体：20 分钟清点、陈旧检测、A_k、宪法复审与落盘 |
| `heartbeat.mjs` | 113 | 生命体征卡：把散在各模块的量合成一张卡 |
| `rhythm.mjs` | 125 | 节律自我设定：陈旧阈值、发动节流、静默时段（有界、可见、可回退） |
| `runstamp.mjs` | 227 | 运行期自陈：发现引擎文件清单、记录 `bootAt`/PID、评估「陈旧运行」 |
| `valence.mjs` | 55 | R1 效价账本：事件到效价的映射与指数衰减和 |
| `awareness.mjs` | 197 | 意识代理指标面板：只报告可测项，不主张意识 |
| `rot-metrics.mjs` | 133 | 按年龄分层的兑现率（度量记忆腐坏） |

### 双向共同演化与账目

| 模块 | 行数 | 职责 |
|---|---:|---|
| `principal.mjs` | 176 | 委托人的思考方式：条目存储、时间戳覆盖、`consultPrincipal` 判决 |
| `unknowns.mjs` | 121 | 未核清单：只提示、永不拦；核销必须带证据 |
| `dissent.mjs` | 154 | 异议账：代理对用户的有根据的反对（未回应 / 已关闭） |
| `revisions.mjs` | 112 | 修订账：双方立场的旧→新留痕 |
| `adopt.mjs` | 119 | 采用账：动手前检索并真的采用沉积，必填 `forWhat` 与反事实 `withoutIt` |
| `reentry.mjs` | 165 | 回流事件账本：`t/m/a/c/o` 的第一等记录；外生来源关闭；只读审计历史字段断点 |
| `promise.mjs` | 257 | 承诺-履行求值：`awakenWhen` 的 `after:/cites:/epsilon:/exists:/user:reply` 可机械求值 |
| `unforeseen.mjs` | 82 | 意外与类型账（`.mpm/unforeseen.json`） |

### L3 外循环

| 模块 | 行数 | 职责 |
|---|---:|---|
| `trials.mjs` | 155 | 试次账本：一次选择 ↔ 一个外生结果；只收 `user / verifier / tool / recurrence` |
| `bandit.mjs` | 310 | 策略臂算术：`assignArm`、`posterior`、Thompson 采样、`shouldPromote`（显式 α + Bonferroni 四门）、`shouldAdoptNonInferior`（非劣效） |
| `verifiers.mjs` | 88 | 冻结 SHA-256 验收器：规范化、摘要、`checkFrozen` |
| `auto-trials.mjs` | 81 | 自动试次：失败展示教训时开、下一次同工具动作结算 |

## 钩子与数据流

```
用户/代理动作
   │
   ├─ tools/pre-execute ── preaction.rules.json / principal / unknowns ── deny|ask|hint（hint 与 ask 记 hit；deny 不记）
   │
   ├─ 工具执行 ── 代谢代价 C 累加到在轮题；账外则 outsideCalls + 1（≥6 警告，≥12 硬阻断）
   │
   └─ tools/post-execute
          ├─ failureToAction（edit-blocked / pwsh-inline-fail / path-guess / id-guess …）
          ├─ lookUp(triggers.json) → chooseLessonArm → renderTrigger（教训注入）
          ├─ recordToolOutcome → trials 开/关（只记外生结果）
          └─ persist（状态原子写盘，保留 .bak）

每回合装配：methodology（静态） + self（动态快照）
每 20 分钟：巡检（陈旧、A_k、内生议程、自主发动审议）
```

## 数据面、宿主面与判据

- 数据根 `<工作区>/.mpm/`：`flywheel.json`（主账本：problems、sediments、trials、policy、principal、unknowns、hits、adopts 等）、`deposits/`（不可变 markdown）、`index/`、`live-tests/`、`events.jsonl`、`triggers.json`、`preaction.rules.json`、`unforeseen.json`。
- 宿主扩展面：`ctx.provide('mpmFlywheel', { snapshot })`；可选动态客户端视图位于 `view/flywheel-view.plugin.js`，只读快照，不随进程常驻。
- 判据：`node --test` 零外部依赖，当前 469 条；覆盖纯函数负控、接线、落盘键、`docs-voice`、`ledger-freshness`、`engine-sync`、稳定性与规模模拟。
- 工具链：`tools/live-test-batch.mjs`（受控任务批 init/next/verify/report）、`tools/live-test-report.mjs`、`tools/gen-ledger-doc.mjs`、`tools/i18n-coverage.mjs`。

## 与 2026-09-06 快照的差异

| 项 | 2026-09-06 | 2026-12-27 |
|---|---|---|
| `host.js` 行数 | 约 274 | 487 |
| `engine/modules/*.mjs` | 10 个 | 38 个 |
| 新增领域 | — | L3 外循环（trials / bandit / verifiers / auto-trials）、共同演化（principal / unknowns / dissent / revisions / adopt / promise / unforeseen）、治理与观测（hits / rhythm / agenda / agenda-weights / heartbeat / runstamp / rot-metrics / sediment-* / events-log / rank-eval / awareness / valence / preaction / triggers） |
| 视图 | 无 | `view/flywheel-view.plugin.js` + `mpmFlywheel` 服务 |
| 判据数 | 未记录 | 469 条 |

## 历史快照（2026-09-06 · P079 重构十轮达成态）

以下为旧版记录，保留作变更对照：

- 入口 `engine/host.js` 约 274 行，负责 state 声明、助手、装配与注册。
- `engine/modules/` 共 10 个模块：`util`（纯函数与常量）、`retrieval`（检索小脑）、`selfsnap`（自我快照渲染）、`core`（快照/指令/格式化）、`valence`（R1 效价）、`guard`（边界门禁）、`tools`（工具集）、`state`（状态机）、`events`（事件面）、`patrol`（巡检）。
- 重构方法：模块=纯逻辑 + 参数注入；宿主只持有可变状态声明、事件装配、周期轮；每迁一块做语法检查、冒烟与提交，再同步运行副本；迁移期逐行重读。
- 口径说明：CodeCheck 的聚合口径把嵌套闭包并入父工厂（平均约 17.0），标准逐函数口径为约 9.0；两者判据不同，对齐口径前不互相引用为结论。

旧版原文可在 git 历史中查看：`git log --follow docs/engine-structure.md`。

## 维护

本文件是结构快照，不是运行时自述。`engine/modules/` 增删模块、或 `host.js` 的装配顺序改变后，应同步更新本文件；文件行数与模块清单以工作树实测为准。
