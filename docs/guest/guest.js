/* 비발디파크 투숙객 안내 — 화면.

   질문은 서버(/api/chat, Cloudflare)의 자동 안내(Gemini)가 kb.js 자료만 근거로 답한다.
   API 키는 앱에 없다 — 서버 비밀값에만 있다. 답의 [n]은 근거 칩이 되어 원문 카드를 연다.
   서버가 없거나(GitHub Pages) 실패하면 search.js의 규칙 답으로 돌아간다 → 오프라인에서도 100% 동작. */
'use strict';

const Guest = (() => {
  const KB = window.GuestKB;
  const I = window.GuestI18n;
  // T: 화면 문구 번역(한국어 원문이 키) · N: 시설·구역 이름 번역 · LE: 안내 항목 번역본 · _T: 상수에 박힌 문구 표시(추출 도구용, 그대로 돌려줌)
  const T = I.t, N = I.name, LE = I.entry, _T = (x) => x;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const icon = (id, cls) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('class', cls || 'ic'); s.setAttribute('aria-hidden', 'true');
    const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + id);
    s.appendChild(u); return s;
  };
  const telHref = (n) => 'tel:' + String(n).split('(')[0].replace(/[^0-9]/g, '');
  const dotDate = (d) => d.replace(/-/g, '.');
  const REDUCE = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const { search, resolve, tokens } = window.GuestSearch;

  /* ───────── 그리기 ───────── */
  // mine: 내 객실에 해당하는 줄 번호(stay.js) — 강조하고 '내 객실' 표시
  function kv(rows, toks, mine) {
    const dl = el('dl', 'kv');
    rows.forEach(([k, v], i) => {
      const row = el('div', 'kv-r');
      const lk = k.toLowerCase();
      if (toks && toks.some((t) => lk.includes(t))) row.classList.add('on');
      const dt = el('dt', null, k);
      if (mine && mine.includes(i)) { row.classList.add('mine'); dt.appendChild(el('span', 'mine-tag', T('내 객실'))); }
      row.append(dt, el('dd', null, v));
      dl.appendChild(row);
    });
    return dl;
  }
  function calls(list) {
    const box = el('div', 'calls');
    for (const [name, num] of list) {
      const a = el('a', 'call'); a.href = telHref(num);
      a.append(icon('i-phone', 'ic sm'), el('span', 'call-n', name), el('b', null, num));
      box.appendChild(a);
    }
    return box;
  }
  function linkRow(e, cls) {
    const x = LE(e), b = el('button', cls || 'lrow'); b.type = 'button';
    b.append(el('span', 'lrow-t', x.t), el('span', 'lrow-a', x.a.length > 44 ? x.a.slice(0, 43) + '…' : x.a), icon('i-chev', 'ic sm lrow-c'));
    b.addEventListener('click', () => goTo(e.id));
    return b;
  }

  /* 분위기 사진 (Higgsfield로 만든 이미지 — 실제 시설 사진이 아니다)
     항목마다 내용에 맞는 사진을 고른다: ENTRY_IMG → 없으면 분야 사진(CAT_IMG). null이면 사진 없이 —
     맞는 사진이 없을 땐 엉뚱한 사진(의무실에 사우나 사진 등)보다 없는 게 낫다. */
  const CAT_IMG = { stay: 'lobby', rooms: 'room', ocean: 'ocean', snow: 'snow', play: 'bowling', relax: 'spa', food: 'food', pet: 'pet' };
  const ENTRY_IMG = {
    // 입실·객실 (나머지는 프런트 사진)
    'extra-person': 'bedding', 'extra-bedding': 'bedding', towel: 'amenity', amenity: 'amenity', 'request-items': 'amenity',
    'req-A': 'amenity', 'req-B': 'amenity', 'req-C': 'amenity', 'req-calm': 'amenity', 'req-pet': 'amenity', 'req-D': 'amenity',
    kitchen: 'kitchen', microwave: 'kitchen', luggage: 'luggage', 'ski-locker': 'skigear', 'car-register': 'parking', aircon: 'room', cleaning: 'room',
    cancel: null, rules: null, valuables: null, wifi: null, membercard: null, 'baby-rental': null, complex: null,
    // 오션월드 (나머지는 물 사진)
    'ow-bring': 'swimgear', 'ow-shop': 'swimgear', 'ow-rental': 'swimgear', 'ow-clinic': 'clinic', 'ow-dining': 'foodcourt', 'ow-jjim': 'jjim', 'ow-lost': null, 'ow-food': null,
    // 스키·스노위랜드 (나머지는 슬로프 사진)
    'ski-rental': 'skigear', snowy: 'sled', 'snowy-fee': 'sled', gondola: 'gondola', luge: 'luge', roller: 'roller', parkgolf: 'parkgolf', playzone: null,
    // 즐길 거리
    horse: 'horse', flexmall: 'mall', bowling: 'bowling', karaoke: 'karaoke', musicbank: 'karaoke', pcroom: null, arcade: 'arcade', shooting: null,
    billiards: 'billiards', 'kids-rides': 'bumper', playcastle: null, laser: null, k1: 'kart', legend: 'vr', xrpark: 'vr', antworld: 'kidsplay', bono: 'kidsplay',
    garden: 'garden', trail: 'trail',
    // 사우나·수영장 (사우나는 분야 사진)
    pool: 'pool', fitness: 'gym', infinity: 'infinity',
    // 식당·편의점 (한식당은 분야 사진)
    roomservice: 'roomservice', breakfast: 'buffet', 'dinner-buffet': 'buffet', sikgaek: 'grill', bbq: 'grill', 'flex-dining': 'foodcourt', foodcourt: 'foodcourt',
    'mountain-food': 'foodcourt', cafe: 'cafe', goodngoods: 'store', shops: 'mall',
    // 도움이 필요할 때 · 교통 (분야 사진 없음)
    clinic: 'clinic', firstaid: 'clinic', nursing: 'nursing', laundry: 'laundry', lost: 'lost',
    parking: 'parking', shuttle: 'bus', 'shuttle-in': 'bus', 'winter-show': null, 'bus-yangdeok': 'bus', 'bus-hongcheon': 'bus', 'bus-chuncheon': 'bus', ev: 'ev',
  };
  const imgOf = (e) => (e.id in ENTRY_IMG ? ENTRY_IMG[e.id] : CAT_IMG[e.cat]) || null;
  function photo(f, cls) {
    if (!f) return null;
    const box = el('div', cls);
    const img = el('img'); img.src = `img/${f}.jpg`; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
    box.appendChild(img);
    return box;
  }
  const hm = (t) => { const [h, m] = t.slice(0, 5).split(':').map(Number); return h * 60 + m; };
  function times(list) {
    const now = new Date(); const cur = now.getHours() * 60 + now.getMinutes();
    const box = el('div', 'times');
    for (const [label, ts] of list) {
      const h = el('p', 'times-h', label);
      const ul = el('ul', 'times-l');
      let nextDone = false;
      for (const t of ts) {
        const li = el('li', null, t);
        // 흐림·색만으로 뜻을 전하지 않게 화면 읽기용 이름도 붙인다
        if (hm(t) < cur) { li.classList.add('past'); li.setAttribute('aria-label', T('{t} 지난 차', { t })); }
        else if (!nextDone) { li.classList.add('next'); li.title = T('다음 차'); li.setAttribute('aria-label', T('{t} 다음 차', { t })); nextDone = true; }
        ul.appendChild(li);
      }
      if (!nextDone) h.appendChild(el('span', 'tag soft', T('오늘 운행 끝')));
      box.append(h, ul);
    }
    return box;
  }

  function renderEntry(o, toks) {
    const e = LE(o);                                                      // 화면엔 번역본, 판별(지하 매장 등)은 원문 o로
    const catName = T((KB.CAT_OF[e.cat] || {}).name || '');
    const box = el('div', 'ans');
    const ph = photo(imgOf(o), 'ans-img');
    if (ph) { ph.appendChild(el('span', 'pill', catName)); box.appendChild(ph); }
    else box.appendChild(el('p', 'kicker', catName));
    box.append(el('h2', 'ans-t', e.t), el('p', 'lead', e.a));
    if (KB.ended(o)) box.querySelector('.lead').before(endedNote(o));
    if (LIVE_OF[o.id]) box.appendChild(liveSlot([LIVE_OF[o.id]], { detail: true }));
    if (e.times) box.appendChild(times(e.times));
    if (e.season) {
      const day = KB.today();
      const cur = e.season.find((s) => day >= s.from && day <= s.to) || e.season.find((s) => day < s.from);
      if (cur) {
        const s = el('div', 'season');
        const h = el('div', 'season-h', cur.label);
        if (day >= cur.from) h.appendChild(el('span', 'tag', T('오늘 적용')));
        else h.appendChild(el('span', 'tag soft', T('다음 시즌')));
        s.append(h, kv(cur.rows, toks));
        box.appendChild(s);
      } else box.appendChild(el('p', 'ended', T('안내에 있는 시즌이 모두 끝났어요. 새 시즌 요금은 공식 홈페이지나 예약센터에서 확인해 주세요.')));
      const rest = e.season.filter((x) => x !== cur && x.to >= day);
      if (rest.length) {
        const d = el('details', 'more');
        d.appendChild(el('summary', null, T('다른 시즌 {n}개 보기', { n: rest.length })));
        for (const x of rest) { d.append(el('div', 'season-h sub', x.label), kv(x.rows, toks)); }
        box.appendChild(d);
      }
    }
    const my = STAY ? GS.mine(o, STAY) : null;                          // 내 객실에 해당하는 줄
    if (e.rows) box.appendChild(kv(e.rows, toks, my && my.rows));
    const meta = [];
    if (e.loc) meta.push([T('위치'), e.loc]);
    if (e.hours) meta.push([T('운영시간'), e.hours]);
    if (meta.length) { const m = kv(meta); m.classList.add('meta'); box.appendChild(m); }
    const where = placesOf(o);
    if (where.length) box.appendChild(placeBlock(where));
    else if (o.loc && GM && /비바 플렉스 몰|(소노캄|소노벨 Tower B|소노벨 D) 지하/.test(o.loc)) {     // 지하 매장 → 지하 1층 안내도
      const b = el('button', 'xlink'); b.type = 'button'; b.append(el('span', null, T('지하 1층 안내도에서 위치 보기')), icon('i-chev', 'ic'));
      const names = [o.t.replace(/\s*\(.*\)$/, ''), ...String(o.t).split(/[·,]/).map((s) => s.trim())];
      b.addEventListener('click', () => { closeSheet(true); REAL.mode = 'b1'; show('map', true); b1Focus(names); });
      box.appendChild(b);
    }
    if (e.list) {
      const ul = el('ul', 'notes');
      e.list.forEach((t, i) => { const li = el('li', null, t); if (my && my.list.includes(i)) { li.classList.add('mine'); li.prepend(el('span', 'mine-tag', T('내 객실'))); } ul.appendChild(li); });
      box.appendChild(ul);
    }
    if (e.link && LINK_OK.test(e.link[1])) {
      const a = el('a', 'xlink'); a.href = e.link[1]; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.append(el('span', null, e.link[0]), icon('i-out', 'ic'));
      box.appendChild(a);
    }
    const app = appLink(o.id); if (app) box.appendChild(app);
    if (e.tel) box.appendChild(calls(e.tel));
    if (e.id === 'request-items' || /^req-/.test(e.id)) {                 // 묵는 동을 골라 동별 목록으로
      const row = el('div', 'chips req-bld'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', T('묵는 동 고르기'));
      row.appendChild(el('span', 'req-bld-k', T('묵는 동')));
      for (const x of KB.all().filter((k) => /^req-/.test(k.id))) {
        const on = x.id === e.id, my = STAY && GS.reqOf(STAY) === x.id, b = el('button', 'chip' + (on ? ' on' : '') + (my ? ' mine' : ''), T(REQ_BLD[x.bld] || x.bld));
        b.type = 'button'; b.setAttribute('aria-pressed', String(on));
        if (my) b.setAttribute('aria-label', T('{b} (내 객실)', { b: T(REQ_BLD[x.bld] || x.bld) }));
        if (!on) b.addEventListener('click', () => goTo(x.id, true));
        row.appendChild(b);
      }
      const lead = box.querySelector('.lead'); if (lead) lead.after(row); else box.appendChild(row);
      const own = STAY && GS.reqOf(STAY);                                  // 공통 카드에서 내 동 목록으로 바로(소노캄 Pet Club 객실은 소노펫 목록)
      if (e.id === 'request-items' && own && KB.get(own)) {
        const go = el('button', 'xlink'); go.type = 'button'; go.append(el('span', null, T('내 객실({b}) 목록 보기', { b: stayBld() })), icon('i-chev', 'ic'));
        go.addEventListener('click', () => goTo(own, true));
        row.after(go);
      }
    }
    if (e.id === 'lost') {                                                // 앱 안의 분실물 찾기로 바로
      const b = el('button', 'xlink'); b.type = 'button'; b.append(el('span', null, T('맡겨진 물건 목록 바로 보기')), icon('i-chev', 'ic'));
      b.addEventListener('click', () => { closeSheet(true); show('lost', true); });
      box.appendChild(b);
    }
    box.appendChild(el('p', 'src', e.src ? T('{s} · {d} 확인', { s: e.src, d: dotDate(KB.AT) }) : T('소노 공식 홈페이지 기준 · {d} 확인', { d: dotDate(KB.AT) })));
    if (I.lang !== 'ko' && !e._tr) box.appendChild(el('p', 'src', T('이 안내는 아직 번역되지 않아 한국어 원문으로 보여 드려요.')));
    return box;
  }

  /* 소노 앱에서 하기 — 안내 글(공식 원문)에 '소노 앱에서 할 수 있다'고 적힌 일만 넣는다. 앱 안 화면으로 바로 가는 공식 주소는 없어서
     스토어 화면을 연다(설치돼 있으면 거기서 '열기'). 공식 로고·앱 아이콘은 쓰지 않는다. */
  const APP_DO = { 'checkout-guide': _T('모바일 체크아웃'), 'mobile-ticket': _T('모바일 이용권 바코드'), membercard: _T('모바일 회원카드'), 'booking-check': _T('예약 확인·변경'),
    'car-register': _T('차량번호 등록'), cancel: _T('위약금 면제 신청'), 'ow-cabana': _T('카바나 예약'), 'ow-inside': _T('모바일 코인 구매'), 'ski-season': _T('스키학교 신청') };
  const APP_STORE = { ios: 'https://apps.apple.com/app/id6478385594', android: 'https://play.google.com/store/apps/details?id=com.sono.hotelsresorts' };
  function appLink(id) {
    if (!APP_DO[id]) return null;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    const a = el('a', 'xlink'); a.href = ios ? APP_STORE.ios : APP_STORE.android; a.target = '_blank'; a.rel = 'noopener noreferrer';
    const tx = el('span', 'xlink-t'); tx.append(el('span', null, T(APP_DO[id])), el('small', null, T('소노 앱에서 하기 · 스토어 화면이 열려요')));
    a.append(tx, icon('i-out', 'ic'));
    return a;
  }
  // 밖으로 내보내는 링크는 공식·예약 사이트만 (자료에 다른 주소가 섞여도 버튼으로 만들지 않는다)
  const LINK_OK = /^https:\/\/((www\.)?sonohotelsresorts\.com|(www\.)?vivabus\.co\.kr|map\.naver\.com|(www\.)?sonofelicecc\.com|(www\.)?sonofeliceeclub\.com)\//;
  const REQ_BLD = { A: _T('Tower A'), B: _T('Tower B'), C: _T('Tower C'), calm: _T('소노캄'), pet: _T('소노펫'), D: _T('Tower D 호텔') };
  function article(q) {
    const art = el('article', 'qa');
    if (q) { const p = el('p', 'q'); p.append(el('span', 'q-l', T('질문')), el('span', 'q-t', q)); art.appendChild(p); }
    return art;
  }

  function render(q, res) {
    const art = article(q);
    if (res.kind === 'answer') {
      art.appendChild(renderEntry(res.e, res.toks));
      // 함께 보면 좋은 안내 — 항목에 적어 둔 짝(see: 주차장 → 차량번호 등록·전기차 충전)이 먼저, 그다음 검색으로 걸린 것
      const also = [...new Set([...(res.e.see || []).map((id) => KB.get(id)).filter(Boolean), ...res.also])].slice(0, 4);
      if (also.length) {
        const a = el('div', 'also'); a.appendChild(el('p', 'also-h', T('함께 보면 좋은 안내')));
        for (const x of also) a.appendChild(linkRow(x));
        art.appendChild(a);
      }
    } else if (res.kind === 'list') {
      const box = el('div', 'ans');
      box.append(el('p', 'kicker', T(res.kicker)), el('h2', 'ans-t', res.tk ? T(res.tk, res.tv) : T(res.title)));
      const cat = res.kicker === '안내 목차' && KB.CATS.find((c) => c.name === res.title);   // 분야 이름으로 물으면 목차와 같은 묶음 타일로
      if (cat) box.appendChild(tocView(cat.id));
      else { const l = el('div', 'links'); for (const x of res.items) l.appendChild(linkRow(x)); box.appendChild(l); }
      art.appendChild(box);
    } else if (res.kind === 'say') {
      const box = el('div', 'ans');
      box.append(el('h2', 'ans-t', T(res.title)), el('p', 'lead', T(res.text)));
      if (res.chips) box.appendChild(chipRow());
      art.appendChild(box);
    } else {
      const box = el('div', 'ans none');
      box.append(el('p', 'kicker', T('안내 없음')), el('h2', 'ans-t', T('이 안내에는 없는 내용이에요')),
        el('p', 'lead', T('확실하지 않은 내용은 안내하지 않습니다. 프런트나 소노예약센터에 물어보시면 정확히 알려 드립니다.')),
        calls([[T('소노예약센터'), KB.CENTER]]));
      art.appendChild(box);
      const a = el('div', 'also');
      if (res.near && res.near.length) {
        a.appendChild(el('p', 'also-h', T('관련 있을 수 있는 안내')));
        for (const x of res.near) a.appendChild(linkRow(x));
      } else {
        a.append(el('p', 'also-h', T('이런 안내는 있어요')), chipRow());
      }
      art.appendChild(a);
    }
    return art;
  }

  /* 겨울 첫 화면 — 스키장 운영 기간(ski 항목의 off)이 끝나면 저절로 평소 화면으로 돌아간다 */
  const winter = () => { const s = KB.get('ski'); return !!(s && s.off) && !KB.ended(s); };
  const QUICK_ALL = [_T('퇴실 시간'), _T('오션월드 요금'), _T('편의점'), _T('인원 추가'), _T('사우나'), _T('수유실')];
  const QUICK_WINTER = [_T('스키장 운영시간'), _T('리프트 요금'), _T('스노위랜드'), _T('셔틀버스'), _T('퇴실 시간'), _T('사우나')];
  const FAQ_ALL = ['checkin', 'amenity', 'extra-person', 'ow-bring', 'goodngoods', 'clinic'], FAQ_WINTER = ['ski', 'snowy', 'shuttle', 'checkin', 'amenity', 'extra-person'];
  function chipRow(list) {
    const row = el('div', 'chips');
    for (const t of list || (winter() ? QUICK_WINTER : QUICK_ALL)) {
      const q = T(t), b = el('button', 'chip', q); b.type = 'button';     // 번역한 말로 물어야 답도 그 언어로 온다
      b.addEventListener('click', () => ask(q));
      row.appendChild(b);
    }
    return row;
  }

  /* ───────── 화면 전환 ───────── */
  const state = { view: 'home' };
  function show(view, push) {
    if (state.view === view) return;
    state.view = view;
    $('home').hidden = view !== 'home';
    $('thread').hidden = view !== 'thread';
    $('mapv').hidden = view !== 'map';
    $('lostv').hidden = view !== 'lost';
    if (view === 'lost') { window.scrollTo({ top: 0 }); lostLoad(); }
    $('askDock').hidden = view !== 'thread';
    $('back').hidden = view === 'home';
    if (view === 'map') { window.scrollTo({ top: 0 }); setTimeout(() => setMode(REAL.mode), 30); } else if (typeof locStop === 'function') locStop();
    document.body.classList.toggle('in-thread', view === 'thread');
    if (push) { if (SHEET.dead) history.replaceState({ v: view }, ''); else history.pushState({ v: view }, ''); SHEET.dead = false; }   // 닫힌 시트의 기록 자리는 다시 쓴다
    if (view === 'home') window.scrollTo({ top: 0 });
    barTone();
  }
  // 첫 화면 사진 위에서는 상단 막대를 투명하게 (공식 홈페이지처럼)
  function barTone() {
    const hero = $('hero');
    const over = state.view === 'home' && hero && window.scrollY < 24;
    document.body.classList.toggle('over-hero', !!over);
  }

  function append(art) {
    const th = $('thread');
    th.appendChild(art);
    // 등장 클래스는 rAF가 아니라 setTimeout으로 건다 (합성이 멈춘 탭에서 rAF가 밀린 전례)
    setTimeout(() => art.classList.add('in'), 20);
    setTimeout(() => {
      const y = art.getBoundingClientRect().top + window.scrollY - ($('bar').offsetHeight + 8);
      window.scrollTo({ top: Math.max(0, y), behavior: REDUCE() ? 'auto' : 'smooth' });
    }, 30);
  }

  /* ───────── 자동 안내 (AI) ─────────
     서버(/api/chat)가 kb.js에서 근거를 골라 Gemini로 답을 만든다. 키는 서버에만 있다.
     서버가 없거나(GitHub Pages) 실패하면 아래 규칙 답(resolve)으로 돌아간다 — 오프라인 우선. */
  const AI = { url: 'api/chat', off: false, retryAt: 0, history: [] };
  const aiReady = () => !AI.off && Date.now() >= AI.retryAt && navigator.onLine !== false;

  /* 답 글을 안전하게 그린다 — innerHTML 없이. 지원: 문단, "- " 목록, **굵게**, [n] 근거 칩, 전화번호 링크 */
  const INLINE = /(\*\*[^*]+\*\*|\[\d{1,2}\]|\b(?:0\d{1,2}-\d{3,4}-\d{4}|1\d{3}-\d{4}|119)\b)/g;
  function inline(node, text, srcs) {
    for (const part of text.split(INLINE)) {
      if (!part) continue;
      if (/^\*\*[^*]+\*\*$/.test(part)) { node.appendChild(el('b', null, part.slice(2, -2))); continue; }
      const c = part.match(/^\[(\d{1,2})\]$/);
      if (c) {
        const s = srcs.find((x) => x.n === Number(c[1]));
        if (!s) continue;                                    // 자료에 없는 번호는 지운다
        const b = el('button', 'cite', String(s.n)); b.type = 'button';
        const lt = (LE(KB.get(s.id)) || {}).t || s.t;
        b.setAttribute('aria-label', T('근거 {n}: {t}', { n: s.n, t: lt })); b.title = lt;
        b.addEventListener('click', () => open(s.id, lt));
        node.appendChild(b); continue;
      }
      if (/^(0\d{1,2}-\d{3,4}-\d{4}|1\d{3}-\d{4}|119)$/.test(part)) { const a = el('a', 'tel', part); a.href = telHref(part); node.appendChild(a); continue; }
      node.appendChild(document.createTextNode(part));
    }
    // 근거 칩 바로 뒤 문장부호가 다음 줄 맨 앞으로 넘어가지 않게 — 칩과 문장부호를 한 덩어리로 묶는다
    for (const c of node.querySelectorAll('.cite')) {
      const nx = c.nextSibling; if (!nx || nx.nodeType !== 3) continue;
      const m = nx.data.match(/^[.,!?。、，．！？)）]+/); if (!m) continue;
      const w = el('span', 'nobr'); c.replaceWith(w); w.append(c, m[0]); nx.data = nx.data.slice(m[0].length);
    }
  }
  function paint(body, raw, srcs) {
    const frag = document.createDocumentFragment();
    let ul = null;
    // 자료에 없는 근거 번호는 앞 빈칸째 지우고("내용이에요 [3]." → "내용이에요."), 문장부호 앞에 남은 빈칸도 정리한다
    const text = raw.replace(/\r/g, '')
      .replace(/[ \t]*\[(\d{1,2})\]/g, (m, n) => (srcs.some((s) => s.n === Number(n)) ? m : ''))
      .replace(/[ \t]+([.,!?。、，．！？])/g, '$1')
      // "현장 사정에 따라 달라질 수 있어요 [1]"처럼 안내 문장에 붙은 번호는 지운다 — 근거 칩이 엉뚱한 카드를 연다(평가 20건)
      .replace(/(달라질 수 있(?:어요|습니다)|may vary(?: on site)?|(?:変わる|異なる|変更になる)場合があります|可能会有所(?:不同|变化|变动)|以现场为准)[ \t]*(?:\[\d{1,2}\])+/gi, '$1');
    for (const line of text.split('\n')) {
      const t = line.trim();
      if (!t) { ul = null; continue; }
      const li = t.match(/^[-*•]\s+(.*)$/);
      if (li) { if (!ul) { ul = el('ul', 'ai-list'); frag.appendChild(ul); } const x = el('li'); inline(x, li[1], srcs); ul.appendChild(x); continue; }
      ul = null;
      const p = el('p'); inline(p, oneCite(t.replace(/^#+\s*/, '')), srcs); frag.appendChild(p);
    }
    body.replaceChildren(frag);
  }
  // 한 문단에서 같은 근거 번호가 문장마다 되풀이되면 마지막 것만 남긴다("…해요 [1]. …해요 [1]." → "…해요. …해요 [1].")
  // 프롬프트에도 같은 규칙이 있지만 가벼운 모델이 자주 어긴다 — 화면에서 한 번 더 정리한다(목록 줄은 줄마다 그대로)
  function oneCite(t) {
    const gs = [...t.matchAll(/[ \t]*((?:\[\d{1,2}\])+)/g)];
    const key = (g) => [...new Set(g.match(/\d+/g))].sort().join(',');
    let out = '', at = 0;
    gs.forEach((m, i) => {
      out += t.slice(at, m.index);
      if (!(gs[i + 1] && key(gs[i + 1][1]) === key(m[1]))) out += m[0];
      at = m.index + m[0].length;
    });
    return out + t.slice(at);
  }

  async function aiAsk(text, local) {
    const art = article(text);
    const box = el('div', 'ans ai');
    const tag = el('p', 'ai-k');
    tag.append(el('span', 'ai-dot'), el('span', null, T('자동 안내')));
    if (STAY) tag.appendChild(el('span', 'ai-stay', T('{b} 기준', { b: stayBld() })));
    const body = el('div', 'ai-body');
    const wait = el('p', 'ai-wait', T('안내 자료를 찾고 있어요'));
    box.append(tag, wait, body);
    art.appendChild(box);
    append(art);

    let raw = '', srcs = [], ok = false, liveOf = [], liveDay = '';
    const ctl = new AbortController();
    const kill = setTimeout(() => ctl.abort(), 30000);
    try {
      const res = await fetch(AI.url, {
        method: 'POST', signal: ctl.signal,
        headers: { 'content-type': 'application/json' },
        // 내 객실은 동·타입·층만 — 호수는 이 기기 밖으로 보내지 않는다
        body: JSON.stringify({ q: text, history: AI.history.slice(-3), stay: STAY ? { b: STAY.b, t: STAY.t, f: STAY.f } : undefined }),
      });
      if (res.status === 404 || res.status === 405) AI.off = true;         // 서버 함수가 없는 곳(GitHub Pages)
      if (!res.ok || !res.body) throw new Error('http ' + res.status);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          if (!line.trim()) continue;
          const m = JSON.parse(line);
          if (m.type === 'meta') { srcs = m.sources || []; liveOf = Array.isArray(m.live) ? m.live : []; liveDay = m.day || ''; }
          else if (m.type === 'delta') { raw += m.t; wait.remove(); paint(body, raw, srcs); }
          else if (m.type === 'reset') { raw = ''; body.replaceChildren(); if (!wait.isConnected) box.insertBefore(wait, body); }   // 서버가 잘린 답을 버리고 다른 모델로 다시 쓴다
          else if (m.type === 'done') ok = true;
          else if (m.type === 'error') throw new Error(m.code);
        }
      }
      if (!ok || !raw.trim()) throw new Error('incomplete');
    } catch (err) {
      clearTimeout(kill);
      if (!raw.trim()) {
        // 한 글자도 못 받았으면 조용히 규칙 답으로 바꾼다
        AI.retryAt = Date.now() + 60000;
        art.replaceWith(render(text, local));
        const last = $('thread').lastElementChild; if (last) setTimeout(() => last.classList.add('in'), 20);
        return;
      }
      box.appendChild(el('p', 'ai-note', T('연결이 끊겨 답이 중간에 멈췄어요. 아래 근거에서 원문을 확인해 주세요.')));
    }
    clearTimeout(kill);

    // 근거 — 답에 쓰인 번호만. 하나도 안 쓰였으면 관련 안내로 보여 준다
    const used = srcs.filter((s) => raw.includes(`[${s.n}]`));
    // 위치 — 답에 쓰인 근거 앞 두 개에 위치가 있으면 작은 지도로 (주차장·버스 타는 곳·의무실…)
    const where = [];
    for (const s of used.slice(0, 2)) for (const p of placesOf(KB.get(s.id))) if (!where.some((q) => q.n === p.n && q.d === p.d)) where.push(p);
    const usedE = used.map((s) => KB.get(s.id)).filter(Boolean);
    if (liveOf.length) box.appendChild(liveSlot(liveOf, { day: liveDay }));   // 스키·오션월드 — 서버가 답에 쓴 공식 운영상황
    const next = nextRides(usedE); if (next) box.appendChild(next);          // 버스 — 지금 기준 다음 차
    if (where.length) box.appendChild(placeBlock(where));
    const acts = actionsOf(usedE); if (acts) box.appendChild(acts);          // 예약·안내 링크, 전화
    const list = used.length ? used : srcs.slice(0, 3);
    if (list.length) {
      const a = el('div', 'also cites');
      a.appendChild(el('p', 'also-h', used.length ? T('근거') : T('관련 안내')));
      for (const s of list) {
        const e = KB.get(s.id); if (!e) continue;
        const row = linkRow(e);
        if (used.length) row.querySelector('.lrow-t').prepend(el('span', 'cite static', String(s.n)));
        a.appendChild(row);
      }
      art.appendChild(a);
    }
    // 근거 번호가 하나도 없으면 '번호를 눌러' 안내는 뺀다
    art.appendChild(el('p', 'src', box.querySelector('.ai-body button.cite') ? T('자동 안내라 틀릴 수 있어요. 번호를 눌러 원문을 확인하세요.') : T('자동 안내라 틀릴 수 있어요.')));
    AI.history.push({ q: text, a: raw.replace(/\[\d+\]/g, '').slice(0, 800) });
    if (AI.history.length > 6) AI.history.shift();
  }

  function ask(q) {
    const text = String(q || '').trim().slice(0, 200);
    if (!text) return;
    const res = stayAdjust(resolve(text), text);
    if (!res) return;
    closeSheet(true);
    show('thread', state.view !== 'thread');
    // 인사·감사·분야 이름은 바로 규칙 답 — AI를 부를 이유가 없다
    if (res.kind === 'say' || (res.kind === 'list' && res.kicker === '안내 목차') || !aiReady()) { append(render(text, res)); lostHint(text); return; }
    aiAsk(text, res).then(() => lostHint(text));
  }
  // 물건을 잃어버렸다는 질문이면 답 아래에 '맡겨진 물건 중 비슷한 것'을 붙인다 (분실물 목록은 서버가 개인정보를 뺀 공개 목록)
  const LOST_INTENT = /잃어버|잃었|분실|두고\s?(왔|옴|나왔|내렸)|놓고\s?(왔|옴|나왔|내렸)|없어졌|습득|맡겨진|\blost\b|left (it|my|behind)|forgot|なくし|無くし|忘れ物|落とし|紛失|丢|遗失|忘在/i;
  const LOST_STOP = /^(어제|오늘|그제|아까|방금|지난|이번|잃어버|잃었|분실|두고|놓고|없어|찾을|찾아|찾기|찾고|습득|맡겨|혹시|제|저|우리|물건|것|거|수|있나|있어|했는데|했어)/;
  async function lostHint(text) {
    if (!LOST_INTENT.test(text)) return;
    const words = (/[가-힣]/.test(text) ? tokens(text).filter((w) => w.length > 0 && !LOST_STOP.test(w)) : foreignWords(text)).slice(0, 5);
    await lostLoad();
    const d = LOST.data, art = $('thread').lastElementChild; if (!art) return;
    const box = el('div', 'also lost-hint');
    let hits = [];
    if (d && words.length) {
      hits = d.items.map((it) => {
        const own = lostPrep(it)._own, all = `${own} ${it.where} ${it.place}`.toLowerCase();
        let s = 0; for (const w of words) { const alts = [w, ...(LOST_SYN[w] ? LOST_SYN[w].split(' ') : [])]; if (alts.some((a) => own.includes(a))) s += 2; else if (alts.some((a) => all.includes(a))) s += 1; }
        return { it, s };
      }).filter((x) => x.s >= 2).sort((a, b) => b.s - a.s || (a.it.date < b.it.date ? 1 : -1)).slice(0, 4).map((x) => x.it);
    }
    box.appendChild(el('p', 'also-h', hits.length ? T('맡겨진 물건 중 비슷한 것') : T('분실물 찾기')));
    for (const it of hits) {
      const a = el('a', 'lrow'); a.href = `https://www.sonohotelsresorts.com/footer/customerCenter/lostCenter/detail/${encodeURIComponent(it.id)}`; a.target = '_blank'; a.rel = 'noopener noreferrer';
      lostPrep(it); a.append(el('span', 'lrow-t', it._parts ? `${it._title} (${it._parts.join(', ')})` : it._title), el('span', 'lrow-a', T('{date} · 주운 곳 {w} · 찾으러 갈 곳 {p}', { date: it.date.slice(5).replace('-', '/'), w: it.where || T('기재 없음'), p: pickLabel(it._pick) })), icon('i-out', 'ic sm lrow-c'));
      box.appendChild(a);
    }
    if (!hits.length) box.appendChild(el('p', 'lost-none', d ? T('지금 목록에서 비슷한 물건을 바로 찾지 못했어요. 분실물 찾기에서 다른 말로도 찾아보세요.') : T('분실물 목록을 받아오지 못했어요. 분실물 찾기에서 다시 시도해 주세요.')));
    const b = el('button', 'xlink'); b.type = 'button'; b.append(el('span', null, words.length && /[가-힣]/.test(text) ? T('분실물 찾기에서 ‘{w}’ 보기', { w: words.join(' ') }) : T('분실물 찾기 열기')), icon('i-chev', 'ic'));
    b.addEventListener('click', () => { $('lostQ').value = words.join(' '); LOST.q = words.join(' '); LOST.shown = 30; LOST.kind = LOST.place = LOST.pick = 'all'; show('lost', true); lostRender(); });
    box.appendChild(b);
    art.appendChild(box);
  }
  function open(id, label) {
    const e = KB.get(id); if (!e) return;
    closeSheet(true);
    show('thread', state.view !== 'thread');
    const art = article(label || LE(e).t);
    art.appendChild(renderEntry(e, []));
    const see = (e.see || []).map((x) => KB.get(x)).filter(Boolean);
    if (see.length) {
      const a = el('div', 'also'); a.appendChild(el('p', 'also-h', T('함께 보면 좋은 안내')));
      for (const x of see) a.appendChild(linkRow(x));
      art.appendChild(a);
    }
    append(art);
  }
  /* 둘러보다(첫 화면·목차·지도·내 객실) 누른 안내는 채팅 화면으로 끌고 가지 않고 그 자리 시트로 연다.
     시트 안에서 또 누르면 한 칸 쌓이고 '뒤로'로 돌아온다. swap: 같은 자리 바꾸기(동 칩처럼 옆 항목으로 건너갈 때 — 쌓지 않음) */
  function peek(id, swap) {
    const e = KB.get(id); if (!e) return;
    const x = LE(e), b = $('sheetBody');
    if (SHEET.open && !swap) SHEET.stack.push({ k: $('sheetKick').textContent, t: $('sheetTitle').textContent, nodes: [...b.childNodes], y: b.scrollTop });
    const wrap = el('div', 'peek');
    wrap.appendChild(renderEntry(e, []));
    const see = (e.see || []).map((s) => KB.get(s)).filter(Boolean);
    if (see.length) {
      const a = el('div', 'also'); a.appendChild(el('p', 'also-h', T('함께 보면 좋은 안내')));
      for (const s of see) a.appendChild(linkRow(s));
      wrap.appendChild(a);
    }
    openSheet(T((KB.CAT_OF[e.cat] || {}).name || ''), x.t, wrap);
  }
  // 채팅 화면에서 누르면 대화에 잇고(open), 그 밖에서는 화면을 바꾸지 않는다(peek)
  function goTo(id, swap) {
    const e = KB.get(id); if (!e) return;
    if (!SHEET.open && state.view === 'thread') open(id, LE(e).t); else peek(id, swap);
  }

  /* ───────── 답변 속 위치 ─────────
     places.js: 항목 → 위치 목록(약도의 점 'n@구역' 또는 주차장·버스 타는 곳·숙박동). 작은 실제 지도(OSM)에 번호를 찍고
     같은 번호로 목록을 단다. 지도 그림을 못 받으면(오프라인) 지도 칸을 숨기고 목록만 남긴다 — 오프라인 우선.
     지하 매장은 땅 위에 찍으면 위치를 오해하니 몰 자리에 'B1' 하나로 모으고 지하 1층 안내도로 잇는다. */
  const GP = window.GuestPlaces;
  /* 자동 안내 답 아래 '바로 가기' — 답에 쓰인 근거의 예약·안내 링크와 문의 전화. 손님이 "그래서 어디서 예약해?"를 다시 묻지 않게 */
  function actionsOf(list) {
    const links = [], tels = [];
    for (const o of list) {
      const e = LE(o);
      if (e.link && LINK_OK.test(e.link[1]) && !links.some((x) => x[1] === e.link[1])) links.push(e.link);
      for (const t of e.tel || []) if (!tels.some((x) => x[1] === t[1]) && tels.length < 4) tels.push(t);
    }
    const apps = list.map((o) => appLink(o.id)).filter(Boolean).slice(0, 2);
    if (!links.length && !tels.length && !apps.length) return null;
    const box = el('div', 'acts');
    box.appendChild(el('p', 'where-h', T('예약·문의')));
    for (const [name, href] of links) {
      const a = el('a', 'xlink'); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.append(el('span', null, name), icon('i-out', 'ic')); box.appendChild(a);
    }
    box.append(...apps);
    if (tels.length) box.appendChild(calls(tels));
    return box;
  }
  /* ───────── 공식 운영상황 ─────────
     오션월드·스키장의 그날 운영시간·슬로프·어트랙션. 서버(functions/_lib/status.js)가 소노 공식 값을 옮긴다.
     못 받거나(오프라인·GitHub Pages) 받은 날짜가 오늘이 아니면 아무것도 그리지 않는다 — 지난 시간을 오늘 것처럼 보이지 않게. */
  const LIVE = { data: null, at: 0, loading: null, off: false };
  const LIVE_OF = { ski: 'ski', 'ski-slopes': 'ski', 'ow-hours': 'ocean', 'ow-attractions': 'ocean' };
  const LIVE_NAME = { ski: _T('스키장'), ocean: _T('오션월드') }, LIVE_ENTRY = { ski: 'ski', ocean: 'ow-hours' };
  // 공식 값에 나오는 이름 — 번역 사전에 넣기 위한 목록(여기 없는 새 이름은 원문 그대로 보인다)
  const LIVE_WORDS = [_T('주간'), _T('야간'), _T('심야'), _T('실내존'), _T('야외존'), _T('블루스'), _T('발라드'), _T('재즈'), _T('클래식'), _T('레게'), _T('힙합 1'), _T('힙합 2'), _T('펑키'), _T('테크노 1'), _T('테크노 2'), _T('락'),
    _T('파도풀'), _T('워터플랙스'), _T('실내 슬라이드'), _T('실내 유수풀'), _T('키즈풀'), _T('아쿠아풀'), _T('타워풀'), _T('실외 유수풀'), _T('파라오스파'), _T('야외 노천탕'), _T('텀블 웨이브 슬라이드')];
  void LIVE_WORDS;
  const liveNow = () => (LIVE.data && LIVE.data.day === kstDay(Date.now()) ? LIVE.data : null);
  async function liveLoad() {
    if (liveNow() && Date.now() - LIVE.at < 10 * 60e3) return LIVE.data;
    if (LIVE.off) return null;
    if (!LIVE.loading) LIVE.loading = (async () => {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 12000);
      try {
        const r = await fetch('api/status', { signal: ctl.signal, headers: { accept: 'application/json' } });
        if (r.status === 404 || r.status === 405) LIVE.off = true;           // 서버 함수가 없는 곳(GitHub Pages)
        const j = r.ok ? await r.json() : null;
        if (j && j.day && !j.stale) { LIVE.data = j; LIVE.at = Date.now(); }
      } catch { /* 카드를 안 그리면 된다 */ } finally { clearTimeout(tm); LIVE.loading = null; }
      return liveNow();
    })();
    return LIVE.loading;
  }
  const liveTime = (z) => `${z.fromNext ? T('다음 날') + ' ' : ''}${z.from}~${z.toNext ? T('다음 날') + ' ' : ''}${z.to}`;
  const liveEnd = (d, z) => Date.parse(`${d.date}T${z.to || '00:00'}:00+09:00`) + (z.toNext ? 86400e3 : 0);
  /* 보여 줄 날: 질문한 날(day) → 오늘 → 오늘 운영이 다 끝났으면 다음 날 */
  function livePick(f, day) {
    const today = kstDay(Date.now());
    if (day && day !== today) return f.days.find((d) => d.date === day) || null;
    const i = f.days.findIndex((d) => d.date === today); if (i < 0) return null;
    const t = f.days[i], on = t.zones.filter((z) => z.open);
    return on.length && !day && on.every((z) => liveEnd(t, z) <= Date.now()) && f.days[i + 1] ? f.days[i + 1] : t;
  }
  function liveDayName(iso) {
    const today = kstDay(Date.now()), next = kstDay(Date.now() + 86400e3);
    const d = new Date(iso + 'T00:00:00').toLocaleDateString(I.locale, { month: 'numeric', day: 'numeric', weekday: 'short' });
    return iso === today ? T('오늘 {d}', { d }) : iso === next ? T('내일 {d}', { d }) : d;
  }
  // 한 시설 카드. detail: 슬로프·어트랙션까지(시설 안내 카드에서)
  function liveCard(kind, { day, detail } = {}) {
    const st = liveNow(), f = st && st[kind]; if (!f || !f.ready) return null;
    const d = livePick(f, day); if (!d || !d.zones.length) return null;
    const box = el('div', 'where live');
    box.appendChild(el('p', 'where-h', T('{f} 운영상황 · {d}', { f: T(LIVE_NAME[kind]), d: liveDayName(d.date) })));
    const rows = d.zones.map((z) => [T(z.name), z.open ? liveTime(z) : T('운영 안 함')]);
    const items = ((kind === 'ski' ? f.slopes : f.attractions) || {})[d.date] || [];
    if (detail && items.length) {
      const names = (l) => l.map((x) => T(x.name)).join(', ');
      if (kind === 'ski') {
        const by = new Map();                                               // 같은 슬로프를 여는 시간대끼리 묶는다(주간·야간)
        d.zones.forEach((z, i) => {
          const on = z.open ? names(items.filter((x) => x.states[i] && x.states[i].code && x.states[i].code !== 'CLOSE')) : '';
          if (on) by.set(on, [...(by.get(on) || []), T(z.name)]);
        });
        for (const [on, zs] of by) rows.push([T('{z} 슬로프', { z: zs.join('·') }), on]);
      } else rows.push([T('여는 곳'), names(items.filter((x) => x.open !== false))]);
      const off = items.filter((x) => x.open === false); if (off.length) rows.push([T('쉬는 곳'), names(off)]);
    }
    const m = kv(rows); m.classList.add('meta'); box.appendChild(m);
    if (d.note) box.appendChild(el('p', 'live-n', d.note));
    const at = new Date(st.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' });
    const p = el('p', 'live-n', T('소노 공식 운영상황 · {t} 확인. 날씨에 따라 바뀔 수 있어요.', { t: at }) + ' ');
    if (kind === 'ski' && Number(new Date(Date.now() + 9 * 3600e3).toISOString().slice(11, 13)) < 6) p.append(T('어젯밤에 시작한 심야 운영은 공식 페이지에서 확인해 주세요.') + ' ');
    if (LINK_OK.test(f.page || '')) { const a = el('a', null, T('공식 페이지')); a.href = f.page; a.target = '_blank'; a.rel = 'noopener noreferrer'; p.appendChild(a); }
    box.appendChild(p);
    return box;
  }
  // 받아 오는 동안 자리만 잡아 두는 빈 칸 — 못 받으면 끝까지 빈 채로 숨는다
  function liveSlot(kinds, opt) {
    const slot = el('div', 'live-slot');
    const fill = () => { const cs = kinds.map((k) => liveCard(k, opt)).filter(Boolean); slot.replaceChildren(...cs); };
    if (liveNow()) fill();
    liveLoad().then(fill);
    return slot;
  }
  // 첫 화면 한 줄 요약 — 누르면 그 시설 안내
  async function liveHome(host) {
    if (!(await liveLoad())) return;
    const st = liveNow(); if (!st) return;
    const rows = [];
    for (const kind of ['ski', 'ocean']) {
      const f = st[kind], d = f && f.ready ? livePick(f) : null; if (!d || !d.zones.length) continue;
      const on = d.zones.filter((z) => z.open);
      const b = el('button', 'notice-b live-b'); b.type = 'button';
      const tx = el('span', 'live-t');
      tx.append(el('b', null, T(LIVE_NAME[kind])), el('span', null, on.length ? on.map((z) => `${T(z.name)} ${liveTime(z)}`).join(' · ') : T('운영 안 함')));
      b.append(el('span', 'notice-k', d.date === st.day ? T('오늘') : T('내일')), tx, icon('i-chev', 'ic sm'));
      b.addEventListener('click', () => goTo(LIVE_ENTRY[kind]));
      rows.push(b);
    }
    if (rows.length) { host.prepend(...rows); host.hidden = false; }
  }
  function endedNote(o) {
    const d = new Date(o.off + 'T00:00:00').toLocaleDateString(I.locale, { month: 'long', day: 'numeric' });
    return el('p', 'ended', T('지금은 운영 기간이 아니에요. {d}까지 운영했고, 아래 시간·요금은 그때 기준입니다.', { d }));
  }
  /* 버스 시간표가 근거면 노선마다 지금 이후 두 대를 보여 준다(자정을 넘기면 다음 날 첫차는 표에 없으니 '오늘 운행 끝') */
  function nextRides(list) {
    const now = new Date(), cur = now.getHours() * 60 + now.getMinutes();
    const rows = [];
    for (const o of list) {
      const e = LE(o); if (!e.times) continue;
      for (const [label, ts] of e.times) {
        const up = ts.filter((t) => hm(t) >= cur).slice(0, 2);
        rows.push([label, up.length ? up.map((t) => t.slice(0, 5)).join(' · ') : T('오늘 운행 끝')]);
      }
    }
    if (!rows.length) return null;
    // 같은 줄(노선·시각)은 한 번만, 비발디파크에서 나가는 차를 먼저 — 들어오는 차는 뒤로
    const uniq = rows.filter((r, i) => rows.findIndex((x) => x[0] === r[0] && x[1] === r[1]) === i);
    const out = (r) => (/^(비발디파크|Vivaldi Park|ビバルディパーク|维瓦尔第)/i.test(r[0]) ? 0 : 1);
    rows.splice(0, rows.length, ...uniq.sort((a, b) => out(a) - out(b)));
    const box = el('div', 'where');
    box.appendChild(el('p', 'where-h', T('다음 차 · 지금 {t} 기준', { t: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` })));
    const m = kv(rows.slice(0, 6)); m.classList.add('meta'); box.appendChild(m);
    return box;
  }
  function placesOf(e) {
    const refs = e && GP && GP.of[e.id]; if (!refs) return [];
    const out = [];
    for (const x of refs) {
      const o = typeof x === 'string' ? { r: x } : x;
      let base = null;
      if (o.r && o.r.includes('@')) {
        const [n, z] = o.r.split('@'), p = GM && GM.pins.find((q) => q.n === n && q.z === z);
        if (p) base = { n: p.n, d: p.d, lat: p.lat, lng: p.lng, k: p.k, b1: isB1(p) };
      } else if (o.r) {
        const p = GP.places.find((q) => q.id === o.r); if (p) base = { ...p };
      }
      if (!base && !o.q) continue;
      const it = { lat: null, lng: null, k: 'bld', ...(base || {}), n: o.n || (base && base.n), d: o.d != null ? o.d : (base && base.d) || '', q: o.q || null };
      if (it.b1) { const a = GM.anchors && GM.anchors['비바 플렉스 몰']; if (a) { it.lat = a.lat; it.lng = a.lng; } }
      out.push(it);
    }
    return out;
  }
  // 가까운 점(약 13m 안)은 한 표시로 묶고, 목록 번호가 이어지게 묶음 순서로 번호를 준다
  function placeGroups(list) {
    const gs = [];
    for (const p of list.filter((x) => x.lat)) {
      const g = gs.find((q) => (p.b1 && q.b1) || (!p.b1 && !q.b1 && Math.abs(q.lat - p.lat) < 0.00012 && Math.abs(q.lng - p.lng) < 0.00015));
      if (g) g.ps.push(p); else gs.push({ lat: p.lat, lng: p.lng, b1: !!p.b1, k: p.k, ps: [p] });
    }
    let n = 0;
    for (const g of gs) {
      if (g.b1) { g.ps.forEach((p) => { p.no = 'B1'; }); g.label = 'B1'; continue; }
      for (const p of g.ps) p.no = String(++n);
      g.label = g.ps.length === 1 ? g.ps[0].no : `${g.ps[0].no}–${g.ps[g.ps.length - 1].no}`;
    }
    return gs;
  }
  const naverFind = (q) => 'https://map.naver.com/?query=' + encodeURIComponent((/비발디파크|소노/.test(q) ? '' : '비발디파크 ') + q);
  function placeBlock(list) {
    const box = el('div', 'where');
    const gs = placeGroups(list), rows = [...gs.flatMap((g) => g.ps), ...list.filter((p) => !p.lat)];
    const h = el('p', 'where-h'); h.appendChild(el('span', null, T('위치'))); box.appendChild(h);
    if (gs.length) {
      const m = el('div', 'where-map'); m.tabIndex = 0; m.setAttribute('role', 'button');     // 지도 안에 출처 링크가 있어 button 대신 div
      m.setAttribute('aria-label', T('큰 지도에서 보기 — 번호는 아래 목록과 같아요'));
      m.addEventListener('click', (ev) => { if (!ev.target.closest('a')) mapFocus(list); });
      m.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); mapFocus(list); } });
      box.appendChild(m);
      setTimeout(() => miniMap(m, gs), 60);                                  // 화면에 붙은 뒤 그린다(크기를 알아야 맞춘다)
    }
    const ol = el('ol', 'where-l');
    const MAX = 8;
    rows.forEach((p, i) => {
      const li = el('li'); if (i >= MAX) li.hidden = true;
      const tx = el('span', 'where-t');
      tx.append(el('b', null, N(p.n)), el('span', null, [N(p.d || ''), p.b1 && !/지하/.test(p.d || '') ? T('지하 1층') : ''].filter(Boolean).join(' · ')));
      if (p.lat) {
        li.appendChild(el('span', 'where-n k-' + p.k + (p.b1 ? ' b1' : ''), p.no));
        li.appendChild(tx);
        if (p.b1) {
          const b = el('button', 'where-go', T('지하 1층 안내도')); b.type = 'button';
          b.addEventListener('click', () => { closeSheet(true); REAL.mode = 'b1'; show('map', true); b1Focus([p.n]); });
          li.appendChild(b);
        }
      } else {
        li.append(el('span', 'where-n none', '·'), tx);
        const a = el('a', 'where-go'); a.href = naverFind(p.q || p.n); a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.append(el('span', null, T('네이버 지도')), icon('i-out', 'ic sm'));
        li.appendChild(a);
      }
      ol.appendChild(li);
    });
    box.appendChild(ol);
    if (rows.length > MAX) {
      const more = el('button', 'where-more', T('{n}곳 더 보기', { n: rows.length - MAX })); more.type = 'button';
      more.addEventListener('click', () => { ol.querySelectorAll('li[hidden]').forEach((x) => { x.hidden = false; }); more.remove(); });
      box.appendChild(more);
    }
    if (gs.some((g) => !g.b1)) {
      const b = el('button', 'xlink'); b.type = 'button'; b.append(el('span', null, T('큰 지도에서 보기')), icon('i-chev', 'ic'));
      b.addEventListener('click', () => mapFocus(list));
      box.appendChild(b);
    }
    return box;
  }
  const pinIcon = (g, big) => window.L.divIcon({ html: el('span', 'where-pin k-' + g.k + (g.b1 ? ' b1' : '') + (big ? ' big' : ''), g.label), className: 'lf-icon', iconSize: null, iconAnchor: big ? [15, 15] : [12, 12] });
  function miniMap(node, gs) {
    if (!node.isConnected) return;
    loadLeaflet().then((L) => {
      const m = L.map(node, { zoomControl: false, attributionControl: true, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tap: false });
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap', referrerPolicy: 'strict-origin-when-cross-origin' });
      let ok = 0, bad = 0;
      tiles.on('tileload', () => { ok++; });
      tiles.on('tileerror', () => { if (++bad >= 3 && !ok) node.hidden = true; });              // 오프라인 — 목록만
      tiles.addTo(m);
      for (const g of gs) L.marker([g.lat, g.lng], { icon: pinIcon(g), interactive: false, keyboard: false }).addTo(m);
      if (gs.length === 1) m.setView([gs[0].lat, gs[0].lng], 17);
      else m.fitBounds(L.latLngBounds(gs.map((g) => [g.lat, g.lng])), { padding: [28, 28], maxZoom: 17 });
    }).catch(() => { node.hidden = true; });
  }
  // 큰 지도(실제 지도)로 가서 이 위치들만 강조한다. 지하 매장뿐이면 지하 1층 안내도로
  function mapFocus(list) {
    closeSheet(true);
    if (!list.some((p) => p.lat && !p.b1)) {
      if (list.some((p) => p.b1)) { REAL.mode = 'b1'; show('map', true); b1Focus(list.filter((p) => p.b1).map((p) => p.n)); }
      return;
    }
    REAL.focus = list; REAL.mode = 'real';
    if (state.view === 'map') setMode('real'); else show('map', true);
  }
  function focusDraw() {
    const L = window.L, list = REAL.focus; if (!list || !REAL.map || !L) return;
    REAL.focus = null;
    if (REAL.hl) REAL.hl.remove();
    const lay = L.layerGroup(), gs = placeGroups(list);
    for (const g of gs) {
      if (g.ps.every((p) => p.home) && stayPt()) continue;               // 내 숙소는 '내 숙소' 표시가 대신한다(자리는 화면 맞춤에 넣는다)
      const m = L.marker([g.lat, g.lng], { icon: pinIcon(g, true), zIndexOffset: 1000, keyboard: true, title: g.ps.map((p) => N(p.n)).join(', ') });
      m.bindTooltip(g.ps.map((p) => `${p.no} ${N(p.n)}${p.d ? ' · ' + N(p.d) : ''}`).join('<br>'), { direction: 'top', offset: [0, -16], permanent: gs.length <= 3, className: 'lf-tip' });
      if (g.b1) m.on('click', () => setMode('b1'));
      lay.addLayer(m);
    }
    lay.addTo(REAL.map); REAL.hl = lay;
    const ll = gs.filter((g) => !g.b1).map((g) => [g.lat, g.lng]);
    if (ll.length === 1) REAL.map.setView(ll[0], 18);
    else if (ll.length) REAL.map.fitBounds(L.latLngBounds(ll), { padding: [44, 44], maxZoom: 18 });
  }

  /* ───────── 단지 약도 ─────────
     좌표는 공식 가이드맵 핀 위치(map.js). 공식 지도 그림은 쓰지 않고 점·이름만 직접 그린다.
     구역을 누르면 확대, 가까운 점은 숫자 묶음. 같은 내용을 '구역별 목록'으로도 둔다(화면 읽기용). */
  const GM = window.GuestMap;
  const MK = { food: _T('식음'), play: _T('놀이'), shop: _T('쇼핑'), relax: _T('휴식'), conv: _T('편의'), pet: _T('반려동물') };
  const mk = (k) => T(MK[k] || '');
  const MAPST = { cur: null, filter: 'all', anim: 0 };
  const SVGNS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs, text) => { const n = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v); if (text != null) n.textContent = text; return n; };
  const fits = (p) => MAPST.filter === 'all' || p.k === MAPST.filter;
  const mapPins = () => GM.pins.filter((p) => !isB1(p) && fits(p));            // 지하 매장은 지상 지도에 찍지 않는다 → 지하 1층 안내도
  function pinEntry(p) {                                             // 약도의 점 → 안내 카드
    const r = search(p.n);
    const h = r.hits.find((x) => x.titleHits > 0);
    if (h) return h.e;
    // 제목엔 없어도 이름이 그대로 적힌 안내(예: 33떡볶이 → 푸드코트)로 잇는다
    const base = p.n.replace(/\s*\(.*\)$/, '');
    return KB.all().find((e) => JSON.stringify([e.rows, e.list, e.a]).includes(base)) || null;
  }
  function zoomTo(v) {
    const from = (MAPST.cur || GM.view).slice(), to = v.slice();
    cancelAnimationFrame(MAPST.anim);
    if (REDUCE()) { MAPST.cur = to; drawMap(); return; }
    const t0 = performance.now(), dur = 280;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      MAPST.cur = from.map((a, i) => a + (to[i] - a) * e);
      drawMap(true);
      if (k < 1) MAPST.anim = requestAnimationFrame(step); else drawMap();
    };
    MAPST.anim = requestAnimationFrame(step);
  }
  function fitBox(ps, minW) {
    const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
    const w = Math.max(minW || 140, Math.max(...xs) - Math.min(...xs) + 80);
    const box = $('mapSvg').getBoundingClientRect(); const ratio = box.height / Math.max(1, box.width) || 1.2;
    const h = Math.max(w * ratio, Math.max(...ys) - Math.min(...ys) + 80);
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    return [cx - w / 2, cy - h / 2, w, h];
  }
  function drawMap(fast) {
    const svg = $('mapSvg'); if (!svg || !GM) return;
    const v = MAPST.cur || GM.view;
    svg.setAttribute('viewBox', v.map((n) => n.toFixed(1)).join(' '));
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const px = v[2] / Math.max(1, svg.getBoundingClientRect().width || 340);   // 화면 1px = 지도 단위
    const zoomed = v[2] < GM.view[2] * 0.6;
    const g = sv('g'), gl = sv('g');
    // 구역 옅은 원 — 모양이 아니라 '이 근처'라는 표시
    for (const z of GM.zones) g.appendChild(sv('circle', { cx: z.x, cy: z.y, r: Math.max(18, Math.sqrt(z.n) * 11), class: 'mz-halo' }));
    // 가까운 점은 묶는다 (화면에서 22px 안)
    const cell = 22 * px, groups = [];
    for (const p of mapPins()) {
      const gp = groups.find((q) => Math.hypot(q.x - p.x, q.y - p.y) < cell);
      if (gp) { gp.ps.push(p); } else groups.push({ x: p.x, y: p.y, ps: [p] });
    }
    // 지하 1층 입구 — 몰 자리에 'B1' 표시 하나. 누르면 지하 안내도
    const b1n = GM.pins.filter((p) => isB1(p) && fits(p)).length, bz = GM.zones.find((z) => z.name === '비바 플렉스 몰');
    if (b1n && bz) {
      const a = sv('g', { class: 'mpin k-b1', tabindex: '0', role: 'button', 'aria-label': T('지하 1층 안내도 열기, {n}곳', { n: b1n }) });
      a.append(sv('rect', { x: bz.x - 17 * px, y: bz.y - 11 * px, width: 34 * px, height: 22 * px, rx: 11 * px }),
        sv('text', { x: bz.x, y: bz.y + 4 * px, 'font-size': 11 * px, class: 'mpin-n' }, 'B1'));
      a.addEventListener('click', () => setMode('b1'));
      a.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setMode('b1'); } });
      g.appendChild(a);
    }
    const cands = [];                                                   // 이름을 달 후보 (겹치지 않을 때만 단다)
    for (const q of groups) {
      const one = q.ps.length === 1, p = q.ps[0];
      const a = sv('g', { class: 'mpin k-' + (one ? p.k : 'many'), tabindex: '0', role: 'button', 'aria-label': one ? `${N(p.n)}, ${N(p.d)}` : T('{n}곳 묶음', { n: q.ps.length }) });
      a.appendChild(sv('circle', { cx: q.x, cy: q.y, r: (one ? 7 : 11) * px }));
      if (!one) a.appendChild(sv('text', { x: q.x, y: q.y + 4 * px, 'font-size': 11 * px, class: 'mpin-n' }, String(q.ps.length)));
      if (one && zoomed) cands.push({ q, p, a });
      // 넓게 볼 때는 묶음을 누르면 확대, 충분히 확대됐으면 바로 목록
      const act = () => (one ? pinSheet(p) : (v[2] > 420 ? zoomTo(fitBox(q.ps)) : groupSheet(q.ps)));
      a.addEventListener('click', act);
      a.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); act(); } });
      g.appendChild(a);
    }
    // 구역 이름 — 넓게 볼 때만. 겹치면 큰 구역부터 남기고(나머지는 아래 목록에 있다), 화면 밖으로 잘리지 않게 붙인다
    const placed = [];
    for (const z of GM.zones.slice().sort((a, b) => b.n - a.n)) {
      const zl = N(z.name), w = (emW(zl) * 13 + 16) * px, h = 20 * px;
      const lx = Math.min(Math.max(z.x - w / 2, v[0] + 4 * px), v[0] + v[2] - w - 4 * px);
      const ly = Math.min(Math.max(z.y - 30 * px, v[1] + 4 * px), v[1] + v[3] - h - 4 * px);
      if (z.x < v[0] || z.x > v[0] + v[2] || z.y < v[1] || z.y > v[1] + v[3]) continue;
      if (placed.some((r) => lx < r.x + r.w + 4 * px && lx + w + 4 * px > r.x && ly < r.y + r.h + 4 * px && ly + h + 4 * px > r.y)) continue;
      placed.push({ x: lx, y: ly, w, h });
      const t = sv('g', { class: 'mzone', tabindex: '0', role: 'button', 'aria-label': T('{z} 확대', { z: N(z.name) }) });
      t.append(sv('rect', { x: lx, y: ly, width: w, height: h, rx: 10 * px }), sv('text', { x: lx + w / 2, y: ly + 14 * px, 'font-size': 12 * px }, zl));
      const zp = GM.pins.filter((p) => p.z === z.name);
      const act = z.name === '비바 플렉스 몰' ? () => setMode('b1') : () => zoomTo(fitBox(zp.length ? zp : [z]));
      t.addEventListener('click', act);
      t.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') act(); });
      gl.appendChild(t);
    }
    // 점 이름 — 구역 이름표·다른 이름과 겹치면 생략(점을 누르면 이름이 보인다). 오른쪽 끝이면 점 왼쪽에 붙인다
    for (const { q, p, a } of cands) {
      const pl = N(p.n), w = (emW(pl) * 12.5 + 4) * px, h = 14 * px;
      const right = q.x + (10 * px) + w > v[0] + v[2];
      const lx = right ? q.x - 10 * px - w : q.x + 10 * px, ly = q.y - 8 * px;
      if (placed.some((r) => lx < r.x + r.w && lx + w > r.x && ly < r.y + r.h && ly + h > r.y)) continue;
      placed.push({ x: lx, y: ly, w, h });
      a.appendChild(sv('text', { x: right ? q.x - 10 * px : q.x + 10 * px, y: q.y + 4 * px, 'font-size': 12 * px, class: 'mpin-t', 'text-anchor': right ? 'end' : 'start' }, pl));
    }
    // 순서: 옅은 원 → 구역 이름표 → 점 (점이 맨 위라 이름표에 가려도 누를 수 있다)
    const halos = [...g.querySelectorAll('.mz-halo')];
    svg.replaceChildren(...halos, gl, g);
    // 버튼 하나로 '중심가 ↔ 전체'를 오간다
    const full = v[2] >= GM.view[2] * 0.95;
    $('mapReset').hidden = false;
    $('mapReset').textContent = full ? T('중심가 보기') : T('전체 보기');
    if (fast) return;
  }
  // 처음 보여 줄 곳 — 숙소·오션월드·몰이 모인 중심가. 골프장·빌리지·곤돌라 정상은 '전체 보기'에서
  const mapHome = () => fitBox(GM.pins.filter((p) => p.y > 1080 && p.y < 1520 && p.x > 1300 && p.x < 1640), 300);
  function pinSheet(p) {
    const e = pinEntry(p);
    const wrap = el('div');
    const m = kv([[T('종류'), mk(p.k)], [T('위치'), N(p.d)]]); m.classList.add('meta'); wrap.appendChild(m);
    if (isB1(p) && REAL.mode !== 'b1') {
      const b = el('button', 'xlink', T('지하 1층 안내도에서 보기')); b.type = 'button';
      b.addEventListener('click', () => { closeSheet(true); setMode('b1'); b1Focus([p.n]); }); wrap.appendChild(b);
    }
    if (e) { const b = el('button', 'xlink', T('안내 자세히 보기')); b.type = 'button'; b.addEventListener('click', () => peek(e.id)); wrap.appendChild(b); }
    else { const b = el('button', 'xlink', T('자동 안내에 물어보기')); b.type = 'button'; b.addEventListener('click', () => ask(T('{n} 운영시간과 위치', { n: N(p.n) }))); wrap.appendChild(b); }
    openSheet(T(MODE_NAME[REAL.mode]), N(p.n), wrap);
  }
  function groupSheet(ps, title) {
    const wrap = el('div', 'links');
    for (const p of ps.slice().sort((a, b) => a.k.localeCompare(b.k) || a.n.localeCompare(b.n))) {
      const b = el('button', 'lrow'); b.type = 'button';
      b.append(el('span', 'lrow-t', N(p.n)), el('span', 'lrow-a', `${mk(p.k)} · ${N(p.d)}`), icon('i-chev', 'ic sm lrow-c'));
      b.addEventListener('click', () => pinSheet(p));
      wrap.appendChild(b);
    }
    openSheet(T(MODE_NAME[REAL.mode]), title || T('이 근처 {n}곳', { n: ps.length }), wrap);
  }
  function mapInit() {
    if (!GM) return;
    const f = $('mapFilter');
    for (const [k, name] of [['all', _T('전체')], ...Object.entries(MK)]) {
      const b = el('button', 'chip' + (k === 'all' ? ' on' : ''), T(name)); b.type = 'button'; b.setAttribute('aria-pressed', String(k === 'all'));
      b.addEventListener('click', () => { MAPST.filter = k; f.querySelectorAll('.chip').forEach((c) => { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', String(c === b)); }); if (REAL.mode === 'real') realDraw(); else if (REAL.mode === 'b1') b1Draw(); else drawMap(); });
      f.appendChild(b);
    }
    const list = $('mapList');
    for (const z of GM.zones.slice().sort((a, b) => b.n - a.n)) {
      const ps = GM.pins.filter((p) => p.z === z.name), mall = z.name === '비바 플렉스 몰';
      const b = el('button', 'lrow'); b.type = 'button';
      b.append(el('span', 'lrow-t', mall ? T('{z} (지하 1층) · {n}곳', { z: N(z.name), n: ps.length }) : T('{z} · {n}곳', { z: N(z.name), n: ps.length })), el('span', 'lrow-a', ps.map((p) => N(p.n)).join(', ')), icon('i-chev', 'ic sm lrow-c'));
      b.addEventListener('click', () => (mall ? (setMode('b1'), $('mapv').querySelector('.seg').scrollIntoView({ behavior: REDUCE() ? 'auto' : 'smooth' })) : groupSheet(ps)));
      list.appendChild(b);
    }
    $('mapReset').addEventListener('click', () => { const v = MAPST.cur || GM.view; zoomTo(v[2] >= GM.view[2] * 0.95 ? mapHome() : GM.view); });
    $('mapSrc').textContent = T('위치는 건물 단위 근사 · 이름은 공식 홈페이지 기준({d})', { d: dotDate(GM.at) });
    $('mapOpen').addEventListener('click', () => { closeSheet(true); show('map', true); });
    $('modeReal').addEventListener('click', () => setMode('real'));
    $('modeSch').addEventListener('click', () => setMode('sch'));
    $('modeB1').addEventListener('click', () => setMode('b1'));
    $('myLoc').addEventListener('click', locToggle);
    mapOffList();
    window.addEventListener('resize', () => { if (state.view !== 'map') return; if (REAL.mode === 'real') { if (REAL.map) REAL.map.invalidateSize(); } else if (REAL.mode === 'b1') { if (B1.vb) b1Set(B1.vb); } else drawMap(); });
  }

  /* ───────── 실제 지도 (OpenStreetMap + Leaflet) ─────────
     점 위치: map.js의 lat/lng — OSM에서 확인한 건물 기준점 + 가이드맵 상대 위치(건물 단위 근사).
     Leaflet은 guest/vendor에 두고 지도를 처음 열 때만 불러온다. 타일을 못 받으면(오프라인) 약도로 바꾼다.
     내 위치: 브라우저 위치 권한으로 이 기기 안에서만 쓴다 — 서버로 보내지 않는다. */
  const REAL = { map: null, layer: null, me: null, acc: null, watch: null, first: true, mode: 'real', tileErr: 0, tileOk: 0 };
  const KCOLOR = { food: '#b7793a', play: '#3f7d6e', shop: '#6d5fa6', relax: '#3a78a8', conv: '#a14d4d', pet: '#8a6d2e' };
  let leafletP = null;
  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (!leafletP) leafletP = new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = 'vendor/leaflet.min.js'; s.async = true;
      s.onload = () => (window.L ? ok(window.L) : no(new Error('no L'))); s.onerror = () => no(new Error('load'));
      document.head.appendChild(s);
    });
    return leafletP;
  }
  const divIcon = (node, size) => window.L.divIcon({ html: node, className: 'lf-icon', iconSize: size, iconAnchor: [size[0] / 2, size[1] / 2] });
  function realDraw() {
    const L = window.L; if (!REAL.map) return;
    if (REAL.layer) REAL.layer.remove();
    const lay = L.layerGroup();
    // 같은 건물(약 12m 안)의 점은 하나로 묶는다 — 비바 플렉스 몰처럼 한 건물 지하에 수십 곳이 있다
    const groups = [];
    for (const p of mapPins().filter((x) => x.lat)) {
      const g = groups.find((q) => Math.abs(q.lat - p.lat) < 0.00011 && Math.abs(q.lng - p.lng) < 0.00014);
      if (g) g.ps.push(p); else groups.push({ lat: p.lat, lng: p.lng, ps: [p] });
    }
    const zoom = REAL.map.getZoom();
    // 지하 1층 입구 — 몰 자리에 표시 하나. 누르면 지하 안내도 (지하 매장을 지상 지도에 찍으면 위치를 오해한다)
    const b1n = GM.pins.filter((p) => isB1(p) && fits(p)).length, ba = GM.anchors && GM.anchors['비바 플렉스 몰'];
    if (b1n && ba) {
      const t = el('span', 'lf-b1'); t.append(el('b', null, 'B1'), el('span', null, T('지하 몰 {n}곳', { n: b1n })));
      const m = L.marker([ba.lat, ba.lng], { icon: window.L.divIcon({ html: t, className: 'lf-icon', iconSize: null, iconAnchor: [20, 16] }), keyboard: true, title: T('지하 1층 안내도 열기'), zIndexOffset: 500 });
      m.on('click', () => setMode('b1'));
      lay.addLayer(m);
    }
    const hp = stayPt();                                                 // 내 숙소 — 입력한 손님만, 이 기기 안에서만
    if (hp) {
      // 몰(B1) 표시와 겹치면(소노벨 Tower B는 같은 자리) 내 숙소를 그 바로 위로 올린다 — 둘 다 보이게
      let up = false;
      if (b1n && ba) {
        const a = REAL.map.latLngToContainerPoint([hp.lat, hp.lng]), b = REAL.map.latLngToContainerPoint([ba.lat, ba.lng]);
        up = Math.abs(a.y - b.y) < 40 && Math.abs(a.x - b.x) < 140;
      }
      const t = el('span', 'lf-home'); t.append(icon('i-home', 'ic'), el('span', null, T('내 숙소')));
      const m = L.marker([hp.lat, hp.lng], { icon: window.L.divIcon({ html: t, className: 'lf-icon', iconSize: null, iconAnchor: up ? [17, 58] : [17, 18] }), keyboard: true, title: stayBld(), zIndexOffset: 900 });
      m.bindTooltip(stayLabel(), { direction: 'top', offset: [0, up ? -58 : -18], className: 'lf-tip' });
      lay.addLayer(m);
    }
    for (const q of groups) {
      const one = q.ps.length === 1, p = q.ps[0];
      if (one) {
        const m = L.circleMarker([q.lat, q.lng], { radius: 8, color: '#fff', weight: 2, fillColor: KCOLOR[p.k] || '#555', fillOpacity: 1 });
        m.bindTooltip(N(p.n), { direction: 'top', offset: [0, -8], permanent: zoom >= 18, className: 'lf-tip' });
        m.on('click', () => pinSheet(p));
        lay.addLayer(m);
      } else {
        const b = el('span', 'lf-many', String(q.ps.length));
        const m = L.marker([q.lat, q.lng], { icon: divIcon(b, [30, 30]), keyboard: true, title: T('{n}곳', { n: q.ps.length }) });
        m.on('click', () => groupSheet(q.ps));
        lay.addLayer(m);
      }
    }
    // 구역 이름 — 가까이 볼 때만(멀리서는 겹친다)
    if (zoom >= 16) for (const [z, a] of Object.entries(GM.anchors || {})) {
      const n = GM.pins.filter((p) => p.z === z && p.lat).length; if (!n) continue;
      if (/비바 플렉스 몰|소노펠리체 타워센터|소노펠리체$/.test(z)) continue;          // 같은 건물의 다른 이름표와 겹친다
      const t = el('span', 'lf-zone', N(z));
      const m = L.marker([a.lat, a.lng], { icon: window.L.divIcon({ html: t, className: 'lf-icon', iconSize: null, iconAnchor: [0, 34] }), keyboard: false, interactive: true });
      m.on('click', () => groupSheet(GM.pins.filter((p) => p.z === z)));
      lay.addLayer(m);
    }
    lay.addTo(REAL.map); REAL.layer = lay;
  }
  async function realOpen() {
    const box = $('lmap');
    try { await loadLeaflet(); } catch { return setMode('sch', T('지도 파일을 불러오지 못해 약도로 보여 드려요.')); }
    const L = window.L;
    if (!REAL.map) {
      REAL.map = L.map(box, { zoomControl: true, attributionControl: true, minZoom: 13, maxZoom: 19, tap: true })
        .setView([37.6478, 127.6840], 16);
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> ' + T('기여자'),
        referrerPolicy: 'strict-origin-when-cross-origin',        // OSM 타일 서버는 출처(Referer)가 없으면 막는다
      });
      tiles.on('tileload', () => { REAL.tileOk++; });
      tiles.on('tileerror', () => {
        REAL.tileErr++;
        if (REAL.tileErr >= 6 && REAL.tileOk === 0) setMode('sch', T('지도 그림을 받을 수 없어(인터넷 연결 확인) 약도로 보여 드려요.'));
      });
      tiles.addTo(REAL.map);
      // 처음엔 리조트 중심 시설이 모두 들어오게 (곤돌라 정상·스노위랜드는 남동쪽 산 위라 빼고)
      const core = GM.pins.filter((p) => p.lat && p.lat > 37.644 && p.lat < 37.6525).map((p) => [p.lat, p.lng]);
      if (core.length) REAL.map.fitBounds(L.latLngBounds(core), { padding: [18, 18], maxZoom: 17 });
      REAL.map.on('zoomend', realDraw);
      realDraw();
    } else {
      REAL.map.invalidateSize(); realDraw();
    }
    focusDraw();
  }
  function locMsg(t) { const m = $('locMsg'); m.textContent = t || ''; m.hidden = !t; }
  function locStop() {
    if (REAL.watch != null && navigator.geolocation) navigator.geolocation.clearWatch(REAL.watch);
    REAL.watch = null; $('myLoc').classList.remove('on'); $('myLoc').setAttribute('aria-pressed', 'false');
  }
  function locToggle() {
    if (REAL.watch != null) { locStop(); locMsg(''); return; }
    if (!navigator.geolocation) return locMsg(T('이 기기에서는 위치를 쓸 수 없어요.'));
    if (!window.isSecureContext) return locMsg(T('보안 연결(https)에서만 내 위치를 볼 수 있어요.'));
    $('myLoc').classList.add('on'); $('myLoc').setAttribute('aria-pressed', 'true');
    locMsg(T('위치를 찾고 있어요…')); REAL.first = true;
    REAL.watch = navigator.geolocation.watchPosition((pos) => {
      const L = window.L; if (!REAL.map) return;
      const ll = [pos.coords.latitude, pos.coords.longitude], acc = Math.round(pos.coords.accuracy || 0);
      if (!REAL.me) {
        REAL.acc = L.circle(ll, { radius: acc, color: '#2f6fd6', weight: 1, fillColor: '#2f6fd6', fillOpacity: 0.12, interactive: false }).addTo(REAL.map);
        REAL.me = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#2f6fd6', fillOpacity: 1 }).addTo(REAL.map).bindTooltip(T('내 위치'), { direction: 'top', offset: [0, -8] });
      } else { REAL.me.setLatLng(ll); REAL.acc.setLatLng(ll).setRadius(acc); }
      const c = GM.center || [37.6466, 127.681];
      const km = Math.hypot((ll[0] - c[0]) * 111, (ll[1] - c[1]) * 88);
      if (REAL.first) {
        REAL.first = false;
        const w = REAL.fitWith; REAL.fitWith = null;
        if (w && km < 4) REAL.map.fitBounds(L.latLngBounds([ll, w]), { padding: [44, 44], maxZoom: 18 });
        else if (km < 4) REAL.map.setView(ll, Math.max(REAL.map.getZoom(), 17));
        else REAL.map.fitBounds(L.latLngBounds([ll, c]), { padding: [30, 30], maxZoom: 15 });
      }
      locMsg(km < 4 ? T('내 위치를 표시하고 있어요 (오차 약 {acc}m).', { acc }) : T('지금 비발디파크에서 약 {km}km 떨어져 있어요.', { km: km < 10 ? km.toFixed(1) : Math.round(km) }));
    }, (err) => {
      locStop();
      locMsg(err.code === 1 ? T('위치 권한이 꺼져 있어요. 브라우저 설정에서 이 사이트의 위치 권한을 허용해 주세요.') : T('위치를 찾지 못했어요. 잠시 뒤 다시 눌러 주세요.'));
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
  }
  const MODE_NAME = { real: _T('지도'), sch: _T('약도'), b1: _T('지하 1층') };
  const MODE_NOTE = {
    real: '', sch: '', b1: '',
  };
  function setMode(m, why) {
    REAL.mode = m;
    for (const [id, k] of [['modeReal', 'real'], ['modeSch', 'sch'], ['modeB1', 'b1']]) { $(id).classList.toggle('on', m === k); $(id).setAttribute('aria-pressed', String(m === k)); }
    $('realBox').hidden = m !== 'real'; $('schBox').hidden = m !== 'sch'; $('b1Box').hidden = m !== 'b1';
    $('mapOffBox').hidden = m === 'b1' || !GM.pins.some((p) => !p.lat);
    $('mapNote').textContent = why || MODE_NOTE[m]; $('mapNote').hidden = !$('mapNote').textContent;
    if (m === 'real') realOpen();
    else if (m === 'b1') { locStop(); b1Draw(); }
    else { locStop(); if (!MAPST.cur) MAPST.cur = mapHome(); setTimeout(drawMap, 20); }
  }

  /* ───────── 지하 1층 평면도 ─────────
     비바 플렉스 몰은 소노벨 Tower A·B·C, 소노캄, 소노벨 D 지하가 통로로 이어진 한 층이다. 지상 지도에 매장 점을 찍으면
     땅 위 어딘가에 있는 것처럼 보여 오해하므로, 지하 매장은 이 화면에만 그린다(지상 지도에는 B1 입구 표시 하나).
     평면·번호 위치: b1map.js — 현장 안내판(2023년 12월 사진)에서 읽은 좌표를 직접 그린 단순화 도면.
     안내판에 없는 지금 매장은 점을 찍지 않고 '위치 미확인' 목록으로 따로 보여 준다(추측으로 채우지 않는다). */
  const B1Z = ['비바 플렉스 몰', '소노캄', '소노벨 Tower B', '소노벨 D'];
  function isB1(p) { return B1Z.includes(p.z) && (p.z === '비바 플렉스 몰' || /지하/.test(p.d)); }
  const GB = window.GuestB1;
  const B1K = ['food', 'play', 'shop', 'relax', 'conv'];
  // 안내판 좌표(가로로 긴 도면) → 화면 좌표: 90° 돌려 오션월드·소노벨 D 쪽이 위로 (대략 북쪽이 위)
  const B1R = (x, y) => [y - 290, 1860 - x];
  const B1V = (dx, dy) => [dy, -dx];
  const B1W = [-205, -25, 975, 1895];                                          // 전체 도면 viewBox
  const B1 = { vb: null, rooms: [], missing: [], svg: null, lay: null, raf: 0 };
  function b1Rooms() {
    const pins = GM.pins.filter(isB1), used = new Set(), groups = new Map();
    for (const r of GB.rooms) {
      const pts = r.p.map(([x, y]) => B1R(x, y));
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      const room = { pts, box, cx: (box.x0 + box.x1) / 2, cy: (box.y0 + box.y1) / 2, o: !!r.o };
      if (!r.o) {
        const ps = r.urban ? pins.filter((p) => /어반스커트/.test(p.d)) : r.n.map((n) => pins.find((p) => p.n === n)).filter(Boolean);
        if (!ps.length) { room.o = true; B1.rooms.push(room); continue; }
        ps.forEach((p) => used.add(p));
        const key = r.urban ? 'urban' : ps.map((p) => p.n).join('|');
        if (!groups.has(key)) groups.set(key, { key, ps, k: r.urban ? 'food' : ps[0].k, urban: !!r.urban, was: r.was, rooms: [],
          t: r.urban ? T('어반스커트 푸드코트') : ps.map((p) => N(p.n)).join(' · '), short: r.urban ? T('어반스커트') : ps.map((p) => N(p.n).replace(/\s*\(.*\)$/, '').replace(' 및 ', '·')).join('·') });
        const g = groups.get(key); g.rooms.push(room); room.g = g;
      }
      B1.rooms.push(room);
    }
    const gs = [...groups.values()];
    gs.forEach((g) => { g.cy = Math.min(...g.rooms.map((r) => r.cy)); g.cx = g.rooms[0].cx; });
    gs.sort((a, b) => B1K.indexOf(a.k) - B1K.indexOf(b.k) || a.cy - b.cy || a.cx - b.cx).forEach((g, i) => { g.no = i + 1; });
    const areaOf = (r) => (r.cy < 400 ? '소노벨 D 지하' : r.cy < 700 ? '소노캄 지하' : '비바 플렉스 몰');
    gs.forEach((g) => { g.area = [...new Set(g.rooms.map(areaOf))].map(N).join(' · '); });
    B1.groups = gs; B1.missing = pins.filter((p) => !used.has(p));
  }
  function b1Draw() {
    const plan = $('b1Plan'); if (!plan || !GM || !GB) return;
    if (!B1.groups) b1Rooms();
    const svg = sv('svg', { class: 'b1-svg', role: 'img', 'aria-label': T('지하 1층 평면도. 아래 목록에서도 같은 번호로 찾을 수 있어요.') });
    const poly = (pts, cls) => sv('polygon', { points: pts.map((q) => q.join(',')).join(' '), class: cls });
    const base = sv('g');
    base.appendChild(poly(GB.outline.map(([x, y]) => B1R(x, y)), 'b1-floor'));
    for (const r of B1.rooms) {
      const el2 = poly(r.pts, r.o ? 'b1-room o' : `b1-room k-${r.g.k}`);
      if (!r.o) {
        el2.dataset.key = r.g.key;
        el2.addEventListener('click', (ev) => { if (!B1.moved) b1Open(r.g); ev.stopPropagation(); });
      }
      base.appendChild(el2);
    }
    const lay = sv('g', { class: 'b1-lay' });
    svg.append(base, lay);
    B1.svg = svg; B1.lay = lay;
    // 번호 목록 — 종류별. 누르면 평면에서 그 칸으로 확대해 보여 준다
    const list = el('div', 'b1-list');
    for (const k of B1K) {
      const gs = B1.groups.filter((g) => g.k === k && g.ps.some(fits)); if (!gs.length) continue;
      list.appendChild(el('h3', 'b1-list-h', mk(k)));
      for (const g of gs) {
        const b = el('button', 'b1-row'); b.type = 'button';
        b.append(el('span', `b1-no k-${g.k}`, String(g.no)), el('span', 'b1-row-t', g.t),
          el('span', 'b1-row-a', (g.urban ? T('식당·카페 {n}곳', { n: g.ps.length }) + ' · ' : '') + g.area + (g.was ? ' · ' + T('안내판엔 ‘{w}’', { w: g.was }) : '')));
        b.addEventListener('click', () => b1Focus(g.ps.map((p) => p.n)));
        list.appendChild(b);
      }
    }
    const miss = B1.missing.filter(fits);
    if (miss.length) {
      list.appendChild(el('h3', 'b1-list-h', T('위치 미확인')));
      for (const p of miss) {
        const b = el('button', 'b1-row'); b.type = 'button';
        b.append(el('span', 'b1-no q', '?'), el('span', 'b1-row-t', N(p.n)), el('span', 'b1-row-a', N(p.d)));
        b.addEventListener('click', () => pinSheet(p));
        list.appendChild(b);
      }
    }
    const ctl = el('div', 'b1-ctl');
    for (const [t, lab, fn] of [['+', _T('확대'), () => b1Zoom(1.6)], ['−', _T('축소'), () => b1Zoom(1 / 1.6)], [_T('전체'), _T('전체 보기'), () => b1Set(B1W.slice(), true)]]) {
      const b = el('button', 'b1-ctl-b', T(t)); b.type = 'button'; b.setAttribute('aria-label', T(lab)); b.addEventListener('click', fn); ctl.appendChild(b);
    }
    const view = el('div', 'b1-view'); view.append(ctl, svg);
    plan.replaceChildren(view, list);
    b1Bind(svg);
    b1Set(B1.vb || B1W.slice());
    const lg = $('b1Legend');
    if (!lg.childElementCount) {
      lg.appendChild(el('span', 'b1-lg-src', T('현장 안내판(2023.12) 기준 도면 · 매장 이름은 공식 홈페이지 기준({d})', { d: dotDate(GM.at) })));
    }
  }
  // 화면 1px = 도면 몇 단위인지 → 글자·번호를 화면 크기 그대로 유지하려고 매번 다시 단다
  function b1Scale() { const w = B1.svg.getBoundingClientRect().width || 340; return w / B1.vb[2]; }
  function b1Set(vb, anim) {
    const svg = B1.svg; if (!svg) return;
    const w = svg.getBoundingClientRect().width || 340, h = svg.getBoundingClientRect().height || w * (B1W[3] / B1W[2]);
    // 비율은 상자에 맞추고, 너무 작게(전체보다 크게)·너무 크게 확대하지 않는다
    let vw = Math.min(B1W[2], Math.max(90, vb[2])), vh = vw * (h / w);
    let x = vb[0] + (vb[2] - vw) / 2, y = vb[1] + (vb[3] - vh) / 2;
    x = Math.min(Math.max(x, B1W[0] - 40), B1W[0] + B1W[2] - vw + 40);
    y = Math.min(Math.max(y, B1W[1] - 40), B1W[1] + B1W[3] - vh + 40);
    if (vw >= B1W[2] - 1) { x = B1W[0]; y = B1W[1]; vh = B1W[3]; vw = B1W[2]; }
    const to = [x, y, vw, vh], from = B1.vb;
    const put = (v) => { B1.vb = v; svg.setAttribute('viewBox', v.map((n) => n.toFixed(1)).join(' ')); };
    const done = () => { put(to); B1.full = vw >= B1W[2] - 1; B1.svg.classList.toggle('zoomed', !B1.full); b1Labels(); };
    if (!anim || !from || REDUCE()) return done();
    const t0 = performance.now();
    cancelAnimationFrame(B1.raf); clearTimeout(B1.fin);
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 260), e = 1 - Math.pow(1 - k, 3);
      put(from.map((a, i) => a + (to[i] - a) * e));
      if (k < 1) B1.raf = requestAnimationFrame(step); else { clearTimeout(B1.fin); done(); }
    };
    B1.raf = requestAnimationFrame(step);
    // 합성이 멈춘 탭에서는 rAF가 안 돌 수 있다 — 시간이 지나면 끝 상태로 맞춘다
    clearTimeout(B1.fin); B1.fin = setTimeout(() => { cancelAnimationFrame(B1.raf); done(); }, 340);
  }
  function b1Zoom(f, cx, cy) {
    const v = B1.vb, nx = cx == null ? v[0] + v[2] / 2 : cx, ny = cy == null ? v[1] + v[3] / 2 : cy;
    const w = v[2] / f, h = v[3] / f;
    b1Set([nx - (nx - v[0]) / f, ny - (ny - v[1]) / f, w, h], cx == null);
  }
  // 글자층: 칸 이름(들어가면)·번호·구역·출입구·화장실. 화면 글자 크기를 고정한다
  // 글자 폭(em): 한글 1, 영문·숫자 0.62. 단어(공백·가운뎃점) 단위로 줄을 채우고, 한 단어가 넘치면 그때만 자른다
  const emW = (t) => [...t].reduce((a, c) => a + (/[가-힣\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(c) ? 1 : 0.62), 0);   // 한·중·일 글자는 1em
  function b1Wrap(t, maxEm, maxLines) {
    const toks = t.split(/(?<=[·\s])/), lines = []; let cur = '';
    for (let tok of toks) {
      if (emW(cur + tok.trimEnd()) <= maxEm) { cur += tok; continue; }
      if (cur) { lines.push(cur.trim()); cur = ''; }
      while (emW(tok.trimEnd()) > maxEm) { let k = 1; while (k < tok.length && emW(tok.slice(0, k + 1)) <= maxEm) k++; lines.push(tok.slice(0, k)); tok = tok.slice(k); }
      cur = tok;
    }
    if (cur.trim()) lines.push(cur.trim());
    return lines.length <= maxLines ? lines : null;
  }
  function b1Labels() {
    const s = b1Scale(), u = (px) => px / s, lay = B1.lay; if (!lay) return;
    const kids = [], badges = [];
    for (const z of GB.zones) {
      const [x, y] = B1R(z.x, z.y), t = sv('text', { x, y, class: 'b1-zone', 'font-size': u(13), 'text-anchor': z.a || 'start' });
      N(z.n).split('\n').forEach((ln, j) => t.appendChild(sv('tspan', { x, dy: j ? u(15) : 0 }, ln))); kids.push(t);
    }
    for (const [bx, by] of GB.wc) {
      const [x, y] = B1R(bx, by), g = sv('g', { class: 'b1-wc' });
      g.append(sv('rect', { x: x - u(9), y: y - u(9), width: u(18), height: u(18), rx: u(3) }), sv('text', { x, y: y + u(3.6), 'font-size': u(9.5) }, 'WC'));
      kids.push(g);
    }
    for (const e of GB.exits) {
      const [x, y] = B1R(e.x, e.y), [dx, dy] = B1V(e.d[0], e.d[1]), L = u(20);
      const x2 = x + dx * L, y2 = y + dy * L, hw = u(5), hl = u(7);
      const g = sv('g', { class: 'b1-exit' });
      g.append(sv('line', { x1: x, y1: y, x2, y2 }),
        sv('polyline', { points: `${x2 - dy * hw - dx * hl},${y2 + dx * hw - dy * hl} ${x2},${y2} ${x2 + dy * hw - dx * hl},${y2 - dx * hw - dy * hl}` }));
      // 옆으로 난 출구는 화살표 바깥쪽에 오른쪽/왼쪽 맞춤(두 줄까지), 위아래로 난 출구는 화살표 옆에
      const fs = u(11.5), side = Math.abs(dx) > 0.3, en = N(e.n), ls = b1Wrap(en, Math.abs(dy) > 0.3 && side ? 8 : side ? 5.5 : 4.5, 4) || [en];
      const tx = side ? x2 + dx * u(5) : x2 + u(7), anchor = side ? (dx < 0 ? 'end' : 'start') : 'start';
      const ty0 = side ? y2 - (ls.length - 1) * u(7) + u(4) : y2 - u(2);
      const t = sv('text', { x: tx, y: ty0, 'font-size': fs, 'text-anchor': anchor });
      ls.forEach((ln, j) => t.appendChild(sv('tspan', { x: tx, dy: j ? u(14) : 0 }, ln)));
      kids.push(g); g.appendChild(t);
    }
    for (const g of B1.groups) {
      const on = g.ps.some(fits);
      B1.svg.querySelectorAll(`.b1-room[data-key="${CSS.escape(g.key)}"]`).forEach((n) => n.classList.toggle('dim', !on));
      g.rooms.forEach((r, i) => {
        const wpx = (r.box.x1 - r.box.x0) * s, hpx = (r.box.y1 - r.box.y0) * s;
        const name = g.short, maxEm = (wpx - 8) / 12.5;
        const lines = (name && maxEm >= 1.8 && b1Wrap(name, maxEm, 3)) || [];
        const fitsName = lines.length && lines.length * 14.5 + 18 <= hpx;
        const a = sv('g', { class: `b1-lab${on ? '' : ' dim'}`, 'data-key': g.key });
        if (fitsName) {
          const top = r.cy - u((lines.length * 14.5 + 16) / 2);
          a.appendChild(sv('text', { x: r.cx, y: top + u(12), class: 'b1-lab-no', 'font-size': u(11) }, String(g.no)));
          lines.forEach((ln, j) => a.appendChild(sv('text', { x: r.cx, y: top + u(12 + 15 + j * 14.5), class: 'b1-lab-t', 'font-size': u(12.5) }, ln)));
        } else {
          badges.push({ a, g, x: r.cx, y: r.cy });
        }
        if (B1.hit === g.key) a.classList.add('hit');
        kids.push(a);
      });
    }
    // 작은 칸의 번호끼리 겹치면 살짝 밀어 둔다(칸 크기보다 번호가 클 때만 생긴다)
    const min = u(23);
    for (let it = 0; it < 24; it++) for (const p of badges) for (const q of badges) {
      if (p === q) continue;
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 0.01;
      if (d < min) { const m = (min - d) / 2; p.x -= (dx / d) * m; p.y -= (dy / d) * m; q.x += (dx / d) * m; q.y += (dy / d) * m; }
    }
    for (const b of badges) for (const [wx0, wy0] of GB.wc) {                  // 화장실 표시는 그 자리에 두고 번호만 비킨다
      const [wx, wy] = B1R(wx0, wy0), dx = b.x - wx, dy = b.y - wy, d = Math.hypot(dx, dy) || 0.01, mn = u(21);
      if (d < mn) { b.x += (dx / d) * (mn - d); b.y += (dy / d) * (mn - d); }
    }
    for (const b of badges) b.a.append(sv('circle', { cx: b.x, cy: b.y, r: u(10.5), class: `k-${b.g.k}` }), sv('text', { x: b.x, y: b.y + u(4), class: 'b1-lab-n', 'font-size': u(11) }, String(b.g.no)));
    lay.replaceChildren(...kids);
  }
  // 끌어서 이동 · 두 손가락 확대 · 트랙패드(ctrl+휠) 확대 · 두 번 눌러 확대. 전체 보기일 땐 한 손가락은 페이지 스크롤에 양보한다
  function b1Bind(svg) {
    const pts = new Map(); let last = null, pinch = null;
    const toUnits = (cx, cy) => { const r = svg.getBoundingClientRect(), s = r.width / B1.vb[2]; return [B1.vb[0] + (cx - r.left) / s, B1.vb[1] + (cy - r.top) / s]; };
    svg.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, [e.clientX, e.clientY]); B1.moved = false;
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), vb: B1.vb.slice() }; }
      else last = [e.clientX, e.clientY];
    });
    svg.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const [mx, my] = toUnits((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), f = d / pinch.d;
        if (Math.abs(f - 1) > 0.02) { if (!B1.moved) pts.forEach((_, id) => { try { svg.setPointerCapture(id); } catch {} }); B1.moved = true; const v = pinch.vb; b1Set([mx - (mx - v[0]) / f, my - (my - v[1]) / f, v[2] / f, v[3] / f]); pinch = { d, vb: B1.vb.slice() }; }
      } else if (last && !B1.full) {
        const s = b1Scale(), dx = e.clientX - last[0], dy = e.clientY - last[1];
        if (!B1.moved && Math.abs(dx) + Math.abs(dy) > 4) { B1.moved = true; try { svg.setPointerCapture(e.pointerId); } catch {} }
        if (B1.moved) { b1Set([B1.vb[0] - dx / s, B1.vb[1] - dy / s, B1.vb[2], B1.vb[3]]); last = [e.clientX, e.clientY]; }
      }
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) last = null; setTimeout(() => { if (!pts.size) B1.moved = false; }, 0); };
    svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    svg.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); const [x, y] = toUnits(e.clientX, e.clientY); b1Zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, x, y); }, { passive: false });
    svg.addEventListener('dblclick', (e) => { const [x, y] = toUnits(e.clientX, e.clientY); b1Zoom(2, x, y); });
  }
  function b1Open(g) { if (g.ps.length === 1) pinSheet(g.ps[0]); else groupSheet(g.ps, g.t); }
  function b1Focus(names) {
    setTimeout(() => {
      if (!B1.groups) return;
      const hit = (n) => names.some((m) => m && (n === m || n.startsWith(m) || m.startsWith(n.replace(/\s*\(.*\)$/, ''))));
      const g = B1.groups.find((x) => x.ps.some((p) => hit(p.n)));
      if (!g) return;
      B1.hit = g.key;
      const bx = g.rooms.map((r) => r.box), x0 = Math.min(...bx.map((b) => b.x0)), x1 = Math.max(...bx.map((b) => b.x1));
      const y0 = Math.min(...bx.map((b) => b.y0)), y1 = Math.max(...bx.map((b) => b.y1)), w = Math.max(230, (x1 - x0) * 2.2);
      $('b1Plan').querySelector('.b1-view').scrollIntoView({ block: 'center', behavior: REDUCE() ? 'auto' : 'smooth' });
      b1Set([(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - w / 2, w, w], true);
      clearTimeout(B1.hitT); B1.hitT = setTimeout(() => { B1.hit = null; b1Labels(); }, 3500);
    }, 160);
  }
  function mapOffList() {
    const off = GM.pins.filter((p) => !p.lat), box = $('mapOff');
    $('mapOffBox').hidden = !off.length;
    for (const p of off) {
      const a = el('a', 'lrow'); a.href = 'https://map.naver.com/?query=' + encodeURIComponent('비발디파크 ' + p.n.replace(/\s*\(.*\)$/, ''));
      a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.append(el('span', 'lrow-t', N(p.n)), el('span', 'lrow-a', T('{d} · 네이버 지도에서 찾기', { d: N(p.d) })), icon('i-out', 'ic sm lrow-c'));
      box.appendChild(a);
    }
  }

  /* ───────── 분실물 찾기 ─────────
     /api/lost(서버 함수)가 소노 공식 분실물 센터 목록 중 비발디파크 쪽만 골라 개인정보 칸을 빼고 준다(20분마다 새로 받음).
     앱은 받아서 정돈·검색만 한다 — 물건 이름으로 종류를 다시 나누고(공식 분류는 절반 이상이 '물건/기타'),
     제각각인 보관 장소 표기를 '찾으러 갈 곳'으로 묶고, 오션월드 날짜별 묶음 등록은 묶음 카드로 보여 준다.
     물건을 누르면 공식 상세 페이지(보관 장소 연락처)로 보낸다 — 연락처는 앱에 옮기지 않는다. */
  const LOST = { data: null, at: 0, q: '', place: 'all', kind: 'all', pick: 'all', shown: 30, loading: null };
  const LOST_KIND = [
    ['water', _T('물놀이'), /구명조끼|튜브|수경|물안경|아쿠아|수영|래쉬|래시|비치|방수/],
    ['kid', _T('아이 용품'), /아기|애기|아동|유아|어린이|키즈|장난감|인형|젖병|유모차|애착/],
    ['tech', _T('전자기기'), /이어폰|에어팟|버즈|휴대폰|핸드폰|스마트폰|충전|배터리|카메라|워치|태블릿|아이패드|전자|무선/],
    ['bag', _T('가방·지갑·카드'), /가방|파우치|백팩|배낭|지갑|카드|쇼핑백|보따리|박스|짐/],
    ['acc', _T('안경·시계·열쇠'), /안경|선글라스|시계|반지|목걸이|귀걸이|팔찌|키링|열쇠|차키|액세서리|악세사리/],
    ['wash', _T('세면·화장품'), /샴푸|린스|컨디셔너|바디|클렌징|칫솔|치약|화장품|로션|세럼|오일|목욕|세면|빗|폼/],
    ['golf', _T('골프 용품'), /골프|클럽\s?커버|퍼터|드라이버/],
    ['wear', _T('옷·모자·우산'), /모자|옷|상의|하의|바지|외투|점퍼|자켓|재킷|바람막이|후드|가디건|셔츠|신발|슬리퍼|양말|속옷|우산|담요|목도리|장갑|패딩|조끼|의류/],
  ];
  const LOST_PICK = [
    [/오션월드/, _T('오션월드 인포메이션'), _T('오션월드에서 주운 물건은 영업시간 안에 현장에서 바로 받을 수 있어요.')],
    [/매표소/, _T('메인센터 A매표소'), ''],
    [/고객지원실/, _T('소노벨 Tower B 1층 고객지원실'), ''],
    [/웰컴센터/, _T('소노펠리체 빌리지 웰컴센터'), ''],
    [/분실물\s?센터/, _T('소노펠리체 분실물센터'), ''],
  ];
  // 외국어 → 한국어 물건 이름 (영어는 낱말, 일본어·중국어는 글자 조각으로 찾는다)
  const LOST_FOREIGN = [
    [/wallet|purse|財布|さいふ|钱包|皮夹/i, '지갑'], [/card|カード|卡/i, '카드'], [/phone|mobile|iphone|galaxy|携帯|スマホ|手机/i, '휴대폰'],
    [/earphone|earbud|airpods|headphone|イヤホン|耳机/i, '이어폰'], [/charger|充電|充电/i, '충전'], [/camera|カメラ|相机/i, '카메라'],
    [/watch|時計|手表/i, '시계'], [/ring\b|指輪|戒指/i, '반지'], [/necklace|ネックレス|项链/i, '목걸이'], [/bracelet|ブレスレット|手链|手镯/i, '팔찌'],
    [/earring|ピアス|イヤリング|耳环/i, '귀걸이'], [/key|鍵|カギ|钥匙/i, '키'], [/glasses|sunglasses|眼鏡|めがね|メガネ|サングラス|眼镜|墨镜/i, '안경'],
    [/goggle|ゴーグル|泳镜/i, '수경'], [/bag|backpack|pouch|バッグ|鞄|かばん|リュック|ポーチ|包/i, '가방'], [/hat|cap\b|帽子|キャップ/i, '모자'],
    [/umbrella|傘|かさ|雨伞|伞/i, '우산'], [/jacket|coat|padding|ジャケット|コート|上着|外套|夹克/i, '외투'], [/shoe|sneaker|slipper|靴|くつ|鞋/i, '신발'],
    [/cloth|shirt|pants|sweater|服|シャツ|ズボン|衣服|裤/i, '옷'], [/scarf|マフラー|围巾/i, '목도리'], [/glove|手袋|手套/i, '장갑'],
    [/toy|おもちゃ|玩具/i, '장난감'], [/doll|人形|娃娃/i, '인형'], [/baby|kid|child|赤ちゃん|子ども|子供|宝宝|孩子|儿童/i, '아기 아동 유아'],
    [/life ?jacket|life ?vest|ライフジャケット|救生衣/i, '구명조끼'], [/tube|float|浮き輪|泳圈/i, '튜브'], [/swim|水着|泳衣/i, '수영'],
    [/cosmetic|makeup|化粧|化妆/i, '화장품'], [/toothbrush|歯ブラシ|牙刷/i, '칫솔'], [/golf|ゴルフ|高尔夫/i, '골프'], [/tumbler|bottle|水筒|タンブラー|水杯|保温杯/i, '텀블러'],
    [/book|本\b|书/i, '책'], [/blanket|毛布|毯子/i, '담요'], [/passport|パスポート|护照/i, '여권'], [/id card|身分証|身份证/i, '신분증'],
  ];
  const foreignWords = (q) => [...new Set(LOST_FOREIGN.filter(([re]) => re.test(q)).flatMap(([, w]) => w.split(' ')))];
  const LOST_SYN = { 핸드폰: '휴대폰', 폰: '휴대폰', 스마트폰: '휴대폰', 아이폰: '휴대폰', 갤럭시: '휴대폰', 에어팟: '이어폰', 버즈: '이어폰', 선글라스: '안경', 아기: '아기 아동 유아', 아이: '아기 아동 유아', 애기: '아기 아동 유아', 키: '키 열쇠', 차키: '차키 키', 카드: '카드', 수경: '수경 물안경', 물안경: '물안경 수경' };
  // 받은 목록을 한 번 정돈해 둔다: 이름 앞 날짜 떼기 · 묶음 풀기 · 종류 · 찾으러 갈 곳
  function lostPrep(it) {
    if (it._k) return it;
    const bundle = /\[([^\]]+)\]/.exec(it.name);
    it._title = it.name.replace(/^\s*\d{1,2}\/\d{1,2}\s*/, '').replace(/\s*\[[^\]]*\]\s*/, '').trim();
    it._parts = bundle ? bundle[1].split(/\s*,\s*/).map((s) => s.replace(/\s*(등등|등)?\s*\.{0,3}\s*$/, '').trim()).filter(Boolean) : null;
    if (it._parts) it._title = T('{x} 습득물 묶음', { x: N(it._title || it.where) });
    // 설명칸에 물건 설명 대신 공지("영업시간 내 방문수령…")가 들어 있는 경우가 많다 — 설명으로 쓰지 않는다
    const boiler = /방문\s?수령|접수해\s?주시기|귀가\s?후|문의\s?가능\s?시간/.test(it.desc || '');
    it._desc = boiler ? '' : (it.desc || '');
    const own = `${it.name} ${it._parts ? it._parts.join(' ') : ''} ${it._desc}`;
    // 종류: 물건 이름·설명으로 먼저, 안 맞으면 공식 분류 번호로 (분류 이름 '옷/모자/안경/우산'을 글자로 맞추면 안경으로 잘못 간다)
    const BY_CODE = { '11': 'wear', '10': 'acc', '01': 'bag', '03': 'bag', '04': 'bag', '05': 'bag', '07': 'tech', '09': 'tech' };
    const hitK = LOST_KIND.find(([, , re]) => re.test(own));
    it._k = hitK ? hitK[0] : (BY_CODE[it.cat] || 'etc');
    it._own = own.toLowerCase();
    const p = LOST_PICK.find(([re]) => re.test(it.keep || ''));
    it._pick = p ? p[1] : /상황실/.test(it.keep || '') ? `${it.place} (프런트에 문의)` : (it.keep || '프런트에 문의');
    it._note = /방문\s?수령/.test(it.desc || '') ? T('영업시간 안에 현장에서 바로 받을 수 있어요.') : '';
    it._hay = `${own} ${it.type} ${it.where} ${it.place} ${it._pick}`.toLowerCase();
    return it;
  }
  // 찾으러 갈 곳 이름 — 묶은 이름은 번역, "OO (프런트에 문의)"는 틀만 번역, 원본 표기는 그대로
  function pickLabel(p) {
    const m = /^(.+) \(프런트에 문의\)$/.exec(p);
    if (m) return T('{place} (프런트에 문의)', { place: N(m[1]) });
    return p === '프런트에 문의' ? T(p) : T(p);
  }
  function lostInit() {
    $('lostOpen').addEventListener('click', () => { closeSheet(true); show('lost', true); });
    let t = 0;
    $('lostQ').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { LOST.q = $('lostQ').value.trim(); LOST.shown = 30; lostRender(); }, 160); });
    $('lostForm').addEventListener('submit', (e) => { e.preventDefault(); LOST.q = $('lostQ').value.trim(); lostRender(); $('lostQ').blur(); });
    $('lostMore').addEventListener('click', () => { LOST.shown += 30; lostRender(); });
    $('lostPickOn').addEventListener('click', () => { LOST.pick = 'all'; lostRender(); });
  }
  async function lostLoad(force) {
    if (LOST.data && !force && Date.now() - LOST.at < 10 * 60 * 1000) return lostRender();
    if (LOST.loading) return LOST.loading;
    $('lostStat').textContent = T('불러오는 중…');
    LOST.loading = (async () => {
      try {
        const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15000);
        const r = await fetch('api/lost', { signal: ctl.signal, headers: { accept: 'application/json' } });
        clearTimeout(tm);
        const j = await r.json();
        if (!r.ok || !j || !Array.isArray(j.items)) throw new Error('bad');
        j.items.forEach(lostPrep);
        LOST.data = j; LOST.at = Date.now();
      } catch {
        if (!LOST.data) { $('lostStat').textContent = T('목록을 불러오지 못했어요. 아래 공식 분실물 센터에서 확인해 주세요.'); $('lostList').replaceChildren(); return; }
      } finally { LOST.loading = null; }
      lostRender();
    })();
    return LOST.loading;
  }
  function lostMatch(it, q) {
    if (!q) return true;
    const hay = lostPrep(it)._hay;
    if (!/[가-힣]/.test(q)) { const fw = foreignWords(q); if (fw.length) return fw.some((w) => it._own.includes(w)); }
    return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => [w, ...(LOST_SYN[w] ? LOST_SYN[w].split(' ') : [])].some((a) => hay.includes(a)));
  }
  const kstDay = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
  function lostDayLabel(date) {
    const today = kstDay(Date.now()), diff = Math.round((Date.parse(today) - Date.parse(date)) / 86400e3);
    const md = new Intl.DateTimeFormat(I.locale, { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'));
    return diff === 0 ? T('오늘 · {md}', { md }) : diff === 1 ? T('어제 · {md}', { md }) : diff === 2 ? T('그제 · {md}', { md }) : md;
  }
  // 필터 칩 한 줄 — 개수를 붙여 보여 주고, 0건인 것은 뺀다
  function lostChips(box, key, opts) {
    const frag = document.createDocumentFragment();
    for (const [k, name, n] of opts) {
      if (k !== 'all' && !n) continue;
      const on = LOST[key] === k;
      const b = el('button', 'chip lost-chip' + (on ? ' on' : '')); b.type = 'button'; b.setAttribute('aria-pressed', String(on));
      b.append(el('span', null, name), el('span', 'lost-cnt', String(n)));
      b.addEventListener('click', () => { LOST[key] = on && k !== 'all' ? 'all' : k; LOST.shown = 30; lostRender(); });
      frag.appendChild(b);
    }
    box.replaceChildren(frag);
  }
  function lostCard(it) {
    const li = el('li', 'lost-it' + (it._parts ? ' bundle' : ''));
    const a = el('a', 'lost-a'); a.href = `https://www.sonohotelsresorts.com/footer/customerCenter/lostCenter/detail/${encodeURIComponent(it.id)}`;
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    const kind = LOST_KIND.find(([k]) => k === it._k);
    a.appendChild(el('span', `lost-kind k-${it._k}`, T(kind ? kind[1] : '기타')));
    a.appendChild(el('b', 'lost-n', it._title || it.name));
    if (it._parts) { const c = el('span', 'lost-parts'); it._parts.forEach((p) => c.appendChild(el('span', 'lost-part', p))); a.appendChild(c); }
    else if (it._desc && it._desc !== it._title) a.appendChild(el('span', 'lost-d', it._desc));
    a.appendChild(el('span', 'lost-w', T('주운 곳 · {w}', { w: it.where || T('기재 없음') })));
    a.appendChild(el('span', 'lost-k', T('찾으러 갈 곳 · {p}', { p: pickLabel(it._pick) })));
    if (it._note) a.appendChild(el('span', 'lost-note', it._note));
    if (it.no) a.appendChild(el('span', 'lost-no', T('관리번호 {no}', { no: it.no })));
    a.appendChild(icon('i-out', 'ic sm lost-c'));
    li.appendChild(a);
    return li;
  }
  function lostRender() {
    const d = LOST.data; if (!d) return;
    const items = d.items.map(lostPrep);
    const byQ = items.filter((it) => lostMatch(it, LOST.q));
    const okPlace = (it) => LOST.place === 'all' || it.place === LOST.place;
    const okKind = (it) => LOST.kind === 'all' || it._k === LOST.kind;
    const okPick = (it) => LOST.pick === 'all' || it._pick === LOST.pick;
    const list = byQ.filter((it) => okPlace(it) && okKind(it) && okPick(it));
    // 칩 개수는 '다른 조건은 그대로 두고 이 칩만 바꿨을 때' 몇 건인지
    const cnt = (f) => byQ.filter(f).length;
    lostChips($('lostType'), 'kind', [['all', T('전체 종류'), cnt((it) => okPlace(it) && okPick(it))],
      ...LOST_KIND.map(([k, name]) => [k, T(name), cnt((it) => it._k === k && okPlace(it) && okPick(it))]), ['etc', T('기타'), cnt((it) => it._k === 'etc' && okPlace(it) && okPick(it))]]);
    const places = [...new Set(items.map((it) => it.place))];
    lostChips($('lostPlace'), 'place', [['all', T('전체 장소'), cnt((it) => okKind(it) && okPick(it))], ...places.map((p) => [p, N(p), cnt((it) => it.place === p && okKind(it) && okPick(it))])]);
    // 요약
    const today = kstDay(Date.now()), fresh = items.filter((it) => it.date === today).length;
    const at = new Date(d.at), hm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    const filtered = list.length !== items.length;
    $('lostStat').replaceChildren(el('b', null, filtered ? T('{n}건', { n: list.length }) : T('보관 중 {n}건', { n: items.length })),
      el('span', null, (filtered ? ' / ' + T('전체 {n}건', { n: items.length }) : '') + ' · ' + [T('최근 {d}일', { d: d.days }), fresh ? T('오늘 새로 {n}건', { n: fresh }) : '', T('{t} 기준', { t: hm }), d.stale || d.partial ? T('일부만 받아왔어요') : ''].filter(Boolean).join(' · ')));
    // 찾으러 갈 곳 — 묶은 이름별 개수, 누르면 그곳 물건만
    const picks = new Map(); items.forEach((it) => picks.set(it._pick, (picks.get(it._pick) || 0) + 1));
    const pb = $('lostPick'), pf = document.createDocumentFragment();
    [...picks.entries()].sort((a, b) => b[1] - a[1]).forEach(([name, n]) => {
      const on = LOST.pick === name, hint = (LOST_PICK.find(([, nm]) => nm === name) || [])[2];
      const b = el('button', 'lrow lost-pick' + (on ? ' on' : '')); b.type = 'button'; b.setAttribute('aria-pressed', String(on));
      b.append(el('span', 'lrow-t', pickLabel(name)), el('span', 'lrow-a', T('{n}건 보관', { n }) + (hint ? ' · ' + T(hint) : '')), el('span', 'lost-pick-b', on ? T('해제') : T('이곳 물건')));
      b.addEventListener('click', () => { LOST.pick = on ? 'all' : name; LOST.shown = 30; lostRender(); $('lostv').querySelector('.lost-q').scrollIntoView({ behavior: REDUCE() ? 'auto' : 'smooth' }); });
      pf.appendChild(b);
    });
    pb.replaceChildren(pf);
    $('lostPickOn').hidden = LOST.pick === 'all';
    $('lostPickOn').textContent = LOST.pick === 'all' ? '' : T('‘{p}’ 물건만 보는 중 · 누르면 해제', { p: pickLabel(LOST.pick) });
    $('lostSrc').textContent = T('출처: 소노호텔앤리조트 분실물 센터 · 20분마다 갱신 · 개인정보 제외') + (I.lang !== 'ko' ? ' · ' + T('물건 이름은 공식 목록 그대로(한국어) 보여 드려요.') : '');
    const box = $('lostList'), frag = document.createDocumentFragment();
    let lastDate = '';
    for (const it of list.slice(0, LOST.shown)) {
      if (it.date !== lastDate) { lastDate = it.date; frag.appendChild(el('li', 'lost-day', lostDayLabel(it.date))); }
      frag.appendChild(lostCard(it));
    }
    if (!list.length) frag.appendChild(el('li', 'lost-none', LOST.q ? T('‘{q}’에 맞는 물건이 없어요. 다른 말로 찾아보거나 아래 공식 분실물 센터에 문의해 주세요.', { q: LOST.q }) : T('조건에 맞는 물건이 없어요. 위의 거르기를 풀어 보세요.')));
    box.replaceChildren(frag);
    $('lostMore').hidden = list.length <= LOST.shown;
    $('lostMore').textContent = T('더 보기 ({n}건 더)', { n: list.length - Math.min(list.length, LOST.shown) });
  }

  /* ───────── 시트 (목차·문의처) ───────── */
  let lastFocus = null;
  // open: 열려 있음(닫히는 애니메이션 중엔 false) · stack: 시트 안에서 쌓인 앞 화면 · hist: 시트를 열며 쌓은 기록이 맨 위에 있음
  // closing: 손으로 닫는 중 · dead: 코드로 닫혀 시트 기록만 맨 위에 남음(다음 기록이 그 자리를 쓰고, '뒤로'는 건너뛴다)
  const SHEET = { open: false, stack: [], hist: false, closing: false, dead: false };
  function sheetFill(kicker, title, nodes, y) {
    $('sheetKick').textContent = kicker; $('sheetTitle').textContent = title;
    const b = $('sheetBody'); b.replaceChildren(...nodes); b.scrollTop = y || 0;
    $('sheetBack').hidden = !SHEET.stack.length;
  }
  function openSheet(kicker, title, body) {
    if (SHEET.open) { sheetFill(kicker, title, [body]); return; }          // 열린 시트 안에서 바꾸기(peek가 앞 화면을 쌓아 둔다)
    lastFocus = document.activeElement; SHEET.stack.length = 0;
    sheetFill(kicker, title, [body]);
    SHEET.open = true;
    // 폰의 '뒤로'가 앱을 빠져나가지 않고 시트를 닫게 — 기록을 하나 쌓는다
    if (!SHEET.hist) { history[SHEET.dead ? 'replaceState' : 'pushState']({ v: state.view, sheet: 1 }, ''); SHEET.hist = true; SHEET.dead = false; }
    $('scrim').hidden = false; $('sheet').hidden = false;
    setTimeout(() => { $('scrim').classList.add('in'); $('sheet').classList.add('in'); $('sheetX').focus(); }, 20);
    document.body.classList.add('locked');
  }
  // 시트 안에서 한 칸 뒤로 — 더 없으면 false
  function sheetBack() {
    const p = SHEET.stack.pop(); if (!p) return false;
    sheetFill(p.k, p.t, p.nodes, p.y);
    return true;
  }
  // 다른 화면으로 넘어가며 닫을 때도 쓴다(그땐 시트 기록이 뒤에 남는다 — popstate가 건너뛴다)
  function closeSheet(instant) {
    const s = $('sheet'); if (!SHEET.open) return;
    SHEET.dead = SHEET.hist && !!(history.state && history.state.sheet);
    SHEET.open = false; SHEET.hist = false; SHEET.stack.length = 0;
    s.classList.remove('in'); $('scrim').classList.remove('in');
    document.body.classList.remove('locked');
    const done = () => { if (SHEET.open) return; s.hidden = true; $('scrim').hidden = true; };
    if (instant) done(); else setTimeout(done, 220);
    if (lastFocus && !instant) lastFocus.focus();
  }
  // 손으로 닫기(닫기 단추·바깥·끌어내리기·Esc) — 열며 쌓은 기록을 되돌리면 popstate가 닫는다
  function sheetDismiss() {
    if (!SHEET.open) return;
    if (SHEET.hist && history.state && history.state.sheet) { SHEET.closing = true; history.back(); }
    else closeSheet();
  }
  /* 시트는 손잡이·머리를 아래로 끌어 닫는다 (HIG sheets › 스와이프로 닫기). 닫기 버튼도 그대로 둔다 */
  function bindSheetDrag() {
    const sh = $('sheet');
    let y0 = null, dy = 0;
    const start = (ev) => {
      if (window.innerWidth >= 720) return;          // 데스크톱은 가운데 모달 — 끌기 없음
      y0 = ev.clientY; dy = 0; sh.classList.add('drag');
      ev.target.setPointerCapture && ev.target.setPointerCapture(ev.pointerId);
    };
    const move = (ev) => { if (y0 == null) return; dy = Math.max(0, ev.clientY - y0); sh.style.transform = `translateY(${dy}px)`; };
    const end = () => {
      if (y0 == null) return;
      y0 = null; sh.classList.remove('drag'); sh.style.transform = '';
      if (dy > 90) sheetDismiss();
    };
    for (const h of [sh.querySelector('.sheet-grip'), sh.querySelector('.sheet-h')]) {
      h.addEventListener('pointerdown', (ev) => { if (ev.target.closest('.sheet-x, .sheet-back')) return; start(ev); });
      h.addEventListener('pointermove', move);
      h.addEventListener('pointerup', end);
      h.addEventListener('pointercancel', end);
    }
    sh.querySelector('.sheet-grip').addEventListener('click', () => { if (dy < 4) sheetDismiss(); });
  }

  /* 분야 목차 — 긴 목록 대신 작은 묶음 + 2열 타일. 묶음 제목에 나온 말(오션월드·스키월드 …)은 타일 제목에서 뺀다.
     묶음에 없는 새 항목은 '그 밖의 안내'로 자동으로 들어간다. req-*(동별 요청 물품)는 '객실로 요청할 수 있는 물품' 안에서 고른다. */
  // 묶음 주제어 — 긴 것부터. 세 외국어 모두 고유명사는 로마자 표기(TRANSLATE.md)라 한 벌로 된다
  const SUBJ = { ow: ['오션월드', 'Ocean World'], ski: ['스키월드', 'Ski World', '스키', 'Ski', 'スキー', '滑雪'], snowy: ['스노위랜드', 'Snowy Land'], belle: ['소노벨', 'Sono Belle'], flex: ['비바 플렉스 몰', 'Viva Flex Mall'] };
  const TOC = {
    stay: [[_T('입실·퇴실'), ['checkin', 'early', 'late', 'early-out', 'checkout-guide', 'front', 'car-register']],
      [_T('추가 요금·예약'), ['extra-person', 'extra-bedding', 'towel', 'cleaning', 'cancel', 'booking-check']],
      [_T('비품·요청'), ['request-items', 'amenity', 'kitchen', 'baby-rental']],
      [_T('객실 이용'), ['aircon', 'microwave', 'wifi', 'rules', 'valuables', 'minor', 'luggage', 'ski-locker', 'membercard', 'mobile-ticket']]],
    rooms: [['', ['complex', 'accessible-rooms']], [_T('소노벨'), ['belle-family', 'belle-suite', 'belle-gold', 'belle-hotel'], 'belle'],
      [_T('그 밖의 숙소'), ['calm-rooms', 'pet-rooms', 'felice-rooms', 'village-rooms', 'oceanworld-village', 'youth']]],
    ocean: [[_T('요금·할인'), ['ow-fee', 'ow-discount'], 'ow'], [_T('운영·이용 수칙'), ['ow-hours', 'ow-attractions', 'ow-bring', 'ow-safety', 'ow-food'], 'ow'],
      [_T('안에서'), ['ow-inside', 'ow-rental', 'ow-shop', 'ow-dining', 'ow-jjim'], 'ow'], [_T('도움이 필요할 때'), ['ow-lost', 'ow-clinic'], 'ow']],
    snow: [[_T('스키월드'), ['ski', 'ski-slopes', 'ski-rental', 'ski-season', 'ski-discount'], 'ski'],
      [_T('스노위랜드'), ['snowy', 'snowy-fee', 'playzone'], 'snowy'], [_T('사계절 놀거리'), ['gondola', 'luge', 'roller', 'parkgolf']]],
    play: [[_T('비바 플렉스 몰 (지하)'), ['flexmall', 'bowling', 'karaoke', 'pcroom', 'arcade', 'shooting', 'billiards', 'kids-rides', 'playcastle', 'laser'], 'flex'],
      [_T('실내 체험·키즈'), ['k1', 'legend', 'xrpark', 'antworld', 'bono', 'musicbank']], [_T('야외·자연'), ['winter-show', 'horse', 'golf', 'garden', 'forest', 'trail']]],
    food: [[_T('한눈에·배달'), ['dining', 'roomservice']], [_T('뷔페'), ['breakfast', 'dinner-buffet']],
      [_T('식당'), ['michaewon', 'sikgaek', 'sigoljangteo', 'rodin', 'bbq']], [_T('비바 플렉스 몰'), ['flex-dining', 'foodcourt'], 'flex'],
      [_T('카페·간편식'), ['cafe', 'mountain-food']], [_T('편의점·매장'), ['goodngoods', 'shops']]],
    go: [[_T('차로 올 때'), ['address', 'parking', 'ev']], [_T('버스로 올 때'), ['shuttle', 'bus-yangdeok', 'bus-hongcheon', 'bus-chuncheon']], [_T('돌아갈 때'), ['go-seoul']], [_T('단지 안에서'), ['shuttle-in']]],
    help: [[_T('아플 때'), ['clinic', 'pharmacy', 'firstaid', 'nursing']], [_T('연락·분실물'), ['center', 'receipt', 'emergency-num', 'lost']],
      [_T('편의 시설'), ['laundry', 'business', 'smoking']]],
  };
  const tocHidden = (e) => /^req-/.test(e.id);
  const tocCount = (catId) => KB.byCat(catId).filter((e) => !tocHidden(e)).length;
  // 타일 제목: 묶음 주제어로 시작하면 떼어 낸다("오션월드 입장 요금" → "입장 요금", "Ocean World Admission" → "Admission")
  const TILE_NAME = { 'ow-dining': _T('식당') };                           // 떼고 나면 어색한 제목만 따로
  function tileTitle(x, subj) {
    if (TILE_NAME[x.id]) return T(TILE_NAME[x.id]);
    let t = x.t;
    const subs = subj ? SUBJ[subj] : [];
    for (const sj of subs) {
      if (!t.startsWith(sj)) continue;
      const rest = t.slice(sj.length);
      const paren = /^[(（][^()（）]+[)）]$/.test(rest);                    // "Snowy Land（冬のそり場）"
      if (!paren && !/^(\s|에서|의|の|で|へ|に|的|['’]s)/.test(rest)) continue; // "스키·보드 대여"처럼 붙어 있으면 떼지 않는다
      // 한국어 조사는 붙여 쓰고(오션월드의), 일·중 조사는 띄운 뒤 온다(Ocean World の割引 · で… · への…) — " 의무실"의 '의'는 조사가 아님
      const cut = rest.replace(/^(?:에서|의|['’]s|\s*(?:での|への|の|で|に|へ|的))?\s*[:—–-]?\s*/, '');
      if (!cut || /^[&·,/+]/.test(cut)) continue;                          // "Ski & board …" — 떼면 뜻이 바뀐다
      t = cut; break;
    }
    // 끝의 "(비바 플렉스 몰)"처럼 묶음 이름과 같은 괄호는 뺀다 · 통째로 괄호만 남으면 벗긴다("(겨울 눈썰매장)")
    for (const sj of subs) {
      const tail = [`(${sj})`, `（${sj}）`, ` at ${sj}`, ` in ${sj}`, ` into ${sj}`, ` inside ${sj}`].find((p) => t.endsWith(p) && t.length > p.length);
      if (tail) t = t.slice(0, -tail.length).trim();                        // 영어는 "… at Ocean World"처럼 뒤에 붙는다
    }
    const wrap = /^[(（](.+)[)）]$/.exec(t); if (wrap) t = wrap[1];
    return /^[a-z]/.test(t) ? t[0].toUpperCase() + t.slice(1) : t;
  }
  // 타일 아래 한 줄: 운영시간 또는 오늘 적용 시즌만 — 나머지는 비운다(표 첫 줄·설명 미리보기는 오히려 헷갈린다)
  function tileHint(x) {
    if (KB.ended(x)) return T('운영 기간 끝남');
    if (x.hours) return x.hours.split(' · ')[0];
    if (x.season) { const d = KB.today(); const s = x.season.find((z) => d >= z.from && d <= z.to); if (s) return s.label; }
    return '';
  }
  function tocView(catId) {
    const all = KB.byCat(catId).filter((e) => !tocHidden(e)), used = new Set(), box = el('div', 'toc-v');
    const groups = (TOC[catId] || []).map(([name, ids, subj]) => [name, ids.map((id) => all.find((e) => e.id === id)).filter(Boolean), subj]);
    groups.forEach(([, es]) => es.forEach((e) => used.add(e.id)));
    const rest = all.filter((e) => !used.has(e.id));
    if (rest.length) groups.push([groups.length ? _T('그 밖의 안내') : '', rest]);
    for (const [name, list, subj] of groups) {
      const es = [...list.filter((e) => !KB.ended(e)), ...list.filter((e) => KB.ended(e))];   // 운영이 끝난 시설은 묶음 안에서 뒤로
      if (!es.length) continue;
      const sec = el('section', 'toc-g');
      if (name) sec.appendChild(el('h3', 'toc-h', T(name)));
      const grid = el('div', 'toc-grid');
      for (const e of es) {
        const x = LE(e), b = el('button', 'toc-tile'); b.type = 'button';
        b.appendChild(el('span', 'toc-t', tileTitle(x, subj)));
        const h = tileHint(x); if (h) b.appendChild(el('span', 'toc-s', h));
        b.addEventListener('click', () => goTo(e.id));
        grid.appendChild(b);
      }
      sec.appendChild(grid); box.appendChild(sec);
    }
    return box;
  }
  function catSheet(c) {
    openSheet(T('안내 목차'), T(c.name), tocView(c.id));
  }
  function callSheet() {
    const e = KB.get('emergency-num');
    const wrap = el('div');
    wrap.append(el('p', 'sheet-note', T('전화를 누르면 바로 연결됩니다.')), calls(LE(e).tel));
    openSheet(T('문의'), T('연락처'), wrap);
  }

  /* ───────── 입력 제안 ───────── */
  function bindSuggest(input, list, form) {
    let t = 0, idx = -1;
    const hide = () => { list.hidden = true; list.replaceChildren(); idx = -1; input.setAttribute('aria-expanded', 'false'); };
    const fill = () => {
      const v = input.value.trim();
      if (v.length < 1) return hide();
      const r = search(v);
      const items = r.hits.filter((h) => !r.specific.length || h.spec).slice(0, 5).map((h) => h.e);
      if (!items.length) return hide();
      list.replaceChildren(...items.map((e, i) => {
        const li = el('li'); li.setAttribute('role', 'option'); li.id = `${list.id}-${i}`;
        li.append(el('span', 'sg-t', LE(e).t), el('span', 'sg-c', T((KB.CAT_OF[e.cat] || {}).name || '')));
        li.addEventListener('mousedown', (ev) => ev.preventDefault());
        li.addEventListener('click', () => { input.value = ''; hide(); input.blur(); goTo(e.id); });
        return li;
      }));
      list.hidden = false; idx = -1; input.setAttribute('aria-expanded', 'true');
    };
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-controls', list.id); input.setAttribute('aria-autocomplete', 'list');
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(fill, 90); });
    input.addEventListener('blur', () => setTimeout(hide, 120));
    input.addEventListener('keydown', (ev) => {
      const li = [...list.children];
      if (list.hidden || !li.length) return;
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        idx = (idx + (ev.key === 'ArrowDown' ? 1 : -1) + li.length) % li.length;
        li.forEach((n, i) => n.classList.toggle('on', i === idx));
        input.setAttribute('aria-activedescendant', li[idx].id);
      } else if (ev.key === 'Enter' && idx >= 0) { ev.preventDefault(); li[idx].click(); }
      else if (ev.key === 'Escape') hide();
    });
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const v = input.value; input.value = ''; hide(); input.blur(); ask(v);
    });
  }

  /* ───────── 내 객실 ─────────
     묵는 동·호수·객실 타입을 고르면 그 객실에 해당하는 kb.js 줄(stay.js가 가리킨다)과 가까운 곳·가는 길을 보여 준다.
     일반 안내는 그대로 두고, 고른 손님에게만 덧붙인다. 새 사실을 여기서 쓰지 않는다 — 값은 kb.js·places.js에서 꺼낸다.
     저장은 이 기기(localStorage)에만, 3주 뒤 저절로 지운다. URL에 넣지 않는다. 자동 안내에는 동·타입·층만 보낸다(호수는 보내지 않는다). */
  const GS = window.GuestStay;
  const STAY_KEY = 'vg.stay', STAY_DAYS = 21;
  let STAY = null;
  function stayLoad() {
    try {
      const x = JSON.parse(localStorage.getItem(STAY_KEY) || 'null');
      if (!x) return null;
      if (!x.at || Date.now() - x.at > STAY_DAYS * 864e5) { localStorage.removeItem(STAY_KEY); return null; }
      return GS.norm(x);
    } catch { return null; }
  }
  function staySave(s) {
    STAY = s ? GS.norm(s) : null;
    try {
      if (STAY) localStorage.setItem(STAY_KEY, JSON.stringify({ b: STAY.b, t: STAY.t, r: STAY.r, at: Date.now() }));
      else localStorage.removeItem(STAY_KEY);
    } catch { /* 저장이 막힌 브라우저(사생활 모드 등) — 이번 방문에만 쓴다 */ }
    stayPaint();
    if (REAL.map) realDraw();
  }
  const bldName = (b) => (b.id === 'owv' ? LE(KB.get('oceanworld-village')).t : N(b.n));
  const stayBld = () => (STAY ? bldName(GS.BLD[STAY.b]) : '');
  const stayRoomNo = () => (STAY && STAY.r ? T('{r}호', { r: STAY.r }) : '');
  // 객실 타입 이름 — 표 한 줄이 그 타입이면 그 줄의 왼쪽 칸(번역본), 항목 전체가 그 타입이면 항목 제목
  function typeName(s) {
    const ty = GS.typeOf(s); if (!ty) return '';
    const o = KB.get(ty[1]); if (!o) return '';
    if (!ty[2]) return LE(o).t;
    const i = GS.rowIdx(o, [ty[2]])[0], x = LE(o);
    return i != null && x.rows && x.rows[i] ? x.rows[i][0] : ty[2];
  }
  const stayLabel = () => (STAY ? [stayBld(), stayRoomNo(), typeName(STAY)].filter(Boolean).join(' · ') : '');
  function stayPt() {
    if (!STAY || !GP) return null;
    const b = GS.BLD[STAY.b], p = b.place && GP.places.find((q) => q.id === b.place);
    return p ? { n: bldName(b), d: T('내 숙소'), lat: p.lat, lng: p.lng, k: 'bld', home: true } : null;
  }
  // 질문이 요청 물품이면 다른 동 목록 대신 내 동 목록으로 (질문에 다른 동 이름이 있으면 그대로)
  function stayAdjust(res, text) {
    if (!res || !STAY || res.kind !== 'answer' || GS.namesOther(text, STAY)) return res;
    const own = GS.reqOf(STAY);
    const also = (res.also || []).filter((x) => !/^req-/.test(x.id));     // 다른 동 요청 물품 카드는 '함께 보면 좋은 안내'에서도 뺀다
    if (own && KB.get(own) && res.e.id !== own && (res.e.id === 'request-items' || /^req-/.test(res.e.id))) return { ...res, e: KB.get(own), also };
    return { ...res, also };
  }
  // 한 항목에서 내 객실 줄의 값(번역본의 같은 번호 줄). 줄이 둘 이상이면 왼쪽 칸도 함께
  function stayVal(id) {
    const o = KB.get(id); if (!o || !STAY || !KB.live(o)) return '';
    const m = GS.mine(o, STAY), x = LE(o), parts = [];
    for (const i of m.rows) { const r = x.rows && x.rows[i]; if (r) parts.push(m.rows.length > 1 ? `${r[0]} ${r[1]}` : r[1]); }
    for (const i of m.list) { const t = x.list && x.list[i]; if (t) parts.push(t); }
    return parts.join(' · ');
  }
  const STAY_TOPICS = [['checkin', _T('입실·퇴실')], ['req', ''], ['kitchen', _T('주방')], ['extra-person', _T('인원 추가')], ['extra-bedding', _T('침구 추가')],
    ['towel', _T('타월')], ['cleaning', _T('객실 정비')], ['amenity', _T('욕실 비품')], ['front', _T('프런트')], ['checkout-guide', _T('퇴실할 때')],
    ['parking', _T('주차')], ['valuables', _T('귀중품')], ['baby-rental', _T('대여 용품')]];
  function stayRows(list, max) {
    const box = el('div', 'sf');
    list.forEach((x, i) => {
      const b = el('button', 'sf-r'); b.type = 'button'; if (i >= max) b.hidden = true;
      const tx = el('span', 'sf-x'); tx.append(el('span', 'sf-k', x.k), el('span', 'sf-v', x.v));
      if (x.m) tx.appendChild(el('span', 'sf-m', x.m));
      b.append(tx, icon('i-chev', 'ic sm sf-c'));
      b.addEventListener('click', x.go);
      box.appendChild(b);
    });
    if (list.length > max) {
      const more = el('button', 'where-more', T('{n}개 더 보기', { n: list.length - max })); more.type = 'button';
      more.addEventListener('click', () => { box.querySelectorAll('.sf-r[hidden]').forEach((r) => { r.hidden = false; }); more.remove(); });
      box.appendChild(more);
    }
    return box;
  }
  function stayFacts() {
    const b = GS.BLD[STAY.b], list = [];
    for (const [id0, label] of STAY_TOPICS) {
      const id = id0 === 'req' ? GS.reqOf(STAY) : id0; if (!id) continue;
      const v = stayVal(id); if (!v) continue;
      list.push({ k: id0 === 'req' ? T('{f}층', { f: STAY.f }) : T(label), v, go: () => goTo(id) });
    }
    return list.length ? stayRows(list, 6) : null;
  }
  // 객실 — 고른 타입의 표 줄(같은 표의 다른 타입 줄은 뺀다). 소노벨 표는 이 동 값만("Tower B 56.2㎡ · Tower C 62.8㎡" → "56.2㎡")
  function stayRoom() {
    const b = GS.BLD[STAY.b], ty = GS.typeOf(STAY), ids = ty ? [ty[1]] : GS.roomIds(b);
    const box = el('div', 'stay-room');
    if (ids.length === 1) {
      const o = KB.get(ids[0]); if (!o) return null;
      const x = LE(o), other = new Set(b.types.filter((y) => y[1] === o.id && y !== ty && y[2] && ty).map((y) => y[2])), rows = [];
      (o.rows || []).forEach((r, i) => {
        if (other.has(r[0]) || r[0] === '위치' || !x.rows || !x.rows[i]) return;
        const v = GS.towerPart(x.rows[i][1], STAY.b); if (v == null) return;
        rows.push([x.rows[i][0], v]);
      });
      box.appendChild(el('p', 'stay-room-t', ty ? typeName(STAY) : x.t));
      if (rows.length) { const m = kv(rows); m.classList.add('meta'); box.appendChild(m); }
      const more = el('button', 'xlink'); more.type = 'button'; more.append(el('span', null, T('객실 안내 자세히')), icon('i-chev', 'ic'));
      more.addEventListener('click', () => goTo(o.id));
      box.appendChild(more);
    } else {                                                             // 타입을 모를 때 — 이 동의 객실 타입 안내 + 고르기
      const l = el('div', 'links'); for (const id of ids) { const o = KB.get(id); if (o) l.appendChild(linkRow(o)); }
      const pick = el('button', 'xlink'); pick.type = 'button'; pick.append(el('span', null, T('객실 타입 고르기')), icon('i-chev', 'ic'));
      pick.addEventListener('click', () => staySheet());
      box.append(l, pick);
    }
    return box;
  }
  /* 가까운 곳 — 숙소 좌표(places.js, OSM 건물 윤곽 중심)에서 직선거리. 걷는 길·시간은 자료가 없어 적지 않는다 */
  const distM = (a, b) => Math.hypot((b.lat - a.lat) * 111320, (b.lng - a.lng) * 111320 * Math.cos(a.lat * Math.PI / 180));
  const fmtM = (m) => (m < 1000 ? T('직선 약 {m}m', { m: Math.max(10, Math.round(m / 10) * 10) }) : T('직선 약 {km}km', { km: (m / 1000).toFixed(1) }));
  function refPts(id) {                                                   // places.js 항목 위치 → 원래 좌표(지하 매장도 그 건물 자리)
    const out = [];
    for (const x of (GP && GP.of[id]) || []) {
      const o = typeof x === 'string' ? { r: x } : x;
      let base = null;
      if (o.r && o.r.includes('@')) { const [n, z] = o.r.split('@'), p = GM && GM.pins.find((q) => q.n === n && q.z === z); if (p && p.lat) base = { n: p.n, d: p.d, lat: p.lat, lng: p.lng, k: p.k, b1: isB1(p) }; }
      else if (o.r) { const p = GP.places.find((q) => q.id === o.r); if (p) base = { ...p }; }
      if (base && base.lat) out.push({ ...base, n: o.n || base.n, d: o.d != null ? o.d : base.d || '' });
    }
    return out;
  }
  function stayNear(home) {
    if (!home || !GP) return [];
    const near = (ps) => ps.map((p) => ({ p, m: distM(home, p) })).sort((a, b) => a.m - b.m)[0] || null;
    const clinic = refPts('clinic').filter((p) => !/오션월드|스노위/.test(`${p.n} ${p.d}`));
    return [[_T('주차장'), near(GP.places.filter((p) => p.k === 'park'))], [_T('버스 타는 곳'), near(GP.places.filter((p) => p.k === 'bus'))],
      [_T('편의점'), near(refPts('goodngoods'))], [_T('약국'), near(refPts('pharmacy'))], [_T('수유실'), near(refPts('nursing'))],
      [_T('의무실'), near(clinic)], [_T('전기차 충전'), near(refPts('ev'))]]
      .filter(([, x]) => x).map(([k, x]) => ({ k: T(k), p: x.p, m: x.m }));
  }
  function naverStay(b) {
    const q = b.id === 'village' ? '소노펠리체 빌리지 웰컴센터' : b.id === 'owv' ? '비발디파크 오션월드 빌리지' : `비발디파크 ${b.n.replace(/\s*\(.*\)$/, '')}`;
    return 'https://map.naver.com/?query=' + encodeURIComponent(q);
  }
  function stayWhere() {
    const b = GS.BLD[STAY.b], home = stayPt(), near = stayNear(home), box = el('div', 'stay-where');
    if (home) {
      box.appendChild(placeBlock([home, ...near.filter((x) => x.p.k === 'park' || x.p.k === 'bus').map((x) => x.p)]));
      box.appendChild(stayRows(near.map((x) => {
        const n = N(x.p.n), nm = n === x.k ? '' : n.startsWith(x.k + ' · ') ? n.slice(x.k.length + 3) : n;   // "주차장 · 주차장" 같은 겹침 없이
        return { k: x.k, v: [nm, N(x.p.d || '')].filter(Boolean).join(' · '), m: fmtM(x.m), go: () => mapFocus([home, x.p]) };
      }), 4));                                                             // 주차장·버스·편의점·약국까지, 나머지는 '더 보기'
    }
    const addr = KB.get('address');
    if (addr) box.appendChild(el('p', 'stay-addr', LE(addr).a));
    const acts = el('div', 'stay-go');
    if (home) {
      const me = el('button', 'xlink'); me.type = 'button'; me.append(icon('i-loc', 'ic'), el('span', null, T('지도에서 내 위치와 함께 보기')));
      me.addEventListener('click', () => {
        mapFocus([home, ...near.filter((x) => x.p.k === 'park').map((x) => x.p)]);
        REAL.fitWith = [home.lat, home.lng];                               // 첫 위치를 받으면 내 위치와 숙소가 한 화면에 들게
        setTimeout(() => { if (REAL.watch == null && REAL.mode === 'real') locToggle(); }, 500);
      });
      acts.appendChild(me);
    }
    const nv = el('a', 'xlink'); nv.href = naverStay(b); nv.target = '_blank'; nv.rel = 'noopener noreferrer';
    nv.append(el('span', null, T('네이버 지도에서 길찾기')), icon('i-out', 'ic'));
    acts.appendChild(nv);
    box.appendChild(acts);
    return box;
  }
  function stayView() {
    const b = GS.BLD[STAY.b], wrap = el('div', 'stay-v');
    const id = el('div', 'stay-id'), t = el('div', 'stay-id-t');
    t.append(el('p', 'stay-id-k', T('내 객실')), el('p', 'stay-id-n', [stayBld(), stayRoomNo()].filter(Boolean).join(' ')));
    const sub = [typeName(STAY), STAY.f ? T('{f}층', { f: STAY.f }) : ''].filter(Boolean).join(' · ');
    if (sub) t.appendChild(el('p', 'stay-id-s', sub));
    const ed = el('button', 'stay-ed', T('바꾸기')); ed.type = 'button'; ed.addEventListener('click', () => staySheet());
    id.append(t, ed); wrap.appendChild(id);

    // 한 번에 다 펼치지 않는다 — 고른 것 하나만 이 자리에 펼친다(다시 누르면 접는다). 줄을 누르면 자세한 안내를 시트로(화면은 그대로)
    const req = GS.reqOf(STAY) && KB.get(GS.reqOf(STAY)) ? GS.reqOf(STAY) : 'request-items', facts = stayFacts();
    const panes = [[T('내 객실 기준 안내'), facts && (() => facts)], [T('요청 물품'), () => stayReq(req)],
      [T('객실 안내'), () => stayRoom()], [T('가까운 곳'), () => stayWhere()]].filter(([, make]) => make);
    const grid = el('div', 'toc-grid stay-tiles'), pane = el('div', 'stay-pane'); pane.id = 'stayPane'; pane.hidden = true;
    for (const [title, make] of panes) {
      const x = el('button', 'toc-tile'); x.type = 'button'; x.setAttribute('aria-expanded', 'false'); x.setAttribute('aria-controls', 'stayPane');
      x.append(el('span', 'toc-t', title), icon('i-chev', 'ic sm stay-tc'));
      x.addEventListener('click', () => {
        const was = x.getAttribute('aria-expanded') === 'true';
        grid.querySelectorAll('.toc-tile').forEach((y) => y.setAttribute('aria-expanded', 'false'));
        pane.replaceChildren(); pane.hidden = true;
        if (was) return;
        const body = make(); if (!body) return;
        x.setAttribute('aria-expanded', 'true');
        pane.appendChild(body); pane.hidden = false;                       // 화면에 붙은 뒤라 작은 지도도 크기를 안다
      });
      grid.appendChild(x);
    }
    wrap.append(grid, pane);
    return wrap;
  }
  // 요청할 수 있는 물품 — 이 동 카드의 줄을 촘촘한 두 칸으로. 내 층에 해당하는 안내를 맨 위에, 나머지 안내는 아래에
  function stayReq(id) {
    const o = KB.get(id); if (!o) return null;
    const x = LE(o), my = GS.mine(o, STAY), box = el('div', 'stay-req');
    const notes = (x.list || []).map((t, i) => [t, my.list.includes(i)]);
    const ul = (items) => {
      const u = el('ul', 'notes');
      for (const [t, m] of items) { const li = el('li', m ? 'mine' : null, t); if (m) li.prepend(el('span', 'mine-tag', T('내 객실'))); u.appendChild(li); }
      return u;
    };
    if (notes.some(([, m]) => m)) box.appendChild(ul(notes.filter(([, m]) => m)));
    if (x.rows) {
      const list = el('div', 'sf');
      x.rows.forEach(([k, v], i) => {
        const r = el('div', 'sf-r' + (my.rows.includes(i) ? ' mine' : '')), tx = el('span', 'sf-x');
        tx.append(el('span', 'sf-k', k), el('span', 'sf-v', v)); r.appendChild(tx); list.appendChild(r);
      });
      box.appendChild(list);
    }
    if (notes.some(([, m]) => !m)) box.appendChild(ul(notes.filter(([, m]) => !m)));
    return box;
  }
  function stayCta() {
    const box = el('div', 'stay-cta');
    box.append(el('p', 'stay-cta-t', T('묵는 객실을 알려 주세요')),
      el('p', 'stay-cta-d', T('동을 고르면 요청할 수 있는 물품, 가까운 주차장·편의점, 인원 추가·정비 요금을 그 객실 기준으로 보여 드려요. 일반 안내는 그대로 볼 수 있어요.')));
    const row = el('div', 'chips stay-chips'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', T('숙소 고르기'));
    for (const b of GS.BLDS) { const c = el('button', 'chip', bldName(b)); c.type = 'button'; c.addEventListener('click', () => staySheet(b.id)); row.appendChild(c); }
    box.append(row, el('p', 'stay-cta-n', T('이 휴대폰에만 저장돼요. 호수는 서버로 보내지 않아요.')));
    return box;
  }
  /* 호수 → 층·객실 타입 자동 분류(stay.js classify — 업무 카드 규칙, 사용자 공개 허락 2026-09-30).
     정해지면 타입을 골라 두고, 좁혀지기만 하면 나머지 타입을 흐리게(그래도 누를 수는 있다 — 규칙이 현장과 다를 수 있으니 손님이 고칠 수 있게) */
  const COOK = { cook: _T('취사 가능한 층'), semi: _T('취사 가능한 층 · 밥솥 등은 요청'), clean: _T('조리 불가 층') };
  function staySheet(pre) {
    const d = { b: pre || (STAY && STAY.b) || null, t: STAY && (!pre || pre === STAY.b) ? STAY.t : null, manual: false };
    const wrap = el('div', 'stay-form');
    const bRow = el('div', 'chips stay-chips'); bRow.setAttribute('role', 'group'); bRow.setAttribute('aria-label', T('숙소 고르기'));
    const tBox = el('div');
    const auto = el('p', 'stay-auto'); auto.setAttribute('role', 'status'); auto.hidden = true;
    const save = el('button', 'stay-save', T('저장')); save.type = 'button';
    const inp = el('input', 'stay-in');
    const cls = () => (d.b ? GS.classify(d.b, inp.value) : null);
    const paintT = () => {
      tBox.replaceChildren();
      const b = GS.BLD[d.b]; if (!b || !b.types.length) return;
      const c0 = cls();
      const row = el('div', 'chips stay-chips'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', T('객실 타입 고르기'));
      for (const k of [...b.types.map((y) => y[0]), null]) {
        const on = d.t === k, dim = k && c0 && c0.by && !c0.ts.includes(k);
        const c = el('button', 'chip' + (on ? ' on' : '') + (dim ? ' dim' : ''), k ? typeName({ b: d.b, t: k }) : T('잘 모름')); c.type = 'button';
        c.setAttribute('aria-pressed', String(on));
        c.addEventListener('click', () => { d.t = k; d.manual = true; paintT(); });
        row.appendChild(c);
      }
      tBox.append(el('p', 'stay-fk', T('객실 타입 (선택)')), row);
    };
    // 호수가 바뀌면 분류해서 타입을 맞추고, 무엇을 알았는지 한 줄로 보여 준다
    const classifyNow = () => {
      const c0 = cls(), b = GS.BLD[d.b];
      if (c0 && !d.manual) { if (c0.t) d.t = c0.t; else if (d.t && !c0.ts.includes(d.t)) d.t = null; }
      const parts = [];
      if (c0 && c0.f && inp.value) parts.push(T('{f}층', { f: c0.f }));
      if (c0 && c0.cook) parts.push(T(COOK[c0.cook]));
      if (c0 && c0.t && (c0.by || (b && b.types.length === 1))) parts.push(T('객실 타입: {t}', { t: typeName({ b: d.b, t: c0.t }) }));
      else if (c0 && c0.by && c0.ts.length > 1) parts.push(T('{a} 중 하나예요', { a: c0.ts.map((k) => typeName({ b: d.b, t: k })).join(' / ') }));
      auto.textContent = parts.length ? T('호수로 알아본 것: {x}', { x: parts.join(' · ') }) : '';
      auto.hidden = !parts.length;
      paintT();
    };
    const paintB = () => {
      bRow.querySelectorAll('.chip').forEach((c) => { const on = c.dataset.b === d.b; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
      save.disabled = !d.b; classifyNow();
    };
    for (const b of GS.BLDS) {
      const c = el('button', 'chip', bldName(b)); c.type = 'button'; c.dataset.b = b.id;
      c.addEventListener('click', () => { if (d.b !== b.id) { d.b = b.id; d.t = null; d.manual = false; } paintB(); });
      bRow.appendChild(c);
    }
    const lab = el('label', 'stay-fk', T('호수 (선택)')); lab.htmlFor = 'stayRoomIn';
    inp.id = 'stayRoomIn'; inp.type = 'text'; inp.inputMode = 'numeric'; inp.maxLength = 5; inp.autocomplete = 'off';
    inp.placeholder = T('예: 1203'); inp.setAttribute('enterkeyhint', 'done'); inp.value = STAY ? STAY.r : '';
    const msg = el('p', 'stay-msg'); msg.hidden = true; msg.setAttribute('role', 'alert');
    inp.addEventListener('input', () => { const v = inp.value.replace(/\D/g, '').slice(0, 5); if (v !== inp.value) inp.value = v; msg.hidden = true; if (/^\d{3,5}$/.test(v)) d.manual = false; classifyNow(); });   // 호수를 새로 다 적으면 분류를 다시 따른다
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); save.click(); } });
    save.addEventListener('click', () => {
      if (!d.b) return;
      const r = inp.value.replace(/\D/g, '');
      if (r && !/^\d{3,5}$/.test(r)) { msg.textContent = T('호수는 숫자 3~5자리로 적어 주세요. (예: 1203)'); msg.hidden = false; inp.focus(); return; }
      staySave({ b: d.b, t: d.t, r });
      closeSheet(true);
      toStay();
    });
    const acts = el('div', 'stay-acts'); acts.appendChild(save);
    if (STAY) {
      const clr = el('button', 'stay-clear', T('지우기')); clr.type = 'button';
      clr.addEventListener('click', () => { staySave(null); closeSheet(true); toStay(); });
      acts.appendChild(clr);
    }
    wrap.append(el('p', 'stay-fk', T('숙소')), bRow, lab, inp, msg, auto, tBox,
      el('p', 'sheet-note', T('이 휴대폰에만 저장되고 3주 뒤 저절로 지워져요. 자동 안내에는 동·층·객실 타입만 보내고 호수는 보내지 않아요.')), acts);
    paintB();
    openSheet(T('내 객실'), T('묵는 객실 알려 주기'), wrap);
  }
  function toStay() {
    if (state.view !== 'home') show('home', true);
    setTimeout(() => {
      const z = $('stayZone'); if (!z) return;
      window.scrollTo({ top: Math.max(0, z.getBoundingClientRect().top + window.scrollY - $('bar').offsetHeight), behavior: REDUCE() ? 'auto' : 'smooth' });
    }, 40);
  }
  // 첫 화면 제목·입력칸·입퇴실 시각·내 객실 구획을 지금 값으로
  function stayPaint() {
    const h = $('heroTitle');
    if (h) {
      h.classList.toggle('stay', !!STAY);
      if (STAY) h.replaceChildren(document.createTextNode(T('{s}에 머무시는 동안', { s: [stayBld(), stayRoomNo()].filter(Boolean).join(' ') })), el('br'), document.createTextNode(T('필요한 안내를 모았어요')));
      else h.replaceChildren(document.createTextNode(T('머무시는 객실에 맞춰')), el('br'), document.createTextNode(T('안내해 드려요')));
    }
    const cta = $('heroStay'); if (cta) cta.querySelector('span').textContent = STAY ? T('내 객실 안내 보기') : T('내 객실 알려 주기');
    $('qHome').placeholder = STAY ? T('궁금한 것을 물어보세요 · {b} 기준', { b: stayBld() }) : T('궁금한 것을 물어보세요');
    // 오션월드 빌리지는 입실·퇴실이 다르다 — kb.js 입실·퇴실 표의 그 줄에서 시각만 꺼낸다
    const ci = KB.get('checkin'), owv = STAY && STAY.b === 'owv' && ci && ((ci.rows.find((r) => r[0] === '오션월드 빌리지') || [])[1] || '').match(/\d{1,2}:\d{2}/g);
    $('factIn').textContent = owv && owv[0] ? owv[0] : '15:00';
    $('factOut').textContent = owv && owv[1] ? owv[1] : '11:00';
    const box = $('stayBox'); if (box) box.replaceChildren(STAY ? stayView() : stayCta());
  }

  /* ───────── 첫 화면 ───────── */
  function home() {
    const d = new Date();
    $('today').textContent = d.toLocaleDateString(I.locale, { month: 'long', day: 'numeric', weekday: 'long' });
    $('at').textContent = dotDate(KB.AT);
    $('quick').replaceChildren(chipRow());
    $('hero').classList.add(winter() ? 's-winter' : 's-all');
    if (winter()) document.querySelector('.hero-media').setAttribute('aria-label', T('해 질 녘 눈 덮인 슬로프 (분위기 이미지)'));

    const toc = $('toc');
    for (const c of KB.CATS) {
      const n = tocCount(c.id); if (!n) continue;
      const li = el('li'); const b = el('button', 'cat'); b.type = 'button';
      let ph = photo(CAT_IMG[c.id], 'cat-img');
      if (!ph) { ph = el('div', 'cat-img plain'); ph.appendChild(icon('c-' + c.id, 'ic')); }
      const meta = el('span', 'cat-meta'); meta.append(el('span', 'en', c.en), el('b', null, String(n)));   // 공식홈 카드처럼 금색 분류 줄 + 개수
      b.append(ph, meta, el('span', 'cat-t', T(c.name)), el('span', 'cat-d', T(c.desc)));
      b.addEventListener('click', () => catSheet(c));
      li.appendChild(b); toc.appendChild(li);
    }
    setTimeout(() => $('hero').classList.add('in'), 30);

    // 자주 찾는 안내 — 공식홈 'New & Hot'처럼 가로로 넘기는 사진 카드
    const faq = $('faq');
    for (const id of winter() ? FAQ_WINTER : FAQ_ALL) {
      const e = KB.get(id); if (!e || !KB.live(e)) continue;
      const x = LE(e), li = el('li'), b = el('button', 'pcard'); b.type = 'button';
      const ph = el('span', 'pcard-img'), f = imgOf(e);                       // 답변 화면과 같은 사진
      if (f) { const img = el('img'); img.src = `img/${f}.jpg`; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; ph.appendChild(img); }
      const meta = el('span', 'pcard-meta'); meta.append(el('span', null, T((KB.CAT_OF[e.cat] || {}).name || '')));
      b.append(ph, meta, el('b', 'pcard-t', x.t), el('span', 'pcard-d', x.a));
      b.addEventListener('click', () => goTo(e.id));
      li.appendChild(b); faq.appendChild(li);
    }
    // 소개 구획 버튼
    document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.go === 'map') show('map', true);
      else $('guideZone').scrollIntoView({ behavior: REDUCE() ? 'auto' : 'smooth' });
    }));

    // 오늘 운영상황(공식) — 받아 오면 나타난다
    const box = $('notice');
    box.replaceChildren(); box.hidden = true;
    liveHome(box);
    // 기간 한정 안내 — 시작 사흘 전부터 끝나는 날까지
    const soon = new Date(Date.parse(KB.today() + 'T00:00:00Z') + 3 * 86400e3).toISOString().slice(0, 10);
    const n = KB.all().find((e) => e.notice && (!e.from || e.from <= soon));
    if (n) {
      const b = el('button', 'notice-b'); b.type = 'button';
      b.append(el('span', 'notice-k', T('기간 한정')), el('b', null, LE(n).t), icon('i-chev', 'ic sm'));
      b.addEventListener('click', () => goTo(n.id));
      box.appendChild(b); box.hidden = false;
    }

    // 내 객실 — 고른 손님에게만 맞춤 구획, 아니면 고르기 안내
    $('heroStay').addEventListener('click', () => (STAY ? toStay() : staySheet()));
    stayPaint();
  }

  function langSheet() {
    const wrap = el('div', 'links');
    for (const [k, label] of I.LANGS) {
      const b = el('button', 'lrow lang-row' + (k === I.lang ? ' on' : '')); b.type = 'button'; b.lang = k;
      b.setAttribute('aria-pressed', String(k === I.lang));
      b.append(el('span', 'lrow-t', label), el('span', 'lrow-a', k === I.lang ? T('사용 중') : ''), icon('i-chev', 'ic sm lrow-c'));
      if (k !== I.lang) b.addEventListener('click', () => I.set(k));
      wrap.appendChild(b);
    }
    openSheet('Language', T('언어 선택'), wrap);
  }
  // 맨 위로 — 한 화면 넘게 내려가면 나타난다
  function toTop() {
    const b = $('toTop');
    const on = () => b.classList.toggle('on', window.scrollY > window.innerHeight * 0.9 && state.view !== 'map');
    window.addEventListener('scroll', on, { passive: true });
    b.addEventListener('click', () => window.scrollTo({ top: 0, behavior: REDUCE() ? 'auto' : 'smooth' }));
  }
  async function init() {
    await I.ready;
    I.applyStatic();
    document.documentElement.classList.remove('i18n-wait');
    $('langCur').textContent = I.short;
    $('langBtn').hidden = I.LANGS.length < 2;                                  // 번역이 하나도 없으면 언어 버튼을 숨긴다
    $('langBtn').addEventListener('click', langSheet);
    STAY = stayLoad();
    home();
    mapInit();
    lostInit();
    toTop();
    bindSuggest($('qHome'), $('sugHome'), $('askHome'));
    bindSuggest($('qDock'), $('sugDock'), $('askDock'));
    $('back').addEventListener('click', () => history.back());
    $('brand').addEventListener('click', (ev) => { if (state.view !== 'home') { ev.preventDefault(); history.back(); } });
    $('callBtn').addEventListener('click', callSheet);
    $('sheetX').addEventListener('click', () => sheetDismiss());
    $('sheetBack').addEventListener('click', () => { sheetBack(); if ($('sheetBack').hidden) $('sheetX').focus(); });   // 단추가 사라지면 포커스를 닫기로
    bindSheetDrag();
    $('scrim').addEventListener('click', () => sheetDismiss());
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') sheetDismiss(); });
    history.replaceState({ v: 'home' }, '');
    window.addEventListener('popstate', (ev) => {
      const st = ev.state || {};
      if (SHEET.open && SHEET.hist) {                                      // 시트를 연 뒤 '뒤로' — 시트 안에서 한 칸 뒤로, 더 없으면 닫기(화면은 그대로)
        SHEET.hist = false;
        if (!SHEET.closing && sheetBack()) { history.pushState({ v: state.view, sheet: 1 }, ''); SHEET.hist = true; return; }
        SHEET.closing = false; closeSheet(); return;
      }
      SHEET.closing = false;
      closeSheet(true);
      show(st.v || 'home', false);
      if (SHEET.dead || st.sheet) { SHEET.dead = false; history.back(); }   // 이미 닫힌 시트의 기록은 없는 셈 치고 한 번 더
    });
    window.addEventListener('scroll', barTone, { passive: true });
    window.addEventListener('resize', barTone);
    barTone();

    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
    }
  }

  return { init, resolve, search, tokens };
})();

window.Guest = Guest;
document.addEventListener('DOMContentLoaded', Guest.init);
