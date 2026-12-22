// Nuxt 3 payload(__NUXT_DATA__, devalue 평탄 배열)를 풀어 객체로 만든다
import fs from 'fs';
export function payload(html) {
  const m = html.match(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  const arr = JSON.parse(m[1]);
  const memo = new Map();
  const R = (i) => {
    if (typeof i !== 'number' || i < 0) return i === -1 ? undefined : i;
    if (memo.has(i)) return memo.get(i);
    const v = arr[i];
    if (v === null || typeof v !== 'object') { memo.set(i, v); return v; }
    if (Array.isArray(v)) {
      if (typeof v[0] === 'string' && ['Reactive', 'ShallowReactive', 'Ref', 'ShallowRef', 'EmptyRef', 'EmptyShallowRef'].includes(v[0])) { const x = R(v[1]); memo.set(i, x); return x; }
      if (v[0] === 'Set') { const s = []; memo.set(i, s); v.slice(1).forEach((k) => s.push(R(k))); return s; }
      if (v[0] === 'Date') { memo.set(i, v[1]); return v[1]; }
      const out = []; memo.set(i, out); for (const k of v) out.push(R(k)); return out;
    }
    const o = {}; memo.set(i, o);
    for (const [k, x] of Object.entries(v)) o[k] = R(x);
    return o;
  };
  return R(0);
}
// 객체 트리에서 조건에 맞는 객체를 모두 찾는다
export function findAll(root, pred, lim = 5000) {
  const out = [], seen = new Set(), st = [root];
  while (st.length && out.length < lim) {
    const x = st.pop();
    if (!x || typeof x !== 'object' || seen.has(x)) continue;
    seen.add(x);
    if (!Array.isArray(x) && pred(x)) out.push(x);
    for (const v of Object.values(x)) if (v && typeof v === 'object') st.push(v);
  }
  return out;
}
if (process.argv[1] && process.argv[1].endsWith('nuxt.mjs') && process.argv[2]) {
  const p = payload(fs.readFileSync(process.argv[2], 'utf8'));
  const marks = findAll(p, (o) => 'guideMapMarkerSeq' in o);
  const maps = findAll(p, (o) => 'guideMapSeq' in o && !('guideMapMarkerSeq' in o));
  console.log('maps', maps.length, maps.slice(0, 5).map((m) => Object.keys(m).join(',')).join(' | '));
  console.log('markers', marks.length);
  const filt = (m) => (m.filterList || []).map((f) => f && (f.filterNm || f.name || f.codeNm || JSON.stringify(f).slice(0, 60))).join('/');
  fs.writeFileSync('markers.json', JSON.stringify(marks.map((m) => ({ seq: m.guideMapMarkerSeq, map: m.guideMapSeq, type: m.type, x: m.left, y: m.top, t: m.title, d: m.detail, f: filt(m), url: m.url })), null, 1));
  console.log(marks.slice(0, 5).map((m) => [m.title, m.left, m.top, m.type, filt(m), m.url].join(' | ')).join('\n'));
}
