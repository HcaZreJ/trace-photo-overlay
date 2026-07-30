// 照片入格：解码 → 缩到 CELL_MAX 以内 → 存成 dataURL。
// 照片数组与界面反馈由调用方以 hooks 注入 —— 照片层不碰界面 DOM。

import { autoConvertPhoto } from "./decode.mjs";

const CELL_MAX = 1600;            // 单张照片缩放后最大边

// ==================== 图片上传与缩放 ====================
export function loadImage(src){
  return new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=()=>rej(); i.src=src; });
}
export function cachedLoadImage(src,imageCache){
  if(imageCache.has(src)) return Promise.resolve(imageCache.get(src));
  return loadImage(src).then(i=>{ imageCache.set(src,i); return i; });
}
// hooks：{ images 照片数组, onProgress(提示语), onFilled 某格填好后刷新界面, onSettled 收尾（成败都走）}
export async function handleFile(file,idx,hooks){
  const {images,onProgress,onFilled,onSettled}=hooks;
  try{
    const blob=await autoConvertPhoto(file,onProgress);
    const dataUrl=await new Promise(r=>{ const fr=new FileReader(); fr.onload=e=>r(e.target.result); fr.readAsDataURL(blob); });
    const img=await loadImage(dataUrl);
    const maxSide=Math.max(img.naturalWidth,img.naturalHeight);
    const scale=Math.min(1,CELL_MAX/maxSide);
    const w=Math.round(img.naturalWidth*scale),h=Math.round(img.naturalHeight*scale);
    const c=document.createElement('canvas'); c.width=w;c.height=h;
    c.getContext('2d').drawImage(img,0,0,w,h);
    images[idx]=c.toDataURL('image/jpeg',0.9);
    onFilled();
  }finally{ onSettled(); }
}
export function fillFrom(files,startIdx,hooks){
  const {images}=hooks;
  let next = startIdx!=null ? startIdx : images.findIndex(v=>v===null);
  if(next===-1) return;
  for(const f of files){ if(next>=9) break; handleFile(f,next++,hooks); }
}
