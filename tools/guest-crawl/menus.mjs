/* 재수집 시작 쪽 목록 — 공식 메뉴 API에서 비발디파크 8개 구역의 메뉴 주소를 받아 <폴더>/menus_all.json으로.
   node tools/guest-crawl/menus.mjs <수집폴더> [고를 주소 정규식]
   예) 겨울 자료만: node tools/guest-crawl/menus.mjs D:/vp-winter "^(skiboard|snowyland|oceanWorld)/"
   다음: node tools/guest-crawl/render.mjs <수집폴더> 120 8 → split.cjs → by/*.txt 를 kb.js와 대조 → kbpatch.cjs */
import fs from 'node:fs';
import path from 'node:path';
const [dir, re] = process.argv.slice(2);
if (!dir) { console.log('폴더를 적어 주세요'); process.exit(1); }
const BRANDS = ['complex_vp', 'belle_vp', 'calm_vp', 'felice_vp', 'village_vp', 'oceanWorld', 'skiboard', 'snowyland'];
const API = 'https://www.sonohotelsresorts.com/api/hms/user/management/menus/list?lang=ko&deviceType=MO&mobileAppYn=N&brandUrlPrefix=';
const got = await Promise.all(BRANDS.map(async (b) => {
  const j = await (await fetch(API + b, { signal: AbortSignal.timeout(15000) })).json();
  if (!j.success || !Array.isArray(j.body)) throw new Error('메뉴 응답 모양이 다름: ' + b);
  const flat = (l) => l.flatMap((m) => [m, ...flat(m.children || m.childMenus || m.subMenus || [])]);
  return flat(j.body).map((m) => ({ brand: b, nm: m.menuNm, suf: m.urlSuffix || '', ext: m.externalUrl || null }));
}));
const all = got.flat(), pick = re ? all.filter((m) => new RegExp(re).test(`${m.brand}/${m.suf}`)) : all;
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'menus_all.json'), JSON.stringify(pick, null, 1));
for (const m of pick) console.log(`${m.brand}/${m.suf}\t${m.nm}${m.ext ? '\t→ ' + m.ext : ''}`);
console.log(`${all.length}개 중 ${pick.length}개`);
