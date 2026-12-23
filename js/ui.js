// 小型畫面工具。所有文字都經由 textContent / 文字節點寫入，不使用 innerHTML。
import { MEAL_TYPES, parseDate } from './calc.js';

export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'value') e.value = v;
    else if (k === 'checked') e.checked = true;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c);
  if (tag === 'select' && props?.value != null) e.value = props.value;
  return e;
}
export function s(tag, attrs, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) e.setAttribute(k, v);
  for (const c of kids.flat()) if (c != null) e.append(c);
  return e;
}
const PATHS = {
  today: ['M4 11a8 8 0 0 0 16 0z', 'M9 3v4M13 2v5', 'M8 21h8'],
  history: ['M4 5h16v16H4z', 'M4 10h16M8 2v5M16 2v5'],
  plus: ['M12 5v14M5 12h14'],
  weight: ['M4 4h16v16H4z', 'M8 9a6 6 0 0 1 8 0l-2.5 3h-3z'],
  settings: ['M4 7h9M17 7h3M4 17h3M11 17h9', 'M13 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0'],
  camera: ['M3 8h4l2-3h6l2 3h4v11H3z', 'M8.5 13a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0'],
  text: ['M4 5h16v11H10l-5 4v-4H4z', 'M8 9h8M8 12h5'],
  edit: ['M4 20h4L20 8l-4-4L4 16z'],
  star: ['M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z'],
  left: ['M15 5l-7 7 7 7'], right: ['M9 5l7 7-7 7'], close: ['M6 6l12 12M18 6L6 18'],
};
export const icon = (name) => s('svg', { class: 'i', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, PATHS[name].map((d) => s('path', { d })));

export const btn = (label, onclick, cls = '', props = {}) => h('button', { type: 'button', class: cls, onclick, ...props }, label);
export const card = (...kids) => h('section', { class: 'card' }, ...kids);

let toastTimer;
export function toast(message, action) {
  const t = document.getElementById('toast');
  clearTimeout(toastTimer);
  t.replaceChildren(h('span', {}, message), action ? btn(action.label, () => { t.hidden = true; action.run(); }) : '');
  t.hidden = false;
  if (!action?.sticky) toastTimer = setTimeout(() => { t.hidden = true; }, action ? 7000 : 3500);
}
/** 對話框；回傳所按按鈕的 value，按 Esc 則為空字串。 */
export function ask(title, body, buttons) {
  return new Promise((ok) => {
    const d = h('dialog', { 'aria-label': title },
      h('h2', {}, title), ...[body].flat().map((b) => (typeof b === 'string' ? h('p', {}, b) : b)),
      h('div', { class: 'stack' }, buttons.map((b) => btn(b.label, () => d.close(b.value), `full ${b.cls || ''}`))));
    d.addEventListener('close', () => { d.remove(); ok(d.returnValue); });
    document.body.append(d);
    d.showModal();
  });
}
export const confirmBox = async (title, body, label, cls = 'primary') => (await ask(title, body, [{ label, value: 'yes', cls }, { label: '取消', value: '' }])) === 'yes';

export function field(label, input, error) {
  if (error) input.setAttribute('aria-invalid', 'true');
  return h('label', { class: 'f' }, h('span', {}, label), input, error ? h('p', { class: 'err' }, error) : null);
}
export const numInput = (value, props = {}) => h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: 0, value: value ?? '', ...props });
export const readNum = (input) => (input.value.trim() === '' ? null : Number(input.value));
export function select(options, value, props = {}) {
  return h('select', { value, ...props }, Object.entries(options).map(([v, l]) => h('option', { value: v }, l)));
}
export const mealSelect = (value, props) => select(MEAL_TYPES, value, props);
export function filePick(label, { iconName, cls = 'full', onpick, ...props }) {
  const input = h('input', { type: 'file', ...props, onchange: () => { const f = input.files[0]; input.value = ''; if (f) onpick(f); } });
  return h('label', { class: `btn pick ${cls}` }, iconName ? icon(iconName) : null, label, input);
}

export const kcal = (v) => Math.round(v).toLocaleString('zh-TW');
export const trim1 = (v) => (v == null ? '' : String(Math.round(v * 10) / 10));
const WEEK = '日一二三四五六';
export const dateLabel = (d) => `${d}（${WEEK[parseDate(d).getDay()]}）`;
export const statusBadge = (st) => h('span', { class: `badge ${st === '達標' ? 'ok' : st === '偏少' || st === '偏多' ? 'off' : ''}` }, st);
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
