import {pageLayout} from './page-layout.js?v=11';
import {inlineCitations, normalizeDOI} from './model.js?v=10';
import {bibKey, exportReview, manuscriptIssue} from './export-data.js?v=10';

const special = {
  '\\': '\\textbackslash{}', '{': '\\textbraceleft{}', '}': '\\textbraceright{}',
  '$': '\\$', '&': '\\&', '#': '\\#', '%': '\\%', '_': '\\_',
  '^': '\\textasciicircum{}', '~': '\\textasciitilde{}',
  '[': '{[}', ']': '{]}'
};
function literal(value) {
  return String(value ?? '').replace(/[\\{}$&#%_^~\[\]]/g, ch => special[ch]);
}
function bibText(value) {
  return literal(value).replace(/\s+/g, ' ').trim();
}
// Classic BibTeX abbreviates names byte by byte. Braced accent commands
// preserve accented initials as single letters while BibTeX formats names.
const accents = new Map(Object.entries({
  '\u0300':'`', '\u0301':"'", '\u0302':'^', '\u0303':'~', '\u0304':'=',
  '\u0306':'u', '\u0307':'.', '\u0308':'"', '\u030a':'r', '\u030b':'H',
  '\u030c':'v', '\u0323':'d', '\u0327':'c', '\u0328':'k', '\u0331':'b'
}));
function initialsSafe(name) {
  return name.normalize('NFC').replace(/[^\x00-\x7f]/gu, ch => {
    if (!/\p{L}/u.test(ch)) return ch;
    const [base, ...marks] = ch.normalize('NFD');
    if (/[A-Za-z]/.test(base) && marks.length && marks.every(m => accents.has(m))) {
      return '{' + marks.reduce((letter, m) => `\\${accents.get(m)}{${letter}}`, base) + '}';
    }
    return `{\\symbol{"${ch.codePointAt(0).toString(16).toUpperCase()}}}`;
  });
}
function bibAuthor(value) {
  return value.split(/[;\n]+/).map(s => s.trim()).filter(Boolean).map(name => {
    const text = bibText(name);
    if (!/[a-z]/i.test(name) || /\b(group|team|consortium|committee|collaboration|organization|association|society|university|network|initiative|agency|institute)\b/i.test(name)) return '{' + text + '}';
    return initialsSafe(text);
  }).join(' and ');
}
function thesisType(degree) {
  const specified=degree.trim();
  const masters=/석사|\bmaster(?:'?s)?\b|^m\.?\s*(?:sc|s|a)\.?$/i.test(specified);
  const doctoral=/박사|\bdoctoral\b|\bdoctor(?:ate)?\b|\bph\.?\s*d\b/i.test(specified);
  if(masters===doctoral) return 'misc';
  return masters ? 'mastersthesis' : 'phdthesis';
}

function bibEntry(paper,key) {
  const m=paper.meta, details=paper.details || {};
  // \url reads its argument verbatim; encode characters that could close
  // the BibTeX field or introduce ambiguous TeX tokens.
  const rawURL=(details.url || '').trim();
  const url=/^https?:\/\//i.test(rawURL)
    ? rawURL.replace(/[{}\\^\s\u0000-\u001f\u007f]/gu,encodeURIComponent) : '';
  const fields = {
    author: bibAuthor(m.authors || ''), title: bibText(m.title),
    journal: bibText(m.journal), shortjournal: bibText(m.shortJournal),
    year: bibText(m.year), volume: bibText(m.volume),
    number: bibText(m.issue), pages: bibText(m.pages).replace(/(\d)\s*[-–−]\s*(?=\d)/g, '$1--'),
    eid: bibText(m.articleNumber), doi: bibText(normalizeDOI(m.doi || '')),
    url, urldate:bibText(details.accessed)
  };
  let type = 'article';
  let record = fields;
  if (paper.kind==='thesis') {
    const school=details.university || details.agency || '';
    type=thesisType(details.degree || '');
    record={
      author:fields.author, title:fields.title, school:bibText(school),
      type:bibText(details.degree || 'Thesis'), year:fields.year,
      doi:fields.doi, url:fields.url, urldate:fields.urldate
    };
  } else if (paper.kind && paper.kind !== 'article') {
    type = paper.kind === 'report' ? 'techreport' : 'misc';
    const labels = {law: 'Law', guideline: 'Guideline', report: 'Report', dataset: 'Dataset'};
    record = {
      type: labels[paper.kind] || bibText(paper.kind),
      author: (m.authors || '').trim() === (details.agency || '').trim() ? '' : fields.author,
      [type === 'techreport' ? 'institution' : 'organization']: bibText(details.agency),
      title: fields.title, year: fields.year, version: bibText(details.version),
      country: bibText(details.country), clause: bibText(details.clause), issued: bibText(details.issued),
      effective: bibText(details.effective),
      url: fields.url, urldate: fields.urldate, doi: fields.doi
    };
  }
  record.keywords = bibText(paper.reading?.keywords ?? details.keywords ?? '');
  const lines = Object.entries(record).filter(([, value]) => value)
    .map(([name, value]) => `  ${name} = {${value}}`);
  return `@${type}{${key},\n${lines.join(',\n')}\n}`;
}
function paragraphText(runs, keys, numbers) {
  return inlineCitations(runs, numbers,
    (value,mark) => value.split(/\r\n?|\n/).map(line=>{
      const text=literal(line);
      if(!text) return '';
      if(mark==='sup') return '\\textsuperscript{'+text+'}';
      if(mark==='sub') return '\\textsubscript{'+text+'}';
      return text;
    }).join('\\leavevmode\\newline{}\n'),
    group => {
      const ids = group.map(n => keys[n - 1]);
      if (ids.some(id => !id)) throw Error('인용에 연결된 자료를 찾을 수 없습니다.');
      return `\\leavevmode\\cite{${ids.join(',')}}`;
    });
}
function manuscriptBody(project, keys, numbers, figures, files) {
  const sections = new Map((project.sections || []).map(s => [s.id, s.title.trim()]));
  const parts = [];
  let lastSection, imageCount=0;
  for (const [index,paragraph] of project.paragraphs.entries()) {
    const text = paragraphText(paragraph.runs, keys, numbers);
    const figure=paragraph.role==='figure' && figures.get(paragraph.id);
    if (!text.trim() && !figure) continue;
    if (paragraph.role==='figure' && !figure) throw Error('문단 '+(index+1)+'의 그림 캡션에 파일을 연결하세요.');
    const heading = sections.get(paragraph.sectionId);
    if (heading && paragraph.sectionId !== lastSection) {
      parts.push(`\\section*{${bibText(heading)}}`);
    }
    if (paragraph.role==='heading') parts.push(`\\subsection*{${text}}`);
    else if (paragraph.role==='figure' || paragraph.role==='table') {
      let image='';
      if(figure){
        if(!(figure.bytes instanceof Uint8Array) || !figure.bytes.length || !Number.isFinite(figure.widthMm) || figure.widthMm<=0) throw Error('그림 파일과 목표 폭을 확인하세요.');
        const path='figures/figure-'+(++imageCount)+'.png';
        files[path]=figure.bytes;
        image=`\\centering\\includegraphics[width=${figure.widthMm}mm]{${path}}\\par\n`;
      }
      parts.push(`\\noindent\\begin{minipage}{\\linewidth}\n${image}\\captionof*{${paragraph.role}}{${text}}\n\\end{minipage}\\par`);
    } else parts.push(text);
    lastSection = paragraph.sectionId;
  }
  return parts.join('\n\n');
}
// The bibliography driver travels inside the .tex file.
// It uses BibTeX's name parser and processes entries in citation order.
const bibliographyStyle = brackets => String.raw`\begin{filecontents*}[overwrite]{soyeon-acs.bst}
ENTRY { author title journal shortjournal year volume number pages eid doi organization institution
        type school country clause version issued effective url urldate } {} {}
INTEGERS { total person }
STRINGS { left right separator names prefix }

FUNCTION {join} {
  'separator := 'right := 'left :=
  left empty$ { right } {
    right empty$ { left } { left separator * right * } if$
  } if$
}
FUNCTION {value} { duplicate$ missing$ { pop$ "" } 'skip$ if$ }
FUNCTION {italic} { value duplicate$ empty$ 'skip$ { "\emph{" swap$ * "}" * } if$ }
FUNCTION {bold} { value duplicate$ empty$ 'skip$ { "\textbf{" swap$ * "}" * } if$ }
FUNCTION {authors} {
  "" 'names := #1 'person :=
  { person author value num.names$ #1 + < }
  { names author person "${brackets?'{vv~}{ll}{,~jj}{,~ff}':'{vv~}{ll}{,~f.}{,~jj}'}" format.name$ "; " join 'names :=
    person #1 + 'person := }
  while$
  names
}
FUNCTION {begin.item} { "\bibitem{" cite$ * "}" * write$ newline$ }
FUNCTION {output.doi} { doi empty$ 'skip$ { "DOI: \doi{" doi * "}" * " " join } if$ }
FUNCTION {output.url} {
  url empty$ 'skip$ { "\url{" url * "}" * " " join
    urldate empty$ 'skip$ { "(accessed " urldate * ")" * " " join } if$
  } if$
}
FUNCTION {end.item} { write$ newline$ newline$ }
FUNCTION {article} {
  begin.item
  authors add.period$
  title value add.period$ " " join
  ${brackets ? 'journal empty$ { shortjournal } { journal } if$ value year value ", " join' :
    'shortjournal empty$ { journal } { shortjournal } if$ italic year bold " " join'}
  volume ${brackets?'value':'italic'}
  number empty$ { "" } { "(" number * ")" * } if$ " " join
  ", " join
  pages empty$ { eid value } { pages } if$ ", " join add.period$
  " " join
  doi empty$ { output.url } { output.doi } if$
  end.item
}
FUNCTION {labeled} {
  'prefix := value duplicate$ empty$ 'skip$ { prefix swap$ * } if$
}
FUNCTION {misc} {
  begin.item
  authors add.period$
  institution value organization value " " join school value " " join add.period$ " " join
  title italic
  type empty$ 'skip$ { "[" type * "]" * " " join } if$ add.period$ " " join
  country value clause value ", " join
  version "Version " labeled ", " join
  year bold ", " join add.period$ " " join
  issued "Issued " labeled effective "Effective " labeled "; " join add.period$ " " join
  output.doi
  output.url
  end.item
}
FUNCTION {mastersthesis} { misc }
FUNCTION {phdthesis} { misc }
FUNCTION {techreport} { misc }
FUNCTION {default.type} { misc }
FUNCTION {count.one} { total #1 + 'total := }
FUNCTION {begin.list} { "\begin{thebibliography}{" total int.to.str$ * "}" * write$ newline$ }
FUNCTION {end.list} { "\end{thebibliography}" write$ newline$ }
READ
ITERATE {count.one}
EXECUTE {begin.list}
ITERATE {call.type$}
EXECUTE {end.list}
\end{filecontents*}
`;

function formatBib(entries,stableIds) {
  return entries.length ? entries.map(d=>bibEntry(d,bibKey(d,stableIds?.get(d.id)))).join('\n\n')+'\n' : '';
}

export function bibFile(project,scope='cited') {
  const review=exportReview(project,scope);
  const issue=scope==='cited' && manuscriptIssue(review);
  if(issue)throw Error(issue);
  return formatBib(review.entries,scope==='cited'?review.stableIds:null);
}

export function latexFiles(project,figures=new Map()) {
  if (!['acs-numeric','numeric-brackets'].includes(project.style)) throw Error('LaTeX에서 지원하지 않는 참고문헌 양식입니다.');
  const review=exportReview(project,'cited'), {entries,numbers,stableIds}=review;
  const issue=manuscriptIssue(review);
  if(issue)throw Error(issue);
  const keys=entries.map(paper=>bibKey(paper,stableIds.get(paper.id)));
  const files={};
  const body = manuscriptBody(project, keys, numbers, figures, files);
  const brackets=project.style==='numeric-brackets';
  const manuscript = String.raw`% !TeX program = xelatex
% Compile with XeLaTeX, BibTeX, XeLaTeX, XeLaTeX (or latexmk -xelatex).
${entries.length ? bibliographyStyle(brackets) : ''}\documentclass[11pt]{article}
${Object.keys(files).length ? '\\usepackage[paperwidth='+pageLayout.width+'mm,paperheight='+pageLayout.height+'mm,hmargin='+pageLayout.side+'mm,vmargin='+pageLayout.vertical+'mm]{geometry}\n\\usepackage{graphicx}\n' : ''}\usepackage{fontspec}
\setmainfont{Noto Serif CJK KR}[ItalicFeatures={FakeSlant=0.15},ItalicFont={Noto Serif CJK KR}]
\XeTeXlinebreaklocale "ko"
\XeTeXlinebreakskip=0pt plus 1pt
\usepackage[${brackets?'numbers,square':'super'}]{natbib}
\usepackage{caption}
\usepackage[hyphens]{url}
\usepackage[unicode,hidelinks]{hyperref}
\urlstyle{same}
\setcitestyle{${brackets?'numbers,square,comma':'super,comma'}}
\renewcommand{\bibfont}{\raggedright}
\renewcommand{\bibnumfmt}[1]{${brackets?'[#1]':'(#1)'}}
\renewcommand{\refname}{참고문헌}
\providecommand{\doi}[1]{\texttt{#1}}
\title{${literal(project.title || project.name).replace(/\s+/g,' ').trim()}}
\author{}
\date{}
\begin{document}
\maketitle
${body}
${entries.length ? '\n\\bibliographystyle{soyeon-acs}\n\\bibliography{references}\n' : ''}\end{document}
`;
  return {'manuscript.tex':manuscript,'references.bib':formatBib(entries,stableIds),...files};
}
