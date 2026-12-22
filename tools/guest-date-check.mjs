/* 손님 챗의 날짜 판정 시험 — node tools/guest-date-check.mjs
   자료(kb.js)에는 "11월 1일까지", "12.05~27.03.01"처럼 연도가 없거나 두 자리인 기간이 많다.
   해가 바뀌어도(1월·3월) 같은 뜻으로 읽는지, 끝난 시설·끝난 시즌을 밝히는지 본다.
   배경: 2026-12까지는 연도 없는 날짜를 '올해'로 읽어, 2027-01-01부터 "11월 1일까지"가 다시 기간 안이 됐다. */
import { rangesIn, userMessage, dateHints, selfFix } from '../cloudflare/guest/functions/_lib/prompt.js';
import { liveLines, liveKinds, slopeWhen } from '../cloudflare/guest/functions/_lib/status.js';
import { KB, Search } from '../cloudflare/guest/functions/_lib/kb.js';

let bad = 0, n = 0;
const eq = (what, got, want) => { n++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) { bad++; console.log(`FAIL ${what}\n  나옴 ${g}\n  기대 ${w}`); } };
const has = (what, s, part, yes = true) => { n++; if (String(s).includes(part) !== yes) { bad++; console.log(`FAIL ${what} — ${yes ? '없음' : '있으면 안 됨'}: ${part}`); } };
const one = (t, a) => rangesIn(t, a).map((r) => [r.from || '', r.to || '']);

for (const A of ['2026-09-28', '2026-12-22']) {                       // 자료를 모은 날
  eq(`${A} 11월 1일까지`, one('11월 1일까지 운영', A), [['', '2026-11-01']]);
  eq(`${A} (~11.01)`, one('07:00~17:30 (~11.01)', A), [['', '2026-11-01']]);
  eq(`${A} 겨울 요금 12.05~27.03.01`, one('12.05~27.03.01', A), [['2026-12-05', '2027-03-01']]);
  eq(`${A} 2026.12.05~03.01`, one('2026.12.05 ~ 03.01', A), [['2026-12-05', '2027-03-01']]);
  eq(`${A} 12.05~03.01`, one('12.05~03.01', A), [['2026-12-05', '2027-03-01']]);
  eq(`${A} 2025.12.05 ~ 2026.03.02`, one('2025.12.05 ~ 2026.03.02', A), [['2025-12-05', '2026-03-02']]);
  eq(`${A} 12월 17일까지`, one('12월 17일까지', A), [['', '2026-12-17']]);
}
eq('1월에 모은 자료의 12.05~03.01', one('12.05~03.01', '2027-01-10'), [['2026-12-05', '2027-03-01']]);
eq('시각은 날짜가 아니다', one('10:00~17:30', '2026-12-22'), []);

// 실제 자료로 — 해가 바뀐 뒤에도 끝난 시설을 여는 것으로 말하지 않게
for (const day of ['2026-12-22', '2027-01-05', '2027-03-02']) {
  const now = { date: day, time: '10:00', weekday: '화' };
  const msg = (id, q) => userMessage([KB.get(id)], q, Search.entryText, day, dateHints(q, now), '', { collectedAt: KB.AT });
  for (const id of ['luge', 'parkgolf', 'roller']) {
    if (!KB.get(id) || !KB.get(id).off) continue;
    has(`${day} ${id} 끝남 표시`, msg(id, '오늘 해요?'), '운영 상태:');
  }
  has(`${day} luge 날짜 판정`, msg('luge', '오늘 루지 타요?'), '기간 안', false);
}
{ // 시즌이 모두 끝난 날에는 첫 시즌 요금을 말하지 않는다
  const e = { t: '시험', cat: 'ocean', a: '요금', season: [{ label: '가을', from: '2026-09-01', to: '2026-11-01', rows: [['어른', '1원']] }] };
  has('시즌 끝남', Search.entryText(e, '2027-03-02'), '확인되지 않았다'); has('시즌 끝남 요금 숨김', Search.entryText(e, '2027-03-02'), '1원', false);
}
// 운영상황 문장
{
  const z = (name, from, to, open = true, toNext = false) => ({ name, open, from, to, fromNext: false, toNext });
  const st = { at: '2026-12-22T01:00:00Z', day: '2026-12-22', ocean: { ready: true, days: [{ date: '2026-12-22', zones: [z('실내존', '10:30', '20:00')] }], attractions: {} },
    ski: { ready: true, days: [{ date: '2026-12-22', zones: [z('주간', '09:00', '17:30'), z('야간', '19:00', '23:00'), z('심야', '', '', false)] }],
      slopes: { '2026-12-22': [{ name: '블루스', states: [{ code: 'OPEN' }, { code: 'OPEN' }, { code: 'CLOSE' }], open: true }, { name: '락', states: [{ code: 'CLOSE' }, { code: 'CLOSE' }, { code: 'CLOSE' }], open: false }] } } };
  const now = { date: '2026-12-22', time: '10:00' }, s = liveLines(st, now, [], ['ski']);
  has('스키 문장', s, '주간·야간 운영: 블루스'); has('스키 운휴', s, '운휴: 락'); has('스키만', s, '오션월드', false); has('심야 미운영', s, '심야 미운영');
  has('자정 뒤 안내', liveLines(st, { date: '2026-12-22', time: '01:00' }, [], ['ski']), '자정이 지난'); eq('없으면 빈 문장', liveLines(null, now), '');
  eq('시간대 수가 다르면 이름을 붙이지 않는다', slopeWhen({ states: [{ code: 'OPEN' }], open: true }, st.ski.days[0]), '운영');
}
eq('스키 질문', liveKinds('오늘 스키장 몇 시까지 해?'), ['ski']); eq('보드게임', liveKinds('보드게임 있어?'), []); eq('근거로 판단', liveKinds('몇 시까지 해?', [{ id: 'ow-hours' }]), ['ocean']);

{ // 외국어·숫자 날짜
  const now = { date: '2026-12-22', time: '10:00', weekday: '화' }, d = (q) => dateHints(q, now).map((h) => h.iso);
  eq('December 25', d('Is the ski slope open on December 25?'), ['2026-12-25']); eq('Dec 25th', d('open Dec 25th'), ['2026-12-25']); eq('25 December', d('on 25 December'), ['2026-12-25']);
  eq('12月25日', d('12月25日は営業していますか'), ['2026-12-25']); eq('12/25', d('12/25 오션월드'), ['2026-12-25']); eq('1/3은 내년', d('1/3 스키'), ['2027-01-03']);
  eq('may는 달이 아닐 수 있다', d('may I bring food'), []); eq('숫자만', d('3 people'), []); eq('12월 26일', d('12월 26일 스키'), ['2026-12-26']); eq('2/30 없음', d('2/30'), []);
}

{ // 겨울 시설은 시즌이 끝나면 저절로 '끝남'
  for (const id of ['ski', 'ski-rental', 'snowy', 'snowy-fee', 'shuttle']) { eq(`${id} 3/1까지 운영`, KB.ended(KB.get(id), '2027-03-01'), false); eq(`${id} 3/2 끝남`, KB.ended(KB.get(id), '2027-03-02'), true); }
  has('3/2 스키 끝남 표시', userMessage([KB.get('ski')], '스키 타요?', Search.entryText, '2027-03-02', [], '', { collectedAt: KB.AT }), '운영 상태:');
  has('12/23 스키 끝남 표시 없음', userMessage([KB.get('ski')], '스키 타요?', Search.entryText, '2026-12-23', [], '', { collectedAt: KB.AT }), '운영 상태:', false);
}
{ // 혼잣말로 고쳐 쓴 답은 다시 쓴다
  eq('wait', selfFix('night sessions from 19:00 to 18:30 (wait, night 19:00 to 23:00)'), true); eq('아니,', selfFix('18:00까지(아니, 20:00까지)예요'), true);
  for (const s of ['Please wait, the lift may stop.', '어린이(소인)는 10,000원', 'SONO Reservation Center (1588-4888)', '실내존(10:30~20:00)이 아니라 야외존이에요']) eq(`정상: ${s}`, selfFix(s), false);
}

console.log(bad ? `실패 ${bad} / ${n}` : `통과 ${n}`);
process.exit(bad ? 1 : 0);
