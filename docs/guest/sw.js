/* 투숙객 안내 SW — 하우스맨 앱(../sw.js)과 캐시를 나눈다. 네트워크 우선 + 오프라인 폴백.
   scope가 이 폴더라서 이 폴더의 페이지는 하우스맨 SW가 아니라 이 SW가 맡는다. */
const CACHE = 'guest-v2.6.0';
const ASSETS = ['./', 'index.html', 'guest.css', 'guest.js', 'search.js', 'i18n.js', 'map.js', 'b1map.js', 'places.js', 'stay.js', 'kb.js', 'vendor/leaflet.min.js', 'vendor/leaflet.min.css', 'manifest.webmanifest', 'img/hero.jpg', 'img/snow.jpg', 'icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('guest-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // 이 SW의 scope 안 요청만 맡는다 — GitHub Pages(/houseman-os/guest/)든 Cloudflare 루트(/)든 같은 코드로 동작
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  // 서버 함수(운영상황·분실물)는 저장하지 않는다 — 오프라인에서 지난 운영시간을 오늘 것처럼 보여 주지 않게
  if (url.pathname.startsWith(new URL('api/', self.registration.scope).pathname)) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
