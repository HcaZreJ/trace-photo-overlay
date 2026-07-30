// 应用可变状态与界面常量。
// 可变状态挂在 state 对象上：改属性不受 ES module 具名导入只读绑定的限制。

export const state = {
  images: new Array(9).fill(null),   // 每格的 dataURL（已缩放）
  trackPoints: null,                   // [{lng,lat,ele?,time?}] 所有段合并后
  trackFiles: [],                      // [{name,format,points}] 按顺序首尾拼接
  overlayCells: new Array(9).fill(null), // 9 个轨迹叠层 canvas
  cropMode: 'crop',                    // 'crop' | 'keep'
  trackOpacity: 1,                     // 轨迹叠层透明度 0..1
  textOverlay: { enabled:false, cell:0, title:'', date:'', textColor:'#ffffff', strokeColor:'#000000', opacity:1,
    font:'Inter,"PingFang SC","Microsoft YaHei",sans-serif', align:'center', hpos:'left',
    metrics:{ distance:{show:true,value:''}, duration:{show:true,value:''},
              speed:{show:false,value:''}, pace:{show:false,value:''}, elevation:{show:true,value:''} } },
  imageCache: new Map(),
};

export const PREVIEW_SIZE = 300;
export const SWATCH_COLORS = ['#fb923c','#f87171','#4ade80','#38bdf8','#a78bfa','#fde047','#ffffff'];
export const METRICS=[
  {key:'distance',label:'距离'},{key:'duration',label:'时长'},
  {key:'speed',label:'均速'},{key:'pace',label:'配速'},{key:'elevation',label:'爬升'},
];
