/* POST /api/chat — 투숙객 안내 챗 (Cloudflare Pages Function)

   흐름: 질문 → (서버가) kb.js에서 근거 항목을 고름 → 손님 전용 프롬프트 + <자료> → Gemini(스트리밍) → 앱으로 NDJSON 중계
   - API 키는 Cloudflare 비밀값 GEMINI_API_KEY에만 있다. 앱·저장소에는 없다.
   - 근거는 서버가 직접 고른다. 앱이 보낸 '자료'는 받지 않는다(손님이 임의 자료를 끼워 넣지 못하게).
   - 수요 폭주(503)·한도(429)·지연이 잦아서 모델을 순서대로 바꿔 가며 시도한다.

   응답(application/x-ndjson, 한 줄에 하나):
     {"type":"meta","sources":[{"n":1,"id":"ow-fee","t":"오션월드 입장 요금"}],"live":["ski"],"day":"2026-12-22","model":"..."}
     (live: 답에 공식 운영상황을 함께 넘긴 시설 — 앱이 답 아래에 같은 값의 카드를 붙인다)
     {"type":"delta","t":"오늘은 ..."}   (여러 번)
     {"type":"done"}  또는  {"type":"error","code":"..."} */

import { KB, Search, Stay } from '../_lib/kb.js';
import { systemPrompt, userMessage, seoulNow, dateHints, answerLanguage, selfFix } from '../_lib/prompt.js';
import { getStatus, liveKinds, liveLines } from '../_lib/status.js';
import { countMiss, saidNone } from '../_lib/miss.js';

const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
// 사용자 결정(2026-09-30): lite 모델만 — flash-latest(3.5 Flash)는 단가가 약 4.5배. 실제 값은 wrangler.toml [vars] GEMINI_MODELS와 같게 둔다
const DEFAULT_MODELS = 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-2.5-flash-lite';
const MAX_Q = 300;
const MAX_HISTORY = 3;
const LIVE_WAIT = 2500;      // 공식 운영상황은 이만큼만 기다린다 — 원본이 느려도 답이 늦어지지 않게(받아 둔 값은 다음 질문이 쓴다)

/* 남용 방지 — 격리 공간(isolate)마다 따로 세는 최선의 제한이다. 진짜 상한은 Google 쪽 할당량으로 건다. */
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const h = hits.get(ip) || { m: now, mc: 0, d: now, dc: 0 };
  if (now - h.m > 60_000) { h.m = now; h.mc = 0; }
  if (now - h.d > 86_400_000) { h.d = now; h.dc = 0; }
  h.mc++; h.dc++;
  hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  return h.mc > 12 || h.dc > 200;
}

/* 연달아 실패한 모델은 잠시 건너뛴다(격리 공간마다). 평가에서 1순위 모델이 99번 중 4번만 답하고
   매번 최대 9초를 기다리게 해 첫 글자가 평균 5초 넘게 늦었다 → 몰림·한도(429/5xx)·시간 초과면 5분 쉬게 한다 */
const cool = new Map();
const cooling = (m) => (cool.get(m) || 0) > Date.now();

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

function clean(s, max) { return String(s || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max); }

/* 헤더가 올 때까지만 기다리는 fetch — 모델이 몰려서 늦으면 다음 모델로 */
/* 모델 세대마다 설정 이름이 다르다 — Gemini 3은 thinkingLevel, 2.5는 thinkingBudget(lite는 기본이 생각 안 함).
   2.5-flash-lite에 thinkingLevel을 보내면 400이 나서 마지막 대체 모델이 늘 실패하고 있었다 */
function forModel(model, body) {
  if (!/-2\.5-/.test(model) || !body.generationConfig || !body.generationConfig.thinkingConfig) return body;
  const { thinkingConfig, ...gc } = body.generationConfig;
  return { ...body, generationConfig: gc };
}

async function call(model, key, body, stream, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort('timeout'), ms);
  try {
    const url = `${API}${model}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`;
    const r = await fetch(url, {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(forModel(model, body)),
    });
    return { r, ctl, timer };
  } catch (e) {
    clearTimeout(timer);
    return { r: null, err: String(e) };
  }
}

/* 한글이 없는 질문(일본어·중국어 등)이 자료에 안 걸리면 가장 가벼운 모델로 한국어 검색어만 뽑는다 */
async function koreanQuery(q, key, models) {
  const body = {
    contents: [{ role: 'user', parts: [{ text: `다음 리조트 손님 질문을 한국어 검색어 몇 개로만 바꿔라. 설명 없이 검색어만, 공백으로 구분.\n질문: ${q}` }] }],
    // 출력 한도 40·4초였을 때 생각 토큰이 한도를 먹어 빈 값·잘린 값이 와 근거가 0건이 됐다(평가 L10·L11) → 넉넉히, 빈 값이면 다음 모델
    generationConfig: { temperature: 0, maxOutputTokens: 160, thinkingConfig: { thinkingLevel: 'low' } },
  };
  for (const m of models.slice(1).concat(models[0])) {
    const { r, timer } = await call(m, key, body, false, 6000);
    if (timer) clearTimeout(timer);
    if (!r || !r.ok) continue;
    try {
      const j = await r.json();
      const t = (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('')
        .replace(/[^가-힣a-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (/[가-힣]/.test(t)) return t;
    } catch { /* 다음 모델 */ }
  }
  return '';
}

/* 외국어 답에 한국어 문장이 섞였는지 — 괄호 속 한글(건물 이름 병기)·근거 번호는 빼고 센다 */
function wrongLang(text) {
  const plain = String(text).replace(/\([^)]*\)|（[^）]*）|\[\d+\]/g, '');
  if (/[ァ-ヺー][가-힣]|운영상황|현장 사정/.test(plain)) return true;          // 낱말 중간에서 글자가 바뀐 것("オー션월드")·지시문을 그대로 옮긴 것
  const ko = (plain.match(/[가-힣]/g) || []).length;
  const all = (plain.match(/[A-Za-z぀-ヿ一-鿿가-힣]/g) || []).length;
  return ko >= 6 && ko / Math.max(1, all) > 0.2;
}

export async function onRequestPost({ request, env, waitUntil }) {
  // 같은 사이트에서 부른 요청만 (다른 사이트가 이 키로 챗을 공짜로 쓰지 못하게)
  const origin = request.headers.get('Origin');
  const self = new URL(request.url).origin;
  if (!origin || origin !== self) return json({ error: 'forbidden' }, 403);
  if (!env.GEMINI_API_KEY) return json({ error: 'not_configured' }, 503);
  const ip = request.headers.get('CF-Connecting-IP') || 'x';
  if (limited(ip)) return json({ error: 'rate_limited' }, 429);

  let input;
  try {
    if (Number(request.headers.get('content-length') || 0) > 8000) throw new Error('big');
    input = await request.json();
  } catch { return json({ error: 'bad_request' }, 400); }
  const q = clean(input.q, MAX_Q);
  if (!q) return json({ error: 'empty' }, 400);
  const history = (Array.isArray(input.history) ? input.history : []).slice(-MAX_HISTORY)
    .map((h) => ({ q: clean(h && h.q, MAX_Q), a: clean(h && h.a, 800).replace(/\[\d+\]/g, '') }))
    .filter((h) => h.q && h.a);

  // 내 객실 — 동·타입·층만, stay.js 목록에 있는 값만 받는다(호수·손님이 친 글자는 받지 않는다)
  const stay = Stay.norm(input.stay && typeof input.stay === 'object' ? { b: input.stay.b, t: input.stay.t, f: input.stay.f } : null);

  const models = String(env.GEMINI_MODELS || DEFAULT_MODELS).split(',').map((s) => s.trim()).filter(Boolean);
  const now = seoulNow();
  const prev = history.length ? history[history.length - 1].q : '';

  // 한글이 없고 질문만으로 자료가 안 걸리면(일본어·중국어 등) 먼저 한국어 검색어로 바꾼다.
  // 이전 질문을 섞기 전에 해야 한다 — 안 그러면 이전 질문의 근거가 끼어들어 번역을 건너뛴다.
  // search.js가 일·중 자주 쓰는 말(地址→주소, 狗→반려동물…)을 먼저 한국어로 덧붙이고, 그래도 근거가 두 개 미만이면 번역 검색어를 더한다
  let sq = q;
  if (!/[가-힣]/.test(q) && Search.sources(q, '').length < 2) {
    const kq = await koreanQuery(q, env.GEMINI_API_KEY, models);
    if (kq) sq = `${q} ${kq}`;
  }
  const sources = Stay.focus(Search.sources(sq, prev), stay, q);   // 다른 동 요청 물품 → 내 동, 질문 주제의 내 객실 줄이 있는 항목을 앞에
  const mineStay = stay && !Stay.namesOther(q, stay) ? { desc: Stay.describe(stay), notes: Stay.notes(stay, sources) } : '';
  const lang = answerLanguage(q);

  // 스키·오션월드 질문이면 공식 운영상황(오늘·내일·질문 속 날짜)을 함께 넘긴다. 늦거나 실패하면 자료만으로 답한다
  const hints = dateHints(q, now);
  const kinds = liveKinds(sq, sources);
  let live = '', liveDay = '';
  if (kinds.length) {
    const job = getStatus(self, waitUntil).catch(() => null);
    if (waitUntil) waitUntil(job);
    const st = await Promise.race([job, new Promise((r) => setTimeout(() => r(null), LIVE_WAIT))]);
    const days = [...new Set(hints.map((h) => h.iso))];
    live = st && st.day === now.date ? liveLines(st, now, days, kinds) : '';      // 어제 받은 값은 쓰지 않는다
    if (live) liveDay = days.length === 1 ? days[0] : now.date;
  }

  const contents = [];
  for (const h of history) {
    contents.push({ role: 'user', parts: [{ text: h.q }] });
    contents.push({ role: 'model', parts: [{ text: h.a }] });
  }
  contents.push({ role: 'user', parts: [{ text: userMessage(sources, q, Search.entryText, now.date, hints, mineStay, { live, collectedAt: KB.AT }) }] });   // 질문 속 날짜는 서버가 푼다
  const body = {
    systemInstruction: { parts: [{ text: systemPrompt(now, KB.AT, lang) }] },
    contents,
    generationConfig: { temperature: 0.2, topP: 0.9, maxOutputTokens: 2048, thinkingConfig: { thinkingLevel: 'low' } },
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
    ],
  };

  // 모델을 순서대로: 첫 모델은 조금 더 기다려 주고, 나머지는 빨리 넘긴다
  const connect = async (from, b = body, to = models.length) => {
    const live = models.slice(from, to).some((m) => !cooling(m));
    for (let i = from; i < to; i++) {
      if (live && cooling(models[i])) continue;                          // 쉬는 중인 모델은 건너뛴다(모두 쉬는 중이면 그래도 시도)
      const c = await call(models[i], env.GEMINI_API_KEY, b, true, i === from && from === 0 ? 9000 : 7000);
      if (c.r && c.r.ok && c.r.body) { cool.delete(models[i]); return { c, i }; }
      if (c.timer) clearTimeout(c.timer);
      if (c.r && [401, 403].includes(c.r.status)) return null;           // 키 문제는 바꿔도 소용없다
      if (c.r && c.r.status === 400) continue;                            // 그 모델만 못 받는 설정일 수 있다 → 다음 모델
      cool.set(models[i], Date.now() + 300_000);
      if (cool.size > 50) cool.clear();
    }
    return null;
  };
  let first = await connect(0);
  if (!first) return json({ error: 'upstream_unavailable' }, 503);

  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const { readable, writable } = new TransformStream();
  const out = writable.getWriter();
  const send = (o) => out.write(enc.encode(JSON.stringify(o) + '\n'));

  /* 한 모델의 SSE를 앱으로 흘려보내고, 어떻게 끝났는지(finishReason)를 돌려준다 */
  async function relay(c) {
    const reader = c.r.body.getReader();
    let buf = '', text = '', finish = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        clearTimeout(c.timer);                                 // 첫 조각이 왔으면 시간 제한 해제
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith('data:')) continue;
          try {
            const j = JSON.parse(line.slice(5));
            const cand = j.candidates && j.candidates[0];
            const t = cand && cand.content ? (cand.content.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('') : '';
            if (t) { text += t; await send({ type: 'delta', t }); }
            if (cand && cand.finishReason) finish = cand.finishReason;
          } catch { /* 불완전한 줄은 건너뜀 */ }
        }
      }
    } catch { finish = finish || 'STREAM_ERROR'; } finally { clearTimeout(c.timer); }
    return { text, finish };
  }

  const pump = (async () => {
    try {
      await send({ type: 'meta', model: models[first.i], sources: sources.map((e, i) => ({ n: i + 1, id: e.id, t: e.t })), ...(live ? { live: kinds, day: liveDay } : {}) });
      let cur = first, langRetry = 0, fixRetry = 0;
      while (cur) {
        const { text, finish } = await relay(cur.c);
        if (finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT') { await send({ type: 'error', code: 'blocked' }); return; }
        // 정상 종료(STOP)만 완성으로 본다. 생각 토큰이 한도를 먹어 문장 중간에서 끊긴 경우(MAX_TOKENS 등)가
        // 실제로 있었다 → 다음 모델로 처음부터 다시 쓰고, 앱에는 'reset'을 보내 지우게 한다.
        const whole = text.trim() && (finish === 'STOP' || (!finish && /[.!?。요다)\]]\s*$/.test(text.trim())));
        // 외국어 질문에 한국어로 답했으면(평가: 일·중 8개 중 4개) 한 번만 다른 모델로 다시 쓴다
        if (whole && lang && wrongLang(text) && !langRetry) {
          // 언어를 한 번 더 못박아 다음 모델로 다시 쓰고, 다음 모델이 없거나 몰려 있으면 같은 모델로(같은 모델은 한국어를 되풀이하기 쉬웠다)
          langRetry++;
          const again = { ...body, contents: [...body.contents.slice(0, -1), { role: 'user', parts: [{ text: `${body.contents[body.contents.length - 1].parts[0].text}

(다시 쓰기: 방금 답이 한국어였다. 처음부터 끝까지 ${lang}로만 쓴다. 한글은 시설 이름 뒤 괄호 안에만.)` }] }] };
          const next = (cur.i + 1 < models.length && (await connect(cur.i + 1, again))) || (await connect(cur.i, again, cur.i + 1));
          if (next) { await send({ type: 'reset', model: models[next.i] }); cur = next; continue; }
        }
        if (whole && selfFix(text) && !fixRetry) {
          fixRetry++;
          const next = (cur.i + 1 < models.length && (await connect(cur.i + 1))) || (await connect(cur.i, body, cur.i + 1));
          if (next) { await send({ type: 'reset', model: models[next.i] }); cur = next; continue; }
        }
        if (whole) {
          await send({ type: 'done' });
          // 못 답한 질문은 주제와 횟수만 센다(질문 글은 남기지 않는다 — miss.js)
          if (!sources.length || saidNone(text)) await countMiss(env.MISS_DB, now.date, sq, lang);
          return;
        }
        const next = await connect(cur.i + 1);
        if (!next) { await send(text.trim() ? { type: 'error', code: 'incomplete' } : { type: 'error', code: 'empty' }); return; }
        await send({ type: 'reset', model: models[next.i] });
        cur = next;
      }
    } catch {
      await send({ type: 'error', code: 'stream' }).catch(() => {});
    } finally {
      await out.close().catch(() => {});
    }
  })();
  if (waitUntil) waitUntil(pump);

  return new Response(readable, {
    headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
}

export function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
