import * as c from '../calc.js';
import * as db from '../db.js';
import * as ai from '../ai.js';
import { backupChunks, buildCsv, mergeData, parseBackup } from '../backup.js';
import { h, btn, card, field, filePick, numInput, readNum, select, mealSelect, toast, ask, confirmBox, kcal } from '../ui.js';
import { currentWeight, estimate, getModel, setModel, syncGoal } from '../store.js';
import { preparePhoto } from '../photo.js';
import { enterDemo } from '../app.js';
import { goalSummary, profileForm } from './profile.js';
import { privacyText } from './onboarding.js';

const back = () => h('a', { class: 'btn plain', href: '#/settings' }, '‹ 設定');
const link = (href, title, sub) => h('li', {}, h('a', { class: 'item', href }, h('span', { class: 'grow' }, h('b', {}, title), h('span', { class: 'sub' }, sub)), '›'));

export default async function settings({ arg, render, go }) {
  if (arg === 'profile') return h('div', {}, back(), h('h1', {}, '個人資料'), await profileForm(async () => { go('#/settings'); toast('已儲存，今天起使用新目標'); }, '儲存'));
  if (arg === 'ai') return aiPage(render);
  if (arg === 'compare') return comparePage(render);
  if (arg === 'backup') return backupPage(render);

  const [profile, kg, model, key, est] = await Promise.all([db.kvGet('profile'), currentWeight(), getModel(), db.getKey(), navigator.storage?.estimate?.().catch(() => null)]);
  const photos = await db.count('photos'); // 只數筆數，不讀取照片內容
  const persisted = await navigator.storage?.persisted?.().catch(() => false);
  return h('div', {}, h('h1', {}, '設定'),
    profile && kg ? card(h('h2', {}, '每日熱量'), ...goalSummary(c.computeGoal(profile, kg, c.localDate())).flat()) : null,
    card(h('ul', { class: 'list' },
      link('#/settings/profile', '個人資料與目標', '身高、體重、活動量、目標'),
      link('#/settings/ai', 'AI 模型與金鑰', db.isDemo() ? '示範模式使用假的 AI' : `${model}・${key ? '已設定金鑰' : '尚未設定金鑰'}`),
      link('#/settings/compare', '模型比較', '同一張照片，看哪個模型比較準'),
      link('#/settings/backup', '備份與匯入', '匯出 JSON、CSV，或還原資料'))),
    card(h('h2', {}, '儲存空間'), h('p', { class: 'num' }, `這個 App 約使用 ${mb(est?.usage)}，已保存 ${photos} 餐的照片。`),
      h('p', { class: 'sub' }, persisted ? '瀏覽器已同意長期保留資料。' : '瀏覽器尚未保證長期保留資料，請記得定期備份。')),
    card(h('h2', {}, '隱私與提醒'), ...privacyText()),
    db.isDemo() ? null : btn('進入示範模式（假資料）', enterDemo, 'full'));
}
const mb = (n) => (n == null ? '未知' : n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`);

/* ---------- 金鑰與模型 ---------- */
export async function keyForm(render) {
  if (db.isDemo()) return h('p', {}, '示範模式不使用金鑰。離開示範模式後才能設定。');
  const has = !!(await db.getKey());
  const input = h('input', { type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: has ? '已儲存，輸入新的可以取代' : '貼上金鑰' });
  const msg = h('p', { role: 'status' });
  const save = btn('儲存金鑰', async () => {
    const v = input.value.trim();
    if (!v || /[^\x21-\x7e]/.test(v)) { msg.textContent = '請貼上完整的金鑰，中間不能有空白或中文。'; return; }
    await db.setKey(v); input.value = ''; toast('金鑰已存在這支手機'); render({ keepScroll: true });
  }, 'full');
  const test = btn('測試金鑰', async () => {
    test.disabled = true; msg.textContent = '測試中…';
    try { const m = await getModel(); await ai.testKey(m, { key: await db.getKey() }); msg.textContent = `金鑰可以使用，也找得到模型 ${m}。`; } catch (e) { msg.textContent = e.message; }
    test.disabled = false;
  }, '');
  const del = btn('刪除金鑰', async () => {
    if (!(await confirmBox('刪除金鑰？', '只會刪除這支手機上的金鑰。若要完全停用，請到 Google AI Studio 刪除。', '刪除', 'danger'))) return;
    await db.deleteKey(); toast('金鑰已刪除'); render({ keepScroll: true });
  }, 'danger');
  return h('div', { class: 'stack' }, field('Gemini 金鑰', input), save, has ? h('div', { class: 'grid2' }, test, del) : null, msg,
    h('p', { class: 'sub' }, '金鑰只存在這支手機，不會放進備份檔。測試金鑰不會用掉估算次數。'));
}

async function aiPage(render) {
  const model = await getModel();
  const known = ai.MODELS.includes(model);
  const name = h('input', { value: known ? '' : model, autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', placeholder: '例如 gemini-4-neon' });
  const custom = h('div', { hidden: known }, field('模型名稱', name), btn('使用這個模型', async () => {
    const v = name.value.trim();
    if (!/^[a-z0-9][a-z0-9.-]{2,80}$/.test(v)) { toast('模型名稱只能有小寫英文、數字、點和連字號'); return; }
    await setModel(v); toast(`已改用 ${v}`); render({ keepScroll: true });
  }, 'full'));
  const sel = select({ ...Object.fromEntries(ai.MODELS.map((m, i) => [m, i ? m : `${m}（預設）`])), custom: '自行輸入…' }, known ? model : 'custom', {
    onchange: async () => { custom.hidden = sel.value !== 'custom'; if (sel.value !== 'custom') { await setModel(sel.value); toast(`已改用 ${sel.value}`); } },
  });
  return h('div', {}, back(), h('h1', {}, 'AI 模型與金鑰'), card(field('使用的模型', sel), custom, h('p', { class: 'sub' }, '免費額度依模型和帳號而定，請登入 Google AI Studio 查看。額度用完時可以在這裡換模型。')),
    card(h('h2', {}, '金鑰'), await keyForm(render)));
}

/* ---------- 模型比較 ---------- */
let cmp = { photo: null, text: '', type: 'lunch', busy: false };
async function comparePage(render) {
  const list = (await db.all('comparisons')).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  const text = h('input', { value: cmp.text, maxlength: 100, placeholder: '例如：雞腿便當', oninput: () => { cmp.text = text.value; } });
  const type = mealSelect(cmp.type, { onchange: () => { cmp.type = type.value; } });
  const error = h('p', { class: 'err', role: 'alert' });
  const pick = async (f) => { try { cmp.photo = await preparePhoto(f); render({ keepScroll: true }); } catch (e) { error.textContent = e.message; } };
  const run = async () => {
    if (!cmp.photo) { error.textContent = '請先選一張照片。'; return; }
    if (!db.isDemo() && !(await db.getKey())) { error.textContent = '還沒有設定金鑰。'; return; }
    if (!(await confirmBox('開始比較？', `會把同一張照片各送給 ${ai.COMPARE_MODELS.join(' 和 ')} 一次，共用掉 2 次額度。`, '用 2 次額度比較'))) return;
    cmp.busy = true; render({ keepScroll: true });
    const results = await Promise.all(ai.COMPARE_MODELS.map(async (model) => {
      try {
        const r = await estimate({ model, images: [cmp.photo.upload], text: cmp.text.trim(), mealLabel: c.MEAL_TYPES[cmp.type], remaining: null });
        return { model, kcal: Math.round(r.items.reduce((a, i) => a + i.kcal, 0)), names: r.items.map((i) => `${i.name} ${Math.round(i.kcal)}`).join('、'), error: '' };
      } catch (e) { return { model, kcal: null, names: '', error: e.message }; }
    }));
    await db.put('comparisons', { id: c.newId(), date: c.localDate(), label: cmp.text.trim(), actual: null, results, updatedAt: new Date().toISOString() });
    cmp = { photo: null, text: '', type: cmp.type, busy: false };
    if (location.hash === '#/settings/compare') render({ keepScroll: true }); else toast('模型比較完成');
  };
  const errs = c.modelErrors(list);
  return h('div', {}, back(), h('h1', {}, '模型比較'),
    card(h('p', { class: 'sub' }, '適合用包裝上有標示熱量的食物，才知道哪個模型比較準。'),
      cmp.photo ? h('img', { class: 'photo', src: cmp.photo.thumb, alt: '要比較的照片' }) : null,
      cmp.busy ? h('div', { role: 'status' }, h('div', { class: 'spin' }), h('p', {}, '兩個模型都在估算…')) : h('div', { class: 'stack' },
        filePick(cmp.photo ? '換一張照片' : '選擇照片', { iconName: 'camera', accept: 'image/*', onpick: pick }), field('食物說明（可不填）', text), field('餐別', type), error, btn('比較（用 2 次額度）', run, 'primary full'))),
    card(h('h2', {}, '平均誤差'), errs.length ? h('table', {}, h('tr', {}, ['模型', '次數', '平均誤差'].map((t) => h('th', {}, t))), errs.map((e) => h('tr', { class: 'num' }, h('td', {}, e.model), h('td', {}, String(e.n)), h('td', {}, `${kcal(e.kcal)} 大卡（${Math.round(e.pct)}%）`)))) : h('p', {}, '在下方填入實際熱量後，這裡會累積計算。')),
    list.map((x) => {
      const actual = numInput(x.actual);
      return card(h('div', { class: 'row between' }, h('h2', { class: 'num' }, `${x.date} ${x.label}`), btn('刪除', async () => { if (await confirmBox('刪除這次比較？', '平均誤差會重新計算。', '刪除', 'danger')) { await db.del('comparisons', x.id); render({ keepScroll: true }); } }, 'plain danger')),
        h('div', { class: 'grid2' }, x.results.map((r) => h('div', {}, h('p', { class: 'sub' }, r.model), r.kcal == null ? h('p', { class: 'err' }, r.error) : [h('p', { class: 'num' }, h('b', {}, `${kcal(r.kcal)} 大卡`)), h('p', { class: 'sub' }, r.names)]))),
        field('實際熱量（大卡）', actual), btn('儲存實際熱量', async () => {
          const v = readNum(actual);
          if (v != null && !(v > 0 && v <= 20000)) { toast('請填 1～20000 之間的數字'); return; }
          await db.put('comparisons', { ...x, actual: v, updatedAt: new Date().toISOString() }); toast('已儲存'); render({ keepScroll: true });
        }, 'full'));
    }));
}

/* ---------- 備份 ---------- */
async function deliver(name, type, parts) {
  const file = new File(parts, name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) {
      if (e.name === 'AbortError') return false;
      // 檔案準備太久時，iPhone 會要求重新點一次才能開啟分享選單
      if (e.name === 'NotAllowedError') {
        if (!(await confirmBox('檔案準備好了', '請選擇要存放的位置。', '儲存檔案'))) return false;
        try { await navigator.share({ files: [file] }); return true; } catch (e2) { if (e2.name === 'AbortError') return false; }
      }
    }
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
async function backupPage(render) {
  const last = await db.kvGet('lastBackupAt');
  const prefix = db.isDemo() ? '示範-' : '';
  const error = h('p', { class: 'err', role: 'alert' });
  const json = async () => {
    save.disabled = true; save.textContent = '正在準備備份檔…'; error.textContent = '';
    try {
      const parts = [];
      // 每批轉成 Blob，讓瀏覽器自行決定要不要移出記憶體
      for await (const text of backupChunks(await db.readRecords(), db.photosFor, { demo: db.isDemo() })) parts.push(new Blob([text]));
      if (await deliver(`${prefix}飲食記錄備份-${c.localDate()}.json`, 'application/json', parts)) {
        await db.kvSet('lastBackupAt', new Date().toISOString()); toast('備份檔已匯出'); render();
        return;
      }
    } catch { error.textContent = '備份檔沒有匯出成功，可能是手機空間不足。紀錄沒有變動，請清出空間後再試。'; }
    save.disabled = false; save.textContent = '匯出備份檔（JSON）';
  };
  const save = btn('匯出備份檔（JSON）', json, 'primary full');
  const csv = async () => { if (await deliver(`${prefix}飲食記錄-${c.localDate()}.csv`, 'text/csv', [buildCsv(await db.all('meals'))])) toast('CSV 已匯出'); };
  return h('div', {}, back(), h('h1', {}, '備份與匯入'),
    card(h('h2', {}, '匯出'), h('p', { class: 'num' }, last ? `上次備份：${c.localDate(new Date(last))}` : '還沒有備份過。'),
      h('p', { class: 'sub' }, '紀錄只在這支手機。建議把備份檔存到「檔案」或雲端硬碟。備份含照片縮圖與個人資料，不含金鑰，請妥善保管。'),
      h('div', { class: 'stack' }, save, error, btn('匯出表格（CSV）', csv, 'full'))),
    card(h('h2', {}, '匯入'), h('p', { class: 'sub' }, '選擇之前匯出的 JSON 檔，會先顯示筆數，確認後才寫入。'), filePick('選擇備份檔', { accept: '.json,application/json', onpick: (f) => importFile(f, render) })));
}
async function importFile(file, render) {
  const r = parseBackup(await file.text());
  if (!r.ok) { await ask('無法匯入', r.message, [{ label: '知道了', value: '', cls: 'primary' }]); return; }
  if (r.demo && !db.isDemo()) { await ask('無法匯入', '這是示範模式的備份檔，不能放進正式紀錄。', [{ label: '知道了', value: '', cls: 'primary' }]); return; }
  const local = await db.readRecords();
  const m = mergeData(local, r.data);
  const names = { meals: '餐點', weights: '體重', goals: '每日目標', favorites: '常吃餐點', advice: '今日建議', comparisons: '模型比較' };
  const mode = await ask('匯入預覽', [
    h('p', { class: 'num' }, `備份日期：${c.localDate(new Date(r.exportedAt))}`),
    h('ul', { class: 'num' }, Object.entries(names).map(([k, l]) => h('li', {}, `${l} ${r.counts[k]} 筆（手機上 ${local[k].length} 筆）`))),
    r.skipped ? h('p', { class: 'err' }, `有 ${r.skipped} 筆格式不正確，會略過。`) : null,
    h('p', { class: 'sub num' }, `合併：新增 ${m.stats.added} 筆、更新 ${m.stats.updated} 筆，其餘 ${m.stats.same} 筆維持手機上的版本。`),
    h('p', { class: 'sub' }, '取代：清除手機上的紀錄，改用備份內容。金鑰會保留。'),
  ].filter(Boolean), [{ label: '合併', value: 'merge', cls: 'primary' }, { label: '取代', value: 'replace', cls: 'danger' }, { label: '取消', value: '' }]);
  if (!mode) return;
  if (mode === 'replace' && !(await confirmBox('確定要取代？', `手機上的 ${local.meals.length} 筆餐點和 ${local.weights.length} 筆體重會被清除，無法復原。`, '取代全部紀錄', 'danger'))) return;
  try {
    if (mode === 'merge') await db.applyChanges(m.changes); else await db.writeAll(r.data);
    await syncGoal();
    render(); toast('匯入完成');
  } catch { await ask('匯入失敗', '可能是手機空間不足。原本的紀錄沒有變動。', [{ label: '知道了', value: '', cls: 'primary' }]); }
}
