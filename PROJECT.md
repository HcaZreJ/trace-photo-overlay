# PROJECT.md

## 项目目的

把码表或户外 App 记录的运动轨迹叠加到 9 张照片上，拼成能发朋友圈的九宫格，导出为 ZIP（内含 `1.jpg` … `9.jpg`）。照片和轨迹全程在浏览器本地处理，不上传。

在线地址：<https://hcazrej.github.io/trace-photo-overlay/>

## 功能清单与状态

| 功能 | 状态 |
|---|---|
| 轨迹文件解析：GPX / KML / TCX / FIT / GeoJSON / CSV | 已上线 |
| 多文件按顺序首尾拼接成一条轨迹（码表分段记录的多日长途） | 已上线 |
| 九宫格照片：批量上传、点单格上传、拖文件进格、格间拖动交换、单格移除、全部清空 | 已上线 |
| HEIC / iPhone 实况照片浏览器内解码成 JPG（Web Worker 并行） | 已上线 |
| 轨迹线条样式：颜色（7 色预设 + 自定义取色器）、线宽、透明度 | 已上线 |
| 自定义取色器：饱和明度面板 + 色相条 + 吸管 + HEX/RGB/HSL 常显分段，模式跨次打开保留 | 已上线 |
| 文字叠加：指定格 + 标题 + 日期 + 5 项指标 + 字体 / 位置 / 对齐 / 颜色 / 描边 / 透明度 | 已上线 |
| 指标自动计算（距离 / 时长 / 均速 / 配速 / 爬升），可手填覆盖 | 已上线 |
| 左侧实时预览（3×3，恒 1:1 居中裁切，等于朋友圈网格的样子） | 已上线 |
| 点预览格看点开后的大图（modal） | 已上线 |
| 两种导出方式：每张居中裁成正方形 / 不裁切按原始比例导出完整照片 | 已上线 |
| 导出 ZIP（STORE 模式，零依赖打包） | 已上线 |
| 「数据是怎么算的」折叠帮助（算法解释、与 App 的差异、格式科普） | 已上线 |

## 核心数据结构

`src/ui/state.mjs` 导出的 `state` 对象，没有状态管理库。挂在对象上而不是逐个具名导出，因为 ES module 的具名导入是只读绑定，跨模块整体赋值会抛 `Assignment to constant variable`：

| 字段 | 形状 | 含义 |
|---|---|---|
| `state.images` | 长度 9 的数组，元素为 JPEG dataURL 字符串或 `null` | 九宫格照片（已缩放到 `CELL_MAX`），下标 0–8 对应第 1–9 格 |
| `state.trackFiles` | 数组，元素为 `{name, format, points}` | 已导入的轨迹文件，按数组顺序首尾拼接 |
| `state.trackPoints` | 轨迹点数组，或 `null` | 所有段合并后的轨迹点 |
| `state.overlayCells` | 长度 9 的数组，元素为 canvas 或 `null` | 9 个轨迹叠层切片 |
| `state.trackOpacity` | 0–1 | 轨迹叠层透明度。颜色与线宽不进状态对象，由 `ui/track-panel.mjs` 的 `repaintOverlay()` / `repaintThumb()` 从 `#trackColor` / `#trackWidth` 现读现传给渲染层 |
| `state.cropMode` | `'crop'` \| `'keep'` | 导出方式。`crop` 每张居中裁成正方形；`keep` 按原图尺寸导出完整照片，不加黑边 |
| `state.textOverlay` | `{enabled, cell, title, date, font, hpos, align, textColor, strokeColor, opacity, metrics}` | 文字叠加配置。`cell` 是 0–8 的格号；`metrics` 是 5 个 `{show, value}` |
| `state.imageCache` | `Map` | dataURL → 已解码的 `Image`，避免预览重画时反复解码 |

尺寸常量不进 `state`，跟着用它的模块走：`CELL_MAX` 在 `photo/load.mjs`，`CUSTOM_CELL_SIZE` / `CUSTOM_FULL_SIZE` 在 `render/track-overlay.mjs`。

轨迹点的元素形状：`{lng, lat, ele?, time?}`。`ele` / `time` 可能缺失（只有坐标的规划路线文件），指标计算按缺失降级。

## 模块地图

按层分模块，依赖单向向下。逐文件行数见 `TECHSTACK.md` 的目录结构。

| 位置 | 职责 |
|---|---|
| `index.html` | 只有 HTML 结构、七个 `<link>`、一个 `<script type="module">` |
| `styles/` | 按主题分七个文件，`<link>` 的先后即级联顺序。`tokens.css` 是设计 token 的单一来源 |
| `src/core/` | 零浏览器 API 的纯函数：Web Mercator 投影与 Catmull-Rom 平滑、Haversine 距离与运动指标、颜色空间互转、STORE 模式 ZIP 打包、文字块水平布局。Node 直接 import 单测，浏览器 import 同一份 |
| `src/parse/` | 一格式一模块：GPX / TCX / KML（要 `DOMParser`，只在浏览器用）、FIT 二进制、GeoJSON、CSV，加一个按扩展名分派的入口 |
| `src/render/` | canvas 绘制：轨迹叠层全图与切格、缩略图、文字卡、单格高清合成。要 canvas 但不碰界面 DOM，颜色与线宽从参数收 |
| `src/photo/` | 照片入格与缩放、HEIC / 实况照片的三级降级解码调度、Worker 池。`heic-worker.js` 是 classic script |
| `src/ui/` | 唯一碰 DOM 的一层：状态对象、DOM 小工具、busy 提示、控件联动、预览与 modal、九宫格、轨迹面板、导出条，取色器另占一个子目录再分六层 |
| `src/main.mjs` | 装配层：事件接线、首屏初始化、把各模块的 hooks 槽位填上 |
| `vendor/` | vendored 第三方库（heic2any，HEIC/HEIF 解码） |
| `assets/fonts/` | canvas 绘字用的三个 woff2 |
| `core.test.mjs` / `fit.test.mjs` | `src/core/` 与 `src/parse/` 纯函数的 Node 原生测试 |
| `tests/` | 静态断言（`visible` / `hidden`）、`layout.test.mjs` 的真实几何断言、`smoke.test.mjs` 的端到端行为验收，浏览器相关的两份共用 `helpers/browser.mjs` |
| `sample-ride.gpx` / `sample-route.gpx` | 手动测试用的示例轨迹 |
| `assets/demo.png` | README 演示图 |
