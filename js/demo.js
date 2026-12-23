// 示範模式：假資料與假的 AI 回應。只寫入示範資料庫，不連網。
import { addDays, computeGoal, localDate, makeItem, newId } from './calc.js';
import * as db from './db.js';

const FOODS = {
  breakfast: [[['鮪魚蛋餅', 150, 330, 14, 17, 30], ['無糖豆漿', 400, 140, 14, 7, 6]], [['地瓜', 180, 220, 3, 0.4, 52], ['茶葉蛋', 55, 75, 7, 5, 1]]],
  lunch: [[['雞腿便當', 550, 780, 38, 28, 92]], [['牛肉湯麵', 600, 560, 28, 16, 74], ['燙青菜', 120, 60, 2, 4, 5]]],
  dinner: [[['滷肉飯', 250, 450, 13, 19, 56], ['貢丸湯', 300, 130, 8, 9, 4]], [['鮭魚', 120, 250, 25, 16, 0], ['白飯', 160, 270, 5, 0.5, 60], ['炒高麗菜', 150, 90, 2, 6, 8]]],
  snack: [[['珍珠奶茶（微糖）', 500, 330, 3, 9, 60]], [['香蕉', 120, 105, 1.3, 0.4, 27]]],
};
const TIMES = { breakfast: '08:10', lunch: '12:20', dinner: '18:40', snack: '15:30' };
const toItem = ([name, g, kcal, p, f, c]) => makeItem({ name, g, kcal, p, f, c, confidence: '中' });

export async function seedDemo() {
  const today = localDate();
  const now = new Date().toISOString();
  const profile = { sex: 'female', birth: '1990-05-20', heightCm: 160, activity: 'light', goal: 'lose', targetKg: 54, adjust: 300, pregnant: false, breastfeeding: false, chronic: false, proTarget: null };
  await db.kvSet('profile', profile);
  await db.kvSet('onboarded', true);
  for (let i = 45; i >= 0; i--) {
    const date = addDays(today, -i);
    if (i % 3 === 0) await db.put('weights', { date, kg: Math.round((59.6 + i * 0.045 + Math.sin(i) * 0.35) * 10) / 10, updatedAt: now });
    if (i % 15 === 0) {
      const g = computeGoal(profile, 59.6 + i * 0.045, date);
      await db.put('goals', { date, target: g.target, source: g.source, updatedAt: now });
    }
    if (i % 9 === 4) continue; // 刻意留幾天沒有記錄
    for (const type of i === 0 ? ['breakfast', 'lunch'] : ['breakfast', 'lunch', 'dinner', ...(i % 2 ? ['snack'] : [])]) {
      const items = FOODS[type][(i + type.length) % 2].map(toItem);
      await db.saveMeal({ id: newId(), date, time: TIMES[type], type, items, source: 'manual', note: '', model: '', low: null, high: null, confirm: [], advice: '', createdAt: now, updatedAt: now }, null);
    }
  }
  await db.put('favorites', { id: newId(), name: '早餐店組合', items: FOODS.breakfast[0].map(toItem), updatedAt: now });
}

const pause = (signal) => new Promise((ok) => { const t = setTimeout(ok, 900); signal?.addEventListener('abort', () => { clearTimeout(t); ok(); }); });

export async function demoEstimate({ model, text }, { signal } = {}) {
  await pause(signal);
  const k = model === 'gemini-4-hydrogen' ? 1.12 : 1;
  const n = (v) => Math.round(v * k);
  return {
    items: [
      { name: text ? `${text.slice(0, 20)}（示範）` : '滷雞腿（示範）', g: n(150), kcal: n(290), p: n(28), f: n(18), c: n(4), confidence: '高' },
      { name: '白飯（示範）', g: n(200), kcal: n(336), p: n(6), f: 1, c: n(74), confidence: '中' },
      { name: '炒青菜（示範）', g: n(120), kcal: n(85), p: 2, f: n(6), c: n(6), confidence: '低' },
    ],
    low: n(620), high: n(820),
    confirm: ['青菜的用油量看不出來', '滷汁有沒有淋在飯上？'],
    advice: '這餐蛋白質很充足，下一餐可以多配一份蔬菜或豆腐。（示範內容）',
  };
}
export async function demoAdvice() {
  await pause();
  return ['今天的蛋白質來源不錯，晚餐可以選魚或豆腐，搭配半碗到一碗飯。（示範內容）', '蔬菜還可以再多一點，例如加一份燙青菜，醬料另外放。（示範內容）'];
}
