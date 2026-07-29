// 轨迹卡：文件导入与排序、指标自动填充、叠层与缩略图重画、清除。

import {
  trackDistanceKm, trackDurationSec, avgSpeedKmh, paceSecPerKm, elevationGainM,
  formatDuration, formatPace,
} from "../core/metrics.mjs";
import { parseTrackFile } from "../parse/index.mjs";
import { rebuildOverlay } from "../render/track-overlay.mjs";
import { renderTrackThumb } from "../render/track-thumb.mjs";
import { state } from "./state.mjs";
import { $, escHtml } from "./dom.mjs";
import { showBusy, hideBusy } from "./busy.mjs";
import { updatePreview } from "./preview.mjs";

// ==================== 轨迹渲染的取值口 ====================
// 渲染层从参数取颜色与线宽，这里是唯一从控件读它们的地方。
export function repaintOverlay(){ state.overlayCells = rebuildOverlay(state.trackPoints,$('trackColor').value,+$('trackWidth').value); }
export function repaintThumb(){ renderTrackThumb($('trackThumb'),state.trackPoints,$('trackColor').value,+$('trackWidth').value,state.trackOpacity); }

export function fillMetricsFromTrack(pts){
  const set=(k,v)=>{ state.textOverlay.metrics[k].value=v||''; const inp=document.querySelector(`.mv[data-k="${k}"]`); if(inp) inp.value=v||''; };
  const km=trackDistanceKm(pts); set('distance', km>0?km.toFixed(2)+' 公里':'');
  set('duration', formatDuration(trackDurationSec(pts))||'');
  const v=avgSpeedKmh(pts); set('speed', v?v.toFixed(1)+' km/h':'');
  const p=paceSecPerKm(pts); set('pace', p?formatPace(p)+' /km':'');
  const e=elevationGainM(pts); set('elevation', e!=null?e+' 米':'');
}
// 错误行只描述最近一次导入的结果：导入开始与清除轨迹时都要回到干净状态，
// 否则红字会指着一个已经不存在的导入动作。
export function clearTrackError(){
  const err=$('trackError');
  err.textContent=''; err.classList.remove('show');
}
export async function loadTrackFiles(files){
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
export function recomputeTrack(){
  state.trackPoints = state.trackFiles.length ? state.trackFiles.flatMap(f=>f.points) : null;
  if(!state.trackPoints){ clearTrack(); return; }
  $('trackFileCount').textContent=state.trackFiles.length;
  $('trackPts').textContent=state.trackPoints.length;
  $('trackBody').classList.add('show');
  renderFileList();
  fillMetricsFromTrack(state.trackPoints);
  repaintOverlay(); repaintThumb(); updatePreview();
}
export function renderFileList(){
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
export function trackFileAction(act,i){
  if(act==='del') state.trackFiles.splice(i,1);
  else if(act==='up'&&i>0) [state.trackFiles[i-1],state.trackFiles[i]]=[state.trackFiles[i],state.trackFiles[i-1]];
  else if(act==='down'&&i<state.trackFiles.length-1) [state.trackFiles[i+1],state.trackFiles[i]]=[state.trackFiles[i],state.trackFiles[i+1]];
  recomputeTrack();
}
export function clearTrack(){
  state.trackFiles=[]; state.trackPoints=null; state.overlayCells=new Array(9).fill(null);
  $('trackBody').classList.remove('show');
  clearTrackError();
  updatePreview();
}
