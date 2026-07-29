// 端到端 smoke：真实浏览器里走一遍轨迹导入，读回解析结果、指标读数与画布像素。
//
// tests/visible 与 tests/hidden 把源码当文本读，layout 只量几何——三者都测不到
// 「应用还跑不跑」。模块拆分期间这一份是唯一能守住行为不变的验收工具：
// 它同时覆盖 module 加载、src/ 下纯函数模块的 import、DOMParser 解析 GPX、指标计算、
// canvas 绘制、以及这些结果最终写回 DOM 的整条链路。
//
// 找不到 Chrome 时整组跳过——仓库没有 CI，测试只在本地跑。
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHROME, renderWithProbe } from './helpers/browser.mjs';

/* 驱动脚本用 module，才会排在 index.html 的 main.mjs 之后执行；
   classic script 会先于 module 跑，那时事件监听还没绑上。 */
const DRIVER = `
<script type="module">
(async () => {
  const out = { stage: 'start', err: null };
  const txt = id => { const e = document.getElementById(id); return e ? (e.textContent || '').trim() : null; };
  try {
    // 纯函数模块在浏览器里可 import 且算得对——拆分后这条最先断
    out.stage = 'import-core';
    const CORE_MODULES = [
      './src/core/metrics.mjs', './src/core/geo.mjs',
      './src/core/color.mjs', './src/core/zip.mjs',
    ];
    const core = {};
    for (const spec of CORE_MODULES) Object.assign(core, await import(spec));
    out.coreModules = CORE_MODULES;
    out.distance1Deg = core.trackDistanceKm([{ lng: 0, lat: 0 }, { lng: 0, lat: 1 }]);
    out.coreExports = ['trackDistanceKm', 'projectTrack', 'parseHex', 'buildStoreZip']
      .filter(k => typeof core[k] === 'function');

    // 把仓库里的示例轨迹喂给真实的文件输入，走完整导入链路
    out.stage = 'feed-gpx';
    const gpx = await (await fetch('./sample-ride.gpx')).text();
    out.gpxBytes = gpx.length;
    const input = document.getElementById('trackInput');
    if (!input) throw new Error('页面上找不到 #trackInput');
    const dt = new DataTransfer();
    dt.items.add(new File([gpx], 'sample-ride.gpx', { type: 'application/gpx+xml' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));

    // 导入是异步的，等读数出现
    out.stage = 'await-ui';
    for (let i = 0; i < 200; i++) {
      await new Promise(r => setTimeout(r, 25));
      if (/\\d/.test(txt('trackPts') || '')) break;
    }

    // 批量上传 9 张图，走 handleFile → images → renderGrid → updatePreview → drawCell 整条链路
    out.stage = 'feed-photos';
    const makeJpeg = (fill, size) => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const x = c.getContext('2d');
      x.fillStyle = fill; x.fillRect(0, 0, size, size);
      x.fillStyle = '#000'; x.fillRect(size / 4, size / 4, size / 2, size / 2);
      return new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
    };
    const fills = ['#f00', '#0f0', '#00f', '#ff0', '#0ff', '#f0f', '#888', '#fff', '#333'];
    const blobs = [];
    for (let i = 0; i < fills.length; i++) blobs.push(await makeJpeg(fills[i], 200));
    const pdt = new DataTransfer();
    for (let i = 0; i < blobs.length; i++) {
      pdt.items.add(new File([blobs[i]], 'p' + (i + 1) + '.jpg', { type: 'image/jpeg' }));
    }
    const batch = document.getElementById('batchInput');
    if (!batch) throw new Error('页面上找不到 #batchInput');
    batch.files = pdt.files;
    batch.dispatchEvent(new Event('change', { bubbles: true }));

    out.stage = 'await-photos';
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 25));
      if (document.querySelectorAll('.cell.filled').length === 9) break;
    }

    // 改轨迹颜色，确认渲染层拿到的是新颜色。用 #trackThumb 验：它只画轨迹线，不含照片，
    // 所以某个颜色的像素只可能来自轨迹本身。取紫色 #7f00ff——测试图里没有这个色。
    out.stage = 'change-color';
    const countPurple = cv => {
      if (!cv || !cv.getContext) return -1;
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 40 && d[i + 2] > 150 && d[i + 1] < 90 && d[i] > 60 && d[i] < 200) n++;
      }
      return n;
    };
    out.thumbPurpleBefore = countPurple(document.getElementById('trackThumb'));
    const tc = document.getElementById('trackColor');
    if (!tc) throw new Error('页面上找不到 #trackColor');
    tc.value = '#7f00ff';
    tc.dispatchEvent(new Event('input', { bubbles: true }));
    for (let i = 0; i < 200; i++) {
      await new Promise(r => setTimeout(r, 25));
      if (countPurple(document.getElementById('trackThumb')) > 0) break;
    }
    out.thumbPurpleAfter = countPurple(document.getElementById('trackThumb'));

    // HEIC Worker 的两个路径基准不同，搞错了不报错、只会静默退化成「HEIC 转不了」：
    // worker 脚本里的库路径相对 worker 自身解析，主线程注入那条相对页面解析。
    // 这里按 worker 自身的基准解析一次，确认真能取到库。
    // （Worker 的运行时行为在此测不了：主线程 setTimeout 走 --virtual-time-budget 的虚拟时钟，
    //   瞬间到期，而 Worker 在独立线程走真实时钟，回复必然赶不上。）
    out.stage = 'worker-assets';
    const wUrl = new URL('src/photo/heic-worker.js', location.href);
    const wRes = await fetch(wUrl);
    out.workerScriptStatus = wRes.status;
    out.workerScriptType = wRes.headers.get('content-type');
    const libUrl = new URL('../../vendor/heic2any.min.js', wUrl);
    const libRes = await fetch(libUrl);
    out.libPath = libUrl.pathname;
    out.libStatus = libRes.status;
    out.libBytes = libRes.ok ? (await libRes.blob()).size : 0;

    out.stage = 'read-back';
    out.filledCells = document.querySelectorAll('.cell.filled').length;
    out.previewCanvases = document.querySelectorAll('#previewGrid canvas').length;
    out.downloadDisabled = document.getElementById('downloadBtn').disabled;
    out.downloadPrimary = document.getElementById('downloadBtn').classList.contains('primary');
    // 预览格里真的画上了照片与叠层，而不只是空 canvas
    const pc = document.querySelector('#previewGrid canvas');
    if (pc) {
      const pd = pc.getContext('2d').getImageData(0, 0, pc.width, pc.height).data;
      let painted = 0;
      for (let i = 3; i < pd.length; i += 4) if (pd[i] > 0) painted++;
      out.previewPaintedPixels = painted;
      out.previewSize = pc.width + 'x' + pc.height;
    }
    out.trackPts = txt('trackPts');
    out.fileCount = txt('trackFileCount');
    out.trackError = txt('trackError');
    out.metrics = [...document.querySelectorAll('.mv')]
      .map(e => ({ k: e.dataset.k || null, v: e.value }));

    // 轨迹缩略图真的被画上了像素，而不只是元素存在
    const thumb = document.getElementById('trackThumb');
    if (thumb && thumb.getContext) {
      const d = thumb.getContext('2d').getImageData(0, 0, thumb.width, thumb.height).data;
      let painted = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) painted++;
      out.thumbSize = thumb.width + 'x' + thumb.height;
      out.thumbPaintedPixels = painted;
    }
    out.stage = 'done';
  } catch (e) {
    out.err = String((e && e.stack) || e);
  }
  document.documentElement.innerHTML = '<head></head><body><pre id="__smoke"></pre></body>';
  document.getElementById('__smoke').textContent = JSON.stringify(out);
})();
</script>
`;

let r = null;
before(async () => {
  if (!CHROME) return;
  r = await renderWithProbe({ probe: DRIVER, resultId: '__smoke', budget: 25000 });
});

test('smoke_页面加载与整条导入链路没有抛错', { skip: !CHROME && '本机找不到 Chrome' }, () => {
  assert.equal(r.err, null, `驱动脚本抛错（停在 ${r.stage}）：${r.err}`);
  assert.equal(r.stage, 'done', `驱动脚本没跑到终点，停在 ${r.stage}`);
});

test('smoke_src 下纯函数模块在浏览器里 import 得到且算得对', { skip: !CHROME && '本机找不到 Chrome' }, () => {
  assert.deepEqual(
    r.coreModules,
    ['./src/core/metrics.mjs', './src/core/geo.mjs', './src/core/color.mjs', './src/core/zip.mjs'],
    `探针没按预期加载纯函数模块，实际：${JSON.stringify(r.coreModules)}`,
  );
  assert.deepEqual(
    r.coreExports,
    ['trackDistanceKm', 'projectTrack', 'parseHex', 'buildStoreZip'],
    `metrics/geo/color/zip 的导出在浏览器里没全拿到，实际：${JSON.stringify(r.coreExports)}`,
  );
  // 赤道上跨 1 度纬度约 111.19 km
  assert.ok(
    r.distance1Deg > 110 && r.distance1Deg < 112,
    `trackDistanceKm 跨 1 度纬度应约 111.19，实际 ${r.distance1Deg}`,
  );
});

test('smoke_GPX 导入后轨迹点数与文件数写回界面', { skip: !CHROME && '本机找不到 Chrome' }, () => {
  assert.ok(r.gpxBytes > 100, `示例轨迹没读到，长度 ${r.gpxBytes}`);
  assert.ok(!r.trackError, `轨迹卡出现错误提示：${r.trackError}`);
  const pts = Number((r.trackPts || '').replace(/\D/g, ''));
  assert.ok(pts > 0, `轨迹点数读数应为正数，实际「${r.trackPts}」`);
});

test('smoke_指标由轨迹自动算出并填进输入框', { skip: !CHROME && '本机找不到 Chrome' }, () => {
  assert.ok(r.metrics.length > 0, '页面上找不到指标输入框（.mv）');
  const filled = r.metrics.filter(m => m.v && m.v.trim());
  assert.ok(
    filled.length > 0,
    `导入轨迹后至少一项指标应被自动填上，实际全空：${JSON.stringify(r.metrics)}`,
  );
});

test('smoke_轨迹缩略图画上了真实像素', { skip: !CHROME && '本机找不到 Chrome' }, () => {
  assert.ok(r.thumbSize, '页面上找不到 #trackThumb 画布');
  assert.ok(
    r.thumbPaintedPixels > 100,
    `缩略图应画上像素，实际不透明像素 ${r.thumbPaintedPixels} 个（尺寸 ${r.thumbSize}）`,
  );
});

test('smoke_批量上传 9 张后九宫格填满且预览重建', { skip: !CHROME && '本机找不到 Chrome' }, () => {
  assert.equal(r.filledCells, 9, `九宫格应有 9 格填充，实际 ${r.filledCells}`);
  assert.equal(r.previewCanvases, 9, `预览应重建 9 个 canvas，实际 ${r.previewCanvases}`);
});

test('smoke_满 9 格后导出按钮启用并转为主动作样式', { skip: !CHROME && '本机找不到 Chrome' }, () => {
  assert.equal(r.downloadDisabled, false, '满 9 格后下载按钮应启用');
  // 绿色实心按钮的出现本身编码「可以导出了」，见 PATTERNS.md 颜色单义
  assert.equal(r.downloadPrimary, true, '满 9 格后下载按钮应挂上 .primary');
});

test('smoke_预览格画上了照片与轨迹叠层', { skip: !CHROME && '本机找不到 Chrome' }, () => {
  assert.ok(r.previewSize, '预览格里找不到 canvas');
  assert.ok(
    r.previewPaintedPixels > 1000,
    `预览格应画上照片，实际不透明像素 ${r.previewPaintedPixels} 个（尺寸 ${r.previewSize}）`,
  );
});

test('smoke_改轨迹颜色后渲染层用的是新颜色', { skip: !CHROME && '本机找不到 Chrome' }, () => {
  assert.equal(r.thumbPurpleBefore, 0, `改色前缩略图不该有紫色像素，实际 ${r.thumbPurpleBefore}`);
  assert.ok(
    r.thumbPurpleAfter > 20,
    `改成 #7f00ff 后缩略图应出现紫色轨迹线，实际紫色像素 ${r.thumbPurpleAfter} 个`,
  );
});

test('smoke_HEIC Worker 脚本与它引用的库按 worker 基准都可达', { skip: !CHROME && '本机找不到 Chrome' }, () => {
  assert.equal(r.workerScriptStatus, 200, 'src/photo/heic-worker.js 取不到');
  assert.match(
    r.workerScriptType || '', /javascript/,
    `Worker 脚本的 Content-Type 应含 javascript，实际「${r.workerScriptType}」`,
  );
  assert.equal(r.libPath, '/vendor/heic2any.min.js',
    `按 worker 脚本基准解析库路径应落在 /vendor/，实际 ${r.libPath}`);
  assert.equal(r.libStatus, 200, 'heic2any 按 worker 基准解析后取不到 —— 检查 heic-worker.js 里的相对路径');
  assert.ok(r.libBytes > 1_000_000, `heic2any 应约 1.35 MB，实际 ${r.libBytes} 字节`);
});

// 不依赖浏览器：Worker 必须是 classic script。importScripts 只存在于 classic worker，
// 而 heic2any 是 UMD 库没有 ESM 版——写成 module worker 会让整条 HEIC 路径静默失效。
test('heic-worker.js 是 classic script 且用 importScripts 加载本地库', () => {
  const src = readFileSync(new URL('../src/photo/heic-worker.js', import.meta.url), 'utf8');
  assert.ok(
    !/^\s*(import|export)\s/m.test(src),
    'Worker 脚本里不能出现 import / export —— 那会让它成为 module worker，importScripts 不可用',
  );
  assert.match(src, /importScripts\(/, 'Worker 应以 importScripts 加载 heic2any');
  assert.match(src, /vendor\/heic2any\.min\.js/, '引用的库应是 vendor/ 下的本地文件，不走 CDN');
});
