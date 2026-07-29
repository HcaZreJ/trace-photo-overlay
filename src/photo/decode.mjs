// HEIC / 实况照片解码：原生 createImageBitmap → Worker 池 → 主线程 heic2any → 原文件直出，逐级降级。
// 进度提示由调用方以 onProgress 回调注入 —— 解码层不碰界面 DOM。

// ==================== HEIC / 实况照片 转换 ====================
// 实况/动态照片：安卓单文件 JPG 末尾内嵌 MP4，按 XMP 元数据切出静态帧。纯前端无依赖。
export function indexOfBytes(hay, needle){
  for(let i=0;i<=hay.length-needle.length;i++){
    let ok=true; for(let j=0;j<needle.length;j++){ if(hay[i+j]!==needle[j]){ok=false;break;} }
    if(ok) return i;
  }
  return -1;
}
export async function extractMotionPhoto(file){
  if(!file.type.startsWith('image/')) return null;
  try{
    const bytes = new Uint8Array(await file.arrayBuffer());
    const head = bytes.slice(0, Math.min(131072, bytes.byteLength));
    const text = new TextDecoder().decode(head);
    const s = text.indexOf('<x:xmpmeta'); if(s===-1) return null;
    const e = text.indexOf('</x:xmpmeta>')+12; if(e<12) return null;
    const xmp = text.slice(s,e);
    let vlen=0,m;
    if((m=xmp.match(/Item:Length="(\d+)"/))) vlen=parseInt(m[1]);
    if(!vlen && (m=xmp.match(/GCamera:MicroVideoOffset="(\d+)"/))) vlen=parseInt(m[1]);
    if(!vlen && (m=xmp.match(/OpCamera:VideoLength="(\d+)"/))) vlen=parseInt(m[1]);
    if(!vlen){
      const search=bytes.slice(0,Math.min(262144,bytes.byteLength));
      const idx=indexOfBytes(search,[0x66,0x74,0x79,0x70]); // "ftyp"
      if(idx>0) vlen=bytes.byteLength-(idx-4);
    }
    if(isNaN(vlen)||vlen<=0||vlen>=bytes.byteLength) return null;
    const imgSize=bytes.byteLength-vlen; if(imgSize<=0) return null;
    return new Blob([bytes.slice(0,imgSize)],{type:'image/jpeg'});
  }catch(_){ return null; }
}
let heicReady=false, heicLoading=null;
export function ensureHeic(){
  if(heicReady) return Promise.resolve(true);
  if(heicLoading) return heicLoading;
  heicLoading = new Promise(res=>{
    const s=document.createElement('script');
    s.src='./vendor/heic2any.min.js';  // 本地托管，彻底离线
    s.onload=()=>{ heicReady=true; res(true); };
    s.onerror=()=>res(false);
    document.head.appendChild(s);
  });
  return heicLoading;
}
// HEIC 解码 Worker 池：把 heic2any 放到后台线程，多核并行、不卡界面。纯浏览器特性、无后端、不联网（仍 importScripts 本地 heic2any）。
// Worker 脚本是同源的独立 classic script（heic-worker.js），OffscreenCanvas 垫片在它里面。
// 浏览器缺 Worker 或 OffscreenCanvas 时 HEIC_WORKER_N=0，自动回退主线程。
const HEIC_WORKER_N = (typeof Worker==='function' && typeof OffscreenCanvas==='function')
  ? Math.min(navigator.hardwareConcurrency||2, 4) : 0;
let _heicPool;
export function heicPool(){
  if(_heicPool!==undefined) return _heicPool;
  if(!HEIC_WORKER_N) return (_heicPool=null);
  try{
    const workers=[],jobs=new Map(),q=[]; let seq=0,warmed=false;
    const pump=()=>{ for(const w of workers){ if(w._busy) continue; const job=q.shift(); if(!job) break; w._busy=true; jobs.set(job.id,{job,w}); w.postMessage({id:job.id,buffer:job.buffer},[job.buffer]); } };
    for(let i=0;i<HEIC_WORKER_N;i++){
      const w=new Worker('src/photo/heic-worker.js'); w._busy=false;
      w.onmessage=ev=>{ if(ev.data.warm) return; const rec=jobs.get(ev.data.id); if(!rec) return; jobs.delete(ev.data.id); rec.w._busy=false; ev.data.ok?rec.job.resolve(new Blob([ev.data.buffer],{type:'image/jpeg'})):rec.job.reject(new Error(ev.data.error||'worker decode failed')); pump(); };
      w.onerror=()=>{}; workers.push(w);
    }
    _heicPool={
      run:file=>file.arrayBuffer().then(ab=>new Promise((resolve,reject)=>{ q.push({id:++seq,buffer:ab,resolve,reject}); pump(); })),
      warm:()=>{ if(warmed) return; warmed=true; for(const w of workers) w.postMessage({warm:true}); },
    };
  }catch(_){ _heicPool=null; }
  return _heicPool;
}
// 预热：点上传时就把解码库装进 Worker（或主线程兜底），与挑文件并行，第一张 HEIC 不再等下载
export function warmHeic(){ const p=heicPool(); if(p) p.warm(); else ensureHeic(); }
// 原生快路径：Safari/iOS 的浏览器自带 HEIC 解码，createImageBitmap 可直接解 → 秒级，跳过 heic2any。
// 其它浏览器（Chrome/Firefox）不支持，会抛错，返回 null 交给 heic2any 兜底。
export async function decodeHeicNative(file){
  if(typeof createImageBitmap!=='function') return null;
  try{
    const bm=await createImageBitmap(file);
    const c=document.createElement('canvas'); c.width=bm.width; c.height=bm.height;
    c.getContext('2d').drawImage(bm,0,0); if(bm.close) bm.close();
    return await new Promise(r=>c.toBlob(b=>r(b),'image/jpeg',0.92));
  }catch(_){ return null; }
}
// onProgress：解码耗时的分支开始时通知调用方（界面在哪儿显示提示由调用方决定）
export async function autoConvertPhoto(file,onProgress){
  const name=(file.name||'').toLowerCase();
  if(name.endsWith('.heic')||name.endsWith('.heif')||file.type==='image/heic'||file.type==='image/heif'){
    if(onProgress) onProgress('正在把 HEIC 转成 JPG…');
    const nat=await decodeHeicNative(file); if(nat) return nat; // Safari/iOS 原生秒解
    const pool=heicPool();
    if(pool){ try{ return await pool.run(file); }catch(_){} } // Chrome 等：Worker 池并行解码，不卡界面
    if(await ensureHeic() && window.heic2any){             // 主线程兜底（Worker 不可用时）
      try{
        const out=await heic2any({blob:file,toType:'image/jpeg',quality:0.9});
        return Array.isArray(out)?out[0]:out;
      }catch(_){}
    }
  }
  if(file.type==='image/jpeg'||name.endsWith('.jpg')||name.endsWith('.jpeg')){
    const f=await extractMotionPhoto(file); if(f) return f;
  }
  return file;
}
