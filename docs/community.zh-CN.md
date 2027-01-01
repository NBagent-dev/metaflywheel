# 社区基线

**简体中文** · [English](community.md)

这一页是项目能测量的外部信号的带日期基线。下面的数字于 2027-01-01 用 `node tools/community-snapshot.mjs` 从公开 GitHub API 读取；以后的读数会作为新的带日期快照追加，而不是改写这一份。

## 基线（2027-01-01）

| 信号 | 数值 |
| --- | --- |
| 仓库 | `NBagent-dev/metaflywheel` |
| Stars | 4 |
| Forks | 1 |
| Watchers / subscribers | 4 / 0 |
| 未关闭 issue | 2，均由项目外的一位用户（`WYX-K`）提出 |
| Contributors（GitHub 列表） | 1——只有 `NBagent-dev` |
| Releases（GitHub Release 对象） | 0；tags 存在，最新是 `v0.5.1` |
| GitHub Actions 运行记录 | 0 |
| 外部复现报告 | 0 |
| 外部贡献者 | 0 |

## 两个未关闭的 issue 是什么

- **#1「使用gemini API会报错」（2026-10-19）**：一位外部用户报告经 Gemini 网关的请求因工具 schema 返回 HTTP 400。维护者回了三个可复现实验，说明插件产出的 schema 已经是标准的；报告者说做了本地修改后 Gemini 可以运行。Gemini 支持仍未实现；维护者的计划是先把插件做深，之后再补模型适配层。该 bug 仍 open。
- **#2「大神，不进一步维护了吗？」（2026-11-11）**：同一位用户问项目是否还在维护。维护者 2026-12-06 回复说到了瓶颈期。此后 2027-01-01 发布了 `v0.5.0`（引擎与作者账本分离、`npm run demo`、第一条公开回流事件见 [docs/evidence.zh-CN.md](evidence.zh-CN.md)、测试可移植、贡献入口）。同日又发布 `v0.5.1` 补丁版，加入 DSH 宿主范围声明 `engines.dsh` 并修正 npx 安装命令。回复草稿在 `docs/issue-2-reply.md`，需要维护者粘贴。

## 外部使用怎么计量

- **外部使用者**：项目之外的人，报告自己使用了插件或某个发布版本（通过 issue、讨论或复现）。Stars 是症状，不计为使用。
- **外部复现**：项目之外的人，在干净克隆上运行 `node --test` 或 `npm run demo` 并报告结果（包括失败）。
- **外部贡献**：来自外部贡献者的已合入改动（pull request，或促使代码、文档、判据改变的 issue 报告）。带来改动的 issue 报告两边都计入。

P644 记下的工作目标是十个重复使用的外部使用者和三个外部贡献者。按上面的基线，三项度量都还没有确认的外部报告。

## 什么会让数字变化

- 在 issue #2 回复 `v0.5.1` 已发布（草稿已备好）；
- 一位外部用户运行 `npm run demo` 并贴出输出；
- 来自非维护者的 pull request（模板在 `.github/`）。

## 那一个 fork

GitHub 上唯一的 fork 是 `shiyukonghui/metaflywheel`，创建于 2026-10-08。它的 `main` 指向 `a91d93f`（2026-09-26），那是上游历史里的一个提交（P328）；这个 fork 没有自己的提交，也没有 `main` 以外的分支，上游仓库没有任何 pull request。这里把它记为一个信号，不计为外部使用、外部复现或外部贡献。
