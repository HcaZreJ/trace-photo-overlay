# Feature: 控件行栅格化与自定义取色器（ui-layout-grid）

## Overview

右栏所有控件行改为 grid 显式声明列宽，换行由 CSS 声明承载而非由剩余宽度决定；轨迹与文字两处颜色控件换成自定义取色器，HEX 输入收敛为单一入口。配色、字阶、文案、合成逻辑、导出产物一律不动。

`~/.claude/skills/interface-design` 的总纲——每个视觉差异必须编码一个信息差异——在布局上的落地：**换行是页面上最强的分组信号，它必须编码信息分组，不能是宽度不够的副产品。**

## Intent Brief

- **Goal**：右栏每一行的换行点都能说出它编码了哪个信息分组；同一并列组的控件左右边界对齐；HEX 只有一个输入入口；取色器的模式切换常显可见。
- **Motivation**：`.ctrl-row` 与 `.style-row` 用 `flex-wrap:wrap` + 无宽度约束的控件，换行点由剩余宽度决定。实测 1440px 视口下 366px 的右栏里有 4 处换行全部是宽度溢出的副产品，其中「颜色」行的 HEX 框和「对齐」下拉掉到第二行且回到容器最左，读起来像孤儿。颜色控件同时暴露外层 HEX 输入框和原生取色器内置的 HEX 输入框，同一件事两个入口；原生取色器的 HEX/RGB/HSL 模式切换藏在需要点开的下拉里。
- **Known context**：单文件 vanilla JS，无构建步骤；右栏固定 400px，减去 `.section` 的 16px padding 与 1px 边框后内容宽 366px；姊妹项目 trace-video-overlay 已有同类问题的成品解法（间距 token 阶梯、grid 列声明、自定义取色器）。
- **Constraints**：不引入包管理器与构建步骤；不改 `core.mjs` / `fit.mjs` / 合成算法 / 导出产物；配色 token、字阶 token、全部 UI 文案保持现状。
- **Non-goals**：不重排步骤卡顺序；不改导出条的四层结构与高度；不做移动端专项适配（窄屏塌单栏的现有行为保持可用即可）。
- **Success criteria**：见「验收」。

## Alignment Gate

- **I will implement**：间距 token 阶梯；控件行 grid 化（消除全部 4 处宽度溢出换行）；色板 grid 化；搬入自定义取色器并把外层 HEX 输入框降为只读灰字；headless Chrome 几何断言测试。
- **I will not implement**：导出条重构、步骤卡顺序调整、配色与文案改动。
- **Open assumptions**：无。
- **Acceptance criteria**：几何断言测试全绿 + 两屏截图目视。

## Assumption Ledger

| # | Assumption | Confidence | Impact if Wrong | Status |
|---|---|---:|---:|---|
| A1 | 删掉外层 HEX 输入框与搬入自定义取色器必须同批交付 | high | medium | 实测佐证：颜色行四样控件需 390px，容器只有 366px，不删 HEX 框腾不出空间；删了它手输 HEX 的能力只能由自定义取色器接回 |
| A2 | 姊妹 repo 的取色器靠扫描 `input[type=color]` 自动接管，可整段搬运 | high | medium | 读过源码，`initColorPickers()` 遍历 `input[type=color]` 包装，与宿主页面无耦合 |
| A3 | 几何测试依赖本机 Chrome，缺失时跳过而非失败 | high | low | 仓库无 CI，测试只在本地跑 |

---

## 一、实测基线（headless Chrome @1440px，右栏内容宽 366px）

强制展开轨迹卡与文字卡后，量到 21 个横排容器，4 处换行全部是宽度溢出：

| 容器 | 需要 | 容器宽 | 溢出 | 后果 |
|---|---:|---:|---:|---|
| `.track-body` | 542 | 366 | +176 | 缩略图与统计区被迫上下堆 |
| `.ctrl-row`（颜色） | 390 | 366 | +24 | HEX 框掉行，回到容器最左 |
| `.style-row`（字体·位置·对齐） | 410 | 366 | +44 | 「对齐」下拉掉行 |
| `.style-row`（文字·描边·透明度） | 710 | 366 | +344 | 折成两行，断点无语义 |

`@media(max-width:820px){.track-body.show{flex-direction:column}}` 是死规则——`.track-body` 在任何宽度下都已经被 wrap 成竖排，宽屏横排的意图从未生效。

## 二、间距 token 阶梯

```
--sp-label:6px    label ↔ 它所管的控件（垂直）
--sp-inline:8px   同一行内 控件 ↔ 控件（水平）
--sp-field:12px   子组内 行 ↔ 行
--sp-group:24px   子组 ↔ 子组
--sp-card:20px    步骤卡 ↔ 步骤卡
```

关键比值是 `--sp-field:12` 对 `--sp-group:24` = 2×：子组之间没有边框，分组完全靠间距承载，必须拉开。步骤卡之间的分组由边框与背景承载，间距不再重复表达同一件事，故 `--sp-card` 不参与这条比值。`--sp-inline` 是水平方向，不与垂直间距比较。

## 三、控件行栅格

### 3.1 三列模板 `.field-row`

```css
.field-row{display:grid;grid-template-columns:var(--label-w) 1fr auto;
  align-items:center;column-gap:var(--sp-inline)}
```

`--label-w:52px`（容得下最长的 label「透明度」）。三列语义固定：**标签 | 主控件（弹性） | 读数（固定宽）**。

| 行 | 列 1 | 列 2 | 列 3 |
|---|---|---|---|
| 颜色 | 颜色 | 色板（7 格弹性） | 取色按钮 + HEX 灰字 |
| 线宽 | 线宽 | slider | 数值框 |
| 透明度 | 透明度 | slider | 数值框 |
| 字体 | 字体 | 下拉 | —— |

同一模板让三行的 label 左边界、主控件左右边界、读数右边界各自对齐成一列——「同级同装」由列定义强制，不靠实现者自觉。文字卡的透明度行复用同一模板，与轨迹卡的透明度行像素级同装。

列 2 是 `1fr`，永远吸收剩余宽度，溢出在结构上不可能发生。

### 3.2 双列模板 `.duo`

```css
.duo{display:grid;grid-template-columns:1fr 1fr;column-gap:var(--sp-group)}
```

用于两组：**位置 | 对齐**（它们联动，对齐选项随位置变，并排让联动可见）、**文字色 | 描边色**（同类，并排可对比）。列间距用 `--sp-group` 而非 `--sp-inline`——两列是两个子组，不是同一行内的相邻控件。

### 3.3 加文字卡「长什么样」子组的行划分

四行，每个换行点编码一个信息分组：

1. **字体**（`.field-row`，独占一行）——唯一影响字形的维度，且选项文字最长（「Inter · Strava 同款」），独占一行才不被截断。
2. **位置 | 对齐**（`.duo`）——一对联动控件。
3. **文字色 | 描边色**（`.duo`）——一对同类控件。
4. **透明度**（`.field-row`）——range 控件需要横向空间，且与轨迹卡透明度行同装。

### 3.4 其余栅格化

- `.track-body` 改 `flex-direction:column;align-items:stretch`，删掉那条死的 `max-width:820px` 规则。竖排从此是声明而非 wrap 的副产品。
- `.swatches` 改 `display:grid;grid-template-columns:repeat(7,1fr);gap:6px`，`.swatch` 去掉固定宽改 `aspect-ratio:1`。色块随列宽伸缩，永不挤压变形。
- `.style-row` 类删除，由 `.field-row` / `.duo` 取代。
- 控件行上的 `flex-wrap:wrap` 全部移除（`header` 与窄屏媒体查询里的保留）。

## 四、自定义取色器

整段搬入姊妹 repo `trace-video-overlay` 的实现（CSS 约 30 行 + JS IIFE 约 420 行），它遍历 `input[type=color]` 自动接管，与宿主页面无耦合：

- 原生 `input[type=color]` 加 `.native-color-hidden` 隐藏，保留为状态载体，`input` 事件照常派发，现有绑定不受影响。
- 每个原生 input 前插入 28px 的 `.cp-swatch` 按钮，点击打开自绘弹层：SV 面板 + hue 条 + 吸管 + **常显的 HEX/RGB/HSL 分段切换**（`.cp-mode-tabs` 复用 `.seg-opt` 样式，选中态实心填充）+ 对应输入框，模式选择跨次打开保留。
- 外层 `<input type="text" class="hex">` 三处（`#trackColorHex` `#textColorHex` `#strokeColorHex`）改为只读灰字 `<span class="color-hex">`。HEX 手输能力由弹层内的输入框承接，全页每个颜色只剩一个输入入口。
- `bindColorPair` 改为 `bindColorDisplay`：原生 input 的 `input` 事件 → 更新灰字文本 + 调用原有 apply 回调。反向的文本框解析路径随输入框一并移除。

## 五、几何断言测试

`tests/layout.test.mjs`，`node:test` + headless Chrome：把 `index.html` 注入探针脚本后渲染，强制展开轨迹卡与文字卡，读每个横排容器子元素的 `getBoundingClientRect()`，按垂直区间重叠分带。

- **断言**：每个横排 flex/grid 容器只有一条带。多于一条 = 发生换行 = 测试红。
- 分带按垂直区间重叠判定，不按 `top` 相等——不同高度的控件垂直居中时 `top` 不同但仍在同一行。
- 跳过 `flex-direction:column` 与多行 grid 容器，它们的竖排是设计意图。
- 视口 1440px（双栏）与 760px（窄屏塌单栏）各跑一遍。
- 找不到 Chrome 时 `t.skip()`，不让缺浏览器的环境报红。

这类断言是本次重构唯一有效的验收工具：`tests/` 下现有的 108 个断言把 `index.html` 当文本读，换行在文本层面完全不可见，全绿与布局对错零相关。

## 六、验收

1. 几何断言测试在 1440px 与 760px 两个视口全绿。
2. `node --test core.test.mjs fit.test.mjs` 47/47 无回归；`tests/visible` `tests/hidden` 现有断言全绿（文案与颜色 token 未动，应当零失败；因删除 `.hex` 输入框而失效的 DOM id 台账断言就地更新）。
3. 截图目视：空态、满态（9 图 + 轨迹 + 文字全开）两屏，逐行确认每个换行点都能说出编码了哪个信息分组。
4. 手动交互：点色块换色 → 预览与缩略图同步；打开取色器 → 拖 SV/hue、切 HEX/RGB/HSL、输 HEX 均生效且预览实时更新；关闭再打开 → 模式保留。
5. 全页 `flex-wrap:wrap` 仅剩 `header` 与窄屏媒体查询。

## Status

Completed（2026-07-29）。

**验收结果**：`tests/layout.test.mjs` 5 条几何断言在 1440px 与 760px 全绿（0 处换行、0 处溢出）；`tests/visible` + `tests/hidden` + 布局共 159 条全绿；`core.test.mjs` + `fit.test.mjs` 47/47 无回归；取色器 19 项交互检查全通过（隐藏原生控件、无第二个 HEX 输入框、弹层开关与 toggle、输 HEX 双向同步、模式跨次保留、点预设走同一条 input 事件路径）。全页 `flex-wrap:wrap` 只剩 `header`。

两条几何断言都做过反向验证：把 `--label-w` 撑到 300px → 溢出断言报出 11 处越界并精确到像素；把 `.field-row` 退回 `display:flex;flex-wrap:wrap` → 换行断言报出 4 个容器各折成几行、每行有什么。

**落地时对 spec 做的补充**，已就地写进上面对应小节与各文档：

- 取色器依赖 6 个颜色空间互转纯函数（`parseHex` / `formatHex` / `rgbToHsl` / `hslToRgb` / `rgbToHsv` / `hsvToRgb`），姊妹 repo 放在 `core.mjs` 且有测试覆盖。按铁律 2 一并搬入 `core.mjs` + 内联副本 + `tests/{visible,hidden}/color-space.test.mjs`（46 条），而不是往内联脚本塞一段无测试的数学。
- 取色器的模式分段选中态改用本 repo 已有的 fg 反白，并把 `.active` 改名 `.on` 对齐状态类命名约定，三处选中态合并为一条 CSS 规则。吸管图标从 emoji 改为内联 SVG（本 repo 全页不用 emoji，且靶心与吸管的隐喻本就不合）。
- 轨迹颜色行里取色器色块紧邻 7 个预设色块，两者原本视觉无从区分（同一样式表示了「选这个预设」与「打开取色器」两种含义）。用 `.field-row > .color-ctl{margin-left:16px}` 把它拉到组间距，与 6px 的色块间距形成 4 倍差，读成两组；另加 `title="挑任意颜色"`。
- `.duo > *` 的标签列宽从 `auto` 改为 `--label-w`，让「字体」行与「位置」行的控件左边界对齐成一条线。
- `.toolbar` 只剩一个按钮（`#clearBtn` 上一轮已移入标题行），降级为块级容器，顺带消掉一处 `flex-wrap:wrap`。

**改动的既有断言（三条，均为断言本身与新事实不符，非迁就实现）**：

- `pxOf()` 增加 `var(--token)` 解析（最多 5 层链式）。间距改走 token 后，字面匹配 px 值的断言全部落空；解析后做数值比较比字符串相等更硬。
- 「红色只出现在错误行」扩为「红色只出现在报错的地方」，白名单加入 `.cp-invalid`（取色器输入的颜色值不合法）。红色用在输入校验失败上正是规则 2 要求的语义，原断言的前提是当时只有一处报错表面。
- 子组间距 / 组内行距的期望值从 `16px` / `8–10px` 改为 `24px` / `12px`。旧值自相矛盾：上一版 plan 写了「组内 < 组间，≥1.5 倍」，给出的数值却是行内 8px 对子组内 8–10px = 1.0–1.25 倍。新值 12:24 = 2×，比值规则本身不变。

**交用户定的一项**：sticky 导出条的高度（seg + 辅注 + 按钮 + 状态行四层）本轮未动，仍是上一个 plan 留下的待定项。
