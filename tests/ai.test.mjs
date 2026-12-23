import test from 'node:test';
import assert from 'node:assert/strict';
import * as ai from '../js/ai.js';

const good = () => ({
  items: [{ name: '滷肉飯', grams: 250, kcal: 450, protein_g: 13, fat_g: 19, carb_g: 56, confidence: '中' }],
  kcal_low: 380, kcal_high: 560, needs_confirm: ['肥肉比例'], advice: '可以加一份燙青菜。',
});
const reply = (j, status = 200) => async () => new Response(typeof j === 'string' ? j : JSON.stringify(j), { status });
const wrap = (j) => ({ status: 'completed', steps: [{ type: 'thought', signature: 'x' }, { type: 'model_output', content: [{ type: 'text', text: JSON.stringify(j) }] }] });
const input = { model: ai.DEFAULT_MODEL, images: ['QUJD'], mealLabel: '午餐', text: '滷肉飯一碗', remaining: 812.4 };
const kindOf = async (fetchFn, o = {}) => { try { await ai.estimateMeal(input, { key: 'k', fetchFn, ...o }); return 'ok'; } catch (e) { assert.ok(e instanceof ai.AIError, String(e)); assert.ok(e.message); return e.kind; } };

test('成功解析，金鑰只在標頭', async () => {
  let seen;
  const r = await ai.estimateMeal(input, { key: 'SECRET', fetchFn: async (url, o) => { seen = { url, ...o }; return reply(wrap(good()))(); } });
  assert.equal(r.items[0].kcal, 450);
  assert.equal(seen.headers['x-goog-api-key'], 'SECRET');
  assert.ok(!seen.url.includes('SECRET') && !seen.body.includes('SECRET'));
  const b = JSON.parse(seen.body);
  assert.equal(b.store, false); assert.equal(b.model, 'gemini-helium');
  assert.deepEqual(b.input[1], { type: 'image', data: 'QUJD', mime_type: 'image/jpeg' });
});
test('各種錯誤都有對應訊息', async () => {
  const e = (code, extra = {}) => ({ error: { code, message: 'x', ...extra } });
  assert.equal(await kindOf(reply(e(400, { details: [{ reason: 'API_KEY_INVALID' }] }), 400)), 'key');
  assert.equal(await kindOf(reply(e('authentication'), 401)), 'key');
  assert.equal(await kindOf(reply(e('permission_denied', { message: 'Project 1 must be verified before it can use' }), 403)), 'verify');
  assert.equal(await kindOf(reply(e('model_not_found'), 404)), 'model');
  assert.equal(await kindOf(reply(e('quota_exceeded'), 429)), 'quota');
  assert.equal(await kindOf(reply(e('safety'), 400)), 'blocked');
  assert.equal(await kindOf(reply(e('invalid_request'), 400)), 'request');
  assert.equal(await kindOf(reply('<html>', 503)), 'busy');
  assert.equal(await kindOf(reply('<html>')), 'format');
  assert.equal(await kindOf(async () => { throw new TypeError('Failed to fetch'); }), 'offline');
  assert.equal(await kindOf(reply({}), { key: '' }), 'nokey');
  const hang = (u, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(new DOMException('', 'AbortError'))));
  assert.equal(await kindOf(hang, { timeout: 20 }), 'timeout');
  const c = new AbortController(); setTimeout(() => c.abort(), 10);
  assert.equal(await kindOf(hang, { signal: c.signal }), 'cancelled');
});
test('Google 回覆的錯誤會附上代碼，連線問題不附', async () => {
  const msg = async (fetchFn) => { try { await ai.estimateMeal(input, { key: 'k', fetchFn }); } catch (e) { return e.message; } };
  for (const st of [500, 503, 429, 404]) assert.ok((await msg(reply({}, st))).endsWith(`（代碼 ${st}）`), String(st));
  assert.ok(!(await msg(async () => { throw new TypeError('x'); })).includes('代碼'));
});
test('失敗時只呼叫一次，不自動重試', async () => {
  let n = 0;
  await kindOf(async () => { n++; return new Response('{}', { status: 503 }); });
  assert.equal(n, 1);
});
test('格式錯誤一律拒絕', async () => {
  const bad = [{ kcal: '450' }, { kcal: -1 }, { kcal: null }, { name: '' }, { confidence: 'high' }, { grams: 1e9 }];
  for (const b of bad) { const g = good(); Object.assign(g.items[0], b); assert.equal(await kindOf(reply(wrap(g))), 'format', JSON.stringify(b)); }
  assert.equal(await kindOf(reply(wrap({ ...good(), kcal_low: 900 }))), 'format');
  assert.equal(await kindOf(reply(wrap({ ...good(), items: [] }))), 'nofood');
  assert.equal(await kindOf(reply({ status: 'incomplete', steps: [] })), 'format');
});
test('請求只含允許的資料', () => {
  const extra = { ...input, weightKg: 61.7, heightCm: 163, age: 36, name: '王小美' };
  const s = JSON.stringify(ai.mealRequest(extra));
  for (const x of ['61.7', '163', '王小美']) assert.ok(!s.includes(x));
  assert.ok(s.includes('812 大卡'));
  const d = JSON.stringify(ai.dayRequest({ ...extra, foods: ['飯'], totals: { kcal: 1, p: 1, f: 1, c: 1 }, target: 1500 }));
  for (const x of ['61.7', '163', '王小美']) assert.ok(!d.includes(x));
});
test('不當建議會被移除', () => {
  for (const s of ['明天可以試試斷食', '晚上跳過晚餐', '今晚不吃晚餐', '跑步 30 分鐘消耗掉']) assert.equal(ai.safeAdvice(s), '', s);
  assert.ok(ai.safeAdvice('晚餐可以多一份青菜'));
  assert.deepEqual(ai.validateDay({ points: ['多喝水', '建議斷食'] }), ['多喝水']);
});
test('模型比較固定兩個，且包含預設模型', () => {
  assert.equal(ai.COMPARE_MODELS.length, 2);
  assert.ok(ai.COMPARE_MODELS.includes(ai.DEFAULT_MODEL));
});
test('自訂模型不送思考等級', () => {
  assert.equal(ai.mealRequest({ ...input, model: 'x' }).generation_config, undefined);
});
