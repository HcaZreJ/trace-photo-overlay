// wave3 可见样例测试 —— index.html 的应用 <script> 块（JS 接线）
//
// 依据 git show bcaf51d:.claude/plans/ui-hierarchy-redesign.md：§3.5 导出条状态化、§3.6 选格器、
// §3.8 反馈就近、§3.9 实现约定，文案逐字取自第四节文案总表。
//
// 做法：读 index.html，读 src/ 下全部模块源码（= 应用逻辑），
// 对这段源码做静态断言。断言全部用 assert.ok(cond, '…')，失败时只打印规格说明。

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HTML = readFileSync(join(REPO_ROOT, 'index.html'), 'utf8');

/** src/ 下全部模块源码拼接 = 应用逻辑（拆成多模块后自动覆盖新增文件） */
const JS = (() => {
  const files = [];
  (function walk(dir) {
    const entries = readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(mjs|js)$/.test(e.name)) files.push(p);
    }
  })(join(REPO_ROOT, 'src'));
  // 取材自检：扫不到模块时立刻失败，避免断言在空字符串上静默全绿
  if (files.length === 0) throw new Error('src/ 下没扫到任何模块，取材范围有误');
  return files.map((f) => readFileSync(f, 'utf8')).join('\n');
})();

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 跳过字符串字面量（含模板串），返回结束引号之后的下标 */
function skipStr(src, i) {
  const q = src[i++];
  while (i < src.length) {
    if (src[i] === '\\') { i += 2; continue; }
    if (src[i] === q) return i + 1;
    i++;
  }
  return i;
}

/** 是注释就跳过并返回新下标，否则返回 -1 */
function skipComment(src, i) {
  if (src[i] === '/' && src[i + 1] === '/') {
    while (i < src.length && src[i] !== '\n') i++;
    return i;
  }
  if (src[i] === '/' && src[i + 1] === '*') {
    const j = src.indexOf('*/', i + 2);
    return j < 0 ? src.length : j + 2;
  }
  return -1;
}

/** 括号配对：i 指向开括号，返回配对闭括号下标（跳过字符串与注释） */
function matchPair(src, i, open, close) {
  let depth = 0;
  while (i < src.length) {
    const c = skipComment(src, i);
    if (c >= 0 && c !== i) { i = c; continue; }
    const ch = src[i];
    if (ch === '"' || ch === "'" || ch === '`') { i = skipStr(src, i); continue; }
    if (ch === open) depth++;
    else if (ch === close) { depth--; if (depth === 0) return i; }
    i++;
  }
  return -1;
}

/** 取函数的参数表与函数体文本；函数不存在返回 null */
function fn(name) {
  const decl = new RegExp(
    `(?:async\\s+)?function\\s+${name}\\s*\\(` +
    `|(?:const|let|var)\\s+${name}\\s*=\\s*(?:async\\s+)?(?:function\\s*)?\\(`
  );
  const m = decl.exec(JS);
  if (!m) return null;
  const open = JS.indexOf('(', m.index);
  if (open < 0) return null;
  const close = matchPair(JS, open, '(', ')');
  if (close < 0) return null;
  const brace = JS.indexOf('{', close);
  if (brace < 0) return null;
  const end = matchPair(JS, brace, '{', '}');
  return {
    params: JS.slice(open + 1, close).split(',').map((s) => s.trim()).filter(Boolean),
    body: JS.slice(brace + 1, end < 0 ? JS.length : end),
  };
}

/** showBusy 调用的匹配：文案 + 挂载点字面量（optional=true 时允许省略挂载点走默认值） */
function busyCall(text, where, optional = false) {
  const w = `,\\s*(['"\`])${where}\\2`;
  return new RegExp(
    `showBusy\\(\\s*(['"\`])${esc(text)}\\1\\s*${optional ? `(?:${w}\\s*)?\\)` : w}`
  );
}

/** 解码层经回调交出提示语：onProgress(<文案>)。下层不碰界面 DOM，挂载点在注入处声明。 */
function progressCall(text) {
  return new RegExp(`onProgress\\s*\\(\\s*(['"\`])${esc(text)}\\1`);
}

/** 回调注入处声明挂载点：onProgress: text => showBusy(text, <挂载点>) */
function progressMount(where) {
  return new RegExp(`onProgress\\s*:[^,}]*showBusy\\([^)]*(['"\`])${where}\\1`);
}

/** 文案总表逐字文案 */
const T = {
  busyHeic: '正在把 HEIC 转成 JPG…',       // §4.2
  busyTrack: '正在读取轨迹文件…',            // §4.3
  busyExport: '正在合成 9 张图片…',          // §4.6
  errHead: '这些文件没能读出轨迹：',          // §4.3
  errTail: '请确认它们是 GPX / KML / TCX / FIT / GeoJSON 轨迹文件。', // §4.3
  statusHead: '已上传',                      // §4.6 「已上传 n / 9 张照片」
  statusTail: '/ 9 张照片',
  statusFull: '发朋友圈时按文件名 1 到 9 的顺序选图，发出来的九宫格就和预览一样', // §4.6
};

test('wave3_showBusy_三处挂载点与文案', () => {
  // §3.9：showBusy(text, where) / hideBusy(where)；HEIC→photo、读轨迹→track、合成→export。
  const show = fn('showBusy');
  const hide = fn('hideBusy');
  assert.ok(show, '§3.9：脚本里应存在 showBusy 函数定义');
  assert.ok(hide, '§3.9：脚本里应存在 hideBusy 函数定义');
  assert.ok(
    show.params.length >= 2,
    `§3.9：showBusy 应改为 showBusy(text, where) 两个参数，当前参数表为 (${show.params.join(', ')})`
  );
  assert.ok(
    hide.params.length >= 1,
    `§3.9：hideBusy 应接挂载点参数 hideBusy(where)，当前参数表为 (${hide.params.join(', ')})`
  );

  // 解码层不碰界面 DOM：文案由它经 onProgress 交出，挂载点在注入处声明。
  // 「HEIC 转换的提示挂在照片卡」这条规格由下面两条合起来守。
  assert.ok(
    progressCall(T.busyHeic).test(JS),
    `§4.2 / §3.8：HEIC 转换处应以 onProgress('${T.busyHeic}') 把提示语交给调用方`
  );
  assert.ok(
    progressMount('photo').test(JS),
    `§3.8：照片链路注入的 onProgress 应落到 showBusy(text, 'photo')`
  );

  const track = fn('loadTrackFiles');
  assert.ok(track, '§3.8：脚本里应存在 loadTrackFiles 函数定义');
  assert.ok(
    busyCall(T.busyTrack, 'track').test(track.body),
    `§4.3 / §3.8：loadTrackFiles 里应调用 showBusy('${T.busyTrack}', 'track')`
  );

  const dl = fn('doDownload');
  assert.ok(dl, '§3.8：脚本里应存在 doDownload 函数定义');
  assert.ok(
    busyCall(T.busyExport, 'export').test(dl.body),
    `§4.6 / §3.8：doDownload 里应调用 showBusy('${T.busyExport}', 'export')`
  );
});

test('wave3_导出条状态行两种文案与主按钮绿色', () => {
  // §3.5 + §4.6：updatePreview 按 filled 计数写 #exportStatus 两种文案，满 9 格给按钮加 .primary。
  const up = fn('updatePreview');
  assert.ok(up, '§3.5：脚本里应存在 updatePreview 函数定义');
  assert.ok(/exportstatus/i.test(up.body), '§3.9：updatePreview 应写入状态行节点 #exportStatus');
  assert.ok(
    up.body.includes(T.statusHead) && up.body.includes(T.statusTail),
    `§4.6：未满 9 格的状态行文案应为「已上传 n / 9 张照片」（需含「${T.statusHead}」与「${T.statusTail}」）`
  );
  assert.ok(
    up.body.includes(T.statusFull),
    `§4.6：满 9 格的状态行文案应逐字为「${T.statusFull}」`
  );
  const toggles =
    /classList\.toggle\(\s*(['"`])primary\1/.test(up.body) ||
    (/classList\.add\(\s*(['"`])primary\1/.test(up.body) &&
      /classList\.remove\(\s*(['"`])primary\1/.test(up.body));
  assert.ok(
    toggles,
    '§3.5：updatePreview 应按 9 格是否全满给 #downloadBtn 加/去 primary 类（toggle 或 add/remove 两支）'
  );
});

test('wave3_轨迹解析失败写入卡内错误行而非alert', () => {
  // §3.8 + §4.3：删掉 alert()，失败改写 #trackError 红字行。
  assert.ok(
    !JS.includes('alert('),
    '§3.8：脚本里不应再出现 alert( —— 轨迹解析失败改为写入 #trackError 错误行'
  );
  assert.ok(/trackError/.test(JS), '§3.9：脚本应引用新增节点 #trackError');
  assert.ok(
    JS.includes(T.errHead),
    `§4.3：错误行文案应含逐字前段「${T.errHead}」`
  );
  assert.ok(
    JS.includes(T.errTail),
    `§4.3：错误行文案应含逐字后段「${T.errTail}」`
  );
});
