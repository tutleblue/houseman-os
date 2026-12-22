/* 다국어 — 한국어(원문) · English · 日本語 · 中文(简体)

   번역 파일: i18n/{lang}.json  { lang, at, ui:{한국어 원문: 번역}, names:{시설·구역 이름: 번역}, entries:{id:{h, t, a, …}} }
   - 화면 문구는 한국어 원문을 그대로 키로 쓴다(T('…')). 사전에 없으면 한국어가 나온다 — 빈칸은 생기지 않는다.
   - 안내 항목은 id별 번역 + 원문 지문(h). 원문(kb.js)이 바뀌어 지문이 다르면 그 항목은 한국어 원문을 보여 준다(낡은 번역 금지).
   - 요금·시간·전화번호 숫자가 번역에서 빠지거나 바뀌지 않았는지는 tools/guest-i18n/check.cjs가 검사한다.
   번역을 고치거나 새 문구를 넣을 때: node tools/guest-i18n/extract.cjs → 번역 → node tools/guest-i18n/check.cjs */
'use strict';

const GuestI18n = (() => {
  // 번역 파일(i18n/{lang}.json)이 배포된 언어만 켠다. 번역을 넣고 검사(check.cjs)를 통과하면 여기에 추가할 것.
  const READY = ['ko', 'en', 'ja', 'zh'];
  const LANGS = [['ko', '한국어'], ['en', 'English'], ['ja', '日本語'], ['zh', '中文']].filter(([k]) => READY.includes(k));
  const LOCALE = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', zh: 'zh-CN' };
  const SHORT = { ko: 'KO', en: 'EN', ja: 'JA', zh: '中文' };
  const KEY = 'guest-lang';
  const ok = (l) => LANGS.some(([k]) => k === l);

  function pick() {
    try { const q = new URLSearchParams(location.search).get('lang'); if (ok(q)) return q; } catch { /* 무시 */ }
    try { const s = localStorage.getItem(KEY); if (ok(s)) return s; } catch { /* 저장소를 못 쓰는 창 */ }
    for (const l of navigator.languages || [navigator.language || 'ko']) {
      const b = String(l).toLowerCase().slice(0, 2);
      if (ok(b)) return b;
    }
    return ok('en') ? 'en' : 'ko';                                       // 한국어가 아닌 다른 언어 사용자는 (있으면) 영어로
  }
  const lang = typeof location === 'undefined' ? 'ko' : pick();
  let pack = null;

  /* 원문 지문 — 추출 도구(tools/guest-i18n/extract.cjs)와 같은 함수를 쓴다 */
  const hash = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
  const srcOf = (e) => JSON.stringify([e.t, e.a, e.loc || '', e.hours || '', e.rows || [], e.list || [],
    (e.season || []).map((s) => [s.label, s.rows]), (e.times || []).map((x) => x[0]), e.link ? e.link[0] : '', (e.tel || []).map((x) => x[0]), e.src || '']);

  function t(s, vars) {
    let r = (pack && pack.ui && pack.ui[s]) || s;
    if (vars) r = r.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
    return r;
  }
  const name = (s) => (s && pack && pack.names && pack.names[s]) || s;

  const cache = new Map();
  function entry(e) {
    if (!e || !pack || !pack.entries) return e;
    if (cache.has(e)) return cache.get(e);
    const x = pack.entries[e.id];
    let out = e;
    if (x && x.h === hash(srcOf(e))) {
      const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length;
      out = { ...e, t: x.t || e.t, a: x.a || e.a, loc: e.loc ? (x.loc || e.loc) : e.loc, hours: e.hours ? (x.hours || e.hours) : e.hours,
        rows: e.rows && same(e.rows, x.rows) ? x.rows : e.rows, list: e.list && same(e.list, x.list) ? x.list : e.list,
        season: e.season && same(e.season, x.season) ? e.season.map((s, i) => ({ ...s, label: x.season[i].label || s.label, rows: same(s.rows, x.season[i].rows) ? x.season[i].rows : s.rows })) : e.season,
        times: e.times && same(e.times, x.times) ? e.times.map((tm, i) => [x.times[i] || tm[0], tm[1]]) : e.times,
        link: e.link ? [x.link || e.link[0], e.link[1]] : e.link,
        tel: e.tel && same(e.tel, x.tel) ? e.tel.map((tl, i) => [x.tel[i] || tl[0], tl[1]]) : e.tel,
        src: e.src ? (x.src || e.src) : e.src, _tr: true };
    }
    cache.set(e, out);
    return out;
  }

  /* index.html에 박힌 문구 — 글자 마디와 몇몇 속성을 사전으로 바꾼다 */
  function applyStatic(root) {
    if (!pack || !pack.ui) return;
    const w = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement && /^(SCRIPT|STYLE)$/.test(n.parentElement.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = []; let n; while ((n = w.nextNode())) nodes.push(n);
    for (const node of nodes) {
      const raw = node.nodeValue, key = raw.trim();
      if (key && pack.ui[key]) node.nodeValue = raw.replace(key, pack.ui[key]);
    }
    for (const a of ['placeholder', 'aria-label', 'title', 'alt']) {
      (root || document).querySelectorAll(`[${a}]`).forEach((elm) => { const v = elm.getAttribute(a); if (pack.ui[v]) elm.setAttribute(a, pack.ui[v]); });
    }
    if (pack.ui[document.title]) document.title = pack.ui[document.title];
    const md = document.querySelector('meta[name="description"]'); if (md && pack.ui[md.content]) md.content = pack.ui[md.content];
  }

  const ready = (async () => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang;
    if (lang === 'ko') return;
    // 번역을 받기 전엔 화면을 잠깐 숨긴다(한국어가 비쳤다 바뀌지 않게). 무슨 일이 있어도 2.5초 뒤엔 보인다
    document.documentElement.classList.add('i18n-wait');
    setTimeout(() => document.documentElement.classList.remove('i18n-wait'), 2500);
    try {
      const r = await fetch(`i18n/${lang}.json`, { headers: { accept: 'application/json' } });
      if (r.ok) pack = await r.json();
    } catch { /* 번역을 못 받으면 한국어로 */ }
  })();

  function set(l) {
    if (!ok(l)) return;
    try { localStorage.setItem(KEY, l); } catch { /* 무시 */ }
    const u = new URL(location.href); u.searchParams.delete('lang');
    location.replace(u.toString());
  }

  return { LANGS, lang, short: SHORT[lang], locale: LOCALE[lang], ready, t, name, entry, applyStatic, set, hash, srcOf, has: () => !!pack };
})();

if (typeof window !== 'undefined') window.GuestI18n = GuestI18n;
