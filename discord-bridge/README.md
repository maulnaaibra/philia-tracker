# Philia Reader — Discord Rich Presence Bridge

Bridge Node.js lokal ringan untuk menampilkan aktivitas membaca dari **Philia Tracker** (`philiatracker.my.id/dashboard?tab=library`) ke profil **Discord Desktop** dengan nama **`Philia Reader`**.

Folder ini berdiri sendiri dan **tidak** ikut masuk ke bundle produksi Vite.

## Langkah Setup

1. **Siapkan Aplikasi Discord `Philia Reader` & Asset Logo**
   - Buka [Discord Developer Portal → Applications](https://discord.com/developers/applications).
   - Pastikan aplikasi bernama **`Philia Reader`** dan salin **Application ID** (`DISCORD_CLIENT_ID`).
   - Di **Rich Presence → Art Assets**, pastikan sudah ada gambar dengan nama asset **`philia-reader-logo`** (bisa pakai [`philia-reader-icon.svg`](./philia-reader-icon.svg) yang diexport ke PNG 1024×1024 jika belum ada).

2. **Konfigurasi `.env` & Jalankan Bridge**
   Di Windows, cukup jalankan **`start-bridge.bat`** (otomatis `npm install` jika perlu dan membuat `.env` dari `.env.example`), atau manual lewat PowerShell:
   ```powershell
   cd discord-bridge
   Copy-Item .env.example .env
   notepad .env
   npm install
   npm start
   ```
   Isi `DISCORD_CLIENT_ID` di `.env` (asset default sudah `DISCORD_LOGO_ASSET_KEY=philia-reader-logo`).

3. **Aktifkan di Philia Tracker**
   - Buka **`/settings` → Discord Rich Presence (Lokal)** (atau **Pengaturan Reader → Tab `Baca` → Discord Rich Presence**).
   - Nyalakan toggle **Aktifkan Discord Rich Presence**.
   - Pastikan URL bridge **`http://127.0.0.1:8766`**, lalu klik **`Cek`**.
   - Buka novel di **Library → Reader** — status baca live (judul novel, cover buku, `Reading` / `Paused`, dan timer) otomatis tampil di profil Discord Desktop.

## Endpoints Lokal
Server HTTP + WebSocket hanya mengikat ke loopback lokal **`127.0.0.1:8766`**:
- `GET /health` — status bridge, status koneksi Discord Desktop, username, dan `logoAssetKey`.
- `POST /presence` — kirim/perbarui aktivitas Rich Presence (mendukung CORS + `Access-Control-Allow-Private-Network: true`).
- `POST /clear` — hapus aktivitas Rich Presence (mendukung `sendBeacon` / `keepalive`).
- WebSocket di port yang sama tetap dipertahankan untuk kompatibilitas mundur.

## Troubleshooting Singkat
- **`Bridge tidak aktif`**: pastikan `start-bridge.bat` / `npm start` sedang berjalan dan port `8766` tidak diblokir firewall lokal.
- **`Bridge aktif · Menunggu Discord Desktop`**: bridge berjalan normal, tetapi aplikasi **Discord Desktop** (bukan browser) belum terbuka atau belum login. Bridge otomatis mencoba ulang setiap 15 detik.
- **Cover buku lokal (`/covers/...`)**: otomatis di-resolve ke `https://philiatracker.my.id/covers/...` agar Discord bisa menampilkan gambar cover; jika cover tidak valid/base64, fallback ke `philia-reader-logo`.
- **Auto-clear**: status otomatis dibersihkan saat menekan `Tutup`, menutup tab (`sendBeacon`), atau jika tidak ada heartbeat > 65 detik.
