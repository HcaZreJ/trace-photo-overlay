// wave2 · index.html 的 HTML 块 + README.md —— 结构与文案验收（可见样例）
// 规格来源：git show bcaf51d:.claude/plans/ui-hierarchy-redesign.md §2 信息层级、§3.3 步骤卡标题行、
//           §3.5 导出条、§3.9 实现约定、§4 文案总表（逐字）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const HTML_FILE = new URL('../../index.html', import.meta.url);
const RAW = fs.readFileSync(HTML_FILE, 'utf8');
const HTML = htmlBlock(RAW);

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

function need(value, msg) {
  assert.ok(value, msg);
  return value;
}

/* ---------- §4 文案总表（逐字） ---------- */

const COPY = {
  step1: '1 · 上传 9 张照片',
  step2: '2 · 导入运动轨迹',
  step3: '3 · 加文字',
  pill: '可选',
  clearPhotos: '清空照片',
  clearTrack: '清除轨迹',
  segCrop: '裁成正方形',
  segKeep: '保留完整照片',
  download: '下载九宫格 ZIP',
};

/* ---------- 测试 ---------- */

test('wave2_右栏步骤卡顺序为 照片 → 轨迹 → 加文字', () => {
  // §2 信息层级：右栏三张步骤卡按 1 照片 / 2 轨迹 / 3 加文字 顺序排列。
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
  assert.ok(i1 < i2, '§2：第 1 步照片卡必须排在第 2 步轨迹卡之前');
  assert.ok(i2 < i3, '§2：第 2 步轨迹卡必须排在第 3 步加文字卡之前');

  const sections = elementsByClass(controls.inner, 'section');
  assert.equal(
    sections.length, 3,
    `§2：.controls 内应恰好 3 张 .section 步骤卡，实际 ${sections.length} 张`,
  );
});

test('wave2_三张步骤卡的标题行文案与「可选」标记', () => {
  // §3.3 + §4：每张卡有 .step-head 标题行与 .step-title 标题；第 2、3 步带「可选」pill。
  const heads = elementsByClass(HTML, 'step-head');
  assert.equal(heads.length, 3, `§3.3：应有 3 个 .step-head 标题行，实际 ${heads.length} 个`);

  const titles = heads.map((h) => {
    const t = elementsByClass(h.inner, 'step-title')[0];
    assert.ok(t, `§3.3：某个 .step-head 里缺 .step-title，段落：${norm(h.outer).slice(0, 160)}`);
    return textOf(t.inner);
  });
  assert.equal(titles[0], COPY.step1, `§4.2：第 1 张卡标题应逐字为「${COPY.step1}」`);
  assert.equal(titles[1], COPY.step2, `§4.3：第 2 张卡标题应逐字为「${COPY.step2}」`);
  assert.equal(titles[2], COPY.step3, `§4.4：第 3 张卡标题应逐字为「${COPY.step3}」`);

  assert.ok(
    !heads[0].inner.includes('pill-opt'),
    '§3.3：第 1 步为必需项，标题行不带「可选」pill',
  );
  for (const n of [1, 2]) {
    const pill = elementsByClass(heads[n].inner, 'pill-opt')[0];
    assert.ok(pill, `§3.3：第 ${n + 1} 步标题行缺 .pill-opt 标记`);
    assert.equal(textOf(pill.inner), COPY.pill, `§3.3：第 ${n + 1} 步 pill 文案应为「${COPY.pill}」`);
  }

  assert.ok(
    heads[0].inner.includes('clearBtn'),
    '§3.3：#clearBtn 应移入第 1 步的 .step-head 标题行',
  );
  assert.ok(
    heads[1].inner.includes('trackClear'),
    '§3.3：#trackClear 应移入第 2 步的 .step-head 标题行',
  );
});

test('wave2_导出条内含导出方式二选一与状态节点', () => {
  // §3.5 + §4.6：#modeCrop/#modeKeep 连同 .seg 容器移入 .export-actions，并有 #segNote / #exportStatus。
  const bar = need(
    elementsByClass(HTML, 'export-actions')[0],
    '§3.5：HTML 块里找不到 .export-actions 导出条',
  );
  const seg = elementsByClass(bar.inner, 'seg')[0];
  assert.ok(seg, '§3.5：.seg 容器应位于 .export-actions 内');
  assert.ok(seg.inner.includes('modeCrop'), '§3.5：#modeCrop 应在导出条的 .seg 容器内');
  assert.ok(seg.inner.includes('modeKeep'), '§3.5：#modeKeep 应在导出条的 .seg 容器内');

  const crop = need(elementById(bar.inner, 'modeCrop'), '§3.5：导出条内找不到 #modeCrop');
  const keep = need(elementById(bar.inner, 'modeKeep'), '§3.5：导出条内找不到 #modeKeep');
  assert.equal(textOf(crop.inner), COPY.segCrop, `§4.6：#modeCrop 文案应为「${COPY.segCrop}」`);
  assert.equal(textOf(keep.inner), COPY.segKeep, `§4.6：#modeKeep 文案应为「${COPY.segKeep}」`);

  assert.ok(idIndex(bar.inner, 'segNote') >= 0, '§3.9：导出条内缺 #segNote 辅注行');
  assert.ok(idIndex(bar.inner, 'exportStatus') >= 0, '§3.9：导出条内缺 #exportStatus 状态行');
  assert.ok(
    textOf(need(elementById(bar.inner, 'downloadBtn'), '§3.5：导出条内找不到 #downloadBtn').inner)
      .includes(COPY.download),
    `§4.6：#downloadBtn 文案应为「${COPY.download}」`,
  );
});
