/* HEIC 解码 Worker —— classic script：importScripts 只存在于 classic worker，heic2any 是 UMD 库。
   heic2any 编码 JPEG 时依赖 document.createElement('canvas')，Worker 里无 DOM，故用 OffscreenCanvas 打垫片（已实测可行）。
   路径相对本脚本自身解析。 */
self.window=self;
self.document={title:'',createElement:t=>{if(t!=='canvas')return{};const o=new OffscreenCanvas(1,1);o.toBlob=(cb,ty,q)=>o.convertToBlob({type:ty||'image/png',quality:q}).then(cb).catch(()=>cb(null));return o;}};

const HEIC2ANY='../../vendor/heic2any.min.js';

self.onmessage=async e=>{
  const d=e.data;
  // 预热：只把库装进来，解码库下载与用户挑文件并行
  if(d.warm){ try{ if(!self.heic2any)importScripts(HEIC2ANY); }catch(_){} self.postMessage({warm:true}); return; }
  try{
    if(!self.heic2any)importScripts(HEIC2ANY);
    const out=await heic2any({blob:new Blob([d.buffer],{type:'image/heic'}),toType:'image/jpeg',quality:0.9});
    const r=Array.isArray(out)?out[0]:out;
    const ab=await r.arrayBuffer();
    self.postMessage({id:d.id,ok:true,buffer:ab},[ab]);
  }catch(err){
    self.postMessage({id:d.id,ok:false,error:String(err&&err.message||err)});
  }
};
