import {escapeHTML} from './format.js?v=10';
import {fieldNames} from './project.js?v=10';

const templateOf = value => Object.hasOwn(fieldNames, value) ? value : 'general';
const labelOf = project => typeof project.fieldLabel === 'string' ? project.fieldLabel.trim() : '';

export function fieldDisplay(project = {}) {
  return labelOf(project) || fieldNames[templateOf(project.field)];
}

export function renderFieldControl(project = {}) {
  const selected = templateOf(project.field);
  const radios = Object.entries(fieldNames).map(([value, label]) =>
    '<label><input type="radio" name="field" value="' + value + '"' +
    (value === selected ? ' checked' : '') + '><span>' + label + '</span></label>'
  ).join('');
  return '<label class="field research-field">연구 분야 직접 입력 <small>(선택)</small>' +
    '<input type="text" name="fieldLabel" maxlength="140" placeholder="예: 보건정책, 임상약학" value="' +
    escapeHTML(labelOf(project)) + '"></label>' +
    '<details class="field-options"><summary>분야별 비교·점검 템플릿 (선택)</summary><fieldset class="new-fields"><legend>비교·점검 템플릿</legend>' + radios + '</fieldset></details>';
}

export function readFieldControl(form) {
  return {field:templateOf(form.elements.field.value), fieldLabel:form.elements.fieldLabel.value.trim()};
}
