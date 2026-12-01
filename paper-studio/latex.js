import {bibliography, inlineCitations} from './model.js';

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
function bibEntry(paper) {
  const m = paper.meta;
  const fields = {
    author: bibAuthor(m.authors || ''), title: bibText(m.title),
    journal: bibText(m.shortJournal || m.journal), year: bibText(m.year), volume: bibText(m.volume),
    number: bibText(m.issue), pages: bibText(m.pages).replace(/(\d)\s*[-–−]\s*(?=\d)/g, '$1--'),
    eid: bibText(m.articleNumber), doi: bibText(m.doi)
  };
  let type = 'article';
  let record = fields;
  if (paper.kind && paper.kind !== 'article') {
    type = paper.kind === 'report' ? 'techreport' : 'misc';
    const details = paper.details || {};
    const labels = {law: 'Law', guideline: 'Guideline', report: 'Report', dataset: 'Dataset'};
    // URL is read verbatim by LaTeX's \url. Encode characters that could
    // otherwise close the BibTeX field or introduce an ambiguous TeX token.
    const url = (details.url || '').trim().replace(/[{}\\^\s\u0000-\u001f\u007f]/gu, encodeURIComponent);
    record = {
      type: labels[paper.kind] || bibText(paper.kind),
      author: (m.authors || '').trim() === (details.agency || '').trim() ? '' : fields.author,
      [type === 'techreport' ? 'institution' : 'organization']: bibText(details.agency),
      title: fields.title, year: fields.year, version: bibText(details.version),
      country: bibText(details.country), clause: bibText(details.clause), issued: bibText(details.issued),
      effective: bibText(details.effective),
      url: /^https?:\/\//i.test(url) ? url : '', howpublished: /^https?:\/\//i.test(url) ? '' : bibText(details.url),
      urldate: bibText(details.accessed), doi: fields.doi
    };
  }
  const lines = Object.entries(record).filter(([, value]) => value)
    .map(([name, value]) => `  ${name} = {${value}}`);
  return `@${type}{paper-${paper.id},\n${lines.join(',\n')}\n}`;
}
function paragraphText(runs, keys, numbers) {
  return inlineCitations(runs, numbers,
    value => literal(value).replace(/\r\n?|\n/g, '\\leavevmode\\newline{}\n'),
    group => {
      const ids = group.map(n => keys[n - 1]);
      if (ids.some(id => !id)) throw Error('인용에 연결된 자료를 찾을 수 없습니다.');
      return `\\cite{${ids.join(',')}}`;
    });
}
function manuscriptBody(project, keys, numbers) {
  const sections = new Map((project.sections || []).map(s => [s.id, s.title.trim()]));
  const parts = [];
  let lastSection;
  for (const paragraph of project.paragraphs) {
    const text = paragraphText(paragraph.runs, keys, numbers);
    if (!text.trim()) continue;
    const heading = sections.get(paragraph.sectionId);
    if (heading && paragraph.sectionId !== lastSection) {
      parts.push(`\\section*{${bibText(heading)}}`);
    }
    parts.push(text);
    lastSection = paragraph.sectionId;
  }
  return parts.join('\n\n');
}
// The driver travels inside the .tex file, so two files suffice on Overleaf.
// It uses BibTeX's name parser and processes entries in citation order.
const bibliographyStyle = String.raw`\begin{filecontents*}[overwrite]{soyeon-acs.bst}
ENTRY { author title journal year volume number pages eid doi organization institution
        type country clause version issued effective url howpublished urldate } {} {}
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
  { names author person "{vv~}{ll}{,~f.}{,~jj}" format.name$ "; " join 'names :=
    person #1 + 'person := }
  while$
  names
}
FUNCTION {begin.item} { "\bibitem{" cite$ * "}" * write$ newline$ }
FUNCTION {output.doi} { doi empty$ 'skip$ { "DOI: \doi{" doi * "}" * " " join } if$ }
FUNCTION {end.item} { write$ newline$ newline$ }
FUNCTION {article} {
  begin.item
  authors add.period$
  title value add.period$ " " join
  journal italic year bold " " join
  volume italic
  number empty$ { "" } { "(" number * ")" * } if$ " " join
  ", " join
  pages empty$ { eid value } { pages } if$ ", " join add.period$
  " " join
  output.doi end.item
}
FUNCTION {labeled} {
  'prefix := value duplicate$ empty$ 'skip$ { prefix swap$ * } if$
}
FUNCTION {misc} {
  begin.item
  authors add.period$
  institution value organization value " " join add.period$ " " join
  title italic
  type empty$ 'skip$ { "[" type * "]" * " " join } if$ add.period$ " " join
  country value clause value ", " join
  version "Version " labeled ", " join
  year bold ", " join add.period$ " " join
  issued "Issued " labeled effective "Effective " labeled "; " join add.period$ " " join
  output.doi
  url empty$ { howpublished value " " join } { "\url{" url * "}" * " " join } if$
  urldate empty$ 'skip$ { "(accessed " urldate * ")" * " " join } if$
  end.item
}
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

export function latexFiles(project) {
  if (project.style !== 'acs-numeric') throw Error('LaTeX에서 지원하지 않는 참고문헌 양식입니다.');
  const {entries, numbers} = bibliography(project);
  const keys = entries.map(paper => 'paper-' + paper.id);
  const body = manuscriptBody(project, keys, numbers);
  const manuscript = String.raw`% !TeX program = xelatex
% Compile with XeLaTeX, BibTeX, XeLaTeX, XeLaTeX (or latexmk -xelatex).
${entries.length ? bibliographyStyle : ''}\documentclass[11pt]{article}
\usepackage{fontspec}
\setmainfont{Noto Serif CJK KR}[ItalicFeatures={FakeSlant=0.15},ItalicFont={Noto Serif CJK KR}]
\XeTeXlinebreaklocale "ko"
\XeTeXlinebreakskip=0pt plus 1pt
\usepackage[super]{natbib}
\usepackage[hyphens]{url}
\usepackage[unicode,hidelinks]{hyperref}
\urlstyle{same}
\setcitestyle{super,comma}
\renewcommand{\bibfont}{\raggedright}
\renewcommand{\bibnumfmt}[1]{(#1)}
\renewcommand{\refname}{참고문헌}
\providecommand{\doi}[1]{\texttt{#1}}
\title{${literal(project.name).replace(/\s+/g,' ').trim()}}
\author{}
\date{}
\begin{document}
\maketitle
${body}
${entries.length ? '\n\\bibliographystyle{soyeon-acs}\n\\bibliography{references}\n' : ''}\end{document}
`;
  const records = entries.map(bibEntry);
  return {'manuscript.tex': manuscript, 'references.bib': records.join('\n\n') + '\n'};
}
