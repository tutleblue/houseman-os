/* 하우스맨 노트 SW — 네트워크 우선 + 오프라인 캐시 폴백 (푸시 즉시 새 버전 반영) */
const CACHE = 'hos-v0.26.0';
const ASSETS = ['./', 'styles.css', 'app.js', 'store.js', 'nav.js', 'photo.js', 'logic.js', 'ai.js', 'mapdata.js', 'illust.js', 'roomdata.js', 'drill.js', 'venues.js', 'faq.js', 'knowledge.js', 'panels.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('hos-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/* 네트워크 우선. 4초 안에 답이 없으면(약한 신호) 저장본을 먼저 보여 주고, 새것은 받아지는 대로 저장해 둔다.
   실패 응답(404·500)은 저장하지 않는다 — 배포가 잠깐 비었을 때 저장본까지 망가졌다. */
const WAIT = 4000;
let weakUntil = 0;   // 한 번 늦었으면 30초 동안은 저장본을 바로 쓴다 — 화면 다음에 오는 파일마다 또 4초씩 기다리지 않게
/* 브라우저는 받은 파일을 10분 동안 메모리에서 바로 꺼내 쓰며, 이때는 서비스 워커도 거치지 않는다 → '매번 확인' 표시로 바꿔 넘긴다 */
function always(res) {
  if (!res.ok || res.redirected || res.type !== 'basic') return res;
  const h = new Headers(res.headers); h.set('cache-control', 'no-cache'); h.delete('content-encoding'); h.delete('content-length');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // GitHub API 등은 통과
  if (url.pathname.startsWith(new URL('guest/', self.registration.scope).pathname)) return;   // 손님 앱은 자기 서비스 워커가 맡는다
  const key = url.origin + url.pathname;                                     // ?t=시각이 붙은 요청이 끝없이 쌓이지 않게 주소만 쓴다
  const live = url.searchParams.has('t');                                    // 새 버전 확인·팀 코드 파일은 옛것을 주지 않는다
  const saved = () => caches.match(key).then((r) => r || (e.request.mode === 'navigate' ? caches.match('./') : null));
  // GitHub Pages는 파일을 10분 캐시하게 한다 → 매번 바뀌었는지 물어서, 배포 직후 새 화면과 옛 코드가 섞이지 않게 한다
  const net = fetch(e.request, { cache: 'no-cache' }).then(always);
  if (live) return e.respondWith(net);
  e.waitUntil(net.then((res) => { if (!res.ok || res.redirected) return; const copy = res.clone(); return caches.open(CACHE).then((c) => c.put(key, copy)); }).catch(() => {}));
  e.respondWith((async () => {
    const slow = new Promise((r) => setTimeout(r, Date.now() < weakUntil ? 200 : WAIT, 'slow'));
    try {
      const first = await Promise.race([net, slow]);
      if (first !== 'slow' && (first.ok || first.type === 'opaqueredirect')) return first;
      if (first === 'slow') weakUntil = Date.now() + 30000;
      const hit = await saved(); if (hit) return hit;
      return first === 'slow' ? await net : first;
    } catch { return (await saved()) || Response.error(); }
  })());
});
