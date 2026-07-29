// headless Chrome + 本地静态服务器，供需要真实渲染的测试共用。
//
// 页面必须经 http 交给浏览器：相对路径的外链资源这样才解析得到，
// ES module 也只在 Content-Type 为 text/javascript 时才执行。
//
// 找不到浏览器时 CHROME 为 undefined，调用方整组跳过——仓库没有 CI，测试只在本地跑。
import { readFileSync, existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { join, dirname, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const execFileAsync = promisify(execFile);

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/* 浏览器按 Content-Type 决定要不要执行 module：.mjs 必须是 text/javascript。 */
const MIME = {
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.html': 'text/html',
  '.gpx': 'application/gpx+xml',
  '.json': 'application/json',
  '.geojson': 'application/geo+json',
};

/* 只服务仓库根目录的静态服务器，端口交给系统分配。 */
export function startServer() {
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

export function stopServer(server) {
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

export const CHROME = CHROME_CANDIDATES.find(p => existsSync(p));

/** 把一段脚本注入 index.html 的 </body> 前，渲染后取回它写在 <pre id> 里的 JSON。 */
export async function renderWithProbe({ probe, resultId, viewport = '1440,3200', budget = 8000 }) {
  const { writeFileSync, rmSync } = await import('node:fs');
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8')
    .replace('</body>', probe + '</body>');
  const tmp = join(ROOT, `__probe-${resultId}-${process.pid}.html`);
  writeFileSync(tmp, html);
  const server = await startServer();
  try {
    const { port } = server.address();
    const { stdout: dom } = await execFileAsync(CHROME, [
      '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
      `--window-size=${viewport}`, `--virtual-time-budget=${budget}`,
      '--dump-dom', `http://127.0.0.1:${port}/${tmp.slice(ROOT.length + 1)}`,
    ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const m = dom.match(new RegExp(`<pre id="${resultId}">([\\s\\S]*?)</pre>`));
    if (!m) throw new Error(`探针 ${resultId} 没有产出结果，检查 Chrome 是否正常渲染了页面`);
    return JSON.parse(m[1]
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
  } finally {
    await stopServer(server);
    rmSync(tmp, { force: true });
  }
}
