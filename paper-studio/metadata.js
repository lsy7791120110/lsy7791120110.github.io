import {fieldDetails,readFieldDetails,metadataGaps} from './templates.js';
import {clean, fields, normalizeDOI, validDOI} from './model.js';
import {modal, closeModal, $, esc} from './ui.js';
export const fieldNames={title:'논문 제목',authors:'저자 · 게재 순서',journal:'저널 정식명',shortJournal:'확인된 저널 약칭',year:'발행 연도',volume:'권',issue:'호',pages:'페이지 범위',articleNumber:'논문 번호',doi:'DOI'};
export function missing(m) {
  return ['title','authors','journal','year','volume','issue',...(!m.articleNumber?['pages']:[]),'doi'].filter(k=>!m[k]).map(k=>k==='pages'?'페이지 또는 논문 번호':fieldNames[k]);
}
export function review(d,onSave,after,project,existing=[]) {
  const field=k=>'<label class="field">'+fieldNames[k]+(k==='authors'?'<small class="muted"> · 한 줄에 한 명, 성, 이름 순</small>':'')+(k==='authors'?'<textarea rows="3" name="authors">'+esc(d.meta.authors.split(/;\s*/).join('\n'))+'</textarea>':'<input name="'+k+'" value="'+esc(d.meta[k])+'">')+'</label>';
  const form=modal('서지정보 검토','<p class="small raw-title">'+esc(d.hasPDF===false?'링크·수기 등록 문서':'PDF 원본 · '+d.filename)+'</p><p class="notice">확인한 값만 입력하세요. DOI가 없는 문서도 저장할 수 있습니다.</p><form id="metaForm">'+fieldDetails(project,d)+field('title')+field('authors')+field('journal')+field('shortJournal')+'<div class="field-grid">'+['year','volume','issue','articleNumber'].map(field).join('')+'</div>'+field('pages')+field('doi')+'<button type="button" class="outline" id="lookup">DOI로 후보 조회</button><p class="small">조회할 때 입력한 DOI만 Crossref에 보냅니다.</p><div id="lookupResult" aria-live="polite"></div><p id="missing" class="review-fields"></p><div class="actions"><button class="primary" type="submit">확인한 서지정보 저장</button></div></form>').querySelector('form');
  let mismatch=null,acknowledged=false;
  const take=()=>Object.fromEntries(fields.map(k=>[k,form.elements[k].value.trim()]));
  const update=()=>{const candidate={...d,details:{...d.details},meta:take()};readFieldDetails(form,candidate);const empty=metadataGaps(candidate);$('#missing',form).textContent=empty.length?'미입력 · '+empty.join(', ') : '주요 항목이 입력되었습니다.';};
  form.addEventListener('input',update); update();
  form.onsubmit=e=>{
    e.preventDefault();const m=take();m.doi=normalizeDOI(m.doi);
    if(m.doi && !validDOI(m.doi)) {form.elements.doi.setCustomValidity('10.으로 시작하는 DOI를 확인하세요.');form.elements.doi.reportValidity();return;}
    if(mismatch && m.doi.toLowerCase()===mismatch.doi.toLowerCase() && (!acknowledged || clean(m.title)!==clean(mismatch.title))){
      const result=$('#lookupResult',form);result.querySelector('.mismatchHelp')?.remove();
      const message=document.createElement('p');message.className='notice mismatchHelp';message.textContent='제목이 다른 DOI입니다. 정확한 DOI로 고치거나 비우세요. PDF 제목 추출 오류라면 원문 제목을 바로잡고 일치 여부를 직접 확인하세요.';result.append(message);result.scrollIntoView({block:'center'});return;
    }
    m.authors=m.authors.split(/[;\n]+/).map(x=>x.trim()).filter(Boolean).join('; ');
    const duplicate=m.doi && existing.find(x=>x.id!==d.id && normalizeDOI(x.meta.doi||'').toLowerCase()===m.doi.toLowerCase());
    if(duplicate && !confirm('이 프로젝트에 같은 DOI의 자료가 있습니다. 두 자료를 유지하고 같은 문헌 번호를 사용할까요?'))return;
    readFieldDetails(form,d);for(const para of project.paragraphs)if(para.runs.some(r=>r.paperId===d.id))para.verified=false;d.meta=m;d.confirmed=true;closeModal();onSave();after?.();
  };
  if(d.hasPDF===false)form.elements.title.required=true;
  form.elements.doi.oninput=()=>form.elements.doi.setCustomValidity('');
  $('#lookup',form).onclick=async(e)=>{
    const btn=e.currentTarget, target=$('#lookupResult',form), doi=normalizeDOI(form.elements.doi.value);
    if(!validDOI(doi)){target.textContent='조회할 DOI를 먼저 입력하세요.';return;}
    target.textContent='Crossref 조회 중…';btn.disabled=true;
    try{
      const url='https://api.crossref.org/works/'+encodeURIComponent(doi);
      const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(15000)});
      if(!r.ok)throw Error();
      const m=(await r.json()).message;
      const proposal={title:m.title?.[0] || '',authors:(m.author||[]).map(a=>[a.family,a.given].filter(Boolean).join(', ')||a.name||'').join('\n'),journal:m['container-title']?.[0]||'',year:String(m.published?.['date-parts']?.[0]?.[0]||''),volume:m.volume||'',issue:m.issue||'',pages:m.page||'',articleNumber:m['article-number']||'',doi:m.DOI||doi};
      const match=clean(d.sourceTitle) && clean(d.sourceTitle)===clean(proposal.title);
      mismatch=match?null:{doi,title:proposal.title};acknowledged=false;
      target.innerHTML='<div class="notice raw-title"><b>'+(match?'제목이 일치합니다.':'제목 일치 미확인 · 원문을 확인하세요.')+'</b><br>PDF 후보 · '+esc(d.sourceTitle||d.filename)+'<br>DOI 후보 · '+esc(proposal.title)+'<br>'+esc(proposal.authors.replaceAll('\n','; '))+'<br>'+esc(proposal.journal)+' '+esc(proposal.year)+'</div><button type="button" class="outline">검토한 조회 후보를 입력란에 적용</button>';
      if(!match){
        const verify=document.createElement('label');verify.className='check-label';verify.innerHTML='<input type="checkbox">PDF 원문에서 조회 후보와 같은 제목임을 직접 확인했습니다';target.append(verify);$('input',verify).onchange=e=>acknowledged=e.target.checked;
      }
      $('button',target).onclick=()=>{for(const [k,v] of Object.entries(proposal))if(v)form.elements[k].value=v;form.elements.doi.setCustomValidity('');if(match){target.textContent='후보를 적용했습니다. 내용을 대조한 뒤 저장하세요.';}else{$('button',target).textContent='조회 후보 적용됨';}update();};
    }catch{target.textContent='DOI를 조회할 수 없습니다. 원문을 보고 직접 입력하세요.';}finally{btn.disabled=false;}
  };
}
