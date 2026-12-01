import {fields, normalizeDOI} from './model.js?v=10';

const accents = {'`':'\u0300',"'":'\u0301','^':'\u0302','~':'\u0303','=':'\u0304',u:'\u0306','.':'\u0307','"':'\u0308',r:'\u030a',H:'\u030b',v:'\u030c',d:'\u0323',c:'\u0327',k:'\u0328',b:'\u0331'};
const commands = {LaTeX:'LaTeX',TeX:'TeX',ae:'æ',AE:'Æ',oe:'œ',OE:'Œ',o:'ø',O:'Ø',aa:'å',AA:'Å',ss:'ß',l:'ł',L:'Ł',i:'ı',j:'ȷ',textbraceleft:'{',textbraceright:'}',textasciicircum:'^',textasciitilde:'~',textbackslash:'\\',textendash:'–',textemdash:'—',ldots:'…',quad:' ',qquad:' '};
const wrappers = new Set(['emph','textbf','textit','textsc','textnormal','textrm','textsf','texttt','mbox','mathrm','mathit','ensuremath','textsuperscript','textsubscript','url','protect','relax','noopsort']);
const months = 'January February March April May June July August September October November December'.split(' ');

function plainTex(input) {
  // Tokenize before removing case-protection braces so literal \\{, accent
  // arguments and BibTeX's {\\symbol{"...}} form survive independently.
  let at = 0;
  function token() {
    const ch = input[at++];
    if (ch !== '\\') return ch === '{' || ch === '}' ? '' : ch === '~' ? ' ' : ch;
    const start = at;
    while (at < input.length && /[a-z]/i.test(input[at])) at++;
    const cmd = at === start ? input[at++] || '' : input.slice(start, at);
    if (cmd === 'symbol') {
      const m = input.slice(at).match(/^\{"([\da-f]{1,6})\}/i);
      if (m && parseInt(m[1], 16) <= 0x10ffff) { at += m[0].length; return String.fromCodePoint(parseInt(m[1], 16)); }
    }
    if (Object.hasOwn(accents, cmd)) {
      while (at < input.length && /[\s{]/.test(input[at])) at++;
      if (at === input.length || input[at] === '}') return cmd;
      const base = token().replace('ı','i').replace('ȷ','j');
      return (base + accents[cmd]).normalize('NFC');
    }
    if (Object.hasOwn(commands, cmd)) return commands[cmd];
    if (wrappers.has(cmd)) return '';
    if (cmd === '\\' || cmd === ',' || cmd === ';' || cmd === ' ') return ' ';
    return /^[a-z]+$/i.test(cmd) ? '\\' + cmd : cmd;
  }
  const out = [];
  while (at < input.length) out.push(token());
  return out.join('').replace(/---/g,'—').replace(/--/g,'–').replace(/\s+/g,' ').trim();
}

function nameParts(value, separator) {
  let start = 0, depth = 0;
  const parts = [];
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '\\') { i++; continue; }
    if (value[i] === '{') depth++;
    else if (value[i] === '}') depth--;
    if (depth !== 0) continue;
    separator.lastIndex = i;
    const match = separator.exec(value);
    if (match) { parts.push(value.slice(start, i).trim()); i = separator.lastIndex - 1; start = i + 1; }
  }
  parts.push(value.slice(start).trim());
  return parts.filter(Boolean);
}
function authorList(raw) {
  return nameParts(raw, /\s+and\s+/iy).map(name => {
    if (/^\{.*\}$/s.test(name) && nameParts(name, /[\s~]+/y).length === 1) return plainTex(name);
    const comma = nameParts(name, /,/y).map(plainTex);
    if (comma.length > 1) {
      const family = comma.length > 2 ? [comma[0], ...comma.slice(1,-1)].join(' ') : comma[0];
      return family + ', ' + comma.at(-1);
    }
    const words = nameParts(name, /[\s~]+/y).map(plainTex).filter(Boolean);
    if (words.length < 2 || !words.some(w => /\p{Script=Latin}/u.test(w))) return plainTex(name);
    const von = words.slice(0,-1).findIndex(w => /^\p{Ll}/u.test(w));
    const familyIndex = von < 0 ? words.length - 1 : von;
    return [words.slice(familyIndex).join(' '), words.slice(0,familyIndex).join(' ')].filter(Boolean).join(', ');
  }).filter(Boolean).join('; ');
}

function sourceKind(entryType, type) {
  const tags = (entryType + ' ' + type).toLowerCase();
  if (/\b(thesis|phdthesis|masters?thesis|dissertation)\b|학위논문/.test(tags)) return 'thesis';
  if (/\b(law|legal|legislation|statute|regulation|jurisdiction)\b|법령|법률/.test(tags)) return 'law';
  if (/\b(guidelines?|guidance|standard|manual)\b|지침|가이드라인/.test(tags)) return 'guideline';
  if (/\b(data[ -]?set|data)\b|데이터셋/.test(tags)) return 'dataset';
  if (/^(article|inproceedings|conference|incollection|unpublished|proceedings)$/.test(entryType)) return 'article';
  return 'report';
}
function urlText(value) {
  let s = value.trim();
  const link = s.match(/\\(?:url|href)\s*\{([^{}]+)\}/);
  if (link) s = link[1];
  return s.replace(/\\([%&#_${}])/g,'$1').trim();
}
function candidate(raw, entry, error) {
  const f = entry.values;
  const get = (...names) => {
    for (const key of names) if (f[key]?.trim()) return plainTex(f[key]);
    return '';
  };
  const meta = Object.fromEntries(fields.map(key => [key,'']));
  const date = get('date','issued');
  const publishedLink = urlText(f.howpublished || '').match(/https?:\/\/[^\s{}<>]+/i)?.[0];
  const url = urlText(f.url || publishedLink || '');
  Object.assign(meta, {
    title:get('title'), authors:authorList(f.author || ''), journal:get('journal','journaltitle','booktitle'),
    shortJournal:get('shortjournal','journal-abbreviation','journalabbr','journal-abbrev','iso4'),
    year:get('year') || date.match(/^\d{4}(?=\D|$)/)?.[0] || '',
    doi:normalizeDOI(urlText(f.doi || (/^https?:\/\/(?:dx\.)?doi\.org\//i.test(url) ? url : ''))),
    volume:get('volume'), issue:get('number','issue'), pages:get('pages'),
    articleNumber:get('eid','article-number','articlenumber','articleno','article_number','elocation-id')
  });
  const declaredType = get('type','entrysubtype');
  const kind = sourceKind(entry.type,declaredType);
  const details = {url,agency:kind === 'thesis' ? get('school','institution','university','organization','publisher') : get('institution','organization','organisation','publisher','agency'),version:get('version','edition'),
    keywords:get('keywords','keyword'),country:get('country','jurisdiction','location'),issued:date,effective:get('effective','effectivedate'),
    accessed:get('urldate','accessed','accessdate'),clause:get('clause','section','article')};
  if (kind === 'thesis') {
    const degree = get('degree') || declaredType || entry.type;
    if (/^phdthesis$/i.test(degree)) details.degree = 'PhD';
    else if (/^masters?thesis$/i.test(degree)) details.degree = 'Master';
    else details.degree = /^(?:thesis|dissertation)$/i.test(degree) ? '' : degree;
  }
  return {raw,key:entry.key,kind,meta,details,...(error ? {error} : {})};
}

class BibReader {
  constructor(text) {
    this.text = text;
    this.pos = 0;
    this.strings = new Map(months.map(name => [name.slice(0,3).toLowerCase(),name]));
  }
  skip() {
    while (this.pos < this.text.length) {
      if (/\s/.test(this.text[this.pos])) this.pos++;
      else if (this.text[this.pos] === '%') {
        const end = this.text.indexOf('\n',this.pos);
        this.pos = end < 0 ? this.text.length : end + 1;
      } else break;
    }
  }
  word() {
    const start = this.pos;
    while (this.pos < this.text.length && !/[\s,@={}()#"%]/.test(this.text[this.pos])) this.pos++;
    return this.text.slice(start,this.pos);
  }
  take(ch) {
    this.skip();
    if (this.text[this.pos] !== ch) throw Error('BibTeX 구분 기호 ' + ch + '를 확인하세요.');
    this.pos++;
  }
  enclosed(open, close) {
    const start = ++this.pos;
    let depth = 0;
    while (this.pos < this.text.length) {
      const ch = this.text[this.pos++];
      if (ch === '\\') { if (this.pos < this.text.length) this.pos++; continue; }
      if (depth === 0 && ch === close) return this.text.slice(start,this.pos-1);
      if (ch === (open === '(' ? '(' : '{')) depth++;
      else if (ch === (open === '(' ? ')' : '}') && depth) depth--;
    }
    throw Error('BibTeX의 닫는 괄호나 따옴표를 확인하세요.');
  }
  value() {
    const parts = [];
    let complete = true;
    do {
      if (parts.length) this.pos++;
      this.skip();
      const ch = this.text[this.pos];
      if (ch === '{' || ch === '"') parts.push(this.enclosed(ch,ch === '{' ? '}' : '"'));
      else {
        const word = this.word();
        if (!word) throw Error('BibTeX 필드 값이 비어 있습니다.');
        if (/^\d+$/.test(word)) parts.push(word);
        else if (this.strings.has(word.toLowerCase())) parts.push(this.strings.get(word.toLowerCase()));
        else {
          this.issues.add('정의되지 않은 BibTeX 문자열 ' + word + '을 확인하세요.');
          complete = false; parts.push('');
        }
      }
      this.skip();
    } while (this.text[this.pos] === '#');
    return complete ? parts.join('') : '';
  }
  read(entry) {
    this.issues = new Set();
    this.pos++;
    entry.type = this.word().toLowerCase();
    this.skip();
    const open = this.text[this.pos];
    if (!entry.type || !['{','('].includes(open)) throw Error('BibTeX 항목 유형과 여는 괄호를 확인하세요.');
    const close = open === '{' ? '}' : ')';
    if (entry.type === 'comment') { this.enclosed(open,close); return false; }
    this.pos++;
    this.skip();
    if (entry.type === 'preamble') { this.value(); this.take(close); return false; }
    if (entry.type === 'string') {
      const name = this.word().toLowerCase();
      if (!name) throw Error('BibTeX 문자열 이름을 확인하세요.');
      this.take('='); const value = this.value();
      if (this.text[this.pos] === ',') this.pos++;
      this.take(close);
      if (!this.issues.size) this.strings.set(name,value);
      return false;
    }
    entry.key = this.word();
    if (!entry.key) throw Error('BibTeX 인용 키가 비어 있습니다.');
    this.take(','); this.skip();
    while (this.pos < this.text.length && this.text[this.pos] !== close) {
      const name = this.word().toLowerCase();
      if (!name) throw Error('BibTeX 필드 이름을 확인하세요.');
      this.take('='); const fieldValue = this.value();
      if (Object.hasOwn(entry.values,name)) this.issues.add('중복된 BibTeX 필드 ' + name + '을 확인하세요.');
      else entry.values[name] = fieldValue;
      if (this.text[this.pos] === close) break;
      this.take(','); this.skip();
    }
    this.take(close); return true;
  }
}

function parse(text, mixed) {
  const reader = new BibReader(String(text).replace(/^\uFEFF/,''));
  const src = reader.text, result = [];
  // Recover at the next item on a new line after malformed quoting/bracing.
  const recovery = /(?:[\r\n][ \t]*|[})][ \t]*)(?=(?:(?:[-+*•]|\(?\d+[.)])[ \t]+)?@[\w-]+\s*[({]|(?:https?:\/\/|(?:doi:\s*)?10\.\d{4,9}\/))/ig;
  const bullet = /(?:[-+*•]|\(?\d+[.)])[ \t]+(?=@[a-z][\w-]*\s*[({])/iy;
  const lineEnd = /[\r\n]/g;
  while (reader.pos < src.length) {
    reader.skip();
    if (reader.pos >= src.length) break;
    bullet.lastIndex = reader.pos;
    if (bullet.test(src)) reader.pos = bullet.lastIndex;
    const start = reader.pos;
    const entry = {key:'',type:'',values:Object.create(null)};
    if (src[start] !== '@') {
      lineEnd.lastIndex = start;
      const end = lineEnd.exec(src)?.index ?? src.length;
      const raw = src.slice(start,end).trim();
      result.push(mixed ? {raw} : candidate(raw,entry,'BibTeX 항목의 시작 부분을 확인하세요.'));
      reader.pos = end; continue;
    }
    try {
      const isRecord = reader.read(entry);
      if (isRecord || reader.issues.size) result.push(candidate(src.slice(start,reader.pos),entry,[...reader.issues].join(' ')));
    } catch (err) {
      recovery.lastIndex = start;
      const next = recovery.exec(src);
      reader.pos = next ? recovery.lastIndex : src.length;
      result.push(candidate(src.slice(start,reader.pos).trimEnd(),entry,err.message));
    }
  }
  return result;
}
export const parseBibTeX = text => parse(text,false);
export const parseImportText = text => parse(text,true);
