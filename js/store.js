// 各頁共用的資料操作。
import * as db from './db.js';
import * as ai from './ai.js';
import { computeGoal, localDate, localTime, newId } from './calc.js';
import { demoAdvice, demoEstimate } from './demo.js';

export async function currentWeight() {
  const today = localDate();
  const w = (await db.all('weights')).filter((x) => x.date <= today).sort((a, b) => (a.date < b.date ? 1 : -1));
  return w[0]?.kg ?? null;
}
/** 重算目標；有變動時只新增「今天起」的紀錄，過去日期的目標不變。 */
export async function syncGoal() {
  const profile = await db.kvGet('profile');
  const kg = await currentWeight();
  if (!profile || !kg) return null;
  const today = localDate();
  const g = computeGoal(profile, kg, today);
  const goals = (await db.all('goals')).filter((x) => x.date <= today).sort((a, b) => (a.date < b.date ? 1 : -1));
  if ((goals[0]?.target ?? null) !== g.target) await db.put('goals', { date: today, target: g.target, source: g.source, updatedAt: new Date().toISOString() });
  return g;
}
export const getModel = async () => (await db.kvGet('model')) || ai.DEFAULT_MODEL;
export const setModel = (m) => db.kvSet('model', m);
export const otherModel = (m) => ai.MODELS.find((x) => x !== m);

export async function estimate(input, signal) {
  if (db.isDemo()) {
    const r = await demoEstimate(input, { signal });
    if (signal?.aborted) throw new ai.AIError('cancelled', '已取消估算，照片和內容都還在。');
    return r;
  }
  return ai.estimateMeal(input, { key: await db.getKey(), signal });
}
export async function advise(input) {
  return db.isDemo() ? demoAdvice(input) : ai.dayAdvice(input, { key: await db.getKey() });
}

export async function copyToToday(meal) {
  const now = new Date();
  const copy = { ...structuredClone(meal), id: newId(), date: localDate(now), time: localTime(now), createdAt: now.toISOString(), updatedAt: now.toISOString() };
  await db.saveMeal(copy, await db.get('photos', meal.id));
  return copy;
}
export const byTime = (a, b) => ((a.date + a.time) < (b.date + b.time) ? -1 : 1);
