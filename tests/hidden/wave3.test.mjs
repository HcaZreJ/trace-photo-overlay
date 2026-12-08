// wave3 完整测试 —— index.html 的应用 <script> 块（JS 接线）
//
// 依据 git show bcaf51d:.claude/plans/ui-hierarchy-redesign.md：
//   §3.5 导出条状态化、§3.6 加文字卡选格器、§3.8 反馈就近、§3.9 实现约定、第五节 Wave 3 清单，
//   文案逐字取自第四节文案总表（§4.2 / §4.3 / §4.6 / §4.7）。
//
// 做法：读 index.html，读 src/ 下全部模块源码（= 应用逻辑），
// 对这段源码做静态断言。断言统一写成 assert.ok(cond, '规格说明')，失败时只输出规格说明。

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

/** anchorRe 的每个命中点前后 win 字符窗口内是否出现 targetRe */
function near(src, anchorRe, targetRe, win = 300) {
  const a = new RegExp(anchorRe.source, anchorRe.flags.replace('g', '') + 'g');
  let m;
  while ((m = a.exec(src)) !== null) {
    const from = Math.max(0, m.index - win);
    const to = Math.min(src.length, m.index + m[0].length + win);
    if (targetRe.test(src.slice(from, to))) return true;
    if (m[0].length === 0) a.lastIndex++;
  }
  return false;
}

/** showBusy 调用：指定文案 + 挂载点字面量（optional=true 时允许省略挂载点走默认值） */
function busyCall(text, where, optional = false) {
  const w = `,\\s*(['"\`])${where}\\2`;
  return new RegExp(
    `showBusy\\(\\s*(['"\`])${esc(text)}\\1\\s*${optional ? `(?:${w}\\s*)?\\)` : w}`
  );
}

/** showBusy 调用：任意文案 + 指定挂载点字面量 */
function busyCallAnyText(where) {
  return new RegExp(`showBusy\\([\\s\\S]{0,160}?(['"\`])${where}\\1\\s*\\)`);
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
  busyHeic: '正在把 HEIC 转成 JPG…',       // §4.2 busy（HEIC）
  busyTrack: '正在读取轨迹文件…',            // §4.3 busy（解析）
  busyExport: '正在合成 9 张图片…',          // §4.6 busy（导出合成，按钮内）
  busyModal: '正在生成大图…',                // §4.6 busy（点开单格生成大图，按钮内）
  errHead: '这些文件没能读出轨迹：',          // §4.3 错误行前段
  errTail: '请确认它们是 GPX / KML / TCX / FIT / GeoJSON 轨迹文件。', // §4.3 错误行后段
  statusHead: '已上传',                      // §4.6 状态行（未满 9 格）
  statusTail: '/ 9 张照片',
  statusFull: '发朋友圈时按文件名 1 到 9 的顺序选图，发出来的九宫格就和预览一样', // §4.6 状态行（满 9 格）
  segCrop: '每张照片居中裁成正方形，点开大图也是正方形',           // §4.6 seg 辅注（裁成正方形）
  segKeep: '照片不裁切，点开大图是完整照片；九宫格小图仍是正方形', // §4.6 seg 辅注（保留完整照片）
  capKeep: '点开后看到的完整照片。导出的文件就是这个比例，没有裁切。', // §4.7 caption（保留完整照片）
  capCrop: '点开后和小图一样是正方形。导出的文件就是这个正方形。',   // §4.7 caption（裁成正方形）
};

// ---------------------------------------------------------------------------
// 前置守卫：脚本块能切出，且本文件用到的函数都能定位
// ---------------------------------------------------------------------------

test('wave3_取到应用脚本块与待校验函数', () => {
  assert.ok(JS.length > 1000, 'index.html 里应能切出最后一段带内容的应用 <script> 块');
  for (const name of [
    'showBusy', 'hideBusy', 'loadTrackFiles', 'updatePreview',
    'doDownload', 'openModal', 'setMode', 'init', 'compositeHighRes',
  ]) {
    assert.ok(fn(name), `应用脚本里应存在函数 ${name}（wave3 的接线点）`);
  }
});

// ---------------------------------------------------------------------------
// 规格 1 · §3.9 showBusy / hideBusy 带挂载点参数
// ---------------------------------------------------------------------------

test('wave3_showBusy_定义签名带文案与挂载点两个参数', () => {
  const show = fn('showBusy');
  assert.ok(show, '§3.9：应用脚本里应存在 showBusy 函数定义');
  assert.ok(
    show.params.length >= 2,
    `§3.9：showBusy 应改为 showBusy(text, where)，当前参数表为 (${show.params.join(', ')})`
  );
});

test('wave3_hideBusy_定义签名接挂载点参数', () => {
  const hide = fn('hideBusy');
  assert.ok(hide, '§3.9：应用脚本里应存在 hideBusy 函数定义');
  assert.ok(
    hide.params.length >= 1,
    `§3.9：hideBusy 应改为 hideBusy(where)，当前参数表为 (${hide.params.join(', ')})`
  );
});

test('wave3_showBusy_挂载点取值限定photo_track_export', () => {
  const calls = JS.match(/showBusy\([\s\S]{0,200}?\)/g) || [];
  assert.ok(calls.length >= 3, '§3.8：showBusy 应有三处调用（HEIC 转换 / 读取轨迹 / 导出合成）');
  const bad = calls.filter((c) => {
    const m = c.match(/,\s*(['"`])([a-zA-Z]+)\1\s*\)$/);
    return m && !['photo', 'track', 'export'].includes(m[2]);
  });
  assert.ok(
    bad.length === 0,
    `§3.9：showBusy 的挂载点参数只能取 'photo' / 'track' / 'export'，出现了 ${bad.length} 处别的取值`
  );
});

// ---------------------------------------------------------------------------
// 规格 2/3/4 · §3.8 + §4.2/§4.3/§4.6 三处 busy 调用点对号，文案逐字
// ---------------------------------------------------------------------------

const BUSY_ROWS = [
  {
    key: 'HEIC转换_photo挂载点',
    host: null, // 全脚本范围
    text: T.busyHeic,
    where: 'photo',
    viaCallback: true, // 解码层不碰 DOM：文案经 onProgress 交出，挂载点在注入处声明
    spec: '§4.2 / §3.9：HEIC 转换处的 busy 应挂在照片卡（photo），文案逐字为「正在把 HEIC 转成 JPG…」',
  },
  {
    key: 'loadTrackFiles_track挂载点',
    host: 'loadTrackFiles',
    text: T.busyTrack,
    where: 'track',
    optional: false,
    spec: '§4.3 / §3.9：loadTrackFiles 里的 busy 应挂在轨迹卡（track），文案逐字为「正在读取轨迹文件…」',
  },
  {
    key: 'doDownload_export挂载点',
    host: 'doDownload',
    text: T.busyExport,
    where: 'export',
    optional: false,
    spec: '§4.6 / §3.9：doDownload 里的 busy 应挂在导出按钮（export），文案逐字为「正在合成 9 张图片…」',
  },
];

for (const row of BUSY_ROWS) {
  test(`wave3_busy调用点_${row.key}`, () => {
    let scope = JS;
    if (row.host) {
      const f = fn(row.host);
      assert.ok(f, `§3.8：应用脚本里应存在函数 ${row.host}`);
      scope = f.body;
    }
    if (row.viaCallback) {
      assert.ok(
        progressCall(row.text).test(scope),
        `${row.spec}（提示语应经 onProgress 回调交出）`,
      );
      assert.ok(
        progressMount(row.where).test(JS),
        `${row.spec}（注入处应落到 showBusy(text, '${row.where}')）`,
      );
      return;
    }
    assert.ok(busyCall(row.text, row.where, row.optional).test(scope), row.spec);
  });
}

test('wave3_busy调用点_openModal用export挂载点', () => {
  const f = fn('openModal');
  assert.ok(f, '§3.8：应用脚本里应存在 openModal 函数');
  assert.ok(
    busyCallAnyText('export').test(f.body),
    "§3.9：openModal 生成大图时的 busy 应挂在导出按钮，调用形如 showBusy(…, 'export')"
  );
  assert.ok(
    busyCall(T.busyModal, 'export').test(f.body),
    `§4.6：点开单格生成大图的 busy 文案应逐字为「${T.busyModal}」` +
      '（点一张图却提示在合成 9 张，读者会以为点错了）'
  );
});

test('wave3_hideBusy_按挂载点关闭轨迹与导出busy', () => {
  assert.ok(
    /hideBusy\(\s*(['"`])track\1\s*\)/.test(JS),
    "§3.9：读取轨迹结束应调用 hideBusy('track') 关掉轨迹卡内的 busy"
  );
  assert.ok(
    /hideBusy\(\s*(['"`])export\1\s*\)/.test(JS),
    "§3.9：合成/大图结束应调用 hideBusy('export') 关掉导出按钮内的 busy"
  );
});

// ---------------------------------------------------------------------------
// 规格 5/6/7 · §3.8 + §4.3 轨迹解析失败改为卡内错误行
// ---------------------------------------------------------------------------

test('wave3_全脚本不再出现alert调用', () => {
  assert.ok(
    !JS.includes('alert('),
    '§3.8：轨迹解析失败改为写入 #trackError 错误行，应用脚本里不应再出现 alert('
  );
});

test('wave3_loadTrackFiles内不再出现alert调用', () => {
  const f = fn('loadTrackFiles');
  assert.ok(f, '§3.8：应用脚本里应存在 loadTrackFiles 函数');
  assert.ok(
    !f.body.includes('alert('),
    '§3.8：loadTrackFiles 里的 alert() 应替换为写入 #trackError 错误行'
  );
});

test('wave3_trackError_错误行两段文案逐字', () => {
  assert.ok(/trackError/.test(JS), '§3.9：应用脚本应引用新增节点 #trackError');
  assert.ok(
    JS.includes(T.errHead),
    `§4.3：错误行应含逐字前段「${T.errHead}」（后接文件名列表）`
  );
  assert.ok(
    JS.includes(T.errTail),
    `§4.3：错误行应含逐字后段「${T.errTail}」`
  );
});

test('wave3_trackError_错误行由loadTrackFiles写入并显示', () => {
  const f = fn('loadTrackFiles');
  assert.ok(f, '§3.8：应用脚本里应存在 loadTrackFiles 函数');
  assert.ok(
    f.body.includes(T.errHead),
    '§4.3：解析失败的错误文案应在 loadTrackFiles 内写入（替代原 alert）'
  );
  assert.ok(
    near(f.body, new RegExp(esc(T.errHead)), /classList\.add\(\s*(['"`])show\1|classList\.toggle\(\s*(['"`])show\2|display\s*=\s*(['"`])(?:block|)\3/, 400),
    "§3.9 / §3.1：写入错误文案后应显示错误行（.err-row 默认隐藏，需加 show 类）"
  );
});

test('wave3_trackError_下一次导入开始时先清空隐藏', () => {
  const f = fn('loadTrackFiles');
  assert.ok(f, '§3.8：应用脚本里应存在 loadTrackFiles 函数');
  const first = f.body.search(/trackError/i);
  assert.ok(first >= 0, '§3.8：loadTrackFiles 里应操作 #trackError');
  const errWrite = f.body.indexOf(T.errHead);
  const firstLoop = f.body.search(/\bfor\s*(?:await\s*)?\(/);
  const bounds = [errWrite, firstLoop].filter((i) => i >= 0);
  assert.ok(bounds.length > 0, '§3.8：loadTrackFiles 里应能定位到解析循环或错误文案写入点');
  const boundary = Math.min(...bounds);
  assert.ok(
    first < boundary,
    '§3.8：下一次导入开始时应先清空隐藏 #trackError —— 清空动作要出现在解析循环/错误文案写入之前'
  );
});

// ---------------------------------------------------------------------------
// 规格 8/9 · §3.5 + §4.6 导出条状态行与主按钮状态化
// ---------------------------------------------------------------------------

test('wave3_exportStatus_未满9格文案为已上传n张', () => {
  const f = fn('updatePreview');
  assert.ok(f, '§3.5：应用脚本里应存在 updatePreview 函数');
  assert.ok(/exportstatus/i.test(f.body), '§3.9：updatePreview 应写入状态行节点 #exportStatus');
  assert.ok(
    f.body.includes(T.statusHead),
    `§4.6：未满 9 格状态行应为「已上传 n / 9 张照片」，缺前段「${T.statusHead}」`
  );
  assert.ok(
    f.body.includes(T.statusTail),
    `§4.6：未满 9 格状态行应为「已上传 n / 9 张照片」，缺后段「${T.statusTail}」`
  );
});

test('wave3_exportStatus_满9格文案为发圈提示整句', () => {
  const f = fn('updatePreview');
  assert.ok(f, '§3.5：应用脚本里应存在 updatePreview 函数');
  assert.ok(
    f.body.includes(T.statusFull),
    `§4.6：满 9 格状态行应逐字为「${T.statusFull}」`
  );
});

test('wave3_exportStatus_文案由已填格数驱动', () => {
  const f = fn('updatePreview');
  assert.ok(f, '§3.5：应用脚本里应存在 updatePreview 函数');
  const filledDriven = /filled|count|len|length/i.test(f.body);
  assert.ok(
    filledDriven,
    '§3.5：状态行文案应由已填格子数（filled 计数）驱动，updatePreview 里应能看到计数变量'
  );
});

test('wave3_downloadBtn_按是否满9格加去primary类', () => {
  const f = fn('updatePreview');
  assert.ok(f, '§3.5：应用脚本里应存在 updatePreview 函数');
  const toggled =
    /classList\.toggle\(\s*(['"`])primary\1/.test(f.body) ||
    (/classList\.add\(\s*(['"`])primary\1/.test(f.body) &&
      /classList\.remove\(\s*(['"`])primary\1/.test(f.body));
  assert.ok(
    toggled,
    '§3.5：满 9 格给 #downloadBtn 加 primary、未满时移除 —— updatePreview 里应有 classList.toggle(\'primary\', …) 或 add/remove 两支'
  );
  assert.ok(
    near(f.body, /classList\.(?:toggle|add|remove)\(\s*(['"`])primary\1/, /downloadBtn|allFilled|filled/i, 200),
    '§3.5：primary 类的开关应作用在 #downloadBtn 上并由满格判定驱动'
  );
});

// ---------------------------------------------------------------------------
// 规格 10 · §3.5 + §4.6 seg 辅注随 setMode 切换
// ---------------------------------------------------------------------------

test('wave3_setMode_写入segNote两句辅注', () => {
  const f = fn('setMode');
  assert.ok(f, '§3.5：应用脚本里应存在 setMode 函数');
  assert.ok(/segnote/i.test(f.body), '§3.9：setMode 应写入导出方式辅注节点 #segNote');
  assert.ok(
    f.body.includes(T.segCrop),
    `§4.6：选「裁成正方形」时的 seg 辅注应逐字为「${T.segCrop}」`
  );
  assert.ok(
    f.body.includes(T.segKeep),
    `§4.6：选「保留完整照片」时的 seg 辅注应逐字为「${T.segKeep}」`
  );
});

// ---------------------------------------------------------------------------
// 规格 11 · §4.7 modal caption 两句
// ---------------------------------------------------------------------------

test('wave3_openModal_caption两句逐字', () => {
  const f = fn('openModal');
  assert.ok(f, '§4.7：应用脚本里应存在 openModal 函数');
  assert.ok(/modalcap/i.test(f.body), '§4.7：openModal 应写入 #modalCap');
  assert.ok(
    f.body.includes(T.capKeep),
    `§4.7：保留完整照片模式的 caption 应逐字为「${T.capKeep}」`
  );
  assert.ok(
    f.body.includes(T.capCrop),
    `§4.7：裁成正方形模式的 caption 应逐字为「${T.capCrop}」`
  );
});

test('wave3_openModal_caption不再含b标签与旧措辞', () => {
  const f = fn('openModal');
  assert.ok(f, '§4.7：应用脚本里应存在 openModal 函数');
  assert.ok(!f.body.includes('<b>'), '§4.7：新 caption 是两句完整句子，不再用 <b> 包裹词组');
  assert.ok(!f.body.includes('保持原比例'), '§4.7：caption 不再出现「保持原比例」这一措辞');
  assert.ok(!f.body.includes('裁切 1:1'), '§4.7：caption 不再出现「裁切 1:1」这一措辞');
  assert.ok(!JS.includes('保持原比例'), '§4.6 / §4.7：应用脚本里不应再出现「保持原比例」');
});

// ---------------------------------------------------------------------------
// 规格 12 · §3.6 迷你 3×3 选格器 #cellPick
// ---------------------------------------------------------------------------

test('wave3_cellPick_由init接线并生成9个格子', () => {
  const f = fn('init');
  assert.ok(f, '§3.6：应用脚本里应存在 init 函数');
  assert.ok(/cellpick/i.test(f.body), '§3.9：init() 应接线迷你选格器 #cellPick（生成格子或调用生成函数）');
  assert.ok(/cellPick/.test(JS), '§3.9：应用脚本应引用新增节点 #cellPick');
  assert.ok(
    near(JS, /cellPick/, /<\s*=?\s*9|length\s*:\s*9|<=\s*9/, 600),
    '§3.6：选格器应生成 9 个格子（生成处应出现 9 的循环上界）'
  );
});

test('wave3_cellPick_每格带aria_label第N格', () => {
  assert.ok(
    near(JS, /cellPick/i, /aria-label/, 800),
    '§3.6：迷你选格器的每个格子应设置 aria-label'
  );
  assert.ok(
    /aria-label[\s\S]{0,160}第[\s\S]{0,60}格/.test(JS),
    '§4.4 / §3.6：格子的 aria-label 应为「第 N 格」'
  );
});

test('wave3_cellPick_点击写入textOverlay_cell并触发同步', () => {
  const re = /textOverlay\.cell\s*=/g;
  let m;
  let found = false;
  let synced = false;
  while ((m = re.exec(JS)) !== null) {
    found = true;
    if (/\b[A-Za-z_$][\w$]*\s*\(\s*\)/.test(JS.slice(m.index, m.index + 280))) synced = true;
  }
  assert.ok(found, '§3.6：点击格子应写入 textOverlay.cell');
  assert.ok(
    synced,
    '§3.6：写入 textOverlay.cell 后应触发与原 select change 相同的同步逻辑（预览刷新 / 选中态同步）'
  );
});

test('wave3_cellPick_选中格切换on类', () => {
  const onClass = /classList\.(?:toggle|add|remove)\(\s*(['"`])on\1/;
  assert.ok(
    near(JS, /cellPick/i, onClass, 800) || near(JS, /textOverlay\.cell/, onClass, 400),
    '§3.6 / §3.1：当前选中格应通过 on 类拿到选中态反白样式（.cellpick button.on）'
  );
});

test('wave3_textEnable_未勾选时给cellpick加off类', () => {
  const offClass = /classList\.(?:toggle|add|remove)\(\s*(['"`])off\1/;
  assert.ok(
    offClass.test(JS),
    '§3.6：#textEnable 未勾选时整组选格器禁用置灰，脚本里应有 off 类的开关'
  );
  assert.ok(
    near(JS, /cellPick/i, offClass, 400),
    '§3.6：off 类应作用在 .cellpick 容器上（开关状态切换时禁用置灰）'
  );
});

test('wave3_cellPick_选中格对读屏用户可辨', () => {
  // 原 #textCell 是 <select>，读屏会朗读当前值。换成 9 个 button 后，
  // 选中态只剩视觉反白，必须补 aria-pressed 才不算可访问性回归。
  assert.ok(
    /aria-pressed/.test(JS),
    '§3.6：迷你选格器的格子应设 aria-pressed，读屏用户才能知道当前选中哪一格'
  );
  assert.ok(
    near(JS, /aria-pressed/, /textOverlay\.cell|cellPick/i, 400),
    '§3.6：aria-pressed 应随 textOverlay.cell 同步，而不是写死'
  );
  assert.ok(
    /role\s*=\s*(['"`])group\1|setAttribute\(\s*(['"`])role\2\s*,\s*(['"`])group\3/.test(JS) ||
      /role\s*=\s*["']group["']/.test(HTML),
    '§3.6：9 个格子应包在一个 role="group" 里，读屏才知道它们是一组选项'
  );
});

test('wave3_清除轨迹时错误行一并消失', () => {
  // 导入坏文件 → 红字出现 → 点「清除轨迹」，卡片收起但红字若留着，
  // 就指向了一个已经不存在的导入动作。
  const f = fn('clearTrack');
  assert.ok(f, '应用脚本里应存在 clearTrack 函数');
  assert.ok(
    /trackError/i.test(f.body),
    '§3.8：clearTrack 应一并清空隐藏 #trackError，否则错误提示会残留在一张空卡上'
  );
});

test('wave3_单个文件解析抛错不中断整批导入', () => {
  // parseTrackFile 的 FIT 与文本读取分支都会抛（截断的 FIT 让 parseFIT 越界读取）。
  // 循环里不接住，已 push 的文件会留在 trackFiles 而 recomputeTrack 不执行 —— 脏状态且无提示。
  const f = fn('loadTrackFiles');
  assert.ok(f, '应用脚本里应存在 loadTrackFiles 函数');
  const loopAt = f.body.search(/\bfor\s*(?:await\s*)?\(/);
  assert.ok(loopAt >= 0, '§3.8：loadTrackFiles 里应有解析循环');
  const loopBody = f.body.slice(loopAt);
  assert.ok(
    /catch\s*\(/.test(loopBody),
    '§3.8：解析循环内要接住单个文件的异常并把它计入失败列表，' +
      '否则一个坏文件会让整批导入静默中断（PATTERNS.md 的静默降级范式）'
  );
});

test('wave3_导出进行中不能重复触发', () => {
  // 合成 9 张期间点预览格会触发 openModal，它先完成时 hideBusy('export') 把按钮
  // 恢复成可点外观，用户再点一次就并发跑第二遍导出、下载两个 ZIP。
  const f = fn('doDownload');
  assert.ok(f, '应用脚本里应存在 doDownload 函数');
  const guarded =
    /\bif\s*\([^)]*exporting/i.test(f.body) ||
    /\bexporting\s*=\s*true/i.test(f.body) ||
    /disabled\s*=\s*true/.test(f.body);
  assert.ok(
    guarded,
    '§3.5：doDownload 要有进行中守卫（in-flight 标志或把按钮置 disabled），防止并发导出'
  );
});

test('wave3_清除按钮只在有东西可清时出现', () => {
  // 两颗 ghost 按钮同装同位，行为也该一致：有内容才出现。
  // #trackClear 原先在 .track-body 内受 display:none 控制，移进标题行后变成常驻。
  assert.ok(
    near(JS, /trackClear/, /hidden|classList/, 200),
    '§3.3：#trackClear 应随轨迹有无切换显示，否则首屏就有一颗点了没反应的「清除轨迹」'
  );
  assert.ok(
    near(JS, /clearBtn/, /hidden|classList/, 200),
    '§3.3：#clearBtn 应随照片有无切换显示（与「清除轨迹」同装同行为）'
  );
});

// ---------------------------------------------------------------------------
// 规格 14/15 · §3.9 原 #textCell 痕迹清除，其余事件绑定保留
// ---------------------------------------------------------------------------

test('wave3_textCell_痕迹全部清除', () => {
  assert.ok(
    !JS.includes('textCell'),
    '§3.9：#textCell 由 #cellPick 取代，应用脚本里不应再出现 textCell（含 option 填充循环与事件绑定条目）'
  );
});

test('wave3_事件绑定id数组_移除textCell保留其余文字控件', () => {
  const arrays = JS.match(/\[[^[\]]*\]/g) || [];
  const idArrays = arrays.filter((a) =>
    /(['"])(?:textEnable|textTitle|textDate|textFont|textAlign)\1/.test(a)
  );
  assert.ok(
    idArrays.length > 0,
    '§3.9：应能找到绑定文字控件事件的 id 数组（含 textEnable / textTitle 等）'
  );
  const joined = idArrays.join('\n');
  for (const id of ['textEnable', 'textTitle', 'textDate', 'textFont', 'textAlign']) {
    assert.ok(
      new RegExp(`(['"])${id}\\1`).test(joined),
      `§3.9：事件绑定 id 数组里应保留 ${id}`
    );
  }
  assert.ok(
    !/(['"])textCell\1/.test(joined),
    '§3.9：事件绑定 id 数组里的 textCell 条目应移除'
  );
});

// ---------------------------------------------------------------------------
// 规格 16 · 回归保护：导出逻辑不被改动
// ---------------------------------------------------------------------------

test('wave3_回归_cropMode仍是crop与keep两值且由setMode写入', () => {
  assert.ok(/cropMode/.test(JS), '回归：cropMode 状态变量应保留');
  assert.ok(
    /(['"`])crop\1/.test(JS) && /(['"`])keep\1/.test(JS),
    "回归：cropMode 仍取 'crop' / 'keep' 两值"
  );
  const f = fn('setMode');
  assert.ok(f, '回归：应用脚本里应存在 setMode 函数');
  assert.ok(/cropMode\s*=/.test(f.body), '回归：setMode 应仍写入 cropMode');
});

test('wave3_回归_compositeHighRes的keep分支按原图尺寸导出', () => {
  const f = fn('compositeHighRes');
  assert.ok(f, '回归：应用脚本里应存在 compositeHighRes 函数');
  assert.ok(
    /c\.width\s*=\s*iw/.test(f.body),
    '回归：keep 分支应仍按原图宽度导出（c.width = iw），不得改成加黑边'
  );
  assert.ok(
    /c\.height\s*=\s*ih/.test(f.body),
    '回归：keep 分支应仍按原图高度导出（c.height = ih），不得改成加黑边'
  );
  assert.ok(
    near(f.body, /c\.width\s*=\s*iw/, /keep/, 500),
    '回归：c.width = iw / c.height = ih 应仍位于 keep 分支内'
  );
});
