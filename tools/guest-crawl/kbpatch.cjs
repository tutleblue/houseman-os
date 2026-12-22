/* kb.js 항목 고치기 — 공식 원문 인용을 확인한 것만 반영한다.
   node tools/guest-crawl/kbpatch.cjs <패치.cjs> <원문폴더...> [--dry]
   패치 파일: module.exports = [ { id, set?, add?, remove?, drop?, src: ['원문 그대로 인용', …], after?, entry? } ]
     set    : 필드를 통째로 바꾼다 ({ a: '…', hours: '…', rows: [...] })
     add    : 배열 필드 끝에 더한다 ({ list: ['…'], rows: [['…','…']], tel: [['…','…']] })
     remove : 배열 필드에서 이 글자로 시작하는 줄을 뺀다 ({ list: ['앞부분'], rows: ['행 이름'] })
     drop   : 필드를 지운다 (['hours'])
     entry  : 새 항목 전체 (after 항목 뒤에 넣는다)
     src    : 근거 인용. 원문폴더의 글(공백·줄바꿈 무시)에 **그대로** 있어야 한다. 하나라도 없으면 아무것도 쓰지 않고 멈춘다.
   원문폴더: 재수집 결과(by/*.txt, faq_now.json …). 인용 확인은 한글·숫자·영문만 남겨 비교한다(표 칸 사이 공백 차이 무시). */
const fs = require('fs');
const path = require('path');
const KB = path.join(__dirname, '..', '..', 'docs', 'guest', 'kb.js');
const [patchFile, ...rest] = process.argv.slice(2);
const DRY = rest.includes('--dry');
const dirs = rest.filter((x) => x !== '--dry');
const patches = require(path.resolve(patchFile));

// ── 원문 모으기 ──
const squash = (s) => String(s).replace(/\\n/g, ' ').replace(/[^0-9A-Za-z가-힣₩%~:.,/()·\-+]/g, '').replace(/[·]/g, '');
let corpus = '';
for (const d of dirs) {
  const walk = (p) => { const st = fs.statSync(p); if (st.isDirectory()) for (const f of fs.readdirSync(p)) walk(path.join(p, f)); else if (/\.(txt|json|md)$/.test(p) && !/kb-|report-|AGENT/.test(path.basename(p))) corpus += squash(fs.readFileSync(p, 'utf8')); };
  walk(d);
}
let bad = 0;
for (const p of patches) for (const q of p.src || []) if (!corpus.includes(squash(q))) { bad++; console.log(`✗ [${p.id}] 원문에 없음: "${q}"`); }
for (const p of patches) if (!p.src || !p.src.length) { bad++; console.log(`✗ [${p.id}] 근거 인용(src)이 없음`); }
if (bad) { console.log(`인용 확인 실패 ${bad}건 — 아무것도 쓰지 않았다.`); process.exit(1); }

// ── kb.js 항목 위치 찾기 (문자열·주석 안의 괄호는 건너뛴다) ──
let src = fs.readFileSync(KB, 'utf8');
function span(id) {
  const m = new RegExp(`\\{\\s*id:\\s*'${id.replace(/[-]/g, '\\-')}'`).exec(src);
  if (!m) return null;
  let i = m.index, depth = 0, q = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') { depth--; if (depth === 0) return [m.index, i + 1]; }
  }
  return null;
}
// ── 값 → JS 글 ──
const str = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
const val = (v) => (Array.isArray(v) ? `[${v.map(val).join(', ')}]` : v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `${/^[a-z]\w*$/i.test(k) ? k : str(k)}: ${val(x)}`).join(', ')} }` : typeof v === 'string' ? str(v) : String(v));
const ORDER = ['id', 'cat', 't', 'k', 'a', 'loc', 'hours', 'times', 'season', 'rows', 'list', 'link', 'tel', 'see', 'src', 'until', 'off', 'bld'];
function emit(e) {
  const keys = [...ORDER.filter((k) => k in e), ...Object.keys(e).filter((k) => !ORDER.includes(k))];
  const head = keys.filter((k) => ['id', 'cat', 't', 'k'].includes(k)).map((k) => `${k}: ${val(e[k])}`).join(', ');
  const body = keys.filter((k) => !['id', 'cat', 't', 'k'].includes(k)).map((k) => `      ${k}: ${val(e[k])}`).join(',\n');
  return `{ ${head}${body ? ',\n' + body : ''} }`;
}

// ── 지금 값 읽기 ──
global.window = global;
delete require.cache[require.resolve(KB)];
require(KB);
const cur = (id) => { const e = window.GuestKB.get(id); return e ? JSON.parse(JSON.stringify(e)) : null; };

let changed = 0;
for (const p of patches) {
  if (p.entry) {
    if (span(p.entry.id)) { console.log(`✗ 새 항목 id가 이미 있음: ${p.entry.id}`); process.exit(1); }
    const at = span(p.after); if (!at) { console.log(`✗ after 항목 없음: ${p.after}`); process.exit(1); }
    src = src.slice(0, at[1]) + ',\n    ' + emit(p.entry) + src.slice(at[1]);
    changed++; console.log(`+ 새 항목 ${p.entry.id} (${p.after} 뒤)`); continue;
  }
  const e = cur(p.id); const sp = span(p.id);
  if (!e || !sp) { console.log(`✗ 항목 없음: ${p.id}`); process.exit(1); }
  for (const [k, v] of Object.entries(p.set || {})) e[k] = v;
  for (const [k, lines] of Object.entries(p.remove || {})) {
    if (!Array.isArray(e[k])) continue;
    e[k] = e[k].filter((x) => !lines.some((l) => (Array.isArray(x) ? x[0] : x).startsWith(l)));
  }
  for (const [k, v] of Object.entries(p.add || {})) e[k] = [...(e[k] || []), ...v];
  for (const k of p.drop || []) delete e[k];
  src = src.slice(0, sp[0]) + emit(e) + src.slice(sp[1]);
  changed++; console.log(`~ ${p.id}${p.set ? ' set:' + Object.keys(p.set).join(',') : ''}${p.add ? ' add:' + Object.keys(p.add).join(',') : ''}${p.remove ? ' remove:' + Object.keys(p.remove).join(',') : ''}${p.drop ? ' drop:' + p.drop.join(',') : ''}`);
}
if (DRY) { console.log(`(시험) ${changed}건 — 쓰지 않음`); process.exit(0); }
fs.writeFileSync(KB, src);
// 다시 읽혀야 한다
delete require.cache[require.resolve(KB)]; global.GuestKB = undefined; require(KB);
console.log(`반영 ${changed}건 · 항목 ${window.GuestKB.all().length}개`);
