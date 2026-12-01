import {bibliography} from './model.js?v=4';
import {writeRIS} from './ris.js?v=1';
import {download,safeName,toast} from './ui.js?v=4';
const fold=v=>String(v||'').normalize('NFKC').toLocaleLowerCase();
export const keywords=paper=>[...new Set(String(paper.reading?.keywords||paper.details?.keywords||'').split(/[,;\n]/).map(v=>v.trim()).filter(Boolean))];
export const citedIDs=p=>{const {entries,keyPaper}=bibliography(p),used=new Set(entries.map(d=>d.id));return new Set(p.papers.filter(d=>used.has(keyPaper.get(d.id)?.id)).map(d=>d.id));};
export function filtered(project,{query='',scope='',tag=''}={}){
  const terms=fold(query).trim().split(/\s+/).filter(Boolean), cited=citedIDs(project);
  return project.papers.filter(d=>{
    if(scope==='cited'&&!cited.has(d.id)||scope==='uncited'&&cited.has(d.id)||scope==='review'&&d.confirmed||scope==='pdf'&&d.hasPDF===false)return false;
    if(tag&&!keywords(d).some(k=>fold(k)===tag))return false;
    const hay=fold([d.meta.title,d.meta.authors,d.meta.journal,d.meta.doi,d.meta.year,d.details?.agency,d.filename,...keywords(d)].join(' '));
    return terms.every(t=>hay.includes(t));
  });
}
export function exportRIS(project,scope){
  const records=scope==='cited'?bibliography(project).entries:project.papers;
  if(!records.length){toast('내보낼 참고문헌이 없습니다.');return;}
  download(new Blob([writeRIS(records)],{type:'application/x-research-info-systems;charset=utf-8'}),safeName(project.name)+(scope==='cited'?'-인용문헌':'-전체문헌')+'.ris');
  toast('현재 프로젝트의 RIS '+records.length+'건을 내보냈습니다.');
}
