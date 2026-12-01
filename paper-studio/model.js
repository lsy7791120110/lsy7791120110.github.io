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
export function hasBibliographicTitle(title) {
  return !!title?.trim() && !/^(?:https?:\/\/|www\.|(?:(?:dx\.)?doi\.org\/)|(?:doi\s*:\s*)?10\.\d{4,9}\/)/i.test(title.trim());
}
function metadataScore(paper) {
  const m=paper.meta, details=paper.details || {};
  const title=hasBibliographicTitle(m.title), authors=!!(m.authors || details.agency)?.trim();
  // Existing projects only have the confirmed flag. New imports distinguish
  // manual confirmation from metadata filled in by a DOI lookup.
  const checked=paper.userConfirmed ?? paper.confirmed;
  return (title ? 1000 : 0) + (checked ? 100 : 0) + (authors ? 30 : 0) +
    [m.journal || details.university,m.year,m.volume,m.issue,m.pages || m.articleNumber,
     m.shortJournal,details.version,details.issued,details.url].filter(value=>value?.trim()).length;
}
function authorList(value) {
  return (value || '').split(/[;\n]+/).map(name=>{
    const parts=name.split(',');
    if(parts.length===2)name=parts[1]+' '+parts[0];
    return clean(name);
  }).filter(Boolean).join('|');
}
function recordsDisagree(members) {
  const titles=new Set(),authors=new Set();
  for(const {meta,details} of members) {
    if(!hasBibliographicTitle(meta.title))continue;
    titles.add(meta.title.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim().replace(/\.$/,''));
    const names=authorList(meta.authors || details?.agency);
    if(names)authors.add(names);
  }
  return titles.size>1 || authors.size>1;
}
export function bibliography(p) {
  const papers = new Map(p.papers.map(d=>[d.id,d]));
  const notes = new Map(p.notes.map(n=>[n.id,n]));
  const keyPaper=new Map(papers), stableIds=new Map(), byDOI=new Map(), doiGroups=[];
  for(const d of p.papers){
    const key=doiKey(d.meta.doi);
    if(!key)continue;
    if(!byDOI.has(key))byDOI.set(key,[]);
    byDOI.get(key).push(d);
  }
  for(const [doi,members] of byDOI){
    if(members.length<2)continue;
    const chosen=members.find(d=>d.id===p.doiRepresentatives?.[doi]);
    const representative=chosen || members.reduce((best,d)=>metadataScore(d)>metadataScore(best)?d:best);
    const conflict=!chosen && recordsDisagree(members);
    for(const d of members){
      keyPaper.set(d.id,representative);
      // Past versions used the first record's ID for the shared BibTeX key.
      stableIds.set(d.id,members[0].id);
    }
    doiGroups.push({doi,members,representative,chosenId:chosen?.id,conflict});
  }
  const entries=[],numbers=new Map(),canonicalNumbers=new Map();
  for(const para of p.paragraphs) for(const r of para.runs){
    if(runText(r)!==null)continue;
    const d=resolvesTo(r,notes,papers);
    if(!d)continue;
    const canonical=keyPaper.get(d.id);
    if(!canonicalNumbers.has(canonical.id)){entries.push(canonical);canonicalNumbers.set(canonical.id,entries.length);}
    const number=canonicalNumbers.get(canonical.id);
    numbers.set(canonical.id,number);numbers.set(d.id,number);
    if(r.cite)numbers.set(r.cite,number);
  }
  // A valid note elsewhere can share either ID with a damaged citation.
  // Resolve the complete run so the damaged link never inherits its number.
  numbers.forRun=run=>{
    const source=resolvesTo(run,notes,papers);
    return source?canonicalNumbers.get(keyPaper.get(source.id).id):undefined;
  };
  for(const group of doiGroups)group.cited=canonicalNumbers.has(group.representative.id);
  return {entries,numbers,keyPaper,stableIds,doiGroups};
}
const digits = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export const superscript = n => String(n).split('').map(d=>digits[Number(d)]).join('');
export const numberForRun=(run,numbers)=>numbers.forRun?numbers.forRun(run):numbers.get(citationKey(run));
export function inlineCitations(runs,numbers,text,group) {
  const out=[], adjacent=new Set();
  const flush=()=>{if(adjacent.size){out.push(group([...adjacent]));adjacent.clear();}};
  for(const r of runs) {
    const value=runText(r);
    if(value!==null){if(value){flush();out.push(text(value,r.mark));}}
    else adjacent.add(numberForRun(r,numbers) || '?');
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
