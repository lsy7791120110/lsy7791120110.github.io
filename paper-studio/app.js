import {prepareProject,fieldNames,stages,ensureSection,orderParagraphs} from './project.js';
import {showCompare,renderChecks,metadataGaps} from './templates.js';
import {editOutline} from './outline.js';
import {uid,project,bibliography,clone,fields,normalizeDOI} from './model.js';
import {openDB,listProjects,getProject,getAssets,commit} from './storage.js';
import {makeBackup,readBackup,hashBytes} from './backup.js';
import {inspectPDF} from './pdf.js';
import {reference,styles,outputs,copyOutput} from './format.js';
import {latexFiles} from './latex.js';
import {zipSync,strToU8} from './vendor/fflate.js';
import {Editor} from './editor.js';
import {Library} from './library.js';
import {review,missing} from './metadata.js';
import {$,$$,icon,esc,decorate,toast,modal,closeModal,download,safeName} from './ui.js';

let current, assets=new Map(), pending=new Map(), generation=0, saved=0, saving=null, storageError=null, busy=false, opening=false;
const editor=new Editor(()=>current,changed,showCitation);
const lib=new Library(()=>current,()=>assets,changed,insertNote,importPDFs);
function status(s,ok=false){const el=$('#saveStatus');el.textContent=s;el.className=ok?'saved':'';const extra=$('#stageSave');extra.textContent=s;extra.className=el.className;}
function summaries(){
  const p=current, {entries,numbers}=bibliography(p);
  $('#fieldTag').textContent=fieldNames[p.field];sectionHeader();$('#projectName').textContent=p.name;$('#paperCount').textContent=p.papers.length;$('#noteCount').textContent=p.notes.length;$('#refCount').textContent=entries.length;
  $('#styleButton').textContent=styles[p.style].name;
  editor.renumber(numbers);
  $('#wordCount').textContent=p.paragraphs.length+'문단 · '+p.paragraphs.reduce((n,s)=>n+[...s.runs.filter(x=>typeof x==='string').join('')].length,0)+'자';
  const r=$('#references');
  r.innerHTML=entries.length?'<ol class="refs-list">'+entries.map((d,i)=>'<li><span class="ref-num">('+(i+1)+')</span><span>'+reference(p,d,true)+'</span></li>').join('')+'</ol><button id="copyRefs" class="textbtn">'+icon('copy',15)+'참고문헌만 복사</button>':'<p class="reference-empty">원고에 인용한 순서대로 이곳에 모입니다.</p>';
  if($('#copyRefs'))$('#copyRefs').onclick=()=>copy('refs');
}
function changed(){
  current.updated=Date.now();generation++;summaries();status('저장 중…');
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
    storageError=null;status('자동 저장됨',true);
  })().catch(e=>{
    storageError=e;status('저장 실패 · 백업 필요');
    toast(e.name==='ConflictError'?e.message:'브라우저에 저장할 수 없습니다. 프로젝트를 백업하고 저장 공간을 확인하세요.',true);throw e;
  }).finally(()=>{saving=null;if(!storageError && saved<generation)flush().catch(()=>{});});
  return saving;
}
async function openProject(id){
  const p=await getProject(id);if(!p)throw Error('프로젝트를 찾을 수 없습니다.');
  const arr=await getAssets(id);
  current=prepareProject(p);showScreen(true);stageUI();history.replaceState(null,'','#project='+encodeURIComponent(id));assets=new Map(arr.map(a=>[a.paperId,a]));pending.clear();generation=saved=0;storageError=null;
  let position;try{position=JSON.parse(sessionStorage.getItem('soyeon-view-'+id));}catch{}
  editor.render(true);lib.reset();
  if(position && assets.get(position.paperId)?.pages[position.page-1])lib.open(position.paperId,position.page);
  summaries();status('자동 저장됨',true);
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
const fieldOptions=val=>Object.entries(fieldNames).map(([id,label])=>'<option value="'+id+'" '+(val===id?'selected':'')+'>'+label+'</option>').join('');
function createForm(){
  if(!gate())return;
  const box=modal('새 원고','<form id="newProject"><label class="field">원고 이름<input required maxlength="140" name="name" placeholder="예: A2A 원고"></label><fieldset class="new-fields"><legend>연구 분야</legend>'+Object.entries(fieldNames).map(([k,v])=>'<label><input type="radio" name="field" value="'+k+'" '+(k==='general'?'checked':'')+'> '+v+'</label>').join('')+'</fieldset><p class="small">분야는 원고를 작성하면서 바꿀 수 있습니다.</p><div class="actions"><button class="primary">원고 만들기</button></div></form>');
  const form=$('form',box);form.elements.name.focus();form.onsubmit=async e=>{
    e.preventDefault();const name=form.elements.name.value.trim();if(!name)return;
    const btn=$('button',form);btn.disabled=true;
    try{const p=prepareProject({...project(name),field:form.elements.field.value});await commit(p,0);await switchTo(p.id);}catch(e){toast(e.message,true);}finally{btn.disabled=false;}
  };
}
async function projects(){
  if(!gate())return;
  const all=await listProjects();
  const box=modal('기존 원고 열기','<div class="project-list">'+(all.length?all.sort((a,b)=>b.updated-a.updated).map(p=>'<div class="project-row '+(p.id===current?.id?'active-project':'')+'"><button class="project-link" data-id="'+esc(p.id)+'">'+esc(p.name)+'</button><span class="small">'+esc(fieldNames[p.field]||fieldNames.general)+' · 자료 '+p.papers.length+'건 · 근거 '+p.notes.length+'개</span></div>').join(''):'<p class="small">이 브라우저에 저장한 원고가 없습니다.</p>')+'</div><div class="btnrow"><button id="restoreHere" class="outline">'+icon('restore')+'백업 파일 가져오기</button><button id="newHere" class="textbtn">'+icon('plus')+'새 원고</button></div><hr class="sectionline"><details><summary>공개 자료로 만든 예시 원고</summary><p class="small">원문과 근거가 들어 있는 예시를 이 브라우저의 새 프로젝트로 엽니다.</p><div class="sample-row"><button class="outline" data-example="regulatory">규제과학 예시</button><button class="outline" data-example="ai">AI 신약개발 예시</button></div></details>');
  $$('.project-link',box).forEach(b=>b.onclick=()=>switchTo(b.dataset.id));
  $('#restoreHere').onclick=()=>$('#backupInput').click();$('#newHere').onclick=createForm;
  $$('[data-example]',box).forEach(b=>b.onclick=async()=>{
    const buttons=$$('[data-example]',box);buttons.forEach(x=>x.disabled=true);
    try{const res=await fetch('./examples/'+b.dataset.example+'.zip',{credentials:'omit'});if(!res.ok)throw Error('예시 파일을 열 수 없습니다.');await restore(await res.blob());}catch(e){toast(e.message,true);}finally{buttons.forEach(x=>x.disabled=false);}
  });
}
function settings(){
  if(!gate()||!current)return;
  const form=modal('프로젝트 설정','<form><label class="field">프로젝트 이름<input required maxlength="140" name="name" value="'+esc(current.name)+'"></label><label class="field">연구 분야<select name="field">'+fieldOptions(current.field)+'</select></label><label class="field">이 프로젝트의 인용 스타일<select name="style">'+Object.entries(styles).map(([id,v])=>'<option value="'+esc(id)+'">'+esc(v.name)+'</option>').join('')+'</select></label><p class="small">목표 저널과 공식 투고 규정은 제출 전 확인에서 기록합니다.</p><div class="actions"><button class="primary">설정 저장</button></div></form>').querySelector('form');
  form.elements.style.value=current.style;form.onsubmit=e=>{e.preventDefault();const name=form.elements.name.value.trim();if(!name)return;current.name=name;current.field=form.elements.field.value;current.style=form.elements.style.value;changed();closeModal();stageUI();};
}
function sectionHeader(){
  const p=current,s=p.sections.find(s=>s.id===p.activeSection);
  $('#activeSection').innerHTML=p.sections.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.title)+'</option>').join('');$('#activeSection').value=p.activeSection;$('#sectionQuestion').textContent=s?.prompt||'';
}
function stageUI(){
  const p=current,stage=p.stage;$('#stageSave').hidden=['evidence','draft'].includes(stage);
  $('#stages').innerHTML=Object.entries(stages).map(([k,v])=>'<button data-stage="'+k+'" '+(k===stage?'aria-current="step"':'')+'>'+v+'</button>').join('');
  $$('#stages button').forEach(b=>b.onclick=()=>setStage(b.dataset.stage));
  $('#questionPanel').hidden=stage!=='question';$('#workArea').hidden=!['evidence','draft'].includes(stage);$('#checkPanel').hidden=stage!=='review';
  $('#questionText').value=p.question;$('#nextStage').textContent=stage==='evidence'?'목차·초안 열기':'제출 전 확인';
  if(stage==='review')checks();
}
function checks(){
  renderChecks($('#checks'),current,()=>{changed();},d=>review(d,()=>{changed();checks();},null,current,current.papers),para=>{
    current.activeSection=para.sectionId;setStage('draft');editor.active=para.id;editor.render();editor.place();
  });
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
async function importPDFs(files) {
  if(!gate()||!files.length)return;busy=true;const notices=[];let added=0;
  lib.switch('library');
  try {
    for(const [i,f] of files.entries()){
      try{
        const progress=s=>{lib.progress=(i+1)+'/'+files.length+' · '+f.name+' · '+s;if(!lib.view && lib.tab==='library')lib.list();};
        progress('읽는 중…');const bytes=new Uint8Array(await f.arrayBuffer()),hash=await hashBytes(bytes);
        if(current.papers.some(d=>d.hash===hash)){notices.push(f.name+' · 이미 추가한 PDF');continue;}
        const {meta,pages}=await inspectPDF(bytes,f.name,(n,total)=>{if(n===1||n===total||n%8===0)progress(n+'/'+total+'쪽');});
        const duplicateDOI=meta.doi && current.papers.find(d=>normalizeDOI(d.meta.doi||'').toLowerCase()===normalizeDOI(meta.doi).toLowerCase());
        if(duplicateDOI)notices.push(f.name+' · 같은 DOI 후보가 있습니다. 서지정보를 검토하세요.');
        const paper={id:uid(),kind:'article',details:{},hasPDF:true,filename:f.name,hash,meta,sourceTitle:meta.title,confirmed:false};
        const a={projectId:current.id,paperId:paper.id,blob:new Blob([f],{type:'application/pdf'}),pages};
        current.papers.push(paper);assets.set(paper.id,a);pending.set(paper.id,a);changed();await flush();added++;
      }catch(e){notices.push(f.name+' · '+(e.name==='PasswordException'?'암호가 걸린 PDF입니다.':storageError?'브라우저 저장 실패':'읽을 수 없는 PDF입니다.'));if(storageError)break;}
    }
  }finally{busy=false;lib.progress='';lib.render();}
  toast(['참고 논문 '+added+'편 추가',...notices].join('\n'),notices.length>0);
}
function insertNote(n){
  const d=lib.paper(n.paperId);
  const apply=()=>{editor.insertRuns([{cite:n.id,paperId:n.paperId}]);toast('선택한 문단에 인용을 넣었습니다.');};
  if(!d.confirmed)review(d,()=>{changed();lib.render();},apply,current,current.papers);else apply();
}
function chooseCitation(){
  const notes=current.notes;
  const box=modal('저장한 근거에서 인용','<p class="small">선택한 근거를 현재 문단의 커서 위치에 넣습니다.</p>'+(notes.length?'<div class="options">'+notes.map(n=>'<button data-note="'+esc(n.id)+'"><span>'+esc(n.quote||n.memo)+'<br><small>'+esc(lib.paper(n.paperId).meta.title||lib.paper(n.paperId).filename)+' · '+(n.page?'PDF '+n.page+'쪽':'등록한 원문')+'</small></span></button>').join('')+'</div>':'<p class="notice">PDF에서 근거를 먼저 저장하세요.</p>'));
  $$('[data-note]',box).forEach(b=>b.onclick=()=>{closeModal();insertNote(notes.find(n=>n.id===b.dataset.note));});
}
function showCitation(id,remove) {
  const n=current.notes.find(n=>n.id===id);if(!n)return;
  const box=modal('인용한 근거','<p>'+esc(n.quote||n.memo)+'</p><p class="small">'+esc(lib.paper(n.paperId).meta.title)+' · '+(n.page?'PDF '+n.page+'쪽':'등록한 원문')+' '+esc(n.label)+'</p><div class="actions"><button id="removeCite" class="outline danger-text">이 인용 빼기</button><button id="jump" class="primary">원문 열기</button></div>');
  $('#jump',box).onclick=()=>{closeModal();lib.open(n.paperId,n.page,n);};
  $('#removeCite',box).onclick=()=>{closeModal();remove();};
}
async function copy(mode){
  if(!current)return;
  const data=outputs(current,mode,editor.active);if(!data.text.trim()){toast('복사할 내용이 없습니다.');return;}
  try{await copyOutput(data);toast('서식을 포함해 복사했습니다.');}catch(e){toast(e.message,true);}
}
function exportDialog(){
  const p=current, {entries}=bibliography(p);
  const issues=entries.map(d=>({d,miss:metadataGaps(d)})).filter(x=>x.miss.length);
  const box=modal('원고 내보내기','<p class="small">'+esc(p.name)+' · '+styles[p.style].name+' · 인용 문헌 '+entries.length+'편</p><div class="options"><button data-copy="para">'+icon('copy')+'문단 복사</button><button data-copy="refs">'+icon('list')+'참고문헌만 복사</button><button data-copy="all">'+icon('copy')+'원고 + 참고문헌 복사</button><button id="tex">'+icon('code')+'LaTeX 파일 내려받기 (.zip)</button></div><p class="small">ZIP 안의 manuscript.tex와 references.bib를 함께 사용하세요. 컴파일러는 XeLaTeX를 선택하세요.</p>'+(issues.length?'<details><summary class="warn">서지정보 검토 · '+issues.length+'편에 미입력 항목이 있습니다</summary>'+issues.map(({d,miss})=>'<p class="review-fields">'+esc(d.meta.title||d.filename)+' · '+esc(miss.join(', '))+'</p>').join('')+'</details>':''));
  $$('[data-copy]',box).forEach(b=>b.onclick=async()=>{await copy(b.dataset.copy);closeModal();});
  $('#tex',box).onclick=()=>{const files=Object.fromEntries(Object.entries(latexFiles(p)).map(([name,s])=>[name,strToU8(s)]));download(new Blob([zipSync(files)],{type:'application/zip'}),safeName(p.name)+'-LaTeX.zip');closeModal();};
}
async function backup(){
  if(!gate())return;
  if(!current)return;const p=clone(current), copies=new Map(assets);
  try{const blob=await makeBackup(p,copies);download(blob,safeName(p.name)+'-'+new Date().toISOString().slice(0,10)+'.soyeon.zip');toast('PDF·원고·메모를 담은 백업을 만들었습니다. 공유에 주의하세요.');}catch(e){toast(e.message,true);}
}
async function restore(f){
  if(!f||!gate())return;busy=true;document.querySelector('main').inert=true;status('백업 확인 중…');
  try{
    const {p,assets:restored}=await readBackup(f);
    const all=await listProjects(),names=new Set(all.map(p=>p.name)), name=p.name;let i=1;
    while(names.has(p.name)){p.name=name+' (복원'+(i===1?'':' '+i)+')';i++;}
    if(storageError)throw Error('현재 편집을 먼저 백업하고 저장된 프로젝트를 다시 여세요.');
    await flush();await commit(p,0,restored);await openProject(p.id);if($('#modal').open)closeModal();toast('새 프로젝트로 복원했습니다.'); 
  }catch(e){toast('복원 실패 · '+e.message,true);}finally{busy=false;document.querySelector('main').inert=false;if(!storageError)status('자동 저장됨',true);}
}
$('#projects').onclick=()=>projects().catch(e=>toast(e.message,true));$('#projectSettings').onclick=settings;$('#styleButton').onclick=settings;$('#backup').onclick=backup;
$('#closeModal').onclick=closeModal;$('#restore').onclick=()=>{if(gate())$('#backupInput').click();};
$('#backupInput').onchange=e=>{const f=e.target.files[0];e.target.value='';restore(f);};
$('#addPDF').onclick=()=>{if(gate())$('#fileInput').click();};$('#fileInput').onchange=e=>{const files=[...e.target.files];e.target.value='';importPDFs(files);};
$('#addPara').onclick=()=>editor.add();$('#chooseCitation').onclick=chooseCitation;$('#copyPara').onclick=()=>copy('para');$('#copyAll').onclick=()=>copy('all');$('#export').onclick=exportDialog;
window.addEventListener('beforeunload',e=>{if(saved<generation||busy){e.preventDefault();e.returnValue='';}});
$('#homeButton').onclick=async()=>{if(!gate())return;try{await flush();lib.release();showScreen(false);history.replaceState(null,'',location.pathname+location.search);current=null;}catch(e){toast(e.message,true);}};
$('#newManuscript').onclick=createForm;$('#openManuscript').onclick=()=>projects().catch(e=>toast(e.message,true));
$('#addRecord').onclick=addRecord;
$('#questionText').oninput=e=>{current.question=e.target.value;changed();};$('#goEvidence').onclick=()=>setStage('evidence');
$('#nextStage').onclick=()=>setStage(current.stage==='evidence'?'draft':'review');$('#finalExport').onclick=exportDialog;
$('#compare').onclick=()=>showCompare(current,n=>lib.open(n.paperId,n.page,n));
$('#outline').onclick=()=>editOutline(current,()=>{editor.render();changed();});
$('#activeSection').onchange=e=>{current.activeSection=e.target.value;ensureSection(current);orderParagraphs(current);editor.render(true);changed();};
decorate();
document.querySelector('main').inert=true;
try{
  await openDB();const id=new URLSearchParams(location.hash.slice(1)).get('project');
  if(id && await getProject(id))await openProject(id);else showScreen(false);
  document.querySelector('main').inert=false;
}catch(e){status('저장소 열기 실패');toast('브라우저 저장소를 열 수 없습니다. 사이트 데이터 저장 권한을 확인하세요.',true);}
