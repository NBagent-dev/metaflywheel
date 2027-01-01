# 证据：账本已经观察到什么

**简体中文** · [English](evidence.md)

这一页记录回流事件账本目前真的观察到了什么，并把边界写在每条记录旁边。它不对其他用户、其他机器或未来的运行作任何主张。

## 第一条完整的回流事件

2027-01-01，作者长期运行的实例里出现了第一条五个字段齐全的回流事件。这里只公开它；那本账的其余部分保持私有。

| 字段 | 内容 |
| --- | --- |
| t（旧思考） | `P327-M271`「报告成功而不是成功」：把「服务在不在」当成「写没写成」 |
| m（时刻） | 2027-01-01，`mpm_adopt` 记录该次采用的时刻 |
| a（进入的动作） | 改写双语 README 的 CI 声明：把「工作流文件存在且 active」当作前置条件，而不是 CI 真的运行过的结果 |
| c（反事实） | 没有这条沉积，README 只会写「CI 已配置」，不会去查 `/actions/runs`；也不会解释如何确认 CI 真的跑过 |
| o（外生结果） | `source = tool`，`value = 1`。工具裁决：完整 `node --test` 通过；旧 CI 声明字符串在双语 README 中消失；`ci.yml` 含有 `workflow_dispatch`；GitHub API 仍报告 0 次工作流运行，README 如实写明 |

该事件由 `mpm_adopt` 自动开启（id `Rmyd0vhhl-kz0o`），再由 `mpm_reentry action=close` 以 `source=tool` 关闭。随后 `mpm_reentry action=audit` 报告：reentries 1 条、完整 t/m/a/c/o 1 条、已结算 1 条；历史通道（adopts、hits、trials）仍无完整记录。

## 这说明了什么，不说明什么

- 它说明这个循环能在活账本里闭合：一个旧思考在动手前被选中，它改变了写下的内容，结果来自工具而不是自报。
- 它只是一个实例里的一条事件，而且由这个插件的维护者自己产生。它不是外部复现。
- `source=tool` 是自动裁决，不是用户或独立验证器。由 `user` 或 `verifier` 关闭的事件仍为 0。
- 干净克隆没有账本，所以回流事件为 0 条；插件不携带作者的账本。

## 怎么核对或复现

- 在作者实例里，`mpm_reentry action=list` 与 `mpm_reentry action=audit` 可看到该事件与审计计数。
- 在别的机器上，同样的工具作用于本地账本：先用 `mpm_principal` 记下一条约束，用 `mpm_adopt` 采用一条沉积，再用 `mpm_reentry action=close` 以外部来源关闭自动开启的事件。
- `examples/quickstart.mjs`（`npm run demo`）在内存里几秒钟展示完整循环，其中的事件由 pre-execute 钩子自己的输出关闭。

## 其他通道的状态

| 通道 | 缺什么 |
| --- | --- |
| adopts | 有 t/m/a/c，没有外生结果 |
| hits | 有 t/m/a，没有反事实与结果 |
| trials | 有外生结果，没有旧思考与反事实 |
| reentries | 1 条完整事件，由工具裁决关闭 |

以上是某个时点的观察，不是实时仪表盘；在实例上运行 `mpm_reentry action=audit` 可查看当前状态。
