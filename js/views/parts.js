// 多個頁面共用的畫面元件：餐點清單列、餐點編輯器。
import * as c from '../calc.js';
import * as db from '../db.js';
import { h, btn, card, icon, field, numInput, readNum, mealSelect, kcal, trim1, toast, ask } from '../ui.js';

export function mealRow(meal, photo, showDate = false) {
  return h('li', {}, h('a', { class: 'item', href: `#/meal/${encodeURIComponent(meal.id)}` },
    photo?.before ? h('img', { class: 'thumb', src: photo.before, alt: '' }) : h('span', { class: 'thumb' }, icon('today')),
    h('span', { class: 'grow' }, h('b', {}, meal.items.map((i) => i.name).join('、')),
      h('span', { class: 'sub num' }, `${showDate ? `${meal.date} ` : ''}${c.MEAL_TYPES[meal.type]} ${meal.time}`)),
    h('span', { class: 'num' }, `${kcal(c.sumItems(meal.items).kcal)} 大卡`)));
}

export function photoBlock(photo) {
  if (!photo || !(photo.before || photo.after)) return null;
  const fig = (src, cap) => src && h('figure', {}, h('img', { class: 'photo', src, alt: cap }), photo.before && photo.after ? h('figcaption', {}, cap) : null);
  return h('div', { class: 'photos' }, fig(photo.before, '餐點照片'), fig(photo.after, '餐後照片'));
}

export function estimateInfo(meal) {
  const range = meal.low != null && meal.high != null;
  if (!range && !meal.confirm?.length && !meal.advice) return null;
  return card(h('h2', {}, 'AI 估算說明'),
    range ? h('p', { class: 'num' }, `原始估計合理範圍：${kcal(meal.low)}～${kcal(meal.high)} 大卡`) : null,
    meal.confirm?.length ? [h('h3', {}, '看不出來，請你確認'), h('ul', {}, meal.confirm.map((t) => h('li', {}, t)))] : null,
    meal.advice ? [h('h3', {}, '這餐的小建議'), h('p', {}, meal.advice)] : null,
    h('p', { class: 'sub' }, 'AI 熱量是估計值，不能取代醫師或營養師的建議。'));
}

function itemCard(item, onchange, onremove) {
  const v = c.itemValues(item);
  const name = h('input', { value: item.name, 'aria-label': '食物名稱', placeholder: '食物名稱', maxlength: 100, oninput: () => { item.name = name.value; } });
  const grams = numInput(trim1(v.g));
  const energy = numInput(v.kcal == null ? '' : Math.round(v.kcal));
  const macro = { p: numInput(trim1(v.p)), f: numInput(trim1(v.f)), c: numInput(trim1(v.c)) };
  const custom = numInput(Math.round(item.factor * 100) / 100, { 'aria-label': '自填份量倍數' });
  const chips = c.PORTIONS.map((p) => btn(p.label, () => { c.setFactor(item, p.value); sync(); }, '', { 'aria-label': `${p.label} 份` }));
  // 只更新其他欄位，不動正在輸入的那一格
  const sync = (from) => {
    const n = c.itemValues(item);
    const set = (el, val) => { if (el !== from) el.value = val; };
    set(grams, trim1(n.g)); set(energy, n.kcal == null ? '' : Math.round(n.kcal));
    for (const k of ['p', 'f', 'c']) set(macro[k], trim1(n[k]));
    set(custom, Math.round(item.factor * 100) / 100);
    chips.forEach((b, i) => b.setAttribute('aria-pressed', String(Math.abs(c.PORTIONS[i].value - item.factor) < 1e-9)));
    onchange();
  };
  // 有原始克數時邊打邊換算；原本沒有克數時，等輸入完才寫入
  grams.addEventListener('input', () => { if (item.base.g > 0) { c.setGrams(item, readNum(grams)); sync(grams); } });
  grams.addEventListener('change', () => { c.setGrams(item, readNum(grams)); sync(); });
  energy.addEventListener('input', () => { c.setNutrient(item, 'kcal', readNum(energy)); sync(energy); });
  for (const k of ['p', 'f', 'c']) macro[k].addEventListener('input', () => { c.setNutrient(item, k, readNum(macro[k])); sync(macro[k]); });
  custom.addEventListener('input', () => { c.setFactor(item, readNum(custom)); sync(custom); });
  custom.addEventListener('change', () => sync());
  sync();
  return card(
    h('div', { class: 'row' }, h('div', { class: 'grow' }, name), btn(icon('close'), onremove, 'plain', { 'aria-label': '刪除這項食物' })),
    h('p', { class: 'sub conf' }, item.confidence ? `AI 信心程度：${item.confidence}` : ''),
    h('div', { class: 'grid2' }, field('克數', grams), field('熱量（大卡）', energy)),
    h('span', { class: 'legend' }, '份量（以原始估算為 1 份）'), h('div', { class: 'chips' }, chips),
    h('div', { class: 'row' }, h('span', { class: 'sub grow' }, '或自填倍數'), h('div', { class: 'mult' }, custom)),
    h('div', { class: 'grid3' }, field('蛋白質 g', macro.p), field('脂肪 g', macro.f), field('碳水 g', macro.c)));
}

/** 編輯器。meal 會被直接修改；onsave 收到驗證過的 meal。 */
export function mealEditor(meal, photo, { onsave, oncancel, saveLabel = '儲存' }) {
  const total = h('div', { class: 'num total' });
  const error = h('p', { class: 'err', role: 'alert' });
  const list = h('div');
  const refresh = () => {
    const t = c.sumItems(meal.items);
    total.replaceChildren(h('b', {}, `合計 ${kcal(t.kcal)} 大卡`), h('span', { class: 'sub' }, `蛋白質 ${Math.round(t.p)}・脂肪 ${Math.round(t.f)}・碳水 ${Math.round(t.c)} 克`));
  };
  const draw = () => {
    list.replaceChildren(...meal.items.map((it) => itemCard(it, refresh, () => { meal.items = meal.items.filter((x) => x !== it); draw(); })));
    refresh();
  };
  const date = h('input', { type: 'date', value: meal.date, max: c.localDate(), onchange: () => { meal.date = date.value; } });
  const time = h('input', { type: 'time', value: meal.time, onchange: () => { meal.time = time.value; } });
  const type = mealSelect(meal.type, { onchange: () => { meal.type = type.value; } });
  const note = h('input', { value: meal.note || '', maxlength: 500, oninput: () => { meal.note = note.value; } });
  const problem = () => {
    if (!c.isDate(meal.date) || meal.date > c.localDate()) return '請選擇今天或更早的日期。';
    if (!c.isTime(meal.time)) return '請選擇時間。';
    return itemsProblem(meal.items);
  };
  const save = btn(saveLabel, async () => {
    error.textContent = problem();
    if (error.textContent) return;
    save.disabled = true;
    meal.items.forEach((i) => { i.name = i.name.trim(); });
    try { await onsave(meal); } catch { error.textContent = '儲存失敗，可能是手機空間不足。內容還在，請清出空間後再試。'; save.disabled = false; }
  }, 'primary grow');
  const fav = btn([icon('star'), '存成常吃餐點'], async () => {
    error.textContent = itemsProblem(meal.items);
    if (error.textContent) return;
    const input = h('input', { value: meal.items.map((i) => i.name).join('、').slice(0, 40), maxlength: 100 });
    if ((await ask('存成常吃餐點', field('名稱', input), [{ label: '儲存', value: 'yes', cls: 'primary' }, { label: '取消', value: '' }])) !== 'yes') return;
    await db.put('favorites', { id: c.newId(), name: input.value.trim() || meal.items[0].name, items: structuredClone(meal.items), updatedAt: new Date().toISOString() });
    toast('已存成常吃餐點');
  }, 'full btn');
  draw();
  return h('div', {}, photo && (photo.before || photo.after) ? card(photoBlock(photo)) : null, estimateInfo(meal),
    list,
    btn([icon('plus'), '新增一項食物'], () => { meal.items.push(c.makeItem()); draw(); list.lastElementChild.querySelector('input').focus(); }, 'full btn'),
    h('div', { class: 'card spaced' }, h('div', { class: 'grid2' }, field('日期', date), field('時間', time)), field('餐別', type), field('備註（可不填）', note)),
    fav,
    h('div', { class: 'sticky' }, total, error, h('div', { class: 'row' }, btn('取消', oncancel), save)));
}
function itemsProblem(items) {
  if (!items.length) return '請至少新增一項食物。';
  for (const it of items) {
    if (!it.name.trim()) return '有食物還沒填名稱。';
    const v = c.itemValues(it);
    if (v.kcal == null) return `「${it.name.trim()}」還沒填熱量。`;
    if (v.kcal > 20000 || (v.g ?? 0) > 50000) return `「${it.name.trim()}」的數字太大，請再確認。`;
  }
  return '';
}
