import {doiKey} from './model.js?v=10';

function words(value) {
  return String(value || '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}

function authorYear(paper) {
  const {authors, year} = paper.meta;
  const first = (authors || paper.details?.agency || '').split(/[;\n]/)[0].trim();
  const family = first.includes(',') ? first.split(',')[0] : words(first).at(-1);
  return family && year?.trim() ? year.trim() + ' ' + words(family).join(' ') : '';
}

function closeTitles(left, right) {
  if (!left || !right) return false;
  if (left === right) return true;
  if (Math.min(left.length, right.length) < 10) return false;
  const grams = value => new Set(Array.from({length:value.length - 2}, (_, i) => value.slice(i, i + 3)));
  const a = grams(left), b = grams(right);
  let overlap = 0;
  for (const gram of a) if (b.has(gram)) overlap++;
  return 2 * overlap >= 0.82 * (a.size + b.size);
}

// Suggestions never change paper IDs or their attached PDFs, notes and citations.
export function duplicateHints(papers) {
  const results = new Map(), byDOI = new Map(), byAuthorYear = new Map();
  function record(id, kind, other) {
    if (!results.has(id)) results.set(id, {same: [], similar: []});
    results.get(id)[kind].push(other);
  }
  function compare(a, b, kind) {
    record(a.id, kind, b);
    record(b.id, kind, a);
  }
  for (const paper of papers) {
    const doi = doiKey(paper.meta.doi);
    if (doi) {
      const group = byDOI.get(doi) || [];
      for (const other of group) compare(paper, other, 'same');
      group.push(paper);
      byDOI.set(doi, group);
    }
    const key = authorYear(paper);
    if (!key) continue;
    const title = words(paper.meta.title).join('');
    const group = byAuthorYear.get(key) || [];
    for (const other of group) {
      if ((!doi || !other.doi) && closeTitles(title, other.title)) compare(paper, other.paper, 'similar');
    }
    group.push({paper, title, doi});
    byAuthorYear.set(key, group);
  }
  return results;
}
