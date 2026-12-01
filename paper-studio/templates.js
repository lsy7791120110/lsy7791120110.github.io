import {resolvesTo,runText} from './model.js?v=10';
import { $, $$, esc, modal, closeModal } from './ui.js?v=10';

export const documentKinds = {
  article: '저널 논문', law: '법령', guideline: '가이드라인', report: '기관 보고서', dataset: '데이터셋', thesis:'학위논문'
};
const regulatory = {
  country: '국가·지역', agency: '발행기관·대학', degree:'학위 구분', version: '문서 버전', issued: '발행일', effective: '시행일',
  accessed: '원문 확인일', url: '공식 원문 URL', clause: '원문에서 확인한 조항'
};
const ai = {
  dataset: '데이터셋·출처', split: '학습·검증·테스트 분할', baseline: '비교모델',
  metric: '성능 지표·결과', conditions: '평가 조건', external: '외부 검증 여부',
  code: '코드 공개 여부·위치', data: '데이터 공개 여부·위치'
};
const docTitle = d => d.meta?.title || d.filename || '제목 미입력';
const valueOf = (d,key) => d.details?.[key] || '';
const nonblank = s => typeof s==='string' && s.trim().length>0;

function publicURL(raw) {
  try {
    const url=new URL(raw);
    return ['https:','http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}
function link(raw,label) {
  const url=publicURL(raw);
  if (!url) return raw ? esc(raw) : '<span class="template-muted">미입력</span>';
  return '<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(label || raw)+'</a>';
}
function groupFields(labels,d) {
  return Object.entries(labels).map(([key,name])=>{
    const field='info_'+key, value=esc(valueOf(d,key));
    const control=Object.hasOwn(ai,key)
      ? '<textarea rows="2" name="'+field+'">'+value+'</textarea>'
      : '<input name="'+field+'" '+(key==='url'?'type="url"':'type="text"')+' value="'+value+'">';
    return '<label class="field">'+esc(name)+control+'</label>';
  }).join('');
}
export function fieldDetails(p,d) {
  const options=Object.entries(documentKinds).map(([value,label])=>
    '<option value="'+value+'"'+(value===(d.kind||'article')?' selected':'')+'>'+label+'</option>').join('');
  let html='<label class="field">문헌 유형<select name="resourceKind">'+options+'</select></label>';
  html+='<details class="template-disclosure"><summary>기관 문서·규제 정보</summary><div class="template-fields">'+groupFields(regulatory,d)+'</div></details>';
  if (p.field==='ai' || Object.keys(ai).some(k=>nonblank(valueOf(d,k)))) {
    html+='<details class="template-disclosure"><summary>AI 신약개발 비교 항목</summary><p class="small">지표를 기록할 때 데이터 분할과 시험 조건을 함께 적으세요.</p><div class="template-fields">'+groupFields(ai,d)+'</div></details>';
  }
  return html;
}
export function readFieldDetails(form,d) {
  const kind=form.elements.resourceKind?.value;
  if (Object.hasOwn(documentKinds,kind)) d.kind=kind;
  d.details={...(d.details||{})};
  for(const key of [...Object.keys(regulatory),...Object.keys(ai)]) {
    const input=form.elements.namedItem('info_'+key);
    if(input) d.details[key]=input.value.trim();
  }
}
const tdValue = value => nonblank(value) ? esc(value) : '<span class="template-muted">미입력</span>';
function reviewKind(p) {
  return p.fieldLabel || (p.field==='regulatory'?'규제과학':p.field==='ai'?'AI 신약개발':'일반');
}
function metricConditions(items) {
  if (items.length<2) return '지표와 시험 조건을 함께 확인하세요.';
  const dimensions=['dataset','split','conditions','metric'];
  if (items.some(({paper})=>dimensions.some(k=>!nonblank(valueOf(paper,k))))) {
    return '데이터셋·분할·지표·평가 조건 중 미입력 항목이 있습니다. 성능 수치의 직접 비교를 보류하세요.';
  }
  if (['dataset','split','conditions'].some(k=>new Set(items.map(({paper})=>valueOf(paper,k).trim())).size>1)) {
    return '기록된 평가 조건 또는 데이터가 서로 다릅니다. 성능 수치의 직접 비교를 보류하세요.';
  }
  return '데이터·조건 표기가 같아도 지표의 정의와 시험 집단을 원문에서 확인한 뒤 비교하세요.';
}
export function showCompare(p,openNote) {
  const papers=new Map(p.papers.map(d=>[d.id,d]));
  const notes=p.notes.filter(n=>papers.has(n.paperId));
  const question=n=>n.question?.trim() || p.question?.trim() || '';
  const questions=[...new Set(notes.map(question).filter(nonblank))];
  const box=modal('근거 비교표','<div class="comparison-controls"><label class="field">비교 단위<select name="comparisonUnit"><option value="note">저장한 근거</option><option value="paper">프로젝트 자료</option></select></label><label class="field">연구 질문<select name="comparisonQuestion"><option value="">모든 질문</option>'+questions.map((q,i)=>'<option value="'+i+'">'+esc(q)+'</option>').join('')+'</select></label></div><div class="comparison-body"></div>');
  const unit=$('[name=comparisonUnit]',box), filter=$('[name=comparisonQuestion]',box), body=$('.comparison-body',box);
  if(!notes.length)unit.value='paper';
  let offset=0;
  function draw() {
    const query=filter.value==='' ? '' : questions[Number(filter.value)];
    const chosen=notes.filter(n=>!query || question(n)===query);
    const noteMode=unit.value==='note';
    const items=noteMode ? chosen.map(note=>({note,paper:papers.get(note.paperId)})) :
      p.papers.filter(d=>!query || chosen.some(n=>n.paperId===d.id)).map(paper=>({paper}));
    if(!items.length) {
      body.innerHTML='<p class="template-empty">'+(p.papers.length?'이 조건에 맞는 근거가 없습니다.':'자료를 등록하면 같은 항목으로 나란히 비교할 수 있습니다.')+'</p>';return;
    }
    const chunk=items.slice(offset,offset+4);
    const row=(label,render)=>'<tr><th scope="row">'+label+'</th>'+chunk.map(item=>'<td>'+render(item)+'</td>').join('')+'</tr>';
    const textrow=(label,callback)=>row(label,item=>tdValue(callback(item)));
    let rows=textrow('문헌 유형',i=>documentKinds[i.paper.kind||'article']);
    if(noteMode) {
      rows+=row('원문 위치',({note})=>'<button type="button" class="outline" data-open-note="'+esc(note.id)+'">'+(note.page>0?'PDF '+esc(note.page)+'쪽 열기':'등록한 원문 보기')+'</button>'+(note.label?'<br>'+esc(note.label):''));
      rows+=textrow('원문',i=>i.note.quote)+textrow('내가 이해한 내용',i=>i.note.memo)+textrow('원고에 쓸 주장',i=>i.note.claim);
      if(questions.length)rows+=textrow('연구 질문',i=>question(i.note));
    }
    if(p.field==='regulatory') {
      if(noteMode)rows+=textrow('근거의 성격',i=>i.note.nature||'미분류');
      for(const [key,label] of Object.entries(regulatory)) {
        if(key==='degree' && !chunk.some(i=>i.paper.kind==='thesis'))continue;
        rows+=key==='url' ? row(label,i=>link(valueOf(i.paper,key))) : textrow(label,i=>valueOf(i.paper,key));
      }
    }
    if(p.field==='ai') {
      for(const [key,label] of Object.entries(ai)) {
        if(key==='conditions')continue;
        if(key==='metric') {
          rows+=row('성능과 평가 조건',i=>'<b>지표·결과</b><br>'+tdValue(valueOf(i.paper,key))+'<br><b>평가 조건</b><br>'+tdValue(valueOf(i.paper,'conditions')));
        } else rows+=textrow(label,i=>valueOf(i.paper,key));
      }
    }
    if(!noteMode && p.field==='general') {
      rows+=textrow('저자',i=>i.paper.meta.authors)+textrow('저널',i=>i.paper.meta.journal)+textrow('연도',i=>i.paper.meta.year);
    }
    const caption=reviewKind(p)+' · '+(noteMode?'근거 ':'자료 ')+(offset+1)+'–'+(offset+chunk.length)+' / '+items.length;
    body.innerHTML=(p.field==='ai'?'<p class="notice">'+metricConditions(chunk)+'</p>':'')+
      '<div class="comparison-scroll" tabindex="0" aria-label="비교표 가로 스크롤"><table class="comparison-table"><caption>'+caption+'</caption><thead><tr><th scope="col">비교 항목</th>'+chunk.map(({paper})=>'<th scope="col">'+esc(docTitle(paper))+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'+
      (items.length>4?'<div class="comparison-pager"><button type="button" class="outline" data-by="-4" '+(offset===0?'disabled':'')+'>이전 자료</button><button type="button" class="outline" data-by="4" '+(offset+4>=items.length?'disabled':'')+'>다음 자료</button></div>':'');
    $$('[data-by]',body).forEach(b=>b.onclick=()=>{offset+=Number(b.dataset.by);draw();});
    $$('[data-open-note]',body).forEach(b=>b.onclick=()=>{const note=notes.find(n=>n.id===b.dataset.openNote);if(note){closeModal();openNote(note);}});
  }
  unit.onchange=filter.onchange=()=>{offset=0;draw();};draw();
}

export function metadataGaps(d) {
  const m=d.meta || {}, info=d.details || {}, gaps=[];
  const need=(value,label)=>{if(!nonblank(value))gaps.push(label);};
  need(m.title,'제목');
  if(!d.kind || d.kind==='article') {
    need(m.authors,'저자');need(m.journal || m.shortJournal,'저널명');need(m.year,'연도');
    need(m.volume,'권');need(m.issue,'호');need(m.pages||m.articleNumber,'페이지·논문 번호');need(m.doi,'DOI');
  } else {
    need(info.agency,'발행기관');need(info.version||info.issued||m.year,'버전·발행 시점');
    if(!publicURL(info.url))gaps.push('공식 원문 URL');
    need(info.accessed,'원문 확인일');
  }
  return gaps;
}

const generalChecks={
  tables:'표의 번호·단위와 표 본문이 일치하는가?',
  figures:'그림의 번호·범례와 본문에서 참조한 위치가 일치하는가?',
  supplement:'보충자료의 번호·파일과 본문에서 참조한 내용이 일치하는가?'
};
const fieldChecks={
  regulatory:{
    scope:'적용 국가·기관·대상과 법적 요구 또는 기관 권고를 구분했는가?',
    dates:'인용한 버전의 발행일·시행일과 원문 확인일을 대조했는가?',
    clauses:'인용된 조항과 PDF 쪽이 해당 버전의 공식 원문과 일치하는가?'
  },
  ai:{
    leakage:'데이터 중복과 학습·검증·테스트 간 누수 가능성을 확인했는가?',
    reproducibility:'실험 설정, 코드·데이터 공개 범위와 재현 방법을 기록했는가?',
    limits:'외부 검증 여부와 데이터·모델의 한계를 설명했는가?',
    prediction:'모델 예측 결과와 실험으로 검증한 결과를 구분했는가?',
    metrics:'비교모델의 평가 조건과 성능 지표의 정의를 대조했는가?'
  }
};
const statusOptions={pending:'확인 전',done:'직접 확인',na:'해당 없음'};
function checkValue(v){return v===true?'done':Object.hasOwn(statusOptions,v)?v:'pending';}
function manualFields(p,items) {
  return Object.entries(items).map(([key,label])=>{
    const options=Object.entries(statusOptions).map(([value,text])=>'<option value="'+value+'" '+(checkValue(p.checks?.[key])===value?'selected':'')+'>'+text+'</option>').join('');
    return '<label class="manual-check"><span>'+label+'</span><select data-manual="'+key+'">'+options+'</select></label>';
  }).join('');
}
const words=para=>para.runs.map(r=>runText(r)||'').join('').trim();
function sectionOf(p,para) {
  const item=p.sections?.find(s=>s.id===(para.sectionId??para.section));
  return item?.title || item?.name || '';
}
export function paraTitle(p,para) {
  const number=p.paragraphs.filter(row=>row.sectionId===para.sectionId).indexOf(para)+1;
  return [sectionOf(p,para),'문단 '+number].filter(Boolean).join(' · ');
}
function claimRow(p,para,notes,papers) {
  const citations=para.runs.filter(r=>runText(r)===null);
  const valid=citations.filter(r=>resolvesTo(r,notes,papers));
  const text=words(para);
  return '<div class="review-item"><div><button type="button" class="template-open" data-para="'+esc(para.id)+'">'+esc(paraTitle(p,para))+'</button><span class="small"> · '+(valid.length?'연결된 인용 '+valid.length+'개':'연결된 인용 없음')+'</span></div><p>'+esc(text.length>160?text.slice(0,157)+'…':text)+'</p><label class="check-label"><input type="checkbox" data-verified="'+esc(para.id)+'" '+(para.verified===true?'checked':'')+'>이 문단의 주장과 근거를 직접 확인했습니다</label></div>';
}
function targetSection(target) {
  const t=target||{}, verified=t.verified===true && nonblank(t.name) && publicURL(t.url);
  return '<section class="check-block"><h3>목표 저널</h3>'+
    (verified?'<p><strong>'+esc(t.name)+'</strong> · '+link(t.url,'직접 확인한 공식 투고규정')+'</p>'+
      (t.requirements?'<p class="journal-requirements">'+esc(t.requirements)+'</p>':''):
      '<p class="small">일반 점검표 · '+(t.name?esc(t.name)+'의 ':'')+'공식 투고규정 확인 전입니다.</p>')+
    '<details class="template-disclosure"><summary>목표 저널과 공식 투고규정 설정</summary><form class="journal-form"><label class="field">저널명<input name="journalName" value="'+esc(t.name||'')+'"></label><label class="field">공식 투고규정 URL<input type="url" name="journalUrl" value="'+esc(t.url||'')+'"></label><label class="check-label"><input type="checkbox" name="verified" '+(verified?'checked':'')+'>출판사·저널 공식 페이지에서 투고규정을 직접 확인했습니다</label><label class="field">공식 페이지에서 확인한 저널별 요구사항<textarea rows="2" name="requirements">'+esc(t.requirements||'')+'</textarea></label><button class="outline" type="submit">저널 정보 저장</button></form></details></section>';
}
export function renderChecks(container,p,save,onReviewPaper,onOpenParagraph) {
  const checked=p.checks||{};
  const papers=new Map(p.papers.map(d=>[d.id,d])), notes=new Map(p.notes.map(n=>[n.id,n]));
  const cited=new Set(), bad=[];
  for(const para of p.paragraphs) for(const r of para.runs) {
    if(runText(r)!==null)continue;
    const paper=resolvesTo(r,notes,papers);if(paper)cited.add(paper.id);else bad.push(para);
  }
  const paragraphs=p.paragraphs.filter(para=>words(para));
  const pending=paragraphs.filter(para=>para.verified!==true), done=paragraphs.filter(para=>para.verified===true);
  const gaps=p.papers.map(d=>({d,missing:metadataGaps(d)})).filter(x=>x.missing.length || !x.d.confirmed).sort((a,b)=>Number(cited.has(b.d.id))-Number(cited.has(a.d.id)));
  const tasks={...generalChecks,...(fieldChecks[p.field]||{})};
  const waiting=Object.keys(tasks).filter(key=>checkValue(checked[key])==='pending').length;
  const rerender=()=>renderChecks(container,p,save,onReviewPaper,onOpenParagraph);
  container.innerHTML='<div class="submission-checks">'+targetSection(p.target)+
    '<section class="check-block"><h3>근거 확인이 필요한 주장 <span>'+pending.length+'문단</span></h3>'+
    (paragraphs.length?'<p class="small">문단마다 주장과 원문을 대조하고 직접 확인한 항목을 표시하세요.</p>':'<p class="small">원고를 작성하면 이곳에서 문단의 근거를 점검할 수 있습니다.</p>')+
    pending.map(para=>claimRow(p,para,notes,papers)).join('')+
    (done.length?'<details class="template-disclosure"><summary>직접 확인한 문단 '+done.length+'개</summary>'+done.map(para=>claimRow(p,para,notes,papers)).join('')+'</details>':'')+'</section>'+
    '<section class="check-block"><h3>서지정보 누락·검토 <span>'+gaps.length+'건</span></h3>'+
    (gaps.length?'<p class="small">미기재 항목은 원문에서 적용 여부를 확인하세요. 온라인 선공개 논문은 페이지가 없을 수 있습니다.</p>'+gaps.map(({d,missing})=>
      '<div class="review-item"><button type="button" class="template-open" data-review="'+esc(d.id)+'">'+esc(docTitle(d))+'</button> <span class="tag">'+(cited.has(d.id)?'원고에 인용':'미인용')+'</span><p class="small">'+esc([!d.confirmed?'서지 후보 미확인':'',missing.length?'미기재 · '+missing.join(', '):''].filter(Boolean).join(' / '))+'</p></div>').join(''):'<p class="small">등록 자료에서 미기재된 점검 항목을 찾지 못했습니다.</p>')+'</section>'+
    '<section class="check-block"><h3>끊긴 인용 <span>'+bad.length+'개</span></h3>'+
    (bad.length?[...new Set(bad)].map(para=>'<button type="button" class="template-open" data-para="'+esc(para.id)+'">'+esc(paraTitle(p,para))+'에서 출처 연결 확인</button>').join(''):'<p class="small">현재 원고에서 끊긴 문헌 연결을 찾지 못했습니다.</p>')+'</section>'+
    '<section class="check-block"><h3>표·그림·보충자료와 연구 점검 <span>확인 전 '+waiting+'개</span></h3>'+manualFields(p,generalChecks)+
    (fieldChecks[p.field]?'<h4>'+reviewKind(p)+' 점검</h4>'+manualFields(p,fieldChecks[p.field]):'')+
    '<label class="field">아직 확인할 번호·파일·항목<textarea rows="2" name="outstanding">'+esc(checked.outstanding||'')+'</textarea></label></section></div>';
  $$('[data-review]',container).forEach(b=>b.onclick=()=>onReviewPaper(papers.get(b.dataset.review)));
  $$('[data-para]',container).forEach(b=>b.onclick=()=>onOpenParagraph(p.paragraphs.find(para=>para.id===b.dataset.para)));
  $$('[data-verified]',container).forEach(b=>b.onchange=()=>{
    const para=p.paragraphs.find(s=>s.id===b.dataset.verified);
    if(para){para.verified=b.checked;save();rerender();}
  });
  $$('[data-manual]',container).forEach(el=>el.onchange=()=>{p.checks||={};p.checks[el.dataset.manual]=el.value;save();rerender();});
  $('[name=outstanding]',container).oninput=e=>{p.checks||={};p.checks.outstanding=e.target.value;save();};
  const form=$('.journal-form',container), {journalName,journalUrl,verified,requirements}=form.elements;
  const reset=()=>{verified.checked=false;verified.setCustomValidity('');};
  journalName.oninput=journalUrl.oninput=reset;verified.onchange=()=>verified.setCustomValidity('');
  form.onsubmit=e=>{
    e.preventDefault();
    if(verified.checked && (!nonblank(journalName.value) || !publicURL(journalUrl.value))) {
      verified.setCustomValidity('확인한 공식 투고규정의 저널명과 URL을 입력하세요.');verified.reportValidity();return;
    }
    p.target={name:journalName.value.trim(),url:journalUrl.value.trim(),verified:verified.checked,requirements:requirements.value.trim()};
    save();rerender();
  };
}
