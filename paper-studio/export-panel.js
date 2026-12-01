import {exportReview} from './export-data.js?v=3';
import {bibFile,latexFiles} from './latex.js?v=3';
import {outputs,referenceOutput,styles,copyOutput} from './format.js?v=3';
import {zipSync,strToU8} from './vendor/fflate.js';
import {$,$$,esc,icon,safeName,download,toast} from './ui.js?v=3';

export function renderExports(host,p,activeParagraph,editPaper){
  host.innerHTML='<p class="small">'+esc(p.name)+' · '+esc(styles[p.style].name)+'</p><div class="export-choices">'+
    '<button class="primary" data-copy="all">'+icon('copy')+'Word용 본문과 참고문헌 복사</button><button class="outline" id="tex">'+icon('code')+'LaTeX .tex + .bib 내려받기</button></div>'+
    '<div class="bib-options"><label class="field">참고문헌 범위<select name="exportScope"><option value="cited">본문에 인용한 문헌만</option><option value="all">프로젝트 라이브러리 전체</option></select></label>'+
    '<div class="btnrow"><button class="outline" data-copy="refs">'+icon('list')+'참고문헌만 복사</button><button class="outline" id="bib">'+icon('download')+'.bib 내보내기</button></div></div>'+
    '<div data-report aria-live="polite"></div><p class="small">Word에서는 원본 서식 유지로 붙여넣으세요. LaTeX 원고는 XeLaTeX와 BibTeX로 컴파일합니다.</p>';
  const scope=$('[name=exportScope]',host),report=$('[data-report]',host);
  function refresh(){
    const info=exportReview(p,scope.value);
    const partial=info.partial.map(({paper,fields,unconfirmed})=>'<p><button class="textbtn" data-review-id="'+esc(paper.id)+'">'+esc(paper.meta.title||paper.meta.doi||paper.details.url||'항목 확인')+'</button> · '+esc([unconfirmed?'서지정보 확인 필요':'',...fields].filter(Boolean).join(', '))+'</p>').join('');
    report.innerHTML='<p class="small">'+(scope.value==='all'?'전체 라이브러리':'본문 첫 인용 순서')+' · '+info.entries.length+'건</p>'+
      (info.broken.length?'<p class="notice">인용 연결이 끊겼습니다. '+info.broken.map(e=>'문단 '+(e.paragraphIndex+1)+' · '+esc(e.reason)).join(', ')+'. 해당 인용을 고친 뒤 내보내세요.</p>':'')+
      (partial?'<details class="notice"><summary>서지정보 확인 필요 · '+info.partial.length+'건</summary>'+partial+'</details>':'');
    $$('[data-review-id]',report).forEach(b=>b.onclick=()=>editPaper(p.papers.find(d=>d.id===b.dataset.reviewId)));
    $('[data-copy=all]',host).disabled=!!info.broken.length;
    $('#tex',host).disabled=!!info.broken.length;
    for(const btn of [$('#bib',host),$('[data-copy=refs]',host)])btn.disabled=!info.entries.length||(scope.value==='cited'&&!!info.broken.length);
  }
  scope.onchange=refresh;refresh();
  $$('[data-copy]',host).forEach(b=>b.onclick=async()=>{
    const mode=b.dataset.copy;
    const data=mode==='all'?outputs(p,'all',activeParagraph):referenceOutput(p,exportReview(p,scope.value).entries);
    if(!data.text.trim()){toast('복사할 내용이 없습니다.');return;}
    try{await copyOutput(data);toast('서식을 포함해 복사했습니다.');}catch(e){toast(e.message,true);}
  });
  $('#bib',host).onclick=()=>{
    try{download(new Blob([bibFile(p,scope.value)],{type:'application/x-bibtex;charset=utf-8'}),scope.value==='all'?'library.bib':'references.bib');}catch(e){toast(e.message,true);}
  };
  $('#tex',host).onclick=()=>{
    try{const files=Object.fromEntries(Object.entries(latexFiles(p)).map(([key,value])=>[key,strToU8(value)]));
      download(new Blob([zipSync(files)],{type:'application/zip'}),safeName(p.name)+'-LaTeX.zip');}catch(e){toast(e.message,true);}
  };
}
