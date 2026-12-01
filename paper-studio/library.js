import {keywords,filtered,exportRIS,needsReview} from './library-tools.js?v=10';
import {chooseDoiRecord} from './doi-review.js?v=10';
import {duplicateHints} from './duplicates.js?v=10';
import {mountTextLayer} from './selection.js?v=4';
import {documentKinds} from './templates.js?v=10';
import {webURL} from './project.js?v=10';
import {$,$$,esc,icon,modal,closeModal,toast} from './ui.js?v=10';
import {searchPages,openPDF} from './pdf.js?v=10';
import {uid, bibliography, normalizeDOI, validDOI} from './model.js?v=10';
import {readingFields, bindReading, readReading, firstReadingPage} from './reading.js?v=10';
import {review} from './metadata.js?v=10';
const blank=(ico,title,msg)=>'<div class="empty">'+icon(ico,30)+'<strong>'+title+'</strong>'+msg+'</div>';
function sourceURL(d) {
  const url = webURL(d.details?.url);
  if (url) return url;
  const doi = normalizeDOI(d.meta.doi || '');
  return validDOI(doi) ? 'https://doi.org/' + doi : '';
}
const title=d=>d.meta.title || d.filename || d.meta.doi || d.details?.url || '제목 확인 필요';
const sourceAt=n=>n.page>0?'PDF '+n.page+'쪽':'등록한 원문';
const edition=d=>[d.details?.version,d.meta.year].filter(Boolean).join(' · ');
export class Library {
  constructor(get,assets,onChange,cite,upload,actions) {
    this.get=get;this.assets=assets;this.onChange=onChange;this.cite=cite;this.upload=upload;this.actions=actions;
    this.controls=$('#referenceTools');this.filters={};this.visible=20;
    const search=$('#referenceQuery'),scope=$('#referenceScope'),tag=$('#referenceTag'),attachment=$('#referencePDF');
    const filter=()=>{this.filters={query:search.value,scope:scope.value,tag:tag.value,attachment:attachment.value};this.visible=20;this.list();};
    search.oninput=filter;scope.onchange=filter;tag.onchange=filter;attachment.onchange=filter;
    $('#risExportCited').onclick=()=>exportRIS(this.get(),'cited');
    $('#risExportAll').onclick=()=>exportRIS(this.get(),'all');
    this.body=$('#libraryBody');this.ticket=0;this.query='';this.resultsOpen=false;
    const field=$('#query');
    field.oninput=()=>{
      this.query=field.value;this.resultsOpen=!!this.query.trim();this.limit=25;this.results();
    };
    field.onfocus=()=>{if(this.query.trim()){this.resultsOpen=true;this.results();}};
    field.onkeydown=e=>{if(e.key==='Escape'){field.value='';field.oninput();field.focus();}};
    this.sizeObserver=new ResizeObserver(entries=>{
      const width=entries[0].contentRect.width;
      if(width<=0 || !this.view || width===this.viewerWidth)return;
      this.viewerWidth=width;
      this.draw(this.view,this.assets().get(this.view.paperId));
    });
    $$('.tabs [data-tab]').forEach(b=>b.onclick=()=>{this.switch(b.dataset.tab);});
    this.body.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();this.body.classList.add('dragging');}});
    this.body.addEventListener('dragleave',()=>this.body.classList.remove('dragging'));
    this.body.addEventListener('drop',e=>{e.preventDefault();this.body.classList.remove('dragging');if(e.dataTransfer.files.length)upload([...e.dataTransfer.files]);});
  }
  reset() {
    this.filters={};this.visible=20;$('#referenceQuery').value='';$('#referenceScope').value='';$('#referenceTag').value='';$('#referencePDF').value='';
    this.release();this.view=null;this.tab='library';this.query='';this.resultsOpen=false;this.limit=25;this.progress='';this.render();
  }
  release() {this.sizeObserver.disconnect();this.cleanLayer?.();this.cleanLayer=null;this.ticket++;this.task?.cancel();this.task=null;const old=this.pdfPromise;this.pdfPromise=null;this.pdfId=null;old?.then(d=>d.destroy()).catch(()=>{});}
  switch(tab){this.release();this.tab=tab;this.resultsOpen=false;this.query='';this.view=null;this.render();}
  paper(id){return this.get().papers.find(d=>d.id===id);}
  open(paperId,page=1,origin=null) {
    const paper=this.paper(paperId);
    if(!paper){toast('연결된 문헌을 찾을 수 없습니다.',true);return;}
    if(paper.hasPDF===false || (origin && page===0)){this.linked(paperId,origin);return;}
    const last=this.assets().get(paperId)?.pages.length || 0;
    if(!Number.isInteger(page) || page<1 || page>last){toast('연결된 PDF 쪽을 확인하세요.',true);return;}
    if(this.pdfId!==paperId)this.release();
    this.resultsOpen=false;
    this.view={paperId,page,origin,zoom:this.view?.zoom||1};this.render();
  }
  recordPosition(){try{sessionStorage.setItem('soyeon-view-'+this.get().id,JSON.stringify(this.view ? {paperId:this.view.paperId,page:this.view.page}:null));}catch{}}
  render() {
    this.recordPosition();
    $$('.tabs [data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(!this.view && b.dataset.tab===this.tab)));
    $('#query').value=this.query;this.results();
    this.body.dataset.reader=String(!!this.view);
    if(this.view){this.viewer();return;}
    if(this.tab==='notes')this.notes();else {this.hints=duplicateHints(this.get().papers);this.list();}
  }
  list() {
    const p=this.get(), progress=this.progress?'<p class="busy" role="status">'+esc(this.progress)+'</p>':'';
    if(!p.papers.length){this.body.innerHTML=progress+'<button class="drop" id="dropzone"><span class="head-icon">'+icon('library',24)+'</span><strong>첫 문헌 가져오기</strong><small>DOI·공식 링크·BibTeX를 붙여넣거나 RIS·PDF 파일을 선택하세요</small></button>';
      $('#dropzone').onclick=()=>$('#importPapers').click();return;}
    const tags=new Map();for(const d of p.papers)for(const k of keywords(d))tags.set(k.normalize('NFKC').toLocaleLowerCase(),k);
    const picker=$('#referenceTag');
    picker.replaceChildren(new Option('모든 태그',''),...[...tags].sort((a,b)=>a[1].localeCompare(b[1],'ko')).map(([k,v])=>new Option(v,k)));
    picker.value=tags.has(this.filters.tag)?this.filters.tag:'';
    this.filters.tag=picker.value;
    const matches=filtered(p,this.filters);
    this.citationOrder=bibliography(p).entries.map(d=>d.id).join('|');
    $('#referenceTotal').textContent=matches.length+' / '+p.papers.length+'건';
    this.body.innerHTML=progress+'<div class="scroll-results">'+(matches.length?matches.slice(0,this.visible).map(d=>this.paperCard(d)).join(''):'<p class="small">조건에 맞는 자료가 없습니다.</p>')+'</div>'+
      (matches.length>this.visible?'<button type="button" class="outline" id="referenceMore">20건 더 보기</button>':'');
    const more=$('#referenceMore');if(more)more.onclick=()=>{const count=this.visible;this.visible+=20;this.list();($$('.doc-title',this.body)[count]||$('#referenceQuery')).focus();};
    for(const card of $$('.doc-card',this.body)){
      const d=this.paper(card.dataset.paper);
      $('.doc-title',card).onclick=()=>this.open(d.id);
      $('.metadata',card).onclick=()=>review(d,()=>{this.onChange();this.render();},null,this.get(),this.get().papers);
      $('[data-cite-paper]',card).onclick=()=>this.actions.citePaper(d);
      $('[data-reading-paper]',card).onclick=()=>this.reading(d);
      const choose=$('[data-choose-representative]',card);
      if(choose)choose.onclick=()=>{
        const group=bibliography(p).doiGroups.find(group=>group.members.includes(d));
        chooseDoiRecord(p,group,()=>{this.onChange();this.render();});
      };
      const input=$('[data-attach-file]',card);
      if(input){
        $('[data-attach]',card).onclick=()=>input.click();
        input.onchange=async()=>{
          const file=input.files[0];input.value='';
          if(file)try{await this.actions.attachPDF(d,file);}catch(error){toast(error.message,true);}
        };
      }
    }
    this.refreshCitationStatus();
  }
  paperCard(d){
    const pages=this.assets().get(d.id)?.pages || [], url=sourceURL(d), hasPDF=d.hasPDF!==false;
    const byline=[d.meta.authors || d.details?.agency,d.details?.version,d.meta.year].filter(Boolean).join(' · ');
    const link=url ? '<a class="source-link" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(d.meta.doi || url)+'</a>' : '';
    const hints=this.hints?.get(d.id);
    const duplicates=hints ? ['same','similar'].map(kind=>{
      const matches=hints[kind];
      if(!matches.length)return '';
      const label=kind==='same'?'동일 DOI 중복':'병합 후보 · 제목·저자·연도 유사';
      return '<details><summary>'+label+' '+matches.length+'건</summary><ul>'+matches.map(p=>'<li>'+esc([title(p),p.meta.authors,p.meta.year,p.meta.doi].filter(Boolean).join(' · '))+'</li>').join('')+'</ul>'+(kind==='same'?'<button type="button" class="textbtn" data-choose-representative>대표 서지정보 선택</button>':'')+'</details>';
    }).join('') : '';
    const reading=d.reading;
    const hasReading=reading && [reading.reason,reading.memo,reading.keywords,reading.page,reading.locator].some(Boolean);
    const hasTitle=!!(d.meta.title || d.filename);
    const noteSummary=hasReading ? '<p class="small">'+
      esc([reading.verified?'메모 원문 확인':'원문 확인 전',reading.page && 'PDF '+reading.page+'쪽',reading.locator].filter(Boolean).join(' · '))+'</p>' : '';
    return '<article class="doc-card" data-paper="'+esc(d.id)+'"><div class="row"><span class="paper-icon">'+icon('paper',21)+'</span><div><button class="doc-title">'+esc(title(d))+'</button>'+
      (byline?'<div class="small">'+esc(byline)+'</div>':'')+
      (hasTitle && link?'<div class="small">'+link+'</div>':'')+'</div></div>'+
      '<div class="btnrow"><span class="tag">'+esc(hasPDF?'PDF '+pages.length+'쪽':(documentKinds[d.kind]||'문헌'))+'</span><span class="tag" data-cited></span>'+
      (pages.some(pg=>pg.review)?'<span class="badge-warn">원문 확인 필요</span>':'')+
      keywords(d).slice(0,5).map(k=>'<span class="tag">'+esc(k)+'</span>').join('')+
      (needsReview(d)?'<span class="badge-warn">서지정보 확인 필요</span>':'')+'</div>'+duplicates+noteSummary+
      '<div class="btnrow"><button class="soft" data-cite-paper>'+icon('quote',15)+'본문에 인용</button>'+
      '<button class="textbtn metadata">'+icon('settings',15)+(d.confirmed?'서지정보 편집':'서지 후보 검토')+'</button>'+
      '<button class="textbtn" data-reading-paper>'+icon('note',15)+'활용 메모</button>'+
      (hasPDF?'':'<button class="textbtn" data-attach>'+icon('upload',15)+'PDF 연결</button><input data-attach-file hidden type="file" accept=".pdf,application/pdf" aria-label="이 문헌에 PDF 연결">')+'</div></article>';
  }
  refreshCitationStatus(refs){
    if(refs && !this.controls.hidden && ['cited','uncited'].includes(this.filters.scope) &&
       this.citationOrder!==refs.entries.map(d=>d.id).join('|')) {this.list();return;}
    const cards=$$('.doc-card',this.body);
    if(!cards.length)return;
    const {entries,keyPaper}=refs || bibliography(this.get());
    const cited=new Set(entries.map(p=>p.id));
    for(const card of cards){
      const id=card.dataset.paper;
      const used=cited.has(keyPaper?.get(id)?.id || id);
      const badge=$('[data-cited]',card);
      badge.dataset.used=String(used);
      badge.textContent=used?'인용됨':'미인용';
    }
  }
  reading(d){
    const initial={keywords:d.details?.keywords || '',...d.reading};
    const box=modal('활용 메모','<p class="small">'+esc(title(d))+'</p><form>'+readingFields(initial)+
      '<p class="small" data-source-state aria-live="polite"></p><div class="btnrow" data-reading-source></div>'+
      '<div class="actions"><button class="primary">메모 저장</button></div></form>');
    const form=$('form',box), area=$('[data-reading-source]',box), state=$('[data-source-state]',box);
    bindReading(box);
    const url=sourceURL(d), pages=this.assets().get(d.id)?.pages.length || 0;
    const initialValues=readReading(form);
    const persist=reading=>{
      d.reading=reading;
      this.onChange();
    };
    const showSource=()=>{
      const reading=readReading(form),page=firstReadingPage(reading.page,pages);
      const changed=Object.keys(initialValues).some(k=>reading[k]!==initialValues[k]);
      const status=[reading.verified?'원문을 직접 확인한 메모입니다.':'원문 확인 전'];
      if(pages && reading.page && !page)status.push('쪽 위치 확인 필요 · 연결한 PDF '+pages+'쪽');
      state.textContent=status.join(' · ');
      area.replaceChildren();
      if(pages){
        const jump=document.createElement('button');
        jump.type='button';jump.className='outline';jump.dataset.readingJump='';
        const action=page ? (reading.verified?'메모의 원문 위치 열기':'입력한 원문 위치 대조')+' · PDF '+page+'쪽' : 'PDF 원문 열기';
        jump.textContent=(changed?'메모 저장 후 ':'')+action;
        jump.onclick=()=>{
          if(changed)persist(reading);
          closeModal();this.open(d.id,page || 1);
        };
        area.append(jump);
      }
      if(url){
        const link=document.createElement('a');
        link.className='source-link';link.href=url;link.target='_blank';link.rel='noopener noreferrer';
        link.textContent='등록한 원문 링크 열기';area.append(link);
      }
    };
    form.addEventListener('input',showSource);
    showSource();
    form.onsubmit=event=>{
      event.preventDefault();persist(readReading(form));closeModal();this.render();toast('이 문헌의 활용 메모를 저장했습니다.');
    };
  }
  results(){
    const el=$('#results'),p=this.get(),q=this.query.trim();
    const showing=!!(q && this.resultsOpen);
    this.controls.hidden=showing||!!this.view||this.tab!=='library'||!p.papers.length;
    el.hidden=!showing;this.body.hidden=showing;$('.tabs').hidden=showing;
    if(!showing){el.replaceChildren();return;}
    const hits=searchPages(p.papers,this.assets(),q);
    const scans=p.papers.flatMap(d=>(this.assets().get(d.id)?.pages||[]).flatMap((pg,i)=>pg.blocks.join('').trim().length<45?[{d,i}]:[]));
    el.innerHTML='<p class="result-count" role="status">검색 결과 '+hits.length+'건</p>'+
      (hits.length?'<div class="scroll-results">'+hits.slice(0,this.limit).map((h,i)=>this.card(h,i,false)).join('')+'</div>':blank('search','일치하는 구절이 없습니다','같은 쪽에서 찾을 단어를 공백으로 나눠 입력하세요.'))+
      (hits.length>this.limit?'<button id="more" class="outline">다음 결과 보기</button>':'')+
      (scans.length?'<details><summary>원문 확인 필요 · 검색이 어려운 '+scans.length+'쪽</summary>'+scans.map(({d,i},j)=>'<button class="textbtn" data-scan="'+j+'">'+esc(title(d))+' · PDF '+(i+1)+'쪽</button>').join('')+'</details>':'');
    this.bindCards(el,hits,false);
    if($('#more',el))$('#more',el).onclick=()=>{this.limit+=25;this.results();};
    $$('[data-scan]',el).forEach(b=>b.onclick=()=>{const {d,i}=scans[b.dataset.scan];this.open(d.id,i+1);});
  }
  card(h,i,saved){
    const d=this.paper(h.paperId);
    const additional=h.additional || [];
    const label=additional.length?'<p class="match-location">같은 쪽의 서로 다른 구절</p>':'';
    const keywords=this.query.trim().split(/\s+/).filter(Boolean);
    const highlight=text=>{
      if(saved || !keywords.length)return esc(text);
      const escaped=keywords.map(word=>word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
      return text.split(new RegExp('('+escaped.join('|')+')','ig')).map((part,i)=>i%2?'<mark>'+esc(part)+'</mark>':esc(part)).join('');
    };
    return '<article class="evidence" data-index="'+i+'">'+label+'<button class="evidence-link">'+highlight(h.quote||h.memo||h.claim||'원문 메모')+
      additional.map(q=>'<span class="extra-excerpt">'+highlight(q)+'</span>').join('')+'</button><p class="source">'+esc(title(d))+(edition(d)?' · '+esc(edition(d)):'')+' · '+sourceAt(h)+(h.label?' · '+esc(h.label):'')+'</p>'+(h.review?'<span class="badge-warn">원문 확인 필요</span>':'')+(saved&&h.memo&&h.quote?'<p class="note-text"><b>내가 이해한 내용</b> · '+esc(h.memo)+'</p>':'')+(saved&&h.claim?'<p class="note-text"><b>원고에 쓸 주장</b> · '+esc(h.claim)+'</p>':'')+'<div class="btnrow"><button class="textbtn save-note">'+icon(saved?'pen':'note',15)+(saved?'메모 편집':'근거 저장')+'</button>'+(saved?'<button class="soft insert">'+icon('quote',15)+'인용 삽입</button>':'')+'</div></article>';
  }
  bindCards(el,rows,saved) {
    $$('.evidence',el).forEach(card=>{const n=rows[Number(card.dataset.index)];
      $('.evidence-link',card).onclick=()=>this.open(n.paperId,n.page,n);
      $('.save-note',card).onclick=()=>this.noteForm(n,saved);
      if(saved)$('.insert',card).onclick=()=>this.cite(n);
    });
  }
  notes(){
    const notes=this.get().notes;
    this.body.innerHTML=notes.length?'<div class="result-count">저장한 근거 '+notes.length+'개</div><div class="scroll-results">'+notes.map((n,i)=>this.card(n,i,true)).join('')+'</div>':blank('note','아직 저장한 근거가 없습니다','검색 결과나 PDF 뷰어에서 구절과 메모를 저장하세요.');
    this.bindCards(this.body,notes,true);
  }
  noteForm(n,saved=false){
    const d=this.paper(n.paperId), reviewPage=this.assets().get(n.paperId)?.pages[n.page-1]?.review;
    const box=modal(saved?'근거 메모 편집':'근거 저장','<p class="small">'+esc(title(d))+' · '+sourceAt(n)+'</p>'+(reviewPage?'<p class="notice">원문 확인 필요 · 표의 값과 단위는 PDF에서 직접 확인하세요.</p>':'')+'<form><label class="field">원문 구절<textarea name="quote" rows="4" placeholder="PDF에서 확인한 표현을 입력하세요.">'+esc(n.quote||'')+'</textarea></label><label class="field">내가 이해한 내용<textarea name="memo" rows="3" placeholder="이 구절을 원고 어디에 쓸까요?">'+esc(n.memo||'')+'</textarea></label><label class="field">원고에 쓸 주장<textarea name="claim" rows="2">'+esc(n.claim||'')+'</textarea></label><details><summary class="small">비교할 질문·근거 구분</summary><label class="field">연구 질문<input name="question" value="'+esc(n.question??this.get().question)+'"></label><label class="field">근거의 성격<select name="nature">'+['미분류','법적 요구','기관 권고','연구 관찰'].map(k=>'<option '+(k===n.nature?'selected':'')+'>'+k+'</option>').join('')+'</select></label></details><label class="check-label"><input type="checkbox" name="verified" '+(n.label?'checked':'')+'>원문에서 표·그림 번호 또는 조항을 확인했습니다</label><label class="field" id="labelField" '+(n.label?'':'hidden')+'>확인한 표·그림 번호 또는 조항<input name="label" value="'+esc(n.label||'')+'" placeholder="예: Figure 2B"></label><p class="warn" role="status"></p><div class="actions"><button class="outline" value="cite">저장하고 인용</button><button class="primary" value="save">근거 저장</button></div></form>');
    const form=$('form',box);form.elements.verified.onchange=()=>$('#labelField').hidden=!form.elements.verified.checked;
    form.onsubmit=e=>{e.preventDefault();const quote=form.elements.quote.value.trim(),memo=form.elements.memo.value.trim(),label=form.elements.verified.checked?form.elements.label.value.trim():'';
      const claim=form.elements.claim.value.trim(),question=form.elements.question.value.trim(),nature=form.elements.nature.value;
      if(!quote&&!memo&&!claim){$('.warn',form).textContent='확인한 원문 구절이나 메모를 입력하세요.';return;}
      const note=saved?n:{id:uid(),paperId:n.paperId,page:n.page};Object.assign(note,{quote,memo,label,claim,question,nature,review:!!reviewPage});if(!saved)this.get().notes.push(note);else for(const para of this.get().paragraphs)if(para.runs.some(r=>r.cite===note.id))para.verified=false;
      this.onChange();closeModal();this.render();toast('근거를 저장했습니다.');if(e.submitter?.value==='cite')this.cite(note);
    };
  }
  linked(paperId,origin=null) {
    const d=this.paper(paperId),url=sourceURL(d);
    const needsPage=origin && origin.page===0 && d.hasPDF!==false;
    const box=modal(title(d),'<p>'+esc([documentKinds[d.kind],edition(d)].filter(Boolean).join(' · '))+'</p>'+
      (url?'<p><a class="source-link" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">등록한 원문 열기</a></p>':'')+
      (origin?'<blockquote>'+esc(origin.quote||origin.memo||origin.claim)+'</blockquote>':'')+
      (needsPage?'<p class="notice">이 메모에는 확인한 PDF 쪽이 없습니다.</p>':'')+
      '<div class="actions">'+(needsPage?'<button id="locateNote" class="outline">PDF에서 쪽 확인</button>':'')+
      '<button id="recordNote" class="primary">근거 메모</button></div>');
    $('#recordNote',box).onclick=()=>this.noteForm(origin||{paperId,page:0},!!origin?.id);
    if(needsPage)$('#locateNote',box).onclick=()=>{closeModal();this.open(paperId,1,origin);};
  }
  viewer() {
    this.sizeObserver.disconnect();this.cleanLayer?.();this.cleanLayer=null;
    const v=this.view,d=this.paper(v.paperId),a=this.assets().get(v.paperId);
    const pg=a.pages[v.page-1], origin=v.origin, slice=origin && origin.page===v.page ? origin:null;
    this.body.innerHTML='<div class="viewer-head"><button class="outline" id="backView" aria-label="자료 보기로 돌아가기">'+icon('left',14)+'</button><strong>'+esc(title(d))+'</strong></div><div class="viewer-tools"><div class="pager"><button class="minimal" id="prev" aria-label="이전 쪽" '+(v.page===1?'disabled':'')+'>'+icon('left',15)+'</button><input type="number" min="1" max="'+a.pages.length+'" id="pageInput" aria-label="PDF 쪽" value="'+v.page+'"> / '+a.pages.length+'쪽<button class="minimal" id="next" aria-label="다음 쪽" '+(v.page===a.pages.length?'disabled':'')+'>'+icon('right',15)+'</button></div><div class="btnrow"><button id="zoom" class="textbtn zoom">'+(v.zoom===1?'확대':'쪽 너비')+'</button><button id="manualNote" class="soft">'+icon('note',15)+'근거 저장</button></div></div>'+(pg.review?'<p class="notice">원문 확인 필요 · 텍스트나 표의 수치·단위를 PDF에서 대조하세요.</p>':'')+(slice?'<blockquote class="viewer-quote">'+esc(slice.quote||slice.memo)+'</blockquote>':'')+'<div class="selection-actions" hidden id="selectionActions"><button class="soft" id="saveSelection">선택 구절 저장</button><button class="primary" id="citeSelection">저장하고 인용</button></div><div class="canvas-wrap"><div class="pdf-page-surface"><canvas id="pdfCanvas" aria-label="PDF '+v.page+'쪽"></canvas><div id="pdfText"></div></div><span class="small" id="renderStatus">PDF를 여는 중…</span></div>';
    if(origin?.id && origin.page===0){
      const attach=document.createElement('button');
      attach.type='button';attach.className='outline';attach.textContent='확인한 현재 쪽을 기존 메모에 연결';
      $('.viewer-tools',this.body).after(attach);
      attach.onclick=()=>{
        origin.page=v.page;
        origin.review=!!pg.review;
        for(const para of this.get().paragraphs)if(para.runs.some(r=>r.cite===origin.id))para.verified=false;
        this.onChange();this.render();toast('메모를 PDF '+v.page+'쪽에 연결했습니다.');
      };
    }
    $('#backView').onclick=()=>this.switch(this.tab);
    const change=i=>{if(!Number.isInteger(i)||i<1||i>a.pages.length){$('#pageInput').value=v.page;return;}v.page=i;this.render();};
    $('#prev').onclick=()=>change(v.page-1);$('#next').onclick=()=>change(v.page+1);$('#pageInput').onchange=e=>change(Number(e.target.value));
    $('#zoom').onclick=()=>{v.zoom=v.zoom===1?1.65:1;this.render();};
    $('#manualNote').onclick=()=>this.noteForm(slice||{paperId:d.id,page:v.page,quote:''},!!slice?.id);
    this.viewerWidth=0;this.sizeObserver.observe($('.canvas-wrap',this.body));
  }
  async draw(v,a) {
    const id=++this.ticket;this.task?.cancel();this.cleanLayer?.();this.cleanLayer=null;
    const canvas=$('#pdfCanvas'), surface=canvas.parentNode, wrap=surface.parentNode,host=$('#pdfText');
    try {
      if(!this.pdfPromise || this.pdfId!==v.paperId) {this.pdfId=v.paperId;this.pdfPromise=a.blob.arrayBuffer().then(b=>openPDF(new Uint8Array(b)));}
      const doc=await this.pdfPromise;if(id!==this.ticket)return;
      const pg=await doc.getPage(v.page);if(id!==this.ticket)return;
      const width=Math.max(1,(wrap.clientWidth-14)*v.zoom), scale=width/pg.getViewport({scale:1}).width, ratio=Math.min(devicePixelRatio||1,2);
      const viewport=pg.getViewport({scale:scale*ratio});
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);canvas.style.width=width+'px';const css=pg.getViewport({scale});canvas.style.height=css.height+'px';surface.style.width=css.width+'px';surface.style.height=css.height+'px';
      this.task=pg.render({canvas,viewport});await this.task.promise;
      if(id===this.ticket){$('#renderStatus').hidden=true;canvas.dataset.rendered=String(v.page);
        const clean=await mountTextLayer({host,page:pg,viewport:css,onSelect:text=>{
          if(id!==this.ticket)return;
          $('#selectionActions').hidden=false;
          const save=(insert)=>{
            if(id!==this.ticket)return;
            const note={id:uid(),paperId:v.paperId,page:v.page,quote:text.trim(),memo:'',claim:'',label:'',question:this.get().question,nature:'미분류',review:!!a.pages[v.page-1].review};
            this.get().notes.push(note);this.onChange();$('#selectionActions').hidden=true;
            if(insert)this.cite(note);else toast('선택한 원문 구절을 저장했습니다.');
          };
          $('#saveSelection').onclick=()=>save(false);$('#citeSelection').onclick=()=>save(true);
        }});if(id===this.ticket)this.cleanLayer=clean;else clean();
      }
    }catch(e){if(id===this.ticket){$('#renderStatus').textContent='이 쪽을 표시할 수 없습니다. 원본 PDF를 확인하세요.';this.pdfPromise=null;}}
  }
}
