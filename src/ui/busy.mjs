// busy 提示就近显示：where 取 'photo'（照片卡，默认）/ 'track'（轨迹卡）/ 'export'（导出按钮内）
// 挂载点写成单一映射表，show/hide 都从表里取；表里没有的 where 直接不动 DOM，
// 免得打错的挂载点名落到照片卡上留一个永远转不完的 spinner。

import { $ } from "./dom.mjs";

export const BUSY_MOUNTS={
  photo:  {box:'busy',       text:'busyText'},
  track:  {box:'busyTrack',  text:'busyTrackText'},
  export: {box:'busyExport', text:'busyExportText', label:'downloadLabel'},
};
export function showBusy(text, where='photo'){
  const m=BUSY_MOUNTS[where]; if(!m) return;
  $(m.text).textContent=text;
  $(m.box).classList.add('show');
  if(m.label) $(m.label).style.display='none';   // 按钮内只留 spinner + 提示语
}
export function hideBusy(where='photo'){
  const m=BUSY_MOUNTS[where]; if(!m) return;
  $(m.box).classList.remove('show');
  if(m.label) $(m.label).style.display='';
}
