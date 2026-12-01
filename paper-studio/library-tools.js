import {bibliography} from './model.js?v=10';
import {writeRIS} from './ris.js?v=10';
import {reviewFields,exportReview,manuscriptIssue} from './export-data.js?v=10';
import {download,safeName,toast} from './ui.js?v=10';

const fold = value => String(value || '').normalize('NFKC').toLocaleLowerCase();
export const keywords = paper => [...new Set(String(paper.reading?.keywords ?? paper.details?.keywords ?? '')
  .split(/[,;\n]/).map(value => value.trim()).filter(Boolean))];
export const needsReview = paper => !paper.confirmed || reviewFields(paper).length > 0;

export function filtered(project, {query='', scope='', tag='', attachment=''}={}) {
  const terms = fold(query).trim().split(/\s+/).filter(Boolean);
  const {entries,keyPaper} = bibliography(project);
  const cited = new Set(entries.map(d => d.id));
  return project.papers.filter(d => {
    const used = cited.has(keyPaper.get(d.id).id);
    if (scope === 'cited' && !used || scope === 'uncited' && used) return false;
    if (scope === 'review' && !needsReview(d)) return false;
    if (attachment === 'yes' && d.hasPDF === false || attachment === 'no' && d.hasPDF !== false) return false;
    const tags = keywords(d);
    if (tag && !tags.some(k => fold(k) === tag)) return false;
    const haystack = fold([d.meta.title,d.meta.authors,d.meta.journal,d.meta.doi,d.meta.year,d.details?.agency,d.filename,...tags].join(' '));
    return terms.every(term => haystack.includes(term));
  });
}

export function exportRIS(project,scope) {
  const review=exportReview(project,scope), {entries}=review;
  const issue=scope==='cited' && manuscriptIssue(review);
  if (issue) { toast(issue+' · 내보내기 탭에서 확인하세요.',true); return; }
  if (!entries.length) { toast('내보낼 참고문헌이 없습니다.'); return; }
  const suffix = scope === 'cited' ? '-인용문헌' : '-전체문헌';
  download(new Blob([writeRIS(entries)],{type:'application/x-research-info-systems;charset=utf-8'}),safeName(project.name)+suffix+'.ris');
  toast('현재 프로젝트의 RIS '+entries.length+'건을 내보냈습니다.');
}
