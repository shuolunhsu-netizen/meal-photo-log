// 備份檔的產生、驗證、合併規則與 CSV。純函式，不碰資料庫。
import { MEAL_TYPES, isDate, isTime, itemValues, ACTIVITY } from './calc.js';

export const APP_ID = 'meal-photo-log';
export const VERSION = 1;
export const LISTS = ['meals', 'weights', 'goals', 'favorites', 'advice', 'comparisons'];
export const KEY_OF = { meals: 'id', weights: 'date', goals: 'date', favorites: 'id', advice: 'date', comparisons: 'id' };

/** 只挑出允許的欄位；金鑰存放在另一個資料表，而且這裡也不會被帶出。 */
export function buildBackup(data, { demo = false, now = new Date() } = {}) {
  const out = { app: APP_ID, version: VERSION, demo, exportedAt: now.toISOString(), data: {} };
  for (const k of LISTS) out.data[k] = (data[k] || []).map(CLEAN[k]).filter(Boolean);
  out.data.profile = data.profile ? cleanProfile(data.profile) : null;
  return out;
}

/**
 * 分批產生備份檔內容，格式與 buildBackup 相同。
 * records 是不含照片的紀錄；loadPhotos(ids) 每次只讀一批照片。
 */
export async function* backupChunks(records, loadPhotos, { batch = 25, ...opts } = {}) {
  const { data, ...head } = buildBackup({ ...records, meals: [] }, opts);
  const { meals: _, ...rest } = data;
  yield `${JSON.stringify(head).slice(0, -1)},"data":${JSON.stringify(rest).slice(0, -1)},"meals":[`;
  let first = true;
  for (let i = 0; i < records.meals.length; i += batch) {
    const part = records.meals.slice(i, i + batch);
    const photos = await loadPhotos(part.map((m) => m.id));
    const rows = part.map((m, n) => cleanMeal({ ...m, photo: photos[n] })).filter(Boolean).map((m) => JSON.stringify(m));
    if (!rows.length) continue;
    yield (first ? '' : ',') + rows.join(',');
    first = false;
  }
  yield ']}}';
}

const str = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v, max = 100000) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null);
const id = (v) => (typeof v === 'string' && /^[\w-]{1,80}$/.test(v) ? v : null);
const iso = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : '1970-01-01T00:00:00.000Z');
const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 20).map((x) => x.slice(0, 500)) : []);
const image = (v) => (typeof v === 'string' && v.length < 3e6 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null);

function cleanItem(x) {
  if (!x || typeof x !== 'object' || !x.base || typeof x.base !== 'object') return null;
  const base = {};
  for (const k of ['g', 'kcal', 'p', 'f', 'c']) base[k] = num(x.base[k]);
  const factor = num(x.factor, 100);
  if (base.kcal == null || !factor || !str(x.name)) return null;
  return { id: id(x.id) || 'item', name: str(x.name, 100), base, factor, confidence: ['高', '中', '低'].includes(x.confidence) ? x.confidence : null };
}
function cleanItems(v) {
  if (!Array.isArray(v) || !v.length) return null;
  const items = v.map(cleanItem);
  return items.every(Boolean) ? items : null; // 一項壞掉就整餐不匯入，避免熱量默默變少
}
function cleanMeal(m) {
  if (!m || !id(m.id) || !isDate(m.date) || !isTime(m.time) || !Object.hasOwn(MEAL_TYPES, m.type)) return null;
  const items = cleanItems(m.items);
  if (!items) return null;
  const photo = m.photo && typeof m.photo === 'object' ? { before: image(m.photo.before), after: image(m.photo.after) } : null;
  return {
    id: m.id, date: m.date, time: m.time, type: m.type, items,
    source: ['photo', 'text', 'manual'].includes(m.source) ? m.source : 'manual',
    note: str(m.note, 500), model: str(m.model, 100), low: num(m.low), high: num(m.high),
    confirm: strs(m.confirm), advice: str(m.advice, 500),
    createdAt: iso(m.createdAt), updatedAt: iso(m.updatedAt),
    photo: photo && (photo.before || photo.after) ? photo : null,
  };
}
export function cleanProfile(p) {
  if (!p || typeof p !== 'object' || !['female', 'male'].includes(p.sex) || !isDate(p.birth)
    || !num(p.heightCm, 230) || !Object.hasOwn(ACTIVITY, p.activity)
    || !['lose', 'maintain', 'gain'].includes(p.goal) || !num(p.targetKg, 300)) return null;
  return {
    sex: p.sex, birth: p.birth, heightCm: p.heightCm, activity: p.activity, goal: p.goal, targetKg: p.targetKg,
    adjust: num(p.adjust, 500) ?? 300, pregnant: p.pregnant === true, breastfeeding: p.breastfeeding === true,
    chronic: p.chronic === true, proTarget: num(p.proTarget, 6000),
  };
}
const CLEAN = {
  meals: cleanMeal,
  weights: (w) => (w && isDate(w.date) && w.kg >= 25 && num(w.kg, 300) ? { date: w.date, kg: w.kg, updatedAt: iso(w.updatedAt) } : null),
  goals: (g) => (g && isDate(g.date) && (g.target === null || num(g.target)) ? { date: g.date, target: g.target, source: str(g.source, 10), updatedAt: iso(g.updatedAt) } : null),
  favorites: (f) => {
    const items = f && id(f.id) && str(f.name) ? cleanItems(f.items) : null;
    return items ? { id: f.id, name: str(f.name, 100), items, updatedAt: iso(f.updatedAt) } : null;
  },
  advice: (a) => (a && isDate(a.date) && strs(a.points).length ? { date: a.date, points: strs(a.points), sig: str(a.sig, 20000), model: str(a.model, 100), updatedAt: iso(a.updatedAt) } : null),
  comparisons: (c) => (c && id(c.id) && Array.isArray(c.results)
    ? {
      id: c.id, date: isDate(c.date) ? c.date : '1970-01-01', label: str(c.label, 100), actual: num(c.actual), updatedAt: iso(c.updatedAt),
      results: c.results.slice(0, 2).filter((r) => r && typeof r === 'object').map((r) => ({ model: str(r.model, 100), kcal: num(r.kcal), names: str(r.names, 500), error: str(r.error, 300) })),
    } : null),
};

/** 驗證備份文字。成功：{ ok, data, counts, skipped, demo, exportedAt }；失敗：{ ok:false, message }。 */
export function parseBackup(text) {
  let j;
  try { j = JSON.parse(text); } catch { return { ok: false, message: '這個檔案不是有效的 JSON，可能已損壞或選錯檔案。' }; }
  if (!j || j.app !== APP_ID || !j.data || typeof j.data !== 'object') return { ok: false, message: '這不是本 App 匯出的備份檔。' };
  if (!Number.isInteger(j.version) || j.version < 1) return { ok: false, message: '備份檔缺少版本資訊，無法匯入。' };
  if (j.version > VERSION) return { ok: false, message: '這個備份檔來自較新版本，請先更新 App 再匯入。' };
  const data = {}, counts = {};
  let skipped = 0;
  for (const k of LISTS) {
    const raw = j.data[k] ?? [];
    if (!Array.isArray(raw)) return { ok: false, message: '備份檔內容格式不正確，無法匯入。' };
    const by = new Map();
    for (const r of raw) {
      const c = CLEAN[k](r);
      if (!c) { skipped += 1; continue; }
      by.set(c[KEY_OF[k]], c);
    }
    data[k] = [...by.values()];
    counts[k] = data[k].length;
  }
  data.profile = cleanProfile(j.data.profile);
  if (j.data.profile && !data.profile) skipped += 1;
  return { ok: true, data, counts, skipped, demo: j.demo === true, exportedAt: iso(j.exportedAt) };
}

/** 合併：相同 ID 只留一筆，保留較新的；同日的目標值與個人設定以手機上的為準。changes 是需要寫入的部分。 */
export function mergeData(local, incoming) {
  const out = {}, changes = {}, stats = { added: 0, updated: 0, same: 0 };
  for (const k of LISTS) {
    const key = KEY_OF[k];
    const by = new Map((local[k] || []).map((r) => [r[key], r]));
    changes[k] = [];
    for (const r of incoming[k] || []) {
      const old = by.get(r[key]);
      if (!old) { by.set(r[key], r); changes[k].push(r); stats.added += 1; }
      else if (k !== 'goals' && r.updatedAt > (old.updatedAt || '')) { by.set(r[key], r); changes[k].push(r); stats.updated += 1; }
      else stats.same += 1;
    }
    out[k] = [...by.values()];
  }
  out.profile = local.profile || incoming.profile || null;
  changes.profile = local.profile ? null : incoming.profile || null;
  return { data: out, changes, stats };
}

/* ---------- CSV ---------- */
function cell(v) {
  let s = v == null ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; // 避免試算表把文字當公式執行
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

export function buildCsv(meals) {
  const rows = [['日期', '時間', '餐別', '食物', '克數', '熱量(大卡)', '蛋白質(克)', '脂肪(克)', '碳水(克)', '份量倍數', '信心程度', '備註']];
  const s = [...meals].sort((a, b) => ((a.date + a.time) < (b.date + b.time) ? -1 : 1));
  for (const m of s) {
    for (const it of m.items) {
      const v = itemValues(it);
      rows.push([m.date, m.time, MEAL_TYPES[m.type], it.name, r1(v.g), r1(v.kcal), r1(v.p), r1(v.f), r1(v.c), Math.round(it.factor * 100) / 100, it.confidence, m.note]);
    }
  }
  return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
