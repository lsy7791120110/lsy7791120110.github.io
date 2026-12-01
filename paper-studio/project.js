import {uid,paragraph} from './model.js?v=10';
export const fieldNames={regulatory:'규제과학',ai:'AI 신약개발',general:'일반·미정'};
export const stages={evidence:'자료',draft:'집필',review:'내보내기'};
export const prompts=[
 ['Introduction','무엇이 알려져 있고, 어떤 질문이 남았나?'],
 ['Methods','어떤 자료를 어떤 방법으로 분석했나?'],
 ['Results','내가 관찰한 결과는 무엇이고, 어떤 표가 보여주나?'],
 ['Discussion','선행연구와 무엇이 같고 다르며, 어디까지 해석할 수 있나?']
];
export function prepareProject(p){
  if(!Object.hasOwn(fieldNames,p.field))p.field='general';
  if(!Object.hasOwn(stages,p.stage))p.stage='evidence';
  p.question??='';p.target??={name:'',url:'',verified:false};p.checks??={};
  if(!p.sections?.length)p.sections=prompts.map(([title,prompt])=>({id:uid(),title,prompt}));
  if(!p.sections.some(s=>s.id===p.activeSection))p.activeSection=p.sections[0].id;
  for(const para of p.paragraphs){
    if(!p.sections.some(s=>s.id===para.sectionId))para.sectionId=p.sections[0].id;
    para.verified??=false;
    for(const r of para.runs)if(r?.cite && !r.paperId)r.paperId=p.notes.find(n=>n.id===r.cite)?.paperId;
  }
  for(const paper of p.papers){paper.kind??='article';paper.details??={};paper.hasPDF??=true;}
  for(const n of p.notes){n.claim??='';n.nature??='미분류';n.question??='';}
  ensureSection(p);orderParagraphs(p);return p;
}
export function ensureSection(p){
  if(!p.paragraphs.some(x=>x.sectionId===p.activeSection))p.paragraphs.push({...paragraph(),sectionId:p.activeSection,verified:false});
}
export function orderParagraphs(p){
  const rank=new Map(p.sections.map((s,i)=>[s.id,i]));
  p.paragraphs.sort((a,b)=>rank.get(a.sectionId)-rank.get(b.sectionId));
}
export const webURL=value=>{try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:'';}catch{return '';}};

export function thesisSections(template){
  const outline=template==='blank'?[['본문','이 장에서 전달할 내용은 무엇인가요?']]:template==='article'?prompts:[
    ['서론','어떤 질문에 답하고, 왜 이 질문이 중요한가요?'],
    ['선행연구','기존 연구에서 확인된 점과 아직 남은 질문은 무엇인가요?'],
    ['연구 방법','어떤 자료와 방법으로 질문에 답했나요?'],
    ['결과','자료에서 무엇을 확인했나요?'],
    ['논의 및 결론','어디까지 해석할 수 있고, 어떤 한계가 있나요?']
  ];
  return outline.map(([title,prompt])=>({id:uid(),title,prompt}));
}
