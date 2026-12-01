import {uid} from './model.js?v=10';
import {ensureSection,orderParagraphs} from './project.js?v=10';
import {modal,closeModal,esc,$,$$,icon} from './ui.js?v=10';
export function editOutline(p,done){
  const draft=structuredClone(p.sections);
  const box=modal('목차 편집','<p class="small">절의 이름과 질문, 순서를 바꿀 수 있습니다. 초록은 본문을 쓴 뒤 추가해도 됩니다.</p><div id="outlineRows"></div><div class="actions"><button id="addSection" class="outline">절 추가</button><button id="saveOutline" class="primary">목차 저장</button></div>');
  const root=$('#outlineRows',box);
  function draw(){
    root.innerHTML=draft.map((s,i)=>'<div class="section-row" data-section="'+esc(s.id)+'"><div class="row"><input maxlength="150" aria-label="절 이름" value="'+esc(s.title)+'"><button class="minimal" data-step="-1" aria-label="절 위로" '+(i===0?'disabled':'')+'>'+icon('up')+'</button><button class="minimal" data-step="1" aria-label="절 아래로" '+(i===draft.length-1?'disabled':'')+'>'+icon('down')+'</button><button class="minimal" data-remove aria-label="빈 절 삭제" '+(draft.length===1||p.paragraphs.some(x=>x.sectionId===s.id&&(x.runs.length||x.figure))?'disabled':'')+'>'+icon('trash')+'</button></div><input class="small" aria-label="절 질문" value="'+esc(s.prompt)+'"></div>').join('');
    $$('.section-row',root).forEach((row,i)=>{
      const fields=$$('input',row);fields[0].oninput=e=>draft[i].title=e.target.value;fields[1].oninput=e=>draft[i].prompt=e.target.value;
      $$('[data-step]',row).forEach(b=>b.onclick=()=>{const j=i+Number(b.dataset.step);[draft[i],draft[j]]=[draft[j],draft[i]];draw();});
      $('[data-remove]',row).onclick=()=>{draft.splice(i,1);draw();};
    });
  }
  draw();$('#addSection').onclick=()=>{draft.push({id:uid(),title:'새 절',prompt:''});draw();$$('input[aria-label="절 이름"]',root).at(-1).select();};
  $('#saveOutline').onclick=()=>{
    for(const [i,s] of draft.entries())if(!s.title.trim()){const el=$$('input[aria-label="절 이름"]',root)[i];el.setCustomValidity('절 이름을 입력하세요.');el.reportValidity();el.oninput=e=>{el.setCustomValidity('');s.title=e.target.value;};return;}
    p.sections=draft;p.paragraphs=p.paragraphs.filter(x=>draft.some(s=>s.id===x.sectionId));
    if(!draft.some(s=>s.id===p.activeSection))p.activeSection=draft[0].id;
    ensureSection(p);orderParagraphs(p);closeModal();done();
  };
}
