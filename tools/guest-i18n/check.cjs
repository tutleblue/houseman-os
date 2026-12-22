/* 번역 검사 — node tools/guest-i18n/check.cjs [en ja zh] [--chunks]
   오류(종료 코드 1): 원문 숫자(요금·시간·전화·날짜)가 번역에서 빠짐 · 표/목록 개수가 다름 · {자리표시}가 다름
   경고: 빠진 번역 · 원문이 바뀌어 낡은 번역(앱은 한국어로 보여 줌) · 괄호 밖에 한글이 남음
   --chunks: 합치기 전 tools/guest-i18n/out/{lang}/ 조각을 검사한다(번역 중 자가 점검용) */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const G = path.join(__dirname, '..', '..', 'docs', 'guest');
const ctx = { window: {}, console };
vm.createContext(ctx);
for (const f of ['kb.js', 'i18n.js']) vm.runInContext(fs.readFileSync(path.join(G, f), 'utf8'), ctx);
const KB = ctx.window.GuestKB, I = ctx.window.GuestI18n;
const src = JSON.parse(fs.readFileSync(path.join(__dirname, 'source.json'), 'utf8'));
const args = process.argv.slice(2);
const chunks = args.includes('--chunks');
const langs = args.filter((a) => !a.startsWith('--'));
if (!langs.length) langs.push('en', 'ja', 'zh');

const nums = (s) => (String(s || '').match(/\d+(?:[,.:/~-]\d+)*/g) || []).map((n) => n.replace(/,/g, ''));
// 번역문도 원문(nums)처럼 천 단위 쉼표를 떼고 본다 — 안 그러면 "25,000"이 "25"와 "000"으로 쪼개져 거짓 오류가 난다
const digitsOf = (s) => new Set((String(s || '').replace(/(\d)[,，](?=\d{3})/g, '$1').match(/\d+/g) || []));
const holes = (s) => (String(s || '').match(/\{\w+\}/g) || []).sort().join(',');
const hangulOutside = (s) => /[가-힣]/.test(String(s || '').replace(/\([^)]*\)|（[^）]*）|「[^」]*」|“[^”]*”|'[^']*'|‘[^’]*’/g, ''));

let errors = 0;
for (const lang of langs) {
  let pack;
  if (chunks) {
    const dir = path.join(__dirname, 'out', lang); pack = { ui: {}, names: {}, entries: {} };
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (f === 'ui.json') pack.ui = j; else if (f === 'names.json') pack.names = j; else Object.assign(pack.entries, j);
    }
  } else {
    const f = path.join(G, 'i18n', `${lang}.json`);
    if (!fs.existsSync(f)) { console.log(`[${lang}] 번역 파일 없음`); errors++; continue; }
    pack = JSON.parse(fs.readFileSync(f, 'utf8'));
  }
  const err = [], warn = [];
  const cmp = (where, ko, tr) => {
    if (!tr) { warn.push(`${where}: 번역 없음`); return; }
    // 원문의 숫자 덩어리가 번역에도 있어야 한다(자릿수 구분 쉼표는 무시). 숫자를 풀어 쓰지 않게.
    const have = digitsOf(tr);
    // "2만"처럼 만(×10,000) 단위는 번역이 20,000으로 풀어 써도 되고 2万처럼 둬도 된다
    const man = new Set((String(ko).match(/\d+(?=\s*만(?![원]?\s*\d))/g) || []));
    for (const n of nums(ko)) for (const d of n.match(/\d+/g)) {
      const alt = man.has(d) ? String(Number(d) * 10000) : null;
      if (!have.has(d) && !have.has(String(Number(d))) && !(alt && have.has(alt))) { err.push(`${where}: 숫자 ${d} 빠짐 — "${String(ko).slice(0, 50)}" → "${String(tr).slice(0, 60)}"`); break; }
    }
    if (holes(ko) !== holes(tr)) err.push(`${where}: 자리표시 다름 ${holes(ko)} / ${holes(tr)}`);
    if (hangulOutside(tr)) warn.push(`${where}: 괄호 밖 한글 — "${String(tr).slice(0, 60)}"`);
  };
  for (const s of src.ui) cmp(`ui "${s.slice(0, 30)}"`, s, pack.ui && pack.ui[s]);
  for (const s of src.names) cmp(`이름 "${s}"`, s, pack.names && pack.names[s]);
  for (const e of KB.all('2000-01-01')) {
    const x = pack.entries && pack.entries[e.id];
    if (!x) { warn.push(`항목 ${e.id}: 번역 없음`); continue; }
    if (!chunks && x.h !== I.hash(I.srcOf(e))) warn.push(`항목 ${e.id}: 원문이 바뀜(낡은 번역 — 앱은 한국어로 보여 줌)`);
    const w = (k) => `항목 ${e.id}.${k}`;
    cmp(w('t'), e.t, x.t); cmp(w('a'), e.a, x.a);
    if (e.loc) cmp(w('loc'), e.loc, x.loc);
    if (e.hours) cmp(w('hours'), e.hours, x.hours);
    if (e.src) cmp(w('src'), e.src, x.src);
    if (e.link) cmp(w('link'), e.link[0], x.link);
    const arr = (k, ko, tr, each) => {
      if (!ko) return;
      if (!Array.isArray(tr) || tr.length !== ko.length) { err.push(`${w(k)}: 개수 다름 ${ko.length} / ${Array.isArray(tr) ? tr.length : '-'}`); return; }
      ko.forEach((v, i) => each(v, tr[i], `${k}[${i}]`));
    };
    arr('rows', e.rows, x.rows, (v, t, k) => { if (!Array.isArray(t) || t.length !== 2) err.push(`${w(k)}: [이름, 값] 모양이 아님`); else { cmp(w(k + '.0'), v[0], t[0]); cmp(w(k + '.1'), v[1], t[1]); } });
    arr('list', e.list, x.list, (v, t, k) => cmp(w(k), v, t));
    arr('tel', e.tel && e.tel.map((t) => t[0]), x.tel, (v, t, k) => cmp(w(k), v, t));
    arr('times', e.times && e.times.map((t) => t[0]), x.times, (v, t, k) => cmp(w(k), v, t));
    arr('season', e.season, x.season, (v, t, k) => {
      cmp(w(k + '.label'), v.label, t && t.label);
      arr(k + '.rows', v.rows, t && t.rows, (vv, tt, kk) => { if (!Array.isArray(tt)) err.push(`${w(kk)}: 모양`); else { cmp(w(kk + '.0'), vv[0], tt[0]); cmp(w(kk + '.1'), vv[1], tt[1]); } });
    });
  }
  console.log(`\n[${lang}] 오류 ${err.length} · 경고 ${warn.length}`);
  for (const m of err.slice(0, 60)) console.log('  ✗ ' + m);
  const missing = warn.filter((m) => /번역 없음/.test(m)).length, stale = warn.filter((m) => /원문이 바뀜/.test(m)).length;
  console.log(`  빠진 번역 ${missing} · 낡은 번역 ${stale} · 괄호 밖 한글 ${warn.length - missing - stale}`);
  if (args.includes('--verbose')) for (const m of warn.slice(0, 80)) console.log('  ! ' + m);
  errors += err.length;
}
process.exit(errors ? 1 : 0);
