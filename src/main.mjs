/* ============================================================
 * 轨迹照片九宫格 — 界面与浏览器侧逻辑（纯前端，无后端，无埋点，无水印）
 * 几何 / 指标 / 轨迹解析 / ZIP 打包 / 颜色互转的纯函数从 core.mjs 与 fit.mjs 导入，
 * 浏览器与 Node 测试共用同一份实现。
 * ============================================================ */

import {
  mercatorX, mercatorY, smoothTrack, projectTrack,
  trackDistanceKm, trackDurationSec, avgSpeedKmh, paceSecPerKm, elevationGainM,
  formatDuration, formatPace,
  extractGeoJSONCoords, extractTextCoords,
  layoutTextBlockX,
  crc32, buildStoreZip,
  parseHex, formatHex, rgbToHsl, hslToRgb, rgbToHsv, hsvToRgb,
} from "../core.mjs";
import { parseFIT } from "../fit.mjs";

// ==================== 常量与状态 ====================
const CELL_MAX = 1600;            // 单张照片缩放后最大边
const CUSTOM_CELL_SIZE = 800;     // 轨迹叠层单格尺寸
const CUSTOM_FULL_SIZE = CUSTOM_CELL_SIZE * 3;
const PREVIEW_SIZE = 300;
const SWATCH_COLORS = ['#fb923c','#f87171','#4ade80','#38bdf8','#a78bfa','#fde047','#ffffff'];

const images = new Array(9).fill(null);   // 每格的 dataURL（已缩放）
let trackPoints = null;                   // [{lng,lat,ele?,time?}] 所有段合并后
let trackFiles = [];                      // [{name,format,points}] 按顺序首尾拼接
let overlayCells = new Array(9).fill(null); // 9 个轨迹叠层 canvas
let cropMode = 'crop';                    // 'crop' | 'keep'
let trackOpacity = 1;                     // 轨迹叠层透明度 0..1
const METRICS=[
  {key:'distance',label:'距离'},{key:'duration',label:'时长'},
  {key:'speed',label:'均速'},{key:'pace',label:'配速'},{key:'elevation',label:'爬升'},
];
let textOverlay={ enabled:false, cell:0, title:'', date:'', textColor:'#ffffff', strokeColor:'#000000', opacity:1,
  font:'Inter,"PingFang SC","Microsoft YaHei",sans-serif', align:'center', hpos:'left',
  metrics:{ distance:{show:true,value:''}, duration:{show:true,value:''},
            speed:{show:false,value:''}, pace:{show:false,value:''}, elevation:{show:true,value:''} } };
const imageCache = new Map();

const $ = id => document.getElementById(id);

// ==================== HEIC / 实况照片 转换 ====================
// 实况/动态照片：安卓单文件 JPG 末尾内嵌 MP4，按 XMP 元数据切出静态帧。纯前端无依赖。
function indexOfBytes(hay, needle){
  for(let i=0;i<=hay.length-needle.length;i++){
    let ok=true; for(let j=0;j<needle.length;j++){ if(hay[i+j]!==needle[j]){ok=false;break;} }
    if(ok) return i;
  }
  return -1;
}
async function extractMotionPhoto(file){
  if(!file.type.startsWith('image/')) return null;
  try{
    const bytes = new Uint8Array(await file.arrayBuffer());
    const head = bytes.slice(0, Math.min(131072, bytes.byteLength));
    const text = new TextDecoder().decode(head);
    const s = text.indexOf('<x:xmpmeta'); if(s===-1) return null;
    const e = text.indexOf('</x:xmpmeta>')+12; if(e<12) return null;
    const xmp = text.slice(s,e);
    let vlen=0,m;
    if((m=xmp.match(/Item:Length="(\d+)"/))) vlen=parseInt(m[1]);
    if(!vlen && (m=xmp.match(/GCamera:MicroVideoOffset="(\d+)"/))) vlen=parseInt(m[1]);
    if(!vlen && (m=xmp.match(/OpCamera:VideoLength="(\d+)"/))) vlen=parseInt(m[1]);
    if(!vlen){
      const search=bytes.slice(0,Math.min(262144,bytes.byteLength));
      const idx=indexOfBytes(search,[0x66,0x74,0x79,0x70]); // "ftyp"
      if(idx>0) vlen=bytes.byteLength-(idx-4);
    }
    if(isNaN(vlen)||vlen<=0||vlen>=bytes.byteLength) return null;
    const imgSize=bytes.byteLength-vlen; if(imgSize<=0) return null;
    return new Blob([bytes.slice(0,imgSize)],{type:'image/jpeg'});
  }catch(_){ return null; }
}
let heicReady=false, heicLoading=null;
function ensureHeic(){
  if(heicReady) return Promise.resolve(true);
  if(heicLoading) return heicLoading;
  heicLoading = new Promise(res=>{
    const s=document.createElement('script');
    s.src='./heic2any.min.js';  // 本地托管，彻底离线
    s.onload=()=>{ heicReady=true; res(true); };
    s.onerror=()=>res(false);
    document.head.appendChild(s);
  });
  return heicLoading;
}
// HEIC 解码 Worker 池：把 heic2any 放到后台线程，多核并行、不卡界面。纯浏览器特性、无后端、不联网（仍 importScripts 本地 heic2any）。
// heic2any 编码 JPEG 时依赖 document.createElement('canvas')，Worker 里无 DOM，故用 OffscreenCanvas 打垫片（已实测可行）。
// file:// 下浏览器禁止 Worker 跨源 importScripts，HEIC_WORKER_N=0 时自动回退主线程。
const HEIC_WORKER_N = (typeof Worker==='function' && typeof OffscreenCanvas==='function' && location.protocol!=='file:')
  ? Math.min(navigator.hardwareConcurrency||2, 4) : 0;
let _heicPool;
function heicPool(){
  if(_heicPool!==undefined) return _heicPool;
  if(!HEIC_WORKER_N) return (_heicPool=null);
  const src="self.window=self;self.document={title:'',createElement:t=>{if(t!=='canvas')return{};const o=new OffscreenCanvas(1,1);o.toBlob=(cb,ty,q)=>o.convertToBlob({type:ty||'image/png',quality:q}).then(cb).catch(()=>cb(null));return o;}};"
    +"self.onmessage=async e=>{const d=e.data;if(d.warm){try{if(!self.heic2any)importScripts(d.scriptUrl);}catch(_){}self.postMessage({warm:true});return;}try{if(!self.heic2any)importScripts(d.scriptUrl);const out=await heic2any({blob:new Blob([d.buffer],{type:'image/heic'}),toType:'image/jpeg',quality:0.9});const r=Array.isArray(out)?out[0]:out;const ab=await r.arrayBuffer();self.postMessage({id:d.id,ok:true,buffer:ab},[ab]);}catch(err){self.postMessage({id:d.id,ok:false,error:String(err&&err.message||err)});}};";
  try{
    const blobUrl=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
    const scriptUrl=new URL('./heic2any.min.js',location.href).href;
    const workers=[],jobs=new Map(),q=[]; let seq=0,warmed=false;
    const pump=()=>{ for(const w of workers){ if(w._busy) continue; const job=q.shift(); if(!job) break; w._busy=true; jobs.set(job.id,{job,w}); w.postMessage({id:job.id,buffer:job.buffer,scriptUrl},[job.buffer]); } };
    for(let i=0;i<HEIC_WORKER_N;i++){
      const w=new Worker(blobUrl); w._busy=false;
      w.onmessage=ev=>{ if(ev.data.warm) return; const rec=jobs.get(ev.data.id); if(!rec) return; jobs.delete(ev.data.id); rec.w._busy=false; ev.data.ok?rec.job.resolve(new Blob([ev.data.buffer],{type:'image/jpeg'})):rec.job.reject(new Error(ev.data.error||'worker decode failed')); pump(); };
      w.onerror=()=>{}; workers.push(w);
    }
    _heicPool={
      run:file=>file.arrayBuffer().then(ab=>new Promise((resolve,reject)=>{ q.push({id:++seq,buffer:ab,resolve,reject}); pump(); })),
      warm:()=>{ if(warmed) return; warmed=true; for(const w of workers) w.postMessage({warm:true,scriptUrl}); },
    };
  }catch(_){ _heicPool=null; }
  return _heicPool;
}
// 预热：点上传时就把解码库装进 Worker（或主线程兜底），与挑文件并行，第一张 HEIC 不再等下载
function warmHeic(){ const p=heicPool(); if(p) p.warm(); else ensureHeic(); }
// 原生快路径：Safari/iOS 的浏览器自带 HEIC 解码，createImageBitmap 可直接解 → 秒级，跳过 heic2any。
// 其它浏览器（Chrome/Firefox）不支持，会抛错，返回 null 交给 heic2any 兜底。
async function decodeHeicNative(file){
  if(typeof createImageBitmap!=='function') return null;
  try{
    const bm=await createImageBitmap(file);
    const c=document.createElement('canvas'); c.width=bm.width; c.height=bm.height;
    c.getContext('2d').drawImage(bm,0,0); if(bm.close) bm.close();
    return await new Promise(r=>c.toBlob(b=>r(b),'image/jpeg',0.92));
  }catch(_){ return null; }
}
async function autoConvertPhoto(file){
  const name=(file.name||'').toLowerCase();
  if(name.endsWith('.heic')||name.endsWith('.heif')||file.type==='image/heic'||file.type==='image/heif'){
    showBusy('正在把 HEIC 转成 JPG…','photo');
    const nat=await decodeHeicNative(file); if(nat) return nat; // Safari/iOS 原生秒解
    const pool=heicPool();
    if(pool){ try{ return await pool.run(file); }catch(_){} } // Chrome 等：Worker 池并行解码，不卡界面
    if(await ensureHeic() && window.heic2any){             // 主线程兜底（file:// 或 Worker 不可用）
      try{
        const out=await heic2any({blob:file,toType:'image/jpeg',quality:0.9});
        return Array.isArray(out)?out[0]:out;
      }catch(_){}
    }
  }
  if(file.type==='image/jpeg'||name.endsWith('.jpg')||name.endsWith('.jpeg')){
    const f=await extractMotionPhoto(file); if(f) return f;
  }
  return file;
}

// ==================== 轨迹解析 ====================
async function parseTrackFile(file){
  const name=file.name.toLowerCase();
  if(name.endsWith('.fit')){
    const pts=parseFIT(new Uint8Array(await file.arrayBuffer()));
    return pts.length>1 ? {points:pts,format:'FIT'} : null;
  }
  const text=await file.text();
  if(name.endsWith('.geojson')||name.endsWith('.json')){
    try{ const c=extractGeoJSONCoords(JSON.parse(text)); if(c.length>1) return {points:c,format:'GeoJSON'}; }catch(_){}
  }
  if(/\.(gpx|kml|tcx|xml)$/.test(name)){
    try{
      const xml=new DOMParser().parseFromString(text,'text/xml');
      if(!xml.querySelector('parsererror')){
        const k=extractKMLCoords(xml); if(k.length>1) return {points:k,format:'KML'};
        const c=extractTCXCoords(xml);  if(c.length>1) return {points:c,format:'TCX'};
        const g=extractGPXCoords(xml);  if(g.length>1) return {points:g,format:'GPX'};
      }
    }catch(_){}
  }
  const t=extractTextCoords(text); if(t.length>1) return {points:t,format:'CSV'};
  return null;
}
function ptFromAttrEl(el){
  const lat=parseFloat(el.getAttribute('lat')),lon=parseFloat(el.getAttribute('lon'));
  if(isNaN(lat)||isNaN(lon)) return null;
  const p={lng:lon,lat};
  const e=el.querySelector('ele'); if(e){ const v=parseFloat(e.textContent); if(!isNaN(v)) p.ele=v; }
  const t=el.querySelector('time'); if(t){ const ms=Date.parse(t.textContent.trim()); if(!isNaN(ms)) p.time=ms; }
  return p;
}
function extractGPXCoords(xml){
  const pts=[];
  xml.querySelectorAll('trkpt').forEach(el=>{ const p=ptFromAttrEl(el); if(p) pts.push(p); });
  if(pts.length===0) xml.querySelectorAll('rtept').forEach(el=>{ const p=ptFromAttrEl(el); if(p) pts.push(p); });
  return pts;
}
function extractTCXCoords(xml){
  const pts=[];
  xml.querySelectorAll('Trackpoint').forEach(tp=>{
    const latEl=tp.querySelector('LatitudeDegrees'), lonEl=tp.querySelector('LongitudeDegrees');
    if(!latEl||!lonEl) return;
    const lat=parseFloat(latEl.textContent), lon=parseFloat(lonEl.textContent);
    if(isNaN(lat)||isNaN(lon)) return;
    const p={lng:lon,lat};
    const a=tp.querySelector('AltitudeMeters'); if(a){ const v=parseFloat(a.textContent); if(!isNaN(v)) p.ele=v; }
    const t=tp.querySelector('Time'); if(t){ const ms=Date.parse(t.textContent.trim()); if(!isNaN(ms)) p.time=ms; }
    pts.push(p);
  });
  return pts;
}
function extractKMLCoords(xml){
  const track=[];
  // 遍历全部 gx:Track / Track 段并首尾拼接（多段 KML 含多个 gx:Track，每段 when 各自索引）
  xml.querySelectorAll('gx\\:Track, Track').forEach(trackEl=>{
    const whens=[...trackEl.querySelectorAll('when')].map(w=>Date.parse(w.textContent.trim()));
    [...trackEl.querySelectorAll('gx\\:coord, coord')].forEach((el,i)=>{
      const p=el.textContent.trim().split(/\s+/);
      const lng=parseFloat(p[0]),lat=parseFloat(p[1]),ele=parseFloat(p[2]);
      if(!isNaN(lng)&&!isNaN(lat)){
        const pt={lng,lat}; if(!isNaN(ele)) pt.ele=ele;
        if(whens[i]!=null&&!isNaN(whens[i])) pt.time=whens[i];
        track.push(pt);
      }
    });
  });
  if(track.length) return track;
  const line=[];
  xml.querySelectorAll('LineString coordinates, Polygon coordinates').forEach(el=>{
    el.textContent.trim().split(/\s+/).forEach(chunk=>{
      const p=chunk.split(','); const lng=parseFloat(p[0]),lat=parseFloat(p[1]),ele=parseFloat(p[2]);
      if(!isNaN(lng)&&!isNaN(lat)){ const pt={lng,lat}; if(!isNaN(ele)) pt.ele=ele; line.push(pt); }
    });
  });
  if(line.length) return line;
  const pt=[];
  xml.querySelectorAll('Placemark Point coordinates').forEach(el=>{
    const p=el.textContent.trim().split(','); const lng=parseFloat(p[0]),lat=parseFloat(p[1]);
    if(!isNaN(lng)&&!isNaN(lat)) pt.push({lng,lat});
  });
  return pt;
}

// ==================== 轨迹渲染与切片 ====================
function strokePath(ctx,proj,color,width){
  ctx.strokeStyle=color; ctx.lineWidth=width; ctx.lineCap='round'; ctx.lineJoin='round';
  ctx.beginPath(); ctx.moveTo(proj.points[0].x,proj.points[0].y);
  for(let i=1;i<proj.points.length;i++) ctx.lineTo(proj.points[i].x,proj.points[i].y);
  ctx.stroke();
}
function rebuildOverlay(){
  if(!trackPoints){ overlayCells=new Array(9).fill(null); return; }
  const color=$('trackColor').value, width=+$('trackWidth').value;
  const full=document.createElement('canvas');
  full.width=full.height=CUSTOM_FULL_SIZE;
  strokePath(full.getContext('2d'),projectTrack(trackPoints,CUSTOM_FULL_SIZE),color,width);
  overlayCells=[];
  for(let row=0;row<3;row++) for(let col=0;col<3;col++){
    const c=document.createElement('canvas'); c.width=c.height=CUSTOM_CELL_SIZE;
    c.getContext('2d').drawImage(full,col*CUSTOM_CELL_SIZE,row*CUSTOM_CELL_SIZE,CUSTOM_CELL_SIZE,CUSTOM_CELL_SIZE,0,0,CUSTOM_CELL_SIZE,CUSTOM_CELL_SIZE);
    overlayCells.push(c);
  }
}
function renderTrackThumb(){
  const canvas=$('trackThumb'); const size=160;
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,size,size);
  ctx.fillStyle='rgba(0,0,0,.3)'; ctx.fillRect(0,0,size,size);
  if(trackPoints){
    const proj=projectTrack(trackPoints,size);
    ctx.globalAlpha=trackOpacity;
    strokePath(ctx,proj,$('trackColor').value,Math.max(1.5,+$('trackWidth').value*size/CUSTOM_FULL_SIZE));
    ctx.globalAlpha=1;
  }
  ctx.strokeStyle='rgba(255,255,255,.15)'; ctx.lineWidth=.5;
  for(let i=1;i<3;i++){
    ctx.beginPath();ctx.moveTo(i*size/3,0);ctx.lineTo(i*size/3,size);ctx.stroke();
    ctx.beginPath();ctx.moveTo(0,i*size/3);ctx.lineTo(size,i*size/3);ctx.stroke();
  }
}

// ==================== 图片上传与缩放 ====================
function loadImage(src){
  return new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=()=>rej(); i.src=src; });
}
function cachedLoadImage(src){
  if(imageCache.has(src)) return Promise.resolve(imageCache.get(src));
  return loadImage(src).then(i=>{ imageCache.set(src,i); return i; });
}
async function handleFile(file,idx){
  try{
    const blob=await autoConvertPhoto(file);
    const dataUrl=await new Promise(r=>{ const fr=new FileReader(); fr.onload=e=>r(e.target.result); fr.readAsDataURL(blob); });
    const img=await loadImage(dataUrl);
    const maxSide=Math.max(img.naturalWidth,img.naturalHeight);
    const scale=Math.min(1,CELL_MAX/maxSide);
    const w=Math.round(img.naturalWidth*scale),h=Math.round(img.naturalHeight*scale);
    const c=document.createElement('canvas'); c.width=w;c.height=h;
    c.getContext('2d').drawImage(img,0,0,w,h);
    images[idx]=c.toDataURL('image/jpeg',0.9);
    renderGrid(); updatePreview();
  }finally{ hideBusy('photo'); }
}
function fillFrom(files,startIdx){
  let next = startIdx!=null ? startIdx : images.findIndex(v=>v===null);
  if(next===-1) return;
  for(const f of files){ if(next>=9) break; handleFile(f,next++); }
}

// ==================== 九宫格渲染 + 原生拖拽交换 ====================
let dragSrc=null;
function renderGrid(){
  const grid=$('grid9'); grid.innerHTML='';
  for(let i=0;i<9;i++){
    const cell=document.createElement('div');
    cell.className='cell'+(images[i]?' filled':'');
    cell.dataset.idx=i;
    cell.draggable=!!images[i];
    if(images[i]){
      cell.innerHTML=`<span class="badge">${i+1}</span><button class="rm" title="移除">×</button><img src="${images[i]}" alt="">`;
      cell.querySelector('.rm').addEventListener('click',e=>{ e.stopPropagation(); images[i]=null; renderGrid(); updatePreview(); });
    }else{
      cell.innerHTML='<span class="plus">+</span>';
    }
    cell.addEventListener('click',()=>{ if(!images[i]||!cell.querySelector('.rm:hover')) triggerSingle(i); });
    // 拖拽交换
    cell.addEventListener('dragstart',e=>{ dragSrc=i; cell.classList.add('dragging'); e.dataTransfer.effectAllowed='move'; });
    cell.addEventListener('dragend',()=>{ dragSrc=null; cell.classList.remove('dragging'); document.querySelectorAll('.cell').forEach(c=>c.classList.remove('drop-target')); });
    cell.addEventListener('dragover',e=>{ if(dragSrc!==null){ e.preventDefault(); cell.classList.add('drop-target'); } });
    cell.addEventListener('dragleave',()=>cell.classList.remove('drop-target'));
    cell.addEventListener('drop',e=>{
      e.preventDefault();
      if(dragSrc!==null && dragSrc!==i){ const t=images[i]; images[i]=images[dragSrc]; images[dragSrc]=t; renderGrid(); updatePreview(); }
    });
    grid.appendChild(cell);
  }
}
function triggerSingle(idx){
  warmHeic(); // 后台预热解码库（Worker 池或主线程），与用户挑文件并行，第一张 HEIC 不再等下载
  const input=document.createElement('input');
  input.type='file'; input.accept='image/*,.heic,.heif';
  input.onchange=()=>{ if(input.files[0]) handleFile(input.files[0],idx); };
  input.click();
}

// ==================== 合成预览 ====================
// 在照片上画 Strava 风格数据卡：标题/日期 + 竖排指标(标签小字+数值大字) + 右下角轨迹缩略图
// 内嵌字体需先加载，canvas 才会真正用它绘制（否则静默回退系统字体）。缓存一次性 Promise。
let _fontsReady=null;
function ensureFontsReady(){
  if(_fontsReady) return _fontsReady;
  const specs=[];
  for(const fam of ['Inter','Oswald','Nunito']) for(const wt of [600,800]) specs.push(`${wt} 40px ${fam}`);
  _fontsReady=(document.fonts&&document.fonts.load)
    ? Promise.all(specs.map(s=>document.fonts.load(s))).catch(()=>{})
    : Promise.resolve();
  return _fontsReady;
}
function drawTextCard(ctx){
  const t=textOverlay;
  const w=ctx.canvas.width,h=ctx.canvas.height;
  // 文字始终排进居中的 1:1 正方形区域（与轨迹叠层同框）。非 1:1 照片在九宫格里只显示中心方形缩略图，
  // 限定到该方形才能保证标题/数据都被一眼看见，且预览与导出一致。
  const S=Math.min(w,h), ox=(w-S)/2, oy=(h-S)/2;
  const op=t.opacity==null?1:t.opacity;
  const items=METRICS.filter(m=>t.metrics[m.key].show && t.metrics[m.key].value.trim())
                     .map(m=>({label:m.label,value:t.metrics[m.key].value.trim()}));
  if(!t.title && !t.date && !items.length) return;
  // 逐行布局（顶对齐）：标签小字 + 数值大字，组间留间距，标签紧贴其数值
  const lines=[];
  if(t.title) lines.push({text:t.title,size:S*0.088,bold:1,gap:0});
  if(t.date)  lines.push({text:t.date,size:S*0.046,dim:1,gap:S*0.012});
  for(const it of items){
    lines.push({text:it.label,size:S*0.043,dim:1,gap:S*0.034});
    lines.push({text:it.value,size:S*0.078,bold:1,gap:S*0.007});
  }
  const pad=S*0.06;
  // 竖向：内容过高时整体等比缩小，塞进方形可用高度
  let totalH=0; for(const ln of lines) totalH+=ln.gap+ln.size;
  const maxH=S-pad*2;
  if(totalH>maxH){ const s=maxH/totalH; for(const ln of lines){ ln.size*=s; ln.gap*=s; } totalH=maxH; }
  ctx.save();
  ctx.textBaseline='top'; ctx.lineJoin='round'; ctx.miterLimit=2;
  const fontOf=ln=>`${ln.bold?800:600} ${Math.round(ln.size)}px ${t.font}`;
  // 横向：量出每行宽度；最宽行超过可用宽则整体再缩，保证左右都不溢出
  let widths=lines.map(ln=>{ ctx.font=fontOf(ln); return ctx.measureText(ln.text).width; });
  const avail=S-pad*2, maxW=widths.length?Math.max(...widths):0;
  if(maxW>avail){ const s=avail/maxW; for(const ln of lines){ ln.size*=s; ln.gap*=s; } widths=widths.map(x=>x*s); totalH=0; for(const ln of lines) totalH+=ln.gap+ln.size; }
  // 位置=文字块贴方形哪侧（恒在方形内），对齐=块内各行排列；最后整体平移到居中方形
  const layout=layoutTextBlockX(widths,{hpos:t.hpos,align:t.align,pad,width:S});
  let y=oy+S-pad-totalH;
  for(let i=0;i<lines.length;i++){
    const ln=lines[i], lx=layout.lines[i], x=ox+lx.x;
    y+=ln.gap;
    ctx.textAlign=lx.textAlign;
    ctx.font=fontOf(ln);
    // 描边+阴影保证任意背景可读，不压暗整张图；颜色/字体/对齐/透明度由用户选取
    ctx.lineWidth=Math.max(2,ln.size*0.1); ctx.strokeStyle=t.strokeColor;
    ctx.shadowColor='rgba(0,0,0,0.5)'; ctx.shadowBlur=S*0.02; ctx.shadowOffsetY=S*0.0025;
    ctx.globalAlpha=op; ctx.strokeText(ln.text,x,y);
    ctx.shadowColor='transparent';
    ctx.fillStyle=t.textColor; ctx.globalAlpha=(ln.dim?0.92:1)*op;
    ctx.fillText(ln.text,x,y);
    y+=ln.size;
  }
  ctx.restore();
}
// 预览格恒显示 1:1 居中裁切（= 朋友圈九宫格网格所见）。不裁切的完整照片在点开的大图（openModal）里看。
function drawCell(ctx,userImg,overlay,idx){
  const cw=ctx.canvas.width,ch=ctx.canvas.height;
  const iw=userImg.naturalWidth||userImg.width, ih=userImg.naturalHeight||userImg.height;
  ctx.clearRect(0,0,cw,ch);
  const side=Math.min(iw,ih), sx=(iw-side)/2, sy=(ih-side)/2;
  ctx.drawImage(userImg,sx,sy,side,side,0,0,cw,ch);
  if(overlay){ ctx.globalAlpha=trackOpacity; ctx.drawImage(overlay,0,0,cw,ch); ctx.globalAlpha=1; }
  if(textOverlay.enabled && idx===textOverlay.cell) drawTextCard(ctx);
}
// 两颗清除按钮只在真的有东西可清时露出：常驻的「清空照片 / 清除轨迹」点下去没反应，会让人以为界面坏了。
// 两颗同装同位，所以显示条件也同一套写法。
function syncClearButtons(){
  $('clearBtn').hidden = !images.some(v=>v);
  $('trackClear').hidden = !trackFiles.length;
}
function updatePreview(){
  const anyFilled=images.some(v=>v), allFilled=images.every(v=>v);
  const filled=images.filter(v=>v).length;
  syncClearButtons();
  $('stageEmpty').style.display = anyFilled ? 'none' : 'grid';
  $('previewGrid').style.display = anyFilled ? 'grid' : 'none';
  $('downloadBtn').disabled=!allFilled;
  // 绿色实心按钮的出现本身编码「可以导出了」，所以只在 9 格全满时挂 primary
  $('downloadBtn').classList.toggle('primary',allFilled);
  $('exportStatus').textContent = allFilled
    ? '发朋友圈时按文件名 1 到 9 的顺序选图，发出来的九宫格就和预览一样'
    : `已上传 ${filled} / 9 张照片`;
  if(!anyFilled) return;
  const grid=$('previewGrid'); grid.innerHTML='';
  for(let i=0;i<9;i++){
    if(images[i]){
      const c=document.createElement('canvas'); c.width=c.height=PREVIEW_SIZE; grid.appendChild(c);
      c.title='查看点开后的大图'; c.addEventListener('click',()=>openModal(i));
      cachedLoadImage(images[i]).then(img=>ensureFontsReady().then(()=>drawCell(c.getContext('2d'),img,overlayCells[i],i)));
    }else{
      const ph=document.createElement('div'); ph.className='ph'; ph.textContent='?'; grid.appendChild(ph);
    }
  }
}
// 点预览格 → 弹出该格「完整图」，还原朋友圈点进这张图看到的样子（复用导出的高清合成，保持/裁切两种比例都如实呈现）
function openModal(idx){
  if(!images[idx]) return;
  showBusy('正在生成大图…','export');
  compositeHighRes(idx).then(cv=>{
    const mc=$('modalCanvas'); mc.width=cv.width; mc.height=cv.height;
    mc.getContext('2d').drawImage(cv,0,0);
    $('modalCap').textContent = cropMode==='keep'
      ? '点开后看到的完整照片。导出的文件就是这个比例，没有裁切。'
      : '点开后和小图一样是正方形。导出的文件就是这个正方形。';
    $('modal').hidden=false;
  }).finally(()=>hideBusy('export'));
}
function closeModal(){ $('modal').hidden=true; const mc=$('modalCanvas'); mc.width=mc.height=0; }

// ==================== 高清合成 + 导出 ====================
async function compositeHighRes(idx){
  if(textOverlay.enabled && idx===textOverlay.cell) await ensureFontsReady();
  const img=await loadImage(images[idx]);
  const iw=img.naturalWidth,ih=img.naturalHeight;
  const c=document.createElement('canvas'); const ctx=c.getContext('2d');
  const overlay=overlayCells[idx];
  if(cropMode==='keep'){
    c.width=iw;c.height=ih; ctx.drawImage(img,0,0,iw,ih);
    if(overlay){ const side=Math.min(iw,ih); ctx.globalAlpha=trackOpacity; ctx.drawImage(overlay,(iw-side)/2,(ih-side)/2,side,side); ctx.globalAlpha=1; }
  }else{
    const side=Math.min(iw,ih), sx=(iw-side)/2, sy=(ih-side)/2;
    c.width=c.height=side; ctx.drawImage(img,sx,sy,side,side,0,0,side,side);
    if(overlay){ ctx.globalAlpha=trackOpacity; ctx.drawImage(overlay,0,0,side,side); ctx.globalAlpha=1; }
  }
  if(textOverlay.enabled && idx===textOverlay.cell) drawTextCard(ctx);
  return c;
}
function canvasToBytes(canvas){
  return new Promise(res=>canvas.toBlob(b=>b.arrayBuffer().then(a=>res(new Uint8Array(a))),'image/jpeg',0.92));
}
// 合成期间 openModal 也走 'export' 挂载点，它先结束时会把按钮外观恢复成可点，
// 所以并发防护靠这个标志，而不是靠按钮的 disabled 外观 —— 否则会导出两份 ZIP。
let exporting=false;
async function doDownload(){
  if(exporting) return;
  if(!images.every(v=>v)) return;
  exporting=true;
  showBusy('正在合成 9 张图片…','export');
  try{
    const files=[];
    for(let i=0;i<9;i++){
      const canvas=await compositeHighRes(i);
      files.push({name:`${i+1}.jpg`,data:await canvasToBytes(canvas)});
    }
    const zip=buildStoreZip(files);
    const blob=new Blob([zip],{type:'application/zip'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob); a.download='轨迹九宫格.zip';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  }finally{ exporting=false; hideBusy('export'); }
}

// ==================== UI 辅助 ====================
// busy 提示就近显示：where 取 'photo'（照片卡，默认）/ 'track'（轨迹卡）/ 'export'（导出按钮内）
// 挂载点写成单一映射表，show/hide 都从表里取；表里没有的 where 直接不动 DOM，
// 免得打错的挂载点名落到照片卡上留一个永远转不完的 spinner。
const BUSY_MOUNTS={
  photo:  {box:'busy',       text:'busyText'},
  track:  {box:'busyTrack',  text:'busyTrackText'},
  export: {box:'busyExport', text:'busyExportText', label:'downloadLabel'},
};
function showBusy(text, where='photo'){
  const m=BUSY_MOUNTS[where]; if(!m) return;
  $(m.text).textContent=text;
  $(m.box).classList.add('show');
  if(m.label) $(m.label).style.display='none';   // 按钮内只留 spinner + 提示语
}
function hideBusy(where='photo'){
  const m=BUSY_MOUNTS[where]; if(!m) return;
  $(m.box).classList.remove('show');
  if(m.label) $(m.label).style.display='';
}

function fillMetricsFromTrack(pts){
  const set=(k,v)=>{ textOverlay.metrics[k].value=v||''; const inp=document.querySelector(`.mv[data-k="${k}"]`); if(inp) inp.value=v||''; };
  const km=trackDistanceKm(pts); set('distance', km>0?km.toFixed(2)+' 公里':'');
  set('duration', formatDuration(trackDurationSec(pts))||'');
  const v=avgSpeedKmh(pts); set('speed', v?v.toFixed(1)+' km/h':'');
  const p=paceSecPerKm(pts); set('pace', p?formatPace(p)+' /km':'');
  const e=elevationGainM(pts); set('elevation', e!=null?e+' 米':'');
}
// 错误行只描述最近一次导入的结果：导入开始与清除轨迹时都要回到干净状态，
// 否则红字会指着一个已经不存在的导入动作。
function clearTrackError(){
  const err=$('trackError');
  err.textContent=''; err.classList.remove('show');
}
async function loadTrackFiles(files){
  clearTrackError();
  showBusy('正在读取轨迹文件…','track');
  try{
    const failed=[]; let added=0;
    for(const file of files){
      // 单个文件解析抛异常（如截断的 FIT 让 parseFIT 越界读取）只算这一个失败，
      // 其余文件照常入列 —— 静默降级，不让一个坏文件把整批导入连带取消。
      let r=null;
      try{ r=await parseTrackFile(file); }catch(_){ r=null; }
      if(r){ trackFiles.push({name:file.name,format:r.format,points:r.points}); added++; }
      else failed.push(file.name);
    }
    if(failed.length){
      const err=$('trackError');
      err.textContent='这些文件没能读出轨迹：'+failed.join('、')+'。请确认它们是 GPX / KML / TCX / FIT / GeoJSON 轨迹文件。';
      err.classList.add('show');
    }
    if(added) recomputeTrack();
  }finally{ hideBusy('track'); }
}
function recomputeTrack(){
  trackPoints = trackFiles.length ? trackFiles.flatMap(f=>f.points) : null;
  if(!trackPoints){ clearTrack(); return; }
  $('trackFileCount').textContent=trackFiles.length;
  $('trackPts').textContent=trackPoints.length;
  $('trackBody').classList.add('show');
  renderFileList();
  fillMetricsFromTrack(trackPoints);
  rebuildOverlay(); renderTrackThumb(); updatePreview();
}
function escHtml(s){ return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function renderFileList(){
  const el=$('fileList'); el.innerHTML='';
  trackFiles.forEach((f,i)=>{
    const row=document.createElement('div'); row.className='file-row';
    row.innerHTML=`<span class="seq">${i+1}</span><span class="fname">${escHtml(f.name)}</span>`+
      `<span class="fmeta">${f.format}·${f.points.length}</span>`+
      `<button data-act="up" data-i="${i}" title="上移">↑</button>`+
      `<button data-act="down" data-i="${i}" title="下移">↓</button>`+
      `<button data-act="del" data-i="${i}" title="移除">×</button>`;
    el.appendChild(row);
  });
}
function trackFileAction(act,i){
  if(act==='del') trackFiles.splice(i,1);
  else if(act==='up'&&i>0) [trackFiles[i-1],trackFiles[i]]=[trackFiles[i],trackFiles[i-1]];
  else if(act==='down'&&i<trackFiles.length-1) [trackFiles[i+1],trackFiles[i]]=[trackFiles[i],trackFiles[i+1]];
  recomputeTrack();
}
function clearTrack(){
  trackFiles=[]; trackPoints=null; overlayCells=new Array(9).fill(null);
  $('trackBody').classList.remove('show');
  clearTrackError();
  updatePreview();
}

// ==================== 事件绑定 ====================
function bindDrop(el,accept,onFiles){
  el.addEventListener('dragenter',e=>{e.preventDefault();el.classList.add('over');});
  el.addEventListener('dragover',e=>{e.preventDefault();});
  el.addEventListener('dragleave',e=>{e.preventDefault();el.classList.remove('over');});
  el.addEventListener('drop',e=>{e.preventDefault();el.classList.remove('over');
    const fs=Array.from(e.dataTransfer.files).filter(accept); if(fs.length) onFiles(fs);});
}
function init(){
  // 色板
  const sw=$('swatches');
  SWATCH_COLORS.forEach(col=>{
    const d=document.createElement('div'); d.className='swatch'; d.style.background=col; d.dataset.col=col;
    // 所有改色路径都统一走原生 input 的 input 事件：hex 灰字、取色器色块、预览各自监听同一个事件
    d.addEventListener('click',()=>{ const pick=$('trackColor'); pick.value=col; pick.dispatchEvent(new Event('input',{bubbles:true})); });
    sw.appendChild(d);
  });
  syncSwatch();

  // 轨迹上传
  $('trackDrop').addEventListener('click',()=>$('trackInput').click());
  $('trackInput').addEventListener('change',e=>{ if(e.target.files.length) loadTrackFiles(Array.from(e.target.files)); e.target.value=''; });
  bindDrop($('trackDrop'),f=>/\.(gpx|kml|geojson|json|tcx|xml|csv|txt|fit)$/i.test(f.name),fs=>loadTrackFiles(fs));
  $('fileList').addEventListener('click',e=>{ const b=e.target.closest('button[data-act]'); if(b) trackFileAction(b.dataset.act,+b.dataset.i); });
  bindColorDisplay('trackColor','trackColorHex',()=>{ syncSwatch(); rebuildOverlay(); renderTrackThumb(); updatePreview(); });
  bindColorDisplay('textColorPick','textColorHex',v=>{ textOverlay.textColor=v; updatePreview(); });
  bindColorDisplay('strokeColorPick','strokeColorHex',v=>{ textOverlay.strokeColor=v; updatePreview(); });
  bindRangeNumber('trackWidth','trackWidthV',debounce(()=>{ rebuildOverlay(); renderTrackThumb(); updatePreview(); },120));
  bindRangeNumber('trackOpacity','trackOpacityV',()=>{ trackOpacity=+$('trackOpacity').value/100; renderTrackThumb(); updatePreview(); });
  $('trackClear').addEventListener('click',clearTrack);

  // 照片
  $('batchBtn').addEventListener('click',()=>{ warmHeic(); $('batchInput').click(); });
  $('batchInput').addEventListener('change',e=>{ fillFrom(Array.from(e.target.files)); e.target.value=''; });
  $('clearBtn').addEventListener('click',()=>{ images.fill(null); imageCache.clear(); renderGrid(); updatePreview(); });
  bindDrop($('grid9'),f=>f.type.startsWith('image/')||/\.(heic|heif|jpg|jpeg|png|webp)$/i.test(f.name),fs=>fillFrom(fs));

  // 裁切模式
  $('modeCrop').addEventListener('click',()=>setMode('crop'));
  $('modeKeep').addEventListener('click',()=>setMode('keep'));

  $('downloadBtn').addEventListener('click',doDownload);

  // 文字标注：迷你 3×3 选格器，格子位置本身就说明文字会落在九宫格哪一格
  const cp=$('cellPick');
  const syncCellPick=()=>{
    cp.querySelectorAll('button').forEach((b,i)=>{
      const on=i===textOverlay.cell;
      b.classList.toggle('on',on);
      // 选中态只有反白是视觉信号，读屏软件靠 aria-pressed 才能报出「第 N 格已选中」
      b.setAttribute('aria-pressed',on?'true':'false');
    });
    cp.classList.toggle('off',!textOverlay.enabled);
  };
  for(let i=0;i<9;i++){
    const b=document.createElement('button');
    b.type='button'; b.textContent=i+1;
    b.setAttribute('aria-label',`第 ${i+1} 格`);
    b.addEventListener('click',()=>{ textOverlay.cell=i; syncText(); });
    cp.appendChild(b);
  }
  const mg=$('metricsGrid');
  METRICS.forEach(m=>{
    const row=document.createElement('label'); row.className='metric-row';
    row.innerHTML=`<input type="checkbox" data-k="${m.key}"><span class="ml">${m.label}</span><input type="text" class="mv" data-k="${m.key}" placeholder="导入轨迹后自动填">`;
    mg.appendChild(row);
  });
  mg.querySelectorAll('input[type=checkbox]').forEach(cb=>{ cb.checked=textOverlay.metrics[cb.dataset.k].show; });
  const syncText=()=>{
    textOverlay.enabled=$('textEnable').checked;
    textOverlay.title=$('textTitle').value;
    textOverlay.date=$('textDate').value;
    textOverlay.font=$('textFont').value; textOverlay.align=$('textAlign').value; textOverlay.hpos=$('textHpos').value;
    textOverlay.opacity=+$('textOpacity').value/100;
    mg.querySelectorAll('input[type=checkbox]').forEach(cb=>{ textOverlay.metrics[cb.dataset.k].show=cb.checked; });
    mg.querySelectorAll('.mv').forEach(inp=>{ textOverlay.metrics[inp.dataset.k].value=inp.value; });
    $('textFields').classList.toggle('show',textOverlay.enabled);
    syncCellPick();
    updatePreview();
  };
  // 对齐选项随位置联动：靠左→左对齐/居中，居中→居中，靠右→右对齐/居中
  // （只留下不会把文字推出图、且好看的组合）
  const ALIGN_BY_HPOS={ left:[['left','左对齐'],['center','居中']], center:[['center','居中']], right:[['right','右对齐'],['center','居中']] };
  const refreshAlignOptions=(desired)=>{
    const opts=ALIGN_BY_HPOS[$('textHpos').value]||ALIGN_BY_HPOS.left;
    const want=desired??$('textAlign').value;
    const keep=opts.some(o=>o[0]===want)?want:opts[0][0];
    $('textAlign').innerHTML=opts.map(([v,l])=>`<option value="${v}"${v===keep?' selected':''}>${l}</option>`).join('');
  };
  ['textEnable','textTitle','textDate','textFont','textAlign'].forEach(id=>{ $(id).addEventListener('input',syncText); $(id).addEventListener('change',syncText); });
  bindRangeNumber('textOpacity','textOpacityV',syncText);
  $('textHpos').addEventListener('change',()=>{ refreshAlignOptions(); syncText(); });
  mg.addEventListener('input',syncText); mg.addEventListener('change',syncText);

  // 完整图 modal 关闭
  $('modalBackdrop').addEventListener('click',closeModal);
  $('modalClose').addEventListener('click',closeModal);
  document.addEventListener('keydown',e=>{ if(e.key==='Escape' && !$('modal').hidden) closeModal(); });

  $('textHpos').value=textOverlay.hpos; refreshAlignOptions(textOverlay.align);
  syncCellPick();
  ensureFontsReady();
  // setMode 里已经调了 updatePreview()，导出方式辅注、状态行、预览格在这一步一并初始化
  renderGrid(); setMode(cropMode);
}
function setMode(m){
  cropMode=m;
  $('modeCrop').classList.toggle('on',m==='crop');
  $('modeKeep').classList.toggle('on',m==='keep');
  $('segNote').textContent = m==='keep'
    ? '照片不裁切，点开大图是完整照片；九宫格小图仍是正方形'
    : '每张照片居中裁成正方形，点开大图也是正方形';
  updatePreview();
}
function syncSwatch(){
  const cur=$('trackColor').value.toLowerCase();
  document.querySelectorAll('.swatch').forEach(s=>s.classList.toggle('on',s.dataset.col.toLowerCase()===cur));
}
function debounce(fn,d){ let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a),d); }; }
// slider ↔ 数值框 双向联动：拖动或输入都同步另一侧，数值夹在 min/max 内，便于精确增量调整
function bindRangeNumber(rangeId,numId,onChange){
  const r=$(rangeId), n=$(numId);
  const clamp=v=>Math.min(+r.max,Math.max(+r.min,v));
  r.addEventListener('input',()=>{ n.value=r.value; onChange(+r.value); });
  n.addEventListener('input',()=>{ const v=parseFloat(n.value); if(!isNaN(v)){ r.value=clamp(v); onChange(+r.value); } });
  n.addEventListener('change',()=>{ let v=parseFloat(n.value); if(isNaN(v)) v=+r.value; v=clamp(v); n.value=v; r.value=v; onChange(+r.value); });
}
// 颜色状态 → 只读 hex 灰字。改色的唯一入口是取色器弹层，这里只负责显示当前值。
function bindColorDisplay(pickId,hexId,apply){
  const pick=$(pickId), out=$(hexId);
  const show=()=>{ out.textContent=String(pick.value||'').toUpperCase(); };
  pick.addEventListener('input',()=>{ show(); apply(pick.value); });
  show();
}

init();

/* ==================== 自定义取色器 ====================
   遍历页面上的 input[type=color] 自动接管：隐藏原生控件、插入色块按钮、
   点击打开自绘弹层。原生 input 保留为状态载体，input / change 事件照常派发。 */
(() => {
  const SV_W = 236, SV_H = 160, HUE_W = 236, HUE_H = 12;
  const state = {
    popup: null,
    svCanvas: null, svCtx: null, svCursor: null,
    hueCanvas: null, hueCtx: null, hueCursor: null,
    swatchPreview: null,
    modeTabs: null,
    inputsWrap: null,
    eyedropperBtn: null,
    targetInput: null,
    swatch: null,
    mode: 'hex',
    currentRgb: { r: 0, g: 0, b: 0 },
    currentHsv: { h: 0, s: 0, v: 0 },
    dragging: null,
    open: false,
  };

  function readSavedMode(){
    try { const v = localStorage.getItem('colorPickerMode'); if(v==='hex'||v==='rgb'||v==='hsl') return v; } catch(_){}
    return 'hex';
  }

  function buildPopup(){
    const popup = document.createElement('div');
    popup.className = 'cp-popup';
    popup.setAttribute('role','dialog');
    popup.setAttribute('aria-label','颜色选择器');
    popup.hidden = true;
    popup.innerHTML =
      '<div class="cp-sv"><canvas class="cp-sv-canvas"></canvas><div class="cp-sv-cursor"></div></div>' +
      '<div class="cp-hue"><canvas class="cp-hue-canvas"></canvas><div class="cp-hue-cursor"></div></div>' +
      '<div class="cp-tools">' +
        '<button type="button" class="cp-eyedropper" title="吸管取色" aria-label="吸管取色">' +
          '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" ' +
          'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<path d="M10.5 2.5a2 2 0 0 1 3 3L11 8l-3-3 2.5-2.5Z"/>' +
          '<path d="M8 5 2.8 10.2a1.8 1.8 0 0 0-.5 1L2 13.2a.7.7 0 0 0 .8.8l2-.3a1.8 1.8 0 0 0 1-.5L11 8"/>' +
          '</svg></button>' +
        '<div class="cp-swatch-preview" aria-hidden="true"></div>' +
      '</div>' +
      '<div class="cp-seg cp-mode-tabs" role="radiogroup" aria-label="颜色表达模式">' +
        '<label class="cp-seg-opt"><input type="radio" name="cp-mode" value="hex">HEX</label>' +
        '<label class="cp-seg-opt"><input type="radio" name="cp-mode" value="rgb">RGB</label>' +
        '<label class="cp-seg-opt"><input type="radio" name="cp-mode" value="hsl">HSL</label>' +
      '</div>' +
      '<div class="cp-inputs"></div>';
    document.body.appendChild(popup);

    state.popup = popup;
    state.svCanvas = popup.querySelector('.cp-sv-canvas');
    state.svCanvas.width = SV_W; state.svCanvas.height = SV_H;
    state.svCtx = state.svCanvas.getContext('2d');
    state.svCursor = popup.querySelector('.cp-sv-cursor');
    state.hueCanvas = popup.querySelector('.cp-hue-canvas');
    state.hueCanvas.width = HUE_W; state.hueCanvas.height = HUE_H;
    state.hueCtx = state.hueCanvas.getContext('2d');
    state.hueCursor = popup.querySelector('.cp-hue-cursor');
    state.swatchPreview = popup.querySelector('.cp-swatch-preview');
    state.modeTabs = popup.querySelector('.cp-mode-tabs');
    state.inputsWrap = popup.querySelector('.cp-inputs');
    state.eyedropperBtn = popup.querySelector('.cp-eyedropper');

    // 弹层内部的点击不冒泡到 document，避免被外部点击处理器当成"点到外面"而关闭
    popup.addEventListener('mousedown', (e) => {
      if (e.target === state.svCanvas || e.target === state.hueCanvas) return;
      // 输入框照常获得焦点，只拦冒泡
      e.stopPropagation();
    });

    // 饱和度/明度面板拖拽
    const onSvPointer = (clientX, clientY) => {
      const rect = state.svCanvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
      const s = rect.width > 0 ? x / rect.width : 0;
      const v = rect.height > 0 ? 1 - y / rect.height : 1;
      syncFromHsv({ h: state.currentHsv.h, s, v });
    };
    state.svCanvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      state.dragging = 'sv';
      onSvPointer(e.clientX, e.clientY);
    });

    // 色相条拖拽
    const onHuePointer = (clientX) => {
      const rect = state.hueCanvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
      const h = rect.width > 0 ? (x / rect.width) * 360 : 0;
      const clampedH = h >= 360 ? 359.999 : h;
      syncFromHsv({ h: clampedH, s: state.currentHsv.s, v: state.currentHsv.v });
    };
    state.hueCanvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      state.dragging = 'hue';
      onHuePointer(e.clientX);
    });

    document.addEventListener('mousemove', (e) => {
      if (state.dragging === 'sv') onSvPointer(e.clientX, e.clientY);
      else if (state.dragging === 'hue') onHuePointer(e.clientX);
    });
    document.addEventListener('mouseup', () => { state.dragging = null; });

    // 模式分段切换
    state.modeTabs.addEventListener('change', (e) => {
      const r = e.target;
      if (r && r.name === 'cp-mode') setPickerMode(r.value);
    });

    // 吸管（仅 Chromium 系支持 EyeDropper API，不支持时整颗按钮隐藏）
    if ('EyeDropper' in window) {
      state.eyedropperBtn.style.display = '';
      state.eyedropperBtn.addEventListener('click', async () => {
        try {
          const result = await new window.EyeDropper().open();
          const rgb = parseHex(result.sRGBHex);
          syncFromRgb(rgb);
        } catch (_) { /* 用户取消或错误：安静返回 */ }
      });
    } else {
      state.eyedropperBtn.style.display = 'none';
    }

    // 点击弹层外部或按 ESC 关闭
    document.addEventListener('mousedown', (e) => {
      if (!state.open) return;
      if (state.popup.contains(e.target)) return;
      if (e.target.closest && e.target.closest('.cp-swatch')) return;
      closePicker(true);
    });
    document.addEventListener('keydown', (e) => {
      if (state.open && e.key === 'Escape') { e.preventDefault(); closePicker(true); }
    });
    window.addEventListener('resize', () => { if (state.open) positionPopup(); });
    window.addEventListener('scroll', () => { if (state.open) positionPopup(); }, true);
  }

  function ensurePopup(){ if (!state.popup) buildPopup(); }

  function drawSvPanel(){
    const ctx = state.svCtx;
    const pure = hsvToRgb(state.currentHsv.h, 1, 1);
    ctx.fillStyle = 'rgb(' + pure.r + ',' + pure.g + ',' + pure.b + ')';
    ctx.fillRect(0, 0, SV_W, SV_H);
    const gradS = ctx.createLinearGradient(0, 0, SV_W, 0);
    gradS.addColorStop(0, 'rgba(255,255,255,1)');
    gradS.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradS;
    ctx.fillRect(0, 0, SV_W, SV_H);
    const gradV = ctx.createLinearGradient(0, 0, 0, SV_H);
    gradV.addColorStop(0, 'rgba(0,0,0,0)');
    gradV.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = gradV;
    ctx.fillRect(0, 0, SV_W, SV_H);
  }

  function drawHueBar(){
    const ctx = state.hueCtx;
    const grad = ctx.createLinearGradient(0, 0, HUE_W, 0);
    grad.addColorStop(0, 'rgb(255,0,0)');
    grad.addColorStop(1/6, 'rgb(255,255,0)');
    grad.addColorStop(2/6, 'rgb(0,255,0)');
    grad.addColorStop(3/6, 'rgb(0,255,255)');
    grad.addColorStop(4/6, 'rgb(0,0,255)');
    grad.addColorStop(5/6, 'rgb(255,0,255)');
    grad.addColorStop(1, 'rgb(255,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, HUE_W, HUE_H);
  }

  function updateCursors(){
    const svRect = state.svCanvas.getBoundingClientRect();
    const hueRect = state.hueCanvas.getBoundingClientRect();
    const svW = svRect.width || SV_W;
    const svH = svRect.height || SV_H;
    const hueW = hueRect.width || HUE_W;
    state.svCursor.style.left = (state.currentHsv.s * svW) + 'px';
    state.svCursor.style.top = ((1 - state.currentHsv.v) * svH) + 'px';
    state.hueCursor.style.left = ((state.currentHsv.h / 360) * hueW) + 'px';
  }

  function updateSwatchPreview(){
    const hex = formatHex(state.currentRgb.r, state.currentRgb.g, state.currentRgb.b);
    state.swatchPreview.style.background = hex;
  }

  function renderMode(){
    state.modeTabs.querySelectorAll('.cp-seg-opt').forEach(opt => {
      const radio = opt.querySelector('input[type=radio]');
      if (radio.value === state.mode) { opt.classList.add('on'); radio.checked = true; }
      else { opt.classList.remove('on'); radio.checked = false; }
    });
    const wrap = state.inputsWrap;
    wrap.innerHTML = '';
    if (state.mode === 'hex') {
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.maxLength = 7;
      inp.className = 'cp-hex-input';
      inp.setAttribute('aria-label', 'HEX 颜色值');
      inp.value = formatHex(state.currentRgb.r, state.currentRgb.g, state.currentRgb.b);
      inp.addEventListener('input', () => {
        let v = inp.value.trim();
        if (v && v[0] !== '#') v = '#' + v;
        try {
          const rgb = parseHex(v);
          inp.classList.remove('cp-invalid');
          syncFromRgb(rgb, { skipInputs: true });
        } catch (_) {
          inp.classList.add('cp-invalid');
        }
      });
      inp.addEventListener('blur', () => {
        inp.value = formatHex(state.currentRgb.r, state.currentRgb.g, state.currentRgb.b);
        inp.classList.remove('cp-invalid');
      });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
      wrap.appendChild(inp);
    } else if (state.mode === 'rgb') {
      ['R','G','B'].forEach((label, i) => {
        const key = ['r','g','b'][i];
        const g = document.createElement('div');
        g.className = 'cp-input-group';
        const lab = document.createElement('label');
        lab.textContent = label;
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.min = '0'; inp.max = '255'; inp.step = '1';
        inp.setAttribute('aria-label', label + ' 分量');
        inp.value = state.currentRgb[key];
        inp.dataset.channel = key;
        inp.addEventListener('input', () => {
          let n = parseFloat(inp.value);
          if (!Number.isFinite(n)) return;
          n = Math.max(0, Math.min(255, Math.round(n)));
          const rgb = { r: state.currentRgb.r, g: state.currentRgb.g, b: state.currentRgb.b };
          rgb[key] = n;
          syncFromRgb(rgb, { skipInputs: true });
        });
        g.appendChild(lab); g.appendChild(inp); wrap.appendChild(g);
      });
    } else {
      const hsl0 = rgbToHsl(state.currentRgb.r, state.currentRgb.g, state.currentRgb.b);
      ['H','S','L'].forEach((label, i) => {
        const key = ['h','s','l'][i];
        const g = document.createElement('div');
        g.className = 'cp-input-group';
        const lab = document.createElement('label');
        lab.textContent = label;
        const inp = document.createElement('input');
        inp.type = 'number'; inp.step = '1';
        if (key === 'h') { inp.min = '0'; inp.max = '359'; }
        else { inp.min = '0'; inp.max = '100'; }
        inp.setAttribute('aria-label', label + ' 分量');
        inp.value = hsl0[key];
        inp.dataset.channel = key;
        inp.addEventListener('input', () => {
          let n = parseFloat(inp.value);
          if (!Number.isFinite(n)) return;
          const cur = rgbToHsl(state.currentRgb.r, state.currentRgb.g, state.currentRgb.b);
          cur[key] = n;
          const rgb = hslToRgb(cur.h, cur.s, cur.l);
          if (key === 'h') state.currentHsv.h = ((n % 360) + 360) % 360;
          syncFromRgb(rgb, { skipInputs: true });
        });
        g.appendChild(lab); g.appendChild(inp); wrap.appendChild(g);
      });
    }
  }

  function updateInputs(){
    const wrap = state.inputsWrap;
    if (state.mode === 'hex') {
      const inp = wrap.querySelector('input');
      if (inp && document.activeElement !== inp) {
        inp.value = formatHex(state.currentRgb.r, state.currentRgb.g, state.currentRgb.b);
        inp.classList.remove('cp-invalid');
      }
    } else if (state.mode === 'rgb') {
      wrap.querySelectorAll('input').forEach(inp => {
        if (document.activeElement === inp) return;
        inp.value = state.currentRgb[inp.dataset.channel];
      });
    } else {
      const hsl = rgbToHsl(state.currentRgb.r, state.currentRgb.g, state.currentRgb.b);
      wrap.querySelectorAll('input').forEach(inp => {
        if (document.activeElement === inp) return;
        inp.value = hsl[inp.dataset.channel];
      });
    }
  }

  function applyState(opts){
    const skipInputs = opts && opts.skipInputs;
    drawSvPanel();
    updateCursors();
    updateSwatchPreview();
    if (!skipInputs) updateInputs();
    const hex = formatHex(state.currentRgb.r, state.currentRgb.g, state.currentRgb.b);
    if (state.swatch) state.swatch.style.background = hex;
    if (state.targetInput) {
      state.targetInput.value = hex;
      state.targetInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function syncFromRgb(rgb, opts){
    const r = Math.max(0, Math.min(255, Math.round(rgb.r)));
    const g = Math.max(0, Math.min(255, Math.round(rgb.g)));
    const b = Math.max(0, Math.min(255, Math.round(rgb.b)));
    state.currentRgb = { r, g, b };
    const hsv = rgbToHsv(r, g, b);
    if (hsv.s > 0) state.currentHsv.h = hsv.h;
    state.currentHsv.s = hsv.s;
    state.currentHsv.v = hsv.v;
    applyState(opts);
  }

  function syncFromHsv(hsv, opts){
    const h = ((hsv.h % 360) + 360) % 360;
    const s = Math.max(0, Math.min(1, hsv.s));
    const v = Math.max(0, Math.min(1, hsv.v));
    state.currentHsv = { h, s, v };
    state.currentRgb = hsvToRgb(h, s, v);
    applyState(opts);
  }

  function setPickerMode(mode){
    if (mode !== 'hex' && mode !== 'rgb' && mode !== 'hsl') return;
    state.mode = mode;
    try { localStorage.setItem('colorPickerMode', mode); } catch (_) {}
    renderMode();
  }

  function positionPopup(){
    const popup = state.popup;
    const swatch = state.swatch;
    if (!swatch) return;
    const rect = swatch.getBoundingClientRect();
    popup.style.left = '0px'; popup.style.top = '0px';
    const popW = popup.offsetWidth;
    const popH = popup.offsetHeight;
    const gap = 6;
    const vw = window.innerWidth, vh = window.innerHeight;
    let left = rect.left + window.scrollX;
    let top = rect.bottom + window.scrollY + gap;
    if (left - window.scrollX + popW > vw - 8) {
      left = rect.right + window.scrollX - popW;
    }
    if (left - window.scrollX < 8) left = window.scrollX + 8;
    if (top - window.scrollY + popH > vh - 8) {
      const above = rect.top + window.scrollY - popH - gap;
      if (above - window.scrollY > 8) top = above;
    }
    popup.style.left = left + 'px';
    popup.style.top = top + 'px';
  }

  function openPicker(targetInput, swatch){
    ensurePopup();
    state.targetInput = targetInput;
    state.swatch = swatch;
    state.open = true;
    state.mode = readSavedMode();
    let rgb;
    try { rgb = parseHex(targetInput.value); } catch (_) { rgb = { r: 0, g: 0, b: 0 }; }
    state.currentRgb = { r: rgb.r, g: rgb.g, b: rgb.b };
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    state.currentHsv = { h: hsv.h, s: hsv.s, v: hsv.v };
    state.popup.hidden = false;
    renderMode();
    drawHueBar();
    drawSvPanel();
    positionPopup();
    updateCursors();
    updateSwatchPreview();
  }

  function closePicker(commit){
    if (!state.open) return;
    const doCommit = commit !== false;
    state.popup.hidden = true;
    state.open = false;
    const t = state.targetInput;
    state.targetInput = null;
    state.swatch = null;
    state.dragging = null;
    if (doCommit && t) {
      t.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function initColorPickers(){
    document.querySelectorAll('input[type=color]').forEach(input => {
      if (input.dataset.cpWired === '1') return;
      const id = input.id;
      input.dataset.cpWired = '1';
      input.classList.add('native-color-hidden');
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'cp-swatch';
      swatch.dataset.cpTarget = id;
      swatch.style.background = input.value;
      const aria = input.getAttribute('aria-label');
      swatch.setAttribute('aria-label', (aria || id) + ' 选色');
      // 轨迹颜色行里它挨着预设色块，title 说清它是「点开挑任意颜色」而不是第 8 个预设
      swatch.title = '挑任意颜色';
      swatch.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (state.open && state.targetInput === input) { closePicker(true); return; }
        if (state.open) closePicker(true);
        openPicker(input, swatch);
      });
      input.parentNode.insertBefore(swatch, input);
      // 页面其它代码（如点预设色板）直接改 input.value 时，同步色块按钮的底色
      input.addEventListener('input', () => { swatch.style.background = input.value; });
    });
  }

  initColorPickers();
  window.__cpInit = initColorPickers;
  window.__cpOpen = openPicker;
  window.__cpClose = closePicker;
  window.__cpSetMode = setPickerMode;
})();
