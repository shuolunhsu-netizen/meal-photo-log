import * as db from './db.js';
import { h, icon, btn, toast, confirmBox } from './ui.js';
import { localDate } from './calc.js';
import { syncGoal } from './store.js';
import { seedDemo } from './demo.js';
import today from './views/today.js';
import historyView from './views/history.js';
import meal from './views/meal.js';
import add from './views/add.js';
import weight from './views/weight.js';
import settings from './views/settings.js';
import onboarding from './views/onboarding.js';

const VIEWS = { today, history: historyView, add, meal, weight, settings };
const TABS = [['today', '今日'], ['history', '歷史'], ['add', '新增'], ['weight', '體重'], ['settings', '設定']];
const view = document.getElementById('view');
const tabs = document.getElementById('tabs');
let seq = 0, shownDate = localDate();

export const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

export async function render({ keepScroll = false } = {}) {
  const n = ++seq;
  const [name = 'today', arg] = location.hash.replace(/^#\/?/, '').split('/');
  const ready = await db.kvGet('onboarded', false);
  const key = VIEWS[name] ? name : 'today';
  const y = scrollY;
  let node;
  try {
    node = ready ? await VIEWS[key]({ arg: arg && decodeURIComponent(arg), go, render }) : await onboarding({ render, go });
  } catch (e) {
    console.error(e?.name || 'Error'); // 只記錯誤類型，避免把內容寫進 log
    node = h('div', { class: 'notice error' }, h('p', {}, '這個畫面載入失敗，資料沒有變動。請重新整理再試一次。'), btn('重新整理', () => location.reload()));
  }
  if (n !== seq) return;
  view.replaceChildren(node);
  tabs.hidden = !ready;
  const active = key === 'meal' ? 'history' : key;
  tabs.replaceChildren(...TABS.map(([k, label]) => h('a', { href: `#/${k}`, class: k === 'add' ? 'add' : '', 'aria-current': k === active ? 'page' : null },
    k === 'add' ? h('span', { class: 'b' }, icon('plus')) : icon(k), label)));
  scrollTo(0, keepScroll ? y : 0);
}

// 用 replaceState 換網址，避免重新載入前又觸發一次畫面更新
function reloadToToday() {
  history.replaceState(null, '', '#/today');
  location.reload();
}
export async function enterDemo() {
  db.setDemoFlag(true);
  await db.open();
  if (!(await db.kvGet('onboarded'))) await seedDemo();
  reloadToToday();
}
async function leaveDemo() {
  if (!(await confirmBox('離開示範模式？', '示範資料會刪除，正式紀錄不受影響。', '離開'))) return;
  await db.deleteDemo();
  db.setDemoFlag(false);
  reloadToToday();
}

async function start() {
  try {
    await db.open();
  } catch {
    view.replaceChildren(h('div', { class: 'notice error' }, '無法開啟手機上的資料庫。請確認沒有使用無痕瀏覽，並檢查手機剩餘空間後重新開啟。'));
    return;
  }
  navigator.storage?.persist?.().catch(() => {});
  if (db.isDemo()) {
    const bar = document.getElementById('demo-bar');
    bar.replaceChildren('示範模式：都是假資料', btn('離開', leaveDemo));
    bar.hidden = false;
  }
  await syncGoal();
  addEventListener('hashchange', () => render());
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || localDate() === shownDate) return;
    shownDate = localDate(); // 跨日後重新開啟
    await syncGoal();
    if (/^#?\/?(today|history)?$/.test(location.hash)) render();
  });
  await render();
  registerSW();
}

async function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    const offer = (w) => toast('有新版本可以使用', { label: '更新', sticky: true, run: () => {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      w.postMessage('update');
    } });
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
    });
  } catch { /* 沒有 HTTPS 時無法離線使用，其他功能不受影響 */ }
}
start();
