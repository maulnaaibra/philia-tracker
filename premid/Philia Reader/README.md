# PreMiD Presence — Philia Reader

Menampilkan aktivitas membaca live dari **Philia Reader** (`philiatracker.my.id`) langsung di profil Discord Desktop **tanpa Discord User Token**.

## Cara Menggunakan (Developer Mode)

1. Pasang **PreMiD** (aplikasi desktop & ekstensi browser) dari situs resmi [premid.app](https://premid.app/downloads).
2. Pastikan **Discord Desktop** dan **PreMiD Desktop** sedang berjalan.
3. Siapkan hasil build TypeScript di folder `premid/Philia Reader/dist/` jika PreMiD meminta versi compiled:
   - Cara cepat dengan PreMiD CLI (`pmd`): jalankan `npx pmd build` di dalam folder `premid/Philia Reader/` (atau compile `presence.ts` ke `dist/presence.js` + salin `metadata.json` ke `dist/`).
4. Buka pengaturan ekstensi browser **PreMiD** → aktifkan **Developer Mode** / **Presence Development**.
5. Pilih **Load Presence** → arahkan ke folder `premid/Philia Reader/dist/` (atau folder `premid/Philia Reader/` jika menggunakan loader CLI/dev).
6. Buka novel apa pun di **Philia Tracker → Library → Reader**. Status `Philia Reader` akan muncul otomatis lengkap dengan judul novel, nomor bab, status `Reading` / `Paused`, timer baca, dan sampul novel.

## Catatan Keamanan

- Tidak meminta, menyimpan, atau mengirim **Discord User Token**.
- Metadata bacaan hanya ditulis secara lokal di browser pada `window.__PHILIA_PRESENCE__` dan `<div id="philia-presence-bridge" data-philia-presence="...">`.
- Saat kamu menutup Reader, keluar dari halaman, atau pindah tab (`visibilitychange`), status otomatis diperbarui menjadi `Paused` atau dibersihkan (`clearActivity()`).
