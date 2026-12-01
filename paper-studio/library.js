import {mountTextLayer} from './selection.js';
import {documentKinds} from './templates.js';
import {webURL} from './project.js';
import {$,$$,esc,icon,modal,closeModal,toast} from './ui.js';
import {searchPages,openPDF} from './pdf.js';
import {uid} from './model.js';
import {review} from './metadata.js';
const blank=(ico,title,msg)=>'<div class="empty">'+icon(ico,30)+'<strong>'+title+'</strong>'+msg+'</div>';
const title=d=>d.meta.title||d.filename||'제목 미입력';
const sourceAt=n=>n.page>0?'PDF '+n.page+'쪽':'등록한 원문';
const edition=d=>[d.details?.version,d.meta.year].filter(Boolean).join(' · ');
export class Library {
  constructor(get,assets,onChange,cite,upload) {
    this.get=get;this.assets=assets;this.onChange=onChange;this.cite=cite;this.upload=upload;
    this.body=$('#libraryBody');this.ticket=0;
    $$('.tabs [data-tab]').forEach(b=>b.onclick=()=>{this.switch(b.dataset.tab);});
    this.body.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();this.body.classList.add('dragging');}});
    this.body.addEventListener('dragleave',()=>this.body.classList.remove('dragging'));
    this.body.addEventListener('drop',e=>{e.preventDefault();this.body.classList.remove('dragging');if(e.dataTransfer.files.length)upload([...e.dataTransfer.files]);});
  }
  reset() {
    this.release();this.view=null;this.tab='library';this.query='';this.limit=25;this.progress='';this.render();
  }
  release() {this.cleanLayer?.();this.cleanLayer=null;this.ticket++;this.task?.cancel();this.task=null;const old=this.pdfPromise;this.pdfPromise=null;this.pdfId=null;old?.then(d=>d.destroy()).catch(()=>{});}
  switch(tab){this.release();this.tab=tab;this.view=null;this.render();if(tab==='search')$('#query')?.focus();}
  paper(id){return this.get().papers.find(d=>d.id===id);}
  open(paperId,page=1,origin=null) {
    if(this.paper(paperId)?.hasPDF===false){this.linked(paperId,origin);return;}
    if(this.pdfId!==paperId)this.release();
    this.view={paperId,page,origin,zoom:this.view?.zoom||1};this.render();
  }
  recordPosition(){try{sessionStorage.setItem('soyeon-view-'+this.get().id,JSON.stringify(this.view ? {paperId:this.view.paperId,page:this.view.page}:null));}catch{}}
  render() {
    this.recordPosition();
    $$('.tabs [data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(!this.view && b.dataset.tab===this.tab)));
    this.search();
    if(this.view){this.viewer();return;}
    if(this.tab==='library')this.list();else if(this.tab==='search')this.search();else this.notes();
  }
  list() {
    const p=this.get(), progress=this.progress?'<p class="busy" role="status">'+esc(this.progress)+'</p>':'';
    if(!p.papers.length){this.body.innerHTML=progress+'<button class="drop" id="dropzone"><span class="paper-tiles" aria-hidden="true"><b>PDF</b></span><strong>참고할 PDF를 추가하세요</strong><small>파일을 끌어다 놓거나 눌러서 선택하세요</small></button><div class="step-guide"><strong>'+icon('search',16)+'원문에서 근거 찾기</strong><p>PDF를 추가하면 구절을 검색하고, 해당 쪽을 열어 원고에 인용할 수 있습니다.</p></div>';
      $('#dropzone').onclick=()=>$('#fileInput').click();return;}
    this.body.innerHTML=progress+'<div class="result-count">참고 자료 '+p.papers.length+'건</div><div class="scroll-results">'+p.papers.map(d=>{
      const pages=this.assets().get(d.id)?.pages||[];
      return '<article class="doc-card" data-paper="'+esc(d.id)+'"><div class="row"><span class="paper-icon">'+icon('paper',21)+'</span><div><button class="doc-title">'+esc(title(d))+'</button><div class="small">'+esc([d.meta.authors||d.details?.agency,d.details?.version,d.meta.year].filter(Boolean).join(' · ')||d.filename)+'</div></div></div><div class="btnrow"><span class="tag">'+esc(d.hasPDF===false?documentKinds[d.kind]:('PDF '+pages.length+'쪽'))+'</span>'+(pages.some(pg=>pg.review)?'<span class="badge-warn">원문 확인 필요</span>':'')+'<button class="textbtn metadata">'+icon('settings',15)+(d.confirmed?'서지정보 편집':'서지 후보 검토')+'</button></div></article>';
    }).join('')+'</div>';
    $$('.doc-card',this.body).forEach(card=>{const d=this.paper(card.dataset.paper);$('.doc-title',card).onclick=()=>this.open(d.id);$('.metadata',card).onclick=()=>review(d,()=>{this.onChange();this.render();},null,this.get(),this.get().papers);});
  }
  search() {
    $('#searchArea').innerHTML='<label class="searchbox">'+icon('search')+'<input id="query" type="search" aria-label="프로젝트 원문 검색" placeholder="원문에서 단어나 구절 검색" value="'+esc(this.query)+'"></label><div id="results"></div>';
    $('#query').oninput=e=>{this.query=e.target.value;this.limit=25;this.results();};this.results();
  }
  results(){
    const el=$('#results'),p=this.get(),q=this.query.trim();
    const hits=searchPages(p.papers,this.assets(),q);
    const scans=p.papers.flatMap(d=>(this.assets().get(d.id)?.pages||[]).flatMap((pg,i)=>pg.blocks.join('').trim().length<45?[{d,i}]:[]));
    el.innerHTML=(q?'<div class="result-count">이 프로젝트에서 찾은 구절 '+hits.length+'개</div>':'')+(hits.length?'<div class="scroll-results">'+hits.slice(0,this.limit).map((h,i)=>this.card(h,i,false)).join('')+'</div>':blank('search',q?'일치하는 구절이 없습니다':'원문 구절 검색',q?'다른 단어나 짧은 구절로 찾아보세요.':'현재 프로젝트에 넣은 PDF의 본문을 검색합니다.'))+(hits.length>this.limit?'<button id="more" class="outline">다음 결과 보기</button>':'')+(scans.length?'<details><summary class="warn">원문 확인 필요 · 검색이 어려운 '+scans.length+'쪽</summary>'+scans.map(({d,i},j)=>'<button class="textbtn" data-scan="'+j+'">'+esc(title(d))+' · PDF '+(i+1)+'쪽</button>').join('')+'</details>':'');
    this.bindCards(el,hits,false);if($('#more'))$('#more').onclick=()=>{this.limit+=25;this.results();};
    $$('[data-scan]',el).forEach(b=>b.onclick=()=>{const {d,i}=scans[b.dataset.scan];this.open(d.id,i+1);});
  }
  card(h,i,saved){
    const d=this.paper(h.paperId);
    return '<article class="evidence" data-index="'+i+'"><button class="evidence-link">'+esc(h.quote||h.memo||h.claim||'원문 메모')+'</button><p class="source">'+esc(title(d))+(edition(d)?' · '+esc(edition(d)):'')+' · '+sourceAt(h)+(h.label?' · '+esc(h.label):'')+'</p>'+(h.review?'<span class="badge-warn">원문 확인 필요</span>':'')+(saved&&h.memo&&h.quote?'<p class="note-text"><b>내가 이해한 내용</b> · '+esc(h.memo)+'</p>':'')+(saved&&h.claim?'<p class="note-text"><b>원고에 쓸 주장</b> · '+esc(h.claim)+'</p>':'')+'<div class="btnrow"><button class="textbtn save-note">'+icon(saved?'pen':'note',15)+(saved?'메모 편집':'근거 저장')+'</button>'+(saved?'<button class="soft insert">'+icon('quote',15)+'인용 삽입</button>':'')+'</div></article>';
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
    this.release();this.view=null;
    const d=this.paper(paperId),url=webURL(d.details?.url);
    const box=modal(title(d),'<p>'+esc(documentKinds[d.kind])+' · '+esc(edition(d))+'</p>'+(url?'<p><a class="source-link" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">등록한 원문 열기</a></p>':'')+(origin?'<blockquote>'+esc(origin.quote||origin.memo)+'</blockquote>':'')+'<div class="actions"><button id="recordNote" class="primary">근거 메모</button></div>');
    $('#recordNote',box).onclick=()=>this.noteForm(origin||{paperId,page:0},!!origin?.id);
  }
  viewer() {
    const v=this.view,d=this.paper(v.paperId),a=this.assets().get(v.paperId);
    const pg=a.pages[v.page-1], origin=v.origin, slice=origin && origin.page===v.page ? origin:null;
    this.body.innerHTML='<div class="viewer-head"><button class="outline" id="backView" aria-label="자료 보기로 돌아가기">'+icon('left',14)+'</button><strong>'+esc(title(d))+'</strong></div><div class="viewer-tools"><div class="pager"><button class="minimal" id="prev" aria-label="이전 쪽" '+(v.page===1?'disabled':'')+'>'+icon('left',15)+'</button><input type="number" min="1" max="'+a.pages.length+'" id="pageInput" aria-label="PDF 쪽" value="'+v.page+'"> / '+a.pages.length+'쪽<button class="minimal" id="next" aria-label="다음 쪽" '+(v.page===a.pages.length?'disabled':'')+'>'+icon('right',15)+'</button></div><div class="btnrow"><button id="zoom" class="textbtn zoom">'+(v.zoom===1?'확대':'쪽 너비')+'</button><button id="manualNote" class="soft">'+icon('note',15)+'근거 저장</button></div></div>'+(pg.review?'<p class="notice">원문 확인 필요 · 텍스트나 표의 수치·단위를 PDF에서 대조하세요.</p>':'')+(slice?'<blockquote class="viewer-quote">'+esc(slice.quote||slice.memo)+'</blockquote>':'')+'<div class="selection-actions" hidden id="selectionActions"><button class="soft" id="saveSelection">선택 구절 저장</button><button class="primary" id="citeSelection">저장하고 인용</button></div><div class="canvas-wrap"><div class="pdf-page-surface"><canvas id="pdfCanvas" aria-label="PDF '+v.page+'쪽"></canvas><div id="pdfText"></div></div><span class="small" id="renderStatus">PDF를 여는 중…</span></div>';
    $('#backView').onclick=()=>this.switch(this.tab);
    const change=i=>{if(!Number.isInteger(i)||i<1||i>a.pages.length){$('#pageInput').value=v.page;return;}v.page=i;this.render();};
    $('#prev').onclick=()=>change(v.page-1);$('#next').onclick=()=>change(v.page+1);$('#pageInput').onchange=e=>change(Number(e.target.value));
    $('#zoom').onclick=()=>{v.zoom=v.zoom===1?1.65:1;this.render();};
    $('#manualNote').onclick=()=>this.noteForm(slice||{paperId:d.id,page:v.page,quote:''},!!slice?.id);
    this.draw(v,a);
  }
  async draw(v,a) {
    const id=++this.ticket;this.task?.cancel();
    const canvas=$('#pdfCanvas'), surface=canvas.parentNode, wrap=surface.parentNode,host=$('#pdfText');
    try {
      if(!this.pdfPromise || this.pdfId!==v.paperId) {this.pdfId=v.paperId;this.pdfPromise=a.blob.arrayBuffer().then(b=>openPDF(new Uint8Array(b)));}
      const doc=await this.pdfPromise;if(id!==this.ticket)return;
      const pg=await doc.getPage(v.page);if(id!==this.ticket)return;
      const width=Math.max(100,(wrap.clientWidth-16)*v.zoom), scale=width/pg.getViewport({scale:1}).width, ratio=Math.min(devicePixelRatio||1,2);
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
