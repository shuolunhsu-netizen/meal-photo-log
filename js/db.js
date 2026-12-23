// IndexedDB 存取。正式資料與示範資料使用兩個不同的資料庫。
import { LISTS } from './backup.js';

const DB_NAME = 'meal-photo-log';
const DEMO_DB = 'meal-photo-log-demo';
const DEMO_FLAG = 'meal-photo-log-demo-mode';
const STORES = {
  meals: 'id', photos: 'id', weights: 'date', goals: 'date', favorites: 'id', advice: 'date', comparisons: 'id',
  kv: 'key',
  secrets: 'key', // 只放 API 金鑰；備份功能不會讀這個資料表
};

let db = null;
export const isDemo = () => localStorage.getItem(DEMO_FLAG) === '1';
export const setDemoFlag = (on) => (on ? localStorage.setItem(DEMO_FLAG, '1') : localStorage.removeItem(DEMO_FLAG));

const done = (tx) => new Promise((ok, no) => {
  tx.oncomplete = () => ok();
  tx.onerror = tx.onabort = () => no(tx.error || new Error('資料庫寫入失敗'));
});
const wait = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });

export async function open() {
  const req = indexedDB.open(isDemo() ? DEMO_DB : DB_NAME, 1);
  req.onupgradeneeded = () => {
    for (const [name, keyPath] of Object.entries(STORES)) {
      if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath });
    }
  };
  db = await wait(req);
  db.onversionchange = () => db.close();
}
export async function deleteDemo() {
  db?.close();
  await wait(indexedDB.deleteDatabase(DEMO_DB));
}

export const all = (store) => wait(db.transaction(store).objectStore(store).getAll());
export const get = (store, key) => wait(db.transaction(store).objectStore(store).get(key));
export async function put(store, value) {
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  await done(tx);
}
export async function del(store, key) {
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await done(tx);
}
export const kvGet = async (key, fallback = null) => (await get('kv', key))?.value ?? fallback;
export const kvSet = (key, value) => put('kv', { key, value });

export const getKey = async () => (await get('secrets', 'gemini'))?.value || '';
export const setKey = (value) => put('secrets', { key: 'gemini', value });
export const deleteKey = () => del('secrets', 'gemini');

/** 餐點與照片一起寫入：要嘛都成功，要嘛都不寫。 */
export async function saveMeal(meal, photo) {
  const tx = db.transaction(['meals', 'photos'], 'readwrite');
  tx.objectStore('meals').put(meal);
  if (photo && (photo.before || photo.after)) tx.objectStore('photos').put({ id: meal.id, before: photo.before || null, after: photo.after || null });
  await done(tx);
}
export async function deleteMeal(id) {
  const tx = db.transaction(['meals', 'photos'], 'readwrite');
  tx.objectStore('meals').delete(id);
  tx.objectStore('photos').delete(id);
  await done(tx);
}

/** 備份用：讀出全部資料（照片併回餐點）。 */
export async function readAll() {
  const out = {};
  for (const k of LISTS) out[k] = await all(k);
  const photos = new Map((await all('photos')).map((p) => [p.id, p]));
  out.meals = out.meals.map((m) => {
    const p = photos.get(m.id);
    return { ...m, photo: p ? { before: p.before, after: p.after } : null };
  });
  out.profile = await kvGet('profile');
  return out;
}
/** 匯入用：單一交易內清空並寫入，失敗時原資料不變。 */
export async function writeAll(data) {
  const tx = db.transaction([...LISTS, 'photos', 'kv'], 'readwrite');
  for (const k of LISTS) {
    const s = tx.objectStore(k);
    s.clear();
    if (k !== 'meals') for (const r of data[k]) s.put(r);
  }
  const photos = tx.objectStore('photos');
  photos.clear();
  for (const { photo, ...meal } of data.meals) {
    tx.objectStore('meals').put(meal);
    if (photo) photos.put({ id: meal.id, ...photo });
  }
  if (data.profile) tx.objectStore('kv').put({ key: 'profile', value: data.profile });
  await done(tx);
}
