# Snip Text – Salin teks dari area layar

Ekstensi Chrome untuk mengambil teks yang tidak bisa disalin (diblokir, berupa gambar, canvas, PDF, dll.).
Cara kerjanya mirip screenshot, tapi hasilnya teks.

## Pasang
1. Ekstrak zip ini ke folder yang tidak akan dipindah, misalnya `Documents/snip-text`.
2. Buka `chrome://extensions`, lalu aktifkan **Developer mode** (pojok kanan atas).
3. Klik **Load unpacked**, lalu pilih folder `snip-text` (folder yang berisi `manifest.json`).
4. (Opsional) Sematkan ikonnya lewat ikon puzzle 🧩 di toolbar.

## Pakai
- Klik ikon ekstensi atau tekan **Alt+Shift+S**. Layar akan "dibekukan".
- Seret untuk memilih area. Tekan **Esc** atau klik kanan untuk batal.
- Begitu mouse dilepas, teks **langsung tersalin** ke clipboard. Notifikasi kecil "Tersalin ✓" muncul sebentar lalu hilang sendiri.
- Kalau area itu berisi teks asli halaman (misalnya situs yang mematikan copy), teks aslinya yang diambil (100% akurat).
  Kalau tidak ada, teks dibaca dengan OCR (untuk gambar, canvas, video, dan PDF hasil scan).
- **Alt+Shift+D** membuka pemilih area di tab terpisah. Mode ini otomatis dipakai di halaman yang menolak ekstensi,
  seperti penampil PDF bawaan Chrome.

Pintasan keyboard bisa diubah di `chrome://extensions/shortcuts`.

## Catatan
- OCR berjalan **offline** di komputer kamu (Tesseract.js, bahasa Indonesia + Inggris). Tidak ada data yang dikirim ke internet.
- OCR pertama butuh beberapa detik untuk memuat model. OCR berikutnya lebih cepat.
- Hanya bagian yang terlihat di layar yang bisa dipilih. Kalau teksnya kecil, perbesar dulu (Ctrl +) supaya OCR lebih akurat.
- Tidak berfungsi di halaman `chrome://` (Chrome memblokir semua ekstensi di sana).

## Struktur
- `background.js`: mengambil screenshot tab, menyisipkan overlay, dan meneruskan permintaan OCR/salin
- `overlay.js`: overlay pemilih area, ekstraksi teks DOM, dan panel hasil
- `offscreen.js`: menjalankan OCR (Tesseract.js) dan menyalin ke clipboard
- `crop.html` / `crop.js`: mode tab terpisah
- `lib/`: Tesseract.js v7 + model bahasa `ind` dan `eng`

Untuk menambah bahasa, unduh `<kode>.traineddata.gz` dari paket npm `@tesseract.js-data/<kode>` (folder `4.0.0_best_int`),
taruh di `lib/lang/`, lalu tambahkan kodenya di `offscreen.js` (`['ind', 'eng', ...]`).
