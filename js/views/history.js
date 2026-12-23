import * as c from '../calc.js';
import * as db from '../db.js';
import { h, btn, card, field, icon, dateLabel, kcal, statusBadge } from '../ui.js';
import { calorieChart } from '../charts.js';
import { byTime } from '../store.js';
import { mealRow } from './parts.js';

const st = { mode: 'day', date: null, q: '', searching: false };

export default async function history({ arg, render }) {
  const today = c.localDate();
  if (arg && c.isDate(arg)) { st.mode = 'day'; st.date = arg; st.searching = false; window.history.replaceState(null, '', '#/history'); }
  st.date = st.date && st.date <= today ? st.date : today;
  const [meals, goals] = await Promise.all([db.all('meals'), db.all('goals')]);
  meals.sort(byTime);
  const redraw = () => render({ keepScroll: true });
  const head = h('div', { class: 'row between' }, h('h1', {}, '歷史'), btn(st.searching ? '關閉搜尋' : '搜尋', () => { st.searching = !st.searching; render(); }, 'plain'));
  if (st.searching) return h('div', {}, head, search(meals));

  const totals = c.dailyTotals(meals);
  const info = (date) => {
    const t = totals.get(date), target = c.goalFor(goals, date);
    return { date, kcal: t ? t.kcal : null, target, status: c.dayStatus({ count: t?.count ?? 0, kcal: t?.kcal ?? 0, target, isToday: date === today }) };
  };
  const [from, to, title] = range(st.mode, st.date);
  const move = (dir) => {
    if (st.mode === 'month') { const d = c.parseDate(st.date); st.date = c.localDate(new Date(d.getFullYear(), d.getMonth() + dir, 1)); }
    else st.date = c.addDays(st.date, dir * (st.mode === 'week' ? 7 : 1));
    if (st.date > today) st.date = today;
    redraw();
  };
  const nav = h('div', { class: 'row between' }, btn(icon('left'), () => move(-1), 'plain', { 'aria-label': '往前' }), h('b', { class: 'num' }, title),
    btn(icon('right'), () => move(1), 'plain', { 'aria-label': '往後', disabled: to >= today }));
  const seg = h('div', { class: 'seg' }, [['day', '日'], ['week', '週'], ['month', '月']].map(([k, l]) => btn(l, () => { st.mode = k; redraw(); }, '', { 'aria-pressed': String(st.mode === k) })));
  return h('div', {}, head, seg, card(nav, st.mode === 'day' ? await day(info(st.date), meals, totals) : period(from, to, today, info, totals, render)));
}

function range(mode, date) {
  if (mode === 'day') return [date, date, dateLabel(date)];
  const d = c.parseDate(date);
  if (mode === 'week') {
    const a = c.addDays(date, -((d.getDay() + 6) % 7)); // 週一開始
    return [a, c.addDays(a, 6), `${a} ～ ${c.addDays(a, 6).slice(5)}`];
  }
  return [c.localDate(new Date(d.getFullYear(), d.getMonth(), 1)), c.localDate(new Date(d.getFullYear(), d.getMonth() + 1, 0)), date.slice(0, 7)];
}

async function day(d, meals, totals) {
  const mine = meals.filter((m) => m.date === d.date);
  const photos = await Promise.all(mine.map((m) => db.get('photos', m.id)));
  const t = totals.get(d.date);
  return h('div', {}, h('div', { class: 'row between' }, h('span', { class: 'num' }, t ? h('b', {}, `${kcal(t.kcal)} 大卡`) : '這天沒有記錄', d.target ? ` ／ 目標 ${kcal(d.target)}` : ''), statusBadge(d.status)),
    t ? h('p', { class: 'sub num' }, `蛋白質 ${Math.round(t.p)}・脂肪 ${Math.round(t.f)}・碳水 ${Math.round(t.c)} 克`) : null,
    h('ul', { class: 'list' }, mine.map((m, i) => mealRow(m, photos[i]))));
}

function period(from, to, today, info, totals, render) {
  const days = [];
  for (let d = from; d <= to; d = c.addDays(d, 1)) {
    const n = c.parseDate(d).getDate(), week = to === c.addDays(from, 6);
    const x = info(d);
    if (d > today) { x.target = null; x.status = '尚未到來'; }
    days.push({ ...x, label: week ? '日一二三四五六'[c.parseDate(d).getDay()] : (n === 1 || n % 5 === 0) && n !== 30 ? String(n) : '' });
  }
  const avg = c.averageKcal(totals, from, to >= today ? c.addDays(today, -1) : to);
  return h('div', {}, calorieChart(days),
    h('p', { class: 'num' }, avg.days ? [h('b', {}, `平均 ${kcal(avg.kcal)} 大卡`), `・${avg.days} 天有記錄${to >= today ? '（不含今天）' : ''}`] : '這段期間還沒有完整一天的記錄。'),
    h('ul', { class: 'list' }, days.filter((d) => d.date <= today).reverse().map((d) => h('li', {},
      btn([h('span', { class: 'grow num' }, dateLabel(d.date)), h('span', { class: 'num' }, d.kcal == null ? '' : `${kcal(d.kcal)} 大卡`), statusBadge(d.status)], () => { st.mode = 'day'; st.date = d.date; render(); }, 'item')))));
}

function search(meals) {
  const out = h('div');
  const q = h('input', { type: 'search', value: st.q, placeholder: '例如：便當', oninput: () => { st.q = q.value; run(); } });
  const from = h('input', { type: 'date', value: st.from || '', onchange: () => { st.from = from.value; run(); } });
  const to = h('input', { type: 'date', value: st.to || '', onchange: () => { st.to = to.value; run(); } });
  let n = 0;
  async function run() {
    const my = ++n, k = st.q.trim().toLowerCase();
    if (!k && !st.from && !st.to) { out.replaceChildren(h('p', { class: 'sub' }, '輸入食物名稱，或選擇日期。')); return; }
    const hit = meals.filter((m) => (!st.from || m.date >= st.from) && (!st.to || m.date <= st.to) && (!k || m.items.some((i) => i.name.toLowerCase().includes(k)))).reverse();
    const shown = hit.slice(0, 100);
    const photos = await Promise.all(shown.map((m) => db.get('photos', m.id)));
    if (my !== n) return;
    out.replaceChildren(card(h('p', { class: 'sub num' }, hit.length ? `找到 ${hit.length} 筆${hit.length > 100 ? '，顯示最近 100 筆' : ''}` : '沒有符合的紀錄'),
      h('ul', { class: 'list' }, shown.map((m, i) => mealRow(m, photos[i], true)))));
  }
  run();
  return h('div', {}, card(field('食物名稱', q), h('div', { class: 'grid2' }, field('從', from), field('到', to))), out);
}
