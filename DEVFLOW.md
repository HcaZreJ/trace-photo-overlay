# DEVFLOW.md

## 本地运行

```bash
python3 -m http.server 8000   # 然后开 http://localhost:8000/
```

需要静态服务器，macOS 自带 `python3`，不装任何东西。ES module 的 `import` 与 `@font-face` 的外部字体文件都按同源策略检查，只在 http/https 下取得到。VS Code 的 Live Server 插件同样可用，改文件自动刷新。

手动测试用仓库里的 `sample-ride.gpx`（多段）和 `sample-route.gpx`（单段）。HEIC 与实况照片的解码链路需要真实的 HEIC 文件，在浏览器里过。

## 测试

三条，都要跑，共 231 个：

```bash
node --test core.test.mjs fit.test.mjs                        # 纯函数，61 个
node --test tests/visible/*.test.mjs tests/hidden/*.test.mjs  # 静态断言，154 个
node --test tests/layout.test.mjs tests/smoke.test.mjs        # 真实浏览器，16 个
```

必须用 glob 或显式文件名 —— `node --test` 传目录名会报 `MODULE_NOT_FOUND`。

`core.test.mjs` / `fit.test.mjs` 覆盖 `src/core/` 与 `src/parse/` 的纯函数，测试数据全部内联手造，没有 fixture 目录。

`tests/visible` 与 `tests/hidden` 把源码当文本读，守住 UI 纪律（CSS token 与字号白名单、颜色语义单义、DOM id 台账、UI 文案与设计文档逐字一致、可访问性属性）。三处取材各带自检哨兵，取材范围失效时立刻报错而不是在空字符串上静默全绿：CSS 从 `index.html` 的 `<link>` 列表推导并按序拼接（顺序即级联顺序，加新样式文件自动覆盖），HTML 取 `<body>` 内容，JS 递归扫 `src/` 下全部模块。另有一类断言查「`index.html` + `src/` 源码并集」——面向用户的文案有两个来源，静态写在 HTML 里的和由 JS 生成控件时写在模块源码里的（如指标行的 placeholder）。

`tests/layout.test.mjs` 用 headless Chrome 真实渲染，读每个控件的 `getBoundingClientRect()`，在 1440px 与 760px 两个视口断言：声明为单行的容器只占一行、右栏控件不越过父容器右内边界。换行与溢出在文本层面完全不可见，静态断言全绿与布局对错零相关，所以布局改动必须靠这一份来验。新增行容器时把它的选择器登记进该文件的 `SINGLE_ROW`，否则不受检查（有一条断言专门守着清单里的选择器还匹配得到元素）。

`tests/smoke.test.mjs` 是唯一验证「应用还跑不跑」的工具：真实浏览器里 import 纯函数模块 → 解析 GPX → 算指标 → 批量上传 9 张照片 → 九宫格填满 → 预览重建 → 改轨迹颜色后缩略图变色，并确认 HEIC Worker 脚本与它引用的库按 worker 自身基准可达。改动跨模块接线、状态归属或函数签名时，它比任何静态断言都先红。

两份浏览器测试共用 `tests/helpers/browser.mjs`（静态服务器 + Chrome 探测 + `renderWithProbe`），按顺序找 Chrome / Chromium / Edge，都没有就整组跳过。

**探针脚本要写成 `<script type="module">`**，才会排在 `src/main.mjs` 之后执行；classic script 会先于 module 跑，那时事件监听还没绑、取色器动态插入的元素还不存在。

**Web Worker 的运行时行为在 headless 里测不了**：主线程 `setTimeout` 走 `--virtual-time-budget` 的虚拟时钟、瞬间到期，Worker 在独立线程走真实时钟，回复必然赶不上，`onmessage` 与 `onerror` 都不触发。所以对 Worker 只验静态事实与资源可达性。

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
__probe-*.html
```

`__probe-*.html` 是浏览器测试注入探针后写在仓库根的临时页面（放根目录才能让相对路径的外链资源解析得到），跑完即删，异常路径下也在 `finally` 里清掉。
