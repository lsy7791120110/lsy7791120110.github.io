import {bibliography, runText, hasBibliographicTitle} from './model.js?v=10';
import {metadataGaps} from './templates.js?v=10';

function citationIssue(run, papers, notes) {
  if (!run || typeof run !== 'object') return '문헌 연결 정보 없음';
  if (run.cite) {
    const note=notes.get(run.cite);
    if (!note) return '연결된 근거가 없음';
    if (!papers.has(note.paperId)) return '근거의 원문 자료가 없음';
    if (run.paperId && run.paperId!==note.paperId) return '인용 문헌과 근거의 원문이 다름';
    return '';
  }
  return papers.has(run.paperId) ? '' : '연결된 문헌이 없음';
}

export function reviewFields(paper) {
  const m=paper.meta || {}, d=paper.details || {};
  const fields=paper.kind==='thesis'
    ? [[m.title,'제목'],[m.authors,'저자'],[d.university || d.agency,'학위 수여기관'],[m.year,'연도'],[d.degree,'학위 종류'],[d.url || m.doi,'공식 원문 URL·DOI']]
      .filter(([value])=>!value?.trim()).map(([,label])=>label)
    : metadataGaps(paper);
  const title=paper.meta?.title?.trim() || '';
  // Some importers use the input link itself as a temporary title.
  if (title && !hasBibliographicTitle(title)) fields.push('URL·DOI 외 문헌 제목');
  return fields;
}

export function exportReview(project,scope='cited') {
  if (!['cited','all'].includes(scope)) throw Error('지원하지 않는 내보내기 범위입니다.');
  const papers=new Map(project.papers.map(p=>[p.id,p]));
  const notes=new Map(project.notes.map(n=>[n.id,n]));
  const broken=[];
  for (const [paragraphIndex,para] of project.paragraphs.entries()) {
    for (const run of para.runs) {
      if (runText(run)!==null) continue;
      const reason=citationIssue(run,papers,notes);
      if (reason) broken.push({paragraphId:para.id,paragraphIndex,reason});
    }
  }
  const {entries:cited,keyPaper,numbers,stableIds,doiGroups}=bibliography(project);
  const conflicts=doiGroups.filter(group=>group.cited && group.conflict);
  const entries=scope==='all' ? project.papers.slice() : cited;
  const partial=entries.map(paper=>({paper,fields:reviewFields(paper),unconfirmed:!paper.confirmed}))
    .filter(row=>row.unconfirmed || row.fields.length);
  return {entries,keyPaper,numbers,stableIds,doiGroups,conflicts,broken,partial};
}

export function manuscriptIssue(review) {
  const reasons=[];
  if(review.broken.length)reasons.push('끊긴 인용 · '+[...new Set(review.broken.map(row=>'문단 '+(row.paragraphIndex+1)+' ('+row.reason+')'))].join(', '));
  if(review.conflicts.length)reasons.push('대표 서지정보를 선택하세요 · '+review.conflicts.map(group=>group.doi).join(', '));
  return reasons.join(' / ');
}

export function bibKey(paper,stableId=paper.id) {
  const id=String(stableId);
  // Keep ordinary UUID keys compatible with past exports. BibTeX compares
  // citation keys case-insensitively, so encode noncanonical IDs losslessly.
  if (/^[a-z0-9_-]+$/.test(id)) return 'paper-'+id;
  return 'paper.enc.'+Array.from(new TextEncoder().encode(id),b=>b.toString(16).padStart(2,'0')).join('');
}
