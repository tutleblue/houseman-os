/* 재수집 결과(pages.jsonl)를 분야별 글 묶음으로 나눈다 — 사람(또는 도우미)이 안내 자료(kb.js)와 대조하기 쉽게.
   node tools/guest-crawl/split.cjs <수집폴더>
   → <수집폴더>/by/{분야}.txt  (쪽마다 "### 주소 · 제목" + 본문, 메뉴·바닥글 같은 반복 줄은 뺀다)
   → <수집폴더>/by/kb-{분야}.txt  (지금 kb.js의 해당 분야 항목을 평문으로)
   분야: stay(숙박·객실) dining(식음) facility(부대시설) ocean(오션월드) snow(스키·스노위랜드·곤돌라 등) go(교통·셔틀·FAQ·공지·골프·승마) */
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
const pages = fs.readFileSync(path.join(dir, 'pages.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

// 여러 쪽에 되풀이되는 줄(메뉴·바닥글·배너)은 뺀다 — 전체 쪽의 30% 넘게 나오는 줄
const freq = new Map();
for (const p of pages) for (const l of new Set(p.text.split('\n'))) freq.set(l, (freq.get(l) || 0) + 1);
const common = new Set([...freq].filter(([, n]) => n > pages.length * 0.3).map(([l]) => l));

const SEC = (full) => {
  let u = full; try { const x = new URL(full); u = (/sonohotelsresorts/.test(x.host) ? '' : x.host) + x.pathname + x.search; } catch { /* 그대로 */ }   // 도메인의 'resorts'·'hotel'에 걸리지 않게 경로만
  if (/sonofelicecc|sonofeliceeclub/.test(u)) return 'golf';
  if (/vivabus|location|customerCenter|notice|event|sonofelicecc|sonofeliceeclub|infomation|aboutus|guidemap/.test(u)) return 'go';
  if (/oceanWorld/.test(u)) return 'ocean';
  if (/skiboard|snowyland|featured|discover|highlight|activity|infinity/.test(u)) return 'snow';
  if (/dining|restaurant|bakery|bistro|DIN\d/.test(u)) return 'dining';
  if (/room|resort|hotel|ROOM|sonopetclubnresort|pet\b/.test(u)) return 'stay';
  if (/facilit|entertainment|shopping|relaxtion|conveniences|sauna|spa|ADD\d/.test(u)) return 'facility';
  return 'go';
};
const out = {};
const seenText = new Set();
for (const p of pages) {
  const body = p.text.split('\n').filter((l) => !common.has(l)).join('\n').trim();
  if (!body || seenText.has(body)) continue;               // 같은 내용 쪽(브랜드만 다른 복제 쪽)은 한 번만
  seenText.add(body);
  const s = SEC(p.final || p.url);
  const links = (p.links || []).filter(([t, h]) => t && /reserve|vivabus|예약|신청|다운로드|pdf|notion/i.test(t + h)).slice(0, 12).map(([t, h]) => `  [링크] ${t} → ${h}`).join('\n');
  (out[s] = out[s] || []).push(`### ${p.final || p.url} · ${p.title}\n${body}${links ? '\n' + links : ''}\n`);
}
fs.mkdirSync(path.join(dir, 'by'), { recursive: true });
for (const [s, arr] of Object.entries(out)) fs.writeFileSync(path.join(dir, 'by', s + '.txt'), arr.join('\n'));

// 지금 안내 자료(kb.js)를 분야별 평문으로
global.window = global;
require('../../docs/guest/kb.js'); require('../../docs/guest/search.js');
const KB = window.GuestKB, S = window.GuestSearch;
const CAT2SEC = { stay: 'stay', rooms: 'stay', food: 'dining', play: 'facility', relax: 'facility', help: 'facility', pet: 'stay', ocean: 'ocean', snow: 'snow', go: 'go' };
const kbOut = {};
for (const e of KB.all()) { const s = CAT2SEC[e.cat] || 'go'; (kbOut[s] = kbOut[s] || []).push(`[${e.id}]\n${S.entryText(e)}\n`); }
for (const [s, arr] of Object.entries(kbOut)) fs.writeFileSync(path.join(dir, 'by', 'kb-' + s + '.txt'), arr.join('\n'));
console.log(Object.entries(out).map(([s, a]) => `${s} ${a.length}쪽 ${Math.round(a.join('').length / 1000)}k자`).join(' · '), `· 반복 줄 ${common.size}개 뺌`);
