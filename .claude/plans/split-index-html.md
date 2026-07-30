# Feature: 拆分 index.html —— 按层分模块的多文件结构

## Overview

`index.html` 当前 1970 行,一个文件装完 base64 字体、CSS、HTML 结构、应用逻辑。把它拆成按层分离的模块结构:每个文件只装一类内容,每个 JS 模块 50–200 行,粒度对齐「一个 sub-agent 一个 context window 能完整读懂并改对一个文件」。

浏览器端直接 `import` 纯函数模块,`core.mjs` / `fit.mjs` 的算法在仓库里只存一份。

交付形态保持 GitHub Pages 直接托管 `main` 根目录、无构建步骤、无包管理器、无运行时外部网络请求。本地开发用 `python3 -m http.server 8000`。

### 当前构成（实测行号）

| 段 | 行号 | 行数 |
|---|---|---|
| `<head>` 元信息 | 1–6 | 6 |
| 内联 base64 字体（三行,145 751 字符,占 247 874 字节的 58.8%) | 9–11 | 3 |
| CSS | 12–288 | 277 |
| HTML 结构 | 292–491 | 200 |
| 应用逻辑 `<script>` | 493–1968 | 1476 |

`core.mjs` 439 行 + `fit.mjs` 70 行,共 23 个具名导出在 `<script>` 里全有同算法副本,占约 323 行。

### 目标构成

```
index.html                       约 205 行 —— 只有 HTML 结构 + link + script type=module

src/
  main.mjs                       入口:装配各模块 + 首屏初始化

  core/                          零浏览器 API,Node 直接 import 单测
    geo.mjs                      mercatorX · mercatorY · smoothTrack · projectTrack
    metrics.mjs                  距离 · 时长 · 均速 · 配速 · 爬升 · formatDuration · formatPace
    color.mjs                    parseHex · formatHex · rgbToHsl · hslToRgb · rgbToHsv · hsvToRgb
    zip.mjs                      CRC_TABLE · crc32 · buildStoreZip
    text-layout.mjs              layoutTextBlockX

  parse/
    index.mjs                    parseTrackFile 按扩展名分派
    fit.mjs                      parseFIT（纯函数,Node 可测)
    geojson.mjs                  extractGeoJSONCoords（纯函数,Node 可测)
    csv.mjs                      extractTextCoords（纯函数,Node 可测)
    xml.mjs                      ptFromAttrEl · extractGPX/TCX/KMLCoords（需 DOMParser)

  render/                        要 canvas,不碰界面 DOM
    track-overlay.mjs            strokePath · rebuildOverlay
    track-thumb.mjs              renderTrackThumb
    text-card.mjs                ensureFontsReady · drawTextCard
    composite.mjs                drawCell · compositeHighRes · canvasToBytes

  photo/
    decode.mjs                   indexOfBytes · extractMotionPhoto · ensureHeic · heicPool · warmHeic · decodeHeicNative · autoConvertPhoto
    heic-worker.js               Worker 脚本（独立文件,classic script)
    load.mjs                     loadImage · cachedLoadImage · handleFile · fillFrom

  ui/
    dom.mjs                      $ · debounce · escHtml · bindDrop
    state.mjs                    应用状态与常量的单一持有者
    busy.mjs                     BUSY_MOUNTS · showBusy · hideBusy
    photo-grid.mjs               renderGrid · triggerSingle · syncClearButtons
    track-panel.mjs              loadTrackFiles · recomputeTrack · renderFileList · trackFileAction · clearTrack · fillMetricsFromTrack · clearTrackError
    text-panel.mjs               syncText · syncCellPick · refreshAlignOptions · ALIGN_BY_HPOS
    preview.mjs                  updatePreview · openModal · closeModal
    export-bar.mjs               setMode · doDownload
    controls.mjs                 bindRangeNumber · bindColorDisplay · syncSwatch
    color-picker/
      index.mjs                  state · openPicker · closePicker · initColorPickers · applyState · syncFromRgb · syncFromHsv
      popup.mjs                  buildPopup · positionPopup
      canvas.mjs                 drawSvPanel · drawHueBar · updateCursors · updateSwatchPreview
      inputs.mjs                 renderMode · updateInputs · setPickerMode · readSavedMode

styles/
  tokens.css                     :root 设计 token —— 设计系统的单一来源
  base.css                       reset · body · a · focus-visible
  layout.css                     header · workspace · stage · controls · section · 断点
  components.css                 field-row 栅格 · 按钮 · seg · val · dropzone · 九宫格 · 文字卡 · modal · about · busy
  color-picker.css               取色器（与 ui/color-picker/ 成对)
  fonts.css                      三条 @font-face,src 指向 assets/fonts/

assets/fonts/                    Inter.woff2 · Oswald.woff2 · Nunito.woff2（约 109 KB)
vendor/heic2any.min.js           第三方库,独立目录

tests/
  core/                          geo · metrics · color · zip · text-layout
  parse/                         fit · geojson · csv
  ui/layout.test.mjs             headless Chrome 量真实几何
  ui/contract.test.mjs           静态断言:CSS token · 字阶 · 颜色语义 · id 台账 · 文案
```

## Intent Brief

**Goal** —— 每个文件只装一类内容,每个 JS 模块 50–200 行;算法在仓库里只存一份;`index.html` 只剩 HTML 结构。

**Motivation** —— 这个仓库要承载对 sub-agent 驱动开发方法的验证,代码可读性与 agent 可导航性是首要指标。1970 行单文件对 agent 是最差形态:改一个按钮要把整个应用读进上下文。

**Known context**
- GitHub Pages 对 `.mjs` 返回 `content-type: text/javascript; charset=utf-8`(线上实测),ES module 生产可用,零服务器配置。
- `file://` 下 ES module 的 `import` 与外部字体文件都受 CORS 阻断,无绕法。这是内联 base64 字体与手抄副本存在的直接原因。
- `file://` 下 HEIC 的 Web Worker 已被同源检查拦掉,自动降级单线程。放弃 `file://` 后 Worker 可由独立文件同源加载,现有的 blob URL + 字符串字面量绕法整体删除。
- 双份实现已漂移两处:`extractGeoJSONCoords` 的 `index.html` 副本保留 `ele`,`core.mjs` 版本丢弃海拔;`projectTrack` 的 `core.mjs` 版本返回 `{points, fullSize}`,副本只返回 `{points}`。
- 现有测试 206 个:`core.test.mjs` + `fit.test.mjs` 47 个,`tests/` 下 159 个。
- 取材方式:`wave1` 用 `/<style[^>]*>([\s\S]*?)<\/style>/gi` 抓 CSS;`wave3` 取「最后一段有内容的 `<script>` 的内容」;`wave2` 从 `</style>` 之后取 HTML 块;`layout.test.mjs` 把探针 HTML 写到 `tmpdir()` 后用 `file://` 交给 headless Chrome。

**Constraints**
- 无构建步骤、无包管理器、无 `node_modules`、无运行时外部网络请求。第三方库 vendored。
- GitHub Pages 从 `main` 根目录直接托管。
- 测试只用 Node 内建模块。
- 行为零变化。206 个现有测试全绿是每个工作单元的验收前提。
- **代码迁移由脚本按行号切割完成,不手抄。** 每个搬迁单元交付时附带守恒校验:去掉 `import` / `export` 关键字后,函数体逐字与源一致。

**Non-goals**
- 不引入 TypeScript、JSDoc 类型标注、前端框架、构建工具、lint、CI。
- 不改任何 UI 外观、文案、交互行为。
- 不改 `heic2any.min.js` 本身,不改它作为 UMD 库挂 `window` 的用法。
- 不做 SEO 优化（另开 GitHub issue 跟踪)。
- 不重写 `init` 的编排结构,只把它闭包里的三个函数移到 `ui/text-panel.mjs` 使其可被外部调用。

**Success criteria**
- `index.html` 不含 `<style>`、不含内联应用逻辑、不含字符串 `base64,`,总行数 ≤ 260。
- 无任何算法在仓库里存在两份定义。
- 每个 `src/**/*.mjs` 行数 ≤ 200。
- `node --test` 两条命令全绿,`layout.test.mjs` 逐条结果与拆分前一致。
- `python3 -m http.server 8000` 下手工过完整流程:9 张照片（含 HEIC)、轨迹导入(GPX/FIT/GeoJSON)、取色器、文字叠加、两种导出。
- 五份文档只陈述多文件 + ES module + 静态服务器这一套当前事实。

## Alignment Gate

**I will implement** —— 下列 Work-Unit Specs 全部。

**I will not implement** —— 见 Non-goals。

**Open assumptions** —— 无阻塞项。

**Acceptance** —— 见 Success criteria。每个工作单元独立验收、独立 commit。

## Assumption Ledger

| Assumption | Confidence | Impact if Wrong | Status |
|---|---:|---:|---|
| 放弃 `file://` 双击可用 | high | high | 用户已确认,并要求推翻文档中的该前提 |
| Pages 对 `.mjs` 返回可执行 MIME | high | high | 线上 curl 实测,已消解 |
| `extractGeoJSONCoords` 以保留 `ele` 为准 | high | medium | 爬升指标依赖 `ele`,浏览器端行为正确 |
| `<script type="module">` 的隐含 defer 不影响 `init()` | medium | high | module 在文档解析完毕后执行,使「39 个 DOM id 已就位」这个前提更强。T4 内以 layout 测试与手工流程验证 |
| 独立文件 Worker 在同源下可用 `importScripts` | high | medium | classic worker 由同源 URL 创建,`importScripts` 加载同源 vendored 库。T8 内实测多核路径 |
| 三段 base64 解码后是完整 woff2 | medium | medium | T2 内验证 `wOF2` 魔数 + 浏览器渲染 |

## Work-Unit Specs

```yaml
- id: T1
  title: layout 测试基础设施改造 —— 本地 http server 取代 file://
  file_path: tests/layout.test.mjs
  functions:
    - name: measure
      inputs: [视口宽度]
      outputs: "{ viewport, rows, over, hits }"
      behavioral_contract: |
        探针注入后的 HTML 写在仓库根目录（相对路径可解析),
        用 node:http 起只服务仓库根目录的静态服务器,端口由 listen(0) 系统分配,
        Chrome 以 http://127.0.0.1:<port>/<探针文件> 打开并 --dump-dom。
        服务器按扩展名返回 Content-Type:.mjs 与 .js 为 text/javascript,
        .css 为 text/css,.woff2 为 font/woff2,.html 为 text/html。
        .mjs 必须是 text/javascript,否则 module 不执行。
        finally 里关闭服务器并删除探针文件。
      error_cases:
        - { condition: "找不到 Chrome / Chromium / Edge", behavior: "整组跳过,与当前行为一致" }
        - { condition: "探针未产出结果", behavior: "断言失败并提示检查渲染" }
  dependencies: []
  reuse_candidates: |
    CHROME 探测逻辑、SINGLE_ROW 清单、PROBE 脚本全部沿用现有实现,只换页面来源。
    node:http 内建,不引入依赖。
  acceptance: |
    此单元不动 index.html。改造前先跑一次留存完整输出作为基线,
    改造后逐条比对一致;探针文件不残留;.gitignore 覆盖探针文件名。

- id: T0
  title: 修掉 core.mjs 与内联副本的两处算法漂移
  file_path: core.mjs, core.test.mjs
  functions:
    - name: extractGeoJSONCoords
      inputs: [GeoJSON 对象或其任意嵌套片段]
      outputs: 轨迹点数组
      behavioral_contract: |
        递归遍历 LineString / MultiLineString / features / geometries。
        坐标数组长度 >= 3 且第三项是 number 时,产出的点带 ele 取该值;否则只有 lng / lat。
        与 index.html 第 740-752 行副本行为一致。
      error_cases:
        - { condition: "输入 null / 非对象 / 无可识别几何", behavior: "返回空数组" }
        - { condition: "坐标第三项非 number", behavior: "不附加 ele" }
    - name: projectTrack
      behavioral_contract: |
        保持返回 { points, fullSize } 不变,清理第 101 行 `? perSegment : perSegment` 空转三元。
  dependencies: []
  reuse_candidates: |
    index.html 第 740-752 行已有正确实现,以它为准。
  acceptance: |
    node --test core.test.mjs fit.test.mjs 全绿;
    新增用例覆盖「坐标含第三个数字带 ele」与「不含时不带 ele」。

- id: T2
  title: base64 字体解码为独立文件
  file_path: assets/fonts/*.woff2, styles/fonts.css, index.html
  functions:
    - name: 一次性解码脚本
      behavioral_contract: |
        用脚本处理,不将 base64 内容读入上下文。
        正则抓 src:url(data:font/woff2;base64,<payload>) 的 payload 与对应 font-family,
        Buffer.from(payload,'base64') 写入 assets/fonts/<Family>.woff2,
        生成 styles/fonts.css,src 改为 url('../assets/fonts/<Family>.woff2') format('woff2'),
        其余描述符（font-family / font-weight / font-style / font-display 等)逐字保留。
        index.html 删第 9-11 行,head 内加 <link rel="stylesheet" href="styles/fonts.css">。
        脚本不提交进仓库。
      error_cases:
        - { condition: "解码后文件头不是 wOF2 魔数", behavior: "中止并报告,不写入" }
        - { condition: "抓到的 @font-face 条数不是 3", behavior: "中止并报告" }
  dependencies: [T1]
  reuse_candidates: 无。Buffer 内建。
  acceptance: |
    三个 woff2 字节数各约为对应 base64 长度的 3/4,文件头 wOF2;
    index.html 不含 "base64,";
    node --test tests/layout.test.mjs 全绿（字体缺失会改变文字度量);
    http://localhost:8000 下确认三种字体在文字卡上渲染正常。

- id: T3
  title: CSS 按主题拆为五个文件
  file_path: styles/{tokens,base,layout,components,color-picker}.css, index.html
  functions:
    - name: CSS 切割
      inputs: [index.html 第 12-288 行]
      behavioral_contract: |
        用 sed 按行号切割,规则内容逐字不变,不重排不合并不改选择器。
        tokens.css   ← 12-25   :root 全部 token
        base.css     ← 26-33   reset · body · a · focus-visible
        layout.css   ← 35-68   header · workspace · stage · controls · section · step-head · pill-opt（含其中断点)
        components.css ← 70-124, 164-265, 267-288
                       grid-note · err-row · val · dropzone · track-body · field-row 栅格 ·
                       color-ctl · swatches · file-list · 按钮与 seg · 九宫格 · 文字卡 ·
                       preview-grid · export-actions · modal · hint · foot · about · busy · 560px 断点
        color-picker.css ← 125-163  取色器全套
        index.html head 内按 fonts → tokens → base → layout → components → color-picker
        六个 link 加载,级联顺序与原单一 style 块内顺序一致。
      error_cases:
        - { condition: "五个文件行数之和不等于 277", behavior: "报告差额并定位缺失行" }
  dependencies: [T2]
  reuse_candidates: 不适用。
  acceptance: |
    五文件 CSS 规则条数之和与原 style 块一致;index.html 不含 <style>;
    node --test tests/layout.test.mjs 全绿。

- id: T4
  title: 应用逻辑迁出为 src/main.mjs 并 import 纯函数模块
  file_path: src/main.mjs, index.html
  functions:
    - name: 逻辑迁移与副本消除
      inputs: [index.html 第 493-1968 行]
      behavioral_contract: |
        用 sed 按行号整段切出到 src/main.mjs,保留分区注释与函数顺序。
        index.html body 末尾改为 <script type="module" src="src/main.mjs"></script>。
        顶部以命名 import 取用 core.mjs 与 fit.mjs,删除以下 23 处副本定义
        （行号对应拆分前的 index.html):
        mercatorX 770 · mercatorY 771 · smoothTrack 772-791 · projectTrack 792-803 ·
        trackDistanceKm 805-815 · trackDurationSec 816-830 · avgSpeedKmh 831-834 ·
        paceSecPerKm 835-839 · elevationGainM 840-847 · formatDuration 848-853 ·
        formatPace 854-859 · extractGeoJSONCoords 740-752 · extractTextCoords 753-767 ·
        layoutTextBlockX 979-992 · CRC_TABLE 1142 · crc32 1143 · buildStoreZip 1144-1167 ·
        parseHex 1399-1417 · formatHex 1419-1430 · rgbToHsl 1432-1455 · hslToRgb 1457-1485 ·
        rgbToHsv 1487-1510 · hsvToRgb 1512-1535 · parseFIT 632-657
        projectTrack 调用方（rebuildOverlay · renderTrackThumb)接收 { points, fullSize },
        继续只取 .points。
        依赖 DOMParser 的解析函数留在 main.mjs（下一单元再移入 parse/)。
        取色器 IIFE 末尾的 window.__cp* 导出保持不变。
      error_cases:
        - { condition: "module 隐含 defer 导致 init 报错", behavior: "定位到具体缺失的 DOM 依赖并报告,不改 init 结构" }
  dependencies: [T3, T0]
  reuse_candidates: core.mjs / fit.mjs 即复用目标。
  acceptance: |
    src/main.mjs 约 1153 行;index.html 总行数 ≤ 260 且不含内联逻辑;
    两条 node --test 命令全绿;
    http://localhost:8000 下验证 FIT 导入、GeoJSON 导入（爬升有值)、导出 ZIP 可解压、
    HEIC 多核 Worker 工作（DevTools 见多个 worker)。

- id: T5
  title: core.mjs 按领域拆为五个模块
  file_path: src/core/{geo,metrics,color,zip,text-layout}.mjs, core.mjs, src/main.mjs, tests/core/*
  functions:
    - name: 领域切割
      inputs: [core.mjs 439 行]
      behavioral_contract: |
        按 sed 行号切割,函数体逐字不变:
        geo.mjs         ← 5-9, 86-140      mercatorX · mercatorY · smoothTrack · projectTrack
        metrics.mjs     ← 12-82            距离 · 时长 · 均速 · 配速 · 爬升 · formatDuration · formatPace
        text-layout.mjs ← 186-199          layoutTextBlockX
        zip.mjs         ← 203-298          CRC_TABLE · crc32 · buildStoreZip
        color.mjs       ← 303-439          parseHex · formatHex · rgbToHsl · hslToRgb · rgbToHsv · hsvToRgb
        extractGeoJSONCoords 143-159 与 extractTextCoords 162-179 移入 src/parse/（下一单元)。
        metrics.mjs 内 trackDistanceKm 依赖的 Haversine 常量随其所在段一同迁移。
        core.mjs 删除,不留转发层。
        core.test.mjs / fit.test.mjs 按被测模块拆入 tests/core/ 与 tests/parse/,
        测试用例逐字不变,只改 import 路径。
      error_cases:
        - { condition: "跨模块依赖形成环", behavior: "报告环路,不引入转发层" }
  dependencies: [T4]
  reuse_candidates: 不适用。
  acceptance: |
    每个 src/core/*.mjs 行数 ≤ 200;47 个纯函数测试全绿且用例内容未变;
    tests/ 下 159 个测试全绿。

- id: T6
  title: 轨迹解析层抽出为 src/parse/
  file_path: src/parse/{index,fit,geojson,csv,xml}.mjs, src/main.mjs, fit.mjs
  functions:
    - name: 解析层切割
      behavioral_contract: |
        fit.mjs → src/parse/fit.mjs（整体移动,parseFIT 逐字不变)
        geojson.mjs ← core.mjs 143-159   extractGeoJSONCoords（含 T0 修正后的 ele 行为)
        csv.mjs     ← core.mjs 162-179   extractTextCoords
        xml.mjs     ← main.mjs 中 ptFromAttrEl · extractGPXCoords · extractTCXCoords · extractKMLCoords
                      这四个依赖 DOMParser,归为一个模块
        index.mjs   ← main.mjs 中 parseTrackFile,import 上述四者并按扩展名分派
      error_cases:
        - { condition: "xml.mjs 在 Node 下被 import", behavior: "仅在浏览器使用,不为它写 Node 测试" }
  dependencies: [T5]
  reuse_candidates: 不适用。
  acceptance: |
    每个模块 ≤ 200 行;tests/parse/ 下 fit · geojson · csv 三组测试全绿;
    http://localhost:8000 下六种格式各导入一次成功。

- id: T7
  title: canvas 渲染层抽出为 src/render/
  file_path: src/render/{track-overlay,track-thumb,text-card,composite}.mjs, src/main.mjs
  functions:
    - name: 渲染层切割
      behavioral_contract: |
        track-overlay.mjs  ← strokePath · rebuildOverlay
        track-thumb.mjs    ← renderTrackThumb
        text-card.mjs      ← ensureFontsReady · drawTextCard（含 _fontsReady 闭锁)
        composite.mjs      ← drawCell · compositeHighRes · canvasToBytes
        rebuildOverlay 与 renderTrackThumb 当前直接读 $('trackColor').value 与 $('trackWidth').value。
        改为从参数接收 color 与 width,由调用方从 DOM 读取后传入 —— 这是本单元唯一的签名改动,
        目的是让渲染层不依赖界面 DOM。调用点同步更新。
        其余函数体逐字不变。
      error_cases:
        - { condition: "调用方漏传 color / width", behavior: "参数缺省时抛错而非静默用默认色" }
  dependencies: [T6]
  reuse_candidates: 不适用。
  acceptance: |
    每个模块 ≤ 200 行;src/render/ 下无 $ 或 getElementById 调用;
    tests/ 全绿;http://localhost:8000 下改色改线宽实时生效、导出结果与预览一致。

- id: T8
  title: 照片处理层抽出为 src/photo/,Worker 改为独立文件
  file_path: src/photo/{decode,load}.mjs, src/photo/heic-worker.js, src/main.mjs, vendor/heic2any.min.js
  functions:
    - name: 照片层切割与 Worker 外置
      behavioral_contract: |
        decode.mjs ← indexOfBytes · extractMotionPhoto · ensureHeic · heicPool · warmHeic ·
                     decodeHeicNative · autoConvertPhoto（含 heicReady / heicLoading / _heicPool 闭锁)
        load.mjs   ← loadImage · cachedLoadImage · handleFile · fillFrom
        heic2any.min.js 移入 vendor/,引用路径同步更新。
        Worker 由字符串字面量 + blob URL 改为独立文件 src/photo/heic-worker.js:
        classic script（因 importScripts 只存在于 classic worker),
        内含现有的 self.document OffscreenCanvas 垫片,
        用 importScripts('../../vendor/heic2any.min.js') 加载库,
        主线程 new Worker('src/photo/heic-worker.js') 同源创建。
        删除 location.protocol === 'file:' 时把 HEIC_WORKER_N 置 0 的分支
        —— 该运行方式不再支持。
        autoConvertPhoto 当前直接调 showBusy,改为接收一个 onProgress 回调,
        由调用方注入 busy 提示 —— 让解码层不依赖界面 DOM。
        handleFile 当前直接调 renderGrid 与 updatePreview,同样改为回调注入。
      error_cases:
        - { condition: "Worker 创建失败", behavior: "沿用现有降级:回退主线程解码" }
        - { condition: "importScripts 加载失败", behavior: "沿用现有降级,返回 null" }
  dependencies: [T7]
  reuse_candidates: 不适用。
  acceptance: |
    每个模块 ≤ 200 行;src/photo/ 下无 $ 或 getElementById 调用;
    http://localhost:8000 下 HEIC 批量上传走多核 Worker（DevTools 见多个 worker),
    安卓动态照片抽帧正常,Worker 失败时能回退主线程。

- id: T9
  title: UI 层抽出为 src/ui/,取色器再拆为四个模块
  file_path: src/ui/**, src/main.mjs
  functions:
    - name: UI 层切割
      behavioral_contract: |
        dom.mjs         ← $ · debounce · escHtml · bindDrop
        state.mjs       ← images · trackPoints · trackFiles · overlayCells · cropMode ·
                          trackOpacity · textOverlay · imageCache 与常量
                          CELL_MAX · CUSTOM_CELL_SIZE · CUSTOM_FULL_SIZE · PREVIEW_SIZE ·
                          SWATCH_COLORS · METRICS。
                          数组与对象以 const 导出（元素可变),标量以 getter/setter 函数导出,
                          因为 ES module 的具名导入是只读绑定。
        busy.mjs        ← BUSY_MOUNTS · showBusy · hideBusy
        photo-grid.mjs  ← renderGrid · triggerSingle · syncClearButtons（含 dragSrc)
        track-panel.mjs ← fillMetricsFromTrack · clearTrackError · loadTrackFiles ·
                          recomputeTrack · renderFileList · trackFileAction · clearTrack
        text-panel.mjs  ← syncText · syncCellPick · refreshAlignOptions · ALIGN_BY_HPOS
                          这三个函数当前困在 init 的闭包里,移出后 fillMetricsFromTrack
                          改为直接调 syncText,不再用 document.querySelector('.mv[data-k=...]') 绕过闭包
        preview.mjs     ← updatePreview · openModal · closeModal
        export-bar.mjs  ← setMode · doDownload（含 exporting 闭锁)
        controls.mjs    ← bindRangeNumber · bindColorDisplay · syncSwatch
        color-picker/index.mjs  ← state · SV/HUE 尺寸常量 · applyState · syncFromRgb ·
                                  syncFromHsv · openPicker · closePicker · initColorPickers ·
                                  ensurePopup · window.__cp* 导出
        color-picker/popup.mjs  ← buildPopup · positionPopup
        color-picker/canvas.mjs ← drawSvPanel · drawHueBar · updateCursors · updateSwatchPreview
        color-picker/inputs.mjs ← renderMode · updateInputs · setPickerMode · readSavedMode
        main.mjs 保留 init 的编排与首屏初始化,import 上述模块。
        recomputeTrack ↔ clearTrack 的双向依赖:两者同属 track-panel.mjs,模块内互调,不跨模块成环。
        preview → export-bar 的调用（openModal 用 compositeHighRes)改为 preview 直接
        import src/render/composite.mjs,不经 export-bar。
      error_cases:
        - { condition: "标量状态被跨模块直接赋值", behavior: "改用 setter 函数,import 绑定只读" }
        - { condition: "模块间出现循环 import", behavior: "把共享状态下沉到 state.mjs" }
  dependencies: [T8]
  reuse_candidates: 不适用。
  acceptance: |
    每个 src/ui/**/*.mjs 行数 ≤ 200;src/main.mjs ≤ 200 行;
    两条 node --test 命令全绿;
    http://localhost:8000 下完整流程逐项通过:批量上传 · 单格上传 · 拖文件进格 ·
    格间交换 · 单格移除 · 全部清空 · 六种轨迹格式 · 多文件拼接 · 预设色板 ·
    取色器四种输入模式 · 吸管 · 线宽 · 透明度 · 文字叠加全部字段 · 选格器 ·
    指标自动计算与手填覆盖 · 点预览开大图 · 两种导出方式 · ZIP 解压。

- id: T10
  title: 测试文件按被测对象重组,取材指向新文件
  file_path: tests/**
  functions:
    - name: 测试重组
      behavioral_contract: |
        tests/visible/wave1 与 tests/hidden/wave1 → tests/{visible,hidden}/ui/contract-css.test.mjs
          取材从「抓 index.html 的 style 块」改为「读 styles/ 下六个 css 文件并按 link 顺序拼接」
        tests/visible/wave2 与 hidden → tests/{visible,hidden}/ui/contract-html.test.mjs
          取材改为读 index.html 的 body 内容（已无 style 与内联 script)
        tests/visible/wave3 与 hidden → tests/{visible,hidden}/ui/contract-js.test.mjs
          取材改为读 src/ 下全部 .mjs 并拼接,或按断言所属模块分别读取
        tests/visible/color-space 与 hidden → tests/{visible,hidden}/core/color.test.mjs
        core.test.mjs → tests/core/{geo,metrics,zip,text-layout}.test.mjs
        fit.test.mjs → tests/parse/fit.test.mjs
        layout.test.mjs → tests/ui/layout.test.mjs
        全部断言主体逐字不变,只改取材来源与 import 路径。
        每个取材点保留自检哨兵,取材失效时报错而非静默全绿。
        新增断言守拆分结果:index.html 不含 style / 内联逻辑 / "base64,";
        每个 src/**/*.mjs 行数 ≤ 200;无算法存在两份定义;
        src/render/ 与 src/photo/ 下无 getElementById。
      error_cases:
        - { condition: "某断言的取材来源在新结构下不存在", behavior: "报告该断言原本守的是什么事实,由架构师决定归属" }
  dependencies: [T9]
  reuse_candidates: |
    全部断言主体与辅助函数复用,只换取材来源。
  acceptance: |
    测试总数不少于 206;两条 node --test 命令全绿;
    DEVFLOW.md 的测试命令按新路径更新并实际执行通过。

- id: T11
  title: 文档全面更新,推翻单文件与 file:// 前提
  file_path: AGENTS.md, PROJECT.md, PATTERNS.md, TECHSTACK.md, DEVFLOW.md, README.md
  functions:
    - name: 文档同步
      behavioral_contract: |
        全部改为只陈述当前事实:多文件 ES module 结构、本地起静态服务器、
        core 层是浏览器与 Node 共用的单一实现。
        AGENTS.md 铁律 1 陈述:按层分模块的多文件结构,无构建步骤、无包管理器、
        无运行时外部网络请求,第三方库 vendored 在 vendor/,本地开发起静态服务器。
        AGENTS.md 铁律 2 陈述:src/core 与 src/parse 的纯函数在 Node 下单测,浏览器 import 同一份。
        AGENTS.md 铁律 3 保留 UI 层级纪律,测试命令按新路径更新。
        TECHSTACK.md:浏览器运行时改为 ES module;目录结构改为新树;
        字体改为 assets/fonts/ 下独立 woff2;vendored 库路径改为 vendor/。
        DEVFLOW.md:本地运行改为 python3 -m http.server 8000;
        测试命令按新路径;layout 测试机制改为本地 http server。
        PATTERNS.md:架构原则改为按层分模块与各层职责边界
        （core 零浏览器 API · parse 分格式 · render 要 canvas 不碰界面 DOM ·
        photo 用回调对外通知 · ui 是唯一碰 DOM 的一层);
        模块边界一节陈述这五层的依赖方向为单向向下。
        PROJECT.md:模块地图改为新文件清单与职责。
        README.md:本地运行方式改为起静态服务器。
        六份文档中不出现 file:// 作为运行方式、不出现单文件交付、不出现手抄副本或双份实现,
        不出现任何改动前后的对照叙述。
      error_cases:
        - { condition: "某文档陈述与实际文件结构不符", behavior: "以实际 ls 输出与实际执行的命令为准" }
  dependencies: [T10]
  reuse_candidates: 不适用。
  acceptance: |
    grep 六份文档确认无 "file://"、无 "双击"、无 "单文件"、无 "副本"、无 "抄";
    DEVFLOW.md 每条命令实际执行通过;
    TECHSTACK.md 目录结构与 ls 实际输出逐行一致。
```

## Dependency Graph

```
T1（layout 测试基础设施）┐
T0（修 core.mjs 漂移）───┤
                         ↓
                    T2（字体）→ T3（CSS）→ T4（JS module + 删副本）
                                              ↓
                                         T5（core 层）
                                              ↓
                                         T6（parse 层）
                                              ↓
                                         T7（render 层）
                                              ↓
                                         T8（photo 层 + Worker 外置）
                                              ↓
                                         T9（ui 层 + 取色器四拆）
                                              ↓
                                         T10（测试重组）
                                              ↓
                                         T11（文档）
```

T2 至 T9 依次改动 `src/main.mjs` 或 `index.html`,按同文件串行。T0 与 T1 无文件交集,可并行。

## Execution Waves

| Wave | 单元 | 并行性 |
|---|---|---|
| 1 | T0, T1 | 可并行 |
| 2 | T2 | — |
| 3 | T3 | — |
| 4 | T4 | — |
| 5 | T5 | — |
| 6 | T6 | — |
| 7 | T7 | — |
| 8 | T8 | — |
| 9 | T9 | — |
| 10 | T10 | — |
| 11 | T11 | — |

## 迁移正确性策略

**按行号切割,不手抄。** 每个搬迁单元用 `sed -n '<start>,<end>p'` 取源码段,再补 `import` / `export`。

**守恒校验。** 每个搬迁单元交付时附带校验:把新模块的函数体与源文件对应行号段做 `diff`,除 `import` / `export` 关键字外应为空。校验脚本一次性使用,不提交。

**测试是行为不变的唯一判据。** 206 个现有测试的断言主体逐字不动,只改取材来源与 import 路径 —— 断言主体的 diff 为空是每个单元的验收项。

**基线留存。** T1 改造 `layout.test.mjs` 前先跑一次留存完整输出,改造后逐条比对。这个单元改的是测量工具本身,正确性判据只能是「同一页面测出同样几何」。

## Status

Completed（2026-07-29）。分支 `worktree-split-index-html`。

验收：`index.html` 1970 → 219 行；32 个源模块全部 ≤147 行；仓库内无任何算法存两份；231 个测试全绿（61 纯函数 + 154 静态断言 + 16 真实浏览器）；六份文档改为多文件 ES module 的当前事实。一项未做，见下表最后一行。

| 单元 | 状态 | 结果 |
|---|---|---|
| T0 修 core.mjs 两处漂移 | 完成 | `extractGeoJSONCoords` 保留 `ele`；`features`/`geometries` 取两侧并集保留 `Array.isArray` 守卫（畸形文件返回空数组而非抛错）；新增 14 个用例 |
| T1 layout 测试基础设施 | 完成 | 本地 http server 取代 `file://`，改造前后几何输出 SHA-256 一致 |
| T2 字体外置 | 完成 | 145 751 字符 base64 → `assets/fonts/` 三个 woff2 共 109 KB，`wOF2` 魔数校验通过 |
| T3 CSS 拆分 | 完成 | `styles/` 下六个连续区间文件，拼回与原 `<style>` 块逐字节一致，link 顺序等于原级联顺序 |
| T4 JS 迁出 + 删副本 | 完成 | `index.html` 1970 → 219 行；24 处副本定义删除；`main.mjs` 1474 → 1156 行 |
| T5 core 层拆分 | 完成 | 五个模块，七个源码段切割后零差异，跨段调用为零 |
| T6 parse 层拆分 | 完成 | 五个模块，`fit.mjs` 走 `git mv` 零增删 |
| T7 render 层 | 完成 | 四个模块共 157 行；`rebuildOverlay` / `renderTrackThumb` 改为收 color / width 参数，`main.mjs` 留 `repaintOverlay()` / `repaintThumb()` 两个取值口集中读 DOM；`src/render/` 零 DOM 引用 |
| T8 photo 层 + Worker 外置 | 完成 | `decode` 105 · `load` 37 · `heic-worker.js` 22；Worker 由独立 classic script 同源创建，blob URL 那套删除；`heic2any` 移入 `vendor/`；`file://` 降级分支删除；界面调用改 `onProgress` / `onFilled` / `onSettled` 回调注入 |
| T9a ui 基础层（state · dom · busy · controls） | 完成 | 四个模块共 80 行；可变状态改挂 `state` 对象（ES module 具名导入是只读绑定，整体赋值会抛 `Assignment to constant variable`）；尺寸常量跟着用它的模块走，不堆进 state |
| T9d 取色器拆分 | 完成 | 六个模块（19 / 51 / 45 / 126 / 147 / 78 行），拓扑序 `state < canvas < commit < inputs < popup < index`，机器验证无环；431 行仅四处偏离原文，全是注入改造；浏览器实测色相拖动恰好派发一次 `input` 事件、三模式回写、localStorage、两条关闭路径 |
| T9b+c ui 面板层（preview · photo-grid · track-panel · export-bar） | 完成 | 四个模块（59 / 46 / 88 / 41 行）；`compositeState` 下沉到 `preview.mjs` 消掉 `preview ↔ export-bar` 的环（它是 modal 大图与 9 格导出的共享入参口）；`photo-grid.mjs` 留 `gridHooks.photoHooks` 槽位（这个环不能下沉，否则推翻「回调由装配层注入」）；`main.mjs` 327 → 132 行 |
| T10 测试取材调整 | 完成 | 三处取材改为显式来源并加自检哨兵；`wave3` 的 busy 断言拆成 `progressCall` / `progressMount` 两个匹配器 |
| T10' 测试文件按被测对象改名 | 未做 | `wave1` / `wave2` / `wave3` 这些开发批次编号对读者零信息量，改名为 `contract-css` / `contract-html` / `contract-js` 之类更好，但纯属组织性改动、不影响任何断言，收益低于它带来的 diff 噪音。记为后续 |
| T11 文档更新 | 完成 | 六份文档（含 README）改为按层分模块的当前事实，`file://`、双击、单文件、手抄副本这些前提全部清除 |

### 计划外的产出

**`tests/smoke.test.mjs`（九项）与 `tests/helpers/browser.mjs`。** 原 plan 的测试策略只有静态断言与几何断言，两者都测不到「应用还跑不跑」——而本 plan 要把 1476 行搬进约 25 个模块并改若干签名，缺一个行为验收工具。这一份在真实 Chrome 里跑完整链路：module 加载 → import 纯函数模块 → DOMParser 解析 GPX → 指标计算 → 批量上传 9 张照片 → 九宫格填满 → 预览重建 → 改轨迹颜色后缩略图变色。第 9 项专门守 T7 的签名改动（渲染层从参数取色而非读 DOM），第 6–8 项守 T8 的回调注入。

`tests/helpers/browser.mjs` 把静态服务器、Chrome 探测、`renderWithProbe` 抽成共用，`layout.test.mjs` 因此从 226 行降到 149 行。

### 过程中修正的三处取材缺陷

拆文件让三处原本靠 `index.html` 单文件形态成立的取材失效，都已改为显式来源并加自检哨兵（取材失效时报错，而非在空字符串上静默全绿）：

- `wave1` 抓 `<style>` 块 → 改为从 `index.html` 的 `<link>` 列表推导并按序拼接，级联顺序天然一致，将来加新 CSS 文件自动覆盖。
- `wave3` 切「最后一段有内容的 `<script>`」 → 改为递归扫 `src/` 下全部模块。
- `wave2` 靠 `</style>` 定位 → 改为取 `<body>` 内容。另引入「`index.html` + `src/` 源码并集」供四条文案断言使用：指标行的 placeholder 由 JS 动态生成，文案搬进模块后正面断言查不到、负面断言（旧文案不应出现）会变成假阴性。

### 两条执行期查明的环境限制

**`--virtual-time-budget` 下测不了 Web Worker 的运行时行为。** 主线程 `setTimeout` 走虚拟时钟瞬间到期，Worker 在独立线程走真实时钟（`importScripts` 装 1.35 MB 的 heic2any 要几百毫秒），主线程虚拟时钟跑完就 dump，Worker 回复必然赶不上；`onmessage` 与 `onerror` 都不触发，还会把整个探针的 JSON 输出拖成 `Unexpected end of JSON input`。因此 HEIC Worker 改为验静态事实与资源可达性：按 worker 脚本自身基准解析库路径后 fetch 确认 200 与字节数（worker 内路径相对自身解析、主线程注入那条相对页面解析，两个基准不同且搞错不报错，只静默退化成「HEIC 转不了」），加上静态断言 worker 脚本无 `import`/`export`。真实 HEIC 解码留给浏览器手工过。

**探针脚本必须写成 `<script type="module">`。** classic script 会先于 module 执行，那时 `main.mjs` 的事件监听还没绑上、取色器动态插入的元素还不存在 —— `layout.test.mjs` 的第 5 项断言就是这样先红的。

### 关联

SEO 优化另开 GitHub issue #7 跟踪，不在本 plan 范围。
