import {webURL} from './project.js?v=10';
const types={article:'JOUR',report:'RPRT',guideline:'RPRT',thesis:'THES',law:'STAT',dataset:'DATA'};
const reverse={JOUR:'article',JFULL:'article',EJOUR:'article',RPRT:'report',THES:'thesis',STAT:'law',DATA:'dataset',ELEC:'report',WEB:'report',PAT:'report',BOOK:'report'};
function recordKind(type,workType){
  if(['RPRT','STAND','GOVDOC','GEN','ELEC','WEB'].includes(type) && /\b(?:guidance|guidelines?)\b|가이드라인|지침/i.test(workType))return 'guideline';
  return reverse[type] || 'article';
}
export const isRIS=text=>/^\s*TY {2}-/m.test(text);
const oneLine=v=>String(v??'').replace(/\s+/g,' ').trim();
export function readRIS(text){
  const rows=[];let data,active='',raw=[];
  function finish(incomplete=false){
    if(!data)return;
    const first=(...keys)=>keys.map(k=>data[k]?.[0]).find(Boolean)||'';
    const all=(...keys)=>keys.flatMap(k=>data[k]||[]).filter(Boolean);
    const start=first('SP'),end=first('EP');
    const notes=all('N1');
    const annotation=prefix=>notes.find(n=>n.startsWith(prefix))?.slice(prefix.length) || '';
    const nativeKind=annotation('Paper Studio kind: ');
    const kind=Object.hasOwn(types,nativeKind)?nativeKind:recordKind(first('TY'),first('M3'));
    rows.push({raw:raw.join('\n'),kind,meta:{
      title:first('TI','T1','CT'),authors:(all('AU').length?all('AU'):all('A1')).join('; '),
      journal:first('JO','JF','T2'),shortJournal:first('JA','J2'),year:first('PY','Y1','DA').match(/\b\d{4}\b/)?.[0]||'',
      doi:first('DO'),volume:first('VL'),issue:first('IS'),pages:start&&end?start+'–'+end:start||end,
      articleNumber:first('C7')||annotation('Article number: ')
    },details:{url:all('UR','L1').map(webURL).find(Boolean)||'',agency:first('PB'),keywords:all('KW').join(', '),
      version:annotation('Version: ')||first('ET'),degree:kind==='thesis'?first('M3'):'',accessed:first('Y2'),
      country:annotation('Jurisdiction: '),issued:annotation('Issued: ')||first('DA'),effective:annotation('Effective: '),clause:annotation('Clause: ')},
    error:incomplete?'RIS 레코드에 종료 표시가 없습니다. 원본과 대조하세요.':''});
    data=null;raw=[];active='';
  }
  for(const line of String(text).replace(/^\uFEFF/,'').split(/\r\n?|\n/)){
    const m=line.match(/^([A-Z0-9]{2}) {2}-\s*(.*)$/);
    if(m?.[1]==='TY'){finish(true);data={TY:[m[2].trim()]};raw=[line];active='TY';continue;}
    if(!data)continue;
    raw.push(line);
    if(m?.[1]==='ER'){finish();continue;}
    if(m){active=m[1];(data[active]??=[]).push(m[2].trim());}
    else if(line.trim()&&active){const a=data[active];a[a.length-1]+=' '+line.trim();}
  }
  finish(true);return rows;
}
export function writeRIS(papers){
  return papers.map(p=>{
    const m=p.meta||{},d=p.details||{},lines=[];
    const add=(k,v)=>{if(oneLine(v))lines.push(k+'  - '+oneLine(v));};
    add('TY',types[p.kind]||'GEN');add('TI',m.title);
    for(const a of String(m.authors||'').split(/\s*;\s*|\n/))add('AU',a);
    add('JO',m.journal);add('JA',m.shortJournal);add('PY',m.year);
    add('VL',m.volume);add('IS',m.issue);
    const range=String(m.pages||'').match(/^([A-Za-z]*\d+)\s*[-–—]\s*([A-Za-z]*\d+)$/);
    add('SP',range?range[1]:m.pages);if(range)add('EP',range[2]);
    add('DO',m.doi);add('UR',webURL(d.url));add('PB',p.kind==='thesis'?(d.university||d.agency):d.agency);add('Y2',d.accessed);
    if(p.kind==='thesis')add('M3',d.degree);
    if(p.kind==='guideline')add('M3','Guideline');
    if(/^\d{4}(?:[-/]\d{2}){0,2}$/.test(d.issued || ''))add('DA',d.issued.replaceAll('-','/'));
    for(const [key,prefix] of [['country','Jurisdiction'],['issued','Issued'],['effective','Effective'],['clause','Clause']]){
      if(d[key])add('N1',prefix+': '+d[key]);
    }
    add('C7',m.articleNumber);
    if(d.version)add('N1','Version: '+d.version);
    if(p.kind)add('N1','Paper Studio kind: '+p.kind);
    for(const k of String(p.reading?.keywords??d.keywords??'').split(/[,;\n]/))add('KW',k);
    return [...lines,'ER  - '].join('\r\n');
  }).join('\r\n\r\n')+(papers.length?'\r\n':'');
}
