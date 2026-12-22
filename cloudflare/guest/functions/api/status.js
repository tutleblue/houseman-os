/* GET /api/status — 비발디파크 오션월드·스키&보드 오늘부터 10일 운영상황 (소노 공식 운영상황 중계)

   원본·허용 목록·캐시는 ../_lib/status.js (챗 서버와 같은 캐시를 쓴다).
   - 받는 매개변수 없음: 사업장(statusSeq)·날짜 범위는 서버가 정한다 → 다른 사업장·임의 날짜로 원본을 두드릴 수 없다.
   - 다른 사이트에서 긁어 가지 못하게 같은 사이트 요청(또는 주소창 직접 열기)만.
   응답: { at, day, ocean: { page, ready, days: [{ date, zones: [{ name, open, from, to, note }], note }], attractions: { 'YYYY-MM-DD': [{ name, zone, state, open, note }] } },
           ski: { page, ready, days: [{ date, zones: [{ name, open, from, to, fromNext, toNext }] }], slopes: { 'YYYY-MM-DD': [{ name, level, states, open }] } },
           partial, stale? } */

import { getStatus } from '../_lib/status.js';

const json = (obj, status = 200, maxAge = 300) => new Response(JSON.stringify(obj), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${maxAge}`, 'x-content-type-options': 'nosniff' },
});

export async function onRequestGet({ request, waitUntil }) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return json({ error: 'forbidden' }, 403, 0);

  const st = await getStatus(new URL(request.url).origin, waitUntil);
  if (!st) return json({ error: 'upstream' }, 502, 0);
  // 내부 표시(missing)는 내보내지 않는다
  const strip = (f) => (f ? (({ missing, ...rest }) => rest)(f) : null);
  return json({ ...st, ocean: strip(st.ocean), ski: strip(st.ski) }, 200, st.stale ? 60 : 300);
}
