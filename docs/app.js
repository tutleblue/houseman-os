/* 하우스맨 노트 — UI v0.5 (동별 분리 · 챗 모드 · 팀 톡 · 관리자 PIN) */
'use strict';
const APP_VERSION = '0.26.0';

const $ = (s, el) => (el || document).querySelector(s);
const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const db = () => Store.load();
const W = () => Store.who;
const bldName = () => (Store.buildings().find((b) => b.id === Store.bld) || { name: Store.bld }).name;

const BATT_KO = { ok: ['양호', 'k'], low: ['부족', 'w'], bad: ['불량', 'd'] };
const COND_KO = { ok: ['정상', 'k'], broken: ['고장', 'd'], lost: ['분실', 'd'] };
const EQ_KINDS = [['radio', '무전기'], ['key', '마스터키'], ['tool', '장비·공구'], ['etc', '기타']];
const eqKindKo = (k) => (EQ_KINDS.find(([v]) => v === k) || [, '기타'])[1];

const state = { tab: 'chat', seg: 'requests', q: '', shortOnly: false, xp: null, chatMode: 'ask', talkType: 'text', pendingImg: null,
  // 무전기는 20대씩 되기도 해서 한 화면에 몰아 보는 격자 보기를 따로 둔다. 선택은 기기에 남는다.
  equipView: localStorage.getItem('hos.equipView') || 'list' };
const isAdmin = () => Store.Auth.isAdmin();
const me = () => Store.Auth.current;

/* ── 시트 ── */
let sheetTimer;
function sheet(html) {
  $('#sheetBody').innerHTML = html; $('#sheetbg').classList.remove('hide');
  clearTimeout(sheetTimer); sheetTimer = setTimeout(() => $('#sheet').classList.add('open'), 10);
  if (window.Nav) Nav.pushLayer('sheet', () => closeSheet());
}
function closeSheet() {
  clearTimeout(sheetTimer);
  $('#sheet').classList.remove('open'); $('#sheetbg').classList.add('hide');
  if (window.Nav) Nav.dropLayer('sheet');
}
$('#sheetbg').onclick = closeSheet;

/* ── 챗(AI) ── */
function addMsg(html, cls) { const d = document.createElement('div'); d.className = cls || 'm-ai'; d.innerHTML = html; $('#msgs').appendChild(d); d.scrollIntoView({ behavior: 'smooth', block: 'end' }); return d; }
const aiMsg = (who, body) => addMsg(`${who ? `<div class="who"><span class="dot"><svg class="ic"><use href="#i-chat"/></svg></span>${who}</div>` : ''}<div class="body">${body}</div>`);
const thinkingDots = '<span class="thinking" aria-label="생각 중"><i></i><i></i><i></i></span>';

/* 답변을 보기 좋게: 표 | | · 불릿 - · **굵게** · 줄바꿈 렌더 (가벼운 마크다운) */
function md(s) {
  const esch = (x) => String(x).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const inline = (x) => esch(x).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(?<!\*)\*(?!\*)(.+?)\*(?!\*)/g, '<i>$1</i>').replace(/`(.+?)`/g, '<code>$1</code>');
  const lines = String(s || '').split('\n');
  const out = [];
  for (let i = 0; i < lines.length;) {
    const ln = lines[i];
    if (/^\s*\|.*\|\s*$/.test(ln) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const rows = []; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(rows[0]), body = rows.slice(2).map(cells);
      out.push('<div class="md-tw"><table class="md"><thead><tr>' + head.map((h) => `<th>${inline(h)}</th>`).join('') + '</tr></thead><tbody>' + body.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>');
      continue;
    }
    if (/^\s*[-•]\s+/.test(ln)) {
      const items = []; while (i < lines.length && /^\s*[-•]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-•]\s+/, ''));
      out.push('<ul class="md">' + items.map((t) => `<li>${inline(t)}</li>`).join('') + '</ul>');
      continue;
    }
    if (/^\s*#{1,3}\s+/.test(ln)) { out.push(`<div class="md-h">${inline(ln.replace(/^\s*#{1,3}\s+/, ''))}</div>`); i++; continue; }
    if (ln.trim() === '') { i++; continue; }
    out.push(`<div class="md-p">${inline(ln)}</div>`); i++;
  }
  return out.join('');
}

function citeChips(sources) {
  if (!sources || !sources.length) return '';
  return '<div style="margin-top:8px">' + sources.map((s, i) => `<span class="cite" data-cite='${esc(JSON.stringify(s))}'>${s.n || i + 1}</span>`).join(' ') + ` <span class="meta">${sources.map((s) => esc(s.title)).join(' · ')}</span></div>`;
}
document.addEventListener('click', (e) => {
  const c = e.target.closest('.cite'); if (!c || !c.dataset.cite) return;
  const s = JSON.parse(c.dataset.cite);
  sheet(`<h3>${esc(s.title)}</h3>${s.snippet ? `<div class="quote">${esc(s.snippet)}</div>` : ''}<div class="meta">${esc(s.meta || '')}</div>`);
});

function briefingCard() {
  const lines = Logic.briefing();
  aiMsg('교대 브리핑 · ' + bldName(), (lines.length ? '확인할 항목 ' + lines.length + '건입니다.<ul class="blist">' + lines.map((l) => `<li><span class="tag">${l.tag}</span><span>${esc(l.text)}</span></li>`).join('') + '</ul>' : '확인할 항목이 없습니다. ✅'));
}

/* 변경 미리보기 — 대상·동·전→후를 저장된 값에서 직접 그린다. 승인하는 순간 값이 달라졌으면(다른 근무자가 먼저 고침) 다시 보여 준다 */
function renderProposal(p) {
  let shown;
  try { shown = Logic.describe(p.changes); } catch (e) { return aiMsg('', `바꿀 수 없는 내용입니다: ${esc(e.message)}`); }
  const why = p.reason || (p.changes[0] && p.changes[0].reason) || '';
  const m = aiMsg('', `<div class="proposal"><div class="head"><svg class="ic sm"><use href="#i-note"/></svg>변경 미리보기 — 승인 후에만 반영</div>
    ${shown.map((g) => `<div class="prow"><b><span class="st i">${esc(g.bld)}</span> ${esc(g.name)}</b>${g.rows.map((r) => `<span class="why">${esc(r.field)} <span class="old">${esc(r.from)}</span> → <b class="new">${esc(r.to)}</b></span>`).join('')}</div>`).join('')}
    ${p.warn ? `<div class="prow"><span class="why">⚠️ ${esc(p.warn)}</span></div>` : ''}${why ? `<div class="prow"><span class="why">사유: ${esc(why)}</span></div>` : ''}
    <div class="acts"><button class="btn filled" data-ok>승인하고 저장</button><button class="btn" data-no>취소</button></div></div>`);
  m.querySelector('[data-ok]').onclick = () => {
    try {
      if (JSON.stringify(Logic.describe(p.changes)) !== JSON.stringify(shown)) {
        m.remove(); aiMsg('', '그사이 값이 바뀌어 다시 계산했습니다. 확인하고 승인해 주세요.');
        const again = p.text ? Logic.parseCommand(p.text) : p;
        return again && again.kind === 'proposal' ? renderProposal(again) : aiMsg('', '다시 말씀해 주세요.');
      }
      const ids = Store.applyChanges(p.changes, { worker: W(), channel: 'ai', reason: why || null });
      const at = Store.now();
      const done = p.changes[0].entity === 'requests' && p.summary ? p.summary : shown.map((g) => `${g.name} — ${g.rows.map((r) => `${r.field} ${r.from} → ${r.to}`).join(', ')}`).join(' / ');
      const row = Store.find(p.changes[0].entity, p.changes[0].entityId);
      const mid = Store.addRow('messages', { bld: row && row.bld, type: 'done', author: W() || '관리자', text: done, meta: { detail: why, at }, ts: at }, { worker: W() });
      m.querySelector('.proposal').outerHTML = `<div class="okmsg">✅ <b>처리 완료</b> · ${esc(at.slice(11, 16))} ${W() ? '· ' + esc(W()) : ''}
        <div class="meta" style="margin-top:4px">완료보고가 톡에 기록됐습니다</div>
        <button class="btn" style="padding:3px 12px;font-size:11.5px;margin-top:6px" data-undo>↩ 취소</button></div>`;
      const ub = m.querySelector('[data-undo]');
      if (ub) ub.onclick = () => {
        const bad = []; ids.slice().reverse().forEach((id) => { try { Store.undo(id, W()); } catch (e) { bad.push(e.message); } });
        if (!bad.length) Store.delRow('messages', mid, { worker: W(), reason: '실행 취소' });
        ub.outerHTML = `<span class="meta">${bad.length ? esc(bad[0]) : '복원됨'}</span>`; refreshAll();
      };
      refreshAll();
      offerStock(p.changes.filter((c) => c.entity === 'requests' && c.field === 'stage' && c.newValue === 'done').map((c) => Store.find('requests', c.entityId)));
    } catch (e) { alert(e.message); }
  };
  m.querySelector('[data-no]').onclick = () => { m.querySelector('.proposal').outerHTML = '<div class="body" style="border:none;box-shadow:none;padding:6px 0;color:var(--dim)">취소됨</div>'; };
}

const HELP = `이렇게 말해보세요.
<ul class="blist">
<li>현황: "부족한 재고", "미반납 장비", "오늘 브리핑", "습득물"</li>
<li>자료: "린넨실 비번", "세미취사 층", "에어컨 코드" 등 등록된 자료 질문</li>
<li>객실 요청: "오크동 1204호 수건 2장 요청", "1204호 요청 완료", "남은 요청"</li>
<li>수정(관리자): "바스타올 30장 차감", "무전기 4번 배터리 불량", "1204호 아이폰 인계", "공지 초기화"</li>
</ul>`;

function needAdmin(runWhenAdmin) {
  if (state.chatMode === 'admin' && isAdmin()) { runWhenAdmin(); return true; }
  const m = aiMsg('', `이 요청은 <b>수정</b>이라 관리 모드에서만 실행됩니다.<div class="acts" style="display:flex;gap:8px;margin-top:8px"><button class="btn filled" data-go>관리 모드로 전환</button></div>`);
  m.querySelector('[data-go]').onclick = () => requestAdmin(() => { setMode('admin'); runWhenAdmin(); });
  return false;
}

/* 객실 요청 접수 미리보기 */
function renderNewRequest(p) {
  const m = aiMsg('', `<div class="proposal"><div class="head"><svg class="ic sm"><use href="#i-note"/></svg>요청 접수 미리보기</div>
    ${p.rows.map((r) => `<div class="prow"><b><span class="st i">${esc(Logic.bldLabel(r.bld))}</span> ${esc(Logic.reqText(r))}</b></div>`).join('')}
    <div class="acts"><button class="btn filled" data-ok>접수</button><button class="btn" data-no>취소</button></div></div>`);
  m.querySelector('[data-ok]').onclick = () => {
    try { p.rows.forEach((r) => addRequest(r, 'ai')); } catch (e) { return alert(e.message); }
    m.querySelector('.proposal').outerHTML = `<div class="okmsg">✅ <b>접수했습니다</b> · ${esc(p.rows.map(Logic.reqText).join(', '))}</div>`; refreshAll();
  };
  m.querySelector('[data-no]').onclick = () => { m.querySelector('.proposal').outerHTML = '<div class="body" style="border:none;box-shadow:none;padding:6px 0;color:var(--dim)">취소됨</div>'; };
}

function renderDelete(p) {
  // 무엇이 지워지는지 저장된 글로 보여 준다
  const list = p.ids.map((id) => Store.find(p.entity, id)).filter(Boolean);
  if (!list.length) return aiMsg('', '지울 항목을 찾지 못했습니다.');
  const line = (r) => `${r.type === 'notice' ? '[공지] ' : ''}${String(r.text || r.title || r.item || '(사진)').slice(0, 50)}`;
  const blds = [...new Set(list.map((r) => Logic.bldLabel(r.bld)))].join(', ');
  const m = aiMsg('', `<div class="proposal"><div class="head"><svg class="ic sm"><use href="#i-note"/></svg>삭제 미리보기 — 승인 후에만 반영</div>
    <div class="prow"><b><span class="st i">${esc(blds)}</span> 톡 ${list.length}건 삭제</b><span class="why">${list.slice(0, 5).map((r) => esc(line(r))).join('<br>')}${list.length > 5 ? `<br>외 ${list.length - 5}건` : ''}</span><span class="why">지우면 되돌릴 수 없습니다</span></div>
    <div class="acts"><button class="btn filled" data-ok>승인하고 삭제</button><button class="btn" data-no>취소</button></div></div>`);
  m.querySelector('[data-ok]').onclick = () => {
    list.forEach((r) => Store.delRow(p.entity, r.id, { worker: W(), reason: p.reason || '챗에서 삭제', channel: 'ai' }));
    m.querySelector('.proposal').outerHTML = `<div class="okmsg">✅ 톡 ${list.length}건 삭제 완료</div>`;
    refreshAll();
  };
  m.querySelector('[data-no]').onclick = () => { m.querySelector('.proposal').outerHTML = '<div class="body" style="border:none;box-shadow:none;padding:6px 0;color:var(--dim)">취소됨</div>'; };
}
/* 되묻기 — 고를 것이 있으면 눌러서 이어 간다 */
function renderClarify(p) {
  const c = p.candidates || [];
  const m = aiMsg('', `${esc(p.question)}${!c.length ? '' : c[0].send ? '<div class="picks" style="margin-top:10px">' + c.map((x, i) => `<button class="btn" data-pick="${i}">${esc(x.label)}</button>`).join('') + '</div>' : '<ul class="blist">' + c.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>'}`);
  m.querySelectorAll('[data-pick]').forEach((b) => b.onclick = () => send(c[Number(b.dataset.pick)].send));
}

async function send(text) {
  text = (text || $('#inp').value).trim(); if (!text) return;
  $('#inp').value = ''; addMsg(esc(text), 'm-user');

  const p = Logic.parseCommand(text);
  if (p) {
    if (p.kind === 'help') return aiMsg('', HELP);
    if (p.kind === 'proposal') return void needAdmin(() => renderProposal(p));
    if (p.kind === 'delete') return void needAdmin(() => renderDelete(p));
    if (p.kind === 'newRequest') return void needAdmin(() => renderNewRequest(p));
    if (p.kind === 'newNotice') return void needAdmin(() => {
      const mm = aiMsg('', `<div class="proposal"><div class="head">공지 등록 미리보기</div><div class="prow"><b><span class="st i">${esc(Logic.bldLabel(p.bld))}</span> ${esc(p.text)}</b></div>
        <div class="acts"><button class="btn filled" data-ok>등록</button><button class="btn" data-no>취소</button></div></div>`);
      mm.querySelector('[data-ok]').onclick = () => {
        Store.addRow('messages', { bld: p.bld, type: 'notice', author: W() || '관리자', text: p.text, ts: Store.now() }, { worker: W() });
        mm.querySelector('.proposal').outerHTML = '<div class="okmsg">✅ 공지가 톡에 등록됐습니다</div>'; refreshAll();
      };
      mm.querySelector('[data-no]').onclick = () => { mm.querySelector('.proposal').outerHTML = '<div class="body" style="border:none;box-shadow:none;padding:6px 0;color:var(--dim)">취소됨</div>'; };
    });
    if (p.kind === 'clarify') return void renderClarify(p);
  }

  const a = Logic.answer(text);
  if (a.kind === 'briefing') return briefingCard();
  if (!a.refused) {
    return aiMsg('', (a.customerText ? `<div class="dual"><div class="box cust"><span class="t">고객 안내용</span>${md(a.customerText)}</div><div class="box"><span class="t">내부 참고</span>${md(a.internalText)}</div></div>` : md(a.internalText)) + (a.conflict ? `<div class="conflict"><svg class="ic sm"><use href="#i-alert"/></svg><span>${esc(a.conflict)}</span></div>` : '') + citeChips(a.sources));
  }

  // 규칙으로 못 풀면 LLM에게 (설정된 경우)
  if (!AI.enabled()) return aiMsg('', `잘 이해하지 못했어요. ${HELP}<div class="meta" style="margin-top:6px">설정 ⚙에서 AI를 연결하면 자유로운 문장도 이해합니다.</div>`);
  const thinking = aiMsg('', thinkingDots);
  try {
    const r = await AI.ask(text, Logic.snapshot(text));
    thinking.remove();
    if (r.kind === 'propose' || r.kind === 'delete' || r.kind === 'request') {
      let ok; try { ok = Logic.checkAI(r); } catch (e) { return aiMsg('', `AI 제안을 적용할 수 없습니다: ${esc(e.message)}`); }
      const reason = String(r.reason || text).slice(0, 200);
      if (r.kind === 'request') return void needAdmin(() => renderNewRequest(ok));
      return void needAdmin(() => (r.kind === 'propose' ? renderProposal({ changes: ok.changes, reason }) : renderDelete({ ...ok, reason })));
    }
    aiMsg('', md(r.text || '답을 만들지 못했습니다.') + `<div class="meta" style="margin-top:6px">${esc(AI.providerName())}</div>`);
  } catch (e) {
    thinking.remove();
    aiMsg('', `AI 호출에 실패했습니다: ${esc(e.message)}<div class="meta" style="margin-top:6px">설정 ⚙에서 키와 제공사를 확인하세요.</div>`);
  }
}
$('#sendBtn').onclick = () => send();
$('#inp').addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
$$('#sugg button').forEach((b) => b.onclick = () => send(b.textContent));
$('#micBtn').onclick = () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return alert('이 브라우저는 음성 입력을 지원하지 않습니다.');
  const r = new SR(); r.lang = 'ko-KR'; $('#micBtn').classList.add('rec');
  r.onresult = (e) => { $('#inp').value = e.results[0][0].transcript; }; r.onend = () => $('#micBtn').classList.remove('rec'); r.onerror = () => $('#micBtn').classList.remove('rec'); r.start();
};

/* ── 챗 모드 (묻기/관리) ── */
function setMode(m) {
  state.chatMode = m;
  $('#mAsk').classList.toggle('on', m === 'ask');
  $('#mAdmin').classList.toggle('on', m === 'admin');
  $('#modeHint').textContent = m === 'admin' ? '관리 모드 — 자연어로 수정할 수 있어요' : '읽기 전용 — 자료·현황을 물어보세요';
}
$('#mAsk').onclick = () => setMode('ask');
$('#mAdmin').onclick = () => { if (isAdmin()) setMode('admin'); else requestAdmin(() => setMode('admin')); };
$('#inp').addEventListener('focus', () => { if (state.chatMode === 'admin' && !isAdmin()) setMode('ask'); });

function requestAdmin(onOk) {
  if (isAdmin()) return onOk();
  const u = me();
  sheet(`<h3>관리자 권한 필요</h3>
    <p class="meta">${u ? esc(u.name) + '님은 <b>근무자</b> 계정이라 수정할 수 없습니다. 관리자 계정으로 로그인하세요.' : '로그인이 필요합니다.'}</p>
    <div class="foot"><button class="btn" data-c>닫기</button><button class="btn filled" data-sw>다른 계정으로 로그인</button></div>`);
  $('#sheetBody [data-c]').onclick = closeSheet;
  $('#sheetBody [data-sw]').onclick = () => { Store.Auth.logout(); closeSheet(); showLogin(); };
}

/* ── 카운터 ── */
function renderCounters() {
  const b = Logic.statusBoard(), hand = othersHandovers();
  const defs = [['hand', '인계', hand.length, 'w'], ['req', '요청', b.openRequests.length, b.lateRequests.length ? 'd' : 'w'], ['short', '부족', b.shortage.length, 'd'], ['loan', '미반납', b.overdue.length, 'd'], ['lost', '기한임박', b.lostUrgent.length, 'w'], ['defect', '미처리 하자', b.staleDefects.length, 'w']].filter(([, , n]) => n > 0);
  $('#counters').innerHTML = defs.length ? defs.map(([k, l, n, c]) => `<button class="counter ${c} ${state.xp === k ? 'on' : ''}" data-x="${k}">${l}<span class="n">${n}</span></button>`).join('') : '<span class="counter k">이상 없음 ✓</span>';
  $$('#counters [data-x]').forEach((btn) => btn.onclick = () => toggleExpand(btn.dataset.x));
  if (state.xp && !defs.some(([k]) => k === state.xp)) { state.xp = null; $('#xp').classList.remove('open'); } else if (state.xp) fillExpand();
}
function toggleExpand(k) { state.xp = state.xp === k ? null : k; $('#xp').classList.toggle('open', !!state.xp); renderCounters(); }
function fillExpand() {
  const b = Logic.statusBoard(); const rows = [];
  if (state.xp === 'hand') othersHandovers().forEach((h) => rows.push([`${Logic.bldLabel(h.bld)} · ${h.author}`, esc((h.ts || '').slice(11, 16)), '보기', () => handoverSheet(h.id)]));
  if (state.xp === 'req') Logic.groupRequests(b.openRequests).forEach((g) => rows.push([`${g.room}호 ${g.text}`, ago(g.ts), g.stage === 'open' ? '가는 중' : '완료', () => reqEdit(() => stepRequests(g.ids, g.stage))]));
  if (state.xp === 'short') b.shortage.forEach((s) => rows.push([`${s.item} · ${s.location}`, `${s.qty}/${s.min}`, '보충', () => reqEdit(() => qtySheet(s))]));
  if (state.xp === 'loan') b.overdue.forEach((e) => rows.push([`${e.label} — ${e.borrower}`, Logic.daysSince(e.loanedAt) + '일', '반납', () => reqEdit(() => equipReturn(e))]));
  if (state.xp === 'lost') b.lostUrgent.forEach((l) => rows.push([`${l.desc} (${l.room || l.place})`, l.valuable ? '즉시' : 'D-' + Math.max(Logic.dday(l.deadline), 0), '인계', () => reqEdit(() => lostHandover(l))]));
  if (state.xp === 'defect') b.staleDefects.forEach((d) => rows.push([`${d.room} ${d.title}`, Logic.daysSince(d.updatedAt) + '일', '보기', () => { state.seg = 'defects'; go('data'); }]));
  $('#xpBody').innerHTML = rows.map(([t, v, a], i) => `<div class="xrow"><span>${esc(t)}</span><span class="v">${v}</span><button class="fix" data-i="${i}">${a} →</button></div>`).join('') || '<div class="xrow meta">항목 없음</div>';
  $$('#xpBody [data-i]').forEach((btn) => btn.onclick = () => rows[Number(btn.dataset.i)][3]());
}

/* 수정은 관리자만 */
function reqEdit(fn) { if (isAdmin()) fn(); else requestAdmin(fn); }

/* ── 빠른 처리 ── */
function equipReturn(eq) {
  sheet(`<h3>${esc(eq.label)} 반납</h3><div class="quote">대여자 ${esc(eq.borrower)} · ${esc(eq.loanedAt || '')}</div>
    <div class="foot"><button class="btn" data-c>취소</button><button class="btn filled" data-ok>반납 저장</button></div>`);
  $('#sheetBody [data-c]').onclick = closeSheet;
  $('#sheetBody [data-ok]').onclick = () => { Store.applyChanges([{ entity: 'equipment', entityId: eq.id, field: 'borrower', newValue: null, reason: '반납' }, { entity: 'equipment', entityId: eq.id, field: 'loanedAt', newValue: null, reason: '반납' }, { entity: 'equipment', entityId: eq.id, field: 'dueAt', newValue: null, reason: '반납' }], { worker: W() }); closeSheet(); refreshAll(); };
}
function lostHandover(l) {
  sheet(`<h3>습득물 인계 — ${esc(l.desc)}</h3><div class="quote">${esc(l.room || l.place || '')} · ${l.valuable ? '귀중품' : '일반'}</div>
    <div class="foot"><button class="btn" data-c>취소</button><button class="btn filled" data-ok>상황실 인계</button></div>`);
  $('#sheetBody [data-c]').onclick = closeSheet;
  $('#sheetBody [data-ok]').onclick = () => { Store.applyChanges([{ entity: 'lost', entityId: l.id, field: 'status', newValue: 'handed_over', reason: '인계' }, { entity: 'lost', entityId: l.id, field: 'handedAt', newValue: Store.now(), reason: '인계' }], { worker: W() }); closeSheet(); refreshAll(); };
}
function qtySheet(s) {
  let val = s.qty;
  sheet(`<h3>${esc(s.item)} <span class="meta">· ${esc(s.location)}</span></h3><div class="diffline" id="qd"></div>
    <div class="stepper"><button data-d="-10">−10</button><button data-d="-1">−</button><div class="val"><span id="qv">${val}</span><small>${Logic.tracked(s) ? '최소 ' + s.min : '정량 없음'}</small></div><button data-d="1">＋</button><button data-d="10">＋10</button></div>
    <label>사유</label><input type="text" id="qr" placeholder="예: 세탁 입고, 객실 지급">
    <div class="foot"><button class="btn" data-c>취소</button><button class="btn filled" data-ok>승인하고 저장</button></div>`);
  const upd = () => { $('#qv').textContent = val; $('#qd').innerHTML = val === s.qty ? '<span class="meta">변경 없음</span>' : `<span class="old">${s.qty}</span> → <span class="new">${val}</span>${Logic.tracked(s) && val < s.min ? ' · ⚠️ 최소 미만' : ''}`; };
  upd();
  $$('#sheetBody [data-d]').forEach((btn) => btn.onclick = () => { val = Math.max(0, val + Number(btn.dataset.d)); upd(); });
  $('#sheetBody [data-c]').onclick = closeSheet;
  $('#sheetBody [data-ok]').onclick = () => {
    // 창을 열어 둔 사이 다른 근무자가 고쳤으면 그 값에서 늘린 만큼·줄인 만큼만 반영한다
    const cur = Store.find('stock', s.id), base = s.qty;
    if (!cur) { closeSheet(); refreshAll(); return alert('이미 삭제된 품목입니다.'); }
    if (val !== base) Store.applyChanges([{ entity: 'stock', entityId: s.id, field: 'qty', newValue: Math.max(0, cur.qty + (val - base)), reason: $('#qr').value.trim() || null }], { worker: W() });
    closeSheet(); refreshAll();
  };
}

/* 수정 흔적: 최근 수정 시각 · 수정자 */
function stamp(r) {
  if (!r || !r.updatedAt) return '';
  const t = String(r.updatedAt).slice(5, 16).replace('-', '/');
  return `<span class="editstamp">✎ ${esc(t)}${r.updatedBy ? ' · ' + esc(r.updatedBy) : ''}</span>`;
}

/* ── 데이터 ── */
function renderData() {
  $$('#seg button').forEach((b) => b.classList.toggle('on', b.dataset.c === state.seg));
  const host = $('#dataHost'), q = state.q.trim(), hit = (t) => !q || t.includes(q);
  let html = '';
  if (state.seg === 'requests') {
    html += `<div class="fabrow"><button class="btn filled" id="reqAdd"><svg class="ic sm"><use href="#i-add"/></svg> 요청 접수</button></div>`;
    const open = Logic.statusBoard().openRequests, today = Store.inBld('requests').filter((r) => (r.stage === 'done' || r.stage === 'canceled') && (r.doneAt || '').startsWith(Store.today())).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
    html += Logic.groupRequests(open).map((g) => { const late = Logic.minsSince(g.ts) >= Logic.LATE_MIN, ids = esc(g.ids.join(',')); return `<div class="rowitem ${late ? 'alarm' : ''}"><button class="bodyc" data-reqo="${ids}"><div class="tit">${esc(g.room)}호 <span class="st ${g.stage === 'doing' ? 'w' : 'i'}">${Logic.REQ_KO[g.stage]}</span></div><div class="reqi">${esc(g.text)}</div><div class="sub">${esc(ago(g.ts))}${g.assignee ? ' · ' + esc(g.assignee) : ''}${g.note ? ' · ' + esc(g.note) : ''}</div></button><button class="act" data-req="${ids}" data-st="${g.stage}">${g.stage === 'open' ? '가는 중' : '완료'}</button></div>`; }).join('') || `<div class="empty">${bldName()}에 남은 요청이 없습니다.</div>`;
    if (today.length) html += `<details class="donebox"><summary>오늘 끝난 요청 ${today.length}</summary>${today.map((r) => `<div class="xrow"><span>${esc(Logic.reqText(r))}${r.stage === 'canceled' ? ' <span class="st d">취소</span>' : ''}</span><span class="v">${esc((r.doneAt || '').slice(11, 16))} ${esc(r.assignee || '')}</span></div>`).join('')}</details>`;
  }
  if (state.seg === 'stock') {
    html += `<div class="toolrow"><div class="search"><input id="dq" value="${esc(q)}" placeholder="품목·위치 검색"></div><button class="pill ${state.shortOnly ? 'st i' : ''}" id="shortT" style="border:1px solid var(--line);border-radius:999px;padding:7px 14px;font-weight:600;font-size:12.5px">부족만</button>${isAdmin() ? '<button class="act" id="stockAdd" style="border:1px solid var(--accent-line)">＋ 품목</button>' : ''}</div>`;
    const rows = Store.inBld('stock').filter((s) => hit(s.item + s.location)).filter((s) => !state.shortOnly || (Logic.tracked(s) && s.qty < s.min));
    html += rows.map((s) => {
      const tk = Logic.tracked(s), cls = tk && s.qty < s.min ? 'alarm' : tk && s.qty < s.min * 1.2 ? 'warn2' : '';
      const st = !tk ? '' : s.qty < s.min ? '<span class="st d">부족</span>' : s.qty < s.min * 1.2 ? '<span class="st w">주의</span>' : '<span class="st k">정상</span>';
      return `<div class="rowitem ${cls}"><div class="bodyc"><div class="tit">${esc(s.item)} ${st}</div><div class="sub">${esc(s.location)}${s.note ? ' · ' + esc(s.note) : ''}${stamp(s)}</div></div><div class="qty">${esc(s.qty)}${tk ? `<small>/${esc(s.min)}</small>` : ''}</div><button class="act" data-qty="${esc(s.id)}">수정</button></div>`;
    }).join('') || `<div class="empty">${bldName()}에 등록된 재고가 없습니다.${isAdmin() ? '' : ' 관리 모드에서 추가할 수 있어요.'}</div>`;
  }
  if (state.seg === 'equipment') {
    const grid = state.equipView === 'grid';
    html += `<div class="toolrow"><div class="search"><input id="dq" value="${esc(q)}" placeholder="번호·대여자 검색"></div>
      <button class="pill ${grid ? 'st i' : ''}" id="eqView" style="border:1px solid var(--line);border-radius:999px;padding:7px 14px;font-weight:600;font-size:12.5px">${grid ? '목록' : '격자'}</button>${isAdmin() ? '<button class="act" id="eqAdd" style="border:1px solid var(--accent-line)">＋ 장비</button>' : ''}</div>`;
    // 등록 순이 아니라 번호 순으로 — "무전기 10번"이 "무전기 9번"보다 뒤에 오도록 숫자를 숫자로 비교한다
    const num = (s) => { const m = String(s).match(/\d+/); return m ? Number(m[0]) : Infinity; };
    const base = (s) => String(s).replace(/\d+/g, '').trim();
    const rows = Store.inBld('equipment').filter((e) => hit(e.label + (e.borrower || '') + eqKindKo(e.kind)))
      .slice().sort((a, b) => base(a.label).localeCompare(base(b.label), 'ko') || (num(a.label) - num(b.label)) || String(a.label).localeCompare(String(b.label), 'ko'));
    const tone = (e) => (e.borrower && e.dueAt && e.dueAt < Store.now()) || e.condition !== 'ok' ? 'alarm' : e.battery === 'bad' ? 'warn2' : e.borrower ? 'warn2' : '';
    if (!rows.length) {
      html += `<div class="empty">${bldName()}에 등록된 장비가 없습니다.${isAdmin() ? ' 위 <b>＋ 장비</b>로 무전기 번호를 한 번에 등록할 수 있어요.' : ' 관리 모드에서 추가할 수 있어요.'}</div>`;
    } else if (grid) {
      html += `<div class="eqgrid">${rows.map((e) => {
        const overdue = e.borrower && e.dueAt && e.dueAt < Store.now();
        return `<button class="eqcell ${tone(e)}" data-eq="${e.id}"><b>${esc(e.label)}</b><span class="k">${e.condition !== 'ok' ? COND_KO[e.condition][0] : overdue ? '미반납' : e.borrower ? esc(e.borrower) : '보관중'}</span><i class="b ${(BATT_KO[e.battery] || [, 'k'])[1]}"></i></button>`;
      }).join('')}</div>`;
    } else {
      html += rows.map((e) => {
        const [bk, bc] = BATT_KO[e.battery] || [e.battery, 'k'], [ck, cc] = COND_KO[e.condition] || [e.condition, 'k'];
        const overdue = e.borrower && e.dueAt && e.dueAt < Store.now();
        return `<div class="rowitem ${tone(e)}"><div class="bodyc"><div class="tit">${esc(e.label)} <span class="st ${bc}">배터리 ${bk}</span> <span class="st ${cc}">${ck}</span>${overdue ? ' <span class="st d">미반납</span>' : ''}</div><div class="sub">${e.kind ? eqKindKo(e.kind) + ' · ' : ''}${e.borrower ? esc(e.borrower) + ' · ' + esc(e.loanedAt || '') : '보관중'}${e.note ? ' · ' + esc(e.note) : ''}${stamp(e)}</div></div><button class="act" data-eq="${e.id}">관리</button></div>`;
      }).join('');
    }
  }
  if (state.seg === 'lost') {
    html += `<div class="fabrow"><button class="btn filled" id="lostAdd"><svg class="ic sm"><use href="#i-add"/></svg> 습득물 등록</button></div>`;
    const rows = Store.inBld('lost').filter((l) => hit(l.desc + (l.room || '') + (l.place || '')));
    html += rows.map((l) => { const dd = Logic.dday(l.deadline), stored = l.status === 'stored'; return `<div class="rowitem ${stored && (l.valuable || dd <= 2) ? 'alarm' : stored && dd <= 5 ? 'warn2' : ''}"><div class="bodyc"><div class="tit">${esc(l.desc)} ${l.valuable ? '<span class="st d">귀중품</span>' : ''} ${stored ? '<span class="st w">보관중</span>' : '<span class="st k">인계 완료</span>'}</div><div class="sub">${esc(l.room || l.place || '')} · ${esc((l.foundAt || '').slice(5, 16))}${stored ? ` · ${l.valuable ? '즉시 인계' : 'D-' + Math.max(dd, 0)}` : ''}${stamp(l)}</div></div>${Photo.thumb(l.fileIds)}${stored ? `<button class="act" data-lost="${l.id}">인계</button>` : ''}</div>`; }).join('') || `<div class="empty">습득물이 없습니다.</div>`;
  }
  if (state.seg === 'defects') {
    html += `<div class="fabrow"><button class="btn filled" id="defAdd"><svg class="ic sm"><use href="#i-add"/></svg> 하자 접수</button></div>`;
    const rows = Store.inBld('defects');
    html += rows.map((f) => { const idx = Logic.STAGES.indexOf(f.stage), stale = f.stage === 'transferred' && Logic.daysSince(f.updatedAt) >= 2, next = Logic.STAGES[idx + 1]; return `<div class="rowitem ${stale ? 'alarm' : f.stage !== 'done' && idx >= 2 ? 'warn2' : ''}"><div class="bodyc"><div class="tit">${esc(f.room || '')} ${esc(f.title)} <span class="st ${f.stage === 'done' ? 'k' : stale ? 'd' : idx >= 2 ? 'w' : 'i'}">${Logic.STAGE_KO[f.stage]}${stale ? ' · ' + Logic.daysSince(f.updatedAt) + '일' : ''}</span></div><div class="sub">${esc(f.detail || '')}${f.assignee ? ' · ' + esc(f.assignee) : ''}${stamp(f)}</div><div class="stage">${Logic.STAGES.slice(1).map((s, i) => `<i class="${i < idx ? 'done' : ''}"></i>`).join('')}</div></div>${Photo.thumb(f.fileIds)}${next ? `<button class="act" data-def="${f.id}" data-next="${next}">→ ${Logic.STAGE_KO[next]}</button>` : ''}</div>`; }).join('') || `<div class="empty">진행 중 하자가 없습니다.</div>`;
  }
  host.innerHTML = html;
  const dq = $('#dq'); if (dq) dq.oninput = () => { state.q = dq.value; renderData(); setTimeout(() => { const x = $('#dq'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }); };
  const stt = $('#shortT'); if (stt) stt.onclick = () => { state.shortOnly = !state.shortOnly; renderData(); };
  const ev = $('#eqView'); if (ev) ev.onclick = () => { state.equipView = state.equipView === 'grid' ? 'list' : 'grid'; localStorage.setItem('hos.equipView', state.equipView); renderData(); };
  const ea = $('#eqAdd'); if (ea) ea.onclick = () => reqEdit(equipAddSheet);
  Photo.bindThumbs(host); Photo.hydrate(host);
  $$('#dataHost [data-req]').forEach((b) => b.onclick = () => reqEdit(() => stepRequests(b.dataset.req.split(','), b.dataset.st)));
  $$('#dataHost [data-reqo]').forEach((b) => b.onclick = () => requestSheet(b.dataset.reqo.split(',')));
  const ra = $('#reqAdd'); if (ra) ra.onclick = () => reqEdit(requestAddSheet);
  $$('#dataHost [data-qty]').forEach((b) => b.onclick = () => reqEdit(() => qtySheet(Store.find('stock', b.dataset.qty))));
  $$('#dataHost [data-lost]').forEach((b) => b.onclick = () => reqEdit(() => lostHandover(Store.find('lost', b.dataset.lost))));
  $$('#dataHost [data-eq]').forEach((b) => b.onclick = () => reqEdit(() => equipSheet(Store.find('equipment', b.dataset.eq))));
  $$('#dataHost [data-def]').forEach((b) => b.onclick = () => reqEdit(() => { Store.applyChanges([{ entity: 'defects', entityId: b.dataset.def, field: 'stage', newValue: b.dataset.next, reason: '단계 진행' }], { worker: W() }); refreshAll(); }));
  const la = $('#lostAdd'); if (la) la.onclick = () => reqEdit(lostAddSheet);
  const da = $('#defAdd'); if (da) da.onclick = () => reqEdit(defectAddSheet);
  const sa = $('#stockAdd'); if (sa) sa.onclick = stockAddSheet;
  renderSources();
}
/* 반납 기한 — 그날 23:59까지. 밤에 빌리면 자정에 바로 '미반납'이 되므로 빌린 때부터 12시간은 준다 */
function loanDue() { const end = Store.today() + ' 23:59:00', half = Store.days(0.5); return half > end ? half : end; }
function equipSheet(e) {
  sheet(`<h3>${esc(e.label)} <span class="meta">· ${esc(eqKindKo(e.kind))}</span></h3>
    <label>배터리</label><select id="eqB">${['ok', 'low', 'bad'].map((v) => `<option value="${v}" ${v === e.battery ? 'selected' : ''}>${BATT_KO[v][0]}</option>`).join('')}</select>
    <label>상태</label><select id="eqC">${['ok', 'broken', 'lost'].map((v) => `<option value="${v}" ${v === e.condition ? 'selected' : ''}>${COND_KO[v][0]}</option>`).join('')}</select>
    <label>비고</label><input type="text" id="eqN" value="${esc(e.note || '')}">
    <div class="foot">${e.borrower ? `<button class="btn danger" data-ret>반납 (${esc(e.borrower)})</button>` : `<button class="btn" data-loan>대여 (${esc(W() || '나')})</button>`}<button class="btn filled" data-ok>저장</button></div>
    ${isAdmin() ? '<div class="foot" style="margin-top:8px"><button class="btn danger" data-del>이 장비 삭제</button></div>' : ''}`);
  const r = $('#sheetBody [data-ret]'); if (r) r.onclick = () => { closeSheet(); equipReturn(e); };
  const dl = $('#sheetBody [data-del]');
  if (dl) dl.onclick = () => {
    if (e.borrower && !confirm(`${e.borrower} 대여 중입니다. 그래도 삭제할까요?`)) return;
    if (!confirm(`${e.label}을(를) 목록에서 지웁니다. 되돌릴 수 없습니다.`)) return;
    Store.delRow('equipment', e.id, { worker: W(), reason: '장비 삭제' }); closeSheet(); refreshAll();
  };
  const lo = $('#sheetBody [data-loan]'); if (lo) lo.onclick = () => needName(() => { Store.applyChanges([{ entity: 'equipment', entityId: e.id, field: 'borrower', newValue: Store.worker, reason: '대여' }, { entity: 'equipment', entityId: e.id, field: 'loanedAt', newValue: Store.now(), reason: '대여' }, { entity: 'equipment', entityId: e.id, field: 'dueAt', newValue: loanDue(), reason: '대여' }], { worker: W() }); closeSheet(); refreshAll(); });
  $('#sheetBody [data-ok]').onclick = () => { const ch = []; if ($('#eqB').value !== e.battery) ch.push({ entity: 'equipment', entityId: e.id, field: 'battery', newValue: $('#eqB').value }); if ($('#eqC').value !== e.condition) ch.push({ entity: 'equipment', entityId: e.id, field: 'condition', newValue: $('#eqC').value }); if ($('#eqN').value !== (e.note || '')) ch.push({ entity: 'equipment', entityId: e.id, field: 'note', newValue: $('#eqN').value }); if (ch.length) Store.applyChanges(ch.map((c) => ({ ...c, reason: '장비 관리' })), { worker: W() }); closeSheet(); refreshAll(); };
}
/* 장비 등록 — 무전기는 보통 번호로 여러 대를 한꺼번에 들인다.
   낱개 등록만 있으면 20대를 스무 번 입력해야 해서, 번호 범위 일괄 등록을 기본으로 뒀다. */
function equipAddSheet() {
  sheet(`<h3>장비 등록 <span class="meta">· ${esc(bldName())}</span></h3>
    <label>종류</label><select id="eqK">${EQ_KINDS.map(([v, k]) => `<option value="${v}">${k}</option>`).join('')}</select>
    <div class="checkrow"><input type="checkbox" id="eqBulk" checked><label for="eqBulk" style="margin:0;font-size:13.5px;color:var(--text)">번호로 여러 대 한 번에</label></div>
    <div id="eqOne" class="hide"><label>이름 *</label><input type="text" id="eqL" placeholder="예: 무전기 7번"></div>
    <div id="eqMany">
      <label>이름 형식</label><input type="text" id="eqP" value="무전기" placeholder="예: 무전기">
      <div class="rangerow"><div><label>시작 번호</label><input type="number" id="eqF" value="1" min="0"></div><div><label>끝 번호</label><input type="number" id="eqT" value="10" min="0"></div></div>
      <div class="quote" id="eqPrev"></div>
    </div>
    <label>배터리</label><select id="eqB2">${['ok', 'low', 'bad'].map((v) => `<option value="${v}">${BATT_KO[v][0]}</option>`).join('')}</select>
    <label>비고</label><input type="text" id="eqN2" placeholder="예: 상황실 충전기 보관">
    <div class="foot"><button class="btn" data-c>취소</button><button class="btn filled" data-ok>등록</button></div>`);
  const bulk = () => $('#eqBulk').checked;
  const names = () => {
    if (!bulk()) { const v = $('#eqL').value.trim(); return v ? [v] : []; }
    const p = $('#eqP').value.trim() || '장비';
    let f = Math.max(0, Number($('#eqF').value) || 0), t = Math.max(0, Number($('#eqT').value) || 0);
    if (t < f) [f, t] = [t, f];
    if (t - f >= 100) t = f + 99;                       // 오타로 1~9999를 넣는 사고 방지
    const out = []; for (let i = f; i <= t; i++) out.push(`${p} ${i}번`);
    return out;
  };
  const sync = () => {
    $('#eqOne').classList.toggle('hide', bulk());
    $('#eqMany').classList.toggle('hide', !bulk());
    if (bulk()) { const n = names(); $('#eqPrev').textContent = n.length ? `${n.length}대 — ${n[0]} … ${n[n.length - 1]}` : '번호를 확인하세요'; }
  };
  ['#eqBulk', '#eqP', '#eqF', '#eqT'].forEach((s) => { const el = $(s); el.oninput = sync; el.onchange = sync; });
  $('#eqK').onchange = () => { const k = $('#eqK').value; $('#eqP').value = eqKindKo(k) === '기타' ? '' : eqKindKo(k); sync(); };
  sync();
  $('#sheetBody [data-c]').onclick = closeSheet;
  $('#sheetBody [data-ok]').onclick = () => {
    const list = names();
    if (!list.length) return alert('이름을 입력하세요');
    const exist = new Set(Store.inBld('equipment').map((e) => e.label));
    const dup = list.filter((n) => exist.has(n));
    const add = list.filter((n) => !exist.has(n));
    if (!add.length) return alert('이미 등록된 이름입니다: ' + dup.join(', '));
    if (dup.length && !confirm(`이미 있는 ${dup.length}대는 건너뜁니다.\n${add.length}대를 등록할까요?`)) return;
    const kind = $('#eqK').value, battery = $('#eqB2').value, note = $('#eqN2').value.trim();
    add.forEach((label) => Store.addRow('equipment', { label, kind, battery, condition: 'ok', borrower: null, loanedAt: null, dueAt: null, note }, { worker: W(), reason: '장비 등록' }));
    closeSheet(); refreshAll();
    if (window.Nav) Nav.toast(`${add.length}대 등록했습니다`);
  };
}
function stockAddSheet() {
  sheet(`<h3>재고 품목 추가 <span class="meta">· ${esc(bldName())}</span></h3>
    <label>품목명 *</label><input type="text" id="si" placeholder="예: 바스타올">
    <label>위치</label><input type="text" id="sl" placeholder="예: 3F 린넨실">
    <label>현재 수량</label><input type="number" id="sq" value="0">
    <div class="checkrow"><input type="checkbox" id="strk"><label for="strk" style="margin:0;font-size:13.5px;color:var(--text)">최소 기준 정하기 (수건처럼 정량이 없으면 체크 해제)</label></div>
    <div id="minwrap" class="hide"><label>최소 기준</label><input type="number" id="sm" value="0"></div>
    <div class="foot"><button class="btn" data-c>취소</button><button class="btn filled" data-ok>추가</button></div>`);
  $('#strk').onchange = () => $('#minwrap').classList.toggle('hide', !$('#strk').checked);
  $('#sheetBody [data-c]').onclick = closeSheet;
  $('#sheetBody [data-ok]').onclick = () => { const item = $('#si').value.trim(); if (!item) return alert('품목명을 입력하세요'); Store.addRow('stock', { item, location: $('#sl').value.trim(), category: 'etc', qty: Math.max(0, Math.trunc(Number($('#sq').value) || 0)), min: $('#strk').checked ? Math.max(0, Math.trunc(Number($('#sm').value) || 0)) : null, note: '' }, { worker: W() }); closeSheet(); refreshAll(); };
}
function lostAddSheet() {
  sheet(`<h3>습득물 등록 <span class="meta">· ${esc(bldName())}</span></h3>
    <label>품목 *</label><input type="text" id="lfD" placeholder="예: 아이폰 15">
    <label>객실</label><input type="text" id="lfR" placeholder="예: 1204호"><label>발견 위치</label><input type="text" id="lfP" placeholder="예: 침대 밑">
    <div class="checkrow"><input type="checkbox" id="lfV"><label for="lfV" style="margin:0;font-size:13.5px;color:var(--text)">귀중품 (즉시 인계)</label></div>
    <label>비고</label><input type="text" id="lfN" placeholder="보관함 번호 등">
    <label>사진</label><div id="lfPhoto"></div>
    <div class="foot"><button class="btn" data-c>취소</button><button class="btn filled" data-ok>등록</button></div>`);
  const pf = Photo.field($('#lfPhoto'), { limit: 4 });
  $('#sheetBody [data-c]').onclick = closeSheet;
  $('#sheetBody [data-ok]').onclick = () => { const desc = $('#lfD').value.trim(); if (!desc) return alert('품목을 입력하세요'); const fileIds = Photo.save(pf.values(), W()); Store.addRow('lost', { foundAt: Store.now(), room: $('#lfR').value.trim(), place: $('#lfP').value.trim(), desc, valuable: $('#lfV').checked, status: 'stored', handedAt: null, deadline: Store.days(30), reporter: W(), note: $('#lfN').value.trim(), fileIds }, { worker: W() }); closeSheet(); refreshAll(); };
}
function defectAddSheet() {
  sheet(`<h3>하자 접수 <span class="meta">· ${esc(bldName())}</span></h3>
    <label>객실 *</label><input type="text" id="dfR" placeholder="예: 1503호"><label>제목 *</label><input type="text" id="dfT" placeholder="예: 샤워부스 누수"><label>상세</label><textarea id="dfD" rows="3"></textarea>
    <label>사진 <span class="meta">· 시설 파손은 사진을 함께 남깁니다</span></label><div id="dfPhoto"></div>
    <div class="foot"><button class="btn" data-c>취소</button><button class="btn filled" data-ok>접수</button></div>`);
  const pf = Photo.field($('#dfPhoto'), { limit: 4 });
  $('#sheetBody [data-c]').onclick = closeSheet;
  $('#sheetBody [data-ok]').onclick = () => { const t = $('#dfT').value.trim(); if (!t) return alert('제목을 입력하세요'); const fileIds = Photo.save(pf.values(), W()); Store.addRow('defects', { room: $('#dfR').value.trim(), title: t, detail: $('#dfD').value.trim(), stage: 'reported', assignee: W(), createdAt: Store.now(), fileIds }, { worker: W() }); closeSheet(); refreshAll(); };
}
/* ── 객실 요청 ── */
const REQ_ITEMS = [['수건', '장'], ['베개', '개'], ['이불', '채'], ['생수', '병'], ['휴지', '개'], ['슬리퍼', '켤레']];
const ago = Logic.ago;
function addRequest(r, channel) {
  return Store.addRow('requests', { bld: r.bld, room: r.room, item: r.item, qty: r.qty, unit: r.unit || '', note: r.note || '', stage: 'open', by: W(), assignee: null, ts: Store.now(), doneAt: null }, { worker: W(), channel });
}
function requestAddSheet() {
  // 자주 부탁받는 것은 누르면 하나씩 늘어난다. 전에 직접 적은 품목도 다음부터 목록에 나온다
  const past = [...new Set((db().requests || []).map((r) => r.item))].filter((i) => !REQ_ITEMS.some(([n]) => n === i)).slice(0, 6);
  const items = [...REQ_ITEMS, ...past.map((i) => [i, ((db().requests || []).find((r) => r.item === i) || {}).unit || ''])], pick = new Map();
  sheet(`<h3>요청 접수 <span class="meta">· ${esc(bldName())}</span></h3>
    <label>객실</label><input type="text" id="rqR" inputmode="numeric" maxlength="4" placeholder="1204">
    <label>품목</label><div class="picks" id="rqI"></div>
    <input type="text" id="rqX" placeholder="그 밖의 것" maxlength="60" style="margin-top:8px">
    <label>메모</label><input type="text" id="rqN" maxlength="300">
    <div id="rqE" class="meta" style="color:var(--danger);min-height:16px;margin-top:6px"></div>
    <div class="foot"><button class="btn" data-c>취소</button><button class="btn filled" data-ok>접수</button></div>`);
  $('#rqR').oninput = $('#rqX').oninput = () => { $('#rqE').textContent = ''; };
  const draw = () => {
    $('#rqE').textContent = '';
    $('#rqI').innerHTML = items.map(([n], i) => { const q = pick.get(i) || 0; return `<span class="pick ${q ? 'on' : ''}"><button data-p="${i}">${esc(n)}${q ? ` <b>${q}</b>` : ''}</button>${q ? `<button data-m="${i}" aria-label="${esc(n)} 줄이기">−</button>` : ''}</span>`; }).join('');
    $$('#rqI [data-p]').forEach((b) => b.onclick = () => { const i = +b.dataset.p; pick.set(i, Math.min(99, (pick.get(i) || 0) + 1)); draw(); });
    $$('#rqI [data-m]').forEach((b) => b.onclick = () => { const i = +b.dataset.m; pick.set(i, Math.max(0, pick.get(i) - 1)); draw(); });
  };
  draw();
  $('#sheetBody [data-c]').onclick = closeSheet;
  $('#sheetBody [data-ok]').onclick = () => {
    const room = Logic.roomNo($('#rqR').value), note = $('#rqN').value.trim(), extra = $('#rqX').value.trim();
    const rows = items.map(([item, unit], i) => ({ item, unit, qty: pick.get(i) || 0 })).filter((x) => x.qty);
    if (extra) { const q = Logic.requestItems(extra).filter((x) => x.item); rows.push(...(q.length ? q : [{ item: extra, qty: 1, unit: '' }])); }
    if (!room) return void ($('#rqE').textContent = '객실 번호를 적어 주세요');
    if (!rows.length) return void ($('#rqE').textContent = '품목을 골라 주세요');
    try { rows.map((r) => Logic.cleanRequest({ bld: Store.bld, room, item: r.item, qty: r.qty, unit: r.unit })).forEach((r) => addRequest({ ...r, note })); }
    catch (e) { return void ($('#rqE').textContent = e.message); }
    closeSheet(); refreshAll();
  };
}
function setRequests(ids, stage) {
  const list = ids.map((id) => Store.find('requests', id)).filter((r) => r && (r.stage === 'open' || r.stage === 'doing'));   // 다른 기기에서 먼저 끝낸 것은 그대로 둔다
  if (!list.length) return refreshAll();
  const end = stage === 'done' || stage === 'canceled', at = Store.now();
  Store.applyChanges(list.flatMap((r) => {
    const C = (field, newValue) => ({ entity: 'requests', entityId: r.id, field, newValue });
    return [C('stage', stage), ...(stage === 'open' ? [C('assignee', null)] : stage === 'doing' || !r.assignee ? [C('assignee', W())] : []), ...(end ? [C('doneAt', at)] : [])];
  }), { worker: W() });
  refreshAll();
  if (stage === 'done') offerStock(list);
}
/* 접수 → 가는 중 → 완료 */
const stepRequests = (ids, stage) => needName(() => setRequests(ids, stage === 'open' ? 'doing' : 'done'));
function requestSheet(ids) {
  const list = ids.map((id) => Store.find('requests', id)).filter(Boolean); if (!list.length) return refreshAll();
  const on = new Set(list.map((r) => r.id)), a = list[0], notes = [...new Set(list.map((r) => r.note).filter(Boolean))];
  sheet(`<h3>${esc(a.room)}호 <span class="meta">· ${esc(Logic.bldLabel(a.bld))}</span></h3>
    <div class="picks" id="rqP" style="margin-bottom:10px"></div>
    <div class="quote">${esc((a.ts || '').slice(5, 16))} ${esc(a.by || '')} 접수${a.assignee ? `<br>${esc(a.assignee)} 담당` : ''}${notes.map((n) => `<br>${esc(n)}`).join('')}</div>
    <div class="foot"><button class="btn danger" data-x>요청 취소</button>${a.stage === 'doing' ? '<button class="btn" data-b>담당 해제</button>' : ''}<button class="btn filled" data-d>완료</button></div>`);
  // 여러 개면 눌러서 뺄 수 있다 — 하나만 먼저 전달했을 때
  const draw = () => {
    $('#rqP').innerHTML = list.map((r) => `<span class="pick ${on.has(r.id) ? 'on' : ''}"><button data-i="${esc(r.id)}" aria-pressed="${on.has(r.id)}">${esc(Logic.itemText(r))}</button></span>`).join('');
    $$('#rqP [data-i]').forEach((b) => b.onclick = () => { if (list.length < 2) return; const id = b.dataset.i; if (on.has(id)) on.delete(id); else on.add(id); draw(); });
    $$('#sheetBody .foot .btn').forEach((b) => { b.disabled = !on.size; });
  };
  draw();
  const act = (sel, stage) => { const b = $('#sheetBody ' + sel); if (b) b.onclick = () => { closeSheet(); reqEdit(() => (stage === 'done' ? needName(() => setRequests([...on], stage)) : setRequests([...on], stage))); }; };
  act('[data-x]', 'canceled'); act('[data-b]', 'open'); act('[data-d]', 'done');
}
/* 완료한 요청만큼 재고를 뺄지 묻는다 — 고르지 않으면 아무것도 바꾸지 않는다 */
function offerStock(list) {
  const queue = (list || []).filter((r) => r && Logic.stockFor(r).length);
  const next = () => {
    const r = queue.shift(); if (!r) return;
    sheet(`<h3>재고에서 ${esc(r.item)} ${esc(r.qty)}${esc(r.unit || '개')} 뺄까요?</h3><div class="bldlist">${Logic.stockFor(r).slice(0, 6).map((s) => `<button data-s="${esc(s.id)}">${esc(s.item)}<span class="cnt">${esc(s.location || '')} · ${esc(s.qty)} → ${esc(s.qty - r.qty)}</span></button>`).join('')}</div>
      <div class="foot"><button class="btn" data-c style="width:100%">빼지 않기</button></div>`);
    $('#sheetBody [data-c]').onclick = () => { closeSheet(); next(); };
    $$('#sheetBody [data-s]').forEach((b) => b.onclick = () => {
      const s = Store.find('stock', b.dataset.s); closeSheet();
      if (!s || s.qty < r.qty) alert('그사이 재고가 바뀌었습니다. 재고에서 확인해 주세요.');
      else Store.applyChanges([{ entity: 'stock', entityId: s.id, field: 'qty', newValue: s.qty - r.qty, reason: `${Logic.reqText(r)} 전달` }], { worker: W() });
      refreshAll(); next();
    });
  };
  next();
}

/* ── 근무 인계 ── */
const HAND_KO = { request: '요청', lost: '습득물', defect: '하자', loan: '미반납', broken: '장비', stock: '부족', memo: '전달' };
const othersHandovers = () => Logic.pendingHandovers().filter((h) => !Store.worker || h.author !== Store.worker);
function handoverBody(h) {
  const li = (it) => { const o = Logic.handoverOpen(it); return `<li class="${o ? '' : 'off'}"><span class="tag">${HAND_KO[it.k] || ''}</span><span>${esc(it.text)}</span>${o ? '' : '<span class="st k">끝남</span>'}</li>`; };
  return `${h.note ? `<div class="quote handnote">${esc(h.note)}</div>` : ''}${(h.items || []).length ? `<ul class="blist">${h.items.map(li).join('')}</ul>` : h.note ? '' : '<p class="meta">남은 일이 없습니다.</p>'}`;
}
const handTitle = (h) => `${Logic.bldLabel(h.bld)} 인계 · ${h.author} ${(h.ts || '').slice(5, 16)}`;
function ackHandover(id) {
  needName(() => {
    const h = Store.find('handovers', id);
    if (h && !h.ackAt) Store.applyChanges([{ entity: 'handovers', entityId: id, field: 'ackBy', newValue: W() }, { entity: 'handovers', entityId: id, field: 'ackAt', newValue: Store.now() }], { worker: W() });
    $$(`#msgs [data-hand="${CSS.escape(id)}"]`).forEach((b) => { b.outerHTML = `<div class="okmsg">✅ ${esc(W())} 확인</div>`; });
    refreshAll();
  });
}
function handoverSheet(id) {
  const h = Store.find('handovers', id); if (!h) return;
  sheet(`<h3>${esc(handTitle(h))}</h3>${handoverBody(h)}${h.ackAt ? `<p class="meta" style="margin-top:8px">${esc(h.ackBy)} 확인 · ${esc((h.ackAt || '').slice(5, 16))}</p>` : ''}
    <div class="foot"><button class="btn" data-c>닫기</button>${h.note && !h.noteDone ? '<button class="btn" data-n>전달 끝냄</button>' : ''}${h.ackAt || h.author === Store.worker ? '' : '<button class="btn filled" data-ok>확인했습니다</button>'}</div>`);
  $('#sheetBody [data-c]').onclick = closeSheet;
  const n = $('#sheetBody [data-n]'); if (n) n.onclick = () => { closeSheet(); endMemo(id); };
  const ok = $('#sheetBody [data-ok]'); if (ok) ok.onclick = () => { closeSheet(); ackHandover(id); };
}
function endMemo(id) { Store.applyChanges([{ entity: 'handovers', entityId: id, field: 'noteDone', newValue: true }], { worker: W() }); refreshAll(); if ($('#scBrief').classList.contains('open')) renderBriefOut(); }
/* 받을 인계를 챗 첫 화면에 한 번씩 띄운다 */
const shownHand = new Set();
function handoverCards() {
  if (!Store.worker || Store.shiftStale()) return;
  othersHandovers().slice(0, 3).reverse().forEach((h) => {
    if (shownHand.has(h.id)) return; shownHand.add(h.id);
    const m = aiMsg(handTitle(h), `${handoverBody(h)}<button class="btn filled" data-hand="${esc(h.id)}" style="margin-top:10px">확인했습니다</button>`);
    m.querySelector('[data-hand]').onclick = () => ackHandover(h.id);
  });
}
function homeCards() { shownHand.clear(); $('#msgs').innerHTML = ''; briefingCard(); handoverCards(); }
/* 스튜디오 '교대 인계' — 지금 남은 일 + 한마디를 그대로 넘긴다 */
function renderBriefOut() {
  const items = Logic.handoverItems(Store.bld), keep = $('#hoNote') ? $('#hoNote').value : '';
  const past = Store.inBld('handovers').slice().sort((a, b) => (b.ts || '').localeCompare(a.ts || '')).slice(0, 5);
  $('#briefOut').innerHTML = `${items.length ? `<ul class="blist">${items.map((it) => `<li><span class="tag">${HAND_KO[it.k]}</span><span>${esc(it.text)}</span>${it.k === 'memo' ? `<button class="fixs" data-memo="${esc(it.ref)}">끝냄</button>` : ''}</li>`).join('')}</ul>` : '<p class="meta">남은 일이 없습니다.</p>'}
    <textarea id="hoNote" rows="2" maxlength="1000" placeholder="전달할 말" style="margin-top:10px"></textarea>
    <button class="btn filled" id="hoGo" style="width:100%;margin-top:8px">${esc(bldName())} 인계하기</button>
    ${past.length ? `<div class="pasth">${past.map((h) => `<button class="xrow" data-h="${esc(h.id)}"><span>${esc((h.ts || '').slice(5, 16))} ${esc(h.author)}</span><span class="v">${h.ackAt ? esc(h.ackBy) + ' 확인' : '확인 전'}</span></button>`).join('')}</div>` : ''}`;
  $('#hoNote').value = keep;
  $$('#briefOut [data-memo]').forEach((b) => b.onclick = () => reqEdit(() => endMemo(b.dataset.memo)));
  $$('#briefOut [data-h]').forEach((b) => b.onclick = () => handoverSheet(b.dataset.h));
  $('#hoGo').onclick = () => reqEdit(() => needName(() => {
    const note = $('#hoNote').value.trim(), now = Logic.handoverItems(Store.bld);
    if (!now.length && !note) return void Nav.toast('넘길 내용이 없습니다');
    try { Store.addRow('handovers', { bld: Store.bld, author: Store.worker, ts: Store.now(), items: now, note, noteDone: false, ackBy: null, ackAt: null }, { worker: W() }); } catch (e) { return alert(e.message); }
    $('#hoNote').value = ''; refreshAll(); renderBriefOut(); Nav.toast('인계했습니다');
  }));
}

function renderSources() {
  const list = Store.load().sources.filter((s) => s.bld === Store.bld || s.bld === '*');
  $('#srcList').innerHTML = list.map((s) => `<div class="srcitem"><input type="checkbox" data-src="${s.id}" ${s.enabled !== false ? 'checked' : ''}><svg class="ic sm" style="color:var(--dim)"><use href="#i-doc"/></svg><div><div class="tit">${esc(s.title)}${s.bld === '*' ? ' <span class="st k">공통</span>' : ''}</div><div class="meta">${['', '① 내부', '② VINFO', '③ 공식홈', '④ 메모'][s.priority] || ''} · ${s.custVisible ? '고객 안내 가능' : '내부 전용'}</div></div></div>`).join('') || `<div class="empty">등록된 소스가 없습니다.</div>`;
  $$('#srcList [data-src]').forEach((c) => c.onchange = () => { Store.applyChanges([{ entity: 'sources', entityId: c.dataset.src, field: 'enabled', newValue: c.checked, reason: '참조 ' + (c.checked ? '켬' : '끔') }], { worker: W() }); });
}
$('#srcAddBtn').onclick = () => sheet(`<h3>지식 소스 추가 <span class="meta">· ${esc(bldName())}</span></h3>
  <label>제목 *</label><input type="text" id="sT"><label>출처 유형</label><select id="sO"><option value="internal_notice">① 내부 공지</option><option value="vinfo">② VINFO</option><option value="official">③ 공식홈</option><option value="memo" selected>④ 메모</option></select>
  <div class="checkrow"><input type="checkbox" id="sC"><label for="sC" style="margin:0;font-size:13.5px;color:var(--text)">고객 안내 사용 가능</label></div>
  <label>본문 *</label><textarea id="sB" rows="5" placeholder="매뉴얼·공지 본문"></textarea>
  <div class="foot"><button class="btn" data-c>취소</button><button class="btn filled" data-ok>등록</button></div>`) || bindSrcAdd();
function bindSrcAdd() {
  $('#sheetBody [data-c]').onclick = closeSheet;
  $('#sheetBody [data-ok]').onclick = () => { const t = $('#sT').value.trim(), b = $('#sB').value.trim(); if (!t || !b) return alert('제목과 본문을 입력하세요'); const pri = { internal_notice: 1, vinfo: 2, official: 3, memo: 4 }[$('#sO').value]; Store.addRow('sources', { title: t, origin: $('#sO').value, priority: pri, custVisible: $('#sC').checked, collectedAt: Store.now(), content: b, enabled: true }, { worker: W() }); closeSheet(); refreshAll(); };
}

/* ── 팀 톡 ── */
function renderFeed() {
  const msgs = Store.inBld('messages').slice().reverse().sort((a, b) => (a.ts || '').localeCompare(b.ts || ''));
  const me = W();
  let html = '', lastDay = '';
  msgs.forEach((m) => {
    const day = (m.ts || '').slice(0, 10);
    if (day && day !== lastDay) { html += `<div class="day">${day}</div>`; lastDay = day; }
    const mine = me && m.author === me;
    if (m.type === 'notice') { html += `<div class="tmsg notice"><div class="bub"><svg class="ic sm"><use href="#i-pin"/></svg><div><b>공지</b> · ${esc(m.author)}<div style="margin-top:2px">${esc(m.text)}</div></div></div><div class="time">${esc((m.ts || '').slice(11, 16))}</div></div>`; return; }
    if (m.type === 'done') { html += `<div class="tmsg ${mine ? 'mine' : ''} done"><div class="name">${esc(m.author)}</div><div class="bub"><div class="dh"><svg class="ic sm"><use href="#i-check"/></svg>완료: ${esc(m.text)}</div>${m.meta && m.meta.detail ? `<div class="dd">${esc(m.meta.detail)}</div>` : ''}<div class="dt">${esc((m.meta && m.meta.at) || (m.ts || '').slice(0, 16))}</div></div></div>`; return; }
    html += `<div class="tmsg ${mine ? 'mine' : ''}"><div class="name">${esc(m.author)}</div><div class="bub">${m.text ? esc(m.text) : ''}${m.fileId ? Photo.img(m.fileId) : ''}</div><div class="time">${esc((m.ts || '').slice(11, 16))}</div></div>`;
  });
  $('#feed').innerHTML = html || '<div class="empty">첫 메시지를 남겨보세요.</div>';
  // 톡 사진도 탭하면 전체화면으로 — 습득물·하자·시설과 같은 뷰어를 쓴다
  const imgs = $$('#feed .bub img');
  imgs.forEach((im) => { im.onclick = () => { const on = imgs.filter((x) => x.src); if (im.src) Photo.view(on.map((x) => x.src), on.indexOf(im)); }; });
  Photo.hydrate($('#feed'));
  $('#feed').scrollTop = $('#feed').scrollHeight;
}
$$('#talkTypes button').forEach((b) => b.onclick = () => { state.talkType = b.dataset.t; $$('#talkTypes button').forEach((x) => x.classList.toggle('on', x === b)); $('#talkText').placeholder = b.dataset.t === 'done' ? '완료한 작업 (예: 812호 도어락 교체)' : b.dataset.t === 'notice' ? '공지 내용' : '메시지'; });
$('#attachBtn').onclick = () => $('#fileInput').click();
$('#camBtn').onclick = () => $('#camInput').click();
const onPick = async (e) => { const f = e.target.files[0]; if (!f) return; state.pendingImg = await compressImage(f); renderAttachPreview(); e.target.value = ''; };
$('#fileInput').onchange = onPick;
$('#camInput').onchange = onPick;
function renderAttachPreview() {
  let p = $('#attachPreview');
  if (!state.pendingImg) { if (p) p.remove(); return; }
  if (!p) { p = document.createElement('div'); p.id = 'attachPreview'; p.className = 'attach-preview'; $('.talkinput').before(p); }
  p.innerHTML = `<img src="${state.pendingImg}"><span>사진 첨부됨</span><button class="rbtn" id="rmImg" style="width:28px;height:28px">✕</button>`;
  $('#rmImg').onclick = () => { state.pendingImg = null; renderAttachPreview(); };
}
/* 압축은 photo.js 한 곳에만 둔다 (톡·습득물·하자·시설이 같은 규칙을 쓰도록) */
const compressImage = (file) => Photo.compress(file, 900, 0.7);
function sendTalk() {
  const text = $('#talkText').value.trim();
  if (state.talkType === 'text' && !text && !state.pendingImg) return;
  if ((state.talkType === 'notice' || state.talkType === 'done') && !text) return;
  if (!Store.worker || Store.shiftStale()) return needName(sendTalk);
  const author = Store.worker;
  const msg = { type: state.talkType, author, text, ts: Store.now() };
  if (state.pendingImg) { const fid = Store.addRow('files', { dataUrl: state.pendingImg }, { worker: author }); msg.fileId = fid; }
  if (state.talkType === 'done') msg.meta = { detail: '', at: Store.now() };
  Store.addRow('messages', msg, { worker: author });
  $('#talkText').value = ''; state.pendingImg = null; renderAttachPreview();
  state.talkType = 'text'; $$('#talkTypes button').forEach((x) => x.classList.toggle('on', x.dataset.t === 'text'));
  renderFeed();
}
/* ── 근무자 이름 ── 로그인은 공용 계정 그대로, 누가 했는지만 고른다 */
function needName(fn) { if (Store.worker && !Store.shiftStale()) return fn(); nameSheet(fn); }
function nameSheet(after) {
  const u = me();
  sheet(`<h3>근무자</h3><div class="picks" id="nmL"></div>
    <div class="nmadd"><input type="text" id="nmN" maxlength="20" placeholder="이름 추가" autocomplete="off"><button class="btn" data-add>추가</button></div>
    <div id="nmE" class="meta" style="color:var(--danger);min-height:16px;margin-top:6px"></div>
    <div class="foot"><button class="btn" data-c>닫기</button><button class="btn" data-ed>이름 정리</button>${u ? '<button class="btn danger" data-out>로그아웃</button>' : ''}</div>`);
  let editing = false;
  const pick = (n) => { Store.worker = n; closeSheet(); chip(); handoverCards(); refreshAll(); if (after) after(); };
  const draw = () => {
    const l = $('#nmL'); if (!l) return;
    const names = Store.people();
    l.innerHTML = names.map((n) => `<span class="pick ${n === Store.worker ? 'on' : ''}"><button data-n="${esc(n)}">${esc(n)}</button>${editing ? `<button data-x="${esc(n)}" aria-label="${esc(n)} 지우기">✕</button>` : ''}</span>`).join('');
    $('#sheetBody [data-ed]').classList.toggle('hide', !names.length);
    $$('#nmL [data-n]').forEach((b) => b.onclick = () => pick(b.dataset.n));
    $$('#nmL [data-x]').forEach((b) => b.onclick = () => { Store.removePerson(b.dataset.x); if (Store.worker === b.dataset.x) { Store.worker = ''; chip(); } draw(); });
  };
  nameSheet.draw = draw; draw();
  const add = () => { try { pick(Store.addPerson($('#nmN').value)); } catch (e) { $('#nmE').textContent = e.message; } };
  $('#sheetBody [data-add]').onclick = add;
  $('#nmN').addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  $('#sheetBody [data-c]').onclick = closeSheet;
  $('#sheetBody [data-ed]').onclick = (e) => { editing = !editing; e.target.textContent = editing ? '정리 끝' : '이름 정리'; draw(); };
  const out = $('#sheetBody [data-out]'); if (out) out.onclick = () => { Store.Auth.logout(); closeSheet(); chip(); showLogin(); };
}
function chip() { $('#workerChip').textContent = me() ? Store.worker || '이름 선택' : '로그인'; }
/* 근무를 시작할 때(이름이 없거나 고른 지 12시간이 지났을 때) 한 번 묻는다 */
function startShift() { if (me() && (!Store.worker || Store.shiftStale())) nameSheet(); }
// 앱을 켜 둔 채 근무가 바뀌면 다시 화면으로 돌아왔을 때 묻는다(다른 창이 떠 있으면 방해하지 않는다)
let shiftAsked = Date.now();
document.addEventListener('visibilitychange', () => { if (document.hidden || !Store.worker || $('#sheet').classList.contains('open') || Date.now() - shiftAsked < 3600000) return; shiftAsked = Date.now(); startShift(); });
$('#talkSend').onclick = sendTalk;
$('#talkText').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendTalk(); });

/* ── 스튜디오 ── */
$('#briefGen').onclick = () => { renderBriefOut(); $('#scBrief').classList.add('open'); };
$('#talkSum').onclick = () => {
  const today = Store.today();
  const msgs = Store.inBld('messages').filter((m) => (m.ts || '').startsWith(today));
  const notices = msgs.filter((m) => m.type === 'notice'), dones = msgs.filter((m) => m.type === 'done'), texts = msgs.filter((m) => m.type === 'text');
  $('#talkSumOut').innerHTML = `<div style="font-size:13.5px">오늘 ${bldName()} 톡 <b>${msgs.length}건</b> — 공지 ${notices.length} · 완료보고 ${dones.length} · 대화 ${texts.length}</div>
    ${notices.length ? '<div style="margin-top:8px;font-weight:700;font-size:12.5px;color:var(--clay)">공지</div><ul class="blist">' + notices.map((n) => `<li><span class="tag">공지</span><span>${esc(n.text)} (${esc(n.author)})</span></li>`).join('') + '</ul>' : ''}
    ${dones.length ? '<div style="margin-top:8px;font-weight:700;font-size:12.5px;color:var(--ok)">완료보고</div><ul class="blist">' + dones.map((d) => `<li><span class="tag">완료</span><span>${esc(d.text)}${d.meta && d.meta.detail ? ' — ' + esc(d.meta.detail) : ''} (${esc(d.author)}, ${esc((d.meta && d.meta.at) || (d.ts || '').slice(11, 16))})</span></li>`).join('') + '</ul>' : ''}`;
  $('#scTalk').classList.add('open');
};
$('#dailyBtn').onclick = () => {
  const today = Store.today(), logs = db().audit.filter((a) => (a.ts || '').startsWith(today) && a.bld === Store.bld);
  dlCsv(`일일마감_${bldName()}_${today}.csv`, [['시간', '근무자', '대상', '항목', '전', '후', '사유'], ...logs.map((a) => [a.ts, a.worker, ...Logic.label(a.entity, a.field), a.old == null ? '' : Logic.show(a.field, a.old), Logic.show(a.field, a.new), a.reason || ''])]);
};
$('#logToggle').onclick = () => { const c = $('#logToggle').closest('.scard'); c.classList.toggle('open'); if (c.classList.contains('open')) renderLog(); };
function renderLog() {
  const rows = db().audit.filter((a) => a.bld === Store.bld).slice(0, 60);
  $('#logOut').innerHTML = rows.map((a) => `<div class="logrow"><span class="t">${esc((a.ts || '').slice(5, 16))}<br>${esc(a.worker || '')}</span><span>${esc(Logic.label(a.entity, a.field).join(' · '))}: <span style="color:var(--danger);text-decoration:line-through">${a.old == null ? '' : esc(Logic.show(a.field, a.old))}</span> → <b>${esc(Logic.show(a.field, a.new))}</b>${a.reason ? ` <span class="meta">· ${esc(a.reason)}</span>` : ''}${a.undone ? ' <span class="st w">취소됨</span>' : ''}</span>${Store.canUndo(a) ? `<button class="undo" data-u="${esc(a.id)}"><svg class="ic sm"><use href="#i-undo"/></svg></button>` : ''}</div>`).join('') || '<p class="meta">기록 없음</p>';
  $$('#logOut [data-u]').forEach((b) => b.onclick = () => reqEdit(() => { try { Store.undo(b.dataset.u, W()); } catch (e) { alert(e.message); } refreshAll(); renderLog(); }));
}
function dlCsv(name, rows) { const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = name; a.click(); }
function renderQuick() {
  const b = Store.bld;
  const rows = Store.load().quickref.filter((r) => r.bld === b || r.bld === '*' || (Array.isArray(r.blds) && r.blds.includes(b)));
  if (!rows.length) { $('#quickBody').innerHTML = `<p class="meta">${bldName()}의 현장 카드가 없습니다. 공유 서버를 연결하거나 관리자가 등록하면 표시됩니다.</p>`; return; }
  const groups = new Map(); rows.forEach((r) => { if (!groups.has(r.cat)) groups.set(r.cat, []); groups.get(r.cat).push(r); });
  let i = 0;
  $('#quickBody').innerHTML = Array.from(groups.entries()).map(([cat, list]) => `<details class="qgroup" ${i++ < 2 ? 'open' : ''}><summary>${esc(cat)}<span class="meta" style="margin-left:auto">${list.length}</span></summary>${list.map((r) => `<div class="qrow"><span class="ql">${esc(r.label)}</span>${r.value ? `<span class="qcode">${esc(r.value)}</span>` : ''}${r.note ? `<span class="qn">${esc(r.note)}</span>` : ''}</div>`).join('')}</details>`).join('');
}

/* ── 동 선택 ── */
function renderBld() { $('#bldName').textContent = bldName(); }
$('#bldBtn').onclick = () => {
  sheet(`<h3>동 선택</h3><div class="bldlist">${Store.buildings().map((b) => { const n = db().stock.filter((s) => s.bld === b.id).length + db().equipment.filter((s) => s.bld === b.id).length; return `<button data-b="${b.id}" class="${b.id === Store.bld ? 'on' : ''}"><span class="tag">${b.id}</span>${esc(b.name)}<span class="cnt">${n ? '항목 ' + n : '비어 있음'}</span></button>`; }).join('')}</div>`);
  $$('#sheetBody [data-b]').forEach((btn) => btn.onclick = () => { Store.bld = btn.dataset.b; closeSheet(); renderBld(); homeCards(); refreshAll(); if ($('#scBrief').classList.contains('open')) renderBriefOut(); });
};

/* ── 로그인 / 계정 ── */
function showLogin() {
  // 계정은 팀 공용 하나뿐 — 만들기·선택 없이 비밀번호만
  sheet(`<h3>로그인</h3>
    <p class="meta">팀 공용 계정 하나로 모든 기능을 씁니다.</p>
    <label>아이디</label><input type="text" id="lu" value="${esc(Store.Auth.FIXED_NAME)}" autocomplete="username" readonly>
    <label>비밀번호</label><input type="password" id="lp" autocomplete="current-password" placeholder="비밀번호">
    <div id="lerr" class="meta" style="color:var(--danger);min-height:16px;margin-top:6px"></div>
    <div class="foot"><button class="btn filled" data-ok style="width:100%">로그인</button></div>`);
  const go = async () => {
    try { await Store.Auth.login($('#lu').value, $('#lp').value); closeSheet(); afterLogin(); }
    catch (e) { $('#lerr').textContent = e.message; }
  };
  $('#sheetBody [data-ok]').onclick = go;
  $('#lp').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  setTimeout(() => { const el = $('#lp'); if (el) el.focus(); }, 320);
}
function afterLogin() {
  chip(); homeCards(); refreshAll(); startShift();
}
$('#workerChip').onclick = () => (me() ? nameSheet() : showLogin());

/* ── 설정 ── */
function toggleTheme() { const r = document.documentElement; r.dataset.theme = r.dataset.theme === 'dark' ? '' : 'dark'; localStorage.setItem('hos.theme', r.dataset.theme); document.querySelector('meta[name=theme-color]').content = r.dataset.theme === 'dark' ? '#1a1410' : '#f7f1e5'; }
$('#gearBtn').onclick = () => {
  const connected = !!Store.Sync.cfg, admin = isAdmin(), st = Store.Sync.status;
  const stLabel = connected ? ({ synced: '연결됨 ✓', syncing: '동기화 중…', error: '오류', idle: '연결됨' }[st] || '연결됨') : '미연결';
  sheet(`<h3>설정</h3>
    <div class="qrow" style="padding:0 0 6px"><span class="ql">공유 서버</span><span class="qcode" style="background:${connected ? 'var(--ok-bg)' : 'var(--surface-2)'};color:${connected ? 'var(--ok)' : 'var(--dim)'}">${stLabel}</span></div>
    ${connected && st === 'error' ? `<div class="meta" style="color:var(--danger);margin-bottom:6px">${esc(Store.Sync.lastError || '동기화 실패')}</div>` : ''}
    ${connected ? `<button class="btn" data-diag style="width:100%;margin-bottom:4px">연결 진단</button>
    <div id="diagOut" class="meta" style="min-height:16px;margin-bottom:6px"></div>
    ${st === 'error' && admin ? `<button class="btn filled" data-fix style="width:100%;margin-bottom:8px">지금 고치기 — 새 토큰으로 재봉인</button>` : ''}` : ''}
    ${connected ? '' : `<button class="btn filled" data-conn style="width:100%;margin-bottom:8px">팀 코드로 연결</button>`}
    ${admin ? `<details style="margin:6px 0" open><summary style="cursor:pointer;font-weight:700;padding:6px 0;font-size:13.5px">관리자 설정</summary>
      <div class="qrow" style="padding:6px 0 2px"><span class="ql">팀 코드 연결</span><span class="qcode" id="tjState" style="background:var(--surface-2);color:var(--dim)">확인 중…</span></div>
      <p class="meta" id="tjHint" style="margin:2px 0 8px">&nbsp;</p>
      <div class="qrow" style="padding:2px 0"><span class="ql">AI 도우미</span><span class="qcode" style="background:${AI.enabled() ? 'var(--ok-bg)' : 'var(--surface-2)'};color:${AI.enabled() ? 'var(--ok)' : 'var(--dim)'}">${esc(AI.providerName())}${Store.getSharedAI() ? ' · 팀공유' : ''}</span></div>
      <button class="btn" data-ai style="width:100%;margin:4px 0 8px">AI 키 설정 (팀 공유)</button>
      <button class="btn" data-clear style="width:100%;margin:4px 0">예시 데이터 비우기</button>
      <details style="margin-top:10px"><summary class="meta" style="cursor:pointer;padding:6px 0">고급 — 토큰 교체·재봉인</summary>
        <p class="meta" style="margin:4px 0">평소에는 쓸 일이 없습니다. GitHub 토큰이 만료·유출됐거나 팀 코드를 바꿀 때만 사용하세요.</p>
        <button class="btn" data-seal style="width:100%;margin:4px 0">토큰 재봉인 / 팀 코드 변경</button>
        <button class="btn danger" data-reseed style="width:100%;margin-top:6px">예시로 되돌리기</button>
      </details>
      </details>` : `<p class="meta" style="margin:2px 0 8px">토큰·AI 키는 관리자가 이미 설정해 두었습니다. 이 기기에 자동 적용되므로 따로 입력할 필요가 없습니다.</p>`}
    <hr style="border:none;border-top:1px solid var(--surface-2);margin:12px 0">
    <div class="meta">${esc((me() || {}).name || '')}${admin ? ' · 관리자' : ''} · 버전 ${APP_VERSION} · <button style="color:var(--accent)" data-upd>업데이트</button> · <button style="color:var(--accent)" data-th>다크/라이트</button> · <button style="color:var(--danger)" data-out>로그아웃</button></div>`);
  $('#sheetBody [data-conn]') && ($('#sheetBody [data-conn]').onclick = connectFlow);
  $('#sheetBody [data-diag]') && ($('#sheetBody [data-diag]').onclick = async (ev) => {
    const out = $('#diagOut'); ev.target.textContent = '진단 중…';
    out.style.color = 'var(--dim)'; out.textContent = '';
    const r = await Store.Sync.diagnose();
    out.style.color = r.ok ? 'var(--ok)' : 'var(--danger)';
    out.textContent = (r.ok ? '✓ ' : '✗ ') + r.msg;
    if (r.ok) { try { await Store.Sync.pullPush(); refreshAll(); } catch {} }
    ev.target.textContent = '연결 진단';
  });
  $('#sheetBody [data-seal]') && ($('#sheetBody [data-seal]').onclick = sealSheet);
  $('#sheetBody [data-fix]') && ($('#sheetBody [data-fix]').onclick = sealSheet);
  if (admin && $('#tjState')) {
    Store.Team.fetch().then((tj) => {
      const s = $('#tjState'), h = $('#tjHint'); if (!s) return;
      if (tj) { s.textContent = '준비됨 ✓'; s.style.background = 'var(--ok-bg)'; s.style.color = 'var(--ok)'; h.textContent = '다른 기기는 팀 코드만 입력하면 연결됩니다. 토큰을 다시 넣을 필요 없습니다.'; }
      else { s.textContent = '미설정'; s.style.background = 'var(--warn-bg)'; s.style.color = 'var(--warn)'; h.innerHTML = '아직 팀 코드 연결이 없습니다. 아래 <b>고급</b>에서 한 번만 봉인하세요.'; }
    });
  }
  $('#sheetBody [data-ai]') && ($('#sheetBody [data-ai]').onclick = aiSheet);
  $('#sheetBody [data-clear]') && ($('#sheetBody [data-clear]').onclick = () => reqEdit(() => { if (confirm('모든 동의 재고·장비·습득물·하자·톡·로그를 비웁니다. 계속할까요?')) { Store.clearOperational(); closeSheet(); refreshAll(); $('#msgs').innerHTML = ''; briefingCard(); } }));
  $('#sheetBody [data-reseed]') && ($('#sheetBody [data-reseed]').onclick = () => reqEdit(() => { if (confirm('예시 데이터로 되돌립니다(현재 기기 데이터 삭제). 계속할까요?')) { Store.resetSeed(); location.reload(); } }));
  $('#sheetBody [data-upd]').onclick = checkUpdate;
  $('#sheetBody [data-th]').onclick = toggleTheme;
  $('#sheetBody [data-out]').onclick = () => { Store.Auth.logout(); closeSheet(); showLogin(); };
};

async function connectFlow() {
  const cfg = await Store.Team.fetch();
  if (cfg) return teamGate(cfg);
  if (isAdmin()) { if (confirm('아직 팀 서버가 설정되지 않았습니다. 지금 만들까요?')) sealSheet(); return; }
  alert('관리자가 아직 팀 서버를 설정하지 않았습니다. 관리자에게 문의하세요.');
}

/* 관리자: 토큰을 팀 코드로 봉인 → 이 기기 즉시 연결 + team.json 내용 생성 */
function sealSheet() {
  sheet(`<h3>팀 서버 설정</h3>
    <p class="meta">GitHub 토큰과 <b>팀 코드</b>를 정하면 모든 기기가 <b>팀 코드 하나</b>로 연결됩니다. 토큰은 팀 코드로 암호화되어 공개 코드엔 평문으로 남지 않습니다.</p>
    <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener" class="btn" style="display:block;text-align:center;text-decoration:none;margin:8px 0">→ GitHub 토큰 발급 페이지 열기</a>
    <div class="meta" style="background:var(--warn-bg);border-radius:var(--r-md);padding:9px 11px;margin-bottom:6px;color:var(--warn)">
      발급할 때 <b>3가지</b>를 꼭 맞춰주세요. 하나라도 틀리면 연결이 안 됩니다.<br>
      ① Repository access → <b>Only select repositories</b> → <b>houseman-os-data</b> 선택<br>
      &nbsp;&nbsp;&nbsp;(기본값 <i>Public repositories</i> 그대로 두면 비공개 저장소를 못 봅니다)<br>
      ② Permissions → Repository → <b>Contents: Read and write</b><br>
      ③ Expiration → 길게 (만료되면 다시 발급해야 합니다)
    </div>
    <label>데이터 저장소</label><input type="text" id="szRepo" value="${esc((Store.Sync.cfg && Store.Sync.cfg.repo) || 'tutleblue/houseman-os-data')}">
    <label>GitHub 토큰 (github_pat_…)</label><input type="password" id="szTok" placeholder="붙여넣기" autocomplete="off">
    <label>팀 코드 (근무자에게 알려줄 암호 · 길게)</label><input type="text" id="szCode" placeholder="예: vivaldi-oak-2026">
    <p class="meta" style="margin-top:4px">이미 쓰던 팀 코드가 있다면 <b>같은 코드를 그대로</b> 입력하세요. 그러면 다른 기기는 아무것도 다시 할 필요가 없습니다.</p>
    <div id="szerr" class="meta" style="min-height:16px;margin-top:6px"></div>
    <div class="foot"><button class="btn" data-c>취소</button><button class="btn" data-test>토큰 확인</button><button class="btn filled" data-ok>봉인하고 연결</button></div>`);
  const read = () => ({ repo: $('#szRepo').value.trim(), token: $('#szTok').value.trim(), code: $('#szCode').value.trim() });
  $('#sheetBody [data-c]').onclick = closeSheet;
  $('#sheetBody [data-test]').onclick = async (ev) => {
    const v = read(); if (!v.repo || !v.token) return alert('저장소와 토큰을 입력하세요');
    ev.target.textContent = '확인 중…';
    try { const r = await Store.Sync.diagnose({ repo: v.repo, token: v.token, branch: 'main', path: 'data/db.json' }); $('#szerr').style.color = r.ok ? 'var(--ok)' : 'var(--danger)'; $('#szerr').textContent = (r.ok ? '✓ ' : '✗ ') + r.msg; }
    catch (e) { $('#szerr').style.color = 'var(--danger)'; $('#szerr').textContent = e.message; }
    ev.target.textContent = '토큰 확인';
  };
  $('#sheetBody [data-ok]').onclick = async () => {
    const v = read();
    if (!v.repo || !v.token) return alert('저장소와 토큰을 입력하세요');
    if (v.code.length < 6) return alert('팀 코드는 6자 이상으로 정해주세요');
    $('#szerr').style.color = 'var(--dim)'; $('#szerr').textContent = '봉인 중…';
    try {
      // 1) 이 기기 즉시 연결
      Store.Sync.configure({ repo: v.repo, token: v.token, branch: 'main', path: 'data/db.json' });
      await Store.Sync.pullPush();
      // 2) team.json 내용 생성(암호문)
      const blob = await Store.Team.seal(v.token, v.repo, v.code);
      const json = JSON.stringify(blob, null, 2);
      sheet(`<h3>✅ 이 기기 연결 완료</h3>
        <p class="meta">다른 기기는 아래 <b>team.json</b>을 등록해야 팀 코드로 연결됩니다. 이 내용을 복사해 Claude에게 주거나 저장소의 <code>docs/team.json</code>에 커밋하세요. (암호문이라 안전합니다)</p>
        <textarea id="szout" readonly style="height:150px;font-family:monospace;font-size:11px">${esc(json)}</textarea>
        <div class="foot"><button class="btn" data-copy>복사</button><button class="btn filled" data-done>완료</button></div>`);
      $('#sheetBody [data-copy]').onclick = () => { const t = $('#szout'); t.select(); try { navigator.clipboard.writeText(json); } catch { document.execCommand('copy'); } $('#sheetBody [data-copy]').textContent = '복사됨 ✓'; };
      $('#sheetBody [data-done]').onclick = () => { closeSheet(); refreshAll(); };
    } catch (e) { $('#szerr').style.color = 'var(--danger)'; $('#szerr').textContent = e.message; }
  };
}

function aiSheet() {
  const c = AI.cfg || { provider: 'gemini', model: AI.MODELS.gemini[0], key: '' };
  // 목록에서 빠진 옛 모델을 쓰고 있으면 그것도 보여 준다(저장만 눌러도 모델이 바뀌지 않게)
  const opts = (p) => [...new Set([...AI.MODELS[p], ...(p === c.provider && c.model ? [c.model] : [])])].map((m) => `<option value="${esc(m)}" ${m === c.model ? 'selected' : ''}>${esc(m)}</option>`).join('');
  sheet(`<h3>AI 연결</h3>
    <p class="meta">키는 <b>이 기기에만</b> 저장되고 선택한 제공사로만 전송됩니다. 연결하면 정해진 문장이 아니어도 자유롭게 묻고 지시할 수 있습니다.</p>
    <label>제공사</label><select id="aip">
      <option value="gemini" ${c.provider === 'gemini' ? 'selected' : ''}>Gemini (Google · 무료 키)</option>
      <option value="anthropic" ${c.provider === 'anthropic' ? 'selected' : ''}>Claude (Anthropic)</option>
      <option value="openai" ${c.provider === 'openai' ? 'selected' : ''}>OpenAI</option></select>
    <label>모델</label><select id="aim">${opts(c.provider)}</select>
    <label>API 키</label><input type="password" id="aik" placeholder="붙여넣기" value="${esc(c.key || '')}" autocomplete="off">
    <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="color:var(--accent);font-size:12.5px;display:inline-block;margin-top:6px" id="aikeylink">→ 무료 Gemini 키 발급 (Google AI Studio)</a>
    ${isAdmin() ? `<div class="checkrow"><input type="checkbox" id="aishare" ${(Store.getSharedAI() || !AI.enabled()) ? 'checked' : ''}><label for="aishare" style="margin:0;font-size:13px;color:var(--text)">팀 전체에 공유 (모든 기기가 이 키로 자동 사용 — 권장)</label></div>
    <p class="meta" style="margin-top:4px">공유하면 다른 근무자는 키를 넣을 필요가 없습니다. 키는 비공개 데이터 저장소에만 저장됩니다.</p>` : ''}
    <div id="aierr" class="meta" style="min-height:16px;margin-top:6px"></div>
    <div class="foot"><button class="btn" data-off>사용 안 함</button><button class="btn" data-test>연결 테스트</button><button class="btn filled" data-ok>저장</button></div>`);
  $('#aip').onchange = () => {
    const p = $('#aip').value;
    $('#aim').innerHTML = opts(p);
    const links = { gemini: ['https://aistudio.google.com/apikey', '→ 무료 Gemini 키 발급 (Google AI Studio)'], anthropic: ['https://console.anthropic.com/settings/keys', '→ Claude API 키 발급'], openai: ['https://platform.openai.com/api-keys', '→ OpenAI API 키 발급'] }[p];
    const a = $('#aikeylink'); if (a) { a.href = links[0]; a.textContent = links[1]; }
  };
  const read = () => ({ provider: $('#aip').value, model: $('#aim').value, key: $('#aik').value.trim() });
  $('#sheetBody [data-off]').onclick = () => { AI.configure(null); closeSheet(); };
  $('#sheetBody [data-test]').onclick = async (ev) => {
    ev.target.textContent = '확인 중…';
    try { await AI.test(read()); $('#aierr').style.color = 'var(--ok)'; $('#aierr').textContent = '✓ 연결 성공'; }
    catch (e) { $('#aierr').style.color = 'var(--danger)'; $('#aierr').textContent = e.message; }
    ev.target.textContent = '연결 테스트';
  };
  $('#sheetBody [data-ok]').onclick = () => {
    const v = read(); if (!v.key) return alert('API 키를 입력하세요');
    const share = isAdmin() ? $('#aishare') : null;
    const shared = !!(share && share.checked);
    AI.configure({ ...v, own: !shared });   // 팀 공유가 아니면 '이 기기 전용' 표시 → 공유 키가 덮어쓰지 않음
    if (isAdmin()) Store.setSharedAI(shared ? v : null);
    closeSheet();
  };
}
/* 팀 코드 입력 → 토큰 복호화 → 연결 → 계정/키 동기화 → 로그인 */
function teamGate(cfg) {
  const loggedIn = !!me();
  sheet(`<h3>팀 연결</h3><p class="meta">팀 코드를 입력하면 우리 팀 데이터에 연결됩니다. 이 기기에서는 <b>처음 한 번만</b> 입력하면 됩니다.</p>
    <label>팀 코드</label><input type="password" id="tg" autocomplete="off" placeholder="관리자에게 받은 팀 코드">
    <div id="tge" class="meta" style="min-height:16px;margin-top:6px"></div>
    <div class="foot"><button class="btn" data-skip>나중에</button><button class="btn filled" data-ok>연결</button></div>`);
  const go = async () => {
    const p = $('#tg').value.trim(); if (!p) return;
    $('#tge').style.color = 'var(--dim)'; $('#tge').textContent = '연결 중…';
    try { await Store.Team.unlock(p, cfg); await Store.Sync.pullPush(); closeSheet(); if (loggedIn) { afterLogin(); } else { showLogin(); } }
    catch { $('#tge').style.color = 'var(--danger)'; $('#tge').textContent = '팀 코드가 올바르지 않습니다.'; }
  };
  $('#sheetBody [data-ok]').onclick = go;
  $('#tg').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  $('#sheetBody [data-skip]').onclick = () => { closeSheet(); if (loggedIn) startShift(); else showLogin(); };
}
$('#syncBtn').onclick = () => { if (Store.Sync.cfg) Store.Sync.pullPush(); else $('#gearBtn').click(); };

/* ── 헤더/공통 ── */
function refreshHead() {
  const st = Store.Sync.status, stKo = { local: '로컬', idle: '대기', syncing: '동기화 중', synced: '연결됨', error: '오류' }[st] || st;
  const sb = $('#syncBtn'); sb.classList.toggle('spin', st === 'syncing'); sb.classList.toggle('err', st === 'error'); sb.classList.toggle('okc', st === 'synced');
}
/* 팀 공유 AI 키를 이 기기에 계속 붙여 둔다.
   예전엔 '키가 없을 때만' 적용해서, 로컬 키가 한 번 비거나 어긋나면 다시 안 붙었다(키가 자꾸 빠지는 증상). */
function applySharedAI() {
  const s = Store.getSharedAI(); if (!s || !s.key) return;
  const c = AI.cfg;
  if (c && c.own) return;                                        // 이 기기에서 직접 넣은 키는 그대로 존중
  if (c && c.key === s.key && c.provider === s.provider) return;  // 이미 같은 키
  AI.configure({ ...s, own: false });
}
function refreshAll() { applySharedAI(); if ($('#nmL') && $('#sheet').classList.contains('open') && nameSheet.draw) nameSheet.draw(); handoverCards(); renderCounters(); if ($('#tab-data').classList.contains('on')) renderData(); if ($('#tab-talk').classList.contains('on')) renderFeed(); renderQuick(); refreshHead(); }

/* ── 탭 ── */
$('#faqBtn').onclick = () => Panels.faq();
$('#boardBtn').onclick = () => { Store.ensureRooms(); Panels.board(); };
$('#calcBtn').onclick = () => Panels.calc();

/* ── 지도 ── */
const mapState = { kind: 'all', k: 1.9, tx: 0, ty: 0, built: false, sel: null };
function mapSvg() {
  const D = MapData, esc2 = esc;
  /* 위에서 내려다본 배치도(平面) — 입체 블록이 아니라 건물 외곽선과 지붕면으로 그린다 */
  const block = (p) => {
    const k = MapData.KINDS[p.kind].c;
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    const label = p.short || p.name;
    const g = (body, extra = '') => `<g class="pl ${k}${p.big ? ' big' : ''}${extra}" data-id="${p.id}" tabindex="0" role="button" aria-label="${esc2(p.name)}">${body}</g>`;

    if (p.shape === 'slope') {
      // 슬로프: 흰 설면 + 등고선
      const d = `M${p.x} ${p.y + p.h} L${cx - p.w * 0.18} ${p.y} L${cx + p.w * 0.18} ${p.y} L${p.x + p.w} ${p.y + p.h} Z`;
      return g(`<path class="piste" d="${d}"/>
        ${[0.3, 0.55, 0.8].map((t) => { const y = p.y + p.h * t; const hw = p.w * (0.18 + 0.32 * t); return `<path class="cont" d="M${cx - hw} ${y} Q${cx} ${y - 7} ${cx + hw} ${y}"/>`; }).join('')}
        <text class="nm" x="${cx}" y="${p.y + p.h - 14}">${esc2(label)}</text>`);
    }
    if (p.shape === 'flat') {
      // 골프·휴양지 등 부지
      return g(`<rect class="area" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="16"/>
        <text class="nm sm" x="${cx}" y="${cy + 5}">${esc2(label)}</text>`);
    }
    if (p.cluster) {
      // 주차·흡연 등 분산 표시
      return g(`<rect class="foot dash" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="6"/>
        <text class="nm sm" x="${cx}" y="${p.y + p.h + 15}">${esc2(label)}</text>`);
    }
    // 일반 건물: 외곽선 + 지붕 능선 + 코어 표시
    const inset = 7;
    const ridge = p.w >= p.h
      ? `<path class="ridge" d="M${p.x + inset} ${cy} L${p.x + p.w - inset} ${cy}"/>
         <path class="hip" d="M${p.x} ${p.y} L${p.x + inset} ${cy} M${p.x + p.w} ${p.y} L${p.x + p.w - inset} ${cy}
            M${p.x} ${p.y + p.h} L${p.x + inset} ${cy} M${p.x + p.w} ${p.y + p.h} L${p.x + p.w - inset} ${cy}"/>`
      : `<path class="ridge" d="M${cx} ${p.y + inset} L${cx} ${p.y + p.h - inset}"/>
         <path class="hip" d="M${p.x} ${p.y} L${cx} ${p.y + inset} M${p.x + p.w} ${p.y} L${cx} ${p.y + inset}
            M${p.x} ${p.y + p.h} L${cx} ${p.y + p.h - inset} M${p.x + p.w} ${p.y + p.h} L${cx} ${p.y + p.h - inset}"/>`;
    const big = p.w > 90 && p.h > 50;
    return g(`<rect class="shadow" x="${p.x + 3}" y="${p.y + 4}" width="${p.w}" height="${p.h}" rx="4"/>
      <rect class="foot" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="4"/>
      ${ridge}
      ${p.bld ? `<rect class="core" x="${p.x + p.w - 20}" y="${p.y + p.h - 20}" width="14" height="14" rx="2"/>` : ''}
      ${p.no ? `<circle class="no" cx="${p.x + 12}" cy="${p.y + 12}" r="9"/><text class="not" x="${p.x + 12}" y="${p.y + 16}">${p.no}</text>` : ''}
      ${big ? `<text class="nm in" x="${cx}" y="${cy + 5}">${esc2(label)}</text>`
        : `<text class="nm" x="${cx}" y="${p.y + p.h + 16}">${esc2(label)}</text>`}`);
  };
  const order = (p) => (p.shape ? 0 : p.cluster ? 1 : 2);
  const list = D.places.slice().sort((a, b) => order(a) - order(b) || (a.y + a.h) - (b.y + b.h));
  return `<svg id="mapSvg" viewBox="0 0 ${D.W} ${D.H}" preserveAspectRatio="xMidYMid meet">
    <defs>
      <pattern id="mgHatch" width="7" height="7" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
        <line x1="0" y1="0" x2="0" y2="7" stroke="var(--line-strong)" stroke-width="1" opacity=".5"/>
      </pattern>
    </defs>
    <rect class="ground" x="0" y="0" width="${D.W}" height="${D.H}"/>
    <path class="green" d="M0 300 Q 260 258 520 300 T 1100 292 L1100 ${D.H} L0 ${D.H} Z"/>
    <path class="green2" d="M0 560 Q 300 522 620 566 T 1100 548 L1100 ${D.H} L0 ${D.H} Z"/>
    <g class="roads">
      <path class="rd" d="M30 372 C 260 344 520 380 780 350 C 900 336 1000 330 1080 318"/>
      <path class="rd" d="M300 560 C 460 528 660 534 860 566"/>
      <path class="rd sm" d="M470 372 L 500 604"/>
      <path class="ctr" d="M30 372 C 260 344 520 380 780 350 C 900 336 1000 330 1080 318"/>
      <path class="ctr" d="M300 560 C 460 528 660 534 860 566"/>
    </g>
    ${list.map(block).join('')}
    <g class="norths" transform="translate(1040,706)">
      <circle r="20" class="nring"/><path class="nar" d="M0 -13 L6 6 L0 1 L-6 6 Z"/>
      <text class="nt" y="-22">N</text>
    </g>
  </svg>`;
}

function renderMap() {
  const stage = $('#mapStage');
  if (!mapState.built) {
    const ks = MapData.KINDS;
    $('#mapFilter').innerHTML = `<button data-k="all" class="on">전체</button>` +
      Object.keys(ks).map((k) => `<button data-k="${k}" class="${ks[k].c}">${ks[k].ko}</button>`).join('');
    $$('#mapFilter button').forEach((b) => b.onclick = () => {
      mapState.kind = b.dataset.k;
      $$('#mapFilter button').forEach((x) => x.classList.toggle('on', x === b));
      applyMapFilter();
    });
    stage.innerHTML = `<div class="mapzoomer" id="mapZoomer">${mapSvg()}</div>
      <div class="mapzoom"><button data-z="in" aria-label="확대">＋</button><button data-z="out" aria-label="축소">－</button><button data-z="fit">전체</button></div>`;
    $$('#mapStage .mapzoom button').forEach((b) => b.onclick = () => {
      if (b.dataset.z === 'fit') { mapState.k = 1; mapState.tx = 0; mapState.ty = 0; }
      else { const n = mapState.k * (b.dataset.z === 'in' ? 1.3 : 1 / 1.3); mapState.k = Math.min(5, Math.max(0.8, n)); }
      applyMapTx();
    });
    $$('#mapStage .pl').forEach((g) => {
      const open = () => placeSheet(g.dataset.id);
      g.addEventListener('click', open);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
    bindMapGestures();
    mapState.built = true;
  }
  applyMapTx(); applyMapFilter();
}
function applyMapTx() { const z = $('#mapZoomer'); if (z) z.style.transform = `translate(${mapState.tx}px,${mapState.ty}px) scale(${mapState.k})`; }
function applyMapFilter() {
  $$('#mapStage .pl').forEach((g) => {
    const p = MapData.places.find((x) => x.id === g.dataset.id);
    g.classList.toggle('dim', mapState.kind !== 'all' && p.kind !== mapState.kind);
  });
}
function bindMapGestures() {
  const st = $('#mapStage'); let pts = new Map(), base = null;
  const dist = () => { const a = [...pts.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); };
  const mid = () => { const a = [...pts.values()]; return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 }; };
  st.addEventListener('pointerdown', (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) base = { x: e.clientX, y: e.clientY, tx: mapState.tx, ty: mapState.ty, moved: false };
    if (pts.size === 2) base = { d: dist(), k: mapState.k, m: mid(), tx: mapState.tx, ty: mapState.ty };
  });
  st.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1 && base && base.tx !== undefined && base.d === undefined) {
      const dx = e.clientX - base.x, dy = e.clientY - base.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) base.moved = true;
      mapState.tx = base.tx + dx; mapState.ty = base.ty + dy; applyMapTx();
    } else if (pts.size === 2 && base && base.d) {
      mapState.k = Math.min(5, Math.max(0.8, base.k * (dist() / base.d))); applyMapTx();
    }
  });
  const up = (e) => { pts.delete(e.pointerId); if (!pts.size) base = null; };
  st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  // 드래그 직후의 클릭은 무시 (지도를 밀다가 시설이 열리는 것 방지)
  st.addEventListener('click', (e) => { if (base && base.moved) { e.stopPropagation(); e.preventDefault(); } }, true);
  st.addEventListener('wheel', (e) => { e.preventDefault(); mapState.k = Math.min(5, Math.max(0.8, mapState.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); applyMapTx(); }, { passive: false });
}
function placeSheet(id) {
  const p = MapData.places.find((x) => x.id === id); if (!p) return;
  const kd = MapData.KINDS[p.kind];
  const b = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); // 이스케이프 후 **굵게**만 허용
  const rows = (p.items || []).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${b(v)}</td></tr>`).join('');
  const fl = (p.floors || []).map(([f, v]) => `<div class="flrow"><span class="fl">${esc(f)}</span><span>${b(v)}</span></div>`).join('');
  const bullets = (p.info || []).map((t) => `<li${/^⚠/.test(t) ? ' class="warn"' : ''}>${b(t)}</li>`).join('');
  const art = (p.art && Illust.has(p.art)) ? `<div class="plart">${Illust.svg(p.art)}</div>` : '';
  // 층별 배치 구조도 — 위층이 위로 오는 세로 단면
  const stack = (p.stack || []).map(([f, t, k]) => `<div class="stfl s-${k || 'room'}">
      <span class="lv">${esc(f)}</span><span class="wh">${b(t)}</span></div>`).join('');
  const stackBox = stack ? `<div class="stwrap"><div class="sthead">층별 배치</div><div class="stack">${stack}</div>
      <div class="stroof"></div></div>` : '';
  sheet(`${art}<div class="plhead ${kd.c}"><span class="kchip">${kd.ko}</span>${p.no ? `<span class="kchip no">가이드맵 ${p.no}</span>` : ''}</div>
    <h3>${esc(p.name)}</h3>
    ${fl ? `<div class="floors">${fl}</div>` : ''}
    ${stackBox}
    ${bullets ? `<ul class="plinfo">${bullets}</ul>` : ''}
    ${rows ? `<table class="pltab">${rows}</table>` : ''}
    <div class="foot"><button class="btn filled" data-drill style="width:100%">${p.bld ? '층·객실 들어가 보기' : '자세히 보기'}</button></div>
    ${p.bld ? `<div class="foot"><button class="btn" data-ask style="width:100%">이 동 자료 챗에서 보기</button></div>` : ''}
    <p class="meta" style="margin-top:10px">출처: 소노 공식홈 시설·식음 안내 및 공식 가이드맵 범례 (2026-08-01 수집). 운영시간·요금은 변동이 크니 확정 안내는 프런트·1588-4888로 확인하세요.</p>`);
  const db2 = $('#sheetBody [data-drill]');
  if (db2) db2.onclick = () => { closeSheet(); setTimeout(() => Drill.open(p.id), 180); };
  const ab = $('#sheetBody [data-ask]');
  if (ab) ab.onclick = () => { closeSheet(); go('chat'); send(`${p.name} 안내`); };
}

function go(t) { state.tab = t; $$('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t)); $$('.tabview').forEach((v) => v.classList.toggle('on', v.id === 'tab-' + t));   // 챗·지도는 동에 매이지 않는다 → 동 선택 버튼을 감춰 혼란을 없앤다
  const free = (t === 'chat' || t === 'map');
  $('#bldBtn').classList.toggle('hide', free); $('#appTitle').classList.toggle('hide', !free);
  if (t === 'data') renderData(); if (t === 'talk') renderFeed(); if (t === 'map') renderMap(); }
$$('nav button').forEach((b) => b.onclick = () => go(b.dataset.tab));
$$('#seg button').forEach((b) => b.onclick = () => { state.seg = b.dataset.c; state.q = ''; renderData(); });

/* ── PWA ── */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
/* 버전 확인 — 실패해도 앱 사용은 막지 않는다(오프라인에서도 계속 쓸 수 있어야 한다) */
async function fetchVersion() {
  const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('version ' + r.status);
  return r.json();
}
function showUpdBar(j) {
  const bar = $('#updBar');
  const note = j && j.changelog ? ` — ${j.changelog}` : '';
  const btn = bar.querySelector('button');
  bar.firstChild.textContent = `새 버전 v${j.version} 있습니다${note} `;
  if (btn) bar.appendChild(btn);
  bar.classList.remove('hide');
}
async function checkUpdate() {
  try {
    const j = await fetchVersion();
    if (j.version && j.version !== APP_VERSION) showUpdBar(j);
    else alert('최신 버전입니다 (v' + APP_VERSION + ')');
  } catch { alert('업데이트를 확인하지 못했습니다. 네트워크를 확인하세요.\n지금 버전(v' + APP_VERSION + ')으로 계속 쓸 수 있습니다.'); }
}
setInterval(async () => { try { const j = await fetchVersion(); if (j.version && j.version !== APP_VERSION) showUpdBar(j); } catch { /* 조용히 넘어간다 — 주기 확인은 실패해도 알리지 않는다 */ } }, 5 * 60 * 1000);
$('#updGo').onclick = async () => { if ('serviceWorker' in navigator) { const rs = await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map((r) => r.update())); } if (window.caches) { const ks = (await caches.keys()).filter((k) => k.startsWith('hos-')); await Promise.all(ks.map((k) => caches.delete(k))); } location.reload(); };

/* ── 시작: 연결(팀 코드) → 로그인 → 앱 ── */
const SPLASH_AT = Date.now();
function hideSplash() {
  const el = document.getElementById('splash'); if (!el || el.dataset.done) return;
  el.dataset.done = '1';
  const wait = Math.max(0, 2100 - (Date.now() - SPLASH_AT));  // 마크가 다 그려지고 이름이 읽힐 만큼
  setTimeout(() => { el.classList.add('gone'); setTimeout(() => el.remove(), 460); }, wait);
}
(function boot() {
  const th = localStorage.getItem('hos.theme'); if (th) { document.documentElement.dataset.theme = th; document.querySelector('meta[name=theme-color]').content = th === 'dark' ? '#1a1410' : '#f7f1e5'; }
  Store.load(); renderBld();
  setMode('ask'); renderCounters(); renderQuick(); refreshHead();
  $('#bldBtn').classList.add('hide'); $('#appTitle').classList.remove('hide'); // 시작 탭이 챗
  // 저장 공간이 차면 화면 위에 계속 알린다 — 예전에는 조용히 사라졌다
  Store.onSaveError((m) => { const b = $('#saveBar'); b.classList.toggle('hide', !m); if (m) b.textContent = `${m} ${Store.Sync.cfg ? '팀 서버에는 올라갑니다.' : '앱을 닫으면 사라집니다. 설정에서 팀 서버에 연결해 주세요.'}`; });
  Store.Sync.onStatus(() => refreshHead()); Store.Sync.onChange(() => refreshAll()); Store.Sync.start();
  if (window.Nav) Nav.start();
  hideSplash();
  const u = me();
  if (Store.Sync.cfg) { // 이미 연결됨
    chip();
    if (u) { homeCards(); startShift(); }
    // 계정이 공용 하나로 고정이라 동기화를 기다릴 필요가 없다 (중복 생성 위험 없음)
    else showLogin();
    return;
  }
  // 미연결: team.json 있으면 팀 코드로 연결, 없으면 로그인(로컬/최초 관리자)
  chip();
  Store.Team.fetch().then((cfg) => {
    if (cfg && !u) return teamGate(cfg);      // 첫 실행: 팀 코드 → 로그인
    if (u) { homeCards(); if (cfg) teamGate(cfg); else startShift(); }  // 로그인돼 있는데 미연결 → 팀 코드 권유
    else showLogin();
  });
})();
setTimeout(hideSplash, 6000);   // 안전장치 — 무슨 일이 있어도 시작 화면에 갇히지 않는다
