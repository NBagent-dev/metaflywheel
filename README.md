# ledger-evidence — 作者个人实例的账本索引

> 这个分支**不是插件本身**。插件在 `main` 分支：<https://github.com/NBagent-dev/metaflywheel>。
>
> 这个分支只保存一件东西：作者长期运行的 MPM 实例所生成的编号索引（[docs/ledger.md](docs/ledger.md)）。
> 它是「这套引擎真的被连续使用了很久」的一件证据，不是使用插件的前提，
> 也不要求任何人继承它。一次新的安装从**空账本**开始。

## 这份索引是什么

- **来源**：作者个人实例的账本（`XIN/.mpm/flywheel.json`），由 `test/gen-ledger-doc.mjs` 生成。
- **时点**：2027-01-01 迁移到本分支时 · **526 条沉积 · 504 道题**。
- **内容**：只有编号与标题的索引，不含沉积正文，也不含账本里的其他记录。
- **编号含义**：`P<题号>-M<沉积号>` 指向这个实例里某一次具体的修复或发现。
- **生成方式**（在 `main` 仓库里）：
  `MPM_LEDGER=<账本路径> node test/gen-ledger-doc.mjs <输出路径>`

## 为什么放在单独分支

核心仓库的 README、测试与安装应该对任何人是同一个产品——引擎、空账本与样例。
作者的个人历史留在证据分支，需要时可以查阅；它不再出现在 `main` 的公共面目里。

## English

This branch is not the plugin. The plugin lives on `main`.

It archives the generated index of the author's long-running MPM instance
(526 deposits, 504 problems, as of 2027-01-01) as evidence that the engine has been
used over time. It contains titles only, not deposit bodies, and is not needed to
use the plugin. A fresh install starts with an empty ledger.

The index was generated with `test/gen-ledger-doc.mjs` from the author's instance
ledger and is archived here so the main branch can stay a product: engine, empty
ledger, sample.
