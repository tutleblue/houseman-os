// 소노 공식홈 비발디파크 구역 크롤러 — robots.txt: Allow all(2026-09-27 확인). 동시 3, 요청 간격 250ms로 천천히.
// 사용: node crawl.mjs <최대쪽수> [시드파일] [출력.jsonl]   예) node crawl.mjs 700 seeds2.txt pages.jsonl
// 결과(한 줄에 한 쪽): url, title, heads, kv[dt/dd 쌍], text(서버가 그린 본문), ptext(화면을 그린 뒤 채워지는 쪽의 payload 글자), links
// 결과 파일은 크니 저장소에 넣지 말 것. 정리한 내용만 docs/guest/kb.js로 옮긴다(손님 말투로, 공식 공개 정보만).
// 같이 쓰는 것: nuxt.mjs(페이지 데이터 풀기) · mkmap.cjs(가이드맵 핀 → docs/guest/map.js) · faq.json(공식 FAQ 101개, faq/list API)
import fs from 'fs';
import { payload } from './nuxt.mjs';
const BASE = 'https://www.sonohotelsresorts.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const ALLOW = /^\/(complex_vp|belle_vp|calm_vp|felice_vp|village_vp|oceanWorld|skiboard|snowyland|footer\/customerCenter)(\/|$|\?)/;
const DENY = /\/(reserve|mysono|member|login)\b|\.(jpg|png|pdf|zip)$/i;
const SEEDS = process.argv[3] ? fs.readFileSync(process.argv[3],'utf8').trim().split(/\r?\n/) : ['/complex_vp', '/complex_vp/aboutus', '/complex_vp/guidemap', '/complex_vp/location', '/complex_vp/notice',
  '/complex_vp/roomsviewall', '/complex_vp/diningviewall', '/complex_vp/facilitiesviewall', '/complex_vp/featured', '/complex_vp/entertainment',
  '/complex_vp/sauna', '/complex_vp/shopping', '/complex_vp/relaxtion', '/complex_vp/conveniences', '/complex_vp/restaurant', '/complex_vp/bakery',
  '/complex_vp/bistro', '/complex_vp/highlight', '/complex_vp/discover', '/complex_vp/group', '/complex_vp/event', '/complex_vp/sonopetclubnresort',
  '/belle_vp', '/calm_vp', '/felice_vp', '/village_vp', '/oceanWorld', '/oceanWorld/stauts', '/oceanWorld/attraction', '/oceanWorld/notice',
  '/oceanWorld/event', '/oceanWorld/discount', '/skiboard', '/skiboard/discount', '/snowyland', '/snowyland/discount', '/footer/customerCenter'];
const MAX = Number(process.argv[2] || 700);

const seen = new Set(), queue = [...SEEDS];
const out = fs.createWriteStream(process.argv[4] || 'pages.jsonl', { flags: 'w' });
const dec = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'");
const txt = (h) => dec(h.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|div|h\d|tr|dd|dt)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

function parse(url, html) {
  const title = dec((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  let body = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<svg[\s\S]*?<\/svg>/gi, '');
  const main = (body.match(/<main[\s\S]*?<\/main>/i) || [body])[0].replace(/<(header|footer|nav)[\s\S]*?<\/\1>/gi, '');
  const kv = [];
  const re = /<dt[^>]*>([\s\S]*?)<\/dt>\s*<(dd|div)[^>]*>([\s\S]*?)<\/\2>/gi;
  let m; while ((m = re.exec(main))) { const k = txt(m[1]); const v = txt(m[3]); if (k && k.length < 40 && v) kv.push([k, v.slice(0, 1500)]); }
  const heads = [...main.matchAll(/<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/gi)].map((x) => txt(x[2])).filter(Boolean).slice(0, 40);
  const alts = [...main.matchAll(/<img[^>]+alt="([^"]{2,120})"/gi)].map((x) => dec(x[1])).slice(0, 60);
  const links = [...new Set([...html.matchAll(/href="(\/[^"#]*)"/g)].map((x) => dec(x[1]).split('#')[0]))];
  // 화면을 그린 뒤에야 채워지는 페이지는 본문이 비어 있다 — payload의 한글 문자열을 따로 모은다
  let ptext = '';
  try {
    const p = payload(html); const seenS = new Set(); const acc = [];
    const walk = (x, d) => { if (d > 40 || x == null) return; if (typeof x === 'string') { const t = x.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); if (t.length >= 6 && /[가-힣]/.test(t) && !seenS.has(t)) { seenS.add(t); acc.push(t); } return; } if (typeof x === 'object') { if (seenW.has(x)) return; seenW.add(x); for (const v of Object.values(x)) walk(v, d + 1); } };
    const seenW = new Set(); walk(p, 0); ptext = acc.join('\n').slice(0, 60000);
  } catch {}
  return { url, title, heads, kv, alts, text: txt(main).slice(0, 20000), ptext, links };
}

async function get(path) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(BASE + path, { headers: { 'user-agent': UA, 'accept-language': 'ko-KR,ko;q=0.9' } });
      if (r.status === 404) return null;
      if (r.ok) return await r.text();
    } catch { /* 재시도 */ }
    await new Promise((s) => setTimeout(s, 1500 * (i + 1)));
  }
  return null;
}

let n = 0, active = 0;
await new Promise((done) => {
  const tick = async () => {
    while (active < 3 && queue.length && n < MAX) {
      const p = queue.shift();
      if (seen.has(p)) continue;
      seen.add(p); n++; active++;
      (async () => {
        const html = await get(p);
        if (html) {
          const d = parse(p, html);
          out.write(JSON.stringify(d) + '\n');
          for (const l of d.links) if (ALLOW.test(l) && !DENY.test(l) && !seen.has(l) && !queue.includes(l)) queue.push(l);
          if (n % 25 === 0) console.log(n, 'pages · queue', queue.length, '·', p);
        }
        await new Promise((s) => setTimeout(s, 250));
        active--;
        if ((!queue.length || n >= MAX) && active === 0) done(); else tick();
      })();
    }
    if ((!queue.length || n >= MAX) && active === 0) done();
  };
  tick();
});
out.end();
console.log('DONE', n, 'pages; unvisited queue', queue.length);
fs.writeFileSync('queue-left.txt', queue.join('\n'));
