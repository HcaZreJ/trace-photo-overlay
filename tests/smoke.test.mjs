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

    out.stage = 'read-back';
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
  r = await renderWithProbe({ probe: DRIVER, resultId: '__smoke' });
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
