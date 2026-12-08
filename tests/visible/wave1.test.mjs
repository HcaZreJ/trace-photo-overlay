// Wave 1 · index.html 的 <style> 块 —— 代表性用例
// 规格来源：git show bcaf51d:.claude/plans/ui-hierarchy-redesign.md §3.1 / §3.2 / §3.9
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

function rulesFor(target) {
  const t = looseSelectors(target)[0];
  return RULES.filter((r) => looseSelectors(r.selector).includes(t));
}

function bodyFor(target) {
  return rulesFor(target)
    .map((r) => r.body)
    .join(';');
}

const GREEN = /var\(\s*--accent\s*\)|#4ade80|rgba\(\s*74\s*,\s*222\s*,\s*128/i;

// §3.1「保留 accent 的地方」
const ACCENT_ALLOWED = [
  /\.primary(?![\w-])/i, // .btn.primary（导出按钮）
  /\.dropzone[^,{]*(?::hover|\.over)/i,
  /\.grid9[^,{]*\.over/i,
  /\.cell\.drop-target/i,
  /input\[\s*type\s*=\s*['"]?range['"]?\s*\]/i,
  /:focus-visible/i,
];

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

// ───────────────────────── 用例 ─────────────────────────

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
    assert.equal(
      m[1].replace(/\s+/g, '').toLowerCase(),
      value,
      `:root 的 ${name} 应为 ${value}（§3.2 字阶表）`
    );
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

test('wave1_accent只出现在保留白名单的选择器里', () => {
  const violations = RULES.filter((r) => {
    if (!GREEN.test(r.body)) return false;
    const members = looseSelectors(r.selector);
    if (members.every((s) => s === ':root')) return false; // token 声明本身
    return !members.every((s) => ACCENT_ALLOWED.some((re) => re.test(s)));
  }).map((r) => r.selector);
  assert.deepEqual(
    violations,
    [],
    '§3.1 只允许 .btn.primary / .dropzone:hover|.over / .grid9.over / .cell.drop-target / ' +
      'input[type=range] 的 accent-color / :focus-visible 用绿；下列规则仍在用绿：' +
      violations.join(' ｜ ')
  );
});
