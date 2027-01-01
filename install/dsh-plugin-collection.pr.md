# dsh-plugin-collection 收录 PR 材料

> 用途：向 https://github.com/daha1216/dsh-plugin-collection 提交收录 PR 时，
> 把下面两段分别合入 `plugins.json` 与 PR 描述。
> fork 动作需在网页点一次（仓库页右上角 Fork），其余 git 操作本机可经 ssh.github.com:443 完成。
>
> 2027-01-01 更新：版本从 0.1.1 → **0.5.0**（tag `v0.5.0`）；新增三分钟演示、回流事件账本、试次与策略臂、双向账本、公开证据页 `docs/evidence.md`、CONTRIBUTING 与 issue 模板。

## 1. plugins.json 新增条目（追加到 plugins 数组末尾）

```json
{
  "id": "metaflywheel",
  "name": "metaflywheel",
  "version": "0.5.0",
  "description": "MetaFlywheel：让 AI 助手把用户的纠正、失败与边界记在账本里，并在下一次相关动作前把它们送回来（可审计、会说不）。六阶段问题生命周期 + 回流事件 t/m/a/c/o + 双向账本 + 外生试次；DSH 常驻插件，符合官方 bundle 契约。",
  "source": "https://github.com/NBagent-dev/metaflywheel",
  "install": "github:NBagent-dev/metaflywheel",
  "update": "dsh plugin --profile web update metaflywheel"
}
```

## 2. PR 描述文案

**标题**：`Add metaflywheel — an auditable ledger that makes past corrections act at the right moment`

**正文**：

> 收录申请：metaflywheel v0.5.0（tag `v0.5.0`）
>
> **是什么**：一个给 AI 助手的「连续自我 + 约束账本」——保存用户做过的纠正、
> 助手真犯过的错误，以及任务算作完成的条件，并在需要的那一刻（工具失败、
> 路径不存在、pre-execute 门禁）把它们送回来。核心不是记更多，而是让过去在
> 动作时刻生效。
>
> **三分钟演示**：`npm run demo`（纯内存宿主，无需 DSH / 网络 / 写盘）。
>
> **0.5.0 的几条线**：六阶段问题生命周期（generate/frame/solve/converge/deposit/evoke）；
> 沉积账本与取代/否证（ADR 式）；**回流事件 t/m/a/c/o**（哪条旧思考在哪个动作上生效，
> 只能由外生结果关闭）；双向账本（principal / dissent / revision）；
> L3 外生试次与策略臂（自报不算奖励）；证据门禁与 δ 失真守卫。
>
> **契约符合性**（对照 dsh-plugin-collection 收录标准）：
> - 包根 `cordis.patch.yml`：insert `mpm-flywheel` 行 ✓
> - `package.json` 含 `"dsh": {"bundle": {"patch": "./cordis.patch.yml"}}` ✓
> - `main`/`exports` 指向插件模块（engine/host.js，导出 name/inject/apply）✓
> - 安装即用，零核心改动，卸载即净 ✓
>
> **质量信号**：干净克隆可跑 `node --test`（数百条判据，含判据自证与故障注入；无账本时账本依赖判据显式 skip）；
> `npm run demo` 离线可跑；release tag `v0.5.0`；MIT；README 含已知限制诚实清单；变更日志完整；
> 第一条完整回流事件与边界公开在 `docs/evidence.md`。
>
> **验证方式**：`dsh plugin --profile web add github:NBagent-dev/metaflywheel`
> → 在 `dsh.profile` 的 `bundles` 列表加 `metaflywheel` → 重启 → `dsh --dump-config` 可见 mpm-flywheel 行。
> 或者先克隆后 `npm run demo`——不需要宿主就能看见它做什么。

## 3. 提交流程（本机执行部分）

```powershell
# 1. 网页 fork daha1216/dsh-plugin-collection 到 NBagent-dev 账号
# 2. 本机：
git clone git@github.com:NBagent-dev/dsh-plugin-collection.git
cd dsh-plugin-collection
# 编辑 plugins.json 追加上述条目（保持 JSON 合法）
git checkout -b add-metaflywheel
git add plugins.json; git commit -m "Add metaflywheel (MPM cognitive flywheel engine)"
git push -u origin add-metaflywheel
# 3. 网页开 PR（base: daha1216/main）粘贴上述标题与正文
```
