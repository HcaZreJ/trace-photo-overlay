# DEVFLOW.md

## 本地运行

```bash
open index.html
```

浏览器直接打开就能跑，不需要 dev server —— 内联脚本是经典 `<script>`，不 import `.mjs`，不受 module 的 CORS 限制。

`file://` 下 HEIC 解码的 Web Worker 会被浏览器的跨源 `importScripts` 限制拦掉，代码检测到 `location.protocol === 'file:'` 就回退主线程解码（更慢，结果一致）。想测多核并行路径，起一个静态服务器：

```bash
python3 -m http.server 8000   # 然后开 http://localhost:8000/
```

手动测试用仓库里的 `sample-ride.gpx`（多段）和 `sample-route.gpx`（单段）。

## 测试

两套，都要跑：

```bash
node --test core.test.mjs fit.test.mjs                            # 纯函数，47 个
node --test tests/visible/*.test.mjs tests/hidden/*.test.mjs      # index.html 静态断言，108 个
```

第二条必须用 glob 或显式文件名 —— `node --test` 传目录名会报 `MODULE_NOT_FOUND`。

`core.test.mjs` / `fit.test.mjs` 覆盖 `core.mjs` / `fit.mjs` 的纯函数，测试数据全部内联手造，没有 fixture 目录。

`tests/` 下的测试把 `index.html` 当文本读，守住 UI 纪律：CSS token 与字号白名单、颜色语义单义、DOM id 台账（`$('id')` 引用的节点是否都存在）、UI 文案与设计文档逐字一致、可访问性属性。内联脚本无法在 Node 下执行，所以这些是静态断言而不是行为测试 —— 改完 UI 仍需在浏览器里过一遍实际交互。

内联脚本持有 `core.mjs` / `fit.mjs` 同算法的手抄副本，两侧一致性靠人工维护。改了任一侧的算法就同步另一侧并跑第一条命令。

## Lint / Type check

没有。仓库没有 eslint / prettier / tsconfig 配置。

## 构建

没有。

## 部署

GitHub Pages，legacy 模式，源为 `main` 分支根目录 `/`。**push 到 `main` 即发布生产**，没有 workflow、没有构建、没有审核环节。Pages 的分支与路径设置只存在于 GitHub 仓库 Settings 里，不在版本控制内。

## CI/CD

没有。仓库无 `.github/` 目录，`main` 无分支保护、无必需 status check、无强制 review。测试通过与否全靠开发者手动执行。

## 分支工作流

每个功能开一个 `worktree-<feature-slug>` 分支 → 在 GitHub 开 PR → merge 回 `main`。没有 `develop` / `staging` 分支，没有 tag，`main` 即生产。

## .gitignore

```
.DS_Store
node_modules/
*.log
```
