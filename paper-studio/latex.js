import {bibliography} from './model.js';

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
  const journal = m.shortJournal || m.journal;
  const fields = {
    author: bibAuthor(m.authors || ''), title: bibText(m.title),
    journal: bibText(journal), year: bibText(m.year), volume: bibText(m.volume),
    number: bibText(m.issue), pages: bibText(m.pages).replace(/(\d)\s*[-–−]\s*(?=\d)/g, '$1--'),
    eid: bibText(m.articleNumber), doi: bibText(m.doi)
  };
  const lines = Object.entries(fields).filter(([, value]) => value)
    .map(([name, value]) => `  ${name} = {${value}}`);
  return `@article{paper-${paper.id},\n${lines.join(',\n')}\n}`;
}
function paragraphText(runs, keys, numbers) {
  const parts = [];
  const group = new Set();
  function flush() {
    if (group.size) parts.push(`\\cite{${[...group].join(',')}}`);
    group.clear();
  }
  for (const run of runs) {
    if (typeof run === 'string') {
      if (!run) continue;
      flush();
      parts.push(literal(run).replace(/\r\n?|\n/g, '\\leavevmode\\newline{}\n'));
    } else {
      const key = keys[numbers.get(run.cite) - 1];
      if (!key) throw Error('인용에 연결된 논문을 찾을 수 없습니다.');
      group.add(key);
    }
  }
  flush();
  return parts.join('');
}
// The driver travels inside the .tex file, so two files suffice on Overleaf.
// It uses BibTeX's name parser and processes entries in citation order.
const articleStyle = String.raw`\begin{filecontents*}[overwrite]{soyeon-acs.bst}
ENTRY { author title journal year volume number pages eid doi } {} {}
INTEGERS { total person }
STRINGS { left right separator names }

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
FUNCTION {article} {
  "\bibitem{" cite$ * "}" * write$ newline$
  authors add.period$
  title value add.period$ " " join
  journal italic year bold " " join
  volume italic
  number empty$ { "" } { "(" number * ")" * } if$ " " join
  ", " join
  pages empty$ { eid value } { pages } if$ ", " join add.period$
  " " join
  doi empty$ 'skip$ { "DOI: \doi{" doi * "}" * " " join } if$
  write$ newline$ newline$
}
FUNCTION {default.type} { article }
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
  const body = project.paragraphs.map(p => paragraphText(p.runs, keys, numbers)).join('\n\n');
  const manuscript = String.raw`% !TeX program = xelatex
% Compile with XeLaTeX, BibTeX, XeLaTeX, XeLaTeX (or latexmk -xelatex).
${entries.length ? articleStyle : ''}\documentclass[11pt]{article}
\usepackage{fontspec}
\setmainfont{Noto Serif CJK KR}[ItalicFeatures={FakeSlant=0.15},ItalicFont={Noto Serif CJK KR}]
\XeTeXlinebreaklocale "ko"
\XeTeXlinebreakskip=0pt plus 1pt
\usepackage[super,sort&compress]{natbib}
\setcitestyle{super,comma}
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
