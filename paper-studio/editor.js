import {ensureSection,orderParagraphs} from './project.js';
import {paragraph,combine,bibliography,plain} from './model.js';
import {$,$$,esc,icon} from './ui.js';
const tokenType='application/x-soyeon-citations';
function readRuns(root) {
  const runs=[];
  function visit(node) {
    if (node.nodeType===Node.TEXT_NODE) { runs.push(node.data); return; }
    if (node.dataset?.cite) {runs.push({cite:node.dataset.cite,paperId:node.dataset.paper});return;}
    if (node.nodeName==='BR') {if(node.parentNode.childNodes.length!==1) runs.push('\n');return;}
    if (node.nodeName==='DIV' && node.previousSibling) runs.push('\n');
    for (const child of node.childNodes) visit(child);
  }
  for (const node of root.childNodes) visit(node);
  return combine(runs);
}
const runsHTML=(runs,numbers)=>runs.map(r=>typeof r==='string'?esc(r):'<span class="cite" contenteditable="false" data-cite="'+esc(r.cite)+'" data-paper="'+esc(r.paperId)+'" title="인용 근거 보기">'+(numbers.get(r.cite)||'')+'</span>').join('');
export class Editor {
  constructor(get,change,onCitation) {
    this.get=get; this.change=change; this.onCitation=onCitation;
    this.root=$('#paragraphs');
    this.root.addEventListener('focusin',e=>{const box=e.target.closest('.para');if(box)this.activate(box.dataset.id);});
    document.addEventListener('selectionchange',()=>this.remember());
    this.root.addEventListener('input',e=>{if(e.target.closest('.edit'))this.update(e.target.closest('.edit'));});
    this.root.addEventListener('click',e=>{
      const box=e.target.closest('.para'); if(!box)return;
      this.activate(box.dataset.id);
      const chip=e.target.closest('.cite'), btn=e.target.closest('[data-move]');
      if(chip) onCitation(chip.dataset.cite,()=>{chip.remove();this.update($('.edit',box));});
      if(btn) this.move(Number(btn.dataset.move));
      if(e.target.closest('[data-delete]')) this.remove();
    });
    this.root.addEventListener('keydown',e=>{
      if(e.isComposing || e.keyCode===229 || !e.target.matches('.edit')) return;
      if(e.key==='Enter' && !e.shiftKey) {e.preventDefault();this.split(e.target);}
    });
    this.root.addEventListener('change',e=>{
      if(!e.target.matches('[data-relocate]'))return;
      const p=this.get(), id=e.target.closest('.para').dataset.id, para=p.paragraphs.find(x=>x.id===id);
      para.sectionId=e.target.value;p.activeSection=para.sectionId;this.active=id;orderParagraphs(p);this.render();this.change();
    });
    this.root.addEventListener('paste',e=>{
      const el=e.target.closest('.edit');if(!el)return;
      e.preventDefault();let runs=[e.clipboardData.getData('text/plain')];
      try {
        const d=JSON.parse(e.clipboardData.getData(tokenType)), p=this.get();
        if(d.project===p.id && Array.isArray(d.runs) && d.runs.every(r=>typeof r==='string' || p.notes.some(n=>n.id===r?.cite)))runs=d.runs;
      } catch {}
      this.insertRuns(runs);
    });
    for(const type of ['copy','cut'])this.root.addEventListener(type,e=>{
      const range=this.remember(), el=e.target.closest('.edit');
      if(!el || !range || range.collapsed || !el.contains(range.commonAncestorContainer))return;
      const runs=readRuns(range.cloneContents());
      e.preventDefault();
      e.clipboardData.setData('text/plain',plain(runs,bibliography(this.get()).numbers));
      e.clipboardData.setData(tokenType,JSON.stringify({project:this.get().id,runs}));
      if(type==='cut'){range.deleteContents();this.update(el);}
    });
    this.root.addEventListener('drop',e=>{if(e.target.closest('.edit'))e.preventDefault();});
  }
  activate(id) {
    if(this.active!==id)this.range=null;
    this.active=id;
    $$('.para',this.root).forEach(b=>b.classList.toggle('active',b.dataset.id===id));
  }
  remember() {
    const sel=getSelection();if(!sel?.rangeCount)return;
    const range=sel.getRangeAt(0), el=this.editable();
    if(el && el.contains(range.commonAncestorContainer)) {this.range=range.cloneRange();return range;}
  }
  editable(){return this.active ? this.root.querySelector('[data-id="'+CSS.escape(this.active)+'"] .edit'):null;}
  model(){return this.get().paragraphs.find(p=>p.id===this.active);}
  update(el) {
    const id=el.closest('.para').dataset.id, para=this.get().paragraphs.find(s=>s.id===id);
    if(!para)return;
    para.runs=readRuns(el);para.verified=false;
    if(!para.runs.length && !el.textContent && el.innerHTML==='<br>')el.replaceChildren();
    this.remember();this.change();
  }
  render(reset=false) {
    const p=this.get(), {numbers}=bibliography(p);
    ensureSection(p);const visible=p.paragraphs.filter(x=>x.sectionId===p.activeSection);
    if(reset || !visible.some(x=>x.id===this.active))this.active=visible[0].id;
    this.range=null;
    this.root.innerHTML=visible.map((x,i)=>'<div class="para'+(x.id===this.active?' active':'')+'" data-id="'+esc(x.id)+'"><div class="para-top"><span>문단 '+(i+1)+'</span><div class="para-actions"><select data-relocate class="kind-select" aria-label="문단을 다른 절로 이동"><option value="'+esc(x.sectionId)+'">절 이동</option>'+p.sections.filter(s=>s.id!==x.sectionId).map(s=>'<option value="'+esc(s.id)+'">'+esc(s.title)+'</option>').join('')+'</select>'+(visible.length>1?'<button data-move="-1" aria-label="문단 위로" '+(i===0?'disabled':'')+'>'+icon('up')+'</button><button data-move="1" aria-label="문단 아래로" '+(i===visible.length-1?'disabled':'')+'>'+icon('down')+'</button><button data-delete aria-label="문단 삭제">'+icon('trash')+'</button>':'')+'</div></div><div class="edit" role="textbox" aria-label="문단 '+(i+1)+' 본문" aria-multiline="true" contenteditable="true" spellcheck="false" data-placeholder="여기에 원고를 작성하세요.">'+runsHTML(x.runs,numbers)+'</div></div>').join('');
  }
  place(end=true) {
    const el=this.editable(), r=document.createRange();el.focus();r.selectNodeContents(el);r.collapse(!end);
    const sel=getSelection();sel.removeAllRanges();sel.addRange(r);this.range=r.cloneRange();
  }
  insertRuns(runs) {
    const el=this.editable();if(!el)return;
    let r=this.range;if(!r || !el.contains(r.commonAncestorContainer)){this.place();r=this.range;}
    el.focus();r.deleteContents();
    const temp=document.createElement('template');temp.innerHTML=runsHTML(runs,bibliography(this.get()).numbers);
    const last=temp.content.lastChild;if(!last)return;
    r.insertNode(temp.content);r.setStartAfter(last);r.collapse(true);
    const sel=getSelection();sel.removeAllRanges();sel.addRange(r);this.range=r.cloneRange();
    this.update(el);
  }
  split(el) {
    const r=this.remember();if(!r)return;r.deleteContents();
    const right=document.createRange();right.selectNodeContents(el);right.setStart(r.endContainer,r.endOffset);
    const next={...paragraph(),sectionId:this.get().activeSection,verified:false};this.model().verified=false;next.runs=readRuns(right.extractContents());this.model().runs=readRuns(el);
    const paras=this.get().paragraphs;paras.splice(paras.indexOf(this.model())+1,0,next);
    this.active=next.id;this.render();this.place(false);this.change();
  }
  add() {
    const paras=this.get().paragraphs, next={...paragraph(),sectionId:this.get().activeSection,verified:false};paras.splice(paras.indexOf(this.model())+1,0,next);
    this.active=next.id;this.render();this.place(false);this.change();
  }
  move(by){
    const arr=this.get().paragraphs, i=arr.indexOf(this.model());
    if(i+by<0 || i+by>=arr.length || arr[i+by].sectionId!==arr[i].sectionId)return;
    [arr[i],arr[i+by]]=[arr[i+by],arr[i]];this.render();this.change();
  }
  remove(){
    const arr=this.get().paragraphs, i=arr.indexOf(this.model());if(arr.length===1)return;
    if(arr[i].runs.length && !window.confirm('이 문단을 삭제할까요? 문단에 있던 인용도 함께 제거됩니다.'))return;
    arr.splice(i,1);this.active=arr[Math.min(i,arr.length-1)].id;this.render();this.change();
  }
  renumber(numbers){
    $$('.cite',this.root).forEach(x=>{const n=String(numbers.get(x.dataset.cite)||'');if(x.textContent!==n)x.textContent=n;});
  }
}
