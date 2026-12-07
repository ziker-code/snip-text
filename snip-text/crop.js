// Mode tab terpisah: dipakai untuk halaman yang tidak bisa disisipi script
// (penampil PDF bawaan Chrome, Chrome Web Store, dll.).
(async () => {
  const msg = document.getElementById('msg');
  try {
    const res = await chrome.runtime.sendMessage({ target: 'bg', type: 'get-pending-image' });
    if (!res || !res.image) {
      msg.innerHTML = 'Gambar sudah tidak tersedia.<br>Tutup tab ini, kembali ke halaman tadi, lalu ulangi (Alt+Shift+S).';
      return;
    }
    msg.remove();
    await window.__snipTextStart(res.image);
  } catch (e) {
    msg.textContent = 'Gagal memuat gambar: ' + (e.message || e);
  }
})();
