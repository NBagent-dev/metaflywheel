# 开发路径 · MetaFlywheel

[English](development-path.md) · **简体中文**

> 这份文档回答一个问题：**接下来该往哪里做、为什么这样做、什么东西不进来。**
> 怎么改而不改坏见 [DEVELOPMENT.zh-CN.md](DEVELOPMENT.zh-CN.md)；为什么要有这个插件见 [theory.zh-CN.md](theory.zh-CN.md)；编号与出处见 [ledger.sample.md](ledger.sample.md)（样例索引），作者实例的索引在 `ledger-evidence` 分支。

**定位**：用户与助手之间的一座桥。Token 与数据是思维的沉淀，连接让过去的沉淀参与现在思考，并改变未来。

---

## 1. 唯一的轴

插件只服务一件事：**一条过去的思考，在它该生效的那一秒回来，并让这一次动作不同。**

可检验的单位是**回流事件**：

| 字母 | 含义 | 现有记录在哪 |
| --- | --- | --- |
| `t` | 哪条旧思考（沉积 / 委托人原话 / 教训 / 异议 / 修订） | `adopts.sedimentId`、`principal`、`hits` |
| `m` | 哪个时刻 | `adopts.at`、`hits.at`、`trials.openedAt` |
| `a` | 进入了哪个动作 | `adopts.forWhat`、工具调用、`trials.ctx` |
| `c` | 反事实：没有它，这次会不会不同 | `adopts.withoutIt`（必填） |
| `o` | 外生结果 | `trials.outcome`（`source: tool`） |

判据是 `c`：**说不出「没有它这次会不同」，就不算生效。** 引用、链接、命中、处置都是线索，不是生效。

P640 时的存量（会变，读取命令在下面）：`adopts` 19 条且 19 条都有 `withoutIt`；`hits` 114 条且全部有处置；`trials` 12 条全部关闭、来源均为 `tool`（11 成 1 败）；`revisions` 4 条；采用回环率 3.6%（19/522）。**这些数字只说明记录存在，不证明动作改变。** 证据强度分层：

1. `trials` 的外生结果（工具说了算）——最硬；
2. `adopts.withoutIt` 的反事实（自报）——半硬；
3. `hits` 的处置文字（自报）——软。

读取当前值（只读，不改账本）：

```bash
node -e "const s=require(process.env.MPM_LEDGER||'.mpm/flywheel.json');const a=s.adopts||[];const t=s.trials||[];console.log({adopts:a.length,withWithoutIt:a.filter(x=>x.withoutIt&&String(x.withoutIt).trim()).length,trials:t.length,closed:t.filter(x=>x.status==='closed').length,deposits:(s.sediments||[]).length})"
```

## 2. 非目标

明确不做，理由写在右列：

| 不做 | 理由 |
| --- | --- |
| 把「记起」做得更强（更大的库、更多的边、更强的检索） | 那是社区的主场（P639-M521）；在那根轴上本插件注定是较差的翻版 |
| 以沉积数、引用边数、回环率为目标 | 它们是症状，不是生效；可以涨而没有一次动作改变 |
| 用长历史问答基准当尺子 | LongMemEval 一类量答题准确率；这里的尺子是 `withoutIt` 回流事件 |
| 微调模型 | 个体性由装置承载，不由权重承载 |
| 宣称或测量意识 | 原则上不可判定（P512） |
| 单向的用户画像式记忆 | 桥有两端：用户能约束助手，助手也能有依据地反对（`dissent`、`revision`） |
| 为原创而拒绝一切外部 | 任何系统都在借（bigram、时间戳、CAS）；区别在谁定目的 |

## 3. 外部机制的准入

进入之前只有一道门：

> **它让哪一次动作、在哪个时刻、因为哪条旧思考而不同？说不出，就不进。**

这道门不是「反对借」，而是「有轴才准借」。P640 对 P639 五条「可借」的重判：

| 条目 | 重判 | 理由 |
| --- | --- | --- |
| JIT 检索 + 瘦身快照 | **收** | 把常驻的墙纸改成需要时到达，服务回流，而非注意力预算本身 |
| 双时态（有效时间窗） | **只收最小核** | 教训写适用条件与失效条件、旧的不删只关；不收它的图与服务形态 |
| 记忆演化 / 动态链接 | **暂不收** | 服务检索丰富度，未证明能让哪个动作不同 |
| 后台整合（sleep-time agent） | **不收其形态** | 巡检要找的是「被纠正过却再没回流」的案例，那是自己的议程 |
| LongMemEval 五能力 | **不作尺子** | 它量答题，这里量改道 |

## 4. 六阶段上的缺口

来自 P635-M519。瓶颈不在存量，在 **S→C 的证据链**：没有一处记录把 `t / m / a / c / o` 串成同一条线。

| 阶段 | 这一段在思考什么 | 已有 | 缺 |
| --- | --- | --- | --- |
| G 生成 | 当下的动作或新证据与旧判词对不上 | `mpm_generate`、`mpm_evoke`、失败触发、版本冲突 | 「旧判词与当下动作不一致」的自动生成 |
| F 界定 | 隐含前提写成五要素；旧判词这次是否仍成立 | `mpm_frame` 的 δ、回溯、δ 失真守卫 | 跨问题对照：旧沉积的适用条件对这一次的新条件 |
| S 求解 | 在动作时刻把该回来的旧思考送到并用上 | pre-execute 查 principal/unknowns/preaction；post-execute 教训；自动试次；检索；`mpm_adopt` | 可观测的回流事件；触发多来自失败；检索偏字面 |
| C 收敛 | 什么时候停止再想：证据够 | ε/δ 双判据、证据门禁、误界定守卫 | 元层的停止判据；`withoutIt` 未成常规验收 |
| D 沉积 | 留下被改写过的判词，不是又一份自省 | 沉积、supersede/refuted、revision、dissent | 沉积不带适用边界与失效条件；改写史分散 |
| E 激发 | 旧判词与现实漂移的摩擦长出新题 | `mpm_evoke` | 需手动；陈旧按时间而非证据漂移 |

## 5. 下一步：离线回流审计（预注册）

**在知道自己有没有回流之前，不改引擎、不加字段、不借零件。** 第一步用现有账本离线重建回流事件，是一份只读审计。

**执行记录（2027-01-01）**：对存量账本做完只读审计——`adopts` 19 条 `t/m/a/c` 齐全但 `o` 全空；`trials` 13 条有外生 `o` 但无 `t`、无 `c`；`hits` 118 条有 `t/m/a` 但无 `c/o`。历史账本里没有一条完整 `t/m/a/c/o`，落入上表第三行。已按该分支实现 `mpm_reentry`（P642）：`mpm_adopt` 自动开一条回流事件，`o` 只能由外生来源关闭，`audit` 只读重建历史断点。

- 数据源：`adopts`（`forWhat` / `withoutIt` / `at`）、`hits`（命中与 `myAction`）、`trials`（`ctx` / `arm` / `outcome`）、`revisions`、`problems[].history` 中 S/D 条目、post-execute 教训到下一动作的记录。
- 对每条候选填 `t / m / a / c / o`；`t` 必须能定位到具体沉积或委托条目，`a` 必须能定位到具体动作，`c` 必须写出「没有它会怎样」，`o` 优先取外生结果。
- 产出：一份只读报告（计数 + 完整案例）。

分岔判据：

| 审计结果 | 结论 | 下一步 |
| --- | --- | --- |
| 足够多的完整反事实（例：≥10 条 `t/m/a/c/o` 齐备） | 只缺可见性 | 做只读的回流审计报告；不进 schema、不改写入路径 |
| 近乎为零 | 瓶颈属实：过去的思考很少回来 | 才考虑动作时刻的窄检索或记录回流事件；一次一个旋钮；先写会变红的判据；新增持久字段按 P057-M35 双侧契约 |
| 只有自报而无外生结果 | 证据强度不足 | 先把外生结算接上（工具结果 / 冻结验收），而不是再加一层自述 |

证伪判据：如果旧账本里找不到「没有它这次会不同」的证据，那么「连接让过去的沉淀改变未来」仍只是相信的命题，不是已实测的事实。

## 6. 开发规则

新功能（不论来自哪里）在动手前先答两问：

1. 它让哪一次动作、在哪个时刻、因为哪条旧思考而不同？
2. 判据里会变红的那一行是什么——在旧代码上会不会红？

其余沿用 [DEVELOPMENT.zh-CN.md](DEVELOPMENT.zh-CN.md) 的不变量与流程：

- 新增任何 state 顶层字段：`persist()` 白名单与 `restore()` 回填成对修改、成对验证（P057-M35）。
- 账本写入带版本守卫（P625）；冲突只拒绝、不自动合并；`persist()` 先 `ensureLoaded()`。
- 判据三件套：正控、负控、在旧代码上变红。
- 钩子 fail-open；闸门不说「悄悄放行」。
- 改完：`node --test` → 同步运行副本 → 重启宿主 → 验证 → 提交 → 推两个远端（origin + gitee）并核对 refs 一致。
- 每次账本新增沉积后，在账本旁重新生成索引：`node tools/gen-ledger-doc.mjs` 写到被忽略的 `.mpm/ledger.md`，个人索引不进仓库。只有样例账本或生成器变化时才重新生成已提交的样例：`node tools/gen-ledger-doc.mjs docs/ledger.sample.md examples/sample-ledger.json`。

## 7. 指标与自欺防线

| 问 | 答 |
| --- | --- |
| 主尺子是什么 | 完整回流事件的数量与质量（`c` 齐备、`o` 外生） |
| 哪些是症状指标 | 沉积数、引用边数、回环率、命中数——可以涨而动作不变 |
| 链接算不算采用 | 不算。`links` 是事后补链；只有 `mpm_adopt`（必填 `withoutIt`）计入回环率 |
| 自报算不算结果 | 不算。`trials.close` 只收 `user | verifier | tool | recurrence` 的外生来源 |
| 怎么防止零引用复核变成主线 | 它是巡检与维护；发展由回流审计和它的分岔决定 |
| 怎么防止缝合怪 | 第 3 节那一扇门；新增的每一件都要能通过它 |

## 8. 开放问题

- 现象稀薄，还是没有记录？——由第 5 节的审计回答。
- `adopts.withoutIt` 的自报反事实站得住吗？——需要一次外部复核或独立来源。
- 沉积的适用边界与失效条件如何写进数据，而不重蹈「搬家」式迁移？——待审计之后决定。
- 自我快照的长度是否挤占了当前思考？——部分已测（P660）：2027-01-02 的在轮身份行原有 25 条、1585 字符；非开放搁置题折叠为计数后为 16 条、901 字符。叙述列表与愿望行尚未测。
- `δ` 自报标定、`heartbeat.mjs` 未接线、`status` 未写回 markdown front matter 等：见 DEVELOPMENT 的已知债。

## 9. 与其他文档的关系

| 文档 | 回答的问题 |
| --- | --- |
| [theory.zh-CN.md](theory.zh-CN.md) | 为什么要有这个插件 |
| [architecture.zh-CN.md](architecture.zh-CN.md) | 结构怎样约束行为 |
| [DEVELOPMENT.zh-CN.md](DEVELOPMENT.zh-CN.md) | 怎么改而不改坏 |
| [engine-structure.md](engine-structure.md) | 引擎模块的实测快照 |
| [l3-external-loop.zh-CN.md](l3-external-loop.zh-CN.md) | 外生结果怎样进入策略 |
| [co-evolution.zh-CN.md](co-evolution.zh-CN.md) | 用户与助手怎样互相约束与修订 |
| [ledger.sample.md](ledger.sample.md) | 生成的账本索引长什么样（样例） |

**出处**：P635-M519（六阶段与瓶颈）、P638（先审计）、P639-M521（社区对照）、P640-M522（路径与准入）、P641（本文档）。
