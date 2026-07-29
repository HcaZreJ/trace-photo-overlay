// 旅图九格 — 核心纯逻辑（可在 Node 独立测试，验证后嵌入 index.html）
// port 自原版 lvtu_index.html，修正了画线循环 length 不匹配的 bug。

// ==================== Web Mercator 投影 ====================
export function mercatorX(lon) { return lon * (Math.PI / 180) * 6378137; }
export function mercatorY(lat) {
  const rad = lat * (Math.PI / 180);
  return 6378137 * Math.log(Math.tan(Math.PI / 4 + rad / 2));
}

// ==================== 轨迹总里程（Haversine 累加，单位 km） ====================
export function trackDistanceKm(points) {
  if (!points || points.length < 2) return 0;
  const R = 6371000, toR = Math.PI / 180;
  let m = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
    m += 2 * R * Math.asin(Math.sqrt(h));
  }
  return m / 1000;
}

// ==================== 运动指标（时长/均速/配速/爬升） ====================
// 轨迹点可带 time(毫秒 epoch) 与 ele(米)。能算出则返回数值，缺数据返回 null。
// 运动时长(秒)：逐段累加，但跳过速度低于阈值的停顿段（等红灯/休息/过夜），与两步路/Strava 的"运动耗时"一致。
export function trackDurationSec(points){
  if(!points||points.length<2) return null;
  const R=6371000,toR=Math.PI/180,MIN_SPEED=0.5; // m/s
  let moving=0, any=false;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    if(typeof a.time!=='number'||typeof b.time!=='number') continue;
    const dt=(b.time-a.time)/1000; if(dt<=0) continue;
    any=true;
    const dLat=(b.lat-a.lat)*toR,dLng=(b.lng-a.lng)*toR;
    const h=Math.sin(dLat/2)**2+Math.cos(a.lat*toR)*Math.cos(b.lat*toR)*Math.sin(dLng/2)**2;
    const dd=2*R*Math.asin(Math.sqrt(h));
    if(dd/dt>=MIN_SPEED) moving+=dt;
  }
  return any?moving:null;
}
export function avgSpeedKmh(points){
  const sec=trackDurationSec(points); if(!sec||sec<=0) return null;
  return trackDistanceKm(points)/(sec/3600);
}
export function paceSecPerKm(points){
  const sec=trackDurationSec(points), km=trackDistanceKm(points);
  if(!sec||!km||km<=0) return null;
  return sec/km;
}
// 总爬升(米)：先对海拔做移动平均平滑(窗口±win)去高频抖动，再用迟滞阈值累计上升。
// 纯累加/纯阈值都会因 GPS 海拔噪声虚高数倍；平滑+阈值更接近运动 App。
// 仍无法等同气压计+专有算法，多日/导出差异时可手改。
export function elevationGainM(points, win=5, threshold=5){
  const e=(points||[]).map(p=>p.ele).filter(v=>typeof v==='number');
  if(e.length<2) return null;
  const sm=e.map((_,i)=>{
    let s=0,n=0; const lo=Math.max(0,i-win),hi=Math.min(e.length-1,i+win);
    for(let j=lo;j<=hi;j++){ s+=e[j]; n++; }
    return s/n;
  });
  let gain=0, ref=sm[0];
  for(let i=1;i<sm.length;i++){
    if(sm[i]-ref>=threshold){ gain+=sm[i]-ref; ref=sm[i]; }
    else if(sm[i]<ref){ ref=sm[i]; }
  }
  return Math.round(gain);
}
export function formatDuration(sec){
  if(sec==null) return null;
  sec=Math.round(sec);
  const h=Math.floor(sec/3600), m=Math.floor((sec%3600)/60), s=sec%60;
  return `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}
export function formatPace(secPerKm){
  if(secPerKm==null) return null;
  let m=Math.floor(secPerKm/60), s=Math.round(secPerKm%60);
  if(s===60){ m+=1; s=0; }
  return `${m}'${String(s).padStart(2,'0')}"`;
}

// ==================== Catmull-Rom 平滑插值 ====================
// 在稀疏点之间补点，消除折线尖角。点数已足够则原样返回。
export function smoothTrack(points, targetCount) {
  if (points.length >= targetCount || points.length < 3) return points;
  const perSegment = Math.ceil(targetCount / (points.length - 1));

  // 补两个镜像端点用于边界切线计算
  const wrap = [...points];
  wrap.unshift({ lng: points[0].lng * 2 - points[1].lng, lat: points[0].lat * 2 - points[1].lat });
  wrap.push({
    lng: points[points.length - 1].lng * 2 - points[points.length - 2].lng,
    lat: points[points.length - 1].lat * 2 - points[points.length - 2].lat,
  });

  const result = [];
  for (let i = 1; i < wrap.length - 2; i++) {
    const p0 = wrap[i - 1], p1 = wrap[i], p2 = wrap[i + 1], p3 = wrap[i + 2];
    const steps = perSegment; // 每段统一补点
    for (let t = 0; t < steps; t++) {
      const tt = t / steps;
      const tt2 = tt * tt, tt3 = tt2 * tt;
      const lng = 0.5 * ((2 * p1.lng) + (-p0.lng + p2.lng) * tt + (2 * p0.lng - 5 * p1.lng + 4 * p2.lng - p3.lng) * tt2 + (-p0.lng + 3 * p1.lng - 3 * p2.lng + p3.lng) * tt3);
      const lat = 0.5 * ((2 * p1.lat) + (-p0.lat + p2.lat) * tt + (2 * p0.lat - 5 * p1.lat + 4 * p2.lat - p3.lat) * tt2 + (-p0.lat + 3 * p1.lat - 3 * p2.lat + p3.lat) * tt3);
      result.push({ lng, lat });
    }
  }
  // 确保终点被包含
  result.push({ ...points[points.length - 1] });
  return result;
}

// ==================== 轨迹投影到正方形画布 ====================
// 返回投影后的屏幕坐标数组（已含平滑），调用方直接顺序连线即可。
// 修正原版 bug：原版用 points.length 循环却索引 smoothed 数组，点数不一致会画歪。
export function projectTrack(points, fullSize) {
  const smoothed = smoothTrack(points, 500);
  const xs = smoothed.map(p => mercatorX(p.lng));
  const ys = smoothed.map(p => mercatorY(p.lat));
  const xMin = Math.min(...xs), xMax = Math.max(...xs);
  const yMin = Math.min(...ys), yMax = Math.max(...ys);

  const xRange = xMax - xMin || 1;
  const yRange = yMax - yMin || 1;
  const padX = xRange * 0.05, padY = yRange * 0.05;
  const maxRange = Math.max(xRange, yRange);
  const xCenter = (xMin + xMax) / 2;
  const yCenter = (yMin + yMax) / 2;
  const half = maxRange / 2 + Math.max(padX, padY);

  const xLow = xCenter - half, xHigh = xCenter + half;
  const yLow = yCenter - half, yHigh = yCenter + half;

  const mapX = (mx) => ((mx - xLow) / (xHigh - xLow)) * fullSize;
  const mapY = (my) => fullSize - ((my - yLow) / (yHigh - yLow)) * fullSize;

  return { points: xs.map((x, i) => ({ x: mapX(x), y: mapY(ys[i]) })), fullSize };
}

// ==================== GeoJSON 坐标提取 ====================
export function extractGeoJSONCoords(geojson) {
  const points = [];
  // 坐标第三个分量是海拔（米），仅当它确为 number 时才附加 ele。
  const mk = (c) => {
    const pt = { lng: c[0], lat: c[1] };
    if (c.length >= 3 && typeof c[2] === 'number') pt.ele = c[2];
    return pt;
  };
  function walk(obj) {
    if (!obj) return;
    if (obj.type === 'LineString' && Array.isArray(obj.coordinates)) {
      for (const c of obj.coordinates) if (c.length >= 2) points.push(mk(c));
    }
    if (obj.type === 'MultiLineString' && Array.isArray(obj.coordinates)) {
      for (const line of obj.coordinates) for (const c of line) if (c.length >= 2) points.push(mk(c));
    }
    if (obj.features && Array.isArray(obj.features)) obj.features.forEach(walk);
    if (obj.geometry) walk(obj.geometry);
    if (Array.isArray(obj.geometries)) obj.geometries.forEach(walk); // GeometryCollection
  }
  walk(geojson);
  return points;
}

// ==================== 纯文本 / CSV 坐标提取 ====================
export function extractTextCoords(text) {
  const lines = text.trim().split(/[\n\r]+/);
  const coords = [];
  for (const line of lines) {
    const parts = line.trim().split(/[,;\t\s]+/);
    if (parts.length >= 2) {
      const a = parseFloat(parts[0]), b = parseFloat(parts[1]);
      if (!isNaN(a) && !isNaN(b)) {
        // 纬度物理范围 [-90,90]，经度 [-180,180]。
        // 若某数 |.|>90 必为经度，据此定序；都在 [-90,90] 内则默认 "lat,lng"（最常见）。
        if (Math.abs(a) > 90) coords.push({ lng: a, lat: b });
        else if (Math.abs(b) > 90) coords.push({ lng: b, lat: a });
        else coords.push({ lng: b, lat: a });
      }
    }
  }
  return coords;
}

// ==================== 文字块水平布局（位置 / 对齐 解耦） ====================
// 把整块文字贴在图的 hpos 侧，并永远夹在可用区间 [pad, width-pad] 内；
// align 只决定块内各行如何对齐，不再把文字推出画布（修复旧版"位置+对齐"互相打架越界的 bug）。
// 入参 lineWidths 为各行已按字号 measureText 得到的像素宽（调用方需先做宽度缩放保证 ≤ width-2*pad）。
// 返回 { blockX0, blockWidth, lines:[{x, textAlign}] }，x 为传给 ctx.fillText 的锚点。
export function layoutTextBlockX(lineWidths, { hpos, align, pad, width }) {
  const avail = Math.max(0, width - pad * 2);
  const blockWidth = lineWidths.length ? Math.min(Math.max(...lineWidths), avail) : 0;
  let blockX0;
  if (hpos === 'center') blockX0 = (width - blockWidth) / 2;
  else if (hpos === 'right') blockX0 = width - pad - blockWidth;
  else blockX0 = pad; // left
  const lines = lineWidths.map(() => {
    if (align === 'right') return { x: blockX0 + blockWidth, textAlign: 'right' };
    if (align === 'center') return { x: blockX0 + blockWidth / 2, textAlign: 'center' };
    return { x: blockX0, textAlign: 'left' };
  });
  return { blockX0, blockWidth, lines };
}

// ==================== 零依赖 ZIP（STORE 模式，无压缩） ====================
// PNG/JPEG 已是压缩数据，STORE 模式打包无损且实现简单，彻底摆脱 JSZip CDN 依赖。
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

// files: [{ name: string, data: Uint8Array }] → Uint8Array (zip)
export function buildStoreZip(files) {
  const enc = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  const DOS_TIME = 0;       // 00:00:00
  const DOS_DATE = 0x21;    // 1980-01-01（固定，保证可复现）

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = f.data;
    const crc = crc32(data);
    const size = data.length;

    // ---- Local File Header ----
    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);  // signature
    lv.setUint16(4, 20, true);          // version needed
    lv.setUint16(6, 0, true);           // flags
    lv.setUint16(8, 0, true);           // method = 0 (store)
    lv.setUint16(10, DOS_TIME, true);
    lv.setUint16(12, DOS_DATE, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);       // compressed size
    lv.setUint32(22, size, true);       // uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);          // extra len
    lfh.set(nameBytes, 30);
    chunks.push(lfh, data);

    // ---- Central Directory Header ----
    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);          // version made by
    cv.setUint16(6, 20, true);          // version needed
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, DOS_TIME, true);
    cv.setUint16(14, DOS_DATE, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);          // extra
    cv.setUint16(32, 0, true);          // comment
    cv.setUint16(34, 0, true);          // disk number
    cv.setUint16(36, 0, true);          // internal attrs
    cv.setUint32(38, 0, true);          // external attrs
    cv.setUint32(42, offset, true);     // offset of local header
    cdh.set(nameBytes, 46);
    central.push(cdh);

    offset += lfh.length + data.length;
  }

  const centralSize = central.reduce((s, c) => s + c.length, 0);
  const centralOffset = offset;

  // ---- End of Central Directory ----
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralOffset, true);
  ev.setUint16(20, 0, true);

  const all = [...chunks, ...central, eocd];
  const total = all.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}
// ==================== 颜色空间转换（HEX / RGB / HSL / HSV 互转） ====================
// 供自定义 color picker 使用；HEX 6 位小写，RGB 0-255 整数，HSL h∈[0,360) s/l∈[0,100]，
// HSV h∈[0,360) s/v∈[0,1]。参数校验遵循 PATTERNS.md：类型错抛 TypeError、值域错抛 RangeError。

export function parseHex(hex) {
  if (typeof hex !== 'string') {
    throw new TypeError('parseHex: hex must be a string');
  }
  let s = hex.charAt(0) === '#' ? hex.slice(1) : hex;
  if (s.length !== 3 && s.length !== 6) {
    throw new RangeError('parseHex: hex must be 3 or 6 hex digits');
  }
  if (!/^[0-9a-fA-F]+$/.test(s)) {
    throw new RangeError('parseHex: invalid hex digit');
  }
  if (s.length === 3) {
    s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  }
  const r = parseInt(s.slice(0, 2), 16);
  const g = parseInt(s.slice(2, 4), 16);
  const b = parseInt(s.slice(4, 6), 16);
  return { r, g, b };
}

export function formatHex(r, g, b) {
  if (typeof r !== 'number' || typeof g !== 'number' || typeof b !== 'number') {
    throw new TypeError('formatHex: r/g/b must be numbers');
  }
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    throw new RangeError('formatHex: r/g/b must be finite');
  }
  const cr = Math.round(r < 0 ? 0 : r > 255 ? 255 : r);
  const cg = Math.round(g < 0 ? 0 : g > 255 ? 255 : g);
  const cb = Math.round(b < 0 ? 0 : b > 255 ? 255 : b);
  return '#' + cr.toString(16).padStart(2, '0') + cg.toString(16).padStart(2, '0') + cb.toString(16).padStart(2, '0');
}

export function rgbToHsl(r, g, b) {
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    throw new RangeError('rgbToHsl: r/g/b must be finite');
  }
  const rr = r / 255, gg = g / 255, bb = b / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l < 0.5 ? d / (max + min) : d / (2 - max - min);
    if (max === rr) {
      h = (gg - bb) / d + (gg < bb ? 6 : 0);
    } else if (max === gg) {
      h = (bb - rr) / d + 2;
    } else {
      h = (rr - gg) / d + 4;
    }
    h *= 60;
  }
  const H = ((Math.round(h) % 360) + 360) % 360;
  return { h: H, s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToRgb(h, s, l) {
  if (!Number.isFinite(h) || !Number.isFinite(s) || !Number.isFinite(l)) {
    throw new RangeError('hslToRgb: h/s/l must be finite');
  }
  const H = ((h % 360) + 360) % 360;
  const S = (s < 0 ? 0 : s > 100 ? 100 : s) / 100;
  const L = (l < 0 ? 0 : l > 100 ? 100 : l) / 100;
  let r, g, b;
  if (S === 0) {
    r = g = b = L;
  } else {
    const q = L < 0.5 ? L * (1 + S) : L + S - L * S;
    const p = 2 * L - q;
    const hk = H / 360;
    const hue2rgb = (t) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    r = hue2rgb(hk + 1 / 3);
    g = hue2rgb(hk);
    b = hue2rgb(hk - 1 / 3);
  }
  return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) };
}

export function rgbToHsv(r, g, b) {
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    throw new RangeError('rgbToHsv: r/g/b must be finite');
  }
  const rr = r / 255, gg = g / 255, bb = b / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const v = max;
  const d = max - min;
  const s = max === 0 ? 0 : d / max;
  let h = 0;
  if (max !== min) {
    if (max === rr) {
      h = (gg - bb) / d + (gg < bb ? 6 : 0);
    } else if (max === gg) {
      h = (bb - rr) / d + 2;
    } else {
      h = (rr - gg) / d + 4;
    }
    h *= 60;
  }
  const H = ((h % 360) + 360) % 360;
  return { h: H, s, v };
}

export function hsvToRgb(h, s, v) {
  if (!Number.isFinite(h) || !Number.isFinite(s) || !Number.isFinite(v)) {
    throw new RangeError('hsvToRgb: h/s/v must be finite');
  }
  const H = ((h % 360) + 360) % 360;
  const S = s < 0 ? 0 : s > 1 ? 1 : s;
  const V = v < 0 ? 0 : v > 1 ? 1 : v;
  const c = V * S;
  const hh = H / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  let r1 = 0, g1 = 0, b1 = 0;
  if (hh < 1) { r1 = c; g1 = x; b1 = 0; }
  else if (hh < 2) { r1 = x; g1 = c; b1 = 0; }
  else if (hh < 3) { r1 = 0; g1 = c; b1 = x; }
  else if (hh < 4) { r1 = 0; g1 = x; b1 = c; }
  else if (hh < 5) { r1 = x; g1 = 0; b1 = c; }
  else { r1 = c; g1 = 0; b1 = x; }
  const m = V - c;
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255)
  };
}
