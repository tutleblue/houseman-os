/* 바뀐 항목만 다시 번역했을 때 합치기 — merge.cjs는 out/ 아래 예전 조각까지 덮어써서 새 번역을 되돌릴 수 있다.
   node tools/guest-i18n/merge-stale.cjs en ja zh
   입력: tools/guest-i18n/out/{lang}/stale.json  ({ entries, ui, names } — stale.json과 같은 모양)
   하는 일: entries는 source.json의 지금 지문(h)을 붙여 그 id만 바꾸고, ui·names는 빈 값이 아닌 것만 더한다. 나머지 번역은 그대로. */
const fs = require('fs');
const path = require('path');
const src = JSON.parse(fs.readFileSync(path.join(__dirname, 'source.json'), 'utf8'));
for (const lang of process.argv.slice(2)) {
  const inF = path.join(__dirname, 'out', lang, 'stale.json');
  const packF = path.join(__dirname, '..', '..', 'docs', 'guest', 'i18n', `${lang}.json`);
  const tr = JSON.parse(fs.readFileSync(inF, 'utf8'));
  const pack = JSON.parse(fs.readFileSync(packF, 'utf8'));
  let e = 0, u = 0, n = 0;
  for (const [id, x] of Object.entries(tr.entries || {})) { if (!src.entries[id]) continue; pack.entries[id] = { h: src.entries[id].h, ...x }; e++; }
  for (const [k, v] of Object.entries(tr.ui || {})) if (v) { pack.ui[k] = v; u++; }
  for (const [k, v] of Object.entries(tr.names || {})) if (v) { pack.names[k] = v; n++; }
  pack.at = src.at;
  fs.writeFileSync(packF, JSON.stringify(pack));
  console.log(`${lang}: 항목 ${e} · 문구 ${u} · 이름 ${n} 교체/추가`);
}
