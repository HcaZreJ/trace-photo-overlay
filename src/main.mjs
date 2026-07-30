/* ============================================================
 * 轨迹照片九宫格 — 装配层（纯前端，无后端，无埋点，无水印）
 * 事件接线与首屏初始化在这里；面板逻辑在 src/ui/ 各模块，
 * 渲染在 src/render/，照片处理在 src/photo/，纯函数在 src/core/ 与 src/parse/。
 * ============================================================ */

import { ensureFontsReady } from "./render/text-card.mjs";
import { warmHeic } from "./photo/decode.mjs";
import { fillFrom } from "./photo/load.mjs";
import { state, SWATCH_COLORS, METRICS } from "./ui/state.mjs";
import { $, debounce, bindDrop } from "./ui/dom.mjs";
import { showBusy, hideBusy } from "./ui/busy.mjs";
import { bindRangeNumber, bindColorDisplay, syncSwatch } from "./ui/controls.mjs";
import { updatePreview, closeModal } from "./ui/preview.mjs";
import { gridHooks, renderGrid } from "./ui/photo-grid.mjs";
import { repaintOverlay, repaintThumb, loadTrackFiles, trackFileAction, clearTrack } from "./ui/track-panel.mjs";
import { setMode, doDownload } from "./ui/export-bar.mjs";
// 自定义取色器靠 import 的副作用接管页面上的 input[type=color]，并挂上 window.__cp* 全局口
import "./ui/color-picker/index.mjs";

// ==================== 照片入格的注入点 ====================
// 照片层不碰界面 DOM：照片数组与三处界面反馈（提示、刷新、收尾）在这里注入。
const photoHooks = {
  images: state.images,
  onProgress: text => showBusy(text,'photo'),
  onFilled: () => { renderGrid(); updatePreview(); },
  onSettled: () => hideBusy('photo'),
};

// 九宫格里点单格换图也要走同一套 hooks，槽位由这里填。
gridHooks.photoHooks = photoHooks;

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

init();
