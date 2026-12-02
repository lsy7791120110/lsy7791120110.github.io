import {pageLayout,twips} from './page-layout.js?v=11';
import {zipSync, strToU8} from './vendor/fflate.js';
import {escapeHTML, inlineHTML, reference, refLabel} from './format.js?v=10';
import {plain} from './model.js?v=10';
import {exportReview, manuscriptIssue} from './export-data.js?v=10';

const wordNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const drawingNS = 'http://schemas.openxmlformats.org/drawingml/2006';
const officeRels = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRels = 'http://schemas.openxmlformats.org/package/2006/relationships';
const wordType = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
const xmlFile = content => strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + content);

// The formatter escapes user text and emits only these formatting tags. Keep its
// numbering and typography identical in the clipboard and the editable Word runs.
const richTokens = /(<\/?(?:i|b|sup|sub)>|<br>|\r\n?|\n|\t)/;
const properties = {
  i: '<w:i/>', b: '<w:b/>',
  sup: '<w:vertAlign w:val="superscript"/>', sub: '<w:vertAlign w:val="subscript"/>'
};
const xmlChars = value => value.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '');

function richRuns(html) {
  const chunks = [], marks = new Set();
  for (const token of xmlChars(html).replace(/\r<br>/g, '<br>').split(richTokens)) {
    if (!token) continue;
    let content;
    if (token === '<br>' || /^[\r\n]+$/.test(token)) content = '<w:br/>';
    else if (token === '\t') content = '<w:tab/>';
    else if (token.startsWith('</')) { marks.delete(token.slice(2, -1)); continue; }
    else if (token.startsWith('<')) { marks.add(token.slice(1, -1)); continue; }
    else content = '<w:t xml:space="preserve">' + token + '</w:t>';
    // WordprocessingML sequences bold, italics, then vertical alignment.
    const flags = ['b', 'i', 'sup', 'sub'].filter(mark => marks.has(mark)).map(mark => properties[mark]).join('');
    chunks.push('<w:r>' + (flags ? '<w:rPr>' + flags + '</w:rPr>' : '') + content + '</w:r>');
  }
  return chunks.join('');
}

const paragraph = (style, runs) => '<w:p>' + (style ? '<w:pPr><w:pStyle w:val="' + style + '"/></w:pPr>' : '') + runs + '</w:p>';
const textParagraph = (style, text) => paragraph(style, richRuns(escapeHTML(text)));

// Paragraph styles are real Word styles so that a university template can restyle them.
function documentStyles() {
  const defaults = '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Noto Sans CJK KR"/><w:sz w:val="22"/><w:lang w:val="en-US" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="290" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>';
  const styles = ['<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'];
  function add(id, name, pPr, rPr = '') {
    styles.push('<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
      '<w:pPr>' + pPr + '</w:pPr>' + (rPr ? '<w:rPr>' + rPr + '</w:rPr>' : '') + '</w:style>');
  }
  const boldSize = size => '<w:b/><w:sz w:val="' + size + '"/>';
  add('Title', 'Title', '<w:keepNext/><w:keepLines/><w:spacing w:before="100" w:after="260"/>', boldSize(42));
  add('Heading1', 'heading 1', '<w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="100"/><w:outlineLvl w:val="0"/>', boldSize(32));
  add('Heading2', 'heading 2', '<w:keepNext/><w:keepLines/><w:spacing w:before="160" w:after="80"/><w:outlineLvl w:val="1"/>', boldSize(26));
  add('Figure', 'Figure', '<w:keepNext/><w:keepLines/><w:spacing w:before="80" w:after="60"/><w:jc w:val="center"/>');
  add('Caption', 'Caption', '<w:keepLines/><w:spacing w:after="140"/>', '<w:i/><w:sz w:val="20"/>');
  add('Bibliography', 'Bibliography', '<w:spacing w:after="80"/><w:ind w:left="420" w:hanging="420"/>');
  return '<w:styles xmlns:w="' + wordNS + '">' + defaults + styles.join('') + '</w:styles>';
}

function drawing(figure, index, caption) {
  const cx = Math.round(figure.widthMm * 36000), cy = Math.round(figure.heightMm * 36000);
  if (!(figure.bytes instanceof Uint8Array) || !figure.bytes.length ||
      !Number.isSafeInteger(cx) || !Number.isSafeInteger(cy) || cx <= 0 || cy <= 0) {
    throw Error('그림 크기 또는 출력 파일을 확인하세요.');
  }
  const name = 'figure-' + index + '.png', alt = xmlChars(escapeHTML(caption));
  return paragraph('Figure', '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
    '<wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + index + '" name="' + name + '" descr="' + alt + '"/>' +
    '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
    '<a:graphic><a:graphicData uri="' + drawingNS + '/picture"><pic:pic>' +
    '<pic:nvPicPr><pic:cNvPr id="' + index + '" name="' + name + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
    '<pic:blipFill><a:blip r:embed="image' + index + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
    '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
    '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>');
}

const rel = (id, type, target) => '<Relationship Id="' + id + '" Type="' + officeRels + '/' + type + '" Target="' + target + '"/>';
const relationships = rows => xmlFile('<Relationships xmlns="' + packageRels + '">' + rows.join('') + '</Relationships>');

export function createDocx(project, figures = new Map()) {
  const review = exportReview(project, 'cited');
  const issue = manuscriptIssue(review);
  if (issue) throw Error(issue);
  const {entries, numbers} = review;
  const files = {}, rels = [rel('styles', 'styles', 'styles.xml'),rel('settings','settings','settings.xml')];
  const sections = new Map((project.sections || []).map(section => [section.id, section.title]));
  const body = [textParagraph('Title', project.title || project.name)];
  let lastSection, imageCount = 0;

  for (const [i, para] of project.paragraphs.entries()) {
    const text = plain(para.runs, numbers, project.style);
    const image = para.role === 'figure' && figures.get(para.id);
    if (!text.trim() && !image) continue;
    if (para.role === 'figure' && !image) throw Error('문단 ' + (i + 1) + '의 그림 캡션에 파일을 연결하세요.');
    if (sections.get(para.sectionId) && lastSection !== para.sectionId) body.push(textParagraph('Heading1', sections.get(para.sectionId)));
    lastSection = para.sectionId;
    if (image) {
      const id = ++imageCount, target = 'media/figure-' + id + '.png';
      body.push(drawing(image, id, text));
      files['word/' + target] = [image.bytes, {level: 0}];
      rels.push(rel('image' + id, 'image', target));
    }
    const style = para.role === 'heading' ? 'Heading2' : ['figure', 'table'].includes(para.role) ? 'Caption' : 'Normal';
    body.push(paragraph(style, richRuns(inlineHTML(para.runs, numbers, project.style))));
  }
  if (entries.length) {
    body.push(textParagraph('Heading1', '참고문헌'));
    entries.forEach((paper, index) => body.push(paragraph('Bibliography', richRuns(refLabel(project, index + 1) + ' ' + reference(project, paper, true)))));
  }
  const page = '<w:sectPr><w:pgSz w:w="'+twips(pageLayout.width)+'" w:h="'+twips(pageLayout.height)+'"/><w:pgMar w:top="'+twips(pageLayout.vertical)+'" w:right="'+twips(pageLayout.side)+'" w:bottom="'+twips(pageLayout.vertical)+'" w:left="'+twips(pageLayout.side)+'" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>';
  files['word/document.xml'] = xmlFile('<w:document xmlns:w="' + wordNS + '" xmlns:r="' + officeRels + '" xmlns:a="' + drawingNS + '/main" xmlns:wp="' + drawingNS +
    '/wordprocessingDrawing" xmlns:pic="' + drawingNS + '/picture"><w:body>' + body.join('') + page + '</w:body></w:document>');
  files['word/settings.xml'] = xmlFile('<w:settings xmlns:w="'+wordNS+'"><w:doNotAutoCompressPictures/></w:settings>');
  files['word/styles.xml'] = xmlFile(documentStyles());
  files['_rels/.rels'] = relationships([rel('document', 'officeDocument', 'word/document.xml')]);
  files['word/_rels/document.xml.rels'] = relationships(rels);
  files['[Content_Types].xml'] = xmlFile('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/>' +
    '<Override PartName="/word/settings.xml" ContentType="' + wordType + '.settings+xml"/><Override PartName="/word/document.xml" ContentType="' + wordType + '.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="' + wordType + '.styles+xml"/></Types>');
  return new Blob([zipSync(files, {level: 4})], {type: wordType + '.document'});
}
