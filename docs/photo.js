/* 사진 공통 계층 — 뷰어 · 압축 · 고르기 · 첨부 필드를 한 곳에 모았다.
   톡 / 습득물 / 하자 / 시설 드릴다운이 모두 이걸 쓴다. 같은 기능을 네 곳에 따로 만들지 않는다.
   사진은 db.files(dataUrl)로 들어갔다가, 팀 서버에 연결되면 비공개 저장소 files/ 로 한 장씩 옮겨지고 db에는 주소(path)만 남는다.
   공개 docs/에는 사진을 두지 않는다. */
'use strict';

const Photo = (() => {
  /* ── 전체화면 뷰어 — 뒤로가기(Nav)로 닫힌다 ── */
  function view(urls, start) {
    const list = (urls || []).filter(Boolean);
    if (!list.length) return null;
    const v = document.createElement('div');
    v.className = 'photoview';
    v.innerHTML = `<button class="pvclose" aria-label="닫기">✕</button><div class="pvrail"></div>`;
    const rail = v.querySelector('.pvrail');
    list.forEach((u) => { const im = new Image(); im.alt = ''; im.src = u; rail.appendChild(im); });
    document.body.appendChild(v);
    // 합성이 멈춘 탭에서 rAF가 지연되는 전례가 있어 setTimeout으로 건다
    setTimeout(() => { v.classList.add('on'); rail.scrollLeft = rail.clientWidth * (start || 0); }, 10);
    const kill = () => { if (window.Nav) Nav.dropLayer('photo'); v.classList.remove('on'); setTimeout(() => v.remove(), 220); };
    if (window.Nav) Nav.pushLayer('photo', kill);
    v.querySelector('.pvclose').onclick = kill;
    v.addEventListener('click', (e) => { if (e.target === v) kill(); });
    return kill;
  }

  /* ── 압축: 긴 변 max px JPEG. 폰 사진을 그대로 db에 넣으면 동기화가 터진다 ── */
  function compress(file, max, quality) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const m = max || 900, sc = Math.min(1, m / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * sc));
        c.height = Math.max(1, Math.round(img.height * sc));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', quality || 0.7));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('사진을 읽지 못했습니다')); };
      img.src = url;
    });
  }

  /* ── 고르기: camera=true면 후면 카메라 바로 실행 ── */
  function pick(opts) {
    const o = opts || {};
    return new Promise((res) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*';
      if (o.multiple) inp.multiple = true;
      if (o.camera) inp.capture = 'environment';
      inp.onchange = () => res([...(inp.files || [])]);
      inp.click();
    });
  }

  /* ── 시트 안에 붙이는 사진 첨부 필드 ──
     host 안에 촬영/앨범 버튼과 썸네일 줄을 그리고, values()로 dataUrl 배열을 돌려준다. */
  function field(host, opts) {
    const o = opts || {}, limit = o.limit || 4;
    const shots = (o.initial || []).slice();
    host.innerHTML = `<div class="shotrow">
        <button type="button" class="shotbtn" data-cam><svg class="ic sm"><use href="#i-cam"/></svg>촬영</button>
        <button type="button" class="shotbtn" data-pick><svg class="ic sm"><use href="#i-image"/></svg>앨범</button>
        <span class="shotnote"></span>
      </div><div class="shots"></div>`;
    const strip = host.querySelector('.shots'), note = host.querySelector('.shotnote');
    const draw = () => {
      strip.innerHTML = shots.map((_, i) => `<span class="shot"><img alt="" data-i="${i}"><button type="button" class="x" data-rm="${i}">✕</button></span>`).join('');
      strip.querySelectorAll('img').forEach((im, i) => { im.src = shots[i]; im.onclick = () => view(shots, i); });
      strip.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { shots.splice(Number(b.dataset.rm), 1); draw(); });
      note.textContent = shots.length ? `${shots.length}/${limit}장` : '';
    };
    const take = async (camera) => {
      if (shots.length >= limit) return alert(`사진은 ${limit}장까지 붙일 수 있습니다.`);
      const files = await pick({ camera, multiple: !camera });
      for (const f of files) {
        if (shots.length >= limit) break;
        try { shots.push(await compress(f, o.max || 900, o.quality || 0.7)); } catch { note.textContent = '사진을 읽지 못했습니다'; }
      }
      draw();
    };
    host.querySelector('[data-cam]').onclick = () => take(true);
    host.querySelector('[data-pick]').onclick = () => take(false);
    draw();
    return { values: () => shots.slice(), count: () => shots.length };
  }

  /* ── 저장/조회 헬퍼: dataUrl 배열 ↔ files 행 id 배열 ── */
  function save(dataUrls, worker) {
    return (dataUrls || []).map((u) => Store.addRow('files', { dataUrl: u }, { worker }));
  }
  /* 그림 한 칸 — 기기에 없으면 자리만 그려 두고 hydrate()가 받아서 채운다 */
  const img = (id) => { const u = Store.fileNow(id); return `<img ${u ? `src="${esc(u)}"` : 'class="wait"'} data-fid="${esc(id)}" alt="사진">`; };
  function hydrate(root) {
    (root || document).querySelectorAll('img[data-fid].wait').forEach((im) => {
      Store.fileLoad(im.dataset.fid).then((u) => { if (u) { im.src = u; im.classList.remove('wait'); } else { im.alt = '사진을 아직 받지 못했습니다'; im.classList.add('miss'); } });
    });
  }
  const urls = async (fileIds) => (await Promise.all((fileIds || []).map((id) => Store.fileLoad(id)))).filter(Boolean);
  /* 목록 행에 붙일 썸네일 한 칸 (없으면 빈 문자열) */
  function thumb(fileIds) {
    const ids = fileIds || [];
    if (!ids.length) return '';
    return `<button class="rthumb" data-photos="${esc(JSON.stringify(ids))}">${img(ids[0])}${ids.length > 1 ? `<i>${ids.length}</i>` : ''}</button>`;
  }
  /* thumb()로 그린 버튼들을 뷰어에 연결한다 */
  function bindThumbs(root) {
    (root || document).querySelectorAll('[data-photos]').forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      let ids = []; try { ids = JSON.parse(b.dataset.photos); } catch { return; }
      urls(ids).then((u) => (u.length ? view(u, 0) : window.Nav && Nav.toast('사진을 아직 받지 못했습니다')));
    });
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  return { view, compress, pick, field, save, urls, img, hydrate, thumb, bindThumbs };
})();

/* const 전역은 window에 붙지 않는다 — 다른 파일이 window.Photo로 확인하므로 명시적으로 노출한다. */
window.Photo = Photo;
