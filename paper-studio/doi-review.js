import {modal,closeModal,$,esc,toast} from './ui.js?v=10';

export function chooseDoiRecord(project,group,onSave){
  const options=group.members.map(paper=>{
    const checked=paper.id===group.chosenId?' checked':'';
    const status=(paper.userConfirmed ?? paper.confirmed)?'서지정보 확인됨':'서지정보 확인 필요';
    const m=paper.meta, d=paper.details || {};
    const publication=[m.journal || d.university || d.agency,m.year,m.volume,m.issue,m.pages || m.articleNumber].filter(Boolean).join(' · ');
    return '<label class="check-label"><input type="radio" name="doiRecord" value="'+esc(paper.id)+'" required'+checked+'><span>'+
      '<strong>'+esc(m.title || '문헌 제목 미입력')+'</strong><br>'+esc(m.authors || d.agency || '저자 미입력')+'<br><small>'+esc([publication,status,paper.filename].filter(Boolean).join(' · '))+'</small></span></label>';
  }).join('');
  const box=modal('대표 서지정보 선택','<p class="small raw-title">DOI '+esc(group.doi)+'</p>'+
    '<p>이 원고의 인용과 참고문헌에 사용할 항목을 고르세요. 각 자료의 원문과 메모는 기존 항목에서 열립니다.</p>'+
    '<form>'+options+'<div class="actions"><button class="primary" type="submit">선택한 서지정보 사용</button></div></form>');
  $('form',box).onsubmit=e=>{
    e.preventDefault();
    const selected=new FormData(e.currentTarget).get('doiRecord');
    if(!group.members.some(paper=>paper.id===selected))return;
    project.doiRepresentatives={...project.doiRepresentatives,[group.doi]:selected};
    closeModal();onSave();toast('이 원고에 사용할 대표 서지정보를 저장했습니다.');
  };
}
