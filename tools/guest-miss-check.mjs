/* 못 답한 질문 집계 검사 — 주제 고르기, "없는 내용" 답 알아보기, 표에 손님 글이 안 들어가는지.
   node tools/guest-miss-check.mjs */
import { TOPICS, topicOf, saidNone, countMiss } from '../cloudflare/guest/functions/_lib/miss.js';
let ok = 0, bad = 0;
const eq = (name, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log(`✗ ${name}\n   나온 값 ${JSON.stringify(a)}\n   바란 값 ${JSON.stringify(b)}`); } };
for (const [q, t] of [['콜택시 번호 알려줘', '택시·대리·렌터카'], ['Is there a taxi?', '택시·대리·렌터카'], ['치킨 배달 되나요', '배달·음식 반입'], ['근처 가볼 만한 곳', '주변 관광'],
  ['불꽃놀이 몇 시', '행사·공연'], ['놀이터 있어요?', '놀이시설·체험'], ['ATM 어디 있어요', '현금·환전·택배'], ['tv가 안 켜져요', '객실 고장·불편'], ['いくらですか', '요금'], ['有充电器吗', '비품·요청'], ['안녕하세요', '기타'], ['ㅁㄴㅇㄹ', '기타'], ['Is the shower hot?', '기타'], ['Any shows tonight?', '행사·공연'], ['', '기타']]) eq(`주제: ${q}`, topicOf(q), t);
for (const s of ['이 안내에는 없는 내용이에요. 프런트에 물어보세요.', 'This is not covered in this guide. Please ask the front desk.', 'この案内にはない内容です。フロントへ。', '本指南中没有相关内容。请咨询前台。']) eq(`없음: ${s}`, saidNone(s), true);
for (const s of ['오늘 스키장은 23:00까지예요.', '오늘 값은 안내에 없고 9월 23일 기준으로는 50cm였어요.', 'Check-in is at 15:00 [1].', '入住时间为15:00 [1]。', '']) eq(`답함: ${s}`, saidNone(s), false);
const seen = [];
const db = { prepare: (sql) => ({ bind: (...v) => ({ run: async () => { seen.push([sql, v]); } }) }) };
const q = "제 이름은 홍길동이고 010-1234-5678, 1204호 택시'; DROP TABLE miss;--";
eq('센다', await countMiss(db, '2026-12-22', q, '영어'), true);
eq('넣는 값은 날짜·주제·언어뿐', seen[0][1], ['2026-12-22', '택시·대리·렌터카', 'en']);
eq('문장에 손님 글 없음', /홍길동|010|1204|DROP/.test(seen[0][0]), false);
eq('이상한 날짜는 안 센다', await countMiss(db, 'x', q, ''), false);
eq('표가 없어도 조용히 넘어간다', await countMiss(undefined, '2026-12-22', q, ''), false);
eq('오류가 나도 조용히 넘어간다', await countMiss({ prepare: () => { throw new Error('d1'); } }, '2026-12-22', q, ''), false);
eq('주제 이름 겹침 없음', new Set(TOPICS.map((t) => t[0])).size, TOPICS.length);
console.log(`통과 ${ok}${bad ? ` · 실패 ${bad}` : ''}`); process.exit(bad ? 1 : 0);
