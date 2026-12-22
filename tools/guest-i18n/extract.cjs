/* 손님 앱 다국어 — 번역할 한국어 원문 모으기
   node tools/guest-i18n/extract.cjs
   → tools/guest-i18n/source.json (전체) + tools/guest-i18n/chunks/*.json (번역 작업 단위)
   모으는 것: kb.js 안내 항목(지문 h 포함) · 화면 문구(guest.js의 T()/_T(), search.js 답 제목, index.html 글자·속성, 분야 이름) ·
              이름(map.js 시설·구역, b1map.js 구역·출입구, places.js 답변 속 위치, 분실물 장소) */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const G = path.join(__dirname, '..', '..', 'docs', 'guest');
const read = (f) => fs.readFileSync(path.join(G, f), 'utf8');
const ctx = { window: {}, console };
vm.createContext(ctx);
for (const f of ['kb.js', 'map.js', 'b1map.js', 'places.js', 'stay.js', 'i18n.js']) vm.runInContext(read(f), ctx, { filename: f });
const KB = ctx.window.GuestKB, GM = ctx.window.GuestMap, GB = ctx.window.GuestB1, GP = ctx.window.GuestPlaces, GS = ctx.window.GuestStay, I = ctx.window.GuestI18n;
const HANGUL = /[가-힣]/;

/* 1) 안내 항목 */
const entries = {};
for (const e of KB.all('2000-01-01')) {
  const x = { h: I.hash(I.srcOf(e)), t: e.t, a: e.a };
  if (e.loc) x.loc = e.loc;
  if (e.hours) x.hours = e.hours;
  if (e.rows) x.rows = e.rows;
  if (e.list) x.list = e.list;
  if (e.season) x.season = e.season.map((s) => ({ label: s.label, rows: s.rows }));
  if (e.times) x.times = e.times.map((t) => t[0]);
  if (e.link) x.link = e.link[0];
  if (e.tel) x.tel = e.tel.map((t) => t[0]);
  if (e.src) x.src = e.src;
  entries[e.id] = x;
}

/* 2) 화면 문구 */
const ui = new Set();
const lit = (src, re) => { let m; while ((m = re.exec(src))) if (HANGUL.test(m[1]) || /\{\w+\}/.test(m[1])) ui.add(m[1]); };
const guestJs = read('guest.js');
lit(guestJs, /\b_?T\('((?:[^'\\]|\\.)*)'/g);
const searchJs = read('search.js');
lit(searchJs, /\b(?:title|text|kicker|tk): '((?:[^'\\]|\\.)*)'/g);
const html = read('index.html').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '');
{
  let m; const txt = />([^<>]+)</g;
  while ((m = txt.exec(html))) { const s = m[1].replace(/\s+/g, ' ').trim(); if (s && HANGUL.test(s)) ui.add(s); }
  const attr = /\s(?:placeholder|aria-label|title|alt|content)="([^"]*)"/g;
  while ((m = attr.exec(html))) if (HANGUL.test(m[1])) ui.add(m[1]);
}
for (const c of KB.CATS) { ui.add(c.name); ui.add(c.desc); }
// 앱이 조립하는 조각이지만 추출 정규식에 안 걸리는 것
['기여자', '사용 중', '언어 선택'].forEach((s) => ui.add(s));

/* 3) 이름 */
const names = new Set();
for (const p of GM.pins) { names.add(p.n); if (p.d) names.add(p.d); }
for (const z of GM.zones) names.add(z.name);
for (const k of Object.keys(GM.anchors || {})) names.add(k);
for (const z of GB.zones) names.add(z.n);
for (const e of GB.exits) names.add(e.n);
for (const p of GP.places) { names.add(p.n); if (p.d) names.add(p.d); }                 // 답변 속 위치(places.js)
for (const b of GS.BLDS) names.add(b.n);                                               // 내 객실 숙소 이름(stay.js)
for (const refs of Object.values(GP.of)) for (const x of refs) if (typeof x === 'object') { if (x.n) names.add(x.n); if (x.d) names.add(x.d); }
['소노벨 D 지하', '소노캄 지하', '비바 플렉스 몰', '비발디파크', '소노펠리체', '소노펠리체 빌리지', '소노펫클럽', '소노캄', '소노펫'].forEach((s) => names.add(s));

const src = { at: new Date().toISOString().slice(0, 10), entries, ui: [...ui].sort(), names: [...names].filter((s) => HANGUL.test(s)).sort() };
fs.writeFileSync(path.join(__dirname, 'source.json'), JSON.stringify(src, null, 1));

/* 번역 작업 단위 — 항목 22개씩 + 화면 문구 + 이름 (지문 h는 빼고 준다: 합칠 때 merge.cjs가 붙인다) */
const dir = path.join(__dirname, 'chunks');
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
const ids = Object.keys(entries);
for (let i = 0, n = 1; i < ids.length; i += 22, n++) {
  const part = {}; for (const id of ids.slice(i, i + 22)) { const { h, ...rest } = entries[id]; part[id] = rest; }
  fs.writeFileSync(path.join(dir, `entries-${String(n).padStart(2, '0')}.json`), JSON.stringify(part, null, 1));
}
fs.writeFileSync(path.join(dir, 'ui.json'), JSON.stringify(Object.fromEntries(src.ui.map((s) => [s, ''])), null, 1));
fs.writeFileSync(path.join(dir, 'names.json'), JSON.stringify(Object.fromEntries(src.names.map((s) => [s, ''])), null, 1));
console.log(`항목 ${ids.length} · 화면 문구 ${src.ui.length} · 이름 ${src.names.length} → source.json, chunks/`);
