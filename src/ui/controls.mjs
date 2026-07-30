// 控件与状态的双向联动件：滑杆 ↔ 数值框、颜色状态 → hex 灰字、预设色板选中态。

import { $ } from "./dom.mjs";

// slider ↔ 数值框 双向联动：拖动或输入都同步另一侧，数值夹在 min/max 内，便于精确增量调整
export function bindRangeNumber(rangeId,numId,onChange){
  const r=$(rangeId), n=$(numId);
  const clamp=v=>Math.min(+r.max,Math.max(+r.min,v));
  r.addEventListener('input',()=>{ n.value=r.value; onChange(+r.value); });
  n.addEventListener('input',()=>{ const v=parseFloat(n.value); if(!isNaN(v)){ r.value=clamp(v); onChange(+r.value); } });
  n.addEventListener('change',()=>{ let v=parseFloat(n.value); if(isNaN(v)) v=+r.value; v=clamp(v); n.value=v; r.value=v; onChange(+r.value); });
}
// 颜色状态 → 只读 hex 灰字。改色的唯一入口是取色器弹层，这里只负责显示当前值。
export function bindColorDisplay(pickId,hexId,apply){
  const pick=$(pickId), out=$(hexId);
  const show=()=>{ out.textContent=String(pick.value||'').toUpperCase(); };
  pick.addEventListener('input',()=>{ show(); apply(pick.value); });
  show();
}
export function syncSwatch(){
  const cur=$('trackColor').value.toLowerCase();
  document.querySelectorAll('.swatch').forEach(s=>s.classList.toggle('on',s.dataset.col.toLowerCase()===cur));
}
