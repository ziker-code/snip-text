// Snip Text – service worker
// Alur: ambil screenshot tab → tampilkan overlay pemilih area → potong gambar →
// OCR di offscreen document (Tesseract.js, offline) → salin ke clipboard.

const OFFSCREEN_URL = 'offscreen.html';
let pendingImage = null; // dipakai oleh crop.html (mode tab terpisah)
let creatingOffscreen = null;

chrome.action.onClicked.addListener((tab) => startSnip(tab));

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'snip-in-new-tab') return;
  tab = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (!tab) return;
  const image = await capture(tab);
  if (image) openCropTab(image, tab);
});

async function capture(tab) {
  try {
    return await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
  } catch (e) {
    console.warn('Snip Text: gagal mengambil gambar tab', e);
    flashBadge('!');
    return null;
  }
}

async function startSnip(tab) {
  const image = await capture(tab);
  if (!image) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['overlay.js'] });
    const res = await chrome.tabs.sendMessage(tab.id, { target: 'content', type: 'snip-start', image });
    if (!res || !res.ok) throw new Error('overlay tidak merespons');
  } catch (e) {
    // Halaman yang tidak bisa disisipi script (PDF viewer, Web Store, dll.)
    openCropTab(image, tab);
  }
}

function openCropTab(image, tab) {
  pendingImage = image;
  chrome.tabs.create({ url: 'crop.html', index: tab ? tab.index + 1 : undefined });
}

function flashBadge(text, color = '#d93025', ms = 2500) {
  chrome.action.setBadgeBackgroundColor({ color });
  chrome.action.setBadgeText({ text });
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), ms);
}

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)]
  });
  if (contexts.length) return;
  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen
      .createDocument({
        url: OFFSCREEN_URL,
        reasons: ['WORKERS', 'CLIPBOARD'],
        justification: 'Menjalankan OCR (Tesseract.js) dan menyalin hasil teks ke clipboard.'
      })
      .finally(() => (creatingOffscreen = null));
  }
  await creatingOffscreen;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target !== 'bg') return;
  (async () => {
    switch (msg.type) {
      case 'ocr':
        await ensureOffscreen();
        return chrome.runtime.sendMessage({ target: 'offscreen', type: 'ocr', image: msg.image });
      case 'copy': {
        await ensureOffscreen();
        const res = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'copy', text: msg.text });
        if (res && res.ok) flashBadge('✓', '#188038', 1000);
        return res;
      }
      case 'get-pending-image': {
        const img = pendingImage;
        pendingImage = null;
        return { image: img };
      }
      case 'restart':
        if (sender.tab) {
          await new Promise((r) => setTimeout(r, 120)); // tunggu panel hilang dari layar
          await startSnip(sender.tab);
        }
        return { ok: true };
    }
  })().then(sendResponse, (err) => sendResponse({ error: String(err && err.message || err) }));
  return true;
});
