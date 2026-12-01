import {authorInitials,bibliography,plain,inlineCitations} from './model.js';
export const escapeHTML = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function acs(meta,rich) {
  const str = rich ? escapeHTML : String;
  const tagged = (s,tag)=>s ? rich ? '<'+tag+'>'+str(s)+'</'+tag+'>' : s : '';
  const period = s => !s || /[.!?]$/.test(s) ? s : s+'.';
  const names=meta.authors.split(/[;\n]+/).filter(s=>s.trim()).map(authorInitials).join('; ');
  const journal=tagged(meta.shortJournal || meta.journal,'i'), year=tagged(meta.year,'b');
  const vol=[tagged(meta.volume,'i'),meta.issue && '('+str(meta.issue)+')'].filter(Boolean).join(' ');
  const locator=meta.pages.replace(/(\d)\s*[-–−]\s*(?=\d)/g,'$1–') || meta.articleNumber;
  const publication=[[journal,year].filter(Boolean).join(' '),vol,str(locator)].filter(Boolean).join(', ');
  return [str(period(names)),str(period(meta.title)),publication && publication+'.',meta.doi && 'DOI: '+str(meta.doi)].filter(Boolean).join(' ');
}
export const styles = {'acs-numeric':{name:'ACS 번호형',format:acs}};
export function reference(p,d,rich=false){
  if(!d.kind || d.kind==='article')return styles[p.style].format(d.meta,rich);
  const v=rich?escapeHTML:String, m=d.meta, x=d.details||{};
  const date=[x.version,x.issued||m.year].filter(Boolean).map(v).join(', ');
  const title=m.title?(rich?'<i>'+v(m.title)+'</i>':m.title):'';
  return [x.agency||m.authors,title,date,x.url,x.accessed && '(accessed '+x.accessed+')',m.doi && 'DOI: '+m.doi]
    .map((s,i)=>s && (i===1||i===2?s:v(s))).filter(Boolean).map((s,i,all)=>i<all.length-1 && !/[.?!]$/.test(s)?s+'.':s).join(' ');
}
export function outputs(p,mode,active) {
  const {entries,numbers}=bibliography(p);
  const paras=mode==='para' ? p.paragraphs.filter(x=>x.id===active) : mode==='refs' ? [] : p.paragraphs;
  const texts=paras.map(x=>plain(x.runs,numbers));
  const html=paras.map(x=>'<p>'+inlineCitations(x.runs,numbers,t=>escapeHTML(t).replace(/\n/g,'<br>'),ns=>'<sup>'+ns.join(',')+'</sup>')+'</p>');
  if(mode==='all'){
    let previous;
    for(let i=0;i<paras.length;i++){
      const para=paras[i],section=p.sections?.find(s=>s.id===para.sectionId);
      if(!texts[i].trim()){texts[i]='';html[i]='';continue;}
      if(section && previous!==section.id){texts[i]=section.title+'\n'+texts[i];html[i]='<h2>'+escapeHTML(section.title)+'</h2>'+html[i];previous=section.id;}
    }
  }
  if(mode!=='para' && entries.length) {
    if(mode!=='refs') { texts.push('참고문헌'); html.push('<p><strong>참고문헌</strong></p>'); }
    const lines=entries.map((d,i)=>'('+(i+1)+') '+reference(p,d));
    texts.push(lines.join('\n'));
    html.push(...entries.map((d,i)=>'<p>('+(i+1)+') '+reference(p,d,true)+'</p>'));
  }
  return {text:texts.filter(Boolean).join('\n\n'),html:html.join('')};
}
export async function copyOutput(data) {
  try {
    if(!globalThis.ClipboardItem) throw Error();
    await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([data.text],{type:'text/plain'}),'text/html':new Blob([data.html],{type:'text/html'})})]);
  } catch {
    const handle=e=>{e.preventDefault();e.clipboardData.setData('text/plain',data.text);e.clipboardData.setData('text/html',data.html);};
    document.addEventListener('copy',handle,{capture:true,once:true});
    try { if(!document.execCommand('copy')) throw Error('브라우저에서 클립보드 접근을 허용해 주세요.'); }
    finally { document.removeEventListener('copy',handle,true); }
  }
}
