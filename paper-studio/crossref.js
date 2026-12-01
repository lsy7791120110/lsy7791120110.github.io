import {normalizeDOI,validDOI,doiKey} from './model.js?v=10';

function stripMarkup(value) {
  const text=String(value??'');
  return text.replace(/<\/?(?:[\w-]+:)?(?:i|b|em|strong|sup|sub|title|p|italic|bold|scp)(?:\s[^>]*)?>/gi,'')
    .replace(/&(?:amp|lt|gt|quot|apos);/g,c=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[c])).trim();
}
export async function lookupDOI(value, signal) {
  const doi=normalizeDOI(value);
  if(!validDOI(doi))throw Error('DOI 형식을 확인하세요.');
  const timeout=AbortSignal.timeout(15000);
  const res=await fetch('https://api.crossref.org/works/'+encodeURIComponent(doi),{
    credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
    signal:signal?AbortSignal.any([signal,timeout]):timeout
  });
  if(!res.ok)throw Error('Crossref에서 서지정보를 확인할 수 없습니다.');
  const {message:m}=await res.json();
  if(!m || doiKey(m.DOI)!==doiKey(doi))throw Error('입력한 DOI와 다른 응답입니다.');
  const date=m.published||m['published-print']||m['published-online']||m.issued;
  return {
    title:stripMarkup(m.title?.[0]),authors:(m.author||[]).map(a=>[a.family,a.given].filter(Boolean).join(', ')||a.name||'').filter(Boolean).join('; '),
    journal:stripMarkup(m['container-title']?.[0]),year:String(date?.['date-parts']?.[0]?.[0]??''),
    volume:String(m.volume||''),issue:String(m.issue||''),pages:String(m.page||''),articleNumber:String(m['article-number']||''),doi:m.DOI
  };
}
