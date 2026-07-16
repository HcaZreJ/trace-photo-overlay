# Feature: 工作台 UI/UX 重构（对齐 trace-video-overlay）

## Overview

把 cycling-grid（轨迹照片九宫格）从单栏纵向布局重构为**左预览 / 右材料**的工作台布局，视觉语言对齐姊妹项目 trace-video-overlay（参照 commit `4f45285 feat: UI/UX 工作台重构`）。解决三个明确的 UX 痛点，并整体统一到工作台风格。

## Intent Brief

- **Goal**：预览常驻可见、参数可精确增量调整、预览如实反映朋友圈九宫格所见。
- **Motivation**：现状三痛点——① 预览在页面最底部，调参数要来回滚动；② 线宽只有拖拽 slider，看不到精确值、不知调了多少；③「保持原比例」模式下预览画的是加黑边的完整照片，跟朋友圈网格（1:1 居中裁切）不符，混乱。
- **Known context**：单文件 vanilla JS（`index.html` + `core.mjs` + `fit.mjs`）；核心几何/解析/ZIP 有 node 单测（`core.test.mjs`/`fit.test.mjs`）；内联 Inter/Oswald/Nunito base64 字体（`index.html:9-11`，原样保留）；姊妹项目 trace-video-overlay 已实现 `.workspace{grid:1fr 400px}` + sticky `.stage` + `.fieldrow`（slider+number）+ sticky `.export-actions`。
- **Constraints**：纯前端零后端零上传不变；现有全部功能（HEIC 解码池、轨迹多格式解析、拖拽排序、文字卡、ZIP 导出）行为不变；`core.mjs` 单测保持全绿。
- **Non-goals**：不改核心算法/解析/导出格式；不加后端/网络请求；不改 `core.mjs`/`fit.mjs`。
- **Success criteria**：桌面端左预览 sticky 常驻、右侧材料栏可滚；线宽/透明度都有 slider+数值框双向联动；预览九宫格恒显 1:1 居中裁切，点任意格弹出该格「完整图」；窄屏塌成单栏、预览变顶部 sticky。
- **Assumptions / decisions（已与用户对齐）**：
  - 痛点③ = 预览恒显 1:1 裁切 + **点击某格弹出该格完整图**（还原朋友圈点进去观感）。
  - 视觉 = **整体对齐姊妹项目工作台**（深色中性面板 + fieldrow 控件 + sticky 导出）。
  - 品牌色**保留 cycling-grid 绿色** `#4ade80`（绿=骑行/户外身份，已深度用于轨迹默认色/色板），其余骨架/面板中性色对齐姊妹项目。

## Alignment Gate

- **I will implement**：左右两栏工作台布局（预览左 sticky / 材料右）；深色工作台配色（绿强调）；线宽/透明度/文字透明度加数值输入框（slider↔number 双向同步）；预览恒 1:1 居中裁切；点预览格弹出完整图 modal；sticky 底部导出按钮；窄屏单栏回退。
- **I will not implement**：任何算法/解析/导出逻辑变更；后端；`core.mjs`/`fit.mjs` 改动；改品牌绿为蓝。
- **Acceptance**：见 Success criteria；`node --test core.test.mjs fit.test.mjs` 全绿；所有 `getElementById` 目标 id 在 HTML 中存在。

## Work-Unit Specs

单文件 `index.html`，全部改动落同一文件，串行实施（架构师直接操刀：DOM/CSS/canvas 无 node 可测纯函数面，盲测分离不适用）。

- **WU-1 · 样式系统重写**（`index.html` `<style>` 内，保留 `:9-11` 字体行）
  - `:root` 采用工作台 token（`--bg/--panel/--line/--fg/--dim/--accent(#4ade80)/--accent-strong`），并保留旧 token 别名（`--card/--border/--text/--sub/--muted`）以复用现有组件样式。
  - 新增 `.workspace`（grid 1fr/400px）、`.stage`（sticky 左预览）、`.controls`、`.section`+`h2`、`.field`、`.fieldrow`、`.val`、`.export-actions`（sticky 底）、`.modal` 系列。
  - 替换旧布局类（`.wrap` 单栏、`.card`/`.step-*`、`.preview-wrap` 底部）；`.preview-grid` 迁到 stage。
  - 保留并按新 token 复用：dropzone、track-body、ctrl-row、swatches、file-row、btn、seg、grid9/cell、switch-row/text-fields/style-row/metrics、about、busy。
  - 验收：桌面两栏、sticky 生效；窄屏（≤820px）单栏、预览顶部 sticky。

- **WU-2 · body 结构重排**（`index.html` `<body>`）
  - 顶栏 `<header>`（品牌 + 隐私徽标）→ `.workspace`：左 `.stage`（stage-title + `#previewGrid` + `#stageEmpty` 空态 + stage-hint 说明「网格 1:1 裁切 · 点格看完整图」）；右 `.controls`（section：运动轨迹 / 九宫格照片 / 文字标注 / 数据说明 + sticky `.export-actions` 含 `#downloadBtn`）。
  - 追加 `#modal`（backdrop + `#modalCanvas` + `#modalCap` + 关闭）。
  - 线宽/透明度/文字透明度 ctrl-row 内在 range 后追加 `<input type=number class=val>`。
  - 九宫格照片区加一行说明：保持原比例只影响导出与点开的完整图，网格缩略图始终 1:1。
  - 验收：所有原有交互元素齐备，id 不丢。

- **WU-3 · JS 行为接线**（`index.html` `<script>`）
  - `drawCell`：预览恒用 1:1 居中裁切分支（去掉 keep 黑边分支）；`compositeHighRes`（导出）保持 keep/crop 双分支不变。
  - `updatePreview`：改为切换 `#stageEmpty`/`#previewGrid` 显隐；预览 canvas 加 `click→openModal(i)`。
  - 新增 `bindRangeNumber(rangeId,numId,onChange)`（slider↔number 双向、夹取 min/max），接线 trackWidth/trackOpacity/textOpacity。
  - 新增 `openModal(idx)`（用 `compositeHighRes` 渲染完整图到 `#modalCanvas` + 依 cropMode 写 caption）/`closeModal`；接线 backdrop/关闭/Esc。
  - 移除对已删 `#previewWrap` 的引用。
  - 验收：三痛点交互可用；`node --test` 全绿；id 引用完整。

## Dependency Graph

WU-1（样式）→ WU-2（结构，依赖新类）→ WU-3（接线，依赖新结构）。同一文件，线性串行。

## Execution Waves

单波串行：WU-1 → WU-2 → WU-3 →（集成验证：单测 + id 完整性 + 视觉自查）。

## Status

Completed — 三痛点 + 视觉对齐全部落地；47/47 单测通过；playwright 截图验证桌面/移动/modal 三态。
