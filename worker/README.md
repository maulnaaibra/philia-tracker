# Philia AI Word-Sync Worker (Home Server)

Worker ringan (tanpa dependency npm) untuk menjalankan **Sinkronkan Kata (AI)** (`yt-dlp` + `ffmpeg` + **Groq Whisper**) untuk **semua pengguna** `philiatracker.my.id` lewat IP rumahanmu sendiri (aman dari blokir `HTTP 429` YouTube pada IP cloud).

## Keamanan
- `GROQ_API_KEY` hanya ada di file `.env` Home Server (tidak pernah masuk GitHub atau browser).
- Hanya origin `philiatracker.my.id` yang diizinkan (CORS allowlist).
- **Wajib login akun Supabase** (token JWT diverifikasi ke `/auth/v1/user`).
- Batas harian per user (`DAILY_LIMIT_PER_USER=3`), cooldown 15 detik, dan hanya 1 job aktif pada satu waktu.
- Hasil otomatis disimpan ke cache bersama Supabase (`public.youtube_transcript_cache`).

## Cara Menjalankan di Home Server (3 langkah)

1. Salin folder `worker/` ke Home Server, lalu buat file `.env`:
   ```bash
   cp .env.example .env
   nano .env   # isi GROQ_API_KEY dan SUPABASE_ANON_KEY
   ```
2. Jalankan container:
   ```bash
   docker compose up -d --build
   curl http://127.0.0.1:8787/health
   ```
3. Ekspos HTTPS tanpa buka port router pakai **Cloudflare Tunnel**:
   ```bash
   cloudflared tunnel route dns <NAMA_TUNNEL> ai-sync.philiatracker.my.id
   ```
   Arahkan hostname `ai-sync.philiatracker.my.id` ke `http://127.0.0.1:8787`.

Setelah URL HTTPS aktif, tambahkan secret / env `VITE_AI_SYNC_WORKER_URL=https://ai-sync.philiatracker.my.id` di GitHub Pages workflow agar semua pengguna HP & PC langsung memakainya.
