/* 투숙객 안내 — 내 객실(묵는 동·호수·객실 타입) 맞춤.
   브라우저(guest.js)와 Cloudflare 서버 함수(/api/chat)가 같은 코드를 쓴다. DOM을 건드리지 않는다.

   - 여기서 새 사실을 쓰지 않는다. 객실마다 kb.js의 **어느 줄**이 해당하는지만 가리킨다
     (표의 왼쪽 칸 rows 또는 목록 list의 앞머리). 보여 줄 값·번역은 kb.js 항목에서 그대로 꺼낸다.
     가리킨 줄이 kb.js에 없으면 조용히 빠진다 → node tools/guest-stay-check.cjs 로 검사.
   - 동 키(A/B/C/calm/pet/D)는 kb.js 동별 요청 물품(req-*)의 bld와 같다. 요청 물품 카드가 없는 곳은 req: null.
   - 호수는 이 기기에만 둔다(guest.js가 localStorage에). 서버로는 동·객실 타입·층만 보내고, 서버는 아래 목록에 있는 값만 받는다. */
'use strict';

const GuestStay = (() => {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const KB = () => root.GuestKB;

  /* 숙소 — place: places.js의 좌표 id · room: 객실 타입 항목 · types: [키, 항목 id, 표의 왼쪽 칸(없으면 항목 전체가 그 타입)]
     types는 kb.js 객실 타입 항목에 나온 것만. 층(fl)은 kb.js에 층 범위가 나온 곳만 */
  const BLDS = [
    { id: 'A', n: '소노벨 Tower A', place: 'b-A', req: 'req-A', re: /(tower|타워)\s*a\b|\ba\s*동|에이동|타워에이/i,
      types: [['suite', 'belle-suite']] },
    { id: 'B', n: '소노벨 Tower B', place: 'b-B', req: 'req-B', re: /(tower|타워)\s*b\b|\bb\s*동|비동|타워비/i,
      types: [['family', 'belle-family'], ['suite', 'belle-suite'], ['gold', 'belle-gold']] },
    { id: 'C', n: '소노벨 Tower C', place: 'b-C', req: 'req-C', re: /(tower|타워)\s*c\b|\bc\s*동|씨동|타워씨/i,
      types: [['family', 'belle-family'], ['suite', 'belle-suite']] },
    { id: 'D', n: '소노벨 Tower D (호텔)', place: 'b-D', req: 'req-D', re: /(tower|타워)\s*d\b|\bd\s*동|디동|타워디|호텔/i,
      types: [['sup', 'belle-hotel', '슈페리어'], ['dlx', 'belle-hotel', '디럭스']] },
    { id: 'calm', n: '소노캄', place: 'b-calm', req: 'req-calm', re: /소노캄|\bcalm\b/i,
      // Pet Club 패밀리·스위트는 소노캄 건물에 있다(kb.js req-pet: "소노캄 건물(패밀리·스위트)과 소노펫 건물 두 곳") — 요청 물품은 req-pet
      types: [['family', 'calm-rooms', '패밀리 (취사)'], ['suite', 'calm-rooms', '스위트 (취사)'], ['calmA', 'calm-rooms', '소노캄 A (미취사)'], ['calmB', 'calm-rooms', '소노캄 B (미취사)'],
        ['petFamily', 'pet-rooms', '패밀리 Pet Club'], ['petSuite', 'pet-rooms', '스위트 Pet Club']] },
    { id: 'pet', n: '소노펫', place: 'b-pet', req: 'req-pet', re: /소노펫|노블리안|pet\s*club|펫\s*클럽/i,
      types: [['family', 'pet-rooms', '패밀리 Pet Club'], ['suite', 'pet-rooms', '스위트 Pet Club'], ['silver', 'pet-rooms', '실버 Pet Club'], ['gold', 'pet-rooms', '골드 Pet Club'], ['pres', 'pet-rooms', '프레지덴셜 스위트']] },
    { id: 'felice', n: '소노펠리체', place: 'b-felice', req: null, re: /소노펠리체(?!\s*빌리지)|펠리체(?!\s*빌리지)|\bfelice\b(?!\s*village)/i,
      types: [['silver', 'felice-rooms', '실버 스위트'], ['gold', 'felice-rooms', '골드 스위트'], ['royal', 'felice-rooms', '로얄 스위트'], ['pres', 'felice-rooms', '프레지덴셜']] },
    { id: 'village', n: '소노펠리체 빌리지', place: null, req: null, re: /빌리지(?<!오션월드\s*빌리지)|\bvillage\b/i,
      types: [['silver', 'village-rooms', '실버 스위트'], ['gold', 'village-rooms', '골드 스위트'], ['royal', 'village-rooms', '로얄 스위트'], ['pres', 'village-rooms', '프레지덴셜'], ['pet', 'village-rooms', '펫 객실']] },
    { id: 'owv', n: '오션월드 빌리지', place: 'b-ow', req: null, re: /오션월드\s*빌리지|ocean\s*world\s*village/i,
      types: [], room: 'oceanworld-village' },
  ];
  // 프로토타입 없는 객체 + 자기 키만 — 'constructor'·'__proto__' 같은 값이 Object.prototype 쪽으로 새지 않게(들어오는 값은 손님 기기·요청 본문)
  const BLD = Object.assign(Object.create(null), Object.fromEntries(BLDS.map((b) => [b.id, b])));
  const bldOf = (id) => (typeof id === 'string' && Object.prototype.hasOwnProperty.call(BLD, id) ? BLD[id] : null);
  const roomIds = (b) => [...new Set([b.room, ...b.types.map((x) => x[1])].filter(Boolean))];

  /* 저장된 값 → 검사한 값. 모르는 동·타입은 버린다(서버도 이걸로 검사한다) */
  function norm(x) {
    if (!x || typeof x !== 'object') return null;
    const b = bldOf(x.b);                                               // 문자열만(배열·객체는 버린다)
    if (!b) return null;
    const t = typeof x.t === 'string' && b.types.some((y) => y[0] === x.t) ? x.t : null;
    const r = /^\d{3,5}$/.test(String(x.r || '')) ? String(x.r) : '';
    let f = Number(x.f);
    if (!Number.isInteger(f) || f < 1 || f > 40) f = r ? floorOf(r) : null;
    return { b: b.id, t, r, f };
  }
  // 호수 앞자리가 층이다(1804 → 18층, 414 → 4층)
  function floorOf(r) { const n = Number(r); if (!Number.isFinite(n) || n < 100) return null; const f = Math.floor(n / 100); return f >= 1 && f <= 40 ? f : null; }
  const typeOf = (s) => { const b = s && s.t && bldOf(s.b); return b ? b.types.find((y) => y[0] === s.t) || null : null; };
  const calmPet = (s) => !!s && s.b === 'calm' && (s.t === 'petFamily' || s.t === 'petSuite');
  // 요청 물품 카드 — 소노캄 건물의 Pet Club 객실은 소노펫 목록
  const reqOf = (s) => { const b = s && bldOf(s.b); return b ? (calmPet(s) ? 'req-pet' : b.req) : null; };

  /* 호수 → 층·객실 타입 분류 — 사용자가 2026-09-30 손님 앱 공개를 허락함.
     이 표만은 kb.js가 아니라 하우스맨 동별 업무 카드(층별 객실 타입·카드키 표 — 하우스맨 앱의 동별 빠른 참고에 있는 것)에서 옮긴 규칙이다.
     규칙이 없는 곳은 분류하지 않고 가능한 타입만 좁힌다(추측 금지). 호수 끝 두 자리 = 층 안 번호(2002·2035 같은 호수가 있다).
       Tower B: 골드 스위트 = 6~10층 1·4호(총 10객실) · 3~15층 취사 / 16~18층 세미취사(밥솥 등은 요청) / 19~20층 클린(취사 불가)
       Tower C: 2~8층 취사 / 9~12층 세미취사
       소노캄: 11~13층 펫 전용 객실(Pet Club)
       Tower A: kb.js 객실 표에 스위트뿐 → 호수와 상관없이 스위트 */
  const CARD = {
    B: { gold: [6, 10, [1, 4]], cook: [[3, 15, 'cook'], [16, 18, 'semi'], [19, 20, 'clean']] },
    C: { cook: [[2, 8, 'cook'], [9, 12, 'semi']] },
    calm: { pet: [11, 13] },
  };
  // { f: 층, t: 확정 타입 | null, ts: 가능한 타입, cook: 'cook'|'semi'|'clean'|null, by: 호수로 좁혀졌는지 }
  function classify(bId, r) {
    const b = bldOf(bId); if (!b) return null;
    const f = /^\d{3,5}$/.test(String(r || '')) ? floorOf(r) : null, no = f ? Number(r) % 100 : null, c = CARD[b.id] || {};
    const all = b.types.map((y) => y[0]);
    let ts = all;
    if (c.gold && f) ts = f >= c.gold[0] && f <= c.gold[1] && c.gold[2].includes(no) ? ['gold'] : ts.filter((x) => x !== 'gold');
    if (c.pet && f) ts = f >= c.pet[0] && f <= c.pet[1] ? ts.filter((x) => /^pet/.test(x)) : ts.filter((x) => !/^pet/.test(x));
    const cook = f && c.cook ? ((c.cook.find(([a, z]) => f >= a && f <= z) || [])[2] || null) : null;
    return { f, t: ts.length === 1 ? ts[0] : null, ts, cook, by: ts.length < all.length };
  }
  const cookOf = (s) => { const c = CARD[s.b] && CARD[s.b].cook; return c && s.f ? ((c.find(([a, z]) => s.f >= a && s.f <= z) || [])[2] || null) : null; };

  /* 이 객실에 해당하는 kb.js 줄: { 항목 id: { rows: [왼쪽 칸…], list: [앞머리…] } } */
  function picks(s) {
    const P = {};
    if (!s || !bldOf(s.b)) return P;
    const { b, t, f } = s;
    const add = (id, rows, list) => { const x = P[id] || (P[id] = { rows: [], list: [] }); x.rows.push(...(rows || [])); x.list.push(...(list || [])); };
    const calmAB = b === 'calm' && (t === 'calmA' || t === 'calmB');
    const resortFS = ['A', 'B', 'C', 'calm'].includes(b) && (t === 'family' || t === 'suite');
    const pet = b === 'pet' || calmPet(s);                              // 소노캄 건물 Pet Club도 반려동물 객실 규칙
    const cook = cookOf(s);                                             // 소노벨 B·C 층별 취사·세미취사·클린(업무 카드)

    add('checkin', b === 'owv' ? ['오션월드 빌리지'] : ['입실', '퇴실']);
    if (b === 'pet') add('front', ['소노펫클럽앤리조트 (소노펫 라운지)']);             // 소노캄 건물 Pet Club의 프런트는 자료에 없어 넣지 않는다
    if (b === 'village') add('front', ['소노펠리체 빌리지']);

    // 인원·침구 추가
    if (calmAB) { add('extra-person', ['소노캄 A·A코너·B']); add('extra-bedding', ['소노캄 A · A 코너 · B 객실']); }
    else if (b === 'D') add('extra-bedding', ['소노벨 Tower D 호텔']);
    else if (b !== 'owv') { add('extra-person', ['대부분 객실']); add('extra-bedding', ['침구 세트']); }

    // 타월 — 타입을 몰라도 동만으로 정해지는 곳은 정한다(Tower A·C는 패밀리·스위트뿐)
    if (b === 'D') add('towel', ['호텔 (Tower D)']);
    else if (b === 'felice' || b === 'village' || (b === 'B' && t === 'gold')) add('towel', ['소노펠리체 · 빌리지 · 소노벨 골드 스위트']);
    else if (pet || resortFS || (!t && (b === 'A' || b === 'C'))) add('towel', ['패밀리·스위트 · 소노펫 객실']);

    // 투숙 중 정비
    if (b === 'D') add('cleaning', ['호텔 (Tower D)']);
    else if (pet || (b === 'village' && t === 'pet')) add('cleaning', [], ['반려동물 동반 객실은']);
    else if (b === 'owv') add('cleaning', [], ['오션월드 빌리지는']);
    else if (!calmAB) {
      const g = { family: '패밀리 (3박 미만)', suite: '스위트', silver: '실버·골드 스위트', gold: '실버·골드 스위트', royal: '로얄 스위트·프레지덴셜', pres: '로얄 스위트·프레지덴셜' }[t];
      if (g) add('cleaning', ['3박 이상', g]);
    }

    // 욕실 비품
    if (b === 'D') add('amenity', ['호텔 (Tower D)', '호텔 유료 미니바']);
    else if (b === 'felice' || calmAB) { add('amenity', ['리조트 객실 (소노벨·소노캄 패밀리·스위트 등)', '소노펠리체 · 소노캄A·B']); if (b === 'felice') add('amenity', [], ['소노펠리체 객실에는']); }
    else if (!pet && (['A', 'B', 'C'].includes(b) || resortFS)) add('amenity', ['리조트 객실 (소노벨·소노캄 패밀리·스위트 등)']);

    // 주방 — 소노벨 B·C는 층으로 정해진다(업무 카드: 취사·세미취사·클린). A는 취사·미취사를 골라 예약하므로 짐작하지 않는다
    if (b === 'D' || b === 'owv' || calmAB || cook === 'clean') add('kitchen', ['미취사 객실']);
    else if ((b === 'calm' && resortFS) || cook === 'cook' || cook === 'semi') add('kitchen', ['취사 객실']);
    else if (b === 'felice') add('kitchen', [], ['소노펠리체는']);
    else if (b === 'pet') add('kitchen', [], ['소노펫 반려동물 객실은']);

    // 층마다 다른 것 (동별 요청 물품 카드의 층 안내)
    if (b === 'B' && f >= 16 && f <= 18) add('req-B', [], ['16~18층']);
    if (b === 'B' && f >= 19 && f <= 20) add('req-B', [], ['19~20층']);
    if (b === 'C' && f >= 9 && f <= 12) add('req-C', [], ['9~12층']);

    // 퇴실할 때 · 귀중품 · 주차 · 대여 · 수유실 · 전기차
    if (b === 'owv') add('checkout-guide', [], ['오션월드 빌리지는']);
    if (b === 'calm') add('checkout-guide', [], ['소노캄은']);
    if (pet) add('checkout-guide', [], ['반려동물 객실은']);
    if (b === 'D') add('valuables', [], ['호텔 객실']);
    if (b === 'village') add('parking', [], ['소노펠리체 빌리지는']);
    if (b === 'felice' || b === 'village') add('parking', [], ['소노펠리체 등 일부 숙소는']);
    if (b === 'felice') add('baby-rental', [], ['소노펠리체 유모차는']);
    const NURSE = { B: '소노벨 Tower B 1층 · 소노시즌 옆', C: '소노벨 Tower C 1층 · 프런트 뒤편', calm: '소노캄 1층 · 101호 옆', felice: '소노펠리체 Tower F 1층' };
    if (NURSE[b]) add('nursing', [NURSE[b]]);
    const EV = { A: '소노벨 Tower A', B: '소노벨 Tower B', D: '소노벨 D (호텔)', felice: '소노펠리체 야외 대형주차장', village: '소노펠리체 빌리지 Village J', owv: '오션월드 주차장 · 입구' };
    if (EV[b]) add('ev', [EV[b]]);

    // 객실 타입 표 — 행 하나가 그 타입인 항목(소노캄·소노펫·소노펠리체·빌리지·호텔)
    const ty = typeOf(s);
    if (ty && ty[2]) add(ty[1], [ty[2]]);
    return P;
  }

  /* 원문 항목에서 가리킨 줄의 번호 → 번역본의 같은 번호 줄을 쓴다(번역은 표 모양을 그대로 둔다) */
  function rowIdx(e, keys) { const out = []; for (const k of keys) { const i = (e.rows || []).findIndex((r) => r[0] === k); if (i >= 0 && !out.includes(i)) out.push(i); } return out; }
  function listIdx(e, heads) { const out = []; for (const h of heads) { const i = (e.list || []).findIndex((x) => x.startsWith(h)); if (i >= 0 && !out.includes(i)) out.push(i); } return out; }
  function mine(e, s) {
    const p = e && picks(s)[e.id];
    return p ? { rows: rowIdx(e, p.rows), list: listIdx(e, p.list) } : { rows: [], list: [] };
  }

  /* 소노벨 객실 표의 동별 값만 남긴다: "Tower B 56.2㎡ · Tower C 62.8㎡" → "56.2㎡", "Tower A·B 2개 · Tower C 1개" → "2개".
     동 표시가 없는 값은 그대로, 동 표시는 있는데 이 동이 없으면 null(그 줄을 뺀다) */
  function towerPart(v, b) {
    if (!['A', 'B', 'C', 'D'].includes(b)) return v;
    const segs = String(v).split(' · ');
    const parsed = segs.map((x) => /^(?:Tower\s+)?([A-D](?:·[A-D])*)\s+(.+)$/.exec(x.trim()));
    if (!parsed.some(Boolean)) return v;
    const hit = parsed.filter((m) => m && m[1].split('·').includes(b)).map((m) => m[2]);
    return hit.length ? hit.join(' · ') : null;
  }

  /* 서버용 — 손님이 고른 값을 고정 문장으로(손님이 친 글자는 들어가지 않는다) */
  function describe(s) {
    const b = s && bldOf(s.b); if (!b) return '';
    const ty = typeOf(s);
    const tname = ty ? (ty[2] || (KB() && KB().get(ty[1]) ? KB().get(ty[1]).t : '')) : '';
    return [b.n, tname, s.f ? `${s.f}층` : ''].filter(Boolean).join(' · ');
  }
  // 질문이 다른 숙소를 콕 집으면 내 객실 기준으로 바꾸지 않는다
  const namesOther = (q, s) => !!s && BLDS.some((x) => x.id !== s.b && x.re.test(String(q || '')));

  /* 근거 고르기 보정(서버)
     ① 다른 동의 요청 물품 카드는 내 동 카드로 ② 질문 주제(요리·수건·인원…)에 이 객실 해당 줄이 있는 항목은 맨 앞에 넣는다
     (평가 M06: Tower B 19층 손님의 "방에서 요리해도 돼요?"에 층 안내가 든 카드가 빠져 "취사 객실이면 가능"으로 틀림)
     ③ 방 자체를 물으면 내 객실 타입 항목도 */
  const TOPIC = [
    [/(요리|조리|취사|주방|부엌|밥솥|밥\s*해|냄비|프라이팬|후라이팬|전자레인지|렌지|cook|kitchen|料理|自炊|做饭|煮饭|厨房)/i, ['kitchen', 'REQ']],
    [/(수건|타월|타올|towel|タオル|毛巾)/i, ['towel', 'REQ']],
    [/(인원|몇\s*명|사람\s*더|extra\s*(guest|person)|人数|加人)/i, ['extra-person']],
    [/(침구|이불|베개|bedding|布団|被子|枕)/i, ['extra-bedding']],
    [/(청소|정비|clean|掃除|打扫)/i, ['cleaning']],
    [/(입실|퇴실|체크인|체크아웃|check.?in|check.?out|チェックイン|チェックアウト|入住|退房)/i, ['checkin']],
    [/(샴푸|칫솔|치약|어메니티|비누|드라이기|amenit|toothbrush|shampoo|歯ブラシ|牙刷)/i, ['amenity']],
    [/(요청|가져다|갖다|빌려|비품|물품|필요해)/i, ['REQ']],
  ];
  function focus(list, s, q) {
    if (!s || !bldOf(s.b) || namesOther(q, s)) return list;
    const b = bldOf(s.b), kb = KB(), own = reqOf(s) && kb.get(reqOf(s)), P = picks(s), text = String(q || '');
    const out = [];
    let placed = false;                                                   // 내 동 카드는 처음 걸린 요청 물품 카드 자리에
    for (const e of list) {
      if (/^req-/.test(e.id)) { if (own && !placed) { out.push(own); placed = true; } continue; }
      out.push(e);
      if (e.id === 'request-items' && own && !placed) { out.push(own); placed = true; }
    }
    const front = [];
    for (const [re, ids] of TOPIC) {
      if (!re.test(text)) continue;
      for (const id0 of ids) {
        const id = id0 === 'REQ' ? reqOf(s) : id0, e = id && kb.get(id);
        if (!e || front.includes(e)) continue;
        if (P[id] || (id0 === 'REQ' && !/^(kitchen)$/.test(ids[0]))) front.push(e);   // 이 객실 해당 줄이 있는 항목(요청·수건 질문은 내 동 카드도)
      }
    }
    const ty = typeOf(s), room = kb.get(ty ? ty[1] : (roomIds(b).length === 1 ? roomIds(b)[0] : ''));
    const merged = [...front, ...out.filter((e) => !front.includes(e))];
    if (room && /(방|객실|룸|room|숙소|침대|정원|몇\s*명|면적|평수|주방|취사|조리|밥솥|화장실|욕실)/i.test(text) && !merged.includes(room)) merged.push(room);
    return merged.filter(Boolean).slice(0, 7);
  }

  /* 서버용 — 근거 가운데 이 객실에 해당하는 줄을 "[번호] 줄"로(모델이 여러 경우 중 손님 것을 고르게). 값은 kb.js 원문 그대로 */
  function notes(s, sources) {
    const P = picks(s), out = [];
    (sources || []).forEach((e, i) => {
      const p = e && P[e.id]; if (!p) return;
      for (const k of p.rows) { const r = (e.rows || []).find((x) => x[0] === k); if (r) out.push(`[${i + 1}] ${r[0]}: ${r[1]}`); }
      for (const h of p.list) { const x = (e.list || []).find((y) => y.startsWith(h)); if (x) out.push(`[${i + 1}] ${x}`); }
    });
    return out.slice(0, 8);
  }

  return { BLDS, BLD, CARD, bldOf, norm, floorOf, typeOf, reqOf, classify, roomIds, picks, mine, rowIdx, listIdx, towerPart, describe, namesOther, focus, notes };
})();

(typeof window !== 'undefined' ? window : globalThis).GuestStay = GuestStay;
