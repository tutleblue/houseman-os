/* 손님 앱 오프라인 시험 — node tools/guest-offline-check.mjs (크롬 필요, 창은 뜨지 않는다)
   Cloudflare처럼 index.html을 /로 넘기는 임시 서버 → 서비스 워커 설치 → 서버를 끄고 다시 연다. */
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const G = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'guest'), SW = process.argv[2] || path.join(G, 'sw.js');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { const p = new URL(q.url, 'http://x').pathname; if (p === '/index.html') { r.statusCode = 308; r.setHeader('location', '/'); return r.end(); }
  if (p === '/api/status') { r.setHeader('content-type', 'application/json'); return r.end('{}'); }
  const f = p === '/sw.js' ? SW : path.join(G, p === '/' ? 'index.html' : decodeURIComponent(p)); if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', mime[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const O = `http://127.0.0.1:${srv.address().port}`;
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find((p) => fs.existsSync(p)); const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-offline-'));
const c = spawn(chrome, ['--headless=new', `--user-data-dir=${prof}`, '--no-first-run', '--remote-debugging-port=0', '--window-size=500,1000', 'about:blank']);
const end = (x, bad) => { console.log(x); c.kill(); setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch {} process.exit(bad ? 1 : 0); }, 800); }; setTimeout(() => end('시간 초과', 1), 40000);
let port; for (let i = 0; i < 40 && !port; i++) { await new Promise((r) => setTimeout(r, 200)); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} }
const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => ws.onopen = r); let id = 0; const wait = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d.result); wait.delete(d.id); } }; const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result.value; const nap = (t) => new Promise((r) => setTimeout(r, t));
await send('Page.enable'); await send('Page.navigate', { url: O + '/?lang=en' }); await nap(2500); await ev(`navigator.serviceWorker.register('/sw.js',{scope:'/'}).then(()=>navigator.serviceWorker.ready).then(()=>1)`); await nap(2000);
srv.closeAllConnections(); await new Promise((r) => srv.close(r)); let bad = 0; const out = [];
for (const u of ['/?lang=en', '/', '/index.html', '/?lang=ja&x=1']) { await send('Page.navigate', { url: O + u }); await nap(2500);
  const n = await ev(`document.querySelectorAll('#quick button').length`); if (!n) bad++; out.push(`${n ? '통과' : '실패'} 오프라인 ${u} — 추천 질문 ${n || 0}개`); }
end(out.join('\n'), bad);
