import * as c from '../calc.js';
import * as db from '../db.js';
import { h, btn, card, icon, field, mealSelect, filePick, toast, confirmBox, kcal } from '../ui.js';
import { estimate, getModel, otherModel, setModel } from '../store.js';
import { preparePhoto } from '../photo.js';
import { mealEditor } from './parts.js';

// 草稿放在模組層級：切換分頁或 AI 失敗時，照片與文字都會保留。
let draft = null; // { step, mode, text, type, before, after, meal, error }

const blank = (source) => {
  const now = new Date(), time = c.localTime(now);
  return { id: c.newId(), date: c.localDate(now), time, type: c.guessMealType(time), items: [], source, note: '', model: '', low: null, high: null, confirm: [], advice: '' };
};

export default async function add({ render, go }) {
  if (!draft) return choose({ render, go });
  if (draft.step === 'form') return form({ render });
  if (draft.step === 'busy') return busy();
  return review({ render, go });
}

async function choose({ render, go }) {
  const favs = (await db.all('favorites')).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  const start = (mode) => {
    const type = c.guessMealType(c.localTime());
    draft = mode === 'manual'
      ? { step: 'review', mode, meal: { ...blank('manual'), items: [c.makeItem()] } }
      : { step: 'form', mode, text: '', type, before: null, after: null, error: null };
    render();
  };
  const method = (name, title, sub, mode) => btn([icon(name), h('span', {}, title, h('small', {}, sub))], () => start(mode), 'method');
  return h('div', {}, h('h1', {}, '新增一餐'),
    method('camera', '拍照或選相簿', '由 AI 估算，可以附餐後照片', 'photo'),
    method('text', '用文字描述', '例如「滷肉飯一碗」，由 AI 估算', 'text'),
    method('edit', '手動填寫', '自己填熱量，不需要金鑰與網路', 'manual'),
    card(h('h2', {}, '常吃餐點'), favs.length
      ? h('ul', { class: 'list' }, favs.map((f) => h('li', { class: 'item' },
        h('span', { class: 'grow' }, h('b', {}, f.name), h('span', { class: 'sub num' }, `${kcal(c.sumItems(f.items).kcal)} 大卡`)),
        btn('刪除', async () => { if (await confirmBox('刪除常吃餐點？', `「${f.name}」會從清單移除，已記錄的餐點不受影響。`, '刪除', 'danger')) { await db.del('favorites', f.id); render({ keepScroll: true }); } }, 'plain danger', { 'aria-label': `刪除 ${f.name}` }),
        btn('加入', async () => {
          const now = new Date().toISOString();
          const meal = { ...blank('manual'), items: structuredClone(f.items), createdAt: now, updatedAt: now };
          await db.saveMeal(meal, null);
          go('#/today');
          toast(`已加入今天的${c.MEAL_TYPES[meal.type]}`, { label: '復原', run: async () => { await db.deleteMeal(meal.id); render(); } });
        }, 'primary', { 'aria-label': `加入 ${f.name}` }))))
      : h('p', { class: 'sub' }, '在確認畫面按「存成常吃餐點」，下次就能一鍵加入。')));
}

async function form({ render }) {
  const d = draft, model = await getModel();
  const text = h('textarea', { value: d.text, maxlength: 500, placeholder: d.mode === 'text' ? '例如：滷肉飯一碗、燙青菜一份' : '例如：飯只吃一半、湯沒喝', oninput: () => { d.text = text.value; } });
  const type = mealSelect(d.type, { onchange: () => { d.type = type.value; } });
  const local = h('p', { class: 'err', role: 'alert' });
  const pick = (slot) => async (file) => {
    local.textContent = '正在處理照片…';
    try { d[slot] = await preparePhoto(file); d.error = null; if (draft === d) render({ keepScroll: true }); } catch (e) { local.textContent = e.message; }
  };
  const photo = (slot, title, hint) => card(h('h2', {}, title), hint ? h('p', { class: 'sub' }, hint) : null,
    d[slot] ? [h('img', { class: 'photo', src: d[slot].thumb, alt: title }), btn('移除這張照片', () => { d[slot] = null; render({ keepScroll: true }); }, 'plain')] : null,
    h('div', { class: 'grid2' }, filePick(d[slot] ? '重拍' : '拍照', { iconName: 'camera', accept: 'image/*', capture: 'environment', onpick: pick(slot) }),
      filePick('相簿', { accept: 'image/*', onpick: pick(slot) })));
  const run = async () => {
    if (d.mode === 'photo' && !d.before) { local.textContent = '請先拍照或選一張照片。'; return; }
    if (d.mode === 'text' && !d.text.trim()) { local.textContent = '請先寫下吃了什麼。'; return; }
    await runEstimate(d, render);
  };
  return h('div', {}, h('h1', {}, d.mode === 'photo' ? '拍照估算' : '文字估算'),
    d.error ? errorBox(d, model, render, run) : null,
    d.mode === 'photo' ? [photo('before', '餐點照片', '請只拍食物，避免拍到人臉、單據或個資。'), d.before ? photo('after', '餐後照片（可不加）', '吃完再拍一張，AI 會估算實際吃下的量，仍只用 1 次額度。') : null] : null,
    card(field(d.mode === 'photo' ? '補充說明（可不填）' : '吃了什麼？', text), field('餐別', type)),
    local, btn('開始估算', run, 'primary full'),
    h('p', { class: 'sub spaced' }, `使用模型：${model}。照片與文字會傳給 Google 分析。`),
    h('div', { class: 'row between' }, btn('返回', () => { draft = null; render(); }, 'plain'), btn('改用手動填寫', () => toManual(d, render), 'plain')));
}

function errorBox(d, model, render, run) {
  const other = otherModel(model);
  const k = d.error.kind;
  return h('div', { class: 'notice error', role: 'alert' }, h('h2', {}, k === 'cancelled' ? '已取消' : '這次沒有估算成功'), h('p', {}, d.error.message),
    ['model', 'quota', 'request', 'busy'].includes(k) ? h('p', {}, btn(`切換到 ${other}`, async () => { await setModel(other); d.error = null; toast('已切換模型，請再按一次「開始估算」'); render(); }, 'full')) : null,
    h('div', { class: 'grid2' }, ['nokey', 'key'].includes(k) ? h('a', { class: 'btn', href: '#/settings/ai' }, '前往設定') : btn('再試一次', run), btn('手動填寫', () => toManual(d, render))));
}
function toManual(d, render) {
  const item = c.makeItem({ name: d.text.trim().slice(0, 100) });
  draft = { step: 'review', mode: d.mode, back: d, before: d.before, after: d.after, meal: { ...blank('manual'), type: d.type, items: [item] } };
  d.error = null;
  render();
}

async function runEstimate(d, render) {
  const ctl = new AbortController();
  d.step = 'busy'; d.error = null; d.cancel = () => ctl.abort();
  render();
  try {
    const today = c.localDate();
    const [meals, goals, model] = await Promise.all([db.all('meals'), db.all('goals'), getModel()]);
    const target = c.goalFor(goals, today);
    const eaten = c.sumMeals(meals.filter((m) => m.date === today)).kcal;
    const r = await estimate({
      model, mealLabel: c.MEAL_TYPES[d.type], text: d.text.trim(), images: [d.before, d.after].filter(Boolean).map((p) => p.upload),
      remaining: target == null ? null : target - eaten,
    }, ctl.signal);
    d.meal = { ...blank(d.mode), type: d.type, items: r.items.map(c.makeItem), low: r.low, high: r.high, confirm: r.confirm, advice: r.advice, model };
    d.step = 'review';
  } catch (e) {
    d.step = 'form';
    d.error = e.name === 'AIError' ? { kind: e.kind, message: e.message } : { kind: 'unknown', message: '估算時發生問題。照片和內容都還在，可以再試一次或手動填寫。' };
  }
  if (draft !== d) return;
  if (location.hash.startsWith('#/add')) render();
  else toast(d.step === 'review' ? 'AI 估算好了，請回來確認' : 'AI 估算沒有成功', { label: '查看', run: () => { location.hash = '#/add'; } });
}
function busy() {
  return h('div', {}, h('h1', {}, '估算中'), h('div', { class: 'card', role: 'status' }, h('div', { class: 'spin' }),
    h('p', {}, 'AI 正在看這一餐，通常需要幾秒到一分鐘。'), btn('取消', () => draft.cancel(), 'full')));
}

async function review({ render, go }) {
  const d = draft;
  const photo = { before: d.before?.thumb || null, after: d.after?.thumb || null };
  return h('div', {}, h('h1', {}, d.meal.source === 'manual' ? '填寫這一餐' : '確認估算結果'),
    d.meal.source === 'manual' ? null : h('p', { class: 'sub' }, '還沒有存檔。確認或修改後，按「儲存」才會記錄。'),
    mealEditor(d.meal, photo, {
      async onsave(meal) {
        const now = new Date().toISOString();
        await db.saveMeal({ ...meal, createdAt: now, updatedAt: now }, photo);
        draft = null;
        go(meal.date === c.localDate() ? '#/today' : `#/meal/${meal.id}`);
        toast('已儲存');
      },
      async oncancel() {
        if (d.back) { draft = d.back; render(); return; }
        if (d.mode !== 'manual') { d.step = 'form'; render(); return; }
        if (d.meal.items.some((i) => i.name || i.base.kcal != null) && !(await confirmBox('放棄這次填寫？', '內容還沒有儲存。', '放棄', 'danger'))) return;
        draft = null; render();
      },
    }));
}
