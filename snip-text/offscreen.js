// Offscreen document: OCR + clipboard. Semua file OCR dimuat dari dalam ekstensi (tanpa internet).

let workerPromise = null;

function getWorker() {
  if (!workerPromise) {
    workerPromise = Tesseract.createWorker(['ind', 'eng'], 1 /* LSTM */, {
      workerPath: chrome.runtime.getURL('lib/worker.min.js'),
      corePath: chrome.runtime.getURL('lib/core'),
      langPath: chrome.runtime.getURL('lib/lang'),
      workerBlobURL: false,
      cacheMethod: 'none',
      gzip: true
    }).then(async (worker) => {
      await worker.setParameters({ preserve_interword_spaces: '1' });
      return worker;
    }).catch((e) => {
      workerPromise = null;
      throw e;
    });
  }
  return workerPromise;
}

// Mulai memuat model sejak dokumen dibuat supaya OCR pertama lebih cepat.
getWorker().catch((e) => console.error('Snip Text: gagal memuat OCR', e));

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Teks kecil di layar terbaca jauh lebih baik oleh Tesseract jika diperbesar
// (target tinggi huruf ~30px). Tambahkan juga margin putih di sekeliling.
async function preprocess(dataUrl) {
  const img = await loadImage(dataUrl);
  const scale = img.width < 1800 ? Math.min(3, Math.max(1, 1800 / img.width, 2)) : 1;
  const pad = 20;
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale) + pad * 2;
  c.height = Math.round(img.height * scale) + pad * 2;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, pad, pad, img.width * scale, img.height * scale);
  return c;
}

function cleanText(t) {
  return t
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function runOcr(dataUrl) {
  const [worker, canvas] = await Promise.all([getWorker(), preprocess(dataUrl)]);
  const { data } = await worker.recognize(canvas);
  return { text: cleanText(data.text || ''), confidence: Math.round(data.confidence || 0) };
}

function copyText(text) {
  const ta = document.getElementById('clip');
  ta.value = text;
  ta.select();
  const ok = document.execCommand('copy');
  ta.value = '';
  return ok;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target !== 'offscreen') return;
  if (msg.type === 'ocr') {
    runOcr(msg.image).then(sendResponse, (e) => sendResponse({ error: String(e && e.message || e) }));
    return true;
  }
  if (msg.type === 'copy') {
    sendResponse({ ok: copyText(msg.text || '') });
  }
});
