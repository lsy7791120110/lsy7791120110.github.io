import {clean,doiKey,fields,normalizeDOI,uid,validDOI} from './model.js?v=10';
import {webURL} from './project.js?v=10';
import {lookupDOI} from './crossref.js?v=10';
import {parseImportText} from './bib-import.js?v=10';
import {isRIS,readRIS} from './ris.js?v=10';
import {hashBytes} from './backup.js?v=10';
import {inspectPDF} from './pdf.js?v=10';
import {duplicateHints} from './duplicates.js?v=10';
import {reviewFields} from './export-data.js?v=10';
import {documentKinds} from './templates.js?v=10';
import {fieldNames} from './metadata.js?v=10';
import {readingFields,bindReading,readReading} from './reading.js?v=10';
import {modal,closeModal,$,$$,esc,icon,toast} from './ui.js?v=10';

const aiPrompt='조건에 맞는 논문을 찾아줘. 추천 이유는 따로 쓰고, 마지막에는 복사용 블록을 만들어줘. 실제로 확인한 논문만 골라 DOI 링크를 한 줄에 하나씩 줘. DOI가 없으면 확인한 공식 URL을 줘. 모르는 DOI나 서지정보는 만들지 마.';
const emptyMeta=()=>Object.fromEntries(fields.map(k=>[k,'']));
function plainSource(raw) {
  let line=raw.trim().replace(/^(?:>\s*)+/,'').replace(/^(?:[-*+•▪◦–—]\s+|(?!10\.\d{4,9}[/])\(?\d{1,4}[.)]\s*|\[\d{1,4}\]\s*)/,'').trim();
  const markdown=line.match(/\[[^\]]*\]\(\s*(?:<([^>]+)>|((?:[^()\s]|\([^()]*\))+))(?:\s+["'][^"']*["'])?\s*\)/);
  if(markdown)line=markdown[1]||markdown[2];
  else line=line.replace(/^\*\*|\*\*$/g,'').replace(/^[<`]|[>`]$/g,'').trim();
  const link=webURL(line), direct=normalizeDOI(line);
  if(validDOI(direct))return {doi:direct,url:link};
  if(link){
    const u=new URL(link);
    let path;try{path=decodeURIComponent(u.pathname);}catch{path=u.pathname;}
    const match=path.match(/\/(?:doi\/(?:full\/|abs\/|pdf\/|epdf\/|abstract\/)?|articles?\/|content\/)?(10\.\d{4,9}\/[^\s?#]+)$/i);
    const doi=match?.[1]?.replace(/\/(?:full|abstract|pdf)\/?$/i,'').replace(/\/$/,'')||'';
    return {doi:validDOI(doi)?doi:'',url:link};
  }
  return {doi:'',url:''};
}
function importCandidates(text) {
  if(!isRIS(text))return parseImportText(text);
  const rows=[];
  let chunk=[],ris=false;
  const flush=()=>{
    const value=chunk.join('\n').trim();
    if(value)rows.push(...(ris ? readRIS(value) : parseImportText(value)));
    chunk=[];
  };
  for(const line of text.replace(/^\uFEFF/,'').split(/\r\n?|\n/)){
    if(/^TY {2}-/.test(line)){flush();ris=true;}
    chunk.push(line);
    if(ris && /^ER {2}-/.test(line)){flush();ris=false;}
  }
  flush();
  return rows;
}
function rowFrom(candidate) {
  const plain=plainSource(candidate.raw);
  const meta={...emptyMeta(),...candidate.meta};
  meta.doi=normalizeDOI(meta.doi||plain.doi||plainSource(candidate.details?.url||'').doi);
  const details={...candidate.details};
  if(!details.url && plain.url)details.url=plain.url;
  return {paper:{id:uid(),meta,details,kind:candidate.kind||'article',hasPDF:false,filename:'',hash:'',sourceTitle:'',confirmed:false,importRaw:candidate.raw,
    reading:{keywords:details.keywords||'',verified:false}},raw:candidate.raw,message:candidate.error||'',error:!!candidate.error,
    selected:true,cite:false,lookup:false,manual:false};
}
async function pdfRow(file,tick) {
  const bytes=new Uint8Array(await file.arrayBuffer()),hash=await hashBytes(bytes);
  const {meta,pages}=await inspectPDF(bytes,file.name,tick);
  const row=rowFrom({raw:file.name,meta});
  Object.assign(row.paper,{hasPDF:true,filename:file.name,hash,sourceTitle:meta.title});
  row.asset={paperId:row.paper.id,blob:file,pages};
  return row;
}
function markDuplicates(rows,project) {
  const dois=new Map(),hashes=new Set(),links=new Set(),bibInputs=new Set();
  const bibKey=d=>!doiKey(d.meta.doi) && (/^@\w+\s*[({]/.test(d.importRaw||'') || isRIS(d.importRaw||'')) && d.importRaw.trim().replace(/\s+/g,' ');
  const urlKey=d=>!doiKey(d.meta.doi) && !d.hasPDF && !(isRIS(d.importRaw||'') || /^@/.test(d.importRaw||'')) &&
    webURL(d.details?.url)?.replace(/#.*$/,'');
  for(const d of project.papers){if(doiKey(d.meta.doi))dois.set(doiKey(d.meta.doi),'프로젝트에 등록된 DOI');if(d.hash)hashes.add(d.hash);if(urlKey(d))links.add(urlKey(d));if(bibKey(d))bibInputs.add(bibKey(d));}
  for(const r of rows){
    const d=r.paper,key=doiKey(d.meta.doi),url=urlKey(d),bib=bibKey(d);
    const sameFile=d.hash && hashes.has(d.hash);
    r.repeatedDOI=!sameFile && key && dois.has(key)?key:'';
    if(r.keepDOI!==r.repeatedDOI)r.keepDOI='';
    r.duplicate=(sameFile && '같은 PDF 파일')||(r.repeatedDOI && !r.keepDOI && dois.get(key))||
      (url&&links.has(url)&&'같은 공식 URL')||(bib&&bibInputs.has(bib)&&'같은 서지 레코드')||'';
    if(r.duplicate)continue;
    if(key)dois.set(key,'목록에 반복된 DOI');
    if(d.hash)hashes.add(d.hash);if(url)links.add(url);if(bib)bibInputs.add(bib);
  }
}
function status(r){
  if(r.duplicate)return '중복';
  const m=r.paper.meta;
  if(r.error || !m.title || !(r.lookup||r.manual))return '확인 필요';
  return reviewFields(r.paper).length?'확인 필요':'추가 가능';
}
function metadataInputs(row){
  const d=row.paper;
  const input=(k,label,value)=>'<label class="field">'+esc(label)+'<input data-key="'+k+'" value="'+esc(value||'')+'"></label>';
  return '<label class="field">문헌 유형<select name="importKind">'+Object.entries(documentKinds).map(([k,v])=>'<option value="'+k+'" '+(k===d.kind?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
    fields.map(k=>input(k,fieldNames[k],d.meta[k])).join('')+
    '<div class="source-fields">'+[['agency','기관·대학'],['degree','학위 구분'],['version','버전'],['issued','발행일'],['url','공식 원문 URL']].map(([k,n])=>input(k,n,d.details[k])).join('')+'</div>'+
    '<label class="check-label"><input type="checkbox" name="metaChecked" '+(row.manual?'checked':'')+'>서지정보를 직접 대조했습니다</label>';
}

export function importDialog(project,{save,saveDraft,initialFiles=[]}) {
  const box=modal('논문 가져오기','<p class="small">찾은 자료를 붙여넣고, 저장할 문헌과 지금 인용할 문헌을 고르세요.</p>'+
    '<button class="textbtn" id="copyPrompt">'+icon('copy',15)+'AI에 요청할 문구 복사</button>'+
    '<label class="field">DOI · 공식 URL · BibTeX · RIS<textarea id="importText" rows="5" placeholder="DOI 또는 공식 링크를 한 줄에 하나씩 붙여넣으세요. BibTeX를 붙여넣거나 아래에서 RIS를 불러올 수 있습니다.">'+esc(project.importText||'')+'</textarea></label>'+
    '<label class="field">EndNote·Zotero에서 내보낸 RIS 파일<input type="file" id="importRIS" accept=".ris,.txt,text/plain,application/x-research-info-systems"></label>'+
    '<label class="field">PDF 함께 가져오기<input type="file" id="importPDFs" accept=".pdf,application/pdf" multiple></label>'+
    '<div class="preview-action"><button class="primary" id="previewImport">'+icon('list')+'미리보기 · DOI 조회</button><small>조회할 때 DOI만 Crossref에 보냅니다.</small></div>'+
    '<p id="importProgress" role="status" class="small"></p><div id="importRows"></div><div id="batchButtons" hidden><p class="small">인용할 위치를 지정하지 않았다면 현재 문단 끝에 넣습니다.</p><div class="actions"><button class="outline" id="saveImport">선택한 항목 저장</button><button class="primary" id="citeImport">저장하고 현재 커서에 인용</button></div></div>');
  const area=$('#importText',box), files=$('#importPDFs',box), list=$('#importRows',box), buttons=$('#batchButtons',box),progress=$('#importProgress',box),preview=$('#previewImport',box);
  const risFile=file=>/\.ris$/i.test(file.name)||file.type==='application/x-research-info-systems';
  if(initialFiles.length){
    const transfer=new DataTransfer();for(const file of initialFiles.filter(f=>!risFile(f)))transfer.items.add(file);
    files.files=transfer.files;
  }
  let rows=[],run=0,controller=null,committing=false;
  const valid=seq=>seq===run && box.contains(area) && $('#modal').open;
  const stop=()=>{run++;controller?.abort();};
  $('#modal').addEventListener('close',()=>{if(!box.contains(area)||!$('#modal').open)stop();},{once:true});
  function invalidate(){stop();rows=[];list.replaceChildren();buttons.hidden=true;preview.disabled=false;progress.textContent='';saveDraft(area.value);}
  area.oninput=invalidate;files.onchange=invalidate;
  async function readFiles(input){
    if(!input.length)return;
    try{
      const sources=[];
      for(const file of input){
        if(file.size>5000000)throw Error('RIS 파일은 5MB 이하로 나눠 주세요.');
        const text=await file.text();
        if(!isRIS(text))throw Error('RIS 형식을 확인하세요. EndNote에서 RefMan (RIS)으로 내보내면 됩니다.');
        sources.push(text.trim());
      }
      if(!box.contains(area)||!$('#modal').open)return;
      area.value=[area.value.trim(),...sources].filter(Boolean).join('\n\n');invalidate();
      progress.textContent='RIS를 불러왔습니다. 미리보기에서 저장할 문헌을 확인하세요.';
    }catch(error){if(box.contains(area)&&$('#modal').open)progress.textContent=error.message;}
  }
  $('#importRIS',box).onchange=event=>{
    const input=Array.from(event.target.files);
    event.target.value='';readFiles(input);
  };
  readFiles(initialFiles.filter(risFile));

  $('#copyPrompt').onclick=async()=>{try{await navigator.clipboard.writeText(aiPrompt);toast('AI에 요청할 문구를 복사했습니다.');}catch{area.insertAdjacentHTML('beforebegin','<p class="notice">'+esc(aiPrompt)+'</p>');}};
  function update(){
    markDuplicates(rows,project);
    const hints=duplicateHints([...project.papers,...rows.map(row=>row.paper)]);
    const totals={'추가 가능':0,'중복':0,'확인 필요':0};
    const chosen=rows.filter(r=>r.selected&&!r.duplicate&&!r.blocked);
    for(const [i,r] of rows.entries()){
      const el=list.children[i];if(!el)continue;
      const label=status(r);totals[label]++;
      $('[data-label]',el).textContent=label;$('[data-label]',el).className=label==='확인 필요'?'badge-warn':'tag';
      $('[data-title]',el).textContent=r.paper.meta.title || r.paper.meta.doi || r.paper.details.url || r.raw;
      const m=r.paper.meta;
      $('[data-byline]',el).textContent=[m.authors||r.paper.details.agency,m.journal,m.year,[m.volume,m.issue && '('+m.issue+')'].filter(Boolean).join(' '),m.pages||m.articleNumber,m.doi].filter(Boolean).join(' · ');
      const similar=hints.get(r.paper.id)?.similar || [];
      const keep=$('[name=keepDOI]',el);
      keep.closest('label').hidden=!r.repeatedDOI;
      keep.checked=!!r.keepDOI;
      const message=r.duplicate || r.message || (label==='확인 필요'?'서지정보를 펼쳐 원문과 대조하세요.':'');
      $('[data-message]',el).textContent=[message,similar.length?'병합 후보 · '+similar.map(p=>p.meta.title).join(' / ')+' (각 자료로 보존)':''].filter(Boolean).join(' · ');
      const check=$('[name=saveItem]',el),cite=$('[name=citeItem]',el);check.disabled=!!r.duplicate||!!r.blocked;check.checked=!check.disabled&&r.selected;
      cite.disabled=!check.checked;cite.checked=!cite.disabled&&r.cite;
    }
    $('#saveImport',box).disabled=committing||!chosen.length;$('#citeImport',box).disabled=committing||!chosen.some(r=>r.cite);
    progress.textContent=Object.entries(totals).map(([k,v])=>k+' '+v+'건').join(' · ');
  }
  function render(){
    list.innerHTML=rows.map((r,i)=>'<article data-import-row="'+i+'" class="import-row"><div class="import-row-head"><span data-label></span><strong data-title></strong></div><p class="small import-byline" data-byline></p><p class="review-fields" data-message></p><div class="btnrow"><label class="check-label"><input type="checkbox" name="saveItem"> 프로젝트에 저장</label><label class="check-label"><input type="checkbox" name="citeItem"> 본문에 인용</label></div><label class="check-label" hidden><input type="checkbox" name="keepDOI">같은 DOI를 별도 항목으로 등록</label><details><summary>서지정보·활용 메모 편집</summary><p class="small raw-input">'+esc(r.raw)+'</p><div class="import-fields">'+metadataInputs(r)+'</div>'+readingFields(r.paper.reading)+'</details></article>').join('');
    for(const [i,r] of rows.entries()){
      const el=list.children[i];bindReading(el);
      $('[name=keepDOI]',el).onchange=e=>{r.keepDOI=e.target.checked?r.repeatedDOI:'';r.selected=true;update();};
      $('[name=saveItem]',el).onchange=e=>{r.selected=e.target.checked;if(!r.selected)r.cite=false;update();};
      $('[name=citeItem]',el).onchange=e=>{r.cite=e.target.checked;update();};
      $('[name=importKind]',el).onchange=e=>{r.paper.kind=e.target.value;update();};
      $('[name=metaChecked]',el).onchange=e=>{r.manual=e.target.checked;if(r.manual){r.error=false;r.message='직접 대조한 서지정보입니다.';}update();};
      $$('[data-key]',el).forEach(control=>control.oninput=()=>{
        const k=control.dataset.key,obj=fields.includes(k)?r.paper.meta:r.paper.details;
        obj[k]=control.value.trim();r.lookup=false;r.manual=false;$('[name=metaChecked]',el).checked=false;
        if(k==='doi'||k==='title'){r.lookup=false;r.message='바꾼 서지정보를 원문과 대조하세요.';}
        update();
      });
    }
    buttons.hidden=!rows.length;update();
  }
  preview.onclick=async()=>{
    stop();const seq=run;controller=new AbortController();
    const selectedFiles=[...files.files],text=area.value.replace(/^\s*```(?:bib(?:tex)?|text|markdown|ris)?\s*$/gim,'');
    rows=importCandidates(text).map(rowFrom);buttons.hidden=true;list.replaceChildren();
    if(!rows.length&&!selectedFiles.length){progress.textContent='DOI·공식 링크·BibTeX를 붙여넣거나 PDF를 선택하세요.';return;}
    preview.disabled=true;
    try{
      for(const file of selectedFiles){
        try{const row=await pdfRow(file,(n,total)=>{if(valid(seq))progress.textContent=file.name+' · '+n+'/'+total+'쪽';});
          if(!valid(seq))return;rows.push(row);
        }catch{if(!valid(seq))return;const row=rowFrom({raw:file.name,error:'PDF를 읽지 못했습니다. 파일의 암호나 형식을 확인하세요.'});row.blocked=true;row.selected=false;rows.push(row);}
      }
      markDuplicates(rows,project);
      for(const [i,r] of rows.entries()){
        if(!valid(seq))return;
        const doi=r.paper.meta.doi;if(!validDOI(doi)||r.duplicate)continue;
        progress.textContent='서지정보 조회 중 · '+(i+1)+' / '+rows.length;
        try{
          const data=await lookupDOI(doi,controller.signal);
          if(!valid(seq))return;
          const conflicts=Object.keys(data).filter(k=>k!=='doi' && r.paper.meta[k] && data[k] && clean(r.paper.meta[k])!==clean(data[k]));
          if(!conflicts.includes('title')){
            for(const [k,v] of Object.entries(data))if(v && !r.paper.meta[k])r.paper.meta[k]=v;
          }
          const unsupported=Object.keys(data).filter(k=>k!=='doi' && r.paper.meta[k] && !data[k]);
          r.lookup=!conflicts.length && !unsupported.length;
          if(unsupported.length)r.message='Crossref에서 확인하지 못한 항목 · '+unsupported.map(k=>fieldNames[k]).join(', ');
          if(conflicts.length)r.message='입력과 Crossref가 다릅니다. 기존 값을 보존했습니다. '+conflicts.map(k=>fieldNames[k]+' · '+data[k]).join(' / ');
        }catch{if(!valid(seq))return;r.error=true;r.message='DOI 조회 실패 · 입력은 보존했습니다. 직접 입력하거나 확인 필요 상태로 저장하세요.';}
      }
      if(!valid(seq))return;
      const first=rows.find(r=>!r.duplicate&&!r.blocked);if(first)first.cite=true;
      render();
    }catch(e){if(valid(seq))progress.textContent='입력을 읽을 수 없습니다. 원본은 입력란에 남아 있습니다.';}
    finally{if(valid(seq))preview.disabled=false;}
  };
  async function finish(withCitations){
    if(committing)return;update();
    const chosen=rows.filter(r=>r.selected&&!r.duplicate&&!r.blocked);
    if(!chosen.length || (withCitations&&!chosen.some(r=>r.cite)))return;
    const remaining=rows.filter(r=>!chosen.includes(r)&&!r.duplicate&&!r.asset).map(r=>r.raw).join('\n');
    for(const r of chosen){
      r.paper.reading=readReading(list.children[rows.indexOf(r)]);r.paper.meta.doi=normalizeDOI(r.paper.meta.doi);
      if(r.paper.meta.doi&&!validDOI(r.paper.meta.doi)){r.paper.meta.doi='';r.error=true;r.manual=false;}
      r.paper.confirmed=status(r)==='추가 가능';
      r.paper.userConfirmed=r.manual;
    }
    committing=true;update();closeModal();
    try{await save(chosen,withCitations?chosen.filter(r=>r.cite).map(r=>r.paper):[],remaining);}
    catch(e){toast(e.message,true);}
  }
  $('#saveImport').onclick=()=>finish(false);$('#citeImport').onclick=()=>finish(true);
}
