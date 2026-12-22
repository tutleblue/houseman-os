/* 하우스맨 노트 SW — 네트워크 우선 + 오프라인 캐시 폴백 (푸시 즉시 새 버전 반영) */
const CACHE = 'hos-v0.24.0';
const ASSETS = ['./', 'index.html', 'styles.css', 'app.js', 'store.js', 'nav.js', 'photo.js', 'logic.js', 'ai.js', 'mapdata.js', 'illust.js', 'roomdata.js', 'drill.js', 'venues.js', 'faq.js', 'knowledge.js', 'panels.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('hos-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // GitHub API 등은 통과
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
