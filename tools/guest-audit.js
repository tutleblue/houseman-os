/* 투숙객 안내(docs/guest) 유출 검사 — kb.js를 고친 뒤 반드시 돌린다.
   node tools/guest-audit.js

   1) 손님 화면에 나갈 글(안내 항목 + index.html)에 내부 업무 용어·비밀 흔적이 없는지
   2) 안내에 적힌 전화번호가 전부 공식홈에서 옮긴 공개 번호인지 (하우스맨 앱의 공개 자료에 있는 번호만 허용)
   3) 손님 앱이 하우스맨 데이터 계층(store.js·team.json·GitHub API)을 건드리지 않는지 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', 'docs');
const G = path.join(ROOT, 'guest');
const read = (p) => fs.readFileSync(p, 'utf8');
let fail = 0;
const bad = (msg) => { fail++; console.log('  ✗ ' + msg); };

// kb.js를 브라우저 없이 읽는다
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(read(path.join(G, 'kb.js')), ctx);
const KB = ctx.window.GuestKB;
const entries = KB.all('2000-01-01'); // 기한이 지난 항목까지 전부
const text = JSON.stringify(entries) + '\n' + read(path.join(G, 'index.html')).replace(/<!--[\s\S]*?-->/g, '');

console.log(`안내 항목 ${entries.length}개 검사`);

/* 1) 금지어 — 하우스맨 업무·현장 전용 말과 비밀 흔적 */
const BANNED = [
  '하우스맨', '투입', '린넨', '비밀번호', '비번', '도어락', '카드키', '상황실', '추침', '이관', '인계', '직원', '근무',
  '창고', '구배', '지정객실', '수트카', '세미취사', '불출', '오크동', '파인동', '체리동', '메이플동', '노블리안동', '재실',
  '내부', '사내', 'SOP', '감점', '습득일', 'D-7',
];
const SECRET = [/ghp_[A-Za-z0-9]{10,}/, /github_pat_/, /AIza[0-9A-Za-z_-]{20,}/, /sk-[A-Za-z0-9]{20,}/, /sk-ant-/, /Bearer\s+[A-Za-z0-9._~+/-]{20,}/];   // 실제 토큰은 20자 이상 — "Bearer member"(무기명 회원) 같은 말은 통과
for (const w of BANNED) if (text.includes(w)) bad(`금지어 "${w}"`);
for (const re of SECRET) if (re.test(text)) bad(`비밀 흔적 ${re}`);

/* 2) 전화번호 — 공개 자료에 있는 번호만 */
const pub = read(path.join(ROOT, 'venues.js')) + read(path.join(ROOT, 'mapdata.js'));
const store = read(path.join(ROOT, 'store.js'));
// store.js에서는 custVisible:true 인 공식 자료 본문만 허용 근거로 쓴다 (내부 카드의 번호는 근거가 될 수 없다)
const official = [...store.matchAll(/custVisible: true[\s\S]*?content: '((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]).join('\n');
// 공식홈 상세에서 따로 모은 번호 (출처 URL과 함께 적어 둔 목록)
const extra = read(path.join(__dirname, 'guest-public-numbers.txt')).split('\n').filter((l) => !l.startsWith('#')).join('\n');
const allowed = pub + official + extra;
const ALWAYS = new Set(['119', '1588-4888']);
const nums = new Set((JSON.stringify(entries).match(/\b(0\d{1,2}-\d{3,4}-\d{4}|1\d{3}-\d{4}|119)\b/g) || []));
for (const n of nums) if (!ALWAYS.has(n) && !allowed.includes(n)) bad(`공개 자료에 없는 전화번호 ${n}`);
const ext = new Set((JSON.stringify(entries).match(/내선 ?\d{3,4}/g) || []).map((s) => s.replace(/\D/g, '')));
for (const n of ext) if (!new RegExp('내선 ?' + n).test(allowed)) bad(`공개 자료에 없는 내선 ${n}`);
console.log(`전화번호 ${nums.size}개 · 내선 ${ext.size}개 확인`);

/* 2-1) 번역 파일(docs/guest/i18n/*.json) — 원문에 없는 전화번호가 생기거나 금지어·비밀 흔적이 끼면 안 된다 */
const I18N = path.join(G, 'i18n');
for (const f of fs.existsSync(I18N) ? fs.readdirSync(I18N).filter((x) => x.endsWith('.json')) : []) {
  const tr = read(path.join(I18N, f));
  for (const w of BANNED) if (tr.includes(w)) bad(`i18n/${f}: 금지어 "${w}"`);
  for (const re of SECRET) if (re.test(tr)) bad(`i18n/${f}: 비밀 흔적 ${re}`);
  for (const n of new Set(tr.match(/\b(0\d{1,2}-\d{3,4}-\d{4}|1\d{3}-\d{4})\b/g) || [])) if (!nums.has(n) && !ALWAYS.has(n)) bad(`i18n/${f}: 원문에 없는 전화번호 ${n}`);
}

/* 3) 하우스맨 데이터 계층과 분리됐는지 */
for (const f of fs.readdirSync(G).filter((x) => /\.(js|html|css|webmanifest)$/.test(x))) {
  const s = read(path.join(G, f));
  for (const w of ['store.js', 'team.json', 'api.github.com', 'localStorage.getItem(\'hos', 'houseman-os-data', 'sync.js'])
    if (s.includes(w)) bad(`${f}가 하우스맨 데이터(${w})를 참조`);
}

/* 3-1) 키가 코드에 섞이지 않았는지 — 손님 앱과 서버 함수 폴더 전체 (키는 Cloudflare 비밀값에만) */
const KEYS = [/AIza[0-9A-Za-z_-]{20,}/, /AQ\.[0-9A-Za-z_-]{30,}/, /sk-[A-Za-z0-9]{20,}/, /sk-ant-/, /ghp_[A-Za-z0-9]{10,}/, /github_pat_/];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => x.isDirectory() ? (['node_modules', '.wrangler'].includes(x.name) ? [] : walk(path.join(d, x.name))) : [path.join(d, x.name)]);
for (const f of [...walk(G), ...walk(path.join(__dirname, '..', 'cloudflare'))].filter((x) => /\.(js|mjs|html|css|toml|json|webmanifest|txt|md)$|_headers$|\.dev\.vars$/.test(x))) {
  const s = read(f);
  for (const re of KEYS) if (re.test(s)) bad(`${path.relative(path.join(__dirname, '..'), f)}에 키로 보이는 값 (${re})`);
}

/* 4) 항목 모양 */
const ids = new Set();
for (const e of entries) {
  if (ids.has(e.id)) bad(`id 중복 ${e.id}`); ids.add(e.id);
  if (!KB.CAT_OF[e.cat]) bad(`${e.id}: 없는 분류 ${e.cat}`);
  if (!e.t || !e.a) bad(`${e.id}: 제목/답 없음`);
}

console.log(fail ? `\n실패 ${fail}건` : '\n통과 — 손님에게 내보내도 되는 내용만 있습니다.');
process.exit(fail ? 1 : 0);
