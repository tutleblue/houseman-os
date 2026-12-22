/* 소노 공식 운영상황 중계 — 오션월드(구역·어트랙션)와 스키&보드(시간대·슬로프). /api/status와 챗 서버가 같이 쓴다.

   원본: 공식홈 운영상황 화면이 쓰는 공개 API (로그인 불필요 — 2026-10-21 브라우저 네트워크 요청과 화면 코드로 확인)
     오션월드  https://www.sonohotelsresorts.com/oceanWorld/stauts   (주소의 stauts는 공식홈 철자 그대로)
     스키&보드 https://www.sonohotelsresorts.com/skiboard/status
     {statusAttraction|statusSki}/list?bgnYmd&statusSeq&searchFrom&searchTo  → 날짜별 구역(실내존…)·시간대(주간·야간…) 운영시간
     {statusAttraction|statusSki}/detail?statusSeq&statusYmd                 → 그날 어트랙션·슬로프별 운영 여부
     statusSeq는 공식 화면 메뉴에 박힌 값(오션월드 483, 스키&보드 비발디파크 1) — 비발디 것만, 손님이 고를 수 없다.
   - 공식 화면과 같은 모양으로만 묻는다: 한 번에 한 달 안 최대 10일. 다른 범위는 시험하지 않았다(추측 호출 금지).
   - 허용 목록 칸만 옮긴다. 나머지 칸은 버리고, 이름은 글자 종류·길이를 잘라 지시문이 될 수 없게 한다
     (챗 프롬프트에 들어간다). HTML 메모는 앱 표시용으로만 내고 챗 문장에는 넣지 않는다.
   - 스키 칸 이름은 2026-12-22 실제 응답과 대조했다(구역 = 주간·야간·심야, 슬로프마다 같은 순서의 openCd). 시즌 전에는 body가 null → '준비중'.
   - 원본 부하: 격리 공간 메모리 + Cache API 20분, 동시에 몰린 요청은 한 번만 원본에 간다. 날짜가 바뀌면 새로 받는다.

   챗 연결: chat.js가 liveKinds(질문, 근거)로 오션월드·스키 질문인지 보고 getStatus를 2.5초까지만 기다린 뒤
     liveLines를 userMessage({ live })로 넘긴다. 늦거나 실패하면 빈 문자열 → 예전처럼 <자료>만으로 답한다.
     prompt.js 근거 규칙 7이 "그날 운영시간·운영 여부는 <공식 운영상황>이 <자료>보다 우선"을 정한다. */

const API = 'https://www.sonohotelsresorts.com/api/hms/user/management/';
const COMMON = 'lang=ko&deviceType=MO&mobileAppYn=N';                       // 공식 화면이 붙이는 값 그대로
export const STATUS_PAGES = {
  ocean: 'https://www.sonohotelsresorts.com/oceanWorld/stauts',
  ski: 'https://www.sonohotelsresorts.com/skiboard/status',
};
const SRC = { ocean: { api: 'statusAttraction', seq: 483 }, ski: { api: 'statusSki', seq: 1 } };
const DAYS = 10;
const TTL = 20 * 60 * 1000;
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
let MEM = null;
// 진행 중인 불러오기(Promise)를 전역에 두고 요청끼리 나눠 쓰지 말 것 — Workers는 한 요청의 통신을 다른 요청이 기다리지 못해
// 두 번째 질문부터 운영상황이 빠진 적이 있다(2026-12-22 라이브). 전역에는 다 받은 값(MEM)만 둔다.

// 이름은 첫 줄만, 한글·영문·숫자와 몇 가지 기호만, 길이 제한 — 원본에 무엇이 들어 있든 문장·지시가 되지 못하게
// 로마 숫자는 보통 숫자로 — 지우면 '테크노Ⅰ·Ⅱ'가 둘 다 '테크노'가 된다
const ROMAN = { 'Ⅰ': ' 1', 'Ⅱ': ' 2', 'Ⅲ': ' 3', 'Ⅳ': ' 4', 'Ⅴ': ' 5' };
const name = (s, max = 24) => String(s ?? '').split(/[\r\n]/)[0].replace(/[Ⅰ-Ⅴ]/g, (c) => ROMAN[c]).replace(/[^가-힣ㄱ-ㅎA-Za-z0-9 &()·.,~/+-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
// 메모(HTML)는 태그를 벗기고 전화번호 모양은 가린다 — 앱 표시용
function memo(s, max) {
  return String(s ?? '')
    .replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\b\d{2,4}[-.)\s]\d{3,4}[-.\s]\d{4}\b|\b1\d{3}-\d{4}\b/g, '(번호는 공식 페이지)')
    .replace(/\s+/g, ' ').trim().slice(0, max);
}
const hhmm = (s) => (/^\d{4}$/.test(String(s)) ? `${String(s).slice(0, 2)}:${String(s).slice(2)}` : '');
const iso = (s) => (/^\d{8}$/.test(String(s)) ? `${String(s).slice(0, 4)}-${String(s).slice(4, 6)}-${String(s).slice(6)}` : '');
const code = (s) => (/^[A-Z_]{2,16}$/.test(String(s)) ? String(s) : '');
const list = (a, n) => (Array.isArray(a) ? a.slice(0, n) : []);

/* 한국 날짜(그날 UTC 자정의 ms) — 서버(Cloudflare)는 UTC라 직접 계산한다 */
function kday(d = new Date()) { const k = new Date(d.getTime() + 9 * 3600e3); return Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()); }
const ymd = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');

/* 오늘부터 DAYS일을 공식 화면과 같은 묶음(한 달 안, 최대 10일)으로 나눈다 — 10/28이면 [10/28~10/31], [11/1~11/6] */
function windows(start) {
  const end = start + (DAYS - 1) * 86400e3, out = [];
  for (let from = start; from <= end && out.length < 3;) {
    const f = new Date(from), eom = Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0);
    const to = Math.min(eom, from + 9 * 86400e3, end);
    out.push([ymd(from), ymd(to)]);
    from = to + 86400e3;
  }
  return out;
}

async function up(path, params) {
  const u = `${API}${path}?${COMMON}&${new URLSearchParams(params)}`;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(u, { signal: ctl.signal, headers: { accept: 'application/json', 'user-agent': 'vivaldis-guest (status relay; +https://vivaldis-guest.pages.dev)' } });
    if (!r.ok) throw new Error('status ' + r.status);
    const j = await r.json();
    if (!j || j.success !== true) throw new Error('shape');
    return j.body ?? null;                                                   // 준비중이면 null
  } finally { clearTimeout(t); }
}

/* 구역(오션월드 실내존·야외존…) 또는 시간대(스키 주간·야간…) 하나 */
function zone(z, ski) {
  const open = z.openYn === 'Y';
  const out = { name: name(ski ? z.statusTimezoneNm : z.statusLocationNm, 16), open, from: open ? hhmm(z.bgnTime) : '', to: open ? hhmm(z.endTime) : '' };
  if (ski) { out.fromNext = open && z.bgnNextDayYn === 'Y'; out.toNext = open && z.endNextDayYn === 'Y'; } else out.note = memo(z.etc, 80);
  return out;
}
function day(d, ski) {
  const date = iso(d.statusYmd);
  if (!date) return null;
  return { date, zones: list(ski ? d.dateTimezoneList : d.locationTimeList, 8).map((z) => zone(z || {}, ski)).filter((z) => z.name), note: memo(d.etc, 120) };
}
// 오션월드 상세: 구역마다 facilityList(어트랙션). 상태 코드는 공식 화면 코드에 OPEN·CLOSE·CROSS(교차운영)·PART·EXCELLENT·GOOD·NORMAL
function attractions(body) {
  const out = [];
  for (const loc of list(body.locationTimeList, 8)) {
    for (const f of list(loc && loc.facilityList, 60)) {
      const n = name(f && f.attractionNm);
      if (!n) continue;
      const c = code(f.statusOpenCd);
      out.push({ name: n, zone: name(loc.statusLocationNm, 16), state: name(f.statusOpenCdNm, 10) || c, open: c ? c !== 'CLOSE' : null, note: memo(f.statusOpenNote, 60) });
    }
  }
  return out;
}
// 스키 상세: 공식 화면은 첫 시간대의 courseList를 슬로프 목록으로 그린다 — 슬로프마다 시간대별 openCd/openCdNm
function slopes(body) {
  const host = list(body.dateTimezoneList, 8).find((t) => t && Array.isArray(t.courseList) && t.courseList.length);
  return list(host && host.courseList, 40).map((c) => {
    const states = list(c && c.dateCourseTimezoneList, 8).map((x) => ({ code: code(x && x.openCd), state: name(x && x.openCdNm, 10) }));
    return { name: name(c && c.courseNm), level: name(c && c.courseCdNm, 12), states, open: states.some((s) => s.code && s.code !== 'CLOSE') };
  }).filter((c) => c.name);
}

async function one(key, start) {
  const s = SRC[key], ski = key === 'ski';
  const parts = await Promise.all(windows(start).map(([from, to]) => up(`${s.api}/list`, { bgnYmd: from, statusSeq: s.seq, searchFrom: from, searchTo: to })));
  const days = parts.flatMap((b) => list(b && b.dateList, 31)).map((d) => day(d || {}, ski)).filter(Boolean);
  // 어트랙션·슬로프는 상세에만 있다 — 문을 여는 날만, 오늘·내일 두 번까지
  const want = [start, start + 86400e3].map(ymd).filter((d) => { const x = days.find((y) => y.date === iso(d)); return x && x.zones.some((z) => z.open); });
  const got = await Promise.allSettled(want.map((d) => up(`${s.api}/detail`, { statusSeq: s.seq, statusYmd: d })));
  const detail = {};
  got.forEach((g, i) => { if (g.status === 'fulfilled' && g.value) detail[iso(want[i])] = ski ? slopes(g.value) : attractions(g.value); });
  return { page: STATUS_PAGES[key], ready: days.length > 0, days, [ski ? 'slopes' : 'attractions']: detail, missing: got.some((g) => g.status === 'rejected') };
}

async function load() {
  const start = kday();
  const res = await Promise.allSettled([one('ocean', start), one('ski', start)]);
  if (res.every((r) => r.status === 'rejected')) return null;
  const [ocean, ski] = res.map((r) => (r.status === 'fulfilled' ? r.value : null));
  return { at: new Date().toISOString(), day: iso(ymd(start)), ocean, ski, partial: res.some((r) => r.status === 'rejected' || r.value.missing) };
}

/* 운영상황 — 20분 캐시. 원본이 모두 실패하면 지난 값(stale) 또는 null */
export async function getStatus(origin, waitUntil) {
  const today = iso(ymd(kday()));
  if (MEM && MEM.body.day === today && Date.now() - MEM.t < TTL) return MEM.body;
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(new URL('/api/status?cache=1', origin).toString());
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) {
        const body = await hit.json(), t = Date.parse(body.at) || 0;
        if (body.day === today && Date.now() - t < TTL) { MEM = { t, body }; return body; }
      }
    } catch { /* pages.dev에서는 캐시가 없을 수 있다 */ }
  }
  const body = await load().catch(() => null);
  if (!body) return MEM ? { ...MEM.body, stale: true } : null;
  if (!MEM || MEM.body !== body) {
    MEM = { t: Date.now(), body };
    if (cache) {
      try {
        const p = cache.put(key, new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=1200' } }));
        if (waitUntil) waitUntil(p); else await p;
      } catch { /* 무시 */ }
    }
  }
  return body;
}

/* 챗 프롬프트에 넣을 고정 문장 — 서버가 원본 값으로만 만든다(손님이 친 글자는 섞이지 않는다).
   now: prompt.js seoulNow(), dates: 질문 속 날짜(dateHints의 iso). 오늘·내일 + 질문 날짜 중 원본에 있는 날만, 최대 4일.
   원본에 그날이 없으면 그 날짜는 말하지 않는다(모델이 <자료>로 답하게). 아무것도 없으면 빈 문자열.
   kinds: 'ocean'·'ski' 중 질문과 맞는 것만 — 스키 질문에 오션월드 시간이 섞이지 않게. */
export function liveLines(st, now, dates = [], kinds = ['ocean', 'ski']) {
  if (!st || !now || !/^\d{4}-\d{2}-\d{2}$/.test(now.date)) return '';
  const base = Date.parse(now.date + 'T00:00:00Z');
  const isoOf = (t) => new Date(t).toISOString().slice(0, 10);
  const today = isoOf(base), tomorrow = isoOf(base + 86400e3);
  const want = [...new Set([today, tomorrow, ...dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))])].slice(0, 4).sort();
  const md = (d) => { const x = new Date(d + 'T00:00:00Z'); return `${x.getUTCMonth() + 1}/${x.getUTCDate()}(${WEEK[x.getUTCDay()]})${d === today ? ' 오늘' : d === tomorrow ? ' 내일' : ''}`; };
  const time = (z) => (z.open ? `${z.fromNext ? '익일 ' : ''}${z.from}~${z.toNext ? '익일 ' : ''}${z.to}` : '미운영');
  // 상태 이름별로 묶는다 — "운영: 파도풀, 키즈풀 / 운휴: 파라오스파"
  const group = (items, label) => {
    const by = new Map();
    for (const it of items) { const k = label(it); if (k) by.set(k, [...(by.get(k) || []), it.name]); }
    return [...by].map(([k, names]) => `${k}: ${names.join(', ')}`).join(' / ');
  };
  const checked = st.at ? new Date(Date.parse(st.at) + 9 * 3600e3).toISOString().slice(11, 16) : '';
  const head = (what) => `${what} 공식 운영상황(소노 홈페이지, ${checked} 확인${st.stale ? ' · 최신 값을 못 받아 지난 값' : ''})`;
  const out = [];
  const facility = (kind, f, what, detailKey, detailWord, label) => {
    if (!f || !kinds.includes(kind)) return;
    if (!f.ready) { out.push(`${head(what)}: 준비중(운영 일정이 아직 올라오지 않음)`); return; }
    const lines = [];
    for (const d of want) {
      const x = f.days.find((y) => y.date === d);
      if (!x) continue;
      const items = (f[detailKey] || {})[d] || [];
      const g = items.length ? group(items, (it) => label(it, x)) : '';
      lines.push(`- ${md(d)}: ${x.zones.map((z) => `${z.name} ${time(z)}`).join(', ') || '운영시간 정보 없음'}${g ? ` | ${detailWord} ${g}` : ''}`);
    }
    // 원본은 지난 날짜를 빼고 준다 → 자정이 지나면 어젯밤에 시작한 심야 스키는 알 수 없다
    if (lines.length && kind === 'ski' && now.time < '06:00') lines.push('- 지금은 자정이 지난 시각이다. 어젯밤에 시작한 심야 운영이 지금도 이어지는지는 이 값에 없으니, 물으면 모른다고 하고 공식 운영상황 페이지나 스키장에 확인하라고 안내한다');
    if (lines.length) out.push(`${head(what)}\n${lines.join('\n')}`);
  };
  facility('ocean', st.ocean, '오션월드', 'attractions', '어트랙션', (a) => a.state);
  facility('ski', st.ski, '스키&보드', 'slopes', '슬로프', slopeWhen);
  return out.join('\n');
}

/* 슬로프가 언제 여는지 — "주간·야간 운영" / "운휴". 시간대 순서는 그날 구역(주간·야간·심야)과 같다 */
export function slopeWhen(c, day) {
  const on = c.states.map((s, i) => (s.code && s.code !== 'CLOSE' ? i : -1)).filter((i) => i >= 0);
  if (!on.length) return c.open ? '운영' : '운휴';
  const zs = day && day.zones.length === c.states.length ? day.zones.map((z) => z.name) : null;
  return zs ? `${on.map((i) => zs[i]).join('·')} 운영` : '운영';
}

/* 질문이 어느 시설 운영상황을 묻는지 — 질문 낱말이 먼저, 없으면 첫 근거의 분류. 스노위랜드·곤돌라·루지는 이 중계에 없다 */
const ASK_SKI = /스키|슬로프|리프트|보드\s?(타|장|탈)|스노보드|스노우보드|심야\s?(스키|보드|운영)|\bski|slope|snowboard|lift (ticket|pass)|スキー|スノーボード|ゲレンデ|リフト|滑雪|滑雪场|雪道|缆车票/i;
const ASK_OCEAN = /오션\s?월드|워터\s?파크|실내존|야외존|파도풀|유수풀|\bocean ?world|water ?park|オーシャンワールド|ウォーターパーク|プール|海洋世界|水上乐园/i;
export function liveKinds(q, sources = []) {
  const out = [];
  if (ASK_SKI.test(q)) out.push('ski');
  if (ASK_OCEAN.test(q)) out.push('ocean');
  if (!out.length && sources[0]) {
    if (/^ski($|-)/.test(sources[0].id)) out.push('ski');
    else if (/^ow-/.test(sources[0].id)) out.push('ocean');
  }
  return out;
}
