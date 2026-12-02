import {exportRIS} from './library-tools.js?v=10';
import {chooseDoiRecord} from './doi-review.js?v=10';
import {createDocx} from './docx.js?v=11';
import {paraTitle} from './templates.js?v=10';
import {figureIssues,prepareFigures} from './figures.js?v=11';
import {exportReview} from './export-data.js?v=10';
import {bibFile,latexFiles} from './latex.js?v=11';
import {outputs,reference,refLabel,referenceOutput,styles,copyOutput} from './format.js?v=10';
import {zipSync,strToU8} from './vendor/fflate.js';
import {$,$$,esc,icon,safeName,download,toast} from './ui.js?v=10';

export function renderExports(host,p,activeParagraph,editPaper,onDoiChoice,{openParagraph,assets}){
  host.innerHTML='<div class="export-layout"><div class="export-actions">'+
    '<section class="export-card"><h3>본문과 참고문헌</h3>'+
    '<div class="format-row"><span class="format-icon">'+icon('paper',22)+'</span><div><strong>Word</strong><small>인용 번호는 다운로드 시점에 고정됩니다. Word에서 자동 갱신되지 않습니다.</small></div><button class="primary file-button" id="docx">'+icon('download',15)+'Word 파일(.docx) 받기</button></div>'+
    '<div class="format-row"><span class="format-icon">'+icon('copy',22)+'</span><div><strong>클립보드</strong><small>본문·캡션·참고문헌 서식을 복사합니다. 첨부 그림은 파일로 받으세요.</small></div><button class="outline" data-copy="all" aria-label="Word용 본문과 참고문헌 서식 복사">서식 복사</button></div>'+
    '<div class="format-row"><span class="format-icon">'+icon('code',22)+'</span><div><strong>LaTeX</strong><small>manuscript.tex · references.bib · 첨부 그림</small></div><button class="outline" id="tex">'+icon('download',15)+'ZIP 받기</button></div><p class="small" data-media-summary></p></section>'+
    '<section class="export-card"><h3>참고문헌만</h3><label class="field">내보낼 범위<select name="exportScope"><option value="cited">본문에 인용한 문헌만</option><option value="all">프로젝트 라이브러리 전체</option></select></label><p class="small">이 범위는 참고문헌만 복사하거나 .bib·.ris로 받을 때 적용됩니다. Word·LaTeX 원고 뒤에는 본문에서 인용한 문헌만 실립니다.</p>'+
    '<div class="btnrow"><button class="outline" data-copy="refs">'+icon('copy',15)+'참고문헌만 복사</button><button class="outline" id="bib">'+icon('download',15)+'.bib 받기</button><button class="outline" id="ris">'+icon('download',15)+'.ris 받기</button></div><p class="small">RIS와 BibTeX는 서지정보를 내보냅니다. 원고·PDF·메모까지 옮기려면 파일 메뉴에서 프로젝트를 백업하세요.</p></section></div>'+
    '<section class="export-card export-preview"><div class="ref-head"><h3>참고문헌 미리보기</h3><span class="tag">'+esc(styles[p.style].name)+'</span></div><div data-report aria-live="polite"></div><ol class="refs-list" data-ref-preview></ol></section></div>';
  const scope=$('[name=exportScope]',host),report=$('[data-report]',host);
  function issueLink(issue){
    const para=p.paragraphs[issue.paragraphIndex];
    return '<p><button class="textbtn" data-fix-paragraph="'+esc(para.id)+'">'+esc(paraTitle(p,para))+'</button> · '+esc(issue.reason)+'</p>';
  }
  let downloading=false;
  function refresh(){
    const info=exportReview(p,scope.value);
    const missing=figureIssues(p,assets);
    const captions=p.paragraphs.filter(para=>para.role==='figure' && para.figure);
    const svg=captions.filter(para=>para.figure.type==='image/svg+xml').length;
    const media=[];
    if(svg)media.push('SVG '+svg+'개는 Word·LaTeX에 출력 폭 기준 600 dpi PNG로 변환해 넣습니다. 백업에는 SVG 원본이 들어갑니다.');
    if(captions.length>svg)media.push('PNG '+(captions.length-svg)+'개는 원본 비율로 넣습니다.');
    if(p.paragraphs.some(para=>para.role==='table'))media.push('표는 캡션만 포함됩니다. 표 데이터는 별도로 넣어 주세요.');
    const summary=$('[data-media-summary]',host);
    summary.textContent=media.join(' ');summary.hidden=!media.length;
    const groups=info.doiGroups.filter(group=>scope.value==='all' || group.cited);
    const choices=groups.map(group=>'<p class="'+(group.conflict?'notice':'small')+'">'+
      esc(group.conflict?'같은 DOI의 제목 또는 저자가 다릅니다.':group.chosenId?'선택한 대표 서지정보':'같은 DOI의 대표 서지정보')+
      ' · '+esc(group.doi)+' <button class="textbtn" data-choose-doi="'+esc(group.doi)+'">'+(group.chosenId?'선택 변경':'대표 서지정보 선택')+'</button></p>').join('');
    const partial=info.partial.map(({paper,fields,unconfirmed})=>'<p><button class="textbtn" data-review-id="'+esc(paper.id)+'">'+esc(paper.meta.title||paper.meta.doi||paper.details.url||'항목 확인')+'</button> · '+esc([unconfirmed?'서지정보 확인 필요':'',...fields].filter(Boolean).join(', '))+'</p>').join('');
    report.innerHTML='<p class="small">'+(scope.value==='all'?'전체 라이브러리':'본문 첫 인용 순서')+' · '+info.entries.length+'건</p>'+
      (info.broken.length?'<div class="notice"><strong>인용 연결이 끊겼습니다. 해당 문단에서 인용을 고쳐 주세요.</strong>'+info.broken.map(issueLink).join('')+'</div>':'')+
      (missing.length?'<div class="notice"><strong>그림 파일을 확인해 주세요.</strong>'+missing.map(issueLink).join('')+'</div>':'')+
      choices+(partial?'<details class="notice"><summary>서지정보 확인 필요 · '+info.partial.length+'건</summary>'+partial+'</details>':'');
    const preview=$('[data-ref-preview]',host);
    preview.innerHTML=info.entries.map((d,i)=>'<li><span class="ref-num">'+refLabel(p,i+1)+'</span><span>'+reference(p,d,true)+'</span></li>').join('');
    if(!info.entries.length)report.insertAdjacentHTML('beforeend','<p class="reference-empty">선택한 범위에 문헌이 없습니다.</p>');
    $$('[data-review-id]',report).forEach(b=>b.onclick=()=>editPaper(p.papers.find(d=>d.id===b.dataset.reviewId)));
    $$('[data-fix-paragraph]',report).forEach(b=>b.onclick=()=>openParagraph(p.paragraphs.find(para=>para.id===b.dataset.fixParagraph)));
    $$('[data-choose-doi]',report).forEach(b=>b.onclick=()=>chooseDoiRecord(p,groups.find(group=>group.doi===b.dataset.chooseDoi),()=>{onDoiChoice();refresh();}));
    const unresolved=!!(info.broken.length || info.conflicts.length);
    $('[data-copy=all]',host).disabled=unresolved;
    $('#docx',host).disabled=unresolved || !!missing.length || downloading;
    $('#tex',host).disabled=unresolved || !!missing.length || downloading;
    for(const btn of [$('#ris',host),$('#bib',host),$('[data-copy=refs]',host)])btn.disabled=!info.entries.length||(scope.value==='cited'&&unresolved);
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
  async function manuscriptFile(format){
    if(downloading)return;
    const snapshot=structuredClone(p),sourceAssets=new Map(assets);
    downloading=true;
    const button=$(format==='docx'?'#docx':'#tex',host),label=button.innerHTML;
    button.textContent='파일 만드는 중…';refresh();
    try{
      const figures=await prepareFigures(snapshot,sourceAssets);
      const name=safeName(snapshot.name);
      if(format==='docx')download(createDocx(snapshot,figures),name+'.docx');
      else{
        const files=Object.fromEntries(Object.entries(latexFiles(snapshot,figures)).map(([key,value])=>[key,typeof value==='string'?strToU8(value):[value,{level:0}]]));
        download(new Blob([zipSync(files)],{type:'application/zip'}),name+'-LaTeX.zip');
      }
    }catch(e){toast(e.message,true);}
    finally{downloading=false;if(host.contains(button)){button.innerHTML=label;refresh();}}
  }
  $('#docx',host).onclick=()=>manuscriptFile('docx');
  $('#tex',host).onclick=()=>manuscriptFile('latex');
}
