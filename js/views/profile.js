// 個人資料表單：首次引導與設定頁共用。
import * as c from '../calc.js';
import * as db from '../db.js';
import { h, btn, card, field, numInput, readNum, select } from '../ui.js';
import { currentWeight, syncGoal } from '../store.js';

export function goalSummary(g) {
  return [
    h('p', { class: 'num' }, `基礎代謝（BMR）約 ${g.bmr.toLocaleString()} 大卡，每日消耗（TDEE）約 ${g.tdee.toLocaleString()} 大卡。`),
    g.reasons.length ? h('p', {}, `因為${g.reasons.join('、')}，App 不自動計算熱量目標。請諮詢醫師或營養師，再填入他們給你的數字。`) : null,
    h('p', { class: 'num' }, h('b', {}, g.target ? `每日目標：${g.target.toLocaleString()} 大卡${g.source === 'pro' ? '（專業人員提供）' : ''}` : '目前沒有每日目標')),
    g.notes.map((n) => h('p', { class: 'sub' }, n)),
  ];
}

export async function profileForm(onsaved, label) {
  const today = c.localDate();
  const saved = await db.kvGet('profile');
  const kg0 = await currentWeight();
  const p = { sex: '', birth: '', heightCm: null, activity: '', goal: '', targetKg: null, adjust: c.DEFAULT_ADJUST, pregnant: false, breastfeeding: false, chronic: false, proTarget: null, ...saved };
  let kg = kg0;
  const box = h('div');
  const errs = {};
  const preview = h('div');
  const problems = () => c.validateProfile(p, kg, today);
  const update = () => {
    const ready = !Object.keys(problems()).length;
    preview.replaceChildren(...(ready ? [card(h('h2', {}, '計算結果'), ...goalSummary(c.computeGoal(p, kg, today)).flat())] : []));
    pro.hidden = !c.specialReasons(p, today).length;
    adjustRow.hidden = p.goal === 'maintain' || !pro.hidden;
    adjustLabel.textContent = p.goal === 'gain' ? '每天多吃多少大卡' : '每天減少多少大卡（最多 500）';
  };
  const bind = (key, input, read) => { input.addEventListener('input', () => { if (key === 'kg') kg = read(input); else p[key] = read(input); clear(key); update(); }); return input; };
  const wrapErr = (key, label2, input) => { const e = h('p', { class: 'err', hidden: true }); errs[key] = { e, input }; const f = field(label2, input); f.append(e); return f; };
  const clear = (key) => { const x = errs[key === 'kg' ? 'weightKg' : key]; if (x) { x.e.hidden = true; x.input.removeAttribute('aria-invalid'); } };
  const val = (i) => i.value;
  const pick = (o) => ({ '': '請選擇', ...o });
  const check = (key, text) => h('label', { class: 'check' }, bind(key, h('input', { type: 'checkbox', checked: p[key] }), (i) => i.checked), text);

  const adjustLabel = h('span', {}, '');
  const adjustRow = h('label', { class: 'f' }, adjustLabel, bind('adjust', numInput(p.adjust, { max: 500 }), readNum));
  const adjErr = h('p', { class: 'err', hidden: true }); adjustRow.append(adjErr); errs.adjust = { e: adjErr, input: adjustRow.querySelector('input') };
  const pro = card(h('p', {}, '這些狀況的熱量需求不同，請先諮詢醫師或營養師。'), wrapErr('proTarget', '專業人員給的每日熱量（可先留空）', bind('proTarget', numInput(p.proTarget), readNum)));

  const save = btn(label, async () => {
    const e = problems();
    if (!pro.hidden || p.goal === 'maintain') delete e.adjust;
    if (pro.hidden) delete e.proTarget;
    for (const [k, x] of Object.entries(errs)) { x.e.textContent = e[k] || ''; x.e.hidden = !e[k]; if (e[k]) x.input.setAttribute('aria-invalid', 'true'); else x.input.removeAttribute('aria-invalid'); }
    const first = Object.keys(errs).find((k) => e[k]);
    if (first) { errs[first].input.focus(); return; }
    if (!(p.adjust >= 0 && p.adjust <= c.MAX_DEFICIT)) p.adjust = c.DEFAULT_ADJUST;
    if (!(p.proTarget >= 800 && p.proTarget <= 6000)) p.proTarget = null;
    await db.kvSet('profile', p);
    if (kg !== kg0) await db.put('weights', { date: today, kg: Math.round(kg * 10) / 10, updatedAt: new Date().toISOString() });
    await syncGoal();
    await onsaved();
  }, 'primary full');
  box.append(card(
    wrapErr('sex', '生理性別（用於公式）', bind('sex', select(pick({ female: '女', male: '男' }), p.sex), val)),
    wrapErr('birth', '出生年月日', bind('birth', h('input', { type: 'date', value: p.birth, max: today }), val)),
    h('div', { class: 'grid2' }, wrapErr('heightCm', '身高（公分）', bind('heightCm', numInput(p.heightCm), readNum)), wrapErr('weightKg', '目前體重（公斤）', bind('kg', numInput(kg), readNum))),
    wrapErr('activity', '活動量', bind('activity', select(pick(Object.fromEntries(Object.entries(c.ACTIVITY).map(([k, v]) => [k, v.label]))), p.activity), val)),
    wrapErr('goal', '目標', bind('goal', select(pick({ lose: '減重', maintain: '維持', gain: '增重' }), p.goal), val)),
    wrapErr('targetKg', '目標體重（公斤）', bind('targetKg', numInput(p.targetKg), readNum)),
    h('span', { class: 'legend' }, '有以下狀況請勾選'), check('pregnant', '懷孕'), check('breastfeeding', '哺乳'), check('chronic', '有慢性病'), adjustRow),
  pro, preview, save);
  update();
  return box;
}
