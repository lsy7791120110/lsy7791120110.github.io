'use strict';
const profile=window.PUBLIC_PROFILE;
const en=document.documentElement.lang==='en';
const t=(ko,english)=>en?english:ko;
const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const scienceHTML=value=>escapeHTML(value)
 .replace(/\b(h?)A(2A|2B|1|3)(AR)?\b/g,(_,human,suffix,receptor)=>`${human}A<sub>${suffix}</sub>${receptor||''}`)
 .replace(/\b(Cs2CO3|K2CO3)\b/g,formula=>formula.replace(/(\d+)/g,'<sub>$1</sub>'))
 .replace(/\b(1|13|19)(H|C|F)\b/g,'<sup>$1</sup>$2')
 .replace(/\bIC50\b/g,'IC<sub>50</sub>').replace(/\bCH2\b/g,'CH<sub>2</sub>');
const $=selector=>document.querySelector(selector);
const fillLines=(selector,lines)=>{$(selector).innerHTML=lines.map(line=>`<p>${escapeHTML(line)}</p>`).join('');};
const visuals={
 nucleoside:`<div class="project-visual"><div class="visual-top"><span>COUPLING CONDITIONS</span><span>01</span></div><div class="yield-chart">${[[10,'one','NaH'],[25,'two','Cs₂CO₃'],[35,'three','K₂CO₃']].map(([n,c,label])=>`<div class="bar-wrap"><span class="bar-number">${n}<small>%</small></span><div class="bar ${c}"></div><span class="bar-label">${label}</span></div>`).join('')}</div><p class="chart-note">${t('18-crown-6 첨가 조건에서의 염기 비교','BASE COMPARISON WITH 18-CROWN-6')}</p></div>`,
 a2a:`<div class="project-visual sar-visual binding-visual"><div class="visual-top"><span>hA<sub>2A</sub>AR · 10 μM</span><span>02</span></div><div class="binding-chart">${profile.research.find(p=>p.id==='a2a').binding.rows.map(r=>`<div class="binding-bar-row"><span class="binding-label">${r.compound} <small>${escapeHTML(r.substituent)}</small></span><span class="binding-track"><span style="width:${r.inhibition}%"></span></span><strong>${r.inhibition}%</strong></div>`).join('')}</div><p class="binding-chart-note">${t('선택한 6종의 결합 억제율 · 외부 binding assay','Binding inhibition for six selected analogues · external assay')}</p></div>`,
 heterocycle:`<div class="project-visual library-visual"><div class="visual-top"><span>SMALL-MOLECULE LIBRARY</span><span>03</span></div><div class="compound-list"><div class="compound-row"><span>01</span><span>1,3,4-Thiadiazole</span><span>SYNTHESIS</span></div><div class="compound-row"><span>02</span><span>1,2,4-Oxadiazole</span><span>ANALYSIS</span></div><div class="compound-row"><span>03</span><span>NMR / LC-MS</span><span>REVIEW</span></div></div><p class="library-caption">SYNTHESIS / PURIFICATION / CHARACTERIZATION / DOCUMENTATION</p></div>`,
 ai:`<div class="project-visual ai-visual"><div class="visual-top"><span>${t('수업 준비 · 성적 관리','MATERIALS & SCORE MANAGEMENT')}</span><span>04</span></div><div class="ai-tool-list">${[
[t('문항 DB','Question database'),t('유형별 문항 분류 · 학생별 연습자료 구성','Organize questions by topic and prepare practice sets')],
[t('PDF → HWPX','PDF → HWPX'),t('시험지 PDF를 편집 가능한 한글 문서로 변환','Convert PDF exam papers into editable Hangul documents')],
[t('성적표 도구','Score-report tool'),t('점수·정답률 집계 · 학생별 성적표 출력','Calculate scores and percentages correct; generate student reports')],
[t('교재 제작','Teaching materials'),t('AI로 그림 제작 · 개념과 풀이의 오류 검토','Create illustrations with AI and check explanations')]
].map(([title,body],i)=>`<div class="ai-tool"><span class="ai-tool-number">0${i+1}</span><div><strong>${title}</strong><p>${body}</p></div></div>`).join('')}</div></div>`
};
$('#project-grid').innerHTML=profile.research.map(project=>`<button class="project" data-category="${project.type}" data-open="${project.id}" aria-label="${escapeHTML(project.subtitle)} / ${t('자세히 보기','read project notes')}"><div class="project-content"><div class="project-meta"><span>${escapeHTML(project.tag)}</span><span>${escapeHTML(project.period)}</span></div><h3>${scienceHTML(project.title)}</h3><p class="project-subtitle">${scienceHTML(project.subtitle)}</p><p class="project-description">${scienceHTML(project.description)}</p><div class="project-bottom"><span>${escapeHTML(project.metric)} / ${scienceHTML(project.metricLabel)}</span><span class="round-arrow" aria-hidden="true">↗</span></div></div><div class="project-graphic">${visuals[project.id]}</div></button>`).join('');
$('#education-list').innerHTML=[profile.master,profile.bachelor].map((item,index)=>`<article class="timeline-item"><span class="timeline-date">${escapeHTML(item.period)}</span><h3>${escapeHTML(item.school)}</h3><p class="education-description">${[item.degree,item.department,item.field].filter(Boolean).map(part=>`<span class="education-part">${escapeHTML(part)}</span>`).join(' · ')}</p>${index===1?`<div class="honor-note education-honors">${profile.honors.map(honor=>`<p>${escapeHTML(honor)}</p>`).join('')}</div>`:''}</article>`).join('');
const teachingAssistant=profile.teachingAssistant;
if($('#ta-list')&&teachingAssistant){
 const a=teachingAssistant;
 $('#ta-list').innerHTML=`<article class="timeline-item"><h3>${escapeHTML(a.organization)}</h3><p>${escapeHTML(a.role)}</p><small>${escapeHTML(a.description)}</small></article>`;
}

$('#job-list').innerHTML=profile.jobs.map(item=>`<article class="timeline-item"><span class="timeline-date">${escapeHTML(item.period)}</span><h3>${escapeHTML(item.organization)}</h3><p>${escapeHTML(item.role)}</p><small>${escapeHTML(item.description)}</small></article>`).join('');

$('#volunteer-total').textContent=profile.volunteer.total;
$('#mentoring-total').textContent=profile.mentoring.total;
fillLines('#volunteer-list',profile.volunteer.items);fillLines('#mentoring-list',profile.mentoring.items);
fillLines('#poster-info',[profile.poster.title,`${profile.poster.date} / ${profile.poster.role}`,profile.poster.topic]);fillLines('#other-activities',profile.otherActivities);
function bindingTable(project){if(!project.binding)return '';return `<section class="binding-results"><h3>${t('hA2AAR 결합 평가 결과','hA2AAR binding results').replace('hA2AAR','hA<sub>2A</sub>AR')}</h3><p>${t('10 μM에서 측정한 결합 억제율(%)입니다.','Binding inhibition (%) measured at 10 μM.')}</p><div class="binding-table-wrap"><table><caption>${t('선택한 유도체 6종의 외부 binding assay 결과','External binding assay results for six selected analogues')}</caption><thead><tr><th scope="col">${t('화합물','Compound')}</th><th scope="col">${t('C2 aryl 치환기','C2-aryl substituent')}</th><th scope="col">${t('억제율','Inhibition')}</th></tr></thead><tbody>${project.binding.rows.map(r=>`<tr><th scope="row">${escapeHTML(r.compound)}</th><td>${escapeHTML(r.substituent)}</td><td>${r.inhibition}%</td></tr>`).join('')}</tbody></table></div><p class="binding-note">${t('단일 농도 결과이며 K<sub>i</sub>·IC<sub>50</sub> 또는 효능(efficacy) 값이 아닙니다. 출처: 연구 포트폴리오, A2AAR C2-SAR; 원자료 Table 1.','These are single-concentration results, not K<sub>i</sub>, IC<sub>50</sub> or efficacy values. Source: research portfolio, A2AAR C2-SAR; original Table 1.')}</p></section>`;}
function detailHTML(id){const project=profile.research.find(x=>x.id===id);return `<span class="dialog-eyebrow">${escapeHTML(project.tag)} / ${escapeHTML(project.period)}</span><h2 id="dialog-title">${scienceHTML(project.title)}</h2><p class="dialog-intro">${scienceHTML(project.description)}</p><div class="dialog-stat"><strong>${escapeHTML(project.metric)}</strong><span>${scienceHTML(project.metricLabel)}</span></div>${bindingTable(project)}${project.sections.map(section=>`<section class="detail-section"><h3>${scienceHTML(section.title)}</h3>${section.body?`<p>${scienceHTML(section.body)}</p>`:`<ul>${section.items.map(item=>`<li>${scienceHTML(item)}</li>`).join('')}</ul>`}</section>`).join('')}<p class="detail-note">${scienceHTML(project.scope)}</p>`;}
const dialog=$('#project-dialog');let lastTrigger=null;
document.querySelectorAll('[data-open]').forEach(button=>button.addEventListener('click',()=>{lastTrigger=button;$('#dialog-body').innerHTML=detailHTML(button.dataset.open);dialog.showModal();dialog.scrollTop=0;document.body.style.overflow='hidden';}));
$('#close-dialog').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();});
dialog.addEventListener('close',()=>{document.body.style.overflow='';lastTrigger?.focus({preventScroll:true});});
document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{const filter=button.dataset.filter;document.querySelectorAll('[data-filter]').forEach(item=>{item.classList.toggle('active',item===button);item.setAttribute('aria-pressed',String(item===button));});let count=0;document.querySelectorAll('[data-category]').forEach(item=>{item.hidden=filter!=='all'&&item.dataset.category!==filter;if(!item.hidden)count++;});$('#filter-status').textContent=t(`프로젝트 ${count}개가 표시됩니다.`,`${count} ${count===1?'project':'projects'} shown.`);}));
const shareButton=$('#share-site');shareButton.addEventListener('click',async()=>{const url=new URL(en?'/en/':'/',window.location.origin).href;try{await navigator.clipboard.writeText(url);shareButton.textContent=t('복사 완료','Copied');$('#share-feedback').textContent=t('공유 링크를 복사했습니다.','Portfolio link copied.');}catch{window.prompt(t('이 주소를 복사해 주세요.','Copy this link:'),url);}});
document.querySelectorAll('.language-switch a').forEach(link=>{link.href+=window.location.hash;});


const softwareProficiency=document.querySelector('#software-proficiency');
if(softwareProficiency&&profile.software) softwareProficiency.textContent=profile.software.map(s=>`${s.name} (${s.level})`).join(' · ');
