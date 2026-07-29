# TECHSTACK.md

## 语言与运行时

- **JavaScript，无 TypeScript、无 JSDoc 类型标注。**
- **浏览器运行时**：`index.html` 的逻辑全部在一个经典 `<script>` 标签里（无 `type="module"`），函数与变量在全局作用域。因此 `file://` 直接打开也能跑，不受 ES module 的 CORS 限制。
- **Node 运行时**：`core.mjs` / `fit.mjs` 用 ES module 语法具名导出，靠 `.mjs` 扩展名被 Node 识别为 ESM。仓库没有 `package.json`。测试实测环境 Node v22.22.1。

## 依赖

- **没有包管理器、没有 `package.json`、没有 `node_modules`。**
- **唯一 vendored 第三方库**：`heic2any.min.js`（约 1.3 MB，单行压缩），HEIC/HEIF 解码。以本地相对路径的 `<script src>` 或 Worker 里的 `importScripts` 加载，不走 CDN。
- **字体**：Inter、Oswald、Nunito 三款以 base64 `data:font/woff2` 内联在 `index.html` 的 `<style>` 里（第 9–11 行，每行几万字符 —— 用 Read 工具读 CSS 时跳过这三行）。供 canvas 绘制文字用。
- **测试依赖**：只用 Node 内建 `node:test`、`node:assert/strict`、`node:child_process`、`node:fs`、`node:os`、`node:path`。没有 Jest / Vitest / Mocha，没有 mock 框架。

## 构建

**没有构建步骤**，没有 bundler、transpiler、lint 配置、type check 配置。`index.html` 本身就是交付物。

## 外部服务

无后端、无数据库、无 API 调用、无第三方 SDK、无环境变量。代码里没有 `fetch` / `XMLHttpRequest` / `WebSocket`；唯一的资源加载是同源本地文件 `./heic2any.min.js`。

## 目录结构

扁平，无子目录（仅 `assets/`）：

```
index.html               单文件应用（CSS + HTML + JS）
core.mjs                 纯逻辑模块
fit.mjs                  FIT 解析器
core.test.mjs            core.mjs 的测试
fit.test.mjs             fit.mjs 的测试
heic2any.min.js          vendored HEIC 解码库
sample-ride.gpx          示例轨迹（多段）
sample-route.gpx         示例轨迹（单段）
assets/demo.png          README 演示图
tests/visible/*.test.mjs 对 index.html 的静态断言 + core.mjs 纯函数（代表性用例）
tests/hidden/*.test.mjs  对 index.html 的静态断言 + core.mjs 纯函数（全量）
tests/layout.test.mjs    渲染 index.html 后量真实几何（换行与溢出）
```

`tests/visible` 与 `tests/hidden` 把 `index.html` 当文本读，断言 CSS token、字号白名单、颜色语义、DOM id 台账、UI 文案逐字一致这类静态事实。

`tests/layout.test.mjs` 用 headless Chrome 真实渲染，读每个控件的 `getBoundingClientRect()`：断言声明为单行的容器只占一行、右栏控件不越过父容器右内边界。换行与溢出在文本层面完全不可见，静态断言全绿与布局对错零相关，这一份是唯一能守住布局纪律的工具。本机找不到 Chrome / Chromium / Edge 时整组跳过。

## 浏览器 API 依赖

| API | 用途 |
|---|---|
| Canvas 2D | 全部渲染：格子缩略图、轨迹叠层切片、轨迹缩略图、高清合成导出、文字卡绘制 |
| `OffscreenCanvas` | Worker 内给 heic2any 的 `document.createElement('canvas')` 打垫片 |
| `File` / `FileReader` / `Blob` | 读照片与轨迹文件，构造 JPEG / ZIP |
| `createImageBitmap` | 探测并利用 Safari / iOS 的原生 HEIC 解码，跳过 heic2any |
| Web Worker | HEIC 解码多核并行。`location.protocol === 'file:'` 时禁用（跨源 `importScripts` 被拦），自动回退主线程 |
| `DOMParser` | 解析 GPX / KML / TCX 的 XML |
| Drag and Drop API | 轨迹与照片拖入、九宫格内拖动交换 |
| `document.fonts.load` | 确保内联字体在 canvas 绘字前就绪 |
| `URL.createObjectURL` / `revokeObjectURL` | ZIP 下载链接、Worker 脚本 Blob |
| `canvas.toBlob` / `toDataURL` | JPEG 编码 |

## CSS token

`:root` 定义在 `index.html` 的 `<style>` 开头。深色是唯一主题（`color-scheme:dark`），无主题切换。

| Token | 值 |
|---|---|
| `--bg` | `#0d100e` |
| `--panel` | `#161b18` |
| `--line` | `#28302b` |
| `--fg` | `#e8efea` |
| `--dim` | `#8b968f` |
| `--muted` | `#6b746e` |
| `--accent` | `#4ade80` |
| `--accent-strong` | `#22a35a` |
| `--accent2` | `#fb923c` |
| `--danger` | `#f87171` |
| `--radius` | `14px` |
| `--card-max` | `520px`（窄高屏 `@media(max-height:820px)` 降为 `400px`） |
| 字阶 `--fs-title` / `--fs-body` / `--fs-note` | `15px` / `13px` / `12px` |
| 间距 `--sp-label` / `--sp-inline` / `--sp-field` / `--sp-group` / `--sp-card` | `6px` / `8px` / `12px` / `24px` / `20px` |
| `--label-w` | `52px`（控件行栅格的标签列宽，容得下最长 label「透明度」） |

间距 token 各有固定语义：`--sp-label` 是 label 到它所管控件（垂直）、`--sp-inline` 是同一行内控件之间（水平）、`--sp-field` 是子组内的行距、`--sp-group` 是子组之间、`--sp-card` 是步骤卡之间。关键比值是 `--sp-field` 对 `--sp-group` = 2×：子组之间没有边框，分组完全靠间距承载。步骤卡之间的分组由边框与背景承载，故 `--sp-card` 不参与这条比值。

`--card` / `--border` / `--text` / `--sub` 是 `--panel` / `--line` / `--fg` / `--dim` 的别名，两套名字在 CSS 里并用。

## 组件类名

| 分类 | 类名 |
|---|---|
| 布局 | `.workspace`（左预览 + 右 400px 材料栏 grid）、`.stage`（sticky 预览舞台）、`.controls`、`.section`（步骤卡）、`.export-actions`（sticky 底部导出条） |
| 控件行栅格 | `.field-row`（三列 `--label-w` / `1fr` / `auto` = 标签 / 主控件 / 读数，`.wide-label` 变体让标签列按文字宽度收放）、`.duo`（两个子组并排，两列 `1fr 1fr`） |
| 步骤卡标题 | `.step-head`、`.step-title`、`.pill-opt`（「可选」标记） |
| 轨迹 | `.dropzone`、`.track-body`、`.file-list` / `.file-row`、`.swatches` / `.swatch`、`.val`、`.err-row`（解析失败提示） |
| 取色器 | `.cp-swatch`（打开弹层的色块按钮）、`.cp-popup`、`.cp-sv` / `.cp-hue`（饱和明度面板与色相条）、`.cp-eyedropper`、`.cp-seg` / `.cp-seg-opt`（HEX/RGB/HSL 常显分段）、`.cp-inputs`、`.color-ctl` / `.color-hex`（色块按钮 + 只读 HEX 灰字）、`.native-color-hidden` |
| 九宫格 | `.grid9`、`.cell`、`.preview-grid`、`.grid-note`（格子操作辅注） |
| 文字叠加 | `.text-fields`、`.field-group`（子组容器，承载组内行距）、`.metrics-grid` / `.metric-row`、`.cellpick`（迷你 3×3 选格器） |
| 导出条 | `.export-actions`、`.seg`、`.seg-note` / `.export-hint`（导出方式辅注与状态行，共用一条规则） |
| 通用 | `.btn`（`.primary` / `.ghost`）、`.switch-row`、`.busy` / `.spin`、`.modal` 系列、`.about` / `.about-body` |

状态类统一走 `.on` / `.show` / `.over` / `.off` 后缀（`.swatch.on`、`.text-fields.show`、`.dropzone.over`、`.cellpick.off`）。`.cell` 另有 `.filled` / `.dragging` / `.drop-target`。

「当前选中」的反白样式由一条规则统一定义，三处共用同一个选择器列表：`.seg button.on,.cellpick button.on,.cp-seg-opt.on`。新增任何「选中」语义的控件都加进这条规则，不另写一份。

## 断点

`@media(max-width:820px)` 塌成单栏（预览在上、材料栏在下）；`@media(max-height:820px)` 缩小 `--card-max`；`@media(max-width:560px)` 收紧 header 内边距。
