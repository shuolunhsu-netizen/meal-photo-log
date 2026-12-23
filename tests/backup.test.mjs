import test from 'node:test';
import assert from 'node:assert/strict';
import { backupChunks, buildBackup, parseBackup, mergeData, buildCsv } from '../js/backup.js';
import { makeItem } from '../js/calc.js';

const meal = (id, o = {}) => ({
  id, date: '2026-12-20', time: '12:10', type: 'lunch', source: 'photo', note: '', model: 'm', low: 1, high: 2, confirm: ['湯'], advice: '好',
  items: [makeItem({ id: 'i1', name: '雞腿便當', g: 500, kcal: 850, p: 35, f: 30, c: 95, confidence: '中' })],
  createdAt: '2026-12-20T04:10:00.000Z', updatedAt: '2026-12-20T04:10:00.000Z',
  photo: { before: 'data:image/jpeg;base64,AAAA', after: null }, ...o,
});
const profile = { sex: 'female', birth: '1990-06-15', heightCm: 160, activity: 'light', goal: 'lose', targetKg: 52, adjust: 300, pregnant: false, breastfeeding: false, chronic: false, proTarget: null };
const data = () => ({
  meals: [meal('m1')], weights: [{ date: '2026-12-20', kg: 60, updatedAt: '2026-12-20T00:00:00.000Z' }],
  goals: [{ date: '2026-12-20', target: 1431, source: 'auto', updatedAt: '2026-12-20T00:00:00.000Z' }],
  favorites: [{ id: 'f1', name: '早餐', items: meal('x').items, updatedAt: '2026-12-20T00:00:00.000Z' }],
  advice: [{ date: '2026-12-20', points: ['多吃菜'], sig: 's', model: 'm', updatedAt: '2026-12-20T00:00:00.000Z' }],
  comparisons: [{ id: 'c1', date: '2026-12-20', label: '', actual: 500, results: [{ model: 'a', kcal: 450, names: '飯', error: '' }], updatedAt: '2026-12-20T00:00:00.000Z' }],
  profile,
});

test('匯出再匯入，內容完全相同', () => {
  const r = parseBackup(JSON.stringify(buildBackup(data())));
  assert.ok(r.ok); assert.equal(r.skipped, 0);
  assert.deepEqual(r.data, data());
});
test('金鑰不會進入備份', () => {
  const d = data();
  const K = 'AIzaSECRET';
  d.apiKey = K; d.secrets = [K]; d.profile = { ...profile, apiKey: K }; d.meals[0].apiKey = K;
  assert.ok(!JSON.stringify(buildBackup(d)).includes(K));
});
test('分批匯出與一次匯出內容相同', async () => {
  const now = new Date();
  for (const n of [0, 1, 25, 60]) {
    const d = data();
    d.meals = Array.from({ length: n }, (_, i) => meal(`m${i}`, i % 3 ? {} : { photo: null }));
    const photos = new Map(d.meals.map((m) => [m.id, m.photo]));
    const light = { ...d, apiKey: 'AIzaSECRET', meals: d.meals.map(({ photo, ...m }) => m) };
    let most = 0, text = '';
    for await (const t of backupChunks(light, async (ids) => { most = Math.max(most, ids.length); return ids.map((i) => photos.get(i)); }, { now })) text += t;
    assert.deepEqual(JSON.parse(text), buildBackup(d, { now }), String(n));
    assert.ok(most <= 25); assert.ok(!text.includes('AIzaSECRET'));
    assert.equal(parseBackup(text).counts.meals, n);
  }
});
test('合併只列出需要寫入的紀錄', () => {
  const local = data(); local.meals[0].photo = undefined;
  const inc = data(); inc.meals.push(meal('m2'));
  const { changes } = mergeData(local, inc);
  assert.deepEqual(changes.meals.map((m) => m.id), ['m2']);
  assert.equal(changes.weights.length, 0); assert.equal(changes.profile, null);
  assert.deepEqual(mergeData({}, inc).changes.profile, profile);
});
test('拒絕錯誤檔案', () => {
  for (const t of ['{', '[]', 'null', '{"app":"other","version":1,"data":{}}', '{"app":"meal-photo-log","version":99,"data":{}}', '{"app":"meal-photo-log","version":1,"data":{"meals":5}}']) {
    const r = parseBackup(t); assert.equal(r.ok, false, t); assert.ok(r.message);
  }
});
test('壞掉的紀錄會略過並計數，惡意圖片會移除', () => {
  const b = buildBackup(data());
  b.data.meals.push({ id: 'bad' }, meal('m2', { type: 'constructor' }), meal('m3', { items: [{ name: 'x' }] }), meal('m4', { photo: { before: 'javascript:alert(1)' } }));
  const r = parseBackup(JSON.stringify(b));
  assert.equal(r.counts.meals, 2); assert.equal(r.skipped, 3);
  assert.equal(r.data.meals.find((m) => m.id === 'm4').photo, null);
});
test('合併：ID 不重複，保留較新版本', () => {
  const local = data();
  const inc = data();
  inc.meals = [meal('m1', { note: '新', updatedAt: '2026-12-21T00:00:00.000Z' }), meal('m2')];
  inc.goals[0].target = 9;
  const { data: out, stats } = mergeData(local, inc);
  assert.equal(out.meals.length, 2); assert.equal(out.meals[0].note, '新'); assert.equal(out.goals[0].target, 1431);
  assert.equal(stats.added, 1); assert.equal(stats.updated, 1);
  const again = mergeData(out, inc);
  assert.equal(again.stats.added, 0); assert.equal(again.stats.updated, 0); assert.equal(again.data.meals.length, 2);
});
test('合併：手機上較新的不會被舊備份蓋掉', () => {
  const local = data(); local.meals[0].note = '手機'; local.meals[0].updatedAt = '2026-12-22T00:00:00.000Z';
  assert.equal(mergeData(local, data()).data.meals[0].note, '手機');
});
test('示範備份有標記', () => {
  assert.equal(parseBackup(JSON.stringify(buildBackup(data(), { demo: true }))).demo, true);
});
test('CSV：逸出、份量換算、防公式', () => {
  const m = meal('m1', { note: '加辣,"多"' });
  m.items[0].factor = 0.5; m.items.push(makeItem({ name: '=1+1', kcal: 10 }));
  const lines = buildCsv([m]).split('\r\n');
  assert.equal(lines[0][0], '\ufeff');
  assert.equal(lines[1], '2026-12-20,12:10,午餐,雞腿便當,250,425,17.5,15,47.5,0.5,中,"加辣,""多"""');
  assert.ok(lines[2].includes("'=1+1"));
});
