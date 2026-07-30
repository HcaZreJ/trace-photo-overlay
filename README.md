# 轨迹照片九宫格 · trace-photo-overlay

把码表或户外 app 记录的 GPS 轨迹叠加到 9 张照片上，方便发朋友圈九宫格。

**在线使用**：<https://hcazrej.github.io/trace-photo-overlay/>

<img src="./assets/demo.png" alt="示例" width="420">

上图用一趟环太湖骑行的 4 段 fit（398.3 km / +457 m）当轨迹、9 张灰底当占位照片，示意工具的输出结构。真实使用时灰底会是你自己的骑行/徒步/跑步照片。

## 功能

- **读码表或户外 app 导出的轨迹文件**：GPX / KML / TCX / FIT / GeoJSON / CSV；可以一次导入多个文件按顺序首尾拼接，适合码表分段记录的多日长途
- **9 张照片支持多种格式**：jpg / png / webp / HEIC / iPhone 实况照片；HEIC 和实况在浏览器内解码成 jpg
- **自动计算指标**：从轨迹算出距离、时长、均速、配速、总爬升，也可以手填覆盖
- **两种导出方式**：每张居中裁成正方形；或不裁切、按原始比例导出完整照片
- **一次性导出 ZIP**：内含 `1.jpg` … `9.jpg`
- **纯前端**：照片和轨迹不离开你的浏览器

## 开发

单页 vanilla JS + 原生 ES module，无构建步骤、无包管理器、无运行时的外部网络请求。起一个静态服务器就能跑：

```bash
python3 -m http.server 8000   # 然后开 http://localhost:8000/
```

按层分模块，依赖单向向下：

| 位置 | 内容 |
|---|---|
| `index.html` | HTML 结构、`<link>`、一个 `<script type="module">` |
| `styles/` | 设计 token、基础样式、布局、控件、取色器、组件 |
| `src/core/` | 纯函数：Web Mercator 投影、Haversine 距离、运动时长与爬升、Catmull-Rom 平滑、文字块布局、STORE 模式 ZIP 打包、颜色空间互转 |
| `src/parse/` | 轨迹格式：GPX / KML / TCX（XML）、FIT（二进制）、GeoJSON、CSV |
| `src/render/` | canvas 绘制：轨迹叠层与切格、缩略图、文字卡、高清合成 |
| `src/photo/` | 照片入格与 HEIC / 实况照片解码（Web Worker 多核并行） |
| `src/ui/` | 界面状态与各面板的 DOM 逻辑 |
| `vendor/` | vendored 第三方库（heic2any） |
| `assets/fonts/` | 内嵌 canvas 绘字用的 woff2 |

`src/core/` 与 `src/parse/` 不碰 DOM，在 Node 里直接测：

```bash
node --test core.test.mjs fit.test.mjs
```

完整测试命令与各套测试守什么见 [DEVFLOW.md](./DEVFLOW.md)。

## License

[PolyForm Noncommercial 1.0.0](./LICENSE)（仅限非商业用途）

## 致谢

灵感来自 [旅图九格](http://43.136.132.103:3000/)。它同样是纯前端、照片不上传的九宫格工具，只是路线是预设的。我想能读自己的码表或户外 app 录出来的 GPS 轨迹，就照着这个想法写了这一版。
