import * as c from '../calc.js';
import * as db from '../db.js';
import { h, btn, card, kcal, dateLabel, statusBadge, toast } from '../ui.js';
import { advise, byTime, getModel } from '../store.js';
import { mealRow } from './parts.js';

export default async function today({ render }) {
  const date = c.localDate();
  const [meals, goals, lastBackupAt, saved] = await Promise.all([db.all('meals'), db.all('goals'), db.kvGet('lastBackupAt'), db.get('advice', date)]);
  const mine = meals.filter((m) => m.date === date).sort(byTime);
  const photos = await Promise.all(mine.map((m) => db.get('photos', m.id)));
  const target = c.goalFor(goals, date);
  const t = c.sumMeals(mine);
  const status = c.dayStatus({ count: mine.length, kcal: t.kcal, target, isToday: true });
  const avg = c.recentAverage(c.dailyTotals(meals), date);
  const first = meals.reduce((a, m) => (!a || m.date < a ? m.date : a), null);
  const left = target == null ? null : Math.round(target) - Math.round(t.kcal);

  return h('div', {},
    h('div', { class: 'row between wrap' }, h('h1', {}, '今日'), h('span', { class: 'sub num' }, dateLabel(date))),
    c.backupDue({ lastBackupAt, firstRecordDate: first, today: date }) && !db.isDemo()
      ? h('div', { class: 'notice row between' }, h('span', {}, '超過 14 天沒有備份了，花一分鐘存一份吧。'), h('a', { class: 'btn', href: '#/settings/backup' }, '去備份')) : null,
    card(
      h('div', { class: 'row between' }, h('span', { class: 'sub' }, target == null ? '已攝取' : left >= 0 ? '還可以吃' : '比目標多'), statusBadge(status)),
      target == null
        ? [h('div', { class: 'num' }, h('span', { class: 'hero' }, mine.length ? kcal(t.kcal) : '—'), mine.length ? ' 大卡' : ''), h('p', { class: 'sub' }, '目前沒有每日熱量目標。可以到「設定」填寫個人資料，或填入醫師、營養師給的數字。')]
        : [h('div', { class: 'num' }, h('span', { class: 'hero' }, kcal(Math.abs(left))), ' 大卡'),
          h('div', { class: 'meter' }, bar(t.kcal / target)),
          h('div', { class: 'row between num' }, h('span', {}, mine.length ? `已攝取 ${kcal(t.kcal)}` : '今天還沒有記錄'), h('span', {}, `目標 ${kcal(target)}`))],
      h('div', { class: 'stats num' }, [['蛋白質', t.p], ['脂肪', t.f], ['碳水', t.c]].map(([l, v]) => h('div', {}, h('span', { class: 'sub' }, l), h('b', {}, mine.length ? `${Math.round(v)} 克` : '—'))))),
    card(h('h2', {}, '近 7 天平均'),
      avg.days ? h('p', { class: 'num' }, h('b', {}, `${kcal(avg.kcal)} 大卡`), ` ・${avg.days} 天有記錄`) : h('p', {}, '前 7 天還沒有記錄。'),
      h('p', { class: 'sub' }, '計算今天之前的 7 天，只算有記錄的日子。')),
    card(h('h2', {}, '今天吃了什麼'), mine.length ? h('ul', { class: 'list' }, mine.map((m, i) => mealRow(m, photos[i]))) : h('p', { class: 'sub' }, '按下方的「新增」記下第一餐。')),
    adviceCard({ date, mine, t, target, saved, render }));
}
function bar(ratio) {
  const i = h('i');
  i.style.width = `${Math.min(100, ratio * 100)}%`;
  return i;
}

function adviceCard({ date, mine, t, target, saved, render }) {
  const sig = JSON.stringify([target, mine.map((m) => m.items.map((i) => [i.name, Math.round(c.itemValues(i).kcal)]))]);
  const error = h('p', { class: 'err', role: 'alert' });
  const run = async () => {
    b.disabled = true; b.textContent = '正在產生建議…'; error.textContent = '';
    try {
      const model = await getModel();
      const points = await advise({ model, foods: mine.flatMap((m) => m.items.map((i) => ({ 餐別: c.MEAL_TYPES[m.type], 名稱: i.name, 大卡: Math.round(c.itemValues(i).kcal) }))), totals: t, target });
      await db.put('advice', { date, points, sig, model, updatedAt: new Date().toISOString() });
      if (/^#?\/?(today)?$/.test(location.hash)) render({ keepScroll: true }); else toast('今日建議已準備好');
    } catch (e) {
      error.textContent = e.name === 'AIError' ? e.message : '無法產生建議，請稍後再試。';
      b.disabled = false; b.textContent = '再試一次';
    }
  };
  const b = btn(saved ? '內容有更新，重新產生' : '產生今日建議', run, saved ? 'full' : 'primary full', { disabled: !mine.length });
  return card(h('h2', {}, '今日建議'),
    saved ? h('ul', {}, saved.points.map((p) => h('li', {}, p))) : h('p', { class: 'sub' }, mine.length ? '依今天的紀錄給 2～3 點建議，會用掉 1 次 AI 額度。' : '先記錄一餐，就可以產生建議。'),
    !saved || saved.sig !== sig ? b : null, error,
    saved ? h('p', { class: 'sub' }, 'AI 建議僅供參考，不能取代醫師或營養師。') : null);
}
