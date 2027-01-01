# 安装

[English](install.md) · **简体中文**

MetaFlywheel 是 [DSH（DeepSeek Harness）](https://github.com/deepseek-ai/dsh) 的宿主插件，不是独立应用。它支持两种挂载形态：自描述的 DSH bundle（包根 `cordis.patch.yml`，由 `package.json` 的 `dsh.bundle.patch` 声明），以及 `file://` 组合行。下面三步介绍 `file://` 形态；bundle 形态见「以 DSH bundle 安装」。

## 前置条件

| 需要 | 说明 |
| --- | --- |
| DSH 宿主 | `dsh` 命令可用。插件注入 `std:timer`，DSH 自 `0.4.0-alpha.2` 起提供该服务：`dsh` CLI `0.2.0-rc.2` 能安装 bundle，但插件会停在 pending。包在 `engines.dsh` 声明的支持范围为 `^0.4.0-rc.2`。下面的安装与配置组合于 2027-01-01 用该 CLI 验证；激活则在 `@deepseek-ai/dsh@0.4.0-rc.2`（npm 最新）的 headless 宿主运行中验证。`file://` 挂载的运行宿主报告 `0.4.0-rc.2`。其他版本可能契约不同，见文末「故障排查」 |
| Node.js 18+ | 只用于运行测试；引擎本身在宿主进程内运行 |
| 可写的 `~/.dsh/mpm/` | 组合行补丁文件所在目录 |

不需要网络服务、数据库或模型 API Key：模型由宿主提供，本插件不接触它。

## 第 1 步：克隆并跑测试（不需要宿主）

```bash
git clone https://github.com/NBagent-dev/metaflywheel.git
cd metaflywheel
node --test
```

期望全部通过。**具体条数不写在此处** —— 手写的数字会过期，以本地输出为准。CI 工作流定义在 `.github/workflows/ci.yml`；是否已经运行看仓库的 Actions 页。

理由：先确认代码在目标机器上能跑，再挂载。若这一步失败，后续每一步都在错误前提上。

## 第 2 步：在组合行补丁里加一条

编辑（或新建）`~/.dsh/mpm/cordis.patch.user.yml`，加入以下内容：

```yaml
- insert:
  - id: mpm-flywheel
    name: file:///C:/path/to/metaflywheel/engine/host.js
```

规则：

- `name` 必须是 `file://` 加**绝对路径**加 `engine/host.js`。Windows 写法为 `file:///C:/...`（三个斜杠），POSIX 为 `file:///home/...`
- 路径含空格时写成 `%20`
- 该文件里可能已有其他条目（例如 `agent-loop`）。**追加，不要覆盖**
- 缩进层级必须与文件内其他条目一致；缩进错了宿主会静默忽略该条目

## 第 3 步：重启宿主

必须重启。引擎以 `file://` 静态 import 加载，改代码不会热生效。

## 验证挂载成功

重启后，提示装配里的**运行期行**出现：

```
- 运行期：PID <pid> 起于 <时刻>（dsh <版本>）· 磁盘未变，跑的就是最新一份
```

| 看到 | 含义 | 处置 |
| --- | --- | --- |
| 该行，且显示「磁盘未变」 | 挂载成功，运行的就是磁盘上的版本 | 无 |
| 该行，但显示「⚠ 陈旧运行」 | 磁盘上的引擎比正在运行的更新 | 再重启一次 |
| 没有该行 | 引擎未被加载 | 检查第 2 步的路径与缩进 |
| 有该行，但没有自我快照段 | 引擎加载了，装配阶段失败 | 查宿主日志中 `[mpm]` 前缀的输出 |

## 以 DSH bundle 安装

本仓库同时是一个自描述的 DSH bundle（自 v0.1.1 起）。`package.json` 声明 `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }`，导出 `./cordis.patch.yml` 与 `./package.json`，而 `cordis.patch.yml` 插入的 `mpm-flywheel` 行，其 `name` 就是包名 `metaflywheel`。宿主在组合 bundles 时会经包 main `engine/host.js` 解析这个名字——也就是 `file://` 挂载加载的同一个模块。因此同一个包支持两种形态。

宿主的插件管理器把包安装进某个 profile，其余参数转发给该 profile 目录里的 pnpm。当前发布是 `v0.5.1`。下面两条命令于 2027-01-01 对着公开 tag 在隔离的 `DSH_HOME`（临时目录，未改动作者自己的 profile）中用 `@deepseek-ai/dsh@0.4.0-rc.2` CLI 与自带的 `headless` 模板验证；发布闸门还会用空凭据启动一次 headless 一次性任务，再移除插件：

```bash
dsh plugin --profile <name> add github:NBagent-dev/metaflywheel#v0.5.1
dsh --profile <name> --dump-config
```

- 首次使用会初始化新的 profile（输出 `initialized profile <name> at ...`），命令退出码为 0；
- `metaflywheel` 被加入该 profile manifest 的有序 `dsh.profile.bundles` 列表（全新 headless profile 上是 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-headless`、`metaflywheel`），依赖记作 `github:NBagent-dev/metaflywheel#v0.5.1`；装上的包版本是 `0.5.1`，清单声明 `engines.dsh` `^0.4.0-rc.2`；
- `--dump-config` 退出 0，并打印 `# == metaflywheel` 段，其中有 `mpm-flywheel` 行与 `name: metaflywheel`。

省略 `#v0.5.1` 会从默认分支安装，跟随最新的 main。较早的 `v0.5.0` tag 曾用 `dsh` CLI `0.2.0-rc.2` 与 pnpm `11.5.0` 实测：add 退出 0，profile 列出 `@deepseek-ai/dsh-base` 与 `metaflywheel`，pnpm 打印 peer-dependency 警告，`--dump-config` 打印同一行，而装上的 `0.5.0` 清单没有 `engines.dsh`。

**宿主要求。** 引擎注入 `std:timer`；DSH 自 `0.4.0-alpha.2` 起提供该服务。`dsh` CLI `0.2.0-rc.2` 的计时服务仍叫 `timer`，所以它能安装并组合 bundle，但插件在那个宿主里停在 pending。用 `@deepseek-ai/dsh@0.4.0-rc.2`（2027-01-01 时 npm 最新）运行 headless 宿主时打印了 `[mpm][engine] ...` 挂载日志，随后因缺少模型凭据停止，未完成模型回合。

**声明范围。** `package.json` 在 `engines.dsh` 声明的支持范围为 `^0.4.0-rc.2`。会检查该声明的宿主会在 `plugin add` 时用 `incompatible-version` 拒绝范围外的包，并列出未满足的要求：2027-01-01 用 0.4.0-rc.2 CLI 实测，临时包声明 `^0.5.0` 时安装退出 1，而声明 `^0.4.0-rc.2` 的包安装并激活成功。旧的 `0.2.0-rc.2` CLI 早于这项检查，会忽略 `engines.dsh`：能安装、能组合，插件停在 pending。`v0.5.1` tag 带有该声明（装上的清单为 `engines.dsh` `^0.4.0-rc.2`）；更早的 `v0.5.0` tag 早于这项声明——按 `#v0.5.0` 安装得到的是不带 `engines.dsh` 的清单，所以旧 CLI 仍能安装并让它停在 pending。不想替换旧全局安装时，可用新版 CLI 安装：`npx --yes -p @deepseek-ai/dsh@0.4.0-rc.2 dsh plugin --profile <name> add github:NBagent-dev/metaflywheel#v0.5.1`。版本必须写明：当前发布均为预发布版，不带版本的 `-p @deepseek-ai/dsh` 因 npm 隐式的 `@*` 不匹配预发布版而报 `ETARGET`。2027-01-01 用带版本的 npx 形式与 `web` profile 实测：全新隔离 `DSH_HOME` 被初始化为 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`、`metaflywheel`，`plugin add` 退出 0。

add 与 `--dump-config` 只验证安装与配置组合，不经过模型；发布闸门还会用空凭据启动一次 headless 一次性任务检查激活，并停在缺少模型凭据处。确认包名已在该 profile manifest 的有序 `dsh.profile.bundles` 列表中，然后重启宿主。上面的 `file://` 方法继续受支持，适用于没有宿主插件管理器的场合。

发布前可运行 `npm run smoke:install`：它在临时 `DSH_HOME` 里用 `headless` 模板建全新 profile，用 `npm pack` 打包本检出并安装 tarball，核对 profile 的 bundle 列表与 `--dump-config` 输出，再用空模型凭据启动一次 headless 一次性任务，检查引擎是否激活（不得出现 `pending (waiting for service: std:timer)`，且出现 `[mpm][engine]` 挂载日志），然后移除插件并删除临时 home。用户自己的 DSH profile 不会被触碰。加 `--spec github:NBagent-dev/metaflywheel#v0.5.1` 可改为检查已发布的 tag，而不是工作区；加 `--keep` 可保留临时目录现场。该工具需要提供 `std:timer` 的 DSH CLI（`0.4.0-alpha.2` 或更晚）；用 `DSH_BIN` 指定它的可执行文件或 `lib/bin.js`。旧的 `0.2.0-rc.2` CLI 会在激活检查处按设计失败。打出的 tarball 带有 `engines.dsh` `^0.4.0-rc.2`，因此会检查范围的 CLI 在运行中的 DSH 超出范围时也会拒绝该次冒烟安装。装上的版本与仓库版本相同时，闸门还会检查已装清单带有相同的 `engines.dsh` 范围。找不到 `dsh` 时打印 `skip` 并以 0 退出。

profile manifest 就是该 profile 自己的 `package.json`，bundle 列表位于该文件的 `dsh.profile.bundles` 节点下。profile 目录下的覆盖层 `cordis.patch.yml` 必须是一个顶层 YAML 数组；空覆盖层写为 `[]`，因为只有注释的文件会解析成 null 并被宿主拒绝。要在不启动宿主的情况下查看组合树，可运行 `dsh --profile <name> --dump-config` 并检查是否出现 `mpm-flywheel` 行。在 Windows 上，若 `dsh.ps1` shim 被 PowerShell 执行策略拦截，可调用 `dsh.cmd`；本地包可用目录联接（`New-Item -ItemType Junction`）链接进测试 profile。

撰写时的发现状态：仓库已带 GitHub topic `dsh-plugin`（DSH 社区列表使用的索引），而 `metaflywheel` 这个名字尚未发布到 npm registry。安装源请使用上面的公开 git 源或本地检出。不同宿主版本的插件管理器参数可能不同，具体转发参数以宿主 CLI 参考为准。

## 更新

`git pull` 之后必须重启宿主。例外是数据类设置：`.mpm/locale` 在每次解析时读取，改它不需要重启。

## 语言

界面语言在中文与英文之间切换：

```bash
echo en > .mpm/locale          # 或：MPM_LOCALE=en
```

分层与优先级见 README 的「语言与数据」一节。账本正文按使用者语言书写，永不翻译。

## 卸载与数据

从组合行补丁里删掉第 2 步加的那一块，重启宿主，引擎即不再加载。

运行数据在 `<工作区>/.mpm/`：

| 路径 | 内容 |
| --- | --- |
| `.mpm/flywheel.json` | 账本（整份状态） |
| `.mpm/deposits/` | 沉积（每条一个 markdown 文件） |
| `.mpm/locale` | 语言设置，可为空 |

删除该目录不影响宿主的其他部分，但会丢失全部记录且不可恢复。先备份再删。

## 故障排查

| 症状 | 可能原因 | 处置 |
| --- | --- | --- |
| 宿主启动时报 schema 或参数错误 | 宿主版本与工具契约不匹配 | 见 `test/tool-schema.test.mjs` 中的三条事实；不要改成标准 JSON Schema，那会使插件无法加载 |
| 工具列表中没有 `mpm_*` | 组合行条目未生效、路径错误、或缩进错误 | 按上文「验证」逐条核对；路径必须指向 `engine/host.js` |
| 快照有运行期行但没有自我快照 | 引擎已加载，装配失败 | 查宿主日志中 `[mpm]` 前缀的输出 |
| 经网关调用 Gemini 返回 400 | 不是本插件的问题 | 见 README 的「已知问题」一节与 [issue #1](https://github.com/NBagent-dev/metaflywheel/issues/1) |
