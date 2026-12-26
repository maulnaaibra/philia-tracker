# Philia Reader — Discord Rich Presence Bridge

Bridge Node.js lokal ringan untuk menampilkan aktivitas membaca dari **Philia Tracker** (`philiatracker.my.id`) ke profil **Discord Desktop** dengan nama **`Philia Reader`**.

Folder ini berdiri sendiri dan **tidak** ikut masuk ke bundle produksi Vite.

## Langkah Setup

1. **Buat Aplikasi Discord bernama `Philia Reader`**
   - Buka [Discord Developer Portal → Applications](https://discord.com/developers/applications).
   - Klik **New Application**, beri nama **`Philia Reader`**.
   - Di halaman **General Information**, salin **Application ID** (`DISCORD_CLIENT_ID`).

2. **Upload Asset Logo (`philia-reader-logo`)**
   - Siapkan PNG **1024×1024** dari file [`philia-reader-icon.svg`](./philia-reader-icon.svg) (bisa export lewat browser, Figma, Inkscape, atau editor gambar).
   - Buka menu **Rich Presence → Art Assets → Add Image(s)**.
   - Upload file PNG tersebut dengan **nama asset tepat**: `philia-reader-logo`.
   - Klik **Save Changes**.

3. **Konfigurasi `.env` & Jalankan Bridge**
   ```bash
   cd discord-bridge
   cp .env.example .env
   # Edit .env dan isi DISCORD_CLIENT_ID dengan Application ID milikmu
   npm install
   npm start
   ```
   Di Windows PowerShell:
   ```powershell
   cd discord-bridge
   Copy-Item .env.example .env
   notepad .env
   npm install
   npm start
   ```

4. **Aktifkan di Web Philia Tracker**
   - Buka novel/buku di **Library → Reader**.
   - Buka **Pengaturan Reader → Tab `Baca` → Discord Rich Presence**.
   - Nyalakan toggle **Aktifkan Discord Rich Presence**.
   - Jika bridge & Discord Desktop aktif, status akan berubah menjadi **`Terhubung`**.

## Keamanan & Detail Teknis
- Server WebSocket hanya mengikat ke loopback lokal **`127.0.0.1:64630`** (tidak dibuka ke jaringan publik).
- Hanya menerima origin **`philiatracker.my.id`**, **`www.philiatracker.my.id`**, **`localhost`**, dan **`127.0.0.1`** (atau daftar tambahan di `ALLOWED_ORIGINS`).
- Jika cover buku berupa `https://` publik, Discord akan menampilkan cover buku dengan badge kecil `philia-reader-logo`. Untuk cover lokal/base64, otomatis fallback ke `philia-reader-logo`.
- Saat sesi dijeda (`Paused`), durasi real-time di Discord ikut dihentikan. Saat keluar dari Reader atau menutup tab, sinyal `clear` dikirim agar status otomatis hilang.

## Troubleshooting Singkat
- **`Bridge tidak aktif`**: pastikan terminal `npm start` di folder `discord-bridge/` sedang berjalan dan port `64630` tidak diblokir firewall lokal.
- **`Bridge aktif · Menunggu Discord`**: bridge berjalan normal, tetapi aplikasi **Discord Desktop** (bukan tab browser) belum terbuka atau belum login. Bridge akan otomatis mencoba ulang setiap 15 detik.
- **Reader web tanpa bridge**: biarkan toggle `OFF`; web tetap berjalan normal tanpa error console.
