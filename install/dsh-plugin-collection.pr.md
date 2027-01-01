# dsh-plugin-collection 收录 PR 材料

> 用途：向 https://github.com/daha1216/dsh-plugin-collection 提交收录 PR 时，修改
> `plugins.json`、`README.md`、`CHANGELOG.md`，并用第 4 节的标题与正文开 PR。
> fork 动作需在网页点一次（仓库页右上角 Fork），其余 git 操作本机可经 ssh.github.com:443 完成。
>
> **2027-01-01 对照上游**：main `fc832e6a`，`plugins.json` catalogVersion `1.59.8`（updatedAt `2026-11-17`，13 个插件），
> `plugins.schema.json`，以及 `scripts/verify.ps1` 的字段与两表对账规则。
> 上游 README「更新机制与命令规范」与「Registry 缓存滞后警示」约定：GitHub 源的插件**重跑同一条 `add github:...` 即更新**，
> 不要改跑不带 spec 的 add/update（会被 npm registry 解析）。本插件不在 npm（registry 404），
> 因此 `install` 与 `update` 都使用显式 github: spec。
>
> **本地预演（2027-01-01，上游 main `fc832e6a`）**：`npm run verify:collection` 通过 GitHub contents API 取上游 `plugins.json` / `README.md` / `scripts/verify.ps1`，在临时副本里按本素材把条目从 13 增到 14、catalogVersion 1.59.8→1.59.9、updatedAt→2027-01-01，并在 README 两表插入对应行；在隔离 `HOME` 的 `web` profile 里只放 `metaflywheel`（`github:NBagent-dev/metaflywheel#v0.5.1`），其余 13 条用上游支持的 `verify.ignore.json` 标明未安装。上游 `verify.ps1 -Profile web` 输出：`校验通过：catalogVersion=1.59.9 updatedAt=2027-01-01 条目=14 (Profile: web)，README 两表与实装一致。` 这不是维护者的真实 profile，也不是已提交的 PR；PR 仍需用户 fork 后在真实 profile 实装并运行 verify。

## 1. plugins.json 新增条目（追加到 plugins 数组末尾）

```json
{
  "id": "metaflywheel",
  "name": "metaflywheel",
  "version": "0.5.1",
  "description": "MetaFlywheel：给 AI 助手一个跨会话的约束账本与六阶段问题飞轮。保存用户做过的纠正、助手犯过的错误和任务算作完成的条件，并在工具失败、路径不存在、写前门禁等时刻把它们送回来；含回流事件 t/m/a/c/o、双向账本、外生试次与三分钟内存演示。DSH 常驻插件，符合官方 bundle 契约。",
  "source": "https://github.com/NBagent-dev/metaflywheel",
  "install": "github:NBagent-dev/metaflywheel",
  "update": "dsh plugin --profile web add github:NBagent-dev/metaflywheel"
}
```

字段说明（对齐 `plugins.schema.json` 与 `scripts/verify.ps1`）：
- schema 必填 `id` `name` `version` `description` `source` `install`；`update` 在 schema 中可选，但 `verify.ps1` 第 30 行要求它非空——这里给出。
- `source` 须匹配 `^https://github\.com/[^/]+/[^/]+$`（verify.ps1 第 35 行）。
- `catalogVersion` / `updatedAt` 由维护者决定是否递增（若采用本条目，建议 `1.59.8 → 1.59.9`、`updatedAt → 2027-01-01`、条目 13 → 14）。

## 2. README.md 两表

**目录表**（`## 插件目录` → 「🛠️ 会话管理与效率工具」末尾加一行；版本号**不带反引号**）：

| 插件名称 | 版本 | 用途 | 来源 |
|---|---:|---|---|
| `metaflywheel` | 0.5.1 | 给 AI 助手一个跨会话的约束账本与问题飞轮：在工具失败、路径不存在、写前门禁等时刻把用户的纠正、助手犯过的错和完成条件送回来；含六阶段问题生命周期、回流事件 t/m/a/c/o 与三分钟内存演示 | [NBagent-dev/metaflywheel](https://github.com/NBagent-dev/metaflywheel) |

**更新命令表**（`## 更新插件` 末尾加一行；命令须与 `plugins.json` 的 `update` **逐字一致**）：

| 插件名称 | 更新命令（来自各插件 README） |
|---|---|
| `metaflywheel` | `dsh plugin --profile web add github:NBagent-dev/metaflywheel` |

**徽章**（若维护者采用上面的版本号）：`catalog-v1.59.8` → `catalog-v1.59.9`；`plugins-13%20curated` → `plugins-14%20curated`。

对账要点（`scripts/verify.ps1`）：
- `## 插件目录` 与 `## 更新插件` 两节各自的行数都必须等于 `plugins.json` 的条目数（13 → 14）。
- 目录表行须匹配 ``| `metaflywheel` | 0.5.1 |``；更新表行须匹配 ``| `metaflywheel` | `<update 原文>` |``（行尾即 `|`）。
- `verify.ps1` 还会核对维护者本机 profile 的已安装依赖与目录——收录前需要在该 profile 里装有本插件（或按仓库约定登记 `verify.ignore.json`）。

## 3. CHANGELOG.md 建议条目（按上游格式）

```
## 2027-01-01 新增 metaflywheel（catalog 1.59.9）

- **新增 `metaflywheel` 0.5.1**（第三方，作者 NBagent-dev，[NBagent-dev/metaflywheel](https://github.com/NBagent-dev/metaflywheel)，tag `v0.5.1`，MIT）：给 AI 助手一个跨会话的约束账本与六阶段问题飞轮；在工具失败、路径不存在、写前门禁等时刻把用户的纠正、助手犯过的错与完成条件送回来。`npm run demo` 可在内存里三分钟跑完整个回路；`node --test` 不依赖网络、数据库或服务；第一条回流事件与边界公开在 `docs/evidence.md`。归入「会话管理与效率工具」。
- **同步范围**：plugins.json、README.md 目录表与更新命令表、CHANGELOG.md；catalogVersion `1.59.8` → `1.59.9`，updatedAt `2026-11-17` → `2027-01-01`，条目数 13 → 14。
- **校验**：维护者安装到本机 profile 后运行 `scripts/verify.ps1`。
```

## 4. PR 标题与正文

**标题**：`Add metaflywheel — 给 AI 助手的跨会话约束账本与六阶段问题飞轮`

**正文**：

> 收录申请：metaflywheel v0.5.1（tag `v0.5.1`，MIT）
>
> **是什么**：一个给 AI 助手的「连续自我 + 约束账本」——保存用户做过的纠正、
> 助手真犯过的错误，以及任务算作完成的条件，并在需要的那一刻（工具失败、
> 路径不存在、写前门禁）把它们送回来。核心不是记更多，而是让过去在
> 动作时刻生效。仓库：[NBagent-dev/metaflywheel](https://github.com/NBagent-dev/metaflywheel)
>
> **三分钟演示**：`npm run demo`（纯内存宿主，无需 DSH / 网络 / 写盘）。
>
> **0.5.1 的几条线**：六阶段问题生命周期（generate/frame/solve/converge/deposit/evoke）；
> 沉积账本与取代/否证（ADR 式）；**回流事件 t/m/a/c/o**（哪条旧思考在哪个动作上生效，
> 只能由外生结果关闭）；双向账本（principal / dissent / revision）；
> L3 外生试次与策略臂（自报不算奖励）；证据门禁与 δ 失真守卫。
>
> **安装与更新（按本目录约定）**：
> - 安装：`npx --yes -p @deepseek-ai/dsh@0.4.0-rc.2 dsh plugin --profile web add github:NBagent-dev/metaflywheel`
> - 更新：重跑同一条 `add`（GitHub 源；本插件未发布到 npm，registry 为 404；不写不带 spec 的 add/update）
> - 锁版本：`github:NBagent-dev/metaflywheel#v0.5.1`（v0.5.1 的清单带 `engines.dsh` `^0.4.0-rc.2`；更早的 v0.5.0 不带）
> - 兼容声明：`package.json` 的 `engines.dsh` 为 `^0.4.0-rc.2`。会检查该声明的宿主（实测 0.4.0-rc.2 CLI）在 `plugin add` 时拒绝范围外版本并列出未满足的 `requirements`（正控：临时包声明 `^0.5.0` 时退出 1，声明 `^0.4.0-rc.2` 时安装并激活成功）；旧 CLI `0.2.0-rc.2` 早于这项检查，会忽略 `engines.dsh`。npx 必须写明版本：当前发布均为预发布版，不带版本的 `-p @deepseek-ai/dsh` 实测报 `ETARGET`（npm 隐式的 `@*` 不匹配预发布版）。
> - 宿主版本要求：DSH ≥ `0.4.0-alpha.2`（提供 `std:timer`）。旧 CLI `0.2.0-rc.2` 能安装并组合 bundle，但插件停在 `pending (waiting for service: std:timer)`。
> - v0.5.1 实测（2027-01-01；隔离 DSH_HOME；`@deepseek-ai/dsh@0.4.0-rc.2`；headless 模板 profile；`node tools/install-smoke.mjs --spec github:NBagent-dev/metaflywheel#v0.5.1`）：
>   `plugin add` 退出 0，`dsh.profile.bundles` 为 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-headless`、`metaflywheel`，装上的 `0.5.1` 清单声明 `engines.dsh` `^0.4.0-rc.2`；
>   `--dump-config` 退出 0 并含 `# == metaflywheel` 段（`id: mpm-flywheel`、`name: metaflywheel`）；一次性任务打印 `[mpm][engine] 认知飞轮引擎已挂载（组合行）…`，无 `pending` / `did not activate`，随后停在 `MISSING_CREDENTIAL`（未完成模型回合）。
> - 历史实测（v0.5.0，2027-01-01；`dsh` CLI 0.2.0-rc.2；pnpm 11.5.0）：安装退出 0、`--dump-config` 正常；该 tag 清单无 `engines.dsh`，旧 CLI 下插件停在 pending（缺 `std:timer`）。
>
> **插件形态（DSH bundle 契约；这不是本目录的收录标准）**：
> - 包根 `cordis.patch.yml`：insert `mpm-flywheel` 行
> - `package.json` 含 `"dsh": {"bundle": {"patch": "./cordis.patch.yml"}}`
> - `main`/`exports` 指向插件模块 `engine/host.js`
>
> **质量信号**：`npm run demo` 离线可跑；`node --test` 在干净克隆可跑（无本地账本时账本依赖判据显式 skip，原因可见）；
> release tag `v0.5.1`；MIT；CHANGELOG 完整；收录素材已在临时副本上通过上游 `scripts/verify.ps1` 预演（隔离 HOME，其他条目经 `verify.ignore.json` 跳过）；`docs/evidence.md` 公开第一条完整回流事件并注明边界
> （一个实例里的一条事件、工具裁决，不是外部复现）。
>
> **已知限制**：经网关调用 Gemini 返回 400（issue #1）未适配；模型适配层尚未实现；
> 演示用的是内存 mock 宿主，真实宿主会话中的效果还没有外部报告。
>
> **早期项目**：外部使用 / 外部复现 / 外部贡献目前均为 0；目前的外部信号是一个没有改动的 fork
> 和用户 WYX-K 的两个 issue。收录请求是第一次对外分发。

## 5. 提交流程

```powershell
# 1. 网页 fork daha1216/dsh-plugin-collection 到 NBagent-dev 账号
# 2. 本机：
git clone git@github.com:NBagent-dev/dsh-plugin-collection.git
cd dsh-plugin-collection
git checkout -b add-metaflywheel
# 3. 按第 1–3 节修改 plugins.json、README.md、CHANGELOG.md
#    JSON 自检：node -e "JSON.parse(require('fs').readFileSync('plugins.json','utf8'))"
git add plugins.json README.md CHANGELOG.md
git commit -m "Add metaflywheel 0.5.1 (MPM cognitive flywheel engine)"
git push -u origin add-metaflywheel
# 4. 网页开 PR（base: daha1216/main），粘贴第 4 节标题与正文
```

注意：本素材需维护者确认后再提交；提交 PR 需要维护者自己的 GitHub 账号（本环境无写权限）。
