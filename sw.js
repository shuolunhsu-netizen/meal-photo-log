// 離線快取。修改任何檔案後，請把 VERSION 加 1，手機才會收到更新。
const VERSION = 4;
const PREFIX = 'meal-photo-log-';
const CACHE = PREFIX + VERSION;
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/app.js', 'js/calc.js', 'js/backup.js', 'js/db.js', 'js/ai.js', 'js/photo.js', 'js/demo.js', 'js/ui.js', 'js/store.js', 'js/charts.js',
  'js/views/parts.js', 'js/views/today.js', 'js/views/history.js', 'js/views/add.js', 'js/views/meal.js', 'js/views/weight.js',
  'js/views/settings.js', 'js/views/profile.js', 'js/views/onboarding.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  // 同網域可能還有其他網站，只清除這個 App 的舊快取
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Gemini 請求不經過快取
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});
