/* 내 객실 맞춤(docs/guest/stay.js) 검사 — stay.js가 가리키는 kb.js 줄이 모두 있는지.
   node tools/guest-stay-check.cjs
   stay.js는 새 사실을 쓰지 않고 kb.js의 줄(표 왼쪽 칸·목록 앞머리)만 가리킨다. kb.js를 재수집·패치하다 줄 이름이 바뀌면
   화면에서 조용히 빠지므로, 여기서 빠진 것을 오류로 알려 준다. kb.js나 stay.js를 고치면 돌릴 것. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const G = path.join(__dirname, '..', 'docs', 'guest');
const ctx = { window: {}, console };
vm.createContext(ctx);
for (const f of ['kb.js', 'map.js', 'places.js', 'stay.js']) vm.runInContext(fs.readFileSync(path.join(G, f), 'utf8'), ctx, { filename: f });
const KB = ctx.window.GuestKB, GP = ctx.window.GuestPlaces, GS = ctx.window.GuestStay;

const errs = [];
for (const b of GS.BLDS) {
  if (b.place && !GP.places.some((p) => p.id === b.place)) errs.push(`${b.id}: places.js에 ${b.place} 없음`);
  if (b.req && !KB.get(b.req)) errs.push(`${b.id}: kb.js에 ${b.req} 없음`);
  if (b.req && KB.get(b.req).bld !== b.id) errs.push(`${b.id}: ${b.req}의 bld가 ${KB.get(b.req).bld}`);
  for (const id of GS.roomIds(b)) if (!KB.get(id)) errs.push(`${b.id}: 객실 항목 ${id} 없음`);
  for (const [k, id, row] of b.types) {
    const e = KB.get(id);
    if (row && e && !(e.rows || []).some((r) => r[0] === row)) errs.push(`${b.id}/${k}: ${id} 표에 "${row}" 줄 없음`);
  }
}
// 동 × 타입(모름 포함) × 층 — 가리킨 줄이 다 있는지
let n = 0;
for (const b of GS.BLDS) for (const t of [null, ...b.types.map((x) => x[0])]) for (const f of [null, 3, 10, 17, 19]) {
  const s = GS.norm({ b: b.id, t, f });
  for (const [id, p] of Object.entries(GS.picks(s))) {
    const e = KB.get(id);
    if (!e) { errs.push(`${b.id}/${t}/${f}: 항목 ${id} 없음`); continue; }
    for (const k of p.rows) { n++; if (!(e.rows || []).some((r) => r[0] === k)) errs.push(`${b.id}/${t}/${f}: ${id} 표에 "${k}" 줄 없음`); }
    for (const h of p.list) { n++; if (!(e.list || []).some((x) => x.startsWith(h))) errs.push(`${b.id}/${t}/${f}: ${id} 목록에 "${h}…" 없음`); }
  }
}
// 입력 검사 — 모르는 값은 버린다
const bad = [GS.norm({ b: 'Z' }), GS.norm({ b: '<script>' }), GS.norm(null), GS.norm('B'), GS.norm({ b: ['B'] }),
  ...['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'].map((b) => GS.norm({ b }))];   // 프로토타입 키로 죽거나 통과하면 안 된다
for (const b of ['constructor', '__proto__', 'toString']) { GS.picks({ b }); GS.typeOf({ b, t: 'x' }); GS.describe({ b }); GS.focus([], { b }, ''); }   // 검사 안 거친 값도 예외 없이
if (bad.some(Boolean)) errs.push('norm이 모르는 동을 받아들임');
const x = GS.norm({ b: 'B', t: 'hack', r: '12a4', f: 99 });
if (x.t !== null || x.r !== '' || x.f !== null) errs.push('norm이 잘못된 타입·호수·층을 걸러내지 않음: ' + JSON.stringify(x));
if (GS.norm({ b: 'B', r: '1804' }).f !== 18) errs.push('1804호 → 18층이 아님');

const uniq = [...new Set(errs)];
if (uniq.length) { console.error(`내 객실 검사 실패 ${uniq.length}건`); uniq.forEach((e) => console.error(' - ' + e)); process.exit(1); }
console.log(`내 객실 검사 통과 — 숙소 ${GS.BLDS.length}곳, 가리킨 줄 ${n}건 모두 kb.js에 있음`);
