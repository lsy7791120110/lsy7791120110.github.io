import {exportRIS} from './library-tools.js?v=2';
import {exportReview} from './export-data.js?v=5';
import {bibFile,latexFiles} from './latex.js?v=5';
import {outputs,reference,refLabel,referenceOutput,styles,copyOutput} from './format.js?v=4';
import {zipSync,strToU8} from './vendor/fflate.js';
import {$,$$,esc,icon,safeName,download,toast} from './ui.js?v=4';

export function renderExports(host,p,activeParagraph,editPaper){
  host.innerHTML='<div class="export-layout"><div class="export-actions">'+
    '<section class="export-card"><h3>본문과 참고문헌</h3>'+
    '<div class="format-row"><span class="format-icon">'+icon('paper',22)+'</span><div><strong>Word</strong><small>원본 서식으로 붙여넣기</small></div><button class="primary" data-copy="all" aria-label="Word용 본문과 참고문헌 서식 복사">'+icon('copy',15)+'서식 복사</button></div>'+
    '<div class="format-row"><span class="format-icon">'+icon('code',22)+'</span><div><strong>LaTeX</strong><small>manuscript.tex · references.bib</small></div><button class="outline" id="tex">'+icon('download',15)+'ZIP 받기</button></div></section>'+
    '<section class="export-card"><h3>참고문헌만</h3><label class="field">내보낼 범위<select name="exportScope"><option value="cited">본문에 인용한 문헌만</option><option value="all">프로젝트 라이브러리 전체</option></select></label>'+
    '<div class="btnrow"><button class="outline" data-copy="refs">'+icon('copy',15)+'참고문헌만 복사</button><button class="outline" id="bib">'+icon('download',15)+'.bib 받기</button><button class="outline" id="ris">'+icon('download',15)+'.ris 받기</button></div><p class="small">RIS와 BibTeX는 서지정보를 내보냅니다. 원고·PDF·메모까지 옮기려면 파일 메뉴에서 프로젝트를 백업하세요.</p></section></div>'+
    '<section class="export-card export-preview"><div class="ref-head"><h3>참고문헌 미리보기</h3><span class="tag">'+esc(styles[p.style].name)+'</span></div><div data-report aria-live="polite"></div><ol class="refs-list" data-ref-preview></ol></section></div>';
  const scope=$('[name=exportScope]',host),report=$('[data-report]',host);
  function refresh(){
    const info=exportReview(p,scope.value);
    const partial=info.partial.map(({paper,fields,unconfirmed})=>'<p><button class="textbtn" data-review-id="'+esc(paper.id)+'">'+esc(paper.meta.title||paper.meta.doi||paper.details.url||'항목 확인')+'</button> · '+esc([unconfirmed?'서지정보 확인 필요':'',...fields].filter(Boolean).join(', '))+'</p>').join('');
    report.innerHTML='<p class="small">'+(scope.value==='all'?'전체 라이브러리':'본문 첫 인용 순서')+' · '+info.entries.length+'건</p>'+
      (info.broken.length?'<p class="notice">인용 연결이 끊겼습니다. '+info.broken.map(e=>'문단 '+(e.paragraphIndex+1)+' · '+esc(e.reason)).join(', ')+'. 해당 인용을 고친 뒤 내보내세요.</p>':'')+
      (partial?'<details class="notice"><summary>서지정보 확인 필요 · '+info.partial.length+'건</summary>'+partial+'</details>':'');
    const preview=$('[data-ref-preview]',host);
    preview.innerHTML=info.entries.map((d,i)=>'<li><span class="ref-num">'+refLabel(p,i+1)+'</span><span>'+reference(p,d,true)+'</span></li>').join('');
    if(!info.entries.length)report.insertAdjacentHTML('beforeend','<p class="reference-empty">선택한 범위에 문헌이 없습니다.</p>');
    $$('[data-review-id]',report).forEach(b=>b.onclick=()=>editPaper(p.papers.find(d=>d.id===b.dataset.reviewId)));
    $('[data-copy=all]',host).disabled=!!info.broken.length;
    $('#tex',host).disabled=!!info.broken.length;
    for(const btn of [$('#ris',host),$('#bib',host),$('[data-copy=refs]',host)])btn.disabled=!info.entries.length||(scope.value==='cited'&&!!info.broken.length);
  }
  scope.onchange=refresh;refresh();
  $$('[data-copy]',host).forEach(b=>b.onclick=async()=>{
    const mode=b.dataset.copy;
    const data=mode==='all'?outputs(p,'all',activeParagraph):referenceOutput(p,exportReview(p,scope.value).entries);
    if(!data.text.trim()){toast('복사할 내용이 없습니다.');return;}
    try{await copyOutput(data);toast('서식을 포함해 복사했습니다.');}catch(e){toast(e.message,true);}
  });
  $('#ris',host).onclick=()=>exportRIS(p,scope.value);
  $('#bib',host).onclick=()=>{
    try{download(new Blob([bibFile(p,scope.value)],{type:'application/x-bibtex;charset=utf-8'}),scope.value==='all'?'library.bib':'references.bib');}catch(e){toast(e.message,true);}
  };
  $('#tex',host).onclick=()=>{
    try{const files=Object.fromEntries(Object.entries(latexFiles(p)).map(([key,value])=>[key,strToU8(value)]));
      download(new Blob([zipSync(files)],{type:'application/zip'}),safeName(p.name)+'-LaTeX.zip');}catch(e){toast(e.message,true);}
  };
}
