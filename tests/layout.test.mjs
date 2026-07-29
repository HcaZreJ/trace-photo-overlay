// 布局几何断言：用 headless Chrome 真实渲染 index.html，量每个控件的 bounding box。
//
// tests/visible 与 tests/hidden 把 index.html 当文本读，换行与溢出在文本层面完全不可见。
// 这一份是唯一能守住「换行由 CSS 声明承载、不由剩余宽度决定」的验收工具。
//
// 找不到 Chrome 时整组跳过——仓库没有 CI，测试只在本地跑。
//
// 探针页写在仓库根目录并经本地静态服务器交给 Chrome：相对路径的外链资源解析得到，
// ES module 的 import 也拿得到正确的 Content-Type。
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { join, dirname, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = join(ROOT, 'index.html');

/* 浏览器按 Content-Type 决定要不要执行 module：.mjs 必须是 text/javascript。 */
const MIME = {
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.html': 'text/html',
};

/* 只服务仓库根目录的静态服务器，端口交给系统分配。 */
function startServer() {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      } catch {
        res.writeHead(400).end();
        return;
      }
      const target = join(ROOT, pathname);
      if (target !== ROOT && !target.startsWith(ROOT + sep)) {
        res.writeHead(403).end();
        return;
      }
      let body;
      try {
        body = readFileSync(target);
      } catch {
        res.writeHead(404).end();
        return;
      }
      const type = MIME[extname(target).toLowerCase()];
      res.writeHead(200, type ? { 'Content-Type': type } : {});
      res.end(body);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function stopServer(server) {
  return new Promise(resolve => {
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
}

const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];
const CHROME = CHROME_CANDIDATES.find(p => existsSync(p));

/* 声明为单行的容器。这些选择器的子元素必须全部落在同一条视觉行上；
   落到第二行 = 发生了宽度溢出换行 = 布局回归。
   .cellpick（3×3 选格器）与 .grid9（九宫格）本就多行，不在此列。 */
const SINGLE_ROW = [
  '.field-row', '.duo', '.duo > span', '.metric-row',
  '.file-row', '.step-head', '.seg', '.color-ctl', '.swatches',
];

const PROBE = `
<script type="module">
(function(){
  // 强制展开所有条件显示的区块，让每一行都参与布局
  var tb = document.getElementById('trackBody'); if (tb) tb.classList.add('show');
  var te = document.getElementById('textEnable');
  if (te) { te.checked = true; te.dispatchEvent(new Event('change', {bubbles:true})); }
  var tf = document.getElementById('textFields'); if (tf) tf.classList.add('show');
  var cp = document.getElementById('cellPick'); if (cp) cp.classList.remove('off');
  // 造一条文件行，让轨迹卡的文件列表参与布局；文件名取一个偏长的真实值
  var fl = document.getElementById('fileList');
  if (fl && !fl.children.length) {
    fl.innerHTML = '<div class="file-row"><span class="seq">1</span>' +
      '<span class="fname">2026-06-24-环青海湖-第二天.fit</span>' +
      '<span class="fmeta">FIT\\u00b78995</span>' +
      '<button data-act="up">\\u2191</button><button data-act="down">\\u2193</button>' +
      '<button data-act="del">\\u00d7</button></div>';
  }

  function desc(el){
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
      (el.className && typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\\s+/).join('.') : '');
  }

  var SINGLE_ROW = __SINGLE_ROW__;
  var rows = [];
  var hits = {};
  SINGLE_ROW.forEach(function(sel){
    var found = document.querySelectorAll(sel);
    hits[sel] = found.length;
    found.forEach(function(el){
      var box = el.getBoundingClientRect();
      if (!box.width && !box.height) return;
      var kids = [];
      Array.prototype.forEach.call(el.children, function(c){
        var r = c.getBoundingClientRect();
        if (!r.width && !r.height) return;
        kids.push({ d: desc(c), top: Math.round(r.top), bottom: Math.round(r.bottom),
                    w: Math.round(r.width), txt: (c.textContent||'').trim().replace(/\\s+/g,' ').slice(0,16) });
      });
      if (kids.length < 2) return;
      // 同一视觉行 = 垂直区间有重叠。不同高度的控件垂直居中时 top 不同，但仍在同一行。
      kids.sort(function(a,b){ return a.top - b.top; });
      var bands = [];
      kids.forEach(function(k){
        var b = bands.find(function(x){ return k.top < x.bottom && k.bottom > x.top; });
        if (b) { b.kids.push(k); b.top = Math.min(b.top, k.top); b.bottom = Math.max(b.bottom, k.bottom); }
        else { bands.push({ top: k.top, bottom: k.bottom, kids: [k] }); }
      });
      rows.push({ sel: sel, el: desc(el), boxW: Math.round(box.width), bandCount: bands.length,
                  bands: bands.map(function(b){ return b.kids.map(function(k){ return k.d + '[' + k.w + 'px]' + (k.txt ? ' ' + k.txt : ''); }); }) });
    });
  });

  // 溢出：右栏内任何元素的右边界都不得越过其父容器的内容右边界。
  // grid 容器不换行，装不下时直接溢出——比换行更隐蔽，必须单独查。
  var over = [];
  var panel = document.querySelector('.controls');
  if (panel) {
    panel.querySelectorAll('*').forEach(function(c){
      var p = c.parentElement; if (!p) return;
      var ps = getComputedStyle(p);
      if (ps.overflowX !== 'visible') return;      // 自己声明了滚动/裁切的容器不算
      if (getComputedStyle(c).position === 'absolute') return;
      var cr = c.getBoundingClientRect(), pr = p.getBoundingClientRect();
      if (!cr.width) return;
      var edge = pr.right - parseFloat(ps.paddingRight) - parseFloat(ps.borderRightWidth);
      var spill = cr.right - edge;
      if (spill > 1) over.push({ child: desc(c), parent: desc(p), spill: Math.round(spill) });
    });
  }

  var json = JSON.stringify({ viewport: window.innerWidth, rows: rows, over: over, hits: hits });
  document.documentElement.innerHTML = '<head></head><body><pre id="__geom"></pre></body>';
  document.getElementById('__geom').textContent = json;
})();
</script>
`;

async function measure(width) {
  const html = readFileSync(INDEX, 'utf8').replace(
    '</body>',
    PROBE.replace('__SINGLE_ROW__', JSON.stringify(SINGLE_ROW)) + '</body>',
  );
  const probeName = `__layout-probe-${width}-${process.pid}.html`;
  const probeFile = join(ROOT, probeName);
  writeFileSync(probeFile, html);
  let server;
  try {
    server = await startServer();
    const { port } = server.address();
    const { stdout: dom } = await execFileAsync(CHROME, [
      '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
      `--window-size=${width},3200`, '--virtual-time-budget=4000',
      '--dump-dom', `http://127.0.0.1:${port}/${probeName}`,
    ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const m = dom.match(/<pre id="__geom">([\s\S]*?)<\/pre>/);
    assert.ok(m, '几何探针没有产出结果，检查 Chrome 是否正常渲染了 index.html');
    return JSON.parse(m[1]
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&'));
  } finally {
    if (server) await stopServer(server);
    rmSync(probeFile, { force: true });
  }
}

const shots = {};
before(async () => {
  if (!CHROME) return;
  for (const w of [1440, 760]) shots[w] = await measure(w);
});

for (const width of [1440, 760]) {
  test(`layout_${width}_声明为单行的容器全部只占一行`, { skip: CHROME ? false : '本机找不到 Chrome/Chromium/Edge' }, () => {
    const wrapped = shots[width].rows.filter(r => r.bandCount > 1);
    const report = wrapped.map(r =>
      `\n  ${r.el}（匹配 ${r.sel}，容器宽 ${r.boxW}px）折成了 ${r.bandCount} 行：` +
      r.bands.map((b, i) => `\n    第${i + 1}行  ${b.join('   ')}`).join(''),
    ).join('');
    assert.equal(
      wrapped.length, 0,
      `@${width}px 有 ${wrapped.length} 个单行容器发生换行。` +
      `换行必须由 CSS 显式声明并编码信息分组，不能是宽度不够的副产品：${report}`,
    );
  });

  test(`layout_${width}_右栏控件不溢出父容器`, { skip: CHROME ? false : '本机找不到 Chrome/Chromium/Edge' }, () => {
    const over = shots[width].over;
    const report = over.map(o => `\n  ${o.child} 越过 ${o.parent} 的右内边界 ${o.spill}px`).join('');
    assert.equal(
      over.length, 0,
      `@${width}px 有 ${over.length} 处溢出。grid 容器装不下时不换行而是直接溢出：${report}`,
    );
  });
}

test('layout_单行容器清单里的选择器都还匹配得到元素', { skip: CHROME ? false : '本机找不到 Chrome/Chromium/Edge' }, () => {
  // 类名被改掉而清单没同步时，对应选择器会静默匹配不到任何东西，检查随之失效
  const hits = shots[1440].hits;
  const dead = SINGLE_ROW.filter(s => !hits[s]);
  assert.deepEqual(
    dead, [],
    `这些选择器在页面上一个元素都没匹配到，多半是类名改了却没同步本清单：${dead.join('、')}`,
  );
});
