// wave2 · index.html 的 HTML 块 + README.md —— 结构与文案验收（完整用例）
// 规格来源：git show bcaf51d:.claude/plans/ui-hierarchy-redesign.md
//   §2 信息层级大纲 / §3.3 步骤卡标题行 / §3.5 导出条 / §3.6 加文字卡重排 /
//   §3.7 帮助区与页脚 / §3.9 实现约定 / §4 文案总表（逐字） / §4.9 README 修正
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const HTML_FILE = new URL('../../index.html', import.meta.url);
const README_FILE = new URL('../../README.md', import.meta.url);
const RAW = fs.readFileSync(HTML_FILE, 'utf8');
const README = fs.readFileSync(README_FILE, 'utf8');
const HTML = htmlBlock(RAW);

/* ---------- 取材：index.html 与 src/ 下全部模块的源码并集 ----------
   面向用户的文案有两个来源：静态写在 HTML 里的，和由 JS 动态生成控件时写在模块源码里的
   （例如指标行的 placeholder）。「某句文案逐字出现 / 不出现」这类断言必须查这个并集，
   否则文案搬进模块后正面断言查不到、负面断言变成假阴性。 */
const ALL_SOURCE = [RAW, ...srcModules()].join('\n');

function srcModules() {
  const dir = new URL('../../src/', import.meta.url);
  const out = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = new URL(e.name + (e.isDirectory() ? '/' : ''), d);
      if (e.isDirectory()) walk(p);
      else if (/\.(mjs|js)$/.test(e.name)) out.push(fs.readFileSync(p, 'utf8'));
    }
  })(dir);
  if (out.length === 0) throw new Error('src/ 下没扫到任何模块，取材范围有误');
  return out;
}

/* ---------- 取材：<body> 内容，剔除 <script> 与注释后的 HTML 块 ---------- */

function htmlBlock(raw) {
  const m = /<body[^>]*>([\s\S]*)<\/body>/i.exec(raw);
  // 取材自检：扫不到 body 时立刻失败，避免退化成整个文档让元素层级判断错乱
  if (!m) throw new Error('index.html 里没扫到 <body>…</body>，取材范围有误');
  let s = m[1];
  s = s.replace(/<script[\s\S]*?<\/script>/gi, '');
  s = s.replace(/<style[\s\S]*?<\/style>/gi, '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  return s;
}

const VOID_TAGS = new Set([
  'input', 'img', 'br', 'hr', 'meta', 'link', 'source', 'area',
  'base', 'col', 'embed', 'param', 'track', 'wbr',
]);

/** 以 idx 所在的开标签为起点，按同名标签配对，取出该元素。 */
function elementAt(html, idx) {
  const open = html.lastIndexOf('<', idx);
  if (open < 0) return null;
  const nameMatch = /^<([a-zA-Z][\w:-]*)/.exec(html.slice(open, open + 40));
  if (!nameMatch) return null;
  const tag = nameMatch[1];
  const gt = html.indexOf('>', open);
  if (gt < 0) return null;
  const openTag = html.slice(open, gt + 1);
  if (openTag.endsWith('/>') || VOID_TAGS.has(tag.toLowerCase())) {
    return { tag, openTag, inner: '', outer: openTag, start: open, end: gt + 1 };
  }
  const re = new RegExp(`<(/?)${tag}(?=[\\s/>])`, 'gi');
  re.lastIndex = gt + 1;
  let depth = 1;
  let m;
  while ((m = re.exec(html))) {
    if (m[1] === '/') {
      depth -= 1;
      if (depth === 0) {
        const closeEnd = html.indexOf('>', m.index) + 1;
        return {
          tag, openTag,
          inner: html.slice(gt + 1, m.index),
          outer: html.slice(open, closeEnd),
          start: open, end: closeEnd,
        };
      }
    } else {
      depth += 1;
    }
  }
  return null;
}

function classListOf(openTag) {
  const m = /class\s*=\s*("([^"]*)"|'([^']*)')/.exec(openTag);
  if (!m) return [];
  return (m[2] ?? m[3] ?? '').trim().split(/\s+/).filter(Boolean);
}

function elementsByClass(html, cls) {
  const out = [];
  const re = /class\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(html))) {
    const list = (m[2] ?? m[3] ?? '').trim().split(/\s+/);
    if (list.includes(cls)) {
      const el = elementAt(html, m.index);
      if (el) out.push(el);
    }
  }
  return out;
}

function idIndex(html, id) {
  const m = new RegExp(`id\\s*=\\s*["']${id}["']`).exec(html);
  return m ? m.index : -1;
}

function elementById(html, id) {
  const i = idIndex(html, id);
  return i < 0 ? null : elementAt(html, i);
}

/** 取 idx 所在标签的完整开标签文本（用于读 placeholder / aria-label 等属性）。 */
function tagAt(html, idx) {
  const open = html.lastIndexOf('<', idx);
  const gt = html.indexOf('>', idx);
  if (open < 0 || gt < 0) return '';
  return html.slice(open, gt + 1);
}

function textOf(fragment) {
  return norm(
    String(fragment)
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&middot;|&#183;/g, '·')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"'),
  );
}

const CJK = '\\u3000-\\u303f\\u4e00-\\u9fff\\uff00-\\uffef';
const CJK_GAP = new RegExp(`([${CJK}])\\s+(?=[${CJK}])`, 'g');

/** 折叠排版空白；中文字符之间的换行与缩进不算文案的一部分。 */
function norm(s) {
  return String(s).replace(/\s+/g, ' ').trim().replace(CJK_GAP, '$1');
}

/** markdown 归一：去掉强调标记后再折叠空白，便于逐字比对被加粗的句子。 */
function normMd(s) {
  return norm(String(s).replace(/[*`_]/g, ''));
}

function need(value, msg) {
  assert.ok(value, msg);
  return value;
}

function sectionWithTitle(title) {
  const card = elementsByClass(HTML, 'section').find((s) => textOf(s.inner).includes(norm(title)));
  return need(card, `§2：找不到标题为「${title}」的 .section 步骤卡`);
}

/* ---------- §4 文案总表（逐字） ---------- */

const COPY = {
  h1: '轨迹照片九宫格',
  tagline: '把码表或户外 App 记录的运动轨迹叠加到 9 张照片上，拼成朋友圈九宫格',
  privacy: '照片和轨迹只在你的浏览器里处理，不会上传',
  stageTitle: '预览：朋友圈里看到的样子',
  stageEmpty: '先上传照片（第 1 步）。传好后，这里会显示发到朋友圈后九宫格的样子。',
  stageHint: '小图一律显示成正方形，和朋友圈一样。点小图可以查看点开后的大图。',
  step1: '1 · 上传 9 张照片',
  step2: '2 · 导入运动轨迹',
  step3: '3 · 加文字',
  pill: '可选',
  batch: '批量上传',
  clearPhotos: '清空照片',
  clearTrack: '清除轨迹',
  gridNote: '点任意格子上传一张照片 · 拖动照片交换位置',
  dropBig: '点击或拖入轨迹文件（可多选）',
  dropSmall: '支持 .gpx .kml .tcx .fit .geojson。选了多个文件时，按文件的先后顺序连成一条轨迹。',
  textSwitch: '在一张照片上加文字',
  cellPickLabel: '加在哪一格',
  phTitle: '标题，如：环青海湖（可留空）',
  phDate: '日期，如 2026.06.24（可留空）',
  metricsHint: '导入轨迹后自动填好，也可以自己改。数字和 App 里的对不上？原因看下面的说明。',
  phMetric: '导入轨迹后自动填',
  fontInter: 'Inter · Strava 同款',
  fontOswald: 'Oswald · 窄体',
  fontNunito: 'Nunito · 圆润',
  segCrop: '裁成正方形',
  segKeep: '保留完整照片',
  download: '下载九宫格 ZIP',
  tip: '所有数字都可以直接在输入框里改。距离基本准确；时长和爬升是估算值，想要和 App 一致就填 App 显示的数字。',
  foot: '开源项目 · 纯前端实现，照片和轨迹不离开你的浏览器',
  readmeNew: '两种导出方式：每张居中裁成正方形；或不裁切、按原始比例导出完整照片',
};

const APP_BRANDS = ['Strava', '佳明', '行者', '黑鸟', '两步路', '顽鹿'];

/* 保留的 DOM id（§3.9） */
const KEPT_IDS = [
  'stageEmpty', 'previewGrid', 'trackDrop', 'trackInput', 'trackBody', 'trackThumb',
  'trackFileCount', 'trackPts', 'fileList', 'swatches', 'trackColor', 'trackColorHex',
  'trackWidth', 'trackWidthV', 'trackOpacity', 'trackOpacityV', 'trackClear', 'batchBtn',
  'batchInput', 'clearBtn', 'grid9', 'busy', 'busyText', 'modeCrop', 'modeKeep',
  'downloadBtn', 'textEnable', 'textFields', 'textTitle', 'textDate', 'metricsGrid',
  'textFont', 'textHpos', 'textAlign', 'textColorPick', 'textColorHex', 'strokeColorPick',
  'strokeColorHex', 'textOpacity', 'textOpacityV', 'modal', 'modalBackdrop', 'modalClose',
  'modalCanvas', 'modalCap',
];

/* ---------- 1 · 右栏顺序（§2） ---------- */

test('wave2_右栏三张步骤卡顺序为 照片 → 轨迹 → 加文字', () => {
  const controls = need(
    elementsByClass(HTML, 'controls')[0],
    '§2：HTML 块里找不到 .controls 右栏容器',
  );
  const i1 = controls.inner.indexOf(COPY.step1);
  const i2 = controls.inner.indexOf(COPY.step2);
  const i3 = controls.inner.indexOf(COPY.step3);
  assert.ok(i1 >= 0, `§4.2：.controls 内找不到卡标题「${COPY.step1}」`);
  assert.ok(i2 >= 0, `§4.3：.controls 内找不到卡标题「${COPY.step2}」`);
  assert.ok(i3 >= 0, `§4.4：.controls 内找不到卡标题「${COPY.step3}」`);
  assert.ok(i1 < i2, `§2：照片卡应排在轨迹卡之前（实际位置 ${i1} vs ${i2}）`);
  assert.ok(i2 < i3, `§2：轨迹卡应排在加文字卡之前（实际位置 ${i2} vs ${i3}）`);

  const sections = elementsByClass(controls.inner, 'section');
  assert.equal(
    sections.length, 3,
    `§2：.controls 内应恰好 3 张 .section 步骤卡（照片/轨迹/加文字），实际 ${sections.length} 张`,
  );
  const order = sections.map((s) => {
    const t = elementsByClass(s.inner, 'step-title')[0];
    return t ? textOf(t.inner) : '(缺 .step-title)';
  });
  assert.deepEqual(
    order, [COPY.step1, COPY.step2, COPY.step3],
    '§2：三张 .section 的 .step-title 顺序应为 照片 → 轨迹 → 加文字',
  );
});

/* ---------- 2 · 标题行与标题文案（§3.3 / §4） ---------- */

test('wave2_每张步骤卡都有step_head标题行且step_title逐字一致', () => {
  const heads = elementsByClass(HTML, 'step-head');
  assert.equal(heads.length, 3, `§3.3：应有 3 个 .step-head 标题行，实际 ${heads.length} 个`);
  const titles = heads.map((h) => {
    const t = elementsByClass(h.inner, 'step-title')[0];
    assert.ok(t, `§3.3：.step-head 内缺 .step-title，该段：${norm(h.outer).slice(0, 160)}`);
    return textOf(t.inner);
  });
  assert.equal(titles[0], COPY.step1, `§4.2：第 1 张卡标题应逐字为「${COPY.step1}」`);
  assert.equal(titles[1], COPY.step2, `§4.3：第 2 张卡标题应逐字为「${COPY.step2}」`);
  assert.equal(titles[2], COPY.step3, `§4.4：第 3 张卡标题应逐字为「${COPY.step3}」`);
});

/* ---------- 3 · 「可选」pill（§3.3） ---------- */

test('wave2_可选pill只出现在第2步与第3步标题行', () => {
  const heads = elementsByClass(HTML, 'step-head');
  assert.equal(heads.length, 3, `§3.3：应有 3 个 .step-head 标题行，实际 ${heads.length} 个`);

  assert.equal(
    elementsByClass(heads[0].inner, 'pill-opt').length, 0,
    '§3.3：第 1 步为必需项，标题行不带 .pill-opt「可选」',
  );
  assert.ok(
    !textOf(heads[0].inner).includes(COPY.pill),
    '§3.3：第 1 步标题行不应出现「可选」字样',
  );
  for (const n of [1, 2]) {
    const pills = elementsByClass(heads[n].inner, 'pill-opt');
    assert.equal(pills.length, 1, `§3.3：第 ${n + 1} 步标题行应有 1 个 .pill-opt，实际 ${pills.length} 个`);
    assert.equal(
      textOf(pills[0].inner), COPY.pill,
      `§3.3：第 ${n + 1} 步 pill 文案应逐字为「${COPY.pill}」`,
    );
  }
  assert.equal(
    elementsByClass(HTML, 'pill-opt').length, 2,
    '§3.3：全页只有第 2、3 步共 2 个「可选」pill',
  );
});

/* ---------- 4 · 清除动作移入标题行（§3.3 / §4.2 / §4.3） ---------- */

test('wave2_清空照片与清除轨迹按钮位于各自步骤卡标题行', () => {
  const heads = elementsByClass(HTML, 'step-head');
  assert.equal(heads.length, 3, `§3.3：应有 3 个 .step-head 标题行，实际 ${heads.length} 个`);

  assert.ok(
    idIndex(heads[0].inner, 'clearBtn') >= 0,
    '§3.3：#clearBtn 应位于第 1 步的 .step-head 标题行里（不再留在照片 toolbar）',
  );
  assert.ok(
    idIndex(heads[1].inner, 'trackClear') >= 0,
    '§3.3：#trackClear 应位于第 2 步的 .step-head 标题行里（不再留在轨迹 .ctrl-row）',
  );

  const clearBtn = need(elementById(HTML, 'clearBtn'), '§3.9：HTML 块里找不到 #clearBtn');
  const trackClear = need(elementById(HTML, 'trackClear'), '§3.9：HTML 块里找不到 #trackClear');
  assert.equal(textOf(clearBtn.inner), COPY.clearPhotos, `§4.2：#clearBtn 文案应逐字为「${COPY.clearPhotos}」`);
  assert.equal(textOf(trackClear.inner), COPY.clearTrack, `§4.3：#trackClear 文案应逐字为「${COPY.clearTrack}」`);
  for (const [el, name] of [[clearBtn, '#clearBtn'], [trackClear, '#trackClear']]) {
    assert.ok(
      classListOf(el.openTag).includes('ghost'),
      `§3.3：${name} 应为 ghost 小按钮（class 含 ghost），实际 class="${classListOf(el.openTag).join(' ')}"`,
    );
  }
});

/* ---------- 5 · 旧 h2 + .opt 长后缀删除（§3.3） ---------- */

test('wave2_旧的h2长后缀与opt类已从标题里删除', () => {
  assert.equal(
    elementsByClass(HTML, 'opt').length, 0,
    '§3.3：`h2 .opt` 长后缀整体删除，HTML 里不应再出现 class="opt"',
  );
  // 按 class token 精确比对：新类名 pill-opt 是合法的，不能靠 \bopt\b 这种词边界匹配误判。
  const classTokens = [...HTML.matchAll(/class\s*=\s*("([^"]*)"|'([^']*)')/g)]
    .flatMap((m) => (m[2] ?? m[3] ?? '').trim().split(/\s+/));
  assert.ok(
    !classTokens.includes('opt'),
    '§3.3：HTML 里不应再出现 opt 这个 class token',
  );
  for (const [i, head] of elementsByClass(HTML, 'step-head').entries()) {
    const text = textOf(head.inner);
    assert.ok(
      !text.includes('.gpx'),
      `§3.3：格式清单只在 dropzone 小字出现一次，第 ${i + 1} 步标题行不应带格式清单：${text.slice(0, 120)}`,
    );
    assert.ok(
      !text.includes('拖动'),
      `§3.3：格子操作说明移到 grid 下方辅注，第 ${i + 1} 步标题行不应带操作说明：${text.slice(0, 120)}`,
    );
  }
});

/* ---------- 6 · 导出方式二选一移入导出条（§3.5 / §4.6） ---------- */

test('wave2_导出方式二选一连同seg容器位于导出条内', () => {
  const bar = need(
    elementsByClass(HTML, 'export-actions')[0],
    '§3.5：HTML 块里找不到 .export-actions 导出条',
  );
  const seg = need(
    elementsByClass(bar.inner, 'seg')[0],
    '§3.5：.seg 容器应连同两个选项一起移入 .export-actions',
  );
  assert.ok(idIndex(seg.inner, 'modeCrop') >= 0, '§3.5：#modeCrop 应在导出条的 .seg 容器内');
  assert.ok(idIndex(seg.inner, 'modeKeep') >= 0, '§3.5：#modeKeep 应在导出条的 .seg 容器内');

  const crop = need(elementById(bar.inner, 'modeCrop'), '§3.5：导出条内找不到 #modeCrop');
  const keep = need(elementById(bar.inner, 'modeKeep'), '§3.5：导出条内找不到 #modeKeep');
  assert.equal(textOf(crop.inner), COPY.segCrop, `§4.6：#modeCrop 文案应逐字为「${COPY.segCrop}」`);
  assert.equal(textOf(keep.inner), COPY.segKeep, `§4.6：#modeKeep 文案应逐字为「${COPY.segKeep}」`);
  assert.ok(
    crop.start < keep.start,
    '§4.6：seg 选项顺序为「裁成正方形」在前、「保留完整照片」在后',
  );

  assert.ok(idIndex(bar.inner, 'segNote') >= 0, '§3.9：导出条内缺 #segNote（seg 下方辅注行）');
  assert.ok(idIndex(bar.inner, 'exportStatus') >= 0, '§3.9：导出条内缺 #exportStatus（状态行）');
  const segNote = need(elementById(bar.inner, 'segNote'), '§3.9：取不到 #segNote 元素');
  assert.ok(
    classListOf(segNote.openTag).includes('seg-note'),
    `§3.9：#segNote 应带 .seg-note 类，实际 class="${classListOf(segNote.openTag).join(' ')}"`,
  );
  assert.ok(
    segNote.start >= seg.end,
    `§3.5：#segNote 是 seg 下方的辅注行（seg 结束于 ${seg.end}，segNote 起始于 ${segNote.start}）`,
  );

  const dl = need(elementById(bar.inner, 'downloadBtn'), '§3.5：导出条内找不到 #downloadBtn');
  assert.ok(
    textOf(dl.inner).includes(COPY.download),
    `§4.6：#downloadBtn 文案应含「${COPY.download}」，实际「${textOf(dl.inner)}」`,
  );
  assert.ok(
    segNote.start < dl.start,
    '§3.5：导出条自上而下为 seg → 辅注 → 主按钮',
  );

  const photoCard = sectionWithTitle(COPY.step1);
  assert.ok(
    idIndex(photoCard.inner, 'modeCrop') < 0 && idIndex(photoCard.inner, 'modeKeep') < 0,
    '§3.5：导出方式二选一已从第 1 步照片卡移走',
  );
});

/* ---------- 7 · 删除「保持原比例」长句（§3.5 / §4 事实修正） ---------- */

test('wave2_照片卡不再出现保持原比例与补黑边等旧说法', () => {
  for (const bad of ['保持原比例', '补黑边']) {
    assert.ok(
      !HTML.includes(bad),
      `§4：与代码事实不符的说法「${bad}」应从 HTML 块里删除（keep 分支按原图尺寸导出，不加黑边）`,
    );
  }
  assert.ok(
    !/裁切\s*1\s*[:：]\s*1/.test(HTML),
    '§4.6：旧 seg 文案「裁切 1:1」应改为「裁成正方形」',
  );
  const photoCard = sectionWithTitle(COPY.step1);
  const notes = elementsByClass(photoCard.inner, 'field-note');
  for (const n of notes) {
    assert.ok(
      !textOf(n.inner).includes('比例'),
      `§3.5：照片卡里解释导出比例的 .field-note 长句应删除，实际残留：${textOf(n.inner).slice(0, 120)}`,
    );
  }
});

/* ---------- 8 · 九宫格下方辅注（§4.2） ---------- */

test('wave2_九宫格下方grid_note辅注文案逐字一致', () => {
  const photoCard = sectionWithTitle(COPY.step1);
  const note = need(
    elementsByClass(photoCard.inner, 'grid-note')[0],
    '§4.2：第 1 步照片卡内缺 .grid-note 辅注行',
  );
  assert.equal(
    textOf(note.inner), COPY.gridNote,
    `§4.2：.grid-note 文案应逐字为「${COPY.gridNote}」`,
  );
  const grid = need(elementById(photoCard.inner, 'grid9'), '§3.9：照片卡内找不到 #grid9');
  assert.ok(
    note.start >= grid.end,
    `§2：.grid-note 应位于九宫格下方（grid9 结束于 ${grid.end}，grid-note 起始于 ${note.start}）`,
  );
});

/* ---------- 9 · 轨迹 dropzone 文案（§4.3） ---------- */

test('wave2_轨迹dropzone大小字文案逐字且不再列App品牌', () => {
  const drop = need(elementById(HTML, 'trackDrop'), '§3.9：HTML 块里找不到 #trackDrop');
  const big = need(elementsByClass(drop.inner, 'big')[0], '§4.3：dropzone 内缺 .big 主文案');
  const small = need(elementsByClass(drop.inner, 'small')[0], '§4.3：dropzone 内缺 .small 说明');
  assert.equal(textOf(big.inner), COPY.dropBig, `§4.3：dropzone .big 应逐字为「${COPY.dropBig}」`);
  assert.equal(textOf(small.inner), COPY.dropSmall, `§4.3：dropzone .small 应逐字为「${COPY.dropSmall}」`);
  for (const brand of APP_BRANDS) {
    assert.ok(
      !textOf(small.inner).includes(brand),
      `§3.7：App 品牌清单并入帮助区，dropzone .small 不应再出现「${brand}」`,
    );
  }
});

/* ---------- 10 · 轨迹解析失败错误行（§3.8 / §3.9） ---------- */

test('wave2_轨迹卡在dropzone之后有默认隐藏的trackError错误行', () => {
  const trackCard = sectionWithTitle(COPY.step2);
  assert.ok(idIndex(trackCard.inner, 'trackError') >= 0, '§3.9：第 2 步轨迹卡内缺 #trackError 节点');
  const err = need(elementById(trackCard.inner, 'trackError'), '§3.9：取不到 #trackError 元素');
  const cls = classListOf(err.openTag);
  assert.ok(
    cls.includes('err-row'),
    `§3.9：#trackError 应带 .err-row 类，实际 class="${cls.join(' ')}"`,
  );
  assert.ok(
    !cls.includes('show'),
    '§3.8：#trackError 默认隐藏（初始不带 .show）',
  );
  const drop = need(elementById(trackCard.inner, 'trackDrop'), '§3.9：轨迹卡内找不到 #trackDrop');
  assert.ok(
    err.start >= drop.end,
    `§3.8：错误行应在 dropzone 下方（trackDrop 结束于 ${drop.end}，trackError 起始于 ${err.start}）`,
  );
});

/* ---------- 11 · 加文字卡重排（§3.6） ---------- */

test('wave2_加文字卡内部顺序为开关行_选格行_标题日期_指标组_样式行', () => {
  const card = sectionWithTitle(COPY.step3);
  const at = (needle, label) => {
    const i = card.inner.indexOf(needle);
    assert.ok(i >= 0, `§3.6：第 3 步卡内找不到${label}（查找串「${needle}」）`);
    return i;
  };
  const iEnable = at('"textEnable"', '开关 #textEnable');
  const iLabel = at(COPY.cellPickLabel, `选格行 label「${COPY.cellPickLabel}」`);
  const iPick = at('"cellPick"', '迷你选格器 #cellPick');
  const iTitle = at('"textTitle"', '标题输入 #textTitle');
  const iDate = at('"textDate"', '日期输入 #textDate');
  const iMetrics = at('"metricsGrid"', '指标组 #metricsGrid');
  const iFont = at('"textFont"', '样式行 #textFont');

  assert.ok(iEnable < iLabel, '§3.6：开关行应在选格行之前');
  assert.ok(iLabel < iPick, '§3.6：label「加在哪一格」应在迷你选格器之前');
  assert.ok(iPick < iTitle, '§3.6：选格行应提前到标题输入之前');
  assert.ok(iTitle < iDate, '§3.6：标题输入应在日期输入之前');
  assert.ok(iDate < iMetrics, '§3.6：日期输入应在指标组之前');
  assert.ok(iMetrics < iFont, '§3.6：指标组应在样式行之前');

  assert.ok(
    !HTML.includes('textCell'),
    '§3.9：原 select #textCell 由 #cellPick 取代，HTML 里不应再出现 textCell',
  );
});

test('wave2_迷你选格器容器就位并带选格行label', () => {
  // 9 个格子由 init() 生成（沿用 .swatch / .metric-row 的动态生成范式），
  // 这里只校验 HTML 里的容器与 label；格子本身由 wave3 校验。
  const card = sectionWithTitle(COPY.step3);
  const pick = need(elementById(card.inner, 'cellPick'), '§3.9：加文字卡内找不到 #cellPick');
  assert.ok(
    classListOf(pick.openTag).includes('cellpick'),
    `§3.9：#cellPick 应带 .cellpick 类，实际 class="${classListOf(pick.openTag).join(' ')}"`,
  );
  const iLabel = card.inner.indexOf(COPY.cellPickLabel);
  assert.ok(iLabel >= 0, `§4.4：选格行应有 label「${COPY.cellPickLabel}」`);
  assert.ok(
    iLabel < pick.start,
    `§3.6：label「${COPY.cellPickLabel}」应在迷你选格器之前`,
  );
});

test('wave2_加文字卡的写什么与长什么样各自成组', () => {
  // §3.6：子组靠间距分隔 —— 要有真实的子组容器，间距才能落在组之间而不是每一行之间。
  const card = sectionWithTitle(COPY.step3);
  const fields = need(elementById(card.inner, 'textFields'), '§3.6：加文字卡内找不到 #textFields');
  const groups = elementsByClass(fields.inner, 'field-group');
  assert.equal(
    groups.length, 2,
    `§3.6：「写什么」与「长什么样」各是一个子组，应有 2 个 .field-group，实际 ${groups.length} 个`,
  );
  const [what, how] = groups;
  for (const id of ['textTitle', 'textDate', 'metricsGrid']) {
    assert.ok(
      idIndex(what.inner, id) >= 0,
      `§3.6：「写什么」子组应包含 #${id}`,
    );
  }
  for (const id of ['textFont', 'textHpos', 'textAlign', 'textColorPick', 'textOpacity']) {
    assert.ok(
      idIndex(how.inner, id) >= 0,
      `§3.6：「长什么样」子组应包含 #${id}`,
    );
  }
  // 选格行不在两个子组里 —— 它自己就是一组。
  assert.ok(
    idIndex(what.inner, 'cellPick') < 0 && idIndex(how.inner, 'cellPick') < 0,
    '§3.6：选格行是独立子组，不并入「写什么」或「长什么样」',
  );
});

test('wave2_轨迹解析失败提示对读屏用户可见', () => {
  // 从 alert() 改成 DOM 节点后，浏览器不再强制朗读，需要 role="alert" 把它变成 live region。
  const err = need(elementById(HTML, 'trackError'), '§3.9：找不到 #trackError');
  assert.ok(
    /role\s*=\s*["']alert["']/.test(err.openTag),
    `§3.8：#trackError 应带 role="alert"，否则读屏用户对解析失败零通知；实际开标签：${norm(err.openTag)}`,
  );
});

test('wave2_预览格title改为查看点开后的大图', () => {
  // §4.1 预览格 title —— 该文案由 updatePreview() 里的 c.title 写出，故在整份文件上断言。
  assert.ok(
    ALL_SOURCE.includes('查看点开后的大图'),
    '§4.1：预览格的 title 应为「查看点开后的大图」',
  );
  assert.ok(
    !ALL_SOURCE.includes('点击看点进去的完整图'),
    '§4.1：预览格 title 的旧文案「点击看点进去的完整图」应替换掉',
  );
});

/* ---------- 12 · 加文字卡文案（§4.4） ---------- */

test('wave2_加文字卡开关行与输入框文案逐字一致', () => {
  const card = sectionWithTitle(COPY.step3);
  const sw = need(
    elementsByClass(card.inner, 'switch-row')[0],
    '§3.6：第 3 步卡内缺 .switch-row 开关行',
  );
  assert.ok(idIndex(sw.inner, 'textEnable') >= 0, '§3.6：开关行里应包含 #textEnable');
  assert.ok(
    textOf(sw.inner).includes(COPY.textSwitch),
    `§4.4：开关行文案应为「${COPY.textSwitch}」，实际「${textOf(sw.inner)}」`,
  );

  const titleTag = tagAt(HTML, idIndex(HTML, 'textTitle'));
  const dateTag = tagAt(HTML, idIndex(HTML, 'textDate'));
  assert.ok(
    titleTag.includes(`placeholder="${COPY.phTitle}"`),
    `§4.4：#textTitle 的 placeholder 应逐字为「${COPY.phTitle}」，实际标签：${norm(titleTag)}`,
  );
  assert.ok(
    dateTag.includes(`placeholder="${COPY.phDate}"`),
    `§4.4：#textDate 的 placeholder 应逐字为「${COPY.phDate}」，实际标签：${norm(dateTag)}`,
  );

  assert.ok(
    norm(ALL_SOURCE).includes(COPY.metricsHint),
    `§4.4：指标组辅注应逐字为「${COPY.metricsHint}」`,
  );
  assert.ok(
    ALL_SOURCE.includes(`placeholder="${COPY.phMetric}"`),
    `§4.4：指标值输入的 placeholder 应逐字为「${COPY.phMetric}」`,
  );
});

test('wave2_样式行字体与位置对齐选项文案逐字一致', () => {
  const card = sectionWithTitle(COPY.step3);
  const font = need(elementById(card.inner, 'textFont'), '§3.9：加文字卡内找不到 #textFont');
  for (const opt of [COPY.fontInter, COPY.fontOswald, COPY.fontNunito]) {
    assert.ok(
      textOf(font.inner).includes(opt),
      `§4.5：字体选项应含「${opt}」，实际「${textOf(font.inner)}」`,
    );
  }
  const hpos = need(elementById(card.inner, 'textHpos'), '§3.9：加文字卡内找不到 #textHpos');
  for (const opt of ['靠左', '居中', '靠右']) {
    assert.ok(textOf(hpos.inner).includes(opt), `§4.5：位置选项应含「${opt}」`);
  }
  const align = need(elementById(card.inner, 'textAlign'), '§3.9：加文字卡内找不到 #textAlign');
  for (const opt of ['左对齐', '居中', '右对齐']) {
    assert.ok(textOf(align.inner).includes(opt), `§4.5：对齐选项应含「${opt}」`);
  }
});

test('wave2_批量上传按钮文案且位于九宫格之前', () => {
  const photoCard = sectionWithTitle(COPY.step1);
  const batch = need(elementById(photoCard.inner, 'batchBtn'), '§3.9：照片卡内找不到 #batchBtn');
  assert.equal(textOf(batch.inner), COPY.batch, `§4.2：#batchBtn 文案应逐字为「${COPY.batch}」`);
  const grid = need(elementById(photoCard.inner, 'grid9'), '§3.9：照片卡内找不到 #grid9');
  assert.ok(batch.start < grid.start, '§2：上传行应在九宫格之上');
});

/* ---------- 13 · header 文案（§4.1 / §3.1） ---------- */

test('wave2_header文案逐字且h1去掉em高亮span', () => {
  const h1Idx = HTML.indexOf('<h1');
  assert.ok(h1Idx >= 0, '§4.1：HTML 块里找不到 <h1>');
  const h1 = need(elementAt(HTML, h1Idx + 1), '§4.1：取不到 <h1> 元素');
  assert.ok(
    textOf(h1.inner).includes(COPY.h1),
    `§4.1：h1 文案应为「${COPY.h1}」，实际「${textOf(h1.inner)}」`,
  );
  assert.equal(
    elementsByClass(HTML, 'em').length, 0,
    '§3.1：h1 里的 <span class="em"> 直接删掉，HTML 里不应再出现 class="em"',
  );
  const tagline = need(elementsByClass(HTML, 'tagline')[0], '§4.1：找不到 .tagline');
  const privacy = need(elementsByClass(HTML, 'privacy')[0], '§4.1：找不到 .privacy');
  assert.ok(
    textOf(tagline.inner).includes(COPY.tagline),
    `§4.1：.tagline 应逐字为「${COPY.tagline}」，实际「${textOf(tagline.inner)}」`,
  );
  assert.ok(
    textOf(privacy.inner).includes(COPY.privacy),
    `§4.1：.privacy 应逐字为「${COPY.privacy}」，实际「${textOf(privacy.inner)}」`,
  );
});

/* ---------- 14 · 左舞台文案（§4.1 / §3.8） ---------- */

test('wave2_左舞台三处文案逐字且不含方位词', () => {
  const stageTitle = need(elementsByClass(HTML, 'stage-title')[0], '§4.1：找不到 .stage-title');
  const stageEmpty = need(elementById(HTML, 'stageEmpty'), '§4.1：找不到 #stageEmpty');
  const stageHint = need(elementsByClass(HTML, 'stage-hint')[0], '§4.1：找不到 .stage-hint');

  const cases = [
    [stageTitle, COPY.stageTitle, '.stage-title'],
    [stageEmpty, COPY.stageEmpty, '#stageEmpty'],
    [stageHint, COPY.stageHint, '.stage-hint'],
  ];
  for (const [el, expected, name] of cases) {
    const actual = textOf(el.inner);
    assert.ok(
      actual.includes(expected),
      `§4.1：${name} 应逐字为「${expected}」，实际「${actual}」`,
    );
    for (const dir of ['左', '右']) {
      assert.ok(
        !actual.includes(dir),
        `§3.8：窄屏会塌成单栏，${name} 文案用步骤号定位，不应出现方位词「${dir}」：${actual}`,
      );
    }
  }
});

/* ---------- 15 · 帮助区（§3.7 / §4.8） ---------- */

test('wave2_帮助区details_about移出步骤卡且tip文案逐字', () => {
  const about = need(
    elementsByClass(HTML, 'about').find((el) => el.tag.toLowerCase() === 'details'),
    '§3.7：找不到 details.about 帮助区',
  );
  const sections = elementsByClass(HTML, 'section');
  for (const s of sections) {
    assert.ok(
      about.start < s.start || about.start >= s.end,
      `§3.7：details.about 不再被 .section 卡片包裹（它落在了一张 .section 内部，section 范围 ${s.start}-${s.end}，about 起始 ${about.start}）`,
    );
  }
  const thirdCard = sectionWithTitle(COPY.step3);
  assert.ok(
    about.start >= thirdCard.end,
    '§3.7：帮助区位置保持在第 3 步卡之后',
  );
  const tip = need(elementsByClass(about.inner, 'tip')[0], '§4.8：帮助区内找不到 .tip');
  assert.ok(
    textOf(tip.inner).includes(COPY.tip),
    `§4.8：about .tip 应逐字为「${COPY.tip}」，实际「${textOf(tip.inner)}」`,
  );
});

test('wave2_App品牌清单并入帮助区的文件说明条目', () => {
  const about = need(
    elementsByClass(HTML, 'about').find((el) => el.tag.toLowerCase() === 'details'),
    '§3.7：找不到 details.about 帮助区',
  );
  const aboutText = textOf(about.inner);
  for (const brand of APP_BRANDS) {
    assert.ok(
      aboutText.includes(brand),
      `§3.7：dropzone 删掉的 App 品牌「${brand}」应并入帮助区「这些文件都记录了什么」`,
    );
  }
  // 品牌要并进「这些文件都记录了什么」一节的格式条目里 —— 别的小节也提到 GPX/KML，
  // 所以先截到该小节，再要求条目以格式名起头。
  const formatsAt = about.inner.indexOf('这些文件都记录了什么');
  assert.ok(formatsAt >= 0, '§4.8：帮助区缺「这些文件都记录了什么」一节');
  const formatsSection = about.inner.slice(formatsAt);
  const items = (formatsSection.match(/<li\b[\s\S]*?<\/li>/gi) ?? []).map((li) => textOf(li));
  assert.ok(items.length > 0, '§4.8：「这些文件都记录了什么」一节应有 <li> 条目');
  const startsWith = (name) => items.find((t) => new RegExp(`^${name}\\b`).test(t));
  const fitItem = startsWith('FIT');
  const gpxItem = startsWith('GPX');
  assert.ok(fitItem, '§4.8：帮助区缺 FIT 条目');
  assert.ok(gpxItem, '§4.8：帮助区缺 GPX 条目');
  for (const brand of ['佳明', '顽鹿']) {
    assert.ok(fitItem.includes(brand), `§4.8：FIT 条目应带上「${brand}」，实际：${fitItem}`);
  }
  for (const brand of ['Strava', '行者', '黑鸟', '两步路']) {
    assert.ok(gpxItem.includes(brand), `§4.8：GPX 条目应带上「${brand}」，实际：${gpxItem}`);
  }
});

/* ---------- 16 · 页脚（§4.8） ---------- */

test('wave2_页脚精简为总表的一行', () => {
  const foot = need(elementsByClass(HTML, 'foot')[0], '§4.8：找不到 .foot 页脚');
  assert.equal(
    textOf(foot.inner), COPY.foot,
    `§4.8：.foot 应精简为一行「${COPY.foot}」`,
  );
});

/* ---------- 17 · README 事实修正（§4.9） ---------- */

test('wave2_README功能清单改为两种导出方式的新句子', () => {
  const md = normMd(README);
  assert.ok(
    md.includes(normMd(COPY.readmeNew)),
    `§4.9：README 功能清单应改为「${COPY.readmeNew}」`,
  );
  for (const bad of ['补黑边', '保持原比例', '两种照片处理方式']) {
    assert.ok(
      !md.includes(bad),
      `§4.9：README 里与代码事实不符的旧说法「${bad}」应删除`,
    );
  }
});

/* ---------- 18 · DOM id 清单（§3.9） ---------- */

test('wave2_保留的DOM_id在HTML重排后全部仍存在', () => {
  const missing = KEPT_IDS.filter((id) => idIndex(HTML, id) < 0);
  assert.deepEqual(
    missing, [],
    `§3.9：这些 id 是 JS 的引用点，HTML 重排后必须照旧存在，缺失：${missing.join(', ')}`,
  );
});

test('wave2_新增的DOM_id全部就位', () => {
  const added = ['trackError', 'cellPick', 'segNote', 'exportStatus'];
  const missing = added.filter((id) => idIndex(HTML, id) < 0);
  assert.deepEqual(
    missing, [],
    `§3.9：新增 DOM id 缺失：${missing.join(', ')}`,
  );
});
