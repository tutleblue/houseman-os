/* 하우스맨 앱 동기화·명령 시험 — node tools/houseman-sync-test.mjs [docs 폴더]
   가짜 GitHub 저장소 하나와 기기 여러 대(각자 저장 공간·시계)를 만들어 실제 store.js·logic.js를 그대로 돌린다.
   네트워크·실제 저장소에는 닿지 않는다. 이름과 번호는 모두 지어낸 값이다. */
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import crypto, { webcrypto } from 'node:crypto'; import { fileURLToPath } from 'node:url';
const DOCS = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const src = Object.fromEntries(['store.js', 'logic.js', 'mapdata.js', 'roomdata.js', 'venues.js', 'faq.js', 'knowledge.js'].map((f) => [f, fs.readFileSync(path.join(DOCS, f), 'utf8').replace(/^﻿/, '')]));
let CLOCK = Date.parse('2026-12-22T09:00:00+09:00'); const tick = (s = 1) => { CLOCK += s * 1000; };
class FDate extends Date { constructor(...a) { if (a.length) super(...a); else super(CLOCK); } static now() { return CLOCK; } }

/* ── 가짜 GitHub: contents(읽기·쓰기·삭제, 1MB 넘으면 본문 없음), git/blobs ── */
class Hub {
  constructor(repo = 'team/data') { this.repo = repo; this.files = new Map(); this.puts = 0; this.active = 0; this.maxActive = 0; this.hook = null; }
  sha(b) { return crypto.createHash('sha1').update(b).digest('hex'); }
  put(p, text) { this.files.set(p, Buffer.from(text)); }
  json(p = 'data/db.json') { return JSON.parse(this.files.get(p).toString('utf8')); }
  async fetch(url, init = {}) {
    this.active++; this.maxActive = Math.max(this.maxActive, this.active);
    try { await new Promise((r) => setImmediate(r)); return await this.route(new URL(url), init); } finally { this.active--; }
  }
  async route(u, init) {
    const R = (status, body, type = 'application/json') => new Response(status === 204 ? null : Buffer.isBuffer(body) ? body : JSON.stringify(body ?? {}), { status, headers: { 'content-type': type } });
    const m = decodeURIComponent(u.pathname).match(/^\/repos\/([^/]+\/[^/]+)(?:\/(.*))?$/); if (!m || m[1] !== this.repo) return R(404, { message: 'Not Found' });
    const rest = m[2] || '', method = init.method || 'GET', acc = (init.headers || {}).Accept || '';
    if (!rest) return R(200, { default_branch: 'main', permissions: { push: true } });
    const b = rest.match(/^git\/blobs\/(\w+)$/);
    if (b) { for (const f of this.files.values()) if (this.sha(f) === b[1]) return acc.includes('raw') ? R(200, f, 'text/plain') : R(200, { content: f.toString('base64'), encoding: 'base64' }); return R(404); }
    const p = rest.replace(/^contents\//, ''); let cur = this.files.get(p);
    if (method === 'GET') {
      if (!cur) { const kids = [...this.files.keys()].filter((k) => k.startsWith(p + '/')); return kids.length ? R(200, kids.map((k) => ({ type: 'file', name: k.split('/').pop(), path: k, sha: this.sha(this.files.get(k)), size: this.files.get(k).length }))) : R(404, { message: 'Not Found' }); }
      if (acc.includes('raw')) return R(200, cur, 'application/octet-stream');
      const big = cur.length > 1024 * 1024; return R(200, { sha: this.sha(cur), size: cur.length, encoding: big ? 'none' : 'base64', content: big ? '' : cur.toString('base64') });
    }
    const body = JSON.parse(init.body || '{}');
    if (this.hook) { const h = this.hook; const r = await h(p, method, body); if (r) return r; cur = this.files.get(p); }
    if (cur && !body.sha) return R(422, { message: 'sha wasn\'t supplied' }); if (cur && body.sha !== this.sha(cur)) return R(409, { message: 'does not match' });
    if (method === 'DELETE') { this.files.delete(p); return R(200); }
    const buf = Buffer.from(body.content, 'base64'); this.files.set(p, buf); this.puts++; if (this.after) { const a = this.after; this.after = null; a(); }
    return R(cur ? 200 : 201, { content: { sha: this.sha(buf), path: p } });
  }
}
/* ── 기기 한 대 ── */
function device(name, hub, { cfg = true, ls = {}, quota = Infinity } = {}) {
  const box = new Map(Object.entries({ 'hos.device': 'd' + name, 'hos.bld': 'B', ...(cfg ? { 'hos.sync': JSON.stringify({ repo: hub.repo, token: 'TESTTOKEN', branch: 'main', path: 'data/db.json' }) } : {}), ...ls }));
  const st = { quota }; const net = { down: false };
  const localStorage = { getItem: (k) => (box.has(k) ? box.get(k) : null), removeItem: (k) => box.delete(k), setItem: (k, v) => { v = String(v); let n = v.length; for (const [a, b] of box) if (a !== k) n += b.length; if (n > st.quota) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } box.set(k, v); } };
  const timers = [];
  const g = { localStorage, console, Date: FDate, URL: Object.assign(class extends URL {}, { createObjectURL: () => 'blob:test/' + Math.random().toString(36).slice(2), revokeObjectURL() {} }), Blob, Response, TextEncoder, TextDecoder, crypto: webcrypto, btoa, atob, escape, unescape, AbortController,
    setTimeout: (f, ms) => { timers.push([f, ms]); return timers.length; }, clearTimeout() {}, setInterval() {}, document: { visibilityState: 'visible', addEventListener() {} }, navigator: {}, fetch: (u, i) => (net.down ? Promise.reject(new TypeError('Failed to fetch')) : hub.fetch(u, i)) };
  g.window = g; g.self = g; const ctx = vm.createContext(g); for (const f of Object.keys(src)) vm.runInContext(src[f], ctx, { filename: f });
  const get = (x) => vm.runInContext(x, ctx); const Store = get('Store'); Store.load(); if (get("typeof RoomData !== 'undefined'")) { /* 지도 화면을 열었을 때와 같다 */ }
  return { name, Store, Logic: get('Logic'), net, st, box, timers, sync: async () => { tick(); await Store.Sync.pullPush(); tick(); }, db: () => Store.load() };
}
const PNG = 'data:image/jpeg;base64,' + Buffer.from('작은 사진 '.repeat(40)).toString('base64');
let pass = 0; const fails = []; const only = process.argv[3];
const T = async (name, fn) => { if (only && !name.includes(only)) return; try { await fn(); pass++; } catch (e) { fails.push(`${name} — ${String(e.message).split('\n')[0]}`); } };
const ok = (c, m) => { if (!c) throw new Error(m); }; const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${m}: ${x} ≠ ${y}`); };
const stock = (d, item = '바스타올') => d.db().stock.find((s) => s.item === item);
const addStock = (d, o = {}) => d.Store.addRow('stock', { bld: 'B', item: '바스타올', location: '3F 린넨실', category: 'etc', qty: 100, min: null, note: '', ...o }, { worker: '가' });
const setQty = (d, id, q) => d.Store.applyChanges([{ entity: 'stock', entityId: id, field: 'qty', newValue: q }], { worker: d.name });
const pair = async () => { const hub = new Hub(), a = device('a', hub), b = device('b', hub); const id = addStock(a); await a.sync(); await b.sync(); return { hub, a, b, id }; };

/* ── 삭제 ── */
await T('삭제가 동기화 뒤에도 유지된다', async () => { const { hub, a, b, id } = await pair(); tick(); a.Store.delRow('stock', id, { worker: 'a' }); await a.sync(); await b.sync(); await a.sync(); eq([!!stock(a), !!stock(b), hub.json().stock.length], [false, false, 0], '남아 있음'); });
await T('지운 뒤 다른 기기에서 고친 항목은 산다', async () => { const { a, b, id } = await pair(); a.Store.delRow('stock', id, {}); tick(5); b.Store.applyChanges([{ entity: 'stock', entityId: id, field: 'note', newValue: '아직 씀' }], {}); await a.sync(); await b.sync(); await a.sync(); ok(stock(a) && stock(b), '사라짐'); });
await T('전체 비우기가 되살아나지 않는다', async () => { const { hub, a, b } = await pair(); tick(); a.Store.clearOperational(); await a.sync(); await b.sync(); await a.sync(); eq([a.db().stock.length, b.db().stock.length, hub.json().stock.length], [0, 0, 0], '남은 재고'); tick(); addStock(b, { item: '생수' }); await b.sync(); await a.sync(); ok(stock(a, '생수'), '비운 뒤 새로 넣은 것이 사라짐'); });
/* ── 재고 동시 수정 ── */
await T('두 기기가 같은 재고를 고치면 둘 다 반영된다', async () => { const { hub, a, b, id } = await pair(); tick(); setQty(a, id, 90); tick(); setQty(b, id, 95); await a.sync(); await b.sync(); await a.sync(); eq([stock(a).qty, stock(b).qty, hub.json().stock[0].qty], [85, 85, 85], '수량'); });
await T('같은 기기에서 여러 번 동기화해도 두 번 빠지지 않는다', async () => { const { a, b, id } = await pair(); setQty(a, id, 90); await a.sync(); await a.sync(); setQty(a, id, 80); await a.sync(); await b.sync(); await a.sync(); eq([stock(a).qty, stock(b).qty], [80, 80], '수량'); });
await T('저장은 됐는데 응답이 끊겨도 두 번 빠지지 않는다', async () => { const { hub, a, b, id } = await pair(); setQty(a, id, 90); hub.after = () => { a.net.down = true; }; const f = hub.route.bind(hub); hub.route = async (u, i) => { const r = await f(u, i); if (a.net.down && (i.method === 'PUT')) throw new TypeError('끊김'); return r; }; await a.sync(); hub.route = f; a.net.down = false; setQty(a, id, 85); await a.sync(); await b.sync(); eq([stock(a).qty, stock(b).qty, hub.json().stock[0].qty], [85, 85, 85], '수량'); });
await T('올리는 사이 다른 기기가 먼저 올려도(409) 합쳐진다', async () => { const { hub, a, b, id } = await pair(); setQty(a, id, 90); setQty(b, id, 97); let once = true; hub.hook = async (p, m) => { if (once && m === 'PUT') { once = false; await b.Store.Sync.pullPush(); } return null; }; await a.sync(); await a.sync(); await b.sync(); eq([stock(a).qty, stock(b).qty], [87, 87], '수량'); });
await T('오프라인에서 고친 재고가 나중에 합쳐진다', async () => { const { a, b, id } = await pair(); a.net.down = true; setQty(a, id, 90); await a.sync(); setQty(a, id, 70); await a.sync(); setQty(b, id, 110); await b.sync(); a.net.down = false; await a.sync(); await b.sync(); eq([stock(a).qty, stock(b).qty], [80, 80], '수량'); });
/* ── 새 기기 ── */
await T('새 기기가 팀 자료를 초기값으로 덮지 않는다', async () => { const { hub, a } = await pair(); const r = a.db().sources.find((s) => s.id === 'src-B-oak'); a.Store.applyChanges([{ entity: 'sources', entityId: r.id, field: 'content', newValue: '팀이 고친 내용' }], {}); await a.sync(); tick(86400 * 3); const c = device('c', hub); await c.sync(); await a.sync(); eq([hub.json().sources.find((s) => s.id === r.id).content, c.db().sources.find((s) => s.id === r.id).content], ['팀이 고친 내용', '팀이 고친 내용'], '자료'); });
await T('팀이 넣은 자료(시드와 같은 id)가 새 기기 설치일에 밀리지 않는다', async () => { const { hub } = await pair(); const j = hub.json(); const r = j.sources.find((s) => s.id === 'src-B-oak'); r.content = '비공개 서버 원본'; r.updatedAt = '2026-08-01'; hub.put('data/db.json', JSON.stringify(j)); tick(86400); const c = device('c', hub); await c.sync(); eq(hub.json().sources.find((s) => s.id === 'src-B-oak').content, '비공개 서버 원본', '자료'); });
await T('새 기기가 객실 상태를 미확인으로 되돌리지 않는다', async () => { const { hub, a } = await pair(); a.Store.ensureRooms(); const r = a.db().rooms[0]; ok(r, '객실 없음'); tick(); a.Store.setRoomStatus(r.id, 'occupied', { worker: 'a' }); await a.sync(); tick(3600); const c = device('c', hub); c.Store.ensureRooms(); await c.sync(); await a.sync(); eq([a, c].map((d) => d.db().rooms.find((x) => x.id === r.id).status), ['occupied', 'occupied'], '상태'); });
/* ── 용량·사진 ── */
await T('db.json이 1MB를 넘어도 동기화된다', async () => { const { hub, a, b } = await pair(); const j = hub.json(); j.sources.push({ id: 's-big', bld: '*', title: '큰 자료', content: '가'.repeat(420000), updatedAt: '2026-12-01 00:00:00', enabled: true }); hub.put('data/db.json', JSON.stringify(j)); ok(hub.files.get('data/db.json').length > 1024 * 1024, '시험 자료가 작음'); await b.sync(); eq(b.Store.Sync.status, 'synced', b.Store.Sync.lastError || '상태'); ok(b.db().sources.some((s) => s.id === 's-big'), '못 받음'); addStock(a, { item: '생수' }); await a.sync(); await b.sync(); ok(stock(b, '생수'), '못 받음'); });
await T('사진은 db.json이 아니라 따로 올라간다', async () => { const { hub, a, b } = await pair(); const fid = a.Store.addRow('files', { dataUrl: PNG }, { worker: 'a' }); a.Store.addRow('messages', { type: 'text', author: 'a', text: '사진', ts: a.Store.now(), fileId: fid }, {}); await a.sync(); ok(!JSON.stringify(hub.json()).includes('data:image'), 'db.json 안에 사진이 있음'); ok(!JSON.stringify(a.db().files).includes('data:image'), '올린 뒤에도 기기 저장 공간을 차지'); await b.sync(); const f = b.db().files.find((x) => x.id === fid); ok(f && f.path && hub.files.has(f.path), '사진 파일 없음'); ok(await b.Store.fileLoad(fid), '다른 기기에서 안 열림'); eq(hub.files.get(f.path).toString('base64'), PNG.split(',')[1], '사진 내용'); });
await T('예전에 db.json 안에 넣은 사진도 밖으로 옮긴다', async () => { const { hub, a, b } = await pair(); const j = hub.json(); j.files.push({ id: 'f-old1', bld: 'B', dataUrl: PNG, updatedAt: '2026-08-02 00:00:00' }); hub.put('data/db.json', JSON.stringify(j)); await a.sync(); await a.sync(); await b.sync(); await a.sync(); ok(!JSON.stringify(hub.json()).includes('data:image'), '남아 있음'); ok(hub.files.has('files/f-old1.jpg'), '파일 없음'); ok(b.db().files.some((f) => f.id === 'f-old1' && f.path), '연결 끊김'); });
await T('사진을 못 올리면 잃지 않고 다음에 다시 올린다', async () => { const { hub, a } = await pair(); const fid = a.Store.addRow('files', { dataUrl: PNG }, {}); hub.hook = async (p) => (p.startsWith('files/') ? new Response('{}', { status: 502 }) : null); await a.sync(); ok(a.db().files.find((f) => f.id === fid).dataUrl, '기기에서 사라짐'); hub.hook = null; await a.sync(); ok(hub.files.has(`files/${fid}.jpg`), '다시 안 올림'); });
await T('저장 공간이 차면 알려 준다(조용히 유실하지 않는다)', async () => { const hub = new Hub(), a = device('a', hub); let msg = null; a.Store.onSaveError((m) => { msg = m; }); a.st.quota = 10; addStock(a); ok(msg, '알림 없음'); ok(stock(a), '화면에서도 사라짐'); a.st.quota = Infinity; await a.sync(); ok(hub.json().stock.length === 1, '서버에 안 올라감'); a.Store.persist(); eq(msg, null, '풀린 뒤에도 알림'); });
/* ── 서버로 나가는 것 ── */
await T('토큰·기기 전용 값은 서버로 나가지 않는다', async () => { const { hub, a, id } = await pair(); setQty(a, id, 1); await a.sync(); const t = JSON.stringify(hub.json()); ok(!t.includes('TESTTOKEN'), '토큰'); ok(!('ops' in hub.json()), '보낼 증감 목록'); });
await T('팀 공유 AI 설정이 새 기기 때문에 지워지지 않는다', async () => { const { hub, a } = await pair(); a.Store.setSharedAI({ provider: 'gemini', key: 'TESTKEY', model: 'x' }); await a.sync(); const c = device('c', hub); await c.sync(); eq(c.Store.getSharedAI() && c.Store.getSharedAI().key, 'TESTKEY', '공유 키'); });
await T('바뀐 것이 없으면 다시 올리지 않는다', async () => { const { hub, a, b } = await pair(); await a.sync(); await b.sync(); const n = hub.puts; await a.sync(); await b.sync(); await a.sync(); eq(hub.puts, n, '올린 횟수'); });
await T('동기화가 겹쳐 돌지 않는다', async () => { const { hub, a } = await pair(); hub.maxActive = 0; addStock(a, { item: '생수' }); await Promise.all([a.Store.Sync.pullPush(), a.Store.Sync.pullPush(), a.Store.Sync.pullPush()]); eq(hub.maxActive, 1, '동시 요청'); });
await T('옛 저장소 이름으로 연결된 기기가 새 이름으로 이어진다', async () => { const hub = new Hub('tutleblue/houseman-os-data'); const a = device('a', hub, { ls: { 'hos.sync': JSON.stringify({ repo: 'jykim5215/houseman-os-data', token: 'TESTTOKEN', branch: 'main', path: 'data/db.json' }) } }); await a.sync(); eq([a.Store.Sync.status, JSON.parse(a.box.get('hos.sync')).repo], ['synced', 'tutleblue/houseman-os-data'], '연결'); });
/* ── 변경·되돌리기 ── */
await T('여러 칸을 바꿀 때 하나라도 틀리면 하나도 안 바뀐다', async () => { const a = device('a', new Hub()); const id = addStock(a); let threw = false; try { a.Store.applyChanges([{ entity: 'stock', entityId: id, field: 'qty', newValue: 50 }, { entity: 'stock', entityId: id, field: 'qty', newValue: '많이' }], {}); } catch { threw = true; } eq([threw, stock(a).qty], [true, 100], '결과'); });
await T('형식이 틀린 값은 막는다', async () => { const a = device('a', new Hub()); const id = addStock(a); const bad = [['stock', id, 'qty', -1], ['stock', id, 'qty', 1.5], ['stock', id, 'qty', null], ['stock', id, 'item', { x: 1 }]]; const e = a.Store.addRow('equipment', { bld: 'B', label: '무전기 1번', battery: 'ok', condition: 'ok', borrower: null }, {}); bad.push(['equipment', e, 'battery', '<b>'], ['equipment', e, 'dueAt', '내일']); for (const [entity, entityId, field, newValue] of bad) { let t = false; try { a.Store.applyChanges([{ entity, entityId, field, newValue }], {}); } catch { t = true; } ok(t, `${field}=${JSON.stringify(newValue)} 통과됨`); } a.Store.applyChanges([{ entity: 'stock', entityId: id, field: 'qty', newValue: '30' }], {}); eq(stock(a).qty, 30, '숫자 글자'); });
await T('뒤에 또 바뀐 값은 되돌리지 않는다', async () => { const a = device('a', new Hub()); const id = addStock(a); const [x] = setQty(a, id, 90); tick(); const [y] = setQty(a, id, 80); let t = false; try { a.Store.undo(x, 'a'); } catch { t = true; } eq([t, stock(a).qty], [true, 80], '먼저 것'); a.Store.undo(y, 'a'); eq(stock(a).qty, 90, '마지막 것'); a.Store.undo(x, 'a'); eq(stock(a).qty, 100, '차례로'); });
await T('삭제 기록은 되돌리기 대상이 아니다', async () => { const a = device('a', new Hub()); const id = addStock(a); a.Store.delRow('stock', id, {}); const l = a.db().audit.find((x) => x.field === '(삭제)'); let m = ''; try { a.Store.undo(l.id, 'a'); } catch (e) { m = e.message; } ok(/취소할 수 없/.test(m), m || '막지 않음'); eq(a.Store.canUndo(l), false, '단추'); });
/* ── 챗 명령 ── */
const chat = () => { const a = device('a', new Hub(), { cfg: false }); return a; };
const P = (a, t) => a.Logic.parseCommand(t);
await T('"3층 바스타올 30장 차감"은 30장이다', async () => { const a = chat(); addStock(a); const p = P(a, '3층 바스타올 30장 차감'); eq([p.kind, p.changes && p.changes[0].newValue], ['proposal', 70], '결과'); });
await T('숫자에 붙은 말이 층·호·동이면 수량이 아니다', async () => { const a = chat(); addStock(a); for (const [t, n] of [['1204호 바스타올 2장 지급', 98], ['바스타올 12개 보충', 112], ['3F 바스타올 5장 사용', 95], ['바스타올 두 장 차감', 98]]) { const p = P(a, t); eq([t, p.kind, p.changes && p.changes[0].newValue], [t, 'proposal', n], '결과'); } eq(P(a, '3층 바스타올 차감').kind, 'clarify', '수량 없음'); });
await T('한 문장에 수량이 둘이면 되묻는다', async () => { const a = chat(); addStock(a); addStock(a, { item: '생수', location: '' }); eq(P(a, '바스타올 30장 생수 20병 차감').kind, 'clarify', '결과'); });
await T('문장의 동을 따른다', async () => { const a = chat(); const b = addStock(a), c = addStock(a, { bld: 'C', qty: 50 }); const p = P(a, '파인동 바스타올 10장 차감'); eq([p.kind, p.changes && p.changes[0].entityId, p.changes && p.changes[0].newValue], ['proposal', c, 40], '결과'); ok(b, ''); });
await T('여러 동에 있으면 되묻고, 한 동에만 있으면 그 동이다', async () => { const a = chat(); addStock(a); addStock(a, { bld: 'C', qty: 50 }); const q = P(a, '바스타올 10장 차감'); eq(q.kind, 'clarify', '두 동'); ok(/동/.test(q.question), '동을 묻지 않음'); const id = addStock(a, { bld: 'C', item: '생수', location: '' }); const p = P(a, '생수 10병 차감'); eq([p.kind, p.changes && p.changes[0].entityId], ['proposal', id], '한 동'); });
await T('같은 품목이 여러 층에 있으면 층으로 좁힌다', async () => { const a = chat(); addStock(a); const id = addStock(a, { location: '13F 린넨실', qty: 40 }); const p = P(a, '13층 바스타올 10장 차감'); eq([p.kind, p.changes && p.changes[0].entityId], ['proposal', id], '결과'); });
await T('무전기·하자도 동이 헷갈리면 되묻는다', async () => { const a = chat(); for (const b of ['B', 'C']) a.Store.addRow('equipment', { bld: b, label: '무전기 4번', battery: 'ok', condition: 'ok', borrower: null }, {}); eq(P(a, '무전기 4번 배터리 불량').kind, 'clarify', '무전기'); eq(P(a, '파인동 무전기 4번 배터리 불량').kind, 'proposal', '동 지정'); });
await T('"모자"·"시설" 질문을 재고 부족·하자로 답하지 않는다', async () => { const a = chat(); const one = a.Logic.answer('모자 잃어버렸어요'), two = a.Logic.answer('오션월드 시설 알려줘'); ok(!/부족/.test(one.internalText), '모자 → ' + one.internalText.slice(0, 40)); ok(!/하자/.test(two.internalText.slice(0, 20)), '시설 → ' + two.internalText.slice(0, 40)); ok(/부족/.test(a.Logic.answer('재고 모자란 거').internalText), '모자란'); });
await T('브리핑 공지는 최신 3건이다', async () => { const a = chat(); const add = (n) => a.Store.addRow('messages', { bld: 'B', type: 'notice', author: 'a', text: '공지' + n, ts: a.Store.now() }, {}); for (let i = 1; i <= 5; i++) { add(i); tick(60); } a.db().messages.reverse(); eq(a.Logic.briefing().filter((l) => l.tag === '공지').map((l) => l.text.slice(0, 3)), ['공지5', '공지4', '공지3'], '순서'); });
await T('AI에 넘기는 톡은 최근 것이다', async () => { const a = chat(); for (let i = 1; i <= 30; i++) { a.Store.addRow('messages', { bld: 'B', type: 'text', author: 'a', text: '말' + i, ts: a.Store.now() }, {}); tick(60); } const t = a.Logic.snapshot('톡 요약').톡.map((m) => m.내용); ok(t.includes('말30') && !t.includes('말1'), t[0] + '…' + t.at(-1)); });

console.log(fails.map((f) => '실패 ' + f).join('\n')); console.log(`통과 ${pass} · 실패 ${fails.length}`); process.exit(fails.length ? 1 : 0);
