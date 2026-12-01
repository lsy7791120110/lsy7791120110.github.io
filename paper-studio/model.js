export const uid = () => crypto.randomUUID();
export const paragraph = () => ({id: uid(), runs: []});
export function project(name) {
  return {id: uid(), name, style:'acs-numeric', rev: 0, updated: Date.now(), papers: [], notes: [], paragraphs: [paragraph()]};
}
export const fields = ['title','authors','journal','shortJournal','year','doi','volume','issue','pages','articleNumber'];
export const clean = s => (s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export const normalizeDOI = s => s.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i,'').trim();
export const validDOI = s => /^10\.\d{4,9}\/[^\s<>"?#]+$/i.test(s);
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
  const entries = [], numbers = new Map(), byPaper = new Map();
  for (const para of p.paragraphs) for (const run of para.runs) {
    if (typeof run === 'string') continue;
    const note=notes.get(run.cite);
    const paper = note && (!run.paperId || run.paperId===note.paperId) && papers.get(run.paperId || note.paperId);
    if (!paper) continue;
    const m = paper.meta;
    const key = paper.confirmed && m.doi ? 'doi/' + normalizeDOI(m.doi).toLowerCase() :
      (!paper.kind || paper.kind==='article') && paper.confirmed && m.title && m.authors && m.year ? [m.title,m.authors,m.year].map(clean).join('/') : paper.id;
    if (!byPaper.has(key)) { entries.push(paper); byPaper.set(key, entries.length); }
    numbers.set(run.cite, byPaper.get(key));
  }
  return {entries, numbers};
}
const digits = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export const superscript = n => String(n).split('').map(d=>digits[Number(d)]).join('');
export function inlineCitations(runs,numbers,text,group) {
  const out=[], adjacent=new Set();
  const flush=()=>{if(adjacent.size){out.push(group([...adjacent]));adjacent.clear();}};
  for(const r of runs) {
    if(typeof r==='string'){if(r){flush();out.push(text(r));}}
    else adjacent.add(numbers.get(r.cite));
  }
  flush();return out.join('');
}
export const plain = (runs,numbers)=>inlineCitations(runs,numbers,t=>t,group=>group.map(superscript).join(','));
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
