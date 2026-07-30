# AGENTS.md

进 repo 先读本文件，再按需深入对应内容文档。

## 文档地图

| 文件 | 内容 |
|---|---|
| `PROJECT.md` | 项目目的、功能清单与状态、核心数据结构、模块地图 |
| `PATTERNS.md` | 架构原则、模块边界、命名与代码模式、刻意省略的设计 |
| `TECHSTACK.md` | 语言与运行时、依赖、目录结构、浏览器 API、CSS token 与组件类名 |
| `DEVFLOW.md` | 本地运行、测试、部署、分支工作流 |
| `.claude/plans/*.md` | 跨 session 的权威设计文档。开工前先看有没有 Status 非 Completed 的 plan |
| `BACKLOG.md` | 当前 session 的任务板，任务全部验收后清空 |

## 文档内容契约

每份文档只写当前事实。事实变了就地改写那一条，不留历史对照，不写废弃叙事。「这次改了什么」由 git commit message 和 git 历史承载。

## 本 repo 铁律

1. **按层分模块，零构建。** 不引入构建步骤、不引入包管理器、不引入运行时的外部网络请求：第三方库 vendored 在 `vendor/`，字体是 `assets/fonts/` 下的本地 woff2。本地开发起静态服务器 `python3 -m http.server 8000`，浏览器开 <http://localhost:8000/>。ES module 的 `import` 与 `@font-face` 的外部字体文件都按同源策略检查，只在 http/https 下取得到。

2. **纯函数只有一份实现。** `src/core/` 与 `src/parse/` 里不碰 DOM 的函数在 Node 下单测，浏览器 `import` 同一份。层之间依赖单向向下：`core` / `parse` → `render` / `photo` → `ui`，下层不反向调上层，需要通知界面就由上层注入回调。改完跑 `node --test core.test.mjs fit.test.mjs`。

3. **改 UI 先读 `PATTERNS.md` 的「UI 信息层级纪律」。** 每个视觉差异都要能说出它编码了哪个信息差异；UI 文案按同一节的文案纪律写。改完跑 `node --test tests/layout.test.mjs tests/smoke.test.mjs` —— 换行与溢出在文本层面不可见，静态断言全绿不代表布局是对的，必须量真实几何；`smoke` 在真实浏览器里走完整条链路，是唯一能验证「应用还跑不跑」的工具。

4. **push 到 `main` 即发布生产。** GitHub Pages 从 `main` 根目录直接托管，没有构建和审核环节。
