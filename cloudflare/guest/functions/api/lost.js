/* GET /api/lost — 비발디파크 습득물 목록 (소노 공식 분실물 센터 중계)

   원본: https://www.sonohotelsresorts.com/footer/customerCenter/lostCenter (robots.txt Allow: /)
         목록 API /api/hms/user/management/lostCenter/store/list — 공식 페이지가 쓰는 공개 API.
   - 비발디파크 쪽 사업장 4곳(비발디파크 8 · 소노펠리체 11 · 소노펠리체 빌리지 357 · 소노펫클럽 757)만, 최근 35일(보관 기간 1개월).
   - 원본 응답에는 내보내면 안 되는 칸이 섞여 있다. **허용 목록에 있는 칸만** 옮긴다.
   - 카드·지갑·신분증 설명란에 영문 이름이 적힌 경우가 있어, 이름 표기와 4자리 이상 숫자는 지우고 그 분류는 물건 이름만 낸다.
   - 연락처는 옮기지 않는다 — 공식 상세 페이지 링크로 보낸다.
   - 원본 부하를 줄이려고 격리 공간 메모리 + Cache API에 20분 보관. 앱은 이 값을 '자동 갱신'으로 쓴다. */

const UP = 'https://www.sonohotelsresorts.com/api/hms/user/management/lostCenter/store/list';
const PLACES = { 8: '비발디파크', 11: '소노펠리체', 357: '소노펠리체 빌리지', 757: '소노펫클럽' };
const DAYS = 35;
const TTL = 20 * 60 * 1000;
const SENSITIVE = /^(01|02|03)$/;                       // 지갑 · 신분증/면허증/여권/시즌권 · 신용카드/기타카드
let MEM = null;

const json = (obj, status = 200, maxAge = 300) => new Response(JSON.stringify(obj), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${maxAge}`, 'x-content-type-options': 'nosniff' },
});

function ymd(d) { return new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, ''); }
// 이름 표기("이름 : GO KI HO", "성명: 홍길동")와 긴 숫자(카드·전화번호 조각)를 지운다
function scrub(s, max) {
  return String(s || '')
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/(이름|성명|name)\s*[:：]?\s*[^\s,/()]+(\s+[A-Za-z]+){0,3}/gi, '')
    .replace(/\d[\d\s-]{3,}\d/g, '••••')
    .replace(/\s+/g, ' ').trim().slice(0, max);
}
function pick(r) {
  if (r.showKoYn !== 'Y' || r.useYn !== 'Y' || r.returnType !== 'REGISTRATION') return null;
  const name = scrub(r.articleNm, 40) || scrub(r.lostTypeNm, 20);
  let desc = SENSITIVE.test(String(r.lostType)) ? '' : scrub([r.articleDesc, r.articleEtc].filter(Boolean).join(' · '), 80);
  if (desc === name || desc === '.' || /문의 가능 시간/.test(desc)) desc = '';
  const seq = Number(r.lostStoreSeq);
  if (!Number.isFinite(seq)) return null;
  return {
    id: seq,
    place: PLACES[r.placeCd] || scrub(r.placeNm, 20),
    type: scrub(r.lostTypeNm, 24), cat: String(r.lostType || '').slice(0, 2),
    name, desc,
    where: scrub(r.foundPlace, 40),
    date: String(r.foundDt || '').slice(0, 10),
    keep: scrub(r.depositPlace, 30),
    no: /^\d{1,3}-\d{3,9}$/.test(String(r.mngmNo || '')) ? String(r.mngmNo) : '',   // 관리번호(공식 문의 때 쓰는 번호) — 형식만 확인
  };
}

async function upstream(code, from, to) {
  const u = `${UP}?lang=ko&deviceType=MO&mobileAppYn=N&page=1&size=400&lostAtFrom=${from}&lostAtTo=${to}&placeCd=${code}&lostType`;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(u, { signal: ctl.signal, headers: { accept: 'application/json', 'user-agent': 'vivaldis-guest (lost-and-found relay; +https://vivaldis-guest.pages.dev)' } });
    if (!r.ok) throw new Error('status ' + r.status);
    const j = await r.json();
    if (!j || !Array.isArray(j.body)) throw new Error('shape');
    return j.body;
  } finally { clearTimeout(t); }
}

export async function onRequestGet({ request, waitUntil }) {
  // 다른 사이트에서 이 목록을 긁어 가지 못하게 — 같은 사이트 요청(또는 주소창 직접 열기)만
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return json({ error: 'forbidden' }, 403, 0);

  if (MEM && Date.now() - MEM.t < TTL) return json(MEM.body);
  const cache = caches.default, key = new Request(new URL('/api/lost?cache=1', request.url).toString());
  try { const hit = await cache.match(key); if (hit) return hit; } catch { /* pages.dev에서는 캐시가 없을 수 있다 */ }

  const now = new Date(), from = ymd(new Date(now.getTime() - DAYS * 86400e3)), to = ymd(now);
  const res = await Promise.allSettled(Object.keys(PLACES).map((c) => upstream(c, from, to)));
  const ok = res.filter((x) => x.status === 'fulfilled');
  if (!ok.length) {
    if (MEM) return json({ ...MEM.body, stale: true }, 200, 60);
    return json({ error: 'upstream' }, 502, 0);
  }
  const seen = new Set(), items = [];
  for (const x of ok) for (const r of x.value) { const p = pick(r); if (p && !seen.has(p.id)) { seen.add(p.id); items.push(p); } }
  items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
  const body = { at: now.toISOString(), days: DAYS, partial: ok.length < res.length, items };
  MEM = { t: Date.now(), body };
  const resp = json(body);
  try { waitUntil(cache.put(key, new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=1200' } }))); } catch { /* 무시 */ }
  return resp;
}
