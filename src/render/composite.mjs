// 单格合成：照片居中裁切 → 轨迹叠层 → 文字卡。预览格与导出走同一套合成，两边结果一致。
// 应用状态（照片、叠层、裁切模式、透明度、文字设置）由调用方打包传入 —— 渲染层不持有状态、不读界面 DOM。

import { ensureFontsReady, drawTextCard } from "./text-card.mjs";

// 预览格恒显示 1:1 居中裁切（= 朋友圈九宫格网格所见）。不裁切的完整照片在点开的大图（openModal）里看。
export function drawCell(ctx,userImg,overlay,idx,{trackOpacity,textOverlay,METRICS}){
  const cw=ctx.canvas.width,ch=ctx.canvas.height;
  const iw=userImg.naturalWidth||userImg.width, ih=userImg.naturalHeight||userImg.height;
  ctx.clearRect(0,0,cw,ch);
  const side=Math.min(iw,ih), sx=(iw-side)/2, sy=(ih-side)/2;
  ctx.drawImage(userImg,sx,sy,side,side,0,0,cw,ch);
  if(overlay){ ctx.globalAlpha=trackOpacity; ctx.drawImage(overlay,0,0,cw,ch); ctx.globalAlpha=1; }
  if(textOverlay.enabled && idx===textOverlay.cell) drawTextCard(ctx,textOverlay,METRICS);
}

// 导出与点开大图共用：loadImage 由调用方传入，渲染层不向照片层反向依赖。
export async function compositeHighRes(idx,{images,overlayCells,cropMode,trackOpacity,textOverlay,METRICS,loadImage}){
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
  if(textOverlay.enabled && idx===textOverlay.cell) drawTextCard(ctx,textOverlay,METRICS);
  return c;
}
export function canvasToBytes(canvas){
  return new Promise(res=>canvas.toBlob(b=>b.arrayBuffer().then(a=>res(new Uint8Array(a))),'image/jpeg',0.92));
}
