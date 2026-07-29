// 九宫格：每格的填充态与序号、点格换图、原生拖拽交换顺序。
// 照片入格的 hooks 由 main.mjs 在装配时填进 gridHooks，依赖方向保持自下而上。

import { warmHeic } from "../photo/decode.mjs";
import { handleFile } from "../photo/load.mjs";
import { state } from "./state.mjs";
import { $ } from "./dom.mjs";
import { updatePreview } from "./preview.mjs";

export const gridHooks = { photoHooks: null };

// ==================== 九宫格渲染 + 原生拖拽交换 ====================
let dragSrc=null;
export function renderGrid(){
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
export function triggerSingle(idx){
  warmHeic(); // 后台预热解码库（Worker 池或主线程），与用户挑文件并行，第一张 HEIC 不再等下载
  const input=document.createElement('input');
  input.type='file'; input.accept='image/*,.heic,.heif';
  input.onchange=()=>{ if(input.files[0]) handleFile(input.files[0],idx,gridHooks.photoHooks); };
  input.click();
}
