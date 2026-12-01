import {prepareProject,thesisSections,stages,ensureSection,orderParagraphs} from './project.js?v=10';
import {showCompare,renderChecks} from './templates.js?v=10';
import {editOutline} from './outline.js?v=10';
import {uid,project,bibliography,clone,fields,doiKey,clean,runText} from './model.js?v=10';
import {openDB,listProjects,getProject,getAssets,commit} from './storage.js?v=10';
import {makeBackup,readBackup,hashBytes} from './backup.js?v=10';
import {inspectPDF} from './pdf.js?v=10';
import {reference,refLabel,styles,outputs,copyOutput} from './format.js?v=10';
import {renderFieldControl,readFieldControl,fieldDisplay} from './field-input.js?v=10';
import {importDialog} from './importer.js?v=10';
import {renderExports} from './export-panel.js?v=10';
import {exportReview} from './export-data.js?v=10';
import {pruneFigureAssets} from './figures.js?v=10';
import {Editor} from './editor.js?v=10';
import {Library} from './library.js?v=10';
import {review} from './metadata.js?v=10';
import {$,$$,icon,esc,decorate,toast,modal,closeModal,download,safeName} from './ui.js?v=10';

let current, assets=new Map(), pending=new Map(), generation=0, saved=0, saving=null, storageError=null, busy=false, opening=false;
const editor=new Editor(()=>current,changed,showCitation,{
  getAssets:()=>assets,
  addAsset(asset){assets.set(asset.paperId,asset);pending.set(asset.paperId,asset);}
});
const lib=new Library(()=>current,()=>assets,changed,insertNote,openImport,{citePaper,attachPDF});
const backupTimes=new Map();
const backupKey=id=>'soyeon-backup-created-'+id;
const backupFormat=new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function showBackupTime(){
  if(!current)return;
  let ts=backupTimes.get(current.id)||0;
  try{
    const recorded=Number(localStorage.getItem(backupKey(current.id)));
    if(recorded>0 && Number.isFinite(new Date(recorded).getTime()))ts=Math.max(ts,recorded);
  }catch{}
  const el=$('#backupTime');
  if(ts)el.textContent='마지막 백업 생성 '+backupFormat.format(ts);
  else el.innerHTML='<span class="backup-origin">이 브라우저의 </span>백업 기록 없음';
}
window.addEventListener('storage',e=>{if(current && (e.key===backupKey(current.id)||e.key===null)){backupTimes.delete(current.id);showBackupTime();}});
function saveStatus(){
  const el=$('#saveStatus'),failed=!!storageError;
  const state=failed?'error':saved<generation?'pending':'saved';
  const label=failed?'자동 저장 실패':state==='pending'?'저장 중…':'자동 저장됨';
  if(el.dataset.state!==state){
    el.dataset.state=state;
    el.innerHTML=(state==='saved'?icon('check',14):'')+esc(label);
  }
  $('#saveProblem').hidden=!failed;
  if(failed){
    const conflict=storageError.name==='ConflictError';
    $('#saveHelp').textContent=conflict?'다른 탭에서 이 원고가 변경되었습니다. 이 탭의 내용을 백업한 뒤 원고를 다시 여세요.':'이 탭에 아직 저장되지 않은 변경이 있습니다. 내용을 백업하고 브라우저 저장 공간을 확인하세요.';
    $('#retrySave').hidden=conflict;
  }
}
function summaries(){
  const p=current, refs=bibliography(p),{entries,numbers}=refs;
  lib.refreshCitationStatus(refs);
  $('#fieldTag').textContent=fieldDisplay(p);sectionHeader();$('#projectName').textContent=p.name;$('#paperCount').textContent=p.papers.length;$('#noteCount').textContent=p.notes.length;$('#refCount').textContent=entries.length;
  $('#styleButton').textContent=styles[p.style].name;
  editor.renumber(numbers);
  $('#wordCount').textContent=p.paragraphs.length+'문단 · '+p.paragraphs.reduce((n,s)=>n+[...s.runs.map(r=>runText(r)||'').join('')].length,0)+'자';
  const r=$('#references');
  r.innerHTML=entries.length?'<ol class="refs-list">'+entries.map((d,i)=>'<li><span class="ref-num">'+refLabel(p,i+1)+'</span><span>'+reference(p,d,true)+'</span></li>').join('')+'</ol><button id="copyRefs" class="textbtn">'+icon('copy',15)+'참고문헌만 복사</button>':'<p class="reference-empty">원고에 인용한 순서대로 이곳에 모입니다.</p>';
  const conflicts=refs.doiGroups.filter(group=>group.cited && group.conflict);
  if(conflicts.length){
    const choose=document.createElement('button');
    choose.className='textbtn';choose.textContent='대표 서지정보 선택 필요 · '+conflicts.length+'건';
    choose.onclick=()=>setStage('review');
    r.prepend(choose);
  }
  if($('#copyRefs'))$('#copyRefs').onclick=()=>copy('refs');
}
function changed(){
  pruneFigureAssets(current,assets);
  current.updated=Date.now();generation++;summaries();saveStatus();
  flush().catch(()=>{});
}
function flush() {
  if(saving)return saving;
  if(generation===saved)return Promise.resolve();
  if(storageError?.name==='ConflictError')return Promise.reject(storageError);
  saving=(async()=>{
    while(saved<generation){
      const at=generation, snapshot=clone(current), attachments=[...pending.values()];
      current.rev=await commit(snapshot,current.rev,attachments);
      attachments.forEach(a=>pending.delete(a.paperId));
      saved=at;
    }
    storageError=null;saveStatus();
  })().catch(e=>{
    storageError=e;saveStatus();
    toast(e.name==='ConflictError'?e.message:'브라우저에 저장할 수 없습니다. 프로젝트를 백업하고 저장 공간을 확인하세요.',true);throw e;
  }).finally(()=>{saving=null;if(!storageError && saved<generation)flush().catch(()=>{});});
  return saving;
}
async function openProject(id){
  const p=await getProject(id);if(!p)throw Error('프로젝트를 찾을 수 없습니다.');
  const arr=await getAssets(id);
  current=prepareProject(p);showScreen(true);history.replaceState(null,'','#project='+encodeURIComponent(id));assets=new Map(arr.map(a=>[a.paperId,a]));pending.clear();generation=saved=0;storageError=null;
  let position;try{position=JSON.parse(sessionStorage.getItem('soyeon-view-'+id));}catch{}
  editor.render(true);stageUI();lib.reset();
  if(position && assets.get(position.paperId)?.pages[position.page-1])lib.open(position.paperId,position.page);
  summaries();saveStatus();showBackupTime();
}
function gate(){if(busy || opening){toast('진행 중인 작업이 끝난 뒤 다시 시도하세요.');return false;}return true;}
async function switchTo(id){
  if(!gate())return;opening=true;document.querySelector('main').inert=true;
  try {
    if(storageError?.name==='ConflictError'){
      if(!confirm('현재 탭에서 저장하지 못한 편집이 있습니다. 백업 파일이 있는지 확인한 뒤 저장된 프로젝트를 열까요?'))return;
    }else await flush();
    await openProject(id);if($('#modal').open)closeModal();
  }catch(e){toast(e.message,true);}finally{opening=false;document.querySelector('main').inert=false;}
}
function showScreen(inside){
  $('#home').hidden=inside;$('#projectView').hidden=!inside;$('.top-actions').hidden=!inside;
  $('#homeButton').disabled=!inside;
}
function createForm(){
  if(!gate())return;
  const box=modal('새 논문 만들기','<form id="newProject"><label class="field">논문 제목<input required maxlength="140" name="name" placeholder="예: 나의 첫 학위논문"></label>'+renderFieldControl()+
    '<label class="field">시작 목차<select name="outline"><option value="thesis">학위논문 목차 예시</option><option value="blank">빈 목차에서 시작</option><option value="article">원저 논문 (IMRaD)</option></select></label><p class="small">집필 중에도 장의 이름과 순서를 바꿀 수 있습니다.</p><div class="actions"><button type="submit" class="primary">논문 만들기</button></div></form>');
  const form=$('form',box);form.elements.name.focus();form.onsubmit=async e=>{
    e.preventDefault();const name=form.elements.name.value.trim();if(!name)return;
    const btn=$('button',form);btn.disabled=true;
    try{const p=prepareProject({...project(name),...readFieldControl(form),sections:thesisSections(form.elements.outline.value)});await commit(p,0);await switchTo(p.id);}catch(e){toast(e.message,true);}finally{btn.disabled=false;}
  };
}
async function projects(showExamples=false){
  if(!gate())return;
  const all=await listProjects();
  const box=modal('기존 원고 열기','<div class="project-list">'+(all.length?all.sort((a,b)=>b.updated-a.updated).map(p=>'<div class="project-row '+(p.id===current?.id?'active-project':'')+'"><button class="project-link" data-id="'+esc(p.id)+'">'+esc(p.name)+'</button><span class="small">'+esc(fieldDisplay(p))+' · 자료 '+p.papers.length+'건 · 근거 '+p.notes.length+'개</span></div>').join(''):'<p class="small">이 브라우저에 저장한 원고가 없습니다.</p>')+'</div><div class="btnrow"><button id="restoreHere" class="outline">'+icon('restore')+'백업 파일 가져오기</button><button id="newHere" class="textbtn">'+icon('plus')+'새 원고</button></div><hr class="sectionline"><details '+(showExamples?'open':'')+'><summary>공개 자료로 만든 예시 원고</summary><p class="small">원문과 근거가 들어 있는 예시를 이 브라우저의 새 프로젝트로 엽니다.</p><div class="sample-row"><button class="outline" data-example="regulatory">규제과학 예시</button><button class="outline" data-example="ai">AI 신약개발 예시</button></div></details>');
  $$('.project-link',box).forEach(b=>b.onclick=()=>switchTo(b.dataset.id));
  $('#restoreHere').onclick=()=>$('#backupInput').click();$('#newHere').onclick=createForm;
  $$('[data-example]',box).forEach(b=>b.onclick=async()=>{
    const buttons=$$('[data-example]',box);buttons.forEach(x=>x.disabled=true);
    try{const res=await fetch('./examples/'+b.dataset.example+'.zip',{credentials:'omit'});if(!res.ok)throw Error('예시 파일을 열 수 없습니다.');await restore(await res.blob());}catch(e){toast(e.message,true);}finally{buttons.forEach(x=>x.disabled=false);}
  });
}
function settings(){
  if(!gate()||!current)return;
  const form=modal('프로젝트 설정','<form><label class="field">프로젝트 이름<input required maxlength="140" name="name" value="'+esc(current.name)+'"></label>'+renderFieldControl(current)+'<label class="field">이 프로젝트의 인용 스타일<select name="style">'+Object.entries(styles).map(([id,v])=>'<option value="'+esc(id)+'">'+esc(v.name)+'</option>').join('')+'</select></label><p class="small">목표 저널과 공식 투고 규정은 제출 전 확인에서 기록합니다.</p><div class="actions"><button class="primary">설정 저장</button></div></form>').querySelector('form');
  form.elements.style.value=current.style;form.onsubmit=e=>{e.preventDefault();const name=form.elements.name.value.trim();if(!name)return;current.name=name;Object.assign(current,readFieldControl(form));current.style=form.elements.style.value;editor.render();changed();closeModal();stageUI();};
}
function sectionHeader(){
  const p=current,s=p.sections.find(s=>s.id===p.activeSection);
  $('#activeSection').innerHTML=p.sections.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.title)+'</option>').join('');$('#activeSection').value=p.activeSection;$('#sectionQuestion').textContent=s?.prompt||'';
}
function stageUI(){
  const p=current,stage=p.stage,icons={evidence:'library',draft:'pen',review:'download'};
  $('#stages').innerHTML=Object.entries(stages).map(([k,v])=>'<button data-stage="'+k+'" '+(k===stage?'aria-current="step"':'')+'>'+icon(icons[k],15)+v+'</button>').join('');
  $$('#stages button').forEach(b=>b.onclick=()=>setStage(b.dataset.stage));
  $('#workArea').dataset.view=stage;$('#workArea').hidden=stage==='review';$('#checkPanel').hidden=stage!=='review';
  $('#resumeDraft').hidden=stage==='draft';
  $('#questionPanel').hidden=stage!=='evidence';$('#questionText').value=p.question;
  if(stage==='review'){checks();renderExports($('#exportsPage'),p,editor.active,d=>review(d,()=>{changed();stageUI();},null,p,p.papers),changed,{openParagraph,assets});}
  else $('#exportsPage').replaceChildren();
}
function openParagraph(para){
  current.activeSection=para.sectionId;setStage('draft');editor.active=para.id;editor.render();editor.place();
}
function checks(){
  renderChecks($('#checks'),current,()=>{changed();},d=>review(d,()=>{changed();stageUI();},null,current,current.papers),openParagraph);
}
function setStage(to){
  if(!Object.hasOwn(stages,to))return;
  current.stage=to;stageUI();changed();
  if(to==='evidence'||to==='draft')lib.render();
}
function addRecord(){
  if(!gate())return;
  const d={id:uid(),kind:current.field==='regulatory'?'guideline':'article',details:{},hasPDF:false,filename:'',hash:'',sourceTitle:'',confirmed:false,meta:Object.fromEntries(fields.map(k=>[k,'']))};
  review(d,()=>{current.papers.push(d);changed();lib.switch('library');toast('문서를 등록했습니다.');},null,current,current.papers);
}
function enterDraft(){
  if(current.stage!=='draft'){current.stage='draft';stageUI();}
}
function citePaper(d){
  enterDraft();editor.insertRuns([{paperId:d.id}]);toast('현재 문단에 인용을 넣었습니다.');
}
function insertNote(n){
  const d=lib.paper(n.paperId);
  if(!d){toast('이 근거에 연결된 문헌을 확인하세요.',true);return;}
  enterDraft();editor.insertRuns([{cite:n.id,paperId:n.paperId}]);toast('원문 위치를 연결한 인용을 넣었습니다.');
}
function openImport(initialFiles=[]){
  if(!gate())return;
  editor.remember();
  importDialog(current,{
    initialFiles:Array.isArray(initialFiles)?initialFiles:[],
    saveDraft(text){if(current.importText!==text){current.importText=text;changed();}},
    async save(rows,toCite,remaining){
      current.importText=remaining;
      for(const {paper,asset} of rows){
        current.papers.push(paper);
        if(asset){const a={...asset,projectId:current.id};assets.set(paper.id,a);pending.set(paper.id,a);}
      }
      if(toCite.length){enterDraft();editor.insertRuns(toCite.map(d=>({paperId:d.id})));}
      else changed();
      lib.switch('library');if(current.stage==='review')stageUI();
      await flush();toast('문헌 '+rows.length+'건 저장'+(toCite.length?' · 본문에 '+toCite.length+'건 인용':''));
    }
  });
}
async function attachPDF(d,file){
  if(!gate() || d.hasPDF!==false)return;busy=true;
  try{
    const bytes=new Uint8Array(await file.arrayBuffer()),hash=await hashBytes(bytes);
    if(current.papers.some(other=>other.hash===hash))throw Error('이 프로젝트에 같은 PDF 파일이 이미 있습니다.');
    const {meta,pages}=await inspectPDF(bytes,file.name,()=>{});
    const registered=doiKey(d.meta.doi),found=doiKey(meta.doi);
    if(registered&&found&&registered!==found && clean(meta.title)!==clean(d.meta.title)){
      if(!confirm('추출된 DOI가 등록한 DOI와 다릅니다. PDF의 제목과 DOI를 직접 대조했고 이 문헌이 맞습니까?\n등록: '+registered+'\nPDF 후보: '+found+'\n'+meta.title))return;
    }else if(!(registered&&registered===found) && (!clean(d.meta.title) || clean(d.meta.title)!==clean(meta.title))){
      if(!confirm('이 PDF를 선택한 문헌에 연결할까요?\n등록한 문헌: '+(d.meta.title||registered||d.details.url||'제목 확인 필요')+'\nPDF 제목 후보: '+(meta.title||file.name)))return;
    }
    const asset={projectId:current.id,paperId:d.id,blob:file,pages};
    Object.assign(d,{hasPDF:true,filename:file.name,hash,sourceTitle:meta.title});
    assets.set(d.id,asset);pending.set(d.id,asset);changed();lib.render();await flush();toast('기존 인용에 PDF 원문을 연결했습니다.');
  }finally{busy=false;}
}
function chooseCitation(){
  editor.remember();
  const box=modal('자료 찾아 인용','<label class="field">제목 · 저자 · 키워드<input id="citeQuery" type="search" placeholder="이 프로젝트의 자료에서 찾기"></label><div class="options" id="citeChoices"></div>');
  const query=$('#citeQuery',box),list=$('#citeChoices',box);
  function draw(){
    const tokens=query.value.toLocaleLowerCase().trim().split(/\s+/);
    const includes=values=>tokens.every(t=>values.join(' ').toLocaleLowerCase().includes(t));
    const papers=current.papers.filter(d=>includes([d.meta.title,d.filename,d.meta.doi,d.meta.authors,d.details?.agency,d.reading?.keywords,d.details?.keywords,d.details?.url]));
    const notes=current.notes.filter(n=>includes([n.quote,n.memo,n.claim,lib.paper(n.paperId)?.meta.title]));
    list.innerHTML=papers.map(d=>'<button class="citation-choice" data-insert-paper="'+esc(d.id)+'"><span>'+esc(d.meta.title||d.filename||d.meta.doi||d.details.url||'제목 확인 필요')+'<br><small>'+esc([d.meta.authors||d.details.agency,d.meta.year].filter(Boolean).join(' · '))+'</small></span></button>').join('')+
      (notes.length?'<details><summary>저장한 근거에서 인용 · '+notes.length+'개</summary>'+notes.map(n=>'<button data-note="'+esc(n.id)+'">'+esc(n.quote||n.memo||n.claim)+' · '+(n.page?'PDF '+n.page+'쪽':'원문 메모')+'</button>').join('')+'</details>':'');
    if(!papers.length&&!notes.length)list.innerHTML='<p class="small">'+(current.papers.length?'일치하는 자료가 없습니다.':'인용할 자료를 먼저 가져오세요.')+'</p><button class="outline" data-open-import>논문 가져오기</button>';
    list.onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      closeModal();
      if(b.hasAttribute('data-open-import'))openImport();
      else if(b.dataset.insertPaper)citePaper(lib.paper(b.dataset.insertPaper));
      else if(b.dataset.note)insertNote(current.notes.find(n=>n.id===b.dataset.note));
    };
  }
  query.oninput=draw;draw();query.focus();
}
function showCitation(run,remove){
  const note=run.cite?current.notes.find(n=>n.id===run.cite):null;
  const paper=lib.paper(run.paperId||note?.paperId);
  const intact=paper && (!run.cite || note?.paperId===paper.id);
  const representative=intact?bibliography(current).keyPaper.get(paper.id):null;
  const box=modal('본문 인용','<p>'+esc(intact?(representative.meta.title||representative.filename||representative.meta.doi||representative.details?.url):'인용 연결 확인 필요')+'</p>'+
    (intact && representative.id!==paper.id?'<p class="small">인용한 원본 자료 · '+esc(paper.meta.title||paper.filename||paper.meta.doi)+'</p>':'')+
    (note?'<p>'+esc(note.quote||note.memo)+'</p><p class="small">'+esc([note.page?'PDF '+note.page+'쪽':'',note.label].filter(Boolean).join(' · '))+'</p>':'')+
    '<div class="actions"><button id="removeCite" class="outline danger-text">이 인용 빼기</button>'+(intact?'<button id="jump" class="primary">인용한 자료 열기</button>':'')+'</div>');
  if(intact)$('#jump',box).onclick=()=>{closeModal();if(matchMedia('(max-width: 800px)').matches)setStage('evidence');lib.open(paper.id,note?note.page:1,note);};
  $('#removeCite',box).onclick=()=>{closeModal();remove();};
}
async function copy(mode){
  if(!current)return;
  const review=exportReview(current);
  if(review.broken.length || review.conflicts.length || (mode!=='para' && review.partial.length)){exportDialog();return;}
  const data=outputs(current,mode,editor.active);if(!data.text.trim()){toast('복사할 내용이 없습니다.');return;}
  try{await copyOutput(data);toast('서식을 포함해 복사했습니다.');}catch(e){toast(e.message,true);}
}
function exportDialog(){setStage('review');}
async function backup(){
  if(!current || !gate())return;
  const p=clone(current), copies=new Map(assets);busy=true;
  try{
    const blob=await makeBackup(p,copies);
    download(blob,safeName(p.name)+'-'+new Date().toISOString().slice(0,10)+'.soyeon.zip');
    const timestamp=Date.now();backupTimes.set(p.id,timestamp);
    try{localStorage.setItem(backupKey(p.id),String(timestamp));}catch{}
    showBackupTime();toast('백업 파일을 생성했습니다. 다운로드 목록에서 파일을 확인하세요.');
  }catch(e){toast('백업을 만들 수 없습니다. '+e.message,true);}
  finally{busy=false;}
}
async function restore(f){
  if(!f||!gate())return;busy=true;document.querySelector('main').inert=true;
  try{
    const {p,assets:restored}=await readBackup(f);
    const all=await listProjects(),names=new Set(all.map(p=>p.name)), name=p.name;let i=1;
    while(names.has(p.name)){p.name=name+' (복원'+(i===1?'':' '+i)+')';i++;}
    if(storageError)throw Error('현재 편집을 먼저 백업하고 저장된 프로젝트를 다시 여세요.');
    await flush();await commit(p,0,restored);await openProject(p.id);if($('#modal').open)closeModal();toast('새 프로젝트로 복원했습니다.'); 
  }catch(e){toast('복원 실패 · '+e.message,true);}finally{busy=false;document.querySelector('main').inert=false;saveStatus();}
}
$('#projects').onclick=()=>projects().catch(e=>toast(e.message,true));$('#projectSettings').onclick=settings;$('#styleButton').onclick=settings;$('#backup').onclick=backup;
$('#closeModal').onclick=closeModal;$('#restore').onclick=()=>{if(gate())$('#backupInput').click();};
$('#backupInput').onchange=e=>{const f=e.target.files[0];e.target.value='';restore(f);};
$('#addPDF').onclick=()=>{if(gate())$('#fileInput').click();};$('#fileInput').onchange=e=>{const files=[...e.target.files];e.target.value='';if(files.length)openImport(files);};
$('#addPara').onclick=()=>editor.add();$('#chooseCitation').onclick=chooseCitation;$('#copyPara').onclick=()=>copy('para');$('#copyAll').onclick=()=>copy('all');$('#export').onclick=exportDialog;
window.addEventListener('beforeunload',e=>{if(saved<generation||busy){e.preventDefault();e.returnValue='';}});
$('#homeButton').onclick=async()=>{if(!gate())return;try{await flush();lib.release();editor.releaseFigureViews();showScreen(false);history.replaceState(null,'',location.pathname+location.search);current=null;}catch(e){toast(e.message,true);}};
$('#newManuscript').onclick=createForm;$('#openManuscript').onclick=()=>projects().catch(e=>toast(e.message,true));
$('#openExamples').onclick=()=>projects(true).catch(e=>toast(e.message,true));
$('#addRecord').onclick=addRecord;$('#importPapers').onclick=openImport;
$('#resumeDraft').onclick=()=>{setStage('draft');const pos=editor.currentOffsets();if(pos)editor.select(pos.start,pos.end);};
$('#questionText').oninput=e=>{current.question=e.target.value;changed();};
$('#rescueBackup').onclick=backup;
$('#retrySave').onclick=()=>{if(storageError?.name!=='ConflictError'){storageError=null;saveStatus();flush().catch(()=>{});}};
document.addEventListener('click',event=>{
  for(const menu of $$('.menu[open]'))if(!menu.contains(event.target)||event.target.closest('button'))menu.open=false;
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape')for(const menu of $$('.menu[open]')){menu.open=false;$('summary',menu).focus();}
});
$('#compare').onclick=()=>showCompare(current,n=>lib.open(n.paperId,n.page,n));
$('#outline').onclick=()=>editOutline(current,()=>{editor.render();changed();});
$('#activeSection').onchange=e=>{current.activeSection=e.target.value;ensureSection(current);orderParagraphs(current);editor.render(true);changed();};
decorate();
document.querySelector('main').inert=true;
try{
  await openDB();const id=new URLSearchParams(location.hash.slice(1)).get('project');
  if(id && await getProject(id))await openProject(id);else showScreen(false);
  document.querySelector('main').inert=false;
}catch(e){
  const warning=$('#homeError');warning.hidden=false;warning.textContent='브라우저 저장소를 열 수 없습니다. 사이트 데이터 저장 권한을 확인하고 새로고침하세요.';
  showScreen(false);document.querySelector('main').inert=false;
  $('#newManuscript').disabled=true;$('#openManuscript').disabled=true;
}
