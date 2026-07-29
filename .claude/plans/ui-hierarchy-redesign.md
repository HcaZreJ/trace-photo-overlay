# Feature: UI 信息层级重构（ui-hierarchy-redesign）

## Overview

重构 `index.html` 的界面信息层级与全部 UI 文案。工作台骨架（左 sticky 预览 + 右 400px 材料栏 + sticky 底部导出条）、深色主题、绿色品牌 accent 全部保留——与姊妹项目 trace-video-overlay 共享的设计系统不动。重构对象：**右栏区块的顺序与主次、强调色的语义、字阶、说明文字的层级、全部 UI 文案、两处交互（选格方式、错误提示方式）**。

两套纪律作为依据，实现时同样遵守：
- `~/.claude/skills/interface-design`：每个视觉差异必须编码一个信息差异；一屏一焦点；强调色单义；并列即同级、同级同装；字阶 ≤3；并列数 ≤4；分组靠间距；组件隐喻贴合。
- `~/.claude/skills/de-ai-writing`：UI 文案用大家都在用的词，句子成分写全，短文本必须让第一次读到的人不猜就懂。第四节「文案总表」已按此流程定稿并通过残渣检测；实现时**逐字使用总表文案**，需要新增文案时先过该 skill 的首读测试。

## Intent Brief

- **Goal**：用户打开页面第一眼就知道先做什么、每个按钮是干嘛的；满 9 格后视线自然落到下载按钮；所有文案不猜就懂。
- **Motivation**：现版三个 section 名词并列（轨迹/照片/文字），必选可选无区分、无顺序感；绿色同时表达品牌、选中、主按钮、重点词、隐私 5 种含义；字号 9 种；关键使用说明塞在灰色小字里；部分文案（「保持原比例」的语义、「位置」vs「对齐」）读者无法从字面理解。
- **Known context**：单文件 vanilla JS，无构建步骤；`core.mjs`/`fit.mjs` 是纯逻辑不涉 UI；窄屏 ≤820px 塌单栏（此时左预览在上、材料栏在下，文案里的方位词一律用步骤号代替「左边/右边」）。
- **Constraints**：不改合成/解析逻辑；不改导出产物；工作台骨架与绿 accent 保留；改动全部落在 `index.html` 的 CSS/HTML 及少量 JS，外加 README 一处事实修正。
- **Non-goals**：不重做视觉风格（配色基调、圆角、暗色主题不变）；不加新功能；「位置」「对齐」两个下拉保持现状（用户确认保留）；`core.mjs`、`fit.mjs`、测试文件零改动。
- **Success criteria**：见「验收清单」。

## Alignment Gate

- **I will implement**：右栏改为带序号的步骤流；accent 语义收敛；字阶归并为 3 阶；说明文字分层；全部文案按总表替换；反馈就近；「加在哪一格」改为迷你九宫格选择器；轨迹解析失败改为卡内红字提示。
- **I will not implement**：合并「位置」「对齐」两个下拉（用户决定保留现状）。
- **Open assumptions**：无。
- **Acceptance criteria**：验收清单全过 + 四种状态截图对照。

## Assumption Ledger

| # | Assumption | Confidence | Impact if Wrong | Status |
|---|---|---:|---:|---|
| A1 | 保持工作台骨架与绿 accent（姊妹项目设计系统） | high | low | memory 佐证，定案 |
| A2 | 步骤顺序改为 照片→轨迹→文字（必需材料前置） | — | — | 用户已确认（2026-07-28） |
| A3 | 「裁成正方形 / 保留完整照片」二选一从照片区移入导出条 | — | — | 用户已确认（2026-07-28） |
| A4 | 「数据说明」帮助区从卡片降级为无边框折叠区 | — | — | 用户已确认（2026-07-28） |

---

## 一、功能全量清单（现状盘点，实现者对照用）

### 输入材料
- **九宫格照片（必需，9 张才能导出）**：批量上传按钮；点单格上传；拖文件进格子；格间拖动交换；单格移除（hover ×）；全部清空；HEIC/实况照片浏览器内解码（busy 提示）。
- **运动轨迹（可选）**：dropzone 点击/拖入，多选（GPX/KML/GeoJSON/TCX/FIT/CSV），多文件按顺序连成一条；文件列表（序号/文件名/点数/上移/下移/移除）；轨迹缩略图 canvas；统计（N 段 · M 点）；线条样式（色板 + 取色器 + hex、线宽 slider+number、透明度 slider+number）；清除轨迹。
- **加文字（可选）**：总开关；加在第 N 格（现为 select `#textCell`）；标题输入；日期输入；5 项指标（距离/时长/均速/配速/爬升，各带勾选 + 值输入，导入轨迹自动填可改）；字体（3 选）；位置（靠左/居中/靠右）；对齐（选项随位置联动：靠左→左对齐/居中，居中→仅居中，靠右→右对齐/居中）；文字色 + 描边色（picker+hex）；透明度。

### 预览与导出
- 左舞台：3×3 实时合成预览（恒 1:1 居中裁切 = 朋友圈网格的样子）；空态提示。
- 点预览格 → modal 大图（还原朋友圈点开一张图的样子）+ 说明 caption。
- 导出方式二选一（`cropMode`）：`crop` = 每张居中裁成正方形；`keep` = **按原始比例导出完整照片，代码不加黑边**（`compositeHighRes` 的 keep 分支 canvas 尺寸即原图尺寸）。两种方式下朋友圈九宫格缩略图都显示成正方形（微信自己裁的），差别只在点开的大图和导出文件。
- 下载 ZIP（`1.jpg`…`9.jpg`，STORE 打包），9 格全满才可点。

### 元信息 / 说明
- 隐私声明（本地处理不上传）；「数据是怎么算的」折叠帮助（算法解释、与 App 差异、格式科普、手动改数字的提示）；页脚。

---

## 二、信息层级大纲（重构后的目标结构）

页面唯一目标：**做出一套可发朋友圈的轨迹九宫格并下载**。
第一眼该看的：未满 9 格时 → 第 1 步照片卡；满 9 格时 → 绿色下载按钮。

```
产出九宫格 ZIP
├── 左舞台 = 结果镜像（反馈，非操作对象）
│   ├── 区域标签「预览：朋友圈里看到的样子」（辅注阶）
│   ├── 3×3 预览（空态文案引导去第 1 步）
│   └── 点格 → modal 大图
├── 右栏 = 步骤流（顺序由序号承载）
│   ├── 1 · 上传 9 张照片【必需】
│   │   ├── 标题行：「1 · 上传 9 张照片」＋右侧 ghost「清空照片」
│   │   ├── 上传行：「批量上传」btn
│   │   ├── 3×3 格（点格单传 / 拖入 / 拖动交换）
│   │   └── 辅注一行：点任意格子上传一张照片 · 拖动照片交换位置
│   ├── 2 · 导入运动轨迹【可选】
│   │   ├── 标题行：「2 · 导入运动轨迹」＋「可选」pill ＋右侧 ghost「清除轨迹」
│   │   ├── 未导入：dropzone（大字动作 + 小字格式与多选说明）
│   │   ├── 解析失败：dropzone 下红字错误行（替代 alert）
│   │   └── 已导入：缩略图 + 统计 + 文件列表 → 线条样式组（颜色/线宽/透明度）
│   └── 3 · 加文字【可选】
│       ├── 标题行：「3 · 加文字」＋「可选」pill
│       ├── 开关行（勾选即开启）：「在一张照片上加文字」
│       ├── 选格行：「加在哪一格」＋迷你 3×3 选择器（替代 select）
│       ├── 子组·写什么：标题 / 日期 / 指标组（5 行同装）
│       └── 子组·长什么样：行1 字体·位置·对齐；行2 文字·描边·透明度
├── 4 · 导出（sticky 底部条）
│   ├── 导出方式 seg：「裁成正方形」/「保留完整照片」＋随选中切换的一行辅注
│   ├── 主按钮：未满 → 中性禁用；满 9 → 绿色实心（全页唯一静态 accent）
│   └── 状态行：未满「已上传 n / 9 张照片」；满后为发圈提示（见总表）
└── 元信息层（视觉降级，不与步骤卡同装）
    ├── 隐私 pill（header，中性灰）
    ├── 「数据是怎么算的？」折叠帮助（无边框，紧跟第 3 步之后）
    └── 页脚
```

顶层并列检查：右栏卡片 = 3 张步骤卡（共同总体名词 = 步骤），≤4 ✓。指标 5 行为同类清单（总体名词 = 指标），同装可扫描，接受为已知权衡。

---

## 三、样式规则（tokens 与语义，实现者照此写 CSS）

### 3.1 颜色语义（基色值全部不变，变的是使用规则）

| Token | 值 | 唯一语义 |
|---|---|---|
| `--accent` #4ade80 | 绿 | **「去做/正在做的主动作」**：满 9 格后的下载按钮（静态唯一）＋瞬时反馈（拖放落点高亮、focus outline） |
| `--danger` #f87171 | 红 | 仅错误/失败提示（本方案中唯一出处：轨迹解析失败错误行） |
| `--fg` #e8efea | 白 | 标题、正文、选中态反白 |
| `--dim` #8b968f / `--muted` #6b746e | 灰 | 仅元信息（格式清单、快捷说明、状态行、页脚） |
| `--accent2` #fb923c | 橙 | 内容色（照片上轨迹线的默认色），非 UI 色 |

**选中态统一样式**：fg 反白（`background:var(--fg);color:var(--bg);font-weight:700`）。用于导出方式 seg 的选中项和迷你选择器的选中格——同一含义「当前选中」同一样式。

**去色清单**（每一条都是「该视觉差异不编码信息差异」的修复）：
- `h1 .em` 去绿 → h1 全 fg 色（HTML 里 `<span class="em">` 直接删掉）。
- `.privacy` pill 去绿底绿边 → `border:1px solid var(--line)`、字 `var(--dim)`，盾 icon 同色。
- `.seg button.on` 绿底 → 改用上述选中态反白。
- `.file-row .seq` 绿底 → 与 `.cell .badge` 同装：`background:rgba(0,0,0,.6);color:#fff`（同一含义「序号」同一样式）。
- `.stage-hint b`、`.modal-cap b` 的绿 → `color:var(--fg)`（粗体已够）。
- `.about-body li::before`、`.about summary::before`、`.about-body .tip` 的绿 → 中性：bullet 用 `var(--dim)`，tip 改 `background:rgba(255,255,255,.04);border:1px solid var(--line);color:var(--sub)`。
- `.busy`、`.spin` 的绿 → `var(--dim)` 基调（spinner 顶色 `var(--fg)`）。
- `.cell:hover` 绿边 → `border-color:var(--dim)`；`.preview-grid canvas:hover` 亮度提升保留。
- `.modal-close:hover` 绿底 → `background:rgba(255,255,255,.12)`。
- `a{color:var(--accent)}` → `color:var(--fg);text-decoration:underline`。
- `.switch-row input`、`.metric-row input[type=checkbox]` 的 `accent-color` → `var(--fg)`（勾选框表达「这一项已选中」，与选中态同用 fg；range 滑块表达「正在调节」这个主动作，保留绿）。
- `.track-meta .fmt b` 的绿 → `color:var(--fg)`（统计数字属元信息，粗体已够，与 `.stage-hint b` 同处理）。
- 绿的派生字面值一并清掉：`#bff0d0`（`.privacy` 与 `.tip` 的浅绿字）随这两处去绿消失；`#06210f`（绿底上的深绿字）只留在 `.btn.primary`。
- **保留 accent 的地方**：`.btn.primary`（仅导出按钮用）、`.dropzone:hover/.over`、`.grid9.over`、`.cell.drop-target`、`input[type=range]` 的 accent-color、`:focus-visible` outline、`.swatch.on` 保持白边。

### 3.2 字阶（全页仅 4 种字号，header 之外 3 种）

| 阶 | 规格 | 用途 |
|---|---|---|
| 品牌 | 18px / 800 | 仅 header h1 |
| 标题 | 15px / 700 / fg | 步骤卡标题（「1 · 上传 9 张照片」） |
| 正文 | 13px / 400–600 / fg 或 sub | 控件 label、按钮、输入框、开关、dropzone 主文案、指标行、modal caption、**错误行（--danger 色）** |
| 辅注 | 12px / 400 / dim | 仅元信息：格式清单、快捷说明、状态行、stage 标签、页脚、「可选」pill |

归并对照（现值 → 新值）：`h1` 19→18；`.section h2` 13 灰→15 白；`.dropzone .big` 15→13/600；`.dropzone .small`、`.field-note` 11.5/12→12；`.btn` 13.5→13；`.switch-row`、`.text-fields input`、`.style-row select` 14→13；`.stage-empty` 14→13；`.hint`、`.export-hint`、`.metrics-hint`、`.foot`、`.stage-title`、`.stage-hint` 全部 12。`.cell .plus`、`.spin` 等图形元素不算字阶。

**灰字纪律**：灰色辅注只放「可跳过」信息。凡是不看就会用错的说明，要么进控件命名本身，要么正文阶。错误提示属正文阶（不可跳过）。

### 3.3 步骤卡标题行（新组件，三张卡同装）

```
[1 · 上传 9 张照片]                 [清空照片]
[2 · 导入运动轨迹]  [可选]          [清除轨迹]
[3 · 加文字]        [可选]
```

- 标题：标题阶 15px/700/fg，序号与文字之间 `·` 分隔，序号无独立颜色（顺序由数字承载）。
- 「可选」pill：辅注阶 12px，`border:1px solid var(--line);color:var(--dim);border-radius:999px;padding:1px 8px`。第 1 步不带 pill（缺省即必需）。
- 清除动作：ghost 小按钮统一放标题行右侧（`margin-left:auto`），文案带宾语（「清空照片」「清除轨迹」），两颗按钮同装。现 `#clearBtn`（照片 toolbar 里）与 `#trackClear`（轨迹 ctrl-row 里）都移到各自标题行。
- 现 `h2 .opt` 的长后缀整体删除——格式清单只在 dropzone 小字出现一次，格子操作说明移到 grid 下方辅注。

### 3.4 间距（规则：组内 < 组间，≥1.5 倍）

- 行内控件间 8px；子组内行距 8–10px；子组之间 16px；步骤卡之间保持 18–20px。
- 步骤卡内取消多余分隔线，分组只靠间距。

### 3.5 导出条（第 4 步，状态化）

结构自上而下：
1. 导出方式 seg（从照片区移入，`#modeCrop`/`#modeKeep`）：选项文案「**裁成正方形**」「**保留完整照片**」。seg 下随选中切换一行辅注（文案见总表 §4.6）。原照片卡里的 `field-note` 长句删除。
2. 主按钮 `#downloadBtn`：
   - 未满 9 格：中性样式（`.btn` 底色）+ `disabled`，文案不变「下载九宫格 ZIP」。
   - 满 9 格：`.btn.primary` 绿色实心。**绿色的出现本身编码「可以导出了」**。
   - 合成中：按钮内嵌 spinner + 「正在合成 9 张图片…」。
3. 状态行（辅注阶，替换现 `.export-hint` 固定文案）：未满 →「已上传 n / 9 张照片」；满 → 发圈提示（总表 §4.6）。

### 3.6 「加文字」卡内部重排

- 开关行：checkbox「在一张照片上加文字」（保持 `#textEnable`）。
- 选格行（开启后第一行，从卡片最底部提前）：label「加在哪一格」＋**迷你 3×3 选择器**，替代现 `#textCell` select：
  - 9 个方形小按钮（约 24px，间距 3px，排成 3×3），各显示数字 1–9，`aria-label="第 N 格"`。
  - 选中格用 §3.1 的选中态反白；未选中格同 `.cell` 底色。
  - `#textEnable` 未勾选时整组禁用置灰。
  - 点击写入 `textOverlay.cell` 并触发与原 select `change` 相同的同步逻辑。
- 子组「写什么」：标题 input、日期 input、指标组（5 行：勾选 + label + 值输入）。指标组上方辅注一行（总表 §4.4）。
- 子组「长什么样」：两行。行1：字体 / 位置 / 对齐；行2：文字 / 描边 / 透明度。
- 「位置」「对齐」保留这两个通用词（Word、微信编辑器都在用），选项本身已自解释（靠左/居中/靠右；左对齐/居中/右对齐）；对齐选项随位置联动（`ALIGN_BY_HPOS`）保持现状。
- 子组间 16px 间距分隔，无标题无边框（间距即分组）。

### 3.7 帮助区与页脚（元信息层）

- 「数据是怎么算的？」`details.about` 移出 `.section` 卡片：无背景无边框，summary 为正文阶 13px `var(--sub)`，前缀 ▸ 用 `var(--dim)`。位置保持在第 3 步卡之后、导出条之前。
- dropzone 里删掉的 App 品牌清单（Strava / 佳明 / 行者 / 黑鸟 / 两步路 / 顽鹿）并入帮助区「这些文件都记录了什么」一节的对应条目。
- 页脚精简为一行（总表 §4.8）。

### 3.8 反馈就近

- busy 提示按触发源就近显示：HEIC 转换 → 照片卡内（现位置）；轨迹解析 → 轨迹卡内；导出合成 / 生成大图 → 导出按钮内。JS `showBusy(text)` 加挂载点参数或设三个固定节点。
- 轨迹解析失败：轨迹卡 dropzone 下方红字错误行（新节点 `#trackError`，正文阶 13px、`var(--danger)`，默认隐藏），替代现 `alert()`；下一次导入尝试开始时清空隐藏。
- 左舞台空态文案见总表 §4.1（窄屏时材料栏在预览下方，文案用步骤号定位，方位词不出现）。

### 3.9 实现约定（穷举，供实现与校验共用）

**字号白名单。** `<style>` 块里出现的每个 `font-size` 值只允许取下面 7 个之一：

| 值 | 归属 |
|---|---|
| `18px` | header `h1`（品牌阶，含 `@media(max-width:560px)` 里的 `h1`） |
| `var(--fs-title)` = 15px | 步骤卡标题 |
| `var(--fs-body)` = 13px | 正文阶 |
| `var(--fs-note)` = 12px | 辅注阶 |
| `30px` | `.cell .plus` 加号图形 |
| `20px` | `.preview-grid .ph` 占位问号、`.modal-close` 关闭叉 |
| `11px` | `.cell .badge` / `.file-row .seq` 序号圆内数字（图形元素内的数字，不参与正文字阶） |

三个字阶 token 在 `:root` 里声明：`--fs-title:15px; --fs-body:13px; --fs-note:12px`。正文与辅注一律引用 token，不写字面值。现存的 `11.5px` `12.5px` `13.5px` `14px` `15px` `19px` 全部归并掉。

**新增 CSS 类名（实现与文档一致，照此命名）：**

| 类名 | 用途 |
|---|---|
| `.step-head` | 步骤卡标题行容器（flex，`align-items:center`，`gap:8px`，`margin-bottom:12px`） |
| `.step-title` | 标题文字（`var(--fs-title)`/700/`var(--fg)`） |
| `.pill-opt` | 「可选」标记（辅注阶，`border:1px solid var(--line)`，`color:var(--dim)`，`border-radius:999px`，`padding:1px 8px`） |
| `.err-row` | 错误行（正文阶，`color:var(--danger)`，默认 `display:none`，`.show` 时 `display:block`） |
| `.cellpick` | 迷你 3×3 选格器容器（`display:grid`，`grid-template-columns:repeat(3,24px)`，`gap:3px`） |
| `.cellpick button` | 单格（24px 方形，`.cell` 同底色，`var(--fs-note)`） |
| `.cellpick button.on` | 选中格，用统一选中态反白 |
| `.cellpick.off` | `#textEnable` 未勾选时整组禁用置灰（`opacity:.4`，`pointer-events:none`） |
| `.grid-note` | 九宫格下方辅注行（辅注阶） |
| `.seg-note` | 导出条 seg 下方随选中切换的辅注行（辅注阶，居中） |

**新增 DOM id：** `#trackError`（错误行）、`#cellPick`（迷你选格器容器）、`#segNote`（导出方式辅注）、`#exportStatus`（导出条状态行，替代原 `.export-hint` 的固定文案节点）、`#busyTrack` / `#busyExport`（轨迹卡与导出按钮内的 busy 挂载点；照片卡沿用现有 `#busy` / `#busyText`）。

**保留的 DOM id（HTML 重排后照旧存在，JS 引用不变）：** `stageEmpty` `previewGrid` `trackDrop` `trackInput` `trackBody` `trackThumb` `trackFileCount` `trackPts` `fileList` `swatches` `trackColor` `trackColorHex` `trackWidth` `trackWidthV` `trackOpacity` `trackOpacityV` `trackClear` `batchBtn` `batchInput` `clearBtn` `grid9` `busy` `busyText` `modeCrop` `modeKeep` `downloadBtn` `textEnable` `textFields` `textTitle` `textDate` `metricsGrid` `textFont` `textHpos` `textAlign` `textColorPick` `textColorHex` `strokeColorPick` `strokeColorHex` `textOpacity` `textOpacityV` `modal` `modalBackdrop` `modalClose` `modalCanvas` `modalCap`。

`#textCell`（原 select）由 `#cellPick` 取代，该 id 连同它在 `init()` 里的 option 填充循环与事件绑定数组中的条目一并移除。

**`showBusy` 新签名：** `showBusy(text, where)`，`where` 取 `'photo'`（默认）/ `'track'` / `'export'`。`hideBusy(where)` 同。三处调用点对号：`autoConvertPhoto` 的 HEIC 转换 → `'photo'`；`loadTrackFiles` → `'track'`；`doDownload` 与 `openModal` → `'export'`。导出挂载点显示时按钮内嵌 spinner。

**文案归属：** 全部 UI 文案由 wave2 负责替换，**包括落在 `<script>` 里的纯文案字符串** —— `METRICS` 的指标值 placeholder、`updatePreview()` 里预览格的 `c.title`、`renderGrid` / `renderFileList` 的按钮 `title`。wave3 只做逻辑接线与它自己新引入的文案（busy 三句、状态行两句、seg 辅注两句、modal caption 两句、错误行句式）。

**迷你选格器的 9 个格子由 `init()` 生成**，沿用 repo 现有的动态生成范式（`.swatch` 色板、`.metric-row` 指标行都是 JS 生成）。HTML 里只放空容器 `<div class="cellpick" id="cellPick"></div>` 与选格行 label。

**测试落点：** `tests/visible/<unit>_test.mjs` 与 `tests/hidden/<unit>_test.mjs`，unit 取 `wave1` / `wave2` / `wave3`。测试用 `node:test` + `node:assert/strict`，读 `index.html` 全文做静态断言。测试函数名以 `<unit>_` 开头（如 `test('wave1_字号白名单', ...)`），便于 `--test-name-pattern` 过滤。这些测试是本次重构的验收工具，放在 `tests/` 下随代码提交。

**断言取材范围：** `index.html` 的 `<style>` 块与 HTML 块之间界限用 `</style>` 切分；base64 内联字体位于 `<style>` 开头的三行 `@font-face`（每行数万字符），做字号/颜色扫描时先剔除 `url(data:font/woff2;base64,...)` 内容再匹配。

---

## 四、文案总表（已按 de-ai-writing 流程定稿，逐字使用）

> 事实修正：README 与旧文案称「保持原比例」会「四周补黑边」，与代码不符——`compositeHighRes` 的 keep 分支按原图尺寸导出，**没有加黑边**。以下文案按代码事实写。

### 4.1 Header 与左舞台

| 元素 | 文案 |
|---|---|
| `h1` | 轨迹照片九宫格（去掉 `.em` span，整体 fg 色） |
| `.tagline` | 把码表或户外 App 记录的运动轨迹叠加到 9 张照片上，拼成朋友圈九宫格 |
| `.privacy` | 照片和轨迹只在你的浏览器里处理，不会上传 |
| `.stage-title` | 预览：朋友圈里看到的样子 |
| `#stageEmpty` | 先上传照片（第 1 步）。传好后，这里会显示发到朋友圈后九宫格的样子。 |
| `.stage-hint` | 小图一律显示成正方形，和朋友圈一样。点小图可以查看点开后的大图。 |
| 预览格 `title` | 查看点开后的大图 |

### 4.2 第 1 步 · 照片卡

| 元素 | 文案 |
|---|---|
| 卡标题 | 1 · 上传 9 张照片 |
| `#batchBtn` | 批量上传 |
| `#clearBtn`（移入标题行） | 清空照片 |
| grid 下辅注（新增） | 点任意格子上传一张照片 · 拖动照片交换位置 |
| 格内移除按钮 `title` | 移除 |
| busy（HEIC） | 正在把 HEIC 转成 JPG… |

### 4.3 第 2 步 · 轨迹卡

| 元素 | 文案 |
|---|---|
| 卡标题 | 2 · 导入运动轨迹　＋pill「可选」 |
| dropzone `.big` | 点击或拖入轨迹文件（可多选） |
| dropzone `.small` | 支持 .gpx .kml .tcx .fit .geojson。选了多个文件时，按文件的先后顺序连成一条轨迹。 |
| 统计行 | 共 N 段 · M 个轨迹点（保持现状） |
| 文件行按钮 `title` | 上移 / 下移 / 移除（保持现状） |
| 样式 label | 颜色 / 线宽 / 透明度（保持现状） |
| `#trackClear`（移入标题行） | 清除轨迹 |
| busy（解析） | 正在读取轨迹文件… |
| 错误行 `#trackError`（替代 alert） | 这些文件没能读出轨迹：〈文件名列表〉。请确认它们是 GPX / KML / TCX / FIT / GeoJSON 轨迹文件。 |

### 4.4 第 3 步 · 加文字卡（开关与内容）

| 元素 | 文案 |
|---|---|
| 卡标题 | 3 · 加文字　＋pill「可选」 |
| 开关行 | 在一张照片上加文字 |
| 选格行 | 加在哪一格（后接迷你 3×3 选择器，格内数字 1–9，`aria-label`「第 N 格」，未勾选开关时禁用） |
| `#textTitle` placeholder | 标题，如：环青海湖（可留空） |
| `#textDate` placeholder | 日期，如 2026.06.24（可留空） |
| 指标组辅注 | 导入轨迹后自动填好，也可以自己改。数字和 App 里的对不上？原因看下面的说明。 |
| 指标 label | 距离 / 时长 / 均速 / 配速 / 爬升（保持现状） |
| 指标输入 placeholder | 导入轨迹后自动填 |

### 4.5 第 3 步 · 加文字卡（样式行）

| 元素 | 文案 |
|---|---|
| 字体 label + 选项 | 字体：Inter · Strava 同款 ／ Oswald · 窄体 ／ Nunito · 圆润 |
| 位置 label + 选项 | 位置：靠左 / 居中 / 靠右 |
| 对齐 label + 选项 | 对齐：左对齐 / 居中 / 右对齐（选项联动逻辑保持现状） |
| 颜色 label | 文字 / 描边（保持现状） |
| 透明度 label | 透明度（保持现状） |

### 4.6 第 4 步 · 导出条

| 元素 | 文案 |
|---|---|
| seg 选项 | 裁成正方形 ／ 保留完整照片 |
| seg 辅注（选「裁成正方形」时） | 每张照片居中裁成正方形，点开大图也是正方形 |
| seg 辅注（选「保留完整照片」时） | 照片不裁切，点开大图是完整照片；九宫格小图仍是正方形 |
| `#downloadBtn` | 下载九宫格 ZIP |
| busy（导出合成，按钮内） | 正在合成 9 张图片… |
| busy（点开单格生成大图，按钮内） | 正在生成大图… |
| 状态行（未满 9 格） | 已上传 n / 9 张照片 |
| 状态行（满 9 格） | 发朋友圈时按文件名 1 到 9 的顺序选图，发出来的九宫格就和预览一样 |

### 4.7 大图 modal

| 元素 | 文案 |
|---|---|
| caption（保留完整照片模式） | 点开后看到的完整照片。导出的文件就是这个比例，没有裁切。 |
| caption（裁成正方形模式） | 点开后和小图一样是正方形。导出的文件就是这个正方形。 |

### 4.8 帮助区与页脚

| 元素 | 文案 |
|---|---|
| `details.about` summary | 数据是怎么算的？为什么和我的 App 不一样？（保持现状） |
| about 正文 | 保持现状；「这些文件都记录了什么」各条目并入对应 App 品牌（如 FIT 条目加「佳明 / 顽鹿等码表」，GPX 条目加「Strava / 行者 / 黑鸟 / 两步路等 App 都能导出」） |
| about `.tip` | 所有数字都可以直接在输入框里改。距离基本准确；时长和爬升是估算值，想要和 App 一致就填 App 显示的数字。 |
| `.foot` | 开源项目 · 纯前端实现，照片和轨迹不离开你的浏览器 |

### 4.9 README 事实修正（一处）

功能清单里「两种照片处理方式：居中裁切成正方形；或按原比例居中、四周补黑边」改为：「两种导出方式：每张居中裁成正方形；或不裁切、按原始比例导出完整照片」。

---

## 五、执行清单（Waves，给实现模型按序执行）

同一文件（index.html）内改动，**全部串行**，一个 wave 验证后再进下一个。

### Wave 1 — CSS：tokens 与全局规则（只动 `<style>` 块）
- [ ] 按 §3.2 归并全部字号；新增 `--fs-title:15px; --fs-body:13px; --fs-note:12px` 并替换散落的字面值。
- [ ] 按 §3.1 去色清单逐条改 CSS；落地统一的选中态反白样式（seg + 迷你选择器共用）。
- [ ] 按 §3.4 统一间距。
- [ ] 新增：步骤标题行样式、「可选」pill、导出条 seg 行与辅注、按钮内 spinner、状态行、迷你 3×3 选择器、错误行 `#trackError`。

### Wave 2 — HTML：结构与文案（文案逐字取自第四节总表）
- [ ] 右栏 section 重排为 照片 → 轨迹 → 加文字（现顺序：轨迹在前）。
- [ ] 三张卡标题行按 §3.3 重写；删除 `h2 .opt` 长后缀。
- [ ] 照片卡：`#clearBtn` 移入标题行；toolbar 仅剩「批量上传」；裁切 seg（`#modeCrop`/`#modeKeep`）连同容器移入 `.export-actions` 并按 §4.6 改文案、加辅注行；删除原 `field-note` 长句；grid 下方加辅注行（§4.2）。
- [ ] 轨迹卡：`#trackClear` 移入标题行；dropzone 文案按 §4.3；dropzone 下加错误行节点 `#trackError`（默认隐藏）；App 品牌清单并入帮助区（§4.8）。
- [ ] 加文字卡：按 §3.6 重排——开关行、选格行（迷你选择器替代 `#textCell` select）、两个子组；文案按 §4.4/§4.5。
- [ ] header 与左舞台文案按 §4.1；删 `h1 .em` span。
- [ ] 帮助区 `details.about` 移出 `.section` 容器；tip 文案按 §4.8。
- [ ] 页脚按 §4.8。
- [ ] README 按 §4.9 修正一句。

### Wave 3 — JS：状态与反馈（改动量小，逐处点改）
- [ ] `updatePreview()`：由 filled 计数更新状态行两种文案（§4.6）；满 9 时给 `#downloadBtn` 加 `.primary`，未满时移除。
- [ ] `showBusy`/`hideBusy` 支持挂载点（photo / track / export 三个节点），调用处对号：HEIC→photo、读取轨迹→track、合成/大图→export；busy 文案按总表。
- [ ] seg 辅注随 `setMode()` 切换（§4.6 两句）；modal caption 按 §4.7 改。
- [ ] 迷你选择器：点击写入 `textOverlay.cell` 并复用原 select 的同步逻辑；`#textEnable` 未勾选时整组禁用；随勾选状态切换。
- [ ] 解析失败：删 `alert()`，改为写入 `#trackError` 文案（§4.3）并显示；下一次导入尝试开始时清空隐藏。
- [ ] 无其他逻辑改动。

### Wave 4 — 验收（见第六节）

---

## 六、验收清单

以「9 格已满 + 已导轨迹」典型屏与「空态」两屏各跑一遍：

1. **灰度/眯眼测试**：满态唯一跳出点 = 绿色下载按钮；空态第一眼 = 第 1 步照片卡。
2. **一句话目标**：满态「检查预览并下载」；空态「上传 9 张照片」——无「和」。
3. **并列组**：右栏 3 张步骤卡（≤4，同装）；指标 5 行同装（已知权衡）；加文字卡内子组 ≤4（开关行、选格行、写什么、长什么样）。
4. **视觉差异逐个对账**：绿 = 主动作可用；红 = 错误；灰小字 = 元信息；白粗 = 标题；fg 反白 = 当前选中；黑底白字圆 = 序号。说不出编码的差异出现即为不通过。
5. **红色扫描**：红色仅出现在轨迹解析失败的错误行；其余全页零红。
6. **字阶计数**：header 外 15/13/12 三种；灰字逐处核对是否元信息。
7. **文案核对**：页面上每一句可见文字与第四节总表逐字一致；新增或改动的文案跑一遍 `perl ~/.claude/skills/de-ai-writing/scripts/check.pl`（提取纯文案清单后执行），并对标题/按钮/首句做首读测试。
8. **跨屏一致**：modal、窄屏（≤820px）单栏、拖放高亮的样式含义与主屏零冲突；窄屏下导出条不遮挡第 3 步内容；文案中无「左边/右边」类方位词。
9. **交互回归**：迷你选择器与文字叠加格实时联动（选第 5 格 → 预览第 5 格出现文字）；导入一个损坏文件 → 错误行出现，再导入正常文件 → 错误行消失。
10. **回归**：`node --test core.test.mjs fit.test.mjs` 全绿（本次不触碰，跑一遍兜底）；手动过一遍全流程（传 9 图 → 导轨迹 → 开文字 → 两种导出方式各导一次 ZIP → 解包目视 1–9.jpg，确认「保留完整照片」导出为原始比例）。

## Status

Completed（2026-07-29）。三个单元全部交付，验收清单十条逐条过：
`tests/` 下 108 个静态断言测试全绿（hidden 99 = 38 + 26 + 35，visible 9）、`core.test.mjs` + `fit.test.mjs` 47/47 无回归、
112 条 UI 文案过残渣检测零命中、空态与满态两屏加窄屏（500px 单栏）实跑截图对照。

落地时对 spec 做的补充，已就地写进上面对应小节：§3.1 补了勾选框 `accent-color` 与轨迹统计数字的去绿、派生绿字面值的处置；
§3.9 补了文案归属与选格器由 `init()` 生成；§4.6 补了点开单格生成大图的 busy 文案（复用「正在合成 9 张图片…」会让点一张图的用户以为点错了）。

终审发现并修掉的问题：`.text-fields` 缺子组容器导致「分组靠间距」没落地（组间距等于组内行距）、
解析失败提示缺 `role="alert"` 与选格器缺 `aria-pressed` 两处可访问性回归、
`clearTrack` 不清错误行、解析循环缺 per-file catch（一个坏文件会静默中断整批导入并留下幽灵段）、
`doDownload` 缺并发守卫、清除按钮在无内容时仍常驻。

交用户定的两项：sticky 导出条现高 170–190px（seg + 辅注 + 按钮 + 状态行四层的必然结果，滚到底不遮内容，
中途滚动会浮在卡片上）；页脚「开源项目」目前不可点。
