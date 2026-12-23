// 純計算函式：不碰畫面、不碰資料庫，可直接在 Node 測試。

export const ACTIVITY = {
  sedentary: { label: '久坐（幾乎不運動）', factor: 1.2 },
  light: { label: '輕度（每週運動 1～3 天）', factor: 1.375 },
  moderate: { label: '中度（每週運動 3～5 天）', factor: 1.55 },
  high: { label: '高度（每週運動 6～7 天）', factor: 1.725 },
};
export const FLOOR = { female: 1200, male: 1500 };
export const MIN_BMI = 18.5;
export const MAX_DEFICIT = 500;
export const DEFAULT_ADJUST = 300;
export const MEAL_TYPES = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', snack: '點心' };
export const PORTIONS = [
  { label: '1/4', value: 0.25 }, { label: '1/2', value: 0.5 }, { label: '3/4', value: 0.75 },
  { label: '1', value: 1 }, { label: '1.5', value: 1.5 }, { label: '2', value: 2 },
];

/* ---------- 日期（一律使用手機當地時區） ---------- */
const pad = (n) => String(n).padStart(2, '0');

export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function localTime(d = new Date()) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function isDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && localDate(parseDate(s)) === s;
}
export function isTime(s) {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}
export function addDays(s, n) {
  const d = parseDate(s);
  return localDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}
export function daysBetween(a, b) {
  const utc = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((utc(b) - utc(a)) / 86400000);
}
export function ageOn(birth, today) {
  const [by, bm, bd] = birth.split('-').map(Number);
  const [y, m, d] = today.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}
export function guessMealType(time) {
  if (time >= '05:00' && time < '10:30') return 'breakfast';
  if (time >= '10:30' && time < '14:00') return 'lunch';
  if (time >= '17:00' && time < '21:00') return 'dinner';
  return 'snack';
}

/* ---------- 每日熱量 ---------- */
export function bmr({ sex, weightKg, heightCm, age }) {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
}
export function tdee(bmrValue, activity) {
  return bmrValue * ACTIVITY[activity].factor;
}
export function bmi(weightKg, heightCm) {
  return weightKg / (heightCm / 100) ** 2;
}
export function minTargetWeight(heightCm) {
  // 無條件進位到 0.1 公斤，確保建議值本身不會低於 18.5
  return Math.ceil(MIN_BMI * (heightCm / 100) ** 2 * 10 - 1e-9) / 10;
}

/** 檢查個人資料，回傳 { 欄位: 錯誤訊息 }；沒有錯誤時為空物件。 */
export function validateProfile(p, weightKg, today) {
  const e = {};
  const inRange = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  if (!['female', 'male'].includes(p.sex)) e.sex = '請選擇性別。';
  if (!isDate(p.birth) || p.birth > today || ageOn(p.birth, today) > 120) e.birth = '請填寫正確的出生年月日。';
  if (!inRange(p.heightCm, 100, 230)) e.heightCm = '身高請填 100～230 公分。';
  if (!inRange(weightKg, 25, 300)) e.weightKg = '體重請填 25～300 公斤。';
  if (!ACTIVITY[p.activity]) e.activity = '請選擇活動量。';
  if (!['lose', 'maintain', 'gain'].includes(p.goal)) e.goal = '請選擇目標。';
  if (!inRange(p.targetKg, 25, 300)) {
    e.targetKg = '目標體重請填 25～300 公斤。';
  } else if (!e.heightCm && bmi(p.targetKg, p.heightCm) < MIN_BMI) {
    e.targetKg = `這個目標體重換算 BMI 是 ${(Math.floor(bmi(p.targetKg, p.heightCm) * 10) / 10).toFixed(1)}，低於健康範圍下限 18.5，`
      + `體重過輕可能影響健康，因此無法設定。以你的身高，請填 ${minTargetWeight(p.heightCm)} 公斤以上。`;
  } else if (!e.weightKg && p.goal === 'lose' && p.targetKg >= weightKg) {
    e.targetKg = '目標是減重時，目標體重要低於目前體重。';
  } else if (!e.weightKg && p.goal === 'gain' && p.targetKg <= weightKg) {
    e.targetKg = '目標是增重時，目標體重要高於目前體重。';
  }
  if (p.goal !== 'maintain' && !inRange(p.adjust, 0, MAX_DEFICIT)) e.adjust = `每日調整請填 0～${MAX_DEFICIT} 大卡。`;
  if (p.proTarget != null && !inRange(p.proTarget, 800, 6000)) e.proTarget = '請填 800～6000 大卡，或先留空。';
  return e;
}

/** 需要由專業人員決定熱量的原因；空陣列表示可以自動計算。 */
export function specialReasons(p, today) {
  const r = [];
  if (p.pregnant) r.push('懷孕');
  if (p.breastfeeding) r.push('哺乳');
  if (p.chronic) r.push('慢性病');
  if (isDate(p.birth) && ageOn(p.birth, today) < 18) r.push('未滿 18 歲');
  return r;
}

export function computeGoal(p, weightKg, today) {
  const b = bmr({ sex: p.sex, weightKg, heightCm: p.heightCm, age: ageOn(p.birth, today) });
  const t = tdee(b, p.activity);
  const out = { bmr: Math.round(b), tdee: Math.round(t), reasons: specialReasons(p, today), notes: [], floorApplied: false };
  if (out.reasons.length) {
    out.target = p.proTarget ?? null;
    out.source = p.proTarget != null ? 'pro' : 'none';
    return out;
  }
  let adjust = 0;
  const amount = Math.min(Math.max(p.adjust ?? DEFAULT_ADJUST, 0), MAX_DEFICIT);
  if (p.goal === 'lose') {
    if (weightKg > p.targetKg) adjust = -amount;
    else out.notes.push('已達到目標體重，目前以維持體重的熱量計算。');
  } else if (p.goal === 'gain') {
    if (weightKg < p.targetKg) adjust = amount;
    else out.notes.push('已達到目標體重，目前以維持體重的熱量計算。');
  }
  const floor = FLOOR[p.sex];
  let target = Math.round(t + adjust);
  if (target < floor) {
    target = floor;
    out.floorApplied = true;
    out.notes.push(`計算結果低於每日 ${floor} 大卡的安全下限，已改用 ${floor} 大卡。`);
    if (floor >= t && p.goal === 'lose') out.notes.push('這個數字不低於你的每日消耗，可能不會減重；想減重請諮詢醫師或營養師。');
  }
  out.target = target;
  out.source = 'auto';
  return out;
}

/** 目標值紀錄（依生效日）：取當天或之前最近一筆；更早的日子用第一筆。 */
export function goalFor(goals, date) {
  if (!goals.length) return null;
  const s = [...goals].sort((a, b) => (a.date < b.date ? -1 : 1));
  let hit = s[0];
  for (const g of s) if (g.date <= date) hit = g;
  return hit.target ?? null;
}

/* ---------- 份量：永遠是「原始估算值 × 倍數」 ---------- */
const FIELDS = ['g', 'kcal', 'p', 'f', 'c'];

export function makeItem(v = {}) {
  const base = {};
  for (const k of FIELDS) base[k] = Number.isFinite(v[k]) ? v[k] : null;
  return { id: v.id || newId(), name: v.name || '', base, factor: 1, confidence: v.confidence || null };
}
export function itemValues(item) {
  const o = {};
  for (const k of FIELDS) o[k] = item.base[k] == null ? null : item.base[k] * item.factor;
  return o;
}
export function setFactor(item, factor) {
  if (Number.isFinite(factor) && factor > 0 && factor <= 100) item.factor = factor;
  return item;
}
/** 改克數：有原始克數時換算成倍數；沒有時只補上克數，不影響熱量。 */
export function setGrams(item, g) {
  if (!Number.isFinite(g) || g <= 0) return item;
  if (item.base.g > 0) item.factor = g / item.base.g;
  else item.base.g = g / item.factor;
  return item;
}
/** 直接修正熱量或營養素：回寫到原始值，之後換算份量仍以修正後的值為準。 */
export function setNutrient(item, key, value) {
  item.base[key] = Number.isFinite(value) && value >= 0 ? value / item.factor : null;
  return item;
}

/* ---------- 加總、狀態、平均 ---------- */
export function sumItems(items) {
  const t = { kcal: 0, p: 0, f: 0, c: 0 };
  for (const it of items) {
    const v = itemValues(it);
    for (const k of Object.keys(t)) t[k] += v[k] ?? 0;
  }
  return t;
}
export function sumMeals(meals) {
  return sumItems(meals.flatMap((m) => m.items));
}
export function dayStatus({ count, kcal, target, isToday }) {
  if (!count) return '未記錄';
  if (isToday) return '進行中';
  if (!target) return '已記錄';
  const k = Math.round(kcal);
  if (k * 10 < target * 9) return '偏少';
  if (k * 10 > target * 11) return '偏多';
  return '達標';
}
/** 每日加總：只包含有紀錄的日子。 */
export function dailyTotals(meals) {
  const by = new Map();
  for (const m of meals) {
    if (!by.has(m.date)) by.set(m.date, []);
    by.get(m.date).push(m);
  }
  const out = new Map();
  for (const [d, list] of by) out.set(d, { ...sumMeals(list), count: list.length });
  return out;
}
/** 從 from 到 to（含）的平均，只計有記錄的日子。 */
export function averageKcal(totals, from, to) {
  let sum = 0, days = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const t = totals.get(d);
    if (t) { sum += t.kcal; days += 1; }
  }
  return { days, kcal: days ? sum / days : null };
}
/** 今天之前的 7 天；今天還沒結束，不列入以免拉低平均。 */
export function recentAverage(totals, today) {
  return averageKcal(totals, addDays(today, -7), addDays(today, -1));
}
/** 體重 7 天移動平均：每個量測日往前含當天共 7 天內的量測值平均。 */
export function weightAverages(weights) {
  const s = [...weights].sort((a, b) => (a.date < b.date ? -1 : 1));
  return s.map((w) => {
    const from = addDays(w.date, -6);
    const win = s.filter((x) => x.date >= from && x.date <= w.date);
    return { date: w.date, kg: win.reduce((a, x) => a + x.kg, 0) / win.length };
  });
}

/* ---------- 模型比較 ---------- */
export function modelErrors(comparisons) {
  const by = new Map();
  for (const c of comparisons) {
    if (!(c.actual > 0)) continue;
    for (const r of c.results) {
      if (!Number.isFinite(r.kcal)) continue;
      if (!by.has(r.model)) by.set(r.model, { n: 0, abs: 0, pct: 0 });
      const s = by.get(r.model);
      const diff = Math.abs(r.kcal - c.actual);
      s.n += 1; s.abs += diff; s.pct += diff / c.actual;
    }
  }
  return [...by].map(([model, s]) => ({ model, n: s.n, kcal: s.abs / s.n, pct: (s.pct / s.n) * 100 }));
}

export function backupDue({ lastBackupAt, firstRecordDate, today }) {
  const from = lastBackupAt ? localDate(new Date(lastBackupAt)) : firstRecordDate;
  return !!from && daysBetween(from, today) > 14;
}

export function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
