import {esc} from './ui.js?v=10';

const selectors = {
  reason: 'readingReason',
  memo: 'readingMemo',
  keywords: 'readingKeywords',
  page: 'readingPage',
  locator: 'readingLocator'
};

export function readingFields(reading = {}) {
  const field = (key, caption, multiline = false) => {
    const value = esc(reading[key] ?? '');
    const name = selectors[key];
    const input = multiline
      ? '<textarea name="' + name + '" rows="2">' + value + '</textarea>'
      : '<input name="' + name + '" value="' + value + '">';
    return '<label class="field">' + caption + input + '</label>';
  };
  return '<fieldset class="reading-fields" data-reading><legend>활용 메모</legend>' +
    field('memo', '무엇을 확인했나 · 직접 쓴 메모 또는 AI 메모 (선택)', true) + field('reason', '어디에 쓸까 · 원고에 활용할 이유 (선택)', true) +
    field('keywords', '키워드 (선택)') +
    '<div class="field-grid">' + field('page', '원문 위치 · PDF 쪽 또는 쪽 범위 (선택)') +
    field('locator', 'Figure / Table 번호') + '</div>' +
    '<label class="check-label"><input type="checkbox" name="readingVerified"' +
    (reading.verified === true ? ' checked' : '') + '> 원문과 대조해 이 메모를 확인했습니다</label></fieldset>';
}

function fieldset(scope) {
  return scope.matches('[data-reading]') ? scope : scope.querySelector('[data-reading]');
}

export function bindReading(scope) {
  const box = fieldset(scope);
  if (!box || box.dataset.bound) return;
  box.dataset.bound = 'true';
  const checked = box.querySelector('[name="readingVerified"]');
  box.addEventListener('input', event => {
    if (event.target !== checked) checked.checked = false;
  });
}

export function readReading(scope) {
  const box = fieldset(scope);
  const result = {};
  for (const [key, name] of Object.entries(selectors)) {
    result[key] = box.querySelector('[name="' + name + '"]').value.trim();
  }
  result.verified = Object.values(result).some(Boolean) && box.querySelector('[name="readingVerified"]').checked;
  return result;
}

// A source page is usable only when the entire entered range lies inside the PDF.
export function firstReadingPage(value, pageCount) {
  const text = String(value ?? '').normalize('NFKC').trim();
  const match = /^(?:PDF\s*)?(?:(?:pp?\.?|pages?)\s*)?(\d+)\s*(?:[-–—−~]\s*(\d+)\s*)?(?:쪽)?$/i.exec(text);
  if (!match) return null;
  const first = Number(match[1]), last = Number(match[2] || match[1]);
  return first >= 1 && last >= first && last <= pageCount ? first : null;
}
