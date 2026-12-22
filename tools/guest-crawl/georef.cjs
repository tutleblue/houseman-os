// 가이드맵 핀(그림 좌표) → 실제 위경도. docs/guest/map.js에 lat/lng를 더한다. (node georef.cjs — mkmap.cjs 다음에)
//
// 원리: 공식 가이드맵은 비율이 과장된 그림이라 한 번의 변환으로는 크게 어긋난다.
//  1) 구역마다 OpenStreetMap에서 확인한 **실제 건물 위치**를 기준점(ANCHOR)으로 둔다.
//  2) 기준점끼리로 그림→실제 아핀 변환을 맞춰, 구역 안에서의 **상대 위치**만 그 변환으로 옮긴다(최대 70m로 제한).
//  3) 기준점이 없는 구역(빌리지·골프장 클럽하우스)은 지도에 찍지 않고 목록으로만 둔다(추측 금지).
// 기준점 출처: OSM API 0.6 map (2026-09-27) — 건물 윤곽 중심, 곤돌라(aerialway) 끝점.
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, '..', '..', 'docs', 'guest', 'map.js');
const src = fs.readFileSync(FILE, 'utf8');
const data = JSON.parse(src.match(/const GuestMap = ([\s\S]*?);\n/)[1]);

// 구역 → 실제 위치 [위도, 경도, 근거]
const ANCHOR = {
  '비바 플렉스 몰': [37.64549, 127.68018, 'OSM 소노벨 B동 건물 (몰은 지하 1층)'],
  '소노벨 Tower B': [37.64549, 127.68018, 'OSM 소노벨 B동 건물'],
  '소노캄': [37.64781, 127.68186, 'OSM 소노벨 E동 건물 = 소노캄 비발디파크 노드'],
  '소노벨 D': [37.64825, 127.68266, 'OSM 소노벨 D동 건물'],
  '소노펫': [37.64818, 127.68300, 'OSM 소노펫클럽앤리조트 노드·D동 옆 건물'],
  '메인센터': [37.64529, 127.68209, 'OSM 비발디파크 스키월드 건물(곤돌라 출발점 옆)'],
  '오션월드': [37.64924, 127.68603, 'OSM 오션월드(water_park) 영역'],
  '소노펠리체 클럽하우스': [37.65175, 127.68305, 'OSM 소노펠리체 타워 단지 중앙 건물'],
  '소노펠리체 타워센터': [37.65202, 127.68240, 'OSM 소노펠리체 타워 단지'],
  '소노펠리체': [37.65175, 127.68305, 'OSM 소노펠리체 타워 단지'],
  '곤돌라 정상': [37.63741, 127.69027, 'OSM 곤돌라 도착점 건물'],
  '스노위랜드': [37.64377, 127.69291, 'OSM 스노위 곤돌라 도착점 건물'],
};
// 기준점 없음 — 지도에 찍지 않는다
const NO_ANCHOR = new Set(['소노펠리체 빌리지', '소노펠리체CC East', '소노펠리체CC West']);

// 아핀 변환: 그림(x,y) → (위도, 경도). 구역 중앙값과 기준점으로 최소제곱
const med = (a) => { const s = a.slice().sort((p, q) => p - q); return s[s.length >> 1]; };
const pts = [];
for (const [z, [lat, lng]] of Object.entries(ANCHOR)) {
  const ps = data.pins.filter((p) => p.z === z);
  if (ps.length) pts.push({ z, x: med(ps.map((p) => p.x)), y: med(ps.map((p) => p.y)), lat, lng });
}
function solve(A, b) { // 3x3 정규방정식
  const n = 3, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
function fit(key) {
  const AtA = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], Atb = [0, 0, 0];
  for (const p of pts) { const r = [p.x, p.y, 1]; for (let i = 0; i < 3; i++) { Atb[i] += r[i] * p[key]; for (let j = 0; j < 3; j++) AtA[i][j] += r[i] * r[j]; } }
  return solve(AtA, Atb);
}
const fLat = fit('lat'), fLng = fit('lng');
const toLL = (x, y) => [fLat[0] * x + fLat[1] * y + fLat[2], fLng[0] * x + fLng[1] * y + fLng[2]];
const M_LAT = 111000, M_LNG = 88000;
console.log('기준점 잔차(아핀 한 번으로 옮겼을 때 어긋남):');
for (const p of pts) { const [la, ln] = toLL(p.x, p.y); console.log(`  ${p.z.padEnd(12)} ${Math.round(Math.hypot((la - p.lat) * M_LAT, (ln - p.lng) * M_LNG))}m`); }

const CAP = 70; // 구역 안 상대 위치는 최대 70m
let placed = 0, off = 0;
const zc = Object.fromEntries(pts.map((p) => [p.z, p]));
for (const p of data.pins) {
  const a = ANCHOR[p.z];
  if (NO_ANCHOR.has(p.z)) { p.lat = null; p.lng = null; off++; continue; }
  if (!a) continue;                                                  // 아래에서 아핀 변환으로
  const c = zc[p.z] || { x: p.x, y: p.y };
  const [la0, ln0] = toLL(c.x, c.y), [la1, ln1] = toLL(p.x, p.y);
  let dy = (la1 - la0) * M_LAT, dx = (ln1 - ln0) * M_LNG;
  const d = Math.hypot(dx, dy); if (d > CAP) { dx *= CAP / d; dy *= CAP / d; }
  p.lat = +(a[0] + dy / M_LAT).toFixed(6); p.lng = +(a[1] + dx / M_LNG).toFixed(6);
  placed++;
}
// '야외 별관'처럼 구역 기준점이 없는 핀은 아핀 변환 그대로 (메인센터·오션월드 사이라 오차가 작다)
for (const p of data.pins) if (p.lat === undefined) { const [la, ln] = toLL(p.x, p.y); p.lat = +la.toFixed(6); p.lng = +ln.toFixed(6); placed++; }
data.anchors = Object.fromEntries(Object.entries(ANCHOR).map(([z, [la, ln, why]]) => [z, { lat: la, lng: ln, why }]));
data.center = [37.6466415, 127.6809903];   // 공식홈 '오시는 길'의 비발디파크 좌표
data.geo = 'OSM 기준점 + 가이드맵 상대 위치(건물 단위 근사)';
const out = src.replace(/const GuestMap = [\s\S]*?;\n/, `const GuestMap = ${JSON.stringify(data, null, 0).replace(/\},\{/g, '},\n  {')};\n`);
fs.writeFileSync(FILE, out);
console.log(`지도에 찍음 ${placed} · 위치 미확보(목록만) ${off}`);
