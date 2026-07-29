/* ==================== 自定义取色器 ====================
   遍历页面上的 input[type=color] 自动接管：隐藏原生控件、插入色块按钮、
   点击打开自绘弹层。原生 input 保留为状态载体，input / change 事件照常派发。 */

import { parseHex, rgbToHsv } from "../../core/color.mjs";
import { state } from "./state.mjs";
import { drawSvPanel, drawHueBar, updateCursors, updateSwatchPreview } from "./canvas.mjs";
import { renderMode, setPickerMode, readSavedMode } from "./inputs.mjs";
import { buildPopup, positionPopup } from "./popup.mjs";

export function ensurePopup(){ if (!state.popup) buildPopup({ onRequestClose: () => closePicker(true) }); }

export function openPicker(targetInput, swatch){
  ensurePopup();
  state.targetInput = targetInput;
  state.swatch = swatch;
  state.open = true;
  state.mode = readSavedMode();
  let rgb;
  try { rgb = parseHex(targetInput.value); } catch (_) { rgb = { r: 0, g: 0, b: 0 }; }
  state.currentRgb = { r: rgb.r, g: rgb.g, b: rgb.b };
  const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
  state.currentHsv = { h: hsv.h, s: hsv.s, v: hsv.v };
  state.popup.hidden = false;
  renderMode();
  drawHueBar();
  drawSvPanel();
  positionPopup();
  updateCursors();
  updateSwatchPreview();
}

export function closePicker(commit){
  if (!state.open) return;
  const doCommit = commit !== false;
  state.popup.hidden = true;
  state.open = false;
  const t = state.targetInput;
  state.targetInput = null;
  state.swatch = null;
  state.dragging = null;
  if (doCommit && t) {
    t.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

export function initColorPickers(){
  document.querySelectorAll('input[type=color]').forEach(input => {
    if (input.dataset.cpWired === '1') return;
    const id = input.id;
    input.dataset.cpWired = '1';
    input.classList.add('native-color-hidden');
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'cp-swatch';
    swatch.dataset.cpTarget = id;
    swatch.style.background = input.value;
    const aria = input.getAttribute('aria-label');
    swatch.setAttribute('aria-label', (aria || id) + ' 选色');
    // 轨迹颜色行里它挨着预设色块，title 说清它是「点开挑任意颜色」而不是第 8 个预设
    swatch.title = '挑任意颜色';
    swatch.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (state.open && state.targetInput === input) { closePicker(true); return; }
      if (state.open) closePicker(true);
      openPicker(input, swatch);
    });
    input.parentNode.insertBefore(swatch, input);
    // 页面其它代码（如点预设色板）直接改 input.value 时，同步色块按钮的底色
    input.addEventListener('input', () => { swatch.style.background = input.value; });
  });
}

initColorPickers();
window.__cpInit = initColorPickers;
window.__cpOpen = openPicker;
window.__cpClose = closePicker;
window.__cpSetMode = setPickerMode;
