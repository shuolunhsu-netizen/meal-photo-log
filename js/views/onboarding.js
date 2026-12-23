import * as db from '../db.js';
import { h, btn, card, isStandalone } from '../ui.js';
import { enterDemo } from '../app.js';
import { profileForm } from './profile.js';
import { keyForm } from './settings.js';

let step = null;

export const privacyText = () => [
  h('p', {}, '使用 AI 估算時，照片、餐別、文字說明和今日剩餘熱量會傳給 Google 分析。免費版的內容可能被用來改進 Google 的產品，也可能由人工審閱。'),
  h('p', {}, h('b', {}, '請不要拍到人臉、單據或任何個人資料。')),
  h('p', {}, 'AI 熱量是估計值，不能取代醫師或營養師的建議。'),
];

export default async function onboarding({ render }) {
  if (step == null) step = isStandalone() ? 3 : 1;
  const next = (n) => { step = n; render(); };
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const head = (t) => [h('p', { class: 'sub' }, `開始使用・第 ${step} 步，共 4 步`), h('h1', {}, t)];
  if (step === 1) {
    return h('div', {}, ...head('先加入主畫面'),
      card(h('p', {}, '用照片記下每一餐，紀錄只存在這支手機。'), ios
        ? h('ol', {}, h('li', {}, '用 Safari 開啟這個網頁'), h('li', {}, '按「分享」按鈕（方框加向上箭頭）'), h('li', {}, '選「加入主畫面」，再按「加入」'))
        : h('ol', {}, h('li', {}, '用 Chrome 開啟這個網頁'), h('li', {}, '按右上角「⋮」選單'), h('li', {}, '選「加到主畫面」或「安裝應用程式」'))),
      h('div', { class: 'notice' }, h('b', {}, '請先加入主畫面，再開始記錄。'), h('p', {}, 'iPhone 主畫面版和 Safari 的資料可能各自分開，在 Safari 記的內容，主畫面版可能看不到。')),
      btn('加好了，下一步', () => next(2), 'primary full'),
      h('div', { class: 'spaced' }, btn('先用假資料試試看（示範模式）', enterDemo, 'full')));
  }
  if (step === 2) {
    return h('div', {}, ...head('從主畫面開啟'),
      card(h('p', {}, '回到手機主畫面，點「飲食記錄」圖示開啟，接著填寫個人資料。'), h('p', { class: 'sub' }, '從主畫面開啟後，會直接進到下一步。')),
      btn('我要在瀏覽器繼續', () => next(3), 'full'), h('p', { class: 'sub spaced' }, '在瀏覽器繼續的話，之後改用主畫面版可能要重新設定，或用備份檔搬過去。'),
      btn('上一步', () => next(1), 'plain'));
  }
  if (step === 3) return h('div', {}, ...head('填寫個人資料'), h('p', { class: 'sub' }, '用來計算每日熱量，只存在手機，不會傳給 AI。'), await profileForm(() => next(4), '下一步'));
  const finish = async () => { await db.kvSet('onboarded', true); location.hash = '#/today'; render(); };
  return h('div', {}, ...head('設定 AI 金鑰（可略過）'), h('div', { class: 'notice' }, ...privacyText()),
    card(h('p', {}, '有 Gemini 金鑰才能用照片或文字估算。沒有金鑰也可以手動記錄，之後再到設定輸入。'), await keyForm(render)),
    btn('完成，開始使用', finish, 'primary full'), btn('上一步', () => next(3), 'plain'));
}
