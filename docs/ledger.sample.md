# 编号索引（自动生成）

> **本文件由 `tools/gen-ledger-doc.mjs` 从账本生成，请勿手改。**
>
> 这个项目用 `P<题号>-M<沉积号>` 编号来指向"某一次具体的修复或发现"。
> **如果你只是想知道这个仓库是干什么的，你不需要看这里任何一个编号。**
> 这个文件只回答一个问题：**某条编号背后，当时到底发生了什么。**

> **样例 / SAMPLE**：这份索引由样例账本（`examples/sample-ledger.json`）生成，条目为合成示例，不是真实运行的记录。
> Generated from the sample ledger; the entries are illustrative, not a record of a real run.

统计：**5 条沉积 · 3 道题**

---

## P001（2 条）

- **P001-M1** — Sample: a save path resolved to the wrong directory
- **P001-M2** — Sample: a check that fails when the save path is wrong · 被引用 1 次

## P002（1 条）

- **P002-M3** — Sample: an earlier user constraint is quoted at the moment of the action · 被引用 2 次

## P003（2 条）

- **P003-M4** — Sample: an outcome closed by a tool verdict, not by self-report
- **P003-M5** — Sample: a judge that went red on the old code and green after the fix · 被引用 1 次

---

## 这些编号是怎么来的

每一条都是**一次真实的缺陷或发现**，而不是"设计文档的编号"。
写它们的规则是：**一个编号只在它对应的那件事真的发生过之后才存在**。

所以你会看到一些编号写着很具体的、看上去像事故的东西——
比如某个字段读错了、某个路径拼错了、某条判据永远为真。
那不是失误的展览，那是**判据的来源**：没有任何一条判据是为了让测试变多而写的。
