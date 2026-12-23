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

/** 讀出全部文字紀錄。照片另外用 photosFor 分批讀，避免一次占滿記憶體。 */
export async function readRecords() {
  const out = {};
  for (const k of LISTS) out[k] = await all(k);
  out.profile = await kvGet('profile');
  return out;
}
export const count = (store) => wait(db.transaction(store).objectStore(store).count());
/** 讀取指定餐點的照片，回傳順序與 ids 相同，沒有照片的為 null。 */
export async function photosFor(ids) {
  const s = db.transaction('photos').objectStore('photos');
  const rows = await Promise.all(ids.map((id) => wait(s.get(id))));
  return rows.map((p) => (p ? { before: p.before, after: p.after } : null));
}
/** 合併匯入用：只寫入有變動的紀錄，其餘紀錄與照片完全不動。單一交易，失敗時全部不寫。 */
export async function applyChanges(changes) {
  const tx = db.transaction([...LISTS, 'photos', 'kv'], 'readwrite');
  for (const k of LISTS) if (k !== 'meals') for (const r of changes[k]) tx.objectStore(k).put(r);
  putMeals(tx, changes.meals);
  if (changes.profile) tx.objectStore('kv').put({ key: 'profile', value: changes.profile });
  await done(tx);
}
function putMeals(tx, meals) {
  for (const { photo, ...meal } of meals) {
    tx.objectStore('meals').put(meal);
    if (photo) tx.objectStore('photos').put({ id: meal.id, ...photo });
    else tx.objectStore('photos').delete(meal.id);
  }
}
/** 取代匯入用：單一交易內清空並寫入，失敗時原資料不變。 */
export async function writeAll(data) {
  const tx = db.transaction([...LISTS, 'photos', 'kv'], 'readwrite');
  for (const k of LISTS) {
    const s = tx.objectStore(k);
    s.clear();
    if (k !== 'meals') for (const r of data[k]) s.put(r);
  }
  tx.objectStore('photos').clear();
  putMeals(tx, data.meals);
  if (data.profile) tx.objectStore('kv').put({ key: 'profile', value: data.profile });
  await done(tx);
}
