/* 지식 인덱스 — 앱 안에 흩어진 지식을 같은 모양의 '청크'로 모아 한 번에 검색한다.

   왜 만들었나: 챗은 Store.sources만 뒤지고 있었다. 그래서 venues.js의 시설 41곳,
   faq.js의 52문항이 앱에는 있는데 챗에게는 없는 것과 같았다 — "볼링장 몇 시까지?"에
   답을 못 했다. 여기서 셋을 한 인덱스로 합친다.

   점수: 질문 토큰의 IDF 가중 합. 흔한 말(비발디·객실)은 가볍게, 드문 말(볼링장·추침)은 무겁게.
   우선순위(1내부<2VINFO<3공식홈<4메모)는 **같은 사실이 어긋날 때 무엇을 채택하는가**의 규칙이므로
   정렬 1순위가 아니라 가산점으로 쓴다. 그러지 않으면 질문과 무관한 내부 문서가
   딱 맞는 공식 자료를 늘 이긴다(종전 동작). 충돌 안내 문구는 그대로 유지한다. */
'use strict';

const Knowledge = (() => {
  const BLD_IDS = ['A', 'B', 'C', '캄', 'D', 'E'];
  const PRI_KO = ['', '① 내부', '② VINFO', '③ 공식홈', '④ 메모'];

  let cache = null, stamp = '';

  /* 다른 파일의 전역을 안전하게 집어온다.
     이 저장소는 모듈을 `const X = (() => {...})()`로 선언한다 — const 전역은 window에 붙지 않아
     `window.X`로 가드하면 통째로 건너뛰어진다(v0.19.0에 Nav가 이래서 죽었다). 두 경로를 다 본다. */
  function g(name) {
    if (typeof window !== 'undefined' && window[name]) return window[name];
    try { return eval(name); } catch { return null; }   // 선언되지 않았으면 ReferenceError
  }

  /* ── 토큰: 2글자 이상 한글/영숫자 덩어리에서 조사·어미를 떼어낸다 ──
     조사를 한 번만 떼면 "몇 시까지인가요?"가 '시까지'로 남는데, 이 말은 코퍼스에 드물어서
     IDF가 '볼링장'만큼 무겁게 잡힌다(= 질문의 뜻과 무관한 말이 답을 결정한다).
     그래서 더 떨어지지 않을 때까지 반복해 떼고, 1글자로 줄면 버린다.
     단 '층·방·키'처럼 1글자라도 현장에서 뜻이 있는 말은 남긴다. */
  // 두 글자 이상 어미는 자유롭게 뗀다. 한 글자 조사는 **떼고 나서 2글자 이상 남을 때만** 뗀다 —
  // 그러지 않으면 '추가'에서 '가'를 떼어 '추'가 되고 토큰이 통째로 사라진다(실제로 그랬다).
  const JOSA_LONG = /(까지|부터|에서|에게|이야|인가요|인가|한가요|하나요|되나요|인지|해줘|알려줘|나요|하면|이면)$/;
  const JOSA_SHORT = /(은|는|이|가|을|를|의|에|로|와|과|도|만)$/;
  const KEEP1 = new Set(['층', '방', '키', '동', '칼', '컵', '옷', '물']);
  // 손님/근무자가 쓰는 말 ↔ 자료에 적힌 말
  const SYN = {
    '입장료': ['요금'], '이용료': ['요금'], '가격': ['요금'], '입장권': ['요금', '이용권'],
    '영업시간': ['운영시간'], '몇시': ['운영시간'], '오픈': ['운영시간'], '마감': ['운영시간'],
    '전번': ['전화'], '연락처': ['전화', '문의'], '위치': ['어디', '층'],
    '정원': ['인원'], '평수': ['면적'], '넓이': ['면적'],
  };
  // 검색어에서 빼는 말들.
  // ① 뜻이 없는데 코퍼스에 드물어 IDF만 높게 잡히는 말
  // ② **의문사** — FAQ 제목이 죄다 질문문이라 '어디'가 제목에 걸려 가산점을 받고,
  //    정작 핵심어('세탁실')를 눌러 엉뚱한 FAQ가 1등이 됐다. 의문사는 무엇을 묻는지 가리지 못한다.
  const STOP = new Set([
    '있어', '있나', '있는', '없어', '없나', '해야', '어때', '뭐야', '어떻게', '그리고', '하는', '되는', '이런', '저런',
    '어디', '얼마', '언제', '무엇', '어느', '어떤', '누가', '몇시', '몇개', '몇장', '얼마나', '어디서', '어디에',
  ]);
  function stem(t) {
    let s = t, guard = 0;
    while (guard++ < 4) {
      const a = s.replace(JOSA_LONG, '');
      if (a !== s && a.length >= 1) { s = a; continue; }
      const b = s.replace(JOSA_SHORT, '');
      if (b !== s && b.length >= 2) { s = b; continue; }
      break;
    }
    return s;
  }
  function tokens(text) {
    const raw = String(text || '').match(/[가-힣A-Za-z0-9]{2,}/g) || [];
    const out = [];
    for (const t of raw) {
      const s = stem(t);
      if (s.length >= 2) out.push(s);
      else if (KEEP1.has(s)) out.push(s);
      // 한 글자 조사를 떼면 뜻 있는 한 글자가 되는 말은 그 글자도 함께 담는다 (층에 → 층)
      const k = t.replace(JOSA_SHORT, '');
      if (k !== t && k.length === 1 && KEEP1.has(k)) out.push(k);
    }
    return [...new Set(out)].filter((t) => t && !STOP.has(t));
  }

  /* ── 긴 본문을 읽을 만한 크기로 자른다 ──
     소스 본문은 '\n[머리말] 내용' 꼴이 많다. 줄을 먼저 쪼개고, 긴 줄은 문장 단위로 묶는다. */
  function splitBody(content, max) {
    const lim = max || 320;
    const out = [];
    for (const line of String(content).split('\n').map((s) => s.trim()).filter(Boolean)) {
      const head = (line.match(/^\[([^\]]{1,30})\]/) || [])[1] || '';
      if (line.length <= lim) { out.push({ head, text: line }); continue; }
      // 긴 줄은 문장으로 쪼개 lim 근처까지 다시 묶는다 (한 문장이 잘려 뜻이 끊기지 않게)
      const sents = line.split(/(?<=[.。!?])\s+|(?<=다\.)\s*/).map((s) => s.trim()).filter(Boolean);
      let buf = '';
      for (const s of sents) {
        if (buf && (buf + ' ' + s).length > lim) { out.push({ head, text: buf }); buf = head ? `[${head}] ${s}` : s; }
        else buf = buf ? buf + ' ' + s : s;
      }
      if (buf) out.push({ head, text: buf });
    }
    return out.length ? out : [{ head: '', text: String(content) }];
  }

  /* ── 청크 만들기 ── */
  function build() {
    const cs = [];
    const push = (o) => { o.text = String(o.text || '').trim(); if (o.text) cs.push(o); };

    // 1) 등록된 지식 소스 (챗 참조 체크가 켜진 것만)
    for (const s of Store.load().sources.filter((x) => x.enabled !== false)) {
      splitBody(s.content).forEach((part, i) => push({
        id: `${s.id}#${i}`, srcId: s.id, kind: 'source',
        title: part.head ? `${s.title} — ${part.head}` : s.title,
        docTitle: s.title, text: part.text,
        bld: s.bld, priority: s.priority || 4, custVisible: !!s.custVisible,
        meta: `${PRI_KO[s.priority] || ''} · ${(s.collectedAt || '').slice(0, 10)}${s.custVisible ? ' · 고객 안내 가능' : ' · 내부'}`,
      }));
    }

    // 2) 매장·시설 (공식홈에서 옮긴 것) — 한 곳당 한 청크
    const V = g('Venues');
    if (V) {
      const at = V.at();
      for (const v of V.all()) {
        const bits = [v.n, v.c, v.loc && `위치 ${v.loc}`, v.tel && `전화 ${v.tel}`, v.h && `운영시간 ${v.h}`];
        if (v.fee && v.fee.length) bits.push('요금 ' + v.fee.map(([k, val]) => `${k} ${val}`).join(' · '));
        if (v.note && v.note.length) bits.push(v.note.join(' · '));
        push({
          id: `venue-${v.p}-${v.n}`, kind: 'venue',
          title: v.n, docTitle: '매장·시설 안내 (공식홈)', text: bits.filter(Boolean).join(' · '),
          bld: BLD_IDS.includes(v.p) ? v.p : '*', priority: 3, custVisible: true,
          meta: `③ 공식홈 · ${at} 수집`,
        });
      }
    }

    // 3) 자주 묻는 것 — 손님용은 say(그대로 읽어 줄 문장)를 함께 들고 다닌다
    const F = g('FAQ');
    if (F) {
      F.guest.forEach((f, i) => push({
        id: `faq-g-${i}`, kind: 'faq', title: f.q, docTitle: '자주 묻는 것 — 손님 응대',
        text: `Q. ${f.q}\nA. ${f.a}`, say: f.say || null,
        bld: '*', priority: 3, custVisible: true, meta: `자주 묻는 것 · ${f.c}`,
      }));
      F.staff.forEach((f, i) => push({
        id: `faq-s-${i}`, kind: 'faq', title: f.q, docTitle: '자주 묻는 것 — 하우스맨 업무',
        text: `Q. ${f.q}\nA. ${f.a}`,
        bld: '*', priority: 1, custVisible: false, meta: `자주 묻는 것 · ${f.c} · 내부`,
      }));
    }

    for (const c of cs) c._hay = (c.title + ' ' + c.text).toLowerCase();
    // 문서빈도는 **검색할 때와 똑같은 규칙(부분문자열)** 으로 센다.
    // 토큰 단위로 세면 '어디'가 '어디서·어디에·어디인가요'를 못 세어 df가 작아지고,
    // 정작 매칭은 부분문자열이라 다 걸린다 → 흔한 말이 드문 말처럼 무거워진다(실제로 그랬다).
    return { cs, N: cs.length || 1, df: Object.create(null) };
  }

  function index() {
    const d = Store.load();
    const key = `${d.updatedAt}|${(d.sources || []).length}|${(d.sources || []).filter((s) => s.enabled !== false).length}`;
    if (!cache || stamp !== key) { cache = build(); stamp = key; }
    return cache;
  }
  function invalidate() { cache = null; stamp = ''; }

  // 질문에 나온 말만 세면 되므로 그때그때 세고 기억해 둔다 (청크 수가 수백 단위라 충분히 빠르다)
  function docFreq(ix, t) {
    if (ix.df[t] === undefined) { let n = 0; for (const c of ix.cs) if (c._hay.includes(t)) n++; ix.df[t] = n; }
    return ix.df[t];
  }
  const idf = (ix, t) => Math.log(1 + ix.N / (1 + docFreq(ix, t)));

  /* ── 검색 ──
     want: 질문에서 알아낸 동(없으면 null). 하드 필터가 아니라 가산점이다 —
     '펫 침구류'처럼 다른 동 자료에 답이 있는 질문을 통째로 놓치지 않기 위해서. */
  function search(text, opts) {
    const o = opts || {};
    const ix = index();
    let toks = tokens(text);
    if (!toks.length) return [];
    // 코퍼스에 아예 없는 말은 앞 두 글자로 한 번 더 시도한다.
    // '노래방'은 어디에도 없지만 '노래연습장(Viva Music)'이 있다 — 손님은 노래방이라고 부른다.
    const extra = [];
    for (const t of toks) {
      if (t.length >= 3 && !docFreq(ix, t.toLowerCase())) {
        const p = t.slice(0, 2);
        // 한글만 — 영어는 두 글자를 자르면 아무 낱말에나 걸린다('plmk' → Playground). '이상한'의 '이상'도 뜻이 달라 뺀다
        if (/^[가-힣]{2}$/.test(p) && p !== '이상' && docFreq(ix, p.toLowerCase())) extra.push(p);
      }
    }
    // 현장에서 같은 뜻으로 쓰는 말 — 자료는 「요금」이라 적혀 있는데 손님은 「입장료·이용료」라고 묻는다.
    for (const t of toks) { const sy = SYN[t]; if (sy) extra.push(...sy); }
    if (extra.length) toks = [...new Set([...toks, ...extra])];
    const want = o.bld || null;
    const out = [];
    // 한국어 질문은 주제어가 앞에 온다 — "오션월드 입장료", "사우나 요금", "루지월드 펫 탑승".
    // 첫 낱말을 더 무겁게 주지 않으면, 드물지만 뜻이 일반적인 말(입장료)이 주제어(오션월드)를 이긴다.
    const head = toks[0] ? toks[0].toLowerCase() : null;
    for (const c of ix.cs) {
      let score = 0, hit = 0;
      for (const t of toks) {
        const lt = t.toLowerCase();
        const w = idf(ix, lt) * (lt === head ? 1.8 : 1);
        if (c._hay.includes(lt)) { score += w; hit++; if (c.title.toLowerCase().includes(lt)) score += w * 0.6; }
      }
      if (!hit) continue;
      if (want) score += c.bld === want ? 1.2 : c.bld === '*' ? 0.3 : -0.4;
      score += (5 - (c.priority || 4)) * 0.25;          // 우선순위는 가산점 (정렬 1순위가 아니다)
      score += hit * 0.4;                                // 여러 낱말이 걸리면 조금 더 (하지만 지배하진 않게)
      if (o.custOnly && !c.custVisible) continue;
      out.push({ c, score, hit });
    }
    // 맞은 낱말 '개수'가 정렬을 지배하면 '어디·얼마' 같은 흔한 말이 정확한 한 방을 이긴다.
    // IDF 점수로 줄을 세운다. 동점이면 **내용이 더 담긴** 쪽을 먼저 — 청크는 이미 320자 근처로
    // 잘려 있어 길다고 장황하지 않고, 짧은 쪽을 고르면 40자짜리 꼬리 조각이 요금표를 이긴다.
    out.sort((a, b) => b.score - a.score || b.c.text.length - a.c.text.length);
    return out.slice(0, o.limit || 8);
  }

  /* ── AI에 넘길 자료 ──
     종전에는 활성 소스 전부를 3000자씩 통째로 넣었다. 자료가 늘수록 토큰이 터지고
     정확도가 떨어진다. 질문에 걸린 상위 청크만, 글자 예산 안에서 넘긴다. */
  function context(text, opts) {
    const o = opts || {};
    const hits = search(text, { bld: o.bld, limit: o.maxChunks || 14 });
    const budget = o.maxChars || 6000;
    const out = [];
    let used = 0;
    for (const { c } of hits) {
      if (used + c.text.length > budget) continue;
      used += c.text.length;
      out.push({ 제목: c.title, 출처: c.docTitle, 동: c.bld === '*' ? '공통' : c.bld, 고객안내가능: !!c.custVisible, 본문: c.text });
    }
    return out;
  }

  /* 앱 화면에 쓸 통계 (설정·스튜디오에서 "챗이 무엇을 알고 있나"를 보여주기 위해) */
  function stats() {
    const ix = index();
    const by = (k) => ix.cs.filter((c) => c.kind === k).length;
    return { chunks: ix.cs.length, sources: by('source'), venues: by('venue'), faqs: by('faq') };
  }

  return { search, context, tokens, stats, invalidate, PRI_KO };
})();

/* const 전역은 window에 붙지 않는다 — 다른 파일에서 window.Knowledge로 확인하므로 명시적으로 노출한다. */
window.Knowledge = Knowledge;
