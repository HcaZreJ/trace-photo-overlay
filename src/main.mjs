/* ============================================================
 * 轨迹照片九宫格 — 界面与浏览器侧逻辑（纯前端，无后端，无埋点，无水印）
 * 几何 / 指标 / 轨迹解析 / ZIP 打包 / 颜色互转的纯函数从 src/core 与 src/parse 导入，
 * 浏览器与 Node 测试共用同一份实现。
 * ============================================================ */

import {
  trackDistanceKm, trackDurationSec, avgSpeedKmh, paceSecPerKm, elevationGainM,
  formatDuration, formatPace,
} from "./core/metrics.mjs";
import { buildStoreZip } from "./core/zip.mjs";
import { parseHex, formatHex, rgbToHsl, hslToRgb, rgbToHsv, hsvToRgb } from "./core/color.mjs";
import { parseTrackFile } from "./parse/index.mjs";
import { rebuildOverlay } from "./render/track-overlay.mjs";
import { renderTrackThumb } from "./render/track-thumb.mjs";
import { ensureFontsReady } from "./render/text-card.mjs";
import { drawCell, compositeHighRes, canvasToBytes } from "./render/composite.mjs";
import { warmHeic } from "./photo/decode.mjs";
import { loadImage, cachedLoadImage, handleFile, fillFrom } from "./photo/load.mjs";
import { state, PREVIEW_SIZE, SWATCH_COLORS, METRICS } from "./ui/state.mjs";
import { $, debounce, escHtml, bindDrop } from "./ui/dom.mjs";
import { showBusy, hideBusy } from "./ui/busy.mjs";
import { bindRangeNumber, bindColorDisplay, syncSwatch } from "./ui/controls.mjs";
// 自定义取色器靠 import 的副作用接管页面上的 input[type=color]，并挂上 window.__cp* 全局口
import "./ui/color-picker/index.mjs";

// ==================== 轨迹渲染的取值口 ====================
// 渲染层从参数取颜色与线宽，这里是唯一从控件读它们的地方。
function repaintOverlay(){ state.overlayCells = rebuildOverlay(state.trackPoints,$('trackColor').value,+$('trackWidth').value); }
function repaintThumb(){ renderTrackThumb($('trackThumb'),state.trackPoints,$('trackColor').value,+$('trackWidth').value,state.trackOpacity); }

// ==================== 照片入格的注入点 ====================
// 照片层不碰界面 DOM：照片数组与三处界面反馈（提示、刷新、收尾）在这里注入。
const photoHooks = {
  images: state.images,
  onProgress: text => showBusy(text,'photo'),
  onFilled: () => { renderGrid(); updatePreview(); },
  onSettled: () => hideBusy('photo'),
};

// ==================== 九宫格渲染 + 原生拖拽交换 ====================
let dragSrc=null;
function renderGrid(){
  const grid=$('grid9'); grid.innerHTML='';
  for(let i=0;i<9;i++){
    const cell=document.createElement('div');
    cell.className='cell'+(state.images[i]?' filled':'');
    cell.dataset.idx=i;
    cell.draggable=!!state.images[i];
    if(state.images[i]){
      cell.innerHTML=`<span class="badge">${i+1}</span><button class="rm" title="移除">×</button><img src="${state.images[i]}" alt="">`;
      cell.querySelector('.rm').addEventListener('click',e=>{ e.stopPropagation(); state.images[i]=null; renderGrid(); updatePreview(); });
    }else{
      cell.innerHTML='<span class="plus">+</span>';
    }
    cell.addEventListener('click',()=>{ if(!state.images[i]||!cell.querySelector('.rm:hover')) triggerSingle(i); });
    // 拖拽交换
    cell.addEventListener('dragstart',e=>{ dragSrc=i; cell.classList.add('dragging'); e.dataTransfer.effectAllowed='move'; });
    cell.addEventListener('dragend',()=>{ dragSrc=null; cell.classList.remove('dragging'); document.querySelectorAll('.cell').forEach(c=>c.classList.remove('drop-target')); });
    cell.addEventListener('dragover',e=>{ if(dragSrc!==null){ e.preventDefault(); cell.classList.add('drop-target'); } });
    cell.addEventListener('dragleave',()=>cell.classList.remove('drop-target'));
    cell.addEventListener('drop',e=>{
      e.preventDefault();
      if(dragSrc!==null && dragSrc!==i){ const t=state.images[i]; state.images[i]=state.images[dragSrc]; state.images[dragSrc]=t; renderGrid(); updatePreview(); }
    });
    grid.appendChild(cell);
  }
}
function triggerSingle(idx){
  warmHeic(); // 后台预热解码库（Worker 池或主线程），与用户挑文件并行，第一张 HEIC 不再等下载
  const input=document.createElement('input');
  input.type='file'; input.accept='image/*,.heic,.heif';
  input.onchange=()=>{ if(input.files[0]) handleFile(input.files[0],idx,photoHooks); };
  input.click();
}

// ==================== 合成预览 ====================
// 两颗清除按钮只在真的有东西可清时露出：常驻的「清空照片 / 清除轨迹」点下去没反应，会让人以为界面坏了。
// 两颗同装同位，所以显示条件也同一套写法。
function syncClearButtons(){
  $('clearBtn').hidden = !state.images.some(v=>v);
  $('trackClear').hidden = !state.trackFiles.length;
}
function updatePreview(){
  const anyFilled=state.images.some(v=>v), allFilled=state.images.every(v=>v);
  const filled=state.images.filter(v=>v).length;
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
    if(state.images[i]){
      const c=document.createElement('canvas'); c.width=c.height=PREVIEW_SIZE; grid.appendChild(c);
      c.title='查看点开后的大图'; c.addEventListener('click',()=>openModal(i));
      cachedLoadImage(state.images[i],state.imageCache).then(img=>ensureFontsReady().then(()=>drawCell(c.getContext('2d'),img,state.overlayCells[i],i,{trackOpacity: state.trackOpacity,textOverlay: state.textOverlay,METRICS})));
    }else{
      const ph=document.createElement('div'); ph.className='ph'; ph.textContent='?'; grid.appendChild(ph);
    }
  }
}
// 点预览格 → 弹出该格「完整图」，还原朋友圈点进这张图看到的样子（复用导出的高清合成，保持/裁切两种比例都如实呈现）
function openModal(idx){
  if(!state.images[idx]) return;
  showBusy('正在生成大图…','export');
  compositeHighRes(idx,compositeState()).then(cv=>{
    const mc=$('modalCanvas'); mc.width=cv.width; mc.height=cv.height;
    mc.getContext('2d').drawImage(cv,0,0);
    $('modalCap').textContent = state.cropMode==='keep'
      ? '点开后看到的完整照片。导出的文件就是这个比例，没有裁切。'
      : '点开后和小图一样是正方形。导出的文件就是这个正方形。';
    $('modal').hidden=false;
  }).finally(()=>hideBusy('export'));
}
function closeModal(){ $('modal').hidden=true; const mc=$('modalCanvas'); mc.width=mc.height=0; }

// ==================== 导出 ====================
// 合成层不持有应用状态：每次合成前把当前状态与图片加载器打包交给它。
const compositeState = () => ({ images: state.images, overlayCells: state.overlayCells, cropMode: state.cropMode, trackOpacity: state.trackOpacity, textOverlay: state.textOverlay, METRICS, loadImage });
// 合成期间 openModal 也走 'export' 挂载点，它先结束时会把按钮外观恢复成可点，
// 所以并发防护靠这个标志，而不是靠按钮的 disabled 外观 —— 否则会导出两份 ZIP。
let exporting=false;
async function doDownload(){
  if(exporting) return;
  if(!state.images.every(v=>v)) return;
  exporting=true;
  showBusy('正在合成 9 张图片…','export');
  try{
    const files=[];
    for(let i=0;i<9;i++){
      const canvas=await compositeHighRes(i,compositeState());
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

function fillMetricsFromTrack(pts){
  const set=(k,v)=>{ state.textOverlay.metrics[k].value=v||''; const inp=document.querySelector(`.mv[data-k="${k}"]`); if(inp) inp.value=v||''; };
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
      if(r){ state.trackFiles.push({name:file.name,format:r.format,points:r.points}); added++; }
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
  state.trackPoints = state.trackFiles.length ? state.trackFiles.flatMap(f=>f.points) : null;
  if(!state.trackPoints){ clearTrack(); return; }
  $('trackFileCount').textContent=state.trackFiles.length;
  $('trackPts').textContent=state.trackPoints.length;
  $('trackBody').classList.add('show');
  renderFileList();
  fillMetricsFromTrack(state.trackPoints);
  repaintOverlay(); repaintThumb(); updatePreview();
}
function renderFileList(){
  const el=$('fileList'); el.innerHTML='';
  state.trackFiles.forEach((f,i)=>{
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
  if(act==='del') state.trackFiles.splice(i,1);
  else if(act==='up'&&i>0) [state.trackFiles[i-1],state.trackFiles[i]]=[state.trackFiles[i],state.trackFiles[i-1]];
  else if(act==='down'&&i<state.trackFiles.length-1) [state.trackFiles[i+1],state.trackFiles[i]]=[state.trackFiles[i],state.trackFiles[i+1]];
  recomputeTrack();
}
function clearTrack(){
  state.trackFiles=[]; state.trackPoints=null; state.overlayCells=new Array(9).fill(null);
  $('trackBody').classList.remove('show');
  clearTrackError();
  updatePreview();
}

// ==================== 事件绑定 ====================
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
  bindColorDisplay('trackColor','trackColorHex',()=>{ syncSwatch(); repaintOverlay(); repaintThumb(); updatePreview(); });
  bindColorDisplay('textColorPick','textColorHex',v=>{ state.textOverlay.textColor=v; updatePreview(); });
  bindColorDisplay('strokeColorPick','strokeColorHex',v=>{ state.textOverlay.strokeColor=v; updatePreview(); });
  bindRangeNumber('trackWidth','trackWidthV',debounce(()=>{ repaintOverlay(); repaintThumb(); updatePreview(); },120));
  bindRangeNumber('trackOpacity','trackOpacityV',()=>{ state.trackOpacity=+$('trackOpacity').value/100; repaintThumb(); updatePreview(); });
  $('trackClear').addEventListener('click',clearTrack);

  // 照片
  $('batchBtn').addEventListener('click',()=>{ warmHeic(); $('batchInput').click(); });
  $('batchInput').addEventListener('change',e=>{ fillFrom(Array.from(e.target.files),null,photoHooks); e.target.value=''; });
  $('clearBtn').addEventListener('click',()=>{ state.images.fill(null); state.imageCache.clear(); renderGrid(); updatePreview(); });
  bindDrop($('grid9'),f=>f.type.startsWith('image/')||/\.(heic|heif|jpg|jpeg|png|webp)$/i.test(f.name),fs=>fillFrom(fs,null,photoHooks));

  // 裁切模式
  $('modeCrop').addEventListener('click',()=>setMode('crop'));
  $('modeKeep').addEventListener('click',()=>setMode('keep'));

  $('downloadBtn').addEventListener('click',doDownload);

  // 文字标注：迷你 3×3 选格器，格子位置本身就说明文字会落在九宫格哪一格
  const cp=$('cellPick');
  const syncCellPick=()=>{
    cp.querySelectorAll('button').forEach((b,i)=>{
      const on=i===state.textOverlay.cell;
      b.classList.toggle('on',on);
      // 选中态只有反白是视觉信号，读屏软件靠 aria-pressed 才能报出「第 N 格已选中」
      b.setAttribute('aria-pressed',on?'true':'false');
    });
    cp.classList.toggle('off',!state.textOverlay.enabled);
  };
  for(let i=0;i<9;i++){
    const b=document.createElement('button');
    b.type='button'; b.textContent=i+1;
    b.setAttribute('aria-label',`第 ${i+1} 格`);
    b.addEventListener('click',()=>{ state.textOverlay.cell=i; syncText(); });
    cp.appendChild(b);
  }
  const mg=$('metricsGrid');
  METRICS.forEach(m=>{
    const row=document.createElement('label'); row.className='metric-row';
    row.innerHTML=`<input type="checkbox" data-k="${m.key}"><span class="ml">${m.label}</span><input type="text" class="mv" data-k="${m.key}" placeholder="导入轨迹后自动填">`;
    mg.appendChild(row);
  });
  mg.querySelectorAll('input[type=checkbox]').forEach(cb=>{ cb.checked=state.textOverlay.metrics[cb.dataset.k].show; });
  const syncText=()=>{
    state.textOverlay.enabled=$('textEnable').checked;
    state.textOverlay.title=$('textTitle').value;
    state.textOverlay.date=$('textDate').value;
    state.textOverlay.font=$('textFont').value; state.textOverlay.align=$('textAlign').value; state.textOverlay.hpos=$('textHpos').value;
    state.textOverlay.opacity=+$('textOpacity').value/100;
    mg.querySelectorAll('input[type=checkbox]').forEach(cb=>{ state.textOverlay.metrics[cb.dataset.k].show=cb.checked; });
    mg.querySelectorAll('.mv').forEach(inp=>{ state.textOverlay.metrics[inp.dataset.k].value=inp.value; });
    $('textFields').classList.toggle('show',state.textOverlay.enabled);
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

  $('textHpos').value=state.textOverlay.hpos; refreshAlignOptions(state.textOverlay.align);
  syncCellPick();
  ensureFontsReady();
  // setMode 里已经调了 updatePreview()，导出方式辅注、状态行、预览格在这一步一并初始化
  renderGrid(); setMode(state.cropMode);
}
function setMode(m){
  state.cropMode=m;
  $('modeCrop').classList.toggle('on',m==='crop');
  $('modeKeep').classList.toggle('on',m==='keep');
  $('segNote').textContent = m==='keep'
    ? '照片不裁切，点开大图是完整照片；九宫格小图仍是正方形'
    : '每张照片居中裁成正方形，点开大图也是正方形';
  updatePreview();
}

init();
