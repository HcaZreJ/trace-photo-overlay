# TECHSTACK.md

## 语言与运行时

- **JavaScript，无 TypeScript、无 JSDoc 类型标注。**
- **浏览器运行时**：原生 ES module。`index.html` 只有一个 `<script type="module" src="src/main.mjs">`，模块之间用 `import` 声明依赖，没有全局作用域共享。需要经 http/https 打开（`import` 与 `@font-face` 的外部字体都按同源策略检查）。GitHub Pages 对 `.mjs` 返回 `content-type: text/javascript; charset=utf-8`，浏览器据此执行 module，无需任何服务器配置。
- **Node 运行时**：`src/core/` 与 `src/parse/` 的模块靠 `.mjs` 扩展名被 Node 识别为 ESM，浏览器与测试共用同一份。仓库没有 `package.json`。测试实测环境 Node v22.22.1。
- **例外**：`src/photo/heic-worker.js` 是 classic script（`.js`，无 `import`/`export`）——`importScripts` 只存在于 classic worker，heic2any 没有 ESM 版。

## 依赖

- **没有包管理器、没有 `package.json`、没有 `node_modules`。**
- **唯一 vendored 第三方库**：`vendor/heic2any.min.js`（1 351 840 字节，单行压缩），HEIC/HEIF 解码。主线程注入 `<script src="./vendor/heic2any.min.js">`（相对页面解析），Worker 里 `importScripts('../../vendor/heic2any.min.js')`（相对 worker 脚本自身解析）。两个基准不同，都不走 CDN。
- **字体**：`assets/fonts/` 下三个 woff2 —— `Inter.woff2` 48 432 字节、`Nunito.woff2` 39 152、`Oswald.woff2` 21 412，共约 109 KB。由 `styles/fonts.css` 的三条 `@font-face` 以相对路径引用，`font-weight:100 900` 可变字重。供 canvas 绘制文字用。
- **测试依赖**：只用 Node 内建 `node:test`、`node:assert/strict`、`node:child_process`、`node:fs`、`node:os`、`node:path`。没有 Jest / Vitest / Mocha，没有 mock 框架。

## 构建

**没有构建步骤**，没有 bundler、transpiler、lint 配置、type check 配置。仓库里的文件就是交付物，GitHub Pages 直接托管 `main` 根目录。

## 外部服务

无后端、无数据库、无 API 调用、无第三方 SDK、无环境变量。业务代码里没有对外的 `fetch` / `XMLHttpRequest` / `WebSocket`；全部资源加载都是同源本地文件——`styles/` 下六个 CSS、`assets/fonts/` 下三个 woff2、`src/` 下的模块、`vendor/heic2any.min.js`。

## 目录结构

32 个源模块，每个 ≤147 行。括号内是行数。

```
index.html  219            HTML 结构 + 七个 <link> + 一个 <script type="module">

styles/                    link 的先后即级联顺序
  fonts.css        22      三条 @font-face，src 指向 assets/fonts/
  tokens.css       14      :root 设计 token，设计系统的单一来源
  base.css          9      reset · body · a · focus-visible
  layout.css       35      header · workspace · stage · controls · section
  controls.css     55      field-row 栅格 · val · dropzone · track-body · 色板
  color-picker.css 39      取色器弹层
  components.css  125      按钮 · seg · 九宫格 · 文字卡 · 导出条 · modal · 元信息层

src/
  main.mjs        132      装配：事件接线 · init · 填 hooks 槽位
  core/                    零浏览器 API，Node 直接 import 单测
    geo.mjs        67      Web Mercator · Catmull-Rom 平滑 · 投影到方形画布
    metrics.mjs    75      距离 · 时长 · 均速 · 配速 · 爬升 · 格式化
    color.mjs     143      HEX / RGB / HSL / HSV 互转
    zip.mjs       100      CRC32 · STORE 模式 ZIP 打包
    text-layout.mjs 22     文字块水平布局
  parse/
    index.mjs      31      按扩展名分派
    xml.mjs        61      GPX · TCX · KML（要 DOMParser，只在浏览器用）
    fit.mjs        70      FIT 二进制，只读 record（global msg 20）
    geojson.mjs    27      递归 walk，坐标第三个分量存为 ele
    csv.mjs        22      纯文本按 |值|>90 判经纬序
  render/                  要 canvas，不碰界面 DOM
    track-overlay.mjs 30   2400px 全图绘制后切九格
    track-thumb.mjs   25   160px 缩略图 + 三分辅助线
    text-card.mjs     65   字体就绪等待 + 文字卡双轴自适应缩放
    composite.mjs     37   单格高清合成（modal 大图与导出共用）
  photo/                   要 File / Worker，不碰界面 DOM
    decode.mjs    105      三级降级调度（原生 → Worker 池 → 主线程）+ 动态照片抽帧
    heic-worker.js 22      classic script，importScripts 装 heic2any
    load.mjs       37      缩到 CELL_MAX · 入格 · 批量填空
  ui/                      唯一碰 DOM 的一层
    state.mjs      23      state 对象 + 界面常量
    dom.mjs        12      $ · debounce · escHtml · bindDrop
    busy.mjs       22      showBusy / hideBusy，挂载点 photo / track / export
    controls.mjs   23      slider↔数值框联动 · 色块灰字 · 色板选中态
    preview.mjs    59      左侧预览 · modal · compositeState（三个面板的共同下层）
    photo-grid.mjs 46      九宫格渲染 + 拖拽交换（gridHooks 槽位）
    track-panel.mjs 88     轨迹导入 · 文件列表 · 指标回填 · repaintOverlay/Thumb
    export-bar.mjs 41      裁切模式 · 导出 ZIP
    color-picker/          拓扑序 state < canvas < commit < inputs < popup < index
      state.mjs    19      单例状态 + SV/HUE 尺寸
      canvas.mjs   51      饱和明度面板 · 色相条 · 游标
      commit.mjs   45      applyState · syncFromRgb · syncFromHsv（commitHooks 槽位）
      inputs.mjs  126      HEX/RGB/HSL 三模式输入区
      popup.mjs   147      建 DOM 与全部交互 · 视口边界翻转定位
      index.mjs    78      openPicker · closePicker · initColorPickers · window.__cp*

assets/fonts/              Inter.woff2 · Nunito.woff2 · Oswald.woff2
assets/demo.png            README 演示图
vendor/heic2any.min.js     vendored HEIC/HEIF 解码库
sample-ride.gpx            示例轨迹（多段）
sample-route.gpx           示例轨迹（单段）

core.test.mjs              src/core 与 src/parse 的纯函数测试
fit.test.mjs               src/parse/fit.mjs 的测试
tests/
  helpers/browser.mjs 103  静态服务器 · Chrome 探测 · renderWithProbe
  smoke.test.mjs      261  端到端行为验收（真实浏览器走完整链路）
  layout.test.mjs     149  几何断言（真实浏览器量 bounding box）
  visible/*.test.mjs       静态断言，代表性用例
  hidden/*.test.mjs        静态断言，全量
```

各套测试守什么、三处取材如何自检、以及两条 headless 环境限制，见 `DEVFLOW.md`。

## 浏览器 API 依赖

| API | 用途 |
|---|---|
| Canvas 2D | 全部渲染：格子缩略图、轨迹叠层切片、轨迹缩略图、高清合成导出、文字卡绘制 |
| `OffscreenCanvas` | Worker 内给 heic2any 的 `document.createElement('canvas')` 打垫片 |
| `File` / `FileReader` / `Blob` | 读照片与轨迹文件，构造 JPEG / ZIP |
| `createImageBitmap` | 探测并利用 Safari / iOS 的原生 HEIC 解码，跳过 heic2any |
| Web Worker | HEIC 解码多核并行。`src/photo/heic-worker.js` 由同源 URL 创建（classic worker），失败时静默回退主线程解码 |
| `DOMParser` | 解析 GPX / KML / TCX 的 XML |
| Drag and Drop API | 轨迹与照片拖入、九宫格内拖动交换 |
| `document.fonts.load` | 确保 `assets/fonts/` 的 woff2 在 canvas 绘字前就绪 |
| `URL.createObjectURL` / `revokeObjectURL` | ZIP 下载链接（Worker 由同源脚本 URL 创建，不再走 Blob） |
| `canvas.toBlob` / `toDataURL` | JPEG 编码 |

## CSS token

`:root` 定义在 `styles/tokens.css`，它是设计系统的单一来源。深色是唯一主题（`color-scheme:dark`），无主题切换。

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
