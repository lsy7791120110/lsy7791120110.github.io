import {readFigure,figureKey,widthHelp,resolutionText,maxFigureWidth} from './figures.js?v=11';
import {ensureSection,orderParagraphs} from './project.js?v=10';
import {paragraph,combine,bibliography,plain,numberForRun,runText} from './model.js?v=10';
import {inlineHTML} from './format.js?v=10';
import {$,$$,esc,icon,toast} from './ui.js?v=10';

const tokenType='application/x-soyeon-citations';
const roles={body:'본문',heading:'소제목',figure:'그림 캡션',table:'표 캡션'};
const markText=(text,mark)=>mark==='sup' || mark==='sub' ? {text,mark} : text;
const nodeRun=node=>({
  ...(node.dataset.cite ? {cite:node.dataset.cite}:{}),
  ...(node.dataset.paper ? {paperId:node.dataset.paper}:{})
});

function readRuns(root) {
  const runs=[];
  function visit(node,mark) {
    if(node.nodeType===Node.TEXT_NODE){runs.push(markText(node.data,mark));return;}
    if(node.classList?.contains('cite')){runs.push(nodeRun(node));return;}
    if(node.nodeName==='BR'){
      const placeholder=root.nodeType===Node.ELEMENT_NODE && node.parentNode===root && root.childNodes.length===1;
      if(!placeholder)runs.push('\n');
      return;
    }
    if(node.nodeName==='DIV' && node.previousSibling)runs.push('\n');
    const next=node.nodeName==='SUP'?'sup':node.nodeName==='SUB'?'sub':mark;
    for(const child of node.childNodes)visit(child,next);
  }
  for(const node of root.childNodes)visit(node,null);
  return combine(runs);
}

// A citation takes one cursor position, independent of its displayed number.
const runLength=r=>runText(r)?.length ?? 1;
function sliceRuns(runs,from,to=Infinity) {
  const result=[];
  let pos=0;
  for(const r of runs){
    const next=pos+runLength(r);
    if(next>from && pos<to){
      const text=runText(r);
      result.push(text===null?r:markText(text.slice(Math.max(0,from-pos),to-pos),r.mark));
    }
    pos=next;
    if(pos>=to)break;
  }
  return result;
}
function offsets(el,range) {
  function to(node,offset){
    const before=document.createRange();
    before.selectNodeContents(el);
    before.setEnd(node,offset);
    return readRuns(before.cloneContents()).reduce((n,r)=>n+runLength(r),0);
  }
  return {start:to(range.startContainer,range.startOffset),end:to(range.endContainer,range.endOffset)};
}
function point(el,offset){
  const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT,{
    acceptNode(n){
      if(n.nodeType===Node.TEXT_NODE)return n.parentElement.closest('.cite')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;
      if(n.classList.contains('cite') || n.nodeName==='BR')return NodeFilter.FILTER_ACCEPT;
      return NodeFilter.FILTER_SKIP;
    }
  });
  for(let n=walker.nextNode();n;n=walker.nextNode()){
    const isText=n.nodeType===Node.TEXT_NODE, len=isText?n.length:1;
    if(offset<=len){
      if(isText)return [n,offset];
      const i=Array.prototype.indexOf.call(n.parentNode.childNodes,n);
      return [n.parentNode,i+Math.min(offset,1)];
    }
    offset-=len;
  }
  return [el,el.childNodes.length];
}
function makeRange(el,pos) {
  const r=document.createRange();r.setStart(...point(el,pos.start));r.setEnd(...point(el,pos.end));
  return r;
}
function runsHTML(runs,numbers,style) {
  return runs.map(r=>{
    const text=runText(r);
    if(text!==null){
      const value=esc(text);
      return r.mark==='sup'||r.mark==='sub'?'<'+r.mark+'>'+value+'</'+r.mark+'>':value;
    }
    const n=numberForRun(r,numbers), broken=!n;
    const label=broken?'인용 연결 끊김':style==='numeric-brackets'?'['+n+']':String(n);
    return '<span class="cite'+(broken?' broken-cite':'')+'" role="button" tabindex="0" contenteditable="false"'+
      (r.cite?' data-cite="'+esc(r.cite)+'"':'')+(r.paperId?' data-paper="'+esc(r.paperId)+'"':'')+
      ' title="'+(broken?'끊긴 인용 확인 또는 빼기':r.cite?'인용 근거 보기':'인용 문헌 보기')+'">'+label+'</span>';
  }).join('');
}
function validRun(r){
  if(typeof r==='string')return true;
  if(!r || typeof r!=='object')return false;
  if(typeof r.text==='string')return ['sup','sub'].includes(r.mark);
  return (r.cite===undefined || typeof r.cite==='string') &&
    (r.paperId===undefined || typeof r.paperId==='string') && Boolean(r.cite || r.paperId);
}

export class Editor {
  constructor(get,change,onCitation,figureAssets) {
    this.figureAssets=figureAssets;this.figureURLs=new Map();this.figureReads=new WeakMap();
    this.get=get;this.change=change;this.onCitation=onCitation;
    this.root=$('#paragraphs');
    this.installTools();
    this.root.addEventListener('focusin',e=>{const box=e.target.closest('.para');if(box)this.activate(box.dataset.id);});
    document.addEventListener('selectionchange',()=>this.remember());
    this.root.addEventListener('input',e=>{const el=e.target.closest('.edit');if(el)this.update(el);});
    this.root.addEventListener('click',e=>{
      const box=e.target.closest('.para');if(!box)return;
      this.activate(box.dataset.id);
      const chip=e.target.closest('.cite'),btn=e.target.closest('[data-move]');
      if(chip)onCitation(nodeRun(chip),()=>{chip.remove();this.update($('.edit',box));});
      if(btn)this.move(Number(btn.dataset.move));
      if(e.target.closest('[data-delete]'))this.remove();
    });
    this.root.addEventListener('keydown',e=>{
      if(e.target.matches('.cite') && ['Enter',' '].includes(e.key)){
        e.preventDefault();e.target.click();return;
      }
      if(e.isComposing || e.keyCode===229 || !e.target.matches('.edit'))return;
      if(e.key==='Enter' && !e.shiftKey){e.preventDefault();this.split();}
    });
    this.root.addEventListener('change',e=>{
      if(!e.target.matches('[data-relocate]'))return;
      const p=this.get(),id=e.target.closest('.para').dataset.id,para=p.paragraphs.find(x=>x.id===id);
      para.sectionId=e.target.value;p.activeSection=para.sectionId;this.active=id;orderParagraphs(p);this.render();this.change();
    });
    this.root.addEventListener('paste',e=>{
      const el=e.target.closest('.edit');if(!el)return;
      e.preventDefault();this.remember();
      let runs=[e.clipboardData.getData('text/plain')];
      try{
        const d=JSON.parse(e.clipboardData.getData(tokenType));
        if(d.project===this.get().id && Array.isArray(d.runs) && d.runs.every(validRun))runs=d.runs;
      }catch{}
      this.insertRuns(runs);
    });
    for(const type of ['copy','cut'])this.root.addEventListener(type,e=>{
      const range=this.remember(),el=e.target.closest('.edit');
      if(!el || !range || range.collapsed || !el.contains(range.commonAncestorContainer))return;
      const {start,end}=offsets(el,range),runs=sliceRuns(this.model().runs,start,end);
      const p=this.get(),{numbers}=bibliography(p);
      e.preventDefault();
      e.clipboardData.setData('text/plain',plain(runs,numbers,p.style));
      e.clipboardData.setData('text/html',inlineHTML(runs,numbers,p.style));
      e.clipboardData.setData(tokenType,JSON.stringify({project:p.id,runs}));
      if(type==='cut')this.replace(start,end,[]);
    });
    this.root.addEventListener('drop',e=>{if(e.target.closest('.edit'))e.preventDefault();});
  }
  installTools() {
    const bar=document.createElement('div');bar.className='draft-format';
    bar.innerHTML='<label><span class="format-label">문단 형식</span><select id="paragraphRole" aria-label="문단 형식">'+Object.entries(roles).map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+'</select></label>'+
      '<div role="group" aria-label="선택한 글자 서식"><button type="button" data-script="sup" aria-label="위첨자" title="선택한 글자를 위첨자로">x<sup>2</sup></button>'+
      '<button type="button" data-script="sub" aria-label="아래첨자" title="선택한 글자를 아래첨자로">x<sub>2</sub></button>'+
      '<button type="button" data-script="plain" aria-label="첨자 해제" title="선택한 글자의 첨자 해제">첨자 해제</button></div>';
    $('.toolbar').prepend(bar);
    this.roleSelect=$('#paragraphRole',bar);
    this.roleSelect.onchange=()=>{
      const para=this.model();if(!para)return;
      para.role=this.roleSelect.value;this.editable().dataset.role=para.role;
      this.renderFigure(para,this.editable().closest('.para'));this.change();
    };
    $$('[data-script]',bar).forEach(btn=>{
      btn.addEventListener('mousedown',e=>{e.preventDefault();});
      btn.onclick=()=>this.applyMark(btn.dataset.script);
    });
  }
  releaseFigureViews() {
    for(const url of this.figureURLs.values())URL.revokeObjectURL(url);
    this.figureURLs.clear();
  }
  renderFigure(para,box) {
    const previous=this.figureURLs.get(para.id);
    if(previous){URL.revokeObjectURL(previous);this.figureURLs.delete(para.id);}
    box.querySelector('.figure-attachment')?.remove();
    if(!['figure','table'].includes(para.role) && !para.figure)return;
    const host=document.createElement('div');host.className='figure-attachment';box.append(host);
    if(para.role!=='figure'){
      host.className+=' small';
      host.textContent=para.role==='table'?'표 캡션만 내보냅니다. 표 데이터는 원고 양식에서 추가하세요.':'연결한 그림은 문단 형식을 그림 캡션으로 바꾸면 다시 표시됩니다.';
      return;
    }
    const project=this.get(),f=para.figure;
    const asset=f && this.figureAssets.getAssets().get(figureKey(f.id));
    const preview=asset?.blob ? '<img class="figure-preview" alt="연결한 그림 미리보기">' : '';
    host.innerHTML=preview+'<div class="figure-controls"><label class="outline figure-picker">'+(f?'그림 교체':'그림 연결 (SVG/PNG)')+
      '<input type="file" accept=".svg,.png,image/svg+xml,image/png" data-figure-file></label>'+
      (f?'<label>출력 폭 <input type="number" data-figure-width aria-label="그림 출력 폭 (mm)" min="1" max="'+maxFigureWidth(f)+'" step="any"> mm</label><button type="button" class="textbtn" data-figure-remove>연결 해제</button>':'')+
      '</div><p class="small" data-figure-status></p>';
    const status=host.querySelector('[data-figure-status]');
    if(f){
      status.textContent=f.filename+' · '+resolutionText(f)+' · '+widthHelp(f);
      if(preview){
        const url=URL.createObjectURL(asset.blob);
        this.figureURLs.set(para.id,url);host.querySelector('img').src=url;
      } else status.textContent+=' · 원본을 다시 연결하세요.';
      const width=host.querySelector('[data-figure-width]');width.value=f.widthMm;
      width.onchange=()=>{
        if(!Number.isFinite(width.valueAsNumber) || width.valueAsNumber<1){width.reportValidity();width.value=f.widthMm;status.textContent='1 mm 이상을 입력하세요. 저장된 폭 '+f.widthMm+' mm.';return;}
        f.widthMm=width.valueAsNumber;
        status.textContent=(f.widthMm>maxFigureWidth(f)?'이 폭으로 내보낼 수 없습니다. ':'')+resolutionText(f)+' · '+widthHelp(f);
        this.change();
      };
      host.querySelector('[data-figure-remove]').onclick=()=>{
        if(!confirm('이 문단에서 그림 연결을 해제할까요? 캡션은 남습니다.'))return;
        this.figureReads.delete(para);delete para.figure;this.renderFigure(para,box);this.change();
      };
    } else status.textContent='그림 파일을 선택한 뒤 출력 폭을 mm로 지정하세요.';
    const input=host.querySelector('[data-figure-file]');
    input.onchange=async()=>{
      const file=input.files[0];if(!file)return;
      const token={};this.figureReads.set(para,token);
      input.disabled=true;status.textContent='그림 파일을 확인하고 있습니다.';
      try {
        const {figure,blob}=await readFigure(file,f?.widthMm);
        if(this.get()!==project || para.role!=='figure' || !project.paragraphs.includes(para) || this.figureReads.get(para)!==token)return;
        this.figureAssets.addAsset({projectId:project.id,paperId:figureKey(figure.id),blob});
        para.figure=figure;this.change();
        const now=this.root.querySelector('[data-id="'+CSS.escape(para.id)+'"]');
        if(now)this.renderFigure(para,now);
      } catch(e){status.textContent=e.message;toast(e.message,true);}
      finally{input.disabled=false;input.value='';}
    };
  }
  activate(id) {
    if(this.active!==id)this.range=null;
    this.active=id;this.get().activeParagraph=id;
    $$('.para',this.root).forEach(b=>b.classList.toggle('active',b.dataset.id===id));
    this.roleSelect.value=this.model()?.role || 'body';
  }
  remember() {
    const sel=getSelection();if(!sel?.rangeCount)return;
    const range=sel.getRangeAt(0),el=this.editable();
    if(el && el.contains(range.commonAncestorContainer)){this.range=range.cloneRange();return range;}
  }
  editable(){return this.active ? this.root.querySelector('[data-id="'+CSS.escape(this.active)+'"] .edit'):null;}
  model(){return this.get()?.paragraphs.find(p=>p.id===this.active);}
  update(el) {
    const id=el.closest('.para').dataset.id,para=this.get().paragraphs.find(s=>s.id===id);
    if(!para)return;
    para.runs=readRuns(el);para.verified=false;
    if(!para.runs.length && !el.textContent && el.innerHTML==='<br>')el.replaceChildren();
    this.remember();this.change();
  }
  render(reset=false) {
    const p=this.get(),{numbers}=bibliography(p);
    const old=this.editable(),prev=this.active;
    const selection=!reset && old && this.range && old.contains(this.range.commonAncestorContainer)?offsets(old,this.range):null;
    ensureSection(p);const visible=p.paragraphs.filter(x=>x.sectionId===p.activeSection);
    if(reset || !visible.some(x=>x.id===this.active))this.active=(visible.find(x=>x.id===p.activeParagraph)||visible[0]).id;
    p.activeParagraph=this.active;
    this.range=null;this.root.dataset.style=p.style;this.releaseFigureViews();
    this.root.innerHTML=visible.map((x,i)=>'<div class="para'+(x.id===this.active?' active':'')+'" data-id="'+esc(x.id)+'"><div class="para-top"><span>문단 '+(i+1)+'</span><div class="para-actions"><select data-relocate class="kind-select" aria-label="문단을 다른 절로 이동"><option value="'+esc(x.sectionId)+'">절 이동</option>'+p.sections.filter(s=>s.id!==x.sectionId).map(s=>'<option value="'+esc(s.id)+'">'+esc(s.title)+'</option>').join('')+'</select>'+(visible.length>1?'<button data-move="-1" aria-label="문단 위로" '+(i===0?'disabled':'')+'>'+icon('up')+'</button><button data-move="1" aria-label="문단 아래로" '+(i===visible.length-1?'disabled':'')+'>'+icon('down')+'</button><button data-delete aria-label="문단 삭제">'+icon('trash')+'</button>':'')+'</div></div><div class="edit" data-role="'+esc(x.role||'body')+'" role="textbox" aria-label="문단 '+(i+1)+' 본문" aria-multiline="true" contenteditable="true" spellcheck="false" data-placeholder="여기에 원고를 작성하세요.">'+runsHTML(x.runs,numbers,p.style)+'</div></div>').join('');
    this.roleSelect.value=this.model()?.role || 'body';
    this.root.querySelectorAll('.para').forEach((box,i)=>this.renderFigure(visible[i],box));
    this.renumber(numbers);
    if(selection && prev===this.active)this.range=makeRange(this.editable(),selection);
  }
  select(start,end=start) {
    const el=this.editable();el.focus();
    const r=makeRange(el,{start,end}),sel=getSelection();
    sel.removeAllRanges();sel.addRange(r);this.range=r.cloneRange();
  }
  place(end=true){this.select(end?this.model().runs.reduce((n,r)=>n+runLength(r),0):0);}
  currentOffsets(){
    const el=this.editable();
    if(!el)return null;
    if(this.range && el.contains(this.range.commonAncestorContainer))return offsets(el,this.range);
    const end=this.model().runs.reduce((n,r)=>n+runLength(r),0);
    return {start:end,end};
  }
  replace(start,end,inserted,keepSelected=false) {
    const p=this.get(),para=this.model();
    if(!para)return;
    para.runs=combine([...sliceRuns(para.runs,0,start),...inserted,...sliceRuns(para.runs,end)]);
    para.verified=false;
    this.editable().innerHTML=runsHTML(para.runs,bibliography(p).numbers,p.style);
    const after=start+inserted.reduce((n,r)=>n+runLength(r),0);
    this.select(keepSelected?start:after,after);this.change();
  }
  insertRuns(runs) {
    const pos=this.currentOffsets();if(pos)this.replace(pos.start,pos.end,runs);
  }
  applyMark(mark) {
    this.remember();
    const pos=this.currentOffsets();
    if(!pos || pos.start===pos.end){toast('첨자 서식을 적용할 글자를 먼저 선택하세요.');return;}
    const selected=sliceRuns(this.model().runs,pos.start,pos.end);
    if(!selected.some(r=>runText(r)!==null)){toast('글자를 선택해 주세요.');return;}
    this.replace(pos.start,pos.end,selected.map(r=>runText(r)===null?r:markText(runText(r),mark)),true);
  }
  split() {
    this.remember();const pos=this.currentOffsets(),here=this.model();if(!pos || !here)return;
    const next={...paragraph(),sectionId:here.sectionId,role:'body',verified:false};
    next.runs=sliceRuns(here.runs,pos.end);here.runs=sliceRuns(here.runs,0,pos.start);here.verified=false;
    const paras=this.get().paragraphs;paras.splice(paras.indexOf(here)+1,0,next);
    this.active=next.id;this.render();this.place(false);this.change();
  }
  add() {
    const paras=this.get().paragraphs,next={...paragraph(),sectionId:this.get().activeSection,role:'body',verified:false};
    paras.splice(paras.indexOf(this.model())+1,0,next);
    this.active=next.id;this.render();this.place(false);this.change();
  }
  move(by) {
    const arr=this.get().paragraphs,i=arr.indexOf(this.model());
    if(i+by<0 || i+by>=arr.length || arr[i+by].sectionId!==arr[i].sectionId)return;
    [arr[i],arr[i+by]]=[arr[i+by],arr[i]];this.render();this.change();
  }
  remove(){
    const arr=this.get().paragraphs,i=arr.indexOf(this.model());if(arr.length===1)return;
    if((arr[i].runs.length || arr[i].figure) && !window.confirm('이 문단을 삭제할까요? 문단의 인용과 첨부 그림도 함께 제거됩니다.'))return;
    arr.splice(i,1);this.active=arr[Math.min(i,arr.length-1)].id;this.render();this.change();
  }
  renumber(numbers){
    const style=this.get().style;this.root.dataset.style=style;
    let group=[],previous=null;
    function finishGroup(){
      const seen=new Set();
      const unique=group.filter(({number})=>{
        if(seen.has(number))return false;
        seen.add(number);return true;
      });
      let index=0;
      for(const item of group){
        const {chip,number,action}=item, repeat=item!==unique[index];
        let label='';
        if(!repeat){
          label=style==='numeric-brackets'?(index===0?'[':', ')+number+(index===unique.length-1?']':''):String(number);
          index++;
        }
        chip.classList.toggle('repeat-cite',repeat);
        chip.title=repeat?'같은 번호 '+number+' · '+action:action;
        chip.setAttribute('aria-label','인용 '+number+' · '+action);
        if(chip.textContent!==label)chip.textContent=label;
      }
      group=[];
    }
    for(const chip of $$('.cite',this.root)){
      const number=numberForRun(nodeRun(chip),numbers);
      let before=chip.previousSibling;
      while(before?.nodeType===Node.TEXT_NODE && !before.data)before=before.previousSibling;
      if(!number || previous!==before)finishGroup();
      chip.classList.toggle('broken-cite',!number);
      if(number){
        group.push({chip,number,action:chip.dataset.cite?'인용 근거 보기':'인용 문헌 보기'});
      }else{
        chip.classList.remove('repeat-cite');
        chip.title='끊긴 인용 확인 또는 빼기';
        chip.setAttribute('aria-label',chip.title);
        if(chip.textContent!=='인용 연결 끊김')chip.textContent='인용 연결 끊김';
      }
      previous=number?chip:null;
    }
    finishGroup();
  }
}
