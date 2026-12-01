import * as pdfjs from './vendor/pdf.min.mjs';
import {fields,normalizeDOI,validDOI} from './model.js?v=10';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs',import.meta.url).href;
const asset = p => new URL('./vendor/'+p+'/', import.meta.url).href;
export const openPDF = data => pdfjs.getDocument({data,cMapUrl:asset('cmaps'),cMapPacked:true,standardFontDataUrl:asset('standard_fonts'),wasmUrl:asset('wasm'),iccUrl:asset('iccs'),isEvalSupported:false,useSystemFonts:true,enableXfa:false}).promise;
const flat = s => s.replace(/\s+/g,' ').trim();
function getLines(items) {
  const lines = [];
  let last;
  for (const item of items) {
    if (!('str' in item)) continue;
    const t=item.str, [,,, ,x,y]=item.transform, h=Math.max(1,item.height || Math.abs(item.transform[3]));
    if (!t.trim()) { if (last && !last.end) last.str += ' '; continue; }
    if (last && !last.end && Math.abs(y-last.y)<Math.max(last.h,h)*0.5 && x>=last.x-2 && x-last.right < 1.4*h) {
      const gap = x-last.right;
      last.str += (gap>h*.14 && !last.str.endsWith(' ') ? ' ' : '') + t;
      last.right=x+item.width; last.end=item.hasEOL;
    } else {
      last={str:t,x,y,right:x+item.width,h,end:item.hasEOL};
      lines.push(last);
    }
  }
  return lines.map(l=>({...l,str:flat(l.str)})).filter(l=>l.str);
}
function pageIndex(lines) {
  const blocks=[], chunk=[];
  const flush=()=>{ if(chunk.length) blocks.push(chunk.splice(0).join(' ')); };
  let prev;
  for (const l of lines) {
    if (prev && (l.y>prev.y+2 || prev.y-l.y>Math.max(prev.h,l.h)*1.85 || Math.abs(l.x-prev.x)>Math.max(l.h*2,30) || Math.abs(l.h-prev.h)>3)) flush();
    chunk.push(l.str); prev=l;
  }
  flush();
  const text = blocks.join(' ');
  const review = text.replace(/\s/g,'').length<45 || /\uFFFD/.test(text) || /(?:\btable\s+\d|표\s*\d)/i.test(text) || lines.filter(l=>/^(?:[\d.,%±−–\-]+\s*)+$/.test(l.str)).length>4;
  return {blocks,review};
}
function parseMeta(first,meta,filename) {
  const m = Object.fromEntries(fields.map(k=>[k,'']));
  const get = key => { const v=meta?.metadata?.get(key); return Array.isArray(v) ? v.join('; ') : typeof v==='string'?v:''; };
  const info=meta?.info||{}, top=first.slice(0,90);
  const text=first.map(l=>l.str).join(' ');
  const candidateTitle = get('dc:title') || info.Title || '';
  const useTitle = s=>s.length>=7 && !/^(?:untitled|microsoft |[\w.-]+\s+\d+\.\.\d+$)|\.pdf$/i.test(s) && (s.includes(' ') || /[가-힣]/.test(s));
  const prominent=top.filter(l=>l.str.length>5 && !/^(?:editorial|research article|open access|review article|doi\b|article$|perspective$|publication date)/i.test(l.str)).sort((a,b)=>b.h-a.h)[0];
  const titleLines=prominent ? top.filter(l=>Math.abs(l.h-prominent.h)<0.8 && Math.abs(l.y-prominent.y)<prominent.h*3 && Math.abs(l.x-prominent.x)<45) : [];
  const title=flat(titleLines.map(l=>l.str).join(' '));
  m.title=useTitle(candidateTitle) ? candidateTitle : title;
  const after=titleLines.length ? first[first.indexOf(titleLines.at(-1))+1] : null;
  let authors=get('dc:creator') || info.Author || '';
  if (!authors && after && after.str.length<350 && !/^(\d|abstract|https?:|doi|department)/i.test(after.str)) authors=after.str.replace(/\d+[\d,]*(?:\*)?/g,'').replace(/,\s*(?=[A-Z][a-z])/g,'; ');
  m.authors=authors.trim();
  const rawDOI = get('prism:doi') || text.match(/\b10\.\d{4,9}\/[a-z\d._;()/:\-]+/i)?.[0] || '';
  const doi=normalizeDOI(rawDOI).replace(/[.,;:]+$/,'');
  if(validDOI(doi)) m.doi=doi;
  m.journal=get('prism:publicationname') || (text.match(/\b(PLoS Comput Biol|PLOS Computational Biology|Journal of Open Source Software)\b/i)?.[1] || '');
  m.year=(get('prism:publicationdate') || text.match(/(?:published|publication date)[\s:]+.{0,35}?\b((?:19|20)\d{2})\b/i)?.[1] || info.CreationDate || '').match(/(?:19|20)\d{2}/)?.[0] || '';
  m.volume=get('prism:volume'); m.issue=get('prism:number'); m.pages=get('prism:pagerange');
  return m;
}
export async function inspectPDF(bytes,filename,tick) {
  const pdf=await openPDF(bytes), pages=[];
  try {
    const metadata=await pdf.getMetadata().catch(()=>null);
    let first=[];
    for(let i=1;i<=pdf.numPages;i++) {
      tick(i,pdf.numPages);
      const page=await pdf.getPage(i);
      try {
        const tc=await page.getTextContent(), lines=getLines(tc.items);
        if(i===1) first=lines;
        pages.push(pageIndex(lines));
      } catch { pages.push({blocks:[],review:true}); }
      page.cleanup();
    }
    return {meta:parseMeta(first,metadata,filename),pages};
  } finally { await pdf.destroy(); }
}
const fold = s=>s.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,' ').trim();
// Each excerpt is a continuous span from one original block. Never concatenate
// different PDF paragraphs into a quotation that was not in the source.
function excerpt(block, token) {
  const folded=fold(block);
  const pos=folded.indexOf(token);
  let start=Math.max(0,pos-60), end=Math.min(block.length,pos+token.length+96);
  if(start){
    const space=block.lastIndexOf(' ',start);
    if(space>=0 && start-space<30)start=space+1;
  }
  if(end<block.length){
    const space=block.indexOf(' ',end);
    if(space>=0 && space-end<30)end=space;
  }
  const before=block.slice(start,pos).match(/.*[.!?]\s+/);
  const after=block.slice(pos+token.length,end).match(/[.!?](?=\s|$)/);
  if(before)start+=before[0].length;
  if(after)end=pos+token.length+after.index+1;
  const selected=block.slice(start,end).trim();
  // Unicode folding (e.g. ligatures) can change offsets. Preserve the literal
  // source block if the estimated window missed its actual matching text.
  return fold(selected).includes(token) ? selected : block;
}

function pageExcerpts(blocks, tokens, phrase) {
  const excerpts=[];
  for(const token of tokens){
    if(excerpts.some(text=>fold(text).includes(token)))continue;
    const block=blocks.find(b=>b.folded.includes(token));
    excerpts.push(excerpt(block.text,block.folded.includes(phrase)?phrase:token));
  }
  return excerpts;
}

export function searchPages(papers,assets,query) {
  const phrase=fold(query);if(!phrase)return [];
  const tokens=[...new Set(phrase.split(' '))],results=[];
  for(const paper of papers){
    const pages=assets.get(paper.id)?.pages || [];
    pages.forEach((page,i)=>{
      const blocks=page.blocks.map(text=>({text,folded:fold(text)}));
      if(!tokens.every(token=>blocks.some(block=>block.folded.includes(token))))return;
      const local=blocks.filter(b=>tokens.every(token=>b.folded.includes(token)));
      const add=(source,score)=>{
        const [quote,...additional]=pageExcerpts(source,tokens,phrase);
        results.push({paperId:paper.id,page:i+1,quote,additional,review:page.review,score});
      };
      if(local.length)for(const block of local)add([block],block.folded.includes(phrase)?3:2);
      else add(blocks,1);
    });
  }
  return results.sort((a,b)=>b.score-a.score);
}
