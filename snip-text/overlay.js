// Snip Text – overlay pemilih area; hasil langsung disalin ke clipboard.
// Dipakai sebagai content script (mode halaman) dan juga di crop.html (mode tab terpisah).
(() => {
  if (window.__snipTextLoaded) return;
  window.__snipTextLoaded = true;

  const STANDALONE = location.protocol === 'chrome-extension:';
  const MIN_SIZE = 6;

  let host = null;
  let root = null;
  let state = null; // { bitmap, box, canvas, overlay, selBox, ... }

  // ---------- pesan dari background ----------
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.target !== 'content' || msg.type !== 'snip-start') return;
    startOverlay(msg.image).catch((e) => console.error('Snip Text:', e));
    sendResponse({ ok: true });
  });
  window.__snipTextStart = (image) => startOverlay(image);

  // ---------- util ----------
  function dataUrlToBlob(dataUrl) {
    const [meta, b64] = dataUrl.split(',');
    const mime = (meta.match(/data:([^;]+)/) || [])[1] || 'image/png';
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function sendBg(msg) {
    return chrome.runtime.sendMessage({ target: 'bg', ...msg });
  }

  function ensureHost() {
    if (host && host.isConnected) return;
    host = document.createElement('snip-text-root');
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
    root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);
    (document.body || document.documentElement).appendChild(host);
  }

  function teardown() {
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onResize);
    if (host) host.remove();
    host = root = state = null;
  }

  // ---------- overlay ----------
  async function startOverlay(image) {
    teardown();
    ensureHost();
    const bitmap = await createImageBitmap(dataUrlToBlob(image));

    const overlay = el('div', 'overlay' + (STANDALONE ? ' standalone' : ''));
    const canvas = el('canvas', 'shot');
    const dim = el('div', 'dim');
    const selBox = el('div', 'sel');
    const sizeTag = el('div', 'size');
    const hint = el('div', 'hint', 'Seret untuk memilih area teks · Esc untuk batal');
    selBox.hidden = sizeTag.hidden = true;
    overlay.append(canvas, dim, selBox, sizeTag, hint);
    root.appendChild(overlay);

    state = { bitmap, overlay, canvas, dim, selBox, sizeTag, hint, box: null, drag: null, panel: null };
    layout();

    overlay.addEventListener('pointerdown', onDown);
    overlay.addEventListener('pointermove', onMove);
    overlay.addEventListener('pointerup', onUp);
    overlay.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
    overlay.addEventListener('contextmenu', (e) => { e.preventDefault(); closeAll(); });
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
  }

  // Hitung posisi gambar di layar. Mode halaman: pas 1:1 dengan viewport.
  // Mode tab terpisah: diperkecil agar muat (object-fit: contain).
  function layout() {
    const { bitmap, canvas } = state;
    const vw = window.innerWidth, vh = window.innerHeight;
    let w, h, left, top;
    if (!STANDALONE) {
      w = vw; h = vh; left = 0; top = 0;
    } else {
      // Tampilkan seukuran aslinya (1 piksel CSS = 1 piksel halaman), diperkecil bila tidak muat.
      const scale = Math.min(vw / bitmap.width, vh / bitmap.height, 1 / (window.devicePixelRatio || 1));
      w = bitmap.width * scale; h = bitmap.height * scale;
      left = (vw - w) / 2; top = (vh - h) / 2;
    }
    state.box = { left, top, w, h };
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    Object.assign(canvas.style, { left: left + 'px', top: top + 'px', width: w + 'px', height: h + 'px' });
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  }

  function onResize() {
    if (state && state.overlay.isConnected) layout();
  }

  function onKey(e) {
    if (e.key !== 'Escape' || !state) return;
    e.preventDefault();
    e.stopPropagation();
    closeAll();
  }

  function closeAll() {
    if (STANDALONE) {
      window.close();
    } else {
      teardown();
    }
  }

  function resetSelection() {
    if (!state) return;
    state.selBox.hidden = state.sizeTag.hidden = true;
    state.dim.hidden = false;
    state.hint.hidden = false;
  }

  function clampToBox(x, y) {
    const b = state.box;
    return [Math.min(Math.max(x, b.left), b.left + b.w), Math.min(Math.max(y, b.top), b.top + b.h)];
  }

  function onDown(e) {
    if (e.button !== 0 || !state) return;
    const [x, y] = clampToBox(e.clientX, e.clientY);
    state.drag = { x0: x, y0: y, x1: x, y1: y };
    state.overlay.setPointerCapture(e.pointerId);
    state.hint.hidden = true;
    drawSel();
  }

  function onMove(e) {
    if (!state || !state.drag) return;
    const [x, y] = clampToBox(e.clientX, e.clientY);
    state.drag.x1 = x; state.drag.y1 = y;
    drawSel();
  }

  function selRect() {
    const d = state.drag;
    const left = Math.min(d.x0, d.x1), top = Math.min(d.y0, d.y1);
    return { left, top, width: Math.abs(d.x1 - d.x0), height: Math.abs(d.y1 - d.y0),
      right: Math.max(d.x0, d.x1), bottom: Math.max(d.y0, d.y1) };
  }

  function drawSel() {
    const r = selRect();
    const { selBox, sizeTag, dim } = state;
    dim.hidden = true;
    selBox.hidden = false;
    Object.assign(selBox.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    sizeTag.hidden = false;
    sizeTag.textContent = `${Math.round(r.width)} × ${Math.round(r.height)}`;
    sizeTag.style.left = r.left + 'px';
    sizeTag.style.top = Math.max(0, r.top - 24) + 'px';
  }

  function onUp(e) {
    if (!state || !state.drag) return;
    const r = selRect();
    state.drag = null;
    if (r.width < MIN_SIZE || r.height < MIN_SIZE) { closeAll(); return; }
    finish(r);
  }

  function cropToDataUrl(r) {
    const { bitmap, box } = state;
    const kx = bitmap.width / box.w, ky = bitmap.height / box.h;
    const sx = Math.max(0, Math.round((r.left - box.left) * kx));
    const sy = Math.max(0, Math.round((r.top - box.top) * ky));
    const sw = Math.min(bitmap.width - sx, Math.round(r.width * kx));
    const sh = Math.min(bitmap.height - sy, Math.round(r.height * ky));
    const c = document.createElement('canvas');
    c.width = sw; c.height = sh;
    c.getContext('2d').drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
    return c.toDataURL('image/png');
  }

  // ---------- ambil teks asli dari DOM (lebih akurat bila teksnya memang teks) ----------
  function extractDomText(r) {
    if (STANDALONE || !document.body) return '';
    const SKIP = /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|TEMPLATE)$/;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        const p = n.parentElement;
        if (!p || SKIP.test(p.tagName) || (host && host.contains(p))) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const range = document.createRange();
    const hits = (cr) => cr.right > r.left && cr.left < r.right && cr.bottom > r.top && cr.top < r.bottom;
    let text = '', last = null, pendingSpace = false, count = 0;
    let node;
    outer: while ((node = walker.nextNode())) {
      range.selectNodeContents(node);
      if (![...range.getClientRects()].some(hits)) continue;
      const style = getComputedStyle(node.parentElement);
      if (style.visibility === 'hidden' || style.opacity === '0') continue;
      const s = node.nodeValue;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (/\s/.test(ch)) { pendingSpace = true; continue; }
        range.setStart(node, i); range.setEnd(node, i + 1);
        const cr = range.getBoundingClientRect();
        if (!cr.width && !cr.height) continue;
        const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
        if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) { pendingSpace = false; continue; }
        if (last) {
          const overlap = Math.min(last.bottom, cr.bottom) - Math.max(last.top, cr.top);
          if (overlap < 0.5 * Math.min(last.height, cr.height)) text += '\n';
          else if (pendingSpace || cr.left - last.right > cr.height * 0.25) text += ' ';
        }
        pendingSpace = false;
        text += ch;
        last = cr;
        if (++count > 30000) break outer;
      }
    }
    return text.trim();
  }

  // ---------- selesai memilih: langsung salin ke clipboard ----------
  async function finish(r) {
    const image = cropToDataUrl(r);
    const domText = extractDomText(r);

    if (!STANDALONE) {
      state.overlay.remove(); // kembali ke halaman asli
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey, true);
    } else {
      state.overlay.hidden = true;
      window.removeEventListener('keydown', onKey, true);
    }

    const toast = showToast('Membaca teks…', 'busy');
    let text = domText;
    try {
      if (!text) {
        const res = await sendBg({ type: 'ocr', image });
        if (!res || res.error) throw new Error(res ? res.error : 'tidak ada respons');
        text = res.text;
      }
      if (!text) return toast.done('Tidak ada teks terbaca', 'warn');
      const res = await sendBg({ type: 'copy', text });
      if (res && res.ok === false) throw new Error('clipboard menolak');
      if (STANDALONE) return window.close(); // tanda ✓ muncul di ikon ekstensi
      toast.done(`Tersalin ✓  ${text.length} karakter`, 'ok');
    } catch (e) {
      toast.done('Gagal: ' + (e.message || e), 'warn');
    }
  }

  // ---------- notifikasi kecil yang hilang sendiri ----------
  function showToast(msg, kind) {
    ensureHost();
    const t = el('div', 'toast ' + kind, msg);
    root.appendChild(t);
    return {
      done(msg2, kind2) {
        t.textContent = msg2;
        t.className = 'toast ' + kind2;
        setTimeout(() => {
          t.classList.add('hide');
          setTimeout(() => {
            t.remove();
            if (STANDALONE) window.close();
            else if (root && !root.querySelector('.toast, .overlay')) teardown();
          }, 200);
        }, kind2 === 'ok' ? 800 : 1300);
      }
    };
  }

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    [hidden] { display: none !important; }
    .overlay { position: fixed; inset: 0; cursor: crosshair; pointer-events: auto; user-select: none; }
    .overlay.standalone { background: #1b1b1f; }
    .shot { position: absolute; display: block; }
    .dim { display: none; }
    .sel { position: absolute; outline: 2px solid #4f8cff; box-shadow: 0 0 0 1px rgba(255,255,255,.9); }
    .size { position: absolute; padding: 2px 6px; font-size: 11px; color: #fff; background: #4f8cff; border-radius: 4px; }
    .hint { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); padding: 8px 14px;
      font-size: 13px; color: #fff; background: rgba(20,20,24,.85); border-radius: 999px; pointer-events: none; }
    .toast { position: fixed; right: 20px; bottom: 20px; padding: 8px 14px;
      border-radius: 999px; font-size: 13px; color: #fff; background: rgba(20,20,24,.9); pointer-events: none;
      box-shadow: 0 6px 20px rgba(0,0,0,.25); transition: opacity .2s; white-space: pre; }
    .toast.ok { background: #188038; }
    .toast.warn { background: #b06000; }
    .toast.hide { opacity: 0; }
  `;
})();
