import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../js/calc.js';

const T = '2026-12-23';
const P = { sex: 'female', birth: '1990-06-15', heightCm: 160, activity: 'light', goal: 'lose', targetKg: 52, adjust: 300 };

test('BMR 與 TDEE 符合 Mifflin-St Jeor', () => {
  assert.equal(c.bmr({ sex: 'female', weightKg: 60, heightCm: 160, age: 36 }), 1259);
  assert.equal(c.bmr({ sex: 'male', weightKg: 60, heightCm: 160, age: 36 }), 1425);
  assert.equal(c.tdee(1000, 'sedentary'), 1200);
  assert.equal(c.tdee(1000, 'light'), 1375);
  assert.equal(c.tdee(1000, 'moderate'), 1550);
  assert.equal(c.tdee(1000, 'high'), 1725);
});
test('年齡以生日當天為界', () => {
  assert.equal(c.ageOn('2000-12-23', T), 26);
  assert.equal(c.ageOn('2000-12-24', T), 25);
});
test('減重、維持、增重目標', () => {
  assert.equal(c.computeGoal(P, 60, T).target, Math.round(1259 * 1.375 - 300));
  assert.equal(c.computeGoal({ ...P, goal: 'maintain' }, 60, T).target, Math.round(1259 * 1.375));
  assert.equal(c.computeGoal({ ...P, goal: 'gain', targetKg: 65 }, 60, T).target, Math.round(1259 * 1.375 + 300));
  assert.equal(c.computeGoal({ ...P, adjust: undefined }, 60, T).target, Math.round(1259 * 1.375 - 300));
});
test('減重最多少 500', () => {
  assert.equal(c.computeGoal({ ...P, activity: 'high', adjust: 900 }, 60, T).target, Math.round(1259 * 1.725 - 500));
  assert.ok(c.validateProfile({ ...P, adjust: 501 }, 60, T).adjust);
});
test('熱量下限：女 1200、男 1500', () => {
  const f = c.computeGoal({ ...P, activity: 'sedentary', adjust: 500 }, 55, T);
  assert.equal(f.target, 1200); assert.ok(f.floorApplied);
  const m = c.computeGoal({ ...P, sex: 'male', activity: 'sedentary', adjust: 500 }, 55, T);
  assert.equal(m.target, 1500);
});
test('下限不低於 TDEE 時會說明', () => {
  const g = c.computeGoal({ ...P, birth: '1946-01-01', heightCm: 145, targetKg: 40, activity: 'sedentary' }, 42, T);
  assert.equal(g.target, 1200);
  assert.ok(g.notes.some((n) => n.includes('可能不會減重')));
});
test('達到目標體重後改用維持熱量', () => {
  const g = c.computeGoal(P, 52, T);
  assert.equal(g.target, Math.round(c.tdee(c.bmr({ sex: 'female', weightKg: 52, heightCm: 160, age: 36 }), 'light')));
});
test('目標體重 BMI 低於 18.5 不接受', () => {
  assert.match(c.validateProfile({ ...P, targetKg: 47 }, 60, T).targetKg, /18\.5/);
  const min = c.minTargetWeight(160);
  assert.equal(min, 47.4);
  assert.equal(c.validateProfile({ ...P, targetKg: min }, 60, T).targetKg, undefined);
  for (let h = 140; h <= 200; h++) assert.ok(c.bmi(c.minTargetWeight(h), h) >= 18.5, `身高 ${h}`);
});
test('懷孕、哺乳、慢性病、未滿 18 歲不自動計算', () => {
  for (const x of [{ pregnant: true }, { breastfeeding: true }, { chronic: true }, { birth: '2008-12-24' }]) {
    const g = c.computeGoal({ ...P, ...x }, 60, T);
    assert.equal(g.target, null); assert.equal(g.source, 'none'); assert.equal(g.reasons.length, 1);
  }
  assert.equal(c.computeGoal({ ...P, birth: '2008-12-23' }, 60, T).source, 'auto');
  const pro = c.computeGoal({ ...P, pregnant: true, proTarget: 2100 }, 60, T);
  assert.equal(pro.target, 2100); assert.equal(pro.source, 'pro');
});
test('歷史日期保留當時目標', () => {
  const g = [{ date: '2026-12-10', target: 1500 }, { date: '2026-12-01', target: 1600 }];
  assert.equal(c.goalFor(g, '2026-12-09'), 1600);
  assert.equal(c.goalFor(g, '2026-12-10'), 1500);
  assert.equal(c.goalFor(g, '2026-11-01'), 1600);
  assert.equal(c.goalFor([], T), null);
});
test('份量永遠從原始值計算，不累積誤差', () => {
  const it = c.makeItem({ name: '白飯', g: 200, kcal: 333, p: 6.1, f: 0.7, c: 77.3 });
  for (let i = 0; i < 500; i++) for (const f of [0.25, 0.75, 1.5, 2, 1 / 3]) c.setFactor(it, f);
  c.setFactor(it, 1);
  assert.deepEqual(c.itemValues(it), { g: 200, kcal: 333, p: 6.1, f: 0.7, c: 77.3 });
  c.setFactor(it, 0.5);
  assert.equal(c.itemValues(it).kcal, 166.5);
  c.setGrams(it, 300);
  assert.equal(it.factor, 1.5); assert.equal(c.itemValues(it).kcal, 499.5);
});
test('修正熱量後再改份量，以修正值換算', () => {
  const it = c.makeItem({ name: '湯', g: 100, kcal: 80, p: 1, f: 1, c: 1 });
  c.setFactor(it, 0.5); c.setNutrient(it, 'kcal', 60);
  assert.equal(c.itemValues(it).kcal, 60);
  c.setFactor(it, 1);
  assert.equal(c.itemValues(it).kcal, 120); assert.equal(c.itemValues(it).g, 100);
});
test('手動項目補克數不改熱量；無效倍數忽略', () => {
  const it = c.makeItem({ name: '餅乾', kcal: 150 });
  c.setGrams(it, 30); assert.equal(c.itemValues(it).kcal, 150);
  for (const bad of [0, -1, NaN, 101]) c.setFactor(it, bad);
  assert.equal(it.factor, 1);
});
test('達標判斷邊界', () => {
  const s = (kcal, o = {}) => c.dayStatus({ count: 1, kcal, target: 1500, isToday: false, ...o });
  assert.equal(s(1349), '偏少'); assert.equal(s(1350), '達標'); assert.equal(s(1650), '達標'); assert.equal(s(1651), '偏多');
  assert.equal(s(1500, { isToday: true }), '進行中');
  assert.equal(s(0, { count: 0 }), '未記錄'); assert.equal(s(0, { count: 0, isToday: true }), '未記錄');
  assert.equal(s(900, { target: null }), '已記錄');
});
const meal = (date, kcal) => ({ date, items: [c.makeItem({ name: 'x', kcal })] });
test('7 天平均只計有記錄的日子，且不含今天', () => {
  const t = c.dailyTotals([meal('2026-12-15', 9999), meal('2026-12-16', 1000), meal('2026-12-20', 1200), meal('2026-12-20', 800), meal(T, 50)]);
  assert.deepEqual(c.recentAverage(t, T), { days: 2, kcal: 1500 });
  assert.deepEqual(c.recentAverage(new Map(), T), { days: 0, kcal: null });
});
test('體重 7 天平均', () => {
  const a = c.weightAverages([{ date: '2026-12-08', kg: 61 }, { date: '2026-12-01', kg: 60 }, { date: '2026-12-07', kg: 62 }]);
  assert.deepEqual(a.map((x) => x.kg), [60, 61, 61.5]);
});
test('日期跨月、跨年、閏年', () => {
  assert.equal(c.addDays('2026-12-31', 1), '2027-01-01'); assert.equal(c.addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(c.daysBetween('2026-12-20', '2027-01-03'), 14);
  assert.equal(c.isDate('2026-02-30'), false); assert.equal(c.isDate('2026-2-3'), false);
});
test('以當地時區切日', () => {
  assert.equal(c.localDate(new Date(2026, 11, 23, 0, 5)), '2026-12-23');
  assert.equal(c.localDate(new Date(2026, 11, 23, 23, 59)), '2026-12-23');
});
test('備份提醒：超過 14 天', () => {
  const at = (d) => new Date(2026, 11, d, 12).toISOString();
  assert.equal(c.backupDue({ lastBackupAt: at(9), today: T }), false);
  assert.equal(c.backupDue({ lastBackupAt: at(8), today: T }), true);
  assert.equal(c.backupDue({ firstRecordDate: '2026-12-01', today: T }), true);
  assert.equal(c.backupDue({ today: T }), false);
});
test('模型平均誤差', () => {
  const r = c.modelErrors([
    { actual: 500, results: [{ model: 'a', kcal: 550 }, { model: 'b', kcal: 400 }] },
    { actual: 1000, results: [{ model: 'a', kcal: 900 }, { model: 'b', kcal: null }] },
    { actual: null, results: [{ model: 'a', kcal: 1 }] },
  ]);
  assert.deepEqual(r[0], { model: 'a', n: 2, kcal: 75, pct: 10 });
  assert.equal(r[1].n, 1); assert.equal(r[1].kcal, 100);
});
