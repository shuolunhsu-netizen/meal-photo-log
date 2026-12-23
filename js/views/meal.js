import * as c from '../calc.js';
import * as db from '../db.js';
import { h, btn, card, confirmBox, dateLabel, kcal, toast, trim1 } from '../ui.js';
import { copyToToday } from '../store.js';
import { estimateInfo, mealEditor, photoBlock } from './parts.js';

let editing = null;

export default async function meal({ arg, go, render }) {
  const m = await db.get('meals', arg);
  if (!m) return h('div', {}, h('h1', {}, '找不到這筆紀錄'), h('a', { class: 'btn', href: '#/history' }, '回到歷史'));
  const photo = await db.get('photos', m.id);
  if (editing === m.id) {
    editing = null; // 離開後再回來就是檢視模式
    return h('div', {}, h('h1', {}, '修改紀錄'), mealEditor(structuredClone(m), photo, {
      async onsave(x) { await db.put('meals', { ...x, updatedAt: new Date().toISOString() }); render(); toast('已更新'); },
      oncancel: () => render(),
    }));
  }
  const t = c.sumItems(m.items);
  return h('div', {}, btn('‹ 返回', () => (history.length > 1 ? history.back() : go('#/history')), 'plain'),
    h('h1', {}, `${c.MEAL_TYPES[m.type]}・${kcal(t.kcal)} 大卡`), h('p', { class: 'sub num' }, `${dateLabel(m.date)} ${m.time}`),
    photo ? card(photoBlock(photo)) : null,
    card(h('ul', { class: 'list' }, m.items.map((i) => {
      const v = c.itemValues(i);
      return h('li', { class: 'item' }, h('span', { class: 'grow' }, h('b', {}, i.name),
        h('span', { class: 'sub num' }, [v.g != null && `${trim1(v.g)} 克`, v.p != null && `蛋白質 ${trim1(v.p)}`, v.f != null && `脂肪 ${trim1(v.f)}`, v.c != null && `碳水 ${trim1(v.c)}`].filter(Boolean).join('・'))),
      h('span', { class: 'num' }, `${kcal(v.kcal)} 大卡`));
    })), m.note ? h('p', {}, `備註：${m.note}`) : null),
    estimateInfo(m),
    h('div', { class: 'stack' },
      btn('修改', () => { editing = m.id; render(); }, 'primary full'),
      btn('複製到今天', async () => { await copyToToday(m); go('#/today'); toast('已複製到今天'); }, 'full'),
      btn('刪除', async () => {
        if (!(await confirmBox('刪除這筆紀錄？', `${dateLabel(m.date)} 的${c.MEAL_TYPES[m.type]}和照片會一起刪除，無法復原。`, '刪除', 'danger'))) return;
        await db.deleteMeal(m.id); go('#/history'); toast('已刪除');
      }, 'full danger')));
}
