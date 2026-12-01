import {authorInitials,bibliography,plain,inlineCitations} from './model.js?v=10';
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
// This generic numeric style uses bracketed references and journal names in
// roman type. ACS retains a separate journal formatter and in-text markers.
function bracketed(meta,rich) {
  const value=rich?escapeHTML:String;
  const authors=meta.authors.split(/[;\n]+/).map(s=>s.trim()).filter(Boolean).join('; ');
  const volume=[meta.volume,meta.issue && '('+meta.issue+')'].filter(Boolean).join(' ');
  const loc=meta.pages || meta.articleNumber;
  const publication=[meta.journal || meta.shortJournal,meta.year,volume,loc].filter(Boolean).join(', ');
  return [authors,meta.title,publication,meta.doi && 'DOI: '+meta.doi]
    .filter(Boolean).map((s,i,all)=>value(i<all.length-1 && !/[.?!]$/.test(s)?s+'.':s)).join(' ');
}
export const styles = {
  'acs-numeric': {name:'ACS 번호형',format:acs},
  'numeric-brackets': {name:'일반 숫자형 [1]',format:bracketed}
};
export const refLabel = (p,n) => p.style==='numeric-brackets' ? '['+n+']' : '('+n+')';
export function reference(p,d,rich=false){
  if(!d.kind || d.kind==='article'){
    const entry=(styles[p.style]||styles['acs-numeric']).format(d.meta,rich);
    const url=!d.meta.doi && d.details?.url;
    return [entry,url && (rich?escapeHTML(url):url)].filter(Boolean).join(' ');
  }
  const v=rich?escapeHTML:String, m=d.meta, x=d.details||{};
  const date=[x.version,x.issued||m.year].filter(Boolean).map(v).join(', ');
  const title=m.title?(rich && p.style!=='numeric-brackets'?'<i>'+v(m.title)+'</i>':v(m.title)):'';
  const thesis=d.kind==='thesis';
  return [v((thesis?m.authors:x.agency||m.authors)||''),title,thesis && v(x.degree||''),thesis && v(x.university||x.agency||''),date,v(x.url||''),x.accessed && v('(accessed '+x.accessed+')'),m.doi && v('DOI: '+m.doi)]
    .filter(Boolean).map((s,i,all)=>i<all.length-1 && !/[.?!]$/.test(s)?s+'.':s).join(' ');
}
export function referenceOutput(p,entries) {
  return {
    text:entries.map((d,i)=>refLabel(p,i+1)+' '+reference(p,d)).join('\n'),
    html:entries.map((d,i)=>'<p>'+refLabel(p,i+1)+' '+reference(p,d,true)+'</p>').join('')
  };
}
export function inlineHTML(runs,numbers,style) {
  return inlineCitations(runs,numbers,(text,mark)=>{
    const escaped=escapeHTML(text).replace(/\n/g,'<br>');
    return mark==='sup'||mark==='sub'?'<'+mark+'>'+escaped+'</'+mark+'>':escaped;
  },ns=>style==='numeric-brackets'?'['+ns.join(', ')+']':'<sup>'+ns.join(',')+'</sup>');
}
const blockTags={
  body:['<p>','</p>'],
  heading:['<h3>','</h3>'],
  figure:['<div data-custom-style="Caption"><p class="MsoCaption" data-caption-type="figure" style="font-style:italic">','</p></div>'],
  table:['<div data-custom-style="Caption"><p class="MsoCaption" data-caption-type="table" style="font-style:italic">','</p></div>']
};
export function outputs(p,mode,active) {
  const {entries,numbers}=bibliography(p);
  if(mode==='refs')return referenceOutput(p,entries);
  const text=[], html=[];
  if(mode==='all' && (p.title || p.name)) {
    const title=p.title || p.name;
    text.push(title); html.push('<h1>'+escapeHTML(title)+'</h1>');
  }
  const sections=new Map((p.sections||[]).map(s=>[s.id,s.title]));
  let previous;
  for(const para of p.paragraphs) {
    if(mode==='para' && para.id!==active)continue;
    const plainText=plain(para.runs,numbers,p.style);
    if(!plainText.trim())continue;
    if(mode==='all' && sections.has(para.sectionId) && previous!==para.sectionId) {
      const heading=sections.get(para.sectionId);
      text.push(heading);html.push('<h2>'+escapeHTML(heading)+'</h2>');previous=para.sectionId;
    }
    text.push(plainText);
    const [start,end]=Object.hasOwn(blockTags,para.role)?blockTags[para.role]:blockTags.body;
    html.push(start+inlineHTML(para.runs,numbers,p.style)+end);
  }
  if(mode==='all' && entries.length) {
    const refs=referenceOutput(p,entries);
    text.push('참고문헌',refs.text);html.push('<h2>참고문헌</h2>',refs.html);
  }
  return {text:text.join('\n\n'),html:html.join('')};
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
