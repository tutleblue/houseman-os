/* 손님 앱 아이콘 만들기 — index.html의 로고(<symbol id="logo">)를 PNG로 굽는다.
   node tools/guest-icons/make-icons.cjs
   → docs/guest/icon-192.png · icon-512.png · icon-maskable-512.png (+ 확인용 tools/guest-icons/preview.png)
   크롬(또는 엣지) 헤드리스로 SVG를 캡처한다. 로고는 자체 제작 — 공식 로고·워드마크는 쓰지 않는다. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const G = path.join(__dirname, '..', '..', 'docs', 'guest');
const html = fs.readFileSync(path.join(G, 'index.html'), 'utf8');
const sym = (id) => {
  const m = new RegExp(`<symbol id="${id}" viewBox="0 0 32 32">([\\s\\S]*?)</symbol>`).exec(html);
  if (!m) throw new Error('로고 없음: ' + id);
  return m[1].replace(/currentColor/g, '#f3eee8');
};
const icon = (id, round, pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8d7a64"/><stop offset="1" stop-color="#5e5143"/></linearGradient></defs><rect width="512" height="512" rx="${round}" fill="url(#g)"/><svg x="${pad}" y="${pad}" width="${512 - 2 * pad}" height="${512 - 2 * pad}" viewBox="0 0 32 32">${sym(id)}</svg></svg>`;

const BROWSERS = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'];
const browser = BROWSERS.find((p) => fs.existsSync(p));
if (!browser) throw new Error('크롬/엣지를 찾지 못함');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'guest-icon-'));
function shoot(svg, w, h, out) {
  const f = path.join(tmp, `s${Math.random().toString(36).slice(2)}.html`);
  fs.writeFileSync(f, `<!doctype html><html><head><style>html,body{margin:0;background:transparent}svg{display:block;width:${w}px;height:${h}px}</style></head><body>${svg}</body></html>`);
  execFileSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000', `--window-size=${w},${h}`, `--screenshot=${out}`, 'file:///' + f.replace(/\\/g, '/')], { stdio: 'ignore' });
}
const id = 'logo';
shoot(icon(id, 112, 112), 192, 192, path.join(G, 'icon-192.png'));
shoot(icon(id, 112, 112), 512, 512, path.join(G, 'icon-512.png'));
shoot(icon(id, 0, 150), 512, 512, path.join(G, 'icon-maskable-512.png'));   // 가장자리가 잘려도 되게 여백을 넉넉히

// 확인용 — 아이콘 + 상단 막대 크기
shoot(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 340"><rect width="320" height="340" fill="#fff"/>`
  + `<svg x="50" y="24" width="220" height="220" viewBox="0 0 512 512">${icon(id, 112, 112).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</svg>`
  + `<svg x="50" y="276" width="34" height="34" viewBox="0 0 32 32">${sym(id).replace(/#f3eee8/g, '#866d4b')}</svg>`
  + `<text x="94" y="300" font-family="Noto Sans KR, Malgun Gothic, sans-serif" font-size="17" font-weight="700" fill="#453f38">비발디파크 <tspan font-weight="400" fill="#6b6560">안내</tspan></text></svg>`,
  320, 340, path.join(__dirname, 'preview.png'));
fs.rmSync(tmp, { recursive: true, force: true });
console.log('아이콘 → icon-192/512/maskable, 확인용 → tools/guest-icons/preview.png');
