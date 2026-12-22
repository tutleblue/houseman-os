/* 하우스맨 노트 — 도메인 로직 (동별 필터 · 상태 집계 · 브리핑 · 명령 파서 · 소스 검색)
   min(정량)이 null이면 정량 없는 품목(수건 등) → 부족 경보 대상 아님. AI 없이 동작. */
'use strict';

const Logic = (() => {
  const now = () => { const d = new Date(); const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return x.toISOString().slice(0, 19).replace('T', ' '); };
  const dday = (dl) => !dl ? 999 : Math.ceil((new Date(dl.replace(' ', 'T')) - Date.now()) / 86400000);
  const daysSince = (ts) => !ts ? 0 : Math.floor((Date.now() - new Date(ts.replace(' ', 'T'))) / 86400000);
  const tracked = (s) => s.min != null && s.min !== '';

  const STAGES = ['reported', 'first_check', 'second_action', 'transferred', 'done'];
  const STAGE_KO = { reported: '접수', first_check: '1차 확인', second_action: '2차 조치', transferred: '시설팀 이관', done: '완료' };

  /* scope: null이면 현재 선택 동, '*'이면 전체 동(챗 기본 — 동을 미리 고를 필요 없게) */
  function rows(coll, scope) {
    if (!scope) return Store.inBld(coll);
    const all = Store.load()[coll] || [];
    return (scope === '*' ? all : all.filter((r) => r.bld === scope)).map((r) => ({ ...r, _b: r.bld }));
  }
  function statusBoard(scope) {
    const stock = rows('stock', scope), equipment = rows('equipment', scope),
      lost = rows('lost', scope), defects = rows('defects', scope);
    const shortage = stock.filter((s) => tracked(s) && s.qty < s.min);
    const overdue = equipment.filter((e) => e.borrower && e.dueAt && e.dueAt < now());
    const broken = equipment.filter((e) => e.condition !== 'ok' || e.battery === 'bad');
    const lostUrgent = lost.filter((l) => l.status === 'stored' && (l.valuable || dday(l.deadline) <= 3));
    const lostStored = lost.filter((l) => l.status === 'stored');
    const openDefects = defects.filter((d) => d.stage !== 'done');
    const staleDefects = openDefects.filter((d) => d.stage === 'transferred' && daysSince(d.updatedAt) >= 2);
    return { shortage, overdue, broken, lostUrgent, lostStored, openDefects, staleDefects };
  }

  function briefing() {
    const b = statusBoard();
    const notices = Store.inBld('messages').filter((m) => m.type === 'notice').sort((a, b) => (b.ts || '').localeCompare(a.ts || '')).slice(0, 3);
    const lines = [];
    b.overdue.forEach((e) => lines.push({ tag: '미반납', text: `${e.label} — ${e.borrower}, ${e.loanedAt} 대여` }));
    b.shortage.forEach((s) => lines.push({ tag: '부족', text: `${s.item} · ${s.location} ${s.qty}/${s.min}` }));
    b.staleDefects.forEach((d) => lines.push({ tag: '하자', text: `${d.room} ${d.title} — 이관 ${daysSince(d.updatedAt)}일 경과` }));
    b.lostUrgent.forEach((l) => lines.push({ tag: '습득물', text: `${l.desc} (${l.room || l.place}) — ${l.valuable ? '귀중품, 즉시 인계' : 'D-' + Math.max(dday(l.deadline), 0)}` }));
    notices.forEach((n) => lines.push({ tag: '공지', text: `${n.text} (${n.author})` }));
    return lines;
  }

  const norm = (s) => String(s || '').replace(/\s+/g, '');
  const roomNo = (s) => (String(s || '').match(/\d{3,4}/) || [''])[0];      // "1204호"·"1204" 모두 1204

  /* ── 문장에서 수량 읽기 ──
     "3층 바스타올 30장"의 3을 수량으로 읽던 문제 → 단위가 붙은 수를 먼저 보고, 층·호·동·번·시각에 붙은 수는 버린다.
     돌려주는 값: 수량 목록. 둘 이상이면 되묻는다. */
  const UNIT = '장|개|매|병|세트|켤레|박스|상자|롤|통|봉지|봉|벌|팩|채|자루|묶음|대|인분';
  const KNUM = { 한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
  function quantities(text) {
    const t = String(text || '');
    const unit = [...t.matchAll(new RegExp(`(\\d+)\\s*(?:${UNIT})(?!\\s*번)`, 'g'))].map((m) => Number(m[1]));
    const ko = [...t.matchAll(new RegExp(`(?:^|\\s)(${Object.keys(KNUM).join('|')})\\s*(?:${UNIT})`, 'g'))].map((m) => KNUM[m[1]]);
    if (unit.length || ko.length) return unit.concat(ko);
    return [...t.matchAll(/(^|[^\d.:~-])(\d+)(?![\d:.~])\s*([가-힣A-Za-z%]*)/g)]
      .filter((m) => !/^(층|호|동|번|F|f|시|분|일|월|년|인|ml|ML|L|kg|g|cm|%)/.test(m[3])).map((m) => Number(m[2]));
  }
  const floorOf = (text) => { const m = String(text || '').match(/(^|[^\d])(\d{1,2})\s*(?:층|F(?![a-z]))/i); return m ? Number(m[2]) : null; };
  const atFloor = (loc, f) => new RegExp(`(^|\\D)${f}\\s*(층|F)`, 'i').test(String(loc || ''));

  /* ── 대상 동 정하기 ── 챗에서는 동을 미리 고르지 않는다.
     문장에 동이 있으면 그 동, 없으면 전 동에서 찾되 여러 동에 걸치면 되묻는다. */
  function scoped(coll, text) { const want = bldFromText(text); const all = Store.load()[coll] || []; return want ? all.filter((r) => r.bld === want) : all; }
  function askBld(hits, text, what) {
    const ids = [...new Set(hits.map((h) => h.bld))];
    if (ids.length < 2) return null;
    return { kind: 'clarify', question: `어느 동 ${what}인가요?`, candidates: ids.map((id) => ({ label: bldLabel(id), send: `${bldWord(id)} ${text}` })) };
  }
  const bldWord = (id) => { const b = Store.buildings().find((x) => x.id === id); return b ? b.name : id; };

  function matchStocks(text) {
    const t = norm(text), stock = scoped('stock', text);
    let hit = stock.filter((r) => t.includes(norm(r.item)));
    if (!hit.length) {
      hit = stock.filter((r) => ['타올', '수건', '조끼', '커버', '시트', '슬리퍼', '어메니티', '생수'].some((k) => t.includes(k) && norm(r.item).includes(k === '수건' ? '타올' : k)));
      const size = text.match(/\b([SML])\b/i);
      if (size) hit = hit.filter((r) => r.item.endsWith(size[1].toUpperCase()));
    } else {
      // '페이스타올'을 말했는데 '타올'까지 걸리지 않게 — 다른 이름에 들어 있는 짧은 이름은 뺀다
      const names = [...new Set(hit.map((r) => norm(r.item)))];
      hit = hit.filter((r) => !names.some((n) => n !== norm(r.item) && n.includes(norm(r.item)) && !t.replace(n, '').includes(norm(r.item))));
    }
    return hit;
  }

  function parseCommand(text) {
    const want = bldFromText(text), talkBld = want || Store.bld;
    // 공지/메시지 삭제·초기화
    if (/(공지|메시지|톡|대화)/.test(text) && /(초기화|비우|지워|삭제|정리|없애)/.test(text) && !/(알려|보여|요약|뭐)/.test(text)) {
      const onlyNotice = /공지/.test(text) && !/(메시지|톡|대화)/.test(text);
      const targets = (Store.load().messages || []).filter((m) => m.bld === talkBld && (onlyNotice ? m.type === 'notice' : true));
      if (!targets.length) return { kind: 'clarify', question: `${bldLabel(talkBld)}에 ${onlyNotice ? '공지가' : '지울 메시지가'} 없습니다.` };
      return { kind: 'delete', entity: 'messages', ids: targets.map((m) => m.id),
        summary: `${bldLabel(talkBld)} ${onlyNotice ? '공지' : '톡 메시지'} ${targets.length}건 삭제` };
    }
    // 공지 등록
    const nm = text.match(/^(?:공지|알림)\s*[:：]?\s*(.+?)\s*(?:등록|올려|추가|해줘|해라)?$/);
    if (nm && /(공지|알림)/.test(text) && nm[1] && nm[1].length > 3 && !/(초기화|지워|삭제|뭐|알려|있어)/.test(text)) {
      return { kind: 'newNotice', text: nm[1].trim(), bld: talkBld, summary: `공지 등록: ${nm[1].trim()}` };
    }
    if (/(뭐.*할 수|무엇을 할|도움말|어떻게 써|사용법|기능)/.test(text)) return { kind: 'help' };

    const eq = text.match(/무전기\s*(\d+)\s*번?\s*(.*)/);
    if (eq) {
      const hits = scoped('equipment', text).filter((e) => e.label === `무전기 ${eq[1]}번`);
      const ask = askBld(hits, text, '무전기'); if (ask) return ask;
      const row = hits[0];
      if (!row) return { kind: 'clarify', question: `무전기 ${eq[1]}번이 ${want ? bldLabel(want) + '에' : '어느 동에도'} 등록되어 있지 않습니다.` };
      const rest = eq[2] || '', C = (field, nv) => ({ entity: 'equipment', entityId: row.id, field, newValue: nv, reason: text });
      if (/배터리/.test(rest) && /(불량|방전|나감)/.test(rest)) return { kind: 'proposal', text, summary: `${row.label} 배터리 → 불량`, changes: [C('battery', 'bad')] };
      if (/(고장|파손)/.test(rest)) return { kind: 'proposal', text, summary: `${row.label} → 고장`, changes: [C('condition', 'broken')] };
      if (/(정상|수리\s*완료|멀쩡)/.test(rest)) return { kind: 'proposal', text, summary: `${row.label} → 정상`, changes: [C('condition', 'ok'), C('battery', 'ok')] };
      if (/반납/.test(rest)) { if (!row.borrower) return { kind: 'clarify', question: `${row.label}은 대여 중이 아닙니다.` }; return { kind: 'proposal', text, summary: `${row.label} 반납 (${row.borrower})`, changes: [C('borrower', null), C('loanedAt', null), C('dueAt', null)] }; }
      return null;
    }
    if (/인계/.test(text)) {
      const stored = scoped('lost', text).filter((l) => l.status === 'stored');
      const rn = roomNo((text.match(/\d{3,4}\s*호/) || [''])[0]);
      const hit = stored.filter((l) => (rn && roomNo(l.room) === rn) || norm(text).includes(norm(l.desc).slice(0, 3)));
      if (hit.length === 1) { const l = hit[0]; return { kind: 'proposal', text, summary: `습득물 인계: ${l.desc} (${l.room || l.place})`, changes: [{ entity: 'lost', entityId: l.id, field: 'status', newValue: 'handed_over', reason: text }, { entity: 'lost', entityId: l.id, field: 'handedAt', newValue: now(), reason: text }] }; }
      if (hit.length > 1) return askBld(hit, text, '습득물') || { kind: 'clarify', question: '어느 습득물인가요?', candidates: hit.map((l) => `${l.desc} (${l.room || l.place})`) };
      if (/습득|아이폰|지갑|패딩|물안경|폰/.test(text)) return { kind: 'clarify', question: '보관중인 습득물 중 일치하는 항목이 없습니다.' };
    }
    if (/(이관|완료|2차|1차)/.test(text) && /(누수|하자|도어락|커튼|파손|고장)/.test(text)) {
      const rn = roomNo((text.match(/\d{3,4}\s*호/) || [''])[0]);
      const open = scoped('defects', text).filter((d) => d.stage !== 'done').filter((d) => !rn || roomNo(d.room) === rn);
      if (open.length === 1) { const d = open[0]; const to = /완료/.test(text) ? 'done' : /이관/.test(text) ? 'transferred' : /2차/.test(text) ? 'second_action' : 'first_check'; return { kind: 'proposal', text, summary: `${d.room} ${d.title} — ${STAGE_KO[d.stage]} → ${STAGE_KO[to]}`, changes: [{ entity: 'defects', entityId: d.id, field: 'stage', newValue: to, reason: text }] }; }
      if (open.length > 1) return (rn && askBld(open, text, '하자')) || { kind: 'clarify', question: '어느 하자 건인가요? 객실 번호를 함께 말해주세요.', candidates: open.map((d) => `${bldLabel(d.bld)} ${d.room} ${d.title}`) };
    }
    const minus = /(차감|사용|지급|빼|소진|반출)/.test(text), plus = /(보충|추가|입고|채워|반입)/.test(text);
    if ((minus || plus) && !/(\?|알려|방법|얼마|언제|어디|요금|인원)/.test(text)) {
      let hits = matchStocks(text);
      const qs = quantities(text);
      if (!hits.length && !qs.length) return null;                 // 재고 이야기가 아니다
      if (!hits.length) return { kind: 'clarify', question: `${want ? bldLabel(want) + '에서 ' : ''}품목을 찾지 못했습니다. 예: "바스타올 30장 차감"` };
      if (!qs.length) return { kind: 'clarify', question: `몇 개를 ${minus ? '뺄까요' : '더할까요'}? 예: "${hits[0].item} 30장 ${minus ? '차감' : '보충'}"` };
      if (qs.length > 1) return { kind: 'clarify', question: '수량이 여러 개라 헷갈립니다. 한 번에 한 품목씩 말해주세요.' };
      const f = floorOf(text);
      if (f && hits.length > 1) { const on = hits.filter((h) => atFloor(h.location, f)); if (on.length) hits = on; }
      const ask = askBld(hits, text, '재고'); if (ask) return ask;
      if (hits.length > 1) return { kind: 'clarify', question: '여러 품목이 일치합니다. 품목명이나 층을 함께 말해주세요.', candidates: hits.map((h) => `${h.item} · ${h.location}`) };
      const n = qs[0], s = hits[0], after = minus ? s.qty - n : s.qty + n;
      if (after < 0) return { kind: 'clarify', question: `${bldLabel(s.bld)} ${s.item} 현재 ${s.qty}라 ${n} 차감 시 음수가 됩니다.` };
      return { kind: 'proposal', text, summary: `${s.item} · ${s.location}: ${s.qty} → ${after}`, warn: tracked(s) && after < s.min ? `최소 기준(${s.min}) 미만이 됩니다` : '', changes: [{ entity: 'stock', entityId: s.id, field: 'qty', newValue: after, reason: text }] };
    }
    return null;
  }

  /* ── 변경 미리보기 ── 화면에 보일 대상·동·전→후를 저장된 값에서 직접 만든다(AI가 쓴 요약은 믿지 않는다) */
  const FIELD_KO = {
    stock: { qty: '수량', min: '최소 기준', note: '비고', item: '품목', location: '위치', category: '분류' },
    equipment: { battery: '배터리', condition: '상태', note: '비고', borrower: '대여자', loanedAt: '대여 시각', dueAt: '반납 기한', label: '이름', kind: '종류' },
    lost: { status: '상태', handedAt: '인계 시각', note: '비고', room: '객실', place: '위치', desc: '품목', valuable: '귀중품', deadline: '보관 기한', fileIds: '사진' },
    defects: { stage: '단계', detail: '상세', assignee: '담당', room: '객실', title: '제목', fileIds: '사진' },
    messages: { text: '내용' }, rooms: { status: '상태', type: '타입', note: '비고', no: '호수', floor: '층' },
  };
  const VALUE_KO = {
    battery: { ok: '양호', low: '부족', bad: '불량' }, condition: { ok: '정상', broken: '고장', lost: '분실' }, stage: STAGE_KO,
    status: { stored: '보관중', handed_over: '인계 완료', unknown: '미확인', vacant: '공실', occupied: '재실', out: '외출', broken: '고장' },
  };
  const ENTITY_KO = { stock: '재고', equipment: '장비', lost: '습득물', defects: '하자', messages: '톡', rooms: '객실' };
  const AI_CAN = ['stock', 'equipment', 'lost', 'defects', 'rooms'];          // AI가 고치자고 할 수 있는 것
  function describe(changes) {
    const out = [];
    const show = (f, v) => (v == null || v === '' ? '없음' : v === true ? '예' : v === false ? '아니오' : Array.isArray(v) ? `${v.length}장` : (VALUE_KO[f] || {})[v] || String(v));
    Store.checkChanges(changes).forEach((c) => {
      const key = c.entity + '|' + c.entityId;
      let g = out.find((x) => x.key === key);
      if (!g) { const r = c.row; g = { key, kind: ENTITY_KO[c.entity] || c.entity, bld: bldLabel(r.bld), name: [r.item || r.label || r.title || r.desc || r.text || (r.no ? r.no + '호' : r.id), r.location || r.room || r.place].filter(Boolean).join(' · '), rows: [] }; out.push(g); }
      g.rows.push({ field: (FIELD_KO[c.entity] || {})[c.field] || c.field, from: show(c.field, c.old), to: show(c.field, c.newValue) });
    });
    return out;
  }
  /* AI가 낸 제안 거르기 — 고칠 수 있는 대상인지, 지울 수 있는 것인지(톡만) */
  function checkAI(r) {
    if (r.kind === 'propose') {
      if (!Array.isArray(r.changes) || !r.changes.length || r.changes.length > 20) throw new Error('바꿀 내용을 알아볼 수 없습니다');
      if (r.changes.some((c) => !c || !AI_CAN.includes(c.entity))) throw new Error('AI가 바꿀 수 없는 자료입니다');
      const changes = r.changes.map((c) => ({ entity: c.entity, entityId: c.entityId, field: c.field, newValue: c.newValue }));
      describe(changes); return { changes };
    }
    if ((r.entity || 'messages') !== 'messages') throw new Error('AI가 지울 수 있는 것은 톡뿐입니다');
    const ids = [...new Set(Array.isArray(r.ids) ? r.ids : [])].filter((id) => Store.find('messages', id));
    if (!ids.length) throw new Error('지울 톡을 찾지 못했습니다');
    return { entity: 'messages', ids };
  }

  function tokens(text) {
    return (text.match(/[가-힣A-Za-z0-9]{2,}/g) || []).map((t) => {
      const s = t.replace(/(은|는|이|가|을|를|의|에|로|까지|부터|이야|인가요|인가|해줘|알려줘|어때|뭐야)$/, '');
      return s.length >= 2 ? s : t; // 조사 떼서 1글자 되면 원형 유지 (있는→'있'X→'있는')
    }).filter((t) => t.length >= 2);
  }
  // 자료에서 질문과 관련된 조각만 추출 (전체 나열 대신 핵심만)
  function extract(content, toks) {
    const frags = String(content).split(/\n+|(?<=[.。])\s+|(?<=다\.)\s*/).map((s) => s.trim()).filter((s) => s.length > 1);
    // 점수 높은 순, 동점이면 짧은(더 집중된) 조각 우선
    const scored = frags.map((f) => ({ f, n: toks.reduce((a, t) => a + (f.includes(t) ? 1 : 0), 0) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.f.length - b.f.length);
    const cut = (s) => (s.length > 180 ? s.slice(0, 180) + '…' : s);
    if (scored.length) {
      const max = scored[0].n;
      const best = scored.filter((x) => x.n === max);
      const pick = [best[0]];
      // 2번째는 동점이면서 충분히 짧을 때만 (장황한 나열 방지)
      if (best[1] && best[1].f.length <= 80) pick.push(best[1]);
      return pick.map((x) => cut(x.f)).join('\n');
    }
    return cut(frags[0] || String(content));
  }
  /* 문장에서 동을 알아낸다 — 못 찾으면 null (동을 미리 고를 필요 없게 하기 위한 핵심) */
  function bldFromText(text) {
    const t = String(text || '');
    const alias = {
      A: ['체리동', '체리', 'A동', 'a동'], B: ['오크동', '오크', 'B동', 'b동'], C: ['파인동', '파인', 'C동', 'c동'],
      '캄': ['소노캄', '캄동', '캄'], D: ['메이플동', '메이플', '호텔', 'D동', 'd동'], E: ['노블리안', '소노펫', '펫동', '펫', 'E동', 'e동'],
    };
    for (const id of Object.keys(alias)) if (alias[id].some((a) => t.includes(a))) return id;
    return null;
  }
  function bldLabel(id) { const b = Store.buildings().find((x) => x.id === id); return b ? `${b.name}(${b.id})` : id; }

  /* 자료 검색은 knowledge.js의 통합 인덱스로 넘겼다.
     소스뿐 아니라 시설 41곳·FAQ 52문항까지 같은 인덱스에서 찾는다. */
  function searchKnowledge(text) {
    const want = bldFromText(text);
    return Knowledge.search(text, { bld: want, limit: 6 }).map((x) => x.c);
  }
  // (하위 호환) 예전 이름 — 지식 청크가 가리키는 원본 소스 목록을 돌려준다
  function searchSources(text) {
    const seen = new Set();
    return searchKnowledge(text).filter((c) => c.kind === 'source' && !seen.has(c.srcId) && seen.add(c.srcId))
      .map((c) => Store.find('sources', c.srcId)).filter(Boolean);
  }

  function answer(text) {
    // 동을 미리 고를 필요 없음: 문장에 동이 있으면 그 동, 없으면 전체 동을 본다
    const want = bldFromText(text);
    const scope = want || '*';
    const b = statusBoard(scope);
    const tag = (r) => (want || !r._b) ? '' : `[${r._b}] `;
    const scopeNote = want ? `${bldLabel(want)} 기준` : '전체 동 기준';
    const src = (t) => [{ type: 'db', title: t, meta: `실시간 · ${scopeNote}` }];
    if (/부족|모자라|모자란|모자람/.test(text)) return { kind: 'answer', refused: false, internalText: b.shortage.length ? `부족 재고 ${b.shortage.length}건: ` + b.shortage.map((s) => `${tag(s)}${s.item}(${s.location}) ${s.qty}/${s.min}`).join(', ') : '최소 기준을 정한 품목 중 부족한 것은 없습니다. (수건 등 정량 없는 품목은 부족 판정 대상이 아닙니다)', sources: src('재고 집계') };
    if (/미반납|안.*반납/.test(text)) return { kind: 'answer', refused: false, internalText: b.overdue.length ? '미반납 ' + b.overdue.map((e) => `${tag(e)}${e.label}(${e.borrower})`).join(', ') : '미반납 장비가 없습니다.', sources: src('장비 집계') };
    if (/습득물|분실물/.test(text)) return { kind: 'answer', refused: false, internalText: `보관중 ${b.lostStored.length}건` + (b.lostUrgent.length ? `, 긴급 ${b.lostUrgent.length}건: ` + b.lostUrgent.map((l) => `${tag(l)}${l.desc}(${l.room || l.place})`).join(', ') : ''), sources: src('습득물 집계') };
    if (/하자|시설팀|이관/.test(text)) return { kind: 'answer', refused: false, internalText: b.openDefects.length ? '진행중 ' + b.openDefects.map((d) => `${tag(d)}${d.room} ${d.title}(${STAGE_KO[d.stage]})`).join(', ') : '진행중 하자가 없습니다.', sources: src('하자 집계') };
    if (/브리핑/.test(text)) return { kind: 'briefing' };
    const rs = searchKnowledge(text);
    if (!rs.length) return { kind: 'answer', refused: true, internalText: '등록된 자료와 DB에서 근거를 찾지 못했습니다. 데이터 탭에서 관련 문서를 등록하면 답할 수 있습니다.', sources: [] };
    const top = rs[0];
    const toks = tokens(text);
    const conflict = rs.length > 1 && rs.some((r) => r.priority !== top.priority) ? `우선순위가 다른 출처가 함께 검색됐습니다. 관련도가 가장 높은 "${top.title}"를 채택했습니다.` : null;
    // 손님에게 그대로 읽어 줄 문장이 있으면(FAQ의 say) 그걸 쓰고, 없으면 고객 안내 가능한 자료에서 뽑는다
    const sayer = rs.find((r) => r.say);
    const cust = rs.find((r) => r.custVisible);
    const clip = (t) => t.length > 140 ? t.slice(0, 140) + '…' : t;
    // 청크는 이미 질문에 걸린 조각이지만, 긴 청크는 한 번 더 좁혀 "묻는 것만" 답한다
    // 동을 안 물어봤어도 어느 동 자료인지는 항상 밝힌다
    const pre = (!want && top.bld && top.bld !== '*') ? `**${bldLabel(top.bld)}** — ` : '';
    // 청크는 이미 질문에 걸린 조각이고 320자 근처로 잘려 있다. 요금표처럼 항목이 줄지어 있는 것은
    // 한 문장만 뽑으면 오히려 묻는 것을 빼먹으므로, 340자를 넘는 것만 다시 좁힌다.
    // 그때도 머리말(예: [오션월드 하이시즌 요금])과 앞쪽 금액을 통째로 놓치지 않게 한다.
    // 머리말 조각을 항상 앞에 붙이고, 거기에 이미 답이 있으면 더 붙이지 않는다.
    let body = top.text;
    if (top.text.length > 340) {
      const lead = top.text.slice(0, 300).replace(/\s+\S*$/, '');
      const pick = extract(top.text, toks);
      const first = pick.split('\n')[0].slice(0, 30);
      body = lead.includes(first) ? lead + ' …' : lead + ' …\n' + pick;
    }
    return { kind: 'answer', refused: false,
      customerText: sayer ? sayer.say : (cust ? (cust.text.length > 200 ? extract(cust.text, toks) : cust.text) : null),
      internalText: pre + body + (top.custVisible ? '' : ' _(내부 자료)_'), conflict,
      sources: rs.slice(0, 3).map((r, i) => ({ type: 'doc', n: i + 1, id: r.srcId || r.id, title: r.title, meta: r.meta, snippet: clip(r.text) })) };
  }

  /* AI에 넘길 현재 동 데이터 스냅샷 (개인 연락처 등은 제외) */
  /* AI에 넘길 스냅샷 — 동을 미리 고를 필요가 없도록 전 동을 담고, 줄마다 동을 표시한다.
     질문에 동이 있으면 그 동으로 좁혀 토큰을 아낀다. (개인 연락처 등은 제외) */
  function snapshot(text) {
    const want = text ? bldFromText(text) : null;
    const scope = want || '*';
    const clip = (s, n) => String(s || '').slice(0, n);
    const B = (r) => bldLabel(r.bld);
    return {
      범위: want ? bldLabel(want) : '전체 동',
      동목록: Store.buildings().map((x) => `${x.id}=${x.name}`).join(', '),
      오늘: now().slice(0, 16),
      재고: rows('stock', scope).map((s) => ({ id: s.id, 동: B(s), 품목: s.item, 위치: s.location, 수량: s.qty, 최소: s.min, 정량없음: !tracked(s), 비고: clip(s.note, 60) })),
      장비: rows('equipment', scope).map((e) => ({ id: e.id, 동: B(e), 이름: e.label, 배터리: e.battery, 상태: e.condition, 대여자: e.borrower, 대여시각: e.loanedAt, 비고: clip(e.note, 60) })),
      습득물: rows('lost', scope).map((l) => ({ id: l.id, 동: B(l), 품목: l.desc, 객실: l.room || l.place, 귀중품: !!l.valuable, 상태: l.status, 기한: l.deadline })),
      하자: rows('defects', scope).map((d) => ({ id: d.id, 동: B(d), 객실: d.room, 제목: d.title, 단계: STAGE_KO[d.stage] || d.stage, 상세: clip(d.detail, 80) })),
      톡: rows('messages', scope).sort((a, b) => (a.ts || '').localeCompare(b.ts || '')).slice(-25).map((m) => ({ id: m.id, 동: B(m), 종류: m.type, 작성자: m.author, 내용: clip(m.text, 160), 시각: m.ts })),
      // 활성 소스 전부를 3000자씩 통째로 넣던 것을 질문에 걸린 상위 청크로 바꿨다.
      // 자료가 늘어도 토큰이 터지지 않고, 관련 없는 문서가 답을 흐리지 않는다.
      자료: Knowledge.context(text, { bld: want, maxChunks: 14, maxChars: 6000 }),
    };
  }

  return { quantities, roomNo, describe, checkAI, statusBoard, briefing, parseCommand, answer, searchSources, searchKnowledge, snapshot, dday, daysSince, tracked, bldFromText, bldLabel, STAGES, STAGE_KO };
})();
