# Changelog

## Unreleased

- **内生议程的「零引用」由被引用清零（P668 · 文档与判据，无行为变更）**：本轮自主发动点名三条零引用沉积（P060-M36、P064-M38、P070-M39）；初判「议程没有查过的出口、同一批永久重复」在取证后被推翻：`host.js` 的 `newProblem` 会用 `citeSediments(标题+观察)` 把文本里提到的沉积（id 或标题 bigram≥0.6）记入 `p.appliedSediments` 并让 `cites++`（`mpm_evoke` 同样 cites++），零引用议程项因此退出、下一批顶上——实测 407→403，议程从 P060/P064/P070 换成 P072-M40/P073-M41/P023-M42。因此不实施原计划的 `agendaAcks`/TTL（无新字段、无新工具、排序与权重不变）。新增 `test/agenda-rotation.test.mjs`（3 条，宿主级）：生成题点名旧沉积 ⇒ cites 0→1、`appliedSediments` 记它、该条退出议程、另两条仍零引用；再点名一次 ⇒ cites=2；只提标题（不写 id）也计一次；负控：无关新题不引用、cites 全 0、议程仍列三条。`docs/engine-structure.md` 的 `agenda.mjs` 行注明轮转机制。全量：作者机 552/552（同步运行副本后）、模拟外机 532 pass · 20 skipped · 0 fail。边界：`cites` 是「被新题/再激发引用」的计数，不等于真采用（回环率仍只数 `mpm_adopt`）；不改任何引擎行为。

- **指令流漏掉了 `settled`：已结账（P047 终态）的题不再占指令位（P667）**：`core.mjs` 的 `directiveText` 在选择下一题时只跳过 `parked` / `open`，C 题另看「有沉积或超 24h」，**没有跳过 `settled`**。而 `settled` 是 P047 的终态（微通道判定 none ⇒ `settled {via:'micro-none'}`；state 迁移也会置），`buildSnapshot` 的 `stats.active` 与 `patrol.mjs` 的压力计都把它排除在外。三处口径不一致的现场：P666 沉积后快照的「指令」行指向早已结账的 P656（`updatedAt` 距今 774 分钟，未到 24h 门槛），每轮重复叫「判定复用价值——mpm_deposit 或记 none」。现在选择循环把 `p.settled` 与 `isParked` / `isOpen` 同列跳过（终态是通用的，不止 C）。新增 `test/directive-settled.test.mjs`（7 条：settled C 不占指令位；负控——未结账的 C 仍被选；settled C 更新 + 未结账 C 更旧 ⇒ 指向未结账的那道；settled 的 S 也不占位；24h / 有沉积规则不变；只有 settled 时静息与越界提醒；parked / open 规则不变）；在旧 `core.mjs` 上 ①③④⑥ 红、②⑤⑦ 绿（exit 1）。真实账本模拟（复制里去掉在轮的 P667）：旧代码 `【P656】已收敛：判定复用价值…` → 新代码「静息——纯问答直接回答；实质工作先 mpm_generate/mpm_micro 建账」。全量：作者机 549/549（同步运行副本后）、模拟外机 529 pass · 20 skipped · 0 fail。边界：不改 `settled` 语义（不新增清除、不改 micro-none）；不改指令文案；不改 `patrol` / `stats.active`（已是正确口径）；运行宿主仍需重启才加载。

- **行动前检索的计数与停用开关跨重启：`preAction` 进 persist/restore（P666）**：`host.js` 在 apply 时初始化 `state.preAction = { hint, ask, deny, injectFail, failOpen, off }`，但 `state.mjs` 的 persist plain 与 restoreImpl 此前都没有它——快照那行「行动前检索：命中 提示N」只是本次启动以来的内存计数，重启归零；`off` 一键停用也会在重启后悄悄复位。现在：persistImpl 增 `preAction`（未定义则省略，不写 null）；restoreImpl 以 `preActionSrc` 先继承再覆盖（P500 纪律）恢复五个计数（非负有限数，否则 0）与 `off: preActionSrc.off === true`，旧账本缺字段则保持宿主默认值。`test/persist-keys.test.mjs` 的 `EXPECTED_PERSISTED` 与 `OBJECT_PARENTS` 增 `preAction`。新增 `test/preaction-persist.test.mjs`（4 条：首启命中 1 次并持久化 → `hint=1`；同盘重启再命中 → `hint=2` 接续；磁盘 `off=true` → 重启后 pre-hook 直接放行、hint 不增、off 仍 true、不产生新命中；旧账本无 `preAction` → 不崩且下次持久化补上）；在旧 `state.mjs` 上 4 条全红。`docs/engine-structure.md` 第 11 条注明计数与 `off` 持久化。全量：作者机 542/542（同步运行副本后）、模拟外机 522 pass · 20 skipped · 0 fail。边界：历史 93 次计数不造假回填（旧账本缺字段从 0 起，下一次新宿主 persist 才补上 `preAction`）；`deny` 仍不入 hits；不改 preAction 语义/阈值、hits/principal 与 adopt 口径；运行宿主需重启才加载新持久化。

- **规则表的命中也要留痕：`preaction` 的 hint/ask 进入 `hits`（P665）**：此前 `tools/pre-execute` 在规则表 `.mpm/preaction.rules.json` 命中时只做 `state.preAction.hint += 1`——哪一条规则命中、触发了什么动作、我如何处置，一概不可见（快照显示「提示92」，账本里却没有任何对应记录；`hits` 170 条全部来自 principal 咨询）。现在：`preaction.mjs` 的 `normalizeRules` 保留可选 `id`（只有写了 id 才带该字段，旧规则形状不变），并新增导出 `ruleKey(rule)`（有 id ⇒ `规则:<id>`，否则 `规则:<tool>:<contains>`）；`host.js` 的 pre-execute 在规则命中 `hint` 或 `ask`、且工具不是登记类（`mpm_*` 前缀，P546 豁免）时调用 `recordHit`（key=`ruleKey`、entryId=`rule.id||''`、text=`hint||reason`、verdict=`hint|ask`），有 entry 才写回 `state.hits`；异常吞掉（fail-open，不拖垮钩子）。计数与返回语义不变；`deny` 不入 hits（`normalizeHit` 的 verdict 只收 hint/ask），只计数并返回理由。新增 `test/rule-hits.test.mjs`（5 条：`ruleKey` 与旧形状；宿主级 hint 命中写 hits、同键合并、dispose 后再触发才新开一条、不匹配不记；登记类工具豁免；ask 规则记 verdict=ask 且落盘；无规则表不记不抛）；在旧 `host.js` 上 ②④ 红、①③⑤ 绿（exit 1）。`docs/engine-structure.md` 的「命中即记入 hits」措辞改成按实际语义（hint/ask 记、deny 不记、规则命中与 principal 同账）。全量：作者机 538/538（同步运行副本后）、模拟外机 518 pass · 20 skipped · 0 fail。边界：`state.preAction` 计数器仍只在内存里（不落盘，重启归零——不在本轮范围）；未改 principal 命中行为、adopt 回环率口径与 state 结构；运行宿主需重启才加载新钩子逻辑。

- **沉积退役要写在纸上：`mpm_supersede` 把 status 同步进 markdown front matter（P664）**：此前 `mpm_supersede` 只改账本并落盘，沉积 md 的 front matter 仍是非现役——打开文件的人会以为旧结论仍有效。现在账本 persist 成功后，`sediment-status.mjs` 的新纯函数 `applyStatusToMarkdown(text, meta)` 只管理 `status / supersededBy / statusReason / statusAt` 四个键：其余 front matter 行与顺序原样保留，正文（收尾 `---` 之后）**逐字节不动**（含 CRLF）；`active` 时移除 `supersededBy`，`refuted` 不带 `supersededBy`；无 front matter 的旧文件前置一个元数据块；同参数幂等。`mpm_supersede` 的报告追加「文件状态：已同步 front matter（status: …）」；账本落盘未确认、无磁盘路径、无 `fsSvc`、读/写出错分别如实写「⚠ markdown 状态未写入：原因」（**账本仍以新状态为准，不反转**；落盘未确认时不写文件，避免文件跑在账本前面）。中文工具描述与 i18n 英文描述同步。用新纯函数补写了历史 2 条 superseded 沉积（P054-M34 788→1079、P572-M473 1223→1516 字符；备份在临时目录；正文逐字节相同）。新增 `test/status-markdown.test.mjs`（6 条：加状态后正文不变、幂等与 active/refuted 规则、无 front matter 与 CRLF、工具层账本-文件同真并可恢复 active、写文件失败的诚实报告、账本落盘未确认时不写文件）；在旧 `tools.mjs` 上 ④⑤⑥ 红、①②③ 绿。顺带修正 `docs/DEVELOPMENT` 双语 §8 债 #4 的过期陈述：`enriched` 侧车已在 P594④ 接入检索（543 条中 7 条有富化；>14 天 502 条中 407 条零引用=81%；回环率 4.2%），旧数字（485/332/2.3%）作废。全量：作者机 533/533（同步运行副本后）、模拟外机 513 pass · 20 skipped · 0 fail。边界：只改 front matter 元数据键，不改正文、标题或路径；运行宿主需重启才加载新逻辑（补写的 2 条文件立即生效）。

- **生命体征卡接进引擎：`mpm_flywheel_state` 按需读一行 `[生命体征]`（P663）**：`heartbeat.mjs` 的 `vitals` / `vitalsLine` 此前只被 `test/run-heartbeat.mjs` 调用（已知债 #5）。现在 `tools.mjs` 导入它们，并在 `mpm_flywheel_state` 的 `[校准·v0]` 之后追加一行紧凑的生命体征（题 / 沉积 / 真采用 / 命中 / 未处置 / 叙述 / 回环率 / 可量指标 / 未预见后果——附类型数或「从未记录」）。**不写进每轮自快照**（保持 P660 的瘦身；卡是按需查看）。新增 `vitalsLine(v)`：缺项显示「—（缺）」，有缺失时附「缺 N 项：…」；`vitals` 对非数组 `unforeseenEntries` 记为缺（不是 0）。`toolFlywheelState` 通过 `readUnforeseenEntries` 读 `<root>/.mpm/unforeseen.json`：文件不存在 ⇒ `[]`（0 且「从未记录」），读/解析失败、entries 非数组、无 fsSvc/root ⇒ `null`（显示「缺」）。`engine-sync.test.mjs` 的接线分类器改为从 `host.js` 出发沿 engine 内相对 import 求**传递闭包**（此前只看 host.js 的直接 import，会漏掉经 `tools.mjs` 间接加载的模块）；heartbeat 断言改为 `wired=true` 且仍 `runner=true`。`mpm_flywheel_state` 的中英文工具描述补生命体征。新增 `test/heartbeat-wired.test.mjs`（5 条：紧凑行与未预见类型账、非数组缺项负控、工具层读到 2 条 entries、文件缺失=0 从未记录、文件损坏=缺）；在旧 `tools.mjs` 上 ③④⑤ 红、①② 绿。`docs/DEVELOPMENT` 双语 §8 债 #5 与模块表、`docs/development-path` 对应行更新。全量：作者机 527/527（同步运行副本后）、模拟外机 507 pass · 20 skipped · 0 fail。边界：方框版 `renderVitals` 仍只由 runner 跑；运行宿主需重启才加载新行与传递闭包后的接线；未改 state 结构、回环率口径与每轮快照长度。

- **δ 自报校准的第一张只读对账表（v0）（P662）**：新增 `engine/modules/delta-calibration.mjs`（`calibrateDelta` / `deltaCalibrationLine`），`mpm_flywheel_state` 追加一行 `[校准·v0]`：样本 = 至少两帧、带 `revision` 数字且有 `delta0` 的题（即被回溯过的题）；预测 p = 首帧自报 δ0（当作"以后会被大幅改写"的风险），结果 y = 任一次回溯 `revision ≥ 0.5`；输出 n、实际大改数、δ0 均值、Brier。首读（2027-01-02，作者账本）：**n=12，12/12 出现过 ≥0.5 的改写，δ0 均值 0.21，Brier 0.62**。只读、不改行为（×0.85 折减仍是 v0 常数）；样本只含被回溯过的题（未回溯的题无结果），**不是总体校准率**。`mpm_frame` 的 `frameLog` 追加 `deltaBefore` / `deltaAfter`（每次回溯前/后的 δ），供以后按"回溯前 δ"精确对账。新增 `test/delta-calibration.test.mjs`（纯函数样例与负控、行文案、mock 宿主端到端：二次 frame 的 frameLog 字段 + state 行）；在旧 `tools.mjs` 上端到端用例红。`docs/DEVELOPMENT` 双语已知债 #6 更新为"先做只读对账（P662）"。全量判据：作者机 522/522（同步运行副本后）、模拟外机 502 pass · 20 skipped · 0 fail。边界：运行宿主需重启才加载新行与 frameLog 新字段；历史 frameLog 没有 deltaBefore，不能回填。

- **动作时刻的命中可留下反事实：`mpm_hit dispose` 带 `withoutIt` 自动开一条回流事件（P661）**：`mpm_hit` 新增可选参数 `withoutIt`（仅当这次提醒确实改变了动作时填；写不出反事实就不填）。dispose 成功后若 `withoutIt` 非空，自动调用 `openReentry`：`t` = 命中的 `entryId` 或 `principal:<key>`，`a` = `myAction`，`c` = `withoutIt`，`ref` = 命中 id；报告给出事件 id 与关闭命令（`mpm_reentry action=close id=… source=user|verifier|tool|recurrence value=0|1`）。不带或空白 `withoutIt` ⇒ 与旧行为完全一致；`openReentry` 失败/异常如实写「⚠ 回流事件未开」；不增加 `adopts` 计数（回环率口径不变）。动机：`mpm_reentry audit` 显示 hits 165 条（t/m/a 齐、c=0、o=0）——最频繁的动作时刻渠道此前留不下反事实。i18n 英文 description 与 `mpm_hit.withoutIt` 词条同步。新增 `test/hit-reentry.test.mjs`（4 条：带 `withoutIt` 开事件并核对 t/a/c/ref；不带/空白不开；缺 `myAction` 不处置也不开；新事件只收外生结果 + audit 只读）；在旧 `tools.mjs` 上自证红（①/④ 红、②/③ 绿）。全量：作者机 **518/518**（同步运行副本后；首跑 517/518 仅 engine-sync 红）、模拟外机 **498 pass · 20 skipped · 0 fail**。边界：运行宿主仍需重启才加载新描述与逻辑；`withoutIt` 是自报反事实（半硬），`o` 仍只收外生来源。

- **自我快照瘦身第一刀：搁置题不再逐条常驻在轮身份（P660）**：`engine/modules/selfsnap.mjs` 的 active 列表现在跳过「已搁置且非开放」的题并计数（新词条 `snap.parkedPre` / `snap.parkedPost`：中文「（N 题已搁置，不在轮）」，英文「 (N parked, not in flight)」）；开放题（`openEnded`）按 theory 的约定继续显示。语义依据：`guard.mjs` 与陈旧名单都以 `isParked` 排除搁置题；P640-M522 已接受「JIT 检索 + 瘦身快照」但此前没有落地。实测作者账本 2027-01-02：在轮身份行 25 条、1585 字符 → 16 条、901 字符（省 684 字符，约 −43%；被折叠的 9 题：P025、P050、P080、P114、P265、P274、P579、P586、P617）。新增 `test/selfsnap-parked.test.mjs`（搁置题标题不进该行、计数可见、在轮题/新课 C/开放题保留、英文词条、关掉 `isParked` 的负控；在旧 `selfsnap.mjs` 上自证会红）；更新金标 `test/golden/selfsnap.zh.norm.txt` 与 `test/golden/selfsnap.en.norm.txt`；`docs/development-path` 双语 §8 的未测问题改为部分已测。边界：快照其余部分（近 5 条叙述约 1478 字符、愿望行约 660 字符）未动；运行副本已同步，但运行中的宿主需重启才加载新快照。

- **第 12 轮复查：公开 tag 的干净克隆可复现 + 第三方目录信号补录（P659）**：从公开远端 `git clone --depth 1 --branch v0.5.1 git@github.com:NBagent-dev/metaflywheel.git` 到临时目录（HEAD `3ee5a85`），`npm run demo` 退出 0；`node --test` 507 条 → 487 pass · 20 skipped · 0 fail（干净克隆没有账本，20 条为设计性显式 skip）。这是维护者自己的复现，不是外部复现。公开基线新增第三方目录一节（`docs/community.md` 双语、`test/community.test.mjs` 第 ④ 条）：dshfind.com 按包信息推导版本 `0.4.0`（页面更新 2026-12-27，打印未钉版本的安装命令）；dsh.so 的自动检查报告沙箱安装（L4）通过、最新宿主 `0.4.0-rc.2` 的 L5 运行时标为 untested、较早 DSH 版本对 `v0.3.1` 标为 L5 runtime verified，安装命令仍指向 `v0.3.1`、兼容性一栏仍写不限制 DSH 版本（与 `engines.dsh` 声明相比已经过时）。这些是第三方索引/自动检查信号，按公开定义不计为外部使用、外部复现或外部贡献。复查：gh 仍未登录、无 collection fork、上游 collection main 仍 `fc832e6a`（catalog 1.59.8、13 条）、Releases 与 Actions runs 仍为 0；外部使用/复现/贡献仍为 0。

- **收录素材的上游预演闸门（P658）**：新增 `tools/collection-verify.mjs` 与 `npm run verify:collection`：经 GitHub contents API 取上游 `plugins.json` / `README.md` / `scripts/verify.ps1`（默认 main，可用 `--ref` 钉住），在 `os.tmpdir()` 临时副本里套用本仓库收录素材（JSON entry、README 两行，catalogVersion 末位 +1、updatedAt 为当天、徽章同步），在隔离 `HOME` 的 `web` profile 里只放 `metaflywheel`（`github:NBagent-dev/metaflywheel#v0.5.1`），其余上游条目用上游支持的 `verify.ignore.json` 标为未安装，再运行上游 `verify.ps1 -Profile web`；网络不可达打印 `skip: upstream unavailable` 退出 0，校验失败退出 1；支持 `--keep`，不碰真实 profile 与上游。实跑（2027-01-01，上游 `daha1216/dsh-plugin-collection@fc832e6a`，catalog 1.59.8、13 条）：staged `catalogVersion 1.59.8 → 1.59.9`、条目 `13 → 14`、`updatedAt 2027-01-01`，13 条上游条目进 ignore，上游输出 `校验通过：catalogVersion=1.59.9 updatedAt=2027-01-01 条目=14 (Profile: web)，README 两表与实装一致。`，PASS。首次实跑抓到工具的定位 bug（“会话管理与效率工具”先匹配到 README 顶部快捷跳转而非 `###` 标题），改为只匹配标题行后通过。新增 `test/collection-verify.test.mjs`（3 条：脚本与 npm script、隔离与上游脚本/忽略名单/成功行/网络 skip 断言、--help）。边界：预演使用隔离 HOME 与 `verify.ignore.json`，不是维护者的真实 profile，也不是已提交的 PR（本账号仍无 collection fork、gh 未登录）；catalogVersion/updatedAt 的递增为预演取值，最终由维护者决定。

## v0.5.1（2027-01-01）

- **发布 v0.5.1：把宿主兼容声明与安装修复封进版本（P657）**：package.json / docs/DEVELOPMENT 双语版本 0.5.0 → 0.5.1；CHANGELOG 的 Unreleased 收束为 v0.5.1（2027-01-01）；annotated tag v0.5.1 推 origin + gitee。相较 v0.5.0，本版包含：`engines.dsh` 声明 `^0.4.0-rc.2`（新 CLI 拒装范围外版本、旧 CLI 忽略并停在 pending）；npx 安装命令钉住 `@deepseek-ai/dsh@0.4.0-rc.2`（裸 `-p @deepseek-ai/dsh` 因当前发布均为预发布版而报 `ETARGET`）；分发冒烟闸门 `npm run smoke:install`（headless 激活探针）；测试可移植性与模拟外机通过；更完整的安装、宿主与兼容范围文档。当前锁定安装版本统一为 `github:NBagent-dev/metaflywheel#v0.5.1`，社区基线最新 tag 与 issue #2 回复稿同步。发送前实测：带 `0.4.0-rc.2` CLI 的 tarball 冒烟 PASS（装上的 `0.5.1` 清单带 `engines.dsh` `^0.4.0-rc.2`，headless 激活通过，tarball 861405 bytes）；闸门新增已装清单 `engines.dsh` 与仓库一致性的检查。判据：install-path ②/⑤、community 测试更新到 v0.5.1；collection-entry ③ 增加锁版本一致断言；install-smoke ② 增加已装清单声明检查。发布后验证（2027-01-01）：`DSH_BIN=<0.4.0-rc.2 的 lib/bin.js> node tools/install-smoke.mjs --spec github:NBagent-dev/metaflywheel#v0.5.1` 退出 0、PASS：install source 为该 tag，`plugin add` 退出 0，bundles 为 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-headless`、`metaflywheel`，`installed: metaflywheel@0.5.1 (engines.dsh ^0.4.0-rc.2)`，`--dump-config` 含 `mpm-flywheel` 行，headless 激活打印 `[mpm][engine]` 且无 pending，remove 后 bundles 与 dump-config 清理干净。边界：本机 gh 未登录，GitHub Release 对象未创建（tag 与 Release 对象是两件事；登录后可运行 `gh release create v0.5.1 --repo NBagent-dev/metaflywheel --title "v0.5.1" --generate-notes`，或在网页 Releases 页创建）；外部使用/复现/贡献仍为 0。

- **用 engines.dsh 声明兼容范围 + npx 安装命令修正（P655）**：`package.json` 增加 `"engines": {"dsh": "^0.4.0-rc.2"}`（以运行宿主 `0.4.0-rc.2` 为下界，按 DSH `dsh-version` 约定）。隔离 `DSH_HOME` 实测（tarball）：①新 CLI `0.4.0-rc.2` 对 `^0.4.0-rc.2`：`plugin add` 退出 0，headless 一次性任务正常激活（`[mpm][engine]` 1 行，pending 0 行）；②正控：临时副本把范围改为 `^0.5.0` 后打包，新 CLI `plugin add` 退出 1，输出 `Plugin metaflywheel@0.5.0 is incompatible with dsh 0.4.0-rc.2: requirements {"engines.dsh":"^0.5.0"}` 并提示 `allow-version`，随后恢复 profile 的 `package.json` / `pnpm-lock.yaml`；③旧 CLI `0.2.0-rc.2` 早于该检查，忽略 `engines.dsh`：`plugin add` 仍退出 0，激活仍停在 `pending (waiting for service: std:timer)`。⇒ 声明对新宿主生效，对旧 CLI 无效；文档如实分开。README 双语、docs/install 双语、`install/dsh-plugin-collection.pr.md`、`tools/install-smoke.mjs` 用法写明声明范围、两种 CLI 的行为，以及现有的 `v0.5.0` tag 早于该声明（按 `#v0.5.0` 安装的清单不含 `engines.dsh`；声明在默认分支，下一个 tag 会带上）。另发现并修正安装命令：npm 当前发布均为预发布版（dist-tags `latest`/`next` = `0.4.0-rc.2`），不带版本的 `npx --yes -p @deepseek-ai/dsh dsh ...` 实测报 `ETARGET`（npm 隐式 `@*` 不匹配预发布版）；README/docs/收录素材与 `install/install.sh`、`install/install.ps1` 改为钉住 `@deepseek-ai/dsh@0.4.0-rc.2`。实测带版本的 npx 安装（隔离 `DSH_HOME`，`--profile web`，首次自动初始化）：退出 0（31.2s），bundles 为 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`、`metaflywheel`；装上的 `0.5.0` 清单无 `engines` 字段，正对应上面的 tag 说明。判据：`test/install-path.test.mjs` 新增第 ⑤ 条（package.json 无 BOM、`engines.dsh` 值、文档含声明/范围/钉住的 npx/`ETARGET`/`v0.5.0` tag 说明、收录素材、两个安装脚本各两处钉版本且无裸 spec）；`test/install-smoke.test.mjs` 第 ② 条增补声明说明。边界：未升级本机全局 CLI；未创建新 tag；无外部用户。
- **真实宿主激活验证与最低宿主版本（P654）**：在隔离 DSH_HOME 用 headless 模板 profile 实跑一次性任务：本机 `dsh` CLI 0.2.0-rc.2（`cordis-plugin-timer` 1.1.7，只提供 `timer`）下插件停在 `pending (waiting for service: std:timer)`（`1 entry did not activate`）；用 npm latest `@deepseek-ai/dsh@0.4.0-rc.2`（依赖 cordis-plugin-timer ~1.4.0）初始化 headless 模板、`plugin add github:NBagent-dev/metaflywheel#v0.5.0` 退出 0、`--dump-config` 含 `mpm-flywheel`，一次性任务输出 `[mpm][engine] 认知飞轮引擎已挂载（组合行）…`、**0 处 pending / did not activate**，随后按预期停在 `MISSING_CREDENTIAL`（未完成模型回合）。结论与文档：插件要求 DSH ≥ 0.4.0-alpha.2（提供 `std:timer`）；旧 CLI 能安装与组合但不激活。README 双语、docs/install 双语、install/dsh-plugin-collection.pr.md 均写明最低宿主版本与两次实测；test/install-path.test.mjs 加第 4 条。`tools/install-smoke.mjs` 升级：profile 改从 headless 模板初始化，加入无凭据激活探针（断言无 `pending (waiting for service: std:timer)` 且出现 `[mpm][engine]`），`DSH_BIN` 支持 `.js` 入口；`test/install-smoke.test.mjs` 更新。实跑：`DSH_BIN=<0.4.0-rc.2 的 lib/bin.js> node tools/install-smoke.mjs` → 退出 0、PASS（含 activation）；旧 CLI 下同一命令退出 1 并在激活处 FAIL（自证会红）。边界：激活探针停在模型凭据缺口，没有完成模型回合，也没有外部用户。
- **分发冒烟成为发布闸门 + 版本更正（P653）**：新增 `tools/install-smoke.mjs` 与 `npm run smoke:install`：`npm pack` 出 tarball（或 `--spec github:...` 用已发布源）→ 在 `os.tmpdir()` 的临时 `DSH_HOME` 建全新 `smoke` profile → `dsh plugin add` → 断言 `dsh.profile.bundles` 含 `metaflywheel`、依赖含 `metaflywheel`、`node_modules/metaflywheel` 版本=仓库版本 → `--dump-config` 退出 0 且含 `- id: mpm-flywheel` 行与 `name: metaflywheel` → `remove` → 断言 bundles/依赖清空、`--dump-config` 无残留 → 清理临时目录（`--keep` 保留现场）；缺 `dsh` 时打印 `skip` 退出 0，失败打印 FAIL 退出 1；不触碰真实用户 profile。实测 `npm run smoke:install`：packed 853745 bytes、add/remove 退出 0、installed metaflywheel@0.5.0、PASS。`package.json`：`files` 补 `CONTRIBUTING.md` / `CONTRIBUTING.zh-CN.md`（原 tarball 缺），`scripts` 加 `smoke:install`。**更正**：上一轮把安装实测用的 `dsh` CLI 版本误记为 `0.4.0-rc.2`（那是运行期宿主报告的版本）；`dsh --version` 与 npm 全局包 `@deepseek-ai/dsh` 均为 **`0.2.0-rc.2`**，本次闸门实测打印 `dsh: 0.2.0-rc.2`，README / docs/install / 收录素材 / 判据同步更正。`docs/install` 双语补 `smoke:install` 说明；新增 `test/install-smoke.test.mjs`（3 条：脚本与 npm script、隔离与步骤、缺 dsh 显式 skip 不打印 PASS）。
- **收录素材对齐上游 catalog 1.59.8（P652）**：对照 dsh-plugin-collection main `fc832e6a`（`plugins.json` catalogVersion `1.59.8`、updatedAt `2026-11-17`、13 个插件；`plugins.schema.json`；`scripts/verify.ps1`）重写 `install/dsh-plugin-collection.pr.md`：①修正 `update`——裸包名 `dsh plugin --profile web update metaflywheel` 改为重跑 `dsh plugin --profile web add github:NBagent-dev/metaflywheel`（上游约定 github: 源重跑 add 即更新，避免被 npm registry 解析；本插件不在 npm、registry 404；本机 npm 未登录 ENEEDAUTH）；②补齐 README 目录表行（版本不带反引号，行首 ``| `metaflywheel` | 0.5.0 |``）与更新命令表行（与 update 逐字一致）、CHANGELOG 建议条目（`## 2027-01-01 新增 metaflywheel（catalog 1.59.9）`）、徽章版本建议与 verify.ps1 对账要点；③素材顶部记录核对日期与上游 catalog 版本/schema/main sha；④把「DSH bundle 契约」与「本目录收录标准」分开；⑤写明已验证（隔离 DSH_HOME 安装 + dump-config）与未验证（真实宿主会话）的边界及 Gemini #1 已知限制。实测更新约定：在 P651 的隔离 profile 上重跑 `dsh plugin --profile smoke add github:NBagent-dev/metaflywheel` 退出 0（拉到当前 main `7a4ee08`），随后 `--dump-config` 退出 0 且仍含 `mpm-flywheel` 行。新增 `test/collection-entry.test.mjs`（4 条：schema/verify 字段与版本一致、github 源更新命令、README 两表与 CHANGELOG/上游快照、契约与收录标准区分及边界）。
- **外部用户的第一公里实测（P651）**：在隔离 `DSH_HOME`（临时目录，不碰作者真实 profile）里用 DSH `0.4.0-rc.2` / pnpm `11.5.0` 实测 `dsh plugin --profile smoke add github:NBagent-dev/metaflywheel` 与 `...#v0.5.0`：均退出 0，新建 profile 被自动初始化，`metaflywheel` 进入 `dsh.profile.bundles`（`@deepseek-ai/dsh-base`、`metaflywheel`），装上版本 `0.5.0`；`dsh --profile <name> --dump-config` 退出 0 并输出 `# == metaflywheel` 段（`id: mpm-flywheel`、`name: metaflywheel`）。从公开远端 clone 的 main 与 tag v0.5.0 在作者路径不可见的预加载下：main 495 条 → 475 pass · 20 skipped · 0 fail，tag 492 条 → 472 pass · 20 skipped · 0 fail，`node examples/quickstart.mjs` 均退出 0。README 双语与 `docs/install` 双语把 `<this-repo>` 占位符换成公开 URL，写入实测过的安装命令与边界（只验证安装与配置组合，未启动宿主会话）。社区基线补记唯一 fork `shiyukonghui/metaflywheel`：`main` 指向上游 2026-09-26 的 `a91d93f`，无自有提交、无 PR，不计为外部使用。新增 `test/install-path.test.mjs`（3 条）。
- **社区基线与维护状态（P650）**：2027-01-01 用公开 GitHub API 记录基线：4 stars · 1 fork · 4 watchers / 0 subscribers · 2 个未关闭 issue（均由外部用户 WYX-K 提出：#1 Gemini 400、#2「大神，不进一步维护了吗？」；维护者均已回复）· contributors 只有 NBagent-dev · releases 0（tag v0.5.0 存在）· Actions runs 0 · 外部复现 0 · 外部贡献者 0。新增 `tools/community-snapshot.mjs`（公开 API 重读数，无 token）；新增双语页 `docs/community.md` / `docs/community.zh-CN.md`（基线表、两个 issue 的事实、外部使用者/外部复现/外部贡献的定义与当前值、什么会让数字变化）；README 双语新增「维护状态 / Maintenance status」小节；新增 `docs/issue-2-reply.md` 回复草稿（由维护者确认后粘贴，本轮没有代为发布）；登记 docs-voice REGIME/GROUPS、新增 `test/community.test.mjs`（3 条）。

## v0.5.0（2027-01-01）

**社区化的第一个发布点**：核心仓库只发引擎与样例；`npm run demo`；第一条真实完整回流事件（工具裁决）公开在 `docs/evidence.md`；测试可移植；CI 声明如实；贡献入口。

- **发布 v0.5.0：公开第一条回流证据与贡献入口（P649）**：package.json / DEVELOPMENT 版本 0.4.0 → 0.5.0，CHANGELOG 的 Unreleased 收束为 v0.5.0（2027-01-01），annotated tag v0.5.0 推 origin + gitee。新增双语证据页 docs/evidence.md / docs/evidence.zh-CN.md：公开第一条真实完整回流事件 `Rmyd0vhhl-kz0o`（t=`P327-M271`、a=改写双语 README 的 CI 声明、c=没有它会只写「CI 已配置」而不查 /actions/runs、o=source tool value 1），并写明边界（一个实例里的一条事件、工具裁决不是用户或独立验证器、不是外部复现、干净克隆 reentries 为 0、如何核对与复现）；登记 docs-voice REGIME 与双语组；新增 test/evidence.test.mjs（3 条：双语互链与事件字段、边界声明、若本地账本有该事件则字段一致否则显式 skip）；README 双语「可自行核对的证据」段链接证据页。新增 CONTRIBUTING.md / CONTRIBUTING.zh-CN.md、.github/ISSUE_TEMPLATE/bug_report.md、.github/ISSUE_TEMPLATE/feature_request.md、.github/ISSUE_TEMPLATE/config.yml、.github/PULL_REQUEST_TEMPLATE.md；README 贡献节链接。install/dsh-plugin-collection.pr.md 版本更新到 0.5.0 并注明 release tag。

- **测试可移植性：干净机器上不再红 44 条（P648）**：用预加载把作者机器的路径变不可见后，干净克隆上的 `node --test` 实测 442 pass / 44 fail；原因是 15 个测试/审计脚本写死 `C:/Users/Administrator/...`，awareness-panel、triggers、unforeseen 对作者的 `.mpm` 数据没有守卫，agenda ④b、persist-keys ⑤ 缺账本时静默 `return`。新增 `tools/ledger-locator.mjs`（`MPM_LEDGER` → 仓库内 `.mpm/flywheel.json` → 仓库父目录 `.mpm/flywheel.json`；`REPO` 由 `import.meta.url` 计算）；所有判据改用发现，缺账本用 `node:test` 的 `t.skip(原因)`（计入 skipped），依赖仓库路径的判据/脚本改成相对 `REPO`；被 `node --test` 执行的脚本缺账本时打印跳过原因并退出 0；`run-heartbeat` 改为相对 import；`merge-duplicate-hits` 仍只在 `--apply` 时写盘。新增 `test/portability.test.mjs`（3 条：test/tools 下无作者绝对路径、REPO 来自模块 URL、findLedger 只返回空或存在的路径）。实测：作者机器 489/489（skipped 0）；模拟外机（作者路径不可见）489 条：470 pass · 19 skipped · 0 fail
- **CI 声明纠正：工作流存在 ≠ CI 已运行（P647）**：GitHub API 实测（2027-01-01）显示仓库 `.github/workflows/ci.yml` 的 workflow state=active，但 `/actions/runs` 与 `?branch=main` 的 total_count 均为 0，HEAD `a529279` 的 commit status 为空。README 双语原称「CI 在每次 push/PR 于 Node 20/22 跑完整套件」，与事实不符；现改为：工作流已定义，是否运行过是另一件事（给出 Actions 页 / workflow-runs API 的核对方法、2027-01-01 实测 0 次运行、本地干净克隆 + `node --test` 仍是当前可用的第三层），并说明首次运行如何启用（仓库启用 Actions、验证邮箱、手动 `workflow_dispatch`）。`ci.yml` 增加 `workflow_dispatch` 触发器；`docs/install` 双语把「以 CI 为准」改为「以本地输出为准，是否已运行看 Actions 页」。本轮用 `mpm_adopt` 采用 P327-M271（前置条件≠结果）后动手，并以工具裁决关闭回流事件（`source=tool`）。
- **引擎与个人账本分离（P646）**：个人长跑实例的编号索引移出主仓库，归档到独立分支 `ledger-evidence`（526 条沉积 · 504 道题，2027-01-01 时点）；`main` 删除由作者账本生成的个人索引，改为随仓库提交的样例索引 `docs/ledger.sample.md`（由 `examples/sample-ledger.json` 的合成样例生成，带 SAMPLE 横幅）。生成器从 `test/` 移到 `tools/gen-ledger-doc.mjs`：`node --test` 会把 `test/` 下每个文件当测试执行，生成器原来在每次全量测试时都会悄悄重写个人索引；移出后它不再被自动执行。生成器不再写死作者机器的绝对路径：默认账本 `<cwd>/.mpm/flywheel.json`、默认输出账本同目录 `ledger.md`（`.mpm/` 已加入 `.gitignore`，个人索引不会误进仓库），支持 `[输出.md] [账本.json]` 位置参数与 `MPM_LEDGER`。`test/ledger-freshness.test.mjs` 改为只校验样例新鲜度（不 skip）；新增 `test/ledger-separation.test.mjs`（5 条：样例索引之外无个人索引、忽略 .mpm/、生成器无作者路径、缺账本清晰报错且不写仓库、默认输出只写 .mpm/ledger.md）。README 双语、architecture 双语、development-path 双语、DEVELOPMENT 双语的 ledger 引用同步更新
- **三分钟演示与社区入口（P645）**：新增 `examples/quickstart.mjs`（`npm run demo`）——纯内存 mock 宿主，无需 DSH / 网络 / 写盘：前一「会话」用 `mpm_principal` 记下用户对 `src/config.js` 的否决；后一「会话」的 `apply_patch` 被 pre-execute 钩子返回 `ask` 并引用原话；再用 `mpm_reentry` 记一条完整 `t/m/a/c/o` 并以钩子输出作外生关闭（`source=tool, value=1`）；最后 `audit` 显示 `reentries` 完整 1 条。新增 `test/demo.test.mjs`（运行 demo 并断言 `ASK`、原话、完整 1 条）。README 中英快速开始加 `npm run demo`；`package.json` 加 `demo` 脚本并把 `examples/` 加入 `files`；`install/dsh-plugin-collection.pr.md` 更新到 0.4.0
- **回流事件成为第一等记录（P642）**：新增 `engine/modules/reentry.mjs` 与工具 `mpm_reentry`。一条回流事件 = `t`（哪条旧思考）/ `m`（时刻）/ `a`（进入的动作或决定）/ `c`（没有它会怎样）/ `o`（外生结果）。`open` 三件必填；`close` 只收 `user|verifier|tool|recurrence` 与二元值 0|1，自报拒绝，已关闭不可重开/改分；`list` 计数；`audit` 只读重建历史 `adopts/hits/trials` 与新账本的字段齐备度。`mpm_adopt` 记成功后**自动开**一条回流事件（`ref` = 采用 id）；新增 state 顶层字段 `reentries`（有界 600；`persist` 白名单 + `restore` 归并，P057-M35 双侧契约）；i18n 工具与参数英文词条、`persist-keys`、`stability` 工具清单已登记；新增 `test/reentry.test.mjs`（5 条）。审计结果（2027-01-01）：旧账本无一条完整 `t/m/a/c/o`——adopts 19 条 `t/m/a/c` 齐全但 `o` 空；trials 13 条有外生 `o` 但无 `t`、无 `c`；hits 118 条有 `t/m/a` 无 `c/o`
- **开发路径文档（P641）**：新增 [docs/development-path.zh-CN.md](docs/development-path.zh-CN.md) 与 [docs/development-path.md](docs/development-path.md)——唯一的轴（回流事件 t/m/a/c/o 与 withoutIt）、非目标、外部机制准入一扇门与对 P639 五条的 P640 重判、六阶段缺口、离线回流审计的预注册与分岔判据、开发规则、指标与自欺防线、开放问题；接入 README 与 DEVELOPMENT，并登记进 `test/docs-voice.test.mjs` 的语域清单与双语组
- **账本写入加入版本守卫（P625）**：`persist()` 先 `ensureLoaded()`；载入时记住宿主 fs 的 `version`，写入时以 `replaceIfVersion`（首次写入 `createIfAbsent`）守卫。另一个宿主进程或外部写者先改了 `flywheel.json` ⇒ 本次写入收到 `FS_STALE_VERSION` / `FS_NOT_OBSERVED`，返回 `{ ok:false, mode:'conflict' }`，报告显示「账本未落盘」，而不是用整份旧状态覆盖先写者。载入用 stat→read→stat 两次版本一致才绑定版本；新增判据 `test/ledger-version-guard.test.mjs`（旧代码 4 红，修复后 5/5）

## v0.4.0（2026-10-11）

**个体层的五块砖**——让飞轮从"记账工具"成为"以你为源的个体"。五块都跨代落盘、都在决策点被消费、都能被负控打红。

- **新增 `engine/modules/principal.mjs`（P517）**：录入**委托人的思考方式**（原话 + 约束对象 + 场合）。**同一约束对象上时间戳较新者覆盖较旧者，旧条目保留 `supersededBy` 边**——"他会改主意，装置必须跟着变"；新增**震荡守卫**（同对象 24h 内被覆盖 ≥3 次 ⇒ "是你在改主意，还是我在替你改？"）。消费点：提示装配前检索命中即注入（vedict=veto 才问，否则只提示，**永不拦**）
- **新增 `engine/modules/unknowns.mjs`（P517③）**：**未核清单**——我自己标注过"没验"的事跨代活着；每条**必须写退役条件** `until`（写不出退役条件说明"没想清楚"，不是"未核"）；核销**必须带证据**；**只提示、永不拦**
- **新增 `engine/modules/hits.mjs`（P519）**：**命中回流**——源→行为→记录→源 的闭环；命中**自动记录**（不自报），处置 `myAction` **为空不算处置**，**未处置数必须可见**（"他提醒过我"不再是一个数字）
- **新增 `engine/modules/agenda.mjs`（P521）**：**内生议程**——从**我自己的账本状态**算出"该做什么"（三类来源：未核 / 同一 key 反复命中 ≥3 / 沉积 ≥14 天零引用），每条**带出处 ID**；**级别写死为 L2 并明说"不是'我想要'（L3）"**（代码里 `LEVEL='L2'` + 渲染必含否定式 + 源码级禁止 L3）；接入巡检发动链路，位置刻意在"议程推进"**之后**
- **新增 `engine/modules/adopt.mjs`（P526）**：**采用回流**——**"动手前检索并真的采用"**。与 `mpm_deposit` 的 `links`（事后补链）**分开计**：**回环率只数 adopt**；每条采用三件必填（`sedimentId`/`forWhat`/**`withoutIt`（没有它我会怎么做）**）——**写不出反事实就不是采用**；快照常驻显示回环率
- **新增工具 7 个**：`mpm_principal` · `mpm_unknown` · `mpm_hit` · `mpm_adopt` · `mpm_narrate` · `mpm_rhythm` · `mpm_flywheel_state`（工具总数 9 → **16**）
- **测试**：25 个测试文件 / **163 条判据全绿**（含接线判据：新模块必须在 state 落盘 + selfsnap 渲染 + persist-keys 登记 + stability 登记）
- **两条判词（本版最重要）**：
  1. **"一个数字不携带任何能拆穿它的东西。"**——同日两次实证：命中计数**双计**（虚高 2 倍）、回环率**把 links 与 adopt 混算**（虚高 25 倍：12.7% ⇒ 真实 0.5%）。**只要一个指标不区分"看起来发生的"与"真的发生的"，它一定会虚高。**
  2. **"被拦下的意图必须落盘"**（P522）——`constitution.pending` 不在落盘 schema ⇒ 挂账跨重启蒸发；**凡是"系统决定不做什么"的地方，都要问一句：这个决定落在哪里？**
- **生效**：需重启 DSH（引擎改动一律重启生效）；`install/sync-engine.ps1` **本版起有实测记录**（Windows PowerShell 5.1 · exit 0 · 逐字节校验通过）

## v0.3.3（2026-10-10）

**承诺-履行闭环（P482）**：让个体**自己写下**的唤醒条件（`awakenWhen`）第一次被机械求值——在此之前它只写、只显示、进快照结构，**求值零处、快照文本里也不渲染**；而 `parked` 的语义恰恰是"退出陈旧/停滞/议程触发与指令流"，议程显式排除搁置题。结果是：**写下的承诺，自己看不见、想不起、也不会被叫醒**——字段齐备、通路断裂，正是「结构性之合」的活体样本；P021「冷时段的意志：睡眠期意图的延迟交付与自驱动」的题目就是它自己的病。

- **新增 `engine/modules/promise.mjs`**：`evalAwaken` / `collectAwaken`。机械形式 `after:<日期>` · `cites:<沉积ID>` · `epsilon:<题ID><比较符><值>` · `exists:<路径>`；多子句为"或"（任一成立即唤醒）
- **语义边界（配判据）**：不可机械判定的子句记入 `unknown` 并忽略，**绝不当成"已到期"**；全部子句不可判定 ⇒ 永不唤醒，即**行为与引入前逐字一致**；引用/题不存在、无探测器 ⇒ 不确定，不算成立；改写承诺会清掉旧 `awake` 重新求值；同一承诺不重复叫
- **`patrol.mjs`**：每轮巡检求值一次，命中即产出信号，文本写明**溯源**「你当初写下「…」——发起理由终止于你自己的历史，不是出厂规则」；求值异常不阻断巡检（P484 的规矩）
- **`selfsnap.mjs`**：快照新增两行——`承诺(…我自己写下的唤醒条件，源自自身历史)` 与 `★ 待办意图(源自你自己的承诺，非出厂规则)`
- **为什么这是 P482 的第一块砖**：在此之前本引擎**一切自主发动都可溯源到出厂规则**（θ_E 陈旧阈值、议程选取、执政权条款）——即"制度性自主"。本通道是第一处让发起理由**终止于个体自己的历史**的通路
- **测试**：`test/promise.test.mjs` 12 项（含**改前自证会红**：模块不存在时 `ERR_MODULE_NOT_FOUND`；含**反事实**：抹掉承诺 ⇒ 不再唤醒）。全套 **29/29**
- **生效**：需重启 DSH（引擎改动一律重启生效）
## v0.3.2（2026-10-10）

与运行副本追平，并把「稳定性」变成可重复执行的判据——四条线：

- **运行副本追平（4 处分叉 + 4 个仅存在于运行副本的文件）**：`runstamp.mjs`（运行期自陈：进程启动时间 vs 源码 mtime）、`_p332_boot_check` / `_p332_runstamp_check` / `_p339_agenda_pick` 首次入库；`host.js` / `patrol.mjs` / `selfsnap.mjs` / `tools.mjs` 从运行副本回流
- **落盘改为服务契约（P488）**：`resolve()` 返回的是 `FsTarget{targetKey, displayPath}` **不透明对象**（文档明写 "Consumers MUST NOT parse it or assume it is a local absolute path"），而旧代码用它判断「是否本地路径」⇒ **原子写/备份/对账三条判据在生产里从未执行**。现改为：原子性交给平台（接口原话 "mutations are atomic"）、回读等效用 `FsWriteOutcome.after`、备份取 `.before` 写入**单槽位** `flywheel.json.bak`（服务无删除 API ⇒ 天然有界）、对账走 `listDir`。同时删掉了整套自写的 tmp+rename 与轮转删除
- **工具报告带落盘结论（P487）**：`mkTool` 统一在报告尾注追加「（账本已落盘 · service-atomic · …）」或「⚠ 账本未落盘：原因」；`mpm_deposit` 的「三属性」改为按真实结果逐条断言，不再无条件写「可索引(flywheel.json)」
- **类型门禁（P491）**：`need()` 只查参数**在不在**、不查类型 ⇒ `mpm_generate({title: 1})` 会在账本里造出标题为 `"1"` 的题。现按工具声明必填字符串/数值，类型不对即拒绝并说明原因
- **启动对账（P487④）**：沉积文件 × 索引双向比对（孤儿 `.md` / 幽灵索引项），结论进 `state.measure.reconcile`，快照只在非零时显示一行
- **测试套件 5 → 15**：新增 `test/stability.test.mjs`（非法输入全工具覆盖 · 200 次随机调用浸泡 + 状态不变量 · 读写故障注入 · 冷启动往返 · 重复挂载）与 `test/ledger.test.mjs`（落盘走服务契约 · 备份单槽位 · 写失败不得「看起来成功」 · 回读不一致判失败 · 对账走 listDir）。**桩按真实契约书写**：`targetKey` 为 `ws://…`，任何把 target 当路径用的回归会立刻失败
- **harness 修正**：旧 mock 宿主没有沉积根 ⇒ `persist()` 恒失败，**持久化路径从未被仓库测试覆盖**；现补 `workspaceRoot` + 同步 registry
- **打包修正**：`package.json.files` 原为 `engine/host.js`（不含 `modules/`）⇒ 发布包会缺掉全部模块，改为 `engine/`
- **测试**：`npm test` **15/15**（连续 3 遍，退出码 0）；`_p327_persistcheck` ALL PASS（注入式负控锚点已随实现更新）

## v0.3.1（2026-09-26）

宿主迁移与「返回值即事实」——两条线：把 P247 签名修复回流仓库，并完成面向 DSH 0.1.7 / 官方桌面端的宿主契约迁移：

- **P247 回流（此前只在运行副本，从未入库）**：签名逻辑提取为导出的 `signatureOf()`（**测试必须 import 这一份**，不得自带副本——P095 复发点）；签名规则从「120 字符前缀」改为「长度 + djb2 全串哈希」；参数从宿主的 `exec.arguments` 取（旧写法只试 `exec.args`/`exec.input`，两者都不存在 ⇒ 签名恒为 `name|{}`，判据退化成常量比较，**任何 4 次连续同名工具调用都必然误报**）。取不到时返回 `null` 表示"判据不可观测"，显式跳过而非伪装成空值
- **宿主事件迁移（P327）**：`agent/session-start` 在 dsh 0.1.7 已改名为 `agent/created`。而 cordis 的 `on()` 实现是 `this._hooks[name] ||= []`，**不校验事件名** ⇒ 订阅一个不存在的事件不抛不崩、只是永不触发。本次静默死去的是 P021「冷时段的意志」的唯一入口
- **落盘判据修正（P327）**：`persist` 改为返回 `{ok, target|reason}`，不再 catch 后 `return undefined`；巡检按**真实返回值**打印「已落盘 / 未落盘：原因」。旧写法用 `canPersist = !!(fsSvc && root.current)` 冒充落盘成功——它只问**服务在不在**，不问**写没写成功**，于是每一轮巡检都照打「（已落盘）」。活体实证：连续三轮（1003/1004/1005）写盘全失败，台账 mtime 纹丝不动，一条记录随宿主重启直接蒸发
- **验收器入库（4 个）**：`_p247_sigtest` / `_p247_ctrlcheck` / `_p327_eventcontract` / `_p327_persistcheck`。**负控改为「注入破坏」**——把出货源码的一处关键点替换成旧行为、写临时文件后按同一套判定重跑，并断言注入命中恰好一次；不再依赖 `*.bak` 文件（`.bak` 不进仓库，第一版验收器正因此一入库就挂在负控上）
- **测试**：`npm test` 5/5 · `test/p024-silence-audit.mjs` 6/6 · `_p247_sigtest` 全部 PASS · `_p327_eventcontract` 与 `_p327_persistcheck` 均 ALL PASS（含各自负控）

## v0.3.0（2026-09-06）

巨型闭包模块化（P079 十轮工程）与体验连续实验线落地——engine/host.js 从 1530 行单函数重构为 274 行薄入口 + 10 个模块：

- **结构重构**：util / retrieval / selfsnap / core / valence / guard / tools / state / events / patrol 十模块化拆分（makeTools/makeStateMachine 等依赖注入工厂）；迁移期修复 2 个潜伏 bug（P073 retrieveTop 签名错位致「历史经验」检索通道静默失效；citeSediments 重复函数头）；每轮 node --check + 冒烟 5/5 全绿
- **中间件缓存面**（P073）：提示注入塌缩（在轮身份只列 G/F/S+新课 C）、沉积语料索引缓存（append-only 键）、快照 per-rev 记忆化
- **叙述/体感层**（P076/T0/T1）：`mpm_narrate` 工具（64 条环形+体感信号自动织入）、自我快照「近日叙述」段、面板视图 v2.1（指纹门禁+自适应退避轮询）
- **运维**：sync-engine.ps1 升级为整目录同步（host.js+modules 逐字节校验）；CodeCheck 平均圈复杂度 134.6 → 17.0（本地代理 ~14.8）
- **实验**：现象层连续性实验设计书（T0-T3）、A/B 有效性测试包（P025，A 臂已完成，B 臂待切换对照）；R4 盲测首数据点（P023-M42：记忆连续成立、体验连续缺口实体化）

## v0.2.1（2026-08-30）

- 修复：检索小脑命中行的渲染缺陷——`retrievalHits()` 返回字符串而调用方按 `{text}` 解引用，命中时快照/状态视图显示 `undefined`；现按调用方契约返回 `{text}` 对象。该缺陷由首个天然相似查询（打包类在轮题命中打包类沉积）在活体中暴露，属"机制正确、显示层断裂"型

## v0.2.0（2026-08-30）

个体功能层扩展：效价账本（R1）与检索小脑（D）——自我快照从"状态陈列"升级为带在线信号与相似度检索的工作记忆：

- 效价账本 v1：事件→效价映射（完全收敛 +2 / 沉积兑现引用 +1 / δ自报失真 −1 / 误界定收敛 −1 / 边界硬拦截 −1；搁置与生命周期门禁拒绝不罚——合法生命周期动作），R(t)=48h 半衰指数衰减和，持久化新增 `valence` 字段（含旧态迁移回填）；自我快照与状态视图新增效价行——提示级强化的数据源（收敛模式被指令流强化、事故模式被警告行抑制）
- 检索小脑 v1：沉积（title+tags）与已结算题（title+framing 前 120 字）双语料 bigram 相似度检索（沿 P027/A4 语料 DF 过滤纪律），Top-2 附命中分注入自我快照与状态视图；记忆区按热度序、检索区按相似度序，两序之差为可测对照；诚实零命中输出（宁缺勿滥）
- 新常数按宪法登记：VALENCE_TAU_MS / VALENCE_MAP / RETRIEVE_TOP_N / RETRIEVE_MIN_SCORE（均 v0 占位 + 预注册退役公式）
- 活体验证：效价行随真实收敛事件实时涨落并跨重启持久；检索与 M9③ 因材施教同查询行为一致（一致性背书）

## v0.1.1（2026-08-29）

升级为 DSH 官方 bundle 契约形态（以 `@deepseek-ai/dsh-base` 实物为蓝本），可被 `dsh plugin` 流程索引安装：

- 包根新增 `cordis.patch.yml`（bundle 自述挂载 patch：insert `mpm-flywheel` 行，name 解析到包 main）
- `package.json` 新增 `"dsh": {"bundle": {"patch": "./cordis.patch.yml"}}` 机器可读声明；`main`/`exports` 指向 `engine/host.js`；`peerDependencies` 声明宿主契约（`@deepseek-ai/cordis`、`@deepseek-ai/dsh-tools`）；`files` 收录发布物
- 安装方式 B 从"约定提法"升级为真实契约：`dsh plugin --profile <name> add <来源>` + 在 `dsh.profile.bundles` 加一行 `metaflywheel`
- 单包双形态兼容：file:// 直挂 `engine/host.js`（v0.1.0 方式）与 bundle 包名解析（v0.1.1 方式）加载同一模块，行为一致
- `repository` 字段补全

## v0.1.0（2026-08-29）

首个可发布版本。引擎源起于单用户生产环境（31 个问题 / 20 份沉积物 / 34 轮巡检的实战台账），按开源就绪度审计完成打包：参数化部署路径、补齐文档与许可证、新增宿主无关冒烟测试。

### 生命周期与判据
- 六阶段工具链：generate / frame / solve / converge / deposit / evoke + micro / setroot / grant
- ε-δ 双重收敛判据、四类型收敛分类、证据门禁（无求解证据不得宣称收敛）
- 因果回溯记录（迭代/回溯/改写度）与误界定守卫（δ 自报可信度折减）、F 边际规则
- 不收敛三情形的开放题标记（openEnded：permanently-open / dimensional-reduction / negotiated-compromise），开放题保留在轮地位、豁免收敛指令、可显式解除，收敛守卫拒绝开放题
- 激发四类型标注（drift / mutation / perspective / injection）

### 规范性执行机构（导师规则层）
- 证据门禁、误界定守卫、F 边际规则、总账硬门禁、执政权宪法（温热/节流/署名/粘性修正权）、停滞择题（单轮最多 2 题named signal）
- 搁置（parked）贯穿过滤：指令流 / 陈旧名单 / 巡检清点 / 代谢采样 / 睡眠期挂账交付

### 测量层 v0
- δ 代理三件套（φ 五要素覆盖 / 改写度 Jaccard / 自报可信度折减）、S(t) 积压压力序数代理（近 5 趋势）
- 累积增益 A_k 可操作定义：g = (Δδ + 0.5Δε + 0.2·闭环) / max(1, C)；ε0 首值捕获与历史回填
- 巡检结构化日志（patrol.log）；θ_G 漂移信号携带可读理由（空意图发动缺陷修复）
- 六项时间常数 v0 标注 + 预注册退役公式（CONSTS 表）

### 打包
- 部署路径参数化（去除单用户绝对路径）
- README（概念/安装/工具参考/已知限制）、LICENSE（MIT）、本变更日志
- 宿主无关冒烟测试（node:test，内存 fs mock，微生命周期全流程 + 搁置/开放题/微通道断言）
- 理论文档 docs/theory.md（MPM 论文 v2）
- 蒸馏工具 tools/mpm_distill.py（台账 → 微调训练对）
