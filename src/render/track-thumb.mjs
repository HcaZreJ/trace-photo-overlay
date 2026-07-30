// 轨迹卡里的 160px 缩略图：底色 + 轨迹线 + 3×3 网格线，示意轨迹在九宫格里的落位。
// 画布、颜色、线宽、透明度都由调用方传入 —— 渲染层不读界面 DOM。

import { projectTrack } from "../core/geo.mjs";
import { strokePath, CUSTOM_FULL_SIZE } from "./track-overlay.mjs";

export function renderTrackThumb(canvas,trackPoints,color,width,trackOpacity){
  if(color==null||width==null) throw new Error('renderTrackThumb 需要显式传入 color 与 width');
  const size=160;
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,size,size);
  ctx.fillStyle='rgba(0,0,0,.3)'; ctx.fillRect(0,0,size,size);
  if(trackPoints){
    const proj=projectTrack(trackPoints,size);
    ctx.globalAlpha=trackOpacity;
    strokePath(ctx,proj,color,Math.max(1.5,width*size/CUSTOM_FULL_SIZE));
    ctx.globalAlpha=1;
  }
  ctx.strokeStyle='rgba(255,255,255,.15)'; ctx.lineWidth=.5;
  for(let i=1;i<3;i++){
    ctx.beginPath();ctx.moveTo(i*size/3,0);ctx.lineTo(i*size/3,size);ctx.stroke();
    ctx.beginPath();ctx.moveTo(0,i*size/3);ctx.lineTo(size,i*size/3);ctx.stroke();
  }
}
