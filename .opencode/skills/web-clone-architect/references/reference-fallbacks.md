# Reference Inspection Fallbacks

Gunakan playbook ini saat Fase 2 (Inspeksi URL Referensi) mengalami hambatan teknis atau akses. **Prinsip utama:** jangan pernah mengarang desain yang tidak terlihat; laporkan hambatan apa adanya lalu gunakan jalur fallback yang tepat.

---

## 1. Login Wall / Halaman Butuh Autentikasi
- **Gejala:** redirect ke `/login`, `/signin`, atau menampilkan form masuk alih-alih halaman target.
- **Tindakan:**
  1. Berhenti mengekstrak halaman login sebagai referensi target.
  2. Laporkan singkat kepada pengguna bahwa URL memerlukan login.
  3. **Opsi A:** minta pengguna menyediakan file `storageState.json` (Playwright) lokal di luar repo atau login manual di browser Antigravity yang terbuka lalu lanjutkan.
  4. **Opsi B:** jalankan `inspect-reference.mjs` dengan `--storage-state <path/to/state.json>` (jangan pernah commit file state tersebut!).
  5. **Opsi C:** jika halaman publik memiliki tampilan preview/demo, minta izin untuk menggunakan URL publik tersebut.

## 2. Cloudflare / Anti-Bot / CAPTCHA
- **Gejala:** teks *"Just a moment..."*, *"Checking your browser"*, *"Verify you are human"*, HTTP `403`/`503`, atau widget Turnstile/reCAPTCHA.
- **Tindakan:**
  1. **Dilarang** mencoba melewati, menyelesaikan, atau mem-bypass CAPTCHA/anti-bot.
  2. Berhenti dan laporkan blokir secara singkat kepada pengguna.
  3. Tawarkan alternatif aman:
     - Pengguna membuka halaman sendiri di browser lokal lalu menempel CSS/token atau screenshot yang sudah ia simpan.
     - Atau pengguna memilih URL referensi publik lain / mendeskripsikan arah desain untuk Mode D (Visual Polish).

## 3. SPA Berat / Konten Lambat Muncul
- **Gejala:** screenshot awal tampak kosong, spinner, atau skeleton.
- **Tindakan:**
  1. Naikkan waktu tunggu pada skrip: `--wait 5000 --timeout 45000`.
  2. Gunakan `--scroll` agar elemen *lazy-loaded* dan *intersection observer* ikut ter-render.
  3. Di Antigravity, tunggu hingga elemen utama muncul di DOM sebelum mengambil screenshot dan mengekstrak style.

## 4. Halaman Terlalu Panjang (Full Page Terpotong / Berat)
- **Gejala:** screenshot `desktop-full.png` terlalu tinggi, lambat, atau memori membengkak.
- **Tindakan:**
  1. Tambahkan `--no-fullpage` untuk menangkap viewport utama saja.
  2. Tambahkan `--selector "<CSS_SELECTOR>"` agar skrip memfokuskan inspeksi dan tangkapan pada section target (mis. `--selector "main"`, `--selector ".pricing-grid"`).

## 5. Font Berbayar / Proprietary (Lisensi Tertutup)
- **Gejala:** referensi memakai font komersial (mis. `SF Pro`, `Helvetica Neue`, `Graphik`, `Circular`, `Söhne`, `Neue Haas`, `Geist` lokal tidak terpasang).
- **Tindakan:** Jangan menyalin file font berbayar. Petakan ke padanan **Google Fonts** atau font sistem terdekat di tabel Blueprint Fase 3:

| Font Referensi | Padanan Google Font / Sistem |
| --- | --- |
| `Inter`, `SF Pro Text`, `Geist` | `Inter` atau `Plus Jakarta Sans` |
| `Circular`, `Avenir`, `Proxima Nova` | `DM Sans` atau `Outfit` |
| `Söhne`, `Graphik`, `Helvetica Neue` | `Inter` atau `IBM Plex Sans` |
| `GT America`, `Neue Haas Grotesk` | `Space Grotesk` (display) + `Inter` (body) |
| `SF Mono`, `JetBrains Mono`, `Berkeley Mono` | `JetBrains Mono` atau `IBM Plex Mono` |
| Teks Jepang (Kanji / Kana / Furigana) | `Noto Sans JP` (wajib sebagai fallback di Philia Tracker) |

## 6. Playwright Belum Terpasang di Repo
- **Gejala:** error `Cannot find package 'playwright'` saat menjalankan `node scripts/inspect-reference.mjs`.
- **Tindakan:**
  1. **Jangan** mengubah `package.json` repo hanya untuk memasang Playwright permanen tanpa persetujuan pengguna.
  2. Jalankan via `npx`:
     ```bash
     npx -y -p playwright node .opencode/skills/web-clone-architect/scripts/inspect-reference.mjs --url "<URL>" --out .tmp-clone/ref
     ```
  3. Jika browser Chromium Playwright belum ada, jalankan sekali: `npx -y playwright install chromium` (atau di Antigravity gunakan browser agent bawaan).
  4. Untuk `scripts/extract-diff.mjs`, **tidak perlu Playwright** — cukup Node.js biasa.

## 7. Model Text-Only (Tidak Bisa Membaca Gambar Langsung)
- **Gejala:** agent/model yang berjalan di OpenCode tidak mendukung input gambar (vision) — misalnya jika model teks aktif alih-alih `qwen3-vl:8b`.
- **Tindakan:**
  1. Tetap jalankan `inspect-reference.mjs` dan `verify-local.mjs` untuk menghasilkan data terstruktur:
     - `report.json` (angka warna, font, ukuran, radius, shadow, overflow, kontras, error)
     - `dom-outline.md` (pohon struktur landmark & teks)
     - `tokens.css` (ekstrak custom properties)
     - `diff-report.md` (hasil `extract-diff.mjs` dengan status `PASS / WARN / FIX`).
  2. Gunakan artefak teks tersebut sebagai sumber kebenaran objektif, dan catat secara jujur di laporan bahwa inspeksi visual berbasis piksel dilakukan lewat metrik DOM + screenshot tersimpan untuk ditinjau pengguna.
