const types={article:'JOUR',report:'RPRT',guideline:'RPRT',thesis:'THES',law:'STAT',dataset:'DATA'};
const reverse={JOUR:'article',JFULL:'article',EJOUR:'article',RPRT:'report',THES:'thesis',STAT:'law',DATA:'dataset',ELEC:'report',WEB:'report',PAT:'report',BOOK:'report'};
export const isRIS=text=>/^\s*TY {2}-/m.test(text);
const oneLine=v=>String(v??'').replace(/\s+/g,' ').trim();
export function readRIS(text){
  const rows=[];let data,active='',raw=[];
  function finish(incomplete=false){
    if(!data)return;
    const first=(...keys)=>keys.map(k=>data[k]?.[0]).find(Boolean)||'';
    const all=(...keys)=>keys.flatMap(k=>data[k]||[]).filter(Boolean);
    const start=first('SP'),end=first('EP');
    const notes=all('N1');const nativeKind=notes.find(n=>n.startsWith('Paper Studio kind: '))?.slice(19);
    const kind=Object.hasOwn(types,nativeKind)?nativeKind:reverse[first('TY')]||'article';
    rows.push({raw:raw.join('\n'),kind,meta:{
      title:first('TI','T1','CT'),authors:(all('AU').length?all('AU'):all('A1')).join('; '),
      journal:first('JO','JF','T2'),shortJournal:first('JA','J2'),year:first('PY','Y1','DA').match(/\b\d{4}\b/)?.[0]||'',
      doi:first('DO'),volume:first('VL'),issue:first('IS'),pages:start&&end?start+'–'+end:start||end,
      articleNumber:notes.find(n=>n.startsWith('Article number: '))?.slice(16)||''
    },details:{url:first('UR','L1'),agency:first('PB'),keywords:all('KW').join(', '),version:notes.find(n=>n.startsWith('Version: '))?.slice(9)||''},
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
    const [s,e]=String(m.pages||'').split(/\s*[-–—]\s*/);add('SP',e?s:m.pages);add('EP',e);
    add('DO',m.doi);add('UR',d.url);add('PB',d.agency);
    if(m.articleNumber)add('N1','Article number: '+m.articleNumber);
    if(d.version)add('N1','Version: '+d.version);
    if(p.kind)add('N1','Paper Studio kind: '+p.kind);
    for(const k of String(p.reading?.keywords||d.keywords||'').split(/[,;\n]/))add('KW',k);
    return [...lines,'ER  - '].join('\r\n');
  }).join('\r\n\r\n')+(papers.length?'\r\n':'');
}
