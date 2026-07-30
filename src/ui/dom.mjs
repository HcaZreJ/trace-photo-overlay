// 界面 DOM 的通用取用与绑定件：取节点、去抖、转义、拖放。

export const $ = id => document.getElementById(id);
export function debounce(fn,d){ let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a),d); }; }
export function escHtml(s){ return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
export function bindDrop(el,accept,onFiles){
  el.addEventListener('dragenter',e=>{e.preventDefault();el.classList.add('over');});
  el.addEventListener('dragover',e=>{e.preventDefault();});
  el.addEventListener('dragleave',e=>{e.preventDefault();el.classList.remove('over');});
  el.addEventListener('drop',e=>{e.preventDefault();el.classList.remove('over');
    const fs=Array.from(e.dataTransfer.files).filter(accept); if(fs.length) onFiles(fs);});
}
