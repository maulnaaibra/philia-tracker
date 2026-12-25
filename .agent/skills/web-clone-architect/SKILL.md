---
name: web-clone-architect
description: Arsitek UI/UX dan full-stack production-grade untuk membedah URL website referensi secara langsung (Playwright/browser agent, tanpa screenshot manual), mengekstrak design tokens & struktur DOM, menyusun spesifikasi perubahan sebelum coding, mengimplementasikan UI & interaksi high-craft di Philia Tracker (React + Vite + Tailwind + Supabase), dan memverifikasi hasil lintas viewport tanpa merusak backend, auth, atau RLS.
---

# Web Clone Architect — Philia Tracker

Skill ini memandu proses bedah, adaptasi, redesign, dan verifikasi UI berstandar *production-grade* di repositori **Philia Tracker** (`React 19 + Vite 8 + Tailwind CSS v4 + TypeScript + Supabase`).

> **Prinsip utama:** Jangan pernah menebak tampilan dari ingatan atau meminta screenshot manual dari pengguna jika URL dapat diakses langsung. Jangan merusak backend, Supabase, `philia-auth-worker` (`auth.philiatracker.my.id`), atau tabel cache `service_role`.

---

## Role Mapping: Antigravity vs OpenCode

| Tahap | Antigravity | OpenCode |
| --- | --- | --- |
| Inspeksi URL referensi | Browser agent bawaan (buka URL, baca DOM, evaluasi `getComputedStyle` & `document.fonts`, simpan screenshot desktop & mobile ke `.tmp-clone/ref/`) | Jalankan `scripts/inspect-reference.mjs` (via Playwright MCP jika aktif, atau `npx -y -p playwright node ...`) |
| Audit Repo & Coding | `read_file`, `edit_file`, `write_file`, `run_command` | Tool baca/edit/shell bawaan OpenCode (hormati `opencode.json`) |
| Verifikasi Lokal | Preview/dev server + `scripts/verify-local.mjs` + `scripts/extract-diff.mjs` (plus browser agent jika perlu inspeksi visual interaktif) | Preview/dev server + `scripts/verify-local.mjs` + `scripts/extract-diff.mjs` |
| Konkurensi | Jangan mengedit file yang sama bersamaan dengan OpenCode | Jangan mengedit file yang sama bersamaan dengan Antigravity |

---

## 4 Mode Kerja

| Mode | Kapan Digunakan | Fokus |
| --- | --- | --- |
| **Mode A — Full Page** | Merombak atau mengadaptasi satu halaman penuh dari URL referensi | Ekstraksi penuh design tokens, layout macro, header/nav, semua section, dan verifikasi 4 breakpoint |
| **Mode B — Section / Component** | Meniru atau merombak satu section/komponen tertentu (mis. hero, kartu, tabel, sidebar, modal) | Inspeksi terfokus (`--selector`), token di-scope ke komponen/wrapper, tidak menyentuh bagian lain |
| **Mode C — Interaction Flow** | Mengadaptasi pola interaksi (drawer, tab, filter, command palette, keyboard shortcut, animasi transisi) | State machine lengkap, keyboard accessibility, fokus, loading/empty/error states |
| **Mode D — Visual Polish** | Merapikan UI yang sudah ada tanpa URL referensi (*anti-generic refactor*) | Audit tipografi, spacing, dark-mode layering, kontras WCAG, truncation, responsivitas 4 breakpoint |

---

## Klasifikasi Risiko

| Risiko | Contoh Perubahan | Gate Wajib |
| --- | --- | --- |
| **Rendah** | Polish spacing, warna teks, hover state, typo CSS di 1 komponen terisolasi | Ringkasan rencana singkat → edit → `npm run build` + cek visual |
| **Sedang** | Redesign 1 section atau 1 halaman penuh dengan komponen baru, tanpa mengubah routing/hook | Blueprint Fase 3 lengkap + persetujuan pengguna → edit → `npm run build` + 4 breakpoint |
| **Tinggi** | Menyentuh layout global, tema CSS root, router, komponen bersama di banyak halaman, atau area dekat auth/Supabase | Blueprint Fase 3 + daftar dampak regresi + persetujuan eksplisit → verifikasi lintas halaman |

---

## Prosedur Wajib — 6 Fase Berurutan

### Fase 1 — Audit Repo (Read-Only)
Sebelum menyentuh satu pun file kode:
1. Cek kondisi git dan struktur repo (`git status`, `git branch --show-current`).
2. Baca `package.json` untuk memastikan versi React, Vite, Tailwind (`v3` vs `v4` — saat ini **Tailwind v4** via `@tailwindcss/vite`), ikon (`lucide-react`), router (`react-router-dom`), dan script (`build`, `lint`, `preview`).
3. Baca CSS global (mis. `src/index.css` / `src/App.css`) dan `index.html` (cek Google Fonts yang sudah dimuat).
4. Baca file target beserta komponen *reusable* yang sudah ada agar tidak menduplikasi komponen.
5. Tandai **Protected Boundaries** sesuai `references/architecture-guardrails.md`:
   - Hooks & client Supabase (`src/lib/`, `src/hooks/`, dll.)
   - Auth/OAuth Cloudflare Worker `philia-auth-worker` (`auth.philiatracker.my.id` — Google & Discord OAuth)
   - 3 tabel cache `service_role` (`reader_ai_usage`, `translation_cache`, `youtube_transcript_cache`)
   - `.env*`, konfigurasi home server `ibrauhuy` (`/mnt/hdd/novel-library-storage` di `/dev/sda1`, bukan SSD `/` di `/dev/sdb2`), dan `opencode.json`.

### Fase 2 — Inspeksi Langsung URL Referensi (Tanpa Minta Screenshot Manual)
*(Lewati ekstraksi URL hanya pada Mode D — Visual Polish; tetap lakukan audit terhadap halaman lokal saat ini.)*
1. **Di Antigravity:** gunakan browser agent bawaan untuk:
   - Membuka URL referensi di viewport desktop (`1440x900`) dan mobile (`390x844`).
   - Membaca struktur DOM dan *landmarks* utama.
   - Mengevaluasi `getComputedStyle` pada `body`, `header`, `nav`, `main`, `h1–h3`, `p`, `button`, `a`, dan kartu utama, serta `document.fonts`.
   - Menyimpan screenshot desktop (`1440x900`) dan mobile (`390x844`) ke `.tmp-clone/ref/`.
2. **Di OpenCode:** jalankan skrip inspeksi (gunakan Playwright MCP bila aktif; jika `playwright` belum terpasang di repo, gunakan `npx -y -p playwright`):
   ```bash
   npx -y -p playwright node .opencode/skills/web-clone-architect/scripts/inspect-reference.mjs \
     --url "<URL_REFERENSI>" \
     --out .tmp-clone/ref
   ```
   Untuk halaman sangat panjang atau section spesifik, tambahkan `--selector "<CSS_SELECTOR>"` dan/atau `--scroll`.
3. **Data wajib yang diekstrak:**
   - **Palet warna:** canvas/background, surface/card, elevated surface, border, text primary/secondary/muted, accent & semantic colors.
   - **Tipografi:** `fontFamily` (+ cek apakah berbayar/proprietary), `fontSize`, `fontWeight`, `lineHeight`, `letterSpacing`.
   - **Spacing & layout:** padding, gap, margin antar section, grid columns, container `max-width`, tinggi header.
   - **Surface & depth:** `borderRadius`, `boxShadow`, hairline border, backdrop blur.
   - **State interaktif:** hover, active, focus-visible, selected/tab aktif, disabled.
4. **Jika terhalang** login wall, Cloudflare/anti-bot, CAPTCHA, atau SPA gagal render:
   - **Berhenti mengarang** tampilan atau token.
   - Laporkan singkat hambatannya kepada pengguna.
   - Ikuti playbook di `references/reference-fallbacks.md`.

### Fase 3 — Blueprint & Clarification Gate (Stop Sebelum Edit Besar)
Untuk tugas berisiko **Sedang** atau **Tinggi**, **berhenti sebelum mengedit kode** dan sajikan blueprint mengikuti `templates/audit-plan-template.md`:
1. **Design Token Mapping Table** — nilai referensi vs token lokal yang akan dipakai, termasuk **padanan Google Font** jika font referensi berbayar/tidak tersedia, serta fallback teks Jepang (`Noto Sans JP` + `tabular-nums`).
2. **Peta Layout** untuk desktop (`1440`/`1280`), tablet (`768`), dan mobile (`390`).
3. **Daftar File** — file baru yang dibuat, file yang diubah, dan komponen lama yang di-*reuse*.
4. **Logika & Protected Boundaries yang Dijaga** — konfirmasi bahwa data *live*, Supabase hooks, auth, dan RLS tidak disentuh.
5. **Acceptance Criteria** — poin terukur yang akan diverifikasi di Fase 5.
6. Jika ada ambiguitas penting (mis. font alternatif, scope tema global vs lokal, atau bagian referensi yang tidak relevan dengan domain JLPT), tanyakan secara ringkas sebelum lanjut.

### Fase 4 — Eksekusi High-Craft Bertahap
1. **Scope token secara aman:** jika hanya merombak 1 halaman/section, *scope* custom properties (`--wc-*` atau kelas wrapper halaman seperti `.page-redesign-scope`) pada wrapper tersebut. **Jangan** merusak tema global halaman lain.
2. **Modular & type-safe:** pecah komponen bila mulai panjang, gunakan tipe TypeScript eksplisit, dan hindari duplikasi komponen yang sudah ada di repo.
3. **Ikon & aset bersih:** gunakan `lucide-react` atau SVG inline yang bersih & konsisten (satu keluarga stroke width).
4. **Tanpa placeholder:** dilarang meninggalkan `// TODO`, fungsi kosong, atau *dummy data* yang menimpa data *live* Supabase.
5. **Lengkapi seluruh UI state:**
   - *Loading state* (skeleton proporsional, bukan sekadar teks "Loading...")
   - *Empty state* (pesan informatif + CTA relevan)
   - *Error state* (pesan jelas + tombol retry bila memungkinkan)
   - *Interactive states* (`hover`, `active`, `focus-visible`, `disabled`)
   - *Truncation & overflow safety* (`min-w-0` pada flex/grid child, `truncate` atau `line-clamp-*`, `overflow-wrap: anywhere` untuk teks panjang)
6. **Motion & aksesibilitas:**
   - Transisi halus `150–250ms ease-out` (hindari animasi lambat atau `transition: all`).
   - Hormati `prefers-reduced-motion`.
   - Semantic HTML (`<header>`, `<nav>`, `<main>`, `<section>`, `<button>`, `<ruby>` untuk furigana), `aria-label` untuk tombol ikon saja, dan kontras teks ≥ `4.5:1` (`3:1` untuk teks besar ≥ 18px bold / 24px).
7. **Keamanan frontend:** tidak ada secret/service_role key di `VITE_*`, tidak ada `dangerouslySetInnerHTML` dengan HTML mentah tanpa sanitasi, tidak menonaktifkan validasi tipe dengan `as any` sembarangan.
8. Gunakan `references/design-audit-checklist.md` sebagai acuan kualitas akhir.

### Fase 5 — Proof-Based Verification (Maks. 3 Iterasi Perbaikan)
1. **Build & lint:** jalankan `npm run build` (dan `npm run lint` bila relevan) sampai lulus tanpa error baru.
2. **Jalankan server lokal sementara** (`npm run preview` atau `npm run dev` pada port lokal yang bebas) dan **catat PID** agar dapat dimatikan di Fase 6.
3. **Jalankan skrip verifikasi 4 breakpoint** (`1440x900`, `1280x720`, `768x1024`, `390x844`):
   ```bash
   npx -y -p playwright node .opencode/skills/web-clone-architect/scripts/verify-local.mjs \
     --url "http://127.0.0.1:<PORT>/<ROUTE>" \
     --out .tmp-clone/local
   ```
4. **Bandingkan dengan referensi** (jika ada `.tmp-clone/ref/report.json`):
   ```bash
   node .opencode/skills/web-clone-architect/scripts/extract-diff.mjs \
     --ref .tmp-clone/ref/report.json \
     --local .tmp-clone/local/report.json \
     --out .tmp-clone/diff-report.md
   ```
5. **Checklist 10 Poin Verifikasi:**
   1. Zero `pageerror`
   2. Zero `console.error` baru
   3. Zero horizontal overflow di 4 breakpoint (`1440`, `1280`, `768`, `390`)
   4. Zero broken images (`naturalWidth === 0`)
   5. Alignment header, nav, dan baseline elemen rapi
   6. Font ter-load (cek `document.fonts`, termasuk fallback Jepang bila ada Kanji/Kana)
   7. Skala tipografi proporsional (`h1 > h2 > h3 > body > caption`)
   8. Warna & kontras memenuhi target (WCAG ≥ `4.5:1` untuk teks normal)
   9. Konsistensi `borderRadius`, padding, dan `gap` antar kartu/section
   10. Tidak ada regresi fitur lama atau perubahan tak disengaja di luar scope.
6. Jika ada item gagal (`FIX`), perbaiki lalu verifikasi ulang — **maksimal 3 iterasi**. Jika masih ada kendala eksternal setelah 3 iterasi, hentikan loop dan laporkan secara transparan.

### Fase 6 — Cleanup & Structured Handoff
1. **Matikan preview/dev server** sementara yang dijalankan di Fase 5 menggunakan PID yang dicatat.
2. **Hapus folder sementara** `.tmp-clone/` (pastikan tidak ada file debug tertinggal).
3. Cek `git status` dan `git diff --stat` untuk memastikan hanya file dalam scope yang berubah.
4. Buat laporan akhir mengikuti `templates/verification-report-template.md` (termasuk status 10 poin verifikasi, tabel diff jika ada, dan catatan commit/push bila relevan).

---

## Anti-Patterns (Dilarang)

| Anti-Pattern | Mengapa Dilarang | Yang Harus Dilakukan |
| --- | --- | --- |
| Meminta screenshot manual saat URL publik bisa dibuka | Menghambat alur dan rawan info token tidak akurat | Inspeksi langsung lewat browser agent / `inspect-reference.mjs` |
| Menebak warna/font dari "ingatan" | Hasil generik dan tidak akurat terhadap referensi | Ekstrak nilai `getComputedStyle` & `document.fonts` |
| Mengubah token warna/font di `:root` untuk redesign 1 halaman | Merusak tema halaman Philia Tracker lainnya | Scope token ke wrapper halaman / komponen |
| Menyalin HTML/CSS mentah & mengabaikan komponen existing | Menciptakan kode duplikat dan memutus state/data live | Adaptasi struktur ke React + Tailwind v4 + komponen reusable |
| Menimpa data live Supabase dengan mock array | Merusak fungsi produksi dan menyesatkan verifikasi | Gunakan data live; siapkan empty/loading/error state |
| Melonggarkan RLS atau mengubah `auth.philiatracker.my.id` | Celah keamanan serius dan risiko memutus login | Perlakukan sebagai Protected Boundaries (read-only) |
| Menjalankan `overflow-x: hidden` di `body` untuk menyembunyikan bug layout | Menutupi masalah sesungguhnya dan merusak sticky element | Perbaiki lebar elemen, `min-w-0`, grid/flex wrapping |
| Membiarkan preview server atau `.tmp-clone/` tertinggal | Memakan port dan mengotori workspace | Selalu matikan PID dan hapus `.tmp-clone/` di Fase 6 |
| Mengedit file yang sama di OpenCode & Antigravity bersamaan | Konflik diff dan kehilangan perubahan | Satu agent aktif pada satu waktu; gunakan prompt handoff |
