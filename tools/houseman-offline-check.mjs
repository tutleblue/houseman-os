/* 하우스맨 앱 서비스 워커 시험 — node tools/houseman-offline-check.mjs [sw.js 경로] (크롬 필요, 창은 뜨지 않는다)
   임시 서버에 앱을 띄우고: 새 배포를 바로 받는지 → 배포가 잠깐 깨졌을 때(404·500) 저장본이 망가지지 않는지 → 신호가 약할 때 4초 안팎에 열리는지
   → 새 버전 확인 파일은 옛것을 주지 않고 쌓이지도 않는지 → 서버가 꺼져도 열리는지. */
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const D = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs'), SW = process.argv[2] || path.join(D, 'sw.js'), B = '/houseman-os/';
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let mode = 'ok';
const srv = http.createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (mode === 'broken' && !p.endsWith('/sw.js')) { r.statusCode = p.endsWith('.js') ? 404 : 500; return r.end('broken'); }
  if (mode === 'slow') return;                                                   // 연결만 되고 답이 없다
  if (!p.startsWith(B)) { r.statusCode = 404; return r.end(); }
  const rel = p.slice(B.length) || 'index.html', f = rel === 'sw.js' ? SW : path.join(D, rel);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', mime[path.extname(f)] || 'application/octet-stream'); r.setHeader('cache-control', 'max-age=600');   // GitHub Pages와 같다
  r.end(rel === 'ai.js' && mode === 'v2' ? fs.readFileSync(f, 'utf8') + ';window.__v2 = 1;' : fs.readFileSync(f)); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const O = `http://127.0.0.1:${srv.address().port}${B}`;
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find((p) => fs.existsSync(p)); const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-hosw-'));
const c = spawn(chrome, ['--headless=new', `--user-data-dir=${prof}`, '--no-first-run', '--remote-debugging-port=0', '--window-size=500,1000', 'about:blank']);
const end = (x, bad) => { console.log(x); c.kill(); srv.closeAllConnections(); setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch { } process.exit(bad ? 1 : 0); }, 800); }; const out = []; let bad = 0; setTimeout(() => end([...out, '시간 초과'].join('\n'), 1), 50000);
const nap = (t) => new Promise((r) => setTimeout(r, t)); let port; for (let i = 0; i < 40 && !port; i++) { await nap(200); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { } }
const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => ws.onopen = r); let id = 0; const wait = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d.result); wait.delete(d.id); } }; const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }))?.result?.value;
const up = `typeof Store!=='undefined'&&typeof Logic!=='undefined'&&!!document.querySelector('#chat, .tabbar, nav')&&typeof APP_VERSION!=='undefined'&&typeof send==='function'`;
const open = async (u, max) => { const t = Date.now(); send('Page.navigate', { url: O + u }); await nap(300); while (Date.now() - t < max) { if ((await ev('location.href')) === O + u && await ev(up)) return Date.now() - t; await nap(150); } return 0; };
const say = (ok, m) => { if (!ok) bad++; out.push((ok ? '통과 ' : '실패 ') + m); };
await send('Page.enable'); await open('', 8000); await ev(`navigator.serviceWorker.ready.then(()=>1)`); await nap(2500);
await open('?a=1', 8000); await nap(1500);
await ev(`Promise.all([1,2,3].map(i=>fetch('version.json?t='+i))).then(()=>1)`); await nap(500);
const keys = await ev(`caches.keys().then(async ks=>{let n=[];for(const k of ks)n.push(...(await (await caches.open(k)).keys()).map(r=>r.url));return n})`);
say(!keys.some((k) => /[?]/.test(k)), `주소 뒤 ?가 붙은 저장본 없음 (저장본 ${keys.length}개)`);
mode = 'v2'; await open('?u=1', 8000); say(await ev('window.__v2===1'), '새로 배포한 파일을 바로 받는다(10분 캐시에 걸리지 않음)');
await nap(500); mode = 'broken'; let t = await open('?b=1', 7000); say(t, `배포가 깨진 순간(404·500)에도 저장본으로 열림 ${t}ms`);
await nap(500); mode = 'slow'; t = await open('?c=1', 9000); say(t, `답 없는 서버에서 저장본으로 열림 ${t}ms`);
srv.closeAllConnections(); await new Promise((r) => { srv.close(r); srv.closeAllConnections(); }); 
for (const u of ['', '?d=1', 'index.html']) { t = await open(u, 7000); say(t, `오프라인 ${u || './'} ${t}ms`); }
say(await ev(`fetch('version.json?t=9').then(()=>false,()=>true)`), '오프라인에서 새 버전 확인은 실패로 알린다(옛 파일을 새것처럼 주지 않음)');
end(out.join('\n'), bad);
