// 合成预览与「完整图」modal：预览格重画、清除按钮显隐、点开看大图。
// modal 大图走 compositeHighRes，和 9 格导出是同一个合成函数，所以点开看到的就是导出的结果。
// compositeState 由本模块导出给导出条复用：两条合成路径的入参打包只有一份。

import { ensureFontsReady } from "../render/text-card.mjs";
import { drawCell, compositeHighRes } from "../render/composite.mjs";
import { loadImage, cachedLoadImage } from "../photo/load.mjs";
import { state, PREVIEW_SIZE, METRICS } from "./state.mjs";
import { $ } from "./dom.mjs";
import { showBusy, hideBusy } from "./busy.mjs";

// 合成层不持有应用状态：每次合成前把当前状态与图片加载器打包交给它。
export const compositeState = () => ({ images: state.images, overlayCells: state.overlayCells, cropMode: state.cropMode, trackOpacity: state.trackOpacity, textOverlay: state.textOverlay, METRICS, loadImage });

// ==================== 合成预览 ====================
// 两颗清除按钮只在真的有东西可清时露出：常驻的「清空照片 / 清除轨迹」点下去没反应，会让人以为界面坏了。
// 两颗同装同位，所以显示条件也同一套写法。
export function syncClearButtons(){
  $('clearBtn').hidden = !state.images.some(v=>v);
  $('trackClear').hidden = !state.trackFiles.length;
}
export function updatePreview(){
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
export function openModal(idx){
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
export function closeModal(){ $('modal').hidden=true; const mc=$('modalCanvas'); mc.width=mc.height=0; }
