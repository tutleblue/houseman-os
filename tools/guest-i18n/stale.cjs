/* 다시 번역할 것만 뽑기 — node tools/guest-i18n/extract.cjs 다음에 실행
   node tools/guest-i18n/stale.cjs [en ja zh]
   → tools/guest-i18n/todo.json  { entries:{id: 한국어 원문 + why}, ui:[…], names:[…] }  언어별로 빠진 것을 합친 목록
   entries: 번역이 없거나 원문 지문(h)이 달라진 항목. ui·names: 사전에 없는 문구.
   이걸 보고 out/{lang}/stale.json({ entries, ui, names })을 쓴 뒤 merge-stale.cjs → check.cjs.
   merge.cjs는 옛 조각까지 새 지문으로 덮어 낡은 번역이 정상으로 보이므로 부분 갱신에 쓰지 말 것. */
const fs = require('fs');
const path = require('path');
const src = JSON.parse(fs.readFileSync(path.join(__dirname, 'source.json'), 'utf8'));
const langs = process.argv.slice(2).length ? process.argv.slice(2) : ['en', 'ja', 'zh'];
const out = { entries: {}, ui: new Set(), names: new Set() };
for (const lang of langs) {
  const p = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'guest', 'i18n', `${lang}.json`), 'utf8'));
  let e = 0, u = 0, n = 0;
  for (const [id, x] of Object.entries(src.entries)) {
    const t = p.entries[id];
    if (t && t.h === x.h) continue;
    e++; const { h, ...rest } = x; out.entries[id] = { why: t ? '원문이 바뀜' : '번역 없음', ...rest };
  }
  for (const s of src.ui) if (!p.ui[s]) { u++; out.ui.add(s); }
  for (const s of src.names) if (!p.names[s]) { n++; out.names.add(s); }
  console.log(`${lang}: 항목 ${e} · 문구 ${u} · 이름 ${n}`);
}
fs.writeFileSync(path.join(__dirname, 'todo.json'), JSON.stringify({ entries: out.entries, ui: [...out.ui], names: [...out.names] }, null, 1));
