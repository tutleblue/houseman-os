// 공식 가이드맵 핀 좌표 + 현재 상세 페이지 이름 → docs/guest/map.js (직접 그리는 약도용 데이터)
const fs = require('fs');
const M = require('./markers2.json');
const N = require('./place_names.json');
// 핀이 가리키는 페이지 번호가 다른 곳에 재사용된 경우 — 위치가 다르거나 종류가 달라 믿을 수 없다
const DROP = new Set(['농협', '의무실→피라미사']);
const ZONE = { OCEAN_WORLD: '오션월드', F_MAIN_CENTER: '메인센터', VIVA_FLEX_MALL: '비바 플렉스 몰', CALM: '소노캄', GONDOLA_TOP_REST_AREA: '곤돌라 정상',
  CLUB_HOUSE: '소노펠리체 클럽하우스', F_ANNEX: '야외 별관', MOON: '소노벨 D', SONO_PET_CLUB_VIVALDI_PARK: '소노펫', SB_VP_B: '소노벨 Tower B',
  F_TOWER_CENTER: '소노펠리체 타워센터', SNOWY_LAND: '스노위랜드', CC_VIVALDI: '소노펠리체CC East', FELICE_T_E: '소노펠리체 빌리지', F_WELCOME_CENTER: '소노펠리체 빌리지',
  CC_VIVALDI_WEST: '소노펠리체CC West', CHARGING_STATION: '전기차 충전', FELICE_F: '소노펠리체' };
const KIND = (m) => m.dc ? 'food' : ({ CONVENIENT: 'conv', SHOPPING_MALL: 'shop', REST: 'relax', PLAY: 'play', SPA: 'relax', FEAT: 'pet' }[m.fc] || 'conv');
const pins = [], dropped = [];
for (const m of M) {
  const cur = m.id && N[m.id];
  if (!cur) { dropped.push(m.t + ' (현재 상세 페이지 없음)'); continue; }
  const key = cur.nm !== m.t ? `${m.t}→${cur.nm}` : m.t;
  if (DROP.has(m.t) || DROP.has(key)) { dropped.push(key + ' (페이지 번호 재사용)'); continue; }
  const n = cur.nm.replace(/\s*소노펫 비발디파크$/, '').replace(/\s*\((한우전문점|돼지구이 전문점)\)$/, '');
  if (pins.some((p) => p.n === n && Math.abs(p.x - m.x) < 30)) continue;
  pins.push({ n, d: String(cur.loc || m.d).replace(/\s+/g, ' ').trim(), x: m.x, y: m.y, k: KIND(m), z: ZONE[m.loc] || '' });
}
// 좌표가 가장 믿을 만하다 — 구역 이름은 모인 핀들의 중심에 단다(비바 플렉스 몰로 분류됐지만 소노캄 쪽 좌표인 곳이 있다)
const zones = {};
for (const p of pins) if (p.z && !/전기차|야외 별관/.test(p.z)) (zones[p.z] = zones[p.z] || []).push(p);
const zl = Object.entries(zones).map(([name, ps]) => {
  const xs = ps.map((p) => p.x).sort((a, b) => a - b), ys = ps.map((p) => p.y).sort((a, b) => a - b);
  return { name, x: xs[xs.length >> 1], y: ys[ys.length >> 1], n: ps.length };
});
const xs = pins.map((p) => p.x), ys = pins.map((p) => p.y);
const pad = 70, view = [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) - Math.min(...xs) + pad * 2, Math.max(...ys) - Math.min(...ys) + pad * 2];
const src = `/* 비발디파크 약도 데이터 — 자동 생성(${new Date().toISOString().slice(0, 10)}). 손으로 고치지 말고 다시 생성할 것.
   좌표: 소노 공식홈 가이드맵(2880×1920) 핀 위치. 공식 지도 그림은 쓰지 않는다 — 앱이 점과 이름만 직접 그린다.
   이름·위치: 핀이 가리키는 **현재** 상세 페이지 기준. 가이드맵이 2025-02판이라 폐점·개명된 곳이 있어 걸렀다.
   뺀 곳: ${dropped.join(', ')} */
'use strict';
const GuestMap = ${JSON.stringify({ at: '2026-09-27', view, zones: zl, pins }, null, 0).replace(/\},\{/g, '},\n  {')};
(typeof window !== 'undefined' ? window : globalThis).GuestMap = GuestMap;
`;
fs.writeFileSync(require('path').join(__dirname, '..', '..', 'docs', 'guest', 'map.js'), src);
console.log('pins', pins.length, 'zones', zl.length, 'view', view.join(','), '\ndropped', dropped.join(' | '));
