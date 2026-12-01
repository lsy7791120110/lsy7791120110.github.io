import {escapeHTML} from './format.js?v=10';
export const $ = (s,scope=document)=>scope.querySelector(s);
export const $$ = (s,scope=document)=>[...scope.querySelectorAll(s)];
const paths = {
  newPaper:'<path d="M5 2.5h9l5 5v14H5zM14 3v5h5M8 14h8m-4-4v8"/>',
  more:'<circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="20" cy="12" r="1" fill="currentColor"/>',
  book:'<path d="M3 4.5c3-1 6-.5 9 1.5 3-2 6-2.5 9-1.5v14c-3-1-6-.5-9 1.5-3-2-6-2.5-9-1.5zM12 6v14"/>',
  folder:'<path d="M3 7V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  library:'<path d="M3 4h4v16H3zM9 4h4v16H9zM15 5l4-1 3 15-4 1z"/>',
  paper:'<path d="M5 2.5h9l5 5v14H5zM14 3v5h5M8 12h8m-8 4h6"/>',
  pen:'<path d="m4 20 4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12zM14.5 5l4 4M3 22h17"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',down:'<path d="m6 9 6 6 6-6"/>',up:'<path d="m6 15 6-6 6 6"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>', upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  restore:'<path d="M3 10a9 9 0 1 1 1 7M3 4v6h6M12 7v5l3 2"/>',
  quote:'<path d="M4 6h6v7l-4 5H4l3-5H4zM14 6h6v7l-4 5h-2l3-5h-3z"/>',
  note:'<path d="M5 3h14v18l-7-4-7 4z"/>', search:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',check:'<path d="m4 12 5 5L20 6"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  left:'<path d="m14 5-7 7 7 7"/>',right:'<path d="m10 5 7 7-7 7"/>',x:'<path d="m5 5 14 14M19 5 5 19"/>',
  list:'<path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/>', code:'<path d="m7 7-5 5 5 5m10-10 5 5-5 5m-4-15-3 20"/>',
  settings:'<path d="M3 6h8m5 0h5M3 12h3m5 0h10M3 18h10m5 0h3"/><circle cx="13.5" cy="6" r="2.5"/><circle cx="8.5" cy="12" r="2.5"/><circle cx="15.5" cy="18" r="2.5"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15"/>'
};
export const icon = (name,size=18)=>'<svg class="ic" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name] || '')+'</svg>';
export function decorate(root=document) { root.querySelectorAll('[data-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.icon,Number(el.dataset.size)||18);}); }
export const esc=escapeHTML;
export function toast(msg,error=false) {
  const el=$('#toast');($('#modal').open?$('#modal'):document.body).append(el);clearTimeout(toast.timer); el.textContent=msg; el.className=error?'error':''; el.hidden=false;
  toast.timer=setTimeout(()=>el.hidden=true,error ? 9500 : 3700);
}
export function modal(title,body) {
  const el=$('#modal'); if(el.open) el.close(); $('#modalTitle').textContent=title; $('#modalBody').innerHTML=body; el.showModal();
  return $('#modalBody');
}
export const closeModal=()=>$('#modal').close();
export function download(blob,name) {
  const url=URL.createObjectURL(blob), a=document.createElement('a');
  a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),60000);
}
export const safeName = name=>name.replace(/[\\/:*?"<>|]/g,'-').slice(0,100);
