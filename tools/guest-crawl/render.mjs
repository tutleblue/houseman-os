// 비발디파크 공식 사이트 전체 재수집 — 크롬을 원격 조종(CDP)해 화면을 다 그린 뒤 읽는다.
//   node tools/guest-crawl/render.mjs <출력폴더> [최대쪽수=900] [동시=4]
// 왜: 예전 crawl.mjs는 서버가 보낸 HTML·payload만 읽어 탭 안 내용·화면에서 불러오는 데이터가 빠졌다.
// 하는 일(쪽마다): 열기 → 네트워크가 잠잠해질 때까지 기다림 → 끝까지 스크롤 → 탭·펼침 단추를 차례로 눌러 보이는 글을 모두 모음
//   → 링크 모으기(허용 구역만) → 사이트가 부른 /api/hms/ JSON 응답도 저장(메뉴·배너·이미지 제외).
// 수집 범위: sonohotelsresorts.com 의 비발디파크 구역(메뉴 API 기준 8개) + 고객센터 FAQ·분실물, 셔틀 예약 사이트(비바버스),
//   소노펠리체 컨트리클럽·승마클럽(공식 외부 링크). 고객 게시판(LIVE TALK·livetalk)은 개인 글이라 읽지 않는다. 예약·로그인 쪽도 제외.
// robots.txt: sonohotelsresorts.com Allow all(2026-09-28 확인). 동시 4탭, 쪽마다 쉬어 가며 천천히.
// 결과(pages.jsonl, 한 줄에 한 쪽)는 크니 저장소에 넣지 말 것 — 정리한 사실만 docs/guest/kb.js로 옮긴다.
import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';

const OUT = process.argv[2] || 'recrawl';
const MAX = process.argv[3] === 'retry' ? 200 : Number(process.argv[3] || 900);
const PAR = Number(process.argv[4] || 4);
fs.mkdirSync(OUT, { recursive: true });

const SONO = 'https://www.sonohotelsresorts.com';
const BRANDS = ['complex_vp', 'belle_vp', 'calm_vp', 'felice_vp', 'village_vp', 'oceanWorld', 'skiboard', 'snowyland'];
const ALLOW = [
  new RegExp(`^${SONO.replace(/\./g, '\\.')}/(${BRANDS.join('|')})(/|$|\\?)`),
  new RegExp(`^${SONO.replace(/\./g, '\\.')}/footer/customerCenter(/|$)`),
  /^https?:\/\/(www\.)?vivabus\.co\.kr(\/|$)/,
  /^https?:\/\/(www\.)?sonofelicecc\.com\//,
  /^https?:\/\/(www\.)?sonofeliceeclub\.com\//,
];
const DENY = /\/(reserve|mysono|member|login|join|mypage|livetalk)\b|[?&](lang=en|lang=ja|lang=zh)|\.(jpg|jpeg|png|gif|pdf|zip|hwp|xlsx?)(\?|$)/i;
const API_SKIP = /\/(menus|banner|file|image|highlight\/bannerList|playDiscover\/bannerKeyList|ebiz\/reserve|event\/list\/main)\b/;

// 시작 쪽: 메뉴 API(menus_all.json이 출력 폴더에 있으면 그걸로) + 알려진 쪽
const seeds = new Set([`${SONO}/complex_vp`, `${SONO}/footer/customerCenter/faq`, `${SONO}/footer/customerCenter/lostCenter`,
  'https://www.vivabus.co.kr/', 'https://www.sonofelicecc.com/main.dp/dmparse.dm', 'https://www.sonofeliceeclub.com/']);
const menuFile = path.join(OUT, 'menus_all.json');
if (fs.existsSync(menuFile)) {
  const ms = JSON.parse(fs.readFileSync(menuFile, 'utf8'));
  for (const m of ms) {
    if (!BRANDS.includes(m.brand) || !m.suf) continue;
    if (m.ext) { if (/^https?:/.test(m.ext)) seeds.add(m.ext); else if (m.ext.startsWith('/') && !/reserve/.test(m.ext)) seeds.add(SONO + m.ext); continue; }
    seeds.add(`${SONO}/${m.brand}/${m.suf}`);
    seeds.add(`${SONO}/${m.brand}`);
  }
}

// ── 크롬 띄우기 ──
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
const PORT = 9300 + Math.floor(Math.random() * 400);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-crawl-'));
const chrome = spawn(CHROME, [`--remote-debugging-port=${PORT}`, '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',   // 뒤쪽 탭 타이머가 느려지지 않게
  `--user-data-dir=${prof}`, '--window-size=1280,2000', '--lang=ko-KR', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ver = null;
for (let i = 0; i < 40 && !ver; i++) { await sleep(250); try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); } catch { /* 아직 */ } }
if (!ver) throw new Error('크롬 원격 조종 연결 실패');

// ── CDP 한 연결에 여러 탭(sessionId) ──
const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
let seq = 0; const pend = new Map(), listeners = new Set();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { const { ok, no } = pend.get(m.id); pend.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
  else for (const f of listeners) f(m);
});
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++seq; pend.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

async function openTab() {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId); await send('Network.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId);
  return { targetId, sessionId };
}

// 쪽 안에서 돌릴 스크립트: 스크롤 → '누를 수 있는 짧은 글자'(손가락 커서)를 차례로 눌러 보이는 글 모으기
//   → 숨은 탭·접힌 칸 글(textContent)까지 → 링크(글자와 주소 함께)
// 이 사이트의 탭은 button이 아니라 div·span에 클릭을 붙인 것이라(예: 오시는 길의 시내버스/시외버스) 커서 모양으로 찾는다.
const PAGE_JS = `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const root = document.querySelector('main') || document.body;
  for (let y = 0; y < document.body.scrollHeight && y < 30000; y += 1600) { window.scrollTo(0, y); await sleep(60); }
  window.scrollTo(0, 0);
  const full = (r) => { const out = []; const walk = (n) => { for (const c of n.children) { if (/^(SCRIPT|STYLE|SVG|NOSCRIPT)$/.test(c.tagName)) continue;
    const own = [...c.childNodes].filter((x) => x.nodeType === 3).map((x) => x.textContent.trim()).join(' ').trim(); if (own) out.push(own); walk(c); } }; walk(r); return out.join('\\n'); };
  const texts = [root.innerText, full(root)];
  const SKIP = /(예약|로그인|구매|결제|공유|닫기|다운로드|Google Map|네이버 지도|카카오 ?맵|전화|문의하기|READ MORE|장바구니|신청|회원가입|TOP)/;
  const cands = [...root.querySelectorAll('*')].filter((e) => { const t = (e.innerText || '').trim(); if (!t || t.length > 30 || e.offsetParent === null) return false;
    if (getComputedStyle(e).cursor !== 'pointer') return false; const h = e.closest('a[href]'); if (h && !/^(#|javascript)/.test(h.getAttribute('href') || '')) return false; return !SKIP.test(t); });
  const inner = cands.filter((e) => !cands.some((o) => o !== e && e.contains(o)));
  const clicked = [];
  for (const b of inner.slice(0, 30)) {
    const u = location.href, k = (b.innerText || '').trim();
    try { b.click(); } catch (e) { continue; }
    await sleep(300);
    if (location.href !== u) { history.back(); await sleep(1500); break; }
    clicked.push(k); texts.push('[[' + k + ']]\\n' + root.innerText);
  }
  texts.push(full(root));
  const links = [...document.querySelectorAll('a[href]')].map((a) => [(a.innerText || '').trim().slice(0, 60), a.href.split('#')[0]]);
  return JSON.stringify({ title: document.title, texts, clicked, links });
})()`;

function dedupeLines(texts) {
  const seen = new Set(), out = [];
  for (const t of texts) for (const line of String(t).split('\n')) { const s = line.trim(); if (!s || seen.has(s)) continue; seen.add(s); out.push(s); }
  return out.join('\n');
}

async function crawlOne(tab, url) {
  const apis = [], reqs = new Map(); let inflight = 0, lastNet = Date.now();
  const on = (m) => {
    if (m.sessionId !== tab.sessionId) return;
    if (m.method === 'Page.javascriptDialogOpening') { send('Page.handleJavaScriptDialog', { accept: true }, tab.sessionId).catch(() => {}); return; }
    if (m.method === 'Network.requestWillBeSent') { inflight++; lastNet = Date.now(); reqs.set(m.params.requestId, m.params.request.url); }
    else if (m.method === 'Network.loadingFinished' || m.method === 'Network.loadingFailed') {
      inflight = Math.max(0, inflight - 1); lastNet = Date.now();
      const u = reqs.get(m.params.requestId);
      if (m.method === 'Network.loadingFinished' && u && /\/api\/hms\//.test(u) && !API_SKIP.test(u)) apis.push({ id: m.params.requestId, url: u });
    }
  };
  listeners.add(on);
  try {
    await send('Page.navigate', { url }, tab.sessionId);
    const t0 = Date.now();
    await sleep(900);
    while (Date.now() - t0 < 4500 && (inflight > 0 || Date.now() - lastNet < 700)) await sleep(200);   // 이 사이트는 요청이 계속 이어져 오래 기다리지 않는다
    const r = await send('Runtime.evaluate', { expression: PAGE_JS, awaitPromise: true, returnByValue: true, timeout: 40000 }, tab.sessionId);
    const v = r.result && r.result.value;
    const got = typeof v === 'string' ? JSON.parse(v) : (v && typeof v === 'object' ? v : {});
    await sleep(600);
    const bodies = [];
    for (const a of apis) {
      try { const b = await send('Network.getResponseBody', { requestId: a.id }, tab.sessionId); if (b.body && b.body.length < 600000) bodies.push({ url: a.url, body: b.body }); } catch { /* 이미 사라짐 */ }
    }
    const { result } = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true }, tab.sessionId);
    return { url, final: result.value, title: got.title, clicked: got.clicked || [], text: dedupeLines(got.texts || []), links: got.links || [], apis: bodies };
  } finally { listeners.delete(on); }
}

const norm = (u) => { try { const x = new URL(u); x.hash = ''; return x.href.replace(/\/$/, ''); } catch { return null; } };
const allowed = (u) => u && ALLOW.some((re) => re.test(u)) && !DENY.test(u);
const RETRY = process.argv[3] === 'retry';
const failF = path.join(OUT, 'fail.txt');
const retryList = RETRY && fs.existsSync(failF) ? [...new Set(fs.readFileSync(failF, 'utf8').trim().split(/\r?\n/).map((l) => l.split('\t')[0]))] : null;
if (RETRY) fs.renameSync(failF, failF + '.old');
const queue = (retryList || [...seeds]).map(norm).filter(allowed), seen = new Set(queue);
const idKey = (u) => { const m = u.match(/\/detail\/([A-Za-z]{2,4}\d{5,})/); return m ? 'id:' + m[1] : null; };
const seenId = new Set();
// 다시 받기일 때는 이미 받은 쪽을 또 받지 않는다
if (RETRY && fs.existsSync(path.join(OUT, 'pages.jsonl'))) {
  for (const l of fs.readFileSync(path.join(OUT, 'pages.jsonl'), 'utf8').split('\n')) {
    if (!l.trim()) continue;
    try { const p = JSON.parse(l); for (const u of [p.url, p.final]) { const n = norm(u); if (n) { seen.add(n); const ik = idKey(n); if (ik) seenId.add(ik); } } } catch { /* 깨진 줄 */ }
  }
  for (const u of queue) seen.add(u);
}
// 게시판(공지·이벤트) 상세는 구역마다 최근 것 40개까지만
const boardCount = new Map();
const boardKey = (u) => { const m = u.match(/\/(\w+)\/(notice|event)\/(detail|view)/); return m ? m[1] + '/' + m[2] : null; };

const outF = fs.createWriteStream(path.join(OUT, 'pages.jsonl'), { flags: RETRY ? 'a' : 'w' });
let done = 0, fail = 0;
async function worker() {
  const tab = await openTab();
  while (queue.length && done + fail < MAX) {
    const url = queue.shift();
    try {
      const p = await Promise.race([crawlOne(tab, url), sleep(70000).then(() => { throw new Error('시간 초과'); })]);
      outF.write(JSON.stringify(p) + '\n'); done++;
      for (const [, l] of p.links) {
        const n = norm(l); if (!allowed(n) || seen.has(n)) continue;
        const ik = idKey(n); if (ik) { if (seenId.has(ik)) continue; seenId.add(ik); }
        const bk = boardKey(n); if (bk) { const c = boardCount.get(bk) || 0; if (c >= 40) continue; boardCount.set(bk, c + 1); }
        seen.add(n); queue.push(n);
      }
      if (done % 20 === 0) console.log(`${done}쪽 · 대기 ${queue.length} · 실패 ${fail}`);
    } catch (e) { fail++; fs.appendFileSync(path.join(OUT, 'fail.txt'), `${url}\t${e.message}\n`); }
    await sleep(350);
  }
}
await Promise.all(Array.from({ length: PAR }, worker));
outF.end();
console.log(`끝: ${done}쪽 · 실패 ${fail} · 남은 대기 ${queue.length}`);
try { await send('Browser.close'); } catch { /* 이미 닫힘 */ }
chrome.kill();
setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch { /* 잠김 */ } process.exit(0); }, 1500);
