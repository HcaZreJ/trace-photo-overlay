# PATTERNS.md

## 架构原则

**按层分模块，依赖单向向下。** 每层只依赖它下面的层：

| 层 | 位置 | 约束 |
|---|---|---|
| 纯函数 | `src/core/` `src/parse/` | 零浏览器 API，Node 直接 import 单测 |
| 渲染 | `src/render/` | 要 canvas，不碰界面 DOM，颜色与线宽从参数收 |
| 照片 | `src/photo/` | 要 File / Worker，不碰界面 DOM |
| 界面 | `src/ui/` | 唯一碰 DOM 的一层 |
| 装配 | `src/main.mjs` | 事件接线、首屏初始化、把各模块的 hooks 槽位填上 |

每个模块 50–200 行，粒度按「一个 sub-agent 一个 context window 能完整读懂并改对一个文件」定。`index.html` 只有 HTML 结构、`<link>` 与一个 `<script type="module">`。

**纯函数只有一份实现。** 几何、指标、解析、打包、颜色互转写在 `src/core/` 与 `src/parse/`，`node --test` 测它，浏览器 `import` 同一份。

**下层不认识界面。** 渲染层与照片层需要界面配合时由上层注入回调，不自己去调 `showBusy` 或 `renderGrid`。照片入格走 `photoHooks` 的 `onProgress` / `onFilled` / `onSettled`：HEIC 解码只负责把提示语交出去，显示在哪由注入方决定。

**环用分层消，消不掉才用 hooks 槽位。** 两个模块互相需要时，先看能不能把共享的东西下沉到更低的层——`compositeState` 同时是 modal 大图与 9 格导出的入参口，下沉到 `ui/preview.mjs` 就消掉了 `preview ↔ export-bar` 的环。分层解不了才留槽位：被依赖方 `export const xxxHooks = { fn: null }`，依赖方在模块顶层填上。现有两处是 `color-picker/commit.mjs` 的 `commitHooks.updateInputs` 与 `ui/photo-grid.mjs` 的 `gridHooks.photoHooks`（后者不能靠下沉解决，因为把 `photoHooks` 下沉会推翻上一条原则）。槽位默认值取 `null` 而不是空函数：没填时当场抛错，比静默半死好查。

**可变状态挂在对象上。** `src/ui/state.mjs` 导出一个 `state` 对象。ES module 的具名导入是只读绑定，`cropMode = 'keep'` 这类整体赋值会抛 `Assignment to constant variable`；改 `state.cropMode` 是改对象属性，不受限制。尺寸常量跟着用它的模块走（`CELL_MAX` 在 `photo/load.mjs`、`CUSTOM_FULL_SIZE` 在 `render/track-overlay.mjs`），不堆进 `state`。

**渲染路径分三档，互不复用中间产物。** 预览格（小尺寸 canvas，快）、modal 大图（`compositeHighRes` 单格）、导出（`compositeHighRes` 循环 9 格）。大图和导出走同一个合成函数，所以点开看到的就是导出的结果。

## 模块边界

`src/core/` 与 `src/parse/` 是纯函数，不碰 DOM、不碰 canvas、不读全局状态，参数进结果出 —— 这条边界让它们能在 Node 里无环境依赖地跑测试。例外是 `src/parse/xml.mjs`：GPX / KML / TCX 要 `DOMParser`，它只在浏览器用，不为它写 Node 测试。

`src/render/` 与 `src/photo/` 用浏览器 API（canvas、File、Worker、`document.fonts`）但不碰界面 DOM，`grep getElementById` 在这两个目录下应无输出。要读控件的值就由 `ui` 层读好传进来：`ui/track-panel.mjs` 的 `repaintOverlay()` / `repaintThumb()` 是唯一从 `#trackColor` / `#trackWidth` 取值的地方。

`src/photo/heic-worker.js` 是 classic script，扩展名用 `.js` 且不写 `import` / `export` —— `importScripts` 只存在于 classic worker，而 heic2any 是 UMD 库没有 ESM 版。它里面的库路径相对 worker 脚本自身解析（`../../vendor/`），主线程注入那条相对页面解析（`./vendor/`），两个基准不同。

## 命名

| 对象 | 约定 | 例 |
|---|---|---|
| JS 变量 / 函数 | camelCase | `trackDistanceKm`、`renderTrackThumb` |
| JS 常量 | SCREAMING_SNAKE_CASE | `CELL_MAX`、`SWATCH_COLORS`、`HEIC_WORKER_N` |
| DOM id | camelCase | `trackDrop`、`downloadBtn` |
| CSS 类 / 变量 | kebab-case | `.text-fields`、`--accent-strong` |
| CSS 状态类 | `.on` / `.show` / `.over` / `.off` 后缀 | `.swatch.on`、`.dropzone.over`、`.cellpick.off` |

DOM 取节点统一用 `$ = id => document.getElementById(id)`。

## 代码模式

**静默降级。** 解析和解码路径一律 `try{...}catch(_){ return null }`，逐级 fallback（原生 HEIC 解码 → heic2any Worker → heic2any 主线程 → 原文件直出）。没有自定义 Error 类型，没有 Result/Either。

**用户可见的失败提示就近显示，不用 `alert`。** 失败信息写进触发它的那张卡片里的错误行节点（如轨迹解析失败 → `#trackError`），下一次尝试开始时清空。

**busy 提示挂在触发源旁边。** `showBusy(text, where)` 的 `where` 取 `'photo'` / `'track'` / `'export'`，分别落在照片卡、轨迹卡、导出按钮内。

**注释写「为什么」。** 算法选择理由、浏览器兼容性权衡、bug 修复背景值得写；重述代码在做什么的注释不写。中文。

**测试描述写中文自然语言**，说清测试意图：`test('trackDurationSec(运动时长): 扣除停顿段', ...)`。

## UI 信息层级纪律

改任何 UI 前先过这一节。每个视觉差异都必须编码一个信息差异 —— 说不出它编码什么，就是该删的装饰。

### 颜色单义

| Token | 唯一语义 |
|---|---|
| `--accent` 绿 | 「去做 / 正在做的主动作」：满 9 格后的下载按钮（全页唯一静态出处），加上瞬时反馈（拖放落点高亮、focus outline、range 滑块） |
| `--danger` 红 | 只用于错误与失败提示 |
| `--fg` 白 | 标题、正文、选中态反白 |
| `--dim` / `--muted` 灰 | 只用于元信息：格式清单、快捷说明、状态行、页脚 |
| `--accent2` 橙 | 内容色（照片上轨迹线的默认色），不作 UI 色 |

**选中态统一反白**：`background:var(--fg);color:var(--bg);font-weight:700`。导出方式分段按钮的选中项、迷你选格器的选中格、取色器的 HEX/RGB/HSL 模式分段共用这一套 —— 同一含义同一样式，而且由一条 CSS 规则统一定义，新增选中语义的控件加进那条规则的选择器列表，不另写一份。

**序号统一黑底白字圆**：`background:rgba(0,0,0,.6);color:#fff`。格内角标和轨迹文件行序号共用。

### 字阶只留三种（header 之外）

| 阶 | 规格 | 用途 |
|---|---|---|
| 品牌 | 18px / 800 | 仅 header `h1` |
| 标题 `--fs-title` | 15px / 700 / `--fg` | 步骤卡标题 |
| 正文 `--fs-body` | 13px / 400–600 | 控件 label、按钮、输入框、dropzone 主文案、modal caption、错误行 |
| 辅注 `--fs-note` | 12px / 400 / `--dim` | 只放元信息：格式清单、快捷说明、状态行、舞台标签、页脚、「可选」标记 |

写新样式时用这三个 token，不写字面字号。

### 灰字纪律

灰色辅注只放「可跳过」的信息。不看就会用错的说明，要么进控件命名本身，要么用正文阶。错误提示永远是正文阶。

### 换行由声明承载

**换行是页面上最强的分组信号，它必须编码一个信息分组。** 用 `flex-wrap:wrap` 加不约束宽度的控件，换行点由剩余宽度决定 —— 那等于把最强的层级信号绑在一个零信息量的变量上，读者看到的边界是「这里放不下了」，不是任何意思。

控件行一律用 grid 显式声明列：

- `.field-row` 三列 `var(--label-w) 1fr auto` = 标签 / 主控件 / 读数。主控件占 `1fr` 永远吸收剩余宽度，宽度溢出换行在结构上不可能发生。同一模板让多行的标签左边界、控件左右边界、读数右边界各自对齐成一列，「同级同装」由列定义强制，不靠实现者自觉。
- `.duo` 两列 `1fr 1fr` 装两个并排的子组，列间距用 `--sp-group`（它们是两个子组，不是同一行内的相邻控件）。`.duo > *` 的标签列宽取 `--label-w`，与 `.field-row` 对齐成同一条线。
- 下拉一律 `width:100%;min-width:0`，宽度由所属列决定，不由最长选项文字撑开。
- 需要多行时，把行拆成多个容器，每个换行点说得出它编码了哪个分组。反例：字体、位置、对齐三个下拉塞一行靠 wrap 折断。正例：字体独占一行（唯一影响字形的维度，选项文字最长），位置与对齐并排一行（对齐选项随位置联动），文字色与描边色并排一行（同类可对比），透明度独占一行（range 需要横向空间）。

`flex-wrap:wrap` 只留给 `header`。grid 装不下时不换行而是直接溢出，比换行更隐蔽，两者都由 `tests/layout.test.mjs` 量真实几何来守。

### 分组靠间距

间距全部走 token，不写字面值：行内控件 `--sp-inline` 8px；子组内行距 `--sp-field` 12px；子组之间 `--sp-group` 24px；卡片之间 `--sp-card` 20px。

关键比值是子组内对子组之间 = 12:24 = 2× —— 子组之间没有边框，分组完全靠间距承载，必须拉开。卡片之间的分组由边框与背景承载，间距不再重复表达同一件事，所以 `--sp-card` 不参与这条比值。卡内不加分隔线。

分组要有真实的容器：子组各包一层（`.field-group`），组内行距写在容器上，组间距写在外层的 `gap`。一个 flex 容器直接装所有行、只给一个 `gap`，做不出分组 —— 每行间距都相同就等于没分组。

### 一件事一个输入入口

同一个值只留一处可编辑，其余位置是只读显示。颜色就按这条办：改色的唯一入口是取色器弹层内的 HEX/RGB/HSL 输入框，控件行上那串 `#RRGGBB` 是只读灰字（`.color-hex`），预设色板是快捷方式而非第二个入口。原生 `input[type=color]` 隐藏后仅作状态载体，所有改色路径都收敛到它的 `input` 事件上 —— 灰字、取色器色块底色、预览各自监听同一个事件，不互相调用。

同理，控件自带的隐藏面板也算入口：原生取色器把模式切换藏在需要点开的下拉里，自绘弹层把 HEX/RGB/HSL 做成常显分段，可选项一眼可见。

### 其他硬规则

一屏一焦点：未满 9 格时焦点是第 1 步照片卡，满 9 格时焦点是绿色下载按钮。并列项 ≤4 且同装。顺序由序号承载，不靠颜色。图标用内联 SVG，不用 emoji。

## 文案纪律

面向用户的每一句都要让第一次读到的人不猜就懂：

- 用大家都在用的词，不生造压缩词。
- 句子成分写全，不省主语宾语。按钮文案带宾语（「清空照片」而不是「清空」）。
- 说清对用户意味着什么，而不是内部实现叫什么。
- 窄屏（≤820px）会塌成单栏，左右关系改变 —— 文案里用步骤号定位，不写「左边 / 右边」。
- 描述导出行为时按代码事实写：`keep` 模式按原图尺寸导出完整照片，不加黑边。

## 刻意省略的设计

| 没有 | 原因 |
|---|---|
| 构建步骤 / 包管理器 | 没有需要翻译、打包、压缩或从 npm 取的东西——不用 TypeScript、不用 JSX、不用 CSS 预处理器，唯一的第三方库 vendored 在 `vendor/`。零构建换来 DevTools 里看到的就是写下的代码、push 即上线、依赖不随年份腐烂 |
| 前端框架 | React / Vue 解决的是复杂 DOM 树的状态同步。这里状态只有 `state` 的八个字段，控件面板是写死的 HTML，动态生成的只有 9 个格子和一个文件列表；而真正复杂的输出是 canvas 里的像素，canvas 内部不是 DOM，框架的 diff 管不到那里 |
| 浅色主题 | 深色是唯一模式，`color-scheme:dark` |
| 状态管理库 | `src/ui/state.mjs` 的一个对象 + 每次变更后调 `updatePreview()` 重画，规模撑得住 |
| 后端 / 账号 / 云存储 | 隐私承诺是产品卖点：照片和轨迹不离开浏览器 |
| 撤销 / 重做 | 每步操作都可见可逆（移除单格、重新上传、清空重来） |
| 自定义文字位置拖拽 | 位置 + 对齐两个下拉覆盖了实际需要，避免引入拖拽编辑器 |
