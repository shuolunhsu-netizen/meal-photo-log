import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const js = readdirSync(root + 'js', { recursive: true }).map((f) => `js/${String(f).replaceAll('\\', '/')}`).filter((f) => f.endsWith('.js'));

test('離線快取清單涵蓋所有程式與圖示', () => {
  const sw = read('sw.js');
  for (const f of [...js, 'css/style.css', 'index.html', 'manifest.webmanifest', ...readdirSync(root + 'icons').map((f) => `icons/${f}`)]) assert.ok(sw.includes(`'${f}'`), f);
  for (const m of sw.matchAll(/'((?:js|css|icons)\/[^']+)'/g)) readFileSync(root + m[1]);
});
test('不使用 innerHTML，路徑都是相對路徑', () => {
  for (const f of js) assert.ok(!/\.(innerHTML|outerHTML)|insertAdjacentHTML|document\.write/.test(read(f)), f);
  assert.ok(!/(src|href)="\//.test(read('index.html')));
});
test('程式碼中沒有金鑰', () => {
  for (const f of [...js, 'index.html', 'sw.js']) assert.ok(!/AIza[\w-]{20,}|AQ\.[\w-]{20,}/.test(read(f)), f);
});
