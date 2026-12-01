export const uid = () => crypto.randomUUID();
export const paragraph = () => ({id: uid(), runs: []});
export function project(name) {
  return {id: uid(), name, style:'acs-numeric', rev: 0, updated: Date.now(), papers: [], notes: [], paragraphs: [paragraph()]};
}
export const fields = ['title','authors','journal','shortJournal','year','doi','volume','issue','pages','articleNumber'];
export const clean = s => (s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export function normalizeDOI(value) {
  let s=String(value||'').trim().replace(/^doi\s*:\s*/i,'');
  if (/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i.test(s)) {
    try {
      const u=new URL(s.includes('://')?s:'https://'+s);
      s=decodeURIComponent(u.pathname.slice(1));
    } catch {return '';}
  }
  return s.trim();
}
export const validDOI = s => typeof s==='string' && /^10\.\d{4,9}\/[^\s<>"?#]+$/i.test(s);
export function doiKey(value) {
  const doi=normalizeDOI(value);
  return validDOI(doi)?doi.toLowerCase():'';
}
export function runText(r) {
  if(typeof r==='string')return r;
  return r && typeof r.text==='string' && ['sup','sub'].includes(r.mark)?r.text:null;
}
export const citationKey = r=>r?.cite||r?.paperId;
export const resolvesTo = (r,notes,papers) => {
  const note=r?.cite?notes.get(r.cite):null;
  if(!r || (r.cite && (!note || (r.paperId && r.paperId!==note.paperId))))return null;
  return papers.get(r.paperId || note?.paperId) || null;
};
export function authorInitials(name) {
  const raw = name.trim();
  if (!raw || !/[a-z]/i.test(raw) || /\b(group|team|consortium|committee|collaboration|organization|association|society|university|network|initiative|agency|institute)\b/i.test(raw)) return raw;
  const comma = raw.indexOf(',');
  const parts = raw.split(/\s+/);
  if (comma < 0 && parts.length < 2) return raw;
  const family = comma >= 0 ? raw.slice(0,comma).trim() : parts.pop();
  const given = comma >= 0 ? raw.slice(comma + 1).trim() : parts.join(' ');
  const initials = given.split(/\s+/).filter(Boolean).map(t => t.split('-').filter(Boolean).map(v => {
    if (/^(?:[\p{Lu}]\.)+$/u.test(v)) return v;
    return (v[0] || '').toUpperCase() + '.';
  }).join('-')).join(' ');
  return initials ? family + ', ' + initials : family;
}
export function bibliography(p) {
  const papers = new Map(p.papers.map(d=>[d.id,d]));
  const notes = new Map(p.notes.map(n=>[n.id,n]));
  const keyPaper=new Map(), firstByDOI=new Map();
  for(const d of p.papers){
    const key=doiKey(d.meta.doi);
    if(key && !firstByDOI.has(key))firstByDOI.set(key,d);
    keyPaper.set(d.id,key?firstByDOI.get(key):d);
  }
  const entries=[],numbers=new Map();
  for(const para of p.paragraphs) for(const r of para.runs){
    if(runText(r)!==null)continue;
    const d=resolvesTo(r,notes,papers);
    if(!d)continue;
    const canonical=keyPaper.get(d.id);
    if(!numbers.has(canonical.id)){entries.push(canonical);numbers.set(canonical.id,entries.length);}
    numbers.set(d.id,numbers.get(canonical.id));
    if(r.cite)numbers.set(r.cite,numbers.get(canonical.id));
  }
  return {entries,numbers,keyPaper};
}
const digits = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export const superscript = n => String(n).split('').map(d=>digits[Number(d)]).join('');
export function inlineCitations(runs,numbers,text,group) {
  const out=[], adjacent=new Set();
  const flush=()=>{if(adjacent.size){out.push(group([...adjacent]));adjacent.clear();}};
  for(const r of runs) {
    const value=runText(r);
    if(value!==null){if(value){flush();out.push(text(value,r.mark));}}
    else adjacent.add(numbers.get(citationKey(r)) || '?');
  }
  flush();return out.join('');
}
export const plain = (runs,numbers,style='acs-numeric')=>inlineCitations(runs,numbers,t=>t,group=>style==='numeric-brackets'?'['+group.join(', ')+']':group.map(n=>n==='?'?'?':superscript(n)).join(','));
export function combine(runs) {
  const out = [];
  for (const r of runs) {
    if (r === '') continue;
    if (typeof r === 'string' && typeof out.at(-1) === 'string') out[out.length - 1] += r;
    else out.push(r);
  }
  return out;
}
export const clone = v => structuredClone(v);
