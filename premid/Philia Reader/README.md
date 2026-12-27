# PreMiD Presence — Philia Reader

Menampilkan aktivitas membaca live dari **Philia Reader** (`https://philiatracker.my.id`) langsung di profil **Discord Desktop** tanpa Discord User Token.

Presence ini sudah membaca dua sumber data:
- DOM `#philia-presence-bridge[data-philia-presence]` (prioritas utama, aman untuk isolated world content script)
- `window.__PHILIA_PRESENCE__` (fallback saat script berjalan di main world)

## Cara Pakai (Activity Developer Mode)

1. Pastikan **PreMiD Desktop** sudah terpasang dan sedang berjalan di background, lalu pasang **ekstensi PreMiD** di browser dan login/terhubung ke aplikasi desktopnya.
2. Buka **Discord Desktop** → User Settings → **Activity Privacy** → aktifkan **Display current activity as a status message**.
3. Klik ikon ekstensi **PreMiD** di toolbar browser → tab **Settings** → bagian **Developer** → aktifkan **Activity Developer Mode**.
4. Masih di popup ekstensi PreMiD → buka tab **Developer** → klik **Load Activity** → pilih folder:
   `premid/Philia Reader/`
   (folder yang berisi `metadata.json` dan `presence.ts`; tidak perlu build manual, PreMiD yang mengompilasi `presence.ts`).
   - Jika memakai PreMiD versi lama yang meminta hasil compile, arahkan ke folder yang sudah berisi `metadata.json` + `presence.js`.
   - Alternatif lewat CLI PreMiD: salin folder ini ke `websites/P/Philia Reader/` di repo `PreMiD/Activities`, lalu jalankan `npx pmd dev "Philia Reader"` dari root repo tersebut.
5. Cek tab **Activities** di popup PreMiD: **Philia Reader** harus muncul dengan badge **Dev**.
6. Buka `https://philiatracker.my.id` → **Library** → buka salah satu novel di **Reader**.
7. Tunggu beberapa detik (PreMiD mengirim `UpdateData` berkala). Status di Discord akan menampilkan nama aplikasi Discord + judul novel + bab/status baca + timer + cover.

> Header **"Playing ..."** di Discord mengikuti **nama aplikasi Discord** pada `clientId` `1577000048607105204`. Saat ini nama aplikasinya **Philia Tracker**. Kalau ingin tertulis persis **"Playing Philia Reader"**, ganti nama aplikasi tersebut di [Discord Developer Portal](https://discord.com/developers/applications) → pilih aplikasi → **General Information** → **Name** → `Philia Reader` (Client ID tidak berubah).

## Cara Cek Cepat Kalau Status Tidak Muncul

- Buka Console di halaman `philiatracker.my.id` saat Reader terbuka:
  - `window.__PHILIA_PRESENCE__` harus `{ active: true, title: ..., chapter: ..., state: "reading", ... }`
  - `document.getElementById('philia-presence-bridge').getAttribute('data-philia-presence')` harus berisi JSON yang sama.
- Buka DevTools (F12) → tab **PreMiD** → cek bagian **Shown Activity** dan **Function Callstack**; cari log `[Philia Reader Presence] setActivity` / `clearActivity`.
- Log `console.debug` yang sama juga muncul di tab **Console** browser dengan prefix `[Philia Reader Presence]`.
- Pastikan URL ada di `regExp` metadata (`philiatracker.my.id` / `www.philiatracker.my.id`). `url` saja tidak dipakai untuk matching di PreMiD terbaru.
- Pastikan PreMiD Desktop tidak dalam keadaan pause/disconnect, dan tidak ada activity lain yang menimpa.

## Catatan Keamanan

- Tidak meminta, menyimpan, atau mengirim **Discord User Token**.
- Metadata bacaan hanya ditulis lokal di browser pada `window.__PHILIA_PRESENCE__` dan `<div id="philia-presence-bridge" data-philia-presence="...">`.
- Saat Reader ditutup, kedua sumber diubah menjadi `{ "active": false }` sehingga PreMiD memanggil `presence.clearActivity()`.
- Ekstensi browser Philia (`extension/presence-bridge.js`) hanya meneruskan metadata yang sama ke service worker ekstensi sebagai mirror lokal; status Discord tetap dikirim oleh PreMiD.
