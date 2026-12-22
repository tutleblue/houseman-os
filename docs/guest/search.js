/* 투숙객 안내 — 찾기 엔진. 브라우저(guest.js)와 Cloudflare 서버 함수(/api/chat)가 **같은 코드**로 근거를 고른다.
   DOM을 건드리지 않는다. GuestKB(kb.js)만 쓴다.

   - search(q)   질문 → 낱말(조사 제거·동의어·IDF) → 항목 점수
   - resolve(q)  규칙만으로 보여 줄 답 (AI가 없거나 실패할 때의 답이기도 하다)
   - sources(q, prev)  AI에 넘길 근거 항목 — 이전 질문을 섞어 "거기 몇 시까지?" 같은 후속 질문도 찾는다
   - entryText(e, day) 항목 하나를 AI가 읽을 평문으로 (오늘 날짜의 시즌 요금만, 지난 기간 항목 제외) */
'use strict';

const GuestSearch = (() => {
  const KB = (typeof window !== 'undefined' ? window : globalThis).GuestKB;
  const JOSA_LONG = /(인데요|인데|이라서|에서는|까지|부터|에서|에게|이야|인가요|인가|한가요|하나요|되나요|인지|해줘|알려줘|주세요|나요|하면|이면|이에요|예요|이요|어요|아요)$/;
  const JOSA_SHORT = /(은|는|이|가|을|를|의|에|로|와|과|도|만|요)$/;
  const STOP = new Set([
    '있어', '있나', '있는', '있나요', '없어', '없나', '해야', '어때', '뭐야', '뭐가', '어떻게', '그리고', '하는', '되는', '이런', '저런',
    '어디', '얼마', '언제', '무엇', '어느', '어떤', '누가', '몇개', '몇장', '얼마나', '어디서', '어디에', '알려', '궁금', '싶어', '싶은',
    '가능', '혹시', '정도', '지금', '오늘', '여기', '거기', '좀', '제일', '가장',
  ]);
  // 뜻이 넓어서 이것만으로는 무엇을 찾는지 정할 수 없는 말
  const GENERIC = new Set(['요금', '가격', '운영시간', '시간', '몇시', '위치', '전화', '번호', '연락처', '할인', '이용', '안내', '문의', '정보',
    '비발디', '비발디파크', '리조트', '소노', '입장료', '이용료', '영업시간', '오픈', '마감', '비용', '금액']);
  const SYN = {
    '입장료': ['요금'], '이용료': ['요금'], '가격': ['요금'], '비용': ['요금'], '금액': ['요금'], '입장권': ['요금'],
    '영업시간': ['운영시간'], '몇시': ['운영시간'], '오픈': ['운영시간'], '마감': ['운영시간'],
    '워터파크': ['오션월드'], '물놀이': ['오션월드'], '수건': ['타월'], '타올': ['타월'], '강아지': ['반려'], '애견': ['반려'],
    '체크인': ['입실'], '체크아웃': ['퇴실'], '편의점': ['굿앤굿스'], '마트': ['굿앤굿스'], '노래방': ['노래'], '키즈카페': ['키즈'],
    '썰매': ['스노위랜드'], '눈썰매': ['스노위랜드'], '밥': ['식당'], '맛집': ['식당'], '애기': ['아기'], '아이': ['어린이'], '아이들': ['어린이'], '애들': ['어린이'], '맡길': ['맡기'],
  };
  // 외국인 손님 — 영어 낱말을 자료의 한국어로 (자료는 한국어뿐). 일본어·중국어는 서버가 한 번 번역해서 찾는다
  Object.assign(SYN, {
    breakfast: ['조식'], brunch: ['조식'], dinner: ['저녁'], lunch: ['식당'], restaurant: ['식당'], food: ['식당'], eat: ['식당'],
    cafe: ['카페'], coffee: ['카페'], bbq: ['바비큐'], barbecue: ['바비큐'], checkin: ['입실'], checkout: ['퇴실'], late: ['늦은'],
    ocean: ['오션월드'], waterpark: ['오션월드'], pool: ['수영장'], infinity: ['인피니티'], sauna: ['사우나'], spa: ['사우나'], gym: ['피트니스'], fitness: ['피트니스'],
    bus: ['버스'], shuttle: ['셔틀'], parking: ['주차'], park: ['주차'], taxi: ['버스'], address: ['주소'], charger: ['충전'], charging: ['충전'], ev: ['전기차'],
    convenience: ['굿앤굿스'], store: ['굿앤굿스'], mart: ['굿앤굿스'], pharmacy: ['약국'], medicine: ['약국'], hospital: ['병원'], clinic: ['의무실'], doctor: ['의무실'],
    pet: ['반려'], pets: ['반려'], dog: ['반려'], dogs: ['반려'], ski: ['스키'], snowboard: ['스키'], lift: ['리프트'], lifts: ['리프트'], slope: ['슬로프'], slopes: ['슬로프'], snowy: ['스노위랜드'], sled: ['스노위랜드'], sledding: ['스노위랜드'],
    prices: ['요금'], fees: ['요금'], fireworks: ['불꽃쇼'], countdown: ['카운트다운'], gondola: ['곤돌라'], luge: ['루지'], sheep: ['양떼목장'],
    bowling: ['볼링'], karaoke: ['노래'], arcade: ['오락실'], kids: ['키즈'], children: ['어린이'], child: ['어린이'], baby: ['아기'], stroller: ['유모차'],
    wifi: ['와이파이'], towel: ['타월'], towels: ['타월'], toothbrush: ['칫솔'], amenities: ['칫솔'], laundry: ['세탁'], smoking: ['흡연'], lost: ['분실물'],
    price: ['요금'], fee: ['요금'], cost: ['요금'], hours: ['운영시간'], open: ['운영시간'], room: ['객실'], bedding: ['침구'], extra: ['추가'],
    calm: ['소노캄'], belle: ['소노벨'], felice: ['소노펠리체'], village: ['빌리지'], hongcheon: ['홍천'], chuncheon: ['춘천'], yangdeok: ['양덕원'],
  });
  /* 일본어·중국어 질문 — 낱말 정규식([가-힣a-z0-9])에 안 걸리므로 자주 묻는 말을 자료의 한국어로 덧붙인다.
     서버의 한국어 검색어 번역(가벼운 모델)이 빈 값·잘린 값을 줘 "주소"·"반려견"을 못 찾던 일(평가 L10·L11)의 대비책이자, 앱 규칙 답에도 쓰인다 */
  const CJ = [
    [/住所|地址|所在地|怎么去|アクセス/, '주소'], [/水温|水の温度/, '수온'], [/犬|狗|ペット|宠物|愛犬/, '반려동물'], [/体重|重さ|公斤/, '무게'],
    [/入住|チェックイン|登记/, '입실'], [/退房|チェックアウト/, '퇴실'], [/料金|价格|价钱|费用|多少钱|いくら|値段|收费/, '요금'],
    [/桑拿|サウナ|汗蒸/, '사우나'], [/早餐|朝食|朝ごはん|モーニング/, '조식'], [/晚餐|夕食|ディナー|晚饭/, '저녁'], [/餐厅|レストラン|食堂|吃饭/, '식당'],
    [/停车|駐車|パーキング/, '주차'], [/巴士|公交|バス|大巴/, '버스'], [/班车|シャトル|接驳/, '셔틀'], [/首尔|ソウル/, '서울'],
    [/滑雪|スキー|スノーボード/, '스키'], [/雪橇|ソリ|そり/, '스노위랜드'], [/リフト|吊椅|滑雪票|雪票|缆车票/, '리프트'], [/ゲレンデ|雪道/, '슬로프'], [/花火|烟花|焰火/, '불꽃쇼'], [/水上乐园|海洋世界|オーシャンワールド|ウォーターパーク|水乐园/, '오션월드'],
    [/缆车|ゴンドラ/, '곤돌라'], [/リュージュ|斜坡滑车|滑车/, '루지'], [/便利店|コンビニ|超市/, '굿앤굿스'], [/药店|薬局|药房/, '약국'],
    [/医务室|医務室|病院|医院|医生|けが|受伤/, '의무실'], [/毛巾|タオル/, '타월'], [/牙刷|歯ブラシ|牙膏|歯磨き/, '칫솔'], [/游泳池|泳池|プール/, '수영장'],
    [/健身|ジム|フィットネス/, '피트니스'], [/洗衣|ランドリー|洗濯/, '세탁'], [/失物|忘れ物|遗失|落とし物|丢/, '분실물'], [/充电|充電/, '충전'],
    [/取消|キャンセル/, '취소'], [/营业时间|営業時間|何時まで|几点|開いて|开门/, '운영시간'], [/咖啡|カフェ/, '카페'], [/保龄球|ボウリング/, '볼링'],
    [/卡拉OK|カラオケ|KTV/i, '노래'], [/儿童|子供|キッズ|孩子/, '어린이'], [/婴儿|赤ちゃん|宝宝/, '아기'], [/哺乳|授乳/, '수유실'], [/吸烟|喫煙|タバコ|抽烟/, '흡연'],
    [/无线网|ワイファイ/, '와이파이'], [/骑马|乗馬/, '승마'], [/高尔夫|ゴルフ/, '골프'], [/行李|荷物/, '짐'], [/寄存|預け/, '보관'], [/被子|布団|枕/, '침구'],
    [/加人|追加人数|人数追加/, '인원 추가'], [/厨房|キッチン|做饭|自炊|料理/, '취사'], [/羊|牧場|牧场/, '양떼목장'], [/电动车|電気自動車|EV/i, '전기차'],
  ];
  const cjWords = (s) => (/[぀-ヿ一-鿿]/.test(s) ? CJ.filter(([re]) => re.test(s)).map(([, ko]) => ko).join(' ') : '');
  const KEEP1 = new Set(['밥', '방', '층', '약', '물', '펫', '짐', '말', '차']);
  const FILLER = /(어요|아요|해요|세요|나요|까요|줘요|돼요|되요|예요|에요|해줘|알려줘|알려|주세요|하죠|인데|는데|거든|을까|하나|했어|있어|없어|해야|어야|아야|습니다|니다|네요|군요|래요|대요|와요|가요|어서|아서)$/;

  function stem(t) {
    let s = t;
    for (let i = 0; i < 4; i++) {
      const a = s.replace(JOSA_LONG, ''); if (a !== s && a.length >= 1) { s = a; continue; }
      const b = s.replace(JOSA_SHORT, ''); if (b !== s && b.length >= 2) { s = b; continue; }
      break;
    }
    return s;
  }
  function tokens(text) {
    const src = String(text || '');
    const raw = `${src} ${cjWords(src)}`.toLowerCase().replace(/check[\s-]+(in|out)\b/g, 'check$1').replace(/몇\s*시/g, ' 시간 ').match(/[가-힣a-z0-9]+/g) || [];
    const out = [];
    for (const t of raw) {
      const s = stem(t);
      if (s.length >= 2 || KEEP1.has(s)) out.push(s);
    }
    return [...new Set(out)].filter((t) => !STOP.has(t));
  }

  let IX = null;
  function index() {
    if (IX) return IX;
    const docs = KB.all().map((e) => {
      const body = [e.a, e.loc, e.hours,
        ...(e.rows || []).flat(), ...(e.list || []),
        ...(e.season || []).flatMap((s) => [s.label, ...s.rows.flat()]),
        ...(e.times || []).map((x) => x[0]),
        ...(e.tel || []).map((x) => x[0])].filter(Boolean).join(' ');
      return { e, title: e.t.toLowerCase(), keys: (e.k || '').toLowerCase(), body: body.toLowerCase() };
    });
    IX = { docs, df: Object.create(null), N: docs.length };
    return IX;
  }
  function df(t) {
    const ix = index();
    if (ix.df[t] === undefined) { let n = 0; for (const d of ix.docs) if (d.title.includes(t) || d.keys.includes(t) || d.body.includes(t)) n++; ix.df[t] = n; }
    return ix.df[t];
  }
  const idf = (t) => Math.log(1 + index().N / (1 + df(t)));

  /* 질문 → { toks, specific, hits:[{e, score, spec, titleHits}] } */
  function search(q) {
    let toks = tokens(q);
    const extra = [], unknown = [];
    for (const t of toks) {
      let known = df(t) > 0 || GENERIC.has(t);
      if (SYN[t]) { extra.push(...SYN[t]); known = true; }
      // 자료에 없는 말은 앞 두 글자로 한 번 더 — 손님은 '노래방', 자료는 '노래연습장'
      if (!known && t.length >= 3) { const p = t.slice(0, 2); if (!GENERIC.has(p) && df(p)) { extra.push(p); known = true; } }
      // 자료에 없는 말이라도 서술어·군말(알려줘, 와요, 있을까요)은 '모르는 주제'로 치지 않는다
      if (!known && !FILLER.test(t)) unknown.push(t);
    }
    // 동의어로 바꾼 말(워터파크→오션월드)이 원래 말과 이중으로 점수를 받지 않게 원래 말은 뺀다
    toks = [...new Set([...toks.filter((t) => !SYN[t] || !SYN[t].some((x) => x !== t)), ...extra])];
    const specific = toks.filter((t) => !GENERIC.has(t) && df(t));
    const head = toks[0];
    const hits = [];
    for (const d of index().docs) {
      let score = 0, spec = 0, strong = 0, titleHits = 0;
      for (const t of toks) {
        const w = idf(t) * (t === head ? 1.5 : 1);
        let m = 0;
        if (d.title.includes(t)) { m = 1.7; titleHits++; } else if (d.keys.includes(t)) m = 1.3; else if (d.body.includes(t)) m = 1;
        if (!m) continue;
        score += w * m;
        if (!GENERIC.has(t)) { spec++; if (m > 1) strong++; }
      }
      if (score > 0) hits.push({ e: d.e, score, spec, strong, titleHits });
    }
    hits.sort((a, b) => b.score - a.score || (b.e.rows ? 1 : 0) - (a.e.rows ? 1 : 0));
    return { toks, specific, unknown, hits };
  }

  const GREET = /^(안녕|하이|헬로|hello|hi)/i;
  const URGENT = /(다쳤|다치|다침|아파|아프|아픈|응급|피가|피 나|부상|쓰러|골절|화상|열이)/;
  const THANKS = /(고마|감사|땡큐|thank)/i;

  /* 무엇을 보여 줄지 정한다 */
  function resolve(q) {
    const text = q.trim();
    if (!text) return null;
    if (THANKS.test(text) && text.length <= 12) return { kind: 'say', title: '천만에요', text: '즐거운 시간 보내세요. 더 궁금한 게 있으면 언제든 찾아보세요.' };
    if (GREET.test(text) && text.length <= 8) return { kind: 'say', title: '안녕하세요', text: '시설 이름이나 궁금한 것을 적어 보세요. 예) 퇴실 시간, 오션월드 요금, 편의점', chips: true };
    const cat = KB.CATS.find((c) => c.name.replace(/[·\s]/g, '') === text.replace(/[·\s]/g, ''));
    if (cat) return { kind: 'list', title: cat.name, kicker: '안내 목차', items: KB.byCat(cat.id) };

    // 몸이 다친 상황은 낱말 점수와 상관없이 의무실·병원 안내부터
    if (URGENT.test(text)) return { kind: 'answer', e: KB.get('clinic'), toks: [], also: [KB.get('pharmacy')] };
    const r = search(text);
    const top = r.hits[0];
    // 자료에 없는 말이 핵심인 질문('카지노', '셔틀 시간표')에 비슷한 말로 둘러대지 않는다
    if (!top || (r.unknown.length && !r.specific.length) || (r.specific.length && !top.spec)) return { kind: 'none', q: text };
    // 본문 어딘가에 스치기만 한 경우 ('주차' → '대형주차장') — 확실한 안내가 아니다
    if (r.specific.length && !top.strong) return { kind: 'none', q: text, near: r.hits.filter((h) => h.spec).slice(0, 3).map((h) => h.e) };
    // 넓은 말만 있을 때 ('요금 알려줘') — 고르게 한다
    if (!r.specific.length) return { kind: 'list', title: '어떤 안내를 찾으세요?', kicker: '비슷한 안내', items: r.hits.slice(0, 7).map((h) => h.e) };
    // 한 낱말이 여러 항목 제목에 걸리면 ('오션월드') 목록으로 보여 준다
    if (r.specific.length === 1 && !/\s/.test(text)) {
      const t = r.specific[0];
      const titled = r.hits.filter((h) => h.e.t.toLowerCase().includes(t));
      if (titled.length >= 3) return { kind: 'list', title: `${text} 안내`, tk: '{q} 안내', tv: { q: text }, kicker: '관련 안내', items: titled.map((h) => h.e) };
    }
    const also = r.hits.slice(1).filter((h) => h.strong && h.score >= top.score * 0.45 && h.e.id !== top.e.id).slice(0, 3).map((h) => h.e);
    return { kind: 'answer', e: top.e, toks: r.specific, also };
  }


  /* ───────── AI 근거 ───────── */
  const hmm = (t) => { const [h, m] = String(t).slice(0, 5).split(':').map(Number); return h * 60 + m; };

  /* 항목 하나를 평문으로. 표는 '라벨: 값' 줄로, 시즌 요금은 오늘 해당분(+다음 시즌 하나)만 */
  function entryText(e, day) {
    const d = day || KB.today();
    const L = [`제목: ${e.t}`, `분류: ${(KB.CAT_OF[e.cat] || {}).name || ''}`, `요약: ${e.a}`];
    // 운영 기간이 끝난 시설 — 자료의 요금·시간을 지금 값으로 말하지 않게 맨 앞에 밝힌다
    if (KB.ended(e, d)) L.splice(1, 0, `운영 상태: ${Number(e.off.slice(5, 7))}월 ${Number(e.off.slice(8, 10))}일로 운영이 끝났다. 지금은 운영 기간이 아니다. 아래 시간·요금은 지난 운영 기준이고 다음 운영일은 안내에 없다.`);
    if (e.season) {
      const cur = e.season.find((s) => d >= s.from && d <= s.to);
      const next = e.season.find((s) => d < s.from);
      if (!cur && !next) L.push('(안내에 있는 시즌이 모두 끝나 이 날짜의 요금은 확인되지 않았다)');
      const curTag = d === KB.today() ? ' (오늘 적용)' : ` (${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))} 적용)`;   // 질문 날짜 기준이면 그 날짜로 표시
      for (const s of [cur, next].filter(Boolean)) {
        L.push(`[${s.label}]${s === cur ? curTag : ' (다음 시즌)'}`);
        for (const [k, v] of s.rows) L.push(`- ${k}: ${v}`);
      }
    }
    if (e.rows) for (const [k, v] of e.rows) L.push(`- ${k}: ${v}`);
    if (e.times) for (const [k, ts] of e.times) L.push(`- ${k}: ${ts.join(', ')}`);
    if (e.loc) L.push(`위치: ${e.loc}`);
    if (e.hours) L.push(`운영시간: ${e.hours}`);
    if (e.list) for (const t of e.list) L.push(`* ${t}`);
    if (e.tel) L.push('전화: ' + e.tel.map(([n, v]) => `${n} ${v}`).join(' / '));
    if (e.link) L.push(`링크: ${e.link[0]} (${e.link[1]})`);
    return L.join('\n');
  }

  const textOf = (e) => { const d = index().docs.find((x) => x.e === e); return d ? `${d.title} ${d.keys} ${d.body}` : ''; };
  // 장소(건물·구역) 이름 — 후속 질문에서 이것만 새로 나오면 주제는 이전 질문 그대로다
  const PLACE = /^(소노펠리체|펠리체|소노벨|소노캄|소노펫|빌리지|오션월드|메인센터|플렉스|비바|타워|tower|스노위랜드|스키월드|클럽하우스|타워센터|[a-d]동)$/i;
  /* AI에 넘길 근거. 질문 자체로 찾은 것 + (후속 질문이면) 이전 질문으로 찾은 것.
     특정 낱말이 하나도 안 걸리면 빈 배열 — 이때는 AI가 "안내에 없다"고 답하게 한다. */
  function sources(q, prev, max) {
    const lim = max || 6;
    const out = [];
    const add = (e) => { if (e && !out.includes(e) && KB.live(e)) out.push(e); };
    if (URGENT.test(q)) { add(KB.get('clinic')); add(KB.get('pharmacy')); }
    const r = search(q);
    // "거기 몇 시까지 해?", "요금은요?", "소노펠리체 쪽은 얼마예요?" — 짧거나 지시어가 있거나 장소 이름만 새로 나오면 이전 질문의 근거를 이어받는다
    const placeOnly = r.specific.length > 0 && r.specific.every((t) => PLACE.test(t));
    const refer = /(거기|그곳|그거|그럼|그러면|저기|여기|이곳|아까|그 식당|그 버스|쪽은|쪽도|쪽이|쪽에|는요|은요)/.test(q);
    // 이전 질문의 답(상위 근거)에 나온 이름을 이어서 묻는 경우 — "조식 어디서?" → "셰프스키친은 예약해야 해?"(평가 U08)
    const prevTop = prev ? search(prev).hits.slice(0, 3).map((h) => textOf(h.e)) : [];
    const linked = r.specific.some((t) => !PLACE.test(t) && prevTop.some((x) => x.includes(t)));
    const follow = !!prev && (q.length <= 14 || refer || !r.specific.length || placeOnly || linked);
    const ctx = follow ? search(prev + ' ' + q).hits.filter((h) => h.strong).slice(0, 4).map((h) => h.e) : [];
    // 이전 주제의 근거를 앞자리에 먼저 둔다 — 새 말('요금', '소노펠리체')이 걸린 엉뚱한 항목이 자리를 다 채워
    // 정작 이어지는 주제(홍천 버스, 사우나)가 밀려났다(실제로 그랬다 — 평가 U07: 사우나 다음 "소노펠리체 쪽은 얼마?"에 수영장 요금).
    // 지시어·장소 이름만이면 넉넉히, 이전 답의 이름을 이어 물으면 한 자리, 새 주제가 뚜렷하면 뒤에만
    ctx.slice(0, !r.specific.length || placeOnly || refer ? 3 : linked ? 1 : 0).forEach(add);
    r.hits.filter((h) => h.strong || (!r.specific.length && !follow && h.score > 0)).slice(0, lim).forEach((h) => add(h.e));
    ctx.forEach(add);
    return out.slice(0, lim);
  }

  const tod = hmm;
  return { tokens, search, resolve, sources, entryText, GREET, THANKS, URGENT, minutes: tod };
})();

(typeof window !== 'undefined' ? window : globalThis).GuestSearch = GuestSearch;
