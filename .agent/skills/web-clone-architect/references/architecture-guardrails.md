# Architecture Guardrails — Philia Tracker

Dokumen ini mendefinisikan batas teknis yang **tidak boleh dilanggar** saat mengerjakan redesign atau clone UI di repositori Philia Tracker.

---

## 1. Protected Boundaries (Read-Only Saat Tugas UI)

Jangan mengubah, menghapus, atau melemahkan bagian berikut tanpa instruksi eksplisit dari pengguna:

1. **Auth & Cloudflare Worker**
   - `cloudflare-auth-worker/` (`philia-auth-worker`, domain `auth.philiatracker.my.id` untuk Google & Discord OAuth).
   - Alur callback OAuth, pertukaran sesi/token, dan proteksi route.
2. **Supabase & Protected RLS Cache Tables**
   - `supabase/` (migrations, policies, edge functions).
   - **3 Tabel Cache Khusus `service_role`** — **dilarang** membuka akses ke `anon` atau `authenticated`, atau melonggarkan RLS:
     - `reader_ai_usage`
     - `translation_cache`
     - `youtube_transcript_cache`
3. **Environment & Konfigurasi Lokal**
   - `.env`, `.env.local`, dan file rahasia lainnya.
   - `opencode.json` (jangan ditimpa; konfigurasi Ollama `qwen3-vl:8b` dan provider lain dikelola manual).
4. **Home Server & Storage**
   - `philia-ai-worker` di Docker pada Linux Mint (`ibrauhuy`).
   - Data penyimpanan berada di `/mnt/hdd/novel-library-storage` (`/dev/sda1`), **bukan** SSD sistem (`/` di `/dev/sdb2`). Jangan gunakan istilah `"Disk D"`.
5. **Integritas Data Live**
   - Dilarang menimpa hook/query Supabase dengan *mock array* atau *dummy data*.
   - Jika data kosong pada environment lokal, tampilkan *empty state* yang rapi — bukan data palsu.

---

## 2. Aturan Tailwind CSS v3 vs v4

Repositori Philia Tracker saat ini menggunakan **Tailwind CSS v4** (`@tailwindcss/vite` + `tailwindcss` `^4.3.5`).

- **Cek dulu di Fase 1** apakah CSS global memakai `@import "tailwindcss";` (v4) atau `@tailwind base/components/utilities;` (v3).
- Pada Tailwind v4:
  - Tidak ada kebutuhan wajib `tailwind.config.js` — konfigurasi tema dilakukan lewat `@theme { ... }` atau CSS custom properties.
  - Untuk redesign **1 halaman/section**, *scope* CSS custom properties di wrapper halaman (mis. `.wc-page-scope { --wc-surface: ...; }`) agar tidak mencemari variabel global halaman lain.
  - Hindari penggunaan class dinamis hasil interpolasi string (mis. `` `bg-${color}-500` ``) karena tidak akan terdeteksi oleh compiler Tailwind; gunakan mapping objek statis.
- Hindari `@apply` berlebihan yang menyembunyikan struktur styling; utamakan utility classes atau komponen React reusable.

---

## 3. Standar TypeScript Ketat

- Proyek ini memakai TypeScript terbaru (`tsc -b && vite build`).
- Hindari `any`, `@ts-ignore`, dan `@ts-expect-error` tanpa alasan kuat.
- Definisikan `interface` / `type` eksplisit untuk props komponen baru dan state UI.
- Gunakan `type`-only import (`import type { ... }`) bila sesuai konfigurasi `tsconfig`.
- Pastikan tidak ada import, variabel, atau file yatim (*unused*) yang tertinggal.

---

## 4. Performa Bundle & Gambar

- Jangan menambahkan library UI besar baru (mis. MUI, Chakra, Framer Motion penuh) jika tugas bisa diselesaikan rapi dengan Tailwind + CSS transitions + `lucide-react`.
- Pertahankan *lazy loading* untuk gambar di bawah *fold* (`loading="lazy" decoding="async"`).
- Tetapkan `aspect-*` atau `width`/`height` eksplisit untuk mencegah *layout shift* (CLS).
- Jangan melakukan *render blocking* atau memuat banyak bobot font sekaligus; muat hanya bobot yang benar-benar dipakai (mis. `400`, `500`, `600`, `700`).

---

## 5. Keamanan Frontend

- **Tidak ada secret di client:** variabel `VITE_*` akan ikut ter-bundle ke browser. Dilarang menaruh `service_role` key, API secret, atau kredensial private di `VITE_*` atau kode `src/`.
- **XSS prevention:** dilarang memakai `dangerouslySetInnerHTML` dengan konten HTML mentah dari user, AI, atau API eksternal. Gunakan rendering JSX biasa atau sanitasi ketat jika benar-benar wajib.
- **External links:** tautan dengan `target="_blank"` wajib memakai `rel="noopener noreferrer"`.
- **Error hygiene:** jangan mencetak token, sesi auth, atau payload sensitif ke `console.log`.
