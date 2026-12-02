import {zipSync,unzipSync,strToU8,strFromU8} from './vendor/fflate.js';
import {fields, uid, runText, resolvesTo} from './model.js?v=10';
import {figureKey,figurePath,validFigure,readFigure,hashBytes} from './figures.js?v=11';
export {hashBytes};
const manifest = 'project.json';
const isText = v => typeof v === 'string';
const idOK = v => isText(v) && /^[\w-]{1,100}$/.test(v);
export async function makeBackup(p, assets) {
  const files = Object.create(null), indexes = {};
  for (const paper of p.papers) {
    if(paper.hasPDF===false)continue;
    const a = assets.get(paper.id);
    if (!a) throw Error('원본 PDF를 찾지 못해 백업을 중단했습니다.');
    files['pdf/' + paper.id + '.pdf'] = [new Uint8Array(await a.blob.arrayBuffer()),{level:0}];
    indexes[paper.id] = a.pages;
  }
  const figures=p.paragraphs.map(para=>para.figure).filter(Boolean);
  for(const f of figures){
    if(!validFigure(f))throw Error('백업할 그림 정보를 확인하세요.');
    const asset=assets.get(figureKey(f.id));
    if(!asset?.blob || asset.projectId!==p.id)throw Error(f.filename+' · 원본 그림을 찾지 못해 백업을 중단했습니다.');
    const bytes=new Uint8Array(await asset.blob.arrayBuffer());
    if(await hashBytes(bytes)!==f.hash)throw Error(f.filename+' · 원본 그림이 일치하지 않아 백업을 중단했습니다.');
    files[figurePath(f)]=[bytes,{level:f.type==='image/png'?0:3}];
  }
  files[manifest] = strToU8(JSON.stringify({format:'soyeon-paper-studio',version:figures.length?3:2,project:p,indexes}));
  return new Blob([zipSync(files,{level:3})],{type:'application/zip'});
}
export async function readBackup(file) {
  const invalid = () => { throw Error('백업 구조 또는 PDF·인용 연결이 올바르지 않습니다.'); };
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>f.name===manifest || /^pdf\/[\w-]+\.pdf$/.test(f.name) || /^figures\/[\w-]+\.(?:svg|png)$/.test(f.name)});
  if (!files[manifest]) invalid();
  const data = JSON.parse(strFromU8(files[manifest]));
  if (data.format !== 'soyeon-paper-studio' || ![1,2,3].includes(data.version)) throw Error('이 작업실에서 지원하는 버전의 백업을 선택하세요.');
  const p = data.project, indexes = data.indexes;
  if (!p || !['acs-numeric','numeric-brackets'].includes(p.style) || !isText(p.name) || !Array.isArray(p.papers) || !Array.isArray(p.notes) || !Array.isArray(p.paragraphs) || !p.paragraphs.length || !indexes) invalid();
  const uniqueIds = arr => {
    const ids = new Set(arr.map(x=>x?.id));
    if (ids.size !== arr.length || !Array.from(ids).every(idOK)) invalid();
    return ids;
  };
  uniqueIds(p.papers); uniqueIds(p.notes); const notes=new Map(p.notes.map(n=>[n.id,n])),papers=new Map(p.papers.map(d=>[d.id,d])); uniqueIds(p.paragraphs);
  p.id = uid(); p.rev=0; p.updated=Date.now();
  const assets = [];
  for (const d of p.papers) {
    const bytes = files['pdf/' + d.id + '.pdf'], pages = indexes[d.id];
    if (!d.meta || !fields.every(k=>isText(d.meta[k])) || !isText(d.filename) || !isText(d.sourceTitle) || !isText(d.hash) || typeof d.confirmed!=='boolean') invalid();
    if(d.reading && (typeof d.reading!=='object' || (d.reading.verified!==undefined && typeof d.reading.verified!=='boolean') || !['reason','memo','page','locator','keywords'].every(k=>d.reading[k]===undefined||isText(d.reading[k]))))invalid();
    if(d.hasPDF===false){if(bytes || pages)invalid();continue;}
    if(!bytes || !strFromU8(bytes.subarray(0,1024)).includes('%PDF-') || !Array.isArray(pages) || !pages.length)invalid();
    for (const page of pages) if (!page || !Array.isArray(page.blocks) || !page.blocks.every(isText) || typeof page.review !== 'boolean') invalid();
    const digest = await hashBytes(bytes);
    if (digest !== d.hash) throw Error('백업 속 PDF가 원본과 일치하지 않습니다.');
    assets.push({projectId:p.id,paperId:d.id,pages,blob:new Blob([bytes],{type:'application/pdf'})});
  }
  for (const n of p.notes) if (!idOK(n.paperId) || !Number.isInteger(n.page) || n.page < 0 || n.page > (indexes[n.paperId]?.length || 0) || !p.papers.some(d=>d.id===n.paperId) || ![n.quote,n.memo,n.label].every(isText)) invalid();
  for (const s of p.paragraphs) if (!Array.isArray(s.runs) || !s.runs.every(r=>runText(r)!==null || !!resolvesTo(r,notes,papers))) invalid();
  const attached=new Set();
  for(const para of p.paragraphs){
    const f=para.figure;if(!f)continue;
    if(data.version!==3 || !validFigure(f) || attached.has(f.id))invalid();
    attached.add(f.id);
    const bytes=files[figurePath(f)];
    if(!bytes)throw Error(f.filename+' · 백업에서 원본 그림을 찾을 수 없습니다.');
    const {figure:info,blob}=await readFigure(new File([bytes],f.filename,{type:f.type}),f.widthMm);
    if(info.hash!==f.hash || info.type!==f.type || info.width!==f.width || info.height!==f.height)
      throw Error(f.filename+' · 백업 속 그림이 원본과 일치하지 않습니다.');
    assets.push({projectId:p.id,paperId:figureKey(f.id),blob});
  }
  if(p.sections && (!Array.isArray(p.sections)||!p.sections.length||!p.sections.every(s=>s&&idOK(s.id)&&isText(s.title)&&isText(s.prompt))))invalid();
  if(p.sections)uniqueIds(p.sections);
  if(p.target && (!isText(p.target.name)||!isText(p.target.url)))invalid();
  if(p.question!==undefined && !isText(p.question))invalid();
  return {p,assets};
}
