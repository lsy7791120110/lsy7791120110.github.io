import {uid} from './model.js?v=10';

const svgType='image/svg+xml', pngType='image/png';
const signature=[137,80,78,71,13,10,26,10];
const svgNS='http://www.w3.org/2000/svg';
export const figureKey=id=>'@figure/'+id;
export const figurePath=f=>'figures/'+f.id+(f.type===pngType?'.png':'.svg');
export async function hashBytes(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}

function maxWidth(f) {
  return Math.min(150, Math.floor(210*f.width/f.height*100)/100);
}
export function validFigure(f) {
  return !!f && typeof f.id==='string' && /^[\w-]{1,100}$/.test(f.id) &&
    [pngType,svgType].includes(f.type) && typeof f.filename==='string' && f.filename.length>0 &&
    [f.width,f.height].every(n=>Number.isFinite(n) && n>0) && Number.isFinite(f.widthMm) &&
    f.widthMm>=1 && f.widthMm<=maxWidth(f) && typeof f.hash==='string' && /^[a-f0-9]{64}$/.test(f.hash);
}
export const maxFigureWidth=maxWidth;

function cssLength(value) {
  const m=/^\s*([\d.]+(?:e[+-]?\d+)?)\s*(px|mm|cm|in|pt|pc|q)?\s*$/i.exec(value || '');
  const units={px:1,mm:96/25.4,cm:96/2.54,in:96,pt:96/72,pc:16,q:96/101.6};
  return m ? Number(m[1])*(units[(m[2] || 'px').toLowerCase()]) : 0;
}

function parseSvg(text) {
  const unsupported=()=>{throw Error('외부 링크·스크립트가 없는 독립 SVG 또는 PNG로 저장한 뒤 연결하세요.');};
  if(/<!ENTITY|<!DOCTYPE[^>]*\[|<\?xml-stylesheet/i.test(text))unsupported();
  const doc=new DOMParser().parseFromString(text,'image/svg+xml'), root=doc.documentElement;
  if (root.localName!=='svg' || root.namespaceURI!==svgNS || doc.getElementsByTagName('parsererror').length)
    throw Error('올바른 SVG 또는 PNG 파일을 선택하세요.');
  // Metadata sometimes contains publication URLs that are unrelated to rendering.
  root.querySelectorAll('metadata').forEach(n=>n.remove());
  const allowedRef=value=>value.startsWith('#') || /^data:(?:image\/(?:png|jpe?g|webp)|font\/[\w+-]+|application\/(?:font-woff|vnd.ms-fontobject));base64,[\da-z+/=\s]+$/i.test(value);
  function checkStyle(css) {
    if(/@import\b|image-set\s*\(|\\|\/\*/i.test(css)) {
      const bare=css.replace(/\/\*[\s\S]*?\*\//g,'');
      if(/@import\b|image-set\s*\(|\\/i.test(bare))unsupported();
    }
    for (const m of css.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)) if (!allowedRef(m[2]))unsupported();
  }
  for (const el of [root,...root.querySelectorAll('*')]) {
    if (el.namespaceURI!==svgNS || /^(?:script|foreignObject|animate.*|set|discard|handler)$/i.test(el.localName))unsupported();
    if (el.localName==='style')checkStyle(el.textContent);
    for (const a of el.attributes) {
      if (/^on/i.test(a.localName) || a.name==='xml:base')unsupported();
      if (['href','src'].includes(a.localName) && !allowedRef(a.value.trim()))unsupported();
      if (a.name==='style' || /url\s*\(/i.test(a.value))checkStyle(a.value);
    }
  }
  const view=(root.getAttribute('viewBox')||'').trim().split(/[\s,]+/).map(Number);
  const hasView=view.length===4 && view.every(Number.isFinite) && view[2]>0 && view[3]>0;
  let width=cssLength(root.getAttribute('width')),height=cssLength(root.getAttribute('height'));
  if(hasView) {
    if(!width && !height){width=view[2];height=view[3];}
    else if(!width)width=height*view[2]/view[3];
    else if(!height)height=width*view[3]/view[2];
  }
  if(![width,height].every(v=>Number.isFinite(v)&&v>0))throw Error('SVG의 너비·높이 또는 viewBox를 확인하세요.');
  // Give percentage-sized and viewBox-only illustrations an explicit viewport.
  root.setAttribute('width',String(width));root.setAttribute('height',String(height));
  return {width,height,root};
}

async function withImage(blob,action) {
  const image=new Image(), url=URL.createObjectURL(blob);
  try {
    image.src=url;await image.decode();
    return await action(image);
  } finally {URL.revokeObjectURL(url);}
}

export async function readFigure(file,preferredWidth=120) {
  const bytes=new Uint8Array(await file.arrayBuffer());
  let type,width,height;
  if (signature.every((b,i)=>bytes[i]===b)) {
    const view=new DataView(bytes.buffer);
    if(bytes.length<33 || view.getUint32(8)!==13 || view.getUint32(12)!==0x49484452)throw Error('PNG 파일을 읽을 수 없습니다.');
    width=view.getUint32(16);height=view.getUint32(20);type=pngType;
    await withImage(new Blob([bytes],{type}),im=>{if(im.naturalWidth!==width || im.naturalHeight!==height)throw Error('PNG 크기를 확인하세요.');});
  } else {
    const data=parseSvg(new TextDecoder().decode(bytes));({width,height}=data);type=svgType;
  }
  const widthMm=Math.min(maxWidth({width,height}),preferredWidth);
  if(widthMm<1)throw Error('그림이 너무 깁니다. 한 쪽에 들어가게 여러 그림으로 나누세요.');
  const figure={id:uid(),filename:file.name || (type===pngType?'figure.png':'figure.svg'),type,width,height,widthMm,hash:await hashBytes(bytes)};
  return {figure,blob:new Blob([bytes],{type})};
}

export function figureIssues(project,assets) {
  const issues=[];
  project.paragraphs.forEach((para,paragraphIndex)=>{
    if(para.role!=='figure')return;
    const f=para.figure,asset=f && assets?.get(figureKey(f.id));
    let reason='';
    if(!f)reason='그림 캡션에 SVG 또는 PNG를 연결하세요.';
    else if(!validFigure(f))reason='그림 크기와 원본 정보를 확인하세요.';
    else if(!asset?.blob?.size || asset.projectId!==project.id)reason='연결된 원본 그림 파일을 찾을 수 없습니다.';
    if(reason)issues.push({paragraphId:para.id,paragraphIndex,reason});
  });
  return issues;
}

// Render static SVG locally into a 300 dpi copy sized for the requested physical width.
async function rasterizeSVG(bytes,figure) {
  const {root}=parseSvg(new TextDecoder().decode(bytes));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(figure.widthMm/25.4*300));
  canvas.height=Math.max(1,Math.round(figure.widthMm*figure.height/figure.width/25.4*300));
  if(!root.hasAttribute('viewBox'))root.setAttribute('viewBox','0 0 '+figure.width+' '+figure.height);
  root.setAttribute('width',String(canvas.width));root.setAttribute('height',String(canvas.height));
  const svg=new Blob([new XMLSerializer().serializeToString(root)],{type:svgType});
  return withImage(svg,async im=>{
    const ctx=canvas.getContext('2d');
    if(!ctx)throw Error('브라우저에서 그림을 PNG로 변환할 수 없습니다.');
    ctx.drawImage(im,0,0,canvas.width,canvas.height);
    const png=await new Promise(resolve=>canvas.toBlob(resolve,pngType));
    if(!png)throw Error('그림을 PNG로 변환할 수 없습니다.');
    return new Uint8Array(await png.arrayBuffer());
  });
}
export async function prepareFigures(project,assets) {
  const issues=figureIssues(project,assets);
  if(issues.length)throw Error('문단 '+(issues[0].paragraphIndex+1)+' · '+issues[0].reason);
  const result=new Map();
  for(const para of project.paragraphs) {
    if(para.role!=='figure')continue;
    const f=para.figure,source=new Uint8Array(await assets.get(figureKey(f.id)).blob.arrayBuffer());
    if(await hashBytes(source)!==f.hash)throw Error(f.filename+' · 원본 그림이 일치하지 않습니다. 다시 연결하세요.');
    const bytes=f.type===svgType ? await rasterizeSVG(source,f) : source;
    result.set(para.id,{bytes,filename:f.filename,type:f.type,widthMm:f.widthMm,heightMm:f.widthMm*f.height/f.width});
  }
  return result;
}

export function pruneFigureAssets(project,assets) {
  const keep=new Set(project.paragraphs.flatMap(p=>p.figure ? [figureKey(p.figure.id)] : []));
  for(const key of assets.keys())if(key.startsWith('@figure/') && !keep.has(key))assets.delete(key);
}
