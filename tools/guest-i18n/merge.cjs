/* 번역 조각 합치기 — tools/guest-i18n/out/{lang}/(entries-*.json | ui.json | names.json) → docs/guest/i18n/{lang}.json
   node tools/guest-i18n/merge.cjs en ja zh
   항목에는 source.json의 원문 지문(h)을 붙인다. 지문이 지금 kb.js와 다르면 앱은 그 항목을 한국어로 보여 준다. */
const fs = require('fs');
const path = require('path');
const src = JSON.parse(fs.readFileSync(path.join(__dirname, 'source.json'), 'utf8'));
const OUT = path.join(__dirname, '..', '..', 'docs', 'guest', 'i18n');
fs.mkdirSync(OUT, { recursive: true });
for (const lang of process.argv.slice(2)) {
  const dir = path.join(__dirname, 'out', lang);
  const pack = { lang, at: src.at, ui: {}, names: {}, entries: {} };
  const prev = path.join(OUT, `${lang}.json`);
  if (fs.existsSync(prev)) Object.assign(pack, JSON.parse(fs.readFileSync(prev, 'utf8')), { at: src.at });   // 부분 재번역 때 기존 것 유지
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (f === 'ui.json') Object.assign(pack.ui, Object.fromEntries(Object.entries(j).filter(([, v]) => v)));
    else if (f === 'names.json') Object.assign(pack.names, Object.fromEntries(Object.entries(j).filter(([, v]) => v)));
    else if (/^entries-/.test(f)) for (const [id, x] of Object.entries(j)) { if (src.entries[id]) pack.entries[id] = { h: src.entries[id].h, ...x }; }
  }
  fs.writeFileSync(prev, JSON.stringify(pack));
  console.log(`${lang}: 항목 ${Object.keys(pack.entries).length}/${Object.keys(src.entries).length} · 문구 ${Object.keys(pack.ui).length}/${src.ui.length} · 이름 ${Object.keys(pack.names).length}/${src.names.length}`);
}
