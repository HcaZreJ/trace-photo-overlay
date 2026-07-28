# 轨迹照片九宫格 · trace-photo-overlay

把码表或户外 app 记录的 GPS 轨迹叠加到 9 张照片上，方便发朋友圈九宫格。

**在线使用**：<https://hcazrej.github.io/trace-photo-overlay/>

![示例](./assets/demo.png)

上图用[环太湖骑行](https://baike.baidu.com/item/环太湖骑行)的 4 段 fit（398.3 km / +457 m）当轨迹、9 张灰底当占位照片，示意工具的输出结构。真实使用时把灰底换成你自己的骑行/徒步/跑步照片。

## 功能

- **读码表或户外 app 导出的轨迹文件**：GPX / KML / TCX / FIT / GeoJSON / CSV；可以一次导入多个文件按顺序首尾拼接，适合码表分段记录的多日长途
- **9 张照片支持多种格式**：jpg / png / webp / HEIC / iPhone 实况照片；HEIC 和实况在浏览器内解码成 jpg
- **自动计算指标**：从轨迹算出距离、时长、均速、配速、总爬升，也可以手填覆盖
- **两种照片处理方式**：居中裁切成正方形；或按原比例居中、四周补黑边
- **一次性导出 ZIP**：内含 `1.jpg` … `9.jpg`
- **纯前端**：照片和轨迹不离开你的浏览器

## 开发

单页 vanilla JS，无构建步骤，用浏览器直接打开 `index.html` 即可运行。三个源文件：

- `index.html` — 全部 UI 与交互逻辑，含 DOM 事件、canvas 合成、HEIC 解码调用
- `core.mjs` — 纯逻辑模块：Web Mercator 投影、Haversine 距离、运动时长与爬升算法、Catmull-Rom 平滑、GeoJSON / CSV 坐标提取、文字块布局、STORE 模式 ZIP 打包
- `fit.mjs` — 最小 FIT 二进制解析器，只读 record 消息（global msg 20）里的经纬度、海拔、时间戳

`core.mjs` 与 `fit.mjs` 可以在 Node 里独立测试：

```bash
node --test core.test.mjs fit.test.mjs
```

## License

[PolyForm Noncommercial 1.0.0](./LICENSE)（仅限非商业用途）

## 致谢

灵感来自 [旅图九格](http://43.136.132.103:3000/)。它同样是纯前端、照片不上传的九宫格工具，只是路线是预设的。我想能读自己的码表或户外 app 录出来的 GPS 轨迹，就照着这个想法写了这一版。
