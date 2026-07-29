// 导出条：裁切模式分段按钮、9 格高清合成打包成 ZIP 下载。

import { buildStoreZip } from "../core/zip.mjs";
import { compositeHighRes, canvasToBytes } from "../render/composite.mjs";
import { state } from "./state.mjs";
import { $ } from "./dom.mjs";
import { showBusy, hideBusy } from "./busy.mjs";
import { compositeState, updatePreview } from "./preview.mjs";

// 合成期间 openModal 也走 'export' 挂载点，它先结束时会把按钮外观恢复成可点，
// 所以并发防护靠这个标志，而不是靠按钮的 disabled 外观 —— 否则会导出两份 ZIP。
let exporting=false;
export async function doDownload(){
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

export function setMode(m){
  state.cropMode=m;
  $('modeCrop').classList.toggle('on',m==='crop');
  $('modeKeep').classList.toggle('on',m==='keep');
  $('segNote').textContent = m==='keep'
    ? '照片不裁切，点开大图是完整照片；九宫格小图仍是正方形'
    : '每张照片居中裁成正方形，点开大图也是正方形';
  updatePreview();
}
