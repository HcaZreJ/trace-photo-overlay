// 取色器私有状态与画布尺寸常量。弹层是页面级单例，同一时刻只服务一个 input[type=color]。

export const SV_W = 236, SV_H = 160, HUE_W = 236, HUE_H = 12;
export const state = {
  popup: null,
  svCanvas: null, svCtx: null, svCursor: null,
  hueCanvas: null, hueCtx: null, hueCursor: null,
  swatchPreview: null,
  modeTabs: null,
  inputsWrap: null,
  eyedropperBtn: null,
  targetInput: null,
  swatch: null,
  mode: 'hex',
  currentRgb: { r: 0, g: 0, b: 0 },
  currentHsv: { h: 0, s: 0, v: 0 },
  dragging: null,
  open: false,
};
