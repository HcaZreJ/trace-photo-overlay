// Wave 1 · index.html 的 <style> 块 —— 全量校验
// 规格来源：git show bcaf51d:.claude/plans/ui-hierarchy-redesign.md §3.1 颜色语义与去色清单 / §3.2 字阶 /
//           §3.4 间距 / §3.9 实现约定（字号白名单、新增类名、断言取材范围）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ───────────────── 取材：styles/ 下按 <link> 顺序拼接的全部 CSS ─────────────────
// index.html 里 <link rel=stylesheet> 的先后就是级联顺序，取材照它拼接，与浏览器所见一致。
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const HTML_PATH = path.join(ROOT, 'index.html');
const HTML = fs.readFileSync(HTML_PATH, 'utf8');

const CSS_HREFS = [...HTML.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/gi)].map((m) => m[1]);
const STYLE = CSS_HREFS
  .map((href) => fs.readFileSync(path.join(ROOT, href), 'utf8'))
  .join('\n')
  .replace(/url\(\s*['"]?data:[^)]*\)/gi, 'url(INLINE_FONT)')
  .replace(/\/\*[\s\S]*?\*\//g, ' ');

// 取材自检：扫不到 link 或读到空内容时立刻失败，避免断言在空字符串上静默全绿
if (CSS_HREFS.length === 0) throw new Error('index.html 里没扫到任何 <link rel=stylesheet>，取材范围有误');
if (STYLE.trim().length === 0) throw new Error(`styles/ 下读到的 CSS 为空（扫到 ${CSS_HREFS.length} 个 link），取材范围有误`);

// ───────────────────────── CSS 规则解析（容忍空格与属性顺序） ─────────────────────────
/** 拆成 { selector, body } 列表；@media / @keyframes 的 prelude 自动跳过，其内层规则照常收录。 */
const RULES = (() => {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(STYLE)) !== null) {
    const selector = m[1].replace(/\s+/g, ' ').trim();
    if (!selector || selector.startsWith('@')) continue;
    out.push({ selector, body: m[2] });
  }
  return out;
})();

/** 选择器归一：组合符、伪元素冒号数、属性选择器引号、大小写、空白 */
function looseSelectors(selectorText) {
  return selectorText
    .split(',')
    .map((s) =>
      s
        .replace(/\s*[>+~]\s*/g, ' ')
        .replace(/::/g, ':')
        .replace(/\[\s*([^\]=]+?)\s*=\s*['"]?([^\]'"]*?)['"]?\s*\]/g, '[$1=$2]')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase()
    )
    .filter(Boolean);
}

/** 精确命中某个选择器（逗号列表里任一成员相等即算） */
function rulesFor(target) {
  const t = looseSelectors(target)[0];
  return RULES.filter((r) => looseSelectors(r.selector).includes(t));
}

function bodyFor(target) {
  return rulesFor(target)
    .map((r) => r.body)
    .join(';');
}

/** 选择器文本匹配某正则的全部规则（用于「凡涉及该组件的规则」类断言） */
function rulesMatching(re) {
  return RULES.filter((r) => re.test(r.selector));
}

function bodyMatching(re) {
  return rulesMatching(re)
    .map((r) => r.body)
    .join(';');
}

/** 取某属性的全部声明值（后声明覆盖前声明，故取最后一个） */
function props(body, name) {
  const re = new RegExp(`(?:^|[;{\\s])${name}\\s*:\\s*([^;}]+)`, 'gi');
  const out = [];
  let m;
  while ((m = re.exec(body)) !== null) out.push(m[1].replace(/!important/gi, '').trim());
  return out;
}

function prop(body, name) {
  const all = props(body, name);
  return all.length ? all[all.length - 1] : null;
}

/** 值归一：去空白、小写、0.6→.6、白色写法统一 */
function norm(v) {
  return (v || '')
    .replace(/\s+/g, '')
    .toLowerCase()
    .replace(/(^|[^\d.])0\.(\d)/g, '$1.$2')
    .replace(/#ffffff/g, '#fff')
    .replace(/\bwhite\b/g, '#fff');
}

function bgOf(body) {
  return norm(prop(body, 'background-color') || prop(body, 'background'));
}

function colorOf(body) {
  return norm(prop(body, 'color'));
}

/* 间距与字号一律走 :root 的 token，断言要能把 var(--x) 解回数值再比大小，
   否则一改用 token 就全部落空。链式引用（token 指向另一个 token）最多解 5 层。 */
function resolveVars(v) {
  let out = v || '';
  for (let i = 0; i < 5 && /var\(/.test(out); i++) {
    out = out.replace(/var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)/g, (whole, name) => {
      const m = bodyFor(':root').match(new RegExp(`${name}\\s*:\\s*([^;}]+)`));
      return m ? m[1].trim() : whole;
    });
  }
  return out;
}

function pxOf(v) {
  const m = resolveVars(v).match(/(\d+(?:\.\d+)?)px/);
  return m ? Number(m[1]) : null;
}

// §3.1：绿的派生字面值一并纳入扫描（#bff0d0 = .privacy / .tip 的浅绿字）
const GREEN = /var\(\s*--accent\s*\)|#4ade80|rgba\(\s*74\s*,\s*222\s*,\s*128|#bff0d0/i;
const RED = /var\(\s*--danger\s*\)|#f87171/i;
const FG = /var\(\s*--(?:fg|text)\s*\)/i;
const DIM = /var\(\s*--(?:dim|sub)\s*\)/i;
const LINE = /var\(\s*--(?:line|border)\s*\)/i;

/** 某组规则里绿色出现的位置（用于失败消息） */
function greenHits(re) {
  return rulesMatching(re)
    .filter((r) => GREEN.test(r.body))
    .map((r) => `${r.selector} { ${r.body.replace(/\s+/g, ' ').trim()} }`);
}

// §3.1「保留 accent 的地方」
const ACCENT_ALLOWED = [
  /\.primary(?![\w-])/i, // .btn.primary（仅导出按钮）
  /\.dropzone[^,{]*(?::hover|\.over)/i,
  /\.grid9[^,{]*\.over/i,
  /\.cell\.drop-target/i,
  /input\[\s*type\s*=\s*['"]?range['"]?\s*\]/i,
  /:focus-visible/i,
];

// §3.9 字号白名单
const FONT_SIZE_WHITELIST = [
  '18px',
  'var(--fs-title)',
  'var(--fs-body)',
  'var(--fs-note)',
  '30px',
  '20px',
  '11px',
];

const FONT_SIZES = [...STYLE.matchAll(/font-size\s*:\s*([^;}]+)/gi)].map((m) =>
  m[1].replace(/!important/gi, '').replace(/\s+/g, '').toLowerCase()
);

// §3.9 新增类名
const NEW_CLASSES = [
  '.step-head',
  '.step-title',
  '.pill-opt',
  '.err-row',
  '.cellpick',
  '.cellpick button',
  '.cellpick button.on',
  '.cellpick.off',
  '.grid-note',
  '.seg-note',
];

// ════════════════════════ §3.2 / §3.9 字阶 ════════════════════════

test('wave1_root声明三个字阶token', () => {
  const root = bodyFor(':root');
  assert.ok(root.length > 0, ':root 规则块没找到，无法校验字阶 token（§3.9）');
  for (const [name, value] of [
    ['--fs-title', '15px'],
    ['--fs-body', '13px'],
    ['--fs-note', '12px'],
  ]) {
    const m = root.match(new RegExp(`${name}\\s*:\\s*([^;}]+)`, 'i'));
    assert.ok(m, `:root 里缺少字阶 token ${name}（§3.9 要求声明 --fs-title/--fs-body/--fs-note）`);
    assert.equal(norm(m[1]), value, `:root 的 ${name} 应为 ${value}（§3.2 字阶表）`);
  }
});

test('wave1_字号只用白名单里的7个值', () => {
  assert.ok(FONT_SIZES.length > 0, '<style> 里没扫到任何 font-size，取材范围有误');
  const bad = FONT_SIZES.filter((v) => !FONT_SIZE_WHITELIST.includes(v));
  assert.deepEqual(
    bad,
    [],
    `§3.9 字号白名单只允许 ${FONT_SIZE_WHITELIST.join(' / ')}；越界的 font-size 值：${[
      ...new Set(bad),
    ].join(' , ')}`
  );
});

test('wave1_正文与辅注字号引用token而非字面值', () => {
  const literals = FONT_SIZES.filter((v) => ['13px', '12px', '15px'].includes(v));
  assert.deepEqual(
    literals,
    [],
    `§3.9：正文与辅注一律引用 var(--fs-body)/var(--fs-note)/var(--fs-title)，` +
      `不把 13px/12px/15px 写成 font-size 字面值；仍有 ${literals.length} 处：${[
        ...new Set(literals),
      ].join(' , ')}`
  );
});

test('wave1_归并掉的旧字号不再出现', () => {
  const legacy = ['11.5px', '12.5px', '13.5px', '14px', '19px'];
  const left = FONT_SIZES.filter((v) => legacy.includes(v));
  assert.deepEqual(
    left,
    [],
    `§3.9：11.5px / 12.5px / 13.5px / 14px / 19px 全部归并掉；仍在用：${[...new Set(left)].join(
      ' , '
    )}`
  );
});

test('wave1_h1为18px品牌阶', () => {
  const h1Rules = rulesFor('h1');
  assert.ok(h1Rules.length > 0, '找不到 h1 规则（§3.2 品牌阶 18px/800）');
  const declared = h1Rules.map((r) => prop(r.body, 'font-size')).filter(Boolean).map(norm);
  assert.ok(declared.length > 0, 'h1 没有声明 font-size，无法确认品牌阶为 18px（§3.2）');
  assert.deepEqual(
    declared.filter((v) => v !== '18px'),
    [],
    `§3.2：h1（含 @media(max-width:560px) 里的 h1）字号一律 18px；实际值：${declared.join(' , ')}`
  );
});

test('wave1_图形字号只用在对应图形元素上', () => {
  // §3.9 白名单里的 30/20/11px 是图形元素专用，不得被普通文本借用充当第 4 个字阶。
  const OWNERS = {
    '30px': [/\.cell(?![\w-])[^,{]*\.plus/],
    '20px': [/\.preview-grid[^,{]*\.ph(?![\w-])/, /\.modal-close/],
    '11px': [/\.cell(?![\w-])[^,{]*\.badge/, /\.file-row[^,{]*\.seq/],
  };
  const violations = [];
  for (const rule of RULES) {
    for (const size of Object.keys(OWNERS)) {
      if (!props(rule.body, 'font-size').some((v) => norm(v) === size)) continue;
      const members = looseSelectors(rule.selector);
      if (members.every((s) => OWNERS[size].some((re) => re.test(s)))) continue;
      violations.push(`${size} 用在了 ${rule.selector}`);
    }
  }
  assert.deepEqual(
    violations,
    [],
    '§3.2 字阶只有 标题/正文/辅注 三阶（header 之外）：30px 只许 .cell .plus，' +
      '20px 只许 .preview-grid .ph 与 .modal-close，11px 只许 .cell .badge 与 .file-row .seq；' +
      `越界处：${violations.join(' ｜ ')}`
  );
});

// ════════════════════════ §3.1 去色清单 ════════════════════════

test('wave1_勾选框选中色用fg而滑块保留绿', () => {
  const checkboxRules = rulesMatching(
    /\.switch-row[^,{]*input|\.metric-row[^,{]*input\[\s*type\s*=\s*['"]?checkbox/i
  );
  assert.ok(
    checkboxRules.length > 0,
    '§3.1：找不到 .switch-row input / .metric-row input[type=checkbox] 规则（勾选框 accent-color 去绿）'
  );
  for (const r of checkboxRules) {
    const ac = prop(r.body, 'accent-color');
    if (!ac) continue;
    assert.ok(
      FG.test(ac),
      `§3.1：勾选框表达「已选中」，accent-color 应为 var(--fg)；${r.selector} 实际 accent-color=${ac}`
    );
  }
  const range = bodyMatching(/input\[\s*type\s*=\s*['"]?range['"]?\s*\]/i);
  assert.ok(
    GREEN.test(range),
    '§3.1「保留 accent 的地方」：input[type=range] 的 accent-color 表达「正在调节」，应仍为绿'
  );
});

test('wave1_轨迹统计数字去绿改fg', () => {
  const body = bodyFor('.track-meta .fmt b');
  assert.ok(body.length > 0, '§3.1：找不到 .track-meta .fmt b 规则（统计数字去绿）');
  assert.ok(!GREEN.test(body), `§3.1：.track-meta .fmt b 不再用绿；当前规则体：${body.trim()}`);
  assert.ok(
    FG.test(colorOf(body) || ''),
    `§3.1：.track-meta .fmt b 字色应为 var(--fg)（粗体已够），实际 color=${colorOf(body) || '未声明'}`
  );
});

test('wave1_绿底深绿字只留在主按钮', () => {
  const violations = RULES.filter((r) => /#06210f/i.test(r.body))
    .filter((r) => !looseSelectors(r.selector).every((s) => /\.primary(?![\w-])/.test(s)))
    .map((r) => `${r.selector} { ${r.body.replace(/\s+/g, ' ').trim()} }`);
  assert.deepEqual(
    violations,
    [],
    '§3.1：#06210f 是绿底上的深绿字，只留在 .btn.primary；' +
      `选中态与序号改用反白/黑底白字后不应再出现它，越界处：${violations.join(' ｜ ')}`
  );
});

test('wave1_h1_em规则已删除', () => {
  const hits = RULES.filter((r) => /(^|[^\w.-])\.em(?![\w-])/.test(r.selector)).map(
    (r) => r.selector
  );
  assert.deepEqual(
    hits,
    [],
    `§3.1：h1 .em 去绿 —— .em 规则整体删除，h1 全 fg 色；仍存在的规则：${hits.join(' ｜ ')}`
  );
});

test('wave1_privacy_pill去绿改中性', () => {
  const body = bodyFor('.privacy');
  assert.ok(body.length > 0, '找不到 .privacy 规则（§3.1 隐私 pill 去绿）');
  assert.deepEqual(
    greenHits(/\.privacy/),
    [],
    '§3.1：.privacy 去绿底绿边，盾 icon 同色，凡涉及 .privacy 的规则都不得出现绿'
  );
  assert.ok(
    LINE.test(body),
    '§3.1：.privacy 的边框应为 1px solid var(--line)，当前没引用 --line/--border'
  );
  assert.ok(
    DIM.test(colorOf(body) || ''),
    `§3.1：.privacy 字色应为 var(--dim)，实际 color=${colorOf(body) || '未声明'}`
  );
});

test('wave1_seg选中项用反白而非绿底', () => {
  const body = bodyFor('.seg button.on');
  assert.ok(body.length > 0, '找不到 .seg button.on 规则（§3.1 选中态统一反白）');
  assert.ok(!GREEN.test(body), `§3.1：.seg button.on 不再用绿底；当前规则体：${body.trim()}`);
  assert.ok(
    FG.test(bgOf(body) || ''),
    `§3.1 选中态：.seg button.on 背景应为 var(--fg)，实际 background=${bgOf(body) || '未声明'}`
  );
  assert.ok(
    /var\(\s*--bg\s*\)/i.test(colorOf(body) || ''),
    `§3.1 选中态：.seg button.on 字色应为 var(--bg)，实际 color=${colorOf(body) || '未声明'}`
  );
  assert.equal(
    norm(prop(body, 'font-weight')),
    '700',
    '§3.1 选中态：.seg button.on 应为 font-weight:700'
  );
});

test('wave1_序号与格徽章同装为黑底白字', () => {
  const seq = bodyFor('.file-row .seq');
  const badge = bodyFor('.cell .badge');
  assert.ok(seq.length > 0, '找不到 .file-row .seq 规则（§3.1 序号去绿底）');
  assert.ok(badge.length > 0, '找不到 .cell .badge 规则（§3.1 序号同装的参照）');
  assert.ok(!GREEN.test(seq), `§3.1：.file-row .seq 不再用绿底；当前规则体：${seq.trim()}`);
  assert.equal(
    bgOf(seq),
    'rgba(0,0,0,.6)',
    `§3.1：.file-row .seq 背景应为 rgba(0,0,0,.6)，实际=${bgOf(seq) || '未声明'}`
  );
  assert.equal(
    colorOf(seq),
    '#fff',
    `§3.1：.file-row .seq 字色应为 #fff，实际=${colorOf(seq) || '未声明'}`
  );
  assert.equal(
    bgOf(seq),
    bgOf(badge),
    `§3.1「同一含义序号同一样式」：.file-row .seq 与 .cell .badge 底色应一致，` +
      `实际 ${bgOf(seq) || '未声明'} vs ${bgOf(badge) || '未声明'}`
  );
  assert.equal(
    colorOf(seq),
    colorOf(badge),
    `§3.1「同一含义序号同一样式」：.file-row .seq 与 .cell .badge 字色应一致，` +
      `实际 ${colorOf(seq) || '未声明'} vs ${colorOf(badge) || '未声明'}`
  );
});

test('wave1_舞台与modal的重点词为fg', () => {
  for (const sel of ['.stage-hint b', '.modal-cap b']) {
    const body = bodyFor(sel);
    assert.ok(body.length > 0, `找不到 ${sel} 规则（§3.1 重点词去绿改 var(--fg)）`);
    assert.ok(!GREEN.test(body), `§3.1：${sel} 不再用绿；当前规则体：${body.trim()}`);
    assert.ok(
      FG.test(colorOf(body) || ''),
      `§3.1：${sel} 字色应为 var(--fg)，实际 color=${colorOf(body) || '未声明'}`
    );
  }
});

test('wave1_帮助区去绿改中性', () => {
  assert.deepEqual(
    greenHits(/\.about/),
    [],
    '§3.1：.about-body li::before、.about summary::before、.about-body .tip 一律去绿，' +
      '凡涉及 .about 的规则都不得出现绿'
  );
  const bullet = bodyFor('.about-body li::before') + ';' + bodyFor('.about summary::before');
  assert.ok(
    DIM.test(bullet),
    '§3.1：about 的 bullet 与 ▸ 前缀改用 var(--dim)，当前两条 ::before 规则里没引用 --dim/--sub'
  );
  const tip = bodyFor('.about-body .tip');
  assert.ok(tip.length > 0, '找不到 .about-body .tip 规则（§3.1 tip 去绿改中性）');
  assert.equal(
    bgOf(tip),
    'rgba(255,255,255,.04)',
    `§3.1：.about-body .tip 背景应为 rgba(255,255,255,.04)，实际=${bgOf(tip) || '未声明'}`
  );
  assert.ok(
    LINE.test(tip),
    '§3.1：.about-body .tip 边框应为 1px solid var(--line)，当前没引用 --line/--border'
  );
  assert.ok(
    DIM.test(colorOf(tip) || ''),
    `§3.1：.about-body .tip 字色应为 var(--sub)，实际 color=${colorOf(tip) || '未声明'}`
  );
});

test('wave1_busy与spin去绿', () => {
  assert.deepEqual(
    greenHits(/\.busy|\.spin/),
    [],
    '§3.1：.busy、.spin 改中性基调，凡涉及 .busy/.spin 的规则都不得出现绿'
  );
  const busy = bodyMatching(/\.busy(?![\w-])/);
  assert.ok(busy.length > 0, '找不到 .busy 规则（§3.1 busy 去绿）');
  assert.ok(DIM.test(busy), '§3.1：.busy 应为 var(--dim) 基调，当前没引用 --dim/--sub');
  const spin = bodyMatching(/\.spin(?![\w-])/);
  assert.ok(spin.length > 0, '找不到 .spin 规则（§3.1 spinner 去绿）');
  assert.ok(FG.test(spin), '§3.1：spinner 顶色应为 var(--fg)，当前没引用 --fg/--text');
});

test('wave1_格子hover边框为dim', () => {
  const hoverRules = rulesMatching(/\.cell(?![\w-])[^,{]*:hover/);
  assert.ok(hoverRules.length > 0, '找不到 .cell:hover 规则（§3.1 格子 hover 绿边改 dim）');
  const body = hoverRules.map((r) => r.body).join(';');
  assert.ok(!GREEN.test(body), `§3.1：.cell:hover 不再用绿边；当前规则体：${body.trim()}`);
  assert.ok(
    DIM.test(body),
    `§3.1：.cell:hover 的 border-color 应为 var(--dim)，当前规则体：${body.trim()}`
  );
});

test('wave1_预览格hover保留亮度提升', () => {
  const body = bodyMatching(/\.preview-grid[^,{]*:hover/);
  assert.ok(body.length > 0, '找不到 .preview-grid canvas:hover 规则（§3.1 亮度提升保留）');
  assert.ok(
    /brightness|filter|opacity/i.test(body),
    `§3.1：.preview-grid canvas:hover 的亮度提升保留；当前规则体：${body.trim()}`
  );
});

test('wave1_modal关闭键hover不用绿底', () => {
  const body = bodyFor('.modal-close:hover');
  assert.ok(body.length > 0, '找不到 .modal-close:hover 规则（§3.1 去绿底）');
  assert.ok(!GREEN.test(body), `§3.1：.modal-close:hover 不再用绿底；当前规则体：${body.trim()}`);
  assert.equal(
    bgOf(body),
    'rgba(255,255,255,.12)',
    `§3.1：.modal-close:hover 背景应为 rgba(255,255,255,.12)，实际=${bgOf(body) || '未声明'}`
  );
});

test('wave1_链接为fg加下划线', () => {
  const body = bodyFor('a');
  assert.ok(body.length > 0, '找不到 a 规则（§3.1 链接去绿）');
  assert.ok(!GREEN.test(body), `§3.1：a 不再用 color:var(--accent)；当前规则体：${body.trim()}`);
  assert.ok(
    FG.test(colorOf(body) || ''),
    `§3.1：a 字色应为 var(--fg)，实际 color=${colorOf(body) || '未声明'}`
  );
  assert.ok(
    /underline/i.test(prop(body, 'text-decoration') || ''),
    '§3.1：a 应带 text-decoration:underline（去绿后靠下划线承载「可点」）'
  );
});

test('wave1_accent只出现在保留白名单的选择器里', () => {
  const violations = RULES.filter((r) => {
    if (!GREEN.test(r.body)) return false;
    const members = looseSelectors(r.selector);
    if (members.every((s) => s === ':root')) return false; // token 声明本身
    return !members.every((s) => ACCENT_ALLOWED.some((re) => re.test(s)));
  }).map((r) => `${r.selector} { ${r.body.replace(/\s+/g, ' ').trim()} }`);
  assert.deepEqual(
    violations,
    [],
    '§3.1 只允许 .btn.primary / .dropzone:hover|.over / .grid9.over / .cell.drop-target / ' +
      'input[type=range] 的 accent-color / :focus-visible 用绿；下列规则仍在用绿：' +
      violations.join(' ｜ ')
  );
});

test('wave1_保留accent的选择器确实还在用绿', () => {
  const stillGreen = RULES.filter((r) => GREEN.test(r.body)).map((r) => r.selector);
  for (const [name, re] of [
    ['.btn.primary', /\.primary(?![\w-])/i],
    ['.dropzone:hover / .dropzone.over', /\.dropzone[^,{]*(?::hover|\.over)/i],
    ['.grid9.over', /\.grid9[^,{]*\.over/i],
    ['.cell.drop-target', /\.cell\.drop-target/i],
    ['input[type=range] 的 accent-color', /input\[\s*type\s*=\s*['"]?range['"]?\s*\]/i],
    [':focus-visible outline', /:focus-visible/i],
  ]) {
    assert.ok(
      stillGreen.some((sel) => re.test(sel)),
      `§3.1「保留 accent 的地方」：${name} 应仍使用 var(--accent)，当前没在任何用绿规则里找到它`
    );
  }
});

// ════════════════════════ §3.1 统一选中态 ════════════════════════

test('wave1_选中态反白被seg与cellpick共用', () => {
  for (const sel of ['.seg button.on', '.cellpick button.on']) {
    const body = bodyFor(sel);
    assert.ok(body.length > 0, `找不到 ${sel} 规则（§3.1 选中态统一反白）`);
    assert.ok(
      FG.test(bgOf(body) || ''),
      `§3.1 选中态统一：${sel} 背景应为 var(--fg)，实际 background=${bgOf(body) || '未声明'}`
    );
    assert.ok(
      /var\(\s*--bg\s*\)/i.test(colorOf(body) || ''),
      `§3.1 选中态统一：${sel} 字色应为 var(--bg)，实际 color=${colorOf(body) || '未声明'}`
    );
    assert.equal(
      norm(prop(body, 'font-weight')),
      '700',
      `§3.1 选中态统一：${sel} 应为 font-weight:700`
    );
    assert.ok(!GREEN.test(body), `§3.1：${sel} 用反白而非绿底；当前规则体：${body.trim()}`);
  }
});

// ════════════════════════ §3.9 新增类名 ════════════════════════

test('wave1_新增类都有样式规则', () => {
  const missing = NEW_CLASSES.filter((sel) => rulesFor(sel).length === 0);
  assert.deepEqual(
    missing,
    [],
    `§3.9 新增 CSS 类名清单里下列选择器还没有样式规则：${missing.join(' , ')}`
  );
});

test('wave1_步骤标题行为flex并带间距', () => {
  const body = bodyFor('.step-head');
  assert.ok(body.length > 0, '找不到 .step-head 规则（§3.9 步骤卡标题行容器）');
  assert.ok(
    /flex/i.test(prop(body, 'display') || ''),
    `§3.9：.step-head 应为 display:flex，实际=${prop(body, 'display') || '未声明'}`
  );
  assert.equal(
    norm(prop(body, 'align-items')),
    'center',
    '§3.9：.step-head 应为 align-items:center'
  );
  assert.equal(pxOf(prop(body, 'gap')), 8, `§3.9：.step-head 应为 gap:8px，实际=${prop(body, 'gap') || '未声明'}`);
  const mb = prop(body, 'margin-bottom') || prop(body, 'margin');
  assert.ok(
    mb && /12px/.test(mb),
    `§3.9：.step-head 应有 margin-bottom:12px，实际=${mb || '未声明'}`
  );
});

test('wave1_步骤标题为标题阶白粗字', () => {
  const body = bodyFor('.step-title');
  assert.ok(body.length > 0, '找不到 .step-title 规则（§3.9 标题文字）');
  assert.equal(
    norm(prop(body, 'font-size')),
    'var(--fs-title)',
    `§3.9：.step-title 字号应为 var(--fs-title)，实际=${prop(body, 'font-size') || '未声明'}`
  );
  assert.equal(norm(prop(body, 'font-weight')), '700', '§3.9：.step-title 应为 font-weight:700');
  assert.ok(
    FG.test(colorOf(body) || ''),
    `§3.9：.step-title 字色应为 var(--fg)，实际 color=${colorOf(body) || '未声明'}`
  );
  assert.ok(!GREEN.test(body), `§3.3：步骤序号无独立颜色，.step-title 不得用绿；规则体：${body.trim()}`);
});

test('wave1_可选pill为描边圆角辅注', () => {
  const body = bodyFor('.pill-opt');
  assert.ok(body.length > 0, '找不到 .pill-opt 规则（§3.9「可选」标记）');
  const br = pxOf(prop(body, 'border-radius'));
  assert.ok(
    br !== null && br >= 999,
    `§3.9：.pill-opt 应为 border-radius:999px，实际=${prop(body, 'border-radius') || '未声明'}`
  );
  assert.ok(
    LINE.test(body),
    '§3.9：.pill-opt 应为 border:1px solid var(--line)，当前没引用 --line/--border'
  );
  assert.ok(
    DIM.test(colorOf(body) || ''),
    `§3.9：.pill-opt 字色应为 var(--dim)，实际 color=${colorOf(body) || '未声明'}`
  );
  assert.equal(
    norm(prop(body, 'font-size')),
    'var(--fs-note)',
    `§3.2：.pill-opt 属辅注阶 var(--fs-note)，实际=${prop(body, 'font-size') || '未声明'}`
  );
  assert.ok(!GREEN.test(body), `§3.1：.pill-opt 为中性描边，不得用绿；规则体：${body.trim()}`);
});

test('wave1_错误行为danger色正文阶且默认隐藏', () => {
  const body = bodyFor('.err-row');
  assert.ok(body.length > 0, '找不到 .err-row 规则（§3.9 错误行）');
  assert.ok(
    RED.test(colorOf(body) || ''),
    `§3.9：.err-row 字色应为 var(--danger)，实际 color=${colorOf(body) || '未声明'}`
  );
  assert.equal(
    norm(prop(body, 'display')),
    'none',
    `§3.9：.err-row 默认 display:none，实际=${prop(body, 'display') || '未声明'}`
  );
  assert.equal(
    norm(prop(body, 'font-size')),
    'var(--fs-body)',
    `§3.2：错误行属正文阶 var(--fs-body)，实际=${prop(body, 'font-size') || '未声明'}`
  );
});

test('wave1_错误行show时显示', () => {
  const body = bodyFor('.err-row.show');
  assert.ok(body.length > 0, '找不到 .err-row.show 规则（§3.9：.show 时 display:block）');
  assert.equal(
    norm(prop(body, 'display')),
    'block',
    `§3.9：.err-row.show 应为 display:block，实际=${prop(body, 'display') || '未声明'}`
  );
});

/* 红色的允许出处：全部是「出错了」的表面。
   .err-row / #trackError = 轨迹解析失败提示；.cp-invalid = 取色器里输入的颜色值不合法。 */
const RED_ALLOWED = /\.err-row|#trackerror|\.cp-invalid/;

test('wave1_红色只出现在报错的地方', () => {
  const violations = RULES.filter((r) => {
    if (!RED.test(r.body)) return false;
    const members = looseSelectors(r.selector);
    if (members.every((s) => s === ':root')) return false; // token 声明本身
    return !members.every((s) => RED_ALLOWED.test(s));
  }).map((r) => `${r.selector} { ${r.body.replace(/\s+/g, ' ').trim()} }`);
  assert.deepEqual(
    violations,
    [],
    '§3.1：--danger / #f87171 只用于报错（轨迹解析失败、取色器输入非法）；下列规则也在用红：' +
      violations.join(' ｜ ')
  );
});

test('wave1_迷你选格器为三列grid', () => {
  const body = bodyFor('.cellpick');
  assert.ok(body.length > 0, '找不到 .cellpick 规则（§3.9 迷你 3×3 选格器容器）');
  assert.equal(
    norm(prop(body, 'display')),
    'grid',
    `§3.9：.cellpick 应为 display:grid，实际=${prop(body, 'display') || '未声明'}`
  );
  const cols = norm(prop(body, 'grid-template-columns'));
  const threeTracks = /^repeat\(3,/.test(cols) || (cols.match(/px/g) || []).length === 3;
  assert.ok(
    threeTracks,
    `§3.9：.cellpick 应为 grid-template-columns:repeat(3,24px)（3 列），实际=${cols || '未声明'}`
  );
  assert.equal(pxOf(prop(body, 'gap')), 3, `§3.6：迷你选择器格间距 3px，实际 gap=${prop(body, 'gap') || '未声明'}`);
});

test('wave1_迷你选格器单格为24px方形辅注阶', () => {
  const body = bodyFor('.cellpick button');
  assert.ok(body.length > 0, '找不到 .cellpick button 规则（§3.9 单格）');
  assert.equal(
    norm(prop(body, 'font-size')),
    'var(--fs-note)',
    `§3.9：.cellpick button 字号应为 var(--fs-note)，实际=${prop(body, 'font-size') || '未声明'}`
  );
  assert.ok(
    /(height\s*:\s*24px|aspect-ratio\s*:\s*1)/i.test(body),
    `§3.9：.cellpick button 应为 24px 方形（height:24px 或 aspect-ratio:1）；规则体：${body.trim()}`
  );
  const pickBg = bgOf(body);
  assert.ok(pickBg, '§3.9：.cellpick button 应声明底色（与 .cell 同底色）');
  const cellBg = bgOf(bodyFor('.cell'));
  if (cellBg) {
    assert.equal(
      pickBg,
      cellBg,
      `§3.9：.cellpick button 与 .cell 同底色，实际 ${pickBg} vs .cell 的 ${cellBg}`
    );
  }
});

test('wave1_迷你选格器禁用时置灰', () => {
  const body = bodyFor('.cellpick.off');
  assert.ok(body.length > 0, '找不到 .cellpick.off 规则（§3.9 未勾选开关时整组禁用置灰）');
  const op = Number(norm(prop(body, 'opacity')));
  assert.ok(
    Number.isFinite(op) && op > 0 && op < 1,
    `§3.9：.cellpick.off 应置灰（opacity:.4），实际 opacity=${prop(body, 'opacity') || '未声明'}`
  );
  assert.equal(
    norm(prop(body, 'pointer-events')),
    'none',
    `§3.9：.cellpick.off 应为 pointer-events:none，实际=${prop(body, 'pointer-events') || '未声明'}`
  );
});

test('wave1_九宫格辅注与导出辅注为辅注阶', () => {
  const gridNote = bodyFor('.grid-note');
  assert.ok(gridNote.length > 0, '找不到 .grid-note 规则（§3.9 九宫格下方辅注行）');
  assert.equal(
    norm(prop(gridNote, 'font-size')),
    'var(--fs-note)',
    `§3.2：.grid-note 属辅注阶 var(--fs-note)，实际=${prop(gridNote, 'font-size') || '未声明'}`
  );
  assert.ok(
    DIM.test(colorOf(gridNote) || ''),
    `§3.2：.grid-note 字色应为 var(--dim)，实际 color=${colorOf(gridNote) || '未声明'}`
  );
  const segNote = bodyFor('.seg-note');
  assert.ok(segNote.length > 0, '找不到 .seg-note 规则（§3.9 导出条 seg 下方辅注行）');
  assert.equal(
    norm(prop(segNote, 'font-size')),
    'var(--fs-note)',
    `§3.2：.seg-note 属辅注阶 var(--fs-note)，实际=${prop(segNote, 'font-size') || '未声明'}`
  );
  assert.equal(
    norm(prop(segNote, 'text-align')),
    'center',
    `§3.9：.seg-note 应居中，实际 text-align=${prop(segNote, 'text-align') || '未声明'}`
  );
});

// ════════════════════════ §3.4 间距 ════════════════════════

test('wave1_加文字卡子组间距大于组内行距', () => {
  // §3.6「子组间 16px 间距分隔，无标题无边框（间距即分组）」+ §3.4「组内 < 组间，≥1.5 倍」。
  // 分组是这次重构里「加文字」卡唯一的结构手段，组间距等于组内行距就等于没分组。
  const outer = bodyFor('.text-fields');
  assert.ok(outer.length > 0, '找不到 .text-fields 规则（§3.6 加文字卡子组容器）');
  const outerGap = pxOf(prop(outer, 'gap') || prop(outer, 'row-gap'));
  assert.equal(
    outerGap,
    24,
    `子组之间应为 --sp-group（24px），实际 gap=${prop(outer, 'gap') || '未声明'}`
  );

  const inner = bodyFor('.field-group');
  assert.ok(
    inner.length > 0,
    '§3.6：子组要有自己的容器（.field-group）承载组内行距，否则组间与组内共用同一个 gap'
  );
  const innerGap = pxOf(prop(inner, 'gap') || prop(inner, 'row-gap'));
  assert.equal(
    innerGap,
    12,
    `子组内行距应为 --sp-field（12px），实际 gap=${prop(inner, 'gap') || '未声明'}`
  );
  assert.ok(
    outerGap / innerGap >= 1.5,
    `§3.4：组间距至少是组内间距的 1.5 倍，实际 ${outerGap}px / ${innerGap}px = ${(
      outerGap / innerGap
    ).toFixed(2)} 倍`
  );
});

test('wave1_错误行长文件名不溢出卡片', () => {
  // 错误行内容是用户的文件名，可能是一长串不含空格的字符。
  const body = bodyFor('.err-row');
  assert.ok(body.length > 0, '找不到 .err-row 规则');
  const wrap = norm(prop(body, 'overflow-wrap') || prop(body, 'word-break') || '');
  assert.ok(
    /anywhere|break-word|break-all/.test(wrap),
    `§3.9：.err-row 要能断开超长文件名（overflow-wrap:anywhere），实际=${wrap || '未声明'}`
  );
});

test('wave1_忙碌提示在禁用按钮内保持可读', () => {
  // 未满 9 格时 #downloadBtn 是 disabled + opacity:.4，而点预览格生成大图的提示就挂在这颗按钮里。
  // opacity 会连带压暗提示文字，对比度掉到 WCAG AA 以下。
  const disabled = bodyFor('.btn:disabled');
  assert.ok(disabled.length > 0, '找不到 .btn:disabled 规则（§3.5 未满 9 格的中性禁用态）');
  const op = Number(norm(prop(disabled, 'opacity')));
  if (!Number.isFinite(op) || op >= 1) return; // 没用 opacity 压暗，本条不适用
  const rescued = RULES.filter(
    (r) => /:disabled/.test(r.selector) && /\.busy/.test(r.selector)
  ).filter((r) => Number(norm(prop(r.body, 'opacity'))) === 1);
  assert.ok(
    rescued.length > 0,
    '§3.8：禁用按钮用 opacity 压暗时，按钮内的忙碌提示要恢复不透明' +
      '（如 .btn:disabled:has(.busy.show){opacity:1}），否则「正在生成大图…」几乎读不清'
  );
});

test('wave1_步骤卡之间间距18到20px', () => {
  const withGap = rulesFor('.controls').filter(
    (r) => prop(r.body, 'gap') || prop(r.body, 'row-gap')
  );
  assert.ok(
    withGap.length > 0,
    '§3.4：.controls 应声明步骤卡之间的 gap（18–20px），当前没找到 gap/row-gap'
  );
  const raw = prop(withGap[0].body, 'gap') || prop(withGap[0].body, 'row-gap');
  const g = pxOf(raw);
  assert.ok(
    g !== null && g >= 18 && g <= 20,
    `§3.4：步骤卡之间保持 18–20px，.controls 的 gap 实际=${raw}`
  );
});
