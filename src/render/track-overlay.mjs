// 轨迹叠层：整条轨迹画进 2400×2400 画布，再切成九宫格用的 9 张 800×800 叠层。
// 颜色与线宽由调用方从控件读出后传入 —— 渲染层不读界面 DOM。

import { projectTrack } from "../core/geo.mjs";

export const CUSTOM_CELL_SIZE = 800;     // 轨迹叠层单格尺寸
export const CUSTOM_FULL_SIZE = CUSTOM_CELL_SIZE * 3;

// ==================== 轨迹渲染与切片 ====================
export function strokePath(ctx,proj,color,width){
  ctx.strokeStyle=color; ctx.lineWidth=width; ctx.lineCap='round'; ctx.lineJoin='round';
  ctx.beginPath(); ctx.moveTo(proj.points[0].x,proj.points[0].y);
  for(let i=1;i<proj.points.length;i++) ctx.lineTo(proj.points[i].x,proj.points[i].y);
  ctx.stroke();
}
// 返回 9 张叠层画布（无轨迹时返回 9 个 null），由调用方存进应用状态。
export function rebuildOverlay(trackPoints,color,width){
  if(color==null||width==null) throw new Error('rebuildOverlay 需要显式传入 color 与 width');
  if(!trackPoints){ return new Array(9).fill(null); }
  const full=document.createElement('canvas');
  full.width=full.height=CUSTOM_FULL_SIZE;
  strokePath(full.getContext('2d'),projectTrack(trackPoints,CUSTOM_FULL_SIZE),color,width);
  const overlayCells=[];
  for(let row=0;row<3;row++) for(let col=0;col<3;col++){
    const c=document.createElement('canvas'); c.width=c.height=CUSTOM_CELL_SIZE;
    c.getContext('2d').drawImage(full,col*CUSTOM_CELL_SIZE,row*CUSTOM_CELL_SIZE,CUSTOM_CELL_SIZE,CUSTOM_CELL_SIZE,0,0,CUSTOM_CELL_SIZE,CUSTOM_CELL_SIZE);
    overlayCells.push(c);
  }
  return overlayCells;
}
