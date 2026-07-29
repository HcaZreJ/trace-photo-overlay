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

`index.html` 内联脚本的全局状态，没有状态管理库：

| 变量 | 形状 | 含义 |
|---|---|---|
| `images` | 长度 9 的数组，元素为 JPEG dataURL 字符串或 `null` | 九宫格照片（已缩放到 `CELL_MAX`），下标 0–8 对应第 1–9 格 |
| `trackFiles` | 数组，元素为 `{name, format, points}` | 已导入的轨迹文件，按数组顺序首尾拼接 |
| `trackPoints` | 轨迹点数组，或 `null` | 所有段合并后的轨迹点 |
| `overlayCells` | 长度 9 的数组，元素为 canvas 或 `null` | 9 个轨迹叠层切片 |
| `trackOpacity` | 0–1 | 轨迹叠层透明度。颜色与线宽不进全局状态，直接从 `#trackColor` / `#trackWidth` 读 |
| `cropMode` | `'crop'` \| `'keep'` | 导出方式。`crop` 每张居中裁成正方形；`keep` 按原图尺寸导出完整照片，不加黑边 |
| `textOverlay` | `{enabled, cell, title, date, font, hpos, align, textColor, strokeColor, opacity, metrics}` | 文字叠加配置。`cell` 是 0–8 的格号；`metrics` 是 5 个 `{show, value}` |

轨迹点的元素形状：`{lng, lat, ele?, time?}`。`ele` / `time` 可能缺失（只有坐标的规划路线文件），指标计算按缺失降级。

## 模块地图

| 文件 | 职责 |
|---|---|
| `index.html` | 全部 UI：内联 CSS（`<style>`）、HTML 结构、内联脚本（DOM 事件、canvas 合成、HEIC 解码调度、ZIP 下载）。同时持有 `core.mjs` / `fit.mjs` 全部纯函数的同算法副本 |
| `core.mjs` | 纯逻辑：Web Mercator 投影、Haversine 距离、运动时长 / 均速 / 配速 / 爬升、Catmull-Rom 平滑、轨迹投影到正方形画布、GeoJSON 与纯文本坐标提取、文字块水平布局、STORE 模式 ZIP 打包、颜色空间互转（HEX / RGB / HSL / HSV，供取色器使用） |
| `fit.mjs` | 最小 FIT 二进制解析器，只读 record 消息（global msg 20）的经纬度、海拔、时间戳 |
| `core.test.mjs` / `fit.test.mjs` | 上述两个模块的 Node 原生测试 |
| `tests/` | 对 `index.html` 的静态断言（`visible` / `hidden`）、`core.mjs` 颜色函数的测试、`layout.test.mjs` 的真实几何断言 |
| `heic2any.min.js` | vendored 第三方库，HEIC/HEIF 解码 |
| `sample-ride.gpx` / `sample-route.gpx` | 手动测试用的示例轨迹 |
| `assets/demo.png` | README 演示图 |
