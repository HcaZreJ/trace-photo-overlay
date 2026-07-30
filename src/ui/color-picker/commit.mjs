// 颜色改动的落地口：更新私有状态、重画弹层、回写原生 input 并派发 input 事件。
// 那个 input 事件是整条改色链路的总线，预设色板 / 只读 HEX 灰字 / 预览重画都只认它。

import { formatHex, rgbToHsv, hsvToRgb } from "../../core/color.mjs";
import { state } from "./state.mjs";
import { drawSvPanel, updateCursors, updateSwatchPreview } from "./canvas.mjs";

// 输入框重绘属于 inputs.mjs，而它的输入处理器要调用本模块的 syncFrom*：
// 依赖方向保持自下而上，输入框重绘由 inputs.mjs 在加载时填进这个槽位。
export const commitHooks = { updateInputs: () => {} };

export function applyState(opts){
  const skipInputs = opts && opts.skipInputs;
  drawSvPanel();
  updateCursors();
  updateSwatchPreview();
  if (!skipInputs) commitHooks.updateInputs();
  const hex = formatHex(state.currentRgb.r, state.currentRgb.g, state.currentRgb.b);
  if (state.swatch) state.swatch.style.background = hex;
  if (state.targetInput) {
    state.targetInput.value = hex;
    state.targetInput.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

export function syncFromRgb(rgb, opts){
  const r = Math.max(0, Math.min(255, Math.round(rgb.r)));
  const g = Math.max(0, Math.min(255, Math.round(rgb.g)));
  const b = Math.max(0, Math.min(255, Math.round(rgb.b)));
  state.currentRgb = { r, g, b };
  const hsv = rgbToHsv(r, g, b);
  if (hsv.s > 0) state.currentHsv.h = hsv.h;
  state.currentHsv.s = hsv.s;
  state.currentHsv.v = hsv.v;
  applyState(opts);
}

export function syncFromHsv(hsv, opts){
  const h = ((hsv.h % 360) + 360) % 360;
  const s = Math.max(0, Math.min(1, hsv.s));
  const v = Math.max(0, Math.min(1, hsv.v));
  state.currentHsv = { h, s, v };
  state.currentRgb = hsvToRgb(h, s, v);
  applyState(opts);
}
