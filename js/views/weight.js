import * as c from '../calc.js';
import * as db from '../db.js';
import { h, btn, card, field, numInput, readNum, dateLabel, toast, confirmBox } from '../ui.js';
import { weightChart } from '../charts.js';
import { syncGoal } from '../store.js';

let days = 90;

export default async function weight({ render }) {
  const today = c.localDate();
  const list = (await db.all('weights')).sort((a, b) => (a.date < b.date ? -1 : 1));
  const profile = await db.kvGet('profile');
  const date = h('input', { type: 'date', value: today, max: today });
  const kg = numInput('', { step: '0.1', placeholder: list.length ? String(list.at(-1).kg) : '例如 58.5' });
  const error = h('p', { class: 'err', role: 'alert' });
  const save = async () => {
    const v = readNum(kg);
    if (!c.isDate(date.value) || date.value > today) { error.textContent = '請選擇今天或更早的日期。'; return; }
    if (!(v >= 25 && v <= 300)) { error.textContent = '體重請填 25～300 公斤。'; return; }
    const before = c.goalFor(await db.all('goals'), today);
    await db.put('weights', { date: date.value, kg: Math.round(v * 10) / 10, updatedAt: new Date().toISOString() });
    const g = await syncGoal();
    await render();
    toast(g?.target && g.target !== before ? `已儲存，今天起的目標是 ${g.target.toLocaleString()} 大卡` : '已儲存');
  };
  const avgs = c.weightAverages(list);
  const from = days ? c.addDays(today, -days + 1) : '0000';
  const idx = list.findIndex((w) => w.date >= from);
  const shown = idx < 0 ? [] : list.slice(idx);
  return h('div', {}, h('h1', {}, '體重'),
    card(h('div', { class: 'grid2' }, field('日期', date), field('體重（公斤）', kg)), error, btn('儲存', save, 'primary full'), h('p', { class: 'sub spaced' }, '同一天再次儲存會更新當天的數字。')),
    list.length ? card(h('h2', {}, '體重曲線'),
      h('div', { class: 'seg' }, [[30, '30 天'], [90, '90 天'], [0, '全部']].map(([n, l]) => btn(l, () => { days = n; render({ keepScroll: true }); }, '', { 'aria-pressed': String(days === n) }))),
      shown.length ? weightChart(shown, avgs.slice(idx), profile?.targetKg) : h('p', {}, '這段期間沒有體重紀錄。')) : card(h('p', {}, '記下第一筆體重後，這裡會出現曲線。')),
    list.length ? card(h('h2', {}, '紀錄'), h('ul', { class: 'list' }, [...shown].reverse().map((w) => h('li', { class: 'item' },
      h('span', { class: 'grow num' }, dateLabel(w.date)), h('b', { class: 'num' }, `${w.kg.toFixed(1)} 公斤`),
      btn('刪除', async () => {
        if (!(await confirmBox('刪除這筆體重？', `${dateLabel(w.date)}：${w.kg} 公斤`, '刪除', 'danger'))) return;
        await db.del('weights', w.date); await syncGoal(); render({ keepScroll: true });
      }, 'plain danger', { 'aria-label': `刪除 ${w.date} 的體重` }))))) : null);
}
